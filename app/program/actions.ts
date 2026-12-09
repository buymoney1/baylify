"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { EquipmentType, PainArea } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSessionUserId } from "@/lib/auth";
import { effectiveEquipment } from "@/lib/program-generator";
import { generateProgramWithAi, AiQuotaError } from "@/lib/ai-program";
import { findSubstitutes, type PoolExercise } from "@/lib/program-planner";
import { materializeSessionExercises } from "@/lib/programs";
import { ensureManualProgram } from "@/lib/manual-program";
import { MUSCLE_LABELS, EQUIPMENT_LABELS } from "@/lib/exercises";

/** Shared exercise-pool projection used by the substitution engine. */
const POOL_SELECT = {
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
} as const;

async function requireUserId(): Promise<string> {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");
  return userId;
}

export async function generateProgramAction() {
  const userId = await requireUserId();
  try {
    await generateProgramWithAi(userId);
  } catch (error) {
    if (error instanceof AiQuotaError) redirect("/program?regen=quota");
    console.error("generateProgramAction failed", error);
    redirect("/program?regen=error");
  }
  revalidatePath("/");
  revalidatePath("/program");
  redirect("/program");
}

/**
 * Build an empty personal-program scaffold from the onboarding answers so the
 * user can add every movement themselves. Idempotent: an existing active
 * program is returned instead of creating a duplicate.
 */
export async function createManualProgramAction() {
  const userId = await requireUserId();
  try {
    await ensureManualProgram(userId);
  } catch (error) {
    console.error("createManualProgramAction failed", error);
    redirect("/program?manual=error");
  }
  revalidatePath("/");
  revalidatePath("/program");
  redirect("/program?manual=created");
}

/**
 * Start a brand new personal program from the program page. Unlike the
 * onboarding/empty-state helper this always creates a fresh manual scaffold and
 * archives the current active program (history is kept), then drops the user
 * straight into customization mode so they can add their own exercises.
 */
export async function createPersonalProgramAction() {
  const userId = await requireUserId();
  try {
    await ensureManualProgram(userId, { replaceActive: true });
  } catch (error) {
    console.error("createPersonalProgramAction failed", error);
    redirect("/program?manual=error");
  }
  revalidatePath("/");
  revalidatePath("/program");
  redirect("/program?edit=1&manual=created");
}

/** Build a fresh program from the profile, archiving the old one only on success. */
export async function regenerateProgramAction() {
  const userId = await requireUserId();

  try {
    await generateProgramWithAi(userId, { replace: true });
  } catch (error) {
    if (error instanceof AiQuotaError) redirect("/program?regen=quota");
    console.error("regenerateProgramAction failed", error);
    // The previous program stays ACTIVE — send the user back with an error flag
    // so the program page can explain that their old program was preserved.
    redirect("/program?regen=error");
  }

  revalidatePath("/");
  revalidatePath("/program");
  revalidatePath("/stats");
  redirect("/program");
}

/**
 * Non-redirecting variant used by the client confirm/loading dialog so the UI can
 * keep the staged loading overlay visible until the build truly finishes and then
 * show success/error inline. Quota is consumed only on success (see lib/ai-program).
 */
export async function regenerateProgramActionState(): Promise<{ ok: boolean; error?: string }> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, error: "برای ساخت برنامه ابتدا وارد شوید." };

  try {
    await generateProgramWithAi(userId, { replace: true });
    revalidatePath("/");
    revalidatePath("/program");
    revalidatePath("/stats");
    return { ok: true };
  } catch (error) {
    if (error instanceof AiQuotaError) return { ok: false, error: error.message };
    console.error("regenerateProgramActionState failed", error);
    return { ok: false, error: "ساخت برنامه جدید ناموفق بود؛ برنامه قبلی شما حفظ شد." };
  }
}

/** Create session exercises from a program day if the session has none yet. */

