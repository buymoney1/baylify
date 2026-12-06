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
 * Precedence (highest first):
 *  1. Admin overrides stored in `SystemSetting` (key `ai_program_config`).
 *  2. Environment variables (`GAPGPT_BASE_URL`, `GAPGPT_API_KEY`).
 *  3. Built-in defaults.
 *
 * The API key is NEVER stored in the database or rendered in the admin UI; it
 * only comes from the server environment (with a built-in fallback so the
 * feature works out of the box). Admin can only tune the base URL and the
 * ordered list of models to try.
 */
export type AiProgramConfig = {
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

/** Whether an API key resolves (env or built-in fallback). For the admin UI only. */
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
  baseUrl?: string;
  models?: string[];
  /** Extra slots granted per capacity-pack purchase (default 2). */
  packSlots?: number;
  /** Price of one capacity pack in Toman (default 30000). */
  packPriceToman?: number;
};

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
  }
  return out.length ? out : [...DEFAULT_AI_MODELS];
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
      baseUrl: typeof value.baseUrl === "string" ? value.baseUrl : undefined,
      models: Array.isArray(value.models) ? (value.models as string[]) : undefined,
      packSlots: typeof value.packSlots === "number" ? value.packSlots : undefined,
      packPriceToman: typeof value.packPriceToman === "number" ? value.packPriceToman : undefined,
    };
  } catch {
    return {};
  }
}

/** Resolve the effective configuration (override → env → defaults). */
export async function getAiProgramConfig(): Promise<AiProgramConfig> {
  const override = await getAiConfigOverride();

  const baseUrl = normalizeBaseUrl(
    override.baseUrl || process.env.GAPGPT_BASE_URL || DEFAULT_AI_BASE_URL,
  );
  const apiKey = process.env.GAPGPT_API_KEY || DEFAULT_AI_API_KEY;
  const models = normalizeModels(override.models);

  return { baseUrl, apiKey, models };
}

/** Resolve the effective add-on capacity-pack configuration. */
export async function getCapacityPackConfig(): Promise<CapacityPackConfig> {
  const override = await getAiConfigOverride();
  return {
    packSlots: normalizePackSlots(override.packSlots),
    packPriceToman: normalizePackPriceToman(override.packPriceToman),
  };
}

/** Persist an admin override for the base URL, model order and capacity pack. */
export async function saveAiConfigOverride(override: AiConfigOverride): Promise<void> {
  const value: AiConfigOverride = {};
  if (override.baseUrl !== undefined) value.baseUrl = normalizeBaseUrl(override.baseUrl);
  if (override.models !== undefined) value.models = normalizeModels(override.models);
  if (override.packSlots !== undefined) value.packSlots = normalizePackSlots(override.packSlots);
  if (override.packPriceToman !== undefined)
    value.packPriceToman = normalizePackPriceToman(override.packPriceToman);

  await prisma.systemSetting.upsert({
    where: { key: AI_CONFIG_SETTING_KEY },
    create: {
      key: AI_CONFIG_SETTING_KEY,
      value,
      description: "تنظیمات مدل و آدرس سرویس هوش مصنوعی ساخت برنامه",
    },
    update: { value },
  });
}
