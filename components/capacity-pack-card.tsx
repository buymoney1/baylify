"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Zap } from "lucide-react";
import { faNum } from "@/lib/format";
import type { AiQuotaStatus } from "@/lib/ai-program";
import { purchaseCapacityPack } from "@/app/program/capacity-actions";

/**
 * Compact, mobile-first CTA shown inside the quota modal when a user has run
 * out of AI generation capacity. Lets them buy an add-on capacity pack (extra
 * slots for the current month) without a base subscription, then refreshes so
 * they can regenerate immediately.
 */
export function CapacityPackCard({ quota }: { quota: AiQuotaStatus }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Stable per purchase attempt — guards double-clicks / retries server-side.
  const [idem] = useState(() =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `p${Date.now().toString(36)}`,
  );

  async function buy() {
    setPending(true);
    setError(null);
    const res = await purchaseCapacityPack(idem);
    setPending(false);
    if (!res.ok) {
      setError(res.error ?? "خرید پک ظرفیت ناموفق بود. لطفاً دوباره تلاش کنید.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="mt-3 rounded-2xl border border-brand/30 bg-brand-soft/50 px-4 py-3">
      <div className="flex items-center gap-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-brand text-on-brand">
          <Zap className="size-4" />
        </span>
        <p className="text-sm font-extrabold text-ink">فقط پک ظرفیت اضافهٔ هوش مصنوعی</p>
      </div>
      <p className="mt-2 text-xs leading-6 text-muted">
        بدون نیاز به اشتراک پایه، برای همین دوره <b>{faNum(quota.packSize)} ظرفیت اضافه</b> می‌گیری و بلافاصله
        می‌توانی برنامهٔ جدید بسازی.
      </p>
      <div className="mt-2 flex items-center justify-between rounded-xl bg-surface px-3 py-2">
        <span className="text-xs text-muted">{faNum(quota.packSize)} ظرفیت اضافی</span>
        <span className="text-sm font-extrabold text-ink">{faNum(quota.packPriceToman)} تومان</span>
      </div>
      {error ? (
        <p className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-600 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        onClick={buy}
        disabled={pending}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-3 py-2.5 text-sm font-extrabold text-on-brand transition hover:opacity-90 disabled:opacity-60"
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Zap className="size-4" />}
        {pending ? "در حال خرید…" : "خرید پک ظرفیت و ساخت برنامه"}
      </button>
    </div>
  );
}
