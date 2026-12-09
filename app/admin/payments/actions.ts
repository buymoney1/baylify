"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { requireAdmin } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import {
  saveZibalConfig,
  getZibalConfig,
  zibalIsUsable,
  type ZibalMode,
  type CurrencyUnit,
} from "@/lib/payment-config";
import { zibalRequest } from "@/lib/zibal";

/** Persist the admin-editable Zibal gateway settings. */
export async function saveZibalSettings(formData: FormData): Promise<void> {
  await requireAdmin();

  const enabled = formData.get("enabled") != null;
  const modeRaw = String(formData.get("mode") ?? "test");
  const mode: ZibalMode = modeRaw === "real" ? "real" : "test";
  const currencyRaw = String(formData.get("currency") ?? "toman");
  const currency: CurrencyUnit = currencyRaw === "rial" ? "rial" : "toman";
  const merchant = String(formData.get("merchant") ?? "").trim();
  const clearMerchant = formData.get("clearMerchant") != null;
  const callbackUrl = String(formData.get("callbackUrl") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();

  await saveZibalConfig({
    enabled,
    mode,
    merchant: merchant || undefined,
    clearMerchant,
    callbackUrl,
    currency,
    description,
  });

  revalidatePath("/admin/payments");
  redirect("/admin/payments?saved=1");
}

export type TestResult = { ok: boolean; message: string } | null;

/**
 * Test the Zibal connection by issuing a tiny `request` call. This validates
 * that the merchant id + endpoint work. It does not charge any user; in real
 * mode a pending gateway session is created that naturally expires.
 */
export async function testZibalConnection(): Promise<TestResult> {
  await requireAdmin();
  const cfg = await getZibalConfig();
  if (!zibalIsUsable(cfg)) {
    return {
      ok: false,
      message: cfg.enabled
        ? "حالت واقعی فعال است اما کد پذیرنده (merchant) تنظیم نشده است."
        : "درگاه غیرفعال است. ابتدا آن را فعال کنید.",
    };
  }

  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? "https";
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const origin = host ? `${proto}://${host}` : "";

  const callbackUrl =
    cfg.callbackUrl ||
    (process.env.APP_URL ? `${process.env.APP_URL.replace(/\/+$/, "")}/payment/callback` : "") ||
    (origin ? `${origin.replace(/\/+$/, "")}/payment/callback` : "") ||
    "https://varzam.ir/payment/callback";

  const res = await zibalRequest(cfg, {
    amountToman: 1000,
    callbackUrl,
    orderId: `test-${Date.now().toString(36)}`,
    description: "تست اتصال درگاه",
  });

  if (res.ok) {
    return { ok: true, message: `اتصال به زیبال موفق بود. شناسه تست: ${res.data.trackId}` };
  }
  return { ok: false, message: res.error };
}

export type RefundResult = { ok: boolean; message: string } | null;

/**
 * Record a refund for a payment. Zibal does not expose a public refund API, so
 * this records the refund (amount, reason, reference) for accounting/audit and
 * flips the transaction status. The actual bank reversal must be done from the
 * Zibal merchant dashboard by the operator.
 */
export async function refundPayment(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);
  const reference = String(formData.get("reference") ?? "").trim().slice(0, 120);
  const amountRaw = String(formData.get("amount") ?? "").replace(/[,\s]/g, "");

  const payment = await prisma.paymentTransaction.findUnique({ where: { id } });
  if (!payment || payment.status !== "SUCCESS") {
    redirect("/admin/payments?refund=invalid");
  }

  let amount = payment.amountToman;
  if (amountRaw) {
    const n = Math.floor(Number(amountRaw));
    if (Number.isFinite(n) && n > 0) amount = Math.min(n, payment.amountToman);
  }

  const full = amount >= payment.amountToman;
  await prisma.paymentTransaction.update({
    where: { id },
    data: {
      status: full ? "REFUNDED" : "PARTIALLY_REFUNDED",
      refundedAt: new Date(),
      refundAmountToman: amount,
      refundReason: reason || undefined,
      refundReferenceId: reference || undefined,
    },
  });

  revalidatePath("/admin/payments");
  redirect("/admin/payments?refund=done");
}
