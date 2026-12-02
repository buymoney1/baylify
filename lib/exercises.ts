import type {
  EquipmentType,
  ExerciseCategory,
  ExerciseDifficulty,
  MuscleGroup,
  Prisma,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const EXERCISE_PAGE_SIZE = 24;

export const MUSCLE_LABELS: Record<MuscleGroup, string> = {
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
  OBLIQUES: "پهلوها",
  HIP_FLEXORS: "خم‌کننده ران",
  ADDUCTORS: "نزدیک‌کننده ران",
  ABDUCTORS: "دورکننده ران",
  SERRATUS: "دندانه‌ای",
  FULL_BODY: "تمام بدن",
};

export const EQUIPMENT_LABELS: Record<EquipmentType, string> = {
  BODYWEIGHT: "وزن بدن",
  PULL_UP_BAR: "بارفیکس",
  PARALLEL_BARS: "پارالل",
  RINGS: "رینگ",
  BENCH_FLAT: "نیمکت صاف",
  BENCH_ADJUSTABLE: "نیمکت شیب‌دار",
  BARBELL: "هالتر",
  DUMBBELL: "دمبل",
  KETTLEBELL: "کتل‌بل",
  CABLE: "سیم‌کش",
  MACHINE: "دستگاه",
  SMITH_MACHINE: "اسمیت",
  RESISTANCE_BAND: "کش مقاومتی",
  WEIGHTED_BELT: "کمربند وزنه",
  DIP_BELT: "کمربند دیپ",
  BOX: "جعبه",
  STEP: "پله",
  MAT: "زیرانداز",
  OTHER: "سایر",
};

export const CATEGORY_LABELS: Record<ExerciseCategory, string> = {
  STRENGTH: "بدنسازی",
  CALISTHENICS: "کلستنیکس",
  SKILL: "مهارتی",
  PLYOMETRIC: "پلایومتریک",
  CARDIO: "هوازی",
  MOBILITY: "تحرک",
  STRETCH: "کشش",
  WARMUP: "گرم‌کردن",
  OTHER: "سایر",
  REHAB: "توان‌بخشی",
};

export const DIFFICULTY_LABELS: Record<ExerciseDifficulty, string> = {
  BEGINNER: "مبتدی",
  INTERMEDIATE: "متوسط",
  ADVANCED: "پیشرفته",
  EXPERT: "حرفه‌ای",
};

const MUSCLE_VALUES = Object.keys(MUSCLE_LABELS) as MuscleGroup[];

/**
 * The imported dataset only tags exercises with a coarse set of muscles (e.g.
 * LATS / UPPER_BACK / LOWER_BACK for the back, never a generic BACK). To make
 * a muscle filter meaningful we expand each filter value to every concrete
 * MuscleGroup it covers. Selecting «پشت» (BACK) then matches all back muscles.
 */
export const MUSCLE_GROUPS: Partial<Record<MuscleGroup, MuscleGroup[]>> = {
  CHEST: ["CHEST", "UPPER_CHEST", "LOWER_CHEST"],
  BACK: ["BACK", "LATS", "UPPER_BACK", "LOWER_BACK"],
  SHOULDERS: ["SHOULDERS", "FRONT_DELTS", "SIDE_DELTS", "REAR_DELTS"],
  ABS: ["ABS", "OBLIQUES"],
  QUADRICEPS: ["QUADRICEPS", "HIP_FLEXORS"],
};

/** Expand a filter muscle into every concrete muscle it should match. */
export function expandMuscle(muscle: MuscleGroup): MuscleGroup[] {
  return MUSCLE_GROUPS[muscle] ?? [muscle];
}

/**
 * Curated muscle filter options. Only includes muscles that actually occur in
 * the dataset (plus group parents like BACK that expand to several muscles),
 * so every option returns real results instead of an empty list.
 */
export const MUSCLE_FILTER_OPTIONS: [MuscleGroup, string][] = [
  ["CHEST", "سینه"],
  ["BACK", "پشت"],
  ["LATS", "زیربغل"],
  ["UPPER_BACK", "بالای پشت"],
  ["LOWER_BACK", "کمر"],
  ["TRAPS", "کول"],
  ["SHOULDERS", "سرشانه"],
  ["BICEPS", "جلو بازو"],
  ["TRICEPS", "پشت بازو"],
  ["FOREARMS", "ساعد"],
  ["ABS", "شکم"],
  ["QUADRICEPS", "چهارسر ران"],
  ["HAMSTRINGS", "همسترینگ"],
  ["GLUTES", "باسن"],
  ["CALVES", "ساق پا"],
  ["ADDUCTORS", "نزدیک‌کننده ران"],
  ["ABDUCTORS", "دورکننده ران"],
  ["SERRATUS", "دندانه‌ای"],
  ["FULL_BODY", "تمام بدن"],
];
const EQUIPMENT_VALUES = Object.keys(EQUIPMENT_LABELS) as EquipmentType[];
const CATEGORY_VALUES = Object.keys(CATEGORY_LABELS) as ExerciseCategory[];
const DIFFICULTY_VALUES = Object.keys(DIFFICULTY_LABELS) as ExerciseDifficulty[];

export type ExerciseFilters = {
  q: string | null;
  muscle: MuscleGroup | null;
  equipment: EquipmentType | null;
  category: ExerciseCategory | null;
  difficulty: ExerciseDifficulty | null;
  bodyweight: boolean;
  calisthenics: boolean;
  page: number;
};

type SearchParams = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  if (!v) return null;
  return v.trim() || null;
}