export async function startWorkoutAction(formData: FormData) {
  const userId = await requireUserId();
  const sessionId = String(formData.get("sessionId") ?? "").trim();
  const workoutDayId = String(formData.get("workoutDayId") ?? "").trim();

  let session = null;

  if (sessionId) {
    session = await prisma.workoutSession.findFirst({
      where: { id: sessionId, userId },
      select: { id: true, workoutDayId: true, status: true, startedAt: true },
    });
  } else if (workoutDayId) {
    const day = await prisma.workoutDay.findUnique({
      where: { id: workoutDayId },
      include: {
        programVersion: { include: { program: { select: { id: true, userId: true, currentVersion: true } } } },
      },
    });
    if (!day || day.programVersion.program.userId !== userId) redirect("/program");

    const existing = await prisma.workoutSession.findFirst({
      where: { userId, workoutDayId, status: { in: ["PLANNED", "IN_PROGRESS"] } },
      orderBy: { scheduledAt: "asc" },
      select: { id: true, workoutDayId: true, status: true, startedAt: true },
    });
    if (existing) {
      session = existing;
    } else {
      const created = await prisma.workoutSession.create({
        data: {
          userId,
          programId: day.programVersion.program.id,
          programVersion: day.programVersion.version,
          workoutDayId,
          title: day.titleFa ?? day.title,
          status: "IN_PROGRESS",
          startedAt: new Date(),
        },
        select: { id: true, workoutDayId: true, status: true, startedAt: true },
      });
      session = created;
    }
  }

  if (!session) redirect("/program");

  // Full reconcile while the session is still PLANNED so its exercises and
  // targets mirror the program, then freeze the snapshot on start.
  if (session.workoutDayId && session.status === "PLANNED") {
    await materializeSessionExercises(session.id, session.workoutDayId, userId);
  }
  if (session.status !== "IN_PROGRESS") {
    await prisma.workoutSession.update({
      where: { id: session.id },
      data: { status: "IN_PROGRESS", startedAt: session.startedAt ?? new Date() },
    });
  }
  // New (just-created, already IN_PROGRESS) or re-entered session: append-only.
  if (session.workoutDayId && session.status === "IN_PROGRESS") {
    await materializeSessionExercises(session.id, session.workoutDayId, userId);
  }

  revalidatePath("/");
  revalidatePath("/program");
  redirect(`/workout/${session.id}`);
}

export async function deleteProgramAction(formData: FormData) {
  const userId = await requireUserId();
  const programId = String(formData.get("programId") ?? "").trim();
  if (!programId) redirect("/program");
  await prisma.workoutProgram.updateMany({
    where: { id: programId, userId },
    data: { status: "ARCHIVED" },
  });
  revalidatePath("/");
  revalidatePath("/program");
  redirect("/program");
}

// ---------------------------------------------------------------------------
// Per-exercise settings (three-dot menu on the program page)
// ---------------------------------------------------------------------------

export type ExerciseSettingInput = {
  programExerciseId: string;
  restSeconds: number | null;
  weightUnit: "KG" | "LB";
  note: string | null;
  warmupSets: number;
};

export type ExerciseSettingResult = {
  ok: boolean;
  error?: string;
  setting?: { restSeconds: number | null; weightUnit: "KG" | "LB"; note: string | null; warmupSets: number };
};

function clampRest(value: number | null): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(1800, Math.round(value)));
}

export async function saveExerciseSettingAction(
  input: ExerciseSettingInput,
): Promise<ExerciseSettingResult> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, error: "نشست منقضی شده است." };

  const programExerciseId = String(input.programExerciseId ?? "").trim();
  const pe = await prisma.programExercise.findFirst({
    where: { id: programExerciseId, workoutDay: { programVersion: { program: { userId } } } },
    select: { id: true, exerciseId: true },
  });
  if (!pe) return { ok: false, error: "حرکت یافت نشد." };

  const data = {
    restSeconds: clampRest(input.restSeconds),
    weightUnit: input.weightUnit === "LB" ? ("LB" as const) : ("KG" as const),
    note: input.note != null ? input.note.trim().slice(0, 2000) || null : null,
    warmupSets: Math.max(0, Math.min(10, Math.round(input.warmupSets || 0))),
  };

  await prisma.exerciseSetting.upsert({
    where: { userId_programExerciseId: { userId, programExerciseId: pe.id } },
    create: { userId, programExerciseId: pe.id, exerciseId: pe.exerciseId, ...data },
    update: data,
  });

  revalidatePath("/program");
  return { ok: true, setting: data };
}

export type HistoryEntry = {
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
  date: string | null;
  sessionTitle: string;
};

export type ExerciseHistoryResult = {
  ok: boolean;
  error?: string;
  history: HistoryEntry[];
  best: HistoryEntry | null;
};

