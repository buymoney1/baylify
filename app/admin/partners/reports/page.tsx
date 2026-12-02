import Link from "next/link";
import {
  Download,
  TrendingUp,
  Trophy,
  Wallet,
  ShoppingBag,
  MousePointerClick,
  UserPlus,
  BadgePercent,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireAdmin, PERMISSIONS } from "@/lib/admin-auth";
import { connection } from "next/server";
import { StatCard, SectionCard, Badge, EmptyState, MiniBarChart } from "@/components/ui-kit";
import { PAYOUT_STATUS_LABEL, PAYOUT_STATUS_TONE, toman } from "@/lib/affiliate-labels";
import { faDate } from "@/lib/format";


function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function reportsSince() {
  return new Date(Date.now() - 180 * 86_400_000);
}

function lastSixMonths(): { key: string; label: string }[] {
  const out: { key: string; label: string }[] = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({ key: monthKey(d), label: MONTH_LABEL.format(d) });
  }
  return out;
}

const MONTH_LABEL = new Intl.DateTimeFormat("fa-IR", { month: "short", year: "2-digit" });

export default async function AdminReportsPage() {
  await connection();
  await requireAdmin(PERMISSIONS.partnersReports);

  const since = reportsSince();

  const [sales, commissions, payouts, totalClicks, totalSignups, partners] = await Promise.all([
    prisma.affiliateSale.findMany({ select: { partnerId: true, grossToman: true, createdAt: true } }),
    prisma.partnerCommission.findMany({
      select: { partnerId: true, amountToman: true, status: true, createdAt: true },
    }),
    prisma.partnerPayoutRequest.findMany({
      orderBy: { requestedAt: "desc" },
      take: 100,
      select: { id: true, amountToman: true, status: true, requestedAt: true, partnerId: true },
    }),
    prisma.referralClick.count(),
    prisma.referralAttribution.count(),
    prisma.partnerProfile.findMany({ select: { id: true, firstName: true, lastName: true, code: true, status: true } }),
  ]);

  const partnerMap = new Map(partners.map((p) => [p.id, p]));

  // ---- Monthly sales + commission (last 6 months) ----
  const months = lastSixMonths();
  const salesByMonth = new Map<string, { count: number; gross: number }>();
  const commByMonth = new Map<string, number>();
  for (const m of months) {
    salesByMonth.set(m.key, { count: 0, gross: 0 });
    commByMonth.set(m.key, 0);
  }
  for (const s of sales) {
    if (s.createdAt < since) continue;
    const k = monthKey(s.createdAt);
    const cur = salesByMonth.get(k);
    if (cur) {
      cur.count += 1;
      cur.gross += s.grossToman;
    }
  }
  for (const c of commissions) {
    if (c.createdAt < since) continue;
    if (c.status === "REJECTED" || c.status === "REVERSED") continue;
    const k = monthKey(c.createdAt);
    if (commByMonth.has(k)) commByMonth.set(k, (commByMonth.get(k) ?? 0) + c.amountToman);
  }
  const monthlySalesChart = months.map((m) => ({ label: m.label, value: salesByMonth.get(m.key)?.count ?? 0 }));
  const monthlyGrossChart = months.map((m) => ({ label: m.label, value: Math.round((salesByMonth.get(m.key)?.gross ?? 0) / 1000) }));
  const monthlyCommissionChart = months.map((m) => ({ label: m.label, value: Math.round((commByMonth.get(m.key) ?? 0) / 1000) }));

  // ---- Top partners ----
  const partnerAgg = new Map<string, { sales: number; gross: number; commission: number }>();
  for (const s of sales) {
    const cur = partnerAgg.get(s.partnerId) ?? { sales: 0, gross: 0, commission: 0 };
    cur.sales += 1;
    cur.gross += s.grossToman;
    partnerAgg.set(s.partnerId, cur);
  }
  for (const c of commissions) {
    if (c.status === "REJECTED" || c.status === "REVERSED") continue;
    const cur = partnerAgg.get(c.partnerId) ?? { sales: 0, gross: 0, commission: 0 };
    cur.commission += c.amountToman;
    partnerAgg.set(c.partnerId, cur);
  }
  const topPartners = Array.from(partnerAgg.entries())
    .map(([partnerId, agg]) => ({ partnerId, ...agg, partner: partnerMap.get(partnerId) }))
    .sort((a, b) => b.commission - a.commission)
    .slice(0, 10);

  // ---- Payout summary ----
  const paidTotal = payouts.filter((p) => p.status === "PAID").reduce((a, p) => a + p.amountToman, 0);
  const openTotal = payouts
    .filter((p) => ["PENDING", "UNDER_REVIEW", "APPROVED", "PROCESSING"].includes(p.status))
    .reduce((a, p) => a + p.amountToman, 0);

  const totalGross = sales.reduce((a, s) => a + s.grossToman, 0);
  const conversion = totalClicks > 0 ? (sales.length / totalClicks) * 100 : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-extrabold text-ink">گزارش عملکرد شبکه پارتنرها</h1>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/partners/reports/export?type=partners"
            className="inline-flex items-center gap-1.5 rounded-2xl bg-brand px-3.5 py-2 text-xs font-bold text-on-brand"
          >
            <Download className="size-4" /> CSV پارتنرها
          </Link>
          <Link
            href="/admin/partners/reports/export?type=sales"
            className="inline-flex items-center gap-1.5 rounded-2xl bg-surface-2 px-3.5 py-2 text-xs font-bold text-ink hover:bg-surface-2/70"
          >
            <Download className="size-4" /> CSV فروش‌ها
          </Link>
          <Link
            href="/admin/partners/reports/export?type=commissions"
            className="inline-flex items-center gap-1.5 rounded-2xl bg-surface-2 px-3.5 py-2 text-xs font-bold text-ink hover:bg-surface-2/70"
          >
            <Download className="size-4" /> CSV کمیسیون‌ها
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        <StatCard label="کل فروش ارجاعی" value={`${toman(totalGross)}`} hint="تومان" icon={ShoppingBag} accent />
        <StatCard label="تعداد فروش" value={toman(sales.length)} icon={TrendingUp} />
        <StatCard label="کل کلیک" value={toman(totalClicks)} icon={MousePointerClick} />
        <StatCard label="ثبت‌نام ارجاعی" value={toman(totalSignups)} icon={UserPlus} />
        <StatCard label="نرخ تبدیل" value={`${conversion.toFixed(2)}٪`} hint="فروش به کلیک" icon={BadgePercent} />
        <StatCard label="کمیسیون پرداخت‌شده" value={`${toman(paidTotal)}`} hint="تومان" icon={Wallet} />
        <StatCard label="تسویه در انتظار" value={`${toman(openTotal)}`} hint="تومان" icon={Wallet} />
        <StatCard label="پارتنر فعال" value={toman(partners.filter((p) => p.status === "ACTIVE").length)} icon={Trophy} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="فروش ماهانه" description="تعداد فروش در ۶ ماه اخیر">
          <MiniBarChart data={monthlySalesChart} formatValue={(v) => `${toman(v)} فروش`} />
        </SectionCard>
        <SectionCard title="درآمد ماهانه" description="مبلغ فروش (هزار تومان)">
          <MiniBarChart data={monthlyGrossChart} formatValue={(v) => `${toman(v * 1000)} تومان`} />
        </SectionCard>
        <SectionCard title="کمیسیون ماهانه" description="مبلغ کمیسیون ایجادشده (هزار تومان)">
          <MiniBarChart data={monthlyCommissionChart} formatValue={(v) => `${toman(v * 1000)} تومان`} />
        </SectionCard>

        <SectionCard title="پارتنرهای برتر" description="بر اساس کمیسیون ایجادشده">
          {topPartners.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-sm">
                <thead>
                  <tr className="border-b border-line text-[11px] text-muted">
                    <th className="py-2 text-start font-medium">پارتنر</th>
                    <th className="py-2 text-start font-medium">کد</th>
                    <th className="py-2 text-start font-medium">فروش</th>
                    <th className="py-2 text-start font-medium">کمیسیون</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {topPartners.map((row) => (
                    <tr key={row.partnerId} className="hover:bg-surface-2/50">
                      <td className="py-2.5">
                        <Link href={`/admin/partners/${row.partnerId}`} className="font-bold text-ink hover:text-brand">
                          {row.partner ? `${row.partner.firstName} ${row.partner.lastName}` : "پارتنر"}
                        </Link>
                      </td>
                      <td className="py-2.5 font-mono text-xs text-muted" dir="ltr">{row.partner?.code ?? "—"}</td>
                      <td className="py-2.5 tnum text-xs">{toman(row.sales)}</td>
                      <td className="py-2.5 tnum text-xs font-bold text-ink">{toman(row.commission)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={Trophy} title="هنوز فروشی ثبت نشده است" />
          )}
        </SectionCard>
      </div>

      <SectionCard title="آخرین تسویه‌ها" description="آخرین ۱۰۰ درخواست تسویه">
        {payouts.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-line text-[11px] text-muted">
                  <th className="py-2 text-start font-medium">پارتنر</th>
                  <th className="py-2 text-start font-medium">مبلغ</th>
                  <th className="py-2 text-start font-medium">وضعیت</th>
                  <th className="py-2 text-start font-medium">تاریخ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {payouts.slice(0, 30).map((p) => {
                  const partner = partnerMap.get(p.partnerId);
                  return (
                    <tr key={p.id} className="hover:bg-surface-2/50">
                      <td className="py-2.5 text-xs font-bold text-ink">
                        {partner ? `${partner.firstName} ${partner.lastName}` : "پارتنر"}
                      </td>
                      <td className="py-2.5 tnum text-xs">{toman(p.amountToman)}</td>
                      <td className="py-2.5">
                        <Badge tone={PAYOUT_STATUS_TONE[p.status]}>{PAYOUT_STATUS_LABEL[p.status]}</Badge>
                      </td>
                      <td className="py-2.5 text-xs text-muted">{faDate(p.requestedAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={Wallet} title="درخواست تسویه‌ای ثبت نشده است" />
        )}
      </SectionCard>
    </div>
  );
}
