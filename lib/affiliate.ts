import { createHash, randomBytes } from "node:crypto";
import { prisma } from "./prisma";
import type { AffiliateSetting, CommissionStatus, Prisma } from "@prisma/client";

// ------------------------------------------------------------------
// Affiliate / Partner Program — core server logic.
// All money math is integer Toman; rates are integer basis points.
// Nothing here trusts client-supplied amounts or percentages.
// ------------------------------------------------------------------

export const AFFILIATE_SETTING_ID = "singleton";

/** Load (creating on first access) the singleton affiliate settings row. */
export async function getAffiliateSettings(): Promise<AffiliateSetting> {
  const existing = await prisma.affiliateSetting.findUnique({
    where: { id: AFFILIATE_SETTING_ID },
  });
  if (existing) return existing;
  return prisma.affiliateSetting.create({ data: { id: AFFILIATE_SETTING_ID } });
}

function randomSuffix(len = 6): string {
  return randomBytes(len).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, len);
}

/** Build a URL-safe, unique partner / link code. */
export async function generateUniqueCode(seed?: string): Promise<string> {
  const base = (seed ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 12);
  for (let i = 0; i < 25; i++) {
    const candidate = `${base || "partner"}${randomSuffix(5)}${i === 0 ? "" : i}`.slice(0, 20);
    const [profile, link] = await Promise.all([
      prisma.partnerProfile.findUnique({ where: { code: candidate }, select: { id: true } }),
      prisma.partnerLink.findUnique({ where: { code: candidate }, select: { id: true } }),
    ]);
    if (!profile && !link) return candidate;
  }
  return `p${Date.now().toString(36)}${randomSuffix(4)}`;
}

/**
 * Resolve the effective new-sale commission rate (basis points) for a partner.
 * Priority: partner override > GROUP rule > PLAN rule > GLOBAL rule > setting default.
 */
export async function resolveCommissionBps(
  partnerId: string,
  planId: string | null,
  opts?: { renewal?: boolean },
): Promise<number> {
  const [partner, settings, rules] = await Promise.all([
    prisma.partnerProfile.findUnique({
      where: { id: partnerId },
      select: { commissionBps: true, groupName: true },
    }),
    getAffiliateSettings(),
    prisma.affiliateCommissionRule.findMany({ where: { isActive: true } }),
  ]);

  const pickRate = (r: { newSaleBps: number; renewalBps: number | null }) =>
    opts?.renewal && r.renewalBps != null ? r.renewalBps : r.newSaleBps;

  if (opts?.renewal && settings.renewalMonths === 0) {
    // Renewal commission disabled globally unless a rule overrides.
  }

  if (partner?.commissionBps != null && !opts?.renewal) {
    return partner.commissionBps;
  }

  const now = new Date();
  const active = rules.filter(
    (r) =>
      (!r.startsAt || r.startsAt <= now) && (!r.endsAt || r.endsAt >= now),
  );

  const byPriority = (a: { priority: number }, b: { priority: number }) =>
    b.priority - a.priority;

  const groupRule = partner?.groupName
    ? active
        .filter((r) => r.scope === "GROUP" && r.groupName === partner.groupName)
        .sort(byPriority)[0]
    : undefined;
  if (groupRule) return pickRate(groupRule);

  const planRule = planId
    ? active.filter((r) => r.scope === "PLAN" && r.planId === planId).sort(byPriority)[0]
    : undefined;
  if (planRule) return pickRate(planRule);

  const globalRule = active.filter((r) => r.scope === "GLOBAL").sort(byPriority)[0];
  if (globalRule) return pickRate(globalRule);

  if (partner?.commissionBps != null) return partner.commissionBps;

  return opts?.renewal ? settings.renewalDefaultBps : settings.defaultCommissionBps;
}

/** The attribution base: what portion of the payment is eligible for commission. */
export function eligibleBaseToman(grossToman: number): number {
  // Only whole Toman, never negative. The paid amount is treated as the net
  // eligible base (no VAT model exists yet).
  if (grossToman <= 0) return 0;
  return Math.round(grossToman);
}

export type SaleRecordResult =
  | { ok: true; saleId: string; commissionId: string; amountToman: number }
  | { ok: false; reason: string };

/**
 * Record an affiliate sale + pending commission for a *succeeded* payment.
 * Idempotent per paymentId: calling twice never double-credits.
 * The caller must have already verified the payment server-side.
 */
