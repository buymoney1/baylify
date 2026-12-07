"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin, PERMISSIONS } from "@/lib/admin-auth";
import {
  generateUniqueCode,
  notifyUser,
  audit,
  getAffiliateSettings,
} from "@/lib/affiliate";
import { sendEventSms } from "@/lib/sms-events";

export type AdminActionState = { ok: boolean; error?: string } | null;

function revalidateAffiliate(partnerId?: string) {
  revalidatePath("/admin/partners");
  revalidatePath("/admin/partners/applications");
  revalidatePath("/admin/partners/payouts");
  revalidatePath("/admin/partners/commission-rules");
  if (partnerId) revalidatePath(`/admin/partners/${partnerId}`);
  revalidatePath("/partner");
  revalidatePath("/partner/payouts");
  revalidatePath("/partner/sales");
  revalidatePath("/partners");
}

// ----- Applications -----

export async function reviewApplication(formData: FormData): Promise<void> {
  const ctx = await requireAdmin(PERMISSIONS.partnersApplications);
  const id = String(formData.get("id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 500);

  const application = await prisma.partnerApplication.findUnique({ where: { id } });
  if (!application) return;

  const now = new Date();
  const userId = ctx.userId;

  if (decision === "APPROVE") {
    const existing = await prisma.partnerProfile.findUnique({ where: { userId: application.userId } });
    if (!existing) {
      const code = await generateUniqueCode(`${application.firstName}${application.lastName}`);
      await prisma.partnerProfile.create({
        data: {
          userId: application.userId,
          status: "PENDING",
          code,
          firstName: application.firstName,
          lastName: application.lastName,
          email: application.email ?? undefined,
          phone: application.phone,
          city: application.city ?? undefined,
          activityField: application.activityField ?? undefined,
          promotionMethods: application.promotionMethods ?? undefined,
          socialLinks: application.socialLinks ?? undefined,
          extraNotes: application.extraNotes ?? undefined,
          iban: application.iban,
          accountHolder: application.accountHolder,
          bankName: application.bankName,
        },
      });
    }
    await prisma.partnerApplication.update({
      where: { id },
      data: { status: "APPROVED", reviewedBy: userId, reviewedAt: now, reviewNote: reason || undefined },
    });
    await notifyUser(application.userId, "SYSTEM", "درخواست همکاری تأیید شد", "قرارداد همکاری برای امضا در دسترس شماست. به بخش همکاری مراجعه کنید.");
  } else if (decision === "REJECT") {
    await prisma.partnerApplication.update({
      where: { id },
      data: { status: "REJECTED", rejectionReason: reason || "بدون دلیل ثبت‌شده", reviewedBy: userId, reviewedAt: now },
    });
    await notifyUser(application.userId, "SYSTEM", "درخواست همکاری رد شد", reason ? `دلیل: ${reason}` : "درخواست همکاری شما رد شد.");
  } else if (decision === "NEEDS_CORRECTION") {
    await prisma.partnerApplication.update({
      where: { id },
      data: { status: "NEEDS_CORRECTION", reviewNote: reason || undefined, reviewedBy: userId, reviewedAt: now },
    });
    await notifyUser(application.userId, "SYSTEM", "درخواست همکاری نیازمند اصلاح", reason ? `توضیح: ${reason}` : "لطفاً اطلاعات درخواست را اصلاح کنید.");
  } else if (decision === "UNDER_REVIEW") {
    await prisma.partnerApplication.update({
      where: { id },
      data: { status: "UNDER_REVIEW", reviewedBy: userId, reviewedAt: now },
    });
  }

  await audit({
    actorUserId: userId,
    action: "UPDATE",
    entityType: "PartnerApplication",
    entityId: id,
    description: `Application ${decision}`,
    after: { decision, reason: reason || null },
  });

  // Notify the applicant by SMS based on the decision (deduped per decision).
  const smsName = application.firstName || "همراه";
  const smsMap: Record<string, { key: string; vars: Record<string, string> }> = {
    APPROVE: { key: "partner.application_approved", vars: { name: smsName } },
    REJECT: {
      key: "partner.application_rejected",
      vars: { name: smsName, reason: reason || "در صورت نیاز می‌توانید دوباره درخواست دهید." },
    },
    NEEDS_CORRECTION: {
      key: "partner.needs_correction",
      vars: { name: smsName, reason: reason || "لطفاً اطلاعات درخواست را اصلاح کنید." },
    },
  };
  const sms = smsMap[decision];
  if (sms) {
    await sendEventSms({
      eventKey: sms.key,
      phone: application.phone,
      userId: application.userId,
      variables: sms.vars,
      dedupeKey: `${sms.key}:${id}`,
    }).catch(() => undefined);
  }

  revalidateAffiliate();
}

// ----- Partner management -----

export async function updatePartner(formData: FormData): Promise<void> {
  const ctx = await requireAdmin(PERMISSIONS.partnersView);
  const id = String(formData.get("id") ?? "");
  const partner = await prisma.partnerProfile.findUnique({ where: { id } });
  if (!partner) return;

  const data: { status?: "PENDING" | "ACTIVE" | "SUSPENDED" | "TERMINATED"; commissionBps?: number | null } = {};

  const status = String(formData.get("status") ?? "");
  if (["PENDING", "ACTIVE", "SUSPENDED", "TERMINATED"].includes(status)) {
    data.status = status as typeof data.status;
  }
  if (formData.get("commissionBps") !== null) {
    const bpsRaw = String(formData.get("commissionBps") ?? "").trim();
    if (bpsRaw !== "") {
      const pct = Number(bpsRaw.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))));
      if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
        data.commissionBps = Math.round(pct * 100);
      }
    } else {
      data.commissionBps = null;
    }
  }

  await prisma.partnerProfile.update({ where: { id }, data });
  await audit({
    actorUserId: ctx.userId,
    action: "UPDATE",
    entityType: "PartnerProfile",
    entityId: id,
    description: "Admin updated partner",
    before: { status: partner.status, commissionBps: partner.commissionBps },
    after: data,
  });
  revalidateAffiliate(id);
}

