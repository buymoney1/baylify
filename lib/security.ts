import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import {
  hash as argon2Hash,
  verify as argon2Verify,
} from "@node-rs/argon2";

// Defaults already use Argon2id; we tune cost parameters, not the variant.
const ARGON2_OPTIONS = {
  memoryCost: 19456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
};

/** Minimum policy for account passwords. Returns an error message or null. */
export function validatePassword(password: string): string | null {
  if (typeof password !== "string" || password.length < 8) {
    return "رمز عبور باید حداقل ۸ کاراکتر باشد.";
  }
  if (!/[A-Za-z]/.test(password)) {
    return "رمز عبور باید حداقل یک حرف انگلیسی داشته باشد.";
  }
  if (!/[0-9]/.test(password)) {
    return "رمز عبور باید حداقل یک عدد داشته باشد.";
  }
  return null;
}

/** Hash a password with Argon2id. */
export async function hashPassword(password: string): Promise<string> {
  return argon2Hash(password, ARGON2_OPTIONS);
}

/**
 * Verify a password against a stored hash.
 * Supports Argon2id hashes and the legacy `salt:hash` scrypt format so
 * existing accounts keep working after the migration.
 */
export async function verifyPassword(
  password: string,
  stored: string | null | undefined,
): Promise<boolean> {
  if (!stored) return false;

  if (stored.startsWith("$argon2")) {
    try {
      return await argon2Verify(stored, password);
    } catch {
      return false;
    }
  }

  // Legacy scrypt: "salt:derivedHex"
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const derived = scryptSync(password, salt, 64);
  return (
    derived.length === expected.length && timingSafeEqual(derived, expected)
  );
}

/** Generate a random hex salt/token of the given byte length. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("hex");
}