export async function getExerciseHistoryAction(exerciseId: string): Promise<ExerciseHistoryResult> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, error: "نشست منقضی شده است.", history: [], best: null };

  const rows = await prisma.setLog.findMany({
    where: {
      isCompleted: true,
      setType: { not: "WARMUP" },
      sessionExercise: { exerciseId, session: { userId } },
    },
    orderBy: { completedAt: "desc" },
    take: 20,
    select: {
      weightKg: true,
      reps: true,
      rir: true,
      completedAt: true,
      sessionExercise: { select: { session: { select: { title: true } } } },
    },
  });

  const history: HistoryEntry[] = rows.map((r) => ({
    weightKg: r.weightKg,
    reps: r.reps,
    rir: r.rir,
    date: r.completedAt ? r.completedAt.toISOString() : null,
    sessionTitle: r.sessionExercise.session.title,
  }));

  let best: HistoryEntry | null = null;
  for (const entry of history) {
    if (entry.weightKg == null) continue;
    if (
      !best ||
      best.weightKg == null ||
      entry.weightKg > best.weightKg ||
      (entry.weightKg === best.weightKg && (entry.reps ?? 0) > (best.reps ?? 0))
    ) {
      best = entry;
    }
  }

  return { ok: true, history, best };
}

export type ExerciseSearchItem = {
  id: string;
  name: string;
  primary: string;
  equipment: string;
};

/**
 * Normalise Persian/Arabic text for search: unify ي→ی and ك→ک, strip Arabic
 * diacritics, collapse whitespace and lowercase. The query and the candidate
 * names are both normalised so either spelling matches.
 */
function normalizeFa(s: string): string {
  return s
    .replace(/[\u064A\u0649]/g, "ی")
    .replace(/\u0643/g, "ک")
    .replace(/[\u064B-\u0652\u0670]/g, "")
    .replace(/\u200c/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export async function searchExercisesAction(q: string): Promise<ExerciseSearchItem[]> {
  const userId = await getSessionUserId();
  if (!userId) return [];

  const raw = q.trim();
  const normalized = normalizeFa(raw);
  // The stored `searchText` may use either Arabic or Persian letter forms, so we
  // query for both spellings and de-duplicate locally.
  const arabicVariant = normalized.replace(/ی/g, "ي").replace(/ک/g, "ك");
  const needles = Array.from(new Set([raw, normalized, arabicVariant].filter(Boolean)));

  const rows = await prisma.exercise.findMany({
    where: {
      isActive: true,
      isApproved: true,
      ...(needles.length
        ? {
            OR: [
              ...needles.map((n) => ({ searchText: { contains: n } })),
              ...needles.map((n) => ({ name: { contains: n } })),
              ...needles.map((n) => ({ nameFa: { contains: n } })),
            ],
          }
        : {}),
    },
    take: 40,
    select: { id: true, name: true, nameFa: true, primaryMuscles: true, equipment: true },
  });

  // Rank: exact / prefix matches on the Persian name first, then substring.
  const score = (r: (typeof rows)[number]): number => {
    if (!normalized) return 0;
    const fa = normalizeFa(r.nameFa ?? "");
    const en = normalizeFa(r.name);
    if (fa === normalized || en === normalized) return 3;
    if (fa.startsWith(normalized) || en.startsWith(normalized)) return 2;
    if (fa.includes(normalized) || en.includes(normalized)) return 1;
    return 0;
  };
  rows.sort((a, b) => score(b) - score(a) || (a.nameFa ?? a.name).localeCompare(b.nameFa ?? b.name, "fa"));

  return rows.slice(0, 20).map((r) => ({
    id: r.id,
    name: r.nameFa ?? r.name,
    primary: r.primaryMuscles.map((m) => MUSCLE_LABELS[m]).slice(0, 2).join("، "),
    equipment: r.equipment.map((e) => EQUIPMENT_LABELS[e]).slice(0, 2).join("، "),
  }));
}

export type AddExerciseResult = { ok: boolean; error?: string };

export async function addExerciseToDayAction(
  dayId: string,
  exerciseId: string,
): Promise<AddExerciseResult> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, error: "نشست منقضی شده است." };

  const day = await prisma.workoutDay.findFirst({
    where: { id: dayId, programVersion: { program: { userId } } },
    select: { id: true },
  });
  if (!day) return { ok: false, error: "روز تمرین یافت نشد." };

  const ex = await prisma.exercise.findFirst({
    where: { id: exerciseId, isActive: true, isApproved: true },
    select: { id: true, defaultSets: true, defaultRepMin: true, defaultRepMax: true, defaultRestSeconds: true },
  });
  if (!ex) return { ok: false, error: "حرکت یافت نشد." };

  const max = await prisma.programExercise.aggregate({
    where: { workoutDayId: day.id },
    _max: { order: true },
  });
  const order = (max._max.order ?? 0) + 1;

  await prisma.programExercise.create({
    data: {
      workoutDayId: day.id,
      exerciseId: ex.id,
      order,
      sets: ex.defaultSets ?? 3,
      repMin: ex.defaultRepMin ?? 8,
      repMax: ex.defaultRepMax ?? 12,
      restSeconds: ex.defaultRestSeconds ?? 90,
    },
  });

  revalidatePath("/program");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Manual (personal) program editing
// ---------------------------------------------------------------------------

export type ManualExerciseInput = {
  programExerciseId: string;
  sets: number;
  repMin: number | null;
  repMax: number | null;
  holdSeconds: number | null;
  restSeconds: number;
};

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function optionalInt(value: number | null, min: number, max: number): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.max(min, Math.min(max, Math.round(value)));
}

