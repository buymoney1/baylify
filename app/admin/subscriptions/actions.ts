"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/affiliate";
import { toEnglishDigits } from "@/lib/format";
import { saveAiConfigOverride } from "@/lib/ai-config";

/** Normalize an admin-entered plan code into a stable, URL-safe slug. */
function normalizeCode(raw: string): string {
  return toEnglishDigits(raw)
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

function toInt(raw: FormDataEntryValue | null, opts: { min: number; max: number }): number | null {
  const cleaned = toEnglishDigits(String(raw ?? ""))
    .replace(/[,\s]/g, "")
    .trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  const int = Math.round(n);
  if (int < opts.min || int > opts.max) return null;
  return int;
}

function parseFeatures(raw: FormDataEntryValue | null): string[] {
  const items = String(raw ?? "")
    .split(/\r?\n|,/)
    .map((item) => item.trim())
    .filter(Boolean);
  return Array.from(new Set(items))
    .slice(0, 20)
    .map((item) => item.slice(0, 120));
}

function planRedirect(params: string): never {
  redirect(`/admin/subscriptions?${params}`);
}

function refreshPlanSurfaces(): void {
  revalidatePath("/admin/subscriptions");
  revalidatePath("/pricing");
  revalidatePath("/profile");
  revalidatePath("/admin/partners/commission-rules");
}

function readPlanForm(formData: FormData):
  | {
      title: string;
      durationDays: number;
      priceToman: number;
      sortOrder: number;
      features: string[];
      isActive: boolean;
    }
  | { error: string } {
  const title = String(formData.get("title") ?? "").trim().slice(0, 80);
  if (title.length < 2) return { error: "title" };

  const durationDays = toInt(formData.get("durationDays"), { min: 1, max: 3650 });
  if (durationDays === null) return { error: "duration" };

  const priceToman = toInt(formData.get("priceToman"), { min: 1, max: 1_000_000_000 });
  if (priceToman === null) return { error: "price" };

  const sortOrder = toInt(formData.get("sortOrder"), { min: 0, max: 100_000 }) ?? 0;

  return {
    title,
    durationDays,
    priceToman,
    sortOrder,
    features: parseFeatures(formData.get("features")),
    isActive: formData.get("isActive") != null,
  };
}

/** Create a subscription plan shown on /pricing once active. */
export async function createPlan(formData: FormData): Promise<void> {
  const ctx = await requireAdmin();

  const code = normalizeCode(String(formData.get("code") ?? ""));
  if (code.length < 2) planRedirect("error=code");

  const parsed = readPlanForm(formData);
  if ("error" in parsed) planRedirect(`error=${parsed.error}`);

  const existing = await prisma.subscriptionPlan.findUnique({
    where: { code },
    select: { id: true },
  });
  if (existing) planRedirect("error=duplicate_code");

  const plan = await prisma.subscriptionPlan.create({
    data: { code, ...parsed },
    select: { id: true, title: true, code: true },
  });

  await audit({
    actorUserId: ctx.userId,
    action: "CREATE",
    entityType: "SubscriptionPlan",
    entityId: plan.id,
    description: `Plan ${plan.code} — ${plan.title}`,
  });
  refreshPlanSurfaces();
  planRedirect("ok=created");
}

/** Edit everything except the code (payments/affiliate rules reference it). */
export async function updatePlan(formData: FormData): Promise<void> {
  const ctx = await requireAdmin();

  const id = String(formData.get("id") ?? "").trim();
  if (!id) planRedirect("error=not_found");

  const current = await prisma.subscriptionPlan.findUnique({ where: { id } });
  if (!current) planRedirect("error=not_found");

  const parsed = readPlanForm(formData);
  if ("error" in parsed) planRedirect(`error=${parsed.error}`);

  await prisma.subscriptionPlan.update({ where: { id }, data: parsed });
  await audit({
    actorUserId: ctx.userId,
    action: "UPDATE",
    entityType: "SubscriptionPlan",
    entityId: id,
    description: `Plan ${current.code} updated`,
    before: {
      title: current.title,
      durationDays: current.durationDays,
      priceToman: current.priceToman,
      isActive: current.isActive,
    },
    after: parsed,
  });
  refreshPlanSurfaces();
  planRedirect("ok=updated");
}

/** Activate/deactivate a plan without touching historical subscriptions. */
export async function togglePlan(formData: FormData): Promise<void> {
  const ctx = await requireAdmin();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) planRedirect("error=not_found");

  const plan = await prisma.subscriptionPlan.findUnique({
    where: { id },
    select: { isActive: true, code: true },
  });
  if (!plan) planRedirect("error=not_found");

  await prisma.subscriptionPlan.update({
    where: { id },
    data: { isActive: !plan.isActive },
  });
  await audit({
    actorUserId: ctx.userId,
    action: "UPDATE",
    entityType: "SubscriptionPlan",
    entityId: id,
    description: `Plan ${plan.code} → ${plan.isActive ? "inactive" : "active"}`,
  });
  refreshPlanSurfaces();
  planRedirect("ok=toggled");
}

