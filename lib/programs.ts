import type { Prisma, WorkoutSessionStatus } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  WEEKDAY_LABELS,
  weekdayLabel,
  resolveTrainingWeekdays,
} from "@/lib/training-days";
import {
  addCalendarDays,
  calendarStartOfWeek,
  calendarToInstantAtHour,
  compareCalendar,
  zonedToday,
} from "@/lib/timezone";
import { applyProgression, normalizeRule, type LastPerformance } from "@/lib/progression";

/** The user's configured IANA timezone, or null to use the server's local one. */
async function getUserTimeZone(userId: string): Promise<string | null> {
  const pref = await prisma.userPreference.findUnique({ where: { userId }, select: { timeZone: true } });
  return pref?.timeZone ?? null;
}

const DAY_MS = 86_400_000;

export type ProgramExerciseSetting = {
  restSeconds: number | null;
  weightUnit: "KG" | "LB";
  note: string | null;
  warmupSets: number;
};

export type ProgramDayExercise = {
  id: string;
  order: number;
  sets: number;
  repMin: number | null;
  repMax: number | null;
  holdSeconds: number | null;
  restSeconds: number;
  exercise: {
    id: string;
    name: string;
    nameFa: string | null;
    slug: string;
    imageUrl: string | null;
    gifUrl: string | null;
    primaryMuscles: string[];
    secondaryMuscles: string[];
    equipment: string[];
    category: string;
    difficulty: string | null;
    instructions: unknown;
    instructionSteps: unknown;
  };
  setting: ProgramExerciseSetting | null;
};

export type ProgramDay = {
  id: string;
  dayNumber: number;
  /** Persian-week training day: 0 = Saturday … 6 = Friday (null for legacy rows). */
  weekday: number | null;
  weekdayLabel: string | null;
  title: string;
  titleFa: string | null;
  focus: string | null;
  estimatedMinutes: number | null;
  isRestDay: boolean;
  /** Short personalized Persian coaching note written by the AI planner. */
  dailyNoteFa: string | null;
  exercises: ProgramDayExercise[];
};

export type ActiveProgram = {
  id: string;
  title: string;
  trainingType: string;
  splitType: string;
  /** "MANUAL" for user-built programs, otherwise the generator/AI source. */
  generationSource: string | null;
  sessionsPerWeek: number;
  weekNumber: number;
  totalWeeks: number;
  /** @deprecated Time-based progress; use `timeProgressPercent`. */
  progressPercent: number;
  /** Progress through the calendar length of the program (elapsed weeks). */
  timeProgressPercent: number;
  /** Real completion: sessions completed ÷ sessions that were due so far. */
  workoutCompletionPercent: number;
  sessionsCompleted: number;
  sessionsDue: number;
  days: ProgramDay[];
  nextSessions: {
    id: string;
    title: string;
    scheduledAt: Date | null;
    status: WorkoutSessionStatus;
    workoutDayId: string | null;
  }[];
};

