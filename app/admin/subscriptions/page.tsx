import Link from "next/link";
import {
  CheckCircle2,
  Eye,
  Layers,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Users,
  Wallet,
  XCircle,
  Zap,
} from "lucide-react";
import { requireAdmin } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_PACK_PRICE_TOMAN,
  DEFAULT_PACK_SLOTS,
  getCapacityPackConfig,
} from "@/lib/ai-config";
import { Badge, EmptyState, SectionCard, StatCard } from "@/components/ui-kit";
import { SubmitButton } from "@/components/submit-button";
import { faNum } from "@/lib/format";
import {
  createPlan,
  deletePlan,
  saveCapacityPackSettings,
  togglePlan,
  updatePlan,
} from "./actions";

export const instant = false;

type PageProps = {
  searchParams?:
    | Promise<{ ok?: string; error?: string }>
    | { ok?: string; error?: string };
};

const OK_MESSAGES: Record<string, string> = {
  created: "پلن جدید ساخته شد و در صورت فعال بودن به کاربران نمایش داده می‌شود.",
  updated: "تغییرات پلن ذخیره شد.",
  toggled: "وضعیت نمایش پلن تغییر کرد.",
  deleted: "پلن حذف شد.",
  pack_saved: "تنظیمات پک ظرفیت هوش مصنوعی ذخیره شد و در صفحهٔ قیمت‌گذاری نمایش داده می‌شود.",
};

const ERROR_MESSAGES: Record<string, string> = {
  code: "کد پلن معتبر نیست. حداقل ۲ کاراکتر انگلیسی/عدد استفاده کنید.",
  title: "عنوان پلن باید حداقل ۲ کاراکتر باشد.",
  duration: "مدت اشتراک باید بین ۱ تا ۳۶۵۰ روز باشد.",
  price: "قیمت باید یک عدد تومانی بزرگ‌تر از صفر باشد.",
  duplicate_code: "این کد پلن قبلاً استفاده شده است.",
  not_found: "پلن مورد نظر پیدا نشد.",
  in_use: "این پلن دارای اشتراک یا قانون کمیسیون است؛ به‌جای حذف آن را غیرفعال کنید.",
  pack: "تعداد ظرفیت باید بین ۱ تا ۱۰ و قیمت پک باید بزرگ‌تر از صفر باشد.",
};

const inputCls =
  "w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink outline-none focus:border-brand";
const labelCls = "mb-1 block text-xs font-bold text-ink";

