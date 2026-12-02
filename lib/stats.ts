import type { TrainingType } from "@prisma/client";
import { prisma } from "./prisma";

const DAY_MS = 86_400_000;

export type WeekPoint = { label: string; volumeKg: number; sessions: number };

export type MuscleVolume = { muscle: string; volumeKg: number; share: number };

export type PersonalRecord = {
  exerciseId: string;
  name: string;
  slug: string;
  weightKg: number;
  reps: number;
  date: Date;
};

export type SkillStat = {
  id: string;
  name: string;
  difficulty: string;
  status: string;
  currentStage: number;
  bestHoldSeconds: number | null;
  bestReps: number | null;
  lastPracticedAt: Date | null;
};

export type BodyPoint = { date: Date; weightKg: number };

export type StatsData = {
  trainingType: TrainingType;
  hasData: boolean;
  totals: {
    sessions: number;
    volumeKg: number;
    workSeconds: number;
  };
  thisWeek: {
    sessions: number;
    volumeKg: number;
  };
  streakDays: number;
  bestStreak: number;
  weekly: WeekPoint[];
  muscles: MuscleVolume[];
  records: PersonalRecord[];
  body: BodyPoint[];
  bodyDelta: number | null;
  skills: SkillStat[];
};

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

function computeStreaks(dayKeys: Set<number>) {
  if (dayKeys.size === 0) return { current: 0, best: 0 };
  const today = startOfDay(new Date()).getTime();
  let current = 0;
  let cursor = today;
  // A streak counts today if trained today, otherwise still counts if trained yesterday.
  if (!dayKeys.has(cursor)) cursor = addDays(new Date(cursor), -1).getTime();
  while (dayKeys.has(cursor)) {
    current += 1;
    cursor = addDays(new Date(cursor), -1).getTime();
  }
  const sorted = Array.from(dayKeys).sort((a, b) => a - b);
  let best = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i] - sorted[i - 1] === DAY_MS) {
      run += 1;
      best = Math.max(best, run);
    } else {
      run = 1;
    }
  }
  return { current, best: Math.max(best, current) };
}

