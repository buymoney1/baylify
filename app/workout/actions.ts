"use server";

import { revalidatePath } from "next/cache";
import { getSessionUserId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { addExerciseToSession } from "@/lib/programs";
import { toSessionExerciseDto, type ExDto } from "@/lib/session-dto";
import {
  completeSessionForUser,
  deleteSetForUser,
  saveSetForUser,
  type SaveSetInput,
  type SetSaveResult,
} from "@/lib/workout-session";

export type { SetSaveResult };

async function requireUserId(): Promise<string | null> {
  return getSessionUserId();
}

export async function saveSet(input: SaveSetInput): Promise<SetSaveResult> {
  const userId = await requireUserId();
  if (!userId) return { ok: false, error: "نشست منقضی شده است." };
  return saveSetForUser(userId, input);
}

export async function deleteSet(input: {
  sessionExerciseId: string;
  setNumber: number;
}): Promise<SetSaveResult> {
  const userId = await requireUserId();
  if (!userId) return { ok: false, error: "نشست منقضی شده است." };
  return deleteSetForUser(userId, input);
}

export async function completeSessionAction(sessionId: string): Promise<SetSaveResult> {
  const userId = await requireUserId();
  if (!userId) return { ok: false, error: "نشست منقضی شده است." };

  const result = await completeSessionForUser(userId, sessionId);
  if (result.ok) {
    revalidatePath("/");
    revalidatePath("/program");
    revalidatePath("/stats");
    revalidatePath(`/workout/${sessionId}`);
  }
  return result;
}

export type AddExerciseToSessionResult = { ok: boolean; error?: string; exercise?: ExDto };

/**
 * Add a library exercise to the current session's workout day and return the
 * freshly materialized exercise DTO (same shape the tracker renders), so the
 * client can show it instantly without a full reload. Ownership/status/relations
 * are enforced in `addExerciseToSession`.
 */
export async function addExerciseToSessionAction(
  sessionId: string,
  exerciseId: string,
): Promise<AddExerciseToSessionResult> {
  const userId = await requireUserId();
  if (!userId) return { ok: false, error: "نشست منقضی شده است." };

  const res = await addExerciseToSession(userId, sessionId, exerciseId);
  if (!res.ok || !res.sessionExerciseId) {
    return { ok: false, error: res.error ?? "افزودن حرکت ناموفق بود." };
  }

  const se = await prisma.sessionExercise.findUnique({
    where: { id: res.sessionExerciseId },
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
  });
  if (!se) return { ok: false, error: "حرکت یافت نشد." };

  revalidatePath(`/workout/${sessionId}`);
  revalidatePath("/program");
  return { ok: true, exercise: toSessionExerciseDto(se, "KG") };
}
