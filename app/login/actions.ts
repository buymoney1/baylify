"use server";

import { redirect } from "next/navigation";
import { createSession, hashPassword, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isValidIranMobile, normalizePhone } from "@/lib/format";
import { attachReferralOnSignup } from "@/lib/affiliate";
import { sendEventSms } from "@/lib/sms-events";
import { requestOtp, verifyOtp } from "@/lib/otp";
import { sendOtpSms } from "@/lib/sms";

export type AuthState = { error?: string } | null;

const LOGIN_OTP_PURPOSE = "login";

export type OtpRequestState =
  | { ok: true; devCode?: string }
  | { ok: false; error: string };

export type OtpLoginState =
  | { ok: true; target: string }
  | { ok: false; error: string };

/** Send a one-time login code to a validated Iranian mobile number. */
export async function requestLoginOtp(
  rawPhone: string,
): Promise<OtpRequestState> {
  const phone = normalizePhone(String(rawPhone ?? ""));
  if (!isValidIranMobile(phone)) {
    return {
      ok: false,
      error: "شماره موبایل معتبر وارد کنید. نمونه: ۰۹۱۲۳۴۵۶۷۸۹",
    };
  }

  try {
    const req = await requestOtp(phone, LOGIN_OTP_PURPOSE);
    if (!req.ok) return { ok: false, error: req.error };

    const sent = await sendOtpSms(phone, req.code);
    if (!sent.ok) return { ok: false, error: sent.error };

    // Never return the real code unless the dev bypass is actually active.
    return { ok: true, devCode: sent.devCode };
  } catch (error) {
    console.error("requestLoginOtp failed", error);
    return { ok: false, error: "ارسال کد ناموفق بود. دوباره تلاش کنید." };
  }
}

/**
 * Verify the code, then sign the user in. A phone that has no account yet is
 * created on the fly (same behaviour as the password login) and sent through
 * onboarding. Verifying the code also marks the phone as verified.
 */
export async function verifyLoginOtp(input: {
  phone: string;
  code: string;
}): Promise<OtpLoginState> {
  const phone = normalizePhone(String(input.phone ?? ""));
  const code = String(input.code ?? "").replace(/\D/g, "");

  if (!isValidIranMobile(phone)) {
    return { ok: false, error: "شماره موبایل معتبر وارد کنید." };
  }
  if (code.length !== 6) {
    return { ok: false, error: "کد تأیید ۶ رقمی را کامل وارد کنید." };
  }

  try {
    const verified = await verifyOtp(phone, code, LOGIN_OTP_PURPOSE);
    if (!verified.ok) return { ok: false, error: verified.error };

    const existing = await prisma.user.findUnique({
      where: { phone },
      select: {
        id: true,
        status: true,
        isOnboarded: true,
        phoneVerifiedAt: true,
      },
    });

    if (existing && existing.status !== "ACTIVE") {
      return { ok: false, error: "این حساب غیرفعال است. با پشتیبانی در تماس باشید." };
    }

    let userId: string;
    let target: string;

    if (existing) {
      userId = existing.id;
      await prisma.user.update({
        where: { id: existing.id },
        data: {
          phoneVerifiedAt: existing.phoneVerifiedAt ?? new Date(),
          lastLoginAt: new Date(),
        },
      });
      target = existing.isOnboarded ? "/" : "/onboarding";
    } else {
      const created = await prisma.user.create({
        data: {
          phone,
          phoneVerifiedAt: new Date(),
          lastLoginAt: new Date(),
          name: "ورزشکار ورزام",
        },
        select: { id: true },
      });
      userId = created.id;
      target = "/onboarding";
      await attachReferralOnSignup(created.id).catch(() => undefined);
    }

    await createSession(userId);
    return { ok: true, target };
  } catch (error) {
    console.error("verifyLoginOtp failed", error);
    return { ok: false, error: "تأیید کد ناموفق بود. دوباره تلاش کنید." };
  }
}

export async function authenticate(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const phone = normalizePhone(String(formData.get("phone") ?? ""));
  const password = String(formData.get("password") ?? "").trim();

  if (!/^09\d{9}$/.test(phone)) {
    return { error: "شماره موبایل معتبر وارد کنید. نمونه: ۰۹۱۲۳۴۵۶۷۸۹" };
  }
  if (password.length < 6) {
    return { error: "رمز عبور باید حداقل ۶ کاراکتر باشد." };
  }

  let target = "/";

  try {
    const existing = await prisma.user.findUnique({ where: { phone } });

    if (existing) {
      if (existing.status !== "ACTIVE") {
        return { error: "این حساب غیرفعال است. با پشتیبانی در تماس باشید." };
      }
      if (!(await verifyPassword(password, existing.passwordHash))) {
        return { error: "رمز عبور اشتباه است." };
      }
      await prisma.user.update({
        where: { id: existing.id },
        data: { lastLoginAt: new Date() },
      });
      await createSession(existing.id);
      target = existing.isOnboarded ? "/" : "/onboarding";
    } else {
      const created = await prisma.user.create({
        data: {
          phone,
          passwordHash: await hashPassword(password),
          name: "ورزشکار ورزام",
        },
      });
      await attachReferralOnSignup(created.id);
      await createSession(created.id);
      target = "/onboarding";

      // Welcome SMS for brand-new accounts (deduped per user; safe to fail).
      await sendEventSms({
        eventKey: "auth.welcome",
        phone,
        userId: created.id,
        variables: { name: created.name?.trim() || "دوست عزیز" },
        dedupeKey: `auth.welcome:${created.id}`,
      }).catch(() => undefined);
    }
  } catch (error) {
    console.error("authenticate failed", error);
    return {
      error: "اتصال به سرور برقرار نشد. لطفاً چند لحظه بعد تلاش کنید.",
    };
  }

  redirect(target);
}
