import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  Headset,
  Lock,
  RotateCcw,
  UserRound,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui-kit";
import { SubmitButton } from "@/components/submit-button";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/viewer";
import { faDate } from "@/lib/format";
import {
  categoryLabel,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
  TICKET_STATUS_TONES,
} from "@/lib/support";
import { closeTicketByUser, reopenTicket } from "../actions";
import { UserReplyForm } from "../reply-form";

export default function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<TicketSkeleton />}>
      <TicketContent params={params} />
    </Suspense>
  );
}

async function TicketContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireViewer();

  const ticket = await prisma.supportTicket.findUnique({
    where: { id },
    include: {
      messages: { orderBy: { createdAt: "asc" } },
    },
  });

  if (!ticket || ticket.userId !== user.id) notFound();

  const isClosed = ticket.status === "CLOSED";

  return (
    <AppShell
      title="جزئیات تیکت"
      subtitle={ticket.subject}
      userName={user.name}
      userImage={user.image}
    >
      <div className="mx-auto max-w-3xl">
        <Link
          href="/support"
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-bold text-brand hover:opacity-80"
        >
          <ArrowRight className="size-4" /> بازگشت به تیکت‌ها
        </Link>

        <div className="card p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold leading-7 text-ink">
                {ticket.subject}
              </h2>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
                <span className="rounded-full bg-surface-2 px-2 py-0.5 font-semibold">
                  {categoryLabel(ticket.category)}
                </span>
                <span>ساخته‌شده در {faDate(ticket.createdAt)}</span>
                <span>· اولویت {TICKET_PRIORITY_LABELS[ticket.priority]}</span>
              </p>
            </div>
            <Badge tone={TICKET_STATUS_TONES[ticket.status]}>
              {TICKET_STATUS_LABELS[ticket.status]}
            </Badge>
          </div>
        </div>

        {/* Message thread */}
        <ul className="mt-4 space-y-3">
          {ticket.messages.map((m) => {
            const mine = !m.isAdmin;
            return (
              <li key={m.id} className={mine ? "" : ""}>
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
                          <UserRound className="size-3.5 text-muted" /> شما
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
            );
          })}
        </ul>

        {/* Reply or closed state */}
        <div className="card mt-4 p-5 sm:p-6">
          {isClosed ? (
            <div className="text-center">
              <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-surface-2 text-muted">
                <Lock className="size-5" />
              </span>
              <p className="mt-3 text-sm font-bold text-ink">این تیکت بسته شده است</p>
              <p className="mt-1 text-xs text-muted">
                اگر همچنان به کمک نیاز داری می‌توانی آن را دوباره باز کنی.
              </p>
              <form action={reopenTicket} className="mt-4 inline-block">
                <input type="hidden" name="id" value={ticket.id} />
                <SubmitButton
                  pendingText="در حال بازکردن…"
                  className="inline-flex items-center gap-2 rounded-2xl bg-brand px-5 py-2.5 text-sm font-bold text-on-brand transition-opacity hover:opacity-90"
                >
                  <RotateCcw className="size-4" /> بازکردن دوباره
                </SubmitButton>
              </form>
            </div>
          ) : (
            <>
              <h3 className="mb-3 text-sm font-extrabold text-ink">افزودن پاسخ</h3>
              <UserReplyForm ticketId={ticket.id} />
              <div className="mt-4 border-t border-line pt-4">
                <form action={closeTicketByUser}>
                  <input type="hidden" name="id" value={ticket.id} />
                  <SubmitButton
                    pendingText="در حال بستن…"
                    className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2 text-xs font-bold text-muted transition-colors hover:text-ink"
                  >
                    <Lock className="size-3.5" /> بستن تیکت
                  </SubmitButton>
                </form>
              </div>
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}

function TicketSkeleton() {
  return (
    <div className="min-h-dvh pb-28">
      <div className="mx-auto w-full max-w-3xl px-4 pt-5 sm:px-6 lg:pt-8">
        <div className="h-24 animate-pulse rounded-card bg-surface-2" />
        <div className="mt-4 space-y-3">
          {[0, 1].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-card bg-surface-2" />
          ))}
        </div>
        <div className="mt-4 h-40 animate-pulse rounded-card bg-surface-2" />
      </div>
    </div>
  );
}
