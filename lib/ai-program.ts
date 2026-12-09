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
import { getAiProgramConfig, getCapacityPackConfig, type AiProgramConfig } from "@/lib/ai-config";
import { ensureAvalaiCatalogFile, isAvalaiBaseUrl } from "@/lib/avalai-files";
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
- Every exercise MUST come from "availableExercises" — provided inline in the request, or inside the attached exercise-catalog file when the request includes one — with its EXACT "id" and EXACT "slug". Never invent exercises, IDs, or slugs.

PROFILE FIDELITY — EVERY EXPLICIT USER CHOICE IS BINDING (never ignore or "improve" it):
- Read and obey EVERY field in "user" and "requirements" before designing anything. Never substitute your own preference for an explicit selection.
- SPLIT: If "user.preferredSplit" is anything other than AUTO, "program.splitType" MUST equal it AND the daily exercise layout MUST follow that split's real structure (see SPLIT SEMANTICS). In particular, FULL_BODY means EVERY training day is a complete full-body session — a primary/compound movement for chest, back, shoulders, quads, hamstrings/glutes, plus isolation/core as time allows — NOT an upper/lower, push/pull/legs or bro split.
- SESSION LENGTH: "user.sessionDurationMin" is a HARD time budget. Each day's "estimatedMinutes" MUST be AT LEAST that value (target = exactly the budget up to budget + 10 min). A 60-minute request must yield ~60–70 minutes of real work — never 45–55.
- TRAINING DAYS: honor "user.trainingDays"/"requirements.requiredWeekdays" exactly.
- EQUIPMENT & LOCATION: only select movements allowed by "user.equipment" and "user.trainingLocation"; never assume gym machines for a home user or vice versa.
- GOAL, EXPERIENCE, NOTES, CARDIO PROFILE, INJURIES and PRIORITY MUSCLES: honor them literally in selection, volume, ordering and notes.

SPLIT SEMANTICS (apply the selected split exactly):
- FULL_BODY (تمام بدن در یک روز): every session directly trains all major muscle groups in that single day (chest, back, shoulders, quads, hamstrings/glutes, arms, calves, core) with safe, time-efficient exercise counts.
- UPPER_LOWER: alternate upper-body and lower-body sessions; do not mix a full-body day in.
- PUSH_PULL_LEGS: group pushing muscles, pulling muscles and legs into their own days.
- BRO_SPLIT: concentrate on one or two muscle groups per day.
- SKILL_BASED / CUSTOM: follow the closest coherent structure implied by the profile and notes.
- AUTO: choose the split that best fits "user.sessionsPerWeek", goal and experience, then keep it consistent across the week.

HARD CONSTRAINTS (must be satisfied 100%):
1. SCHEDULE & SPLIT — "days" MUST contain EXACTLY "requirements.requiredWorkoutDayCount" workout days, and "weekday" values MUST be EXACTLY the integers in "requirements.requiredWeekdays" (0=Saturday … 6=Friday), one distinct weekday per day. Never add, drop, or reorder schedule days. When "requirements.requiredSplitType" is not AUTO, "program.splitType" MUST equal it and the day contents must follow the matching SPLIT SEMANTICS above.
2. SAFETY, INJURIES & LIMITATIONS — Honor every active item in "user.injuries" (area, severity, description), "user.movementRestriction", and relevant medical/note flags:
  - Never program exercises that shear, impinge, or overload an injured/restricted joint or tissue.
  - For LOWER_BACK (کمر): avoid heavy axial spinal loading, unsupported free-weight hinges/good-mornings, heavy bent-over barbell rows, and high-flexion shear; prefer chest-supported rows, supported machines, cable/supported alternatives where safe, and controlled mechanics.
  - For NECK (گردن): avoid heavy shrugs, behind-the-neck pressing, and neck-straining postures; favor controlled, neutral-cervical options.
  - For SHOULDER / ELBOW / WRIST / KNEE / HIP / ANKLE: respect joint stress profiles and select joint-friendly angles, grips, and implements.
