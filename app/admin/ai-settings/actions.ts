"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin-auth";
import { saveAiConfigOverride, type AiProviderConfig } from "@/lib/ai-config";

function splitList(raw: string): string[] {
  return raw
    .split(/\r?\n|,/)
    .map((value) => value.trim())
    .filter(Boolean);
}

/**
 * Parse the JSON payload produced by `<AiProvidersEditor>` into a safe provider
 * list. Invalid entries (no base URL) are dropped; ids stay stable when present.
 */
function parseProviders(raw: string): AiProviderConfig[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const providers: AiProviderConfig[] = [];
  for (const [index, item] of parsed.entries()) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const baseUrl = String(rec.baseUrl ?? "").trim();
    if (!baseUrl) continue;

    const name = String(rec.name ?? "").trim();
    providers.push({
      id: String(rec.id ?? `provider-${index + 1}`).trim() || `provider-${index + 1}`,
      name: name || undefined,
      baseUrl,
      apiKeys: splitList(String(rec.apiKeys ?? "")),
      models: splitList(String(rec.models ?? "")),
      enabled: rec.enabled === undefined ? true : Boolean(rec.enabled),
    });
  }
  return providers;
}

/**
 * Persist the admin-editable AI config: ordered services, their API keys,
 * ordered model lists and the capacity-pack settings. Provider order is the
 * runtime priority; inside each provider models are tried in order too.
 */
export async function updateAiSettings(formData: FormData): Promise<void> {
  await requireAdmin();

  const providers = parseProviders(String(formData.get("providers") ?? "[]"));

  const slotsStr = String(formData.get("packSlots") ?? "").trim();
  const priceStr = String(formData.get("packPriceToman") ?? "").trim();

  await saveAiConfigOverride({
    providers,
    packSlots: slotsStr ? Number(slotsStr) : undefined,
    packPriceToman: priceStr ? Number(priceStr) : undefined,
  });

  revalidatePath("/admin/ai-settings");
  redirect("/admin/ai-settings?saved=1");
}

/** Restore the built-in single-provider defaults (URL + model order). */
export async function resetAiSettings(): Promise<void> {
  await requireAdmin();
  await saveAiConfigOverride({ providers: [] });
  revalidatePath("/admin/ai-settings");
  redirect("/admin/ai-settings?saved=1");
}
