"use client";

import { useActionState, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Handshake, Loader2, X } from "lucide-react";
import { faNum } from "@/lib/format";
import {
  submitPartnerApplication,
  type ApplyState,
} from "@/app/partners/actions";

type Values = {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  city: string;
  iban: string;
  accountHolder: string;
  bankName: string;
  activityField: string;
  promotionMethods: string;
  socialLinks: string;
  extraNotes: string;
};

const EMPTY: Values = {
  firstName: "",
  lastName: "",
  phone: "",
  email: "",
  city: "",
  iban: "",
  accountHolder: "",
  bankName: "",
  activityField: "",
  promotionMethods: "",
  socialLinks: "",
  extraNotes: "",
};

const STEP_TITLES = [
  "اطلاعات شخصی",
  "اطلاعات بانکی",
  "فعالیت و ترویج",
  "مرور و ارسال",
];

function stepError(step: number, v: Values): string | null {
  if (step === 0) {
    if (v.firstName.trim().length < 2 || v.lastName.trim().length < 2)
      return "نام و نام خانوادگی را کامل وارد کنید.";
    if (!/^09\d{9}$/.test(v.phone.replace(/\D/g, "")))
      return "شماره موبایل معتبر وارد کنید (مثال: ۰۹۱۲۳۴۵۶۷۸۹).";
  }
  if (step === 1) {
    if (v.iban.trim().length < 10) return "شماره شبا را کامل وارد کنید.";
    if (v.accountHolder.trim().length < 2) return "نام صاحب حساب را وارد کنید.";
    if (v.bankName.trim().length < 2) return "نام بانک را وارد کنید.";
  }
  return null;
}

