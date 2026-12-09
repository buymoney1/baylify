import type { Prisma } from "@prisma/client";
import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  finalizeVerifiedPayment,
  markPaymentCancelled,
  markPaymentFailed,
  verifyZibalPayment,
  type VerifyPayload,
} from "@/lib/payments";
import { getZibalConfig } from "@/lib/payment-config";
import { toGatewayAmount } from "@/lib/zibal";

/**
 * Zibal return/callback endpoint.
 *
 * Zibal redirects the browser here with query params such as
 * `trackId`, `success`, `status`, `orderId`. We NEVER trust `success`/`status`
 * from the client — the only source of truth is the server-side `verify` call.
 *
 * Amount from `verify` is in Rial; our stored amount is in Toman, so we compare
 * against `toGatewayAmount(...)` to guard against tampering.
 */

type PaymentKind = "subscription" | "ai-pack";

function readKind(payload: Prisma.JsonValue | null): PaymentKind {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const record = payload as Record<string, unknown>;
    if (record.kind === "ai-pack") return "ai-pack";
    if (record.kind === "subscription" || typeof record.planCode === "string") {
      return "subscription";
    }
  }
  return "subscription";
}

function resultUrl(
  request: NextRequest,
  params: { status: "success" | "failed" | "cancelled"; kind: PaymentKind; message?: string; ref?: string },
): NextResponse {
  const url = new URL("/payment/result", request.nextUrl.origin);
  url.searchParams.set("status", params.status);
  url.searchParams.set("kind", params.kind);
  if (params.message) url.searchParams.set("message", params.message);
  if (params.ref) url.searchParams.set("ref", params.ref);
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = request.nextUrl;
  const trackId = (searchParams.get("trackId") ?? "").trim();
  const orderId = (searchParams.get("orderId") ?? "").trim();
  const successParam = searchParams.get("success");

  if (!trackId) {
    return resultUrl(request, {
      status: "failed",
      kind: "subscription",
      message: "شناسه تراکنش در بازگشت از درگاه موجود نیست.",
    });
  }

  // Locate our payment: prefer the orderId we sent, then fall back to the
  // stored gateway track id.
  const payment = orderId
    ? await prisma.paymentTransaction.findUnique({ where: { id: orderId } })
    : await prisma.paymentTransaction.findFirst({
        where: { OR: [{ gatewayRequestId: trackId }, { authority: trackId }] },
        orderBy: { createdAt: "desc" },
      });

  if (!payment) {
    return resultUrl(request, {
      status: "failed",
      kind: "subscription",
      message: "تراکنش پرداخت در سیستم یافت نشد.",
    });
  }

  const kind = readKind(payment.callbackPayload);

  // The orderId in the callback must belong to the same gateway session, so a
  // valid track id cannot be replayed against a different pending payment.
  const storedTrack = payment.gatewayRequestId || payment.authority;
  if (storedTrack && storedTrack !== trackId) {
    await markPaymentFailed(payment.id, "شناسه تراکنش با سفارش مطابقت ندارد.");
    return resultUrl(request, {
      status: "failed",
      kind,
      message: "شناسه تراکنش با سفارش مطابقت ندارد.",
    });
  }

  // Already finalized — just bounce the user to the success page. Capacity
  // packs still go through finalize (idempotently) to repair a rare partial
  // write where the payment was saved but the credit rows were not.
  if (payment.status === "SUCCESS" && kind !== "ai-pack") {
    return resultUrl(request, {
      status: "success",
      kind,
      ref: payment.referenceId ?? undefined,
    });
  }

  const verify = await verifyZibalPayment(trackId);
  if (!verify.ok) {
    // `success=0` on a failed verify means the user cancelled/abandoned the
    // gateway page; anything else is a genuine verification failure.
    if (successParam === "0") {
      await markPaymentCancelled(payment.id, verify.error);
      return resultUrl(request, { status: "cancelled", kind });
    }
    await markPaymentFailed(payment.id, verify.error);
    return resultUrl(request, { status: "failed", kind, message: verify.error });
  }

  // Amount tamper check (verify.amount is Rial). Prefer the amount pinned at
  // checkout so a later currency-setting change cannot break old payments.
  if (typeof verify.data.amount === "number") {
    const payloadRecord =
      payment.callbackPayload && typeof payment.callbackPayload === "object" && !Array.isArray(payment.callbackPayload)
        ? (payment.callbackPayload as Record<string, unknown>)
        : {};
    const pinned =
      typeof payloadRecord.gatewayAmount === "number" ? payloadRecord.gatewayAmount : null;
    const expected =
      pinned !== null
        ? pinned
        : toGatewayAmount(payment.amountToman, (await getZibalConfig()).currency);
    if (expected !== verify.data.amount) {
      await markPaymentFailed(payment.id, "مبلغ تراکنش با مبلغ سفارش مطابقت ندارد.");
      return resultUrl(request, {
        status: "failed",
        kind,
        message: "مبلغ تراکنش با مبلغ سفارش مطابقت ندارد.",
      });
    }
  }

  const payload: VerifyPayload = {
    trackId,
    refNumber: verify.data.refNumber,
    cardNumber: verify.data.cardNumber,
    amount: verify.data.amount,
    paidAt: verify.data.paidAt,
    result: verify.data.result,
  };

  const finalize = await finalizeVerifiedPayment(payment.id, payload);
  if (!finalize.ok) {
    return resultUrl(request, { status: "failed", kind, message: finalize.error });
  }

  return resultUrl(request, {
    status: "success",
    kind,
    ref: verify.data.refNumber,
  });
}
