import Link from "next/link";
import { FileText, Download, CheckCircle2 } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requirePartner, getActiveContract } from "@/lib/partner";
import { getAffiliateSettings, resolveCommissionBps, bpsToPercent, renderContractTemplate, contractDateLabel } from "@/lib/affiliate";
import { SectionCard, EmptyState } from "@/components/ui-kit";
import { faDate } from "@/lib/format";
import { connection } from "next/server";
import { SignContractForm } from "../sign-form";

export default async function PartnerContractsPage() {
  await connection();
  const { userId, partner } = await requirePartner();
  const settings = await getAffiliateSettings();
  const rateBps = await resolveCommissionBps(partner.id, null);

  const [activeContract, mySignatures] = await Promise.all([
    getActiveContract(),
    prisma.partnerContractSignature.findMany({
      where: { userId },
      orderBy: { signedAt: "desc" },
    }),
  ]);

  const signedActiveId = activeContract
    ? mySignatures.find((s) => s.contractId === activeContract.id)?.id
    : undefined;

  const now = new Date();
  const preview = activeContract
    ? renderContractTemplate(activeContract.body, {
        partnerName: `${partner.firstName} ${partner.lastName}`.trim(),
        phone: partner.phone ?? "",
        iban: partner.iban ?? "",
        partnerCode: partner.code,
        commissionPercent: bpsToPercent(rateBps),
        signDate: contractDateLabel(now),
        startDate: contractDateLabel(now),
        durationText: activeContract.effectiveTo
          ? `تا تاریخ ${contractDateLabel(activeContract.effectiveTo)}`
          : "نامحدود (تا فسخ)",
        minPayoutToman: settings.minPayoutToman,
        paymentTerms: settings.payoutDays ? `روزهای ${settings.payoutDays} هر ماه` : "پس از تأیید درخواست تسویه",
      })
    : "";

  return (
    <div className="space-y-5">
      {activeContract ? (
        <SectionCard title={activeContract.title} description={`نسخه ${activeContract.version}`}>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl bg-brand-soft p-3">
              <p className="text-[11px] text-muted">درصد کمیسیون</p>
              <p className="text-lg font-extrabold text-brand">{bpsToPercent(rateBps)}٪</p>
            </div>
            <div className="rounded-2xl bg-surface-2 p-3">
              <p className="text-[11px] text-muted">حداقل تسویه</p>
              <p className="text-lg font-extrabold tnum text-ink">{settings.minPayoutToman.toLocaleString("fa-IR")}</p>
            </div>
            <div className="rounded-2xl bg-surface-2 p-3">
              <p className="text-[11px] text-muted">دوره انتظار</p>
              <p className="text-lg font-extrabold tnum text-ink">{settings.commissionHoldDays} روز</p>
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto rounded-2xl border border-line bg-surface-2 p-4">
            <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-7 text-ink">{preview}</pre>
          </div>

          {signedActiveId ? (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-emerald-500/10 p-4">
              <CheckCircle2 className="size-5 text-emerald-600 dark:text-emerald-400" />
              <span className="text-sm font-bold text-ink">این نسخه را امضا کرده‌اید.</span>
              <Link
                href={`/partner/contracts/file/${signedActiveId}`}
                className="ms-auto inline-flex items-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-xs font-bold text-on-brand"
              >
                <Download className="size-4" /> دریافت نسخه
              </Link>
            </div>
          ) : (
            <SignContractForm contractId={activeContract.id} defaultName={`${partner.firstName} ${partner.lastName}`.trim()} />
          )}
        </SectionCard>
      ) : (
        <SectionCard title="قرارداد فعال">
          <EmptyState icon={FileText} title="هنوز قرارداد فعالی منتشر نشده" description="پس از انتشار قرارداد توسط مدیر، اینجا نمایش داده می‌شود." />
        </SectionCard>
      )}

      <SectionCard title="قراردادهای امضاشده">
        {mySignatures.length ? (
          <div className="divide-y divide-line">
            {mySignatures.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink">{s.contractTitle}</p>
                  <p className="text-[11px] text-muted">
                    نسخه {s.contractVersion} • {faDate(s.signedAt)} • امضاکننده: {s.signerName}
                  </p>
                </div>
                <Link
                  href={`/partner/contracts/file/${s.id}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-surface-2 px-3 py-2 text-xs font-bold text-ink hover:bg-brand-soft hover:text-brand"
                >
                  <Download className="size-4" /> دریافت
                </Link>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState icon={FileText} title="هنوز قراردادی امضا نشده" />
        )}
      </SectionCard>
    </div>
  );
}
