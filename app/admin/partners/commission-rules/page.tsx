import { Percent, Trash2 } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireAdmin, PERMISSIONS, can } from "@/lib/admin-auth";
import { createCommissionRule, toggleCommissionRule, deleteCommissionRule } from "../actions";
import { SectionCard, Badge, EmptyState } from "@/components/ui-kit";
import { SubmitButton } from "@/components/submit-button";
import { SCOPE_LABEL } from "@/lib/affiliate-labels";
import { bpsToPercent } from "@/lib/affiliate";


export default async function CommissionRulesPage() {
  const ctx = await requireAdmin(PERMISSIONS.partnersCommissions);
  const canEdit = can(ctx, PERMISSIONS.partnersCommissions);

  const [rules, plans, partners, settings] = await Promise.all([
    prisma.affiliateCommissionRule.findMany({ orderBy: [{ isActive: "desc" }, { priority: "desc" }, { createdAt: "desc" }] }),
    prisma.subscriptionPlan.findMany({ select: { id: true, title: true }, orderBy: { sortOrder: "asc" } }),
    prisma.partnerProfile.findMany({ select: { id: true, firstName: true, lastName: true }, take: 200 }),
    prisma.affiliateSetting.findUnique({ where: { id: "singleton" } }),
  ]);

  const planMap = new Map(plans.map((p) => [p.id, p.title]));
  const partnerMap = new Map(partners.map((p) => [p.id, `${p.firstName} ${p.lastName}`]));

  return (
    <div className="space-y-5">
      <SectionCard title="درصد پیش‌فرض سیستم" description="در صورت نبود قانون اختصاصی اعمال می‌شود">
        <div className="flex flex-wrap gap-3 text-sm">
          <span className="rounded-xl bg-brand-soft px-3 py-2 font-bold text-brand">
            فروش جدید: {bpsToPercent(settings?.defaultCommissionBps ?? 0)}٪
          </span>
          <span className="rounded-xl bg-surface-2 px-3 py-2 font-bold text-ink">
            تمدید: {bpsToPercent(settings?.renewalDefaultBps ?? 0)}٪
          </span>
        </div>
      </SectionCard>

      {canEdit ? (
        <SectionCard title="قانون کمیسیون جدید">
          <form action={createCommissionRule} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">دامنه</label>
              <select name="scope" className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink">
                <option value="GLOBAL">عمومی</option>
                <option value="PLAN">بر اساس پلن</option>
                <option value="PARTNER">اختصاصی پارتنر</option>
                <option value="GROUP">گروهی</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">درصد فروش جدید</label>
              <input name="newSalePercent" dir="ltr" placeholder="25" className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">درصد تمدید (اختیاری)</label>
              <input name="renewalPercent" dir="ltr" placeholder="10" className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">پلن (برای دامنه پلن)</label>
              <select name="planId" className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink">
                <option value="">—</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">پارتنر (برای دامنه پارتنر)</label>
              <select name="partnerId" className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink">
                <option value="">—</option>
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>{p.firstName} {p.lastName}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">نام گروه (برای دامنه گروهی)</label>
              <input name="groupName" className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">اولویت</label>
              <input name="priority" dir="ltr" defaultValue={0} className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">مدت کمیسیون تمدید (ماه)</label>
              <input name="renewalMonths" dir="ltr" placeholder="0" className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink" />
            </div>
            <div className="flex items-end">
              <SubmitButton pendingText="در حال افزودن…" className="w-full rounded-xl bg-brand px-4 py-2 text-xs font-bold text-on-brand">افزودن قانون</SubmitButton>
            </div>
          </form>
        </SectionCard>
      ) : null}

      <SectionCard title="قوانین کمیسیون" description="اولویت انتخاب: پارتنر › گروه › پلن › عمومی">
        {rules.length ? (
          <div className="divide-y divide-line">
            {rules.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink">
                    {SCOPE_LABEL[r.scope]}
                    {r.scope === "PLAN" && r.planId ? ` • ${planMap.get(r.planId) ?? ""}` : ""}
                    {r.scope === "PARTNER" && r.partnerId ? ` • ${partnerMap.get(r.partnerId) ?? ""}` : ""}
                    {r.scope === "GROUP" && r.groupName ? ` • ${r.groupName}` : ""}
                  </p>
                  <p className="text-[11px] text-muted">
                    فروش جدید {bpsToPercent(r.newSaleBps)}٪
                    {r.renewalBps != null ? ` • تمدید ${bpsToPercent(r.renewalBps)}٪` : ""}
                    {r.priority ? ` • اولویت ${r.priority}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={r.isActive ? "green" : "gray"}>{r.isActive ? "فعال" : "غیرفعال"}</Badge>
                  {canEdit ? (
                    <>
                      <form action={toggleCommissionRule}>
                        <input type="hidden" name="id" value={r.id} />
                        <SubmitButton iconOnly pendingText="…" className="rounded-lg bg-surface-2 px-2 py-1 text-[11px] font-bold text-ink">
                          {r.isActive ? "غیرفعال" : "فعال"}
                        </SubmitButton>
                      </form>
                      <form action={deleteCommissionRule}>
                        <input type="hidden" name="id" value={r.id} />
                        <SubmitButton iconOnly className="grid size-7 place-items-center rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-300" aria-label="حذف">
                          <Trash2 className="size-3.5" />
                        </SubmitButton>
                      </form>
                    </>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState icon={Percent} title="قانونی تعریف نشده" description="در صورت نبود قانون، درصد پیش‌فرض اعمال می‌شود." />
        )}
      </SectionCard>
    </div>
  );
}
