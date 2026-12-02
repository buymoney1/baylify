"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Loader2, Wallet } from "lucide-react";
import { requestPayout, type ActionState } from "./actions";
import { toman } from "@/lib/affiliate-labels";

export function PayoutForm({
  withdrawable,
  minPayout,
  hasBank,
}: {
  withdrawable: number;
  minPayout: number;
  hasBank: boolean;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    requestPayout,
    null,
  );

  useEffect(() => {
    if (state?.ok) toast.success("درخواست تسویه ثبت شد.");
    if (state?.error) toast.error(state.error);
  }, [state]);

  const canRequest = hasBank && withdrawable >= minPayout;

  return (
    <form action={formAction} className="space-y-3">
      <div className="flex items-center justify-between rounded-2xl bg-brand-soft px-4 py-3">
        <span className="text-xs font-medium text-ink">موجودی قابل برداشت</span>
        <span className="text-sm font-extrabold tnum text-brand">{toman(withdrawable)} تومان</span>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="amount" className="block text-xs font-bold text-ink">
          مبلغ درخواستی (تومان)
        </label>
        <input
          id="amount"
          name="amount"
          inputMode="numeric"
          dir="ltr"
          placeholder={String(minPayout)}
          className="tnum w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-sm text-ink outline-none focus:border-brand focus:bg-surface"
        />
        <p className="text-[11px] text-muted">حداقل مبلغ تسویه {toman(minPayout)} تومان است.</p>
      </div>
      <input type="hidden" name="note" value="" />
      {!hasBank ? (
        <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-[11px] font-medium text-amber-600 dark:text-amber-300">
          برای تسویه ابتدا اطلاعات بانکی را در تنظیمات تکمیل کنید.
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending || !canRequest}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand px-4 py-3 text-sm font-bold text-on-brand transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Wallet className="size-4" />}
        ثبت درخواست تسویه
      </button>
    </form>
  );
}
