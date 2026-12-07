"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSessionUserId } from "@/lib/auth";
import { validateIranIban, normalizeIban } from "@/lib/iban";
import { generateUniqueCode } from "@/lib/affiliate";
import {
  getAffiliateSettings,
  promoteMaturedCommissions,
  resolveCommissionBps,
  bpsToPercent,
  renderContractTemplate,
  hashContract,
  contractDateLabel,
  notifyUser,
  notifyAdmins,
  audit,
} from "@/lib/affiliate";
import { sendEventSms } from "@/lib/sms-events";

export type ActionState = { ok: boolean; error?: string } | null;

async function currentPartner() {
  const userId = await getSessionUserId();
  if (!userId) return { userId: null, partner: null } as const;
  const partner = await prisma.partnerProfile.findUnique({ where: { userId } });
  return { userId, partner } as const;
}

async function requestMeta() {
  const h = await headers();
  return {
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    ua: h.get("user-agent")?.slice(0, 400) ?? null,
  };
}

// ----- Contract signing -----

export async function signContract(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { userId, partner } = await currentPartner();
  if (!userId || !partner) return { ok: false, error: "دسترسی غیرمجاز." };

  const contractId = String(formData.get("contractId") ?? "");
  const signerName = String(formData.get("signerName") ?? "").trim();
  const accepted = formData.get("accept") != null;

  if (!accepted) return { ok: false, error: "برای امضا باید مطالعه قرارداد را تأیید کنید." };
  if (signerName.length < 3) return { ok: false, error: "نام و نام خانوادگی امضاکننده را وارد کنید." };

  const contract = await prisma.partnerContract.findUnique({ where: { id: contractId } });
  if (!contract || contract.status !== "PUBLISHED") {
    return { ok: false, error: "قرارداد انتخاب‌شده معتبر یا فعال نیست." };
  }

  const alreadySigned = await prisma.partnerContractSignature.findUnique({
    where: { contractId_userId: { contractId, userId } },
    select: { id: true },
  });
  if (alreadySigned) return { ok: false, error: "شما قبلاً این قرارداد را امضا کرده‌اید." };

  const settings = await getAffiliateSettings();
  const rateBps = await resolveCommissionBps(partner.id, null);
  const now = new Date();
  const meta = await requestMeta();

  const vars = {
    partnerName: `${partner.firstName} ${partner.lastName}`.trim(),
    phone: partner.phone ?? "",
    iban: partner.iban ?? "",
    partnerCode: partner.code,
    commissionPercent: bpsToPercent(rateBps),
    signDate: contractDateLabel(now),
    startDate: contractDateLabel(now),
    durationText: contract.effectiveTo
      ? `تا تاریخ ${contractDateLabel(contract.effectiveTo)}`
      : "نامحدود (تا فسخ)",
    minPayoutToman: settings.minPayoutToman,
    paymentTerms: settings.payoutDays ? `روزهای ${settings.payoutDays} هر ماه` : "پس از تأیید درخواست تسویه",
  };

  const renderedBody = renderContractTemplate(contract.body, vars);
  const bodyHash = hashContract(renderedBody);

  try {
    await prisma.partnerContractSignature.create({
      data: {
        contractId: contract.id,
        contractTitle: contract.title,
        contractVersion: contract.version,
        userId,
        signerName,
        renderedBody,
        bodyHash,
        ipAddress: meta.ip,
        userAgent: meta.ua,
        accepted: true,
      },
    });

    if (partner.status === "PENDING") {
      await prisma.partnerProfile.update({
        where: { id: partner.id },
        data: { status: "ACTIVE", activatedAt: now },
      });
    }

    // Ensure at least one referral link exists.
    const linkCount = await prisma.partnerLink.count({ where: { partnerId: partner.id } });
    if (linkCount === 0) {
      await prisma.partnerLink.create({
        data: { partnerId: partner.id, code: partner.code, title: "لینک اصلی" },
      });
    }

    await Promise.all([
      notifyUser(userId, "SYSTEM", "قرارداد امضا شد", "قرارداد همکاری شما با موفقیت امضا و فعال شد."),
      notifyAdmins("قرارداد امضا شد", `${vars.partnerName} قرارداد همکاری را امضا کرد.`, { partnerId: partner.id }),
      audit({
        actorUserId: userId,
        action: "CREATE",
        entityType: "PartnerContractSignature",
        entityId: contract.id,
        description: `Signed v${contract.version} by ${signerName}`,
        ipAddress: meta.ip,
        userAgent: meta.ua,
      }),
    ]);

    if (partner.phone) {
      await sendEventSms({
        eventKey: "partner.contract_signed",
        phone: partner.phone,
        userId,
        variables: { name: vars.partnerName },
        dedupeKey: `partner.contract_signed:${partner.id}:${contract.id}`,
      }).catch(() => undefined);
    }

    revalidatePath("/partner");
    revalidatePath("/partner/contracts");
    return { ok: true };
  } catch (error) {
    console.error("signContract failed", error);
    return { ok: false, error: "امضای قرارداد ناموفق بود." };
  }
}

