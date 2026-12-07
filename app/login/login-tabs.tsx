"use client";

import { useState } from "react";
import { LoginForm } from "./login-form";
import { OtpLoginForm } from "./otp-login-form";

type Mode = "otp" | "password";

export function LoginTabs() {
  const [mode, setMode] = useState<Mode>("otp");

  const tabClass = (active: boolean) =>
    `flex-1 rounded-xl px-3 py-2 text-sm font-bold transition-colors ${
      active ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
    }`;

  return (
    <div>
      <div
        role="tablist"
        aria-label="روش ورود"
        className="flex gap-1 rounded-2xl border border-line bg-surface-2 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "otp"}
          onClick={() => setMode("otp")}
          className={tabClass(mode === "otp")}
        >
          کد پیامکی
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "password"}
          onClick={() => setMode("password")}
          className={tabClass(mode === "password")}
        >
          رمز عبور
        </button>
      </div>

      <div className="mt-4">
        {mode === "otp" ? <OtpLoginForm /> : <LoginForm />}
      </div>
    </div>
  );
}
