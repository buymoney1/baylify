import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_PACK_SLOTS,
  DEFAULT_PACK_PRICE_TOMAN,
  normalizePackSlots,
  normalizePackPriceToman,
  type CapacityPackConfig,
} from "@/lib/ai-pack";

export {
  DEFAULT_PACK_SLOTS,
  DEFAULT_PACK_PRICE_TOMAN,
  normalizePackSlots,
  normalizePackPriceToman,
  type CapacityPackConfig,
};

/**
 * Resolved configuration for the AI program planner.
 *
 * Admin can register one or more OpenAI-compatible services (providers) and
 * order them by priority. Within each provider the models are also ordered by
 * priority. The planner tries the highest-priority provider first, walks its
 * models top-to-bottom, and only moves on to the next provider when the
 * current one cannot produce a valid program.
 *
 * Precedence:
 *  1. Admin config stored in `SystemSetting` (key `ai_program_config`).
 *  2. Environment variables (`GAPGPT_BASE_URL`, `GAPGPT_API_KEY`).
 *  3. Built-in defaults.
 *
 * API keys entered by the admin are stored in the database (admin-only page)
 * and fall back to the server environment for the default gateway when a
 * provider has no key configured.
 */
export type AiProviderConfig = {
  /** Stable identifier used by the admin editor. */
  id: string;
  /** Optional human-readable label. */
  name?: string;
  /** OpenAI-compatible base URL (without `/chat/completions`). */
  baseUrl: string;
  /** Ordered list of API keys to try for this provider. Empty = no auth header. */
  apiKeys: string[];
  /** Ordered model list: the first model that yields a valid program wins. */
  models: string[];
  /** Disabled providers stay saved but are skipped at runtime. */
  enabled: boolean;
};

/** Provider shape after env/default fallbacks have been applied. */
export type ResolvedAiProvider = {
  id: string;
  name?: string;
  baseUrl: string;
  apiKeys: string[];
  models: string[];
};

export type AiProgramConfig = {
  /** Ordered providers (highest priority first). */
  providers: ResolvedAiProvider[];
  /** Convenience mirror of the highest-priority provider (legacy callers). */
  baseUrl: string;
  apiKey: string;
  models: string[];
};

export const AI_CONFIG_SETTING_KEY = "ai_program_config";

/** Default OpenAI-compatible gateway used by the project. */
export const DEFAULT_AI_BASE_URL = "https://api.gapgpt.ir/v1";

/** Server-side fallback key. Overridable via the `GAPGPT_API_KEY` env var. */
const DEFAULT_AI_API_KEY =
  "sk-9TzmqSCokkOOhY1cDZV2jqlUGrSaxwILyY81w43D2y7Mo7u1";

/** Whether a fallback API key resolves from the server environment. */
export const AI_API_KEY_CONFIGURED = Boolean(process.env.GAPGPT_API_KEY || DEFAULT_AI_API_KEY);

/** Exact model try-order required by the product spec. */
export const DEFAULT_AI_MODELS = [
  "deepseek-v4.1-flash",
  "gemini-2.5-flash-lite",
  "qwen3.8-flash",
  "gemini-3.1-flash-lite",
  "gapgpt-gemma-26b-a4b",
  "gapgpt-deepseek-v4.1-flash",
] as const;

/** The admin-editable shape stored in SystemSetting. */
export type AiConfigOverride = {
  /** Ordered list of AI services. Highest priority first. */
  providers?: AiProviderConfig[];
  /** Legacy single-provider fields (kept in sync with the first provider). */
  baseUrl?: string;
  models?: string[];
  /** Extra slots granted per capacity-pack purchase (default 2). */
  packSlots?: number;
  /** Price of one capacity pack in Toman (default 30000). */
  packPriceToman?: number;
};

/** Safety caps so a malformed form cannot bloat the stored setting. */
const MAX_PROVIDERS = 20;
const MAX_KEYS_PER_PROVIDER = 20;
const MAX_MODELS_PER_PROVIDER = 50;

/** Normalize a base URL: trim trailing slashes so `/chat/completions` joins cleanly. */
function normalizeBaseUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, "");
  return trimmed.length ? trimmed : DEFAULT_AI_BASE_URL;
}

/** Keep only non-empty model ids, de-duplicated, preserving order. */
function normalizeModels(models: unknown): string[] {
  if (!Array.isArray(models)) return [...DEFAULT_AI_MODELS];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of models) {
    if (typeof m !== "string") continue;
    const id = m.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_MODELS_PER_PROVIDER) break;
  }
  return out.length ? out : [...DEFAULT_AI_MODELS];
}

/** Trim + de-duplicate API keys, preserving order. */
function normalizeApiKeys(keys: unknown): string[] {
  if (!Array.isArray(keys)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const k of keys) {
    if (typeof k !== "string") continue;
    const key = k.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
    if (out.length >= MAX_KEYS_PER_PROVIDER) break;
  }
  return out;
}

