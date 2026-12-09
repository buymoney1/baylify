"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles, Zap } from "lucide-react";
import { faNum } from "@/lib/format";
import { toman } from "@/lib/affiliate-labels";
import { purchaseCapacityPack } from "@/app/program/capacity-actions";

function newPurchaseToken(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Public capacity-pack offer on /pricing. Mirrors the add-on pack shown inside
 * the program quota modal, but is available to everyone (signed-in users can
 * buy directly; guests are pointed to login first).
 */
export function PricingCapacityPack({
  packSlots,
  packPriceToman,
  signedIn,
}: {
  packSlots: number;
  packPriceToman: number;
  signedIn: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idem, setIdem] = useState(() => newPurchaseToken());

  async function buy() {
    setPending(true);
    setError(null);
    try {
      const res = await purchaseCapacityPack(idem);
      if (!res) return; // gateway redirect is in progress
      if (!res.ok) {
        setIdem(newPurchaseToken());
        setError(res.error ?? "خرید پک ظرفیت ناموفق بود. لطفاً دوباره تلاش کنید.");
        return;
      }
      setIdem(newPurchaseToken());
      router.refresh();
    } catch (err) {
      // A server-action redirect surfaces as a special error; let navigation run.
      if (typeof err === "object" && err !== null && "digest" in err) return;
      setIdem(newPurchaseToken());
      setError("خرید پک ظرفیت ناموفق بود. لطفاً دوباره تلاش کنید.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="card mt-6 overflow-hidden">
      <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand">
            <Zap className="size-6" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-extrabold text-ink">پک ظرفیت هوش مصنوعی</h3>
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand">
                <Sparkles className="size-3" />
                بدون نیاز به اشتراک پایه
              </span>
            </div>
            <p className="mt-1.5 max-w-xl text-xs leading-6 text-muted">
              سهمیهٔ ماهانهٔ ساخت برنامه با هوش مصنوعی تمام شده؟ با هر پک،{" "}
              <b className="text-ink">{faNum(packSlots)} ظرفیت اضافه</b> برای همین ماه می‌گیری و
              بلافاصله می‌توانی برنامهٔ جدید بسازی.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
          <div className="flex items-baseline justify-between gap-1 rounded-xl bg-surface-2 px-4 py-2 sm:justify-end">
            <span className="tnum text-lg font-extrabold text-ink">{toman(packPriceToman)}</span>
            <span className="text-xs font-medium text-muted">تومان</span>
          </div>

          {signedIn ? (
            <button
              type="button"
              onClick={buy}
              disabled={pending}
              className="flex items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-extrabold text-on-brand transition hover:opacity-90 disabled:opacity-60"
            >
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Zap className="size-4" />}
              {pending ? "در حال انتقال به درگاه…" : "خرید پک ظرفیت"}
            </button>
          ) : (
            <Link
              href="/login"
              className="flex items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-extrabold text-on-brand transition hover:opacity-90"
            >
              برای خرید وارد شوید
            </Link>
          )}
        </div>
      </div>

      {error ? (
        <p className="border-t border-line bg-red-50 px-5 py-2.5 text-xs font-medium text-red-600 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      ) : null}
    </div>
  );
}
