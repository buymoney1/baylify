"use client";

import { useActionState } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";
import { authenticate, type AuthState } from "./actions";

export function LoginForm() {
  const [state, formAction, pending] = useActionState<AuthState, FormData>(
    authenticate,
    null,
  );

  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-2">
        <label htmlFor="phone" className="block text-sm font-medium text-ink">
          شماره موبایل
        </label>
        <input
          id="phone"
          name="phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          dir="ltr"
          placeholder="09xxxxxxxxx"
          required
          className="tnum w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-start text-ink outline-none transition-colors placeholder:text-muted focus:border-brand focus:bg-surface"
        />
      </div>

      <div className="space-y-2">
        <label htmlFor="password" className="block text-sm font-medium text-ink">
          رمز عبور
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          dir="ltr"
          placeholder="••••••••"
          required
          minLength={6}
          className="w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-start text-ink outline-none transition-colors placeholder:text-muted focus:border-brand focus:bg-surface"
        />
      </div>

      {state?.error ? (
        <p
          role="alert"
          className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-600 dark:bg-red-950/40 dark:text-red-300"
        >
          {state.error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand px-4 py-3.5 text-base font-bold text-on-brand transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        {pending ? (
          <Loader2 className="size-5 animate-spin" />
        ) : (
          <ArrowLeft className="size-5" />
        )}
        <span>{pending ? "در حال ورود…" : "ورود به حساب"}</span>
      </button>

      <p className="text-center text-xs leading-6 text-muted">
        اگر برای اولین بار وارد می‌شوی، حسابت به‌صورت خودکار ساخته می‌شود.
      </p>
    </form>
  );
}
