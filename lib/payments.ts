import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { recordAffiliateSaleForPayment } from "@/lib/affiliate";
import { getZibalConfig, zibalIsUsable } from "@/lib/payment-config";
import { zibalRequest, zibalVerify } from "@/lib/zibal";
import { sendEventSms } from "@/lib/sms-events";
import { randomToken } from "@/lib/security";

const DAY_MS = 86_400_000;

function buildCallbackUrl(override: string, origin?: string): string {
  if (override) return override;
  const base =
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    origin ||
    "";
  return `${base.replace(/\/+$/, "")}/payment/callback`;
}

export type StartCheckoutResult =
  | { ok: true; mode: "gateway"; redirectUrl: string }
  | { ok: true; mode: "manual" }
  | { ok: false; error: string };

/**
 * Begin a subscription purchase. Chooses the Zibal gateway when it is enabled &
 * usable, otherwise falls back to the current manual/mock success flow so the
 * rest of the app keeps working before real keys are entered.
 */
export async function startPlanCheckout(input: {
  userId: string;
  planCode: string;
  idem: string;
  origin?: string;
}): Promise<StartCheckoutResult> {
  const plan = await prisma.subscriptionPlan.findUnique({ where: { code: input.planCode } });
  if (!plan || !plan.isActive) return { ok: false, error: "پلن انتخابی معتبر نیست." };

  const idem = input.idem || randomToken(8);

  // Idempotency — return a still-pending gateway redirect or a done purchase.
  const existing = await prisma.paymentTransaction.findUnique({ where: { idempotencyKey: idem } });
  if (existing) {
    if (existing.status === "SUCCESS") return { ok: true, mode: "manual" };
    if (existing.status === "PENDING" && existing.authority) {
      const cfg = await getZibalConfig();
      if (zibalIsUsable(cfg)) {
        return {
          ok: true,
          mode: "gateway",
          redirectUrl: `https://gateway.zibal.ir/start/${encodeURIComponent(existing.authority)}`,
        };
      }
    }
    // Otherwise fall through to a fresh attempt.
  }

  const user = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { name: true, phone: true },
  });

  const cfg = await getZibalConfig();

  if (zibalIsUsable(cfg)) {
    const callbackUrl = buildCallbackUrl(cfg.callbackUrl, input.origin);
    if (!callbackUrl.startsWith("http")) {
      return { ok: false, error: "آدرس بازگشت پرداخت (callback) پیکربندی نشده است." };
    }

    const payment = await prisma.paymentTransaction.create({
      data: {
        userId: input.userId,
        gateway: "ZIBAL",
        status: "PENDING",
        amountToman: plan.priceToman,
        idempotencyKey: idem,
        callbackPayload: { planCode: plan.code } as Prisma.InputJsonValue,
      },
    });

    const req = await zibalRequest(cfg, {
      amountToman: plan.priceToman,
      callbackUrl,
      orderId: payment.id,
      mobile: user?.phone ?? undefined,
      description: `خرید اشتراک ${plan.title}`,
    });
    if (!req.ok) {
      await prisma.paymentTransaction.update({
        where: { id: payment.id },
        data: {
          status: "FAILED",
          callbackPayload: { planCode: plan.code, error: req.error } as Prisma.InputJsonValue,
        },
      });
      await sendPaymentFailedSms(input.userId, plan.priceToman, payment.id);
      return { ok: false, error: req.error };
    }

    await prisma.paymentTransaction.update({
      where: { id: payment.id },
      data: { authority: req.data.trackId, gatewayRequestId: req.data.trackId },
    });

    return { ok: true, mode: "gateway", redirectUrl: req.data.startUrl };
  }

  // Manual / mock success path (gateway disabled or not configured).
  await finalizeManualSuccess(input.userId, plan, idem);
  return { ok: true, mode: "manual" };
}

