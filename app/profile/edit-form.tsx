"use client";

import { useState, useTransition } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import type {
  ActivityLevel,
  EquipmentType,
  ExperienceLevel,
  FitnessGoal,
  Gender,
  MuscleGroup,
  PainArea,
  SplitType,
  TrainingLocation,
  TrainingType,
} from "@prisma/client";
import type { OnboardingAnswers } from "@/lib/onboarding";
import type { AiQuotaStatus } from "@/lib/ai-program";
import { QuotaPanel, GenerationProgressOverlay } from "@/components/generation-ui";
import { CapacityPackCard } from "@/components/capacity-pack-card";
import { planSignature } from "@/lib/plan-signature";
import { updateFullProfile, regenerateProgramNow } from "./actions";

type Opt<T extends string> = { value: T; label: string };

const TRAINING_TYPES: Opt<TrainingType>[] = [
  { value: "BODYBUILDING", label: "بدنسازی" },
  { value: "CALISTHENICS", label: "کلستنیکس" },
  { value: "HYBRID", label: "ترکیبی" },
];
const GOALS: Opt<FitnessGoal>[] = [
  { value: "MUSCLE_GAIN", label: "عضله‌سازی" },
  { value: "FAT_LOSS", label: "چربی‌سوزی" },
  { value: "STRENGTH", label: "افزایش قدرت" },
  { value: "GENERAL_FITNESS", label: "سلامتی و آمادگی" },
  { value: "ENDURANCE", label: "استقامت" },
  { value: "PERFORMANCE", label: "عملکرد ورزشی" },
  { value: "SKILL_DEVELOPMENT", label: "توسعه مهارت" },
  { value: "MAINTENANCE", label: "حفظ وضعیت" },
];
const GENDERS: Opt<Gender>[] = [
  { value: "MALE", label: "مرد" },
  { value: "FEMALE", label: "زن" },
];
const EXPERIENCE: Opt<ExperienceLevel>[] = [
  { value: "BEGINNER", label: "مبتدی" },
  { value: "INTERMEDIATE", label: "متوسط" },
  { value: "ADVANCED", label: "پیشرفته" },
];
const LOCATIONS: Opt<TrainingLocation>[] = [
  { value: "GYM", label: "باشگاه" },
  { value: "HOME", label: "خانه" },
  { value: "OUTDOOR", label: "فضای باز" },
  { value: "MIXED", label: "ترکیبی" },
];
const SPLITS: Opt<SplitType>[] = [
  { value: "AUTO", label: "انتخاب خودکار" },
  { value: "FULL_BODY", label: "تمام بدن" },
  { value: "UPPER_LOWER", label: "بالاتنه / پایین‌تنه" },
  { value: "PUSH_PULL_LEGS", label: "پوش / پول / پا" },
  { value: "BRO_SPLIT", label: "تفکیکی (Bro)" },
  { value: "SKILL_BASED", label: "مهارت‌محور" },
  { value: "CUSTOM", label: "سفارشی" },
];
const ACTIVITY: Opt<ActivityLevel>[] = [
  { value: "SEDENTARY", label: "کم‌تحرک" },
  { value: "LIGHT", label: "فعالیت سبک" },
  { value: "MODERATE", label: "فعالیت متوسط" },
  { value: "HIGH", label: "فعالیت زیاد" },
  { value: "VERY_HIGH", label: "فعالیت خیلی زیاد" },
];
const EQUIPMENT: Opt<EquipmentType>[] = [
  { value: "BARBELL", label: "هالتر" },
  { value: "DUMBBELL", label: "دمبل" },
  { value: "KETTLEBELL", label: "کتل‌بل" },
  { value: "CABLE", label: "سیم‌کش" },
  { value: "MACHINE", label: "دستگاه بدنسازی" },
  { value: "SMITH_MACHINE", label: "اسمیت" },
  { value: "BENCH_FLAT", label: "نیمکت صاف" },
  { value: "BENCH_ADJUSTABLE", label: "نیمکت شیب‌دار" },
  { value: "PULL_UP_BAR", label: "بارفیکس" },
  { value: "PARALLEL_BARS", label: "پارالل" },
  { value: "RINGS", label: "رینگ" },
  { value: "RESISTANCE_BAND", label: "کش مقاومتی" },
  { value: "BOX", label: "جعبه" },
  { value: "STEP", label: "پله" },
  { value: "MAT", label: "زیرانداز" },
  { value: "BODYWEIGHT", label: "وزن بدن" },
];
const MUSCLES: Opt<MuscleGroup>[] = [
  { value: "CHEST", label: "سینه" },
  { value: "SHOULDERS", label: "سرشانه" },
  { value: "BACK", label: "پشت" },
  { value: "LATS", label: "زیربغل" },
  { value: "TRAPS", label: "کول" },
  { value: "BICEPS", label: "جلو بازو" },
  { value: "TRICEPS", label: "پشت بازو" },
  { value: "FOREARMS", label: "ساعد" },
  { value: "ABS", label: "شکم" },
  { value: "QUADRICEPS", label: "چهارسر ران" },
  { value: "HAMSTRINGS", label: "همسترینگ" },
  { value: "GLUTES", label: "باسن" },
  { value: "CALVES", label: "ساق پا" },
];
const PAIN_AREAS: Opt<PainArea>[] = [
  { value: "NECK", label: "گردن" },
  { value: "SHOULDER", label: "شانه" },
  { value: "CHEST", label: "سینه" },
  { value: "ELBOW", label: "آرنج" },
  { value: "WRIST", label: "مچ دست" },
  { value: "UPPER_BACK", label: "بالای پشت" },
  { value: "LOWER_BACK", label: "کمر" },
  { value: "HIP", label: "لگن" },
  { value: "KNEE", label: "زانو" },
  { value: "ANKLE", label: "مچ پا" },
  { value: "FOOT", label: "کف پا" },
  { value: "OTHER", label: "سایر" },
];
const WEEKDAYS = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];
const CARDIO_TYPES = ["پیاده‌روی", "دویدن", "دوچرخه", "شنا", "سایر"];

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-semibold text-muted">{label}</span>
      {children}
    </label>
  );
}