export type ProgramOverview = {
  active: ActiveProgram | null;
  history: {
    id: string;
    title: string;
    status: string;
    splitType: string;
    sessionsPerWeek: number;
    createdAt: Date;
  }[];
};

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export async function getProgramOverview(userId: string): Promise<ProgramOverview> {
  const program = await prisma.workoutProgram.findFirst({
    where: { userId, status: "ACTIVE" },
    orderBy: { createdAt: "desc" },
    include: {
      versions: {
        where: { isCurrent: true },
        include: {
          days: {
            orderBy: { dayNumber: "asc" },
            include: {
              exercises: {
                orderBy: { order: "asc" },
                include: {
                  exercise: {
                    select: {
                      id: true,
                      name: true,
                      nameFa: true,
                      slug: true,
                      imageUrl: true,
                      gifUrl: true,
                      primaryMuscles: true,
                      secondaryMuscles: true,
                      equipment: true,
                      category: true,
                      difficulty: true,
                      instructions: true,
                      instructionSteps: true,
                    },
                  },
                  settings: {
                    where: { userId },
                    select: { restSeconds: true, weightUnit: true, note: true, warmupSets: true },
                    take: 1,
                  },
                },
              },
            },
          },
        },
      },
      cycles: { orderBy: { cycleNumber: "desc" }, take: 1 },
    },
  });

  const history = await prisma.workoutProgram.findMany({
    where: { userId, status: { not: "ACTIVE" } },
    orderBy: { createdAt: "desc" },
    take: 6,
    select: { id: true, title: true, status: true, splitType: true, sessionsPerWeek: true, createdAt: true },
  });

  if (!program) return { active: null, history };

  const version = program.versions[0] ?? null;
  const days = (version?.days ?? []).map<ProgramDay>((day) => ({
    id: day.id,
    dayNumber: day.dayNumber,
    weekday: day.weekday,
    weekdayLabel: weekdayLabel(day.weekday),
    title: day.title,
    titleFa: day.titleFa,
    focus: day.focus,
    estimatedMinutes: day.estimatedMinutes,
    isRestDay: day.isRestDay,
    dailyNoteFa: day.dailyNoteFa,
    exercises: day.exercises.map((pe) => ({
      id: pe.id,
      order: pe.order,
      sets: pe.sets,
      repMin: pe.repMin,
      repMax: pe.repMax,
      holdSeconds: pe.holdSeconds,
      restSeconds: pe.restSeconds,
      exercise: pe.exercise,
      setting: pe.settings[0]
        ? {
            restSeconds: pe.settings[0].restSeconds,
            weightUnit: pe.settings[0].weightUnit,
            note: pe.settings[0].note,
            warmupSets: pe.settings[0].warmupSets,
          }
        : null,
    })),
  }));

  const start = program.startDate ? startOfDay(program.startDate) : null;
  const totalWeeks =
    start && program.endDate
      ? Math.max(
          1,
          Math.round((startOfDay(program.endDate).getTime() - start.getTime()) / (7 * DAY_MS)),
        )
      : program.cycles[0]?.durationWeeks ?? 8;
  const weekNumber = start
    ? Math.min(totalWeeks, Math.max(1, Math.floor((Date.now() - start.getTime()) / (7 * DAY_MS)) + 1))
    : 1;
  const timeProgressPercent = Math.min(100, Math.max(0, Math.round((weekNumber / totalWeeks) * 100)));

  // ---------------------------------------------------------------------
  // Real workout completion: how many of the sessions that were due so far
  // have actually been completed.
  //
  // A session is "due" when its scheduled time has passed. Cancelled sessions
  // are neither due nor done. Sessions created ad-hoc (no scheduledAt) count
  // as due once they've started/completed, so a user who trains isn't stuck
  // showing "0 of 0" and a 0% bar. Finally, `safeDue` guarantees the
  // denominator is never zero and never smaller than the numerator, so the
  // percentage is always meaningful (0–100) — even with legacy data.
  // ---------------------------------------------------------------------
  const now = new Date();
  const [sessionsDueRaw, sessionsCompleted] = await Promise.all([
    prisma.workoutSession.count({
      where: {
        userId,
        programId: program.id,
        status: { not: "CANCELLED" },
        OR: [
          { scheduledAt: { lte: now } },
          // Legacy / ad-hoc sessions with no scheduled time still count as
          // due once they have actually been started or completed.
          { scheduledAt: null, status: { in: ["IN_PROGRESS", "COMPLETED"] } },
        ],
      },
    }),
    prisma.workoutSession.count({
      where: { userId, programId: program.id, status: "COMPLETED" },
    }),
  ]);

  const sessionsDue = Math.max(sessionsDueRaw, sessionsCompleted);
  const workoutCompletionPercent =
    sessionsDue > 0
      ? Math.min(100, Math.round((sessionsCompleted / sessionsDue) * 100))
      : 0;

  const nextSessions = await prisma.workoutSession.findMany({
    where: { userId, programId: program.id, status: { in: ["PLANNED", "IN_PROGRESS"] } },
    orderBy: { scheduledAt: "asc" },
    take: 7,
    select: { id: true, title: true, scheduledAt: true, status: true, workoutDayId: true },
  });

  return {
    active: {
      id: program.id,
      title: program.title,
      trainingType: program.trainingType,
      splitType: program.splitType,
      generationSource: program.generationSource,
      sessionsPerWeek: program.sessionsPerWeek,
      weekNumber,
      totalWeeks,
      progressPercent: timeProgressPercent,
      timeProgressPercent,
      workoutCompletionPercent,
      sessionsCompleted,
      sessionsDue,
      days,
      nextSessions,
    },
    history,
  };
}

