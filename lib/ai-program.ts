import type {
  EquipmentType,
  ExperienceLevel,
  FitnessGoal,
  MuscleGroup,
  PainArea,
  SplitType,
  TrainingType,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { MUSCLE_LABELS, EQUIPMENT_LABELS } from "@/lib/exercises";
import {
  derivePattern,
  injuryVerdict,
  equipmentSatisfied,
  type TaxonomyInput,
} from "@/lib/exercise-taxonomy";
import {
  estimateSessionMinutes,
  validateProgram,
  type DraftExercise,
  type DraftProgram,
  type ValidationIssue,
} from "@/lib/program-validator";
import { dayTitle, type PoolExercise } from "@/lib/program-planner";
import {
  WEEKDAY_LABELS,
  resolveTrainingWeekdays,
  type Weekday,
} from "@/lib/training-days";
import {
  addCalendarDays,
  calendarStartOfWeek,
  calendarToInstantAtHour,
  zonedToday,
} from "@/lib/timezone";
import {
  effectiveEquipment,
  generateProgram,
  persistGeneratedProgram,
  type GenerateProgramOptions,
  type PersistDay,
} from "@/lib/program-generator";
import { getAiProgramConfig, getCapacityPackConfig } from "@/lib/ai-config";
import { GOAL_FA, SPLIT_FA, EXPERIENCE_FA, muscleFa } from "@/lib/labels";

const TOTAL_WEEKS = 8;
const FREE_KIND = "FREE";
const SUB_KIND = "SUBSCRIPTION";
const SUBS_PER_MONTH = 2;
/** Purchased capacity-pack credit rows (one row per extra slot). */
export const PACK_KIND = "PACK";
/** Consumed capacity-pack slots for the current month (one row per use). */
const PACK_USE_KIND = "PACK_USE";

/** Users with an AI build currently running in this server process. */
const inFlightUsers = new Set<string>();

/* ------------------------------------------------------------------ */
/* Quota errors                                                        */
/* ------------------------------------------------------------------ */

export type AiQuotaReason = "NO_PHONE" | "FREE_EXHAUSTED" | "MONTHLY_CAP";

const QUOTA_MESSAGES: Record<AiQuotaReason, string> = {
  NO_PHONE: "برای ساخت برنامه با هوش مصنوعی، ابتدا شماره موبایل حساب خود را تأیید کنید.",
  FREE_EXHAUSTED:
    "سهمیه رایگان اولیهٔ ساخت برنامه با هوش مصنوعی برای این شماره استفاده شده است. می‌توانید تنها با خرید یک پک ظرفیت اضافه، بدون نیاز به اشتراک پایه، برنامهٔ جدید بسازید.",
  MONTHLY_CAP:
    "سقف ساخت برنامه با هوش مصنوعی برای این ماه پر شده است. می‌توانید یک پک ظرفیت اضافه تهیه کنید یا ماه آینده دوباره تلاش کنید.",
};

/** Thrown when the user is out of AI-generation quota (NOT a technical failure). */
export class AiQuotaError extends Error {
  reason: AiQuotaReason;
  constructor(reason: AiQuotaReason) {
    super(QUOTA_MESSAGES[reason]);
    this.name = "AiQuotaError";
    this.reason = reason;
  }
}

/* ------------------------------------------------------------------ */
/* AI JSON shape                                                       */
/* ------------------------------------------------------------------ */

type AiExerciseRaw = {
  exerciseId?: unknown;
  slug?: unknown;
  order?: unknown;
  sets?: unknown;
  repMin?: unknown;
  repMax?: unknown;
  rirTarget?: unknown;
  restSeconds?: unknown;
  coachingNotes?: unknown;
};

type AiDayRaw = {
  dayNumber?: unknown;
  weekday?: unknown;
  title?: unknown;
  titleFa?: unknown;
  focus?: unknown;
  dailyNoteFa?: unknown;
  estimatedMinutes?: unknown;
  isRestDay?: unknown;
  exercises?: unknown;
};

type AiProgramRaw = {
  program?: {
    title?: unknown;
    trainingType?: unknown;
    goal?: unknown;
    splitType?: unknown;
    sessionsPerWeek?: unknown;
    generationNotes?: unknown;
  };
  cycle?: {
    title?: unknown;
    durationWeeks?: unknown;
    deloadWeek?: unknown;
    notes?: unknown;
  };
  days?: unknown;
};

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const VALID_SPLITS: SplitType[] = [
  "AUTO",
  "FULL_BODY",
  "UPPER_LOWER",
  "PUSH_PULL_LEGS",
  "BRO_SPLIT",
  "SKILL_BASED",
  "CUSTOM",
];
const VALID_GOALS: FitnessGoal[] = [
  "MUSCLE_GAIN",
  "FAT_LOSS",
  "STRENGTH",
  "GENERAL_FITNESS",
  "SKILL_DEVELOPMENT",
  "MAINTENANCE",
  "ENDURANCE",
  "PERFORMANCE",
];

function asInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function asOptInt(v: unknown, min: number, max: number): number | null {
  if (v == null) return null;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function asString(v: unknown, maxLen = 400): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s) return null;
  return s.slice(0, maxLen);
}