export async function addPartnerNote(formData: FormData): Promise<void> {
  const ctx = await requireAdmin(PERMISSIONS.partnersView);
  const partnerId = String(formData.get("partnerId") ?? "");
  const body = String(formData.get("body") ?? "").trim().slice(0, 1000);
  if (!body) return;
  await prisma.partnerNote.create({ data: { partnerId, authorUserId: ctx.userId, body } });
  revalidatePath(`/admin/partners/${partnerId}`);
}

// ----- Commission status -----

export async function updateCommissionStatus(formData: FormData): Promise<void> {
  const ctx = await requireAdmin(PERMISSIONS.partnersCommissions);
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);

  const valid = ["PENDING", "APPROVED", "AVAILABLE", "PAID", "REJECTED", "REVERSED"];
  if (!valid.includes(status)) return;
  const commission = await prisma.partnerCommission.findUnique({ where: { id } });
  if (!commission) return;
  if ((status === "REJECTED" || status === "REVERSED") && !reason) return;

  await prisma.partnerCommission.update({
    where: { id },
    data: {
      status: status as never,
      reason: reason || undefined,
      approvedAt: status === "APPROVED" || status === "AVAILABLE" ? new Date() : undefined,
      paidAt: status === "PAID" ? new Date() : undefined,
    },
  });
  await audit({
    actorUserId: ctx.userId,
    action: "UPDATE",
    entityType: "PartnerCommission",
    entityId: id,
    description: `Commission status ${commission.status} → ${status}`,
    before: { status: commission.status },
    after: { status },
  });
  revalidateAffiliate();
}

// ----- Payouts -----

