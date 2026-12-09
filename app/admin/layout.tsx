import type { ReactNode } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  House,
} from "lucide-react";
import { requireAdmin, can, PERMISSIONS } from "@/lib/admin-auth";
import { ThemeToggle } from "@/components/theme-toggle";
import { AdminNav } from "./admin-nav";

export const instant = false;

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const ctx = await requireAdmin();

  const nav: { href: string; perm: (typeof PERMISSIONS)[keyof typeof PERMISSIONS] }[] = [
    { href: "/admin/partners", perm: PERMISSIONS.partnersView },
    { href: "/admin/partners/applications", perm: PERMISSIONS.partnersApplications },
    { href: "/admin/partners/contracts", perm: PERMISSIONS.partnersContracts },
    { href: "/admin/partners/commission-rules", perm: PERMISSIONS.partnersCommissions },
    { href: "/admin/partners/payouts", perm: PERMISSIONS.partnersPayouts },
    { href: "/admin/partners/reports", perm: PERMISSIONS.partnersReports },
    { href: "/admin/partners/settings", perm: PERMISSIONS.partnersSettings },
  ];
  const allowed = nav.filter((entry) => can(ctx, entry.perm)).map((entry) => entry.href);
  // AI planner settings + billing surfaces are available to any admin.
  allowed.push(
    "/admin/ai-settings",
    "/admin/payments",
    "/admin/subscriptions",
    "/admin/sms",
    "/admin/tickets",
  );

  return (
    <div className="min-h-dvh bg-canvas pb-16">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/85 backdrop-blur-lg">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/admin/partners" className="grid size-9 place-items-center rounded-xl bg-brand text-on-brand" aria-label="پنل مدیریت">
              <ShieldCheck className="size-4" />
            </Link>
            <div className="leading-tight">
              <p className="text-[11px] text-muted">پنل مدیریت ورزام</p>
              <h1 className="text-sm font-extrabold text-ink">مدیریت</h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link
              href="/"
              aria-label="سایت"
              className="grid size-9 place-items-center rounded-full border border-line bg-surface text-ink hover:bg-surface-2"
            >
              <House className="size-4" />
            </Link>
          </div>
        </div>
        <div className="mx-auto w-full max-w-6xl px-4 pb-3 sm:px-6">
          <AdminNav allowed={allowed} />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
