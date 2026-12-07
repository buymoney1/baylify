import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  ArrowLeft,
  Dumbbell,
  Footprints,
  ChartColumn,
  Target,
  Sparkles,
  ShieldCheck,
} from "lucide-react";

import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata: Metadata = {
  title: "درباره ما | ورزام",
  description:
    "ورزام یک همراه تمرین برای بدنسازی و کلستنیکس است؛ برنامهٔ هوشمند، بانک حرکات و پیگیری پیشرفت در یک تجربهٔ ساده و حرفه‌ای.",
};

const OFFERINGS = [
  {
    icon: Dumbbell,
    title: "برنامهٔ تمرینی هوشمند",
    desc: "اسپلیت هفتگی متناسب با هدف، سطح و تجهیزات تو، بدون شلوغی و پیچیدگی.",
  },
  {
    icon: Footprints,
    title: "مهارت‌های کلستنیکس",
    desc: "از حرکات پایه تا مهارت‌های پیشرفته، با مسیر مرحله‌به‌مرحله و پیش‌نیاز مشخص.",
  },
  {
    icon: ChartColumn,
    title: "رکورد و پیشرفت",
    desc: "ست، تکرار، وزنه و حجم تمرین را ثبت کن و روند پیشرفتت را ببین.",
  },
  {
    icon: Target,
    title: "متناسب با تو",
    desc: "بر اساس سطح، تیپ بدنی و هدفی که انتخاب می‌کنی، مسیرت شخصی‌سازی می‌شود.",
  },
];

export default function AboutPage() {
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
            دربارهٔ ورزام
          </span>
          <h1 className="mt-4 text-[1.75rem] font-extrabold leading-tight tracking-tight sm:text-4xl">
            تمرین جدی، با مسیری روشن
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-7 text-white/85 sm:text-base">
            ورزام با یک هدف ساده ساخته شد: ورزشکار در مسیر تمرینش بداند دقیقاً
            چه می‌کند و کجای مسیر ایستاده. نه شلوغی اضافه، نه داده‌های پراکنده —
            فقط ابزارهایی که به پیشرفت واقعی کمک می‌کنند.
          </p>
        </section>

        <section className="mt-10 min-w-0">
          <h2 className="text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
            چه چیزی ارائه می‌دهیم؟
          </h2>
          <div className="mt-5 grid min-w-0 gap-4 sm:grid-cols-2">
            {OFFERINGS.map((item) => (
              <div key={item.title} className="card min-w-0 p-5">
                <span className="grid size-11 place-items-center rounded-2xl bg-brand-soft text-brand">
                  <item.icon className="size-5" strokeWidth={2} />
                </span>
                <h3 className="mt-4 text-base font-bold text-ink">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-sm leading-6 text-muted">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </section>


        <section className="mt-10 min-w-0 overflow-hidden rounded-[2rem] border border-line bg-surface p-8 text-center sm:p-10">
          <h2 className="text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
            آماده‌ای شروع کنی؟
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">
            حساب بساز و اولین برنامه‌ات را از همین امروز دریافت کن.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/start"
              className="inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3.5 text-sm font-extrabold text-on-brand transition-opacity hover:opacity-90"
            >
              شروع رایگان
              <ArrowLeft className="size-4" />
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center gap-2 rounded-full border border-line px-6 py-3.5 text-sm font-bold text-ink transition-colors hover:bg-surface-2"
            >
              تماس با ما
              <ArrowRight className="size-4" />
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
