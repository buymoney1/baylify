import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { recordAffiliateSaleForPayment } from "@/lib/affiliate";
import { getZibalConfig, zibalIsUsable } from "@/lib/payment-config";
import { zibalRequest, zibalVerify, toGatewayAmount } from "@/lib/zibal";
import { sendEventSms } from "@/lib/sms-events";
import { randomToken } from "@/lib/security";
import { getCapacityPackConfig } from "@/lib/ai-config";
import { monthBucket, PACK_KIND } from "@/lib/ai-program";

const DAY_MS = 86_400_000;
const GATEWAY_BASE = "https://gateway.zibal.ir";
/** Reuse an in-flight gateway session only while it is likely still valid. */
const GATEWAY_SESSION_REUSE_MS = 20 * 60_000;

/** Payments in these states may still be credited by a successful verify. */
const CLAIMABLE_STATUSES = ["PENDING", "FAILED", "CANCELLED"] as const;

function buildCallbackUrl(override: string, origin?: string): string {
  if (override) return override;
  const base =
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    origin ||
    "";
  return `${base.replace(/\/+$/, "")}/payment/callback`;
}

function gatewayStartUrl(trackId: string): string {
  return `${GATEWAY_BASE}/start/${encodeURIComponent(trackId)}`;
}

function asRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function safeDate(value: unknown, fallback: Date): Date {
  if (typeof value !== "string") return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date;
}

/* ------------------------------------------------------------------ */
/* Checkout payloads                                                   */
/* ------------------------------------------------------------------ */

export type SubscriptionPayload = { kind: "subscription"; planCode: string };
export type PackPayload = {
  kind: "ai-pack";
  packSlots: number;
  packPriceToman: number;
  month: string;
};
export type PaymentPayload = SubscriptionPayload | PackPayload;
/** Extra traceability stored alongside the payment payload. */
type StoredPayload = PaymentPayload & { gatewayAmount: number };

export type CheckoutResult =
  | { ok: true; status: "redirect"; redirectUrl: string }
  | { ok: true; status: "completed" }
  | { ok: false; error: string };

/**
 * Create (or reuse) a PENDING Zibal transaction and ask the gateway for a
 * track id. Shared by subscription and capacity-pack purchases so both flows
 * use exactly the same request/callback/verify machinery.
 */
async function startGatewayPurchase(input: {
  userId: string;
  idempotencyKey: string;
  amountToman: number;
  payload: PaymentPayload;
  description: string;
  origin?: string;
}): Promise<CheckoutResult> {
  if (!Number.isFinite(input.amountToman) || input.amountToman <= 0) {
    return { ok: false, error: "مبلغ پرداخت معتبر نیست." };
  }

  const cfg = await getZibalConfig();
  if (!zibalIsUsable(cfg)) {
    return {
      ok: false,
      error: "درگاه پرداخت موقتاً در دسترس نیست. لطفاً کمی بعد دوباره تلاش کنید.",
    };
  }

  const callbackUrl = buildCallbackUrl(cfg.callbackUrl, input.origin);
  if (!callbackUrl.startsWith("http")) {
    return { ok: false, error: "آدرس بازگشت پرداخت (callback) پیکربندی نشده است." };
  }

  // Idempotency: a completed purchase stays completed, and an in-flight one
  // reuses its gateway session instead of creating a second charge.
  const existing = await prisma.paymentTransaction.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
  });
  if (existing) {
    if (existing.userId !== input.userId) {
      return { ok: false, error: "درخواست پرداخت معتبر نیست." };
    }
    if (existing.status === "SUCCESS") return { ok: true, status: "completed" };
    if (existing.status === "REFUNDED" || existing.status === "PARTIALLY_REFUNDED") {
      return { ok: false, error: "این پرداخت قبلاً انجام و تسویه شده است." };
    }
    // A gateway session already exists. It may have been paid even if our
    // callback has not arrived yet, so never overwrite it with a new request.
    if (existing.authority) {
      if (
        existing.status === "PENDING" &&
        existing.createdAt.getTime() > Date.now() - GATEWAY_SESSION_REUSE_MS
      ) {
        return { ok: true, status: "redirect", redirectUrl: gatewayStartUrl(existing.authority) };
      }
      return {
        ok: false,
        error: "وضعیت پرداخت قبلی این درخواست نامشخص است. لطفاً یک بار دیگر تلاش کنید.",
      };
    }
  }

  // Pin the exact Rial amount sent to the gateway so callback verification is
  // not affected by a later admin change to the currency setting.
  const storedPayload: StoredPayload = {
    ...input.payload,
    gatewayAmount: toGatewayAmount(input.amountToman, cfg.currency),
  };

  const data = {
    userId: input.userId,
    gateway: "ZIBAL" as const,
    status: "PENDING" as const,
    amountToman: input.amountToman,
    callbackPayload: storedPayload as unknown as Prisma.InputJsonValue,
    authority: null,
    gatewayRequestId: null,
  };

  let paymentId: string;
  if (existing) {
    const updated = await prisma.paymentTransaction.update({
      where: { id: existing.id },
      data,
      select: { id: true },
    });
    paymentId = updated.id;
  } else {
    const created = await prisma.paymentTransaction.create({
      data: { ...data, idempotencyKey: input.idempotencyKey },
      select: { id: true },
    });
    paymentId = created.id;
  }

  const user = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { phone: true },
  });

  const req = await zibalRequest(cfg, {
    amountToman: input.amountToman,
    callbackUrl,
    orderId: paymentId,
    mobile: user?.phone ?? undefined,
    description: input.description,
  });

  if (!req.ok) {
    await prisma.paymentTransaction
      .update({
        where: { id: paymentId },
        data: {
          status: "FAILED",
          callbackPayload: {
            ...storedPayload,
            error: req.error,
          } as unknown as Prisma.InputJsonValue,
        },
      })
      .catch(() => null);
    await sendPaymentFailedSms(input.userId, input.amountToman, paymentId);
    return { ok: false, error: req.error };
  }

  await prisma.paymentTransaction.update({
    where: { id: paymentId },
    data: { authority: req.data.trackId, gatewayRequestId: req.data.trackId },
  });

  return { ok: true, status: "redirect", redirectUrl: req.data.startUrl };
}