export async function recordAffiliateSaleForPayment(input: {
  paymentId: string;
  buyerUserId: string;
  planId: string | null;
  grossToman: number;
}): Promise<SaleRecordResult> {
  const { paymentId, buyerUserId, planId, grossToman } = input;

  const existing = await prisma.affiliateSale.findUnique({
    where: { paymentId },
    select: { id: true },
  });
  if (existing) return { ok: false, reason: "already-recorded" };

  const attribution = await prisma.referralAttribution.findUnique({
    where: { referredUserId: buyerUserId },
    select: { partnerId: true, expiresAt: true },
  });
  if (!attribution) return { ok: false, reason: "no-attribution" };
  if (attribution.expiresAt < new Date()) return { ok: false, reason: "attribution-expired" };

  const partner = await prisma.partnerProfile.findUnique({
    where: { id: attribution.partnerId },
    select: { id: true, userId: true, status: true },
  });
  if (!partner || partner.status !== "ACTIVE") return { ok: false, reason: "partner-inactive" };
  if (partner.userId === buyerUserId) return { ok: false, reason: "self-referral" };

  const settings = await getAffiliateSettings();
  const rateBps = await resolveCommissionBps(partner.id, planId);
  const eligible = eligibleBaseToman(grossToman);
  const amountToman = Math.round((eligible * rateBps) / 10000);
  const holdDays = Math.max(0, settings.commissionHoldDays);
  const availableAt = new Date(Date.now() + holdDays * 86_400_000);

  try {
    const { sale, commission } = await prisma.$transaction(async (tx) => {
      const sale = await tx.affiliateSale.create({
        data: {
          userId: buyerUserId,
          partnerId: partner.id,
          paymentId,
          planId,
          grossToman,
          eligibleToman: eligible,
        },
      });
      const commission = await tx.partnerCommission.create({
        data: {
          partnerId: partner.id,
          saleId: sale.id,
          paymentId,
          rateBps,
          amountToman,
          status: "PENDING",
          availableAt,
        },
      });
      return { sale, commission };
    });

    await notifyUser(
      partner.userId,
      "ACHIEVEMENT",
      "فروش جدید ثبت شد",
      `یک فروش با کمیسیون ${Math.round(amountToman / 1000).toLocaleString("fa-IR")} هزار تومان ثبت شد.`,
      { saleId: sale.id },
    );

    return { ok: true, saleId: sale.id, commissionId: commission.id, amountToman };
  } catch (error) {
    console.error("recordAffiliateSaleForPayment failed", error);
    return { ok: false, reason: "db-error" };
  }
}

/** Reverse a commission (refund / chargeback / fraud). Idempotent. */
export async function reverseCommissionForPayment(paymentId: string, reason: string) {
  const commission = await prisma.partnerCommission.findFirst({
    where: { paymentId, status: { in: ["PENDING", "APPROVED", "AVAILABLE"] } },
  });
  if (!commission) return { ok: false as const, reason: "not-found" };

  await prisma.partnerCommission.update({
    where: { id: commission.id },
    data: { status: "REVERSED", reason },
  });
  await audit({
    action: "OTHER",
    entityType: "PartnerCommission",
    entityId: commission.id,
    description: `Commission reversed: ${reason}`,
  });
  return { ok: true as const };
}

export type PartnerBalances = {
  total: number; // all non-rejected commissions
  pending: number; // PENDING + APPROVED (not yet withdrawable)
  available: number; // AVAILABLE minus held payouts
  paid: number; // PAID
  reversed: number;
  heldInPayouts: number; // requested/processing amounts not yet paid
  withdrawable: number;
};

/** Compute a partner's money buckets. Serialisable numbers only. */
export async function computePartnerBalances(partnerId: string): Promise<PartnerBalances> {
  const [commissions, payoutRequests] = await Promise.all([
    prisma.partnerCommission.findMany({
      where: { partnerId },
      select: { amountToman: true, status: true },
    }),
    prisma.partnerPayoutRequest.findMany({
      where: { partnerId, status: { in: ["PENDING", "UNDER_REVIEW", "APPROVED", "PROCESSING"] } },
      select: { amountToman: true },
    }),
  ]);

  const sum = (statuses: CommissionStatus[]) =>
    commissions
      .filter((c) => statuses.includes(c.status))
      .reduce((acc, c) => acc + c.amountToman, 0);

  const pending = sum(["PENDING", "APPROVED"]);
  const availableCommissions = sum(["AVAILABLE"]);
  const paid = sum(["PAID"]);
  const reversed = sum(["REVERSED"]);
  const total = commissions
    .filter((c) => c.status !== "REJECTED" && c.status !== "REVERSED")
    .reduce((acc, c) => acc + c.amountToman, 0);

  const heldInPayouts = payoutRequests.reduce((acc, p) => acc + p.amountToman, 0);
  const withdrawable = Math.max(0, availableCommissions - heldInPayouts);

  return {
    total,
    pending,
    available: availableCommissions,
    paid,
    reversed,
    heldInPayouts,
    withdrawable,
  };
}

/**
 * Promote matured PENDING commissions to AVAILABLE. Called lazily on reads.
 */
export async function promoteMaturedCommissions(partnerId?: string) {
  const now = new Date();
  await prisma.partnerCommission.updateMany({
    where: {
      ...(partnerId ? { partnerId } : {}),
      status: "PENDING",
      availableAt: { lte: now },
    },
    data: { status: "AVAILABLE" },
  });
}

// ----- helpers: notifications + audit -----

export async function notifyUser(
  userId: string,
  type: "WORKOUT_REMINDER" | "PROGRAM_READY" | "SUBSCRIPTION" | "SYSTEM" | "SUPPORT" | "ACHIEVEMENT",
  title: string,
  body: string,
  data?: Prisma.InputJsonValue,
) {
  try {
    await prisma.userNotification.create({
      data: { userId, type, title, body, data: data ?? undefined },
    });
  } catch (error) {
    console.error("notifyUser failed", error);
  }
}

