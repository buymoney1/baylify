import Link from "next/link";
import { Download, Receipt } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requirePartner } from "@/lib/partner";
import { SectionCard, Badge, EmptyState } from "@/components/ui-kit";
import { COMMISSION_STATUS_LABEL, COMMISSION_STATUS_TONE, toman } from "@/lib/affiliate-labels";
import { faDate } from "@/lib/format";


export default async function PartnerSalesPage() {
  const { partner } = await requirePartner();

  const [commissions, plans] = await Promise.all([
    prisma.partnerCommission.findMany({
      where: { partnerId: partner.id },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    prisma.subscriptionPlan.findMany({ select: { id: true, title: true } }),
  ]);

  const saleIds = commissions.map((c) => c.saleId);
  const sales = saleIds.length
    ? await prisma.affiliateSale.findMany({
        where: { id: { in: saleIds } },
        select: { id: true, planId: true, grossToman: true, createdAt: true },
      })
    : [];
  const saleMap = new Map(sales.map((s) => [s.id, s]));
  const planMap = new Map(plans.map((p) => [p.id, p.title]));

  return (
    <div className="space-y-5">
      <SectionCard
        title="فروش‌ها و کمیسیون‌ها"
        description="جزئیات هر فروش منتسب به لینک شما"
        action={
          <Link
            href="/partner/sales/export"
            className="inline-flex items-center gap-1.5 rounded-xl bg-surface-2 px-3 py-2 text-xs font-bold text-ink hover:bg-brand-soft hover:text-brand"
          >
            <Download className="size-4" /> خروجی CSV
          </Link>
        }
      >
        {commissions.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-line text-start text-[11px] text-muted">
                  <th className="py-2 text-start font-medium">تاریخ</th>
                  <th className="py-2 text-start font-medium">پلن</th>
                  <th className="py-2 text-start font-medium">مبلغ پرداخت</th>
                  <th className="py-2 text-start font-medium">درصد</th>
                  <th className="py-2 text-start font-medium">کمیسیون</th>
                  <th className="py-2 text-start font-medium">وضعیت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {commissions.map((c) => {
                  const sale = saleMap.get(c.saleId);
                  return (
                    <tr key={c.id}>
                      <td className="py-2.5 text-xs text-muted">{faDate(sale?.createdAt ?? c.createdAt)}</td>
                      <td className="py-2.5 font-bold text-ink">
                        {sale?.planId ? planMap.get(sale.planId) ?? "اشتراک" : "اشتراک"}
                      </td>
                      <td className="py-2.5 tnum text-ink">{toman(sale?.grossToman ?? 0)}</td>
                      <td className="py-2.5 tnum text-muted">{Math.round(c.rateBps / 100)}٪</td>
                      <td className="py-2.5 tnum font-bold text-ink">{toman(c.amountToman)}</td>
                      <td className="py-2.5">
                        <Badge tone={COMMISSION_STATUS_TONE[c.status]}>{COMMISSION_STATUS_LABEL[c.status]}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={Receipt} title="هنوز فروشی ثبت نشده" description="با اشتراک‌گذاری لینک معرفی، فروش‌ها اینجا نمایش داده می‌شوند." />
        )}
      </SectionCard>
    </div>
  );
}
