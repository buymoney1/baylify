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
import { getAiProgramConfig } from "@/lib/ai-config";
import { GOAL_FA, SPLIT_FA, EXPERIENCE_FA, muscleFa } from "@/lib/labels";

const TOTAL_WEEKS = 8;
const FREE_KIND = "FREE";
const SUB_KIND = "SUBSCRIPTION";
const SUBS_PER_MONTH = 2;

/** Users with an AI build currently running in this server process. */
const inFlightUsers = new Set<string>();

/* ------------------------------------------------------------------ */
/* Quota errors                                                        */
/* ------------------------------------------------------------------ */

export type AiQuotaReason = "NO_PHONE" | "FREE_EXHAUSTED" | "MONTHLY_CAP";

const QUOTA_MESSAGES: Record<AiQuotaReason, string> = {
  NO_PHONE: "برای ساخت برنامه با هوش مصنوعی، ابتدا شماره موبایل حساب خود را تأیید کنید.",
  FREE_EXHAUSTED:
    "سهمیه رایگان اولیهٔ ساخت برنامه با هوش مصنوعی برای این شماره استفاده شده است. برای دریافت برنامهٔ جدید، اشتراک تهیه کنید.",
  MONTHLY_CAP:
    "سقف ساخت برنامه با هوش مصنوعی برای این ماه (۲ بار در ماه) پر شده است. ماه آینده یا با تمدید اشتراک دوباره تلاش کنید.",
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
  // Strip an opening ```json / ``` fence and its closing partner.
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  // Fallback: slice from the first { to the last }.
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

function toDraftExercise(row: PoolExercise, sets: number, repMin: number | null, repMax: number | null, restSeconds: number): DraftExercise {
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
      // IMPORTANT: NO isActive/isApproved filter — the AI gets the full catalog.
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
    ? (answers.cardioTypes.filter((t): t is string => typeof t === "string").slice(0, 4))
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
    injuries: injuryRows.map((r) => ({ area: r.area, severity: r.severity ?? null, description: r.description ?? null })),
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

const SYSTEM_PROMPT = `You are an elite Strength & Conditioning Coach, Biomechanics Specialist, and Evidence-Based Bodybuilding Programmer.
Design a precision, scientifically sound, individualized Bodybuilding ("BODYBUILDING") workout program tailored to the user's profile, goals, equipment, injuries/limitations, schedule, session duration, priority muscles, and previous program history.

CRITICAL OUTPUT REQUIREMENT — STRICT JSON ONLY:
- Respond with ONLY valid JSON. No markdown fences, no prose before or after.
- Field names, types and enums MUST align with the schema described below.
- Every selected exercise MUST exist in the provided "availableExercises" catalog and MUST include its exact "id" and exact "slug" from that list. NEVER invent exercises, ids, or slugs.

HARD CONSTRAINTS (must be satisfied EXACTLY):
1. SCHEDULE — the "days" array MUST contain EXACTLY "requirements.requiredWorkoutDayCount" workout days, and their "weekday" values MUST be EXACTLY the integers listed in "requirements.requiredWeekdays" (Persian week: 0=Saturday … 6=Friday), one distinct weekday per day. Do NOT add, drop or invent days/weekdays. (Server enforces this; a mismatch is rejected.)
2. SAFETY / INJURIES — "user.injuries" lists every active injury (area + severity + description) and "user.movementRestriction" flags movement limits. For ANY injured area — especially LOWER_BACK (کمر) and NECK (گردن) — NEVER choose movements that load or shear it: for LOWER_BACK avoid heavy spinal flexion/extension, bent-over barbell rows/deadlifts, good-mornings and unsupported free-weight hinges; for NECK avoid heavy shrugs, neck-loaded pressing and behind-the-neck drills. Prefer stable, controlled, well-supported alternatives. No exercise may stress an injured area.
3. PRIORITY MUSCLES — every muscle in "user.muscleFocus" MUST be trained for real somewhere in the week (as a PRIMARY target of at least one exercise, with sensible weekly volume). Never forget a priority muscle.
4. SESSION SIZE & TIME — each workout day must contain a realistic number of exercises for "user.sessionDurationMin" (≈4–6 exercises for ~60 min, 5–7 for ~75–90 min, 3–4 for ~30–40 min) with balanced sets and rest — NOT a single lonely exercise.
5. FULL-BODY COVERAGE — across the week, EVERY major muscle group MUST receive real, logical training volume — chest, back (lats/upper back), shoulders (front/side/rear heads), biceps, triceps, quads, hamstrings, glutes, calves and core — UNLESS a muscle or area must be spared because of an active injury ("user.injuries"), pain, or a medical/movement restriction ("user.movementRestriction"). Do not silently drop any muscle for reasons other than injury/limitation.
6. VALID REP RANGES — "repMax" MUST always be strictly greater than "repMin". NEVER output a degenerate/equal range such as 12–12. Use meaningful ranges suited to the exercise's role: e.g. 6–8, 6–10, 8–10, 8–12 for compounds; 10–12, 12–15, 15–20 for isolation/calves/core.

COACHING & EXERCISE SCIENCE RULES:
1. Catalog & Safety: Select ONLY from "availableExercises". Respect the user's equipment, injuries and movement limitations. Prefer safe, biomechanically sound, high-stimulus bodybuilding movements; avoid inappropriate/high-risk selections for the user's state.
2. Session Structure & Ordering: Order exercises scientifically within each day — primary compound/heavy first, secondary/accessory next, isolation last, and ALWAYS place core/abs (CORE) at the very end. Avoid redundant stacking of identical movements/angles in the same session, and never program the exact same movement twice in one session.
3. Title/Focus fidelity: "titleFa" and "focus" MUST accurately reflect the actual muscles/exercises of THAT day; never label a day with muscles it does not train.
4. Volume, Split & Time Budget: Align weekly muscle volume (direct + indirect), split structure, sets, rep ranges (repMin/repMax), rirTarget and restSeconds with the user's goal, experience level, priority muscles (muscleFocus), cardio days, and sessionDurationMin (the estimated session time must stay within ~budget×1.2).
5. Compound vs Isolation prescriptions: heavy compounds → goal-appropriate rep ranges with longer rest (120–180s); isolation/accessory → higher reps with shorter rest (60–90s).
6. History-Driven Progression & Variety: If "programHistory" is provided, avoid stale repetition, introduce fresh angles/exercises/ordering, and give extra smart attention to priority muscles or muscles under-trained in prior cycles. Do NOT repeat an identical movement on consecutive/nearby days of the new program.
7. Movement & Muscle Balance: Keep the weekly plan balanced — push vs pull volume, compound vs isolation ratio, anterior vs posterior chains, biceps vs triceps, quads vs hamstrings/glutes, all three deltoid heads, and varied back angles (vertical + horizontal pull). A priority muscle may get extra attention, but balance must never collapse.
8. Daily coach note ("dailyNoteFa"): For EVERY workout day write EXACTLY 1–2 short, fluent, professional Persian sentences that connect the user's REAL profile details (primary/secondary goal, experience & training history, injuries/limitations, priority muscles, session duration, cardio-day interplay) with the SPECIFIC exercise selection/order/logic of that day. Avoid clichés such as "ترکیبی از حرکات با تجهیزات موجود". The note MUST be consistent with the exercises actually in that day: if, for example, a shoulder-press movement IS present, do not claim it was removed — instead explain how to perform it safely/controlled given any limitation; and NEVER claim the user will perform an exercise that is not in that day.

ENUMS:
- goal: MUSCLE_GAIN | FAT_LOSS | STRENGTH | GENERAL_FITNESS | SKILL_DEVELOPMENT | MAINTENANCE | ENDURANCE | PERFORMANCE
- splitType: FULL_BODY | UPPER_LOWER | PUSH_PULL_LEGS | BRO_SPLIT | SKILL_BASED | CUSTOM
- weekday: Persian-week integer, 0 = Saturday … 6 = Friday.

RESPONSE JSON SHAPE (exact):
{
  "program": { "title": "string", "trainingType": "BODYBUILDING", "goal": "ENUM", "splitType": "ENUM", "sessionsPerWeek": number, "generationNotes": "string (Persian summary)" },
  "cycle": { "title": "string", "durationWeeks": number, "deloadWeek": number, "notes": "string" },
  "days": [
    {
      "dayNumber": number,
      "weekday": number,
      "title": "string",
      "titleFa": "string",
      "focus": "string",
      "dailyNoteFa": "string (1-2 concise Persian sentences tying profile to this day)",
      "estimatedMinutes": number,
      "isRestDay": false,
      "exercises": [
        { "exerciseId": "exact id", "slug": "exact slug", "order": number, "sets": number, "repMin": number, "repMax": number, "rirTarget": number, "restSeconds": number, "coachingNotes": "string or null" }
      ]
    }
  ]
}`;

function buildUserMessage(ctx: AiContext, history: unknown[]): string {
  // Compact catalog: [id, slug, nameFa(or name), primary[], secondary[], equipment[]]
  const catalog = ctx.pool.map((p) => [
    p.id,
    p.slug,
    p.nameFa ?? p.name,
    p.primaryMuscles,
    p.secondaryMuscles,
    p.equipment,
  ]);

  // The exact schedule the server will enforce (deterministic weekdays).
  const requiredWeekdays = resolveTrainingWeekdays(ctx.sessionsPerWeek, ctx.preferredWeekdays);

  const payload = {
    outputLanguage: "fa",
    requirements: {
      requiredWorkoutDayCount: ctx.sessionsPerWeek,
      requiredWeekdays,
      requiredMuscleFocus: ctx.focus,
      targetSessionMinutes: ctx.durationMin,
      weekdayConvention: "0=Saturday … 6=Friday (Persian week)",
      daysArrayMustMatchRequiredCountAndWeekdaysExactly: true,
    },
    user: ctx.profilePayload,
    programHistory: history,
    availableExercisesHeader: ["id", "slug", "nameFa", "primaryMuscles", "secondaryMuscles", "equipment"],
    // Persian legends so the note can use natural muscle names.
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

/**
 * Cheap liveness probe for a model: send a tiny prompt and check that the
 * gateway returns any non-empty content. This lets us pick the highest-priority
 * model that actually answers BEFORE sending the (large) real program request,
 * so dead/rate-limited models are skipped without wasting the big call.
 */
async function probeModel(baseUrl: string, apiKey: string, model: string): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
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

  // Phase 1 — resolve every raw day into validated exercises (dropping unknown
  // exercises, equipment we cannot satisfy, and injury-blocked movements).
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
      // Resolve by id first, then by slug — must exist in the catalog.
      let row: PoolExercise | undefined;
      const idRaw = typeof exRaw.exerciseId === "string" ? exRaw.exerciseId : null;
      const slugRaw = typeof exRaw.slug === "string" ? exRaw.slug : null;
      if (idRaw && ctx.poolById.has(idRaw)) row = ctx.poolById.get(idRaw);
      else if (slugRaw && ctx.poolBySlug.has(slugRaw)) row = ctx.poolBySlug.get(slugRaw);
      if (!row) continue;
      // Never program the same movement twice in a single session.
      if (seenInDay.has(row.id)) continue;

      // Equipment must be satisfiable with what the user actually has.
      if (!equipmentSatisfied(taxonomyOf(row), ctx.equipment)) continue;
      // Injury safety: drop movements fully blocked by an active injury.
      const verdict = injuryVerdict(taxonomyOf(row), ctx.injuryAreas);
      if (verdict.level === "blocked") continue;
      seenInDay.add(row.id);

      const sets = asInt(exRaw.sets, 1, 10, 3);
      const repMin = asOptInt(exRaw.repMin, 1, 30);
      // Guarantee a meaningful range: repMax must be strictly greater than repMin
      // (never a degenerate 12–12). When the model omits or collapses the range,
      // fall back to a sensible hypertrophy default anchored on repMin.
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

  // Phase 2 — schedule compliance. The model MUST return exactly the required
  // number of workout days. A mismatch is rejected here so the orchestrator can
  // try the next model, then fall back to the deterministic engine.
  if (builtDays.length !== ctx.sessionsPerWeek) return null;

  // Weekdays are assigned deterministically to the user's exact selected days
  // (chronological), guaranteeing the output matches the real schedule even if
  // the model returned different/empty weekdays.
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
    // Injuries are enforced per-exercise above via injuryVerdict; do not over-block.
    blockedMuscles: new Set<MuscleGroup>(),
    equipment: ctx.equipment,
    days: draftDays,
  };

  const validation = validateProgram(draftProgram);

  // Priority-muscle coverage: every muscleFocus muscle must appear as a PRIMARY
  // target of at least one exercise across the week.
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

function monthBucket(timeZone: string | null): string {
  const cal = zonedToday(new Date(), timeZone);
  return `${cal.year}-${String(cal.month).padStart(2, "0")}`;
}

/**
 * Read-only snapshot of a user's AI-generation quota, used by the UI to explain
 * limits before a rebuild is started. A quota row is only ever created AFTER a
 * program is successfully persisted (see `commitQuota`), so the mere existence
 * of a row means "consumed".
 */
export type AiQuotaStatus = {
  isSubscriber: boolean;
  /** Free user: whether their one lifetime free AI build is still unused. */
  freeAvailable: boolean;
  freeUsed: boolean;
  /** Subscriber: monthly cap and usage (all values are 0 for free users). */
  monthlyLimit: number;
  monthlyUsed: number;
  monthlyRemaining: number;
  canGenerate: boolean;
  reason?: AiQuotaReason;
};

/** Compute the current quota state from live data (no writes). */
async function getQuotaState(ctx: AiContext, isSubscriber: boolean): Promise<AiQuotaStatus> {
  const month = monthBucket(ctx.timeZone);
  const phoneKey = ctx.phone ?? `user:${ctx.userId}`;

  if (!isSubscriber) {
    const freeUsed =
      (await prisma.aiProgramUsage.count({ where: { kind: FREE_KIND, dedupeKey: `free:${phoneKey}` } })) > 0;
    return {
      isSubscriber: false,
      freeAvailable: !freeUsed,
      freeUsed,
      monthlyLimit: 0,
      monthlyUsed: 0,
      monthlyRemaining: 0,
      canGenerate: !freeUsed,
      reason: freeUsed ? "FREE_EXHAUSTED" : undefined,
    };
  }

  const monthlyUsed = await prisma.aiProgramUsage.count({
    where: { userId: ctx.userId, kind: SUB_KIND, month },
  });
  const monthlyRemaining = Math.max(0, SUBS_PER_MONTH - monthlyUsed);
  return {
    isSubscriber: true,
    freeAvailable: false,
    freeUsed: false,
    monthlyLimit: SUBS_PER_MONTH,
    monthlyUsed,
    monthlyRemaining,
    canGenerate: monthlyRemaining > 0,
    reason: monthlyRemaining > 0 ? undefined : "MONTHLY_CAP",
  };
}

/** Public, lightweight quota lookup for pages/dialogs (no exercise-catalog load). */
export async function getAiQuotaStatus(userId: string): Promise<AiQuotaStatus> {
  const [user, pref, sub] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { phone: true } }),
    prisma.userPreference.findUnique({ where: { userId }, select: { timeZone: true } }),
    prisma.userSubscription.findFirst({
      where: { userId, status: "ACTIVE", expiresAt: { gt: new Date() } },
      select: { id: true },
    }),
  ]);
  const month = monthBucket(pref?.timeZone ?? null);
  const phoneKey = user?.phone ?? `user:${userId}`;
  const isSubscriber = Boolean(sub);

  if (!isSubscriber) {
    const freeUsed =
      (await prisma.aiProgramUsage.count({ where: { kind: FREE_KIND, dedupeKey: `free:${phoneKey}` } })) > 0;
    return {
      isSubscriber: false,
      freeAvailable: !freeUsed,
      freeUsed,
      monthlyLimit: 0,
      monthlyUsed: 0,
      monthlyRemaining: 0,
      canGenerate: !freeUsed,
      reason: freeUsed ? "FREE_EXHAUSTED" : undefined,
    };
  }

  const monthlyUsed = await prisma.aiProgramUsage.count({
    where: { userId, kind: SUB_KIND, month },
  });
  const monthlyRemaining = Math.max(0, SUBS_PER_MONTH - monthlyUsed);
  return {
    isSubscriber: true,
    freeAvailable: false,
    freeUsed: false,
    monthlyLimit: SUBS_PER_MONTH,
    monthlyUsed,
    monthlyRemaining,
    canGenerate: monthlyRemaining > 0,
    reason: monthlyRemaining > 0 ? undefined : "MONTHLY_CAP",
  };
}

