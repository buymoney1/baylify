/**
 * Pure helpers to decide whether a profile change affects the *structure* of the
 * training program. Kept free of server-only imports so the profile form (a
 * client component) and the server actions can share the exact same rule.
 *
 * Only fields that change how the program is built count as "plan-affecting".
 * Cosmetic or measurement fields (name, avatar, weight, age, …) do not.
 */

export const PLAN_AFFECTING_KEYS = [
  "trainingType",
  "goal",
  "experienceLevel",
  "sessionsPerWeek",
  "trainingDays",
  "sessionDurationMin",
  "splitType",
  "location",
  "equipment",
  "hasInjury",
  "injuries",
  "muscleFocus",
] as const;

type AnyRecord = Record<string, unknown>;

const ARRAY_KEYS = new Set<string>(["trainingDays", "equipment", "muscleFocus", "injuries"]);

function normalizeValue(key: string, value: unknown): unknown {
  if (ARRAY_KEYS.has(key)) {
    if (!Array.isArray(value)) return [];
    if (key === "injuries") {
      return value
        .map((item) => (item && typeof item === "object" ? (item as AnyRecord).area : null))
        .filter(Boolean)
        .map((v) => String(v))
        .sort();
    }
    return value.map((v) => (typeof v === "number" ? v : String(v))).sort();
  }
  return value ?? null;
}

/**
 * A stable signature of the plan-affecting subset of onboarding answers.
 * Two answer sets with the same signature should produce the same program
 * structure.
 */
export function planSignature(answers: unknown): string {
  const src = (answers ?? {}) as AnyRecord;
  const pick: Record<string, unknown> = {};
  for (const key of PLAN_AFFECTING_KEYS) {
    pick[key] = normalizeValue(key, src[key]);
  }
  const medical = src.medical;
  pick.movementRestriction =
    medical && typeof medical === "object" ? Boolean((medical as AnyRecord).movementRestriction) : false;
  return JSON.stringify(pick);
}

/** True when two answer sets would build a different program structure. */
export function planChanged(prev: unknown, next: unknown): boolean {
  return planSignature(prev) !== planSignature(next);
}
