"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getSessionUserId } from "@/lib/auth";
import { startPackCheckout } from "@/lib/payments";

export type PurchasePackState = { ok: boolean; error?: string };

/** Derive the public origin from the incoming request (proxy-friendly). */
async function requestOrigin(): Promise<string> {
  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? "https";
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  return host ? `${proto}://${host}` : "";
}

/**
 * Buy an add-on AI generation "capacity pack" (extra slots for the current
 * month) through the Zibal gateway. Pack credits are only written by the
 * verified payment callback — never from this action.
 *
 * The client passes a stable token per purchase attempt; it becomes part of the
 * payment idempotency key so double-clicks / retries reuse the same gateway
 * session instead of creating a second charge.
 */
export async function purchaseCapacityPack(idem: string): Promise<PurchasePackState> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, error: "برای خرید ابتدا وارد حساب خود شوید." };

  const token = String(idem ?? "").trim().slice(0, 64);
  if (!token) return { ok: false, error: "درخواست نامعتبر است." };

  try {
    const result = await startPackCheckout({
      userId,
      idem: token,
      origin: await requestOrigin(),
    });

    if (!result.ok) return { ok: false, error: result.error };

    if (result.status === "redirect") {
      // Throws a framework redirect — the browser goes to the hosted gateway.
      redirect(result.redirectUrl);
    }

    // Already paid on a previous attempt; the client can simply refresh.
    return { ok: true };
  } catch (error) {
    // `redirect()` throws a special error that must be re-thrown untouched.
    if (typeof error === "object" && error !== null && "digest" in error) {
      throw error;
    }
    console.error("purchaseCapacityPack failed", error);
    return { ok: false, error: "خرید پک ظرفیت ناموفق بود. لطفاً دوباره تلاش کنید." };
  }
}
