"use server";

import { revalidatePath } from "next/cache";
import { getSessionUserId, createSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isValidIranMobile, normalizePhone } from "@/lib/format";
import { validatePassword, hashPassword } from "@/lib/security";
import { requestOtp, verifyOtp, peekOtp, otpDevBypass } from "@/lib/otp";
import { sendOtpSms } from "@/lib/sms";
import { sendEventSms } from "@/lib/sms-events";
import {
  sanitizeAnswers,
  persistAnswers,
  getOnboardingState,
  mergeProvisionalInto,
} from "@/lib/onboarding";
import { generateProgram } from "@/lib/program-generator";
import { generateProgramWithAi, AiQuotaError } from "@/lib/ai-program";
import { ensureManualProgram } from "@/lib/manual-program";

const OTP_PURPOSE = "onboarding";

/** Return the current user id, creating a provisional pre-auth user if needed. */
async function ensureUser(): Promise<string> {
  const current = await getSessionUserId();
  if (current) {
    const existing = await prisma.user.findUnique({
      where: { id: current },
      select: { id: true },
    });
    if (existing) return existing.id;
  }
  const created = await prisma.user.create({
    data: { name: "ورزشکار ورزام", onboardingStep: "1" },
    select: { id: true },
  });
  await createSession(created.id);
  return created.id;
}

type SaveResult = { ok: true; savedAt: string } | { ok: false; error: string };

/** Persist a step's answers (full accumulated object) for the current user. */
export async function saveOnboardingStep(
  rawAnswers: unknown,
  step: number,
): Promise<SaveResult> {
  try {
    const userId = await ensureUser();
    const answers = sanitizeAnswers(rawAnswers);
    const safeStep = Math.min(19, Math.max(1, Math.round(Number(step) || 1)));
    await persistAnswers(userId, answers, safeStep);
    revalidatePath("/onboarding");
    return { ok: true, savedAt: new Date().toISOString() };
  } catch (error) {
    console.error("saveOnboardingStep failed", error);
    return { ok: false, error: "ذخیره اطلاعات ناموفق بود. دوباره تلاش کنید." };
  }
}

type OtpRequestResult =
  | { ok: true; devCode?: string }
  | { ok: false; error: string };

export async function requestOnboardingOtp(
  rawPhone: string,
): Promise<OtpRequestResult> {
  const phone = normalizePhone(String(rawPhone ?? ""));
  if (!isValidIranMobile(phone)) {
    return { ok: false, error: "شماره موبایل معتبر وارد کنید. نمونه: ۰۹۱۲۳۴۵۶۷۸۹" };
  }

  try {
    const bypass = otpDevBypass();
    const req = await requestOtp(phone, OTP_PURPOSE);
    if (!req.ok) {
      // In development, let the tester proceed even if the (real) provider path
      // is throttled or not configured.
      if (bypass) return { ok: true, devCode: "000000" };
      return { ok: false, error: req.error };
    }

    const sent = await sendOtpSms(phone, req.code);
    if (!sent.ok) {
      if (bypass) return { ok: true, devCode: req.code };
      return { ok: false, error: sent.error };
    }

    // Only expose the code to the browser when the dev bypass is active.
    return { ok: true, devCode: bypass ? req.code : sent.devCode };
  } catch (error) {
    console.error("requestOnboardingOtp failed", error);
    if (otpDevBypass()) return { ok: true, devCode: "000000" };
    return { ok: false, error: "ارسال کد ناموفق بود. دوباره تلاش کنید." };
  }
}

type VerifyResult =
  | { ok: true; alreadyOnboarded: boolean }
  | { ok: false; error: string };

/**
 * Verify the OTP code only (does NOT consume it). Lets the onboarding step 18
 * confirm the phone before revealing the password fields; the final submit still
 * re-verifies and consumes the code.
 */
