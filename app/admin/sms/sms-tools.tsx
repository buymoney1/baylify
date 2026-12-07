"use client";

import { useActionState } from "react";
import { Loader2, PlugZap, Send } from "lucide-react";
import {
  testSmsConnection,
  sendTestSms,
  type ConnResult,
  type SendResult,
} from "./actions";

const inputCls = "w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink";

/** Test-connection button for the SMS.ir service. */
export function TestSmsButton() {
  const [state, formAction, pending] = useActionState<ConnResult, FormData>(
    async () => testSmsConnection(),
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
          {pending ? "در حال تست…" : "تست اتصال پیامک"}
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

/** Form to send a one-off test SMS. */
export function SendTestSmsForm() {
  const [state, formAction, pending] = useActionState<SendResult, FormData>(
    sendTestSms,
    null,
  );
  return (
    <form action={formAction} className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          name="phone"
          dir="ltr"
          inputMode="tel"
          placeholder="۰۹۱۲۳۴۵۶۷۸۹"
          className={inputCls}
        />
        <input
          name="text"
          placeholder="متن پیامک آزمایشی (اختیاری)"
          className={inputCls}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-2xl bg-brand px-5 py-2.5 text-xs font-bold text-on-brand transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          {pending ? "در حال ارسال…" : "ارسال پیامک آزمایشی"}
        </button>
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
    </form>
  );
}