3. PRIORITY MUSCLES — Every muscle in "user.muscleFocus" MUST appear as a PRIMARY target ("primaryMuscles") of at least one exercise in the week with meaningful, well-distributed volume.
4. SESSION DURATION & NO UNDER-DOSING — Each day's "estimatedMinutes" MUST be AT LEAST "requirements.targetSessionMinutes" and MUST NOT fall below it:
  - Aim for a realistic workout duration right AT or slightly ABOVE "requirements.targetSessionMinutes" (target = targetSessionMinutes to targetSessionMinutes + 10 min; e.g., for a 60-minute request produce ~60–70 min, never 45–55 min).
  - Compute the real time from sets × (rest + work) + warm-up. If that sum is below the target, ADD a non-redundant accessory/isolation/unilateral/core exercise or increase sets within a sane volume cap until the day reaches the budget.
  - Typical counts for a genuine duration: ~30–40 min → 4–5 exercises; ~45–60 min → 5–7 exercises; ~75–90 min → 7–9 exercises (with appropriate sets/rest). Do not simply label a short session with a longer "estimatedMinutes" — the exercise list itself must justify the time.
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

function buildUserMessage(
  ctx: AiContext,
  history: unknown[],
  options: { includeCatalog: boolean },
): string {
  const requiredWeekdays = resolveTrainingWeekdays(ctx.sessionsPerWeek, ctx.preferredWeekdays);
  const requiredWeekdayLabelsFa = requiredWeekdays.map((w) => WEEKDAY_LABELS[w]);
  const requiredSplitType = ctx.preferredSplit;
  const splitInstruction =
    requiredSplitType === "AUTO"
      ? "AUTO — choose the split that best fits sessionsPerWeek, goal and experience, and keep it consistent across the week."
      : `EXACT — program.splitType MUST be ${requiredSplitType} and the day contents MUST follow its SPLIT SEMANTICS (e.g. FULL_BODY trains the whole body every session).`;

  const payload: Record<string, unknown> = {
    outputLanguage: "fa",
    requirements: {
      requiredWorkoutDayCount: ctx.sessionsPerWeek,
      requiredWeekdays,
      requiredWeekdayLabelsFa,
      requiredSplitType,
      splitInstruction,
      requiredMuscleFocus: ctx.focus,
      targetSessionMinutes: ctx.durationMin,
      minimumSessionMinutes: ctx.durationMin,
      targetMaxSessionMinutes: ctx.durationMin + 10,
      sessionDurationRule:
        "Every day's estimatedMinutes MUST be >= minimumSessionMinutes (ideally target..targetMax). Never deliver 45–55 min for a 60-min request; add exercises/sets if the real time falls short.",
      weekdayConvention: "0=Saturday … 6=Friday (Persian week)",
      daysArrayMustMatchRequiredCountAndWeekdaysExactly: true,
    },
    user: ctx.profilePayload,
    programHistory: history,
    availableExercisesHeader: ["id", "slug", "nameFa", "primaryMuscles", "secondaryMuscles", "equipment"],
    muscleLegend: MUSCLE_LABELS,
    equipmentLegend: EQUIPMENT_LABELS,
  };

  if (options.includeCatalog) {
    // Non-AvalAI providers: keep the full catalog inline (no File API/RAG).
    payload.availableExercises = ctx.pool.map((p) => [
      p.id,
      p.slug,
      p.nameFa ?? p.name,
      p.primaryMuscles,
      p.secondaryMuscles,
      p.equipment,
    ]);
  } else {
    // AvalAI: the catalog is uploaded once and attached by file_id.
    payload.catalogFile = {
      attached: true,
      contains: "availableExercises",
      header: ["id", "slug", "nameFa", "primaryMuscles", "secondaryMuscles", "equipment"],
      instruction:
        "فایل JSON پیوست، کاتالوگ کامل حرکات است. فقط از همان id و slugهای داخل فایل استفاده کن.",
    };
  }

  return JSON.stringify(payload);
}

/* ------------------------------------------------------------------ */
/* Model calls                                                         */
/* ------------------------------------------------------------------ */

type ChatMessage = { role: "system" | "user"; content: string };

function authHeaders(apiKey: string): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  // Keyless providers (e.g. a local OpenAI-compatible server) get no auth header.
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  return headers;
}

async function probeModel(baseUrl: string, apiKey: string, model: string): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7_000);
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: authHeaders(apiKey),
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
      headers: authHeaders(apiKey),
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
/* AvalAI file-based calls (/v1/responses + input_file)                */
/* ------------------------------------------------------------------ */