export async function payoutDecision(formData: FormData): Promise<void> {
  const ctx = await requireAdmin(PERMISSIONS.partnersPayouts);
  const id = String(formData.get("id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const adminNote = String(formData.get("adminNote") ?? "").trim().slice(0, 400);

  const request = await prisma.partnerPayoutRequest.findUnique({ where: { id } });
  if (!request) return;

  const map: Record<string, "UNDER_REVIEW" | "APPROVED" | "PROCESSING" | "REJECTED"> = {
    REVIEW: "UNDER_REVIEW",
    APPROVE: "APPROVED",
    PROCESS: "PROCESSING",
    REJECT: "REJECTED",
  };
  const next = map[decision];
  if (!next) return;
  if (next === "REJECTED" && !adminNote) return;

  await prisma.partnerPayoutRequest.update({
    where: { id },
    data: { status: next, adminNote: adminNote || undefined, decidedAt: new Date(), decidedBy: ctx.userId },
  });

  const partner = await prisma.partnerProfile.findUnique({ where: { id: request.partnerId }, select: { userId: true } });
  if (partner) {
    const title = next === "REJECTED" ? "درخواست تسویه رد شد" : "وضعیت درخواست تسویه به‌روزرسانی شد";
    await notifyUser(partner.userId, "SYSTEM", title, adminNote || `وضعیت جدید: ${next}`);
  }
  await audit({
    actorUserId: ctx.userId,
    action: "UPDATE",
    entityType: "PartnerPayoutRequest",
    entityId: id,
    description: `Payout decision ${decision} (${next})`,
    after: { status: next },
  });
  revalidateAffiliate(request.partnerId);
}

export async function markPayoutPaid(formData: FormData): Promise<void> {
  const ctx = await requireAdmin(PERMISSIONS.partnersPayouts);
  const id = String(formData.get("id") ?? "");
  const bankReference = String(formData.get("bankReference") ?? "").trim().slice(0, 100);
  const receiptUrl = String(formData.get("receiptUrl") ?? "").trim().slice(0, 300);

  const request = await prisma.partnerPayoutRequest.findUnique({ where: { id } });
  if (!request || request.status === "PAID") return;

  await prisma.$transaction(async (tx) => {
    await tx.partnerPayoutRequest.update({
      where: { id },
      data: { status: "PAID", decidedAt: new Date(), decidedBy: ctx.userId },
    });
    await tx.partnerPayoutTransaction.create({
      data: {
        payoutRequestId: id,
        partnerId: request.partnerId,
        amountToman: request.amountToman,
        bankReference: bankReference || undefined,
        receiptUrl: receiptUrl || undefined,
        recordedBy: ctx.userId,
      },
    });

    // Consume AVAILABLE commissions FIFO so balances stay correct.
    let remaining = request.amountToman;
    const available = await tx.partnerCommission.findMany({
      where: { partnerId: request.partnerId, status: "AVAILABLE" },
      orderBy: { createdAt: "asc" },
      select: { id: true, amountToman: true },
    });
    for (const c of available) {
      if (remaining <= 0) break;
      await tx.partnerCommission.update({ where: { id: c.id }, data: { status: "PAID", paidAt: new Date() } });
      remaining -= c.amountToman;
    }
  });

  const partner = await prisma.partnerProfile.findUnique({ where: { id: request.partnerId }, select: { userId: true } });
  if (partner) {
    await notifyUser(partner.userId, "SYSTEM", "تسویه انجام شد", `مبلغ ${request.amountToman.toLocaleString("fa-IR")} تومان به حساب شما واریز شد.`);
  }
  await audit({
    actorUserId: ctx.userId,
    action: "OTHER",
    entityType: "PartnerPayoutRequest",
    entityId: id,
    description: "Payout marked PAID",
    after: { bankReference: bankReference || null },
  });
  revalidateAffiliate(request.partnerId);
}

// ----- Contracts -----

export async function createContract(formData: FormData): Promise<void> {
  const ctx = await requireAdmin(PERMISSIONS.partnersContracts);
  const title = String(formData.get("title") ?? "").trim().slice(0, 120) || "قرارداد همکاری در فروش";
  const body = String(formData.get("body") ?? "").trim();
  const summary = String(formData.get("summary") ?? "").trim().slice(0, 400);
  const publish = formData.get("publish") != null;
  const makeDefault = formData.get("isDefault") != null;
  const effectiveToRaw = String(formData.get("effectiveTo") ?? "").trim();

  if (body.length < 20) return;

  const max = await prisma.partnerContract.aggregate({ where: { title }, _max: { version: true } });
  const version = (max._max.version ?? 0) + 1;
  let effectiveTo: Date | null = null;
  if (effectiveToRaw) {
    const d = new Date(effectiveToRaw);
    if (!Number.isNaN(d.getTime())) effectiveTo = d;
  }

  const contract = await prisma.partnerContract.create({
    data: {
      title,
      version,
      body,
      summary: summary || undefined,
      status: publish ? "PUBLISHED" : "DRAFT",
      effectiveFrom: new Date(),
      effectiveTo: effectiveTo ?? undefined,
      isDefault: makeDefault,
      createdBy: ctx.userId,
    },
  });

  if (makeDefault && publish) {
    await prisma.partnerContract.updateMany({ where: { isDefault: true, id: { not: contract.id } }, data: { isDefault: false } });
    await prisma.affiliateSetting.update({ where: { id: "singleton" }, data: { defaultContractId: contract.id } });
  }

  await audit({
    actorUserId: ctx.userId,
    action: "CREATE",
    entityType: "PartnerContract",
    entityId: contract.id,
    description: `Contract v${version} (${publish ? "published" : "draft"})`,
  });
  revalidatePath("/admin/partners/contracts");
  revalidatePath("/partner/contracts");
}

export async function setContractStatus(formData: FormData): Promise<void> {
  const ctx = await requireAdmin(PERMISSIONS.partnersContracts);
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!["DRAFT", "PUBLISHED", "ARCHIVED"].includes(status)) return;
  await prisma.partnerContract.update({ where: { id }, data: { status: status as never } });
  await audit({ actorUserId: ctx.userId, action: "UPDATE", entityType: "PartnerContract", entityId: id, description: `Contract → ${status}` });
  revalidatePath("/admin/partners/contracts");
  revalidatePath("/partner/contracts");
}

// ----- Commission rules -----

export async function createCommissionRule(formData: FormData): Promise<void> {
  const ctx = await requireAdmin(PERMISSIONS.partnersCommissions);
  const scope = String(formData.get("scope") ?? "GLOBAL");
  if (!["GLOBAL", "PLAN", "PARTNER", "GROUP"].includes(scope)) return;

  const pctToBps = (v: string | null) => {
    const n = Number(String(v ?? "").replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(",", "."));
    return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) : null;
  };

  const newSaleBps = pctToBps(String(formData.get("newSalePercent") ?? ""));
  if (newSaleBps === null) return;
  const renewalBps = pctToBps(String(formData.get("renewalPercent") ?? ""));

  await prisma.affiliateCommissionRule.create({
    data: {
      scope: scope as never,
      planId: scope === "PLAN" ? String(formData.get("planId") ?? "") || undefined : undefined,
      partnerId: scope === "PARTNER" ? String(formData.get("partnerId") ?? "") || undefined : undefined,
      groupName: scope === "GROUP" ? String(formData.get("groupName") ?? "").trim() || undefined : undefined,
      newSaleBps,
      renewalBps: renewalBps ?? undefined,
      renewalMonths: Number(formData.get("renewalMonths") ?? "") || undefined,
      isActive: true,
      priority: Number(formData.get("priority") ?? 0) || 0,
    },
  });
  await audit({ actorUserId: ctx.userId, action: "CREATE", entityType: "AffiliateCommissionRule", description: `Rule ${scope}` });
  revalidateAffiliate();
}

