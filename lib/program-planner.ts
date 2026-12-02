/**
 * Pure program planner — the entire selection/validation pipeline, with NO
 * database access. `program-generator.ts` gathers the profile + exercise pool
 * and hands them here; keeping planning pure lets the decision logic be tested
 * directly against synthetic profiles and inspected for real output.
 */
import type {
  EquipmentType,
  Exercise,
  ExerciseCategory,
  ExperienceLevel,
  FitnessGoal,
  MuscleGroup,
  PainArea,
  SplitType,
  TrainingType,
} from "@prisma/client";
import type { Weekday } from "./training-days";
import {
  deriveDifficulty,
  derivePattern,
  difficultyLevel,
  equipmentSatisfied,
  injuryVerdict,
  isLegPattern,
  isOlympicLift,
  isPullPattern,
  isPushPattern,
  isUnilateral,
  isUnorthodox,
  maxDifficultyFor,
  type DerivedDifficulty,
  type MovementPattern,
} from "./exercise-taxonomy";
import {
  computeMuscleVolume,
  type MuscleVolume,
  type VolumeExercise,
} from "./training-volume";
import {
  estimateSessionMinutes,
  validateProgram,
  type DraftExercise,
  type ValidationResult,
} from "./program-validator";

export type PoolExercise = Pick<
  Exercise,
  | "id"
  | "name"
  | "nameFa"
  | "slug"
  | "primaryMuscles"
  | "secondaryMuscles"
  | "equipment"
  | "category"
  | "isBodyweight"
  | "isCalisthenics"
  | "isCompound"
  | "isUnilateral"
>;

type Candidate = {
  ex: PoolExercise;
  pattern: MovementPattern;
  difficulty: DerivedDifficulty;
  /** Higher = gentler / more stable (injury-aware preference). */
  stability: number;
  /** Worst injury verdict for this movement across the user's injuries. */
  caution: boolean;
};

type Slot = "PUSH" | "PULL" | "LEG" | "CORE";
type DayTemplate = { kind: string; muscles: MuscleGroup[] };

export type GoalProfile = { sets: number; repMin: number; repMax: number; rest: number; rir: number };

export type PlanInput = {
  pool: PoolExercise[];
  trainingType: TrainingType;
  goal: FitnessGoal;
  experience: ExperienceLevel | null;
  movementRestriction: boolean;
  days: number;
  weekdays: Weekday[];
  preferredSplit: SplitType;
  focus: Set<MuscleGroup>;
  equipment: Set<EquipmentType>;
  durationMin: number;
  injuryAreas: PainArea[];
};

export type PlanDay = {
  dayNumber: number;
  weekday: Weekday;
  kind: string;
  muscles: MuscleGroup[];
  exercises: DraftExercise[];
};

export type PlanOutput = {
  split: SplitType;
  splitNote: string | null;
  plan: PlanDay[];
  validation: ValidationResult;
  weeklyVolume: Map<MuscleGroup, MuscleVolume>;
  cautions: string[];
  prescription: GoalProfile;
};

// Movements that should never be auto-scheduled as working sets.
const NON_WORKING: ExerciseCategory[] = ["STRETCH", "MOBILITY", "CARDIO", "WARMUP", "REHAB"];
const NON_WORKING_NAME =
  /(stretch|mobility|yoga|\bpose\b|circular|circles?|toe touch|\btwist\b|\bwall\b|\bbalance\b|air bike|jumping jack|\bmarch\b|rotation|\bscissor|heel toucher|side bend)/i;

const EQUIP_RANK: Partial<Record<EquipmentType, number>> = {
  BARBELL: 5,
  DUMBBELL: 5,
  MACHINE: 4,
  SMITH_MACHINE: 4,
  CABLE: 4,
  KETTLEBELL: 3,
  PULL_UP_BAR: 2,
  PARALLEL_BARS: 2,
  RESISTANCE_BAND: 2,
  BODYWEIGHT: 1,
};

// Minimal duplicate of the group-expansion map to keep this module prisma-free.
const MUSCLE_GROUPS: Partial<Record<MuscleGroup, MuscleGroup[]>> = {
  CHEST: ["CHEST", "UPPER_CHEST", "LOWER_CHEST"],
  BACK: ["BACK", "LATS", "UPPER_BACK", "LOWER_BACK"],
  SHOULDERS: ["SHOULDERS", "FRONT_DELTS", "SIDE_DELTS", "REAR_DELTS"],
  ABS: ["ABS", "OBLIQUES"],
  QUADRICEPS: ["QUADRICEPS", "HIP_FLEXORS"],
};

