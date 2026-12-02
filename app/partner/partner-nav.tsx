"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Receipt,
  Wallet,
  FileText,
  Settings,
  type LucideIcon,
} from "lucide-react";

const TABS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/partner", label: "داشبورد", icon: LayoutDashboard },
  { href: "/partner/sales", label: "فروش‌ها", icon: Receipt },
  { href: "/partner/payouts", label: "تسویه", icon: Wallet },
  { href: "/partner/contracts", label: "قرارداد", icon: FileText },
  { href: "/partner/settings", label: "تنظیمات", icon: Settings },
];

export function PartnerNav() {
  const pathname = usePathname();
  return (
    <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
      {TABS.map((tab) => {
        const active = pathname === tab.href;
        const Icon = tab.icon;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-colors ${
              active ? "bg-brand text-on-brand" : "bg-surface-2 text-muted hover:text-ink"
            }`}
          >
            <Icon className="size-4" />
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
