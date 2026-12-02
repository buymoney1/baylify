import { Suspense } from "react";
import Link from "next/link";
import {
  Bell,
  BellRing,
  CheckCheck,
  CreditCard,
  LifeBuoy,
  Sparkles,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import type { NotificationType } from "@prisma/client";
import { AppShell } from "@/components/app-shell";
import { faRelativeDate } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/viewer";
import { SubmitButton } from "@/components/submit-button";
import { markAllNotificationsRead, markNotificationRead } from "./actions";

const TYPE_ICON: Record<NotificationType, LucideIcon> = {
  WORKOUT_REMINDER: BellRing,
  PROGRAM_READY: Sparkles,
  SUBSCRIPTION: CreditCard,
  SYSTEM: Bell,
  SUPPORT: LifeBuoy,
  ACHIEVEMENT: Trophy,
};

export default function NotificationsPage() {
  return (
    <Suspense fallback={<NotificationsSkeleton />}>
      <NotificationsContent />
    </Suspense>
  );
}

async function NotificationsContent() {
  const user = await requireViewer();

  const [notifications, unread] = await Promise.all([
    prisma.userNotification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.userNotification.count({ where: { userId: user.id, isRead: false } }),
  ]);

  return (
    <AppShell
      title="اعلان‌ها"
      subtitle={unread > 0 ? `${unread} اعلان خوانده‌نشده` : "همه خوانده شده"}
      userName={user.name}
      userImage={user.image}
      unread={unread}
    >
      {notifications.length === 0 ? (
        <div className="card grid place-items-center p-10 text-center">
          <span className="grid size-14 place-items-center rounded-3xl bg-brand-soft text-brand">
            <Bell className="size-7" />
          </span>
          <h2 className="mt-4 text-xl font-extrabold text-ink">اعلانی نداری</h2>
          <p className="mt-2 max-w-sm text-sm leading-6 text-muted">
            یادآورها، رکوردها و خبرهای برنامه‌ات اینجا نمایش داده می‌شوند.
          </p>
          <Link href="/" className="mt-5 text-sm font-bold text-brand hover:opacity-80">
            بازگشت به خانه
          </Link>
        </div>
      ) : (
        <>
          {unread > 0 ? (
            <form action={markAllNotificationsRead} className="mb-3 flex justify-end">
              <SubmitButton
                pendingText="در حال ثبت…"
                className="flex items-center gap-1.5 rounded-full bg-brand-soft px-4 py-2 text-xs font-bold text-brand transition hover:opacity-80"
              >
                <CheckCheck className="size-4" /> خواندن همه
              </SubmitButton>
            </form>
          ) : null}

          <ul className="space-y-2">
            {notifications.map((n) => {
              const Icon = TYPE_ICON[n.type] ?? Bell;
              return (
                <li key={n.id}>
                  <div
                    className={`card flex items-start gap-3 p-4 ${n.isRead ? "" : "border-brand/40 bg-brand-soft/40"}`}
                  >
                    <span
                      className={`mt-0.5 grid size-10 shrink-0 place-items-center rounded-2xl ${
                        n.isRead ? "bg-surface-2 text-muted" : "bg-brand text-on-brand"
                      }`}
                    >
                      <Icon className="size-5" strokeWidth={1.9} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className={`text-sm ${n.isRead ? "font-semibold text-ink" : "font-extrabold text-ink"}`}>
                          {n.title}
                        </p>
                        <span className="shrink-0 text-[11px] text-muted">{faRelativeDate(n.createdAt)}</span>
                      </div>
                      <p className="mt-1 text-xs leading-5 text-muted">{n.body}</p>
                      {!n.isRead ? (
                        <form action={markNotificationRead} className="mt-2">
                          <input type="hidden" name="id" value={n.id} />
                          <SubmitButton
                            pendingText="…"
                            className="text-[11px] font-bold text-brand hover:opacity-80"
                          >
                            علامت‌گذاری به‌عنوان خوانده‌شده
                          </SubmitButton>
                        </form>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </AppShell>
  );
}

function NotificationsSkeleton() {
  return (
    <div className="min-h-dvh pb-28">
      <div className="mx-auto w-full max-w-6xl px-4 pt-5 sm:px-6 lg:px-8 lg:pt-8">
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-card bg-surface-2" />
          ))}
        </div>
      </div>
    </div>
  );
}
