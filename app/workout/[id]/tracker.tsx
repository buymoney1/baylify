"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock,
  Dumbbell,
  Info,
  ListChecks,
  Loader2,
  Minus,
  MoreVertical,
  Plus,
  SkipForward,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { faNum } from "@/lib/format";
import type {
  ExDto,
  ExerciseInfo,
  SessionDto,
  SetDto,
} from "@/lib/session-dto";
import {
  addExerciseToSessionAction,
  completeSessionAction,
  deleteSet as deleteSetAction,
  saveSet,
} from "../actions";
import { searchExercisesAction, type ExerciseSearchItem } from "@/app/program/actions";
import { WorkoutTour } from "@/components/app-tours";

type NumericField = "weightKg" | "reps" | "rir";

const REST_KEY_PREFIX = "bylify:rest:";
const FEEDBACK_KEY = "bylify:rest:feedback";

function beep() {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
    osc.start();
    osc.stop(ctx.currentTime + 0.42);
    setTimeout(() => void ctx.close().catch(() => {}), 700);
  } catch {
    /* audio not available */
  }
}

function buzz() {
  try {
    navigator.vibrate?.(200);
  } catch {
    /* vibration not available */
  }
}

function formatDuration(totalSeconds: number) {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

const LB_PER_KG = 2.2046226218;

/** Convert a stored kg value into the unit shown to the user. */
function displayWeight(kg: number | null, unit: "KG" | "LB"): number | null {
  if (kg == null) return null;
  return unit === "LB" ? Math.round(kg * LB_PER_KG * 10) / 10 : kg;
}

/** Convert a user-entered value in their chosen unit back to kg for storage. */
function unitToKg(value: number, unit: "KG" | "LB"): number {
  const kg = unit === "LB" ? value / LB_PER_KG : value;
  return Math.round(kg * 10) / 10;
}

function isWarmup(set: SetDto) {
  return set.setType === "WARMUP";
}

export function SessionTracker({ session }: { session: SessionDto }) {
  const router = useRouter();
  const [exercises, setExercises] = useState<ExDto[]>(session.exercises);
  const exercisesRef = useRef<ExDto[]>(session.exercises);
  const [currentIndex, setCurrentIndex] = useState(0);

  const [now, setNow] = useState(() => Date.now());
  const [rest, setRest] = useState<{ endsAt: number; total: number } | null>(null);
  const [feedback, setFeedback] = useState(true);

  const [eduOpen, setEduOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [confirm, setConfirm] = useState<{
    title: string;
    message?: string;
    confirmLabel?: string;
    onConfirm: () => void;
  } | null>(null);

  // "Add exercise" flow (opened from the three-dot menu).
  const [addQuery, setAddQuery] = useState("");
  const [addResults, setAddResults] = useState<ExerciseSearchItem[]>([]);
  const [addLoading, setAddLoading] = useState(false);
  const [addPendingId, setAddPendingId] = useState<string | null>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sync = useCallback((next: ExDto[]) => {
    exercisesRef.current = next;
    setExercises(next);
  }, []);

  // Clock tick (drives rest timer + live durations).
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Cancel any pending exercise-search debounce on unmount.
  useEffect(() => {
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, []);

  // Restore rest timer + feedback preference after refresh / background.
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const raw = localStorage.getItem(REST_KEY_PREFIX + session.id);
        if (raw) {
          const parsed = JSON.parse(raw) as { endsAt: number; total: number };
          if (parsed?.endsAt && parsed.endsAt > Date.now()) setRest(parsed);
          else localStorage.removeItem(REST_KEY_PREFIX + session.id);
        }
        const fb = localStorage.getItem(FEEDBACK_KEY);
        if (fb === "0") setFeedback(false);
      } catch {
        /* ignore storage errors */
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [session.id]);

  // Persist rest timer on change.
  useEffect(() => {
    try {
      if (rest) localStorage.setItem(REST_KEY_PREFIX + session.id, JSON.stringify(rest));
      else localStorage.removeItem(REST_KEY_PREFIX + session.id);
    } catch {
      /* ignore storage errors */
    }
  }, [rest, session.id]);

  // Fire feedback when the timer reaches zero.
  useEffect(() => {
    if (!rest || rest.endsAt > now) return;
    const timer = setTimeout(() => {
      setRest(null);
      if (feedback) {
        beep();
        buzz();
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [now, rest, feedback]);

  const toggleFeedback = () => {
    setFeedback((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(FEEDBACK_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const startRest = useCallback((seconds: number) => {
    if (seconds <= 0) return;
    setRest({ endsAt: Date.now() + seconds * 1000, total: seconds });
    setNow(Date.now());
  }, []);

  function applySet(exIndex: number, setIndex: number, patch: Partial<SetDto>, persistNow: boolean) {
    const next = exercisesRef.current.map((ex, ei) =>
      ei !== exIndex
        ? ex
        : { ...ex, sets: ex.sets.map((s, si) => (si !== setIndex ? s : { ...s, ...patch })) },
    );
    sync(next);
    if (persistNow) void persistSet(exIndex, setIndex);
  }

  async function persistSet(exIndex: number, setIndex: number) {
    const ex = exercisesRef.current[exIndex];
    const s = ex?.sets[setIndex];
    if (!ex || !s) return;
    const res = await saveSet({
      sessionExerciseId: ex.sessionExerciseId,
      setNumber: s.setNumber,
      weightKg: s.weightKg,
      reps: s.reps,
      rir: s.rir,
      isCompleted: s.isCompleted,
      setType: s.setType,
    });
    if (!res.ok) toast.error(res.error ?? "ذخیره ست ناموفق بود.");
  }

  function typeField(exIndex: number, setIndex: number, field: NumericField, raw: string) {
    let value: number | null = raw.trim() === "" ? null : Number(raw);
    if (value != null && !Number.isFinite(value)) value = null;
    applySet(exIndex, setIndex, { [field]: value }, false);
  }

  function bump(exIndex: number, setIndex: number, field: NumericField, direction: 1 | -1) {
    const cur = exercisesRef.current[exIndex]?.sets[setIndex];
    if (!cur) return;
    const step = field === "weightKg" ? 2.5 : 1;
    let next = (cur[field] ?? 0) + direction * step;
    if (next < 0) next = 0;
    if (field === "rir") next = Math.min(10, Math.round(next));
    else if (field === "reps") next = Math.round(next);
    else next = Math.round(next * 10) / 10;
    applySet(exIndex, setIndex, { [field]: next }, true);
  }

  function bumpWeight(exIndex: number, setIndex: number, direction: 1 | -1) {
    const ex = exercisesRef.current[exIndex];
    const cur = ex?.sets[setIndex];
    if (!ex || !cur) return;
    const step = ex.weightUnit === "LB" ? 5 : 2.5;
    const currentDisplay =
      ex.weightUnit === "LB" ? (cur.weightKg ?? 0) * LB_PER_KG : (cur.weightKg ?? 0);
    let nextDisplay = currentDisplay + direction * step;
    if (nextDisplay < 0) nextDisplay = 0;
    const kg =
      ex.weightUnit === "LB"
        ? Math.round((nextDisplay / LB_PER_KG) * 10) / 10
        : Math.round(nextDisplay * 10) / 10;
    applySet(exIndex, setIndex, { weightKg: kg }, true);
  }

  function toggleComplete(exIndex: number, setIndex: number) {
    const cur = exercisesRef.current[exIndex]?.sets[setIndex];
    if (!cur) return;
    const willComplete = !cur.isCompleted;
    applySet(exIndex, setIndex, { isCompleted: willComplete }, true);
    if (willComplete) startRest(exercisesRef.current[exIndex].restSeconds);
  }

  async function addSet(exIndex: number) {
    const ex = exercisesRef.current[exIndex];
    if (!ex) return;
    const nextNumber = ex.sets.length ? Math.max(...ex.sets.map((s) => s.setNumber)) + 1 : 1;
    const newSet: SetDto = { setNumber: nextNumber, weightKg: null, reps: null, rir: null, isCompleted: false, setType: "NORMAL" };
    sync(
      exercisesRef.current.map((e, ei) => (ei !== exIndex ? e : { ...e, sets: [...e.sets, newSet] })),
    );
    const res = await saveSet({ sessionExerciseId: ex.sessionExerciseId, ...newSet });
    if (!res.ok) toast.error(res.error ?? "افزودن ست ناموفق بود.");
  }

  // Debounced library search used by the "add exercise" panel in the menu.
  function onAddQueryChange(value: string) {
    setAddQuery(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    const q = value.trim();
    if (q.length < 2) {
      setAddResults([]);
      setAddLoading(false);
      return;
    }
    setAddLoading(true);
    searchTimer.current = setTimeout(async () => {
      try {
        const items = await searchExercisesAction(q);
        setAddResults(items);
      } catch {
        setAddResults([]);
      } finally {
        setAddLoading(false);
      }
    }, 300);
  }

  async function addExerciseFromLibrary(exerciseId: string) {
    if (addPendingId) return;
    setAddPendingId(exerciseId);
    const res = await addExerciseToSessionAction(session.id, exerciseId);
    setAddPendingId(null);
    if (!res.ok || !res.exercise) {
      toast.error(res.error ?? "افزودن حرکت ناموفق بود.");
      return;
    }
    // Append the freshly materialized exercise locally (no full reload) so the
    // athlete can start logging it immediately.
    const exists = exercisesRef.current.some(
      (e) => e.sessionExerciseId === res.exercise!.sessionExerciseId,
    );
    if (!exists) {
      sync([...exercisesRef.current, res.exercise]);
    }
    toast.success("حرکت به تمرین اضافه شد");
    setAddQuery("");
    setAddResults([]);
    setMenuOpen(false);
  }

  function requestDeleteSet(exIndex: number, setIndex: number) {
    const ex = exercisesRef.current[exIndex];
    const s = ex?.sets[setIndex];
    if (!ex || !s) return;
    const doDelete = async () => {
      const res = await deleteSetAction({ sessionExerciseId: ex.sessionExerciseId, setNumber: s.setNumber });
      if (!res.ok) {
        toast.error(res.error ?? "حذف ست ناموفق بود.");
        return;
      }
      sync(
        exercisesRef.current.map((e, ei) =>
          ei !== exIndex ? e : { ...e, sets: e.sets.filter((_, si) => si !== setIndex) },
        ),
      );
    };
    const hasData = s.isCompleted || s.weightKg != null || s.reps != null || s.rir != null;
    if (hasData) {
      setConfirm({
        title: "حذف ست",
        message: "اطلاعات ثبت‌شده این ست پاک می‌شود. مطمئنی؟",
        confirmLabel: "حذف کن",
        onConfirm: doDelete,
      });
    } else {
      void doDelete();
    }
  }

  const totalExercises = exercises.length;
  const current = exercises[currentIndex];

  const completedSetsTotal = useMemo(
    () => exercises.reduce((acc, e) => acc + e.sets.filter((s) => s.isCompleted && !isWarmup(s)).length, 0),
    [exercises],
  );
  // Denominator is the PLANNED working-set target of each exercise (fixed per
  // session snapshot). Using the planned target — not the live set-row count —
  // keeps the bar stable while navigating between steps or after adding an
  // extra set, so it never jumps around.
  const targetSetsTotal = useMemo(
    () => exercises.reduce((acc, e) => acc + Math.max(1, e.targetSets), 0) || 1,
    [exercises],
  );
  const overallPercent = Math.min(100, Math.round((completedSetsTotal / targetSetsTotal) * 100));

  function goNext() {
    if (currentIndex >= totalExercises - 1) {
      setFinishOpen(true);
      return;
    }
    const ex = exercises[currentIndex];
    const done = ex.sets.filter((s) => s.isCompleted && !isWarmup(s)).length >= ex.targetSets;
    if (!done) {
      setConfirm({
        title: "این حرکت کامل نشده",
        message: "هنوز همه ست‌های هدف ثبت نشده‌اند. با این حال به حرکت بعدی برویم؟",
        confirmLabel: "برو بعدی",
        onConfirm: () => setCurrentIndex((i) => i + 1),
      });
      return;
    }
    setCurrentIndex((i) => i + 1);
  }

  async function confirmFinish() {
    setCompleting(true);
    const res = await completeSessionAction(session.id);
    setCompleting(false);
    if (!res.ok) {
      toast.error(res.error ?? "پایان تمرین ناموفق بود.");
      return;
    }
    setFinishOpen(false);
    toast.success("تمرین با موفقیت ثبت شد");
    router.push("/stats");
  }

  const restRemaining = rest ? Math.max(0, Math.ceil((rest.endsAt - now) / 1000)) : 0;
  const restPercent = rest ? Math.max(0, Math.min(100, (restRemaining / rest.total) * 100)) : 0;

  // ---------- finish summary derived values ----------
  const durationSeconds = session.startedAt ? (now - new Date(session.startedAt).getTime()) / 1000 : 0;
  const completedExercises = exercises.filter(
    (e) => e.sets.filter((s) => s.isCompleted && !isWarmup(s)).length >= e.targetSets,
  ).length;
  const volume = exercises.reduce(
    (acc, e) =>
      acc +
      e.sets.reduce(
        (v, s) =>
          s.isCompleted && !isWarmup(s) && s.weightKg != null && s.reps != null ? v + s.weightKg * s.reps : v,
        0,
      ),
    0,
  );

  if (totalExercises === 0) {
    return (
      <div className="min-h-dvh bg-canvas">
        <div className="mx-auto w-full max-w-md px-4 pt-10">
          <div className="card grid place-items-center p-10 text-center">
            <p className="text-base font-bold text-ink">این جلسه حرکتی ندارد</p>
            <p className="mt-1 text-sm text-muted">جلسه بدون حرکت ساخته شده است.</p>
            <button
              type="button"
              onClick={() => setFinishOpen(true)}
              className="mt-5 rounded-2xl bg-brand px-5 py-3 text-sm font-bold text-on-brand"
            >
              پایان جلسه
            </button>
          </div>
        </div>
        {finishOpen ? (
          <FinishSummary
            counts={{ exercises: completedExercises, totalExercises, sets: completedSetsTotal, volume, durationSeconds }}
            completing={completing}
            onClose={() => setFinishOpen(false)}
            onConfirm={confirmFinish}
          />
        ) : null}
      </div>
    );
  }

  const exCompleted = current.sets.filter((s) => s.isCompleted && !isWarmup(s)).length;
  const exTarget = Math.max(current.targetSets, current.sets.filter((s) => !isWarmup(s)).length);
  const repHint =
    current.repMin && current.repMax
      ? `${faNum(current.repMin)}-${faNum(current.repMax)}`
      : current.repMax
        ? `${faNum(current.repMax)}`
        : null;

  return (
    <div className="min-h-dvh bg-canvas pb-32">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/90 backdrop-blur-lg">
        <div className="mx-auto flex h-14 w-full max-w-md items-center justify-between gap-3 px-4">
          <Link
            href="/program"
            className="grid size-9 place-items-center rounded-full border border-line bg-surface text-ink transition hover:bg-surface-2"
            aria-label="بازگشت به برنامه"
          >
            <ChevronRight className="size-4" />
          </Link>
          <div className="min-w-0 text-center">
            <p className="text-sm font-extrabold text-ink">حرکت {faNum(currentIndex + 1)} از {faNum(totalExercises)}</p>
            <p className="truncate text-[11px] text-muted">{session.title}</p>
          </div>
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="grid size-9 place-items-center rounded-full border border-line bg-surface text-ink transition hover:bg-surface-2"
            aria-label="فهرست حرکات"
          >
            <MoreVertical className="size-4" />
          </button>
        </div>
        <div className="mx-auto w-full max-w-md px-4 pb-2" data-tour="workout-progress">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${overallPercent}%` }} />
          </div>
        </div>
      </header>

      <WorkoutTour />

      <main className="mx-auto w-full max-w-md space-y-4 px-4 pt-4">
        {/* Exercise header card */}
        <section className="card overflow-hidden">
          <div className="flex gap-3 p-4">
            <div className="relative size-16 shrink-0 overflow-hidden rounded-2xl bg-surface-2">
              {current.info.gifUrl ?? current.info.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={(current.info.gifUrl ?? current.info.imageUrl) as string}
                  alt={current.name}
                  className="size-full object-cover"
                />
              ) : (
                <div className="grid size-full place-items-center text-muted">
                  <Dumbbell className="size-6" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <h1 className="text-xl font-extrabold leading-tight text-ink">{current.name}</h1>
                <button
                  type="button"
                  onClick={() => setEduOpen(true)}
                  className="flex shrink-0 items-center gap-1 rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-bold text-brand"
                >
                  <BookOpen className="size-3.5" />
                  آموزش
                </button>
              </div>
              <p className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-muted">
                {current.info.primaryMuscles ? <span>{current.info.primaryMuscles}</span> : null}
                <span>· {current.info.category}</span>
                {current.info.equipment ? <span>· {current.info.equipment}</span> : null}
              </p>
            </div>
          </div>
          {current.note ? (
            <div className="flex items-start gap-2 border-t border-line bg-brand-soft/40 px-4 py-2.5 text-[11px] leading-5 text-ink">
              <Info className="mt-0.5 size-3.5 shrink-0 text-brand" />
              <span>{current.note}</span>
            </div>
          ) : null}
        </section>

        {/* Sets */}
        <section className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-ink">ثبت ست‌ها</h2>
            <p className="text-[11px] text-muted">
              هدف {faNum(current.targetSets)} ست{repHint ? ` × ${repHint} تکرار` : ""}
            </p>
          </div>

          <div className="space-y-2.5">
            {current.sets.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-line px-3 py-4 text-center text-xs text-muted">
                هنوز ستی ثبت نشده. ست اول را اضافه کن.
              </p>
            ) : null}

            {current.sets.map((set, setIndex) => (
              <div
                key={set.setNumber}
                className={`rounded-2xl border p-3 transition ${
                  set.isCompleted ? "border-brand/50 bg-brand-soft/50" : "border-line bg-surface"
                }`}
              >
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="tnum text-xs font-bold text-ink">ست {faNum(set.setNumber)}</span>
                    {isWarmup(set) ? (
                      <span className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-muted">
                        گرم‌کردن
                      </span>
                    ) : null}
                    {set.isCompleted ? (
                      <span className="flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold text-on-brand">
                        <Check className="size-3" strokeWidth={3} /> ثبت شد
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => requestDeleteSet(currentIndex, setIndex)}
                      className="grid size-7 place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-ink"
                      aria-label="حذف ست"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleComplete(currentIndex, setIndex)}
                      className={`grid size-7 place-items-center rounded-lg transition ${
                        set.isCompleted ? "bg-brand text-on-brand" : "bg-surface-2 text-muted hover:text-brand"
                      }`}
                      aria-label={set.isCompleted ? "لغو ثبت ست" : "ثبت ست"}
                    >
                      <Check className="size-4" strokeWidth={3} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <Stepper
                    label="وزنه"
                    unit={current.weightUnit === "LB" ? "lb" : "kg"}
                    value={displayWeight(set.weightKg, current.weightUnit)}
                    onType={(v) => {
                      const raw = v.trim() === "" ? null : Number(v);
                      const kg =
                        raw == null || !Number.isFinite(raw) ? null : unitToKg(raw, current.weightUnit);
                      applySet(currentIndex, setIndex, { weightKg: kg }, false);
                    }}
                    onBlur={() => persistSet(currentIndex, setIndex)}
                    onMinus={() => bumpWeight(currentIndex, setIndex, -1)}
                    onPlus={() => bumpWeight(currentIndex, setIndex, 1)}
                  />
                  <Stepper
                    label="تکرار"
                    value={set.reps}
                    onType={(v) => typeField(currentIndex, setIndex, "reps", v)}
                    onBlur={() => persistSet(currentIndex, setIndex)}
                    onMinus={() => bump(currentIndex, setIndex, "reps", -1)}
                    onPlus={() => bump(currentIndex, setIndex, "reps", 1)}
                  />
                  <Stepper
                    label="RIR"
                    value={set.rir}
                    onType={(v) => typeField(currentIndex, setIndex, "rir", v)}
                    onBlur={() => persistSet(currentIndex, setIndex)}
                    onMinus={() => bump(currentIndex, setIndex, "rir", -1)}
                    onPlus={() => bump(currentIndex, setIndex, "rir", 1)}
                  />
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => addSet(currentIndex)}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-line py-2.5 text-xs font-bold text-brand transition hover:bg-brand-soft"
          >
            <Plus className="size-4" />
            افزودن ست
          </button>

          <p className="mt-3 text-center text-[11px] text-muted">
            {faNum(exCompleted)} از {faNum(exTarget)} ست این حرکت ثبت شده
          </p>
        </section>
      </main>

      {/* Rest timer */}
      {restRemaining > 0 ? (
        <div className="fixed inset-x-0 bottom-[5.5rem] z-30 px-4">
          <div className="mx-auto w-full max-w-md overflow-hidden rounded-2xl bg-brand text-on-brand shadow-lg shadow-brand/20">
            <div className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="flex items-center gap-2 text-sm font-bold">
                <Timer className="size-4" /> استراحت
                <span className="tnum text-base">{formatDuration(restRemaining)}</span>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setRest((r) => (r ? { ...r, endsAt: r.endsAt - 15000 } : r))}
                  className="rounded-lg bg-white/20 px-2 py-1 text-[11px] font-bold"
                  aria-label="کاهش ۱۵ ثانیه"
                >
                  −۱۵
                </button>
                <button
                  type="button"
                  onClick={() => setRest((r) => (r ? { ...r, endsAt: r.endsAt + 15000, total: r.total + 15 } : r))}
                  className="rounded-lg bg-white/20 px-2 py-1 text-[11px] font-bold"
                  aria-label="افزایش ۱۵ ثانیه"
                >
                  +۱۵
                </button>
                <button
                  type="button"
                  onClick={toggleFeedback}
                  className="grid size-7 place-items-center rounded-lg bg-white/20"
                  aria-label="صدای پایان استراحت"
                >
                  {feedback ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setRest(null)}
                  className="grid size-7 place-items-center rounded-lg bg-white/20"
                  aria-label="رد کردن استراحت"
                >
                  <SkipForward className="size-3.5" />
                </button>
              </div>
            </div>
            <div className="h-1 w-full bg-white/25">
              <div className="h-full bg-white transition-all" style={{ width: `${restPercent}%` }} />
            </div>
          </div>
        </div>
      ) : null}

      {/* Bottom navigation */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas/95 px-4 py-3 pb-safe backdrop-blur-lg">
        <div className="mx-auto flex w-full max-w-md gap-2">
          <button
            type="button"
            onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
            disabled={currentIndex === 0}
            className="flex flex-1 items-center justify-center gap-1 rounded-2xl border border-line bg-surface px-4 py-3 text-sm font-bold text-ink transition hover:bg-surface-2 disabled:opacity-40"
          >
            <ChevronRight className="size-4" />
            حرکت قبلی
          </button>
          <button
            type="button"
            onClick={goNext}
            className="flex flex-1 items-center justify-center gap-1 rounded-2xl bg-brand px-4 py-3 text-sm font-bold text-on-brand transition hover:opacity-90"
          >
            {currentIndex >= totalExercises - 1 ? (
              <>
                <CircleCheck className="size-4" />
                پایان تمرین
              </>
            ) : (
              <>
                حرکت بعدی
                <ChevronLeft className="size-4" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* Education modal */}
      {eduOpen ? <EducationModal ex={current.info} onClose={() => setEduOpen(false)} /> : null}

      {/* Jump list + add exercise */}
      {menuOpen ? (
        <Sheet onClose={() => setMenuOpen(false)}>
          <div className="max-h-[85dvh] overflow-y-auto pb-5">
          <div className="flex items-center justify-between px-5 pt-4">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
              <ListChecks className="size-4 text-brand" /> حرکات این جلسه
            </h2>
            <button type="button" onClick={() => setMenuOpen(false)} className="text-muted" aria-label="بستن">
              <X className="size-5" />
            </button>
          </div>

          {/* Add exercise to this day */}
          <div className="mt-3 px-5">
            <label htmlFor="add-exercise-search" className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-ink">
              <Plus className="size-3.5 text-brand" /> افزودن حرکت جدید
            </label>
            <div className="relative">
              <input
                id="add-exercise-search"
                type="text"
                value={addQuery}
                onChange={(e) => onAddQueryChange(e.target.value)}
                placeholder="نام حرکت را جستجو کن…"
                className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink outline-none focus:border-brand"
              />
              {addLoading ? (
                <span className="absolute end-3 top-1/2 -translate-y-1/2 text-muted">
                  <Loader2 className="size-4 animate-spin" />
                </span>
              ) : null}
            </div>
            {addQuery.trim().length >= 2 ? (
              <div className="mt-2 space-y-1.5">
                {addResults.length === 0 && !addLoading ? (
                  <p className="rounded-xl border border-dashed border-line px-3 py-2.5 text-center text-[11px] text-muted">
                    حرکتی پیدا نشد.
                  </p>
                ) : null}
                {addResults.map((item) => {
                  const pending = addPendingId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void addExerciseFromLibrary(item.id)}
                      disabled={pending || addPendingId != null}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-right transition hover:border-brand/50 hover:bg-brand-soft/40 disabled:opacity-60"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-ink">{item.name}</span>
                        <span className="block truncate text-[11px] text-muted">
                          {[item.primary, item.equipment].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                        {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-4" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          <div className="mt-4 space-y-1.5 px-5">
            {exercises.map((ex, i) => {
              const doneCount = ex.sets.filter((s) => s.isCompleted).length;
              const done = doneCount >= ex.targetSets;
              return (
                <button
                  key={ex.sessionExerciseId}
                  type="button"
                  onClick={() => {
                    setCurrentIndex(i);
                    setMenuOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-right transition ${
                    i === currentIndex ? "border-brand bg-brand-soft" : "border-line bg-surface hover:bg-surface-2"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="tnum grid size-6 shrink-0 place-items-center rounded-full bg-surface-2 text-[11px] font-bold text-muted">
                      {faNum(i + 1)}
                    </span>
                    <span className="truncate text-sm font-semibold text-ink">{ex.name}</span>
                  </span>
                  {done ? (
                    <Check className="size-4 shrink-0 text-brand" strokeWidth={3} />
                  ) : (
                    <span className="tnum shrink-0 text-[11px] text-muted">
                      {faNum(doneCount)}/{faNum(ex.targetSets)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          </div>
        </Sheet>
      ) : null}

      {/* Finish summary */}
      {finishOpen ? (
        <FinishSummary
          counts={{
            exercises: completedExercises,
            totalExercises,
            sets: completedSetsTotal,
            volume,
            durationSeconds,
          }}
          completing={completing}
          onClose={() => setFinishOpen(false)}
          onConfirm={confirmFinish}
        />
      ) : null}

      {/* Confirm dialog */}
      {confirm ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 px-6">
          <div className="w-full max-w-sm rounded-3xl bg-surface p-5 shadow-xl">
            <h3 className="text-base font-extrabold text-ink">{confirm.title}</h3>
            {confirm.message ? <p className="mt-1.5 text-sm leading-6 text-muted">{confirm.message}</p> : null}
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirm(null)}
                className="flex-1 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm font-bold text-ink"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = confirm.onConfirm;
                  setConfirm(null);
                  action();
                }}
                className="flex-1 rounded-xl bg-brand px-3 py-2.5 text-sm font-bold text-on-brand"
              >
                {confirm.confirmLabel ?? "تأیید"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Stepper({
  label,
  unit,
  value,
  onType,
  onBlur,
  onMinus,
  onPlus,
}: {
  label: string;
  unit?: string;
  value: number | null;
  onType: (raw: string) => void;
  onBlur: () => void;
  onMinus: () => void;
  onPlus: () => void;
}) {
  return (
    <div>
      <p className="mb-1 text-center text-[10px] font-semibold text-muted">
        {label}
        {unit ? <span className="text-[9px]"> ({unit})</span> : null}
      </p>
      <div className="flex items-stretch overflow-hidden rounded-xl border border-line bg-surface-2">
        <button
          type="button"
          onClick={onMinus}
          className="grid w-7 shrink-0 place-items-center text-muted transition hover:text-ink"
          aria-label={`کاهش ${label}`}
        >
          <Minus className="size-3.5" />
        </button>
        <input
          type="number"
          inputMode={label === "وزنه" ? "decimal" : "numeric"}
          dir="ltr"
          value={value ?? ""}
          onChange={(e) => onType(e.target.value)}
          onBlur={onBlur}
          placeholder="—"
          className="tnum min-w-0 flex-1 bg-transparent py-2 text-center text-sm font-bold text-ink outline-none"
        />
        <button
          type="button"
          onClick={onPlus}
          className="grid w-7 shrink-0 place-items-center text-muted transition hover:text-ink"
          aria-label={`افزایش ${label}`}
        >
          <Plus className="size-3.5" />
        </button>
      </div>
    </div>
  );
}

function Sheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-t-3xl bg-surface shadow-xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto my-2 h-1 w-10 rounded-full bg-line sm:hidden" />
        {children}
      </div>
    </div>
  );
}

function EducationModal({ ex, onClose }: { ex: ExerciseInfo; onClose: () => void }) {
  const media = ex.gifUrl ?? ex.imageUrl;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-surface shadow-xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <BookOpen className="size-4 text-brand" /> آموزش حرکت
          </h2>
          <button type="button" onClick={onClose} className="text-muted" aria-label="بستن">
            <X className="size-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="aspect-video w-full bg-surface-2">
            {media ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={media} alt={ex.name} className="size-full object-contain" />
            ) : (
              <div className="grid size-full place-items-center gap-1 text-muted">
                <Dumbbell className="size-8" />
                <span className="text-xs">تصویری موجود نیست</span>
              </div>
            )}
          </div>

          <div className="p-4">
            {ex.nameFa ? <h3 className="text-xl font-extrabold text-ink">{ex.nameFa}</h3> : null}

            <div className="mt-2 flex flex-wrap gap-1.5">
              <Chip>{ex.category}</Chip>
              {ex.difficulty ? <Chip>{ex.difficulty}</Chip> : null}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <InfoTile label="عضله اصلی" value={ex.primaryMuscles || "—"} />
              <InfoTile label="عضلات ثانویه" value={ex.secondaryMuscles || "—"} />
              <InfoTile label="تجهیزات" value={ex.equipment || "—"} />
            </div>

            {ex.steps.length ? (
              <div className="mt-4">
                <h4 className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
                  <Clock className="size-3.5 text-brand" /> مراحل اجرا
                </h4>
                <ol className="mt-2 space-y-2" dir="rtl">
                  {ex.steps.map((step, i) => (
                    <li key={i} className="flex gap-2.5 text-sm leading-6 text-ink">
                      <span className="tnum grid size-5 shrink-0 place-items-center rounded-full bg-brand-soft text-[10px] font-bold text-brand">
                        {i + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ) : ex.instructionText ? (
              <div className="mt-4">
                <h4 className="text-sm font-extrabold text-ink">توضیحات</h4>
                <p className="mt-2 text-sm leading-7 text-ink">
                  {ex.instructionText}
                </p>
              </div>
            ) : (
              <p className="mt-4 rounded-xl bg-surface-2 px-3 py-3 text-xs text-muted">
                دستورالعمل این حرکت در بانک ثبت نشده است.
              </p>
            )}

            {(ex.steps.length || ex.instructionText) ? (
              <p className="mt-3 text-[11px] leading-5 text-muted">
                راهنمای اجرای حرکت بر اساس ویژگی‌های حرکت تهیه شده است.
              </p>
            ) : null}
          </div>
        </div>

        <div className="border-t border-line p-3">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-2xl bg-brand py-3 text-sm font-bold text-on-brand transition hover:opacity-90"
          >
            متوجه شدم
          </button>
        </div>
      </div>
    </div>
  );
}

function Chip({ children }: { children: ReactNode }) {
  return <span className="rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-bold text-brand">{children}</span>;
}

function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface-2 px-3 py-2">
      <p className="text-[10px] text-muted">{label}</p>
      <p className="mt-0.5 text-xs font-semibold text-ink">{value}</p>
    </div>
  );
}

function FinishSummary({
  counts,
  completing,
  onClose,
  onConfirm,
}: {
  counts: { exercises: number; totalExercises: number; sets: number; volume: number; durationSeconds: number };
  completing: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div
        className="w-full max-w-md overflow-hidden rounded-t-3xl bg-surface shadow-xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-brand px-5 pb-6 pt-5 text-on-brand">
          <div className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-white/15">
            <CircleCheck className="size-6" />
          </div>
          <h2 className="text-center text-xl font-extrabold">خلاصه تمرین</h2>
          <p className="mt-1 text-center text-xs text-white/80">آماده‌ای تمرین را ثبت کنی؟</p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 p-4">
          <SummaryTile label="مدت زمان" value={formatDuration(counts.durationSeconds)} />
          <SummaryTile label="حرکات کامل" value={`${faNum(counts.exercises)} از ${faNum(counts.totalExercises)}`} />
          <SummaryTile label="ست‌های انجام‌شده" value={faNum(counts.sets)} />
          <SummaryTile label="حجم تمرین" value={`${faNum(Math.round(counts.volume))} kg`} />
        </div>

        <div className="flex gap-2 border-t border-line p-4">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-2xl border border-line bg-surface py-3 text-sm font-bold text-ink"
          >
            بازگشت
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={completing}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-brand py-3 text-sm font-bold text-on-brand transition hover:opacity-90 disabled:opacity-60"
          >
            {completing ? <Loader2 className="size-4 animate-spin" /> : <CircleCheck className="size-4" />}
            ثبت و پایان
          </button>
        </div>
      </div>
    </div>
  );
}

function SummaryTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface-2 px-3 py-3 text-center">
      <p className="tnum text-lg font-extrabold text-ink">{value}</p>
      <p className="mt-0.5 text-[11px] text-muted">{label}</p>
    </div>
  );
}
