import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Check, Dumbbell, Sparkles } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { getSessionUserId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = {
  title: "ثبت‌نام تکمیل شد | Varzam",
};

export default function OnboardingResultPage() {
  return (
    <Suspense fallback={<ResultSkeleton />}>
      <ResultContent />
    </Suspense>
  );
}

function ResultSkeleton() {
  return (
    <main className="min-h-dvh bg-canvas">
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
        <div className="size-16 animate-pulse rounded-3xl bg-surface-2" />
        <div className="mt-6 h-9 w-2/3 animate-pulse rounded-xl bg-surface-2" />
        <div className="mt-3 h-16 animate-pulse rounded-xl bg-surface-2" />
      </div>
    </main>
  );
}

async function ResultContent() {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");

  let name: string | null = null;
  let manual = false;
  try {
    const [user, onboarding] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, isOnboarded: true },
      }),
      prisma.onboardingResponse.findFirst({
        where: { userId },
        orderBy: { createdAt: "desc" },
        select: { answers: true },
      }),
    ]);
    if (!user?.isOnboarded) redirect("/onboarding");
    name = user.name;
    const answers = (onboarding?.answers ?? {}) as { programDelivery?: unknown };
    manual = answers.programDelivery === "MANUAL";
  } catch (error) {
    console.error("onboarding result lookup failed", error);
  }

  return (
    <main className="relative min-h-dvh overflow-hidden bg-canvas">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-40 mx-auto h-80 w-[36rem] rounded-full bg-brand/15 blur-3xl"
      />
      <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center px-5 py-10 text-center">
        <BrandLogo size={76} rounded="rounded-3xl" className="shadow-[0_24px_60px_-30px_rgba(16,64,48,0.7)]" />

        <span className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">
          <Check className="size-4" strokeWidth={3} /> ثبت‌نام تکمیل شد
        </span>

        <h1 className="mt-4 text-3xl font-extrabold leading-tight text-ink">
          مسیرت آماده شد
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          {name ? `${name} عزیز، ` : ""}
          {manual
            ? "پروفایلت ساخته شد و برنامهٔ شخصی‌ات آمادهٔ چیدن است. حالا حرکات خودت را یکی‌یکی وارد کن."
            : "پروفایل و برنامه تمرینی اختصاصی‌ات ساخته شد. حالا می‌توانی تمرین را شروع کنی و پیشرفتت را قدم‌به‌قدم ببینی."}
        </p>

        <div className="mt-8 w-full space-y-3">
          <Link
            href="/program"
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand px-4 py-3.5 text-base font-bold text-on-brand transition-opacity hover:opacity-90"
          >
            <Dumbbell className="size-5" />
            {manual ? "ورود به برنامهٔ شخصی و افزودن حرکات" : "مشاهده برنامه تمرینی"}
          </Link>
          <Link
            href="/"
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-line bg-surface px-4 py-3.5 text-base font-bold text-ink transition-colors hover:bg-surface-2"
          >
            <Sparkles className="size-5 text-brand" />
            رفتن به صفحه اصلی
          </Link>
        </div>

        <p className="mt-8 text-center text-xs leading-6 text-muted">
          {manual
            ? "هر زمان بخواهی می‌توانی از صفحهٔ برنامه، حرکت جدید اضافه کنی یا ست و تکرارها را تغییر دهی."
            : "برنامه اختصاصی براساس پاسخ‌های تو آماده شده است."}
        </p>
      </div>
    </main>
  );
}
