import { Suspense } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  Dumbbell,
  Layers,
  ListChecks,
  Pencil,
  Play,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Wand2,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { ProgramTour } from "@/components/app-tours";
import { faNum } from "@/lib/format";
import { getProgramOverview, type ActiveProgram, type ProgramDay, type ProgramDayExercise } from "@/lib/programs";
import { CATEGORY_LABELS, DIFFICULTY_LABELS, EQUIPMENT_LABELS, MUSCLE_LABELS } from "@/lib/exercises";
import { WEEKDAY_LABELS } from "@/lib/training-days";
import { requireViewer } from "@/lib/viewer";
import { prisma } from "@/lib/prisma";
import { SubmitButton } from "@/components/submit-button";
import { getAiQuotaStatus, type AiQuotaStatus } from "@/lib/ai-program";
import { generateProgramAction, startWorkoutAction, createManualProgramAction } from "./actions";
import { ProgramRegenerateButton } from "./regenerate-button";
import { PersonalProgramButton } from "./personal-program-button";
import { AddExerciseMenu, ExerciseMenu, type ExerciseGuideInfo } from "./exercise-menu";

const SPLIT_LABEL: Record<string, string> = {
  AUTO: "خودکار",
  FULL_BODY: "تمام بدن",
  UPPER_LOWER: "بالا / پایین",
  PUSH_PULL_LEGS: "Push / Pull / Legs",
  BRO_SPLIT: "تفکیکی",
  CUSTOM: "سفارشی",
  SKILL_BASED: "مهارت‌محور",
};

/** Turn a program exercise's raw dataset fields into display-ready guide info. */
function buildGuide(ex: ProgramDayExercise["exercise"]): ExerciseGuideInfo {
  const instructions = (ex.instructions ?? {}) as Record<string, unknown>;
  const stepsJson = (ex.instructionSteps ?? {}) as Record<string, unknown>;
  const instructionText =
    typeof instructions.fa === "string" && instructions.fa.trim()
      ? instructions.fa
      : typeof instructions.en === "string" && instructions.en.trim()
        ? instructions.en
        : null;
  const stepSource = Array.isArray(stepsJson.fa) ? stepsJson.fa : Array.isArray(stepsJson.en) ? stepsJson.en : [];
  const steps = (stepSource as unknown[]).filter((s): s is string => typeof s === "string");
  const muscle = (m: string) => MUSCLE_LABELS[m as keyof typeof MUSCLE_LABELS] ?? m;
  const equipment = (e: string) => EQUIPMENT_LABELS[e as keyof typeof EQUIPMENT_LABELS] ?? e;

  return {
    nameFa: ex.nameFa,
    name: ex.name,
    gifUrl: ex.gifUrl,
    imageUrl: ex.imageUrl,
    primaryMuscles: ex.primaryMuscles.map(muscle).join("، "),
    secondaryMuscles: ex.secondaryMuscles.map(muscle).join("، "),
    equipment: ex.equipment.map(equipment).join("، "),
    category: CATEGORY_LABELS[ex.category as keyof typeof CATEGORY_LABELS] ?? ex.category,
    difficulty: ex.difficulty
      ? (DIFFICULTY_LABELS[ex.difficulty as keyof typeof DIFFICULTY_LABELS] ?? ex.difficulty)
      : null,
    instructionText,
    steps,
  };
}

type ProgramSearchParams = { regen?: string; manual?: string; edit?: string } | undefined;