/**
 * Record a consumed quota slot. MUST be called only after the new program has
 * been successfully persisted — this is what makes "no consumption on failure"
 * hold: if generation errors, is aborted, or the user leaves, no row is written.
 *
 * Race-safety: the unique `dedupeKey` guarantees the free slot can be used once
 * per phone and each subscription slot once per month; a duplicate insert (a
 * concurrent request that already committed) is swallowed so we never exceed the
 * limits and never crash the successful request.
 */
async function commitQuota(ctx: AiContext, isSubscriber: boolean, model: string): Promise<void> {
  const month = monthBucket(ctx.timeZone);
  const phoneKey = ctx.phone ?? `user:${ctx.userId}`;

  if (!isSubscriber) {
    await prisma.aiProgramUsage
      .create({
        data: {
          userId: ctx.userId,
          phone: ctx.phone ?? "",
          month,
          kind: FREE_KIND,
          slot: 0,
          model,
          dedupeKey: `free:${phoneKey}`,
        },
      })
      .catch(() => undefined);
    return;
  }

  for (let slot = 1; slot <= SUBS_PER_MONTH; slot += 1) {
    const dedupeKey = `sub:${ctx.userId}:${month}:${slot}`;
    try {
      await prisma.aiProgramUsage.create({
        data: {
          userId: ctx.userId,
          phone: ctx.phone ?? "",
          month,
          kind: SUB_KIND,
          slot,
          model,
          dedupeKey,
        },
      });
      return;
    } catch {
      // Slot already committed this month; try the next one.
    }
  }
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
    // Probe first: skip models that don't respond at all, so the (large) real
    // request is sent only to the highest-priority model that actually answers.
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
      // Fall through to the next model.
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

/**
 * Generate a program for BODYBUILDING users via the AI planner, with a hard
 * fallback to the deterministic algorithmic engine. Non-bodybuilding users go
 * straight to the algorithm. Quota is enforced only for the AI path.
 */
export async function generateProgramWithAi(
  userId: string,
  options: GenerateProgramOptions = {},
): Promise<{ programId: string; warnings: ValidationIssue[] }> {
  // Same short-circuit as the algorithm: keep an existing ACTIVE program unless
  // a replacement is explicitly requested.
  if (!options.replace) {
    const existing = await prisma.workoutProgram.findFirst({
      where: { userId, status: "ACTIVE" },
      select: { id: true },
    });
    if (existing) return { programId: existing.id, warnings: [] };
  }

  const ctx = await loadContext(userId);

  // Only BODYBUILDING uses the AI planner; other training types stay algorithmic.
  if (ctx.trainingType !== "BODYBUILDING") {
    return generateProgram(userId, options);
  }

  const isSubscriber = await hasActiveSubscription(userId);
  const quota = await getQuotaState(ctx, isSubscriber);
  if (!quota.canGenerate) {
    throw new AiQuotaError(quota.reason ?? "MONTHLY_CAP");
  }

  // Guard against two simultaneous builds in the same server process so a user
  // can never end up with two programs created from a double click.
  if (inFlightUsers.has(userId)) {
    throw new Error("یک فرایند ساخت برنامه برای این کاربر در حال اجراست؛ لطفاً تا پایان آن صبر کنید.");
  }
  inFlightUsers.add(userId);

  try {
    const history = options.replace ? await loadProgramHistory(userId) : [];
    const config = await getAiProgramConfig();
    const ai = await attemptAiBuild(ctx, history, config);
    if (ai) {
      // Quota is consumed ONLY here — after the new program has been persisted.
      await commitQuota(ctx, isSubscriber, ai.model);
      return { programId: ai.programId, warnings: ai.warnings };
    }
    console.warn("AI generation produced no valid program; falling back to the algorithm.");
  } catch (error) {
    console.error("AI generation errored; falling back to the algorithm.", error);
  } finally {
    inFlightUsers.delete(userId);
  }

  // AI failed entirely → fall back to the deterministic engine so the user always
  // gets a valid, stored program. No quota was consumed on this path.
  return generateProgram(userId, options);
}
