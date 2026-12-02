import type {
  EquipmentType,
  ExperienceLevel,
  FitnessGoal,
  MuscleGroup,
  PainArea,
  Prisma,
  SplitType,
  TrainingType,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  DAY_MS,
  WEEKDAY_LABELS,
  resolveTrainingWeekdays,
  type Weekday,
} from "./training-days";
import {
  addCalendarDays,
  calendarStartOfWeek,
  calendarToInstantAtHour,
  compareCalendar,
  zonedToday,
  type CalendarDate,
} from "./timezone";
import { volumeSummary } from "./training-volume";
import { estimateSessionMinutes, type ValidationIssue } from "./program-validator";
import { dayTitle, planProgram, type PlanInput, type PoolExercise } from "./program-planner";
import { EXPERIENCE_FA, GOAL_FA, SPLIT_FA, TRAINING_TYPE_FA } from "./labels";

/** The user's configured IANA timezone, or null to use the server's local one. */
async function userTimeZone(userId: string): Promise<string | null> {
  const pref = await prisma.userPreference.findUnique({ where: { userId }, select: { timeZone: true } });
  return pref?.timeZone ?? null;
}

const TOTAL_WEEKS = 8;

/**
 * Infer an experience level when the profile left it null, using the onboarding
 * training history. Keeps the engine honest for legacy/incomplete profiles
 * instead of silently defaulting everyone to the middle tier.
 */
function inferExperience(
  experience: ExperienceLevel | null,
  trainingHistoryMonths: number | null,
  trainedBefore: boolean | null,
): ExperienceLevel | null {
  if (experience) return experience;
  if (trainingHistoryMonths != null) {
    const m = trainingHistoryMonths;
    if (m >= 24) return "ADVANCED";
    if (m >= 6) return "INTERMEDIATE";
    return "BEGINNER";
  }
  if (trainedBefore === true) return "INTERMEDIATE";
  if (trainedBefore === false) return "BEGINNER";
  return null;
}

const SPLIT_LABEL = SPLIT_FA;

/** Assume a sensible default kit when the user skipped the equipment step. */
export function effectiveEquipment(equip: Set<EquipmentType>, location: string | null): Set<EquipmentType> {
  if (equip.size > 0) return equip;
  if (location === "HOME") {
    return new Set<EquipmentType>(["DUMBBELL", "RESISTANCE_BAND", "PULL_UP_BAR", "MAT", "KETTLEBELL", "BODYWEIGHT"]);
  }
  if (location === "OUTDOOR") {
    return new Set<EquipmentType>(["PULL_UP_BAR", "PARALLEL_BARS", "BODYWEIGHT"]);
  }
  return new Set<EquipmentType>([
    "BARBELL",
    "DUMBBELL",
    "BENCH_FLAT",
    "BENCH_ADJUSTABLE",
    "MACHINE",
    "SMITH_MACHINE",
    "CABLE",
    "PULL_UP_BAR",
    "PARALLEL_BARS",
    "BODYWEIGHT",
  ]);
}

export type GenerateProgramOptions = { replace?: boolean };

/**
 * Build a real, profile-driven program for a user and persist it.
 *
 * Planning (split, exercise selection, volume, validation) happens entirely
 * in-memory via `planProgram` BEFORE any write, so an invalid/failed build never
 * disturbs the existing program. On success it is stored DRAFT → ACTIVE and the
 * previous program is archived (completed history preserved).
 */
