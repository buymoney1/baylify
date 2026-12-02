"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Loader2, Send } from "lucide-react";
import { submitPartnerApplication, type ApplyState } from "./actions";
import { validateIranIban } from "@/lib/iban";
import { useState } from "react";

const inputClass =
  "w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-sm text-ink outline-none transition-colors placeholder:text-muted focus:border-brand focus:bg-surface";

function Field({
  label,
  name,
  required,
  children,
  hint,
}: {
  label: string;
  name: string;
  required?: boolean;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={name} className="block text-xs font-bold text-ink">
        {label} {required ? <span className="text-rose-500">*</span> : null}
      </label>
      {children}
      {hint ? <p className="text-[11px] text-muted">{hint}</p> : null}
    </div>
  );
}

export function ApplyForm() {
  const [state, formAction, pending] = useActionState<ApplyState, FormData>(
    submitPartnerApplication,
    null,
  );
  const [ibanError, setIbanError] = useState<string | null>(null);

  useEffect(() => {
    if (state?.ok) toast.success("درخواست همکاری شما ثبت شد.");
    if (state?.error) toast.error(state.error);
  }, [state]);

  return (
    <form action={formAction} className="grid gap-4 sm:grid-cols-2">
      <Field label="نام" name="firstName" required>
        <input id="firstName" name="firstName" required className={inputClass} placeholder="نام" />
      </Field>
      <Field label="نام خانوادگی" name="lastName" required>
        <input id="lastName" name="lastName" required className={inputClass} placeholder="نام خانوادگی" />
      </Field>
      <Field label="شماره موبایل" name="phone" required>
        <input
          id="phone"
          name="phone"
          type="tel"
          dir="ltr"
          inputMode="numeric"
          required
          className={`${inputClass} tnum`}
          placeholder="09xxxxxxxxx"
        />
      </Field>
      <Field label="ایمیل (اختیاری)" name="email">
        <input id="email" name="email" type="email" dir="ltr" className={inputClass} placeholder="name@example.com" />
      </Field>

      <Field label="شماره شبا" name="iban" required hint="با IR شروع شود؛ ۲۶ کاراکتر">
        <input
          id="iban"
          name="iban"
          dir="ltr"
          required
          className={`${inputClass} tnum`}
          placeholder="IR000000000000000000000000"
          onChange={(e) => setIbanError(validateIranIban(e.target.value))}
        />
        {ibanError ? <p className="text-[11px] font-medium text-rose-500">{ibanError}</p> : null}
      </Field>
      <Field label="نام صاحب حساب" name="accountHolder" required>
        <input id="accountHolder" name="accountHolder" required className={inputClass} placeholder="نام کامل صاحب حساب" />
      </Field>

      <Field label="نام بانک" name="bankName" required>
        <input id="bankName" name="bankName" required className={inputClass} placeholder="مثلاً بانک ملت" />
      </Field>
      <Field label="شهر محل فعالیت (اختیاری)" name="city">
        <input id="city" name="city" className={inputClass} placeholder="تهران" />
      </Field>

      <div className="sm:col-span-2">
        <Field label="زمینه فعالیت" name="activityField">
          <input id="activityField" name="activityField" className={inputClass} placeholder="مربی بدنسازی، تولید محتوای فیتنس، …" />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="روش‌های تبلیغ و جذب مشتری" name="promotionMethods">
          <textarea id="promotionMethods" name="promotionMethods" rows={2} className={inputClass} placeholder="اینستاگرام، تلگرام، وب‌سایت، …" />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="آدرس شبکه‌های اجتماعی یا وب‌سایت" name="socialLinks">
          <input id="socialLinks" name="socialLinks" dir="ltr" className={inputClass} placeholder="https://instagram.com/…" />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="توضیحات تکمیلی" name="extraNotes">
          <textarea id="extraNotes" name="extraNotes" rows={2} className={inputClass} placeholder="هر توضیح دیگری که مفید است." />
        </Field>
      </div>

      <div className="sm:col-span-2">
        <button
          type="submit"
          disabled={pending || Boolean(ibanError)}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand px-4 py-3.5 text-sm font-bold text-on-brand transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-5 animate-spin" /> : <Send className="size-5" />}
          {pending ? "در حال ارسال…" : "ارسال درخواست همکاری"}
        </button>
        <p className="mt-2 text-center text-[11px] leading-5 text-muted">
          اطلاعات بانکی شما فقط برای بررسی و تسویه در اختیار افراد مجاز قرار می‌گیرد.
        </p>
      </div>
    </form>
  );
}
