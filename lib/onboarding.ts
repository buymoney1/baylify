import { prisma } from "./prisma";
import type {
  Prisma,
  TrainingType,
  Gender,
  ExperienceLevel,
  TrainingLocation,
  SplitType,
  FitnessGoal,
  ActivityLevel,
  EquipmentType,
  MuscleGroup,
  PainArea,
} from "@prisma/client";

/* ------------------------------------------------------------------ */
/* Steps                                                               */
/* ------------------------------------------------------------------ */

export type OnboardingStepKey =
  | "trainingType"
  | "goal"
  | "gender"
  | "bodyType"
  | "age"
  | "experience"
  | "height"
  | "weight"
  | "trainingStatus"
  | "equipment"
  | "schedule"
  | "split"
  | "cardio"
  | "medical"
  | "muscles"
  | "activity"
  | "delivery"
  | "review"
  | "auth"
  | "done";

export const ONBOARDING_STEPS: { key: OnboardingStepKey; title: string }[] = [
  { key: "trainingType", title: "نوع تمرین" },
  { key: "goal", title: "هدف تمرینی" },
  { key: "gender", title: "جنسیت" },
  { key: "bodyType", title: "تیپ بدنی" },
  { key: "age", title: "سن" },
  { key: "experience", title: "سطح تجربه" },
  { key: "height", title: "قد" },
  { key: "weight", title: "وزن" },
  { key: "trainingStatus", title: "وضعیت تمرینی" },
  { key: "equipment", title: "محل و تجهیزات" },
  { key: "schedule", title: "برنامه هفتگی" },
  { key: "split", title: "ساختار برنامه" },
  { key: "cardio", title: "وضعیت هوازی" },
  { key: "medical", title: "سلامت و محدودیت‌ها" },
  { key: "muscles", title: "عضلات هدف" },
  { key: "activity", title: "سطح فعالیت" },
  { key: "delivery", title: "روش دریافت برنامه" },
  { key: "review", title: "مرور اطلاعات" },
  { key: "auth", title: "تکمیل حساب" },
  { key: "done", title: "پایان" },
];

export const TOTAL_DATA_STEPS = 19; // steps 1..19 hold data/auth

/* ------------------------------------------------------------------ */
/* Answers shape                                                       */
/* ------------------------------------------------------------------ */

export type InjuryAnswer = { area: PainArea; description?: string };

export type BodyType = "ECTOMORPH" | "MESOMORPH" | "ENDOMORPH";

export type OnboardingAnswers = {
  trainingType?: TrainingType;
  goal?: FitnessGoal;
  secondaryGoals?: FitnessGoal[];
  gender?: Gender;
  bodyType?: BodyType;
  age?: number;
  heightCm?: number;
  currentWeightKg?: number;
  targetWeightKg?: number;
  experienceLevel?: ExperienceLevel;
  trainedBefore?: boolean;
  trainingHistoryMonths?: number;
  currentDaysPerWeek?: number;
  obstacles?: string[];
  location?: TrainingLocation;
  equipment?: EquipmentType[];
  sessionsPerWeek?: number;
  trainingDays?: number[];
  sessionDurationMin?: number;
  splitType?: SplitType;
  cardioDays?: number;
  cardioTypes?: string[];
  hasInjury?: boolean;
  injuries?: InjuryAnswer[];
  medical?: {
    heartCondition?: boolean;
    chestPain?: boolean;
    doctorRestriction?: boolean;
    movementRestriction?: boolean;
  };
  muscleFocus?: MuscleGroup[];
  activityLevel?: ActivityLevel;
  programDelivery?: "AUTO" | "MANUAL";
};

/* ------------------------------------------------------------------ */
/* Sanitizer — never trust arbitrary client JSON                       */
/* ------------------------------------------------------------------ */