const UPPER: MuscleGroup[] = ["CHEST", "LATS", "UPPER_BACK", "SHOULDERS", "BICEPS", "TRICEPS"];
const LOWER: MuscleGroup[] = ["QUADRICEPS", "HAMSTRINGS", "GLUTES", "CALVES", "ABS"];
const PUSH: MuscleGroup[] = ["CHEST", "SHOULDERS", "TRICEPS"];
const PULL: MuscleGroup[] = ["LATS", "UPPER_BACK", "TRAPS", "BICEPS"];
const LEGS: MuscleGroup[] = ["QUADRICEPS", "HAMSTRINGS", "GLUTES", "CALVES", "ABS"];
const FULL: MuscleGroup[] = [
  "CHEST",
  "LATS",
  "UPPER_BACK",
  "QUADRICEPS",
  "HAMSTRINGS",
  "GLUTES",
  "SHOULDERS",
  "BICEPS",
  "TRICEPS",
  "CALVES",
  "ABS",
];
const CORE: MuscleGroup[] = ["ABS", "OBLIQUES"];
const ARMS: MuscleGroup[] = ["BICEPS", "TRICEPS"];
const SHOULDERS_DAY: MuscleGroup[] = ["SHOULDERS", "TRAPS", "REAR_DELTS"];
const CHEST_DAY: MuscleGroup[] = ["CHEST", "TRICEPS"];
const BACK_DAY: MuscleGroup[] = ["LATS", "UPPER_BACK", "BICEPS"];

const PUSH_MUS = new Set<MuscleGroup>(["CHEST", "UPPER_CHEST", "LOWER_CHEST", "SHOULDERS", "FRONT_DELTS", "SIDE_DELTS", "REAR_DELTS", "TRICEPS"]);
const PULL_MUS = new Set<MuscleGroup>(["BACK", "LATS", "UPPER_BACK", "TRAPS", "BICEPS", "FOREARMS"]);
const LEG_MUS = new Set<MuscleGroup>(["QUADRICEPS", "HAMSTRINGS", "GLUTES", "CALVES", "ADDUCTORS", "ABDUCTORS"]);
const CORE_MUS = new Set<MuscleGroup>(["ABS", "OBLIQUES", "HIP_FLEXORS"]);

export const GOAL_PROFILES: Record<FitnessGoal, GoalProfile> = {
  MUSCLE_GAIN: { sets: 4, repMin: 8, repMax: 12, rest: 90, rir: 2 },
  STRENGTH: { sets: 4, repMin: 4, repMax: 6, rest: 150, rir: 2 },
  FAT_LOSS: { sets: 3, repMin: 12, repMax: 15, rest: 60, rir: 1 },
  GENERAL_FITNESS: { sets: 3, repMin: 10, repMax: 12, rest: 75, rir: 2 },
  ENDURANCE: { sets: 3, repMin: 12, repMax: 20, rest: 45, rir: 1 },
  MAINTENANCE: { sets: 3, repMin: 8, repMax: 12, rest: 90, rir: 2 },
  PERFORMANCE: { sets: 4, repMin: 5, repMax: 8, rest: 120, rir: 2 },
  SKILL_DEVELOPMENT: { sets: 4, repMin: 5, repMax: 10, rest: 120, rir: 2 },
};

/** Goals where pure Olympic weightlifting / maximal-skill lifts are legitimate. */
const OLYMPIC_GOALS = new Set<FitnessGoal>(["STRENGTH", "PERFORMANCE", "SKILL_DEVELOPMENT"]);

/**
 * Role-based prescription (S&C coach model). A session's PRIMARY compound lift
 * gets heavier loads / longer rest; SECONDARY compounds and ISOLATION movements
 * get higher reps / shorter rest; CORE work is high-rep, short-rest and last.
 * This replaces the old one-size-fits-all prescription so sets/reps/rest vary
 * by the movement's role in the session rather than being identical everywhere.
 */
