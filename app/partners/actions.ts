"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSessionUserId } from "@/lib/auth";
import { normalizePhone } from "@/lib/format";
import { validateIranIban, normalizeIban } from "@/lib/iban";
import {
  getAffiliateSettings,
  notifyUser,
  notifyAdmins,
  audit,
} from "@/lib/affiliate";
import { sendEventSms } from "@/lib/sms-events";

export type ApplyState = { ok: boolean; error?: string } | null;

export async function submitPartnerApplication(
  _prev: ApplyState,
  formData: FormData,
): Promise<ApplyState> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, error: "برای ثبت درخواست ابتدا وارد حساب شوید." };

  const settings = await getAffiliateSettings();
  if (!settings.acceptNewPartners || !settings.publicSignup) {
    return { ok: false, error: "پذیرش همکار جدید در حال حاضر فعال نیست." };
  }

  // Already a partner?
  const existingPartner = await prisma.partnerProfile.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (existingPartner) {
    return { ok: false, error: "شما از قبل همکار هستید. به داشبورد همکاری بروید." };
  }

  // Prevent duplicate open applications.
  const openApplication = await prisma.partnerApplication.findFirst({
    where: { userId, status: { in: ["PENDING", "UNDER_REVIEW", "APPROVED"] } },
    select: { id: true },
  });
  if (openApplication) {
    return { ok: false, error: "شما یک درخواست باز دارید. وضعیت آن را در همین صفحه ببینید." };
  }

  const str = (k: string) => String(formData.get(k) ?? "").trim();
  const firstName = str("firstName").slice(0, 60);
  const lastName = str("lastName").slice(0, 60);
  const phone = normalizePhone(str("phone"));
  const email = str("email").slice(0, 120);
  const ibanRaw = str("iban");
  const accountHolder = str("accountHolder").slice(0, 80);
  const bankName = str("bankName").slice(0, 60);
  const city = str("city").slice(0, 60);
  const activityField = str("activityField").slice(0, 200);
  const promotionMethods = str("promotionMethods").slice(0, 500);
  const socialLinks = str("socialLinks").slice(0, 400);
  const extraNotes = str("extraNotes").slice(0, 600);

  if (firstName.length < 2 || lastName.length < 2) {
    return { ok: false, error: "نام و نام خانوادگی را کامل وارد کنید." };
  }
  if (!/^09\d{9}$/.test(phone)) {
    return { ok: false, error: "شماره موبایل معتبر وارد کنید (مثال: ۰۹۱۲۳۴۵۶۷۸۹)." };
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "ایمیل وارد شده معتبر نیست." };
  }
  const ibanError = validateIranIban(ibanRaw);
  if (ibanError) return { ok: false, error: ibanError };
  if (accountHolder.length < 2) {
    return { ok: false, error: "نام صاحب حساب را وارد کنید." };
  }
  if (bankName.length < 2) {
    return { ok: false, error: "نام بانک را وارد کنید." };
  }

  const iban = normalizeIban(ibanRaw);

  try {
    const application = await prisma.partnerApplication.create({
      data: {
        userId,
        status: settings.requireManualApproval ? "PENDING" : "APPROVED",
        firstName,
        lastName,
        phone,
        email: email || undefined,
        iban,
        accountHolder,
        bankName,
        city: city || undefined,
        activityField: activityField || undefined,
        promotionMethods: promotionMethods || undefined,
        socialLinks: socialLinks || undefined,
        extraNotes: extraNotes || undefined,
      },
    });

    await Promise.all([
      notifyUser(
        userId,
        "SYSTEM",
        "درخواست همکاری ثبت شد",
        "درخواست شما در حال بررسی است. نتیجه از طریق اعلان‌ها اطلاع داده می‌شود.",
      ),
      notifyAdmins(
        "درخواست همکاری جدید",
        `درخواست جدید از ${firstName} ${lastName} ثبت شد.`,
        { applicationId: application.id },
      ),
      audit({
        actorUserId: userId,
        action: "CREATE",
        entityType: "PartnerApplication",
        entityId: application.id,
        description: "توسط متقاضی ثبت شد",
      }),
    ]);

    // Notify the applicant by SMS (deduped per application; safe to fail).
    await sendEventSms({
      eventKey: "partner.application_submitted",
      phone,
      userId,
      variables: { name: firstName },
      dedupeKey: `partner.application_submitted:${application.id}`,
    }).catch(() => undefined);

    revalidatePath("/partners");
    return { ok: true };
  } catch (error) {
    console.error("submitPartnerApplication failed", error);
    return { ok: false, error: "ثبت درخواست ناموفق بود. لطفاً دوباره تلاش کنید." };
  }
}
