import Link from "next/link";
import {
  ChevronLeft,
  Clock,
  Inbox,
  LifeBuoy,
  ShieldAlert,
  MessageSquareText,
} from "lucide-react";
import type { Prisma, TicketStatus } from "@prisma/client";
import { requireAdmin } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { Badge, StatCard } from "@/components/ui-kit";
import { faDate, faNum } from "@/lib/format";
import {
  ACTIVE_TICKET_STATUSES,
  CREATOR_ROLE_LABELS,
  CREATOR_ROLE_TONES,
  TICKET_PRIORITY_LABELS,
  TICKET_PRIORITY_TONES,
  TICKET_STATUS_LABELS,
  TICKET_STATUS_TONES,
  categoryLabel,
  resolveCreatorRoles,
} from "@/lib/support";

export const instant = false;

type PageProps = {
  searchParams?: Promise<{ status?: string; priority?: string }>;
};

const STATUS_FILTERS: { key: string | undefined; label: string }[] = [
  { key: undefined, label: "همه" },
  { key: "ACTIVE", label: "در جریان" },
  { key: "OPEN", label: "باز" },
  { key: "IN_PROGRESS", label: "در حال بررسی" },
  { key: "WAITING_FOR_USER", label: "در انتظار کاربر" },
  { key: "RESOLVED", label: "حل‌شده" },
  { key: "CLOSED", label: "بسته" },
];

export default async function AdminTicketsPage({ searchParams }: PageProps) {
  await requireAdmin();
  const sp = searchParams ? await searchParams : undefined;
  const statusParam = sp?.status?.toUpperCase();
  const priorityParam = sp?.priority?.toUpperCase();

  const where: Prisma.SupportTicketWhereInput = {};
  if (statusParam === "ACTIVE") {
    where.status = { in: ACTIVE_TICKET_STATUSES };
  } else if (statusParam) {
    where.status = statusParam as TicketStatus;
  } else if (priorityParam) {
    where.priority = priorityParam as never;
  }

  const [tickets, total, openCount, progressCount, waitingCount, resolvedCount] =
    await Promise.all([
      prisma.supportTicket.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        take: 100,
        include: {
          user: { select: { id: true, name: true, phone: true } },
          _count: { select: { messages: true } },
        },
      }),
      prisma.supportTicket.count(),
      prisma.supportTicket.count({ where: { status: "OPEN" } }),
      prisma.supportTicket.count({ where: { status: "IN_PROGRESS" } }),
      prisma.supportTicket.count({ where: { status: "WAITING_FOR_USER" } }),
      prisma.supportTicket.count({ where: { status: "RESOLVED" } }),
    ]);

  const roles = await resolveCreatorRoles(tickets.map((t) => t.userId));

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="کل تیکت‌ها" value={faNum(total)} icon={Inbox} accent />
        <StatCard label="باز" value={faNum(openCount)} icon={LifeBuoy} />
        <StatCard label="در حال بررسی" value={faNum(progressCount)} icon={Clock} />
        <StatCard label="در انتظار کاربر" value={faNum(waitingCount)} icon={MessageSquareText} />
      </div>

      <section className="card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-ink">تیکت‌های پشتیبانی</h2>
            <p className="mt-1 text-xs text-muted">
              {faNum(resolvedCount)} تیکت حل‌شده · آخرین ۱۰۰ تیکت بر اساس آخرین به‌روزرسانی
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {STATUS_FILTERS.map((f) => {
              const active = f.key === undefined ? !statusParam : f.key === statusParam;
              const href = f.key
                ? `/admin/tickets?status=${f.key}`
                : "/admin/tickets";
              return (
                <Link
                  key={f.label}
                  href={href}
                  className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                    active
                      ? "bg-brand text-on-brand"
                      : "bg-surface-2 text-muted hover:text-ink"
                  }`}
                >
                  {f.label}
                </Link>
              );
            })}
          </div>
        </div>

        {tickets.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
            <MessageSquareText className="mx-auto mb-2 size-6" />
            تیکتی با این فیلتر یافت نشد.
          </div>
        ) : (
          <ul className="space-y-2">
            {tickets.map((t) => {
              const role = roles.get(t.userId) ?? "USER";
              return (
                <li key={t.id}>
                  <Link
                    href={`/admin/tickets/${t.id}`}
                    className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-3.5 transition-colors hover:border-brand/40"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="min-w-0 truncate text-sm font-extrabold text-ink">
                          {t.subject}
                        </p>
                        <Badge tone={TICKET_STATUS_TONES[t.status]}>
                          {TICKET_STATUS_LABELS[t.status]}
                        </Badge>
                        <Badge tone={TICKET_PRIORITY_TONES[t.priority]}>
                          {TICKET_PRIORITY_LABELS[t.priority]}
                        </Badge>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
                        <Badge tone={CREATOR_ROLE_TONES[role]}>
                          {CREATOR_ROLE_LABELS[role]}
                        </Badge>
                        <span className="font-semibold text-ink/80">
                          {t.user?.name || "کاربر"}
                        </span>
                        {t.user?.phone ? (
                          <span dir="ltr">{t.user.phone}</span>
                        ) : null}
                        <span>· {categoryLabel(t.category)}</span>
                        <span>· {faNum(t._count.messages)} پیام</span>
                        <span>· {faDate(t.updatedAt)}</span>
                      </div>
                    </div>
                    <ChevronLeft className="mt-1 size-4 shrink-0 text-muted" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <p className="flex items-center gap-1.5 text-[11px] text-muted">
        <ShieldAlert className="size-3.5" />
        ارسال پاسخ، تغییر وضعیت و اولویت به‌صورت خودکار ذخیره می‌شوند.
      </p>
    </div>
  );
}
