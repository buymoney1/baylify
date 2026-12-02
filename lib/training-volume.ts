/**
 * Weekly training-volume engine.
 *
 * Computes per-muscle weekly volume from a program's exercise prescriptions and
 * compares it to evidence-informed targets that scale with goal, experience,
 * number of training days and muscle priority.
 *
 * Direct sets count fully; sets where a muscle is only a synergist count as a
 * fraction (never equal to a direct set). This is the number the generator uses
 * to decide how much extra work a muscle needs, and the validator uses to make
 * sure no muscle is starved or absurdly overloaded.
 *
 * PURE module — no prisma import.
 */
import type { ExperienceLevel, FitnessGoal, MuscleGroup } from "@prisma/client";
import type { MovementPattern } from "./exercise-taxonomy";
import { isCompoundPattern } from "./exercise-taxonomy";
import { muscleFa } from "./labels";

export type VolumeExercise = {
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  sets: number;
  isCompound: boolean;
  pattern: MovementPattern;
};

export type MuscleVolume = {
  /** Full working sets where this muscle is the prime mover. */
  direct: number;
  /** Weighted sets where this muscle is only a synergist. */
  indirect: number;
  /** direct + indirect. */
  total: number;
  /** Training sessions that include this muscle (directly or indirectly). */
  sessions: number;
};

/** How much a synergist set contributes to a muscle. */
export function indirectWeight(ex: Pick<VolumeExercise, "isCompound" | "pattern">): number {
  if (ex.isCompound && isCompoundPattern(ex.pattern)) return 0.5;
  if (ex.isCompound) return 0.5;
  return 0.25;
}

/**
 * Aggregate weekly volume. `sessions` is a list of sessions, each a list of the
 * exercises performed in that session — sessions let us count frequency /
 * spacing rather than only total sets.
 */
export function computeMuscleVolume(sessions: VolumeExercise[][]): Map<MuscleGroup, MuscleVolume> {
  const map = new Map<MuscleGroup, MuscleVolume>();
  const ensure = (m: MuscleGroup): MuscleVolume => {
    let v = map.get(m);
    if (!v) {
      v = { direct: 0, indirect: 0, total: 0, sessions: 0 };
      map.set(m, v);
    }
    return v;
  };

  for (const session of sessions) {
    const touched = new Set<MuscleGroup>();
    for (const ex of session) {
      for (const m of ex.primaryMuscles) {
        const v = ensure(m);
        v.direct += ex.sets;
        v.total += ex.sets;
        touched.add(m);
      }
      const w = indirectWeight(ex);
      for (const m of ex.secondaryMuscles) {
        const v = ensure(m);
        v.indirect += ex.sets * w;
        v.total += ex.sets * w;
        touched.add(m);
      }
    }
    for (const m of touched) ensure(m).sessions += 1;
  }

  for (const v of map.values()) {
    v.direct = round1(v.direct);
    v.indirect = round1(v.indirect);
    v.total = round1(v.total);
  }
  return map;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export type VolumeTarget = { min: number; target: number; max: number };

const GOAL_BASE: Record<FitnessGoal, { target: number; min: number; max: number }> = {
  MUSCLE_GAIN: { target: 14, min: 8, max: 22 },
  STRENGTH: { target: 10, min: 5, max: 16 },
  FAT_LOSS: { target: 11, min: 6, max: 18 },
  GENERAL_FITNESS: { target: 10, min: 6, max: 16 },
  ENDURANCE: { target: 14, min: 8, max: 24 },
  MAINTENANCE: { target: 8, min: 4, max: 14 },
  PERFORMANCE: { target: 12, min: 6, max: 18 },
  SKILL_DEVELOPMENT: { target: 10, min: 5, max: 16 },
};

/** Per-muscle scaling so small muscles aren't held to chest/back volume. */
const MUSCLE_FACTOR: Partial<Record<MuscleGroup, number>> = {
  CHEST: 1.0,
  LATS: 1.05,
  UPPER_BACK: 1.0,
  LOWER_BACK: 0.4,
  TRAPS: 0.55,
  SHOULDERS: 0.9,
  FRONT_DELTS: 0.6,
  SIDE_DELTS: 0.7,
  REAR_DELTS: 0.6,
  BICEPS: 0.75,
  TRICEPS: 0.75,
  FOREARMS: 0.5,
  QUADRICEPS: 1.05,
  HAMSTRINGS: 0.9,
  GLUTES: 1.0,
  CALVES: 0.65,
  ABS: 0.6,
  OBLIQUES: 0.5,
  HIP_FLEXORS: 0.4,
  ADDUCTORS: 0.45,
  ABDUCTORS: 0.45,
  SERRATUS: 0.4,
  FULL_BODY: 0.8,
};

const EXPERIENCE_FACTOR: Record<string, number> = {
  BEGINNER: 0.72,
  INTERMEDIATE: 1.0,
  ADVANCED: 1.2,
};

export type TargetContext = {
  goal: FitnessGoal;
  experience: ExperienceLevel | null;
  days: number;
  /** Muscles the user wants to prioritise. */
  focus?: Set<MuscleGroup>;
};

export function volumeTarget(muscle: MuscleGroup, ctx: TargetContext): VolumeTarget {
  const base = GOAL_BASE[ctx.goal] ?? GOAL_BASE.GENERAL_FITNESS;
  const exp = (ctx.experience && EXPERIENCE_FACTOR[ctx.experience]) || 1.0;
  const daysFactor = clamp(1 + (ctx.days - 3) * 0.08, 0.85, 1.25);
  const muscleFactor = MUSCLE_FACTOR[muscle] ?? 0.7;
  const focusFactor = ctx.focus?.has(muscle) ? 1.3 : 1.0;
  const scale = exp * daysFactor * muscleFactor * focusFactor;
  return {
    target: Math.round(base.target * scale),
    min: Math.max(3, Math.round(base.min * scale)),
    max: Math.round(base.max * scale),
  };
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/** Compact Persian summary used in generationNotes and reports. */
export function volumeSummary(vol: Map<MuscleGroup, MuscleVolume>): string {
  const parts: string[] = [];
  for (const [m, v] of [...vol.entries()].sort((a, b) => b[1].total - a[1].total)) {
    parts.push(`${muscleFa(m)} ${v.total}`);
  }
  return parts.join("، ");
}