const sessionInclude = {
  exercises: {
    orderBy: { order: "asc" },
    include: {
      exercise: {
        select: {
          id: true,
          name: true,
          nameFa: true,
          slug: true,
          imageUrl: true,
          gifUrl: true,
          primaryMuscles: true,
          secondaryMuscles: true,
          equipment: true,
          category: true,
          difficulty: true,
          instructions: true,
          instructionSteps: true,
        },
      },
      sets: { orderBy: { setNumber: "asc" } },
    },
  },
} satisfies Prisma.WorkoutSessionInclude;

export type SessionDetail = Prisma.WorkoutSessionGetPayload<{ include: typeof sessionInclude }>;

export async function getSessionForUser(sessionId: string, userId: string) {
  return prisma.workoutSession.findFirst({
    where: { id: sessionId, userId },
    include: sessionInclude,
  });
}

/**
 * Make sure a session is ready for tracking when opened directly (e.g. from the
 * homepage): mark a PLANNED session as IN_PROGRESS and materialize its exercises
 * from the program day if none exist yet. Ownership is enforced on the lookup.
 */
export async function ensureSessionReady(sessionId: string, userId: string) {
  const session = await prisma.workoutSession.findFirst({
    where: { id: sessionId, userId },
    select: { id: true, status: true, workoutDayId: true, startedAt: true },
  });
  if (!session) return;

  // Full reconcile while still PLANNED (targets come from the program), then
  // freeze the snapshot by moving to IN_PROGRESS.
  if (session.status === "PLANNED" && session.workoutDayId) {
    await materializeSessionExercises(sessionId, session.workoutDayId, userId);
  }
  if (session.status === "PLANNED") {
    await prisma.workoutSession.update({
      where: { id: sessionId },
      data: { status: "IN_PROGRESS", startedAt: session.startedAt ?? new Date() },
    });
  }

  // Re-entry into an already-running session: snapshot is preserved, only new
  // program exercises are appended.
  if (session.status === "IN_PROGRESS" && session.workoutDayId) {
    await materializeSessionExercises(sessionId, session.workoutDayId, userId);
  }
}

/**
 * Pre-create the set table for a session exercise: warm-up rows first, then the
 * working sets, each seeded with the load suggested by progression.
 */
async function seedSessionSets(
  sessionExerciseId: string,
  targetSets: number,
  warmup: number,
  suggested: number | null,
): Promise<void> {
  const rows: { sessionExerciseId: string; setNumber: number; setType: "WARMUP" | "NORMAL"; weightKg?: number }[] = [];
  for (let i = 1; i <= warmup; i += 1) {
    rows.push({ sessionExerciseId, setNumber: i, setType: "WARMUP" });
  }
  for (let i = 1; i <= targetSets; i += 1) {
    rows.push({
      sessionExerciseId,
      setNumber: warmup + i,
      setType: "NORMAL",
      ...(suggested != null ? { weightKg: suggested } : {}),
    });
  }
  if (rows.length) await prisma.setLog.createMany({ data: rows });
}

/**
 * Reconcile a session's exercises with its program day — the single source of
 * truth for "what exercises does this session contain".
 *
 * Behaviour depends on the session's lifecycle state so history is never lost:
 *  - PLANNED      full reconcile: add, update snapshots, drop removed movements.
 *  - IN_PROGRESS  snapshot is frozen; only brand-new program exercises are
 *                 APPENDED (so a movement added mid-workout still appears).
 *  - COMPLETED / CANCELLED / SKIPPED  untouched (returned early above).
 *
 * Existing SetLogs are always preserved, making refresh / re-entry idempotent.
 * Per-exercise settings (rest override, note, warm-up count) are honoured when a
 * session exercise is first created.
 */