// ----- Payout requests -----

export async function requestPayout(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { userId, partner } = await currentPartner();
  if (!userId || !partner) return { ok: false, error: "دسترسی غیرمجاز." };
  if (partner.status !== "ACTIVE") return { ok: false, error: "حساب همکاری شما فعال نیست." };

  const raw = String(formData.get("amount") ?? "").replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[,\s]/g, "");
  const amount = Math.floor(Number(raw));
  const note = String(formData.get("note") ?? "").trim().slice(0, 300);

  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: "مبلغ درخواستی معتبر نیست." };
  if (!partner.iban || !partner.accountHolder) {
    return { ok: false, error: "ابتدا اطلاعات بانکی خود را در تنظیمات تکمیل کنید." };
  }

  const settings = await getAffiliateSettings();
  if (amount < settings.minPayoutToman) {
    return { ok: false, error: `حداقل مبلغ تسویه ${settings.minPayoutToman.toLocaleString("fa-IR")} تومان است.` };
  }

  await promoteMaturedCommissions(partner.id);

  try {
    // Concurrency-safe: recompute withdrawable inside the transaction.
    const result = await prisma.$transaction(async (tx) => {
      const commissions = await tx.partnerCommission.findMany({
        where: { partnerId: partner.id, status: "AVAILABLE" },
        select: { amountToman: true },
      });
      const openPayouts = await tx.partnerPayoutRequest.findMany({
        where: { partnerId: partner.id, status: { in: ["PENDING", "UNDER_REVIEW", "APPROVED", "PROCESSING"] } },
        select: { amountToman: true },
      });
      const available = commissions.reduce((a, c) => a + c.amountToman, 0);
      const held = openPayouts.reduce((a, p) => a + p.amountToman, 0);
      const withdrawable = available - held;
      if (amount > withdrawable) {
        return { ok: false as const, error: "مبلغ درخواستی از موجودی قابل برداشت بیشتر است." };
      }
      const request = await tx.partnerPayoutRequest.create({
        data: {
          partnerId: partner.id,
          amountToman: amount,
          iban: partner.iban!,
          accountHolder: partner.accountHolder!,
          note: note || undefined,
          status: "PENDING",
        },
      });
      return { ok: true as const, id: request.id };
    });

    if (!result.ok) return { ok: false, error: result.error };

    await Promise.all([
      notifyUser(userId, "SYSTEM", "درخواست تسویه ثبت شد", `درخواست تسویه به مبلغ ${amount.toLocaleString("fa-IR")} تومان ثبت شد.`),
      notifyAdmins("درخواست تسویه جدید", `درخواست تسویه ${amount.toLocaleString("fa-IR")} تومانی ثبت شد.`, { partnerId: partner.id }),
      audit({ actorUserId: userId, action: "CREATE", entityType: "PartnerPayoutRequest", entityId: result.id }),
    ]);

    revalidatePath("/partner");
    revalidatePath("/partner/payouts");
    return { ok: true };
  } catch (error) {
    console.error("requestPayout failed", error);
    return { ok: false, error: "ثبت درخواست تسویه ناموفق بود." };
  }
}

