import Link from "next/link";
import {
  BadgePercent,
  BarChart3,
  Link2,
  LayoutDashboard,
  Wallet,
  Users,
  ArrowRight,
  Clock,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getSessionUserId } from "@/lib/auth";
import { getAffiliateSettings } from "@/lib/affiliate";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui-kit";
import { ApplyForm } from "./apply-form";
import { APPLICATION_STATUS_LABEL, APPLICATION_STATUS_TONE, toman } from "@/lib/affiliate-labels";
import { faDate } from "@/lib/format";

export const instant = false;

const BENEFITS = [
  { icon: BadgePercent, title: "کمیسیون از فروش اشتراک", desc: "از هر فروش موفق اشتراک بایلیفای کمیسیون دریافت می‌کنی." },
  { icon: Link2, title: "لینک اختصاصی", desc: "لینک و کد معرف مخصوص خودت برای اشتراک‌گذاری در شبکه‌های اجتماعی." },
  { icon: BarChart3, title: "آمار دقیق فروش", desc: "کلیک، ثبت‌نام، فروش و نرخ تبدیل را لحظه‌ای ببین." },
  { icon: Wallet, title: "درآمد و تسویه", desc: "درآمدت را پیگیری کن و درخواست تسویه ثبت کن." },
  { icon: Users, title: "پنل اختصاصی", desc: "داشبورد کامل برای مدیریت لینک‌ها و عملکرد." },
  { icon: LayoutDashboard, title: "گزارش عملکرد", desc: "نمودار درآمد و گزارش فروش در بازه‌های زمانی." },
];

export default async function PartnersLandingPage() {
  const userId = await getSessionUserId();
  const settings = await getAffiliateSettings();

  let partner = null;
  let application = null;
  if (userId) {
    [partner, application] = await Promise.all([
      prisma.partnerProfile.findUnique({ where: { userId }, select: { id: true, status: true } }),
      prisma.partnerApplication.findFirst({
        where: { userId },
        orderBy: { createdAt: "desc" },
        select: { id: true, status: true, rejectionReason: true, createdAt: true },
      }),
    ]);
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:py-12">
      <div className="mb-8 flex items-center justify-between">
        <Link href={userId ? "/" : "/login"} className="flex items-center gap-2 text-sm font-bold text-brand">
          <ArrowRight className="size-4" />
          {userId ? "بازگشت به خانه" : "ورود"}
        </Link>
        <ThemeToggle />
      </div>

      <header className="text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">
          <Users className="size-3.5" /> همکاری در فروش بایلیفای
        </span>
        <h1 className="mx-auto mt-4 max-w-2xl text-3xl font-extrabold leading-tight text-ink sm:text-4xl">
          با معرفی بایلیفای، درآمد بساز
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-muted">
          به شبکه همکاران فروش بایلیفای بپیوند. لینک اختصاصی بگیر، اشتراک معرفی کن و از هر فروش موفق
          کمیسیون دریافت کن.
        </p>
      </header>

      <section className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {BENEFITS.map((b) => (
          <div key={b.title} className="card p-4">
            <span className="grid size-10 place-items-center rounded-2xl bg-brand-soft text-brand">
              <b.icon className="size-5" />
            </span>
            <h3 className="mt-3 text-sm font-extrabold text-ink">{b.title}</h3>
            <p className="mt-1 text-xs leading-6 text-muted">{b.desc}</p>
          </div>
        ))}
      </section>

      {/* Commission snapshot */}
      <section className="card mt-6 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-ink">شرایط کلی همکاری</h2>
          <Badge tone="brand">کمیسیون پیش‌فرض {Math.round(settings.defaultCommissionBps / 100)}٪</Badge>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-surface-2 p-4">
            <p className="text-xs text-muted">حداقل مبلغ تسویه</p>
            <p className="mt-1 text-lg font-extrabold tnum text-ink">{toman(settings.minPayoutToman)} تومان</p>
          </div>
          <div className="rounded-2xl bg-surface-2 p-4">
            <p className="text-xs text-muted">دوره انتظار کمیسیون</p>
            <p className="mt-1 text-lg font-extrabold tnum text-ink">{settings.commissionHoldDays} روز</p>
          </div>
          <div className="rounded-2xl bg-surface-2 p-4">
            <p className="text-xs text-muted">مدت اعتبار لینک معرف</p>
            <p className="mt-1 text-lg font-extrabold tnum text-ink">{settings.referralCookieDays} روز</p>
          </div>
        </div>
      </section>

      {/* Status / application area */}
      <section className="mt-8">
        {!userId ? (
          <div className="card p-6 text-center">
            <h2 className="text-lg font-extrabold text-ink">برای ثبت درخواست همکاری وارد شوید</h2>
            <p className="mt-2 text-sm text-muted">ابتدا با شماره موبایل خود وارد حساب شوید تا فرم درخواست را تکمیل کنید.</p>
            <Link
              href="/login"
              className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-brand px-5 py-3 text-sm font-bold text-on-brand"
            >
              ورود و ادامه
            </Link>
          </div>
        ) : partner ? (
          <div className="card flex flex-wrap items-center justify-between gap-3 p-6">
            <div>
              <h2 className="text-lg font-extrabold text-ink">شما همکار بایلیفای هستید</h2>
              <p className="mt-1 text-sm text-muted">به داشبورد اختصاصی خود بروید و درآمدتان را مدیریت کنید.</p>
            </div>
            <Link href="/partner" className="inline-flex items-center gap-2 rounded-2xl bg-brand px-5 py-3 text-sm font-bold text-on-brand">
              <LayoutDashboard className="size-4" /> داشبورد همکاری
            </Link>
          </div>
        ) : application && ["PENDING", "UNDER_REVIEW"].includes(application.status) ? (
          <div className="card p-6">
            <div className="flex items-center gap-2">
              <Clock className="size-5 text-brand" />
              <h2 className="text-lg font-extrabold text-ink">درخواست شما در حال بررسی است</h2>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted">
              <Badge tone={APPLICATION_STATUS_TONE[application.status]}>
                {APPLICATION_STATUS_LABEL[application.status]}
              </Badge>
              <span>تاریخ ثبت: {faDate(application.createdAt)}</span>
            </div>
            <p className="mt-3 text-xs leading-6 text-muted">
              نتیجه بررسی از طریق اعلان‌ها به شما اطلاع داده می‌شود.
            </p>
          </div>
        ) : (
          <div className="card p-6">
            <h2 className="text-lg font-extrabold text-ink">فرم درخواست همکاری</h2>
            <p className="mb-4 mt-1 text-xs text-muted">
              اطلاعات زیر را کامل کنید تا درخواست شما برای بررسی ارسال شود.
            </p>
            {application?.status === "REJECTED" && application.rejectionReason ? (
              <p className="mb-3 rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-300">
                دلیل رد درخواست قبلی: {application.rejectionReason}
              </p>
            ) : null}
            {application?.status === "NEEDS_CORRECTION" ? (
              <p className="mb-3 rounded-xl bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-600 dark:text-amber-300">
                لطفاً اطلاعات را اصلاح کرده و دوباره ارسال کنید.
              </p>
            ) : null}
            <ApplyForm />
          </div>
        )}
      </section>

      {!settings.acceptNewPartners ? (
        <p className="mt-4 text-center text-xs text-rose-500">پذیرش همکار جدید در حال حاضر غیرفعال است.</p>
      ) : null}
    </div>
  );
}