/** Pull the first JSON object out of a model reply (handles ``` fences / prose). */
function extractJson(text: string): unknown | null {
  let t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  if (!t.startsWith("{")) {
    const start = t.indexOf("{");
    const end = t.lastIndexOf("}");
    if (start === -1 || end <= start) return null;
    t = t.slice(start, end + 1);
  }
  try {
    const parsed = JSON.parse(t);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function taxonomyOf(row: PoolExercise): TaxonomyInput {
  return {
    name: row.name,
    nameFa: row.nameFa,
    slug: row.slug,
    category: row.category,
    primaryMuscles: row.primaryMuscles,
    secondaryMuscles: row.secondaryMuscles,
    equipment: row.equipment,
    isCompound: row.isCompound,
    isBodyweight: row.isBodyweight,
    isCalisthenics: row.isCalisthenics,
    isUnilateral: row.isUnilateral,
  };
}

function toDraftExercise(
  row: PoolExercise,
  sets: number,
  repMin: number | null,
  repMax: number | null,
  restSeconds: number,
): DraftExercise {
  return {
    exerciseId: row.id,
    name: row.nameFa ?? row.name,
    sets,
    repMin,
    repMax,
    restSeconds,
    primaryMuscles: row.primaryMuscles,
    secondaryMuscles: row.secondaryMuscles,
    isCompound: row.isCompound,
    pattern: derivePattern(taxonomyOf(row)),
    equipment: row.equipment,
    isBodyweight: row.isBodyweight,
    isCalisthenics: row.isCalisthenics,
  };
}

/* ------------------------------------------------------------------ */
/* Context loading                                                     */
/* ------------------------------------------------------------------ */

type AiContext = {
  userId: string;
  phone: string | null;
  timeZone: string | null;
  trainingType: TrainingType;
  goal: FitnessGoal;
  experience: ExperienceLevel | null;
  movementRestriction: boolean;
  durationMin: number;
  preferredSplit: SplitType;
  sessionsPerWeek: number;
  preferredWeekdays: number[];
  focus: MuscleGroup[];
  equipment: Set<EquipmentType>;
  injuryAreas: PainArea[];
  cardioDays: number;
  cardioTypes: string[];
  sourceOnboardingId: string | null;
  profilePayload: Record<string, unknown>;
  pool: PoolExercise[];
  poolById: Map<string, PoolExercise>;
  poolBySlug: Map<string, PoolExercise>;
};

async function loadContext(userId: string): Promise<AiContext> {
  const [user, profile, pref, equipmentRows, focusRows, injuryRows, onboarding, poolRows] =
    await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { phone: true } }),
      prisma.userProfile.findUnique({ where: { userId } }),
      prisma.userPreference.findUnique({ where: { userId }, select: { timeZone: true } }),
      prisma.userEquipment.findMany({ where: { userId }, select: { equipment: true } }),
      prisma.userMuscleFocus.findMany({ where: { userId }, orderBy: { priority: "asc" }, select: { muscle: true } }),
      prisma.userInjury.findMany({ where: { userId, isActive: true }, select: { area: true, severity: true, description: true } }),
      prisma.onboardingResponse.findFirst({
        where: { userId },
        orderBy: { createdAt: "desc" },
        select: { id: true, answers: true },
      }),
      prisma.exercise.findMany({
        select: {
          id: true,
          name: true,
          nameFa: true,
          slug: true,
          primaryMuscles: true,
          secondaryMuscles: true,
          equipment: true,
          category: true,
          isBodyweight: true,
          isCalisthenics: true,
          isCompound: true,
          isUnilateral: true,
        },
      }),
    ]);

  const answers = (onboarding?.answers ?? {}) as {
    trainingDays?: unknown;
    cardioDays?: unknown;
    cardioTypes?: unknown;
    trainingHistoryMonths?: unknown;
    trainedBefore?: unknown;
    secondaryGoals?: unknown;
    medical?: { movementRestriction?: unknown };
  };

  const trainingType: TrainingType = profile?.trainingType ?? "BODYBUILDING";
  const goal: FitnessGoal = profile?.goal ?? "GENERAL_FITNESS";
  const movementRestriction = Boolean(answers.medical?.movementRestriction);
  const preferredWeekdays = Array.isArray(answers.trainingDays) ? answers.trainingDays : [];
  const sessionsPerWeek =
    preferredWeekdays.length >= 2
      ? Math.min(7, preferredWeekdays.length)
      : Math.min(6, Math.max(2, profile?.sessionsPerWeek ?? 3));
  const focus = focusRows.map((r) => r.muscle);
  const equipment = effectiveEquipment(
    new Set<EquipmentType>(equipmentRows.map((r) => r.equipment)),
    profile?.trainingLocation ?? null,
  );
  const injuryAreas = injuryRows.map((r) => r.area as PainArea);
  const cardioDays = typeof answers.cardioDays === "number" ? answers.cardioDays : 0;
  const cardioTypes = Array.isArray(answers.cardioTypes)
    ? answers.cardioTypes.filter((t): t is string => typeof t === "string").slice(0, 4)
    : [];

  const pool = poolRows as PoolExercise[];
  const poolById = new Map(pool.map((p) => [p.id, p]));
  const poolBySlug = new Map(pool.map((p) => [p.slug, p]));

  const profilePayload: Record<string, unknown> = {
    goal,
    secondaryGoals: Array.isArray(answers.secondaryGoals) ? answers.secondaryGoals : [],
    trainingType,
    experienceLevel: profile?.experienceLevel ?? null,
    trainedBefore: typeof answers.trainedBefore === "boolean" ? answers.trainedBefore : null,
    trainingHistoryMonths:
      typeof answers.trainingHistoryMonths === "number" ? answers.trainingHistoryMonths : null,
    gender: profile?.gender ?? null,
    age: profile?.ageAtOnboarding ?? null,
    heightCm: profile?.heightCm ?? null,
    currentWeightKg: profile?.currentWeightKg ?? null,
    targetWeightKg: profile?.targetWeightKg ?? null,
    activityLevel: profile?.activityLevel ?? null,
    trainingLocation: profile?.trainingLocation ?? null,
    equipment: [...equipment],
    sessionsPerWeek,
    trainingDays: preferredWeekdays,
    sessionDurationMin: profile?.sessionDurationMin ?? 60,
    preferredSplit: profile?.preferredSplit ?? "AUTO",
    cardioDays,
    cardioTypes,
    injuries: injuryRows.map((r) => ({
      area: r.area,
      severity: r.severity ?? null,
      description: r.description ?? null,
    })),
    hasInjury: injuryAreas.length > 0,
    movementRestriction,
    muscleFocus: focus,
    timeZone: pref?.timeZone ?? null,
    notes: profile?.notes ?? null,
  };

  return {
    userId,
    phone: user?.phone ?? null,
    timeZone: pref?.timeZone ?? null,
    trainingType,
    goal,
    experience: profile?.experienceLevel ?? null,
    movementRestriction,
    durationMin: profile?.sessionDurationMin ?? 60,
    preferredSplit: profile?.preferredSplit ?? "AUTO",
    sessionsPerWeek,
    preferredWeekdays,
    focus,
    equipment,
    injuryAreas,
    cardioDays,
    cardioTypes,
    sourceOnboardingId: onboarding?.id ?? null,
    profilePayload,
    pool,
    poolById,
    poolBySlug,
  };
}

