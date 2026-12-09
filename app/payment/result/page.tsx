import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock3, XCircle } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";

export const metadata: Metadata = {
  title: "نتیجه پرداخت | ورزام",
};

export const instant = false;

type PageProps = {
  searchParams?:
    | Promise<{ status?: string; kind?: string; message?: string; ref?: string }>
    | { status?: string; kind?: string; message?: string; ref?: string };
};

type Status = "success" | "failed" | "cancelled";

const COPY: Record<Status, { title: string; body: string }> = {
  success: {
    title: "پرداخت با موفقیت انجام شد",
    body: "تراکنش شما تأیید شد و خرید بلافاصله فعال شد.",
  },
  failed: {
    title: "پرداخت انجام نشد",
    body: "تراکنش تأیید نشد و مبلغی از حساب شما کم نشده است. می‌توانید دوباره تلاش کنید.",
  },
  cancelled: {
    title: "پرداخت لغو شد",
    body: "پرداخت پیش از تکمیل لغو شد. هر زمان بخواهید می‌توانید دوباره تلاش کنید.",
  },
};

export default async function PaymentResultPage({ searchParams }: PageProps) {
  const sp = searchParams ? await searchParams : undefined;
  const status: Status =
    sp?.status === "success" || sp?.status === "cancelled" ? sp.status : "failed";
  const kind = sp?.kind === "ai-pack" ? "ai-pack" : "subscription";
  const copy = COPY[status];
  const isSuccess = status === "success";

  const primaryHref = kind === "ai-pack" || isSuccess ? "/program" : "/pricing";
  const primaryLabel = isSuccess
    ? "رفتن به برنامه تمرینی"
    : kind === "ai-pack"
      ? "بازگشت به برنامه"
      : "بازگشت به صفحه اشتراک";

  return (
    <main className="relative min-h-dvh overflow-hidden bg-canvas">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-40 mx-auto h-80 w-[36rem] rounded-full bg-brand/15 blur-3xl"
      />
      <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center px-5 py-10 text-center">
        <BrandLogo size={72} rounded="rounded-3xl" />

        <span
          className={`mt-5 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
            status === "success"
              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              : status === "cancelled"
                ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
          }`}
        >
          {status === "success" ? (
            <CheckCircle2 className="size-4" />
          ) : status === "cancelled" ? (
            <Clock3 className="size-4" />
          ) : (
            <XCircle className="size-4" />
          )}
          {kind === "ai-pack" ? "خرید پک ظرفیت هوش مصنوعی" : "خرید اشتراک"}
        </span>

        <h1 className="mt-4 text-2xl font-extrabold leading-tight text-ink sm:text-3xl">
          {copy.title}
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted">{copy.body}</p>

        {sp?.ref ? (
          <p className="mt-4 rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">
            شماره پیگیری: <span dir="ltr" className="font-mono text-ink">{sp.ref}</span>
          </p>
        ) : null}

        {!isSuccess && sp?.message ? (
          <p className="mt-4 w-full rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium leading-5 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
            {sp.message}
          </p>
        ) : null}

        <div className="mt-8 w-full space-y-3">
          <Link
            href={primaryHref}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand px-4 py-3.5 text-base font-bold text-on-brand transition-opacity hover:opacity-90"
          >
            {primaryLabel}
          </Link>
          <Link
            href="/"
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-sm font-bold text-ink transition-colors hover:bg-surface-2"
          >
            <ArrowRight className="size-4" />
            رفتن به صفحه اصلی
          </Link>
        </div>
      </div>
    </main>
  );
}