/**
 * Begin a subscription purchase. The subscription is only credited after the
 * gateway callback is verified server-side.
 */
export async function startPlanCheckout(input: {
  userId: string;
  planCode: string;
  idem: string;
  origin?: string;
}): Promise<CheckoutResult> {
  const plan = await prisma.subscriptionPlan.findUnique({ where: { code: input.planCode } });
  if (!plan || !plan.isActive) return { ok: false, error: "پلن انتخابی معتبر نیست." };

  const idem = input.idem || randomToken(8);

  return startGatewayPurchase({
    userId: input.userId,
    idempotencyKey: `sub:${input.userId}:${idem}`,
    amountToman: plan.priceToman,
    payload: { kind: "subscription", planCode: plan.code },
    description: `خرید اشتراک ${plan.title}`,
    origin: input.origin,
  });
}

/**
 * Begin an add-on AI capacity-pack purchase. Credits are only written after a
 * verified Zibal callback, and are tied to the payment id so retries can never
 * grant the pack twice.
 */
export async function startPackCheckout(input: {
  userId: string;
  idem: string;
  origin?: string;
}): Promise<CheckoutResult> {
  const token = String(input.idem ?? "").trim().slice(0, 64);
  if (!token) return { ok: false, error: "درخواست نامعتبر است." };

  const { packSlots, packPriceToman } = await getCapacityPackConfig();
  if (packPriceToman <= 0) {
    return { ok: false, error: "قیمت پک ظرفیت هنوز تنظیم نشده است." };
  }

  const pref = await prisma.userPreference.findUnique({
    where: { userId: input.userId },
    select: { timeZone: true },
  });
  const month = monthBucket(pref?.timeZone ?? null);

  return startGatewayPurchase({
    userId: input.userId,
    idempotencyKey: `ai-pack:${input.userId}:${token}`,
    amountToman: packPriceToman,
    payload: { kind: "ai-pack", packSlots, packPriceToman, month },
    description: `خرید ${packSlots} ظرفیت اضافه هوش مصنوعی`,
    origin: input.origin,
  });
}

/* ------------------------------------------------------------------ */
/* Subscription activation                                             */
/* ------------------------------------------------------------------ */

type Db = Prisma.TransactionClient;

/** Shared subscription activation (extends an active plan when present). */
async function activateSubscription(
  db: Db,
  userId: string,
  plan: { id: string; durationDays: number },
): Promise<{ subscriptionId: string; renewed: boolean; expiresAt: Date }> {
  const now = new Date();
  const active = await db.userSubscription.findFirst({
    where: { userId, status: "ACTIVE" },
    orderBy: { expiresAt: "desc" },
  });
  const startFrom = active && active.expiresAt > now ? active.expiresAt : now;
  const expiresAt = new Date(startFrom.getTime() + plan.durationDays * DAY_MS);

  if (active) {
    const updated = await db.userSubscription.update({
      where: { id: active.id },
      data: {
        planId: plan.id,
        expiresAt,
        daysGranted: active.daysGranted + plan.durationDays,
      },
      select: { id: true },
    });
    return { subscriptionId: updated.id, renewed: true, expiresAt };
  }
  const created = await db.userSubscription.create({
    data: {
      userId,
      planId: plan.id,
      status: "ACTIVE",
      startsAt: now,
      expiresAt,
      daysGranted: plan.durationDays,
    },
    select: { id: true },
  });
  return { subscriptionId: created.id, renewed: false, expiresAt };
}