export async function getStats(userId: string): Promise<StatsData> {
  const now = new Date();
  const weekStart = startOfWeek(now);
  const weekEnd = addDays(weekStart, 7);
  const chartStart = addDays(weekStart, -7 * 7); // last 8 weeks incl. current

  const [completed, allCompleted, bodyMetrics, skillProgress, profile, program] =
    await Promise.all([
      prisma.workoutSession.findMany({
        where: {
          userId,
          status: "COMPLETED",
          completedAt: { gte: chartStart },
        },
        select: {
          completedAt: true,
          durationSeconds: true,
          exercises: {
            select: {
              exerciseId: true,
              exercise: {
                select: { name: true, nameFa: true, slug: true, primaryMuscles: true },
              },
              sets: {
                where: { isCompleted: true, setType: { not: "WARMUP" } },
                select: { weightKg: true, reps: true, holdSeconds: true },
              },
            },
          },
        },
        orderBy: { completedAt: "asc" },
      }),
      prisma.workoutSession.aggregate({
        where: { userId, status: "COMPLETED" },
        _count: { _all: true },
        _sum: { durationSeconds: true },
      }),
      prisma.bodyMetric.findMany({
        where: { userId, weightKg: { not: null } },
        orderBy: { measuredAt: "asc" },
        take: 40,
        select: { measuredAt: true, weightKg: true },
      }),
      prisma.userSkillProgress.findMany({
        where: { userId },
        orderBy: { updatedAt: "desc" },
        include: { skill: { select: { name: true, nameFa: true, difficulty: true } } },
      }),
      prisma.userProfile.findUnique({
        where: { userId },
        select: { trainingType: true },
      }),
      prisma.workoutProgram.findFirst({
        where: { userId, status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
        select: { trainingType: true },
      }),
    ]);

  // ----- aggregations over the last 8 weeks -----
  const dayKeys = new Set<number>();
  const weekBuckets = new Map<number, { volumeKg: number; sessions: Set<string> }>();
  const muscleVolume = new Map<string, number>();
  const prMap = new Map<string, PersonalRecord>();

  let totalVolume = 0;
  let thisWeekVolume = 0;
  let thisWeekSessions = 0;

  for (const session of completed) {
    const completedAt = session.completedAt ?? now;
    const dayKey = startOfDay(completedAt).getTime();
    dayKeys.add(dayKey);

    const bucketKey = startOfWeek(completedAt).getTime();
    const bucket = weekBuckets.get(bucketKey) ?? { volumeKg: 0, sessions: new Set<string>() };
    bucket.sessions.add(session.completedAt?.toISOString() ?? dayKey.toString());

    if (completedAt >= weekStart && completedAt < weekEnd) thisWeekSessions += 1;

    for (const item of session.exercises) {
      for (const set of item.sets) {
        const weight = set.weightKg ?? 0;
        const reps = set.reps ?? 0;
        const volume = weight * reps;
        totalVolume += volume;
        bucket.volumeKg += volume;
        if (completedAt >= weekStart && completedAt < weekEnd) thisWeekVolume += volume;

        if (volume > 0) {
          for (const muscle of item.exercise?.primaryMuscles ?? []) {
            muscleVolume.set(muscle, (muscleVolume.get(muscle) ?? 0) + volume);
          }
        }

        if (weight > 0 && item.exercise) {
          const prev = prMap.get(item.exerciseId);
          if (!prev || weight > prev.weightKg) {
            prMap.set(item.exerciseId, {
              exerciseId: item.exerciseId,
              name: item.exercise.nameFa ?? item.exercise.name,
              slug: item.exercise.slug,
              weightKg: weight,
              reps,
              date: completedAt,
            });
          }
        }
      }
    }

    weekBuckets.set(bucketKey, bucket);
  }

  // 8-week bar series
  const weekly: WeekPoint[] = [];
  for (let i = 7; i >= 0; i -= 1) {
    const bucketStart = addDays(weekStart, -7 * i);
    const key = bucketStart.getTime();
    const bucket = weekBuckets.get(key);
    const label = Intl.DateTimeFormat("fa-IR", { day: "numeric", month: "numeric" }).format(bucketStart);
    weekly.push({
      label,
      volumeKg: Math.round(bucket?.volumeKg ?? 0),
      sessions: bucket?.sessions.size ?? 0,
    });
  }

  // muscle share
  const muscleTotal = Array.from(muscleVolume.values()).reduce((a, b) => a + b, 0);
  const muscles: MuscleVolume[] = Array.from(muscleVolume.entries())
    .map(([muscle, volumeKg]) => ({
      muscle,
      volumeKg: Math.round(volumeKg),
      share: muscleTotal > 0 ? volumeKg / muscleTotal : 0,
    }))
    .sort((a, b) => b.volumeKg - a.volumeKg)
    .slice(0, 8);

  // records sorted by weight
  const records = Array.from(prMap.values())
    .sort((a, b) => b.weightKg - a.weightKg)
    .slice(0, 6);

  const body: BodyPoint[] = bodyMetrics.map((m) => ({
    date: m.measuredAt,
    weightKg: m.weightKg ?? 0,
  }));
  const bodyDelta =
    body.length >= 2 ? body[body.length - 1].weightKg - body[0].weightKg : null;

  const streaks = computeStreaks(dayKeys);

  const trainingType: TrainingType =
    program?.trainingType ?? profile?.trainingType ?? "BODYBUILDING";

  return {
    trainingType,
    hasData: completed.length > 0,
    totals: {
      sessions: allCompleted._count._all,
      volumeKg: Math.round(totalVolume),
      workSeconds: allCompleted._sum.durationSeconds ?? 0,
    },
    thisWeek: {
      sessions: thisWeekSessions,
      volumeKg: Math.round(thisWeekVolume),
    },
    streakDays: streaks.current,
    bestStreak: streaks.best,
    weekly,
    muscles,
    records,
    body,
    bodyDelta,
    skills: skillProgress.map((item) => ({
      id: item.id,
      name: item.skill.nameFa || item.skill.name,
      difficulty: item.skill.difficulty,
      status: item.status,
      currentStage: item.currentStage,
      bestHoldSeconds: item.bestHoldSeconds,
      bestReps: item.bestReps,
      lastPracticedAt: item.lastPracticedAt,
    })),
  };
}
