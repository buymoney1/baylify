"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSessionUserId } from "@/lib/auth";
import { getCapacityPackConfig } from "@/lib/ai-config";
import { monthBucket, PACK_KIND } from "@/lib/ai-program";

export type PurchasePackState = { ok: boolean; error?: string };

/**
 * Buy a small add-on AI generation "capacity pack" (extra slots for the current
 * month) without a base subscription.
 *
 * Idempotency: the client passes a stable token per purchase attempt. Pack
 * credit rows are upserted on a unique dedupeKey and the payment row carries a
 * unique `idempotencyKey`, so double-clicks / retries can never double-credit
 * or double-charge. Credits are written before the payment row so a retry after
 * a partial write still converges.
 */
export async function purchaseCapacityPack(idem: string): Promise<PurchasePackState> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, error: "برای خرید ابتدا وارد حساب خود شوید." };

  const token = String(idem ?? "").trim().slice(0, 64);
  if (!token) return { ok: false, error: "درخواست نامعتبر است." };

  try {
    const { packSlots, packPriceToman } = await getCapacityPackConfig();

    const [user, pref] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { phone: true } }),
      prisma.userPreference.findUnique({ where: { userId }, select: { timeZone: true } }),
    ]);
    const month = monthBucket(pref?.timeZone ?? null);
    const phone = user?.phone ?? "";
    const idempotencyKey = `ai-pack:${userId}:${token}`;

    // Already completed this exact attempt → idempotent success (credits exist).
    const existingPayment = await prisma.paymentTransaction.findUnique({
      where: { idempotencyKey },
      select: { id: true },
    });
    if (existingPayment) {
      revalidatePath("/program");
      revalidatePath("/profile");
      return { ok: true };
    }

    // Credit pack slots first (idempotent per attempt+slot).
    for (let i = 1; i <= packSlots; i += 1) {
      const dedupeKey = `pack:${userId}:${month}:${token}:${i}`;
      try {
        await prisma.aiProgramUsage.upsert({
          where: { dedupeKey },
          create: { userId, phone, month, kind: PACK_KIND, slot: i, model: null, dedupeKey },
          update: {},
        });
      } catch {
        // Concurrent duplicate on the same slot — the row already exists.
      }
    }

    // Record the (mock/manual) successful payment for auditability.
    const now = new Date();
    try {
      await prisma.paymentTransaction.create({
        data: {
          userId,
          gateway: "MANUAL",
          status: "SUCCESS",
          amountToman: packPriceToman,
          idempotencyKey,
          referenceId: `AIPACK-${now.getTime().toString(36).toUpperCase()}`,
          verifiedAt: now,
          paidAt: now,
        },
      });
    } catch {
      // Duplicate idempotencyKey from a concurrent retry — ignore.
    }

    revalidatePath("/program");
    revalidatePath("/profile");
    return { ok: true };
  } catch (error) {
    console.error("purchaseCapacityPack failed", error);
    return { ok: false, error: "خرید پک ظرفیت ناموفق بود. لطفاً دوباره تلاش کنید." };
  }
}
