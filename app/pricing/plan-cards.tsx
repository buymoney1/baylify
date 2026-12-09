"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { Check, Loader2, Sparkles } from "lucide-react";
import { purchasePlan, type PurchaseState } from "./actions";
import { toman } from "@/lib/affiliate-labels";

type Plan = {
  code: string;
  title: string;
  priceToman: number;
  durationDays: number;
  features: string[];
};

/** Per-submit idempotency token (browser only; keeps double-clicks deduped). */
function newIdem(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function PlanCard({ plan, highlight }: { plan: Plan; highlight: boolean }) {
  const [state, formAction, pending] = useActionState<PurchaseState, FormData>(
    purchasePlan,
    null,
  );
  // Generated on submit rather than on render so each purchase attempt gets a
  // fresh idempotency key (a completed purchase must not be replayed), while
  // double-clicks within the same form submission stay deduped.
  const idemRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state?.ok) {
      toast.success("اشتراک با موفقیت فعال شد.");
      // Allow another purchase/renewal from this same card.
      if (idemRef.current) idemRef.current.value = "";
    }
    if (state?.error) {
      toast.error(state.error);
      // Let the next click start a fresh payment attempt/token.
      if (idemRef.current) idemRef.current.value = "";
    }
  }, [state]);

  const months = Math.round(plan.durationDays / 30);
  const perMonth = Math.round(plan.priceToman / Math.max(1, months));

  return (
    <div
      className={`card flex flex-col gap-4 p-5 ${
        highlight ? "ring-2 ring-brand" : ""
      }`}
    >
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-lg font-extrabold text-ink">{plan.title}</h3>
          <p className="mt-1 text-xs text-muted">به مدت {plan.durationDays} روز</p>
        </div>
        {highlight ? (
          <span className="badge inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-bold text-brand">
            <Sparkles className="size-3" /> پیشنهاد
          </span>
        ) : null}
      </div>

      <div>
        <span className="text-3xl font-extrabold tnum text-ink">{toman(plan.priceToman)}</span>
        <span className="ms-1 text-sm font-medium text-muted">تومان</span>
        {months > 1 ? (
          <p className="mt-1 text-xs text-muted">معادل {toman(perMonth)} تومان در ماه</p>
        ) : null}
      </div>

      <ul className="space-y-2 text-sm text-ink">
        {(plan.features.length
          ? plan.features
          : ["دسترسی کامل به برنامه‌ها", "بانک کامل حرکات", "آمار و تحلیل پیشرفت"]
        ).map((f) => (
          <li key={f} className="flex items-center gap-2">
            <Check className="size-4 shrink-0 text-brand" /> {f}
          </li>
        ))}
      </ul>

      <form
        action={formAction}
        className="mt-auto"
        onSubmit={() => {
          if (idemRef.current && !idemRef.current.value) {
            idemRef.current.value = newIdem();
          }
        }}
      >
        <input type="hidden" name="planCode" value={plan.code} />
        <input ref={idemRef} type="hidden" name="idem" defaultValue="" />
        <button
          type="submit"
          disabled={pending}
          className={`flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold transition-opacity hover:opacity-90 disabled:opacity-60 ${
            highlight ? "bg-brand text-on-brand" : "bg-surface-2 text-ink"
          }`}
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : null}
          {pending ? "در حال فعال‌سازی…" : "انتخاب و فعال‌سازی"}
        </button>
      </form>
    </div>
  );
}

export function PricingPlans({ plans }: { plans: Plan[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {plans.map((plan, i) => (
        <PlanCard key={plan.code} plan={plan} highlight={i === 2} />
      ))}
    </div>
  );
}