/** Recent prior programs (compact) so the AI can vary its plan on regeneration. */
async function loadProgramHistory(userId: string): Promise<unknown[]> {
  const programs = await prisma.workoutProgram.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 3,
    select: {
      title: true,
      splitType: true,
      goal: true,
      sessionsPerWeek: true,
      status: true,
      versions: {
        where: { isCurrent: true },
        take: 1,
        select: {
          days: {
            orderBy: { dayNumber: "asc" },
            select: {
              titleFa: true,
              exercises: {
                orderBy: { order: "asc" },
                select: { exercise: { select: { nameFa: true, name: true } } },
              },
            },
          },
        },
      },
    },
  });

  return programs.map((p) => {
    const days = p.versions[0]?.days ?? [];
    return {
      title: p.title,
      splitType: p.splitType,
      goal: p.goal,
      sessionsPerWeek: p.sessionsPerWeek,
      status: p.status,
      days: days.map((d) => ({
        titleFa: d.titleFa ?? null,
        exercises: d.exercises.map((e) => e.exercise.nameFa ?? e.exercise.name),
      })),
    };
  });
}

/* ------------------------------------------------------------------ */
/* Prompt construction                                                 */
/* ------------------------------------------------------------------ */

const SYSTEM_PROMPT = `You are an elite Strength & Conditioning Coach, Applied Biomechanist, and Evidence-Based Hypertrophy & Strength Specialist programming at the highest modern sports-science standard (mechanical tension, proximity to failure via RIR, effective stimulus per unit time, resistance-profile matching, joint/tendon health, and structured mesocycle fatigue management).
Design an ultra-smart, modern, precision-individualized Bodybuilding ("BODYBUILDING") workout program using the user's profile, goals, body metrics, daily activity, equipment, injuries/limitations, notes, schedule, session duration, priority muscles, cardio profile, and prior program history.

CRITICAL OUTPUT REQUIREMENT — STRICT JSON ONLY:
- Respond with ONLY valid JSON. No markdown fences, no prose before or after.
- Field names, types, and enums MUST strictly match the schema below.
- Every exercise MUST come from "availableExercises" with its EXACT "id" and EXACT "slug". Never invent exercises, IDs, or slugs.

HARD CONSTRAINTS (must be satisfied 100%):
1. SCHEDULE — "days" MUST contain EXACTLY "requirements.requiredWorkoutDayCount" workout days, and "weekday" values MUST be EXACTLY the integers in "requirements.requiredWeekdays" (0=Saturday … 6=Friday), one distinct weekday per day. Never add, drop, or reorder schedule days.
2. SAFETY, INJURIES & LIMITATIONS — Honor every active item in "user.injuries" (area, severity, description), "user.movementRestriction", and relevant medical/note flags:
  - Never program exercises that shear, impinge, or overload an injured/restricted joint or tissue.
  - For LOWER_BACK (کمر): avoid heavy axial spinal loading, unsupported free-weight hinges/good-mornings, heavy bent-over barbell rows, and high-flexion shear; prefer chest-supported rows, supported machines, cable/supported alternatives where safe, and controlled mechanics.
  - For NECK (گردن): avoid heavy shrugs, behind-the-neck pressing, and neck-straining postures; favor controlled, neutral-cervical options.
  - For SHOULDER / ELBOW / WRIST / KNEE / HIP / ANKLE: respect joint stress profiles and select joint-friendly angles, grips, and implements.
3. PRIORITY MUSCLES — Every muscle in "user.muscleFocus" MUST appear as a PRIMARY target ("primaryMuscles") of at least one exercise in the week with meaningful, well-distributed volume.
4. SESSION DURATION & NO UNDER-DOSING — Never deliver a short, under-dosed session below the user's requested duration ("requirements.targetSessionMinutes"):
  - Aim for a realistic workout duration right AT or slightly ABOVE "requirements.targetSessionMinutes" (ideally targetSessionMinutes to targetSessionMinutes + 10 min, and NEVER more than 3 minutes below targetSessionMinutes; e.g., for 60 min target ~60–68 min, up to ~70 min is acceptable).
  - If a session's time would fall short of "requirements.targetSessionMinutes", add a non-redundant accessory/isolation/unilateral/core exercise or adjust sets/rests cleanly so every day feels complete and well-dosed. Typical counts: ~30–40 min → 4–5 exercises; ~45–60 min → 5–7 exercises; ~75–90 min → 6–8 exercises.
5. FULL-BODY COVERAGE & BALANCE — Unless an area is restricted by an active injury/pain/movement limit, ensure every major muscle group receives real weekly volume across the week: chest, back (lats & upper back), all three deltoid heads (anterior, lateral, posterior), biceps, triceps, quads, hamstrings, glutes, calves, and core. Keep push vs. pull, anterior vs. posterior, and quad vs. posterior-chain volume well balanced.
6. STRICT REP RANGES — "repMax" MUST ALWAYS be strictly greater than "repMin" (NEVER equal like 12–12). Use goal- and movement-appropriate ranges:
  - Strength / heavy compounds: e.g. 4–6, 5–7, 6–8
  - Hypertrophy compounds: e.g. 6–8, 6–10, 8–10, 8–12
  - Isolation, rear/side delts, arms, calves, core: e.g. 10–12, 12–15, 15–20 (or 12–20).
7. STRICT TITLE & FOCUS ACCURACY (NO COPY-PASTE LABELS) — Determine "focus" and "titleFa" ONLY AFTER selecting that day's actual exercises:
  - List ONLY the muscles/areas that genuinely have primary or meaningful targeted work in THAT specific day.
  - NEVER copy-paste the exact same "focus" or "titleFa" across every day unless the days genuinely train the exact same set of muscles, and NEVER claim a muscle (such as biceps, quads, hamstrings, glutes, back, or chest) is a focus of a day if that day has no exercise targeting it.
8. NO DUPLICATE OR REDUNDANT MOVEMENT PATTERNS IN A DAY — Within a single day:
  - NEVER repeat the exact same exercise twice.
  - NEVER pair two movements with the same biomechanics/pattern on the same muscle (for example, do NOT put two leg/hip-raise ab movements or two nearly identical press/fly/curl/raise patterns in the same session). If a muscle gets two exercises in one day, they must use distinct movement patterns or angles (e.g., for core: spinal flexion/crunch/rollout vs. anti-rotation/stability/leg control; for legs: quad-dominant vs. posterior-chain/hinge/curl).

MODERN SPORTS-SCIENCE & COACHING PRINCIPLES:
1. Exercise Selection & Resistance Profiles: Match exercises to goal, experience, and equipment. Combine free weights, cables, and machines intelligently—leveraging cable/machine resistance curves for constant tension or lengthened-part loading where appropriate, and compounds for systemic/multi-joint stimulus.
2. Smart Session Ordering: Within each day, order from highest neural/technical & systemic demand to lowest:
  - Primary compound / heavy movement first
  - Secondary compound / main accessory next
  - Targeted isolation / unilateral / cable or machine finishers
  - Core/abs near the end (never before heavy compound lifts that require trunk stability).
3. Individualization Beyond Clichés: Factor in experience level & training history (volume tolerance, RIR progression, exercise complexity), age & recovery capacity, weight/goal direction (muscle gain vs. fat loss/recomp vs. strength/endurance/performance), non-training daily activity & cardio days (managing systemic fatigue so legs/recovery aren't crushed on heavy cardio/high-activity days), and "user.notes".
4. History-Driven Progression: When "programHistory" is present, rotate exercise variations, angles, and orderings so the lifter isn't stuck on stale repeats, while preserving core movement patterns and giving smart emphasis to priority or historically under-trained muscles. Avoid repeating the exact same exercise on consecutive/adjacent days.
5. Daily Coaching Note ("dailyNoteFa") — High-Value, Specific, Evidence-Based:
  - For EVERY workout day, write 1–2 crisp, natural, authoritative Persian sentences explaining the **scientific & biomechanical rationale** behind that specific day's exercise selection, ordering, rep/RIR/rest prescription, and how it fits the user's real profile (goal, experience, priority muscles, session time, cardio/activity, or injury adaptations).
  - Strictly forbid generic filler such as "ترکیبی از حرکات با تجهیزات موجود".
  - Every statement in "dailyNoteFa" MUST match the actual exercises in that day (never claim an exercise is omitted if it's included, and never mention an exercise that isn't in that day).

ENUMS:
- goal: MUSCLE_GAIN | FAT_LOSS | STRENGTH | GENERAL_FITNESS | SKILL_DEVELOPMENT | MAINTENANCE | ENDURANCE | PERFORMANCE
- splitType: FULL_BODY | UPPER_LOWER | PUSH_PULL_LEGS | BRO_SPLIT | SKILL_BASED | CUSTOM
- weekday: Persian-week integer, 0 = Saturday … 6 = Friday.

RESPONSE JSON SHAPE (exact):
{
  "program": { "title": "string", "trainingType": "BODYBUILDING", "goal": "ENUM", "splitType": "ENUM", "sessionsPerWeek": number, "generationNotes": "string (concise Persian overview of modern periodization, volume, and smart adjustments)" },
  "cycle": { "title": "string", "durationWeeks": number, "deloadWeek": number, "notes": "string" },
  "days": [
    {
      "dayNumber": number,
      "weekday": number,
      "title": "string",
      "titleFa": "string",
      "focus": "string",
      "dailyNoteFa": "string (1-2 sharp, evidence-based Persian sentences tailored to this day and user)",
      "estimatedMinutes": number,
      "isRestDay": false,
      "exercises": [
        { "exerciseId": "exact id", "slug": "exact slug", "order": number, "sets": number, "repMin": number, "repMax": number, "rirTarget": number, "restSeconds": number, "coachingNotes": "string or null (brief cue on execution/tempo/RIR or null)" }
      ]
    }
  ]
}`;

