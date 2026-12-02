import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Wallet, MousePointerClick, UserPlus, ShoppingBag } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireAdmin, PERMISSIONS, can } from "@/lib/admin-auth";
import { resolveCommissionBps, bpsToPercent, computePartnerBalances } from "@/lib/affiliate";
import { updatePartner, addPartnerNote, updateCommissionStatus } from "../actions";
import { SectionCard, Badge, StatCard, EmptyState } from "@/components/ui-kit";
import { SubmitButton } from "@/components/submit-button";
import {
  PARTNER_STATUS_LABEL,
  PARTNER_STATUS_TONE,
  COMMISSION_STATUS_LABEL,
  COMMISSION_STATUS_TONE,
  PAYOUT_STATUS_LABEL,
  PAYOUT_STATUS_TONE,
  toman,
} from "@/lib/affiliate-labels";
import { faDate } from "@/lib/format";
import { formatIban } from "@/lib/iban";
import { connection } from "next/server";

export default async function AdminPartnerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  const ctx = await requireAdmin(PERMISSIONS.partnersView);

  const partner = await prisma.partnerProfile.findUnique({ where: { id } });
  if (!partner) notFound();

  const [rateBps, balances, links, clicks, signups, sales, commissions, payouts, signatures, notes, plans] =
    await Promise.all([
      resolveCommissionBps(partner.id, null),
      computePartnerBalances(partner.id),
      prisma.partnerLink.findMany({ where: { partnerId: partner.id }, orderBy: { createdAt: "asc" } }),
      prisma.referralClick.count({ where: { partnerId: partner.id } }),
      prisma.referralAttribution.count({ where: { partnerId: partner.id } }),
      prisma.affiliateSale.findMany({ where: { partnerId: partner.id }, orderBy: { createdAt: "desc" }, take: 20 }),
      prisma.partnerCommission.findMany({ where: { partnerId: partner.id }, orderBy: { createdAt: "desc" }, take: 20 }),
      prisma.partnerPayoutRequest.findMany({ where: { partnerId: partner.id }, orderBy: { requestedAt: "desc" }, take: 20 }),
      prisma.partnerContractSignature.findMany({ where: { userId: partner.userId }, orderBy: { signedAt: "desc" } }),
      prisma.partnerNote.findMany({ where: { partnerId: partner.id }, orderBy: { createdAt: "desc" }, take: 30 }),
      prisma.subscriptionPlan.findMany({ select: { id: true, title: true } }),
    ]);

  const planMap = new Map(plans.map((p) => [p.id, p.title]));
  const saleMap = new Map(sales.map((s) => [s.id, s]));
  const canEdit = can(ctx, PERMISSIONS.partnersView);
  const canCommission = can(ctx, PERMISSIONS.partnersCommissions);

  return (
    <div className="space-y-5">
      <Link href="/admin/partners" className="inline-flex items-center gap-1.5 text-xs font-bold text-brand">
        <ArrowRight className="size-4" /> بازگشت به پارتنرها
      </Link>

      <SectionCard>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-extrabold text-ink">{partner.firstName} {partner.lastName}</h2>
              <Badge tone={PARTNER_STATUS_TONE[partner.status]}>{PARTNER_STATUS_LABEL[partner.status]}</Badge>
            </div>
            <p className="mt-1 text-xs text-muted">
              کد: <span className="font-mono" dir="ltr">{partner.code}</span> • عضویت: {faDate(partner.createdAt)} • نرخ فعلی: {bpsToPercent(rateBps)}٪
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label="کلیک" value={toman(clicks)} icon={MousePointerClick} />
          <StatCard label="ثبت‌نام" value={toman(signups)} icon={UserPlus} />
          <StatCard label="فروش" value={toman(sales.length)} icon={ShoppingBag} />
          <StatCard label="قابل برداشت" value={toman(balances.withdrawable)} hint="تومان" icon={Wallet} />
        </div>
      </SectionCard>

      <div className="grid gap-5 lg:grid-cols-2">
        <SectionCard title="اطلاعات شخصی و بانکی">
          <dl className="space-y-2 text-sm">
            <Row label="موبایل" value={partner.phone ?? "—"} ltr />
            <Row label="ایمیل" value={partner.email ?? "—"} ltr />
            <Row label="شهر" value={partner.city ?? "—"} />
            <Row label="شبا" value={partner.iban ? formatIban(partner.iban) : "—"} ltr mono />
            <Row label="صاحب حساب" value={partner.accountHolder ?? "—"} />
            <Row label="بانک" value={partner.bankName ?? "—"} />
          </dl>
        </SectionCard>

        {canEdit ? (
          <SectionCard title="مدیریت پارتنر">
            <form action={updatePartner} className="space-y-3">
              <input type="hidden" name="id" value={partner.id} />
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">وضعیت همکاری</label>
                <select name="status" defaultValue={partner.status} className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink">
                  <option value="PENDING">در انتظار امضا</option>
                  <option value="ACTIVE">فعال</option>
                  <option value="SUSPENDED">تعلیق</option>
                  <option value="TERMINATED">خاتمه</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">درصد کمیسیون اختصاصی (خالی = پیش‌فرض)</label>
                <input
                  name="commissionBps"
                  defaultValue={partner.commissionBps != null ? bpsToPercent(partner.commissionBps) : ""}
                  dir="ltr"
                  placeholder="مثلاً 25"
                  className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink"
                />
              </div>
              <SubmitButton pendingText="در حال ذخیره…" className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-on-brand">ذخیره</SubmitButton>
            </form>

            <form action={addPartnerNote} className="mt-4 space-y-2 border-t border-line pt-3">
              <input type="hidden" name="partnerId" value={partner.id} />
              <textarea name="body" rows={2} placeholder="یادداشت داخلی…" className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink" />
              <SubmitButton pendingText="در حال افزودن…" className="rounded-xl bg-surface-2 px-3 py-1.5 text-xs font-bold text-ink">افزودن یادداشت</SubmitButton>
            </form>
          </SectionCard>
        ) : null}
      </div>

      <SectionCard title="لینک‌های اختصاصی">
        {links.length ? (
          <div className="divide-y divide-line">
            {links.map((l) => (
              <div key={l.id} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="text-sm font-bold text-ink">{l.title ?? "لینک"}</p>
                  <p className="font-mono text-[11px] text-muted" dir="ltr">/r/{l.code}</p>
                </div>
                <Badge tone={l.isActive ? "green" : "gray"}>{l.isActive ? "فعال" : "غیرفعال"}</Badge>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="لینکی ثبت نشده" />
        )}
      </SectionCard>

      <SectionCard title="فروش‌ها و کمیسیون‌ها">
        {commissions.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-line text-[11px] text-muted">
                  <th className="py-2 text-start font-medium">تاریخ</th>
                  <th className="py-2 text-start font-medium">پلن</th>
                  <th className="py-2 text-start font-medium">مبلغ</th>
                  <th className="py-2 text-start font-medium">درصد</th>
                  <th className="py-2 text-start font-medium">کمیسیون</th>
                  <th className="py-2 text-start font-medium">وضعیت</th>
                  {canCommission ? <th className="py-2 text-start font-medium">تغییر</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {commissions.map((c) => {
                  const sale = saleMap.get(c.saleId);
                  return (
                    <tr key={c.id}>
                      <td className="py-2.5 text-xs text-muted">{faDate(c.createdAt)}</td>
                      <td className="py-2.5 text-xs font-bold text-ink">{sale?.planId ? planMap.get(sale.planId) ?? "اشتراک" : "اشتراک"}</td>
                      <td className="py-2.5 tnum text-xs">{toman(sale?.grossToman ?? 0)}</td>
                      <td className="py-2.5 tnum text-xs text-muted">{bpsToPercent(c.rateBps)}٪</td>
                      <td className="py-2.5 tnum text-xs font-bold text-ink">{toman(c.amountToman)}</td>
                      <td className="py-2.5"><Badge tone={COMMISSION_STATUS_TONE[c.status]}>{COMMISSION_STATUS_LABEL[c.status]}</Badge></td>
                      {canCommission ? (
                        <td className="py-2.5">
                          <form action={updateCommissionStatus} className="flex items-center gap-1">
                            <input type="hidden" name="id" value={c.id} />
                            <select name="status" defaultValue={c.status} className="rounded-lg border border-line bg-surface-2 px-2 py-1 text-[11px]">
                              {["PENDING", "APPROVED", "AVAILABLE", "PAID", "REJECTED", "REVERSED"].map((s) => (
                                <option key={s} value={s}>{COMMISSION_STATUS_LABEL[s]}</option>
                              ))}
                            </select>
                            <input name="reason" placeholder="دلیل" className="w-20 rounded-lg border border-line bg-surface-2 px-2 py-1 text-[11px]" />
                            <SubmitButton pendingText="…" className="rounded-lg bg-brand px-2 py-1 text-[11px] font-bold text-on-brand">ثبت</SubmitButton>
                          </form>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="فروشی ثبت نشده" />
        )}
      </SectionCard>

      <div className="grid gap-5 lg:grid-cols-2">
        <SectionCard title="تسویه‌ها">
          {payouts.length ? (
            <div className="divide-y divide-line">
              {payouts.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div>
                    <p className="text-sm font-bold tnum text-ink">{toman(p.amountToman)} تومان</p>
                    <p className="text-[11px] text-muted">{faDate(p.requestedAt)}</p>
                  </div>
                  <Badge tone={PAYOUT_STATUS_TONE[p.status]}>{PAYOUT_STATUS_LABEL[p.status]}</Badge>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="درخواست تسویه‌ای نیست" />
          )}
        </SectionCard>

        <SectionCard title="قراردادهای امضاشده">
          {signatures.length ? (
            <div className="divide-y divide-line">
              {signatures.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div>
                    <p className="text-sm font-bold text-ink">{s.contractTitle}</p>
                    <p className="text-[11px] text-muted">نسخه {s.contractVersion} • {faDate(s.signedAt)}</p>
                  </div>
                  <Link href={`/partner/contracts/file/${s.id}`} className="rounded-lg bg-surface-2 px-2 py-1 text-[11px] font-bold text-ink">دریافت</Link>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="قراردادی امضا نشده" />
          )}
        </SectionCard>
      </div>

      {notes.length ? (
        <SectionCard title="یادداشت‌های داخلی">
          <div className="space-y-2">
            {notes.map((n) => (
              <div key={n.id} className="rounded-xl bg-surface-2 p-3">
                <p className="text-xs text-ink">{n.body}</p>
                <p className="mt-1 text-[10px] text-muted">{faDate(n.createdAt)}</p>
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}
    </div>
  );
}

function Row({ label, value, ltr, mono }: { label: string; value: string; ltr?: boolean; mono?: boolean }) {
  return (
    <div className="flex items-start gap-2">
      <dt className="w-24 shrink-0 text-xs text-muted">{label}</dt>
      <dd className={`min-w-0 flex-1 break-words text-sm text-ink ${mono ? "font-mono" : ""}`} dir={ltr ? "ltr" : undefined}>
        {value}
      </dd>
    </div>
  );
}