export async function toggleCommissionRule(formData: FormData): Promise<void> {
  await requireAdmin(PERMISSIONS.partnersCommissions);
  const id = String(formData.get("id") ?? "");
  const rule = await prisma.affiliateCommissionRule.findUnique({ where: { id } });
  if (!rule) return;
  await prisma.affiliateCommissionRule.update({ where: { id }, data: { isActive: !rule.isActive } });
  revalidateAffiliate();
}

export async function deleteCommissionRule(formData: FormData): Promise<void> {
  const ctx = await requireAdmin(PERMISSIONS.partnersCommissions);
  const id = String(formData.get("id") ?? "");
  await prisma.affiliateCommissionRule.delete({ where: { id } });
  await audit({ actorUserId: ctx.userId, action: "DELETE", entityType: "AffiliateCommissionRule", entityId: id });
  revalidateAffiliate();
}

// ----- Settings -----

export async function updateAffiliateSettings(formData: FormData): Promise<void> {
  const ctx = await requireAdmin(PERMISSIONS.partnersSettings);
  const bool = (k: string) => formData.get(k) != null;
  const int = (k: string, fallback: number) => {
    const n = Number(String(formData.get(k) ?? "").replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))));
    return Number.isFinite(n) ? Math.max(0, Math.round(n)) : fallback;
  };
  const pctBps = (k: string, fallback: number) => {
    const n = Number(String(formData.get(k) ?? "").replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(",", "."));
    return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) : fallback;
  };

  const current = await getAffiliateSettings();
  const model = String(formData.get("attributionModel") ?? "LAST_CLICK") === "FIRST_CLICK" ? "FIRST_CLICK" : "LAST_CLICK";

  await prisma.affiliateSetting.update({
    where: { id: "singleton" },
    data: {
      acceptNewPartners: bool("acceptNewPartners"),
      requireManualApproval: bool("requireManualApproval"),
      publicSignup: bool("publicSignup"),
      allowMultipleLinks: bool("allowMultipleLinks"),
      forceAcceptNewContract: bool("forceAcceptNewContract"),
      referralCookieDays: int("referralCookieDays", current.referralCookieDays),
      maxLinksPerPartner: int("maxLinksPerPartner", current.maxLinksPerPartner),
      defaultCommissionBps: pctBps("defaultCommissionPercent", current.defaultCommissionBps),
      renewalDefaultBps: pctBps("renewalDefaultPercent", current.renewalDefaultBps),
      renewalMonths: int("renewalMonths", current.renewalMonths),
      commissionHoldDays: int("commissionHoldDays", current.commissionHoldDays),
      minPayoutToman: int("minPayoutToman", current.minPayoutToman),
      payoutDays: String(formData.get("payoutDays") ?? "").trim().slice(0, 40) || null,
      attributionModel: model,
      taxMode: String(formData.get("taxMode") ?? "EXCLUDED") === "INCLUDED" ? "INCLUDED" : "EXCLUDED",
      refundPolicy: String(formData.get("refundPolicy") ?? "").trim().slice(0, 400) || null,
    },
  });
  await audit({ actorUserId: ctx.userId, action: "UPDATE", entityType: "AffiliateSetting", entityId: "singleton", description: "Affiliate settings updated" });
  revalidateAffiliate();
}