/**
 * Hard-delete a plan only when nothing references it. Otherwise the admin is
 * asked to deactivate it, so historic subscriptions and pending checkouts keep
 * working.
 */
export async function deletePlan(formData: FormData): Promise<void> {
  const ctx = await requireAdmin();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) planRedirect("error=not_found");

  const plan = await prisma.subscriptionPlan.findUnique({ where: { id } });
  if (!plan) planRedirect("error=not_found");

  const [subscriptions, commissionRules, recentPendingPayments] = await Promise.all([
    prisma.userSubscription.count({ where: { planId: id } }),
    prisma.affiliateCommissionRule.count({ where: { planId: id } }),
    prisma.paymentTransaction.findMany({
      where: { status: "PENDING", createdAt: { gte: new Date(Date.now() - 48 * 3_600_000) } },
      select: { callbackPayload: true },
    }),
  ]);

  const pendingCheckout = recentPendingPayments.some((payment) => {
    const payload = payment.callbackPayload;
    return (
      payload !== null &&
      typeof payload === "object" &&
      !Array.isArray(payload) &&
      (payload as Record<string, unknown>).planCode === plan.code
    );
  });

  if (subscriptions > 0 || commissionRules > 0 || pendingCheckout) {
    planRedirect("error=in_use");
  }

  await prisma.subscriptionPlan.delete({ where: { id } });
  await audit({
    actorUserId: ctx.userId,
    action: "DELETE",
    entityType: "SubscriptionPlan",
    entityId: id,
    description: `Plan ${plan.code} deleted`,
  });
  refreshPlanSurfaces();
  planRedirect("ok=deleted");
}

/**
 * Capacity-pack pricing/slots live in the shared AI config so the quota modal,
 * the pricing page and the admin panel all read the same values. Saving here
 * intentionally leaves the AI provider list untouched.
 */
export async function saveCapacityPackSettings(formData: FormData): Promise<void> {
  const ctx = await requireAdmin();

  const packSlots = toInt(formData.get("packSlots"), { min: 1, max: 10 });
  const packPriceToman = toInt(formData.get("packPriceToman"), { min: 1, max: 1_000_000_000 });
  if (packSlots === null || packPriceToman === null) planRedirect("error=pack");

  await saveAiConfigOverride({ packSlots, packPriceToman });

  await audit({
    actorUserId: ctx.userId,
    action: "UPDATE",
    entityType: "AiCapacityPack",
    description: `Capacity pack → ${packSlots} slots / ${packPriceToman} Toman`,
    after: { packSlots, packPriceToman },
  });

  revalidatePath("/admin/subscriptions");
  revalidatePath("/admin/ai-settings");
  revalidatePath("/pricing");
  revalidatePath("/program");
  planRedirect("ok=pack_saved");
}
