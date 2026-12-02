/**
 * Program pre-activation validator.
 *
 * Runs against the fully-built in-memory draft BEFORE anything is written to the
 * database, so a program that fails these checks never becomes ACTIVE (and never
 * leaves the user without their previous program).
 *
 * It is deliberately real: hard errors block activation with traceable codes;
 * softer issues are surfaced as warnings and stored in the generation notes.
 *
 * PURE module — no prisma import.
 */
import type {
  EquipmentType,
  ExperienceLevel,
  FitnessGoal,
  MuscleGroup,
  SplitType,
} from "@prisma/client";
import type { MovementPattern } from "./exercise-taxonomy";
import { equipmentSatisfied } from "./exercise-taxonomy";
import { muscleFa } from "./labels";
import { computeMuscleVolume, volumeTarget, type MuscleVolume, type VolumeExercise } from "./training-volume";

export type DraftExercise = {
  exerciseId: string;
  name: string;
  sets: number;
  repMin: number | null;
  repMax: number | null;
  restSeconds: number;
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  isCompound: boolean;
  pattern: MovementPattern;
  equipment: EquipmentType[];
  isBodyweight: boolean;
  isCalisthenics: boolean;
};

export type DraftDay = {
  dayNumber: number;
  weekday: number | null;
  kind: string;
  muscles: MuscleGroup[];
  exercises: DraftExercise[];
};

export type DraftProgram = {
  goal: FitnessGoal;
  experience: ExperienceLevel | null;
  sessionsPerWeek: number;
  durationMin: number;
  split: SplitType;
  focus: Set<MuscleGroup>;
  blockedMuscles: Set<MuscleGroup>;
  equipment: Set<EquipmentType>;
  days: DraftDay[];
};

export type ValidationIssue = { code: string; message: string };

export type ValidationResult = {
  ok: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  volume: Map<MuscleGroup, MuscleVolume>;
  estimatedMinutes: number[];
};

const LEG_MUSCLES: MuscleGroup[] = ["QUADRICEPS", "HAMSTRINGS", "GLUTES"];
const UPPER_MAIN: MuscleGroup[] = ["CHEST", "LATS", "UPPER_BACK", "SHOULDERS"];

/** Real time model: warm-up + per-set work + rest + changeover. */
export function estimateSessionMinutes(exercises: DraftExercise[], warmupMin = 8): number {
  let total = warmupMin;
  for (const ex of exercises) {
    total += ex.sets * (ex.restSeconds / 60 + 0.75) + 0.5;
  }
  return Math.round(total);
}

function toVolumeExercise(ex: DraftExercise): VolumeExercise {
  return {
    primaryMuscles: ex.primaryMuscles,
    secondaryMuscles: ex.secondaryMuscles,
    sets: ex.sets,
    isCompound: ex.isCompound,
    pattern: ex.pattern,
  };
}

