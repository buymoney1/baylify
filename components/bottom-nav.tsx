"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChartColumn,
  Dumbbell,
  House,
  LibraryBig,
  User,
  type LucideIcon,
} from "lucide-react";

type Tab = { href: string; label: string; icon: LucideIcon };

const TABS: Tab[] = [
  { href: "/", label: "خانه", icon: House },
  { href: "/program", label: "برنامه", icon: Dumbbell },
  { href: "/stats", label: "آمار", icon: ChartColumn },
  { href: "/exercises", label: "حرکات", icon: LibraryBig },
  { href: "/profile", label: "پروفایل", icon: User },
];

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="ناوبری اصلی"
      className="fixed inset-x-0 bottom-0 z-40 px-3 pb-safe lg:hidden"
    >
      <ul className="mx-auto mb-2 flex max-w-md items-stretch justify-between gap-0.5 rounded-[1.75rem] border border-line bg-surface/95 p-1.5 shadow-[0_-8px_40px_-16px_rgba(16,64,48,0.35)] backdrop-blur-lg">
        {TABS.map((tab) => {
          const active = pathname === tab.href;
          const Icon = tab.icon;
          return (
            <li key={tab.href} className="flex-1">
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-1 rounded-2xl px-1 py-2 text-[11px] font-medium transition-colors ${
                  active
                    ? "bg-brand-soft text-brand"
                    : "text-muted hover:text-ink"
                }`}
              >
                <Icon className="size-5" strokeWidth={active ? 2.4 : 1.8} />
                <span>{tab.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function DesktopNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="ناوبری اصلی" className="hidden lg:block">
      <ul className="flex items-center gap-1 rounded-full border border-line bg-surface p-1">
        {TABS.map((tab) => {
          const active = pathname === tab.href;
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`block rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-brand text-on-brand"
                    : "text-muted hover:text-ink"
                }`}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
