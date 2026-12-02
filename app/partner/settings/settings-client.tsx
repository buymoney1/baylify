"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { updatePartnerProfile, createPartnerLink, togglePartnerLink, type ActionState } from "../actions";
import { SubmitButton } from "@/components/submit-button";
import { validateIranIban } from "@/lib/iban";
import { useState } from "react";

const cls =
  "w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-sm text-ink outline-none focus:border-brand focus:bg-surface";

export function SettingsForm({
  initial,
}: {
  initial: {
    firstName: string;
    lastName: string;
    email: string;
    city: string;
    iban: string;
    accountHolder: string;
    bankName: string;
  };
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(updatePartnerProfile, null);
  const [ibanError, setIbanError] = useState<string | null>(null);

  useEffect(() => {
    if (state?.ok) toast.success("اطلاعات ذخیره شد.");
    if (state?.error) toast.error(state.error);
  }, [state]);

  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-2">
      <div>
        <label className="mb-1 block text-xs font-bold text-ink">نام</label>
        <input name="firstName" defaultValue={initial.firstName} className={cls} />
      </div>
      <div>
        <label className="mb-1 block text-xs font-bold text-ink">نام خانوادگی</label>
        <input name="lastName" defaultValue={initial.lastName} className={cls} />
      </div>
      <div>
        <label className="mb-1 block text-xs font-bold text-ink">ایمیل</label>
        <input name="email" type="email" dir="ltr" defaultValue={initial.email} className={cls} />
      </div>
      <div>
        <label className="mb-1 block text-xs font-bold text-ink">شهر</label>
        <input name="city" defaultValue={initial.city} className={cls} />
      </div>
      <div className="sm:col-span-2">
        <label className="mb-1 block text-xs font-bold text-ink">شماره شبا</label>
        <input
          name="iban"
          dir="ltr"
          defaultValue={initial.iban}
          className={`${cls} tnum`}
          onChange={(e) => setIbanError(validateIranIban(e.target.value))}
        />
        {ibanError ? <p className="mt-1 text-[11px] font-medium text-rose-500">{ibanError}</p> : null}
      </div>
      <div>
        <label className="mb-1 block text-xs font-bold text-ink">نام صاحب حساب</label>
        <input name="accountHolder" defaultValue={initial.accountHolder} className={cls} />
      </div>
      <div>
        <label className="mb-1 block text-xs font-bold text-ink">نام بانک</label>
        <input name="bankName" defaultValue={initial.bankName} className={cls} />
      </div>
      <div className="sm:col-span-2">
        <button
          type="submit"
          disabled={pending || Boolean(ibanError)}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand px-4 py-3 text-sm font-bold text-on-brand disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          ذخیره تغییرات
        </button>
        <p className="mt-2 text-[11px] text-muted">تغییر شماره شبا به‌عنوان رویداد امنیتی ثبت می‌شود.</p>
      </div>
    </form>
  );
}

export function LinksManager({
  links,
}: {
  links: { id: string; code: string; title: string | null; isActive: boolean; clicks: number }[];
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(createPartnerLink, null);

  useEffect(() => {
    if (state?.ok) toast.success("لینک ساخته شد.");
    if (state?.error) toast.error(state.error);
  }, [state]);

  return (
    <div className="space-y-4">
      <form action={formAction} className="flex gap-2">
        <input
          name="title"
          placeholder="عنوان کمپین (مثلاً Instagram Bio)"
          className="min-w-0 flex-1 rounded-2xl border border-line bg-surface-2 px-4 py-3 text-sm text-ink outline-none focus:border-brand focus:bg-surface"
        />
        <button
          type="submit"
          disabled={pending}
          className="flex items-center gap-2 rounded-2xl bg-brand px-4 py-3 text-sm font-bold text-on-brand disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : null}
          ساخت لینک
        </button>
      </form>

      <div className="divide-y divide-line">
        {links.map((l) => (
          <div key={l.id} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-ink">{l.title ?? "لینک"}</p>
              <p className="truncate text-[11px] text-muted" dir="ltr">/r/{l.code} • {l.clicks} کلیک</p>
            </div>
            <form action={togglePartnerLink}>
              <input type="hidden" name="id" value={l.id} />
              <SubmitButton
                pendingText="…"
                className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                  l.isActive ? "bg-brand-soft text-brand" : "bg-surface-2 text-muted"
                }`}
              >
                {l.isActive ? "فعال" : "غیرفعال"}
              </SubmitButton>
            </form>
          </div>
        ))}
        {!links.length ? <p className="py-3 text-center text-xs text-muted">لینکی وجود ندارد.</p> : null}
      </div>
    </div>
  );
}