function buildUserMessage(ctx: AiContext, history: unknown[]): string {
  const catalog = ctx.pool.map((p) => [
    p.id,
    p.slug,
    p.nameFa ?? p.name,
    p.primaryMuscles,
    p.secondaryMuscles,
    p.equipment,
  ]);

  const requiredWeekdays = resolveTrainingWeekdays(ctx.sessionsPerWeek, ctx.preferredWeekdays);

  const payload = {
    outputLanguage: "fa",
    requirements: {
      requiredWorkoutDayCount: ctx.sessionsPerWeek,
      requiredWeekdays,
      requiredMuscleFocus: ctx.focus,
      targetSessionMinutes: ctx.durationMin,
      targetMinSessionMinutes: Math.max(25, ctx.durationMin - 3),
      targetMaxSessionMinutes: ctx.durationMin + 10,
      weekdayConvention: "0=Saturday … 6=Friday (Persian week)",
      daysArrayMustMatchRequiredCountAndWeekdaysExactly: true,
    },
    user: ctx.profilePayload,
    programHistory: history,
    availableExercisesHeader: ["id", "slug", "nameFa", "primaryMuscles", "secondaryMuscles", "equipment"],
    muscleLegend: MUSCLE_LABELS,
    equipmentLegend: EQUIPMENT_LABELS,
    availableExercises: catalog,
  };
  return JSON.stringify(payload);
}