export function validateProgram(draft: DraftProgram): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  if (draft.days.length === 0) {
    errors.push({ code: "NO_DAYS", message: "برنامه هیچ روز تمرینی ندارد." });
    return { ok: false, errors, warnings, volume: new Map(), estimatedMinutes: [] };
  }

  const estimatedMinutes = draft.days.map((d) => estimateSessionMinutes(d.exercises));

  // 1) Every day must actually have exercises and fit the user's time budget.
  draft.days.forEach((day, i) => {
    if (day.exercises.length === 0) {
      errors.push({ code: "EMPTY_DAY", message: `روز ${day.dayNumber} هیچ حرکتی ندارد.` });
      return;
    }
    if (day.exercises.length < 3) {
      warnings.push({
        code: "FEW_EXERCISES",
        message: `روز ${day.dayNumber} فقط ${day.exercises.length} حرکت دارد.`,
      });
    }
    const est = estimatedMinutes[i];
    if (est > draft.durationMin * 1.35) {
      errors.push({
        code: "DAY_TOO_LONG",
        message: `زمان تخمینی روز ${day.dayNumber} (${est} دقیقه) از بودجه ${draft.durationMin} دقیقه بسیار بیشتر است.`,
      });
    } else if (est > draft.durationMin * 1.1) {
      warnings.push({
        code: "DAY_LONG",
        message: `زمان تخمینی روز ${day.dayNumber} (${est} دقیقه) کمی بیشتر از ${draft.durationMin} دقیقه است.`,
      });
    }
    // Equipment contract — should already be guaranteed by the generator.
    for (const ex of day.exercises) {
      const okEquip = equipmentSatisfied(
        {
          name: ex.name,
          category: "STRENGTH",
          primaryMuscles: ex.primaryMuscles,
          secondaryMuscles: ex.secondaryMuscles,
          equipment: ex.equipment,
          isCompound: ex.isCompound,
          isBodyweight: ex.isBodyweight,
          isCalisthenics: ex.isCalisthenics,
        },
        draft.equipment,
      );
      if (!okEquip) {
        errors.push({ code: "EQUIPMENT", message: `حرکت «${ex.name}» تجهیزات لازم را ندارد.` });
      }
      if (ex.primaryMuscles.some((m) => draft.blockedMuscles.has(m))) {
        errors.push({ code: "INJURY", message: `حرکت «${ex.name}» ناحیه آسیب‌دیده را درگیر می‌کند.` });
      }
    }
  });

  // 2) Weekly volume + coverage.
  const volume = computeMuscleVolume(draft.days.map((d) => d.exercises.map(toVolumeExercise)));

  const blocked = draft.blockedMuscles;
  const legsAllowed = LEG_MUSCLES.some((m) => !blocked.has(m));
  const legsCovered = LEG_MUSCLES.some((m) => (volume.get(m)?.total ?? 0) > 0);
  if (legsAllowed && !legsCovered) {
    errors.push({ code: "NO_LEGS", message: "هیچ تمرینی برای پایین‌تنه برنامه‌ریزی نشده است." });
  }

  const upperAllowed = UPPER_MAIN.some((m) => !blocked.has(m));
  const upperCovered = UPPER_MAIN.some((m) => (volume.get(m)?.total ?? 0) > 0);
  if (upperAllowed && !upperCovered) {
    warnings.push({ code: "NO_UPPER", message: "پوشش بالاتنه کم است." });
  }

  // Volume vs evidence-informed targets.
  for (const [muscle, v] of volume) {
    const t = volumeTarget(muscle, {
      goal: draft.goal,
      experience: draft.experience,
      days: draft.sessionsPerWeek,
      focus: draft.focus,
    });
    if (v.total < t.min && !blocked.has(muscle)) {
      warnings.push({
        code: "LOW_VOLUME",
        message: `حجم هفتگی ${muscleFa(muscle)} (${v.total} ست) کمتر از حداقل (${t.min}) است.`,
      });
    } else if (v.total > t.max * 1.6) {
      warnings.push({
        code: "HIGH_VOLUME",
        message: `حجم هفتگی ${muscleFa(muscle)} (${v.total} ست) بیش از حد مجاز (${t.max}) است.`,
      });
    }
  }

  // 3) Recovery spacing: a muscle trained directly on 3+ consecutive weekdays.
  const directDays = new Map<MuscleGroup, number[]>();
  draft.days.forEach((day) => {
    if (day.weekday == null) return;
    const primaryToday = new Set<MuscleGroup>();
    for (const ex of day.exercises) for (const m of ex.primaryMuscles) primaryToday.add(m);
    for (const m of primaryToday) {
      const arr = directDays.get(m) ?? [];
      arr.push(day.weekday);
      directDays.set(m, arr);
    }
  });
  for (const [m, days] of directDays) {
    const sorted = [...days].sort((a, b) => a - b);
    for (let i = 2; i < sorted.length; i += 1) {
      if (sorted[i] - sorted[i - 2] <= 1) {
        warnings.push({
          code: "RECOVERY",
          message: `عضله ${muscleFa(m)} در روزهای نزدیک به هم تمرین داده شده است.`,
        });
        break;
      }
    }
  }

  // 4) A "7-day" program must not stack 7 heavy days.
  if (draft.sessionsPerWeek >= 7) {
    const hardDays = draft.days.filter((d, i) => d.kind !== "CORE" && estimatedMinutes[i] > draft.durationMin * 0.6).length;
    if (hardDays > 6) {
      errors.push({ code: "SEVEN_HARD_DAYS", message: "برنامه هفت‌روزه نباید هفت روز تمرین سنگین داشته باشد." });
    }
  }

  return { ok: errors.length === 0, errors, warnings, volume, estimatedMinutes };
}