const COMPOUND_MAIN: Record<FitnessGoal, GoalProfile> = {
  MUSCLE_GAIN: { sets: 4, repMin: 6, repMax: 10, rest: 120, rir: 2 },
  STRENGTH: { sets: 4, repMin: 4, repMax: 6, rest: 150, rir: 2 },
  FAT_LOSS: { sets: 3, repMin: 8, repMax: 12, rest: 90, rir: 2 },
  GENERAL_FITNESS: { sets: 3, repMin: 8, repMax: 12, rest: 90, rir: 2 },
  ENDURANCE: { sets: 3, repMin: 12, repMax: 18, rest: 60, rir: 1 },
  MAINTENANCE: { sets: 3, repMin: 8, repMax: 12, rest: 90, rir: 2 },
  PERFORMANCE: { sets: 4, repMin: 5, repMax: 8, rest: 120, rir: 2 },
  SKILL_DEVELOPMENT: { sets: 4, repMin: 5, repMax: 8, rest: 120, rir: 2 },
};
const COMPOUND_SECONDARY: Record<FitnessGoal, GoalProfile> = {
  MUSCLE_GAIN: { sets: 3, repMin: 8, repMax: 12, rest: 90, rir: 2 },
  STRENGTH: { sets: 3, repMin: 6, repMax: 8, rest: 120, rir: 2 },
  FAT_LOSS: { sets: 3, repMin: 10, repMax: 15, rest: 60, rir: 1 },
  GENERAL_FITNESS: { sets: 3, repMin: 10, repMax: 12, rest: 75, rir: 2 },
  ENDURANCE: { sets: 3, repMin: 12, repMax: 20, rest: 45, rir: 1 },
  MAINTENANCE: { sets: 3, repMin: 8, repMax: 12, rest: 75, rir: 2 },
  PERFORMANCE: { sets: 3, repMin: 6, repMax: 10, rest: 90, rir: 2 },
  SKILL_DEVELOPMENT: { sets: 3, repMin: 6, repMax: 10, rest: 90, rir: 2 },
};
const ISOLATION_PRESC: Record<FitnessGoal, GoalProfile> = {
  MUSCLE_GAIN: { sets: 3, repMin: 12, repMax: 15, rest: 60, rir: 1 },
  STRENGTH: { sets: 3, repMin: 8, repMax: 12, rest: 90, rir: 2 },
  FAT_LOSS: { sets: 3, repMin: 15, repMax: 20, rest: 45, rir: 1 },
  GENERAL_FITNESS: { sets: 3, repMin: 12, repMax: 15, rest: 60, rir: 1 },
  ENDURANCE: { sets: 3, repMin: 15, repMax: 20, rest: 40, rir: 1 },
  MAINTENANCE: { sets: 2, repMin: 12, repMax: 15, rest: 60, rir: 2 },
  PERFORMANCE: { sets: 3, repMin: 10, repMax: 12, rest: 75, rir: 2 },
  SKILL_DEVELOPMENT: { sets: 3, repMin: 10, repMax: 15, rest: 60, rir: 2 },
};
const CORE_PRESC: GoalProfile = { sets: 3, repMin: 12, repMax: 20, rest: 45, rir: 1 };

/** Adjust a base prescription's set count for experience and a tight time budget. */
function applySetModifier(p: GoalProfile, experience: ExperienceLevel | null, durationMin: number): GoalProfile {
  let sets = p.sets;
  if (experience === "BEGINNER") sets = Math.max(2, sets - 1);
  else if (experience === "ADVANCED") sets = Math.min(5, sets + 1);
  if (durationMin <= 35) sets = Math.max(2, sets - 1);
  return { ...p, sets };
}

type ExerciseRole = "main" | "secondary" | "isolation" | "core";

/** Tokenise an exercise name (Persian/English) for similarity checks. */
function nameTokens(s: string): Set<string> {
  return new Set(
    s
      .split(/[\s\u200c\-/]+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 1),
  );
}

/** Prescribe sets/reps/rest for one exercise based on its role in the session. */
function prescribeForRole(
  role: ExerciseRole,
  goal: FitnessGoal,
  experience: ExperienceLevel | null,
  durationMin: number,
): GoalProfile {
  const table =
    role === "main"
      ? COMPOUND_MAIN[goal]
      : role === "secondary"
        ? COMPOUND_SECONDARY[goal]
        : role === "core"
          ? CORE_PRESC
          : ISOLATION_PRESC[goal];
  return applySetModifier(table ?? CORE_PRESC, experience, durationMin);
}