/** Stepped partnership-request wizard opened from the Profile page. */
export function PartnerRequestWizard() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [values, setValues] = useState<Values>(EMPTY);
  const [stepErr, setStepErr] = useState<string | null>(null);
  const [state, formAction, pending] = useActionState<ApplyState, FormData>(
    submitPartnerApplication,
    null,
  );

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-xs font-bold text-on-brand transition hover:opacity-90"
      >
        <Handshake className="size-3.5" /> درخواست همکاری
      </button>
    );
  }

  const set = (k: keyof Values) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setValues((prev) => ({ ...prev, [k]: e.target.value }));

  function next() {
    const err = stepError(step, values);
    if (err) {
      setStepErr(err);
      return;
    }
    setStepErr(null);
    setStep((s) => Math.min(STEP_TITLES.length - 1, s + 1));
  }

  const close = () => {
    setOpen(false);
    setStep(0);
    setStepErr(null);
  };

  const field =
    "w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-sm text-ink outline-none focus:border-brand focus:bg-surface";
  const label = "mb-1.5 block text-xs font-semibold text-ink";

  return (
    <div className="fixed inset-0 z-[85] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-surface p-5 shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="grid size-9 place-items-center rounded-xl bg-brand-soft text-brand">
              <Handshake className="size-5" />
            </span>
            <div>
              <h3 className="text-base font-extrabold text-ink">درخواست همکاری</h3>
              <p className="text-[11px] text-muted">
                مرحله {faNum(step + 1)} از {faNum(STEP_TITLES.length)} · {STEP_TITLES[step]}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="بستن"
            className="grid size-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Step indicator */}
        <div className="mt-3 flex gap-1.5">
          {STEP_TITLES.map((_, i) => (
            <span
              key={i}
              className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-brand" : "bg-surface-2"}`}
            />
          ))}
        </div>

        {state?.ok ? (
          <div className="mt-6 flex flex-col items-center text-center">
            <span className="grid size-14 place-items-center rounded-full bg-brand-soft text-brand">
              <Check className="size-7" strokeWidth={3} />
            </span>
            <p className="mt-3 text-base font-extrabold text-ink">درخواست شما ثبت شد</p>
            <p className="mt-1 text-xs leading-6 text-muted">
              درخواست همکاری‌ات در حال بررسی است. نتیجه از طریق اعلان‌ها به تو اطلاع داده می‌شود.
            </p>
            <button
              type="button"
              onClick={close}
              className="mt-4 rounded-2xl bg-brand px-6 py-2.5 text-sm font-bold text-on-brand"
            >
              متوجه شدم
            </button>
          </div>
        ) : (
          <form action={formAction} className="mt-4 space-y-4">
            {/* All steps rendered; non-active hidden but kept in the DOM so the
                single submit includes every field. */}
            <div className={step === 0 ? "space-y-3" : "hidden"}>
              <div>
                <label className={label}>نام</label>
                <input name="firstName" value={values.firstName} onChange={set("firstName")} className={field} />
              </div>
              <div>
                <label className={label}>نام خانوادگی</label>
                <input name="lastName" value={values.lastName} onChange={set("lastName")} className={field} />
              </div>
              <div>
                <label className={label}>شماره موبایل</label>
                <input name="phone" value={values.phone} onChange={set("phone")} inputMode="numeric" dir="ltr" placeholder="09xxxxxxxxx" className={`${field} tnum`} />
              </div>
              <div>
                <label className={label}>ایمیل (اختیاری)</label>
                <input name="email" value={values.email} onChange={set("email")} type="email" dir="ltr" className={field} />
              </div>
              <div>
                <label className={label}>شهر (اختیاری)</label>
                <input name="city" value={values.city} onChange={set("city")} className={field} />
              </div>
            </div>

            <div className={step === 1 ? "space-y-3" : "hidden"}>
              <div>
                <label className={label}>شماره شبا (IR…)</label>
                <input name="iban" value={values.iban} onChange={set("iban")} dir="ltr" placeholder="IR..." className={`${field} tnum`} />
              </div>
              <div>
                <label className={label}>نام صاحب حساب</label>
                <input name="accountHolder" value={values.accountHolder} onChange={set("accountHolder")} className={field} />
              </div>
              <div>
                <label className={label}>نام بانک</label>
                <input name="bankName" value={values.bankName} onChange={set("bankName")} className={field} />
              </div>
            </div>

            <div className={step === 2 ? "space-y-3" : "hidden"}>
              <div>
                <label className={label}>حوزه فعالیت (اختیاری)</label>
                <input name="activityField" value={values.activityField} onChange={set("activityField")} className={field} />
              </div>
              <div>
                <label className={label}>روش‌های معرفی (اختیاری)</label>
                <textarea name="promotionMethods" value={values.promotionMethods} onChange={set("promotionMethods")} rows={3} className={field} />
              </div>
              <div>
                <label className={label}>شبکه‌های اجتماعی (اختیاری)</label>
                <input name="socialLinks" value={values.socialLinks} onChange={set("socialLinks")} dir="ltr" className={field} />
              </div>
              <div>
                <label className={label}>توضیحات بیشتر (اختیاری)</label>
                <textarea name="extraNotes" value={values.extraNotes} onChange={set("extraNotes")} rows={2} className={field} />
              </div>
            </div>

            {step === 3 ? (
              <div className="space-y-2 rounded-2xl bg-surface-2 p-4 text-sm">
                <Row k="نام" v={`${values.firstName} ${values.lastName}`} />
                <Row k="موبایل" v={values.phone || "—"} />
                <Row k="شبا" v={values.iban || "—"} />
                <Row k="بانک" v={values.bankName || "—"} />
                <Row k="صاحب حساب" v={values.accountHolder || "—"} />
                <Row k="شهر" v={values.city || "—"} />
              </div>
            ) : null}

            {stepErr || state?.error ? (
              <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-600 dark:bg-red-950/40 dark:text-red-300">
                {stepErr ?? state?.error}
              </p>
            ) : null}

            <div className="flex items-center justify-between gap-2 pt-1">
              {step > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setStepErr(null);
                    setStep((s) => Math.max(0, s - 1));
                  }}
                  className="flex items-center gap-1 rounded-xl border border-line px-4 py-2.5 text-sm font-bold text-ink transition hover:bg-surface-2"
                >
                  <ArrowRight className="size-4" /> قبلی
                </button>
              ) : (
                <span />
              )}

              {step < STEP_TITLES.length - 1 ? (
                <button
                  type="button"
                  onClick={next}
                  className="flex items-center gap-1 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-on-brand transition hover:opacity-90"
                >
                  بعدی <ArrowLeft className="size-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={pending}
                  className="flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-on-brand transition hover:opacity-90 disabled:opacity-60"
                >
                  {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                  {pending ? "در حال ارسال…" : "ارسال درخواست"}
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted">{k}</span>
      <span className="truncate font-semibold text-ink">{v}</span>
    </div>
  );
}