export default async function AdminSubscriptionsPage({ searchParams }: PageProps) {
  await requireAdmin();
  const sp = searchParams ? await searchParams : undefined;

  const now = new Date();
  const [plans, activePlans, activeSubscriptions, packConfig] = await Promise.all([
    prisma.subscriptionPlan.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: { _count: { select: { subscriptions: true } } },
    }),
    prisma.subscriptionPlan.count({ where: { isActive: true } }),
    prisma.userSubscription.count({
      where: { status: "ACTIVE", expiresAt: { gt: now } },
    }),
    getCapacityPackConfig(),
  ]);

  const totalPlans = plans.length;
  const okMessage = sp?.ok ? OK_MESSAGES[sp.ok] : undefined;
  const errorMessage = sp?.error ? ERROR_MESSAGES[sp.error] : undefined;

  return (
    <div className="space-y-5">
      {okMessage ? (
        <div className="rounded-2xl border border-emerald-300/60 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200">
          {okMessage}
        </div>
      ) : null}
      {errorMessage ? (
        <div className="rounded-2xl border border-rose-300/60 bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
          {errorMessage}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="کل پلن‌ها" value={faNum(totalPlans)} icon={Layers} accent />
        <StatCard label="پلن‌های فعال" value={faNum(activePlans)} icon={CheckCircle2} />
        <StatCard label="اشتراک‌های فعال" value={faNum(activeSubscriptions)} icon={Users} />
        <StatCard
          label="پلن‌های غیرفعال"
          value={faNum(Math.max(0, totalPlans - activePlans))}
          icon={XCircle}
        />
      </div>

      <SectionCard
        title="پک ظرفیت هوش مصنوعی"
        description="وقتی سهمیهٔ ساخت برنامهٔ کاربر تمام می‌شود، می‌تواند پک ظرفیت بخرد. تعداد ظرفیت و قیمت را اینجا تعیین کنید؛ همان مقدار در مودال ساخت برنامه و صفحهٔ قیمت‌گذاری کاربران نمایش داده می‌شود."
        action={
          <Link
            href="/pricing"
            className="inline-flex items-center gap-1.5 rounded-xl bg-surface-2 px-3 py-2 text-xs font-bold text-muted transition-colors hover:text-ink"
          >
            <Eye className="size-4" />
            نمایش برای کاربران
          </Link>
        }
      >
        <div className="grid gap-4 lg:grid-cols-[0.85fr_1.15fr]">
          <div className="rounded-2xl border border-brand/25 bg-brand-soft/40 p-4">
            <p className="flex items-center gap-1.5 text-xs font-bold text-brand">
              <Sparkles className="size-4" />
              پیش‌نمایش پک فعلی
            </p>
            <div className="mt-3 flex items-start justify-between rounded-xl bg-surface px-3 py-2.5">
              <span className="flex items-center gap-1.5 text-xs text-muted">
                <Zap className="size-3.5 text-brand" />
                ظرفیت اضافی
              </span>
              <span className="tnum text-sm font-extrabold text-ink">
                {faNum(packConfig.packSlots)} ظرفیت
              </span>
            </div>
            <div className="mt-2 flex items-start justify-between rounded-xl bg-surface px-3 py-2.5">
              <span className="text-xs text-muted">قیمت هر پک</span>
              <span className="tnum text-sm font-extrabold text-ink">
                {faNum(packConfig.packPriceToman)} تومان
              </span>
            </div>
            <p className="mt-3 text-[11px] leading-5 text-muted">
              بدون نیاز به اشتراک پایه؛ ظرفیت خریداری‌شده فقط برای همان ماه مصرف می‌شود.
            </p>
          </div>

          <form action={saveCapacityPackSettings} className="grid content-start gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls}>تعداد ظرفیت هر پک</label>
              <input
                name="packSlots"
                type="number"
                inputMode="numeric"
                min={1}
                max={10}
                dir="ltr"
                required
                defaultValue={packConfig.packSlots}
                placeholder={String(DEFAULT_PACK_SLOTS)}
                className={inputCls}
              />
              <p className="mt-1 text-[10px] text-muted">
                بین ۱ تا ۱۰ ظرفیت · پیش‌فرض {faNum(DEFAULT_PACK_SLOTS)}
              </p>
            </div>
            <div>
              <label className={labelCls}>قیمت هر پک (تومان)</label>
              <input
                name="packPriceToman"
                type="number"
                inputMode="numeric"
                min={1}
                dir="ltr"
                required
                defaultValue={packConfig.packPriceToman}
                placeholder={String(DEFAULT_PACK_PRICE_TOMAN)}
                className={inputCls}
              />
              <p className="mt-1 text-[10px] text-muted">
                پیش‌فرض {faNum(DEFAULT_PACK_PRICE_TOMAN)} تومان
              </p>
            </div>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
              <SubmitButton
                pendingText="در حال ذخیره…"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-on-brand"
              >
                ذخیره تنظیمات پک
              </SubmitButton>
              <span className="text-[11px] text-muted">
                تغییرات بلافاصله در صفحهٔ قیمت‌گذاری و مودال ساخت برنامه اعمال می‌شود.
              </span>
            </div>
          </form>
        </div>
      </SectionCard>

      <SectionCard
        title="پلن اشتراک جدید"
        description="پلن‌های فعال بلافاصله در صفحهٔ /pricing برای کاربران نمایش داده می‌شوند."
        action={
          <Link
            href="/pricing"
            className="inline-flex items-center gap-1.5 rounded-xl bg-surface-2 px-3 py-2 text-xs font-bold text-muted transition-colors hover:text-ink"
          >
            <Eye className="size-4" />
            صفحهٔ کاربران
          </Link>
        }
      >
        <form action={createPlan} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-1">
            <label className={labelCls}>کد پلن</label>
            <input
              name="code"
              dir="ltr"
              required
              placeholder="monthly"
              className={inputCls}
            />
            <p className="mt-1 text-[10px] text-muted">انگلیسی، عدد و خط تیره</p>
          </div>
          <div className="lg:col-span-2">
            <label className={labelCls}>عنوان نمایشی</label>
            <input name="title" required placeholder="اشتراک یک‌ماهه" className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>مدت (روز)</label>
            <input
              name="durationDays"
              dir="ltr"
              inputMode="numeric"
              required
              defaultValue={30}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>قیمت (تومان)</label>
            <input
              name="priceToman"
              dir="ltr"
              inputMode="numeric"
              required
              placeholder="149000"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>ترتیب نمایش</label>
            <input
              name="sortOrder"
              dir="ltr"
              inputMode="numeric"
              defaultValue={0}
              className={inputCls}
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <label className={labelCls}>ویژگی‌ها</label>
            <textarea
              name="features"
              rows={3}
              placeholder={"هر ویژگی در یک خط؛ مثلاً:\nدسترسی کامل به برنامه‌ها\nبانک کامل حرکات"}
              className={inputCls}
            />
          </div>
          <div className="flex flex-col justify-end gap-3 sm:col-span-2 lg:col-span-2">
            <label className="flex items-center gap-2 text-sm font-semibold text-ink">
              <input
                type="checkbox"
                name="isActive"
                defaultChecked
                className="size-4 accent-[var(--brand)]"
              />
              نمایش به کاربران
            </label>
            <SubmitButton
              pendingText="در حال ساخت…"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-on-brand"
            >
              <Plus className="size-4" />
              ساخت پلن
            </SubmitButton>
          </div>
        </form>
      </SectionCard>

      <SectionCard
        title="پلن‌های اشتراک"
        description="فقط پلن‌های فعال در صفحهٔ کاربران دیده می‌شوند. ترتیب نمایش با فیلد «ترتیب» کنترل می‌شود."
      >
        {plans.length === 0 ? (
          <EmptyState
            icon={Layers}
            title="هنوز پلنی تعریف نشده"
            description="از فرم بالا اولین پلن اشتراک را بسازید."
          />
        ) : (
          <div className="space-y-3">
            {plans.map((plan) => (
              <div key={plan.id} className="rounded-2xl border border-line bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-extrabold text-ink">{plan.title}</h3>
                      <Badge tone={plan.isActive ? "green" : "gray"}>
                        {plan.isActive ? "فعال و قابل نمایش" : "غیرفعال"}
                      </Badge>
                      <span
                        dir="ltr"
                        className="rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[10px] text-muted"
                      >
                        {plan.code}
                      </span>
                    </div>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                      <span className="inline-flex items-center gap-1 font-bold text-ink">
                        <Wallet className="size-3.5 text-brand" />
                        {faNum(plan.priceToman)} تومان
                      </span>
                      <span>{faNum(plan.durationDays)} روز</span>
                      <span>ترتیب: {faNum(plan.sortOrder)}</span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="size-3.5" />
                        {faNum(plan._count.subscriptions)} اشتراک ثبت‌شده
                      </span>
                    </p>
                    {plan.features.length ? (
                      <ul className="mt-2 flex flex-wrap gap-1.5">
                        {plan.features.slice(0, 6).map((feature) => (
                          <li
                            key={feature}
                            className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand"
                          >
                            {feature}
                          </li>
                        ))}
                        {plan.features.length > 6 ? (
                          <li className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] text-muted">
                            +{faNum(plan.features.length - 6)} ویژگی
                          </li>
                        ) : null}
                      </ul>
                    ) : (
                      <p className="mt-2 text-[11px] text-muted">
                        بدون ویژگی سفارشی — صفحهٔ کاربران ویژگی‌های پیش‌فرض را نشان می‌دهد.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <form action={togglePlan}>
                      <input type="hidden" name="id" value={plan.id} />
                      <SubmitButton
                        pendingText="…"
                        className={`rounded-xl px-3 py-1.5 text-[11px] font-bold ${
                          plan.isActive
                            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        {plan.isActive ? "غیرفعال‌سازی" : "فعال‌سازی"}
                      </SubmitButton>
                    </form>
                    {plan._count.subscriptions === 0 ? (
                      <form action={deletePlan}>
                        <input type="hidden" name="id" value={plan.id} />
                        <SubmitButton
                          pendingText="…"
                          aria-label="حذف پلن"
                          className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/15 px-3 py-1.5 text-[11px] font-bold text-rose-700 dark:text-rose-300"
                        >
                          <Trash2 className="size-3.5" />
                          حذف
                        </SubmitButton>
                      </form>
                    ) : null}
                  </div>
                </div>

                <details className="group mt-3">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-[11px] font-bold text-muted hover:text-ink">
                    <Pencil className="size-3.5" />
                    ویرایش پلن
                  </summary>
                  <form action={updatePlan} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                    <input type="hidden" name="id" value={plan.id} />
                    <div className="lg:col-span-2">
                      <label className={labelCls}>عنوان نمایشی</label>
                      <input
                        name="title"
                        required
                        defaultValue={plan.title}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>مدت (روز)</label>
                      <input
                        name="durationDays"
                        dir="ltr"
                        inputMode="numeric"
                        required
                        defaultValue={plan.durationDays}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>قیمت (تومان)</label>
                      <input
                        name="priceToman"
                        dir="ltr"
                        inputMode="numeric"
                        required
                        defaultValue={plan.priceToman}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>ترتیب نمایش</label>
                      <input
                        name="sortOrder"
                        dir="ltr"
                        inputMode="numeric"
                        defaultValue={plan.sortOrder}
                        className={inputCls}
                      />
                    </div>
                    <div className="flex items-end">
                      <label className="flex items-center gap-2 pb-2 text-sm font-semibold text-ink">
                        <input
                          type="checkbox"
                          name="isActive"
                          defaultChecked={plan.isActive}
                          className="size-4 accent-[var(--brand)]"
                        />
                        نمایش به کاربران
                      </label>
                    </div>
                    <div className="sm:col-span-2 lg:col-span-4">
                      <label className={labelCls}>ویژگی‌ها</label>
                      <textarea
                        name="features"
                        rows={3}
                        defaultValue={plan.features.join("\n")}
                        className={inputCls}
                      />
                    </div>
                    <div className="flex flex-col justify-end gap-2 sm:col-span-2 lg:col-span-2">
                      <p className="text-[10px] text-muted">
                        کد پلن ({plan.code}) قابل تغییر نیست تا پرداخت‌های در جریان خراب نشوند.
                      </p>
                      <SubmitButton
                        pendingText="در حال ذخیره…"
                        className="w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-on-brand"
                      >
                        ذخیرهٔ تغییرات
                      </SubmitButton>
                    </div>
                  </form>
                </details>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
