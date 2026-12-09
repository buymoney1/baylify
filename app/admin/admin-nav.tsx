"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  FileText,
  Percent,
  Wallet,
  Settings,
  ClipboardList,
  BarChart3,
  Sparkles,
  CreditCard,
  Layers,
  MessageSquareText,
  LifeBuoy,
  type LucideIcon,
} from "lucide-react";

type AdminTab = { href: string; label: string; icon: LucideIcon };

// Icons live on the client so the server layout never passes component
// references across the server→client boundary.
const TABS: AdminTab[] = [
  { href: "/admin/partners", label: "داشبورد", icon: LayoutDashboard },
  { href: "/admin/partners/applications", label: "درخواست‌ها", icon: ClipboardList },
  { href: "/admin/partners/contracts", label: "قراردادها", icon: FileText },
  { href: "/admin/partners/commission-rules", label: "کمیسیون", icon: Percent },
  { href: "/admin/partners/payouts", label: "تسویه‌ها", icon: Wallet },
  { href: "/admin/partners/reports", label: "گزارش‌ها", icon: BarChart3 },
  { href: "/admin/partners/settings", label: "تنظیمات", icon: Settings },
  { href: "/admin/payments", label: "پرداخت", icon: CreditCard },
  { href: "/admin/subscriptions", label: "اشتراک‌ها", icon: Layers },
  { href: "/admin/sms", label: "پیامک", icon: MessageSquareText },
  { href: "/admin/tickets", label: "تیکت‌ها", icon: LifeBuoy },
  { href: "/admin/ai-settings", label: "هوش مصنوعی", icon: Sparkles },
];

export function AdminNav({ allowed }: { allowed: string[] }) {
  const pathname = usePathname();
  const items = TABS.filter((t) => allowed.includes(t.href));
  return (
    <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
      {items.map((item) => {
        const active =
          pathname === item.href || (item.href !== "/admin/partners" && pathname.startsWith(item.href));
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-colors ${
              active ? "bg-brand text-on-brand" : "bg-surface-2 text-muted hover:text-ink"
            }`}
          >
            <Icon className="size-4" />
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}
