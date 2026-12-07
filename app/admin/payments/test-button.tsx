"use client";

import { useActionState } from "react";
import { Loader2, PlugZap } from "lucide-react";
import { testZibalConnection, type TestResult } from "./actions";

/** Button that runs the Zibal test-connection action and shows the result. */
export function TestZibalButton() {
  const [state, formAction, pending] = useActionState<TestResult, FormData>(
    async () => testZibalConnection(),
    null,
  );

  return (
    <div className="space-y-2">
      <form action={formAction}>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-2xl border border-line bg-surface-2 px-4 py-2.5 text-xs font-bold text-ink transition-colors hover:bg-surface disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <PlugZap className="size-4" />}
          {pending ? "در حال تست…" : "تست اتصال درگاه"}
        </button>
      </form>
      {state ? (
        <p
          className={`text-xs leading-6 ${
            state.ok ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
          }`}
        >
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
