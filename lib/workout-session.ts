import { prisma } from "@/lib/prisma";

/**
 * Core, framework-agnostic workout-session logic (set logging, set deletion,
 * session completion). Kept free of cookies/`next/cache` so it can be unit- and
 * integration-tested directly against a real database. Server actions in
 * `app/workout/actions.ts` are thin auth + revalidation wrappers around these.
 */

export const VALID_SET_TYPES = ["WARMUP", "NORMAL", "DROP", "REST_PAUSE", "AMRAP", "FAILURE", "HOLD"] as const;
export type SetTypeValue = (typeof VALID_SET_TYPES)[number];

/** Product bounds — one source of truth shared by client and server. */
export const RIR_MIN = 0;
export const RIR_MAX = 10;
export const RPE_MIN = 1;
export const RPE_MAX = 10;
export const WEIGHT_MAX = 1000; // kg
export const REPS_MAX = 1000;
export const HOLD_SECONDS_MAX = 3600;
export const SET_NUMBER_MAX = 100;

const LOCKED_STATUSES = ["COMPLETED", "SKIPPED", "CANCELLED"];

export type SaveSetInput = {
  sessionExerciseId: string;
  setNumber: number;
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
  isCompleted: boolean;
  setType?: SetTypeValue;
  holdSeconds?: number | null;
  rpe?: number | null;
};

export type SetSaveResult = { ok: boolean; error?: string };

function isInt(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v);
}

async function ownsSessionExercise(sessionExerciseId: string, userId: string) {
  if (typeof sessionExerciseId !== "string" || !sessionExerciseId.trim()) return null;
  return prisma.sessionExercise.findFirst({
    where: { id: sessionExerciseId, session: { userId } },
    select: { id: true, sessionId: true, session: { select: { status: true } } },
  });
}

function lockedMessage(status: string): string {
  return LOCKED_STATUSES.includes(status)
    ? "این جلسه بسته شده و قابل ویرایش نیست."
    : "برای ثبت ست ابتدا تمرین را شروع کنید.";
}

/**
 * Persist a single set. Fully validated, ownership- and status-checked, and
 * idempotent: the `@@unique([sessionExerciseId, setNumber])` is targeted with
 * `upsert`, so concurrent saves of the same set cannot create duplicates.
 *
 * `completedAt` transition rules:
 *   incomplete → complete  : stamp now
 *   complete   → complete  : preserve the original stamp (editing weight/reps)
 *   complete   → incomplete: clear the stamp
 */
export async function saveSetForUser(userId: string, input: SaveSetInput): Promise<SetSaveResult> {
  const se = await ownsSessionExercise(input.sessionExerciseId, userId);
  if (!se) return { ok: false, error: "حرکت یافت نشد." };

  const status = se.session.status;
  if (status !== "IN_PROGRESS") return { ok: false, error: lockedMessage(status) };

  if (!isInt(input.setNumber) || input.setNumber < 1 || input.setNumber > SET_NUMBER_MAX) {
    return { ok: false, error: "شماره ست نامعتبر است." };
  }

  let weightKg: number | null = null;
  if (input.weightKg != null) {
    if (typeof input.weightKg !== "number" || !Number.isFinite(input.weightKg) || input.weightKg < 0 || input.weightKg > WEIGHT_MAX) {
      return { ok: false, error: "وزن وارد‌شده معتبر نیست." };
    }
    weightKg = Math.round(input.weightKg * 100) / 100;
  }

  let reps: number | null = null;
  if (input.reps != null) {
    if (!isInt(input.reps) || input.reps < 0 || input.reps > REPS_MAX) {
      return { ok: false, error: "تعداد تکرار وارد‌شده معتبر نیست." };
    }
    reps = input.reps;
  }

  let rir: number | null = null;
  if (input.rir != null) {
    if (!isInt(input.rir) || input.rir < RIR_MIN || input.rir > RIR_MAX) {
      return { ok: false, error: "مقدار RIR معتبر نیست (۰ تا ۱۰)." };
    }
    rir = input.rir;
  }

  let holdSeconds: number | null | undefined;
  if (input.holdSeconds !== undefined) {
    if (input.holdSeconds === null) holdSeconds = null;
    else if (!isInt(input.holdSeconds) || input.holdSeconds < 0 || input.holdSeconds > HOLD_SECONDS_MAX) {
      return { ok: false, error: "مدت نگه‌داشتن معتبر نیست." };
    } else holdSeconds = input.holdSeconds;
  }

  let rpe: number | null | undefined;
  if (input.rpe !== undefined) {
    if (input.rpe === null) rpe = null;
    else if (typeof input.rpe !== "number" || !Number.isFinite(input.rpe) || input.rpe < RPE_MIN || input.rpe > RPE_MAX) {
      return { ok: false, error: "مقدار RPE معتبر نیست (۱ تا ۱۰)." };
    } else rpe = Math.round(input.rpe * 2) / 2;
  }

  if (typeof input.isCompleted !== "boolean") {
    return { ok: false, error: "وضعیت ست نامعتبر است." };
  }
  const isCompleted = input.isCompleted;

  let setType: SetTypeValue = "NORMAL";
  if (input.setType !== undefined) {
    if (!VALID_SET_TYPES.includes(input.setType)) {
      return { ok: false, error: "نوع ست نامعتبر است." };
    }
    setType = input.setType;
  }

  const existing = await prisma.setLog.findUnique({
    where: { sessionExerciseId_setNumber: { sessionExerciseId: input.sessionExerciseId, setNumber: input.setNumber } },
    select: { id: true, isCompleted: true, completedAt: true },
  });

  let completedAt: Date | null;
  if (!isCompleted) completedAt = null;
  else if (existing?.isCompleted && existing.completedAt) completedAt = existing.completedAt;
  else completedAt = new Date();

  const base = {
    weightKg,
    reps,
    rir,
    isCompleted,
    completedAt,
    setType,
    ...(holdSeconds !== undefined ? { holdSeconds } : {}),
    ...(rpe !== undefined ? { rpe } : {}),
  };

  try {
    await prisma.setLog.upsert({
      where: { sessionExerciseId_setNumber: { sessionExerciseId: input.sessionExerciseId, setNumber: input.setNumber } },
      create: { sessionExerciseId: input.sessionExerciseId, setNumber: input.setNumber, ...base },
      update: base,
    });
  } catch {
    // A concurrent request may have just created the row; retry as an update.
    try {
      await prisma.setLog.update({
        where: { sessionExerciseId_setNumber: { sessionExerciseId: input.sessionExerciseId, setNumber: input.setNumber } },
        data: base,
      });
    } catch (error) {
      console.error("saveSet failed", error);
      return { ok: false, error: "ذخیره ست ناموفق بود. دوباره تلاش کنید." };
    }
  }

  return { ok: true };
}

