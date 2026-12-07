"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSessionUserId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isValidCategory } from "@/lib/support";

export type TicketFormState = { error?: string } | null;

/** Create a new support ticket together with its first message. */
export async function createTicket(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");

  const subject = String(formData.get("subject") ?? "").trim();
  const category = String(formData.get("category") ?? "").trim();
  const message = String(formData.get("message") ?? "").trim();

  if (subject.length < 3 || subject.length > 120) {
    return { error: "عنوان تیکت باید بین ۳ تا ۱۲۰ کاراکتر باشد." };
  }
  if (!isValidCategory(category)) {
    return { error: "موضوع تیکت را انتخاب کنید." };
  }
  if (message.length < 5 || message.length > 4000) {
    return { error: "متن پیام باید بین ۵ تا ۴۰۰۰ کاراکتر باشد." };
  }

  const ticket = await prisma.supportTicket.create({
    data: {
      userId,
      subject,
      category,
      status: "OPEN",
      priority: "NORMAL",
      messages: {
        create: { senderId: userId, isAdmin: false, message },
      },
    },
    select: { id: true },
  });

  revalidatePath("/support");
  revalidatePath("/admin/tickets");
  redirect(`/support/${ticket.id}`);
}

/** Append a user reply to an existing ticket and re-open it for the staff. */
export async function addUserMessage(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");

  const id = String(formData.get("id") ?? "");
  const message = String(formData.get("message") ?? "").trim();

  if (message.length < 2 || message.length > 4000) {
    return { error: "متن پیام باید بین ۲ تا ۴۰۰۰ کاراکتر باشد." };
  }

  const ticket = await prisma.supportTicket.findUnique({
    where: { id },
    select: { userId: true, status: true },
  });
  if (!ticket || ticket.userId !== userId) {
    return { error: "تیکت پیدا نشد." };
  }
  if (ticket.status === "CLOSED") {
    return { error: "این تیکت بسته شده است. لطفاً تیکت جدیدی باز کنید." };
  }

  await prisma.supportMessage.create({
    data: { ticketId: id, senderId: userId, isAdmin: false, message },
  });

  // A user reply moves the ticket back into the queue when it was resolved or
  // waiting on the user.
  if (ticket.status === "WAITING_FOR_USER" || ticket.status === "RESOLVED") {
    await prisma.supportTicket.update({
      where: { id },
      data: { status: "OPEN", closedAt: null },
    });
  } else {
    await prisma.supportTicket.update({ where: { id }, data: { updatedAt: new Date() } });
  }

  revalidatePath(`/support/${id}`);
  revalidatePath("/support");
  revalidatePath("/admin/tickets");
  return null;
}

/** User closes their own ticket. */
export async function closeTicketByUser(formData: FormData): Promise<void> {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");

  const id = String(formData.get("id") ?? "");
  const ticket = await prisma.supportTicket.findUnique({
    where: { id },
    select: { userId: true },
  });
  if (!ticket || ticket.userId !== userId) return;

  await prisma.supportTicket.update({
    where: { id },
    data: { status: "CLOSED", closedAt: new Date() },
  });

  revalidatePath(`/support/${id}`);
  revalidatePath("/support");
  revalidatePath("/admin/tickets");
  redirect(`/support/${id}`);
}

/** User re-opens a resolved/closed ticket. */
export async function reopenTicket(formData: FormData): Promise<void> {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");

  const id = String(formData.get("id") ?? "");
  const ticket = await prisma.supportTicket.findUnique({
    where: { id },
    select: { userId: true },
  });
  if (!ticket || ticket.userId !== userId) return;

  await prisma.supportTicket.update({
    where: { id },
    data: { status: "OPEN", closedAt: null },
  });

  revalidatePath(`/support/${id}`);
  revalidatePath("/support");
  revalidatePath("/admin/tickets");
  redirect(`/support/${id}`);
}
