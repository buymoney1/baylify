import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret } from "@/lib/secret-box";

/**
 * Zibal payment gateway configuration. Stored in `SystemSetting` (key
 * `payment_gateway_config`) so the admin can change everything without a code
 * deploy. The merchant id is encrypted at rest and never sent to the browser;
 * the admin UI only ever learns whether a value is configured.
 */

export const PAYMENT_CONFIG_KEY = "payment_gateway_config";

export type ZibalMode = "test" | "real";
export type CurrencyUnit = "toman" | "rial";

export type ZibalConfig = {
  enabled: boolean;
  mode: ZibalMode;
  merchant: string; // secret
  callbackUrl: string; // optional override; falls back to APP_URL
  currency: CurrencyUnit;
  description: string;
};

/**
 * Built-in real merchant used when the admin has not saved one yet. Can be
 * overridden with the `ZIBAL_MERCHANT` environment variable without a code
 * change. The admin UI still stores a merchant encrypted in the database; this
 * value only acts as the initial/fallback configuration.
 */
export const ZIBAL_FALLBACK_MERCHANT =
  process.env.ZIBAL_MERCHANT?.trim() || "6b16731efed4b7e73fa20c0d";

export const DEFAULT_ZIBAL_CONFIG: ZibalConfig = {
  enabled: true,
  mode: "real",
  merchant: ZIBAL_FALLBACK_MERCHANT,
  callbackUrl: "",
  currency: "toman",
  description: "خرید اشتراک ورزام",
};

/** Zibal's public test merchant. Only used in test mode. */
export const ZIBAL_TEST_MERCHANT = "zibal";

/** Safe, non-secret shape for the admin UI. */
export type ZibalAdminView = {
  enabled: boolean;
  mode: ZibalMode;
  merchantConfigured: boolean;
  merchantHint: string; // e.g. "••••123" or ""
  callbackUrl: string;
  currency: CurrencyUnit;
  description: string;
};

type StoredShape = {
  enabled?: boolean;
  mode?: ZibalMode;
  merchantEnc?: string;
  /** True when the admin explicitly removed the merchant (disables fallback). */
  merchantCleared?: boolean;
  callbackUrl?: string;
  currency?: CurrencyUnit;
  description?: string;
};

/** Resolve the effective merchant: stored secret → cleared → built-in fallback. */
function resolveMerchantFromStored(s: StoredShape, stored: string): string {
  if (stored) return stored;
  if (s.merchantCleared === true) return "";
  return ZIBAL_FALLBACK_MERCHANT;
}

/** True when a config row exists at all (vs. the built-in defaults). */
function hasStoredConfig(s: StoredShape): boolean {
  return Object.keys(s).length > 0;
}

async function readStored(): Promise<StoredShape> {
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: PAYMENT_CONFIG_KEY },
      select: { value: true },
    });
    if (!row || !row.value || typeof row.value !== "object") return {};
    return row.value as StoredShape;
  } catch {
    return {};
  }
}

/** Full config for server-side use (includes the decrypted merchant). */
export async function getZibalConfig(): Promise<ZibalConfig> {
  const s = await readStored();
  const stored = hasStoredConfig(s);
  return {
    enabled: stored ? s.enabled === true : DEFAULT_ZIBAL_CONFIG.enabled,
    mode: stored
      ? s.mode === "real"
        ? "real"
        : "test"
      : DEFAULT_ZIBAL_CONFIG.mode,
    merchant: resolveMerchantFromStored(s, decryptSecret(s.merchantEnc)),
    callbackUrl: typeof s.callbackUrl === "string" ? s.callbackUrl : "",
    currency: s.currency === "rial" ? "rial" : "toman",
    description:
      typeof s.description === "string" && s.description.trim()
        ? s.description
        : DEFAULT_ZIBAL_CONFIG.description,
  };
}

/** Admin-safe view: never includes the raw merchant. */
export async function getZibalAdminView(): Promise<ZibalAdminView> {
  const s = await readStored();
  const stored = hasStoredConfig(s);
  const merchant = resolveMerchantFromStored(s, decryptSecret(s.merchantEnc));
  const hint = merchant ? `••••${merchant.slice(-3)}` : "";
  return {
    enabled: stored ? s.enabled === true : DEFAULT_ZIBAL_CONFIG.enabled,
    mode: stored
      ? s.mode === "real"
        ? "real"
        : "test"
      : DEFAULT_ZIBAL_CONFIG.mode,
    merchantConfigured: Boolean(merchant),
    merchantHint: hint,
    callbackUrl: typeof s.callbackUrl === "string" ? s.callbackUrl : "",
    currency: s.currency === "rial" ? "rial" : "toman",
    description:
      typeof s.description === "string" && s.description.trim()
        ? s.description
        : DEFAULT_ZIBAL_CONFIG.description,
  };
}

/** True when the gateway is enabled AND has the data needed to call Zibal. */
export function zibalIsUsable(cfg: ZibalConfig): boolean {
  if (!cfg.enabled) return false;
  if (cfg.mode === "test") return true; // test merchant always works
  return Boolean(cfg.merchant);
}

export type SaveZibalInput = {
  enabled: boolean;
  mode: ZibalMode;
  /** Leave empty/undefined to keep the existing merchant untouched. */
  merchant?: string;
  clearMerchant?: boolean;
  callbackUrl?: string;
  currency?: CurrencyUnit;
  description?: string;
};

export async function saveZibalConfig(input: SaveZibalInput): Promise<void> {
  const current = await readStored();
  let merchantEnc = typeof current.merchantEnc === "string" ? current.merchantEnc : "";
  let merchantCleared = current.merchantCleared === true;
  if (input.clearMerchant) {
    merchantEnc = "";
    merchantCleared = true;
  } else if (input.merchant && input.merchant.trim()) {
    merchantEnc = encryptSecret(input.merchant.trim());
    merchantCleared = false;
  }

  const value: StoredShape = {
    enabled: input.enabled === true,
    mode: input.mode === "real" ? "real" : "test",
    merchantEnc,
    merchantCleared,
    callbackUrl: (input.callbackUrl ?? "").trim(),
    currency: input.currency === "rial" ? "rial" : "toman",
    description: (input.description ?? "").trim(),
  };

  await prisma.systemSetting.upsert({
    where: { key: PAYMENT_CONFIG_KEY },
    create: {
      key: PAYMENT_CONFIG_KEY,
      value,
      description: "تنظیمات درگاه پرداخت زیبال",
    },
    update: { value },
  });
}
