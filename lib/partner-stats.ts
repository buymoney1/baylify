import { prisma } from "./prisma";
import { computePartnerBalances, bpsToPercent } from "./affiliate";
import type { CommissionStatus } from "@prisma/client";

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export type PartnerStats = {
  balances: Awaited<ReturnType<typeof computePartnerBalances>>;
  clicks: number;
  signups: number;
  buyers: number;
  salesCount: number;
  conversionRate: number; // buyers / clicks
  commissionPercent: number;
  chart: { label: string; value: number }[];
  recentSales: {
    id: string;
    date: Date;
    planTitle: string;
    grossToman: number;
    ratePercent: number;
    commissionToman: number;
    status: CommissionStatus;
  }[];
};

export async function getPartnerStats(partnerId: string, rateBps: number): Promise<PartnerStats> {
  const since = new Date(Date.now() - 14 * 86_400_000);

  const [balances, clicks, signups, sales, commissions, plans, recentCommissions, recentSalesRows] =
    await Promise.all([
      computePartnerBalances(partnerId),
      prisma.referralClick.count({ where: { partnerId } }),
      prisma.referralAttribution.count({ where: { partnerId } }),
      prisma.affiliateSale.findMany({
        where: { partnerId },
        select: { userId: true, grossToman: true, createdAt: true },
      }),
      prisma.partnerCommission.findMany({
        where: { partnerId, createdAt: { gte: since }, status: { notIn: ["REJECTED", "REVERSED"] } },
        select: { amountToman: true, createdAt: true },
      }),
      prisma.subscriptionPlan.findMany({ select: { id: true, title: true } }),
      prisma.partnerCommission.findMany({
        where: { partnerId },
        select: { saleId: true, rateBps: true, amountToman: true, status: true },
      }),
      prisma.affiliateSale.findMany({
        where: { partnerId },
        orderBy: { createdAt: "desc" },
        take: 15,
        select: { id: true, createdAt: true, planId: true, grossToman: true },
      }),
    ]);

  const buyers = new Set(sales.map((s) => s.userId)).size;
  const salesCount = sales.length;
  const conversionRate = clicks > 0 ? Math.round((buyers / clicks) * 1000) / 10 : 0;

  const planMap = new Map(plans.map((p) => [p.id, p.title]));
  const commissionBySale = new Map(recentCommissions.map((c) => [c.saleId, c]));

  // 14-day chart
  const dayMap = new Map<string, number>();
  for (let i = 13; i >= 0; i--) {
    const d = startOfDay(new Date(Date.now() - i * 86_400_000));
    dayMap.set(d.toISOString(), 0);
  }
  for (const c of commissions) {
    const key = startOfDay(c.createdAt).toISOString();
    if (dayMap.has(key)) dayMap.set(key, (dayMap.get(key) ?? 0) + c.amountToman);
  }
  const chart = Array.from(dayMap.entries()).map(([key, value]) => {
    const d = new Date(key);
    return { label: new Intl.DateTimeFormat("fa-IR", { day: "numeric" }).format(d), value };
  });

  const recentSales = recentSalesRows.map((s) => {
    const c = commissionBySale.get(s.id);
    return {
      id: s.id,
      date: s.createdAt,
      planTitle: s.planId ? planMap.get(s.planId) ?? "اشتراک" : "اشتراک",
      grossToman: s.grossToman,
      ratePercent: c ? bpsToPercent(c.rateBps) : bpsToPercent(rateBps),
      commissionToman: c?.amountToman ?? 0,
      status: (c?.status ?? "PENDING") as CommissionStatus,
    };
  });

  return {
    balances,
    clicks,
    signups,
    buyers,
    salesCount,
    conversionRate,
    commissionPercent: bpsToPercent(rateBps),
    chart,
    recentSales,
  };
}
