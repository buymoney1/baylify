import type { ReactNode } from "react";
import { Suspense } from "react";
import Link from "next/link";
import { Bell, User } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { BottomNav } from "@/components/bottom-nav";
import { ThemeToggle } from "@/components/theme-toggle";
import { PartnerHeaderLink } from "@/components/partner-header-link";

/**
 * Shared chrome for authenticated user pages: sticky header + bottom nav.
 * Must be rendered inside a <Suspense> boundary (BottomNav uses usePathname).
 */
export function AppShell({
  title,
  subtitle,
  userName,
  userImage,
  unread,
  children,
}: {
  title?: string;
  subtitle?: string;
  userName?: string | null;
  userImage?: string | null;
  unread?: number;
  children: ReactNode;
}) {
  return (
    <div className="min-h-dvh pb-28 lg:pb-12">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/85 backdrop-blur-lg">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/" className="flex items-center gap-2.5" aria-label="Bylify">
              <BrandLogo />
            </Link>
            {title ? (
              <div className="min-w-0 leading-tight">
                {subtitle ? <p className="text-[11px] text-muted">{subtitle}</p> : null}
                <h1 className="max-w-[10rem] truncate text-base font-extrabold text-ink sm:max-w-none">
                  {title}
                </h1>
              </div>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <Suspense fallback={null}>
              <PartnerHeaderLink />
            </Suspense>
            <ThemeToggle />
            <Link
              href="/notifications"
              aria-label="اعلان‌ها"
              className="relative grid size-10 place-items-center rounded-full border border-line bg-surface text-ink transition-colors hover:bg-surface-2"
            >
              <Bell className="size-[18px]" strokeWidth={1.9} />
              {unread && unread > 0 ? (
                <span className="absolute -end-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] font-bold text-on-brand">
                  {unread > 9 ? "۹+" : unread}
                </span>
              ) : null}
            </Link>
            <Link href="/profile" aria-label="پروفایل">
              {userImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={userImage} alt={userName ?? "کاربر"} className="size-10 rounded-full object-cover ring-2 ring-surface" />
              ) : (
                <span className="grid size-10 place-items-center rounded-full bg-brand-soft text-sm font-extrabold text-brand ring-2 ring-surface">
                  {userName?.slice(0, 1) ?? <User className="size-4" />}
                </span>
              )}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pt-5 sm:px-6 lg:px-8 lg:pt-8">
        {children}
      </main>

      <BottomNav />
    </div>
  );
}