export function parseExerciseFilters(sp: SearchParams): ExerciseFilters {
  const q = one(sp.q);
  const muscle = one(sp.muscle);
  const equipment = one(sp.equipment);
  const category = one(sp.category);
  const difficulty = one(sp.difficulty);
  const pageRaw = Number(one(sp.page) ?? 1);

  return {
    q,
    muscle: MUSCLE_VALUES.includes(muscle as MuscleGroup) ? (muscle as MuscleGroup) : null,
    equipment: EQUIPMENT_VALUES.includes(equipment as EquipmentType)
      ? (equipment as EquipmentType)
      : null,
    category: CATEGORY_VALUES.includes(category as ExerciseCategory)
      ? (category as ExerciseCategory)
      : null,
    difficulty: DIFFICULTY_VALUES.includes(difficulty as ExerciseDifficulty)
      ? (difficulty as ExerciseDifficulty)
      : null,
    bodyweight: one(sp.bodyweight) === "1",
    calisthenics: one(sp.calisthenics) === "1",
    page: Number.isFinite(pageRaw) && pageRaw > 0 ? Math.floor(pageRaw) : 1,
  };
}

/** Build a query string for the current filters with an overridden page. */
export function buildExerciseQuery(filters: ExerciseFilters, page: number): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.muscle) params.set("muscle", filters.muscle);
  if (filters.equipment) params.set("equipment", filters.equipment);
  if (filters.category) params.set("category", filters.category);
  if (filters.difficulty) params.set("difficulty", filters.difficulty);
  if (filters.bodyweight) params.set("bodyweight", "1");
  if (filters.calisthenics) params.set("calisthenics", "1");
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

function buildWhere(filters: ExerciseFilters): Prisma.ExerciseWhereInput {
  const where: Prisma.ExerciseWhereInput = { isActive: true, isApproved: true };
  if (filters.q) where.searchText = { contains: filters.q.toLowerCase() };
  if (filters.muscle) where.primaryMuscles = { hasSome: expandMuscle(filters.muscle) };
  if (filters.equipment) where.equipment = { has: filters.equipment };
  if (filters.category) where.category = filters.category;
  if (filters.difficulty) where.difficulty = filters.difficulty;
  if (filters.bodyweight) where.isBodyweight = true;
  if (filters.calisthenics) where.isCalisthenics = true;
  return where;
}

export type ExerciseListItem = {
  slug: string;
  name: string;
  nameFa: string | null;
  category: ExerciseCategory;
  imageUrl: string | null;
  gifUrl: string | null;
  primaryMuscles: MuscleGroup[];
  equipment: EquipmentType[];
  isCalisthenics: boolean;
};

export async function listExercises(filters: ExerciseFilters) {
  const where = buildWhere(filters);
  const [items, total] = await Promise.all([
    prisma.exercise.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (filters.page - 1) * EXERCISE_PAGE_SIZE,
      take: EXERCISE_PAGE_SIZE,
      select: {
        slug: true,
        name: true,
        nameFa: true,
        category: true,
        imageUrl: true,
        gifUrl: true,
        primaryMuscles: true,
        equipment: true,
        isCalisthenics: true,
      },
    }),
    prisma.exercise.count({ where }),
  ]);

  return {
    items: items as ExerciseListItem[],
    total,
    page: filters.page,
    pageCount: Math.max(1, Math.ceil(total / EXERCISE_PAGE_SIZE)),
  };
}

export async function getExerciseBySlug(slug: string) {
  return prisma.exercise.findFirst({
    where: { slug, isActive: true, isApproved: true },
  });
}