export async function materializeSessionExercises(
  sessionId: string,
  workoutDayId: string,
  userId: string,
) {
  const session = await prisma.workoutSession.findFirst({
    where: { id: sessionId, userId },
    select: { programId: true, scheduledAt: true, status: true, workoutDayId: true },
  });
  if (!session) return;
  // Frozen sessions keep their exact snapshot forever — never rewrite history.
  if (session.status === "COMPLETED" || session.status === "CANCELLED" || session.status === "SKIPPED") {
    return;
  }

  // Week index (1-based) for progression + last logged performance per exercise
  // so deload weeks cut volume and loads progress from what was actually lifted.
  let week = 1;
  const lastByExercise = new Map<string, LastPerformance>();
  if (session?.programId) {
    const program = await prisma.workoutProgram.findUnique({
      where: { id: session.programId },
      select: { startDate: true },
    });
    const at = session.scheduledAt ?? new Date();
    if (program?.startDate) {
      // Week index in the USER's timezone (calendar-based, DST-safe), so the
      // deload week and progression step match the schedule built for that zone.
      const tz = await getUserTimeZone(userId);
      const week0 = calendarStartOfWeek(zonedToday(program.startDate, tz));
      const atCal = zonedToday(at, tz);
      week = Math.max(1, Math.floor(compareCalendar(atCal, week0) / (7 * DAY_MS)) + 1);
    }

    const exIds = (
      await prisma.workoutDay.findUnique({
        where: { id: workoutDayId },
        select: { exercises: { select: { exerciseId: true } } },
      })
    )?.exercises.map((e) => e.exerciseId) ?? [];
    if (exIds.length) {
      const past = await prisma.setLog.findMany({
        where: {
          isCompleted: true,
          weightKg: { not: null },
          sessionExercise: {
            exerciseId: { in: exIds },
            session: { userId, programId: session.programId, scheduledAt: { lt: at } },
          },
        },
        orderBy: { completedAt: "desc" },
        select: { weightKg: true, reps: true, rir: true, sessionExercise: { select: { exerciseId: true } } },
        take: 300,
      });
      for (const p of past) {
        const id = p.sessionExercise.exerciseId;
        if (!lastByExercise.has(id)) {
          lastByExercise.set(id, { weightKg: p.weightKg, reps: p.reps, rir: p.rir });
        }
      }
    }
  }

  const day = await prisma.workoutDay.findUnique({
    where: { id: workoutDayId },
    include: {
      programVersion: { select: { programId: true } },
      exercises: {
        orderBy: { order: "asc" },
        include: {
          exercise: { select: { name: true, nameFa: true } },
          settings: {
            where: { userId },
            select: { restSeconds: true, note: true, warmupSets: true },
            take: 1,
          },
        },
      },
    },
  });
  if (!day) return;
  // Relationship guard: the day must belong to the session's program, so a
  // mismatched id can never pull another program's exercises into this session.
  if (session.programId && day.programVersion.programId !== session.programId) return;

  const existing = await prisma.sessionExercise.findMany({
    where: { sessionId },
    select: { id: true, order: true, exerciseId: true, _count: { select: { sets: true } } },
    orderBy: { order: "asc" },
  });

  // An already-started session must keep its snapshot: we may only APPEND brand
  // new program exercises (so a movement added after the workout began still
  // shows up when it starts), never update or remove existing rows.
  if (session.status === "IN_PROGRESS") {
    const present = new Set(existing.map((e) => e.exerciseId));
    let nextOrder = existing.reduce((m, e) => Math.max(m, e.order), 0) + 1;
    for (const pe of day.exercises) {
      if (present.has(pe.exerciseId)) continue;
      const setting = pe.settings[0];
      const prog = applyProgression({
        rule: normalizeRule(pe.progressionRule),
        week,
        baseSets: pe.sets,
        repMin: pe.repMin,
        repMax: pe.repMax,
        last: lastByExercise.get(pe.exerciseId) ?? null,
      });
      const targetSets = Math.max(1, Math.round(pe.sets * prog.setMultiplier));
      try {
        const created = await prisma.sessionExercise.create({
          data: {
            sessionId,
            exerciseId: pe.exerciseId,
            order: nextOrder,
            exerciseNameSnapshot: pe.exercise.nameFa ?? pe.exercise.name,
            targetSets,
            targetRepMin: pe.repMin,
            targetRepMax: pe.repMax,
            restSeconds: setting?.restSeconds ?? pe.restSeconds,
            notes: setting?.note ?? null,
          },
          select: { id: true },
        });
        await seedSessionSets(created.id, targetSets, setting?.warmupSets ?? 0, prog.suggestedWeightKg);
        present.add(pe.exerciseId);
        nextOrder += 1;
      } catch {
        // A concurrent materialization may have inserted this exercise already;
        // skip rather than create a duplicate.
      }
    }
    return;
  }

  const desiredIds = new Set(day.exercises.map((e) => e.exerciseId));

  // Drop session exercises whose program movement was deleted — but only when
  // they hold no logged sets, so recorded data is never destroyed.
  const removable = existing.filter((se) => !desiredIds.has(se.exerciseId) && se._count.sets === 0);
  const removableIds = new Set(removable.map((se) => se.id));
  if (removable.length) {
    await prisma.sessionExercise.deleteMany({ where: { id: { in: [...removableIds] } } });
  }
  const kept = existing.filter((se) => !removableIds.has(se.id));

  // Queue existing exercises by exerciseId so duplicates map deterministically.
  const queues = new Map<string, { id: string; exerciseId: string }[]>();
  for (const se of kept) {
    const list = queues.get(se.exerciseId) ?? [];
    list.push({ id: se.id, exerciseId: se.exerciseId });
    queues.set(se.exerciseId, list);
  }
  const take = (exerciseId: string) => queues.get(exerciseId)?.shift() ?? null;

  // Best-effort write: a concurrent materialization may race for the same
  // @@unique([sessionId, order]) slot. Swallowing the loser keeps the operation
  // idempotent and convergent instead of throwing; the winner's row stands and a
  // later re-materialization (or the dedup pass) reconciles the rest.
  const safe = async (run: () => Promise<unknown>): Promise<boolean> => {
    try {
      await run();
      return true;
    } catch {
      return false;
    }
  };

  // Move all kept exercises to temporary negative orders first so we can
  // reassign clean, unique, ascending orders without tripping the
  // @@unique([sessionId, order]) constraint.
  for (let i = 0; i < kept.length; i += 1) {
    await safe(() => prisma.sessionExercise.update({ where: { id: kept[i].id }, data: { order: -(i + 1) } }));
  }

  const handled = new Set<string>();
  let nextOrder = 1;

  for (const pe of day.exercises) {
    const setting = pe.settings[0];
    const restSeconds = setting?.restSeconds ?? pe.restSeconds;
    const notes = setting?.note ?? null;
    const nameSnapshot = pe.exercise.nameFa ?? pe.exercise.name;
    const matched = take(pe.exerciseId);

    // Apply the stored progression rule for this week: a deload week genuinely
    // reduces the working-set count, and the suggested load follows the user's
    // last logged performance (double progression).
    const prog = applyProgression({
      rule: normalizeRule(pe.progressionRule),
      week,
      baseSets: pe.sets,
      repMin: pe.repMin,
      repMax: pe.repMax,
      last: lastByExercise.get(pe.exerciseId) ?? null,
    });
    const targetSets = Math.max(1, Math.round(pe.sets * prog.setMultiplier));

    if (matched) {
      await safe(() =>
        prisma.sessionExercise.update({
          where: { id: matched.id },
          data: {
            order: nextOrder,
            exerciseNameSnapshot: nameSnapshot,
            targetSets,
            targetRepMin: pe.repMin,
            targetRepMax: pe.repMax,
            restSeconds,
            notes,
          },
        }),
      );
      handled.add(matched.id);
    } else {
      let createdId: string | null = null;
      try {
        const created = await prisma.sessionExercise.create({
          data: {
            sessionId,
            exerciseId: pe.exerciseId,
            order: nextOrder,
            exerciseNameSnapshot: nameSnapshot,
            targetSets,
            targetRepMin: pe.repMin,
            targetRepMax: pe.repMax,
            restSeconds,
            notes,
          },
          select: { id: true },
        });
        createdId = created.id;
      } catch {
        // A concurrent materialization already created this exercise; keep theirs.
      }
      if (createdId) {
        handled.add(createdId);
        // Pre-populate the set table: warm-up rows first, then working sets, seeded
        // with the load suggested by the user's last performance.
        await safe(() => seedSessionSets(createdId!, targetSets, setting?.warmupSets ?? 0, prog.suggestedWeightKg));
      }
    }
    nextOrder += 1;
  }

  // Keep any retained exercises that are no longer in the program (they had
  // logged sets), appended after the program order so nothing disappears.
  for (const se of kept) {
    if (handled.has(se.id)) continue;
    await safe(() => prisma.sessionExercise.update({ where: { id: se.id }, data: { order: nextOrder } }));
    nextOrder += 1;
  }
}