// ----- Profile / bank info -----

export async function updatePartnerProfile(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { userId, partner } = await currentPartner();
  if (!userId || !partner) return { ok: false, error: "دسترسی غیرمجاز." };

  const str = (k: string) => String(formData.get(k) ?? "").trim();
  const firstName = str("firstName").slice(0, 60) || partner.firstName;
  const lastName = str("lastName").slice(0, 60) || partner.lastName;
  const email = str("email").slice(0, 120);
  const city = str("city").slice(0, 60);
  const ibanRaw = str("iban");
  const accountHolder = str("accountHolder").slice(0, 80);
  const bankName = str("bankName").slice(0, 60);

  let iban = partner.iban;
  const bankChanged = ibanRaw && normalizeIban(ibanRaw) !== partner.iban;
  if (ibanRaw) {
    const err = validateIranIban(ibanRaw);
    if (err) return { ok: false, error: err };
    iban = normalizeIban(ibanRaw);
  }

  try {
    await prisma.partnerProfile.update({
      where: { id: partner.id },
      data: {
        firstName,
        lastName,
        email: email || null,
        city: city || null,
        iban,
        accountHolder: accountHolder || partner.accountHolder,
        bankName: bankName || partner.bankName,
      },
    });

    await audit({
      actorUserId: userId,
      action: "UPDATE",
      entityType: "PartnerProfile",
      entityId: partner.id,
      description: bankChanged ? "Bank info changed by partner" : "Profile updated by partner",
      after: bankChanged ? { ibanChanged: true } : undefined,
    });

    if (bankChanged) {
      await notifyAdmins("تغییر اطلاعات بانکی", `اطلاعات بانکی ${partner.firstName} ${partner.lastName} تغییر کرد.`, { partnerId: partner.id });
    }

    revalidatePath("/partner/settings");
    revalidatePath("/partner");
    return { ok: true };
  } catch (error) {
    console.error("updatePartnerProfile failed", error);
    return { ok: false, error: "ذخیره اطلاعات ناموفق بود." };
  }
}

// ----- Referral links -----

export async function createPartnerLink(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { userId, partner } = await currentPartner();
  if (!userId || !partner) return { ok: false, error: "دسترسی غیرمجاز." };

  const settings = await getAffiliateSettings();
  const title = String(formData.get("title") ?? "").trim().slice(0, 60);
  if (!title) return { ok: false, error: "عنوان کمپین را وارد کنید." };

  const count = await prisma.partnerLink.count({ where: { partnerId: partner.id } });
  if (!settings.allowMultipleLinks && count >= 1) {
    return { ok: false, error: "ساخت چند لینک غیرفعال است." };
  }
  if (count >= settings.maxLinksPerPartner) {
    return { ok: false, error: `حداکثر ${settings.maxLinksPerPartner} لینک مجاز است.` };
  }

  const code = await generateUniqueCode(partner.code);
  try {
    await prisma.partnerLink.create({
      data: { partnerId: partner.id, code, title },
    });
    revalidatePath("/partner/settings");
    revalidatePath("/partner");
    return { ok: true };
  } catch (error) {
    console.error("createPartnerLink failed", error);
    return { ok: false, error: "ساخت لینک ناموفق بود." };
  }
}

export async function togglePartnerLink(formData: FormData) {
  const { userId, partner } = await currentPartner();
  if (!userId || !partner) return;
  const id = String(formData.get("id") ?? "");
  const link = await prisma.partnerLink.findUnique({ where: { id } });
  if (!link || link.partnerId !== partner.id) return; // ownership check
  await prisma.partnerLink.update({ where: { id }, data: { isActive: !link.isActive } });
  revalidatePath("/partner/settings");
}
