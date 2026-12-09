import { requireAdmin } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { getZibalAdminView } from "@/lib/payment-config";
import { SectionCard, Badge, StatCard } from "@/components/ui-kit";
import { SubmitButton } from "@/components/submit-button";
import { faNum, faDate } from "@/lib/format";
import {
  CreditCard,
  ReceiptText,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Clock,
} from "lucide-react";
import { saveZibalSettings, refundPayment } from "./actions";
import { TestZibalButton } from "./test-button";

export const instant = false;

type PageProps = {
  searchParams?:
    | Promise<{ saved?: string; refund?: string; status?: string }>
    | { saved?: string; refund?: string; status?: string };
};

const STATUS_TONE: Record<string, "brand" | "green" | "amber" | "red" | "sky" | "gray"> = {
  SUCCESS: "green",
  PENDING: "amber",
  FAILED: "red",
  CANCELLED: "gray",
  REFUNDED: "sky",
  PARTIALLY_REFUNDED: "sky",
};

const STATUS_FA: Record<string, string> = {
  SUCCESS: "موفق",
  PENDING: "در انتظار",
  FAILED: "ناموفق",
  CANCELLED: "لغو شده",
  REFUNDED: "بازگشت وجه",
  PARTIALLY_REFUNDED: "بازگشت جزئی",
};

const GATEWAY_FA: Record<string, string> = {
  ZIBAL: "زیبال",
  ZARINPAL: "زرین‌پال",
  IDPAY: "آیدی‌پی",
  MANUAL: "دستی/آزمایشی",
  OTHER: "سایر",
};