export async function verifyOnboardingOtpCode(input: {
  phone: string;
  code: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const phone = normalizePhone(String(input.phone ?? ""));
  const code = String(input.code ?? "").replace(/\D/g, "");
  if (!otpDevBypass() && code.length !== 6) {
    return { ok: false, error: "کد تأیید ۶ رقمی را کامل وارد کنید." };
  }
  if (!isValidIranMobile(phone)) {
    return { ok: false, error: "شماره موبایل معتبر وارد کنید." };
  }
  try {
    const verified = await peekOtp(phone, code, OTP_PURPOSE);
    if (!verified.ok) return { ok: false, error: verified.error };
    return { ok: true };
  } catch (error) {
    console.error("verifyOnboardingOtpCode failed", error);
    return { ok: false, error: "تأیید کد ناموفق بود. دوباره تلاش کنید." };
  }
}

export async function verifyOnboardingOtpAndSetPassword(input: {
  phone: string;
  code: string;
  password: string;
  confirm: string;
}): Promise<VerifyResult> {
  const phone = normalizePhone(String(input.phone ?? ""));
  const code = String(input.code ?? "").replace(/\D/g, "");
  const password = String(input.password ?? "");
  const confirm = String(input.confirm ?? "");

  const passwordError = validatePassword(password);
  if (passwordError) return { ok: false, error: passwordError };
  if (password !== confirm) return { ok: false, error: "تکرار رمز عبور مطابقت ندارد." };
  if (!otpDevBypass() && code.length !== 6) return { ok: false, error: "کد تأیید ۶ رقمی را کامل وارد کنید." };

  try {
    const userId = await getSessionUserId();
    if (!userId) {
      return { ok: false, error: "جلسه منقضی شده است. صفحه را دوباره باز کنید." };
    }

    const verified = await verifyOtp(phone, code, OTP_PURPOSE);
    if (!verified.ok) return { ok: false, error: verified.error };

    const holder = await prisma.user.findUnique({
      where: { phone },
      select: { id: true, isOnboarded: true },
    });

    if (holder && holder.id !== userId) {
      // Phone already belongs to another account → merge provisional into it.
      await mergeProvisionalInto(userId, holder.id);
      await createSession(holder.id);
      await sendEventSms({
        eventKey: "auth.phone_verified",
        phone,
        userId: holder.id,
        dedupeKey: `auth.phone_verified:${holder.id}`,
      }).catch(() => undefined);
      if (!holder.isOnboarded) revalidatePath("/onboarding");
      return { ok: true, alreadyOnboarded: holder.isOnboarded };
    }

    await prisma.user.update({
      where: { id: userId },
      data: {
        phone,
        phoneVerifiedAt: new Date(),
        passwordHash: await hashPassword(password),
      },
    });
    await sendEventSms({
      eventKey: "auth.phone_verified",
      phone,
      userId,
      dedupeKey: `auth.phone_verified:${userId}`,
    }).catch(() => undefined);
    revalidatePath("/onboarding");
    return { ok: true, alreadyOnboarded: false };
  } catch (error) {
    console.error("verifyOnboardingOtpAndSetPassword failed", error);
    return { ok: false, error: "تأیید کد ناموفق بود. دوباره تلاش کنید." };
  }
}

type CompleteResult = { ok: true } | { ok: false; error: string };

export async function completeOnboarding(): Promise<CompleteResult> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return { ok: false, error: "برای تکمیل، ابتدا وارد حساب شوید." };

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { phone: true },
    });
    if (!user) return { ok: false, error: "حساب کاربری یافت نشد." };
    if (!user.phone) {
      return { ok: false, error: "ابتدا شماره موبایل و رمز عبور را تأیید کنید." };
    }

    const state = await getOnboardingState(userId);

    await prisma.user.update({
      where: { id: userId },
      data: { isOnboarded: true, onboardingStep: "19" },
    });

    const response = await prisma.onboardingResponse.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    if (response) {
      await prisma.onboardingResponse.update({
        where: { id: response.id },
        data: { status: "COMPLETED", completedAt: new Date(), lastStep: 19 },
      });
    }

    // Seed a first body metric so the dashboard has real data to show.
    if (state.answers.currentWeightKg) {
      const hasMetric = await prisma.bodyMetric.findFirst({
        where: { userId },
        select: { id: true },
      });
      if (!hasMetric) {
        await prisma.bodyMetric.create({
          data: { userId, weightKg: state.answers.currentWeightKg },
        });
      }
    }

    // Auto-generate a starter program right after onboarding. Users who chose a
    // manual program get an empty scaffold (their own days, no exercises) so
    // they can add each movement themselves on /program. Wrapped separately so
    // a generation/setup hiccup never blocks onboarding completion.
    if (state.answers.programDelivery === "MANUAL") {
      try {
        await ensureManualProgram(userId);
      } catch (manualError) {
        console.error("ensureManualProgram failed", manualError);
      }
    } else {
      try {
        await generateProgramWithAi(userId);
      } catch (genError) {
        if (genError instanceof AiQuotaError) {
          // Out of AI quota (e.g. a returning user): still deliver a valid program
          // via the deterministic engine so onboarding never leaves them empty.
          try {
            await generateProgram(userId);
          } catch (fallbackError) {
            console.error("auto fallback generateProgram failed", fallbackError);
          }
        } else {
          console.error("auto generateProgramWithAi failed", genError);
        }
      }
    }

    revalidatePath("/");
    revalidatePath("/onboarding");
    revalidatePath("/program");
    return { ok: true };
  } catch (error) {
    console.error("completeOnboarding failed", error);
    return { ok: false, error: "تکمیل ثبت‌نام ناموفق بود. دوباره تلاش کنید." };
  }
}
