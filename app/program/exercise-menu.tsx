"use client";

import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  BookOpen,
  Check,
  ChevronLeft,
  Clock,
  Dumbbell,
  Flame,
  History,
  Info,
  Loader2,
  Minus,
  MoreVertical,
  Pencil,
  Plus,
  Scale,
  Search,
  StickyNote,
  Timer,
  Trash2,
  X,
} from "lucide-react";
import { faNum, toEnglishDigits } from "@/lib/format";
import {
  addExerciseToDayAction,
  getExerciseHistoryAction,
  removeProgramExerciseAction,
  saveExerciseSettingAction,
  searchExercisesAction,
  updateProgramExerciseAction,
  type ExerciseSearchItem,
  type HistoryEntry,
} from "./actions";

export type ExerciseGuideInfo = {
  nameFa: string | null;
  name: string;
  gifUrl: string | null;
  imageUrl: string | null;
  primaryMuscles: string;
  secondaryMuscles: string;
  equipment: string;
  category: string;
  difficulty: string | null;
  instructionText: string | null;
  steps: string[];
};

type Setting = {
  restSeconds: number | null;
  weightUnit: "KG" | "LB";
  note: string | null;
  warmupSets: number;
};

type Panel = "menu" | "warmup" | "note" | "history" | "rest" | "unit" | "edit";

type ExerciseTargets = {
  sets: number;
  repMin: number | null;
  repMax: number | null;
  holdSeconds: number | null;
  restSeconds: number;
};

const REST_PRESETS = [60, 90, 120, 150, 180, 240];

