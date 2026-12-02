import { prisma } from "@/lib/prisma";
import { requireAdmin, PERMISSIONS } from "@/lib/admin-auth";
import { updateAffiliateSettings } from "../actions";
import { SectionCard } from "@/components/ui-kit";
import { SubmitButton } from "@/components/submit-button";
import { getAffiliateSettings, bpsToPercent } from "@/lib/affiliate";


function Toggle({ name, label, defaultChecked }: { name: string; label: string; defaultChecked: boolean }) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2.5 text-sm">
      <span className="text-ink">{label}</span>
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="size-4 accent-[var(--brand)]" />
    </label>
  );
}

export default async function AdminSettingsPage() {
  await requireAdmin(PERMISSIONS.partnersSettings);
  const s = await getAffiliateSettings();
  await prisma.affiliateSetting.count();

  const inputCls = "w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink";

  return (
    <form action={updateAffiliateSettings} className="space-y-5">
      <SectionCard title="پذیرش و انتساب">
        <div className="grid gap-3 sm:grid-cols-2">
          <Toggle name="acceptNewPartners" label="فعال بودن پذیرش پارتنر جدید" defaultChecked={s.acceptNewPartners} />
          <Toggle name="requireManualApproval" label="نیاز به تأیید دستی" defaultChecked={s.requireManualApproval} />
          <Toggle name="publicSignup" label="امکان ثبت‌نام عمومی" defaultChecked={s.publicSignup} />
          <Toggle name="allowMultipleLinks" label="امکان ساخت چند لینک" defaultChecked={s.allowMultipleLinks} />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">مدل انتساب</label>
            <select name="attributionModel" defaultValue={s.attributionModel} className={inputCls}>
              <option value="LAST_CLICK">آخرین کلیک (Last Click)</option>
              <option value="FIRST_CLICK">اولین کلیک (First Click)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">مدت اعتبار Cookie (روز)</label>
            <input name="referralCookieDays" type="number" dir="ltr" defaultValue={s.referralCookieDays} className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">حداکثر لینک هر پارتنر</label>
            <input name="maxLinksPerPartner" type="number" dir="ltr" defaultValue={s.maxLinksPerPartner} className={inputCls} />
          </div>
        </div>
      </SectionCard>

      <SectionCard title="کمیسیون و تسویه">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">درصد کمیسیون پیش‌فرض (٪)</label>
            <input name="defaultCommissionPercent" dir="ltr" defaultValue={bpsToPercent(s.defaultCommissionBps)} className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">درصد کمیسیون تمدید پیش‌فرض (٪)</label>
            <input name="renewalDefaultPercent" dir="ltr" defaultValue={bpsToPercent(s.renewalDefaultBps)} className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">دوره انتظار کمیسیون (روز)</label>
            <input name="commissionHoldDays" type="number" dir="ltr" defaultValue={s.commissionHoldDays} className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">مدت کمیسیون تمدید (ماه)</label>
            <input name="renewalMonths" type="number" dir="ltr" defaultValue={s.renewalMonths} className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">حداقل مبلغ تسویه (تومان)</label>
            <input name="minPayoutToman" type="number" dir="ltr" defaultValue={s.minPayoutToman} className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">روزهای مجاز تسویه</label>
            <input name="payoutDays" dir="ltr" defaultValue={s.payoutDays ?? ""} placeholder="1,3" className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">مبنای مالیات</label>
            <select name="taxMode" defaultValue={s.taxMode} className={inputCls}>
              <option value="EXCLUDED">مبلغ کامل پرداخت</option>
              <option value="INCLUDED">خالص پس از کسر</option>
            </select>
          </div>
          <Toggle name="forceAcceptNewContract" label="اجبار به پذیرش نسخه جدید قرارداد" defaultChecked={s.forceAcceptNewContract} />
        </div>
        <div className="mt-3">
          <label className="mb-1 block text-xs font-bold text-ink">سیاست Refund</label>
          <input name="refundPolicy" defaultValue={s.refundPolicy ?? ""} placeholder="در صورت بازگشت وجه، کمیسیون برگشت می‌خورد." className={inputCls} />
        </div>
      </SectionCard>

      <SubmitButton pendingText="در حال ذخیره…" className="rounded-2xl bg-brand px-6 py-3 text-sm font-bold text-on-brand">ذخیره تنظیمات</SubmitButton>
    </form>
  );
}