export async function generateProgram(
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

  const [profile, equipmentRows, focusRows, injuryRows, onboarding] = await Promise.all([
    prisma.userProfile.findUnique({ where: { userId } }),
    prisma.userEquipment.findMany({ where: { userId }, select: { equipment: true } }),
    prisma.userMuscleFocus.findMany({ where: { userId }, orderBy: { priority: "asc" }, select: { muscle: true } }),
    prisma.userInjury.findMany({ where: { userId, isActive: true }, select: { area: true } }),
    prisma.onboardingResponse.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { id: true, answers: true },
    }),
  ]);

  const trainingType: TrainingType = profile?.trainingType ?? "BODYBUILDING";
  const calisthenicsOnly = trainingType === "CALISTHENICS";
  const goal: FitnessGoal = profile?.goal ?? "GENERAL_FITNESS";

  // Onboarding answers are the authoritative source for day-specific choices
  // (exact weekdays, cardio, training history) that the profile does not store.
  const answers = (onboarding?.answers ?? {}) as {
    trainingDays?: unknown;
    cardioDays?: unknown;
    cardioTypes?: unknown;
    trainingHistoryMonths?: unknown;
    trainedBefore?: unknown;
    medical?: { movementRestriction?: unknown };
  };
  const movementRestriction = Boolean(answers.medical?.movementRestriction);
  const preferredWeekdays = Array.isArray(answers.trainingDays) ? answers.trainingDays : [];
  const days =
    preferredWeekdays.length >= 2
      ? Math.min(7, preferredWeekdays.length)
      : Math.min(6, Math.max(2, profile?.sessionsPerWeek ?? 3));
  const weekdays: Weekday[] = resolveTrainingWeekdays(days, preferredWeekdays);
  const focus = new Set<MuscleGroup>(focusRows.map((r) => r.muscle));
  const equip = effectiveEquipment(
    new Set<EquipmentType>(equipmentRows.map((r) => r.equipment)),
    profile?.trainingLocation ?? null,
  );
  const durationMin = profile?.sessionDurationMin ?? 60;
  const injuryAreas = injuryRows.map((r) => r.area as PainArea);

  // Experience: prefer the explicit profile value, else infer from history.
  const historyMonths = typeof answers.trainingHistoryMonths === "number" ? answers.trainingHistoryMonths : null;
  const trainedBefore = typeof answers.trainedBefore === "boolean" ? answers.trainedBefore : null;
  const experience = inferExperience(profile?.experienceLevel ?? null, historyMonths, trainedBefore);

  // Cardiac load the athlete already plans to do; we only surface guidance so
  // the two do not fight for recovery (no sessions are silently added here).
  const cardioDays = typeof answers.cardioDays === "number" ? answers.cardioDays : 0;
  const cardioTypes = Array.isArray(answers.cardioTypes)
    ? answers.cardioTypes.filter((t): t is string => typeof t === "string").slice(0, 4)
    : [];

  const pool = (await prisma.exercise.findMany({
    where: { isActive: true, isApproved: true },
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
  }).then((rows) => rows as PoolExercise[])) satisfies PoolExercise[];

  const planInput: PlanInput = {
    pool,
    trainingType,
    goal,
    experience,
    movementRestriction,
    days,
    weekdays,
    preferredSplit: profile?.preferredSplit ?? "AUTO",
    focus,
    equipment: equip,
    durationMin,
    injuryAreas,
  };

  const output = planProgram(planInput);

  if (output.plan.length === 0) {
    throw new Error("برای این مشخصات هیچ برنامه قابل‌اجرایی ساخته نشد.");
  }
  if (!output.validation.ok) {
    throw new Error(
      `برنامه ساخته‌شده معیارهای اعتبارسنجی را رد نکرد: ${output.validation.errors.map((e) => e.message).join(" | ")}`,
    );
  }

  const { plan, prescription, split, splitNote, weeklyVolume, validation, cautions } = output;
  const estMinutes = plan.map((d) => estimateSessionMinutes(d.exercises));

  const title = calisthenicsOnly ? "برنامه کلستنیکس من" : "برنامه بدنسازی من";
  const tz = await userTimeZone(userId);
  const nowInstant = new Date();
  const todayCal = zonedToday(nowInstant, tz);
  const programWeek0 = calendarStartOfWeek(todayCal);
  const startDate = calendarToInstantAtHour(todayCal, 0, tz);
  const endDate = new Date(startDate.getTime() + TOTAL_WEEKS * 7 * DAY_MS);
  const minPerDay = Math.min(...plan.map((d) => d.exercises.length));
  const maxPerDay = Math.max(...plan.map((d) => d.exercises.length));

  const notesParts = [
    `برنامه ${plan.length} روزه (${SPLIT_LABEL[split]}، سبک ${TRAINING_TYPE_FA[trainingType]})`,
    splitNote,
    `هدف ${GOAL_FA[goal]}`,
    experience ? `سطح ${EXPERIENCE_FA[experience]}` : null,
    `${equip.size} تجهیز در دسترس`,
    focus.size ? `${focus.size} عضله اولویت‌دار` : null,
    injuryAreas.length ? `${injuryAreas.length} محدودیت آسیب` : null,
    cardioDays > 0
      ? `${cardioDays} روز هوازی (${cardioTypes.length ? cardioTypes.join("، ") : "سبک آزاد"}) — بهتر است با فاصله از جلسات پا برنامه‌ریزی شود`
      : null,
    `${minPerDay}–${maxPerDay} حرکت در هر جلسه`,
    `حجم هفتگی: ${volumeSummary(weeklyVolume)}`,
    validation.warnings.length ? `${validation.warnings.length} هشدار اعتبارسنجی` : null,
    cautions.length ? `احتیاط: ${cautions.slice(0, 3).join("، ")}` : null,
  ].filter(Boolean);
  const generationNotes = notesParts.join(" · ") + ".";

  // 1) Build the persist payload and write it through the shared, failure-safe
  //    persistence path (identical to the AI planner's).
  const progressPct = goal === "STRENGTH" ? 2 : 2.5;
  const persistDays: PersistDay[] = plan.map((d, i) => {
    const focusLabel = dayTitle(d.muscles, d.kind);
    return {
      dayNumber: d.dayNumber,
      weekday: d.weekday,
      title: `Day ${d.dayNumber}`,
      titleFa: `${WEEKDAY_LABELS[d.weekday]} — ${focusLabel}`,
      focus: focusLabel,
      estimatedMinutes: estMinutes[i],
      dailyNoteFa: null,
      isRestDay: false,
      exercises: d.exercises.map((ex, idx) => ({
        exerciseId: ex.exerciseId,
        order: idx + 1,
        sets: ex.sets,
        repMin: ex.repMin,
        repMax: ex.repMax,
        restSeconds: ex.restSeconds,
        rirTarget: prescription.rir,
        coachingNotes: null,
        progressionRule: {
          type: "double",
          weeklyLoadPct: progressPct,
          deloadWeek: TOTAL_WEEKS,
          cycleWeeks: TOTAL_WEEKS,
        },
      })),
    };
  });

  const programId = await persistGeneratedProgram(
    {
      userId,
      title,
      trainingType,
      goal,
      splitType: split,
      sessionsPerWeek: plan.length,
      generationNotes,
      generationSource: "ALGORITHM",
      sourceOnboardingId: onboarding?.id ?? null,
      durationWeeks: TOTAL_WEEKS,
      deloadWeek: TOTAL_WEEKS,
      startDate,
      endDate,
      timeZone: tz,
      programWeek0Cal: programWeek0,
      todayCal,
    },
    persistDays,
  );

  return { programId, warnings: validation.warnings };
}

