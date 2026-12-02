/**
 * Progression engine.
 *
 * The generator stores a structured `progressionRule` on every ProgramExercise.
 * This module is what actually READS it — at session-materialization time it
 * turns the rule + the user's last logged performance + the week index into a
 * concrete prescription (deload volumes, suggested load, and whether to
 * progress / hold / reduce).
 *
 * Progression is performance-based (double progression): load only increases
 * once the top of the rep range is reached; it is reduced when the bottom of the
 * range can no longer be met; otherwise it holds. The deload week genuinely cuts
 * volume and load instead of being a label in the description.
 *
 * PURE module — no prisma import.
 */

export type ProgressionRule = {
  type: "linear" | "double";
  /** Max load increase per progression step, in percent. */
  weeklyLoadPct: number;
  /** 1-based week index of the deload week (within the cycle). */
  deloadWeek?: number | null;
  /** Total weeks in the cycle. */
  cycleWeeks?: number;
};

export type LastPerformance = {
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
  /** 1-based week the performance was recorded in (optional). */
  week?: number | null;
};

export type ProgressionAction = "start" | "progress" | "hold" | "reduce" | "deload";

export type ProgressionResult = {
  isDeload: boolean;
  /** Multiply the program's base set count by this so deload actually reduces it. */
  setMultiplier: number;
  suggestedWeightKg: number | null;
  action: ProgressionAction;
};

export const DEFAULT_PROGRESSION: ProgressionRule = {
  type: "double",
  weeklyLoadPct: 2.5,
  deloadWeek: 8,
  cycleWeeks: 8,
};

function roundToPlate(weight: number): number {
  if (weight <= 0) return weight;
  // Round to the nearest 2.5 kg plate jump; light loads use 1.25 kg.
  const step = weight < 20 ? 1.25 : 2.5;
  return Math.round(weight / step) * step;
}

/** Coerce an arbitrary JSON value into a valid ProgressionRule. */
export function normalizeRule(raw: unknown): ProgressionRule {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_PROGRESSION };
  const r = raw as Record<string, unknown>;
  const pct = typeof r.weeklyLoadPct === "number" ? r.weeklyLoadPct : DEFAULT_PROGRESSION.weeklyLoadPct;
  const deload = typeof r.deloadWeek === "number" ? r.deloadWeek : DEFAULT_PROGRESSION.deloadWeek;
  const cycle = typeof r.cycleWeeks === "number" ? r.cycleWeeks : DEFAULT_PROGRESSION.cycleWeeks;
  const type = r.type === "linear" ? "linear" : "double";
  return {
    type,
    weeklyLoadPct: Math.max(0, Math.min(5, pct)),
    deloadWeek: deload,
    cycleWeeks: cycle,
  };
}

/**
 * Apply a progression rule to one exercise for one week.
 *
 * @param rule         the stored rule (may be null → defaults)
 * @param week         1-based week index of the session
 * @param baseSets     the program's base set count for this exercise
 * @param repMin/repMax the target rep range
 * @param last         the last completed performance for this exercise in this program
 */
export function applyProgression(args: {
  rule: ProgressionRule | null;
  week: number;
  baseSets: number;
  repMin: number | null;
  repMax: number | null;
  last: LastPerformance | null;
}): ProgressionResult {
  const rule = args.rule ?? DEFAULT_PROGRESSION;
  const { repMin, repMax, last } = args;
  const week = Math.max(1, Math.round(args.week));

  const isDeload = rule.deloadWeek != null && week > 0 && week % (rule.cycleWeeks ?? 8) === rule.deloadWeek % (rule.cycleWeeks ?? 8);

  if (isDeload) {
    const lastWeight = last?.weightKg ?? null;
    return {
      isDeload: true,
      setMultiplier: 0.6,
      suggestedWeightKg: lastWeight != null ? roundToPlate(lastWeight * 0.9) : null,
      action: "deload",
    };
  }

  // No history yet → this is the first exposure; leave load for the user.
  if (!last || last.weightKg == null) {
    return { isDeload: false, setMultiplier: 1, suggestedWeightKg: null, action: "start" };
  }

  const topHit = last.reps != null && repMax != null && last.reps >= repMax;
  const bottomMissed = last.reps != null && repMin != null && last.reps < repMin;
  const pct = rule.weeklyLoadPct / 100;

  if (bottomMissed) {
    return {
      isDeload: false,
      setMultiplier: 1,
      suggestedWeightKg: roundToPlate(last.weightKg * (1 - pct)),
      action: "reduce",
    };
  }
  if (topHit) {
    return {
      isDeload: false,
      setMultiplier: 1,
      suggestedWeightKg: roundToPlate(last.weightKg * (1 + pct)),
      action: "progress",
    };
  }
  return { isDeload: false, setMultiplier: 1, suggestedWeightKg: roundToPlate(last.weightKg), action: "hold" };
}

/**
 * 1-based week index of `at` relative to `anchor` (which must be the start of a
 * training week, i.e. the Saturday on/before the program start).
 */
export function weekIndex(anchor: Date, at: Date): number {
  const DAY = 86_400_000;
  const a = Date.UTC(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
  const b = Date.UTC(at.getFullYear(), at.getMonth(), at.getDate());
  return Math.floor((b - a) / (7 * DAY)) + 1;
}
