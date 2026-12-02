import { prisma } from "@/lib/prisma";
import { requirePartner } from "@/lib/partner";
import { getAffiliateSettings, resolveCommissionBps, bpsToPercent } from "@/lib/affiliate";
import { SectionCard } from "@/components/ui-kit";
import { SettingsForm, LinksManager } from "./settings-client";
import { connection } from "next/server";

export default async function PartnerSettingsPage() {
  await connection();
  const { partner } = await requirePartner();
  const [settings, rateBps, links, clickCounts] = await Promise.all([
    getAffiliateSettings(),
    resolveCommissionBps(partner.id, null),
    prisma.partnerLink.findMany({ where: { partnerId: partner.id }, orderBy: { createdAt: "asc" } }),
    prisma.referralClick.groupBy({ by: ["linkId"], where: { partnerId: partner.id }, _count: { _all: true } }),
  ]);

  const clickMap = new Map(clickCounts.map((c) => [c.linkId ?? "", c._count._all]));

  return (
    <div className="space-y-5">
      <SectionCard title="اطلاعات و حساب بانکی">
        <SettingsForm
          initial={{
            firstName: partner.firstName,
            lastName: partner.lastName,
            email: partner.email ?? "",
            city: partner.city ?? "",
            iban: partner.iban ?? "",
            accountHolder: partner.accountHolder ?? "",
            bankName: partner.bankName ?? "",
          }}
        />
      </SectionCard>

      <SectionCard title="لینک‌های تبلیغاتی" description={`نرخ کمیسیون فعلی: ${bpsToPercent(rateBps)}٪ • حداکثر ${settings.maxLinksPerPartner} لینک`}>
        <LinksManager
          links={links.map((l) => ({
            id: l.id,
            code: l.code,
            title: l.title,
            isActive: l.isActive,
            clicks: clickMap.get(l.id) ?? 0,
          }))}
        />
      </SectionCard>

      <SectionCard title="شرایط همکاری">
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-2xl bg-surface-2 p-3">
            <dt className="text-[11px] text-muted">تاریخ شروع همکاری</dt>
            <dd className="mt-1 font-bold text-ink">{partner.activatedAt ? new Intl.DateTimeFormat("fa-IR").format(partner.activatedAt) : "—"}</dd>
          </div>
          <div className="rounded-2xl bg-surface-2 p-3">
            <dt className="text-[11px] text-muted">حداقل مبلغ تسویه</dt>
            <dd className="mt-1 font-bold tnum text-ink">{settings.minPayoutToman.toLocaleString("fa-IR")} تومان</dd>
          </div>
          <div className="rounded-2xl bg-surface-2 p-3">
            <dt className="text-[11px] text-muted">مدت انتظار کمیسیون</dt>
            <dd className="mt-1 font-bold tnum text-ink">{settings.commissionHoldDays} روز</dd>
          </div>
        </dl>
      </SectionCard>
    </div>
  );
}
