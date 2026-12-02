import { Suspense } from "react";
import Link from "next/link";
import {
  Activity,
  Award,
  BarChart3,
  ChartColumn,
  Dumbbell,
  Flame,
  Target,
  Timer,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { faDecimal, faNum, faRelativeDate } from "@/lib/format";
import { DIFFICULTY_LABELS, MUSCLE_LABELS } from "@/lib/exercises";
import type { MuscleGroup, ExerciseDifficulty } from "@prisma/client";
import { getStats } from "@/lib/stats";
import { requireViewer } from "@/lib/viewer";

export default function StatsPage() {
  return (
    <Suspense fallback={<StatsSkeleton />}>
      <StatsContent />
    </Suspense>
  );
}

async function StatsContent() {
  const user = await requireViewer();
  const data = await getStats(user.id);
  const isCalisthenics = data.trainingType === "CALISTHENICS";

  return (
    <AppShell
      title="آمار و پیشرفت"
      subtitle="عملکرد واقعی تو"
      userName={user.name}
      userImage={user.image}
    >
      {!data.hasData ? (
        <EmptyStats />
      ) : (
        <>
          {/* Headline stats */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard icon={Dumbbell} label="جلسات (کل)" value={faNum(data.totals.sessions)} />
            <StatCard icon={Flame} label="استمرار" value={`${faNum(data.streakDays)} روز`} accent />
            <StatCard icon={BarChart3} label="حجم کل" value={`${faNum(data.totals.volumeKg)}`} unit="kg" />
            <StatCard
              icon={Timer}
              label="زمان تمرین"
              value={faNum(Math.round(data.totals.workSeconds / 3600))}
              unit="ساعت"
            />
          </section>

          {/* Weekly volume chart */}
          <section className="card mt-5 p-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-extrabold text-ink">
                  <ChartColumn className="size-5 text-brand" />
                  حجم تمرین هفتگی
                </h2>
                <p className="mt-0.5 text-xs text-muted">۸ هفته اخیر · بر حسب کیلوگرم</p>
              </div>
              <span className="rounded-full bg-brand-soft px-3 py-1 text-[11px] font-bold text-brand">
                این هفته {faNum(data.thisWeek.volumeKg)}kg
              </span>
            </div>
            <VolumeBars weekly={data.weekly} />
          </section>

          {/* Body weight trend + records */}
          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <section className="card p-5">
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-ink">
                <Activity className="size-5 text-brand" />
                روند وزن
              </h2>
              {data.body.length === 0 ? (
                <p className="mt-3 text-sm text-muted">هنوز اندازه‌گیری ثبت نکرده‌ای.</p>
              ) : (
                <div className="mt-4">
                  <div className="flex items-end justify-between">
                    <div>
                      <p className="tnum text-3xl font-extrabold text-ink">
                        {faDecimal(data.body[data.body.length - 1].weightKg)}
                        <span className="ms-1 text-sm font-semibold text-muted">kg</span>
                      </p>
                      {data.bodyDelta !== null ? (
                        <p
                          className={`mt-1 flex items-center gap-1 text-xs font-bold ${
                            data.bodyDelta <= 0 ? "text-brand" : "text-amber-600 dark:text-amber-400"
                          }`}
                        >
                          {data.bodyDelta <= 0 ? (
                            <TrendingDown className="size-3.5" />
                          ) : (
                            <TrendingUp className="size-3.5" />
                          )}
                          {faDecimal(Math.abs(data.bodyDelta))} kg از ابتدا
                        </p>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-muted">
                      {faRelativeDate(data.body[data.body.length - 1].date)}
                    </p>
                  </div>
                  <BodySparkline points={data.body} />
                </div>
              )}
            </section>

            <section className="card p-5">
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-ink">
                <Award className="size-5 text-brand" />
                رکوردهای شخصی
              </h2>
              {data.records.length === 0 ? (
                <p className="mt-3 text-sm text-muted">با ثبت وزنه در تمرین‌ها، رکوردهایت اینجا ظاهر می‌شود.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {data.records.map((r) => (
                    <li key={r.exerciseId}>
                      <Link
                        href={`/exercises/${r.slug}`}
                        className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-3 py-2.5 transition hover:bg-brand-soft"
                      >
                        <span className="truncate text-sm font-semibold text-ink">{r.name}</span>
                        <span className="tnum shrink-0 text-sm font-extrabold text-brand">
                          {faDecimal(r.weightKg)} kg
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Muscle split */}
          {data.muscles.length > 0 ? (
            <section className="card mt-5 p-5">
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-ink">
                <Target className="size-5 text-brand" />
                توزیع حجم روی عضلات
              </h2>
              <div className="mt-4 space-y-3">
                {data.muscles.map((m) => (
                  <div key={m.muscle}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="font-semibold text-ink">
                        {MUSCLE_LABELS[m.muscle as MuscleGroup] ?? m.muscle}
                      </span>
                      <span className="tnum text-muted">{faNum(Math.round(m.share * 100))}٪</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
                      <div
                        className="h-full rounded-full bg-brand"
                        style={{ width: `${Math.max(4, m.share * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* Calisthenics skills */}
          {isCalisthenics && data.skills.length > 0 ? (
            <section className="mt-5">
              <h2 className="text-lg font-extrabold text-ink">مهارت‌های کلستنیکس</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {data.skills.map((s) => (
                  <div key={s.id} className="card p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-bold text-ink">{s.name}</p>
                      <span className="shrink-0 rounded-full bg-brand-soft px-2.5 py-0.5 text-[10px] font-bold text-brand">
                        {DIFFICULTY_LABELS[s.difficulty as ExerciseDifficulty] ?? s.difficulty}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
                      <span>مرحله {faNum(s.currentStage)}</span>
                      {s.bestHoldSeconds != null ? <span>بهترین نگه‌داری {faNum(s.bestHoldSeconds)}s</span> : null}
                      {s.bestReps != null ? <span>بهترین تکرار {faNum(s.bestReps)}</span> : null}
                    </div>
                    {s.lastPracticedAt ? (
                      <p className="mt-2 text-[11px] text-muted">آخرین تمرین: {faRelativeDate(s.lastPracticedAt)}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}
    </AppShell>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  unit,
  accent = false,
}: {
  icon: typeof Dumbbell;
  label: string;
  value: string;
  unit?: string;
  accent?: boolean;
}) {
  return (
    <div className={`card p-4 ${accent ? "bg-brand-soft" : ""}`}>
      <span className={`grid size-9 place-items-center rounded-xl ${accent ? "bg-brand text-on-brand" : "bg-brand-soft text-brand"}`}>
        <Icon className="size-4" strokeWidth={2} />
      </span>
      <p className="mt-3 text-[11px] font-medium text-muted">{label}</p>
      <p className="tnum mt-0.5 text-xl font-extrabold text-ink">
        {value}
        {unit ? <span className="ms-1 text-xs font-semibold text-muted">{unit}</span> : null}
      </p>
    </div>
  );
}

function VolumeBars({ weekly }: { weekly: { label: string; volumeKg: number }[] }) {
  const max = Math.max(1, ...weekly.map((w) => w.volumeKg));
  return (
    <div className="mt-5 flex items-end justify-between gap-1.5" dir="ltr">
      {weekly.map((w, i) => {
        const height = Math.max(6, Math.round((w.volumeKg / max) * 100));
        const isLast = i === weekly.length - 1;
        return (
          <div key={i} className="flex flex-1 flex-col items-center gap-1.5">
            <div className="flex h-28 w-full items-end justify-center">
              <div
                className={`w-full max-w-8 rounded-t-lg transition-all ${isLast ? "bg-brand" : "bg-brand/30"}`}
                style={{ height: `${height}%` }}
                title={`${w.volumeKg} kg`}
              />
            </div>
            <span className="text-[9px] text-muted" dir="rtl">{w.label}</span>
          </div>
        );
      })}
    </div>
  );
}

function BodySparkline({ points }: { points: { weightKg: number }[] }) {
  if (points.length < 2) return null;
  const values = points.map((p) => p.weightKg);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const w = 300;
  const h = 60;
  const step = w / (points.length - 1);
  const coords = values.map((v, i) => {
    const x = i * step;
    const y = h - ((v - min) / range) * (h - 10) - 5;
    return `${x},${y}`;
  });
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="mt-4 h-16 w-full" preserveAspectRatio="none">
      <polyline
        points={coords.join(" ")}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-brand"
      />
    </svg>
  );
}

function EmptyStats() {
  return (
    <div className="card grid place-items-center p-10 text-center">
      <span className="grid size-14 place-items-center rounded-3xl bg-brand-soft text-brand">
        <BarChart3 className="size-7" />
      </span>
      <h2 className="mt-4 text-xl font-extrabold text-ink">هنوز آماری برای نمایش نیست</h2>
      <p className="mt-2 max-w-sm text-sm leading-6 text-muted">
        اولین جلسه تمرینی‌ات را کامل کن تا آمار و پیشرفت واقعی‌ات اینجا ساخته شود.
      </p>
      <Link
        href="/program"
        className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-brand px-6 py-3 text-sm font-bold text-on-brand transition hover:opacity-90"
      >
        <Dumbbell className="size-4" />
        رفتن به برنامه تمرینی
      </Link>
    </div>
  );
}

function StatsSkeleton() {
  return (
    <div className="min-h-dvh pb-28">
      <div className="mx-auto w-full max-w-6xl px-4 pt-5 sm:px-6 lg:px-8 lg:pt-8">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-card bg-surface-2" />
          ))}
        </div>
        <div className="mt-5 h-52 animate-pulse rounded-card bg-surface-2" />
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div className="h-40 animate-pulse rounded-card bg-surface-2" />
          <div className="h-40 animate-pulse rounded-card bg-surface-2" />
        </div>
      </div>
    </div>
  );
}