/** Normalize the admin-configured provider list, dropping invalid entries. */
function normalizeProviders(input: unknown): AiProviderConfig[] {
  if (!Array.isArray(input)) return [];
  const out: AiProviderConfig[] = [];
  const ids = new Set<string>();
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const baseUrl = typeof rec.baseUrl === "string" ? rec.baseUrl.trim() : "";
    if (!baseUrl) continue;

    let id =
      typeof rec.id === "string" && rec.id.trim() ? rec.id.trim() : `provider-${out.length + 1}`;
    while (ids.has(id)) id = `${id}-${out.length + 1}`;
    ids.add(id);

    out.push({
      id,
      name: typeof rec.name === "string" && rec.name.trim() ? rec.name.trim() : undefined,
      baseUrl: normalizeBaseUrl(baseUrl),
      apiKeys: normalizeApiKeys(rec.apiKeys),
      models: normalizeModels(rec.models),
      enabled: rec.enabled === undefined ? true : Boolean(rec.enabled),
    });
    if (out.length >= MAX_PROVIDERS) break;
  }
  return out;
}

/** Read the admin override row (if any) from SystemSetting. */
export async function getAiConfigOverride(): Promise<AiConfigOverride> {
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: AI_CONFIG_SETTING_KEY },
      select: { value: true },
    });
    if (!row || row.value === null || typeof row.value !== "object") return {};
    const value = row.value as Record<string, unknown>;
    return {
      providers: Array.isArray(value.providers) ? normalizeProviders(value.providers) : undefined,
      baseUrl: typeof value.baseUrl === "string" ? value.baseUrl : undefined,
      models: Array.isArray(value.models) ? (value.models as string[]) : undefined,
      packSlots: typeof value.packSlots === "number" ? value.packSlots : undefined,
      packPriceToman: typeof value.packPriceToman === "number" ? value.packPriceToman : undefined,
    };
  } catch {
    return {};
  }
}

/** Apply env fallbacks to a stored provider. */
function resolveProvider(provider: AiProviderConfig, envKey: string): ResolvedAiProvider {
  const baseUrl = normalizeBaseUrl(provider.baseUrl);
  // The default gateway keeps working without a stored key (env/built-in).
  const apiKeys =
    provider.apiKeys.length === 0 && baseUrl === normalizeBaseUrl(DEFAULT_AI_BASE_URL)
      ? [envKey]
      : provider.apiKeys;
  return {
    id: provider.id,
    name: provider.name,
    baseUrl,
    apiKeys,
    models: provider.models,
  };
}

/** Resolve the effective configuration (override → env → defaults). */
export async function getAiProgramConfig(): Promise<AiProgramConfig> {
  const override = await getAiConfigOverride();
  const envBaseUrl = normalizeBaseUrl(process.env.GAPGPT_BASE_URL || DEFAULT_AI_BASE_URL);
  const envKey = process.env.GAPGPT_API_KEY || DEFAULT_AI_API_KEY;

  const stored = override.providers?.length ? override.providers : null;

  let providers: ResolvedAiProvider[];
  if (stored) {
    providers = stored.filter((p) => p.enabled).map((p) => resolveProvider(p, envKey));
  } else {
    // No provider list yet: behave like the old single-service config.
    providers = [
      {
        id: "default",
        baseUrl: normalizeBaseUrl(override.baseUrl || envBaseUrl),
        apiKeys: [envKey],
        models: normalizeModels(override.models),
      },
    ];
  }

  const primary = providers[0];
  return {
    providers,
    baseUrl: primary?.baseUrl ?? normalizeBaseUrl(override.baseUrl || envBaseUrl),
    apiKey: primary?.apiKeys[0] ?? envKey,
    models: primary?.models ?? normalizeModels(override.models),
  };
}

/** Resolve the effective add-on capacity-pack configuration. */
export async function getCapacityPackConfig(): Promise<CapacityPackConfig> {
  const override = await getAiConfigOverride();
  return {
    packSlots: normalizePackSlots(override.packSlots),
    packPriceToman: normalizePackPriceToman(override.packPriceToman),
  };
}

/**
 * Persist an admin override. Fields not present in `override` are left
 * untouched so saving the AI form never clears capacity-pack settings (and
 * vice versa).
 */
export async function saveAiConfigOverride(override: AiConfigOverride): Promise<void> {
  let current: Record<string, unknown> = {};
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: AI_CONFIG_SETTING_KEY },
      select: { value: true },
    });
    if (row?.value && typeof row.value === "object" && !Array.isArray(row.value)) {
      current = { ...(row.value as Record<string, unknown>) };
    }
  } catch {
    // Stored value unreadable — start from a clean object.
  }

  const value: Record<string, unknown> = { ...current };

  if (override.providers !== undefined) {
    const providers = normalizeProviders(override.providers);
    value.providers = providers;
    if (providers.length) {
      // Keep the legacy mirror in sync for older readers/admin displays.
      value.baseUrl = providers[0].baseUrl;
      value.models = providers[0].models;
    } else {
      delete value.baseUrl;
      delete value.models;
    }
  }
  if (override.baseUrl !== undefined) value.baseUrl = normalizeBaseUrl(override.baseUrl);
  if (override.models !== undefined) value.models = normalizeModels(override.models);
  if (override.packSlots !== undefined) value.packSlots = normalizePackSlots(override.packSlots);
  if (override.packPriceToman !== undefined)
    value.packPriceToman = normalizePackPriceToman(override.packPriceToman);

  await prisma.systemSetting.upsert({
    where: { key: AI_CONFIG_SETTING_KEY },
    create: {
      key: AI_CONFIG_SETTING_KEY,
      value: value as Prisma.InputJsonValue,
      description: "تنظیمات سرویس‌ها، کلیدها و مدل‌های هوش مصنوعی ساخت برنامه",
    },
    update: { value: value as Prisma.InputJsonValue },
  });
}
