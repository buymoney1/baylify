"use client";

import { useActionState, useEffect, useRef } from "react";
import { Loader2, Send } from "lucide-react";
import { addUserMessage, type TicketFormState } from "./actions";

const inputCls =
  "w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-ink outline-none transition-colors focus:border-brand focus:bg-surface";

export function UserReplyForm({ ticketId }: { ticketId: string }) {
  const [state, formAction, pending] = useActionState<TicketFormState, FormData>(
    addUserMessage,
    null,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  // Clear the textarea once the reply round-trips successfully.
  useEffect(() => {
    if (state === null && formRef.current) {
      formRef.current.reset();
    }
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="space-y-3">
      <input type="hidden" name="id" value={ticketId} />
      <textarea
        ref={textRef}
        name="message"
        rows={3}
        maxLength={4000}
        placeholder="پاسخ یا توضیح تکمیلی خود را بنویسید…"
        className={`${inputCls} resize-y leading-7`}
      />
      {state?.error ? (
        <p className="text-xs leading-6 text-rose-600 dark:text-rose-400">{state.error}</p>
      ) : null}
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-brand px-5 py-2.5 text-sm font-bold text-on-brand transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          {pending ? "در حال ارسال…" : "ارسال پاسخ"}
        </button>
      </div>
    </form>
  );
}
