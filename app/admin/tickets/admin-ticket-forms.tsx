"use client";

import { useActionState, useEffect, useRef } from "react";
import { Loader2, Send } from "lucide-react";
import {
  adminReply,
  updateTicketPriority,
  updateTicketStatus,
  type AdminTicketFormState,
} from "./actions";
import {
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
} from "@/lib/support-labels";
import type { TicketPriority, TicketStatus } from "@prisma/client";

const textareaCls =
  "w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-ink outline-none transition-colors focus:border-brand focus:bg-surface";

const selectCls =
  "rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-bold text-ink outline-none focus:border-brand";

export function AdminReplyForm({ ticketId }: { ticketId: string }) {
  const [state, formAction, pending] = useActionState<AdminTicketFormState, FormData>(
    adminReply,
    null,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok && formRef.current) formRef.current.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="space-y-3">
      <input type="hidden" name="id" value={ticketId} />
      <textarea
        name="message"
        rows={4}
        maxLength={4000}
        placeholder="پاسخ خود را برای کاربر بنویسید…"
        className={`${textareaCls} resize-y leading-7`}
      />
      {state?.error ? (
        <p className="text-xs leading-6 text-rose-600 dark:text-rose-400">{state.error}</p>
      ) : null}
      {state?.ok ? (
        <p className="text-xs leading-6 text-emerald-600 dark:text-emerald-400">
          پاسخ ارسال شد.
        </p>
      ) : null}
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-2xl bg-brand px-5 py-2.5 text-sm font-bold text-on-brand transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          {pending ? "در حال ارسال…" : "ارسال پاسخ"}
        </button>
      </div>
    </form>
  );
}

export function StatusControl({
  ticketId,
  current,
}: {
  ticketId: string;
  current: TicketStatus;
}) {
  return (
    <form action={updateTicketStatus} className="flex items-center gap-2">
      <input type="hidden" name="id" value={ticketId} />
      <label htmlFor="ticket-status" className="text-xs font-bold text-muted">
        وضعیت
      </label>
      <select
        id="ticket-status"
        name="status"
        defaultValue={current}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className={selectCls}
      >
        {(Object.keys(TICKET_STATUS_LABELS) as TicketStatus[]).map((s) => (
          <option key={s} value={s}>
            {TICKET_STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      <noscript>
        <button type="submit" className="rounded-xl bg-brand px-3 py-2 text-xs font-bold text-on-brand">
          ذخیره
        </button>
      </noscript>
    </form>
  );
}

export function PriorityControl({
  ticketId,
  current,
}: {
  ticketId: string;
  current: TicketPriority;
}) {
  return (
    <form action={updateTicketPriority} className="flex items-center gap-2">
      <input type="hidden" name="id" value={ticketId} />
      <label htmlFor="ticket-priority" className="text-xs font-bold text-muted">
        اولویت
      </label>
      <select
        id="ticket-priority"
        name="priority"
        defaultValue={current}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className={selectCls}
      >
        {(Object.keys(TICKET_PRIORITY_LABELS) as TicketPriority[]).map((p) => (
          <option key={p} value={p}>
            {TICKET_PRIORITY_LABELS[p]}
          </option>
        ))}
      </select>
      <noscript>
        <button type="submit" className="rounded-xl bg-brand px-3 py-2 text-xs font-bold text-on-brand">
          ذخیره
        </button>
      </noscript>
    </form>
  );
}
