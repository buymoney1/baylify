import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret } from "@/lib/secret-box";

/**
 * SMS.ir configuration, stored in `SystemSetting` (key `sms_config`). The API
 * key is encrypted at rest and never returned to the browser; the admin UI only
 * learns whether a key is configured.
 */

export const SMS_CONFIG_KEY = "sms_config";

export type SmsConfig = {
  enabled: boolean;
  apiKey: string; // secret
  senderLine: string; // lineNumber for bulk/text sends
  /** Optional default verify template id fallback. */
  defaultPatternId: string;
  /** Append sender name / brand to plain-text fallbacks. */
  signature: string;
};

export const DEFAULT_SMS_CONFIG: SmsConfig = {
  enabled: false,
  apiKey: "",
  senderLine: "",
  defaultPatternId: "",
  signature: "ورزام",
};

export type SmsAdminView = {
  enabled: boolean;
  apiKeyConfigured: boolean;
  apiKeyHint: string;
  senderLine: string;
  defaultPatternId: string;
  signature: string;
  /** Where the active API key came from. */
  apiKeySource: "db" | "env" | "none";
};

type StoredShape = {
  enabled?: boolean;
  apiKeyEnc?: string;
  senderLine?: string;
  defaultPatternId?: string;
  signature?: string;
};

async function readStored(): Promise<StoredShape> {
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: SMS_CONFIG_KEY },
      select: { value: true },
    });
    if (!row || !row.value || typeof row.value !== "object") return {};
    return row.value as StoredShape;
  } catch {
    return {};
  }
}

function envValue(name: string): string {
  return (process.env[name] ?? "").trim();
}

/**
 * Merge the admin-saved row with environment variables. Values stored from the
 * admin panel win; env vars are a deployment-friendly fallback (e.g. an OTP
 * key set in `.env` works without touching the database).
 */
function resolveConfig(s: StoredShape) {
  const storedKey = decryptSecret(s.apiKeyEnc);
  const envKey = envValue("SMSIR_API_KEY");
  const apiKey = storedKey || envKey;

  return {
    enabled: typeof s.enabled === "boolean" ? s.enabled : Boolean(envKey),
    apiKey,
    senderLine:
      (typeof s.senderLine === "string" ? s.senderLine : "") ||
      envValue("SMSIR_SENDER_LINE"),
    defaultPatternId:
      typeof s.defaultPatternId === "string" ? s.defaultPatternId : "",
    signature:
      (typeof s.signature === "string" ? s.signature : "") ||
      envValue("SMSIR_SIGNATURE") ||
      DEFAULT_SMS_CONFIG.signature,
    apiKeySource: storedKey ? ("db" as const) : envKey ? ("env" as const) : ("none" as const),
  };
}

export async function getSmsConfig(): Promise<SmsConfig> {
  const resolved = resolveConfig(await readStored());
  return {
    enabled: resolved.enabled,
    apiKey: resolved.apiKey,
    senderLine: resolved.senderLine,
    defaultPatternId: resolved.defaultPatternId,
    signature: resolved.signature,
  };
}

export async function getSmsAdminView(): Promise<SmsAdminView> {
  const resolved = resolveConfig(await readStored());
  return {
    enabled: resolved.enabled,
    apiKeyConfigured: Boolean(resolved.apiKey),
    apiKeyHint: resolved.apiKey ? `••••${resolved.apiKey.slice(-4)}` : "",
    senderLine: resolved.senderLine,
    defaultPatternId: resolved.defaultPatternId,
    signature: resolved.signature,
    apiKeySource: resolved.apiKeySource,
  };
}

/** True when the service is enabled and has an API key. */
export function smsIsUsable(cfg: SmsConfig): boolean {
  return cfg.enabled && Boolean(cfg.apiKey);
}

export type SaveSmsInput = {
  enabled: boolean;
  /** Leave empty/undefined to keep the existing API key untouched. */
  apiKey?: string;
  clearApiKey?: boolean;
  senderLine?: string;
  defaultPatternId?: string;
  signature?: string;
};

export async function saveSmsConfig(input: SaveSmsInput): Promise<void> {
  const current = await readStored();
  let apiKeyEnc = typeof current.apiKeyEnc === "string" ? current.apiKeyEnc : "";
  if (input.clearApiKey) apiKeyEnc = "";
  else if (input.apiKey && input.apiKey.trim()) {
    apiKeyEnc = encryptSecret(input.apiKey.trim());
  }

  const value: StoredShape = {
    enabled: input.enabled === true,
    apiKeyEnc,
    senderLine: (input.senderLine ?? "").trim(),
    defaultPatternId: (input.defaultPatternId ?? "").trim(),
    signature: (input.signature ?? DEFAULT_SMS_CONFIG.signature).trim(),
  };

  await prisma.systemSetting.upsert({
    where: { key: SMS_CONFIG_KEY },
    create: { key: SMS_CONFIG_KEY, value, description: "تنظیمات پنل پیامکی SMS.ir" },
    update: { value },
  });
}
