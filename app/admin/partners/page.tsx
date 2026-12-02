import Link from "next/link";
import {
  Users,
  UserCheck,
  ClipboardList,
  FileSignature,
  MousePointerClick,
  UserPlus,
  ShoppingBag,
  Wallet,
  BadgePercent,
  TrendingUp,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireAdmin, PERMISSIONS } from "@/lib/admin-auth";
import { connection } from "next/server";
import { StatCard, SectionCard, Badge, MiniBarChart, TabLink } from "@/components/ui-kit";
import { PARTNER_STATUS_LABEL, PARTNER_STATUS_TONE, toman } from "@/lib/affiliate-labels";
import { faDate } from "@/lib/format";


function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function salesChartData(sales: { createdAt: Date }[]) {
  const dayMap = new Map<string, number>();
  for (let i = 13; i >= 0; i--) {
    const d = startOfDay(new Date(Date.now() - i * 86_400_000));
    dayMap.set(d.toISOString(), 0);
  }
  for (const s of sales) {
    const key = startOfDay(s.createdAt).toISOString();
    if (dayMap.has(key)) dayMap.set(key, (dayMap.get(key) ?? 0) + 1);
  }
  return Array.from(dayMap.entries()).map(([key, value]) => ({
    label: new Intl.DateTimeFormat("fa-IR", { day: "numeric" }).format(new Date(key)),
    value,
  }));
}

function last14DaysStart() {
  return new Date(Date.now() - 14 * 86_400_000);
}