/**
 * Model families that are known to accept document file inputs on AvalAI's
 * OpenAI-compatible routes. This is an explicit compatibility check: having a
 * file_id never implies that every model can read it.
 */
const FILE_INPUT_MODEL_HINTS = [
  "gemini",
  "claude",
  "gpt-4o",
  "gpt-4.1",
  "gpt-5",
  "o3",
  "o4",
];

function supportsFileInput(model: string): boolean {
  const m = model.toLowerCase();
  return FILE_INPUT_MODEL_HINTS.some((hint) => m.includes(hint));
}

function extractResponsesText(json: unknown): string | null {
  if (!json || typeof json !== "object") return null;
  const rec = json as Record<string, unknown>;
  if (typeof rec.output_text === "string" && rec.output_text.trim().length > 0) {
    return rec.output_text;
  }
  const output = Array.isArray(rec.output) ? rec.output : [];
  const parts: string[] = [];
  for (const item of output) {
    if (!item || typeof item !== "object") continue;
    const content = (item as Record<string, unknown>).content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (!part || typeof part !== "object") continue;
      const p = part as Record<string, unknown>;
      if (p.type === "output_text" && typeof p.text === "string") parts.push(p.text);
    }
  }
  return parts.length ? parts.join("\n") : null;
}

type FileCallResult =
  | { ok: true; content: string | null; status: number }
  | { ok: false; reason: "AUTH" | "TEMPORARY" | "UNSUPPORTED"; status?: number };

type PostedJson =
  | { ok: true; res: Response }
  | { ok: false; reason: "AUTH" | "TEMPORARY" | "UNSUPPORTED"; status?: number };

/**
 * POST JSON with a small retry budget for 429/5xx/network errors. Used only by
 * the AvalAI file-based routes so temporary rate limits do not cause a method
 * switch (inline catalog) or URL switch too early.
 */
async function postJsonWithRetries(
  url: string,
  apiKey: string,
  body: unknown,
  label: string,
): Promise<PostedJson> {
  const delays = [700, 1800];
  for (let attempt = 0; ; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 120_000);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: authHeaders(apiKey),
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (res.status === 401) {
        console.error(`[ai] ${label} rejected (authentication)`, { url, status: 401 });
        return { ok: false, reason: "AUTH", status: 401 };
      }
      if (res.status === 403) {
        console.error(`[ai] ${label} rejected (permission)`, { url, status: 403 });
        return { ok: false, reason: "UNSUPPORTED", status: 403 };
      }
      if (res.status === 429 || res.status >= 500) {
        if (attempt < delays.length) {
          console.warn(`[ai] ${label} got a temporary status; retrying`, {
            url,
            status: res.status,
            attempt: attempt + 1,
          });
          await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
          continue;
        }
        return { ok: false, reason: "TEMPORARY", status: res.status };
      }
      if (!res.ok) {
        console.warn(`[ai] ${label} unsupported/failed`, { url, status: res.status });
        return { ok: false, reason: "UNSUPPORTED", status: res.status };
      }
      return { ok: true, res };
    } catch {
      if (attempt < delays.length) {
        console.warn(`[ai] ${label} network error; retrying`, {
          url,
          attempt: attempt + 1,
        });
        await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
        continue;
      }
      return { ok: false, reason: "TEMPORARY" };
    } finally {
      clearTimeout(timeout);
    }
  }
}

/**
 * Ask AvalAI `/v1/responses` to read the uploaded exercise catalog by file_id
 * (OpenAI-style `input_file`).
 */
async function callResponsesWithFile(
  baseUrl: string,
  apiKey: string,
  model: string,
  userText: string,
  fileId: string,
): Promise<FileCallResult> {
  const posted = await postJsonWithRetries(
    `${baseUrl}/responses`,
    apiKey,
    {
      model,
      instructions: SYSTEM_PROMPT,
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: userText },
            { type: "input_file", file_id: fileId },
          ],
        },
      ],
      temperature: 0.4,
    },
    "file-based responses request",
  );
  if (!posted.ok) return posted;

  let json: unknown = null;
  try {
    json = await posted.res.json();
  } catch {
    return { ok: false, reason: "UNSUPPORTED", status: posted.res.status };
  }
  return { ok: true, content: extractResponsesText(json), status: posted.res.status };
}

