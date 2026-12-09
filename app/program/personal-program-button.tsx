"use client";

import { useState } from "react";
import { Loader2, ListChecks } from "lucide-react";
import { toast } from "sonner";
import { createPersonalProgramAction } from "./actions";

/**
 * Start a fresh empty personal program. The user's current active program is
 * archived (not deleted) and a new blank scaffold with their training days opens
 * in customization mode. A confirm step prevents accidental replacement.
 */
export function PersonalProgramButton() {
  const [pending, setPending] = useState(false);

  async function start() {
    if (
      !window.confirm(
        "یک برنامهٔ شخصی خالی جدید ساخته شود؟ برنامهٔ فعلی به آرشیو می‌رود و سوابق تمرین شما حفظ می‌ماند.",
      )
    ) {
      return;
    }
    setPending(true);
    try {
      await createPersonalProgramAction();
    } catch (err) {
      // A server-action redirect surfaces as a special error; let navigation run.
      if (typeof err === "object" && err !== null && "digest" in err) return;
      toast.error("ساخت برنامهٔ شخصی ناموفق بود. لطفاً دوباره تلاش کنید.");
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void start()}
      disabled={pending}
      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-brand/40 bg-surface px-3 py-2 text-xs font-bold text-brand transition hover:bg-brand-soft disabled:opacity-60"
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <ListChecks className="size-3.5" />}
      ساخت برنامهٔ شخصی خالی جدید
    </button>
  );
}