function readNumber(raw: string): number | null {
  const cleaned = toEnglishDigits(raw).replace(/[^0-9.-]/g, "").trim();
  if (!cleaned) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/**
 * The three-dot per-exercise settings menu shown on the program page. All
 * changes persist to the database and only affect this exercise in this
 * program (see saveExerciseSettingAction which keys on programExerciseId).
 */
export function ExerciseMenu({
  programExerciseId,
  exerciseId,
  name,
  info,
  setting: initialSetting,
  defaultRestSeconds,
  editable = false,
  deletable = editable,
  targets,
}: {
  programExerciseId: string;
  exerciseId: string;
  name: string;
  info: ExerciseGuideInfo;
  setting: Setting;
  defaultRestSeconds: number;
  editable?: boolean;
  deletable?: boolean;
  targets: ExerciseTargets;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<Panel>("menu");
  const [setting, setSetting] = useState<Setting>(initialSetting);
  const [pending, setPending] = useState(false);

  const [noteDraft, setNoteDraft] = useState(initialSetting.note ?? "");
  const [restDraft, setRestDraft] = useState<number | null>(initialSetting.restSeconds);
  const [restInput, setRestInput] = useState("");

  const [setsDraft, setSetsDraft] = useState(String(targets.sets));
  const [repMinDraft, setRepMinDraft] = useState(targets.repMin != null ? String(targets.repMin) : "");
  const [repMaxDraft, setRepMaxDraft] = useState(targets.repMax != null ? String(targets.repMax) : "");
  const [holdDraft, setHoldDraft] = useState(targets.holdSeconds != null ? String(targets.holdSeconds) : "");
  const [editRestDraft, setEditRestDraft] = useState(String(targets.restSeconds));

  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const [best, setBest] = useState<HistoryEntry | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const openMenu = () => {
    setPanel("menu");
    setOpen(true);
  };

  const save = useCallback(
    async (patch: Partial<Setting>, message = "ذخیره شد") => {
      const next: Setting = { ...setting, ...patch };
      setSetting(next);
      setPending(true);
      const res = await saveExerciseSettingAction({
        programExerciseId,
        restSeconds: next.restSeconds,
        weightUnit: next.weightUnit,
        note: next.note,
        warmupSets: next.warmupSets,
      });
      setPending(false);
      if (!res.ok) {
        toast.error(res.error ?? "ذخیره تنظیمات ناموفق بود.");
        return false;
      }
      toast.success(message);
      router.refresh();
      return true;
    },
    [programExerciseId, router, setting],
  );

  const saveTargets = useCallback(async () => {
    setPending(true);
    const res = await updateProgramExerciseAction({
      programExerciseId,
      sets: readNumber(setsDraft) ?? targets.sets,
      repMin: repMinDraft ? readNumber(repMinDraft) : null,
      repMax: repMaxDraft ? readNumber(repMaxDraft) : null,
      holdSeconds: holdDraft ? readNumber(holdDraft) : null,
      restSeconds: readNumber(editRestDraft) ?? targets.restSeconds,
    });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error ?? "ذخیرهٔ حرکت ناموفق بود.");
      return;
    }
    toast.success("حرکت ذخیره شد");
    setPanel("menu");
    router.refresh();
  }, [editRestDraft, holdDraft, programExerciseId, repMaxDraft, repMinDraft, router, setsDraft, targets.restSeconds, targets.sets]);

  const removeExercise = useCallback(async () => {
    if (!window.confirm("این حرکت از برنامه حذف شود؟ سوابق تمرین قبلی شما حفظ می‌شود.")) {
      return;
    }
    setPending(true);
    const res = await removeProgramExerciseAction(programExerciseId);
    setPending(false);
    if (!res.ok) {
      toast.error(res.error ?? "حذف حرکت ناموفق بود.");
      return;
    }
    toast.success("حرکت حذف شد");
    setOpen(false);
    router.refresh();
  }, [programExerciseId, router]);

  useEffect(() => {
    if (panel !== "history" || history !== null) return;
    let active = true;
    const run = async () => {
      setHistoryLoading(true);
      const res = await getExerciseHistoryAction(exerciseId);
      if (!active) return;
      if (res.ok) {
        setHistory(
          res.history.map((h) => ({
            ...h,
            sessionTitle: h.sessionTitle,
          })),
        );
        setBest(res.best);
      } else {
        setHistory([]);
      }
      setHistoryLoading(false);
    };
    void run();
    return () => {
      active = false;
    };
  }, [panel, history, exerciseId]);

  const unitLabel = setting.weightUnit === "LB" ? "پوند" : "کیلوگرم";

  return (
    <>
      <button
        type="button"
        onClick={openMenu}
        aria-label={`تنظیمات ${name}`}
        className="grid size-8 shrink-0 place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-ink"
      >
        <MoreVertical className="size-4" />
      </button>

      {open ? (
        <Sheet onClose={() => setOpen(false)}>
          <div className="flex items-center justify-between px-5 pt-4">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
              {panel === "menu" ? (
                <>
                  <Dumbbell className="size-4 text-brand" /> تنظیمات حرکت
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setPanel("menu")}
                  className="flex items-center gap-1 text-sm font-bold text-brand"
                >
                  <ChevronLeft className="size-4" /> بازگشت
                </button>
              )}
            </h2>
            <button type="button" onClick={() => setOpen(false)} className="text-muted" aria-label="بستن">
              <X className="size-5" />
            </button>
          </div>

          {panel === "menu" ? (
            <div className="px-4 pb-5 pt-3">
              <p className="mb-3 truncate px-1 text-xs text-muted">{name}</p>
              <div className="space-y-1.5">
                <MenuItem
                  icon={<Flame className="size-4" />}
                  title="افزودن ست گرم‌کردن"
                  hint={setting.warmupSets > 0 ? `${faNum(setting.warmupSets)} ست` : "ست در حجم و رکوردها لحاظ نمی‌شود"}
                  onClick={() => setPanel("warmup")}
                />
                <MenuItem
                  icon={<StickyNote className="size-4" />}
                  title="یادداشت"
                  hint={setting.note ? "ثبت شده" : "برای این حرکت"}
                  onClick={() => {
                    setNoteDraft(setting.note ?? "");
                    setPanel("note");
                  }}
                />
                <MenuItem
                  icon={<History className="size-4" />}
                  title="سابقه و رکوردها"
                  hint="وزنه‌ها و رکوردهای قبلی"
                  onClick={() => setPanel("history")}
                />
                <MenuItem
                  icon={<BookOpen className="size-4" />}
                  title="نحوه اجرا"
                  hint="آموزش و مراحل اجرا"
                  onClick={() => {
                    setOpen(false);
                    setGuideOpen(true);
                  }}
                />
                <MenuItem
                  icon={<Timer className="size-4" />}
                  title="زمان استراحت"
                  hint={`${faNum(setting.restSeconds ?? defaultRestSeconds)} ثانیه`}
                  onClick={() => {
                    setRestDraft(setting.restSeconds);
                    setRestInput("");
                    setPanel("rest");
                  }}
                />
                <MenuItem
                  icon={<Scale className="size-4" />}
                  title="تغییر واحد وزنه"
                  hint={unitLabel}
                  onClick={() => setPanel("unit")}
                />
                {editable ? (
                  <MenuItem
                    icon={<Pencil className="size-4" />}
                    title="ویرایش ست و تکرار"
                    hint={`${faNum(targets.sets)} ست · ${targets.repMin != null && targets.repMax != null ? `${faNum(targets.repMin)}-${faNum(targets.repMax)}` : targets.holdSeconds ? `${faNum(targets.holdSeconds)} ثانیه` : "—"}`}
                    onClick={() => {
                      setSetsDraft(String(targets.sets));
                      setRepMinDraft(targets.repMin != null ? String(targets.repMin) : "");
                      setRepMaxDraft(targets.repMax != null ? String(targets.repMax) : "");
                      setHoldDraft(targets.holdSeconds != null ? String(targets.holdSeconds) : "");
                      setEditRestDraft(String(targets.restSeconds));
                      setPanel("edit");
                    }}
                  />
                ) : null}
                {deletable ? (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => void removeExercise()}
                    className="flex w-full items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-3 text-right transition hover:bg-rose-100 disabled:opacity-60 dark:border-rose-500/30 dark:bg-rose-950/30 dark:hover:bg-rose-950/50"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-300">
                      <Trash2 className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-rose-700 dark:text-rose-300">حذف حرکت</span>
                      <span className="mt-0.5 block text-[11px] text-rose-600/80 dark:text-rose-300/80">
                        فقط از برنامه حذف می‌شود؛ سوابق حفظ می‌شود.
                      </span>
                    </span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {panel === "warmup" ? (
            <div className="px-5 pb-6 pt-4">
              <p className="text-sm leading-6 text-muted">
                ست‌های گرم‌کردن برای این حرکت ثبت می‌شوند اما در حجم تمرین، رکوردها و محاسبات برنامه لحاظ
                نمی‌شوند.
              </p>
              <div className="mt-4 flex items-center justify-center gap-4">
                <button
                  type="button"
                  disabled={pending || setting.warmupSets <= 0}
                  onClick={() => void save({ warmupSets: Math.max(0, setting.warmupSets - 1) })}
                  className="grid size-11 place-items-center rounded-2xl border border-line bg-surface text-ink transition hover:bg-surface-2 disabled:opacity-40"
                  aria-label="کاهش ست گرم‌کردن"
                >
                  <Minus className="size-5" />
                </button>
                <span className="tnum w-16 text-center text-3xl font-extrabold text-ink">
                  {faNum(setting.warmupSets)}
                </span>
                <button
                  type="button"
                  disabled={pending || setting.warmupSets >= 10}
                  onClick={() => void save({ warmupSets: Math.min(10, setting.warmupSets + 1) })}
                  className="grid size-11 place-items-center rounded-2xl bg-brand text-on-brand transition hover:opacity-90 disabled:opacity-40"
                  aria-label="افزودن ست گرم‌کردن"
                >
                  <Plus className="size-5" />
                </button>
              </div>
              <p className="mt-3 text-center text-xs text-muted">تعداد ست‌های گرم‌کردن این حرکت</p>
            </div>
          ) : null}

          {panel === "note" ? (
            <div className="px-5 pb-6 pt-4">
              <label htmlFor="ex-note" className="mb-1.5 block text-sm font-bold text-ink">
                یادداشت اختصاصی این حرکت
              </label>
              <textarea
                id="ex-note"
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                rows={5}
                maxLength={2000}
                placeholder="مثلاً: فرم اجرا، دمبل یا دستگاه موردعلاقه، نکته‌ای برای دفعه بعد…"
                className="w-full resize-none rounded-2xl border border-line bg-surface-2 px-4 py-3 text-sm leading-6 text-ink outline-none focus:border-brand"
              />
              <button
                type="button"
                disabled={pending}
                onClick={() => void save({ note: noteDraft.trim() || null }, "یادداشت ذخیره شد")}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-brand py-3 text-sm font-bold text-on-brand transition hover:opacity-90 disabled:opacity-60"
              >
                {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                ذخیره یادداشت
              </button>
            </div>
          ) : null}

          {panel === "history" ? (
            <div className="max-h-[70vh] overflow-y-auto px-5 pb-6 pt-4">
              {historyLoading ? (
                <div className="grid place-items-center py-10 text-muted">
                  <Loader2 className="size-6 animate-spin" />
                </div>
              ) : !history || history.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
                  هنوز سابقه‌ای برای این حرکت ثبت نشده است.
                </p>
              ) : (
                <>
                  {best ? (
                    <div className="mb-4 flex items-center gap-3 rounded-2xl bg-brand-soft px-4 py-3 text-brand">
                      <History className="size-5 shrink-0" />
                      <div>
                        <p className="text-[11px] font-semibold">رکورد شخصی</p>
                        <p className="tnum text-sm font-extrabold">{formatEntry(best)}</p>
                      </div>
                    </div>
                  ) : null}
                  <div className="space-y-1.5">
                    {history.map((h, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="tnum text-sm font-bold text-ink">{formatEntry(h)}</p>
                          <p className="truncate text-[11px] text-muted">{h.sessionTitle}</p>
                        </div>
                        <span className="shrink-0 text-[11px] text-muted">{formatDate(h.date)}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : null}

          {panel === "rest" ? (
            <div className="px-5 pb-6 pt-4">
              <p className="text-sm leading-6 text-muted">
                زمان استراحت اختصاصی این حرکت. هنگام ثبت هر ست در تمرین از این مقدار استفاده می‌شود.
              </p>
              <div className="mt-4 grid grid-cols-3 gap-2">
                {REST_PRESETS.map((preset) => {
                  const active = restDraft === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRestDraft(preset)}
                      className={`rounded-2xl border px-2 py-2.5 text-sm font-bold transition ${
                        active
                          ? "border-brand bg-brand text-on-brand"
                          : "border-line bg-surface text-ink hover:bg-surface-2"
                      }`}
                    >
                      {faNum(preset)} ثانیه
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 flex items-center gap-2">
                <input
                  type="number"
                  inputMode="numeric"
                  value={restInput}
                  onChange={(e) => {
                    setRestInput(e.target.value);
                    const n = Number(e.target.value);
                    setRestDraft(Number.isFinite(n) && n > 0 ? Math.min(1800, Math.round(n)) : null);
                  }}
                  placeholder="مقدار دلخواه (ثانیه)"
                  dir="ltr"
                  className="tnum min-w-0 flex-1 rounded-2xl border border-line bg-surface-2 px-4 py-2.5 text-sm text-ink outline-none focus:border-brand"
                />
                <button
                  type="button"
                  onClick={() => setRestDraft(null)}
                  className="rounded-2xl border border-line bg-surface px-4 py-2.5 text-sm font-bold text-ink transition hover:bg-surface-2"
                >
                  پیش‌فرض
                </button>
              </div>

              <button
                type="button"
                disabled={pending}
                onClick={async () => {
                  const ok = await save({ restSeconds: restDraft }, "زمان استراحت ذخیره شد");
                  if (ok) setPanel("menu");
                }}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-brand py-3 text-sm font-bold text-on-brand transition hover:opacity-90 disabled:opacity-60"
              >
                {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                ذخیره زمان استراحت
              </button>
            </div>
          ) : null}

          {panel === "edit" ? (
            <div className="max-h-[70vh] overflow-y-auto px-5 pb-6 pt-4">
              <p className="text-sm leading-6 text-muted">
                ست، تکرار و استراحت این حرکت را برای برنامهٔ شخصی خودت تنظیم کن.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-ink">تعداد ست</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={20}
                    value={setsDraft}
                    onChange={(e) => setSetsDraft(e.target.value)}
                    className="tnum w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-ink">استراحت (ثانیه)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={1800}
                    value={editRestDraft}
                    onChange={(e) => setEditRestDraft(e.target.value)}
                    className="tnum w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-ink">حداقل تکرار</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={200}
                    value={repMinDraft}
                    onChange={(e) => setRepMinDraft(e.target.value)}
                    placeholder="۸"
                    className="tnum w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-ink">حداکثر تکرار</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={200}
                    value={repMaxDraft}
                    onChange={(e) => setRepMaxDraft(e.target.value)}
                    placeholder="۱۲"
                    className="tnum w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-xs font-bold text-ink">نگه‌داشتن (ثانیه) — اختیاری</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={600}
                    value={holdDraft}
                    onChange={(e) => setHoldDraft(e.target.value)}
                    placeholder="برای حرکات ایزومتریک مثل پلانک"
                    className="tnum w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
              </div>
              <button
                type="button"
                disabled={pending}
                onClick={() => void saveTargets()}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-brand py-3 text-sm font-bold text-on-brand transition hover:opacity-90 disabled:opacity-60"
              >
                {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                ذخیرهٔ حرکت
              </button>
            </div>
          ) : null}

          {panel === "unit" ? (
            <div className="px-5 pb-6 pt-4">
              <p className="text-sm leading-6 text-muted">
                واحد وزنه فقط برای همین حرکت تغییر می‌کند و سایر حرکات دست‌نخورده می‌مانند.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                {(["KG", "LB"] as const).map((u) => {
                  const active = setting.weightUnit === u;
                  return (
                    <button
                      key={u}
                      type="button"
                      disabled={pending}
                      onClick={async () => {
                        const ok = await save({ weightUnit: u }, "واحد وزنه تغییر کرد");
                        if (ok) setPanel("menu");
                      }}
                      className={`rounded-2xl border px-3 py-3 text-sm font-bold transition disabled:opacity-60 ${
                        active
                          ? "border-brand bg-brand text-on-brand"
                          : "border-line bg-surface text-ink hover:bg-surface-2"
                      }`}
                    >
                      {u === "KG" ? "کیلوگرم (kg)" : "پوند (lb)"}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </Sheet>
      ) : null}

      {guideOpen ? <GuideModal info={info} onClose={() => setGuideOpen(false)} /> : null}
    </>
  );
}

function formatEntry(h: HistoryEntry): string {
  const parts: string[] = [];
  if (h.weightKg != null) parts.push(`${faNum(h.weightKg)} کیلوگرم`);
  if (h.reps != null) parts.push(`${faNum(h.reps)} تکرار`);
  if (h.rir != null) parts.push(`RIR ${faNum(h.rir)}`);
  return parts.length ? parts.join(" × ") : "—";
}

function formatDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("fa-IR", { year: "2-digit", month: "2-digit", day: "2-digit" }).format(d);
}

function MenuItem({
  icon,
  title,
  hint,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-3 text-right transition hover:bg-surface-2"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-ink">{title}</span>
        {hint ? <span className="mt-0.5 block truncate text-[11px] text-muted">{hint}</span> : null}
      </span>
      <ChevronLeft className="size-4 shrink-0 text-muted" />
    </button>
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

function GuideModal({ info, onClose }: { info: ExerciseGuideInfo; onClose: () => void }) {
  const media = info.gifUrl ?? info.imageUrl;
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
              <img src={media} alt={info.nameFa ?? info.name} className="size-full object-contain" />
            ) : (
              <div className="grid size-full place-items-center gap-1 text-muted">
                <Dumbbell className="size-8" />
                <span className="text-xs">تصویری موجود نیست</span>
              </div>
            )}
          </div>

          <div className="p-4">
            {info.nameFa ? <h3 className="text-xl font-extrabold text-ink">{info.nameFa}</h3> : null}
            <p className="mt-0.5 text-sm text-muted">{info.name}</p>

            <div className="mt-2 flex flex-wrap gap-1.5">
              <Chip>{info.category}</Chip>
              {info.difficulty ? <Chip>{info.difficulty}</Chip> : null}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <InfoTile label="عضله اصلی" value={info.primaryMuscles || "—"} />
              <InfoTile label="عضلات ثانویه" value={info.secondaryMuscles || "—"} />
              <InfoTile label="تجهیزات" value={info.equipment || "—"} />
            </div>

            {info.steps.length ? (
              <div className="mt-4">
                <h4 className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
                  <Clock className="size-3.5 text-brand" /> مراحل اجرا
                </h4>
                <ol className="mt-2 space-y-2" dir="rtl">
                  {info.steps.map((step, i) => (
                    <li key={i} className="flex gap-2.5 text-sm leading-6 text-ink">
                      <span className="tnum grid size-5 shrink-0 place-items-center rounded-full bg-brand-soft text-[10px] font-bold text-brand">
                        {i + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ) : info.instructionText ? (
              <div className="mt-4">
                <h4 className="text-sm font-extrabold text-ink">توضیحات</h4>
                <p className="mt-2 text-sm leading-7 text-ink">{info.instructionText}</p>
              </div>
            ) : (
              <p className="mt-4 flex items-start gap-2 rounded-xl bg-surface-2 px-3 py-3 text-xs text-muted">
                <Info className="mt-0.5 size-3.5 shrink-0" />
                دستورالعمل این حرکت در بانک ثبت نشده است.
              </p>
            )}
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

/** Top-of-page menu to add a new exercise to one of the program's days. */
export function AddExerciseMenu({
  days,
  defaultDayId,
  variant = "icon",
  label,
}: {
  days: { id: string; label: string }[];
  defaultDayId?: string;
  variant?: "icon" | "block";
  label?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [dayId, setDayId] = useState(defaultDayId ?? days[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ExerciseSearchItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const t = setTimeout(() => {
      setLoading(true);
      void (async () => {
        const items = await searchExercisesAction(query);
        if (!active) return;
        setResults(items);
        setLoading(false);
      })();
    }, 250);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [open, query]);

  const add = async (exerciseId: string) => {
    setPendingId(exerciseId);
    const res = await addExerciseToDayAction(dayId, exerciseId);
    setPendingId(null);
    if (!res.ok) {
      toast.error(res.error ?? "افزودن حرکت ناموفق بود.");
      return;
    }
    toast.success("حرکت اضافه شد");
    router.refresh();
    setOpen(false);
  };

  if (days.length === 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="افزودن حرکت جدید"
        className={
          variant === "block"
            ? "inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-[11px] font-bold text-on-brand transition hover:opacity-90"
            : "grid size-9 place-items-center rounded-xl bg-white/15 text-on-brand transition hover:bg-white/25"
        }
      >
        <Plus className={variant === "block" ? "size-3.5" : "size-5"} />
        {variant === "block" ? label ?? "افزودن حرکت" : null}
      </button>

      {open ? (
        <Sheet onClose={() => setOpen(false)}>
          <div className="flex items-center justify-between px-5 pt-4">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
              <Plus className="size-4 text-brand" /> افزودن حرکت جدید
            </h2>
            <button type="button" onClick={() => setOpen(false)} className="text-muted" aria-label="بستن">
              <X className="size-5" />
            </button>
          </div>

          <div className="px-5 pb-6 pt-3">
            <label className="mb-1 block text-xs font-semibold text-muted">روز تمرین</label>
            <select
              value={dayId}
              onChange={(e) => setDayId(e.target.value)}
              className="w-full rounded-2xl border border-line bg-surface-2 px-4 py-2.5 text-sm text-ink outline-none focus:border-brand"
            >
              {days.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>

            <div className="mt-3 flex items-center gap-2 rounded-2xl border border-line bg-surface-2 px-3">
              <Search className="size-4 shrink-0 text-muted" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="جستجوی حرکت…"
                className="min-w-0 flex-1 bg-transparent py-2.5 text-sm text-ink outline-none"
              />
            </div>

            <div className="mt-3 max-h-[45vh] space-y-1.5 overflow-y-auto">
              {loading && (!results || results.length === 0) ? (
                <div className="grid place-items-center py-8 text-muted">
                  <Loader2 className="size-5 animate-spin" />
                </div>
              ) : !results || results.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
                  حرکتی یافت نشد.
                </p>
              ) : (
                results.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={pendingId === item.id}
                    onClick={() => void add(item.id)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2.5 text-right transition hover:bg-surface-2 disabled:opacity-60"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-ink">{item.name}</span>
                      <span className="mt-0.5 block truncate text-[11px] text-muted">
                        {[item.primary, item.equipment].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {pendingId === item.id ? (
                      <Loader2 className="size-4 shrink-0 animate-spin text-brand" />
                    ) : (
                      <Plus className="size-4 shrink-0 text-brand" />
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        </Sheet>
      ) : null}
    </>
  );
}
