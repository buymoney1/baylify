import type { Metadata } from "next";
import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "ورود | Bylify",
  description: "ورود به حساب بایلیفای برای دیدن برنامه تمرینی امروز.",
};

export default function LoginPage() {
  return (
    <main className="relative min-h-dvh overflow-hidden bg-canvas">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-40 mx-auto h-80 w-[36rem] rounded-full bg-brand/15 blur-3xl"
      />

      <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 py-6">
        <header className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandLogo />
            <span className="text-xl font-extrabold tracking-tight text-ink">
              Bylify
            </span>
          </Link>
          <ThemeToggle />
        </header>

        <div className="mt-12">
          <p className="text-sm font-semibold text-brand">Bylify</p>
          <h1 className="mt-2 text-3xl font-extrabold leading-tight text-ink">
            خوش برگشتی
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted">
            وارد شو تا برنامه امروزت رو ببینی و مسیرت رو ادامه بدی.
          </p>
        </div>

        <div className="mt-8 rounded-[1.75rem] border border-line bg-surface p-5 shadow-[0_24px_60px_-40px_rgba(16,64,48,0.45)]">
          <LoginForm />
        </div>

        <p className="mt-auto pt-8 text-center text-xs leading-6 text-muted">
          با ورود به Bylify، قوانین استفاده و حریم خصوصی را می‌پذیری.
        </p>
      </div>
    </main>
  );
}
