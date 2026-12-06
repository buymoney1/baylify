import { requireAdmin } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import {
  getAiConfigOverride,
  getAiProgramConfig,
  getCapacityPackConfig,
  AI_API_KEY_CONFIGURED,
  DEFAULT_AI_BASE_URL,
  DEFAULT_AI_MODELS,
  DEFAULT_PACK_SLOTS,
  DEFAULT_PACK_PRICE_TOMAN,
} from "@/lib/ai-config";
import { SectionCard } from "@/components/ui-kit";
import { SubmitButton } from "@/components/submit-button";
import { updateAiSettings, resetAiSettings } from "./actions";

type PageProps = { searchParams?: Promise<{ saved?: string }> | { saved?: string } };

export default async function AiSettingsPage({ searchParams }: PageProps) {
  await requireAdmin();
  const sp = searchParams ? await searchParams : undefined;
  const saved = sp?.saved === "1";

  const [override, effective, packConfig] = await Promise.all([
    getAiConfigOverride(),
    getAiProgramConfig(),
    getCapacityPackConfig(),
  ]);

  // Quota usage snapshot (free = lifetime per phone; subscription = this month).
  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [freeUsed, subUsedThisMonth] = await Promise.all([
    prisma.aiProgramUsage.count({ where: { kind: "FREE" } }),
    prisma.aiProgramUsage.count({ where: { kind: "SUBSCRIPTION", month } }),
  ]);

  const inputCls = "w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink";
  const currentModels = override.models ?? [...DEFAULT_AI_MODELS];

  return (
    <div className="space-y-5">
      {saved ? (
        <div className="rounded-2xl border border-emerald-300/60 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900">
          تنظیمات هوش مصنوعی ذخیره شد.
        </div>
      ) : null}

      <SectionCard title="سرویس هوش مصنوعی ساخت برنامه">
        <p className="text-xs leading-6 text-muted">
          برای کاربرانی که نوع تمرین «بدنسازی» را انتخاب می‌کنند، برنامه تمرینی با هوش مصنوعی طراحی می‌شود و در
          صورت عدم موفقیت، به موتور الگوریتمی قبلی بازمی‌گردد. در این بخش آدرس سرویس و ترتیب مدل‌ها را مدیریت
          کنید. کلید API فقط از متغیر محیطی سرور خوانده می‌شود و در پایگاه داده ذخیره نمی‌شود.
        </p>

        <form action={updateAiSettings} className="mt-4 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">آدرس سرویس (Base URL)</label>
            <input
              name="baseUrl"
              dir="ltr"
              defaultValue={override.baseUrl ?? ""}
              placeholder={DEFAULT_AI_BASE_URL}
              className={inputCls}
            />
            <p className="mt-1 text-[11px] text-muted">
              در صورت خالی بودن، مقدار پیش‌فرض «{effective.baseUrl}» استفاده می‌شود.
            </p>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">ترتیب مدل‌ها (هر مدل در یک خط یا با ویرگول)</label>
            <textarea
              name="models"
              rows={6}
              dir="ltr"
              defaultValue={currentModels.join("\n")}
              className={`${inputCls} font-mono`}
            />
            <p className="mt-1 text-[11px] text-muted">
              مدل‌ها به‌ترتیب از بالا به پایین امتحان می‌شوند؛ اولین مدل با خروجی معتبر برنده است.
            </p>
          </div>

          <div className="rounded-xl border border-line bg-surface-2/60 p-3">
            <p className="text-xs font-bold text-ink">پک ظرفیت اضافهٔ هوش مصنوعی</p>
            <p className="mt-1 text-[11px] leading-5 text-muted">
              وقتی سهمیهٔ ساخت برنامهٔ کاربر (رایگان یا سقف ماهانه) تمام شود، می‌تواند یک «پک ظرفیت» بخرد و در
              همین ماه برنامهٔ جدید بسازد. تعداد ظرفیت هر پک و قیمت آن را اینجا تنظیم کنید.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">تعداد ظرفیت هر پک</label>
                <input
                  name="packSlots"
                  type="number"
                  min={1}
                  max={10}
                  dir="ltr"
                  defaultValue={packConfig.packSlots}
                  placeholder={String(DEFAULT_PACK_SLOTS)}
                  className={inputCls}
                />
                <p className="mt-1 text-[11px] text-muted">پیش‌فرض: {DEFAULT_PACK_SLOTS} ظرفیت</p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">قیمت هر پک (تومان)</label>
                <input
                  name="packPriceToman"
                  type="number"
                  min={0}
                  dir="ltr"
                  defaultValue={packConfig.packPriceToman}
                  placeholder={String(DEFAULT_PACK_PRICE_TOMAN)}
                  className={inputCls}
                />
                <p className="mt-1 text-[11px] text-muted">
                  پیش‌فرض: {DEFAULT_PACK_PRICE_TOMAN.toLocaleString("fa-IR")} تومان
                </p>
              </div>
            </div>
          </div>

          <SubmitButton pendingText="در حال ذخیره…" className="rounded-2xl bg-brand px-6 py-3 text-sm font-bold text-on-brand">
            ذخیره تنظیمات
          </SubmitButton>
        </form>

        <form action={resetAiSettings} className="mt-3">
          <SubmitButton
            pendingText="در حال بازنشانی…"
            className="rounded-2xl border border-line bg-surface-2 px-4 py-2.5 text-xs font-bold text-muted hover:text-ink"
          >
            بازنشانی به پیش‌فرض
          </SubmitButton>
        </form>
      </SectionCard>

      <SectionCard title="وضعیت مصرف سهمیه">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-[11px] font-semibold text-muted">سهمیه رایگان استفاده‌شده (کل)</p>
            <p className="mt-1 text-lg font-extrabold text-ink">{freeUsed}</p>
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-[11px] font-semibold text-muted">سهمیه اشتراک مصرف‌شده این ماه</p>
            <p className="mt-1 text-lg font-extrabold text-ink">{subUsedThisMonth}</p>
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-[11px] font-semibold text-muted">وضعیت کلید API</p>
            <p className="mt-1 text-lg font-extrabold text-ink">
              {AI_API_KEY_CONFIGURED ? "در دسترس" : "پیکربندی نشده"}
            </p>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