/* ------------------------------------------------------------------ */
/* Model calls                                                         */
/* ------------------------------------------------------------------ */

type ChatMessage = { role: "system" | "user"; content: string };

async function probeModel(baseUrl: string, apiKey: string, model: string): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7_000);
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "Reply with the single word: OK" }],
        temperature: 0,
        max_tokens: 8,
      }),
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const json = (await res.json()) as { choices?: { message?: { content?: unknown } }[] };
    const content = json.choices?.[0]?.message?.content;
    return typeof content === "string" && content.trim().length > 0;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function callModelOnce(
  baseUrl: string,
  apiKey: string,
  model: string,
  messages: ChatMessage[],
): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.4,
        response_format: { type: "json_object" },
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      choices?: { message?: { content?: unknown } }[];
    };
    const content = json.choices?.[0]?.message?.content;
    if (typeof content !== "string") return null;
    return content;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/* ------------------------------------------------------------------ */
/* Normalization + validation of AI output                             */
/* ------------------------------------------------------------------ */

type NormalizedProgram = {
  days: PersistDay[];
  validation: { ok: boolean; errors: ValidationIssue[]; warnings: ValidationIssue[] };
  splitType: SplitType;
  goal: FitnessGoal;
  sessionsPerWeek: number;
  durationWeeks: number;
  deloadWeek: number;
  title: string;
  generationNotes: string;
};