/** Update sets/reps/rest for a movement in the user's own program. */
export async function updateProgramExerciseAction(
  input: ManualExerciseInput,
): Promise<AddExerciseResult> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, error: "نشست منقضی شده است." };

  const id = String(input.programExerciseId ?? "").trim();
  const own = await prisma.programExercise.findFirst({
    where: {
      id,
      workoutDay: {
        programVersion: { program: { userId } },
      },
    },
    select: { id: true },
  });
  if (!own) return { ok: false, error: "این حرکت در برنامهٔ شما پیدا نشد." };

  let repMin = optionalInt(input.repMin, 0, 200);
  let repMax = optionalInt(input.repMax, 0, 200);
  if (repMin != null && repMax != null && repMin > repMax) {
    [repMin, repMax] = [repMax, repMin];
  }

  await prisma.programExercise.update({
    where: { id: own.id },
    data: {
      sets: clampInt(input.sets, 1, 20),
      repMin,
      repMax,
      holdSeconds: optionalInt(input.holdSeconds, 0, 600),
      restSeconds: clampInt(input.restSeconds, 0, 1800),
    },
  });

  revalidatePath("/program");
  revalidatePath("/workout");
  return { ok: true };
}

/** Remove a movement from the user's program (never touches logged history). */
export async function removeProgramExerciseAction(
  programExerciseId: string,
): Promise<AddExerciseResult> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, error: "نشست منقضی شده است." };

  const own = await prisma.programExercise.findFirst({
    where: {
      id: String(programExerciseId ?? "").trim(),
      workoutDay: {
        programVersion: { program: { userId } },
      },
    },
    select: { id: true, workoutDayId: true, exerciseId: true },
  });
  if (!own) return { ok: false, error: "این حرکت در برنامهٔ شما پیدا نشد." };

  // Clear the not-yet-started snapshot of this movement from PLANNED sessions so
  // it disappears there too. In-progress/completed history is never touched.
  const plannedSessions = await prisma.workoutSession.findMany({
    where: { userId, workoutDayId: own.workoutDayId, status: "PLANNED" },
    select: { id: true },
  });
  if (plannedSessions.length) {
    await prisma.sessionExercise.deleteMany({
      where: {
        sessionId: { in: plannedSessions.map((s) => s.id) },
        exerciseId: own.exerciseId,
        sets: { none: { isCompleted: true } },
      },
    });
  }

  // ExerciseSetting has no cascade, so clear the per-exercise settings first.
  await prisma.exerciseSetting.deleteMany({ where: { programExerciseId: own.id } });
  await prisma.programExercise.delete({ where: { id: own.id } });

  revalidatePath("/program");
  revalidatePath("/workout");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Exercise substitution (coaching aid)
// ---------------------------------------------------------------------------

export type SubstituteOption = {
  id: string;
  name: string;
  primary: string;
  equipment: string;
};

export type SubstituteOptionsResult = { ok: boolean; error?: string; options: SubstituteOption[] };

/** Suggest logical substitutes for a programmed exercise (same pattern / muscles,
 * executable with the user's kit, not aggravating active injuries). */
