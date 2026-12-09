import type { FitnessGoal, SplitType, TrainingType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { persistGeneratedProgram, type PersistDay } from "@/lib/program-generator";
import { DAY_MS, WEEKDAY_LABELS, resolveTrainingWeekdays } from "@/lib/training-days";
import { calendarStartOfWeek, calendarToInstantAtHour, zonedToday } from "@/lib/timezone";

/** A personal program is a living plan, so keep a long calendar horizon. */
const MANUAL_DURATION_WEEKS = 12;

export type ManualProgramResult = { programId: string; created: boolean };

/**
 * Create (or return) the empty scaffold for a user-built program.
 *
 * The days come from the user's onboarding choices, but no exercises are
 * generated — the user adds each movement themselves from the program page.
 * This is what a MANUAL program-delivery user lands on after onboarding.
 *
 * Pass `{ replaceActive: true }` when the user explicitly asks to start a brand
 * new personal program: the current active program is archived (existing history
 * is preserved) and a fresh manual scaffold becomes active.
 */
export async function ensureManualProgram(
  userId: string,
  opts: { replaceActive?: boolean } = {},
): Promise<ManualProgramResult> {
  if (!opts.replaceActive) {
    const existing = await prisma.workoutProgram.findFirst({
      where: { userId, status: "ACTIVE" },
      select: { id: true },
    });
    if (existing) return { programId: existing.id, created: false };
  }

  const [profile, preference, onboarding] = await Promise.all([
    prisma.userProfile.findUnique({
      where: { userId },
      select: {
        trainingType: true,
        goal: true,
        preferredSplit: true,
        sessionsPerWeek: true,
        sessionDurationMin: true,
      },
    }),
    prisma.userPreference.findUnique({ where: { userId }, select: { timeZone: true } }),
    prisma.onboardingResponse.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { id: true, answers: true },
    }),
  ]);

  const answers = (onboarding?.answers ?? {}) as { trainingDays?: unknown };
  const preferredWeekdays = Array.isArray(answers.trainingDays)
    ? answers.trainingDays.filter((day): day is number => typeof day === "number" && Number.isInteger(day) && day >= 0 && day <= 6)
    : [];

  const sessionsPerWeek =
    preferredWeekdays.length > 0
      ? Math.min(7, preferredWeekdays.length)
      : Math.min(7, Math.max(1, profile?.sessionsPerWeek ?? 3));
  const weekdays = resolveTrainingWeekdays(sessionsPerWeek, preferredWeekdays);

  const timeZone = preference?.timeZone ?? null;
  const todayCal = zonedToday(new Date(), timeZone);
  const programWeek0Cal = calendarStartOfWeek(todayCal);
  const startDate = calendarToInstantAtHour(todayCal, 0, timeZone);
  const endDate = new Date(startDate.getTime() + MANUAL_DURATION_WEEKS * 7 * DAY_MS);

  const days: PersistDay[] = weekdays.map((weekday, index) => ({
    dayNumber: index + 1,
    weekday,
    title: `Day ${index + 1}`,
    titleFa: `${WEEKDAY_LABELS[weekday]} — برنامه شخصی`,
    focus: "برنامه شخصی",
    estimatedMinutes: profile?.sessionDurationMin ?? 60,
    dailyNoteFa: null,
    isRestDay: false,
    exercises: [],
  }));

  const programId = await persistGeneratedProgram(
    {
      userId,
      title: "برنامه شخصی من",
      trainingType: (profile?.trainingType ?? "BODYBUILDING") as TrainingType,
      goal: (profile?.goal ?? "GENERAL_FITNESS") as FitnessGoal,
      splitType: (profile?.preferredSplit ?? "CUSTOM") as SplitType,
      sessionsPerWeek,
      generationNotes: "برنامه شخصی — حرکات را خودت اضافه می‌کنی.",
      generationSource: "MANUAL",
      sourceOnboardingId: onboarding?.id ?? null,
      durationWeeks: MANUAL_DURATION_WEEKS,
      deloadWeek: MANUAL_DURATION_WEEKS,
      startDate,
      endDate,
      timeZone,
      programWeek0Cal,
      todayCal,
    },
    days,
  );

  return { programId, created: true };
}
