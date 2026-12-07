"use client";

import { useActionState } from "react";
import { LifeBuoy, Loader2, Send } from "lucide-react";
import { createTicket, type TicketFormState } from "./actions";
import { TICKET_CATEGORIES } from "@/lib/support-labels";

const inputCls =
  "w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-ink outline-none transition-colors focus:border-brand focus:bg-surface";

export function NewTicketForm() {
  const [state, formAction, pending] = useActionState<TicketFormState, FormData>(
    createTicket,
    null,
  );

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <label htmlFor="subject" className="mb-1.5 block text-xs font-bold text-ink">
          عنوان تیکت
        </label>
        <input
          id="subject"
          name="subject"
          maxLength={120}
          placeholder="خلاصهٔ کوتاه مشکل یا سوال"
          className={inputCls}
        />
      </div>

      <div>
        <label htmlFor="category" className="mb-1.5 block text-xs font-bold text-ink">
          موضوع
        </label>
        <select id="category" name="category" defaultValue="" className={inputCls}>
          <option value="" disabled>
            یک موضوع انتخاب کنید
          </option>
          {TICKET_CATEGORIES.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="message" className="mb-1.5 block text-xs font-bold text-ink">
          توضیحات
        </label>
        <textarea
          id="message"
          name="message"
          rows={4}
          maxLength={4000}
          placeholder="جزئیات را بنویس تا سریع‌تر بتوانیم کمکت کنیم."
          className={`${inputCls} resize-y leading-7`}
        />
      </div>

      {state?.error ? (
        <p className="rounded-xl border border-rose-300/60 bg-rose-50 px-3 py-2 text-xs leading-6 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200">
          {state.error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-brand px-5 py-3 text-sm font-bold text-on-brand transition-opacity hover:opacity-90 disabled:opacity-60 sm:w-auto"
      >
        {pending ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <LifeBuoy className="size-4" />
        )}
        {pending ? "در حال ارسال…" : "ارسال تیکت"}
        {!pending ? <Send className="size-3.5" /> : null}
      </button>
    </form>
  );
}