const TRAINING_TYPES: TrainingType[] = ["BODYBUILDING", "CALISTHENICS", "HYBRID"];
const GOALS: FitnessGoal[] = [
  "MUSCLE_GAIN",
  "FAT_LOSS",
  "STRENGTH",
  "GENERAL_FITNESS",
  "SKILL_DEVELOPMENT",
  "MAINTENANCE",
  "ENDURANCE",
  "PERFORMANCE",
];
const GENDERS: Gender[] = ["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"];
const BODY_TYPES: BodyType[] = ["ECTOMORPH", "MESOMORPH", "ENDOMORPH"];
const EXPERIENCE: ExperienceLevel[] = ["BEGINNER", "INTERMEDIATE", "ADVANCED"];
const LOCATIONS: TrainingLocation[] = ["GYM", "HOME", "OUTDOOR", "MIXED"];
const SPLITS: SplitType[] = [
  "AUTO",
  "FULL_BODY",
  "UPPER_LOWER",
  "PUSH_PULL_LEGS",
  "BRO_SPLIT",
  "CUSTOM",
  "SKILL_BASED",
];
const ACTIVITY: ActivityLevel[] = [
  "SEDENTARY",
  "LIGHT",
  "MODERATE",
  "HIGH",
  "VERY_HIGH",
];
const EQUIPMENT: EquipmentType[] = [
  "BODYWEIGHT",
  "PULL_UP_BAR",
  "PARALLEL_BARS",
  "RINGS",
  "BENCH_FLAT",
  "BENCH_ADJUSTABLE",
  "BARBELL",
  "DUMBBELL",
  "KETTLEBELL",
  "CABLE",
  "MACHINE",
  "SMITH_MACHINE",
  "RESISTANCE_BAND",
  "WEIGHTED_BELT",
  "DIP_BELT",
  "BOX",
  "STEP",
  "MAT",
  "OTHER",
];
const MUSCLES: MuscleGroup[] = [
  "CHEST",
  "UPPER_CHEST",
  "LOWER_CHEST",
  "BACK",
  "LATS",
  "UPPER_BACK",
  "LOWER_BACK",
  "TRAPS",
  "SHOULDERS",
  "FRONT_DELTS",
  "SIDE_DELTS",
  "REAR_DELTS",
  "BICEPS",
  "TRICEPS",
  "FOREARMS",
  "QUADRICEPS",
  "HAMSTRINGS",
  "GLUTES",
  "CALVES",
  "ABS",
  "OBLIQUES",
  "HIP_FLEXORS",
  "ADDUCTORS",
  "ABDUCTORS",
  "SERRATUS",
  "FULL_BODY",
];
const PAIN_AREAS: PainArea[] = [
  "NECK",
  "SHOULDER",
  "CHEST",
  "ELBOW",
  "WRIST",
  "UPPER_BACK",
  "LOWER_BACK",
  "HIP",
  "KNEE",
  "ANKLE",
  "FOOT",
  "OTHER",
];

function asEnum<T extends string>(value: unknown, allowed: T[]): T | undefined {
  return typeof value === "string" && (allowed as string[]).includes(value)
    ? (value as T)
    : undefined;
}

function asEnumArray<T extends string>(value: unknown, allowed: T[]): T[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out = value.filter(
    (item): item is T => typeof item === "string" && (allowed as string[]).includes(item),
  );
  return out.length ? Array.from(new Set(out)) : undefined;
}

function asNum(value: unknown, min: number, max: number): number | undefined {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < min || n > max) return undefined;
  return n;
}

function asInt(value: unknown, min: number, max: number): number | undefined {
  const n = asNum(value, min, max);
  return n === undefined ? undefined : Math.round(n);
}

function asBool(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function asStringArray(value: unknown, max = 20): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out = value
    .filter((v): v is string => typeof v === "string")
    .map((v) => v.trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, max);
  return out.length ? out : undefined;
}