function buildDayTemplates(split: SplitType, days: number): DayTemplate[] {
  const rep = (base: DayTemplate[]): DayTemplate[] =>
    Array.from({ length: days }, (_, i) => base[i % base.length]);

  let out: DayTemplate[];
  switch (split) {
    case "UPPER_LOWER": {
      out = rep([
        { kind: "UPPER", muscles: UPPER },
        { kind: "LOWER", muscles: LOWER },
      ]);
      if (days === 5) out[4] = { kind: "FULL", muscles: FULL };
      break;
    }
    case "PUSH_PULL_LEGS": {
      if (days <= 2) {
        out = [
          { kind: "UPPER", muscles: UPPER },
          { kind: "LOWER", muscles: LOWER },
        ].slice(0, days);
      } else if (days === 4) {
        out = [
          { kind: "PUSH", muscles: PUSH },
          { kind: "PULL", muscles: PULL },
          { kind: "LEGS", muscles: LEGS },
          { kind: "UPPER", muscles: UPPER },
        ];
      } else if (days === 5) {
        out = [
          { kind: "PUSH", muscles: PUSH },
          { kind: "PULL", muscles: PULL },
          { kind: "LEGS", muscles: LEGS },
          { kind: "UPPER", muscles: UPPER },
          { kind: "LOWER", muscles: LOWER },
        ];
      } else {
        out = rep([
          { kind: "PUSH", muscles: PUSH },
          { kind: "PULL", muscles: PULL },
          { kind: "LEGS", muscles: LEGS },
        ]);
      }
      break;
    }
    case "BRO_SPLIT": {
      if (days <= 2) {
        out = [
          { kind: "UPPER", muscles: UPPER },
          { kind: "LOWER", muscles: LOWER },
        ].slice(0, days);
      } else if (days === 3) {
        out = [
          { kind: "CHEST", muscles: CHEST_DAY },
          { kind: "BACK", muscles: BACK_DAY },
          { kind: "LEGS", muscles: [...LEGS, "SHOULDERS"] as MuscleGroup[] },
        ];
      } else if (days === 4) {
        out = [
          { kind: "CHEST", muscles: CHEST_DAY },
          { kind: "BACK", muscles: BACK_DAY },
          { kind: "LEGS", muscles: LEGS },
          { kind: "SHOULDERS", muscles: [...SHOULDERS_DAY, "ABS"] as MuscleGroup[] },
        ];
      } else {
        out = rep([
          { kind: "CHEST", muscles: CHEST_DAY },
          { kind: "BACK", muscles: BACK_DAY },
          { kind: "SHOULDERS", muscles: SHOULDERS_DAY },
          { kind: "LEGS", muscles: LEGS },
          { kind: "ARMS", muscles: ARMS },
        ]);
        if (days === 6) out[5] = { kind: "CORE", muscles: CORE };
      }
      break;
    }
    case "SKILL_BASED": {
      if (days <= 2) {
        out = [
          { kind: "UPPER", muscles: UPPER },
          { kind: "LOWER", muscles: LOWER },
        ].slice(0, days);
      } else if (days === 3) {
        out = [
          { kind: "UPPER", muscles: UPPER },
          { kind: "LOWER", muscles: LOWER },
          { kind: "CORE", muscles: CORE },
        ];
      } else {
        out = rep([
          { kind: "PUSH", muscles: PUSH },
          { kind: "PULL", muscles: PULL },
          { kind: "LEGS", muscles: LEGS },
          { kind: "CORE", muscles: CORE },
        ]);
      }
      break;
    }
    case "FULL_BODY":
    default:
      out = rep([{ kind: "FULL", muscles: FULL }]);
      break;
  }

  // A 7-day program must not be seven hard sessions.
  if (days >= 7) out[days - 1] = { kind: "CORE", muscles: CORE };
  return out;
}

export function dayTitle(muscles: MuscleGroup[], kind?: string): string {
  // Kind-aware titles give precise, non-generic day names (PPL push ≠ "بالاتنه").
  const KIND_TITLE: Record<string, string> = {
    PUSH: "پرس: سینه، سرشانه و پشت‌بازو",
    PULL: "کشش: پشت، زیربغل و جلو‌بازو",
    LEGS: "پا: چهارسر، همسترینگ و باسن",
    LOWER: "پایین‌تنه",
    UPPER: "بالاتنه",
    FULL: "تمام بدن",
    CHEST: "سینه و پشت‌بازو",
    BACK: "پشت و جلو‌بازو",
    SHOULDERS: "سرشانه",
    ARMS: "بازو",
    CORE: "شکم و مرکز بدن",
  };
  if (kind && KIND_TITLE[kind]) return KIND_TITLE[kind];

  const map: Record<string, string> = {
    CHEST: "سینه",
    BACK: "پشت",
    LATS: "زیربغل",
    UPPER_BACK: "بالای پشت",
    SHOULDERS: "سرشانه",
    BICEPS: "جلو بازو",
    TRICEPS: "پشت بازو",
    QUADRICEPS: "پا",
    HAMSTRINGS: "همسترینگ",
    GLUTES: "باسن",
    CALVES: "ساق",
    ABS: "شکم",
    OBLIQUES: "پهلو",
  };
  const upperSet = new Set<MuscleGroup>(UPPER);
  const lowerSet = new Set<MuscleGroup>(LOWER);
  if (muscles.every((m) => upperSet.has(m))) return "بالاتنه";
  if (muscles.every((m) => lowerSet.has(m))) return "پایین‌تنه";
  const labels = Array.from(new Set(muscles.map((m) => map[m] ?? ""))).filter(Boolean);
  if (labels.length >= 4) return "تمام بدن";
  return labels.slice(0, 2).join(" و ") || "تمرین";
}

