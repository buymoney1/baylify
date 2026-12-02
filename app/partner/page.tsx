import { headers } from "next/headers";
import { connection } from "next/server";
import Link from "next/link";
import { BadgePercent, MousePointerClick, UserPlus, ShoppingBag, TrendingUp, Wallet } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requirePartner } from "@/lib/partner";
import { resolveCommissionBps, getAffiliateSettings } from "@/lib/affiliate";
import { getPartnerStats } from "@/lib/partner-stats";
import { StatCard, SectionCard, Badge, EmptyState, MiniBarChart } from "@/components/ui-kit";
import {
  COMMISSION_STATUS_LABEL,
  COMMISSION_STATUS_TONE,
  toman,
} from "@/lib/affiliate-labels";
import { faDate } from "@/lib/format";
import { CopyField } from "./copy-field";
import { PayoutForm } from "./payout-form";


export default async function PartnerDashboardPage() {
  await connection();
  const { partner } = await requirePartner();
  const [rateBps, settings, link] = await Promise.all([
    resolveCommissionBps(partner.id, null),
    getAffiliateSettings(),
    prisma.partnerLink.findFirst({ where: { partnerId: partner.id, isActive: true }, orderBy: { createdAt: "asc" } }),
  ]);
  const stats = await getPartnerStats(partner.id, rateBps);

  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? "http";
  const host = h.get("host") ?? "localhost:3000";
  const code = link?.code ?? partner.code;
  const referralUrl = `${proto}://${host}/r/${code}`;

  if (partner.status !== "ACTIVE") {
    return (
      <SectionCard title="قرارداد همکاری هنوز امضا نشده" description="برای فعال‌سازی لینک و شروع درآمد، قرارداد را امضا کنید.">
        <Link href="/partner/contracts" className="inline-flex rounded-2xl bg-brand px-5 py-3 text-sm font-bold text-on-brand">
          مشاهده و امضای قرارداد
        </Link>
      </SectionCard>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="کل درآمد" value={`${toman(stats.balances.total)}`} hint="تومان" icon={BadgePercent} accent />
        <StatCard label="قابل برداشت" value={toman(stats.balances.withdrawable)} hint="تومان" icon={Wallet} />
        <StatCard label="در انتظار" value={toman(stats.balances.pending)} hint="تومان" icon={TrendingUp} />
        <StatCard label="تسویه‌شده" value={toman(stats.balances.paid)} hint="تومان" icon={Wallet} />
      </div>

      <div className="grid grid-cols-3 gap-3">
        <StatCard label="کلیک" value={toman(stats.clicks)} icon={MousePointerClick} />
        <StatCard label="ثبت‌نام" value={toman(stats.signups)} icon={UserPlus} />
        <StatCard label="فروش" value={toman(stats.salesCount)} icon={ShoppingBag} />
      </div>

      <SectionCard title="لینک معرفی شما" description={`کد معرف: ${code} • نرخ تبدیل ${stats.conversionRate}٪`}>
        <CopyField value={referralUrl} label="لینک معرفی بایلیفای" />
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted">
          <span>کمیسیون فعلی: <b className="text-brand">{stats.commissionPercent}٪</b></span>
          <span>حداقل تسویه: <b className="text-ink">{toman(settings.minPayoutToman)} تومان</b></span>
        </div>
      </SectionCard>

      <div className="grid gap-5 lg:grid-cols-3">
        <SectionCard title="درآمد ۱۴ روز اخیر" className="lg:col-span-2">
          {stats.chart.some((c) => c.value > 0) ? (
            <MiniBarChart data={stats.chart} formatValue={(v) => `${toman(v)} تومان`} />
          ) : (
            <EmptyState icon={TrendingUp} title="هنوز درآمدی ثبت نشده" description="با اشتراک‌گذاری لینک خود اولین فروش را رقم بزنید." />
          )}
        </SectionCard>

        <SectionCard title="درخواست تسویه">
          <PayoutForm
            withdrawable={stats.balances.withdrawable}
            minPayout={settings.minPayoutToman}
            hasBank={Boolean(partner.iban && partner.accountHolder)}
          />
        </SectionCard>
      </div>

      <SectionCard
        title="فروش‌های اخیر"
        action={<Link href="/partner/sales" className="text-xs font-bold text-brand">همه فروش‌ها</Link>}
      >
        {stats.recentSales.length ? (
          <div className="divide-y divide-line">
            {stats.recentSales.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink">{s.planTitle}</p>
                  <p className="text-[11px] text-muted">{faDate(s.date)} • کمیسیون {s.ratePercent}٪</p>
                </div>
                <div className="text-end">
                  <p className="text-sm font-extrabold tnum text-ink">{toman(s.commissionToman)}</p>
                  <Badge tone={COMMISSION_STATUS_TONE[s.status]}>{COMMISSION_STATUS_LABEL[s.status]}</Badge>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState icon={ShoppingBag} title="هنوز فروشی ثبت نشده" />
        )}
      </SectionCard>
    </div>
  );
}
