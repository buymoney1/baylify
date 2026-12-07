import { requireAdmin } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { getSmsAdminView } from "@/lib/sms-config";
import { ensureSmsTemplates } from "@/lib/sms-events";
import { SectionCard, Badge } from "@/components/ui-kit";
import { SubmitButton } from "@/components/submit-button";
import { faNum, faDate } from "@/lib/format";
import { MessageSquareText, History } from "lucide-react";
import { saveSmsSettings, updateSmsTemplate, toggleSmsTemplate } from "./actions";
import { TestSmsButton, SendTestSmsForm } from "./sms-tools";

export const instant = false;

type PageProps = {
  searchParams?:
    | Promise<{ saved?: string; tpl?: string }>
    | { saved?: string; tpl?: string };
};

const MSG_TONE: Record<string, "green" | "red" | "gray"> = {
  SENT: "green",
  FAILED: "red",
  SKIPPED: "gray",
};

const MSG_FA: Record<string, string> = {
  SENT: "ارسال شد",
  FAILED: "ناموفق",
  SKIPPED: "رد شد",
};

export default async function AdminSmsPage({ searchParams }: PageProps) {
  await requireAdmin();
  const sp = searchParams ? await searchParams : undefined;

  await ensureSmsTemplates();

  const cfg = await getSmsAdminView();

  const [templates, history, sentCount, failedCount] = await Promise.all([
    prisma.smsTemplate.findMany({ orderBy: { title: "asc" } }),
    prisma.smsMessage.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.smsMessage.count({ where: { status: "SENT" } }),
    prisma.smsMessage.count({ where: { status: "FAILED" } }),
  ]);

  const inputCls = "w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink";

  return (
    <div className="space-y-5">
      {sp?.saved === "1" ? (
        <div className="rounded-2xl border border-emerald-300/60 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900">
          تنظیمات پیامکی ذخیره شد.
        </div>
      ) : null}
      {sp?.tpl === "saved" ? (
        <div className="rounded-2xl border border-emerald-300/60 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900">
          قالب پیامک به‌روزرسانی شد.
        </div>
      ) : null}

      <SectionCard
        title="پنل پیامکی SMS.ir"
        description="اتصال به سرویس پیامک. کلید API فقط در سرور نگهداری و رمزنگاری می‌شود."
        action={<Badge tone={cfg.enabled ? "green" : "gray"}>{cfg.enabled ? "فعال" : "غیرفعال"}</Badge>}
      >
        <form action={saveSmsSettings} className="space-y-4">
          <label className="flex items-center gap-2 text-sm font-semibold text-ink">
            <input
              type="checkbox"
              name="enabled"
              defaultChecked={cfg.enabled}
              className="size-4 accent-[var(--brand)]"
            />
            فعال‌سازی سیستم پیامکی
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">کلید API</label>
              <input
                name="apiKey"
                dir="ltr"
                autoComplete="off"
                defaultValue=""
                placeholder={cfg.apiKeyConfigured ? `${cfg.apiKeyHint} — برای تغییر مقدار جدید وارد کنید` : "کلید API را وارد کنید"}
                className={inputCls}
              />
              <div className="mt-1 flex items-center justify-between gap-2">
                <p className="text-[11px] text-muted">
                  {cfg.apiKeyConfigured ? "مقدار ثبت‌شده حفظ می‌شود مگر مقدار جدید وارد کنید." : "بدون کلید، پیامکی ارسال نمی‌شود."}
                </p>
                {cfg.apiKeyConfigured ? (
                  <label className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-rose-600">
                    <input type="checkbox" name="clearApiKey" className="accent-[var(--rose-600,#e11d48)]" />
                    حذف
                  </label>
                ) : null}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-ink">شماره فرستنده (line)</label>
              <input
                name="senderLine"
                dir="ltr"
                defaultValue={cfg.senderLine}
                placeholder="مثلاً 30007732"
                className={inputCls}
              />
              <p className="mt-1 text-[11px] text-muted">برای ارسال متن آزاد (bulk) لازم است.</p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">شناسه الگوی پیش‌فرض (اختیاری)</label>
              <input
                name="defaultPatternId"
                dir="ltr"
                defaultValue={cfg.defaultPatternId}
                placeholder="templateId"
                className={inputCls}
              />
              <p className="mt-1 text-[11px] text-muted">اگر قالب اختصاصی برای رویداد تعریف نشده باشد استفاده می‌شود.</p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">امضای پیامک</label>
              <input name="signature" defaultValue={cfg.signature} className={inputCls} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <SubmitButton
              pendingText="در حال ذخیره…"
              className="rounded-2xl bg-brand px-6 py-3 text-sm font-bold text-on-brand"
            >
              ذخیره تنظیمات
            </SubmitButton>
            <TestSmsButton />
          </div>
        </form>
      </SectionCard>

      <SectionCard
        title="ارسال پیامک آزمایشی"
        description="پیامک متن آزاد از خط فرستنده تنظیم‌شده ارسال می‌کند."
        action={<Badge tone="gray">{faNum(sentCount)} ارسال موفق</Badge>}
      >
        <SendTestSmsForm />
      </SectionCard>

      <SectionCard
        title="قالب پیامک رویدادها"
        description="برای هر رویداد می‌توانید شناسه الگوی SMS.ir، متن جایگزین و وضعیت فعال/غیرفعال را تعیین کنید. متغیرها با {{نام}} جایگزین می‌شوند."
      >
        <div className="space-y-2">
          {templates.map((tpl) => (
            <details key={tpl.id} className="rounded-2xl border border-line bg-surface p-3.5">
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <MessageSquareText className="size-4 shrink-0 text-brand" />
                  <span className="text-sm font-bold text-ink">{tpl.title}</span>
                  <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-mono text-muted" dir="ltr">
                    {tpl.eventKey}
                  </span>
                  <Badge tone={tpl.isActive ? "green" : "gray"}>
                    {tpl.isActive ? "فعال" : "غیرفعال"}
                  </Badge>
                </span>
                {tpl.patternCode ? (
                  <span className="text-[11px] text-muted" dir="ltr">pattern: {tpl.patternCode}</span>
                ) : null}
              </summary>

              <div className="mt-3 space-y-3">
                <p className="text-[11px] leading-5 text-muted">{tpl.description}</p>
                <form action={updateSmsTemplate} className="space-y-3">
                  <input type="hidden" name="id" value={tpl.id} />
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-ink">شناسه الگو (templateId)</label>
                      <input
                        name="patternCode"
                        dir="ltr"
                        defaultValue={tpl.patternCode ?? ""}
                        placeholder="اختیاری"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-ink">متغیرها</label>
                      <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted" dir="ltr">
                        {tpl.variables.length ? tpl.variables.map((v) => `{{${v}}}`).join("  ") : "—"}
                      </p>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-ink">متن جایگزین</label>
                    <textarea name="body" rows={3} defaultValue={tpl.body} className={`${inputCls} leading-6`} />
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-xs font-semibold text-ink">
                      <input type="checkbox" name="isActive" defaultChecked={tpl.isActive} className="size-4 accent-[var(--brand)]" />
                      فعال
                    </label>
                    <SubmitButton
                      pendingText="در حال ذخیره…"
                      className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-on-brand"
                    >
                      ذخیره قالب
                    </SubmitButton>
                  </div>
                </form>

                <form action={toggleSmsTemplate}>
                  <input type="hidden" name="id" value={tpl.id} />
                  <SubmitButton
                    pendingText="…"
                    className="rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-[11px] font-bold text-muted hover:text-ink"
                  >
                    {tpl.isActive ? "غیرفعال‌سازی سریع" : "فعال‌سازی سریع"}
                  </SubmitButton>
                </form>
              </div>
            </details>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        title="تاریخچه پیامک‌ها"
        description="آخرین ۱۰۰ پیامک (ارسال‌شده، ناموفق یا رد‌شده)."
        action={<Badge tone={failedCount ? "red" : "gray"}>{faNum(failedCount)} ناموفق</Badge>}
      >
        {history.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
            <History className="mx-auto mb-2 size-6" />
            هنوز پیامکی ثبت نشده است.
          </div>
        ) : (
          <div className="space-y-2">
            {history.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface p-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-ink" dir="ltr">{m.phone}</span>
                    <Badge tone={MSG_TONE[m.status] ?? "gray"}>{MSG_FA[m.status] ?? m.status}</Badge>
                    {m.templateTitle ? (
                      <span className="text-[11px] text-muted">{m.templateTitle}</span>
                    ) : null}
                  </div>
                  <p className="mt-1 truncate text-[11px] text-muted" dir="auto">
                    {m.messageBody || "—"}
                  </p>
                  {m.error && m.status !== "SENT" ? (
                    <p className="mt-0.5 text-[11px] text-rose-500">{m.error}</p>
                  ) : null}
                </div>
                <span className="shrink-0 text-[11px] text-muted">{faDate(m.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