export function resolveSplit(
  requested: SplitType,
  days: number,
  goal: FitnessGoal,
  experience: ExperienceLevel | null,
): { split: SplitType; note: string | null } {
  if (requested !== "AUTO" && requested !== "CUSTOM") return { split: requested, note: null };
  const note =
    requested === "CUSTOM"
      ? "برنامه سفارشی هنوز قابل تعریف نیست؛ از الگوی خودکار استفاده شد."
      : null;
  const strengthish = goal === "STRENGTH" || goal === "PERFORMANCE" || goal === "SKILL_DEVELOPMENT";
  const hypertrophy = goal === "MUSCLE_GAIN";
  if (days <= 3) return { split: "FULL_BODY", note };
  if (days === 4) return { split: "UPPER_LOWER", note };
  if (days === 5) {
    if (experience === "BEGINNER") return { split: "UPPER_LOWER", note };
    return { split: strengthish || hypertrophy ? "PUSH_PULL_LEGS" : "UPPER_LOWER", note };
  }
  return { split: "PUSH_PULL_LEGS", note };
}

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function matchesSlot(pattern: MovementPattern, slot: Slot): boolean {
  if (slot === "PUSH") return isPushPattern(pattern);
  if (slot === "PULL") return isPullPattern(pattern);
  if (slot === "LEG") return isLegPattern(pattern);
  return pattern === "CORE";
}

