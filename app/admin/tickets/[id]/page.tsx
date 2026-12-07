import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Headset, Phone, UserRound } from "lucide-react";
import { requireAdmin } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui-kit";
import { faDate } from "@/lib/format";
import {
  CREATOR_ROLE_LABELS,
  CREATOR_ROLE_TONES,
  TICKET_STATUS_LABELS,
  TICKET_STATUS_TONES,
  categoryLabel,
  resolveCreatorRole,
} from "@/lib/support";
import {
  AdminReplyForm,
  PriorityControl,
  StatusControl,
} from "../admin-ticket-forms";

export const instant = false;

export default async function AdminTicketDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;

  const ticket = await prisma.supportTicket.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, name: true, phone: true, email: true } },
      messages: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!ticket) notFound();

  const role = await resolveCreatorRole(ticket.userId);

  return (
    <div className="space-y-4">
      <Link
        href="/admin/tickets"
        className="inline-flex items-center gap-1.5 text-sm font-bold text-brand hover:opacity-80"
      >
        <ArrowRight className="size-4" /> بازگشت به تیکت‌ها
      </Link>

      {/* Ticket header + controls */}
      <section className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-extrabold leading-7 text-ink">
                {ticket.subject}
              </h2>
              <Badge tone={TICKET_STATUS_TONES[ticket.status]}>
                {TICKET_STATUS_LABELS[ticket.status]}
              </Badge>
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
              <span className="rounded-full bg-surface-2 px-2 py-0.5 font-semibold">
                {categoryLabel(ticket.category)}
              </span>
              <span>ساخته‌شده در {faDate(ticket.createdAt)}</span>
              <span>· آخرین به‌روزرسانی {faDate(ticket.updatedAt)}</span>
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-surface-2 px-3.5 py-3">
          <span className="grid size-9 place-items-center rounded-xl bg-brand-soft text-brand">
            <UserRound className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-ink">
                {ticket.user?.name || "کاربر"}
              </span>
              <Badge tone={CREATOR_ROLE_TONES[role]}>
                {CREATOR_ROLE_LABELS[role]}
              </Badge>
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-muted">
              {ticket.user?.phone ? (
                <span className="inline-flex items-center gap-1" dir="ltr">
                  <Phone className="size-3" /> {ticket.user.phone}
                </span>
              ) : null}
              {ticket.user?.email ? <span dir="ltr">{ticket.user.email}</span> : null}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-4">
          <StatusControl ticketId={ticket.id} current={ticket.status} />
          <PriorityControl ticketId={ticket.id} current={ticket.priority} />
        </div>
      </section>

      {/* Thread */}
      <ul className="space-y-3">
        {ticket.messages.map((m) => (
          <li key={m.id}>
            <div
              className={`card p-4 ${
                m.isAdmin ? "border-brand/30 bg-brand-soft/30" : ""
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-ink">
                  {m.isAdmin ? (
                    <>
                      <Headset className="size-3.5 text-brand" /> پشتیبانی ورزام
                    </>
                  ) : (
                    <>
                      <UserRound className="size-3.5 text-muted" />{" "}
                      {ticket.user?.name || "کاربر"}
                    </>
                  )}
                </span>
                <span className="shrink-0 text-[11px] text-muted">
                  {faDate(m.createdAt)}
                </span>
              </div>
              <p className="whitespace-pre-wrap break-words text-sm leading-7 text-ink/90">
                {m.message}
              </p>
            </div>
          </li>
        ))}
      </ul>

      {/* Reply */}
      <section className="card p-5">
        <h3 className="mb-3 text-sm font-extrabold text-ink">پاسخ به کاربر</h3>
        <AdminReplyForm ticketId={ticket.id} />
        <p className="mt-3 text-[11px] leading-5 text-muted">
          با ثبت پاسخ، وضعیت تیکت به «در انتظار پاسخ کاربر» تغییر می‌کند.
        </p>
      </section>
    </div>
  );
}
