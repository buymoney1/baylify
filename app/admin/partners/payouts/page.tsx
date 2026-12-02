import { Wallet } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireAdmin, PERMISSIONS, can } from "@/lib/admin-auth";
import { payoutDecision, markPayoutPaid } from "../actions";
import { SectionCard, Badge, EmptyState, TabLink } from "@/components/ui-kit";
import { SubmitButton } from "@/components/submit-button";
import { PAYOUT_STATUS_LABEL, PAYOUT_STATUS_TONE, toman } from "@/lib/affiliate-labels";
import { faDate } from "@/lib/format";
import { formatIban } from "@/lib/iban";


const TABS = ["PENDING", "UNDER_REVIEW", "APPROVED", "PROCESSING", "PAID", "REJECTED"] as const;

export default async function AdminPayoutsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const ctx = await requireAdmin(PERMISSIONS.partnersPayouts);
  const canEdit = can(ctx, PERMISSIONS.partnersPayouts);
  const sp = await searchParams;
  const active = (TABS as readonly string[]).includes(sp.status ?? "") ? (sp.status as string) : "PENDING";

  const requests = await prisma.partnerPayoutRequest.findMany({
    where: { status: active as never },
    orderBy: { requestedAt: "desc" },
    take: 100,
  });
  const partnerIds = [...new Set(requests.map((r) => r.partnerId))];
  const partners = partnerIds.length
    ? await prisma.partnerProfile.findMany({ where: { id: { in: partnerIds } }, select: { id: true, firstName: true, lastName: true } })
    : [];
  const partnerMap = new Map(partners.map((p) => [p.id, p]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <TabLink key={t} href={`/admin/partners/payouts?status=${t}`} active={t === active}>
            {PAYOUT_STATUS_LABEL[t]}
          </TabLink>
        ))}
      </div>

      {requests.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {requests.map((r) => {
            const partner = partnerMap.get(r.partnerId);
            return (
              <SectionCard key={r.id}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-extrabold text-ink">{toman(r.amountToman)} تومان</h3>
                    <p className="text-[11px] text-muted">
                      {partner ? `${partner.firstName} ${partner.lastName}` : "پارتنر"} • {faDate(r.requestedAt)}
                    </p>
                  </div>
                  <Badge tone={PAYOUT_STATUS_TONE[r.status]}>{PAYOUT_STATUS_LABEL[r.status]}</Badge>
                </div>
                <div className="mt-2 space-y-1 text-xs text-muted">
                  <p dir="ltr" className="font-mono">{formatIban(r.iban)}</p>
                  <p>صاحب حساب: {r.accountHolder}</p>
                  {r.note ? <p>توضیح: {r.note}</p> : null}
                  {r.adminNote ? <p>یادداشت مدیر: {r.adminNote}</p> : null}
                </div>

                {canEdit && r.status !== "PAID" ? (
                  <div className="mt-3 space-y-2 border-t border-line pt-3">
                    <form action={payoutDecision} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="id" value={r.id} />
                      <input name="adminNote" placeholder="یادداشت/دلیل" className="min-w-0 flex-1 rounded-lg border border-line bg-surface-2 px-2 py-1.5 text-[11px]" />
                      <SubmitButton name="decision" value="REVIEW" pendingText="…" className="rounded-lg bg-surface-2 px-2 py-1.5 text-[11px] font-bold text-ink">بررسی</SubmitButton>
                      <SubmitButton name="decision" value="APPROVE" pendingText="…" className="rounded-lg bg-brand px-2 py-1.5 text-[11px] font-bold text-on-brand">تأیید</SubmitButton>
                      <SubmitButton name="decision" value="PROCESS" pendingText="…" className="rounded-lg bg-sky-500/15 px-2 py-1.5 text-[11px] font-bold text-sky-700 dark:text-sky-300">در حال پرداخت</SubmitButton>
                      <SubmitButton name="decision" value="REJECT" pendingText="…" className="rounded-lg bg-rose-500/15 px-2 py-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-300">رد</SubmitButton>
                    </form>

                    {["APPROVED", "PROCESSING"].includes(r.status) ? (
                      <form action={markPayoutPaid} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="id" value={r.id} />
                        <input name="bankReference" placeholder="شماره پیگیری بانکی" className="min-w-0 flex-1 rounded-lg border border-line bg-surface-2 px-2 py-1.5 text-[11px]" dir="ltr" />
                        <input name="receiptUrl" placeholder="لینک رسید (اختیاری)" className="min-w-0 flex-1 rounded-lg border border-line bg-surface-2 px-2 py-1.5 text-[11px]" dir="ltr" />
                        <SubmitButton pendingText="در حال ثبت…" className="rounded-lg bg-emerald-600 px-2 py-1.5 text-[11px] font-bold text-white">ثبت پرداخت</SubmitButton>
                      </form>
                    ) : null}
                    <p className="text-[10px] text-muted">تأیید به معنی انجام انتقال بانکی نیست؛ وضعیت «پرداخت‌شده» فقط پس از ثبت واقعی پرداخت اعمال شود.</p>
                  </div>
                ) : null}
              </SectionCard>
            );
          })}
        </div>
      ) : (
        <SectionCard>
          <EmptyState icon={Wallet} title="درخواستی در این وضعیت نیست" />
        </SectionCard>
      )}
    </div>
  );
}