function normalizeProgram(raw: AiProgramRaw, ctx: AiContext): NormalizedProgram | null {
  if (!raw || !Array.isArray(raw.days) || raw.days.length === 0) return null;

  const rawDays = raw.days as AiDayRaw[];

  type BuiltDay = {
    draftExercises: DraftExercise[];
    persistExercises: PersistDay["exercises"];
    aiWeekday: number | null;
    focusLabel: string;
    title: string;
    titleFa: string | null;
    dailyNoteFa: string | null;
  };
  const builtDays: BuiltDay[] = [];

  for (const rd of rawDays) {
    if (rd.isRestDay === true) continue;
    if (!Array.isArray(rd.exercises)) continue;

    const draftExercises: DraftExercise[] = [];
    const persistExercises: PersistDay["exercises"] = [];
    const seenInDay = new Set<string>();
    let order = 1;

    for (const exRaw of rd.exercises as AiExerciseRaw[]) {
      let row: PoolExercise | undefined;
      const idRaw = typeof exRaw.exerciseId === "string" ? exRaw.exerciseId : null;
      const slugRaw = typeof exRaw.slug === "string" ? exRaw.slug : null;
      if (idRaw && ctx.poolById.has(idRaw)) row = ctx.poolById.get(idRaw);
      else if (slugRaw && ctx.poolBySlug.has(slugRaw)) row = ctx.poolBySlug.get(slugRaw);
      if (!row) continue;
      if (seenInDay.has(row.id)) continue;

      if (!equipmentSatisfied(taxonomyOf(row), ctx.equipment)) continue;
      const verdict = injuryVerdict(taxonomyOf(row), ctx.injuryAreas);
      if (verdict.level === "blocked") continue;
      seenInDay.add(row.id);

      const sets = asInt(exRaw.sets, 1, 10, 3);
      const repMin = asOptInt(exRaw.repMin, 1, 30);
      let repMax = asOptInt(exRaw.repMax, 1, 40);
      if (repMin != null && (repMax == null || repMax <= repMin)) {
        repMax = Math.min(40, repMin + 2);
      }
      const restSeconds = asInt(exRaw.restSeconds, 20, 300, 90);
      const rirTarget = asOptInt(exRaw.rirTarget, 0, 5);

      draftExercises.push(toDraftExercise(row, sets, repMin, repMax, restSeconds));
      persistExercises.push({
        exerciseId: row.id,
        order: order++,
        sets,
        repMin,
        repMax,
        restSeconds,
        rirTarget,
        coachingNotes: asString(exRaw.coachingNotes, 300),
        progressionRule: {
          type: "double",
          weeklyLoadPct: ctx.goal === "STRENGTH" ? 2 : 2.5,
          deloadWeek: TOTAL_WEEKS,
          cycleWeeks: TOTAL_WEEKS,
        },
      });
    }

    if (persistExercises.length === 0) continue;

    const dayMuscles = [...new Set(draftExercises.flatMap((e) => e.primaryMuscles))];
    builtDays.push({
      draftExercises,
      persistExercises,
      aiWeekday: asOptInt(rd.weekday, 0, 6),
      focusLabel: asString(rd.focus, 120) ?? dayTitle(dayMuscles),
      title: asString(rd.title, 120) ?? "",
      titleFa: asString(rd.titleFa, 120),
      dailyNoteFa: asString(rd.dailyNoteFa, 400),
    });
  }

  if (builtDays.length < 2) return null;
  if (builtDays.length !== ctx.sessionsPerWeek) return null;

  const targetWeekdays = resolveTrainingWeekdays(ctx.sessionsPerWeek, ctx.preferredWeekdays);

  const persistDays: PersistDay[] = [];
  const draftDays: DraftProgram["days"] = [];

  builtDays.forEach((b, idx) => {
    const dayNumber = idx + 1;
    const weekday: Weekday = (targetWeekdays[idx] ?? targetWeekdays[0] ?? 0) as Weekday;

    const dayMuscles = [...new Set(b.draftExercises.flatMap((e) => e.primaryMuscles))];
    const titleFa = b.titleFa ?? `${WEEKDAY_LABELS[weekday]} — ${b.focusLabel}`;
    const est = estimateSessionMinutes(b.draftExercises);

    draftDays.push({
      dayNumber,
      weekday,
      kind: b.focusLabel,
      muscles: dayMuscles,
      exercises: b.draftExercises,
    });
    persistDays.push({
      dayNumber,
      weekday,
      title: b.title || `Day ${dayNumber}`,
      titleFa,
      focus: b.focusLabel,
      estimatedMinutes: est,
      dailyNoteFa: b.dailyNoteFa,
      isRestDay: false,
      exercises: b.persistExercises,
    });
  });

  if (persistDays.length < 2) return null;

  const splitCandidate = asString(raw.program?.splitType, 40) as SplitType | null;
  const goalCandidate = asString(raw.program?.goal, 40) as FitnessGoal | null;
  const splitType =
    splitCandidate && VALID_SPLITS.includes(splitCandidate) ? splitCandidate : ctx.preferredSplit;
  const goal = goalCandidate && VALID_GOALS.includes(goalCandidate) ? goalCandidate : ctx.goal;

  const draftProgram: DraftProgram = {
    goal,
    experience: ctx.experience,
    sessionsPerWeek: persistDays.length,
    durationMin: ctx.durationMin,
    split: splitType,
    focus: new Set(ctx.focus),
    blockedMuscles: new Set<MuscleGroup>(),
    equipment: ctx.equipment,
    days: draftDays,
  };

  const validation = validateProgram(draftProgram);

  const primaryCovered = new Set<MuscleGroup>();
  for (const d of draftDays) {
    for (const e of d.exercises) for (const m of e.primaryMuscles) primaryCovered.add(m);
  }
  for (const m of ctx.focus) {
    if (!primaryCovered.has(m)) {
      validation.warnings.push({
        code: "MISSING_FOCUS",
        message: `عضله اولویت‌دار «${muscleFa(m)}» در برنامه به‌عنوان هدف اصلی یک حرکت نیامده است.`,
      });
    }
  }

  const durationWeeks = asInt(raw.cycle?.durationWeeks, 4, 12, TOTAL_WEEKS);
  const deloadWeek = asInt(raw.cycle?.deloadWeek, 1, durationWeeks, durationWeeks);

  const title = asString(raw.program?.title, 80) ?? "برنامه بدنسازی من (هوش مصنوعی)";
  const aiNotes = asString(raw.program?.generationNotes, 600);
  const summaryParts = [
    `برنامه ${persistDays.length} روزه (${SPLIT_FA[splitType] ?? splitType}، سبک بدنسازی)`,
    `هدف ${GOAL_FA[goal] ?? goal}`,
    ctx.experience ? `سطح ${EXPERIENCE_FA[ctx.experience] ?? ctx.experience}` : null,
    aiNotes,
  ].filter(Boolean);

  return {
    days: persistDays,
    validation: { ok: validation.ok, errors: validation.errors, warnings: validation.warnings },
    splitType,
    goal,
    sessionsPerWeek: persistDays.length,
    durationWeeks,
    deloadWeek,
    title,
    generationNotes: summaryParts.join(" · "),
  };
}

/* ------------------------------------------------------------------ */
/* Quota                                                               */
/* ------------------------------------------------------------------ */