export async function getSubstituteOptionsAction(
  programExerciseId: string,
): Promise<SubstituteOptionsResult> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, error: "نشست منقضی شده است.", options: [] };

  const pe = await prisma.programExercise.findFirst({
    where: { id: programExerciseId, workoutDay: { programVersion: { program: { userId } } } },
    select: { id: true, exerciseId: true },
  });
  if (!pe) return { ok: false, error: "حرکت یافت نشد.", options: [] };

  const [targetRow, equipRows, injuryRows, profile] = await Promise.all([
    prisma.exercise.findUnique({ where: { id: pe.exerciseId }, select: POOL_SELECT }),
    prisma.userEquipment.findMany({ where: { userId }, select: { equipment: true } }),
    prisma.userInjury.findMany({ where: { userId, isActive: true }, select: { area: true } }),
    prisma.userProfile.findUnique({ where: { userId }, select: { trainingLocation: true } }),
  ]);
  if (!targetRow) return { ok: false, error: "حرکت پایه یافت نشد.", options: [] };

  const equip = effectiveEquipment(
    new Set(equipRows.map((r) => r.equipment as EquipmentType)),
    profile?.trainingLocation ?? null,
  );
  const poolRows = await prisma.exercise.findMany({
    where: { isActive: true, isApproved: true },
    select: POOL_SELECT,
  });

  const subs = findSubstitutes(targetRow as unknown as PoolExercise, poolRows as unknown as PoolExercise[], {
    equipment: equip,
    injuryAreas: injuryRows.map((r) => r.area as PainArea),
  });

  return {
    ok: true,
    options: subs.map((ex) => ({
      id: ex.id,
      name: ex.nameFa ?? ex.name,
      primary: ex.primaryMuscles.map((m) => MUSCLE_LABELS[m]).slice(0, 2).join("، "),
      equipment: ex.equipment.map((e) => EQUIPMENT_LABELS[e]).slice(0, 2).join("، "),
    })),
  };
}

/**
 * Replace a programmed exercise with a chosen substitute. Updates the program
 * source of truth AND reconciles not-yet-completed sessions so the new movement
 * appears during execution — WITHOUT ever deleting logged sets or mutating
 * COMPLETED (historical) sessions. An IN_PROGRESS session keeps its snapshot if
 * any set has already been logged for that exercise.
 */
export async function substituteExerciseAction(
  programExerciseId: string,
  newExerciseId: string,
): Promise<AddExerciseResult> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, error: "نشست منقضی شده است." };

  const pe = await prisma.programExercise.findFirst({
    where: { id: programExerciseId, workoutDay: { programVersion: { program: { userId } } } },
    select: { id: true, exerciseId: true, workoutDayId: true },
  });
  if (!pe) return { ok: false, error: "حرکت یافت نشد." };
  if (pe.exerciseId === newExerciseId) return { ok: true };

  const target = await prisma.exercise.findFirst({
    where: { id: newExerciseId, isActive: true, isApproved: true },
    select: { id: true, name: true, nameFa: true },
  });
  if (!target) return { ok: false, error: "حرکت جدید یافت نشد." };
  const newName = target.nameFa ?? target.name;

  await prisma.programExercise.update({ where: { id: pe.id }, data: { exerciseId: target.id } });

  // Reconcile upcoming / in-flight sessions without disturbing logged history.
  const sessions = await prisma.workoutSession.findMany({
    where: { userId, workoutDayId: pe.workoutDayId, status: { in: ["PLANNED", "IN_PROGRESS"] } },
    select: { id: true, status: true },
  });
  if (sessions.length) {
    const statusById = new Map(sessions.map((s) => [s.id, s.status]));
    const ses = await prisma.sessionExercise.findMany({
      where: { sessionId: { in: sessions.map((s) => s.id) }, exerciseId: pe.exerciseId },
      select: {
        id: true,
        sessionId: true,
        sets: { where: { isCompleted: true }, select: { id: true }, take: 1 },
      },
    });
    for (const se of ses) {
      const status = statusById.get(se.sessionId);
      // Preserve an in-progress session's snapshot once real sets exist.
      if (status === "IN_PROGRESS" && se.sets.length > 0) continue;
      await prisma.sessionExercise.update({
        where: { id: se.id },
        data: { exerciseId: target.id, exerciseNameSnapshot: newName },
      });
    }
  }

  revalidatePath("/program");
  revalidatePath("/workout");
  return { ok: true };
}