export function planProgram(input: PlanInput): PlanOutput {
  const { goal, experience, days, equipment: equip, focus, durationMin, injuryAreas } = input;
  const calisthenicsOnly = input.trainingType === "CALISTHENICS";
  const { split, note: splitNote } = resolveSplit(input.preferredSplit, days, goal, experience);

  const maxDiff = maxDifficultyFor(experience, input.movementRestriction);
  const cautions = new Set<string>();
  const byMuscle = new Map<MuscleGroup, Candidate[]>();

  for (const ex of input.pool) {
    if (NON_WORKING.includes(ex.category)) continue;
    if (NON_WORKING_NAME.test(`${ex.name} ${ex.nameFa ?? ""}`)) continue;
    if (calisthenicsOnly && !(ex.isCalisthenics || ex.isBodyweight)) continue;
    if (!equipmentSatisfied(ex, equip)) continue;
    // Olympic / maximal-skill lifts only for skill/performance/strength goals.
    if (!OLYMPIC_GOALS.has(goal) && isOlympicLift(ex)) continue;

    const pattern = derivePattern(ex);
    const difficulty = deriveDifficulty(ex);
    if (difficultyLevel(difficulty) > maxDiff) continue;

    const verdict = injuryVerdict(ex, injuryAreas);
    if (verdict.level === "blocked") continue;
    if (verdict.level === "caution") for (const r of verdict.reasons) cautions.add(r);

    const candidate: Candidate = {
      ex,
      pattern,
      difficulty,
      stability: verdict.stability,
      caution: verdict.level === "caution",
    };
    for (const m of ex.primaryMuscles) {
      const list = byMuscle.get(m) ?? [];
      list.push(candidate);
      byMuscle.set(m, list);
    }
  }
  for (const [parent, members] of Object.entries(MUSCLE_GROUPS) as [MuscleGroup, MuscleGroup[]][]) {
    const bucket = new Map<string, Candidate>();
    for (const c of byMuscle.get(parent) ?? []) bucket.set(c.ex.id, c);
    for (const m of members) for (const c of byMuscle.get(m) ?? []) bucket.set(c.ex.id, c);
    byMuscle.set(parent, [...bucket.values()]);
  }

  const prescription = applySetModifier(COMPOUND_MAIN[goal] ?? GOAL_PROFILES.GENERAL_FITNESS, experience, durationMin);
  // Budget using the average cost of a main vs. secondary compound so dayCount is
  // realistic (main lift is heavier, the rest of the session is lighter).
  const mainMin = prescription.sets * (prescription.rest / 60 + 0.75) + 0.5;
  const secP = applySetModifier(COMPOUND_SECONDARY[goal] ?? GOAL_PROFILES.GENERAL_FITNESS, experience, durationMin);
  const secMin = secP.sets * (secP.rest / 60 + 0.75) + 0.5;
  const perExerciseMin = (mainMin + secMin) / 2;
  const maxCount = (kind: string): number => (kind === "CORE" ? 4 : kind === "FULL" ? 9 : 8);
  const minCount = durationMin <= 40 ? 3 : 4;
  const dayCount = (kind: string): number =>
    clampInt(Math.floor((durationMin - 8) / perExerciseMin), minCount, maxCount(kind));

  const weeklyMuscleCount = new Map<MuscleGroup, number>();
  const usage = new Map<string, number>();

  const hasInjuries = injuryAreas.length > 0;

  const scoreCandidate = (
    c: Candidate,
    dayMuscleCount: Map<MuscleGroup, number>,
    dayPatternCount: Map<MovementPattern, number>,
    dayChosen: Candidate[],
  ): number => {
    let s = 0;
    if (c.ex.isCompound) s += 6;
    // Best available kit for this movement, not just the first entry.
    let equipRank = 0;
    for (const e of c.ex.equipment) equipRank = Math.max(equipRank, EQUIP_RANK[e] ?? 0);
    s += equipRank;
    s += difficultyLevel(c.difficulty) >= maxDiff ? 2 : 1;
    // Focus applies when ANY primary mover is a prioritised muscle.
    if (c.ex.primaryMuscles.some((m) => focus.has(m))) s += 5;
    s -= (usage.get(c.ex.id) ?? 0) * 5;
    // Balance the whole primary set within the day, not just the first muscle.
    let dayOverload = 0;
    for (const m of c.ex.primaryMuscles) dayOverload += dayMuscleCount.get(m) ?? 0;
    s -= dayOverload * 4;
    // Avoid stacking the same movement pattern back-to-back in one session.
    s -= (dayPatternCount.get(c.pattern) ?? 0) * 4;
    // Avoid near-duplicate movements (e.g. two pullover variants) in one session:
    // when another chosen exercise shares BOTH a primary muscle and most name tokens.
    const cTokens = nameTokens(c.ex.nameFa ?? c.ex.name);
    for (const o of dayChosen) {
      if (!c.ex.primaryMuscles.some((m) => o.ex.primaryMuscles.includes(m))) continue;
      const oTokens = nameTokens(o.ex.nameFa ?? o.ex.name);
      let shared = 0;
      for (const t of oTokens) if (cTokens.has(t)) shared += 1;
      if (shared >= 3) s -= 10;
      else if (shared >= 2) s -= 5;
    }
    // Strongly deprioritise off-target / unorthodox dataset entries.
    if (isUnorthodox(c.ex)) s -= 14;
    // Single-arm ISOLATION work is often an odd/awkward dataset angle; prefer
    // bilateral isolation while keeping unilateral compounds (lunge, split squat).
    if (!c.ex.isCompound && isUnilateral(c.ex)) s -= 4;
    // Near an injury, prefer brace-friendly, low-shear movements.
    if (hasInjuries) {
      s += c.stability * 1.5;
      if (c.caution) s -= 3;
    }
    return s;
  };

  const pickCandidate = (
    list: Candidate[],
    used: Set<string>,
    slot: Slot | "ANY",
    dayMuscleCount: Map<MuscleGroup, number>,
    dayPatternCount: Map<MovementPattern, number>,
    dayChosen: Candidate[],
    cap: number,
  ): Candidate | null => {
    let best: Candidate | null = null;
    let bestScore = -Infinity;
    const consider = (c: Candidate) => {
      if (used.has(c.ex.id)) return;
      if (slot !== "ANY" && !matchesSlot(c.pattern, slot)) return;
      const s = scoreCandidate(c, dayMuscleCount, dayPatternCount, dayChosen);
      if (s > bestScore) {
        bestScore = s;
        best = c;
      }
    };
    for (const c of list) {
      const allCapped =
        c.ex.primaryMuscles.length > 0 &&
        c.ex.primaryMuscles.every((m) => (dayMuscleCount.get(m) ?? 0) >= cap);
      if (allCapped) continue;
      consider(c);
    }
    if (best) return best;
    for (const c of list) consider(c);
    return best;
  };

  const unionPool = (muscles: MuscleGroup[]): Candidate[] => {
    const map = new Map<string, Candidate>();
    for (const m of muscles) for (const c of byMuscle.get(m) ?? []) map.set(c.ex.id, c);
    return [...map.values()];
  };

  const inc = (
    c: Candidate,
    dayMuscleCount: Map<MuscleGroup, number>,
    dayPatternCount: Map<MovementPattern, number>,
  ) => {
    for (const m of c.ex.primaryMuscles) {
      dayMuscleCount.set(m, (dayMuscleCount.get(m) ?? 0) + 1);
      weeklyMuscleCount.set(m, (weeklyMuscleCount.get(m) ?? 0) + 1);
    }
    dayPatternCount.set(c.pattern, (dayPatternCount.get(c.pattern) ?? 0) + 1);
    usage.set(c.ex.id, (usage.get(c.ex.id) ?? 0) + 1);
  };

  const toDraft = (c: Candidate, role: ExerciseRole): DraftExercise => {
    const p = prescribeForRole(role, goal, experience, durationMin);
    return {
      exerciseId: c.ex.id,
      name: c.ex.nameFa ?? c.ex.name,
      sets: p.sets,
      repMin: p.repMin,
      repMax: p.repMax,
      restSeconds: p.rest,
      primaryMuscles: c.ex.primaryMuscles,
      secondaryMuscles: c.ex.secondaryMuscles,
      isCompound: c.ex.isCompound,
      pattern: c.pattern,
      equipment: c.ex.equipment,
      isBodyweight: c.ex.isBodyweight,
      isCalisthenics: c.ex.isCalisthenics,
    };
  };

  const buildDay = (tmpl: DayTemplate): DraftExercise[] => {
    const count = dayCount(tmpl.kind);
    const used = new Set<string>();
    const dayMuscleCount = new Map<MuscleGroup, number>();
    const dayPatternCount = new Map<MovementPattern, number>();
    const chosen: Candidate[] = [];

    const required: Slot[] = [];
    if (tmpl.muscles.some((m) => PUSH_MUS.has(m))) required.push("PUSH");
    if (tmpl.muscles.some((m) => PULL_MUS.has(m))) required.push("PULL");
    if (tmpl.muscles.some((m) => LEG_MUS.has(m))) required.push("LEG");
    if (tmpl.muscles.some((m) => CORE_MUS.has(m))) required.push("CORE");

    for (const slot of required) {
      if (chosen.length >= count) break;
      const c = pickCandidate(unionPool(tmpl.muscles), used, slot, dayMuscleCount, dayPatternCount, chosen, 2);
      if (c) {
        chosen.push(c);
        used.add(c.ex.id);
        inc(c, dayMuscleCount, dayPatternCount);
      }
    }

    const exhausted = new Set<MuscleGroup>();
    let guard = 0;
    while (chosen.length < count && exhausted.size < tmpl.muscles.length && guard < count * 8) {
      guard += 1;
      let muscle: MuscleGroup | null = null;
      let mc = Infinity;
      for (const m of tmpl.muscles) {
        if (exhausted.has(m)) continue;
        const c = weeklyMuscleCount.get(m) ?? 0;
        if (c < mc) {
          mc = c;
          muscle = m;
        }
      }
      if (!muscle) break;
      const c = pickCandidate(byMuscle.get(muscle) ?? [], used, "ANY", dayMuscleCount, dayPatternCount, chosen, 2);
      if (!c) {
        exhausted.add(muscle);
        continue;
      }
      chosen.push(c);
      used.add(c.ex.id);
      inc(c, dayMuscleCount, dayPatternCount);
    }

    // --- Coach-style session ordering ---------------------------------------
    // main compound → other compounds → isolation → core (always last).
    const isCoreC = (c: Candidate) => c.pattern === "CORE";
    const isIsoC = (c: Candidate) => !isCoreC(c) && (!c.ex.isCompound || c.pattern === "ISOLATION");
    const compounds = chosen.filter((c) => !isCoreC(c) && !isIsoC(c));
    const isolations = chosen.filter(isIsoC);
    const cores = chosen.filter(isCoreC);

    const mainRank = (c: Candidate): number => {
      let r = 0;
      if (c.ex.primaryMuscles.some((m) => focus.has(m))) r -= 6;
      if (["SQUAT", "HINGE", "LUNGE", "PUSH_H", "PUSH_V", "PULL_V", "PULL_H"].includes(c.pattern)) r -= 2;
      r -= difficultyLevel(c.difficulty);
      r -= c.stability * 0.1;
      return r;
    };
    const isoRank = (c: Candidate): number =>
      (c.ex.primaryMuscles.some((m) => focus.has(m)) ? -2 : 0) - difficultyLevel(c.difficulty) * 0.1;

    compounds.sort((a, b) => mainRank(a) - mainRank(b));
    isolations.sort((a, b) => isoRank(a) - isoRank(b));

    const ordered = [...compounds, ...isolations, ...cores];
    const roles = new Map<string, ExerciseRole>();
    compounds.forEach((c, i) => roles.set(c.ex.id, i === 0 ? "main" : "secondary"));
    for (const c of isolations) roles.set(c.ex.id, "isolation");
    for (const c of cores) roles.set(c.ex.id, "core");

    const exercises = ordered.map((c) => toDraft(c, roles.get(c.ex.id) ?? "secondary"));

    const floor = Math.min(minCount, exercises.length);
    while (exercises.length > floor && estimateSessionMinutes(exercises) > durationMin * 1.05) {
      exercises.pop();
    }
    return exercises;
  };

  const templates = buildDayTemplates(split, days);
  const plan: PlanDay[] = [];
  for (let i = 0; i < templates.length; i += 1) {
    const tmpl = templates[i];
    const exercises = buildDay(tmpl);
    if (exercises.length === 0) continue;
    const weekday = input.weekdays[i] ?? ((i % 7) as Weekday);
    plan.push({ dayNumber: i + 1, weekday, kind: tmpl.kind, muscles: tmpl.muscles, exercises });
  }

  const validation = validateProgram({
    goal,
    experience,
    sessionsPerWeek: plan.length,
    durationMin,
    split,
    focus,
    blockedMuscles: new Set<MuscleGroup>(),
    equipment: equip,
    days: plan.map((d) => ({
      dayNumber: d.dayNumber,
      weekday: d.weekday,
      kind: d.kind,
      muscles: d.muscles,
      exercises: d.exercises,
    })),
  });

  const weeklyVolume = computeMuscleVolume(
    plan.map((d) =>
      d.exercises.map<VolumeExercise>((e) => ({
        primaryMuscles: e.primaryMuscles,
        secondaryMuscles: e.secondaryMuscles,
        sets: e.sets,
        isCompound: e.isCompound,
        pattern: e.pattern,
      })),
    ),
  );

  return {
    split,
    splitNote,
    plan,
    validation,
    weeklyVolume,
    cautions: [...cautions],
    prescription,
  };
}

