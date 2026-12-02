import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireViewer } from "@/lib/viewer";
import { prisma } from "@/lib/prisma";
import { ensureSessionReady, getSessionForUser } from "@/lib/programs";
import { buildSessionDto } from "@/lib/session-dto";
import { SessionTracker } from "./tracker";

export default function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<SessionSkeleton />}>
      <SessionContent params={params} />
    </Suspense>
  );
}

async function SessionContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireViewer();
  await ensureSessionReady(id, user.id);
  const session = await getSessionForUser(id, user.id);
  if (!session) notFound();

  // Weight unit is a per-exercise, per-program preference. Sessions are created
  // from a program day, so map the day's exercises (by order) to their unit.
  const unitByOrder = new Map<number, "KG" | "LB">();
  if (session.workoutDayId) {
    const rows = await prisma.exerciseSetting.findMany({
      where: { userId: user.id, programExercise: { workoutDayId: session.workoutDayId } },
      select: { weightUnit: true, programExercise: { select: { order: true } } },
    });
    for (const r of rows) unitByOrder.set(r.programExercise.order, r.weightUnit);
  }

  const dto = buildSessionDto(session, unitByOrder);

  return <SessionTracker session={dto} />;
}

function SessionSkeleton() {
  return (
    <div className="min-h-dvh bg-canvas pb-40">
      <div className="mx-auto w-full max-w-md px-4 pt-6">
        <div className="h-16 animate-pulse rounded-2xl bg-surface-2" />
        <div className="mt-4 space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-card bg-surface-2" />
          ))}
        </div>
      </div>
    </div>
  );
}
