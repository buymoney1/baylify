import { Suspense } from "react";
import Link from "next/link";
import { ChevronLeft, Footprints, Lock, Target, Trophy } from "lucide-react";
import type { ExerciseDifficulty, SkillStatus } from "@prisma/client";
import { AppShell } from "@/components/app-shell";
import { faNum, faRelativeDate } from "@/lib/format";
import { DIFFICULTY_LABELS } from "@/lib/exercises";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/viewer";

const STATUS_LABEL: Record<SkillStatus, string> = {
  NOT_STARTED: "شروع نشده",
  LEARNING: "در حال یادگیری",
  ACHIEVED: "کسب شده",
  MAINTAINING: "حفظ مهارت",
};

const STATUS_STYLE: Record<SkillStatus, string> = {
  NOT_STARTED: "bg-surface-2 text-muted",
  LEARNING: "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
  ACHIEVED: "bg-brand text-on-brand",
  MAINTAINING: "bg-brand-soft text-brand",
};

export default function SkillsPage() {
  return (
    <Suspense fallback={<SkillsSkeleton />}>
      <SkillsContent />
    </Suspense>
  );
}

async function SkillsContent() {
  const user = await requireViewer();

  const [skills, progressRows] = await Promise.all([
    prisma.skill.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: {
        stages: {
          orderBy: { stageOrder: "asc" },
          select: { id: true, stageOrder: true, titleFa: true, targetReps: true, targetHoldSeconds: true },
        },
      },
    }),
    prisma.userSkillProgress.findMany({
      where: { userId: user.id },
      select: {
        skillId: true,
        status: true,
        currentStage: true,
        bestHoldSeconds: true,
        bestReps: true,
        lastPracticedAt: true,
      },
    }),
  ]);

  const progressBySkill = new Map(progressRows.map((p) => [p.skillId, p]));

  return (
    <AppShell
      title="مهارت‌های کلستنیکس"
      subtitle="مسیر سطح‌به‌سطح"
      userName={user.name}
      userImage={user.image}
    >
      {skills.length === 0 ? (
        <div className="card grid place-items-center p-10 text-center">
          <span className="grid size-14 place-items-center rounded-3xl bg-brand-soft text-brand">
            <Footprints className="size-7" />
          </span>
          <h2 className="mt-4 text-xl font-extrabold text-ink">فهرست مهارت‌ها در حال آماده‌سازی است</h2>
          <p className="mt-2 max-w-sm text-sm leading-6 text-muted">
            مسیر مهارت‌های کلستنیکس (از مبتدی تا پیشرفته) به‌زودی فعال می‌شود. تا آن زمان می‌توانی حرکات وزن بدن را در بانک حرکات ببینی.
          </p>
          <Link
            href="/exercises?calisthenics=1"
            className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-brand px-6 py-3 text-sm font-bold text-on-brand transition hover:opacity-90"
          >
            <Footprints className="size-4" />
            حرکات کلستنیکس
          </Link>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {skills.map((skill) => {
            const progress = progressBySkill.get(skill.id);
            const status: SkillStatus = progress?.status ?? "NOT_STARTED";
            const currentStage = progress?.currentStage ?? 0;
            const totalStages = skill.stages.length;
            const nextStage = skill.stages.find((s) => s.stageOrder === currentStage + 1);
            const pct = totalStages > 0 ? Math.round((currentStage / totalStages) * 100) : 0;

            return (
              <div key={skill.id} className="card p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-ink">{skill.nameFa || skill.name}</p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {DIFFICULTY_LABELS[skill.difficulty as ExerciseDifficulty] ?? skill.difficulty}
                      {totalStages > 0 ? ` · ${faNum(totalStages)} مرحله` : ""}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${STATUS_STYLE[status]}`}>
                    {STATUS_LABEL[status]}
                  </span>
                </div>

                {totalStages > 0 ? (
                  <>
                    <div className="mt-3">
                      <div className="mb-1 flex items-center justify-between text-[11px]">
                        <span className="text-muted">
                          مرحلهٔ {faNum(Math.min(currentStage, totalStages))} از {faNum(totalStages)}
                        </span>
                        <span className="tnum text-muted">{faNum(pct)}٪</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full rounded-full bg-brand" style={{ width: `${Math.max(2, pct)}%` }} />
                      </div>
                    </div>

                    {nextStage ? (
                      <p className="mt-2 flex items-center gap-1 text-[11px] text-muted">
                        <Target className="size-3 text-brand" />
                        مرحلهٔ بعد: {nextStage.titleFa}
                        {nextStage.targetReps ? ` · ${faNum(nextStage.targetReps)} تکرار` : ""}
                        {nextStage.targetHoldSeconds ? ` · ${faNum(nextStage.targetHoldSeconds)} ثانیه` : ""}
                      </p>
                    ) : status === "ACHIEVED" || status === "MAINTAINING" ? (
                      <p className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-brand">
                        <Trophy className="size-3" /> این مهارت را کامل کرده‌ای
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="mt-3 flex items-center gap-1 text-[11px] text-muted">
                    <Lock className="size-3" /> مراحل این مهارت به‌زودی اضافه می‌شود.
                  </p>
                )}

                {progress?.bestHoldSeconds != null || progress?.bestReps != null ? (
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-2 text-[11px] text-muted">
                    {progress.bestHoldSeconds != null ? (
                      <span>بهترین نگه‌داری: {faNum(progress.bestHoldSeconds)}s</span>
                    ) : null}
                    {progress.bestReps != null ? <span>بهترین تکرار: {faNum(progress.bestReps)}</span> : null}
                    {progress.lastPracticedAt ? <span>آخرین تمرین: {faRelativeDate(progress.lastPracticedAt)}</span> : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-6">
        <Link
          href="/program"
          className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:opacity-80"
        >
          رفتن به برنامه تمرینی
          <ChevronLeft className="size-4" />
        </Link>
      </div>
    </AppShell>
  );
}

function SkillsSkeleton() {
  return (
    <div className="min-h-dvh pb-28">
      <div className="mx-auto w-full max-w-6xl px-4 pt-5 sm:px-6 lg:px-8 lg:pt-8">
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-card bg-surface-2" />
          ))}
        </div>
      </div>
    </div>
  );
}
