import { Prisma, type TrainingType } from "@prisma/client";
import { prisma } from "./prisma";

const DAY_MS = 86_400_000;

export type DayState = "done" | "today" | "planned" | "rest";
export type HeroKind = "in-progress" | "workout" | "rest" | "no-program";

export type HomeData = {
  trainingType: TrainingType;
  hasProgram: boolean;
  unreadNotifications: number;
  program: {
    id: string;
    title: string;
    splitType: string;
    weekNumber: number;
    totalWeeks: number;
    remainingWeeks: number;
    progressPercent: number;
  } | null;
  hero: {
    kind: HeroKind;
    sessionId: string | null;
    title: string;
    focus: string | null;
    exerciseCount: number;
    setCount: number;
    estimatedMinutes: number | null;
    nextSessionAt: Date | null;
    nextSessionTitle: string | null;
  };
  weekly: {
    days: {
      key: string;
      label: string;
      date: Date;
      state: DayState;
    }[];
    completedCount: number;
  };
  stats: {
    sessionsThisWeek: number;
    streakDays: number;
    volumeKg: number;
    personalRecords: number;
  };
  lastSession: {
    title: string;
    completedAt: Date;
    durationSeconds: number | null;
  } | null;
  lastPr: {
    exerciseName: string;
    weightKg: number;
    date: Date;
  } | null;
  body: {
    weightKg: number | null;
    measuredAt: Date | null;
    deltaKg: number | null;
  };
  skills: {
    id: string;
    name: string;
    difficulty: string;
    status: string;
    currentStage: number;
    bestHoldSeconds: number | null;
    bestReps: number | null;
  }[];
};

export type HomeResult =
  | { ok: true; data: HomeData }
  | { ok: false; error: string };

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, amount: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

/** Week starts on Saturday (Persian calendar convention). */
function startOfWeek(date: Date) {
  const base = startOfDay(date);
  const offset = (base.getDay() + 1) % 7;
  return addDays(base, -offset);
}

const WEEKDAY_LABELS = [
  "شنبه",
  "یکشنبه",
  "دوشنبه",
  "سه‌شنبه",
  "چهارشنبه",
  "پنجشنبه",
  "جمعه",
];

const sessionInclude = {
  exercises: {
    orderBy: { order: "asc" },
    include: {
      exercise: { select: { name: true, nameFa: true, slug: true } },
      sets: { where: { isCompleted: true }, select: { weightKg: true, reps: true } },
    },
  },
} satisfies Prisma.WorkoutSessionInclude;

function countFromSession(session: {
  exercises: { targetSets: number | null }[];
}) {
  const exerciseCount = session.exercises.length;
  const setCount = session.exercises.reduce(
    (sum, item) => sum + (item.targetSets ?? 3),
    0,
  );
  return { exerciseCount, setCount };
}