/* ------------------------------------------------------------------ */
/* Shared failure-safe persistence (used by BOTH the algorithm and AI) */
/* ------------------------------------------------------------------ */

export type PersistExercise = {
  exerciseId: string;
  order: number;
  sets: number;
  repMin: number | null;
  repMax: number | null;
  restSeconds: number;
  rirTarget: number | null;
  coachingNotes?: string | null;
  progressionRule: Prisma.InputJsonValue;
};

export type PersistDay = {
  dayNumber: number;
  weekday: Weekday;
  title: string;
  titleFa: string;
  focus: string;
  estimatedMinutes: number;
  dailyNoteFa?: string | null;
  isRestDay?: boolean;
  exercises: PersistExercise[];
};

export type PersistMeta = {
  userId: string;
  title: string;
  trainingType: TrainingType;
  goal: FitnessGoal;
  splitType: SplitType;
  sessionsPerWeek: number;
  generationNotes: string;
  generationSource: string;
  sourceOnboardingId: string | null;
  durationWeeks: number;
  deloadWeek: number;
  startDate: Date;
  endDate: Date;
  timeZone: string | null;
  programWeek0Cal: CalendarDate;
  todayCal: CalendarDate;
};

/**
 * Atomically create a DRAFT program (days, exercises, cycle, PLANNED sessions),
 * promote it to the single ACTIVE program, and reconcile the rest. On any
 * failure the partially-built DRAFT is purged so the previous program stays
 * intact. Mongo has no interactive transactions, so the write order is chosen
 * so that nothing leaks until the program is fully materialized.
 */
