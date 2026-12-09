import { requireAdmin } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import {
  getAiConfigOverride,
  getAiProgramConfig,
  getCapacityPackConfig,
  AI_API_KEY_CONFIGURED,
  DEFAULT_AI_MODELS,
  DEFAULT_PACK_SLOTS,
  DEFAULT_PACK_PRICE_TOMAN,
} from "@/lib/ai-config";
import { SectionCard } from "@/components/ui-kit";
import { SubmitButton } from "@/components/submit-button";
import { AiProvidersEditor, type AiProviderDraft } from "@/components/ai-providers-editor";
import { isAvalaiBaseUrl } from "@/lib/avalai-files";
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
  const storedProviders = override.providers ?? [];
  const savedKeyCount = storedProviders.reduce((total, p) => total + p.apiKeys.length, 0);

  // Editor state: persisted providers when available, otherwise the effective
  // single-provider default so admins can start from a working setup.
  const editorProviders: AiProviderDraft[] = storedProviders.length
    ? storedProviders.map((p) => ({
        id: p.id,
        name: p.name ?? "",
        baseUrl: p.baseUrl,
        apiKeys: p.apiKeys.join("\n"),
        models: p.models.join("\n"),
        enabled: p.enabled,
      }))
    : [
        {
          id: "provider-1",
          name: "",
          baseUrl: override.baseUrl ?? "",
          apiKeys: "",
          models: (override.models ?? [...DEFAULT_AI_MODELS]).join("\n"),
          enabled: true,
        },
      ];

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
          صورت عدم موفقیت، به موتور الگوریتمی قبلی بازمی‌گردد. می‌توانید چند سرویس سازگار با OpenAI اضافه کنید.
          ترتیب سرویس‌ها از بالا به پایین اولویت دارد؛ ابتدا همهٔ مدل‌های سرویس اول (به همان ترتیب) امتحان
          می‌شوند و تنها در صورت شکست، سرویس بعدی انتخاب می‌شود.
        </p>

        <form action={updateAiSettings} className="mt-4 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">سرویس‌ها به ترتیب اولویت</label>
            <AiProvidersEditor initial={editorProviders} defaultBaseUrl={effective.baseUrl} />
          </div>

          <div className="rounded-xl border border-line bg-surface-2/60 p-3">
            <p className="text-xs font-bold text-ink">ترتیب اجرای فعلی</p>
            {effective.providers.length ? (
              <ol className="mt-2 space-y-1.5">
                {effective.providers.map((provider, index) => (
                  <li key={provider.id} className="text-[11px] leading-5 text-muted">
                    <span className="font-bold text-ink">
                      {index + 1}. {provider.name || provider.baseUrl}
                    </span>
                    {isAvalaiBaseUrl(provider.baseUrl) ? (
                      <span className="mx-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                        فایل کاتالوگ (RAG)
                      </span>
                    ) : null}
                    <span dir="ltr" className="mx-1 block font-mono text-[10px] text-muted">
                      {provider.models.join(" → ")}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-1 text-[11px] leading-5 text-amber-700 dark:text-amber-300">
                همهٔ سرویس‌ها غیرفعال‌اند؛ برنامه‌ها با موتور الگوریتمی ساخته می‌شوند.
              </p>
            )}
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
              {savedKeyCount > 0
                ? `${savedKeyCount.toLocaleString("fa-IR")} کلید ذخیره‌شده`
                : AI_API_KEY_CONFIGURED
                  ? "از متغیر محیطی"
                  : "پیکربندی نشده"}
            </p>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