export default function ProgramPage({ searchParams }: { searchParams?: Promise<ProgramSearchParams> | ProgramSearchParams }) {
  return (
    <Suspense fallback={<ProgramSkeleton />}>
      <ProgramContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ProgramContent({
  searchParams,
}: {
  searchParams?: Promise<ProgramSearchParams> | ProgramSearchParams;
} = {}) {
  const sp = searchParams ? await searchParams : undefined;
  const regenError = sp?.regen === "error";
  const regenQuota = sp?.regen === "quota";
  const manualError = sp?.manual === "error";
  const customizing = sp?.edit === "1";
  const user = await requireViewer();
  const overview = await getProgramOverview(user.id);
  const [quota, profile] = await Promise.all([
    getAiQuotaStatus(user.id),
    prisma.userProfile.findUnique({ where: { userId: user.id }, select: { trainingType: true } }),
  ]);
  const aiEnabled = (profile?.trainingType ?? "BODYBUILDING") === "BODYBUILDING";

  return (
    <AppShell title="برنامه تمرینی" subtitle="مسیر تمرین تو" userName={user.name} userImage={user.image}>
      {regenQuota ? (
        <div className="mb-4 rounded-2xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
          سهمیهٔ ساخت برنامه با هوش مصنوعی شما تکمیل شده است. برنامهٔ فعلی شما همچنان فعال است. برای برنامهٔ جدید، اشتراک تهیه کنید یا ماه آینده تلاش کنید.
        </div>
      ) : null}
      {regenError ? (
        <div className="mb-4 rounded-2xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
          ساخت برنامه جدید انجام نشد و برنامه قبلی شما همچنان فعال و محفوظ است. لطفاً دوباره تلاش کنید.
        </div>
      ) : null}
      {manualError ? (
        <div className="mb-4 rounded-2xl border border-rose-300/60 bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-900">
          ساخت برنامهٔ شخصی انجام نشد. لطفاً یک بار دیگر تلاش کنید.
        </div>
      ) : null}
      {overview.active ? (
        <ActiveProgramView
          program={overview.active}
          quota={quota}
          aiEnabled={aiEnabled}
          customizing={customizing}
        />
      ) : (
        <EmptyProgram />
      )}

      {overview.active ? <ProgramTour /> : null}

      {overview.history.length > 0 ? (
        <section className="mt-8">
          <h2 className="text-lg font-extrabold text-ink">برنامه‌های قبلی</h2>
          <div className="mt-3 space-y-2">
            {overview.history.map((p) => (
              <div key={p.id} className="card flex items-center justify-between gap-3 p-4">
                <div>
                  <p className="text-sm font-bold text-ink">{p.title}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    {SPLIT_LABEL[p.splitType] ?? p.splitType} · {faNum(p.sessionsPerWeek)} روز در هفته
                  </p>
                </div>
                <span className="rounded-full bg-surface-2 px-3 py-1 text-[11px] font-semibold text-muted">
                  {p.status === "ARCHIVED" ? "آرشیو" : p.status === "COMPLETED" ? "پایان‌یافته" : p.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </AppShell>
  );
}

function EmptyProgram() {
  return (
    <div className="card mt-2 grid place-items-center p-8 text-center sm:p-10">
      <span className="grid size-14 place-items-center rounded-3xl bg-brand-soft text-brand">
        <Sparkles className="size-7" />
      </span>
      <h2 className="mt-4 text-xl font-extrabold text-ink">هنوز برنامه‌ای نساخته‌ای</h2>
      <p className="mt-2 max-w-sm text-sm leading-6 text-muted">
        می‌توانی برنامهٔ اختصاصی ورزام را بسازی، یا یک برنامهٔ شخصی خالی بسازی و حرکات خودت را
        یکی‌یکی وارد کنی.
      </p>

      <div className="mt-5 grid w-full max-w-sm gap-2">
        <form action={generateProgramAction}>
          <SubmitButton
            pendingText="در حال ساخت برنامه…"
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand px-6 py-3 text-sm font-bold text-on-brand transition hover:opacity-90"
          >
            <Wand2 className="size-4" />
            ساخت برنامه اختصاصی
          </SubmitButton>
        </form>

        <form action={createManualProgramAction}>
          <SubmitButton
            pendingText="در حال ساخت برنامهٔ شخصی…"
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-line bg-surface px-6 py-3 text-sm font-bold text-ink transition hover:bg-surface-2"
          >
            <ListChecks className="size-4 text-brand" />
            ساخت برنامهٔ شخصی و افزودن حرکات
          </SubmitButton>
        </form>
      </div>

      <Link href="/exercises" className="mt-3 text-sm font-semibold text-brand hover:opacity-80">
        یا مرور بانک حرکات
      </Link>
    </div>
  );
}

function ActiveProgramView({
  program,
  quota,
  aiEnabled,
  customizing,
}: {
  program: ActiveProgram;
  quota: AiQuotaStatus;
  aiEnabled: boolean;
  customizing: boolean;
}) {
  // Derive the completion percentage here from the same numbers shown to the
  // user, so text and bar can never diverge (even if the backend field is stale).
  const completed = Math.max(0, Number(program.sessionsCompleted) || 0);
  const due = Math.max(completed, Number(program.sessionsDue) || 0);
  const completionPct = due > 0 ? Math.min(100, Math.round((completed / due) * 100)) : 0;
  const isManual = program.generationSource === "MANUAL";
  const dayOptions = program.days.map((d) => ({
    id: d.id,
    label: `${d.weekdayLabel ?? d.titleFa ?? d.title} — جلسه ${faNum(d.dayNumber)}`,
  }));

  return (
    <>
      <div className="hero-surface rounded-card p-5 text-on-brand sm:p-6" data-tour="program-overview">
        {/* ردیف بالا: برچسب + دکمه‌های شخصی‌سازی و افزودن حرکت */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-semibold tracking-wide text-white/70">
            {isManual ? "برنامه شخصی فعال" : "برنامه فعال"}
          </p>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              href={customizing ? "/program" : "/program?edit=1"}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-2.5 py-1.5 text-[11px] font-bold text-on-brand transition hover:bg-white/25"
            >
              <SlidersHorizontal className="size-3.5" />
              {customizing ? "پایان شخصی‌سازی" : "شخصی‌سازی برنامه"}
            </Link>
            <AddExerciseMenu days={dayOptions} />
          </div>
        </div>

        {/* عنوان و زیرعنوان — فضای کامل عرض */}
        <h2 className="mt-2 min-w-0 line-clamp-4 text-xl font-extrabold leading-snug sm:text-2xl">
          {program.title}
        </h2>
        <p className="mt-1 truncate text-sm text-white/80">
          {SPLIT_LABEL[program.splitType] ?? program.splitType} ·{" "}
          {faNum(program.sessionsPerWeek)} روز در هفته
        </p>

        {/* نوار پیشرفت */}
        <div className="mt-5">
          <div className="flex items-center justify-between text-xs text-white/80">
            <span>
              هفته {faNum(program.weekNumber)} از {faNum(program.totalWeeks)}
            </span>
            <span>
              {faNum(completed)} از {faNum(due)} جلسه · {faNum(completionPct)}٪
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/20">
            <div
              className="h-full rounded-full bg-white transition-[width] duration-700"
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </div>
      </div>

      {customizing ? (
        <div className="mt-3 flex items-start gap-2 rounded-2xl border border-brand/30 bg-brand-soft/50 px-4 py-3 text-xs leading-6 text-ink">
          <SlidersHorizontal className="mt-0.5 size-4 shrink-0 text-brand" />
          <div className="min-w-0">
            <p>
              حالت شخصی‌سازی فعال است. با دکمهٔ <span className="font-bold text-brand">افزودن حرکت</span> در
              هر روز، حرکات دلخواهت را اضافه کن؛ با منوی سه‌نقطهٔ هر حرکت می‌توانی ست، تکرار، استراحت یا
              حذف آن را تغییر دهی.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Link
                href="/program"
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-xs font-bold text-on-brand transition hover:opacity-90"
              >
                پایان و ذخیره
              </Link>
              <PersonalProgramButton />
            </div>
          </div>
        </div>
      ) : isManual ? (
        <div className="mt-3 flex items-start gap-2 rounded-2xl border border-brand/30 bg-brand-soft/50 px-4 py-3 text-xs leading-6 text-ink">
          <Pencil className="mt-0.5 size-4 shrink-0 text-brand" />
          <p>
            این برنامه را خودت می‌سازی. با دکمهٔ{" "}
            <span className="font-bold text-brand">+</span> هر حرکت را یکی‌یکی اضافه کن؛ با منوی
            سه‌نقطهٔ هر حرکت می‌توانی ست، تکرار، استراحت یا حذف آن را تغییر دهی.
          </p>
        </div>
      ) : null}

      <section className="mt-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-ink">روزهای تمرین</h2>
          <span className="text-xs text-muted">{faNum(program.days.length)} روز</span>
        </div>
        <WeekStrip days={program.days} />
        <div className="mt-3 space-y-3">
          {program.days.map((day) => (
            <ProgramDayCard
              key={day.id}
              day={day}
              manual={isManual}
              customizing={customizing}
              days={dayOptions}
            />
          ))}
        </div>

        <ProgramRegenerateButton quota={quota} aiEnabled={aiEnabled} />
      </section>
    </>
  );
}

function WeekStrip({ days }: { days: ProgramDay[] }) {
  const trainingWeekdays = new Set(
    days.map((d) => d.weekday).filter((w): w is number => w != null),
  );
  // If legacy data has no weekday, fall back to showing the session-order days.
  const hasWeekday = trainingWeekdays.size > 0;

  return (
    <div className="mt-3 grid grid-cols-7 gap-1.5 rounded-2xl border border-line bg-surface-2/60 p-2">
      {WEEKDAY_LABELS.map((label, index) => {
        const isTraining = hasWeekday
          ? trainingWeekdays.has(index)
          : index < days.length;
        return (
          <div
            key={label}
            className={`flex flex-col items-center gap-1 rounded-xl py-2 text-center transition ${
              isTraining ? "bg-brand text-on-brand" : "text-muted"
            }`}
          >
            <span className="text-[10px] font-semibold leading-none">{label.slice(0, 3)}</span>
            <span
              className={`size-1.5 rounded-full ${isTraining ? "bg-white" : "bg-line"}`}
              aria-hidden
            />
            <span className="text-[9px] font-medium leading-none">
              {isTraining ? "تمرین" : "استراحت"}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function ProgramDayCard({
  day,
  manual,
  customizing,
  days,
}: {
  day: ProgramDay;
  manual: boolean;
  customizing: boolean;
  days: { id: string; label: string }[];
}) {
  const exerciseCount = day.exercises.length;
  const setCount = day.exercises.reduce((s, e) => s + e.sets, 0);
  const heading = day.weekdayLabel ?? day.titleFa ?? day.title;
  // Inline editing: personal programs are always editable; other programs open
  // editing when the user turns on customization mode. Deleting a movement is
  // always allowed (requirement) regardless of the program's source.
  const editable = manual || customizing;

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="grid size-9 place-items-center rounded-xl bg-brand-soft text-xs font-extrabold text-brand">
              {faNum(day.dayNumber)}
            </span>
            <div>
              <p className="truncate text-sm font-bold text-ink">{heading}</p>
              <p className="text-xs text-muted">
                جلسه {faNum(day.dayNumber)}{day.focus ? ` · ${day.focus}` : ""}
              </p>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted">
            <span className="flex items-center gap-1"><Dumbbell className="size-3.5" /> {faNum(exerciseCount)} حرکت</span>
            <span className="flex items-center gap-1"><Layers className="size-3.5" /> {faNum(setCount)} ست</span>
            {day.estimatedMinutes ? (
              <span className="flex items-center gap-1"><Timer className="size-3.5" /> {faNum(day.estimatedMinutes)} دقیقه</span>
            ) : null}
          </div>
        </div>
        {editable ? (
          <AddExerciseMenu
            days={days}
            defaultDayId={day.id}
            variant="block"
            label="افزودن حرکت"
          />
        ) : null}
      </div>

      {day.dailyNoteFa ? (
        <div className="border-t border-line bg-brand-soft/40 px-4 py-3 text-xs leading-6 text-ink/90">
          <span className="font-bold text-brand">نکتهٔ مربی: </span>
          {day.dailyNoteFa}
        </div>
      ) : null}

      {exerciseCount > 0 ? (
        <ul className="border-t border-line">
          {day.exercises.map((item) => (
            <li key={item.id} className="flex items-center gap-2 border-b border-line/60 px-4 py-2.5 last:border-0">
              <Link
                href={`/exercises/${item.exercise.slug}`}
                className="flex min-w-0 flex-1 items-center gap-2 text-sm text-ink hover:text-brand"
              >
                <span className="truncate">{item.exercise.nameFa ?? item.exercise.name}</span>
                <ChevronLeft className="size-3.5 shrink-0 text-muted" />
              </Link>
              <span className="tnum shrink-0 text-xs text-muted">
                {faNum(item.sets)} × {item.repMin && item.repMax ? `${faNum(item.repMin)}-${faNum(item.repMax)}` : item.holdSeconds ? `${faNum(item.holdSeconds)}s` : "—"}
              </span>
              <ExerciseMenu
                programExerciseId={item.id}
                exerciseId={item.exercise.id}
                name={item.exercise.nameFa ?? item.exercise.name}
                info={buildGuide(item.exercise)}
                setting={item.setting ?? { restSeconds: null, weightUnit: "KG", note: null, warmupSets: 0 }}
                defaultRestSeconds={item.restSeconds}
                editable={editable}
                deletable
                targets={{
                  sets: item.sets,
                  repMin: item.repMin,
                  repMax: item.repMax,
                  holdSeconds: item.holdSeconds,
                  restSeconds: item.restSeconds,
                }}
              />
            </li>
          ))}
        </ul>
      ) : editable ? (
        <p className="border-t border-line bg-surface-2/50 px-4 py-3 text-xs leading-6 text-muted">
          هنوز حرکتی برای این روز اضافه نکرده‌ای. با دکمهٔ «افزودن حرکت» شروع کن.
        </p>
      ) : null}

      <div className="p-3">
        {exerciseCount === 0 ? (
          <div className="rounded-2xl border border-dashed border-line px-4 py-2.5 text-center text-xs text-muted">
            برای شروع تمرین، ابتدا حداقل یک حرکت اضافه کن.
          </div>
        ) : (
          <form action={startWorkoutAction}>
            <input type="hidden" name="workoutDayId" value={day.id} />
            <SubmitButton
              pendingText="در حال شروع…"
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand px-4 py-2.5 text-sm font-bold text-on-brand transition hover:opacity-90"
            >
              <Play className="size-4" />
              شروع تمرین
            </SubmitButton>
          </form>
        )}
      </div>
    </div>
  );
}

function ProgramSkeleton() {
  return (
    <div className="min-h-dvh pb-28">
      <div className="mx-auto w-full max-w-6xl px-4 pt-5 sm:px-6 lg:px-8 lg:pt-8">
        <div className="h-40 animate-pulse rounded-card bg-surface-2" />
        <div className="mt-6 space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-card bg-surface-2" />
          ))}
        </div>
      </div>
    </div>
  );
}
