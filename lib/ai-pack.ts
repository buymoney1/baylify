// Pure, dependency-free helpers for the add-on AI capacity-pack configuration.
// Kept separate from `ai-config.ts` (which imports Prisma) so they can be unit
// tested without touching the database or the Prisma client.

/** Default number of extra AI generation slots granted per capacity pack. */
export const DEFAULT_PACK_SLOTS = 2;

/** Default price (integer Toman) for one capacity pack. */
export const DEFAULT_PACK_PRICE_TOMAN = 30000;

/** Resolved add-on capacity-pack pricing/slots (with safe fallbacks). */
export type CapacityPackConfig = {
  packSlots: number;
  packPriceToman: number;
};

/** Clamp a pack slot count: integer 1..10, otherwise the built-in default. */
export function normalizePackSlots(value: unknown): number {
  if (value === null || value === undefined || value === "") return DEFAULT_PACK_SLOTS;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_PACK_SLOTS;
  const int = Math.floor(n);
  if (int < 1) return DEFAULT_PACK_SLOTS;
  return Math.min(int, 10);
}

/** Clamp a pack price: non-negative integer Toman, otherwise the default. */
export function normalizePackPriceToman(value: unknown): number {
  if (value === null || value === undefined || value === "") return DEFAULT_PACK_PRICE_TOMAN;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return DEFAULT_PACK_PRICE_TOMAN;
  return Math.round(n);
}