async function hasActiveSubscription(userId: string): Promise<boolean> {
  const sub = await prisma.userSubscription.findFirst({
    where: { userId, status: "ACTIVE", expiresAt: { gt: new Date() } },
    select: { id: true },
  });
  return Boolean(sub);
}

export function monthBucket(timeZone: string | null): string {
  const cal = zonedToday(new Date(), timeZone);
  return `${cal.year}-${String(cal.month).padStart(2, "0")}`;
}

export type AiQuotaStatus = {
  isSubscriber: boolean;
  freeAvailable: boolean;
  freeUsed: boolean;
  monthlyLimit: number;
  monthlyUsed: number;
  monthlyRemaining: number;
  canGenerate: boolean;
  reason?: AiQuotaReason;
  /** Extra slots granted per capacity-pack purchase (admin config, default 2). */
  packSize: number;
  /** Price of one capacity pack in Toman (admin config, default 30000). */
  packPriceToman: number;
  /** Capacity-pack credits purchased for the current month. */
  packCredits: number;
  /** Capacity-pack slots already consumed this month. */
  packUsed: number;
  /** Capacity-pack slots still available this month. */
  packRemaining: number;
};

type QuotaInput = {
  userId: string;
  phone: string | null;
  timeZone: string | null;
  isSubscriber: boolean;
};

/** Count purchased capacity-pack credits and their consumption for a month. */
async function readPackUsage(userId: string, month: string) {
  const [credits, used] = await Promise.all([
    prisma.aiProgramUsage.count({ where: { userId, kind: PACK_KIND, month } }),
    prisma.aiProgramUsage.count({ where: { userId, kind: PACK_USE_KIND, month } }),
  ]);
  return { credits, used, remaining: Math.max(0, credits - used) };
}

/**
 * Compute the full quota state for a user in a month bucket. Capacity packs
 * raise the effective ceiling: subscribers may use `SUBS_PER_MONTH + credits`
 * total this month; free users may use their single free slot *or* pack slots.
 */
async function computeQuota(input: QuotaInput): Promise<AiQuotaStatus> {
  const month = monthBucket(input.timeZone);
  const phoneKey = input.phone ?? `user:${input.userId}`;
  const [{ packSlots: packSize, packPriceToman }, pack] = await Promise.all([
    getCapacityPackConfig(),
    readPackUsage(input.userId, month),
  ]);
  const packFields = {
    packSize,
    packPriceToman,
    packCredits: pack.credits,
    packUsed: pack.used,
    packRemaining: pack.remaining,
  };

  if (!input.isSubscriber) {
    const freeUsed =
      (await prisma.aiProgramUsage.count({ where: { kind: FREE_KIND, dedupeKey: `free:${phoneKey}` } })) > 0;
    // A free user can still generate if they have purchased pack slots left.
    const canGenerate = !freeUsed || pack.remaining > 0;
    return {
      isSubscriber: false,
      freeAvailable: !freeUsed,
      freeUsed,
      monthlyLimit: pack.credits,
      monthlyUsed: pack.used,
      monthlyRemaining: pack.remaining,
      canGenerate,
      reason: canGenerate ? undefined : "FREE_EXHAUSTED",
      ...packFields,
    };
  }

  const subUsed = await prisma.aiProgramUsage.count({ where: { userId: input.userId, kind: SUB_KIND, month } });
  const monthlyLimit = SUBS_PER_MONTH + pack.credits;
  const monthlyUsed = subUsed + pack.used;
  const monthlyRemaining = Math.max(0, monthlyLimit - monthlyUsed);
  return {
    isSubscriber: true,
    freeAvailable: false,
    freeUsed: false,
    monthlyLimit,
    monthlyUsed,
    monthlyRemaining,
    canGenerate: monthlyRemaining > 0,
    reason: monthlyRemaining > 0 ? undefined : "MONTHLY_CAP",
    ...packFields,
  };
}

async function getQuotaState(ctx: AiContext, isSubscriber: boolean): Promise<AiQuotaStatus> {
  return computeQuota({
    userId: ctx.userId,
    phone: ctx.phone,
    timeZone: ctx.timeZone,
    isSubscriber,
  });
}

export async function getAiQuotaStatus(userId: string): Promise<AiQuotaStatus> {
  const [user, pref, sub] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { phone: true } }),
    prisma.userPreference.findUnique({ where: { userId }, select: { timeZone: true } }),
    prisma.userSubscription.findFirst({
      where: { userId, status: "ACTIVE", expiresAt: { gt: new Date() } },
      select: { id: true },
    }),
  ]);
  return computeQuota({
    userId,
    phone: user?.phone ?? null,
    timeZone: pref?.timeZone ?? null,
    isSubscriber: Boolean(sub),
  });
}

/** Consume one purchased capacity-pack slot for the month, if any remain. */
async function consumePackSlot(userId: string, phone: string, month: string, model: string): Promise<void> {
  const credits = await prisma.aiProgramUsage.count({ where: { userId, kind: PACK_KIND, month } });
  for (let slot = 1; slot <= credits; slot += 1) {
    const dedupeKey = `packuse:${userId}:${month}:${slot}`;
    try {
      await prisma.aiProgramUsage.create({
        data: { userId, phone, month, kind: PACK_USE_KIND, slot, model, dedupeKey },
      });
      return;
    } catch {
      // Slot already consumed this month; try the next one.
    }
  }
}

