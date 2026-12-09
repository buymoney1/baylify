"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getSessionUserId } from "@/lib/auth";
import { startPlanCheckout } from "@/lib/payments";
import { randomToken } from "@/lib/security";

export type PurchaseState = { ok: boolean; error?: string } | null;

/** Derive the public origin from the incoming request (proxy-friendly). */
async function requestOrigin(): Promise<string> {
  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? "https";
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  return host ? `${proto}://${host}` : "";
}

/**
 * Begin a subscription purchase. When the Zibal gateway is enabled and usable
 * we create a PENDING payment and redirect the user to the gateway; otherwise
 * the current manual/mock success flow runs so the rest of the app stays
 * exercisable before real keys are entered.
 *
 * The subscription is only credited after the payment is verified (gateway
 * callback) or immediately in the manual path.
 */
export async function purchasePlan(
  _prev: PurchaseState,
  formData: FormData,
): Promise<PurchaseState> {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");

  const planCode = String(formData.get("planCode") ?? "").trim();
  const idem = String(formData.get("idem") ?? "").trim() || randomToken(8);

  try {
    const result = await startPlanCheckout({
      userId,
      planCode,
      idem,
      origin: await requestOrigin(),
    });

    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    if (result.status === "redirect") {
      // Server-side redirect to the hosted gateway page (throws by design).
      redirect(result.redirectUrl);
    }

    revalidatePath("/pricing");
    revalidatePath("/profile");
    revalidatePath("/partner");
    return { ok: true };
  } catch (error) {
    // `redirect()` throws a special error that must be re-thrown untouched.
    if (typeof error === "object" && error !== null && "digest" in error) {
      throw error;
    }
    console.error("purchasePlan failed", error);
    return { ok: false, error: "ثبت پرداخت ناموفق بود. لطفاً دوباره تلاش کنید." };
  }
}
