import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret, hasSecret } from "@/lib/secret-box";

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

export async function getSmsConfig(): Promise<SmsConfig> {
  const s = await readStored();
  return {
    enabled: s.enabled === true,
    apiKey: decryptSecret(s.apiKeyEnc),
    senderLine: typeof s.senderLine === "string" ? s.senderLine : "",
    defaultPatternId: typeof s.defaultPatternId === "string" ? s.defaultPatternId : "",
    signature: typeof s.signature === "string" ? s.signature : DEFAULT_SMS_CONFIG.signature,
  };
}

export async function getSmsAdminView(): Promise<SmsAdminView> {
  const s = await readStored();
  const apiKey = decryptSecret(s.apiKeyEnc);
  return {
    enabled: s.enabled === true,
    apiKeyConfigured: hasSecret(s.apiKeyEnc) || Boolean(apiKey),
    apiKeyHint: apiKey ? `••••${apiKey.slice(-4)}` : "",
    senderLine: typeof s.senderLine === "string" ? s.senderLine : "",
    defaultPatternId: typeof s.defaultPatternId === "string" ? s.defaultPatternId : "",
    signature: typeof s.signature === "string" ? s.signature : DEFAULT_SMS_CONFIG.signature,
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