/** Notify every active admin (users holding an admin role). */
export async function notifyAdmins(
  title: string,
  body: string,
  data?: Prisma.InputJsonValue,
) {
  try {
    const adminUsers = await prisma.userRole.findMany({ select: { userId: true } });
    const unique = [...new Set(adminUsers.map((r) => r.userId))];
    if (!unique.length) return;
    await prisma.userNotification.createMany({
      data: unique.map((userId) => ({
        userId,
        type: "SYSTEM" as const,
        title,
        body,
        data: data ?? undefined,
      })),
    });
  } catch (error) {
    console.error("notifyAdmins failed", error);
  }
}

export async function audit(input: {
  actorUserId?: string | null;
  action: "CREATE" | "UPDATE" | "DELETE" | "LOGIN" | "LOGOUT" | "SUSPEND_USER" | "REFUND" | "CHANGE_ROLE" | "OTHER";
  entityType: string;
  entityId?: string | null;
  description?: string | null;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  try {
    await prisma.adminAuditLog.create({
      data: {
        actorUserId: input.actorUserId ?? undefined,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? undefined,
        description: input.description ?? undefined,
        before: input.before,
        after: input.after,
        ipAddress: input.ipAddress ?? undefined,
        userAgent: input.userAgent ?? undefined,
      },
    });
  } catch (error) {
    console.error("audit failed", error);
  }
}

// ----- referral attribution -----

const REF_COOKIE = "bylify_ref";

/** Resolve the referral cookie value (partner or link code) to attribution data. */
export async function resolveReferralCode(code: string) {
  const link = await prisma.partnerLink.findUnique({
    where: { code },
    select: { id: true, partnerId: true, isActive: true },
  });
  if (link) {
    const partner = await prisma.partnerProfile.findUnique({
      where: { id: link.partnerId },
      select: { id: true, status: true },
    });
    if (!partner || partner.status !== "ACTIVE" || !link.isActive) return null;
    return { partnerId: partner.id, linkId: link.id };
  }
  const partner = await prisma.partnerProfile.findUnique({
    where: { code },
    select: { id: true, status: true },
  });
  if (!partner || partner.status !== "ACTIVE") return null;
  return { partnerId: partner.id, linkId: null as string | null };
}

/**
 * On signup, attach the referral cookie attribution to the new user.
 * Skips self-referral. Never overwrites an existing attribution.
 */
export async function attachReferralOnSignup(userId: string) {
  try {
    const { cookies } = await import("next/headers");
    const store = await cookies();
    const code = store.get(REF_COOKIE)?.value;
    if (!code) return;

    const resolved = await resolveReferralCode(code);
    if (!resolved) return;

    const partner = await prisma.partnerProfile.findUnique({
      where: { id: resolved.partnerId },
      select: { userId: true },
    });
    if (!partner || partner.userId === userId) return; // self-referral guard

    const settings = await getAffiliateSettings();
    const expiresAt = new Date(Date.now() + settings.referralCookieDays * 86_400_000);

    await prisma.referralAttribution.upsert({
      where: { referredUserId: userId },
      create: {
        referredUserId: userId,
        partnerId: resolved.partnerId,
        linkId: resolved.linkId,
        model: settings.attributionModel,
        expiresAt,
      },
      update: {}, // keep first attribution (we only create on signup)
    });
  } catch (error) {
    console.error("attachReferralOnSignup failed", error);
  }
}

export { REF_COOKIE };

// ----- contract rendering -----

export type ContractVars = {
  partnerName: string;
  phone: string;
  iban: string;
  partnerCode: string;
  commissionPercent: number;
  signDate: string;
  startDate: string;
  durationText: string;
  minPayoutToman: number;
  paymentTerms: string;
};

function faDateLabel(d: Date): string {
  try {
    const parts = new Intl.DateTimeFormat("fa-IR", {
      year: "numeric",
      month: "long",
      day: "numeric",
    }).formatToParts(d);
    return parts.map((p) => p.value).join("");
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

/** Fill {{variable}} placeholders in a contract body. Unknown vars stay visible. */
export function renderContractTemplate(body: string, vars: ContractVars): string {
  const map: Record<string, string> = {
    partnerName: vars.partnerName,
    phone: vars.phone,
    iban: vars.iban,
    partnerCode: vars.partnerCode,
    commissionPercent: `${vars.commissionPercent}%`,
    signDate: vars.signDate,
    startDate: vars.startDate,
    durationText: vars.durationText,
    minPayoutToman: vars.minPayoutToman.toLocaleString("fa-IR"),
    paymentTerms: vars.paymentTerms,
  };
  return body.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (all, key: string) => {
    return key in map ? map[key] : all;
  });
}

export function contractDateLabel(d: Date): string {
  return faDateLabel(d);
}

export function hashContract(renderedBody: string): string {
  return createHash("sha256").update(renderedBody).digest("hex");
}

export function bpsToPercent(bps: number): number {
  return Math.round((bps / 100) * 100) / 100;
}