export default async function AdminPaymentsPage({ searchParams }: PageProps) {
  await requireAdmin();
  const sp = searchParams ? await searchParams : undefined;
  const statusFilter = sp?.status?.toUpperCase() || undefined;

  const cfg = await getZibalAdminView();

  const [transactions, totals, successCount, failedCount, pendingCount] = await Promise.all([
    prisma.paymentTransaction.findMany({
      where: statusFilter ? { status: statusFilter as never } : undefined,
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { user: { select: { name: true, phone: true } } },
    }),
    prisma.paymentTransaction.aggregate({
      where: { status: { in: ["SUCCESS", "PARTIALLY_REFUNDED", "REFUNDED"] } },
      _sum: { amountToman: true },
    }),
    prisma.paymentTransaction.count({ where: { status: "SUCCESS" } }),
    prisma.paymentTransaction.count({ where: { status: "FAILED" } }),
    prisma.paymentTransaction.count({ where: { status: "PENDING" } }),
  ]);

  const inputCls = "w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink";
  const totalRevenue = totals._sum.amountToman ?? 0;

  const filters = [
    { key: undefined, label: "همه" },
    { key: "SUCCESS", label: "موفق" },
    { key: "PENDING", label: "در انتظار" },
    { key: "FAILED", label: "ناموفق" },
    { key: "REFUNDED", label: "بازگشتی" },
  ];

  return (
    <div className="space-y-5">
      {sp?.saved === "1" ? (
        <div className="rounded-2xl border border-emerald-300/60 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900">
          تنظیمات درگاه زیبال ذخیره شد.
        </div>
      ) : null}
      {sp?.refund === "done" ? (
        <div className="rounded-2xl border border-emerald-300/60 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900">
          بازگشت وجه ثبت شد.
        </div>
      ) : null}
      {sp?.refund === "invalid" ? (
        <div className="rounded-2xl border border-rose-300/60 bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-900">
          فقط تراکنش‌های موفق قابل بازگشت وجه هستند.
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="درآمد تأییدشده" value={`${faNum(totalRevenue)} تومان`} icon={CreditCard} accent />
        <StatCard label="پرداخت موفق" value={faNum(successCount)} icon={CheckCircle2} />
        <StatCard label="در انتظار" value={faNum(pendingCount)} icon={Clock} />
        <StatCard label="ناموفق" value={faNum(failedCount)} icon={XCircle} />
      </div>

      <SectionCard
        title="درگاه پرداخت زیبال"
        description="تنظیمات اتصال به درگاه. تغییرات بدون نیاز به انتشار کد اعمال می‌شوند."
        action={
          <Badge tone={cfg.enabled ? "green" : "gray"}>
            {cfg.enabled ? "فعال" : "غیرفعال"}
          </Badge>
        }
      >
        <form action={saveZibalSettings} className="space-y-4">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm font-semibold text-ink">
              <input
                type="checkbox"
                name="enabled"
                defaultChecked={cfg.enabled}
                className="size-4 accent-[var(--brand)]"
              />
              فعال‌سازی درگاه پرداخت
            </label>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-ink">حالت:</span>
              <label className="flex items-center gap-1.5 text-sm text-ink">
                <input type="radio" name="mode" value="test" defaultChecked={cfg.mode === "test"} className="accent-[var(--brand)]" />
                تست
              </label>
              <label className="flex items-center gap-1.5 text-sm text-ink">
                <input type="radio" name="mode" value="real" defaultChecked={cfg.mode === "real"} className="accent-[var(--brand)]" />
                واقعی
              </label>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">
                کد پذیرنده (merchant)
              </label>
              <input
                name="merchant"
                dir="ltr"
                autoComplete="off"
                defaultValue=""
                placeholder={cfg.merchantConfigured ? `${cfg.merchantHint} — برای تغییر مقدار جدید وارد کنید` : "کد پذیرنده را وارد کنید"}
                className={inputCls}
              />
              <div className="mt-1 flex items-center justify-between gap-2">
                <p className="text-[11px] text-muted">
                  {cfg.merchantConfigured
                    ? "کد پذیرنده فعال است (پیش‌فرض یا ذخیره‌شده). برای تغییر، مقدار جدید وارد کنید."
                    : "کد پذیرنده‌ای تنظیم نشده است؛ در حالت واقعی پرداخت کار نمی‌کند."}
                </p>
                {cfg.merchantConfigured ? (
                  <label className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-rose-600">
                    <input type="checkbox" name="clearMerchant" className="accent-[var(--rose-600,#e11d48)]" />
                    حذف
                  </label>
                ) : null}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-ink">واحد ارسال مبلغ به درگاه</label>
              <select name="currency" defaultValue={cfg.currency} className={inputCls}>
                <option value="toman">تومان (×۱۰ به ریال)</option>
                <option value="rial">ریال</option>
              </select>
              <p className="mt-1 text-[11px] text-muted">مبالغ سایت به تومان ذخیره می‌شوند؛ زیبال ریال می‌خواهد.</p>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-ink">آدرس بازگشت (Callback URL)</label>
            <input
              name="callbackUrl"
              dir="ltr"
              defaultValue={cfg.callbackUrl}
              placeholder="https://your-domain.com/payment/callback"
              className={inputCls}
            />
            <p className="mt-1 text-[11px] text-muted">
              در صورت خالی بودن از متغیر محیطی APP_URL و مسیر /payment/callback استفاده می‌شود.
              دامنهٔ این آدرس باید همان دامنهٔ ثبت‌شده برای کد پذیرنده در زیبال باشد (مثلاً varzam.ir).
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-ink">توضیح تراکنش</label>
            <input name="description" defaultValue={cfg.description} className={inputCls} />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <SubmitButton
              pendingText="در حال ذخیره…"
              className="rounded-2xl bg-brand px-6 py-3 text-sm font-bold text-on-brand"
            >
              ذخیره تنظیمات
            </SubmitButton>
            <TestZibalButton />
          </div>
        </form>
      </SectionCard>

      <SectionCard
        title="تراکنش‌ها"
        description="آخرین ۱۰۰ تراکنش پرداخت. بازگشت وجه در سایت ثبت می‌شود؛ واریز واقعی باید در پنل زیبال انجام شود."
        action={
          <div className="flex flex-wrap gap-1.5">
            {filters.map((f) => (
              <a
                key={f.label}
                href={f.key ? `/admin/payments?status=${f.key}` : "/admin/payments"}
                className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                  (statusFilter ?? undefined) === f.key
                    ? "bg-brand text-on-brand"
                    : "bg-surface-2 text-muted hover:text-ink"
                }`}
              >
                {f.label}
              </a>
            ))}
          </div>
        }
      >
        {transactions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
            <ReceiptText className="mx-auto mb-2 size-6" />
            هنوز تراکنشی ثبت نشده است.
          </div>
        ) : (
          <div className="space-y-2">
            {transactions.map((t) => {
              const refundable = t.status === "SUCCESS";
              return (
                <div key={t.id} className="rounded-2xl border border-line bg-surface p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-ink">
                          {faNum(t.amountToman)} تومان
                        </span>
                        <Badge tone={STATUS_TONE[t.status] ?? "gray"}>
                          {STATUS_FA[t.status] ?? t.status}
                        </Badge>
                        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted">
                          {GATEWAY_FA[t.gateway] ?? t.gateway}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted">
                        {t.user?.name || "کاربر"} · {t.user?.phone || "—"} · {faDate(t.createdAt)}
                        {t.referenceId ? ` · شماره پیگیری: ${t.referenceId}` : ""}
                      </p>
                      {t.refundedAt ? (
                        <p className="mt-1 text-[11px] text-sky-600 dark:text-sky-400">
                          بازگشت وجه: {faNum(t.refundAmountToman ?? 0)} تومان
                          {t.refundReason ? ` — ${t.refundReason}` : ""}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {refundable ? (
                    <details className="group mt-3">
                      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-[11px] font-bold text-muted hover:text-ink">
                        <RotateCcw className="size-3.5" />
                        ثبت بازگشت وجه
                      </summary>
                      <form action={refundPayment} className="mt-3 grid gap-2 sm:grid-cols-3">
                        <input type="hidden" name="id" value={t.id} />
                        <input
                          name="amount"
                          dir="ltr"
                          inputMode="numeric"
                          placeholder={`مبلغ (پیش‌فرض ${t.amountToman})`}
                          className={inputCls}
                        />
                        <input
                          name="reason"
                          placeholder="دلیل بازگشت"
                          className={inputCls}
                        />
                        <input
                          name="reference"
                          dir="ltr"
                          placeholder="کد پیگیری بانک (اختیاری)"
                          className={inputCls}
                        />
                        <div className="sm:col-span-3">
                          <SubmitButton
                            pendingText="در حال ثبت…"
                            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white"
                          >
                            ثبت بازگشت وجه
                          </SubmitButton>
                        </div>
                      </form>
                    </details>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
