"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin-auth";
import { saveAiConfigOverride, DEFAULT_AI_MODELS } from "@/lib/ai-config";

/**
 * Persist the admin-editable AI planner config (base URL + ordered model list).
 * The API key is never accepted here — it only comes from the server environment.
 */
export async function updateAiSettings(formData: FormData): Promise<void> {
  await requireAdmin();

  const baseUrl = String(formData.get("baseUrl") ?? "").trim();
  const modelsRaw = String(formData.get("models") ?? "");
  const models = modelsRaw
    .split(/\r?\n|,/)
    .map((m) => m.trim())
    .filter(Boolean);

  const slotsStr = String(formData.get("packSlots") ?? "").trim();
  const priceStr = String(formData.get("packPriceToman") ?? "").trim();

  await saveAiConfigOverride({
    baseUrl: baseUrl || undefined,
    models: models.length ? models : [...DEFAULT_AI_MODELS],
    packSlots: slotsStr ? Number(slotsStr) : undefined,
    packPriceToman: priceStr ? Number(priceStr) : undefined,
  });

  revalidatePath("/admin/ai-settings");
  redirect("/admin/ai-settings?saved=1");
}

/** Restore the built-in defaults (URL + model order). */
export async function resetAiSettings(): Promise<void> {
  await requireAdmin();
  await saveAiConfigOverride({ baseUrl: "", models: [...DEFAULT_AI_MODELS] });
  revalidatePath("/admin/ai-settings");
  redirect("/admin/ai-settings?saved=1");
}
