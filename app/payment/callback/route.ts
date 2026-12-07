import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  finalizeVerifiedPayment,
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
function safeRedirect(request: NextRequest, path: string): NextResponse {
  return NextResponse.redirect(new URL(path, request.nextUrl.origin));
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = request.nextUrl;
  const trackId = (searchParams.get("trackId") ?? "").trim();
  const orderId = (searchParams.get("orderId") ?? "").trim();

  if (!trackId) {
    return safeRedirect(request, "/pricing?error=missing_track");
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
    return safeRedirect(request, "/pricing?error=not_found");
  }

  // Already finalized — just bounce the user to the success page.
  if (payment.status === "SUCCESS") {
    return safeRedirect(request, "/onboarding/result?payment=success");
  }

  const verify = await verifyZibalPayment(trackId);
  if (!verify.ok) {
    await markPaymentFailed(payment.id, verify.error);
    return safeRedirect(
      request,
      `/pricing?error=verify_failed&message=${encodeURIComponent(verify.error)}`,
    );
  }

  // Amount tamper check (verify.amount is Rial).
  if (typeof verify.data.amount === "number") {
    const cfg = await getZibalConfig();
    const expected = toGatewayAmount(payment.amountToman, cfg.currency);
    if (expected !== verify.data.amount) {
      await markPaymentFailed(payment.id, "مبلغ تراکنش با مبلغ سفارش مطابقت ندارد.");
      return safeRedirect(request, "/pricing?error=amount_mismatch");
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
    return safeRedirect(
      request,
      `/pricing?error=finalize_failed&message=${encodeURIComponent(finalize.error)}`,
    );
  }

  return safeRedirect(request, "/onboarding/result?payment=success");
}