/**
 * Add a library exercise to the workout day behind a session and materialize it
 * into that session so it becomes immediately loggable.
 *
 * Ownership, session status and day↔program relationships are all validated
 * here (never trusting the caller). Adding is idempotent: if the movement is
 * already programmed for the day it is not duplicated, and the materializer
 * guarantees a single session row. Frozen sessions (COMPLETED/CANCELLED/SKIPPED)
 * are rejected so history is never rewritten.
 */
export async function addExerciseToSession(
  userId: string,
  sessionId: string,
  exerciseId: string,
): Promise<{ ok: boolean; error?: string; sessionExerciseId?: string }> {
  if (typeof exerciseId !== "string" || !exerciseId.trim()) {
    return { ok: false, error: "حرکت نامعتبر است." };
  }

  const session = await prisma.workoutSession.findFirst({
    where: { id: sessionId, userId },
    select: { id: true, status: true, workoutDayId: true },
  });
  if (!session) return { ok: false, error: "جلسه یافت نشد." };
  if (session.status !== "PLANNED" && session.status !== "IN_PROGRESS") {
    return { ok: false, error: "این جلسه بسته شده و قابل ویرایش نیست." };
  }
  if (!session.workoutDayId) {
    return { ok: false, error: "این جلسه به برنامه‌ای متصل نیست." };
  }

  const day = await prisma.workoutDay.findFirst({
    where: { id: session.workoutDayId, programVersion: { program: { userId } } },
    select: { id: true },
  });
  if (!day) return { ok: false, error: "روز تمرین یافت نشد." };

  const ex = await prisma.exercise.findFirst({
    where: { id: exerciseId, isActive: true, isApproved: true },
    select: { id: true, defaultSets: true, defaultRepMin: true, defaultRepMax: true, defaultRestSeconds: true },
  });
  if (!ex) return { ok: false, error: "حرکت یافت نشد." };

  const already = await prisma.programExercise.findFirst({
    where: { workoutDayId: day.id, exerciseId: ex.id },
    select: { id: true },
  });
  if (!already) {
    const max = await prisma.programExercise.aggregate({
      where: { workoutDayId: day.id },
      _max: { order: true },
    });
    await prisma.programExercise.create({
      data: {
        workoutDayId: day.id,
        exerciseId: ex.id,
        order: (max._max.order ?? 0) + 1,
        sets: ex.defaultSets ?? 3,
        repMin: ex.defaultRepMin ?? 8,
        repMax: ex.defaultRepMax ?? 12,
        restSeconds: ex.defaultRestSeconds ?? 90,
      },
    });
  }

  await materializeSessionExercises(sessionId, day.id, userId);

  const se = await prisma.sessionExercise.findFirst({
    where: { sessionId, exerciseId: ex.id },
    orderBy: { order: "desc" },
    select: { id: true },
  });
  return { ok: true, sessionExerciseId: se?.id };
}

