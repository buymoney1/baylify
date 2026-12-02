import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, BadgePercent } from "lucide-react";
import { requirePartner } from "@/lib/partner";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui-kit";
import { PARTNER_STATUS_LABEL, PARTNER_STATUS_TONE } from "@/lib/affiliate-labels";
import { PartnerNav } from "./partner-nav";

export const instant = false;

export default async function PartnerLayout({ children }: { children: ReactNode }) {
  const { partner } = await requirePartner();

  return (
    <div className="min-h-dvh bg-canvas pb-16">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/85 backdrop-blur-lg">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" aria-label="خانه" className="grid size-9 place-items-center rounded-xl bg-brand text-on-brand">
              <BadgePercent className="size-4" />
            </Link>
            <div className="leading-tight">
              <p className="text-[11px] text-muted">پنل همکاری در فروش</p>
              <h1 className="text-sm font-extrabold text-ink">
                {partner.firstName} {partner.lastName}
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone={PARTNER_STATUS_TONE[partner.status]}>
              {PARTNER_STATUS_LABEL[partner.status]}
            </Badge>
            <ThemeToggle />
            <Link
              href="/"
              aria-label="بازگشت"
              className="grid size-9 place-items-center rounded-full border border-line bg-surface text-ink hover:bg-surface-2"
            >
              <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
        <div className="mx-auto w-full max-w-5xl px-4 pb-3 sm:px-6">
          <PartnerNav />
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
