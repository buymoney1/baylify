import {
  CATEGORY_LABELS,
  DIFFICULTY_LABELS,
  EQUIPMENT_LABELS,
  MUSCLE_LABELS,
} from "@/lib/exercises";

/**
 * Shared shape of the workout-tracking DTO plus the pure builders that turn
 * Prisma session rows into it. Kept framework-agnostic (no Prisma client, no
 * `next/cache`) so both the server page/actions and the client tracker can share
 * one definition — this removes the previous duplication between the page and
 * the "add exercise" flow.
 */

export type SetTypeValue =
  | "WARMUP"
  | "NORMAL"
  | "DROP"
  | "REST_PAUSE"
  | "AMRAP"
  | "FAILURE"
  | "HOLD";

export type SetDto = {
  setNumber: number;
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
  isCompleted: boolean;
  setType: SetTypeValue;
};

export type ExerciseInfo = {
  name: string;
  nameFa: string | null;
  slug: string;
  gifUrl: string | null;
  imageUrl: string | null;
  primaryMuscles: string;
  secondaryMuscles: string;
  equipment: string;
  category: string;
  difficulty: string | null;
  instructionText: string | null;
  steps: string[];
};

export type ExDto = {
  sessionExerciseId: string;
  order: number;
  name: string;
  slug: string;
  targetSets: number;
  repMin: number | null;
  repMax: number | null;
  restSeconds: number;
  note: string | null;
  weightUnit: "KG" | "LB";
  sets: SetDto[];
  info: ExerciseInfo;
};

export type SessionDto = {
  id: string;
  title: string;
  startedAt: string | null;
  exercises: ExDto[];
};

/** Structural input matching the included Prisma session-exercise payload. */
export type SessionExerciseInput = {
  id: string;
  order: number;
  targetSets: number | null;
  targetRepMin: number | null;
  targetRepMax: number | null;
  restSeconds: number;
  notes: string | null;
  exercise: {
    name: string;
    nameFa: string | null;
    slug: string;
    gifUrl: string | null;
    imageUrl: string | null;
    primaryMuscles: string[];
    secondaryMuscles: string[];
    equipment: string[];
    category: string;
    difficulty: string | null;
    instructions: unknown;
    instructionSteps: unknown;
  };
  sets: Array<{
    setNumber: number;
    weightKg: number | null;
    reps: number | null;
    rir: number | null;
    isCompleted: boolean;
    setType: string;
  }>;
};

const muscleLabel = (m: string) => (MUSCLE_LABELS as Record<string, string>)[m] ?? m;
const equipmentLabel = (e: string) => (EQUIPMENT_LABELS as Record<string, string>)[e] ?? e;
const categoryLabel = (c: string) => (CATEGORY_LABELS as Record<string, string>)[c] ?? c;
const difficultyLabel = (d: string) => (DIFFICULTY_LABELS as Record<string, string>)[d] ?? d;

export function toSessionExerciseDto(
  se: SessionExerciseInput,
  weightUnit: "KG" | "LB",
): ExDto {
  const instructions = (se.exercise.instructions ?? {}) as Record<string, unknown>;
  const steps = (se.exercise.instructionSteps ?? {}) as Record<string, unknown>;
  const instructionText =
    typeof instructions.fa === "string" && instructions.fa.trim()
      ? instructions.fa
      : typeof instructions.en === "string" && instructions.en.trim()
        ? instructions.en
        : null;
  const stepSource = Array.isArray(steps.fa) ? steps.fa : Array.isArray(steps.en) ? steps.en : [];
  const stepList = (stepSource as unknown[]).filter((s): s is string => typeof s === "string");

  return {
    sessionExerciseId: se.id,
    order: se.order,
    name: se.exercise.nameFa ?? se.exercise.name,
    slug: se.exercise.slug,
    targetSets: se.targetSets ?? (se.sets.length || 3),
    repMin: se.targetRepMin,
    repMax: se.targetRepMax,
    restSeconds: se.restSeconds,
    note: se.notes,
    weightUnit,
    sets: se.sets.map((s) => ({
      setNumber: s.setNumber,
      weightKg: s.weightKg,
      reps: s.reps,
      rir: s.rir,
      isCompleted: s.isCompleted,
      setType: s.setType as SetTypeValue,
    })),
    info: {
      name: se.exercise.name,
      nameFa: se.exercise.nameFa,
      slug: se.exercise.slug,
      gifUrl: se.exercise.gifUrl,
      imageUrl: se.exercise.imageUrl,
      primaryMuscles: se.exercise.primaryMuscles.map(muscleLabel).join("، "),
      secondaryMuscles: se.exercise.secondaryMuscles.map(muscleLabel).join("، "),
      equipment: se.exercise.equipment.map(equipmentLabel).join("، "),
      category: categoryLabel(se.exercise.category),
      difficulty: se.exercise.difficulty ? difficultyLabel(se.exercise.difficulty) : null,
      instructionText,
      steps: stepList,
    },
  };
}

export function buildSessionDto(
  session: {
    id: string;
    title: string;
    startedAt: Date | null;
    exercises: SessionExerciseInput[];
  },
  unitByOrder: Map<number, "KG" | "LB">,
): SessionDto {
  return {
    id: session.id,
    title: session.title,
    startedAt: session.startedAt ? session.startedAt.toISOString() : null,
    exercises: session.exercises.map((se) =>
      toSessionExerciseDto(se, unitByOrder.get(se.order) ?? "KG"),
    ),
  };
}
