import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getSessionUserId } from "@/lib/auth";
import { getCapacityPackConfig } from "@/lib/ai-config";
import { ThemeToggle } from "@/components/theme-toggle";
import { PricingPlans } from "./plan-cards";
import { PricingCapacityPack } from "./capacity-pack";

export const instant = false;

export default async function PricingPage() {
  const userId = await getSessionUserId();
  const [plans, packConfig] = await Promise.all([
    prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
      select: { code: true, title: true, priceToman: true, durationDays: true, features: true },
    }),
    getCapacityPackConfig(),
  ]);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:py-12">
      <div className="mb-8 flex items-center justify-between">
        <Link href={userId ? "/" : "/login"} className="flex items-center gap-2 text-sm font-bold text-brand">
          <ArrowRight className="size-4" />
          {userId ? "بازگشت به خانه" : "ورود"}
        </Link>
        <ThemeToggle />
      </div>

      <header className="mb-8 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">
          <ShieldCheck className="size-3.5" /> اشتراک ورزام
        </span>
        <h1 className="mt-4 text-3xl font-extrabold text-ink sm:text-4xl">
          مسیرت را به سطح بعد ببر
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm text-muted">
          با فعال‌سازی اشتراک، به تمام امکانات تمرین، بانک حرکات و تحلیل پیشرفت دسترسی کامل پیدا می‌کنی.
        </p>
      </header>

      <PricingPlans plans={plans} />

      <PricingCapacityPack
        packSlots={packConfig.packSlots}
        packPriceToman={packConfig.packPriceToman}
        signedIn={Boolean(userId)}
      />

      {!userId ? (
        <p className="mt-6 text-center text-sm text-muted">
          برای خرید ابتدا{" "}
          <Link href="/login" className="font-bold text-brand">
            وارد حساب
          </Link>{" "}
          شوید.
        </p>
      ) : null}

      <p className="mx-auto mt-8 max-w-xl text-center text-[11px] leading-6 text-muted">
        پرداخت امن از طریق درگاه زیبال انجام می‌شود. اشتراک یا پک ظرفیت فقط پس از تأیید نهایی
        تراکنش توسط درگاه فعال می‌شود.
      </p>
    </div>
  );
}