/**
 * Re-anchor the user's active program on a new set of training weekdays.
 *
 * Preserves session order, exercises, per-exercise settings and ALL completed
 * history and records — only future PLANNED sessions are rebuilt. A COMPLETED or
 * IN_PROGRESS session is never touched. This is the single path a profile
 * weekday change uses, so the program page, home dashboard and calendar all
 * agree on the same schedule.
 *
 * Safety properties:
 *  - New sessions are created BEFORE the old ones are removed, so a failure can
 *    never leave the user with no upcoming sessions.
 *  - Weeks are anchored to the PROGRAM's own week 0 (not "today"), so changing
 *    days mid-program never extends or duplicates the horizon.
 *  - Rest days are ignored when counting/assigning training days.
 *  - Duplicate PLANNED sessions (possible under concurrent reschedules) are
 *    collapsed to one per workout-day + time.
 */
export async function rescheduleActiveProgramWeekdays(
  userId: string,
  newTrainingDays: unknown,
): Promise<{ rescheduled: boolean }> {
  const program = await prisma.workoutProgram.findFirst({
    where: { userId, status: "ACTIVE" },
    orderBy: { createdAt: "desc" },
    include: {
      versions: {
        where: { isCurrent: true },
        include: { days: { orderBy: { dayNumber: "asc" } } },
      },
    },
  });
  const version = program?.versions[0];
  if (!program || !version || version.days.length === 0) return { rescheduled: false };

  // Rest days are not training days; only real sessions are (re)assigned.
  const trainingDays = version.days.filter((d) => !d.isRestDay);
  if (trainingDays.length === 0) return { rescheduled: false };

  const weekdays = resolveTrainingWeekdays(trainingDays.length, newTrainingDays);
  const tz = await getUserTimeZone(userId);

  // 1) Pin each TRAINING WorkoutDay to its real weekday and correct its label.
  for (let i = 0; i < trainingDays.length; i += 1) {
    const day = trainingDays[i];
    const weekday = weekdays[i] ?? null;
    const titleFa =
      weekday != null && day.focus ? `${WEEKDAY_LABELS[weekday]} — ${day.focus}` : day.titleFa;
    await prisma.workoutDay.update({ where: { id: day.id }, data: { weekday, titleFa } });
  }

  // 2) Calendar framing anchored to the program's own week 0.
  const now = new Date();
  const todayCal = zonedToday(now, tz);
  const startCal = program.startDate ? zonedToday(program.startDate, tz) : todayCal;
  const programWeek0 = calendarStartOfWeek(startCal);
  let totalWeeks: number;
  if (program.endDate) {
    const endCal = zonedToday(program.endDate, tz);
    const spanDays =
      Date.UTC(endCal.year, endCal.month - 1, endCal.day) -
      Date.UTC(startCal.year, startCal.month - 1, startCal.day);
    totalWeeks = Math.max(1, Math.round(spanDays / (7 * DAY_MS)));
  } else {
    totalWeeks = 8;
  }
  const endBoundCal = addCalendarDays(programWeek0, totalWeeks * 7 - 1);
  const todayInstant = calendarToInstantAtHour(todayCal, 0, tz);

  // This operation is NOT a database transaction (MongoDB here has no
  // interactive transactions). Instead it is a *recoverable, idempotent* run:
  //   1. purge rows left tagged by a previously crashed run (crash recovery),
  //   2. create every desired session tagged with this run's id,
  //   3. only once creation fully succeeds, delete the superseded old sessions,
  //   4. collapse duplicates and clear the tags.
  // A crash before step 4 leaves tagged rows that the next run purges, so state
  // always converges. Creation is keyed, so a re-run adopts already-present rows.
  const runId = randomUUID();

  // 1) Crash recovery: any tagged future PLANNED row belongs to a run that never
  //    finished. They have no logged sets (PLANNED), so deleting them is safe.
  await prisma.workoutSession.deleteMany({
    where: { programId: program.id, status: "PLANNED", scheduledAt: { gte: todayInstant }, scheduleRunId: { not: null } },
  });

  const keyOf = (workoutDayId: string | null, scheduledAt: Date | null) =>
    `${workoutDayId ?? "null"}|${scheduledAt ? scheduledAt.getTime() : "null"}`;

  // Build the desired rows for every remaining week/day within the program window.
  const rows: Prisma.WorkoutSessionCreateManyInput[] = [];
  const desiredKeys = new Set<string>();
  for (let week = 0; week < totalWeeks; week += 1) {
    for (let i = 0; i < trainingDays.length; i += 1) {
      const weekday = weekdays[i];
      if (weekday == null) continue;
      const cal = addCalendarDays(programWeek0, week * 7 + weekday);
      if (compareCalendar(cal, todayCal) < 0) continue;
      if (compareCalendar(cal, endBoundCal) > 0) continue;
      const day = trainingDays[i];
      const scheduledAt = calendarToInstantAtHour(cal, 18, tz);
      const key = keyOf(day.id, scheduledAt);
      if (desiredKeys.has(key)) continue; // desired set is itself unique by key
      desiredKeys.add(key);
      rows.push({
        userId,
        programId: program.id,
        programVersion: version.version,
        workoutDayId: day.id,
        title:
          weekday != null && day.focus
            ? `${WEEKDAY_LABELS[weekday]} — ${day.focus}`
            : day.titleFa ?? day.title,
        status: "PLANNED",
        scheduledAt,
        scheduleRunId: runId,
      });
    }
  }

  // The legitimate (untagged) future schedule that already exists.
  const existingFuture = await prisma.workoutSession.findMany({
    where: { programId: program.id, status: "PLANNED", scheduledAt: { gte: todayInstant } },
    select: { id: true, workoutDayId: true, scheduledAt: true },
  });
  const existingKeys = new Set(existingFuture.map((s) => keyOf(s.workoutDayId, s.scheduledAt)));
  const toCreate = rows.filter((r) => !existingKeys.has(keyOf((r.workoutDayId as string) ?? null, (r.scheduledAt as Date) ?? null)));

  // 2) Create the missing rows in one batched insert, tagged with this run id.
  //    createMany is not atomic under MongoDB, so on any error — or if the
  //    verification below finds fewer rows than expected — we roll back exactly
  //    the rows this run inserted (matched by run id) and leave the old schedule
  //    untouched.
  if (toCreate.length) {
    try {
      await prisma.workoutSession.createMany({ data: toCreate });
    } catch (error) {
      console.error("rescheduleActiveProgramWeekdays create failed", error);
      await prisma.workoutSession
        .deleteMany({ where: { programId: program.id, scheduleRunId: runId } })
        .catch(() => undefined);
      return { rescheduled: false };
    }
    const createdCount = await prisma.workoutSession.count({ where: { programId: program.id, scheduleRunId: runId } });
    if (createdCount !== toCreate.length) {
      console.error(`reschedule: created ${createdCount}/${toCreate.length} rows; rolling back this run`);
      await prisma.workoutSession.deleteMany({ where: { programId: program.id, scheduleRunId: runId } }).catch(() => undefined);
      return { rescheduled: false };
    }
  }

  // 3) Creation fully succeeded — now remove superseded old PLANNED sessions
  //    (those whose day/time is no longer part of the desired schedule).
  const superseded = existingFuture.filter((s) => !desiredKeys.has(keyOf(s.workoutDayId, s.scheduledAt)));
  if (superseded.length) {
    await prisma.workoutSession.deleteMany({ where: { id: { in: superseded.map((s) => s.id) } } });
  }

  // 4) Collapse any duplicate PLANNED sessions (concurrent reschedules).
  const future = await prisma.workoutSession.findMany({
    where: { userId, programId: program.id, status: "PLANNED", scheduledAt: { gte: todayInstant } },
    select: { id: true, workoutDayId: true, scheduledAt: true },
    orderBy: { createdAt: "asc" },
  });
  const seen = new Set<string>();
  const dupes: string[] = [];
  for (const s of future) {
    const key = keyOf(s.workoutDayId, s.scheduledAt);
    if (seen.has(key)) dupes.push(s.id);
    else seen.add(key);
  }
  if (dupes.length) await prisma.workoutSession.deleteMany({ where: { id: { in: dupes } } });

  // 5) Clear run tags so no leftover marker is mistaken for a crashed run later.
  await prisma.workoutSession.updateMany({
    where: { programId: program.id, status: "PLANNED", scheduledAt: { gte: todayInstant }, scheduleRunId: { not: null } },
    data: { scheduleRunId: null },
  });

  return { rescheduled: true };
}