/** Shared subscription activation (extends an active plan when present). */
async function activateSubscription(
  userId: string,
  plan: { id: string; durationDays: number },
): Promise<{ subscriptionId: string; renewed: boolean; expiresAt: Date }> {
  const now = new Date();
  const active = await prisma.userSubscription.findFirst({
    where: { userId, status: "ACTIVE" },
    orderBy: { expiresAt: "desc" },
  });
  const startFrom = active && active.expiresAt > now ? active.expiresAt : now;
  const expiresAt = new Date(startFrom.getTime() + plan.durationDays * DAY_MS);

  if (active) {
    const updated = await prisma.userSubscription.update({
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
  const created = await prisma.userSubscription.create({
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

async function finalizeManualSuccess(
  userId: string,
  plan: { id: string; code: string; title: string; durationDays: number; priceToman: number },
  idem: string,
): Promise<void> {
  const now = new Date();
  const { subscriptionId, renewed } = await activateSubscription(userId, plan);

  const payment = await prisma.paymentTransaction.create({
    data: {
      userId,
      subscriptionId,
      gateway: "MANUAL",
      status: "SUCCESS",
      amountToman: plan.priceToman,
      idempotencyKey: idem,
      referenceId: `MANUAL-${now.getTime().toString(36).toUpperCase()}`,
      verifiedAt: now,
      paidAt: now,
    },
  });

  await afterSuccessfulPayment({
    paymentId: payment.id,
    userId,
    plan,
    renewed,
  });
}

/** Year-month-day/business payload stored on the payment for traceability. */
export type VerifyPayload = {
  trackId?: string;
  refNumber?: string;
  cardNumber?: string;
  amount?: number;
  paidAt?: string;
  result?: number;
};

/**
 * Verify a Zibal callback and, if valid, credit the subscription + commissions.
 * Idempotent: a payment already marked SUCCESS returns ok without re-crediting.
 */
export async function finalizeVerifiedPayment(
  paymentId: string,
  verify: VerifyPayload,
): Promise<{ ok: true; alreadyProcessed?: boolean } | { ok: false; error: string }> {
  const payment = await prisma.paymentTransaction.findUnique({ where: { id: paymentId } });
  if (!payment) return { ok: false, error: "تراکنش یافت نشد." };
  if (payment.status === "SUCCESS") return { ok: true, alreadyProcessed: true };

  const payload = (payment.callbackPayload ?? {}) as { planCode?: string };
  const planCode = payload.planCode;
  if (!planCode) return { ok: false, error: "اطلاعات پلن در تراکنش موجود نیست." };
  const plan = await prisma.subscriptionPlan.findUnique({ where: { code: planCode } });
  if (!plan) return { ok: false, error: "پلن تراکنش یافت نشد." };

  const now = new Date();
  const { subscriptionId, renewed } = await activateSubscription(payment.userId, plan);

  await prisma.paymentTransaction.update({
    where: { id: payment.id },
    data: {
      status: "SUCCESS",
      subscriptionId,
      referenceId: verify.refNumber ?? payment.referenceId ?? null,
      authority: verify.trackId ?? payment.authority,
      callbackPayload: {
        ...payload,
        verify: verify as unknown,
      } as Prisma.InputJsonValue,
      verifiedAt: now,
      paidAt: verify.paidAt ? new Date(verify.paidAt) : now,
    },
  });

  await afterSuccessfulPayment({ paymentId: payment.id, userId: payment.userId, plan, renewed });
  return { ok: true };
}

/** Affiliate attribution + success SMS (safe to call once per payment). */
async function afterSuccessfulPayment(input: {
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

export async function markPaymentFailed(paymentId: string, reason: string): Promise<void> {
  const payment = await prisma.paymentTransaction.update({
    where: { id: paymentId },
    data: { status: "FAILED", callbackPayload: { error: reason } as Prisma.InputJsonValue },
  }).catch(() => null);
  if (!payment) return;
  await sendPaymentFailedSms(payment.userId, payment.amountToman, paymentId);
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
