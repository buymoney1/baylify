"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, PenLine, ShieldCheck } from "lucide-react";
import { signContract, type ActionState } from "./actions";

export function SignContractForm({
  contractId,
  defaultName,
}: {
  contractId: string;
  defaultName: string;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(signContract, null);
  const [agree, setAgree] = useState(false);

  useEffect(() => {
    if (state?.ok) toast.success("قرارداد با موفقیت امضا شد.");
    if (state?.error) toast.error(state.error);
  }, [state]);

  return (
    <form
      action={formAction}
      onReset={(e) => e.preventDefault()}
      className="mt-4 space-y-3 border-t border-line pt-4"
    >
      <input type="hidden" name="contractId" value={contractId} />

      <label className="flex items-start gap-2 text-xs leading-6 text-ink">
        <input
          type="checkbox"
          name="accept"
          value="1"
          checked={agree}
          onChange={(e) => setAgree(e.target.checked)}
          className="mt-1 size-4 accent-[var(--brand)]"
        />
        <span>متن کامل قرارداد را مطالعه کرده‌ام و با شرایط آن موافقم.</span>
      </label>

      <div className="space-y-1.5">
        <label htmlFor="signerName" className="block text-xs font-bold text-ink">
          نام و نام خانوادگی (امضای الکترونیکی)
        </label>
        <input
          id="signerName"
          name="signerName"
          defaultValue={defaultName}
          disabled={!agree}
          required
          className="w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-sm text-ink outline-none focus:border-brand focus:bg-surface disabled:opacity-50"
        />
      </div>

      <button
        type="submit"
        disabled={pending || !agree}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand px-4 py-3.5 text-sm font-bold text-on-brand transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : <PenLine className="size-4" />}
        {pending ? "در حال ثبت امضا…" : "امضای قرارداد"}
      </button>

      <p className="flex items-center gap-1.5 text-[11px] text-muted">
        <ShieldCheck className="size-3.5" /> این امضا به‌عنوان ثبت رضایت الکترونیکی شما ذخیره می‌شود.
      </p>
    </form>
  );
}