/* ------------------------------------------------------------------ */
/* Verify + credit                                                     */
/* ------------------------------------------------------------------ */

/** Year-month-day/business payload stored on the payment for traceability. */
export type VerifyPayload = {
  trackId?: string;
  refNumber?: string;
  cardNumber?: string;
  amount?: number;
  paidAt?: string;
  result?: number;
};

type PaymentRecord = NonNullable<
  Awaited<ReturnType<typeof prisma.paymentTransaction.findUnique>>
>;

/**
 * Verify a Zibal callback and, if valid, credit the purchase.
 * Idempotent: a payment already marked SUCCESS is never credited twice.
 */
export async function finalizeVerifiedPayment(
  paymentId: string,
  verify: VerifyPayload,
): Promise<{ ok: true; alreadyProcessed?: boolean } | { ok: false; error: string }> {
  const payment = await prisma.paymentTransaction.findUnique({ where: { id: paymentId } });
  if (!payment) return { ok: false, error: "تراکنش یافت نشد." };

  const payload = asRecord(payment.callbackPayload);
  const kind =
    payload.kind === "ai-pack"
      ? "ai-pack"
      : payload.kind === "subscription" || typeof payload.planCode === "string"
        ? "subscription"
        : null;

  if (kind === "ai-pack") return finalizePackPayment(payment, payload, verify);
  if (kind !== "subscription") return { ok: false, error: "نوع تراکنش مشخص نیست." };
  if (payment.status === "SUCCESS") return { ok: true, alreadyProcessed: true };

  const planCode = typeof payload.planCode === "string" ? payload.planCode : "";
  if (!planCode) return { ok: false, error: "اطلاعات پلن در تراکنش موجود نیست." };
  const plan = await prisma.subscriptionPlan.findUnique({ where: { code: planCode } });
  if (!plan) return { ok: false, error: "پلن تراکنش یافت نشد." };

  const now = new Date();
  const outcome = await prisma.$transaction(async (tx) => {
    // Atomically claim the payment so two concurrent callbacks cannot extend
    // the subscription twice.
    const claimed = await tx.paymentTransaction.updateMany({
      where: { id: payment.id, status: { in: [...CLAIMABLE_STATUSES] } },
      data: {
        status: "SUCCESS",
        referenceId: verify.refNumber ?? payment.referenceId ?? null,
        authority: verify.trackId ?? payment.authority,
        callbackPayload: {
          ...payload,
          verify: verify as unknown,
        } as Prisma.InputJsonValue,
        verifiedAt: now,
        paidAt: safeDate(verify.paidAt, now),
      },
    });
    if (claimed.count === 0) return null;

    const subscription = await activateSubscription(tx, payment.userId, plan);
    await tx.paymentTransaction.update({
      where: { id: payment.id },
      data: { subscriptionId: subscription.subscriptionId },
    });
    return subscription;
  });

  if (!outcome) return { ok: true, alreadyProcessed: true };

  await afterSuccessfulSubscriptionPayment({
    paymentId: payment.id,
    userId: payment.userId,
    plan,
    renewed: outcome.renewed,
  });
  return { ok: true };
}

/** Credit a verified capacity-pack purchase exactly once. */
async function finalizePackPayment(
  payment: PaymentRecord,
  payload: Record<string, unknown>,
  verify: VerifyPayload,
): Promise<{ ok: true; alreadyProcessed?: boolean } | { ok: false; error: string }> {
  if (payment.status === "REFUNDED" || payment.status === "PARTIALLY_REFUNDED") {
    return { ok: false, error: "این تراکنش بازگشت وجه شده است." };
  }

  const rawSlots = Number(payload.packSlots);
  const packSlots = Number.isFinite(rawSlots)
    ? Math.max(1, Math.min(10, Math.floor(rawSlots)))
    : 0;
  if (packSlots < 1) return { ok: false, error: "تعداد ظرفیت تراکنش معتبر نیست." };

  const month =
    typeof payload.month === "string" && /^\d{4}-\d{2}$/.test(payload.month)
      ? payload.month
      : monthBucket(null);

  const user = await prisma.user.findUnique({
    where: { id: payment.userId },
    select: { phone: true, name: true },
  });
  const phone = user?.phone ?? "";
  const now = new Date();

  const alreadyProcessed = payment.status === "SUCCESS";

  await prisma.$transaction(async (tx) => {
    // Upserts make crediting idempotent, so a crash between the payment update
    // and the credit write is repaired on the next callback.
    for (let slot = 1; slot <= packSlots; slot += 1) {
      const dedupeKey = `pack:${payment.userId}:${month}:${payment.id}:${slot}`;
      await tx.aiProgramUsage.upsert({
        where: { dedupeKey },
        create: {
          userId: payment.userId,
          phone,
          month,
          kind: PACK_KIND,
          slot,
          model: null,
          dedupeKey,
        },
        update: {},
      });
    }

    await tx.paymentTransaction.updateMany({
      where: { id: payment.id, status: { in: [...CLAIMABLE_STATUSES] } },
      data: {
        status: "SUCCESS",
        referenceId: verify.refNumber ?? payment.referenceId ?? null,
        authority: verify.trackId ?? payment.authority,
        callbackPayload: {
          ...payload,
          verify: verify as unknown,
        } as Prisma.InputJsonValue,
        verifiedAt: now,
        paidAt: safeDate(verify.paidAt, now),
      },
    });
  });

  if (!alreadyProcessed) {
    await sendPackSuccessSms(payment.id, payment.userId, payment.amountToman);
  }
  return { ok: true, alreadyProcessed: alreadyProcessed || undefined };
}

