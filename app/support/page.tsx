import { Suspense } from "react";
import Link from "next/link";
import { ChevronLeft, LifeBuoy, MessageSquareText, Plus } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui-kit";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/viewer";
import { faDate, faNum } from "@/lib/format";
import {
  categoryLabel,
  TICKET_STATUS_LABELS,
  TICKET_STATUS_TONES,
} from "@/lib/support";
import { NewTicketForm } from "./new-ticket-form";

export default function SupportPage() {
  return (
    <Suspense fallback={<SupportSkeleton />}>
      <SupportContent />
    </Suspense>
  );
}

async function SupportContent() {
  const user = await requireViewer();

  const tickets = await prisma.supportTicket.findMany({
    where: { userId: user.id },
    orderBy: { updatedAt: "desc" },
    take: 50,
    include: {
      messages: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { message: true, createdAt: true, isAdmin: true },
      },
      _count: { select: { messages: true } },
    },
  });

  return (
    <AppShell
      title="پشتیبانی"
      subtitle="تیکت‌های پشتیبانی"
      userName={user.name}
      userImage={user.image}
    >
      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        {/* Ticket list */}
        <section className="min-w-0">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-ink">
              <LifeBuoy className="size-5 text-brand" /> تیکت‌های من
            </h2>
            <span className="text-xs text-muted">{faNum(tickets.length)} تیکت</span>
          </div>

          {tickets.length === 0 ? (
            <div className="card grid place-items-center p-10 text-center">
              <span className="grid size-14 place-items-center rounded-3xl bg-brand-soft text-brand">
                <MessageSquareText className="size-7" />
              </span>
              <h3 className="mt-4 text-lg font-extrabold text-ink">هنوز تیکتی نداری</h3>
              <p className="mt-2 max-w-sm text-sm leading-6 text-muted">
                اگر سوال یا مشکلی دربارهٔ حساب، اشتراک یا تمرین داری، از فرم کنار
                (یا پایین در موبایل) تیکت جدید بساز.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {tickets.map((t) => {
                const last = t.messages[0];
                return (
                  <li key={t.id}>
                    <Link
                      href={`/support/${t.id}`}
                      className="card flex items-start gap-3 p-4 transition-colors hover:border-brand/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="min-w-0 truncate text-sm font-extrabold text-ink">
                            {t.subject}
                          </p>
                          <Badge tone={TICKET_STATUS_TONES[t.status]}>
                            {TICKET_STATUS_LABELS[t.status]}
                          </Badge>
                        </div>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted">
                          <span className="rounded-full bg-surface-2 px-2 py-0.5 font-semibold">
                            {categoryLabel(t.category)}
                          </span>
                          <span>{faDate(t.createdAt)}</span>
                          <span>· {faNum(t._count.messages)} پیام</span>
                        </p>
                        {last ? (
                          <p className="mt-1.5 line-clamp-1 text-xs leading-5 text-muted">
                            {last.isAdmin ? "پشتیبانی: " : "شما: "}
                            {last.message}
                          </p>
                        ) : null}
                      </div>
                      <ChevronLeft className="mt-1 size-4 shrink-0 text-muted" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* New ticket */}
        <section className="card min-w-0 p-5 lg:sticky lg:top-24 lg:self-start">
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-ink">
            <Plus className="size-5 text-brand" /> تیکت جدید
          </h2>
          <p className="mb-4 mt-1 text-xs leading-5 text-muted">
            هرچه دقیق‌تر توضیح دهی، سریع‌تر راهنمایی‌ات می‌کنیم.
          </p>
          <NewTicketForm />
        </section>
      </div>
    </AppShell>
  );
}

function SupportSkeleton() {
  return (
    <div className="min-h-dvh pb-28">
      <div className="mx-auto w-full max-w-6xl px-4 pt-5 sm:px-6 lg:px-8 lg:pt-8">
        <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-card bg-surface-2" />
            ))}
          </div>
          <div className="h-72 animate-pulse rounded-card bg-surface-2" />
        </div>
      </div>
    </div>
  );
}
