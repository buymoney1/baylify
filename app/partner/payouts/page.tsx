import { Wallet } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requirePartner } from "@/lib/partner";
import { getAffiliateSettings, computePartnerBalances } from "@/lib/affiliate";
import { SectionCard, Badge, EmptyState, StatCard } from "@/components/ui-kit";
import { PAYOUT_STATUS_LABEL, PAYOUT_STATUS_TONE, toman } from "@/lib/affiliate-labels";
import { faDate } from "@/lib/format";
import { connection } from "next/server";
import { PayoutForm } from "../payout-form";

export default async function PartnerPayoutsPage() {
  await connection();
  const { partner } = await requirePartner();
  const settings = await getAffiliateSettings();
  const [balances, requests, transactions] = await Promise.all([
    computePartnerBalances(partner.id),
    prisma.partnerPayoutRequest.findMany({
      where: { partnerId: partner.id },
      orderBy: { requestedAt: "desc" },
    }),
    prisma.partnerPayoutTransaction.findMany({
      where: { partnerId: partner.id },
      orderBy: { paidAt: "desc" },
    }),
  ]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="قابل برداشت" value={toman(balances.withdrawable)} hint="تومان" accent />
        <StatCard label="در انتظار" value={toman(balances.pending)} hint="تومان" />
        <StatCard label="در حال تسویه" value={toman(balances.heldInPayouts)} hint="تومان" />
        <StatCard label="تسویه‌شده" value={toman(balances.paid)} hint="تومان" />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <SectionCard title="درخواست تسویه جدید" className="lg:col-span-1">
          <PayoutForm
            withdrawable={balances.withdrawable}
            minPayout={settings.minPayoutToman}
            hasBank={Boolean(partner.iban && partner.accountHolder)}
          />
        </SectionCard>

        <SectionCard title="تاریخچه درخواست‌ها" className="lg:col-span-2">
          {requests.length ? (
            <div className="divide-y divide-line">
              {requests.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-extrabold tnum text-ink">{toman(r.amountToman)} تومان</p>
                    <p className="text-[11px] text-muted">{faDate(r.requestedAt)}</p>
                  </div>
                  <Badge tone={PAYOUT_STATUS_TONE[r.status]}>{PAYOUT_STATUS_LABEL[r.status]}</Badge>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon={Wallet} title="هنوز درخواست تسویه‌ای ثبت نشده" />
          )}
        </SectionCard>
      </div>

      <SectionCard title="پرداخت‌های انجام‌شده">
        {transactions.length ? (
          <div className="divide-y divide-line">
            {transactions.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-extrabold tnum text-ink">{toman(t.amountToman)} تومان</p>
                  <p className="text-[11px] text-muted">
                    {faDate(t.paidAt)} {t.bankReference ? `• پیگیری: ${t.bankReference}` : ""}
                  </p>
                </div>
                <Badge tone="green">پرداخت شده</Badge>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState icon={Wallet} title="هنوز پرداختی ثبت نشده" />
        )}
      </SectionCard>
    </div>
  );
}
