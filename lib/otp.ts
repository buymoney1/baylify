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
 * In development there is no real SMS provider, so OTP verification is bypassed
 * to keep local testing frictionless. Any code is accepted outside production.
 */
export function otpDevBypass() {
  return process.env.NODE_ENV !== "production";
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

  const record = await prisma.otpCode.findFirst({
    where: {
      phone,
      purpose,
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });

  if (!record) {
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

  const record = await prisma.otpCode.findFirst({
    where: {
      phone,
      purpose,
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });

  if (!record) {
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
