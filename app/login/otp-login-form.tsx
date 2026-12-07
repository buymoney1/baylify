"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Info,
  Loader2,
  Pencil,
  Phone,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";
import { requestLoginOtp, verifyLoginOtp } from "./actions";

const RESEND_SECONDS = 60;

export function OtpLoginForm() {
  const router = useRouter();

  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((value) => Math.max(0, value - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  async function sendCode() {
    setPending(true);
    setError(null);
    const res = await requestLoginOtp(phone);
    setPending(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    setDevCode(res.devCode ?? null);
    setStep("code");
    setCooldown(RESEND_SECONDS);
  }

  async function submitCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);

    const res = await verifyLoginOtp({ phone, code });
    if (!res.ok) {
      setPending(false);
      setError(res.error);
      return;
    }

    router.push(res.target);
    router.refresh();
  }

  function changePhone() {
    setStep("phone");
    setCode("");
    setDevCode(null);
    setError(null);
  }

  if (step === "phone") {
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) void sendCode();
        }}
        className="space-y-4"
      >
        <div className="space-y-2">
          <label htmlFor="otp-phone" className="block text-sm font-medium text-ink">
            شماره موبایل
          </label>
          <input
            id="otp-phone"
            name="phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            dir="ltr"
            placeholder="09xxxxxxxxx"
            required
            value={phone}
            onChange={(event) => {
              setPhone(event.target.value);
              setError(null);
            }}
            className="tnum w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-start text-ink outline-none transition-colors placeholder:text-muted focus:border-brand focus:bg-surface"
          />
          <p className="text-xs leading-6 text-muted">
            کد تأیید ۶ رقمی به همین شماره پیامک می‌شود.
          </p>
        </div>

        {error ? <ErrorMessage>{error}</ErrorMessage> : null}

        <button
          type="submit"
          disabled={pending}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand px-4 py-3.5 text-base font-bold text-on-brand transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-5 animate-spin" /> : <ArrowLeft className="size-5" />}
          <span>{pending ? "در حال ارسال…" : "دریافت کد تأیید"}</span>
        </button>

        <p className="text-center text-xs leading-6 text-muted">
          اگر برای اولین بار وارد می‌شوی، حسابت به‌صورت خودکار ساخته می‌شود.
        </p>
      </form>
    );
  }

  return (
    <form onSubmit={submitCode} className="space-y-3">
      {/* Sent-to banner — everything on a single line */}
      <div className="flex items-center gap-2 rounded-2xl border border-brand/20 bg-gradient-to-l from-brand-soft via-brand-soft/60 to-surface-2 px-3 py-2">
        <span className="flex shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand size-7">
          <CheckCircle2 className="size-4" />
        </span>

        <p className="min-w-0 flex-1 truncate text-xs leading-5 text-ink">
          <span className="text-muted">کد ارسال شد به </span>
          <span className="tnum font-extrabold" dir="ltr">
            {phone}
          </span>
        </p>

        <button
          type="button"
          onClick={changePhone}
          className="flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-bold text-brand transition-colors hover:bg-brand/10"
        >
          <Pencil className="size-3" />
          <span>تغییر</span>
        </button>
      </div>

      <div className="space-y-2">
        <label htmlFor="otp-code" className="block text-sm font-medium text-ink">
          کد تأیید
        </label>
        <input
          id="otp-code"
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          dir="ltr"
          maxLength={6}
          placeholder="------"
          required
          value={code}
          onChange={(event) => {
            setCode(event.target.value.replace(/\D/g, "").slice(0, 6));
            setError(null);
          }}
          className="tnum w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-center text-2xl tracking-[0.45em] text-ink outline-none transition-colors placeholder:text-muted focus:border-brand focus:bg-surface"
        />
      </div>

      {devCode ? (
        <p className="flex items-center gap-1.5 rounded-xl bg-brand-soft px-3 py-2 text-xs font-semibold text-brand">
          <Info className="size-3.5" /> حالت توسعه — کد: <span className="tnum">{devCode}</span>
        </p>
      ) : null}

      {error ? <ErrorMessage>{error}</ErrorMessage> : null}

      <button
        type="submit"
        disabled={pending || code.length !== 6}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand px-4 py-3.5 text-base font-bold text-on-brand transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        {pending ? <Loader2 className="size-5 animate-spin" /> : <ShieldCheck className="size-5" />}
        <span>{pending ? "در حال بررسی…" : "ورود به حساب"}</span>
      </button>

      <button
        type="button"
        onClick={() => {
          if (!pending && cooldown === 0) void sendCode();
        }}
        disabled={pending || cooldown > 0}
        className="w-full rounded-2xl border border-line bg-surface-2 px-4 py-2.5 text-sm font-bold text-brand transition-colors hover:bg-brand-soft disabled:opacity-50"
      >
        {cooldown > 0 ? `ارسال مجدد کد تا ${cooldown} ثانیه` : "ارسال مجدد کد"}
      </button>
    </form>
  );
}

function ErrorMessage({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="alert"
      className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-600 dark:bg-red-950/40 dark:text-red-300"
    >
      {children}
    </p>
  );
}