export default async function AdminPartnersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  await connection();
  await requireAdmin(PERMISSIONS.partnersView);
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const statusFilter = sp.status ?? "";
  const page = Math.max(1, Number(sp.page ?? "1") || 1);
  const pageSize = 12;

  const [
    totalPartners,
    activePartners,
    newApplications,
    signedContracts,
    totalClicks,
    totalSignups,
    totalSales,
    commissions,
    openPayouts,
    salesAgg,
    allSales,
  ] = await Promise.all([
    prisma.partnerProfile.count(),
    prisma.partnerProfile.count({ where: { status: "ACTIVE" } }),
    prisma.partnerApplication.count({ where: { status: "PENDING" } }),
    prisma.partnerContractSignature.count(),
    prisma.referralClick.count(),
    prisma.referralAttribution.count(),
    prisma.affiliateSale.count(),
    prisma.partnerCommission.findMany({ select: { amountToman: true, status: true } }),
    prisma.partnerPayoutRequest.count({ where: { status: { in: ["PENDING", "UNDER_REVIEW", "APPROVED", "PROCESSING"] } } }),
    prisma.affiliateSale.aggregate({ _sum: { grossToman: true } }),
    prisma.affiliateSale.findMany({ where: { createdAt: { gte: last14DaysStart() } }, select: { createdAt: true } }),
  ]);

  const totalCommission = commissions.filter((c) => c.status !== "REJECTED" && c.status !== "REVERSED").reduce((a, c) => a + c.amountToman, 0);
  const paidCommission = commissions.filter((c) => c.status === "PAID").reduce((a, c) => a + c.amountToman, 0);
  const pendingCommission = commissions.filter((c) => c.status === "PENDING" || c.status === "APPROVED").reduce((a, c) => a + c.amountToman, 0);

  // 14-day sales chart
  const chart = salesChartData(allSales);

  // Partner list with search + filter + pagination
  const where = {
    ...(statusFilter ? { status: statusFilter as never } : {}),
    ...(q
      ? {
          OR: [
            { firstName: { contains: q, mode: "insensitive" as const } },
            { lastName: { contains: q, mode: "insensitive" as const } },
            { code: { contains: q, mode: "insensitive" as const } },
            { phone: { contains: q } },
          ],
        }
      : {}),
  };
  const [partners, partnerTotal] = await Promise.all([
    prisma.partnerProfile.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.partnerProfile.count({ where }),
  ]);

  const partnerIds = partners.map((p) => p.id);
  const [clicksByPartner, signupsByPartner, salesByPartner, commByPartner] = partnerIds.length
    ? await Promise.all([
        prisma.referralClick.groupBy({ by: ["partnerId"], where: { partnerId: { in: partnerIds } }, _count: { _all: true } }),
        prisma.referralAttribution.groupBy({ by: ["partnerId"], where: { partnerId: { in: partnerIds } }, _count: { _all: true } }),
        prisma.affiliateSale.groupBy({ by: ["partnerId"], where: { partnerId: { in: partnerIds } }, _count: { _all: true }, _sum: { grossToman: true } }),
        prisma.partnerCommission.groupBy({ by: ["partnerId"], where: { partnerId: { in: partnerIds } }, _sum: { amountToman: true } }),
      ])
    : [[], [], [], []];

  const clickMap = new Map(clicksByPartner.map((c) => [c.partnerId, c._count._all]));
  const signupMap = new Map(signupsByPartner.map((c) => [c.partnerId, c._count._all]));
  const saleMap = new Map(salesByPartner.map((c) => [c.partnerId, { count: c._count._all, sum: c._sum.grossToman ?? 0 }]));
  const commMap = new Map(commByPartner.map((c) => [c.partnerId, c._sum.amountToman ?? 0]));

  const totalPages = Math.max(1, Math.ceil(partnerTotal / pageSize));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        <StatCard label="کل پارتنرها" value={toman(totalPartners)} icon={Users} accent />
        <StatCard label="پارتنرهای فعال" value={toman(activePartners)} icon={UserCheck} />
        <StatCard label="درخواست‌های جدید" value={toman(newApplications)} icon={ClipboardList} />
        <StatCard label="قراردادهای امضاشده" value={toman(signedContracts)} icon={FileSignature} />
        <StatCard label="کل کلیک" value={toman(totalClicks)} icon={MousePointerClick} />
        <StatCard label="ثبت‌نام ارجاعی" value={toman(totalSignups)} icon={UserPlus} />
        <StatCard label="فروش موفق" value={toman(totalSales)} icon={ShoppingBag} />
        <StatCard label="مبلغ فروش ارجاعی" value={`${toman(salesAgg._sum.grossToman ?? 0)}`} hint="تومان" icon={Wallet} />
        <StatCard label="کل کمیسیون" value={`${toman(totalCommission)}`} hint="تومان" icon={BadgePercent} />
        <StatCard label="کمیسیون پرداخت‌شده" value={`${toman(paidCommission)}`} hint="تومان" icon={Wallet} />
        <StatCard label="کمیسیون در انتظار" value={`${toman(pendingCommission)}`} hint="تومان" icon={TrendingUp} />
        <StatCard label="تسویه‌های باز" value={toman(openPayouts)} icon={Wallet} />
      </div>

      <SectionCard title="فروش روزانه (۱۴ روز اخیر)">
        <MiniBarChart data={chart} formatValue={(v) => `${toman(v)} فروش`} />
      </SectionCard>

      <SectionCard
        title="پارتنرها"
        action={<Link href="/admin/partners/applications" className="text-xs font-bold text-brand">درخواست‌ها</Link>}
      >
        <form className="mb-4 flex flex-wrap items-center gap-2" action="/admin/partners">
          <input
            name="q"
            defaultValue={q}
            placeholder="جستجوی نام، کد، موبایل…"
            className="min-w-0 flex-1 rounded-2xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink outline-none focus:border-brand"
          />
          <select name="status" defaultValue={statusFilter} className="rounded-2xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink">
            <option value="">همه وضعیت‌ها</option>
            <option value="ACTIVE">فعال</option>
            <option value="PENDING">در انتظار امضا</option>
            <option value="SUSPENDED">تعلیق</option>
            <option value="TERMINATED">خاتمه</option>
          </select>
          <button type="submit" className="rounded-2xl bg-brand px-4 py-2 text-xs font-bold text-on-brand">اعمال</button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-line text-[11px] text-muted">
                <th className="py-2 text-start font-medium">نام</th>
                <th className="py-2 text-start font-medium">کد</th>
                <th className="py-2 text-start font-medium">موبایل</th>
                <th className="py-2 text-start font-medium">عضویت</th>
                <th className="py-2 text-start font-medium">وضعیت</th>
                <th className="py-2 text-start font-medium">کلیک</th>
                <th className="py-2 text-start font-medium">ثبت‌نام</th>
                <th className="py-2 text-start font-medium">فروش</th>
                <th className="py-2 text-start font-medium">کمیسیون</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {partners.map((p) => {
                const sale = saleMap.get(p.id);
                return (
                  <tr key={p.id} className="hover:bg-surface-2/50">
                    <td className="py-2.5">
                      <Link href={`/admin/partners/${p.id}`} className="font-bold text-ink hover:text-brand">
                        {p.firstName} {p.lastName}
                      </Link>
                    </td>
                    <td className="py-2.5 font-mono text-xs text-muted" dir="ltr">{p.code}</td>
                    <td className="py-2.5 tnum text-xs text-muted" dir="ltr">{p.phone ?? "—"}</td>
                    <td className="py-2.5 text-xs text-muted">{faDate(p.createdAt)}</td>
                    <td className="py-2.5">
                      <Badge tone={PARTNER_STATUS_TONE[p.status]}>{PARTNER_STATUS_LABEL[p.status]}</Badge>
                    </td>
                    <td className="py-2.5 tnum text-xs">{toman(clickMap.get(p.id) ?? 0)}</td>
                    <td className="py-2.5 tnum text-xs">{toman(signupMap.get(p.id) ?? 0)}</td>
                    <td className="py-2.5 tnum text-xs">{toman(sale?.count ?? 0)}</td>
                    <td className="py-2.5 tnum text-xs font-bold text-ink">{toman(commMap.get(p.id) ?? 0)}</td>
                  </tr>
                );
              })}
              {!partners.length ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-xs text-muted">پارتنری یافت نشد.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        {totalPages > 1 ? (
          <div className="mt-4 flex items-center justify-center gap-2">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
              <TabLink key={n} href={`/admin/partners?page=${n}${q ? `&q=${encodeURIComponent(q)}` : ""}${statusFilter ? `&status=${statusFilter}` : ""}`} active={n === page}>
                {toman(n)}
              </TabLink>
            ))}
          </div>
        ) : null}
      </SectionCard>
    </div>
  );
}
