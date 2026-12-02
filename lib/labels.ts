/**
 * Persian display labels for the program engine.
 *
 * The engine's internal domain values are Prisma enums (English). Every message,
 * generation note and report shown to the athlete must be Persian. This module is
 * the single source of truth for those labels so the taxonomy, volume engine,
 * validator, planner and generator all speak with the same voice.
 *
 * PURE module — import only types from `@prisma/client` so it stays prisma-free
 * and unit-testable.
 */
import type { ExperienceLevel, FitnessGoal, MuscleGroup, SplitType, TrainingType } from "@prisma/client";

export const MUSCLE_FA: Record<MuscleGroup, string> = {
  CHEST: "سینه",
  UPPER_CHEST: "بالای سینه",
  LOWER_CHEST: "پایین سینه",
  BACK: "پشت",
  LATS: "زیربغل",
  UPPER_BACK: "بالای پشت",
  LOWER_BACK: "کمر",
  TRAPS: "کول",
  SHOULDERS: "سرشانه",
  FRONT_DELTS: "دلتوئید جلو",
  SIDE_DELTS: "دلتوئید میانی",
  REAR_DELTS: "دلتوئید پشت",
  BICEPS: "جلو بازو",
  TRICEPS: "پشت بازو",
  FOREARMS: "ساعد",
  QUADRICEPS: "چهارسر ران",
  HAMSTRINGS: "همسترینگ",
  GLUTES: "باسن",
  CALVES: "ساق پا",
  ABS: "شکم",
  OBLIQUES: "پهلو",
  HIP_FLEXORS: "خم‌کننده ران",
  ADDUCTORS: "نزدیک‌کننده ران",
  ABDUCTORS: "دورکننده ران",
  SERRATUS: "دندانه‌ای",
  FULL_BODY: "تمام بدن",
};

export const GOAL_FA: Record<FitnessGoal, string> = {
  MUSCLE_GAIN: "عضله‌سازی",
  FAT_LOSS: "چربی‌سوزی",
  STRENGTH: "افزایش قدرت",
  GENERAL_FITNESS: "سلامتی و آمادگی",
  ENDURANCE: "استقامت",
  PERFORMANCE: "عملکرد ورزشی",
  SKILL_DEVELOPMENT: "توسعه مهارت",
  MAINTENANCE: "حفظ وضعیت",
};

export const EXPERIENCE_FA: Record<ExperienceLevel, string> = {
  BEGINNER: "مبتدی",
  INTERMEDIATE: "متوسط",
  ADVANCED: "پیشرفته",
};

export const TRAINING_TYPE_FA: Record<TrainingType, string> = {
  BODYBUILDING: "بدنسازی",
  CALISTHENICS: "کلستنیکس",
  HYBRID: "ترکیبی",
};

export const SPLIT_FA: Record<SplitType, string> = {
  AUTO: "خودکار",
  FULL_BODY: "تمام بدن",
  UPPER_LOWER: "بالا / پایین",
  PUSH_PULL_LEGS: "Push / Pull / Legs",
  BRO_SPLIT: "تفکیکی",
  CUSTOM: "سفارشی",
  SKILL_BASED: "مهارت‌محور",
};

/** Persian name of a muscle (falls back to the raw value if unknown). */
export function muscleFa(m: MuscleGroup): string {
  return MUSCLE_FA[m] ?? String(m);
}

/** Persian labels for a set of muscles, de-duplicated and joined with «،». */
export function musclesFa(muscles: Iterable<MuscleGroup>): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of muscles) {
    const label = muscleFa(m);
    if (!seen.has(label)) {
      seen.add(label);
      out.push(label);
    }
  }
  return out.join("، ");
}
