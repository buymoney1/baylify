import { createHash, randomInt } from "node:crypto";
import { prisma } from "./prisma";

const OTP_TTL_MS = 3 * 60 * 1000; // 3 minutes
const RESEND_COOLDOWN_MS = 60 * 1000; // 1 request / minute
const WINDOW_MS = 60 * 60 * 1000; // rolling hour
const MAX_PER_WINDOW = 5; // ≤ 5 codes / hour / phone
const MAX_ATTEMPTS = 5;

function hashCode(code: string) {
  return createHash("sha256").update(code).digest("hex");
}

/**
 * Local-testing escape hatch: outside production any code can be accepted.
 *
 * It is only enabled automatically when no real SMS provider is configured.
 * As soon as `SMSIR_API_KEY` exists the real code is enforced, even in dev.
 * Set `OTP_DEV_BYPASS=1` / `=0` to force it on or off explicitly.
 */
export function otpDevBypass() {
  if (process.env.NODE_ENV === "production") return false;

  const flag = (process.env.OTP_DEV_BYPASS ?? "").trim().toLowerCase();
  if (flag === "0" || flag === "false" || flag === "off") return false;
  if (flag === "1" || flag === "true" || flag === "on") return true;

  return !(process.env.SMSIR_API_KEY ?? "").trim();
}

export type RequestOtpResult =
  | { ok: true; code: string }
  | { ok: false; error: string };

/**
 * Create and persist a new OTP for a phone number, enforcing resend cooldown
 * and a rolling hourly cap. The plaintext code is returned to the caller, which
 * is responsible for delivering it (via lib/sms) and never stores it.
 */
export async function requestOtp(
  phone: string,
  purpose = "login",
): Promise<RequestOtpResult> {
  const now = Date.now();

  const last = await prisma.otpCode.findFirst({
    where: { phone, purpose },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (last) {
    const elapsed = now - last.createdAt.getTime();
    if (elapsed < RESEND_COOLDOWN_MS) {
      const wait = Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
      return {
        ok: false,
        error: `برای دریافت کد جدید ${wait} ثانیه صبر کنید.`,
      };
    }
  }

  const windowCount = await prisma.otpCode.count({
    where: { phone, purpose, createdAt: { gte: new Date(now - WINDOW_MS) } },
  });
  if (windowCount >= MAX_PER_WINDOW) {
    return {
      ok: false,
      error: "تعداد درخواست کد بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.",
    };
  }

  const code = String(randomInt(100000, 1000000));
  await prisma.otpCode.create({
    data: {
      phone,
      purpose,
      codeHash: hashCode(code),
      expiresAt: new Date(now + OTP_TTL_MS),
    },
  });

  return { ok: true, code };
}

export type VerifyOtpResult = { ok: true } | { ok: false; error: string };

/**
 * Check an OTP without consuming it. Used by the OTP-first onboarding step so
 * the user can confirm the code (and unlock the password fields) before the
 * final submit consumes it. In dev this always succeeds like `verifyOtp`.
 */
export async function peekOtp(
  phone: string,
  code: string,
  purpose = "login",
): Promise<VerifyOtpResult> {
  if (otpDevBypass()) {
    return { ok: true };
  }

  // NOTE (MongoDB + Prisma): filtering on `consumedAt: null` does NOT match
  // documents where the optional field was never written (Prisma omits null
  // optionals), so the query silently returns nothing and every code looks
  // "expired". We fetch the latest row and validate state in JS instead.
  const record = await prisma.otpCode.findFirst({
    where: { phone, purpose },
    orderBy: { createdAt: "desc" },
  });

  if (!record || record.consumedAt) {
    return { ok: false, error: "کد منقضی شده است. دوباره درخواست کنید." };
  }
  if (record.expiresAt.getTime() <= Date.now()) {
    return { ok: false, error: "کد منقضی شده است. دوباره درخواست کنید." };
  }
  if (record.attempts >= MAX_ATTEMPTS) {
    return { ok: false, error: "تعداد تلاش بیش از حد مجاز. کد جدید بگیرید." };
  }
  if (record.codeHash !== hashCode(code)) {
    await prisma.otpCode.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } },
    });
    return { ok: false, error: "کد وارد شده صحیح نیست." };
  }

  return { ok: true };
}

/** Verify an OTP: single-use, expiry-checked, attempt-limited. */
export async function verifyOtp(
  phone: string,
  code: string,
  purpose = "login",
): Promise<VerifyOtpResult> {
  if (otpDevBypass()) {
    return { ok: true };
  }

  // See the note in peekOtp: avoid `consumedAt: null` (broken on MongoDB).
  const record = await prisma.otpCode.findFirst({
    where: { phone, purpose },
    orderBy: { createdAt: "desc" },
  });

  if (!record || record.consumedAt) {
    return { ok: false, error: "کد منقضی شده است. دوباره درخواست کنید." };
  }
  if (record.expiresAt.getTime() <= Date.now()) {
    return { ok: false, error: "کد منقضی شده است. دوباره درخواست کنید." };
  }
  if (record.attempts >= MAX_ATTEMPTS) {
    return { ok: false, error: "تعداد تلاش بیش از حد مجاز. کد جدید بگیرید." };
  }
  if (record.codeHash !== hashCode(code)) {
    await prisma.otpCode.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } },
    });
    return { ok: false, error: "کد وارد شده صحیح نیست." };
  }

  await prisma.otpCode.update({
    where: { id: record.id },
    data: { consumedAt: new Date() },
  });
  return { ok: true };
}
