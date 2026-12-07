import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Sparkles,
  Clock,
  ShieldCheck,
} from "lucide-react";

import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata: Metadata = {
  title: "تماس با ما | ورزام",
  description:
    "راه‌های ارتباط با تیم ورزام برای پشتیبانی، پیشنهادها و سوالات مربوط به حساب و اشتراک.",
};

// NOTE: جای‌نگهدار — این اطلاعات نمونه‌اند و باید با اطلاعات واقعی ورزام جایگزین شوند.
const CONTACTS = [
  {
    icon: Mail,
    label: "ایمیل",
    value: "support@varzam.app",
    href: "mailto:support@varzam.app",
    ltr: true,
  },
  {
    icon: Phone,
    label: "تلفن پشتیبانی",
    value: "۰۲۱-۰۰۰۰۰۰۰۰",
    href: "tel:+982100000000",
    ltr: false,
  },
  {
    icon: MessageCircle,
    label: "شبکه‌های اجتماعی",
    value: "@varzam",
    href: "https://instagram.com/varzam",
    ltr: true,
  },
];

export default function ContactPage() {
  return (
    <div className="min-w-0 overflow-x-clip pb-12">
      <header className="mx-auto flex w-full max-w-6xl min-w-0 items-center justify-between px-4 py-5 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5">
          <BrandLogo />
          <span className="text-lg font-extrabold tracking-tight text-ink">
            ورزام
          </span>
        </Link>
        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full border border-line px-4 py-2 text-sm font-bold text-ink transition-colors hover:bg-surface-2"
          >
            خانه
            <ArrowLeft className="size-4" />
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl min-w-0 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
        <section className="hero-surface relative min-w-0 overflow-hidden rounded-[2rem] px-6 py-10 text-white sm:px-10 sm:py-14">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold ring-1 ring-white/20 backdrop-blur">
            <Sparkles className="size-3.5" />
            تماس با ما
          </span>
          <h1 className="mt-4 text-[1.75rem] font-extrabold leading-tight tracking-tight sm:text-4xl">
            کنارت هستیم
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-7 text-white/85 sm:text-base">
            سوالی دربارهٔ حساب، اشتراک یا تمرین داری؟ پیشنهادی برای بهتر شدن
            ورزام داری؟ از راه‌های زیر با ما در تماس باش — خوشحال می‌شویم
            بشنویم.
          </p>
        </section>

        <section className="mt-10 min-w-0">
          <div className="grid min-w-0 gap-4 sm:grid-cols-3">
            {CONTACTS.map((item) => (
              <a
                key={item.label}
                href={item.href}
                className="card group min-w-0 p-5 transition-colors hover:border-brand/40"
              >
                <span className="grid size-11 place-items-center rounded-2xl bg-brand-soft text-brand transition-colors group-hover:bg-brand group-hover:text-on-brand">
                  <item.icon className="size-5" strokeWidth={2} />
                </span>
                <p className="mt-4 text-sm font-bold text-ink">{item.label}</p>
                <p
                  dir={item.ltr ? "ltr" : "rtl"}
                  className="mt-1 truncate text-sm text-muted"
                >
                  {item.value}
                </p>
              </a>
            ))}
          </div>
        </section>

        <section className="mt-10 min-w-0 grid gap-4 sm:grid-cols-2">
          <div className="card min-w-0 p-6">
            <div className="flex items-center gap-2 text-brand">
              <Clock className="size-5" />
              <h2 className="text-base font-extrabold text-ink">ساعات پاسخ‌گویی</h2>
            </div>
            <p className="mt-3 text-sm leading-7 text-muted">
              شنبه تا پنجشنبه، ساعت ۹ تا ۱۸. تلاش می‌کنیم در اولین فرصت به پیام
              تو پاسخ دهیم.
            </p>
          </div>

          <div className="card min-w-0 p-6">
            <div className="flex items-center gap-2 text-brand">
              <MapPin className="size-5" />
              <h2 className="text-base font-extrabold text-ink">پشتیبانی حساب</h2>
            </div>
            <p className="mt-3 text-sm leading-7 text-muted">
              برای مشکلات ورود یا اشتراک، شماره موبایل حسابت را در پیام ذکر کن
              تا سریع‌تر راهنمایی‌ات کنیم.
            </p>
          </div>
        </section>

        <section className="mt-10 min-w-0">
          <div className="card min-w-0 p-6 sm:p-8">
            <div className="flex items-center gap-2 text-brand">
              <ShieldCheck className="size-5" />
              <h2 className="text-lg font-extrabold text-ink">پیش از تماس</h2>
            </div>
            <p className="mt-3 text-sm leading-7 text-muted">
              پاسخ بسیاری از سوال‌های رایج دربارهٔ برنامهٔ تمرینی، اشتراک و
              امکانات را می‌توانی در صفحهٔ{" "}
              <Link href="/about" className="font-bold text-brand">
                درباره ما
              </Link>{" "}
              و{" "}
              <Link href="/pricing" className="font-bold text-brand">
                اشتراک
              </Link>{" "}
              پیدا کنی.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
