"use server";

import { redirect } from "next/navigation";
import { createSession, hashPassword, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizePhone } from "@/lib/format";
import { attachReferralOnSignup } from "@/lib/affiliate";
import { sendEventSms } from "@/lib/sms-events";

export type AuthState = { error?: string } | null;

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