export function sanitizeAnswers(input: unknown): OnboardingAnswers {
  const src = (input ?? {}) as Record<string, unknown>;
  const out: OnboardingAnswers = {};

  const trainingType = asEnum(src.trainingType, TRAINING_TYPES);
  if (trainingType) out.trainingType = trainingType;

  const goal = asEnum(src.goal, GOALS);
  if (goal) out.goal = goal;

  const secondaryGoals = asEnumArray(src.secondaryGoals, GOALS);
  if (secondaryGoals) out.secondaryGoals = secondaryGoals;

  const gender = asEnum(src.gender, GENDERS);
  if (gender) out.gender = gender;

  const bodyType = asEnum(src.bodyType, BODY_TYPES);
  if (bodyType) out.bodyType = bodyType;

  const age = asInt(src.age, 10, 100);
  if (age !== undefined) out.age = age;

  const heightCm = asInt(src.heightCm, 90, 250);
  if (heightCm !== undefined) out.heightCm = heightCm;

  const currentWeightKg = asNum(src.currentWeightKg, 25, 400);
  if (currentWeightKg !== undefined) out.currentWeightKg = currentWeightKg;

  const targetWeightKg = asNum(src.targetWeightKg, 25, 400);
  if (targetWeightKg !== undefined) out.targetWeightKg = targetWeightKg;

  const experienceLevel = asEnum(src.experienceLevel, EXPERIENCE);
  if (experienceLevel) out.experienceLevel = experienceLevel;

  const trainedBefore = asBool(src.trainedBefore);
  if (trainedBefore !== undefined) out.trainedBefore = trainedBefore;

  const trainingHistoryMonths = asInt(src.trainingHistoryMonths, 0, 600);
  if (trainingHistoryMonths !== undefined)
    out.trainingHistoryMonths = trainingHistoryMonths;

  const currentDaysPerWeek = asInt(src.currentDaysPerWeek, 0, 7);
  if (currentDaysPerWeek !== undefined) out.currentDaysPerWeek = currentDaysPerWeek;

  const obstacles = asStringArray(src.obstacles);
  if (obstacles) out.obstacles = obstacles;

  const location = asEnum(src.location, LOCATIONS);
  if (location) out.location = location;

  const equipment = asEnumArray(src.equipment, EQUIPMENT);
  if (equipment) out.equipment = equipment;

  const sessionsPerWeek = asInt(src.sessionsPerWeek, 1, 7);
  if (sessionsPerWeek !== undefined) out.sessionsPerWeek = sessionsPerWeek;

  if (Array.isArray(src.trainingDays)) {
    const days = src.trainingDays
      .map((d) => (typeof d === "number" ? d : Number(d)))
      .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    if (days.length) out.trainingDays = Array.from(new Set(days));
  }

  const sessionDurationMin = asInt(src.sessionDurationMin, 15, 180);
  if (sessionDurationMin !== undefined) out.sessionDurationMin = sessionDurationMin;

  const splitType = asEnum(src.splitType, SPLITS);
  if (splitType) out.splitType = splitType;

  const cardioDays = asInt(src.cardioDays, 0, 7);
  if (cardioDays !== undefined) out.cardioDays = cardioDays;

  const cardioTypes = asStringArray(src.cardioTypes);
  if (cardioTypes) out.cardioTypes = cardioTypes;

  const hasInjury = asBool(src.hasInjury);
  if (hasInjury !== undefined) out.hasInjury = hasInjury;

  if (Array.isArray(src.injuries)) {
    const injuries: InjuryAnswer[] = [];
    for (const item of src.injuries) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const area = asEnum(rec.area, PAIN_AREAS);
      if (!area) continue;
      const description =
        typeof rec.description === "string"
          ? rec.description.trim().slice(0, 300)
          : undefined;
      injuries.push({ area, description });
    }
    if (injuries.length) out.injuries = injuries.slice(0, 12);
  }

  if (src.medical && typeof src.medical === "object") {
    const m = src.medical as Record<string, unknown>;
    out.medical = {
      heartCondition: asBool(m.heartCondition) ?? false,
      chestPain: asBool(m.chestPain) ?? false,
      doctorRestriction: asBool(m.doctorRestriction) ?? false,
      movementRestriction: asBool(m.movementRestriction) ?? false,
    };
  }

  const muscleFocus = asEnumArray(src.muscleFocus, MUSCLES);
  if (muscleFocus) out.muscleFocus = muscleFocus;

  const activityLevel = asEnum(src.activityLevel, ACTIVITY);
  if (activityLevel) out.activityLevel = activityLevel;

  if (src.programDelivery === "AUTO" || src.programDelivery === "MANUAL") {
    out.programDelivery = src.programDelivery;
  }

  return out;
}

/* ------------------------------------------------------------------ */
/* Persistence                                                         */
/* ------------------------------------------------------------------ */

function profileFields(a: OnboardingAnswers) {
  const data: {
    trainingType?: TrainingType;
    goal?: FitnessGoal;
    gender?: Gender;
    ageAtOnboarding?: number;
    heightCm?: number;
    currentWeightKg?: number;
    targetWeightKg?: number;
    experienceLevel?: ExperienceLevel;
    trainingLocation?: TrainingLocation;
    sessionsPerWeek?: number;
    sessionDurationMin?: number;
    activityLevel?: ActivityLevel;
    preferredSplit?: SplitType;
    cardioPreference?: string;
  } = {};
  if (a.trainingType) data.trainingType = a.trainingType;
  if (a.goal) data.goal = a.goal;
  if (a.gender) data.gender = a.gender;
  if (a.age !== undefined) data.ageAtOnboarding = a.age;
  if (a.heightCm !== undefined) data.heightCm = a.heightCm;
  if (a.currentWeightKg !== undefined) data.currentWeightKg = a.currentWeightKg;
  if (a.targetWeightKg !== undefined) data.targetWeightKg = a.targetWeightKg;
  if (a.experienceLevel) data.experienceLevel = a.experienceLevel;
  if (a.location) data.trainingLocation = a.location;
  if (a.sessionsPerWeek !== undefined) data.sessionsPerWeek = a.sessionsPerWeek;
  if (a.sessionDurationMin !== undefined)
    data.sessionDurationMin = a.sessionDurationMin;
  if (a.activityLevel) data.activityLevel = a.activityLevel;
  if (a.splitType) data.preferredSplit = a.splitType;
  if (a.cardioTypes?.length) data.cardioPreference = a.cardioTypes.join(", ");
  return data;
}

