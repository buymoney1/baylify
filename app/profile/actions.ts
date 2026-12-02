"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSessionUserId } from "@/lib/auth";
import { toEnglishDigits } from "@/lib/format";
import { sanitizeAnswers, persistAnswers } from "@/lib/onboarding";
import { generateProgramWithAi, AiQuotaError } from "@/lib/ai-program";
import { rescheduleActiveProgramWeekdays } from "@/lib/programs";
import { normalizeWeekdays } from "@/lib/training-days";
import { planChanged as computePlanChanged } from "@/lib/plan-signature";

export type FullProfileState = { ok: boolean; error?: string; changed?: boolean; planChanged?: boolean };

export type ProfileActionState = { ok: boolean; error?: string } | null;

function parseFloatOrNull(raw: FormDataEntryValue | null): number | null {
  const value = toEnglishDigits(String(raw ?? "")).replace(",", ".").trim();
  if (!value) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Update the core profile fields the user is allowed to change from the profile page. */
export async function updateProfile(
  _prev: ProfileActionState,
  formData: FormData,
): Promise<ProfileActionState> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, error: "برای ویرایش پروفایل ابتدا وارد شوید." };

  const name = String(formData.get("name") ?? "").trim();
  const heightCm = parseFloatOrNull(formData.get("heightCm"));
  const currentWeightKg = parseFloatOrNull(formData.get("currentWeightKg"));
  const targetWeightKg = parseFloatOrNull(formData.get("targetWeightKg"));

  if (heightCm !== null && (heightCm < 80 || heightCm > 250)) {
    return { ok: false, error: "قد باید بین ۸۰ تا ۲۵۰ سانتی‌متر باشد." };
  }
  if (currentWeightKg !== null && (currentWeightKg < 20 || currentWeightKg > 400)) {
    return { ok: false, error: "وزن باید بین ۲۰ تا ۴۰۰ کیلوگرم باشد." };
  }
  if (targetWeightKg !== null && (targetWeightKg < 20 || targetWeightKg > 400)) {
    return { ok: false, error: "وزن هدف باید بین ۲۰ تا ۴۰۰ کیلوگرم باشد." };
  }

  try {
    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { name: name || null },
      }),
      prisma.userProfile.updateMany({
        where: { userId },
        data: { heightCm, currentWeightKg, targetWeightKg },
      }),
    ]);
    revalidatePath("/profile");
    revalidatePath("/");
    return { ok: true };
  } catch (error) {
    console.error("updateProfile failed", error);
    return { ok: false, error: "ذخیره تغییرات ناموفق بود." };
  }
}

/** Update every onboarding-backed field from the profile page. */
export async function updateFullProfile(input: {
  name?: string;
  answers: unknown;
}): Promise<FullProfileState> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, error: "برای ویرایش پروفایل ابتدا وارد شوید." };

  const answers = sanitizeAnswers(input.answers);
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 80) : "";

  try {
    const prev = await prisma.onboardingResponse.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { answers: true, lastStep: true },
    });

    const changed = name.length > 0 || JSON.stringify(prev?.answers ?? {}) !== JSON.stringify(answers);
    const planDidChange = computePlanChanged(prev?.answers ?? {}, answers);

    if (name.length > 0) {
      await prisma.user.update({ where: { id: userId }, data: { name } });
    }
    await persistAnswers(userId, answers, prev?.lastStep ?? 18);

    // If the user changed their training days, keep the active program's real
    // schedule in sync (only future sessions move; completed history is kept).
    const prevAnswers = (prev?.answers ?? {}) as unknown as { trainingDays?: unknown };
    const prevDays = normalizeWeekdays(prevAnswers.trainingDays);
    const nextDays = normalizeWeekdays(answers.trainingDays);
    const daysChanged =
      prevDays.length !== nextDays.length || prevDays.some((d, i) => d !== nextDays[i]);
    if (daysChanged && nextDays.length > 0) {
      try {
        await rescheduleActiveProgramWeekdays(userId, nextDays);
      } catch (rescheduleError) {
        console.error("rescheduleActiveProgramWeekdays failed", rescheduleError);
      }
    }

    // Keep the latest body-metric weight in sync when a new weight is given.
    if (answers.currentWeightKg !== undefined) {
      const last = await prisma.bodyMetric.findFirst({
        where: { userId },
        orderBy: { measuredAt: "desc" },
        select: { id: true, weightKg: true },
      });
      if (!last || last.weightKg !== answers.currentWeightKg) {
        await prisma.bodyMetric.create({
          data: { userId, weightKg: answers.currentWeightKg },
        });
      }
    }

    revalidatePath("/profile");
    revalidatePath("/");
    revalidatePath("/program");
    return { ok: true, changed, planChanged: planDidChange };
  } catch (error) {
    console.error("updateFullProfile failed", error);
    return { ok: false, error: "ذخیره تغییرات ناموفق بود." };
  }
}

/** Build a brand-new program from the latest profile, archiving the old one only on success. */
export async function regenerateProgramNow(): Promise<FullProfileState> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, error: "برای ساخت برنامه ابتدا وارد شوید." };

  try {
    // Failure-safe: the new program is fully built before the old one is
    // archived. If generation fails, the existing program stays active.
    await generateProgramWithAi(userId, { replace: true });
    revalidatePath("/");
    revalidatePath("/program");
    revalidatePath("/stats");
    revalidatePath("/profile");
    return { ok: true };
  } catch (error) {
    revalidatePath("/profile");
    if (error instanceof AiQuotaError) {
      return { ok: false, error: error.message };
    }
    console.error("regenerateProgramNow failed", error);
    return { ok: false, error: "ساخت برنامه جدید ناموفق بود؛ برنامه قبلی شما حفظ شد." };
  }
}
export async function updatePreferences(
  _prev: ProfileActionState,
  formData: FormData,
): Promise<ProfileActionState> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, error: "برای ذخیره تنظیمات ابتدا وارد شوید." };

  const bool = (key: string) => formData.get(key) != null;
  const reminderTimeRaw = String(formData.get("reminderTime") ?? "").trim();
  const reminderTime = /^\d{2}:\d{2}$/.test(reminderTimeRaw) ? reminderTimeRaw : null;
  const weightUnit = String(formData.get("weightUnit") ?? "KG") === "LB" ? "LB" : "KG";

  try {
    await prisma.userPreference.upsert({
      where: { userId },
      create: {
        userId,
        workoutReminder: bool("workoutReminder"),
        reminderTime,
        restTimerSound: bool("restTimerSound"),
        restTimerVibration: bool("restTimerVibration"),
        restTimerAutoStart: bool("restTimerAutoStart"),
        weightUnit,
      },
      update: {
        workoutReminder: bool("workoutReminder"),
        reminderTime,
        restTimerSound: bool("restTimerSound"),
        restTimerVibration: bool("restTimerVibration"),
        restTimerAutoStart: bool("restTimerAutoStart"),
        weightUnit,
      },
    });
    revalidatePath("/profile");
    return { ok: true };
  } catch (error) {
    console.error("updatePreferences failed", error);
    return { ok: false, error: "ذخیره تنظیمات ناموفق بود." };
  }
}
