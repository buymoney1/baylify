"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, ShieldAlert, Sparkles } from "lucide-react";
import { faNum } from "@/lib/format";
import type { AiQuotaStatus } from "@/lib/ai-program";

/** Persian, step-by-step progress labels shown while a program is being built. */
const STEPS: string[] = [
  "بررسی پروفایل، تجهیزات و محدودیت‌ها",
  "تحلیل تاریخچهٔ برنامه‌های قبلی",
  "طراحی توازن عضلانی و انتخاب حرکات",
  "تنظیم ست‌ها، تکرارها و نکات مربی",
  "ذخیره و فعال‌سازی برنامه",
];

/**
 * Explains the user's generation limits before a rebuild starts: free users get
 * one lifetime AI build, subscribers get up to two per month (used/remaining).
 */
export function QuotaPanel({ quota, aiEnabled = true }: { quota: AiQuotaStatus; aiEnabled?: boolean }) {
  if (!aiEnabled) {
    return (
      <div className="rounded-2xl bg-surface-2 px-4 py-3 text-sm leading-6 text-ink">
        <p className="font-bold">ساخت با موتور الگوریتمی</p>
        <p className="mt-1 text-muted">
          نوع تمرین شما با موتور الگوریتمی ساخته می‌شود و سهمیهٔ هوش مصنوعی مصرف نمی‌شود.
        </p>
      </div>
    );
  }

  if (quota.isSubscriber) {
    return (
      <div className="rounded-2xl bg-surface-2 px-4 py-3 text-sm leading-6 text-ink">
        <p className="font-bold">اشتراک فعال</p>
        <p className="mt-1 text-muted">
          به عنوان کاربر دارای اشتراک، در ماه جاری <b>{faNum(quota.monthlyUsed)}</b> از <b>{faNum(quota.monthlyLimit)}</b>{" "}
          ظرفیت ساخت برنامه را استفاده کرده‌اید و <b>{faNum(quota.monthlyRemaining)}</b> ظرفیت باقی مانده است.
        </p>
        {quota.packCredits > 0 ? (
          <p className="mt-1 text-xs text-brand">
            شامل {faNum(quota.packCredits)} ظرفیت اضافی از پک خریداری‌شدهٔ این ماه.
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-surface-2 px-4 py-3 text-sm leading-6 text-ink">
      <p className="font-bold">پلن رایگان</p>
      {quota.freeAvailable ? (
        <p className="mt-1 text-muted">
          شما یک بار ساخت برنامهٔ رایگان با هوش مصنوعی دارید که هنوز استفاده نشده است. با این ساخت، سهمیهٔ رایگان شما
          مصرف می‌شود.
        </p>
      ) : quota.packRemaining > 0 ? (
        <p className="mt-1 text-muted">
          سهمیهٔ رایگان اولیهٔ شما استفاده شده، اما <b>{faNum(quota.packRemaining)}</b> ظرفیت از پک خریداری‌شده باقی
          مانده است و می‌توانید برنامهٔ جدید بسازید.
        </p>
      ) : (
        <p className="mt-1 text-muted">
          سهمیهٔ رایگان اولیهٔ شما قبلاً استفاده شده است. می‌توانید تنها با خرید یک پک ظرفیت اضافه، بدون اشتراک پایه،
          برنامهٔ جدید بسازید.
        </p>
      )}
    </div>
  );
}

/**
 * Full-screen, staged loading overlay. Shows the pipeline steps, a progress bar,
 * and a clear warning not to leave the page — plus a `beforeunload` guard so the
 * browser asks for confirmation if the user tries to close/navigate mid-build.
 */
export function GenerationProgressOverlay() {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 1750);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 px-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl bg-surface p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-brand-soft text-brand">
            <Sparkles className="size-6 animate-pulse" />
          </span>
          <div>
            <h3 className="text-base font-extrabold text-ink">در حال ساخت برنامهٔ اختصاصی شما</h3>
            <p className="text-xs text-muted">این فرایند ممکن است کمی طول بکشد.</p>
          </div>
        </div>

        <ul className="mt-5 space-y-3">
          {STEPS.map((label, i) => {
            const done = i < step;
            const current = i === step;
            return (
              <li key={label} className="flex items-center gap-3">
                <span
                  className={`grid size-6 shrink-0 place-items-center rounded-full ${
                    done ? "bg-brand text-on-brand" : current ? "bg-brand-soft text-brand" : "bg-surface-2 text-muted"
                  }`}
                >
                  {done ? (
                    <Check className="size-4" />
                  ) : current ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <span className="text-[11px] font-bold">{faNum(i + 1)}</span>
                  )}
                </span>
                <span className={`text-sm ${done || current ? "font-semibold text-ink" : "text-muted"}`}>{label}</span>
              </li>
            );
          })}
        </ul>

        <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-surface-2">
          <div
            className="shimmer h-full rounded-full bg-brand transition-[width] duration-700"
            style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
          />
        </div>

        <div className="mt-5 flex items-start gap-2 rounded-2xl border border-amber-300/60 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-900">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          <span>لطفاً تا پایان کامل ساخت برنامه از این صفحه خارج نشوید و منتظر بمانید.</span>
        </div>
      </div>
    </div>
  );
}
