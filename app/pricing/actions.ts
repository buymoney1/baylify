"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSessionUserId } from "@/lib/auth";
import { recordAffiliateSaleForPayment } from "@/lib/affiliate";
import { randomToken } from "@/lib/security";

export type PurchaseState = { ok: boolean; error?: string } | null;

const DAY_MS = 86_400_000;

/**
 * Complete a subscription purchase. In production this must run only after the
 * payment gateway callback has been verified server-side. Until a gateway is
 * wired, this records a MANUAL gateway payment marked SUCCESS so the rest of
 * the affiliate + subscription flow is fully exercisable end-to-end.
 */
export async function purchasePlan(
  _prev: PurchaseState,
  formData: FormData,
): Promise<PurchaseState> {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");

  const planCode = String(formData.get("planCode") ?? "").trim();
  const idem = String(formData.get("idem") ?? "").trim() || randomToken(8);

  const plan = await prisma.subscriptionPlan.findUnique({ where: { code: planCode } });
  if (!plan || !plan.isActive) {
    return { ok: false, error: "پلن انتخابی معتبر نیست." };
  }

  try {
    // Idempotency: never double-charge / double-credit on repeated submits.
    const existing = await prisma.paymentTransaction.findUnique({
      where: { idempotencyKey: idem },
      select: { id: true },
    });
    if (existing) {
      revalidatePath("/pricing");
      return { ok: true };
    }

    const now = new Date();
    const active = await prisma.userSubscription.findFirst({
      where: { userId, status: "ACTIVE" },
      orderBy: { expiresAt: "desc" },
    });
    const startFrom = active && active.expiresAt > now ? active.expiresAt : now;
    const expiresAt = new Date(startFrom.getTime() + plan.durationDays * DAY_MS);

    let subscriptionId: string;
    if (active) {
      const updated = await prisma.userSubscription.update({
        where: { id: active.id },
        data: { planId: plan.id, expiresAt, daysGranted: active.daysGranted + plan.durationDays },
      });
      subscriptionId = updated.id;
    } else {
      const created = await prisma.userSubscription.create({
        data: {
          userId,
          planId: plan.id,
          status: "ACTIVE",
          startsAt: now,
          expiresAt,
          daysGranted: plan.durationDays,
        },
      });
      subscriptionId = created.id;
    }

    const payment = await prisma.paymentTransaction.create({
      data: {
        userId,
        subscriptionId,
        gateway: "MANUAL",
        status: "SUCCESS",
        amountToman: plan.priceToman,
        idempotencyKey: idem,
        referenceId: `MANUAL-${Date.now().toString(36).toUpperCase()}`,
        verifiedAt: now,
        paidAt: now,
      },
    });

    // Attribute the sale + create the partner commission (idempotent per payment).
    await recordAffiliateSaleForPayment({
      paymentId: payment.id,
      buyerUserId: userId,
      planId: plan.id,
      grossToman: plan.priceToman,
    });

    revalidatePath("/pricing");
    revalidatePath("/profile");
    revalidatePath("/partner");
    return { ok: true };
  } catch (error) {
    console.error("purchasePlan failed", error);
    return { ok: false, error: "ثبت پرداخت ناموفق بود. لطفاً دوباره تلاش کنید." };
  }
}