export type SubstituteContext = {
  equipment: Set<EquipmentType>;
  injuryAreas: PainArea[];
  limit?: number;
};

/**
 * Rank logical substitutes for a target movement.
 *
 * A good substitute shares the movement pattern, trains at least one of the same
 * primary muscles, is executable with the user's kit, and does not aggravate an
 * active injury. It is a coaching aid (same joint action / muscle), not a
 * guarantee of equivalence.
 */
export function findSubstitutes(
  target: PoolExercise,
  pool: PoolExercise[],
  ctx: SubstituteContext,
): PoolExercise[] {
  const tPattern = derivePattern(target);
  const tPrim = new Set(target.primaryMuscles);
  const tSec = new Set(target.secondaryMuscles);
  const limit = ctx.limit ?? 8;
  const scored: { ex: PoolExercise; s: number }[] = [];

  for (const ex of pool) {
    if (ex.id === target.id) continue;
    if (NON_WORKING.includes(ex.category)) continue;
    if (NON_WORKING_NAME.test(`${ex.name} ${ex.nameFa ?? ""}`)) continue;
    if (!equipmentSatisfied(ex, ctx.equipment)) continue;

    const verdict = injuryVerdict(ex, ctx.injuryAreas);
    if (verdict.level === "blocked") continue;

    const p = derivePattern(ex);
    let s = 0;
    if (p === tPattern) s += 8;
    else if (
      (isPushPattern(p) && isPushPattern(tPattern)) ||
      (isPullPattern(p) && isPullPattern(tPattern)) ||
      (isLegPattern(p) && isLegPattern(tPattern))
    ) {
      s += 4;
    }

    let overlap = 0;
    for (const m of ex.primaryMuscles) {
      if (tPrim.has(m)) {
        s += 4;
        overlap += 1;
      } else if (tSec.has(m)) {
        s += 1;
      }
    }
    if (overlap === 0) s -= 6; // no shared prime mover → weak substitute
    if (ex.isCompound === target.isCompound) s += 2;
    if (verdict.level === "caution") s -= 3;
    s += verdict.stability * 0.5;
    if (isUnorthodox(ex)) s -= 6;

    if (s > 0) scored.push({ ex, s });
  }

  scored.sort((a, b) => b.s - a.s);
  return scored.slice(0, limit).map((x) => x.ex);
}