/**
 * Mirror the onboarding answers into the relational tables and upsert the
 * single OnboardingResponse row for this user.
 */
export async function persistAnswers(
  userId: string,
  answers: OnboardingAnswers,
  lastStep: number,
): Promise<void> {
  const fields = profileFields(answers);

  await prisma.userProfile.upsert({
    where: { userId },
    create: { userId, ...fields },
    update: fields,
  });

  // Equipment — replace the user's list.
  await prisma.userEquipment.deleteMany({ where: { userId } });
  if (answers.equipment?.length) {
    for (const equipment of answers.equipment) {
      await prisma.userEquipment.create({ data: { userId, equipment } });
    }
  }

  // Injuries — replace.
  await prisma.userInjury.deleteMany({ where: { userId } });
  if (answers.hasInjury && answers.injuries?.length) {
    for (const injury of answers.injuries) {
      await prisma.userInjury.create({
        data: {
          userId,
          area: injury.area,
          description: injury.description ?? null,
        },
      });
    }
  }

  // Muscle focus — replace.
  await prisma.userMuscleFocus.deleteMany({ where: { userId } });
  if (answers.muscleFocus?.length) {
    let priority = 1;
    for (const muscle of answers.muscleFocus) {
      await prisma.userMuscleFocus.create({
        data: { userId, muscle, priority: priority++ },
      });
    }
  }

  // Onboarding response (one per user, latest).
  const existing = await prisma.onboardingResponse.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { id: true, status: true },
  });
  const answersJson = answers as unknown as Prisma.InputJsonValue;
  if (existing) {
    await prisma.onboardingResponse.update({
      where: { id: existing.id },
      data: { answers: answersJson, lastStep },
    });
  } else {
    await prisma.onboardingResponse.create({
      data: { userId, answers: answersJson, lastStep, status: "IN_PROGRESS" },
    });
  }

  await prisma.user.update({
    where: { id: userId },
    data: { onboardingStep: String(lastStep) },
  });
}

/* ------------------------------------------------------------------ */
/* State loader                                                        */
/* ------------------------------------------------------------------ */

export type OnboardingState = {
  lastStep: number;
  answers: OnboardingAnswers;
  isOnboarded: boolean;
  hasPhone: boolean;
};

export async function getOnboardingState(
  userId: string,
): Promise<OnboardingState> {
  const [user, response] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { isOnboarded: true, phone: true },
    }),
    prisma.onboardingResponse.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { answers: true, lastStep: true },
    }),
  ]);

  const answers = response
    ? sanitizeAnswers(response.answers)
    : ({} as OnboardingAnswers);

  return {
    lastStep: response?.lastStep ?? 0,
    answers,
    isOnboarded: user?.isOnboarded ?? false,
    hasPhone: Boolean(user?.phone),
  };
}

/**
 * Merge a provisional (pre-auth) user's onboarding data into an existing
 * account, then remove the provisional user. Only copies data when the target
 * account has not finished onboarding, to avoid clobbering a real profile.
 */
export async function mergeProvisionalInto(
  provisionalId: string,
  targetId: string,
): Promise<void> {
  if (provisionalId === targetId) return;

  const target = await prisma.user.findUnique({
    where: { id: targetId },
    select: { isOnboarded: true },
  });

  const provisionalResponse = await prisma.onboardingResponse.findFirst({
    where: { userId: provisionalId },
    orderBy: { createdAt: "desc" },
  });

  if (provisionalResponse && !target?.isOnboarded) {
    const answers = sanitizeAnswers(provisionalResponse.answers);
    // Copy onto the target only if the target has no onboarding response yet.
    const targetResponse = await prisma.onboardingResponse.findFirst({
      where: { userId: targetId },
      select: { id: true },
    });
    if (!targetResponse) {
      await persistAnswers(targetId, answers, provisionalResponse.lastStep);
    }
  }

  // Clean the provisional user's own rows, then the user itself.
  await prisma.userEquipment.deleteMany({ where: { userId: provisionalId } });
  await prisma.userInjury.deleteMany({ where: { userId: provisionalId } });
  await prisma.userMuscleFocus.deleteMany({ where: { userId: provisionalId } });
  await prisma.userProfile.deleteMany({ where: { userId: provisionalId } });
  await prisma.onboardingResponse.deleteMany({ where: { userId: provisionalId } });
  await prisma.user.delete({ where: { id: provisionalId } });
}