const inputCls =
  "w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm text-ink outline-none transition focus:border-brand focus:bg-surface";

function Select<T extends string>({
  value,
  onChange,
  options,
  placeholder,
}: {
  value: T | undefined;
  onChange: (v: T) => void;
  options: Opt<T>[];
  placeholder?: string;
}) {
  return (
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value as T)} className={inputCls}>
      <option value="" disabled>
        {placeholder ?? "انتخاب کنید"}
      </option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function Chips<T extends string>({
  values,
  selected,
  onToggle,
}: {
  values: Opt<T>[];
  selected: T[];
  onToggle: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {values.map((o) => {
        const active = selected.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onToggle(o.value)}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              active ? "border-brand bg-brand text-on-brand" : "border-line bg-surface-2 text-ink hover:border-brand/40"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function NumInput({
  value,
  onChange,
  placeholder,
  step,
}: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  placeholder?: string;
  step?: string;
}) {
  return (
    <input
      type="number"
      inputMode="decimal"
      step={step}
      dir="ltr"
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))}
      placeholder={placeholder}
      className={`tnum ${inputCls} text-center`}
    />
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card p-4 sm:p-5">
      <h3 className="text-sm font-extrabold text-ink">{title}</h3>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
      <span className="text-sm font-medium text-ink">{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-5 accent-[var(--color-brand)]"
      />
    </label>
  );
}

export function ProfileEditForm({
  name: initialName,
  initial,
  quota,
  aiEnabled = true,
}: {
  name: string;
  initial: OnboardingAnswers;
  quota: AiQuotaStatus;
  aiEnabled?: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [a, setA] = useState<OnboardingAnswers>({
    trainingType: "BODYBUILDING",
    secondaryGoals: [],
    obstacles: [],
    equipment: [],
    trainingDays: [],
    cardioTypes: [],
    injuries: [],
    muscleFocus: [],
    medical: {},
    ...initial,
  });
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [askRegen, setAskRegen] = useState(false);
  const [regenPending, setRegenPending] = useState(false);

  const set = <K extends keyof OnboardingAnswers>(key: K, value: OnboardingAnswers[K]) =>
    setA((prev) => ({ ...prev, [key]: value }));

  const toggleArr = <K extends keyof OnboardingAnswers>(key: K, value: string) =>
    setA((prev) => {
      const arr = (prev[key] as unknown as string[]) ?? [];
      const next = arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value];
      return { ...prev, [key]: next as unknown as OnboardingAnswers[K] };
    });

  const toggleDay = (day: number) =>
    setA((prev) => {
      const days = prev.trainingDays ?? [];
      return { ...prev, trainingDays: days.includes(day) ? days.filter((d) => d !== day) : [...days, day] };
    });

  const toggleInjury = (area: PainArea) =>
    setA((prev) => {
      const list = prev.injuries ?? [];
      const exists = list.some((i) => i.area === area);
      const next = exists ? list.filter((i) => i.area !== area) : [...list, { area }];
      return { ...prev, injuries: next, hasInjury: next.length > 0 ? true : prev.hasInjury };
    });

  function submit() {
    setStatus(null);
    // A change to any plan-affecting field cannot be applied silently — the
    // current program would no longer match the user. Confirm first.
    if (planSignature(a) !== planSignature(initial)) {
      setAskRegen(true);
      return;
    }
    startTransition(async () => {
      const res = await updateFullProfile({ name, answers: a });
      if (!res.ok) {
        setStatus({ ok: false, message: res.error ?? "ذخیره تغییرات ناموفق بود." });
        return;
      }
      setStatus({ ok: true, message: "اطلاعات با موفقیت ذخیره شد." });
      router.refresh();
    });
  }

  function regenerate() {
    setRegenPending(true);
    startTransition(async () => {
      // Persist the new profile first, then build the new program (old one is
      // archived only if generation succeeds).
      const saveRes = await updateFullProfile({ name, answers: a });
      if (!saveRes.ok) {
        setRegenPending(false);
        setStatus({ ok: false, message: saveRes.error ?? "ذخیره تغییرات ناموفق بود." });
        return;
      }
      const res = await regenerateProgramNow();
      setRegenPending(false);
      setAskRegen(false);
      if (!res.ok) {
        setStatus({ ok: false, message: res.error ?? "ساخت برنامه جدید ناموفق بود." });
        return;
      }
      setStatus({ ok: true, message: "تغییرات ذخیره شد و برنامه جدید ساخته شد؛ برنامه قبلی بایگانی شد." });
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <Section title="اطلاعات پایه">
        <Field label="نام نمایشی">
          <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="نام تو" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="نوع تمرین">
            <Select value={a.trainingType} onChange={(v) => set("trainingType", v)} options={TRAINING_TYPES} />
          </Field>
          <Field label="هدف اصلی">
            <Select value={a.goal} onChange={(v) => set("goal", v)} options={GOALS} />
          </Field>
        </div>
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-muted">اهداف فرعی (اختیاری)</span>
          <Chips values={GOALS} selected={a.secondaryGoals ?? []} onToggle={(v) => toggleArr("secondaryGoals", v)} />
        </div>
      </Section>

      <Section title="مشخصات فردی">
        <div className="grid grid-cols-2 gap-3">
          <Field label="جنسیت">
            <Select value={a.gender} onChange={(v) => set("gender", v)} options={GENDERS} />
          </Field>
          <Field label="سطح تجربه">
            <Select value={a.experienceLevel} onChange={(v) => set("experienceLevel", v)} options={EXPERIENCE} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="سن">
            <NumInput value={a.age} onChange={(v) => set("age", v)} placeholder="سال" />
          </Field>
          <Field label="قد (cm)">
            <NumInput value={a.heightCm} onChange={(v) => set("heightCm", v)} placeholder="cm" />
          </Field>
          <Field label="وزن (kg)">
            <NumInput value={a.currentWeightKg} onChange={(v) => set("currentWeightKg", v)} step="0.1" placeholder="kg" />
          </Field>
          <Field label="وزن هدف">
            <NumInput value={a.targetWeightKg} onChange={(v) => set("targetWeightKg", v)} step="0.1" placeholder="kg" />
          </Field>
        </div>
      </Section>

      <Section title="وضعیت تمرینی">
        <Toggle label="قبلاً تمرین کرده‌ام" checked={!!a.trainedBefore} onChange={(v) => set("trainedBefore", v)} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="سابقه تمرین (ماه)">
            <NumInput value={a.trainingHistoryMonths} onChange={(v) => set("trainingHistoryMonths", v)} />
          </Field>
          <Field label="روزهای تمرین فعلی در هفته">
            <NumInput value={a.currentDaysPerWeek} onChange={(v) => set("currentDaysPerWeek", v)} />
          </Field>
        </div>
      </Section>

      <Section title="محل تمرین و تجهیزات">
        <Field label="محل تمرین">
          <Select value={a.location} onChange={(v) => set("location", v)} options={LOCATIONS} />
        </Field>
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-muted">تجهیزات در دسترس</span>
          <Chips values={EQUIPMENT} selected={a.equipment ?? []} onToggle={(v) => toggleArr("equipment", v)} />
        </div>
      </Section>

      <Section title="برنامه هفتگی">
        <div className="grid grid-cols-3 gap-3">
          <Field label="جلسات در هفته">
            <NumInput value={a.sessionsPerWeek} onChange={(v) => set("sessionsPerWeek", v)} />
          </Field>
          <Field label="مدت هر جلسه (دقیقه)">
            <NumInput value={a.sessionDurationMin} onChange={(v) => set("sessionDurationMin", v)} />
          </Field>
          <Field label="ساختار برنامه">
            <Select value={a.splitType} onChange={(v) => set("splitType", v)} options={SPLITS} />
          </Field>
        </div>
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-muted">روزهای تمرین</span>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAYS.map((label, idx) => {
              const active = (a.trainingDays ?? []).includes(idx);
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => toggleDay(idx)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    active ? "border-brand bg-brand text-on-brand" : "border-line bg-surface-2 text-ink hover:border-brand/40"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </Section>

      <Section title="وضعیت هوازی">
        <Field label="تعداد روزهای هوازی در هفته">
          <NumInput value={a.cardioDays} onChange={(v) => set("cardioDays", v)} />
        </Field>
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-muted">نوع فعالیت هوازی</span>
          <Chips
            values={CARDIO_TYPES.map((t) => ({ value: t, label: t }))}
            selected={a.cardioTypes ?? []}
            onToggle={(v) => toggleArr("cardioTypes", v)}
          />
        </div>
      </Section>

      <Section title="آسیب‌دیدگی و محدودیت">
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-muted">نواحی آسیب یا درد</span>
          <Chips values={PAIN_AREAS} selected={(a.injuries ?? []).map((i) => i.area)} onToggle={(v) => toggleInjury(v)} />
        </div>
        <div className="space-y-2">
          <Toggle
            label="بیماری قلبی دارم"
            checked={!!a.medical?.heartCondition}
            onChange={(v) => set("medical", { ...a.medical, heartCondition: v })}
          />
          <Toggle
            label="سابقه درد قفسه سینه هنگام فعالیت"
            checked={!!a.medical?.chestPain}
            onChange={(v) => set("medical", { ...a.medical, chestPain: v })}
          />
          <Toggle
            label="محدودیت حرکتی دارم"
            checked={!!a.medical?.movementRestriction}
            onChange={(v) => set("medical", { ...a.medical, movementRestriction: v })}
          />
          <Toggle
            label="پزشک محدودیت تمرین داده است"
            checked={!!a.medical?.doctorRestriction}
            onChange={(v) => set("medical", { ...a.medical, doctorRestriction: v })}
          />
        </div>
      </Section>

      <Section title="تمرکز عضلانی و سطح فعالیت">
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-muted">عضلات هدف</span>
          <Chips values={MUSCLES} selected={a.muscleFocus ?? []} onToggle={(v) => toggleArr("muscleFocus", v)} />
        </div>
        <Field label="سطح فعالیت روزانه">
          <Select value={a.activityLevel} onChange={(v) => set("activityLevel", v)} options={ACTIVITY} />
        </Field>
      </Section>

      {status ? (
        <p
          className={`rounded-xl px-3 py-2 text-sm font-medium ${
            status.ok
              ? "bg-brand-soft text-brand"
              : "bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-300"
          }`}
        >
          {status.message}
        </p>
      ) : null}

      <button
        type="button"
        onClick={submit}
        disabled={pending}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand px-4 py-3 text-sm font-bold text-on-brand transition hover:opacity-90 disabled:opacity-60"
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : null}
        {pending ? "در حال ذخیره…" : "ذخیره تغییرات"}
      </button>

      {askRegen ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-md rounded-3xl bg-surface p-5 shadow-xl">
            <h3 className="text-base font-extrabold text-ink">تغییر تنظیمات تمرینی شما</h3>
            <p className="mt-2 text-sm leading-6 text-muted">
              با تغییر این تنظیمات، برنامه تمرینی فعلی شما دیگر با شرایط جدید مطابقت نخواهد داشت. برای ایجاد یک برنامه
              متناسب با هدف و شرایط جدیدتان، لازم است برنامه تمرینی جدیدی طراحی شود.
            </p>
            <p className="mt-2 text-sm leading-6 text-muted">
              برنامه قبلی آرشیو خواهد شد و اطلاعات تمرین‌ها، رکوردها و سوابق شما حفظ می‌شوند.
            </p>
            <div className="mt-3">
              <QuotaPanel quota={quota} aiEnabled={aiEnabled} />
            </div>
            <div className="mt-4 flex flex-col gap-2">
              {!quota.canGenerate && aiEnabled ? (
                <CapacityPackCard quota={quota} />
              ) : (
                <button
                  type="button"
                  onClick={regenerate}
                  disabled={regenPending}
                  className="flex items-center justify-center gap-2 rounded-xl bg-brand px-3 py-3 text-sm font-extrabold text-on-brand shadow-md ring-2 ring-brand/30 transition hover:opacity-90 disabled:opacity-60"
                >
                  {regenPending ? <Loader2 className="size-4 animate-spin" /> : null}
                  ذخیره تغییرات و طراحی برنامه جدید
                </button>
              )}
              <button
                type="button"
                onClick={() => setAskRegen(false)}
                disabled={regenPending}
                className="rounded-xl border border-line bg-surface px-3 py-2.5 text-sm font-bold text-ink disabled:opacity-60"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {regenPending ? <GenerationProgressOverlay /> : null}
    </div>
  );
}