export async function persistGeneratedProgram(meta: PersistMeta, days: PersistDay[]): Promise<string> {
  const {
    userId,
    title,
    trainingType,
    goal,
    splitType,
    sessionsPerWeek,
    generationNotes,
    generationSource,
    sourceOnboardingId,
    durationWeeks,
    deloadWeek,
    startDate,
    endDate,
    timeZone: tz,
    programWeek0Cal,
    todayCal,
  } = meta;

  const program = await prisma.workoutProgram.create({
    data: {
      userId,
      title,
      trainingType,
      goal,
      status: "DRAFT",
      currentVersion: 1,
      splitType,
      sessionsPerWeek,
      startDate,
      endDate,
      generationStatus: "SUCCEEDED",
      generationNotes,
      generationSource,
      sourceOnboardingId,
    },
    select: { id: true },
  });

  try {
    const version = await prisma.programVersion.create({
      data: { programId: program.id, version: 1, isCurrent: true, summary: generationNotes },
      select: { id: true },
    });

    await prisma.trainingCycle.create({
      data: {
        programId: program.id,
        title: "چرخه اصلی",
        cycleNumber: 1,
        durationWeeks,
        deloadWeek,
        startDate,
        endDate,
        notes: "پیشرفت عملکردمحور وزنه/تکرار؛ هفته پایانی کاهش حجم و بار (دیلود).",
      },
    });

    const createdDays: { workoutDayId: string; weekday: Weekday; titleFa: string; title: string }[] = [];

    for (const d of days) {
      const day = await prisma.workoutDay.create({
        data: {
          programVersionId: version.id,
          dayNumber: d.dayNumber,
          weekday: d.weekday,
          title: d.title,
          titleFa: d.titleFa,
          focus: d.focus,
          estimatedMinutes: d.estimatedMinutes,
          dailyNoteFa: d.dailyNoteFa ?? null,
          isRestDay: d.isRestDay ?? false,
        },
        select: { id: true },
      });

      for (const ex of d.exercises) {
        await prisma.programExercise.create({
          data: {
            workoutDayId: day.id,
            exerciseId: ex.exerciseId,
            order: ex.order,
            sets: ex.sets,
            repMin: ex.repMin,
            repMax: ex.repMax,
            rirTarget: ex.rirTarget,
            restSeconds: ex.restSeconds,
            coachingNotes: ex.coachingNotes ?? null,
            progressionRule: ex.progressionRule,
          },
        });
      }
      createdDays.push({ workoutDayId: day.id, weekday: d.weekday, titleFa: d.titleFa, title: d.title });
    }

    const sessions: Prisma.WorkoutSessionCreateManyInput[] = [];
    for (let week = 0; week < durationWeeks; week += 1) {
      for (const day of createdDays) {
        const cal = addCalendarDays(programWeek0Cal, week * 7 + day.weekday);
        if (compareCalendar(cal, todayCal) < 0) continue;
        sessions.push({
          userId,
          programId: program.id,
          programVersion: 1,
          workoutDayId: day.workoutDayId,
          title: day.titleFa,
          status: "PLANNED",
          scheduledAt: calendarToInstantAtHour(cal, 18, tz),
        });
      }
    }
    if (sessions.length) await prisma.workoutSession.createMany({ data: sessions });

    await prisma.workoutProgram.update({ where: { id: program.id }, data: { status: "ACTIVE" } });
    await finalizeActiveProgram(userId);
    return program.id;
  } catch (error) {
    await purgeProgram(program.id).catch(() => undefined);
    throw error;
  }
}

