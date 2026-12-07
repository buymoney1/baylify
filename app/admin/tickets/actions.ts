"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import type { TicketPriority, TicketStatus } from "@prisma/client";

export type AdminTicketFormState = { error?: string; ok?: boolean } | null;

const VALID_STATUSES: TicketStatus[] = [
  "OPEN",
  "IN_PROGRESS",
  "WAITING_FOR_USER",
  "RESOLVED",
  "CLOSED",
];

const VALID_PRIORITIES: TicketPriority[] = ["LOW", "NORMAL", "HIGH", "URGENT"];

function touch(id: string) {
  revalidatePath(`/admin/tickets/${id}`);
  revalidatePath("/admin/tickets");
  revalidatePath("/support");
  revalidatePath(`/support/${id}`);
}

/** Staff reply to a ticket. Moves the ticket to "waiting for user". */
export async function adminReply(
  _prev: AdminTicketFormState,
  formData: FormData,
): Promise<AdminTicketFormState> {
  const ctx = await requireAdmin();

  const id = String(formData.get("id") ?? "");
  const message = String(formData.get("message") ?? "").trim();

  if (message.length < 2 || message.length > 4000) {
    return { error: "متن پاسخ باید بین ۲ تا ۴۰۰۰ کاراکتر باشد." };
  }

  const ticket = await prisma.supportTicket.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!ticket) return { error: "تیکت پیدا نشد." };

  await prisma.supportMessage.create({
    data: { ticketId: id, senderId: ctx.userId, isAdmin: true, message },
  });

  await prisma.supportTicket.update({
    where: { id },
    data: { status: "WAITING_FOR_USER", closedAt: null },
  });

  touch(id);
  return { ok: true };
}

/** Explicitly set a ticket's status from the admin panel. */
export async function updateTicketStatus(formData: FormData): Promise<void> {
  await requireAdmin();

  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "") as TicketStatus;
  if (!id || !VALID_STATUSES.includes(status)) return;

  await prisma.supportTicket.update({
    where: { id },
    data:
      status === "CLOSED"
        ? { status, closedAt: new Date() }
        : { status, closedAt: null },
  });

  touch(id);
}

/** Set a ticket's priority. */
export async function updateTicketPriority(formData: FormData): Promise<void> {
  await requireAdmin();

  const id = String(formData.get("id") ?? "");
  const priority = String(formData.get("priority") ?? "") as TicketPriority;
  if (!id || !VALID_PRIORITIES.includes(priority)) return;

  await prisma.supportTicket.update({ where: { id }, data: { priority } });
  touch(id);
}
