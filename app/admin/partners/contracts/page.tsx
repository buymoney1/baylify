import { FileText, Plus } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireAdmin, PERMISSIONS, can } from "@/lib/admin-auth";
import { createContract, setContractStatus } from "../actions";
import { SectionCard, Badge, EmptyState } from "@/components/ui-kit";
import { SubmitButton } from "@/components/submit-button";
import { CONTRACT_STATUS_LABEL } from "@/lib/affiliate-labels";
import { faDate } from "@/lib/format";


export default async function AdminContractsPage() {
  const ctx = await requireAdmin(PERMISSIONS.partnersContracts);
  const canEdit = can(ctx, PERMISSIONS.partnersContracts);

  const [contracts, settings] = await Promise.all([
    prisma.partnerContract.findMany({ orderBy: [{ status: "asc" }, { createdAt: "desc" }], take: 100 }),
    prisma.affiliateSetting.findUnique({ where: { id: "singleton" } }),
  ]);

  const statusTone: Record<string, "green" | "amber" | "gray"> = {
    PUBLISHED: "green",
    DRAFT: "amber",
    ARCHIVED: "gray",
  };

  return (
    <div className="space-y-5">
      {canEdit ? (
        <SectionCard title="ایجاد نسخه قرارداد جدید" description="ویرایش قرارداد نسخه جدید می‌سازد؛ نسخه‌های امضاشده قبلی دست‌نخورده می‌مانند.">
          <form action={createContract} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">عنوان قرارداد</label>
                <input name="title" defaultValue="قرارداد همکاری در فروش" className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">تاریخ پایان اعتبار (اختیاری)</label>
                <input name="effectiveTo" type="date" dir="ltr" className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink" />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">خلاصه شرایط مالی</label>
              <input name="summary" placeholder="مثلاً کمیسیون ۲۵٪ با دوره انتظار ۱۴ روز" className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">
                متن قرارداد — از متغیرها استفاده کنید: {"{{partnerName}} {{phone}} {{iban}} {{partnerCode}} {{commissionPercent}} {{signDate}} {{startDate}} {{durationText}} {{minPayoutToman}} {{paymentTerms}}"}
              </label>
              <textarea
                name="body"
                rows={10}
                required
                defaultValue={"قرارداد همکاری در فروش بایلیفای\n\nهمکار: {{partnerName}} با شماره {{phone}}\nکد معرف: {{partnerCode}}\nدرصد کمیسیون: {{commissionPercent}}\nحداقل تسویه: {{minPayoutToman}} تومان به شبا {{iban}}\nتاریخ امضا: {{signDate}}"}
                className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 font-mono text-xs leading-6 text-ink"
              />
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2"><input type="checkbox" name="publish" className="size-4 accent-[var(--brand)]" /> انتشار فوری</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="isDefault" className="size-4 accent-[var(--brand)]" /> قرارداد پیش‌فرض</label>
            </div>
            <SubmitButton pendingText="در حال ایجاد…" className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-on-brand">
              <Plus className="size-4" /> ایجاد نسخه
            </SubmitButton>
          </form>
        </SectionCard>
      ) : null}

      <SectionCard title="نسخه‌های قرارداد">
        {contracts.length ? (
          <div className="divide-y divide-line">
            {contracts.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink">
                    {c.title} — نسخه {c.version}
                    {settings?.defaultContractId === c.id ? <span className="ms-2 text-[10px] font-bold text-brand">(پیش‌فرض)</span> : null}
                  </p>
                  <p className="text-[11px] text-muted">
                    از {faDate(c.effectiveFrom)}
                    {c.effectiveTo ? ` تا ${faDate(c.effectiveTo)}` : ""} • ایجاد {faDate(c.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={statusTone[c.status] ?? "gray"}>{CONTRACT_STATUS_LABEL[c.status]}</Badge>
                  {canEdit ? (
                    <form action={setContractStatus} className="flex items-center gap-1">
                      <input type="hidden" name="id" value={c.id} />
                      <select name="status" defaultValue={c.status} className="rounded-lg border border-line bg-surface-2 px-2 py-1 text-[11px]">
                        <option value="DRAFT">پیش‌نویس</option>
                        <option value="PUBLISHED">منتشر</option>
                        <option value="ARCHIVED">بایگانی</option>
                      </select>
                      <SubmitButton pendingText="…" className="rounded-lg bg-surface-2 px-2 py-1 text-[11px] font-bold text-ink">اعمال</SubmitButton>
                    </form>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState icon={FileText} title="قراردادی ثبت نشده" />
        )}
      </SectionCard>
    </div>
  );
}