/**
 * Reconcile ACTIVE programs after a build so exactly one remains, and its
 * un-started sessions are the only ones that survive.
 *
 * Mongo has no interactive transactions, so this converges deterministically:
 * among all currently-ACTIVE programs the one with the newest `createdAt` wins
 * (ties broken by id). Both concurrent generators therefore pick the SAME
 * winner regardless of interleaving — the loser is archived and only the
 * loser's PLANNED/IN_PROGRESS sessions are cleared (completed history kept).
 * This prevents the race where two generators archive each other down to zero
 * ACTIVE programs or purge the winner's sessions.
 */
async function finalizeActiveProgram(userId: string): Promise<void> {
  const actives = await prisma.workoutProgram.findMany({
    where: { userId, status: "ACTIVE" },
    select: { id: true, createdAt: true },
  });
  if (actives.length <= 1) return;

  const sorted = [...actives].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (b.id > a.id ? 1 : -1),
  );
  const winner = sorted[0].id;
  const losers = actives.filter((p) => p.id !== winner).map((p) => p.id);
  if (losers.length === 0) return;

  await prisma.workoutProgram.updateMany({ where: { id: { in: losers } }, data: { status: "ARCHIVED" } });
  const stale = await prisma.workoutSession.findMany({
    where: { userId, programId: { in: losers }, status: { in: ["PLANNED", "IN_PROGRESS"] } },
    select: { id: true },
  });
  await purgeSessions(stale.map((s) => s.id));
}

async function purgeSessions(sessionIds: string[]): Promise<void> {
  if (sessionIds.length === 0) return;
  const ses = await prisma.sessionExercise.findMany({
    where: { sessionId: { in: sessionIds } },
    select: { id: true },
  });
  const seIds = ses.map((s) => s.id);
  if (seIds.length) await prisma.setLog.deleteMany({ where: { sessionExerciseId: { in: seIds } } });
  await prisma.sessionExercise.deleteMany({ where: { sessionId: { in: sessionIds } } });
  await prisma.workoutSession.deleteMany({ where: { id: { in: sessionIds } } });
}

/** Hard-delete a program and everything that belongs to it (rollback only). */
async function purgeProgram(programId: string): Promise<void> {
  const sessions = await prisma.workoutSession.findMany({
    where: { programId },
    select: { id: true },
  });
  await purgeSessions(sessions.map((s) => s.id));

  const versions = await prisma.programVersion.findMany({ where: { programId }, select: { id: true } });
  const versionIds = versions.map((v) => v.id);
  if (versionIds.length) {
    const days = await prisma.workoutDay.findMany({
      where: { programVersionId: { in: versionIds } },
      select: { id: true },
    });
    const dayIds = days.map((d) => d.id);
    if (dayIds.length) {
      await prisma.exerciseSetting.deleteMany({ where: { programExercise: { workoutDayId: { in: dayIds } } } }).catch(() => undefined);
      await prisma.programExercise.deleteMany({ where: { workoutDayId: { in: dayIds } } });
    }
    await prisma.workoutDay.deleteMany({ where: { programVersionId: { in: versionIds } } });
    await prisma.programVersion.deleteMany({ where: { id: { in: versionIds } } });
  }
  await prisma.trainingCycle.deleteMany({ where: { programId } });
  await prisma.workoutProgram.delete({ where: { id: programId } }).catch(() => undefined);
}