export async function getHomeData(
  userId: string,
  trainingTypeHint: TrainingType | null,
): Promise<HomeResult> {
  try {
    const now = new Date();
    const today = startOfDay(now);
    const tomorrow = addDays(today, 1);
    const weekStart = startOfWeek(now);
    const weekEnd = addDays(weekStart, 7);
    const streakWindow = addDays(today, -120);

    const program = await prisma.workoutProgram.findFirst({
      where: { userId, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
      include: {
        versions: {
          where: { isCurrent: true },
          include: {
            days: {
              include: {
                exercises: { include: { exercise: true } },
              },
            },
          },
        },
        cycles: { orderBy: { cycleNumber: "desc" }, take: 1 },
      },
    });

    const [
      inProgress,
      todaySession,
      upcomingSession,
      weekCompleted,
      recentCompleted,
      plannedThisWeek,
      bodyMetrics,
      unreadNotifications,
      skillProgress,
      priorSessions,
      streakSessions,
    ] = await Promise.all([
      prisma.workoutSession.findFirst({
        where: { userId, status: "IN_PROGRESS" },
        orderBy: { startedAt: "desc" },
        include: sessionInclude,
      }),
      prisma.workoutSession.findFirst({
        where: {
          userId,
          status: { in: ["PLANNED", "IN_PROGRESS"] },
          OR: [
            { scheduledAt: { gte: today, lt: tomorrow } },
            { startedAt: { gte: today, lt: tomorrow } },
          ],
        },
        orderBy: { scheduledAt: "asc" },
        include: sessionInclude,
      }),
      prisma.workoutSession.findFirst({
        where: { userId, status: "PLANNED", scheduledAt: { gte: tomorrow } },
        orderBy: { scheduledAt: "asc" },
        include: sessionInclude,
      }),
      prisma.workoutSession.findMany({
        where: {
          userId,
          status: "COMPLETED",
          completedAt: { gte: weekStart, lt: weekEnd },
        },
        include: {
          exercises: {
            select: {
              exerciseId: true,
              exercise: { select: { name: true, nameFa: true } },
              sets: {
                where: { isCompleted: true },
                select: { weightKg: true, reps: true },
              },
            },
          },
        },
      }),
      prisma.workoutSession.findFirst({
        where: { userId, status: "COMPLETED" },
        orderBy: { completedAt: "desc" },
        select: {
          title: true,
          completedAt: true,
          durationSeconds: true,
        },
      }),
      prisma.workoutSession.findMany({
        where: {
          userId,
          status: "PLANNED",
          scheduledAt: { gte: weekStart, lt: weekEnd },
        },
        select: { scheduledAt: true },
      }),
      prisma.bodyMetric.findMany({
        where: { userId },
        orderBy: { measuredAt: "desc" },
        take: 2,
        select: { weightKg: true, measuredAt: true },
      }),
      prisma.userNotification.count({ where: { userId, isRead: false } }),
      prisma.userSkillProgress.findMany({
        where: { userId },
        orderBy: { updatedAt: "desc" },
        take: 4,
        include: { skill: { select: { name: true, nameFa: true, difficulty: true } } },
      }),
      prisma.workoutSession.findMany({
        where: {
          userId,
          status: "COMPLETED",
          completedAt: { lt: weekStart, gte: addDays(weekStart, -180) },
        },
        select: {
          exercises: {
            select: {
              exerciseId: true,
              sets: {
                where: { isCompleted: true, weightKg: { not: null } },
                select: { weightKg: true },
              },
            },
          },
        },
      }),
      prisma.workoutSession.findMany({
        where: {
          userId,
          status: "COMPLETED",
          completedAt: { gte: streakWindow },
        },
        select: { completedAt: true },
        orderBy: { completedAt: "desc" },
      }),
    ]);

    const currentVersion = program?.versions[0] ?? null;
    const programDays = currentVersion?.days ?? [];

    const findProgramDay = (workoutDayId: string | null | undefined) =>
      workoutDayId
        ? programDays.find((day) => day.id === workoutDayId) ?? null
        : null;

    // ----- Weekly activity -----
    const completedDayKeys = new Set<string>();
    for (const session of weekCompleted) {
      if (session.completedAt) {
        completedDayKeys.add(startOfDay(session.completedAt).toISOString());
      }
    }
    const plannedDayKeys = new Set<string>();
    for (const session of plannedThisWeek) {
      if (session.scheduledAt) {
        plannedDayKeys.add(startOfDay(session.scheduledAt).toISOString());
      }
    }

    const days = Array.from({ length: 7 }, (_, index) => {
      const date = addDays(weekStart, index);
      const key = date.toISOString();
      let state: DayState = "rest";
      if (completedDayKeys.has(key)) state = "done";
      else if (date.getTime() === today.getTime()) state = "today";
      else if (plannedDayKeys.has(key)) state = "planned";
      return { key, label: WEEKDAY_LABELS[index], date, state };
    });

    // ----- Stats -----
    let volumeKg = 0;
    const thisWeekMax = new Map<string, { weight: number; name: string; date: Date }>();

    for (const session of weekCompleted) {
      for (const item of session.exercises) {
        for (const set of item.sets) {
          const weight = set.weightKg ?? 0;
          const reps = set.reps ?? 0;
          volumeKg += weight * reps;
          if (weight > 0) {
            const name = item.exercise?.nameFa ?? item.exercise?.name ?? "حرکت";
            const existing = thisWeekMax.get(item.exerciseId);
            if (!existing || weight > existing.weight) {
              thisWeekMax.set(item.exerciseId, {
                weight,
                name,
                date: session.completedAt ?? now,
              });
            }
          }
        }
      }
    }

    const priorMax = new Map<string, number>();
    for (const session of priorSessions) {
      for (const item of session.exercises) {
        for (const set of item.sets) {
          const weight = set.weightKg ?? 0;
          const existing = priorMax.get(item.exerciseId) ?? 0;
          if (weight > existing) priorMax.set(item.exerciseId, weight);
        }
      }
    }

    let personalRecords = 0;
    let lastPr: HomeData["lastPr"] = null;
    for (const [exerciseId, best] of thisWeekMax) {
      if (best.weight > (priorMax.get(exerciseId) ?? 0)) {
        personalRecords += 1;
        if (!lastPr || best.weight > lastPr.weightKg) {
          lastPr = {
            exerciseName: best.name,
            weightKg: best.weight,
            date: best.date,
          };
        }
      }
    }

    const completedDays = new Set<number>();
    for (const session of streakSessions) {
      if (session.completedAt) {
        completedDays.add(startOfDay(session.completedAt).getTime());
      }
    }
    let cursor = today;
    if (!completedDays.has(cursor.getTime())) cursor = addDays(today, -1);
    let streakDays = 0;
    while (completedDays.has(cursor.getTime())) {
      streakDays += 1;
      cursor = addDays(cursor, -1);
    }

    // ----- Program progress -----
    let programInfo: HomeData["program"] = null;
    if (program) {
      const start = program.startDate ? startOfDay(program.startDate) : null;
      const cycleWeeks = program.cycles[0]?.durationWeeks ?? 8;
      const totalWeeks =
        start && program.endDate
          ? Math.max(
              1,
              Math.round(
                (startOfDay(program.endDate).getTime() - start.getTime()) / (7 * DAY_MS),
              ),
            )
          : cycleWeeks;
      const weekNumber = start
        ? Math.min(
            totalWeeks,
            Math.max(1, Math.floor((now.getTime() - start.getTime()) / (7 * DAY_MS)) + 1),
          )
        : 1;
      programInfo = {
        id: program.id,
        title: program.title,
        splitType: program.splitType,
        weekNumber,
        totalWeeks,
        remainingWeeks: Math.max(0, totalWeeks - weekNumber),
        progressPercent: Math.min(
          100,
          Math.max(0, Math.round((weekNumber / totalWeeks) * 100)),
        ),
      };
    }

    // ----- Hero -----
    const activeSession = inProgress ?? todaySession ?? null;
    const activeDay = findProgramDay(activeSession?.workoutDayId);
    const upcomingDay = findProgramDay(upcomingSession?.workoutDayId);

    let heroKind: HeroKind = "no-program";
    let heroSession = activeSession;
    if (activeSession && activeSession.status === "IN_PROGRESS") {
      heroKind = "in-progress";
    } else if (activeSession && !activeDay?.isRestDay) {
      heroKind = "workout";
    } else if (program) {
      heroKind = "rest";
      heroSession = upcomingSession;
    }

    const heroCounts = heroSession
      ? countFromSession(heroSession)
      : { exerciseCount: 0, setCount: 0 };
    const heroDay = heroKind === "rest" ? upcomingDay : activeDay;
    const heroTitle =
      heroSession?.title ??
      heroDay?.titleFa ??
      heroDay?.title ??
      program?.title ??
      "";
    const estimatedMinutes =
      heroDay?.estimatedMinutes ??
      (heroCounts.exerciseCount > 0
        ? Math.max(20, heroCounts.exerciseCount * 6)
        : null);

    const latestBody = bodyMetrics[0] ?? null;
    const previousBody = bodyMetrics[1] ?? null;
    const deltaKg =
      latestBody?.weightKg != null && previousBody?.weightKg != null
        ? latestBody.weightKg - previousBody.weightKg
        : null;

    const trainingType: TrainingType =
      program?.trainingType ?? trainingTypeHint ?? "BODYBUILDING";

    const data: HomeData = {
      trainingType,
      hasProgram: Boolean(program),
      unreadNotifications,
      program: programInfo,
      hero: {
        kind: heroKind,
        sessionId: heroSession?.id ?? null,
        title: heroTitle,
        focus: heroDay?.focus ?? null,
        exerciseCount: heroCounts.exerciseCount,
        setCount: heroCounts.setCount,
        estimatedMinutes,
        nextSessionAt: heroKind === "rest" ? upcomingSession?.scheduledAt ?? null : null,
        nextSessionTitle:
          heroKind === "rest" && upcomingSession
            ? upcomingSession.title
            : null,
      },
      weekly: { days, completedCount: weekCompleted.length },
      stats: {
        sessionsThisWeek: weekCompleted.length,
        streakDays,
        volumeKg,
        personalRecords,
      },
      lastSession: recentCompleted?.completedAt
        ? {
            title: recentCompleted.title,
            completedAt: recentCompleted.completedAt,
            durationSeconds: recentCompleted.durationSeconds,
          }
        : null,
      lastPr,
      body: {
        weightKg: latestBody?.weightKg ?? null,
        measuredAt: latestBody?.measuredAt ?? null,
        deltaKg,
      },
      skills: skillProgress.map((item) => ({
        id: item.id,
        name: item.skill.nameFa || item.skill.name,
        difficulty: item.skill.difficulty,
        status: item.status,
        currentStage: item.currentStage,
        bestHoldSeconds: item.bestHoldSeconds,
        bestReps: item.bestReps,
      })),
    };

    return { ok: true, data };
  } catch (error) {
    console.error("getHomeData failed", error);
    return { ok: false, error: "بارگذاری اطلاعات انجام نشد." };
  }
}