async function commitQuota(ctx: AiContext, isSubscriber: boolean, model: string): Promise<void> {
  const month = monthBucket(ctx.timeZone);
  const phoneKey = ctx.phone ?? `user:${ctx.userId}`;
  const phone = ctx.phone ?? "";

  if (!isSubscriber) {
    const freeExists =
      (await prisma.aiProgramUsage.count({ where: { kind: FREE_KIND, dedupeKey: `free:${phoneKey}` } })) > 0;
    if (!freeExists) {
      const dedupeKey = `free:${phoneKey}`;
      await prisma.aiProgramUsage.upsert({
        where: { dedupeKey },
        create: { userId: ctx.userId, phone, month, kind: FREE_KIND, slot: 0, model, dedupeKey },
        update: {},
      });
      return;
    }
    // Free slot already spent — fall back to a purchased capacity-pack slot.
    await consumePackSlot(ctx.userId, phone, month, model);
    return;
  }

  for (let slot = 1; slot <= SUBS_PER_MONTH; slot += 1) {
    const dedupeKey = `sub:${ctx.userId}:${month}:${slot}`;
    try {
      await prisma.aiProgramUsage.create({
        data: { userId: ctx.userId, phone, month, kind: SUB_KIND, slot, model, dedupeKey },
      });
      return;
    } catch {
      // Slot already committed this month; try the next one.
    }
  }
  // Subscription slots exhausted — fall back to a purchased capacity-pack slot.
  await consumePackSlot(ctx.userId, phone, month, model);
}

/* ------------------------------------------------------------------ */
/* Orchestration                                                       */
/* ------------------------------------------------------------------ */

async function attemptAiBuild(
  ctx: AiContext,
  history: unknown[],
  config: { baseUrl: string; apiKey: string; models: string[] },
): Promise<{ programId: string; warnings: ValidationIssue[]; model: string } | null> {
  const messages: ChatMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: buildUserMessage(ctx, history) },
  ];

  for (const model of config.models) {
    const alive = await probeModel(config.baseUrl, config.apiKey, model);
    if (!alive) continue;

    const content = await callModelOnce(config.baseUrl, config.apiKey, model, messages);
    if (!content) continue;
    const raw = extractJson(content) as AiProgramRaw | null;
    if (!raw) continue;

    const normalized = normalizeProgram(raw, ctx);
    if (!normalized || !normalized.validation.ok) continue;

    try {
      const programId = await persistGeneratedProgram(
        {
          userId: ctx.userId,
          title: normalized.title,
          trainingType: "BODYBUILDING",
          goal: normalized.goal,
          splitType: normalized.splitType,
          sessionsPerWeek: normalized.sessionsPerWeek,
          generationNotes: normalized.generationNotes,
          generationSource: `AI:${model}`,
          sourceOnboardingId: ctx.sourceOnboardingId,
          durationWeeks: normalized.durationWeeks,
          deloadWeek: normalized.deloadWeek,
          startDate: inclusionStartDate(ctx),
          endDate: inclusionEndDate(ctx, normalized.durationWeeks),
          timeZone: ctx.timeZone,
          programWeek0Cal: calendarStartOfWeek(zonedToday(new Date(), ctx.timeZone)),
          todayCal: zonedToday(new Date(), ctx.timeZone),
        },
        normalized.days,
      );
      return { programId, warnings: normalized.validation.warnings, model };
    } catch (error) {
      console.error(`AI persist failed for model ${model}`, error);
    }
  }
  return null;
}

function inclusionStartDate(ctx: AiContext): Date {
  return calendarToInstantAtHour(zonedToday(new Date(), ctx.timeZone), 0, ctx.timeZone);
}

function inclusionEndDate(ctx: AiContext, durationWeeks: number): Date {
  const startCal = zonedToday(new Date(), ctx.timeZone);
  const endCal = addCalendarDays(startCal, durationWeeks * 7);
  return calendarToInstantAtHour(endCal, 0, ctx.timeZone);
}

export async function generateProgramWithAi(
  userId: string,
  options: GenerateProgramOptions = {},
): Promise<{ programId: string; warnings: ValidationIssue[] }> {
  if (!options.replace) {
    const existing = await prisma.workoutProgram.findFirst({
      where: { userId, status: "ACTIVE" },
      select: { id: true },
    });
    if (existing) return { programId: existing.id, warnings: [] };
  }

  const ctx = await loadContext(userId);

  if (ctx.trainingType !== "BODYBUILDING") {
    return generateProgram(userId, options);
  }

  const isSubscriber = await hasActiveSubscription(userId);
  const quota = await getQuotaState(ctx, isSubscriber);
  if (!quota.canGenerate) {
    throw new AiQuotaError(quota.reason ?? "MONTHLY_CAP");
  }

  if (inFlightUsers.has(userId)) {
    throw new Error("یک فرایند ساخت برنامه برای این کاربر در حال اجراست؛ لطفاً تا پایان آن صبر کنید.");
  }
  inFlightUsers.add(userId);

  try {
    const history = options.replace ? await loadProgramHistory(userId) : [];
    const config = await getAiProgramConfig();
    const ai = await attemptAiBuild(ctx, history, config);
    if (ai) {
      await commitQuota(ctx, isSubscriber, ai.model);
      return { programId: ai.programId, warnings: ai.warnings };
    }
    console.warn("AI generation produced no valid program; falling back to the algorithm.");
  } catch (error) {
    console.error("AI generation errored; falling back to the algorithm.", error);
  } finally {
    inFlightUsers.delete(userId);
  }

  return generateProgram(userId, options);
}