/** Affiliate attribution + success SMS (safe to call once per payment). */
async function afterSuccessfulSubscriptionPayment(input: {
  paymentId: string;
  userId: string;
  plan: { id: string; title: string; priceToman: number };
  renewed: boolean;
}): Promise<void> {
  try {
    await recordAffiliateSaleForPayment({
      paymentId: input.paymentId,
      buyerUserId: input.userId,
      planId: input.plan.id,
      grossToman: input.plan.priceToman,
    });
  } catch (error) {
    console.error("recordAffiliateSaleForPayment failed", error);
  }

  const user = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { name: true, phone: true },
  });
  if (!user?.phone) return;
  const name = user.name?.trim() || "کاربر";
  const amountLabel = input.plan.priceToman.toLocaleString("fa-IR");

  await Promise.all([
    sendEventSms({
      eventKey: "payment.success",
      phone: user.phone,
      userId: input.userId,
      variables: { name, amount: amountLabel },
      dedupeKey: `payment.success:${input.paymentId}`,
    }),
    sendEventSms({
      eventKey: input.renewed ? "subscription.renewed" : "subscription.activated",
      phone: user.phone,
      userId: input.userId,
      variables: { name, plan: input.plan.title },
      dedupeKey: `subscription.activated:${input.paymentId}`,
    }),
  ]);
}

async function sendPackSuccessSms(
  paymentId: string,
  userId: string,
  amountToman: number,
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, phone: true },
  });
  if (!user?.phone) return;
  await sendEventSms({
    eventKey: "payment.success",
    phone: user.phone,
    userId,
    variables: {
      name: user.name?.trim() || "کاربر",
      amount: amountToman.toLocaleString("fa-IR"),
    },
    dedupeKey: `payment.success:${paymentId}`,
  });
}

export async function markPaymentFailed(paymentId: string, reason: string): Promise<void> {
  const payment = await prisma.paymentTransaction.findUnique({ where: { id: paymentId } });
  if (!payment) return;
  if (
    payment.status === "SUCCESS" ||
    payment.status === "REFUNDED" ||
    payment.status === "PARTIALLY_REFUNDED"
  ) {
    return;
  }

  await prisma.paymentTransaction.update({
    where: { id: paymentId },
    data: {
      status: "FAILED",
      callbackPayload: {
        ...asRecord(payment.callbackPayload),
        error: reason,
      } as Prisma.InputJsonValue,
    },
  });
  await sendPaymentFailedSms(payment.userId, payment.amountToman, paymentId);
}

/** Mark a user-cancelled gateway session without sending a failure SMS. */
export async function markPaymentCancelled(paymentId: string, reason: string): Promise<void> {
  const payment = await prisma.paymentTransaction.findUnique({ where: { id: paymentId } });
  if (!payment || payment.status !== "PENDING") return;

  await prisma.paymentTransaction.update({
    where: { id: paymentId },
    data: {
      status: "CANCELLED",
      callbackPayload: {
        ...asRecord(payment.callbackPayload),
        error: reason,
      } as Prisma.InputJsonValue,
    },
  });
}

async function sendPaymentFailedSms(userId: string, amount: number, paymentId: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, phone: true } });
  if (!user?.phone) return;
  await sendEventSms({
    eventKey: "payment.failed",
    phone: user.phone,
    userId,
    variables: { name: user.name?.trim() || "کاربر", amount: amount.toLocaleString("fa-IR") },
    dedupeKey: `payment.failed:${paymentId}`,
  });
}

/** Verify a Zibal callback using the stored config. */
export async function verifyZibalPayment(trackId: string) {
  const cfg = await getZibalConfig();
  return zibalVerify(cfg, trackId);
}
