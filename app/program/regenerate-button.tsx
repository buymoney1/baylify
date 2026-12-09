"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import type { AiQuotaStatus } from "@/lib/ai-program";
import { QuotaPanel, GenerationProgressOverlay } from "@/components/generation-ui";
import { CapacityPackCard } from "@/components/capacity-pack-card";
import { regenerateProgramActionState } from "./actions";

/**
 * Prominent "rebuild program" trigger with a pre-flight confirmation modal that
 * explains quota limits, a staged loading overlay during the build, and inline
 * error handling. Keeps the old program intact unless the rebuild succeeds.
 */
export function ProgramRegenerateButton({ quota, aiEnabled }: { quota: AiQuotaStatus; aiEnabled: boolean }) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setRunning(true);
    setError(null);
    const res = await regenerateProgramActionState();
    setRunning(false);
    if (!res.ok) {
      setError(res.error ?? "ساخت برنامه جدید ناموفق بود؛ برنامه قبلی شما حفظ شد.");
      return;
    }
    setConfirmOpen(false);
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setConfirmOpen(true);
        }}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-brand/40 bg-gradient-to-l from-brand/10 to-brand-soft px-4 py-3.5 text-base font-extrabold text-brand shadow-sm transition hover:border-brand/60 hover:from-brand/15 hover:to-brand-soft active:scale-[0.99]"
      >
        <Sparkles className="size-4" />
        ساخت مجدد برنامه بر اساس پروفایل فعلی
      </button>

      {confirmOpen && !running ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-md rounded-3xl bg-surface p-5 shadow-xl">
            <h3 className="text-base font-extrabold text-ink">ساخت برنامهٔ جدید</h3>
            <p className="mt-2 text-sm leading-6 text-muted">
              برنامهٔ فعلی شما آرشیو می‌شود و برنامهٔ جدید متناسب با پروفایل و شرایط شما ساخته می‌شود. اطلاعات
              تمرین‌ها، رکوردها و سوابق شما حفظ می‌شوند.
            </p>
            <div className="mt-3">
              <QuotaPanel quota={quota} aiEnabled={aiEnabled} />
            </div>

            {error ? (
              <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-600 dark:bg-red-950/40 dark:text-red-300">
                {error}
              </p>
            ) : null}

            <div className="mt-4 flex flex-col gap-2">
              {!quota.canGenerate && aiEnabled ? (
                <CapacityPackCard quota={quota} />
              ) : (
                <button
                  type="button"
                  onClick={confirm}
                  className="flex items-center justify-center gap-2 rounded-xl bg-brand px-3 py-3 text-sm font-extrabold text-on-brand shadow-md ring-2 ring-brand/30 transition hover:opacity-90"
                >
                  <Sparkles className="size-4" />
                  تایید و ساخت برنامه
                </button>
              )}
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="rounded-xl border border-line bg-surface px-3 py-2.5 text-sm font-bold text-ink"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {running ? <GenerationProgressOverlay /> : null}
    </>
  );
}