/**
 * Gemini-style Chat Completions file part (`{ type: "file", file: { file_id } }`),
 * documented by AvalAI as the Chat Completions way to attach an uploaded file.
 */
async function callChatWithFile(
  baseUrl: string,
  apiKey: string,
  model: string,
  userText: string,
  fileId: string,
): Promise<FileCallResult> {
  const posted = await postJsonWithRetries(
    `${baseUrl}/chat/completions`,
    apiKey,
    {
      model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            { type: "text", text: userText },
            { type: "file", file: { file_id: fileId } },
          ],
        },
      ],
      temperature: 0.4,
    },
    "file-based chat request",
  );
  if (!posted.ok) return posted;

  let json: unknown = null;
  try {
    json = await posted.res.json();
  } catch {
    return { ok: false, reason: "UNSUPPORTED", status: posted.res.status };
  }
  const rec = json as { choices?: { message?: { content?: unknown } }[] };
  const content = rec.choices?.[0]?.message?.content;
  return {
    ok: true,
    content: typeof content === "string" ? content : null,
    status: posted.res.status,
  };
}

/** Gemini models accept files on Chat Completions; other families use Responses. */
function callFileModel(
  baseUrl: string,
  apiKey: string,
  model: string,
  userText: string,
  fileId: string,
): Promise<FileCallResult> {
  if (model.toLowerCase().includes("gemini")) {
    return callChatWithFile(baseUrl, apiKey, model, userText, fileId);
  }
  return callResponsesWithFile(baseUrl, apiKey, model, userText, fileId);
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

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

/** Consume one purchased capacity-pack slot for the month, if any remain. */
async function consumePackSlot(userId: string, phone: string, month: string, model: string): Promise<void> {
  // Read the used slots first so the normal path never relies on a unique
  // constraint violation for control flow (Prisma logs those as errors).
  const [credits, usedRows] = await Promise.all([
    prisma.aiProgramUsage.count({ where: { userId, kind: PACK_KIND, month } }),
    prisma.aiProgramUsage.findMany({
      where: { userId, kind: PACK_USE_KIND, month },
      select: { dedupeKey: true },
    }),
  ]);
  const used = new Set(usedRows.map((row) => row.dedupeKey));

  for (let slot = 1; slot <= credits; slot += 1) {
    const dedupeKey = `packuse:${userId}:${month}:${slot}`;
    if (used.has(dedupeKey)) continue;
    try {
      await prisma.aiProgramUsage.create({
        data: { userId, phone, month, kind: PACK_USE_KIND, slot, model, dedupeKey },
      });
      return;
    } catch (error) {
      // Only possible on a concurrent race — try the next slot.
      if (!isUniqueViolation(error)) throw error;
      used.add(dedupeKey);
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

  const usedRows = await prisma.aiProgramUsage.findMany({
    where: { userId: ctx.userId, kind: SUB_KIND, month },
    select: { dedupeKey: true },
  });
  const used = new Set(usedRows.map((row) => row.dedupeKey));

  for (let slot = 1; slot <= SUBS_PER_MONTH; slot += 1) {
    const dedupeKey = `sub:${ctx.userId}:${month}:${slot}`;
    if (used.has(dedupeKey)) continue;
    try {
      await prisma.aiProgramUsage.create({
        data: { userId: ctx.userId, phone, month, kind: SUB_KIND, slot, model, dedupeKey },
      });
      return;
    } catch (error) {
      // Only possible on a concurrent race — try the next slot.
      if (!isUniqueViolation(error)) throw error;
      used.add(dedupeKey);
    }
  }
  // Subscription slots exhausted — fall back to a purchased capacity-pack slot.
  await consumePackSlot(ctx.userId, phone, month, model);
}

/* ------------------------------------------------------------------ */
/* Orchestration                                                       */
/* ------------------------------------------------------------------ */

type AiAttempt = {
  programId: string;
  warnings: ValidationIssue[];
  model: string;
  method: "FILE" | "DIRECT";
  baseUrl: string;
};

type ProviderAttempt = { baseUrl: string; apiKeys: string[]; models: string[] };

async function persistCandidate(
  content: string,
  ctx: AiContext,
  model: string,
  method: AiAttempt["method"],
  baseUrl: string,
  status?: number,
): Promise<AiAttempt | null> {
  const raw = extractJson(content) as AiProgramRaw | null;
  if (!raw) return null;

  const normalized = normalizeProgram(raw, ctx);
  if (!normalized || !normalized.validation.ok) return null;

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
    console.info("[ai] program generated", {
      baseUrl,
      model,
      method,
      status: status ?? 200,
    });
    return { programId, warnings: normalized.validation.warnings, model, method, baseUrl };
  } catch (error) {
    console.error(`AI persist failed for model ${model}`, error);
    return null;
  }
}

/**
 * AvalAI only: try the uploaded exercise catalog first (Files API + file_id),
 * before sending the 1200-row catalog inline. Returns null when the file
 * method is unsupported/unavailable so the caller can fall back to inline data
 * on the same URL, and only then move on to the next URL.
 */
async function attemptProviderWithFile(
  provider: ProviderAttempt,
  ctx: AiContext,
  history: unknown[],
): Promise<AiAttempt | null> {
  if (!isAvalaiBaseUrl(provider.baseUrl)) return null;

  const userText = buildUserMessage(ctx, history, { includeCatalog: false });
  const apiKeys = provider.apiKeys.length ? provider.apiKeys : [""];

  // Resolve (or upload) the catalog once per key before trying models, so a
  // bad key does not trigger the same auth error for every model.
  const fileRefs: { apiKey: string; fileId: string }[] = [];
  for (const apiKey of apiKeys) {
    const file = await ensureAvalaiCatalogFile(provider.baseUrl, apiKey, ctx.pool);
    if (file.ok) {
      fileRefs.push({ apiKey, fileId: file.fileId });
    } else {
      console.warn("[ai] AvalAI catalog file unavailable; falling back to inline catalog", {
        baseUrl: provider.baseUrl,
        reason: file.reason,
        status: file.status,
      });
    }
  }
  if (!fileRefs.length) return null;

  for (const model of provider.models) {
    if (!supportsFileInput(model)) {
      console.info("[ai] model has no known file-input support; using inline catalog", {
        baseUrl: provider.baseUrl,
        model,
      });
      continue;
    }

    for (const ref of fileRefs) {
      const response = await callFileModel(
        provider.baseUrl,
        ref.apiKey,
        model,
        userText,
        ref.fileId,
      );
      if (!response.ok) {
        console.warn("[ai] file-based generation failed; falling back to inline catalog", {
          baseUrl: provider.baseUrl,
          model,
          reason: response.reason,
          status: response.status,
        });
        continue;
      }
      if (!response.content) continue;

      const result = await persistCandidate(
        response.content,
        ctx,
        model,
        "FILE",
        provider.baseUrl,
        response.status,
      );
      if (result) return result;
    }
  }
  return null;
}

/** Inline catalog pass (all non-AvalAI providers, and AvalAI fallback). */
async function attemptProviderDirect(
  provider: ProviderAttempt,
  ctx: AiContext,
  history: unknown[],
): Promise<AiAttempt | null> {
  const messages: ChatMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: buildUserMessage(ctx, history, { includeCatalog: true }) },
  ];
  const apiKeys = provider.apiKeys.length ? provider.apiKeys : [""];

  for (const model of provider.models) {
    for (const apiKey of apiKeys) {
      const alive = await probeModel(provider.baseUrl, apiKey, model);
      if (!alive) continue;

      const content = await callModelOnce(provider.baseUrl, apiKey, model, messages);
      if (!content) continue;

      const result = await persistCandidate(content, ctx, model, "DIRECT", provider.baseUrl);
      if (result) return result;
    }
  }
  return null;
}

async function attemptAiBuild(
  ctx: AiContext,
  history: unknown[],
  config: AiProgramConfig,
): Promise<AiAttempt | null> {
  // Provider order = admin priority. For each provider:
  //   AvalAI: File API (reused file_id) → inline data
  //   Others: inline data only
  // If a provider fails entirely, continue with the next provider/URL.
  for (const provider of config.providers) {
    const fileAttempt = await attemptProviderWithFile(provider, ctx, history);
    if (fileAttempt) return fileAttempt;

    const directAttempt = await attemptProviderDirect(provider, ctx, history);
    if (directAttempt) return directAttempt;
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