export async function deleteSetForUser(
  userId: string,
  input: { sessionExerciseId: string; setNumber: number },
): Promise<SetSaveResult> {
  const se = await ownsSessionExercise(input.sessionExerciseId, userId);
  if (!se) return { ok: false, error: "حرکت یافت نشد." };

  const status = se.session.status;
  if (status !== "IN_PROGRESS") {
    return {
      ok: false,
      error: LOCKED_STATUSES.includes(status)
        ? "این جلسه بسته شده و ست‌های آن قابل حذف نیست."
        : "برای ویرایش ست‌ها ابتدا تمرین را شروع کنید.",
    };
  }

  if (!isInt(input.setNumber) || input.setNumber < 1 || input.setNumber > SET_NUMBER_MAX) {
    return { ok: false, error: "شماره ست نامعتبر است." };
  }

  // Idempotent: deleting a missing set is a no-op success. Remaining set numbers
  // are intentionally left unchanged so history stays stable.
  await prisma.setLog.deleteMany({
    where: { sessionExerciseId: input.sessionExerciseId, setNumber: input.setNumber },
  });

  return { ok: true };
}

/**
 * True when every working set of every exercise in the session is completed.
 *
 * Product definition of `endedEarly` (completed before the full plan):
 *   - empty session (no exercises)          → false  → endedEarly = true
 *       (a session with nothing to log is never a "full workout")
 *   - exercises but no completed sets       → false  → endedEarly = true
 *   - some working sets completed           → false  → endedEarly = true
 *   - every target working set completed    → true   → endedEarly = false
 *   - an exercise with no SetLog rows       → counts as unfinished (targetSets > 0)
 * Warm-up sets are ignored; only working sets count toward "full".
 */
async function isSessionFullyCompleted(sessionId: string): Promise<boolean> {
  const exercises = await prisma.sessionExercise.findMany({
    where: { sessionId },
    select: {
      targetSets: true,
      sets: { where: { isCompleted: true, setType: { not: "WARMUP" } }, select: { id: true } },
    },
  });
  if (exercises.length === 0) return false;
  return exercises.every((ex) => ex.sets.length >= Math.max(0, ex.targetSets ?? 0));
}

/**
 * Finish a session. Records a real `startedAt` (never leaves a completed session
 * with a null start), clamps duration to >= 0, and distinguishes a full workout
 * from one ended early via `endedEarly`. Concurrent calls cannot double-stamp the
 * completion because the write is gated by the current status.
 */
export async function completeSessionForUser(userId: string, sessionId: string): Promise<SetSaveResult> {
  const session = await prisma.workoutSession.findFirst({
    where: { id: sessionId, userId },
    select: { id: true, startedAt: true, status: true },
  });
  if (!session) return { ok: false, error: "جلسه یافت نشد." };

  if (session.status === "COMPLETED") return { ok: true };
  if (session.status === "CANCELLED" || session.status === "SKIPPED") {
    return { ok: false, error: "جلسه لغو یا رد شده قابل تکمیل نیست." };
  }

  const now = new Date();
  const startedAt = session.startedAt ?? now;
  const durationSeconds = Math.max(0, Math.floor((now.getTime() - startedAt.getTime()) / 1000));
  const endedEarly = !(await isSessionFullyCompleted(sessionId));

  await prisma.workoutSession.updateMany({
    where: { id: sessionId, userId, status: { in: ["PLANNED", "IN_PROGRESS"] } },
    data: { status: "COMPLETED", completedAt: now, startedAt, durationSeconds, endedEarly },
  });

  return { ok: true };
}
