import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Symmetric encryption for sensitive settings (API keys, merchant ids) that
 * must live in the database but must never be exposed to the browser.
 *
 * Key resolution (server-only):
 *   1. SETTINGS_ENCRYPTION_KEY (recommended, dedicated key)
 *   2. AUTH_SECRET (fallback so this works out of the box)
 *   3. built-in dev fallback
 *
 * Values are stored as `enc:v1:<iv>:<tag>:<ciphertext>` (all base64url).
 * Anything not carrying the `enc:v1:` prefix is treated as legacy plaintext and
 * returned unchanged, so mixed data keeps working.
 */

const PREFIX = "enc:v1:";

function getKey(): Buffer {
  const material =
    process.env.SETTINGS_ENCRYPTION_KEY ||
    process.env.AUTH_SECRET ||
    "bylify-local-dev-secret";
  // Derive a stable 32-byte key from arbitrary-length material.
  return createHash("sha256").update(material).digest();
}

export function encryptSecret(plain: string): string {
  if (!plain) return "";
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64url")}:${tag.toString("base64url")}:${enc.toString("base64url")}`;
}

export function decryptSecret(stored: string | null | undefined): string {
  if (!stored) return "";
  if (!stored.startsWith(PREFIX)) return stored;
  try {
    const [ivB64, tagB64, dataB64] = stored.slice(PREFIX.length).split(":");
    if (!ivB64 || !tagB64 || !dataB64) return "";
    const decipher = createDecipheriv("aes-256-gcm", getKey(), Buffer.from(ivB64, "base64url"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    const out = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64url")),
      decipher.final(),
    ]);
    return out.toString("utf8");
  } catch {
    // Wrong/rotated key or corrupted data — never crash callers.
    return "";
  }
}

/** Whether a non-empty secret value is persisted (without revealing it). */
export function hasSecret(stored: string | null | undefined): boolean {
  return Boolean(stored && stored.length > 0);
}
