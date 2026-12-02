"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { updateProfile, updatePreferences, type ProfileActionState } from "./actions";

function SubmitButton({ pending, label }: { pending: boolean; label: string }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand px-4 py-3 text-sm font-bold text-on-brand transition-opacity hover:opacity-90 disabled:opacity-60"
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : null}
      {pending ? "در حال ذخیره…" : label}
    </button>
  );
}

function Alerts({ state }: { state: ProfileActionState }) {
  if (!state) return null;
  return (
    <p
      role="status"
      className={`rounded-xl px-3 py-2 text-sm font-medium ${
        state.ok
          ? "bg-brand-soft text-brand"
          : "bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-300"
      }`}
    >
      {state.ok ? "با موفقیت ذخیره شد." : state.error}
    </p>
  );
}

export function ProfileForm({
  name,
  heightCm,
  currentWeightKg,
  targetWeightKg,
}: {
  name: string;
  heightCm: number | null;
  currentWeightKg: number | null;
  targetWeightKg: number | null;
}) {
  const [state, formAction, pending] = useActionState<ProfileActionState, FormData>(
    updateProfile,
    null,
  );

  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-2">
        <label htmlFor="name" className="block text-sm font-medium text-ink">
          نام نمایشی
        </label>
        <input
          id="name"
          name="name"
          defaultValue={name}
          placeholder="نام تو"
          className="w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-ink outline-none transition-colors placeholder:text-muted focus:border-brand focus:bg-surface"
        />
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="space-y-2">
          <label htmlFor="heightCm" className="block text-xs font-medium text-ink">
            قد (cm)
          </label>
          <input
            id="heightCm"
            name="heightCm"
            type="number"
            inputMode="decimal"
            dir="ltr"
            defaultValue={heightCm ?? ""}
            className="tnum w-full rounded-2xl border border-line bg-surface-2 px-3 py-3 text-center text-ink outline-none focus:border-brand focus:bg-surface"
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="currentWeightKg" className="block text-xs font-medium text-ink">
            وزن (kg)
          </label>
          <input
            id="currentWeightKg"
            name="currentWeightKg"
            type="number"
            inputMode="decimal"
            step="0.1"
            dir="ltr"
            defaultValue={currentWeightKg ?? ""}
            className="tnum w-full rounded-2xl border border-line bg-surface-2 px-3 py-3 text-center text-ink outline-none focus:border-brand focus:bg-surface"
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="targetWeightKg" className="block text-xs font-medium text-ink">
            وزن هدف
          </label>
          <input
            id="targetWeightKg"
            name="targetWeightKg"
            type="number"
            inputMode="decimal"
            step="0.1"
            dir="ltr"
            defaultValue={targetWeightKg ?? ""}
            className="tnum w-full rounded-2xl border border-line bg-surface-2 px-3 py-3 text-center text-ink outline-none focus:border-brand focus:bg-surface"
          />
        </div>
      </div>

      <Alerts state={state} />
      <SubmitButton pending={pending} label="ذخیره اطلاعات" />
    </form>
  );
}

function Toggle({
  name,
  label,
  defaultChecked,
}: {
  name: string;
  label: string;
  defaultChecked: boolean;
}) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3">
      <span className="text-sm font-medium text-ink">{label}</span>
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        className="size-5 accent-[var(--color-brand)]"
      />
    </label>
  );
}

export function PreferencesForm({
  workoutReminder,
  reminderTime,
  restTimerSound,
  restTimerVibration,
  restTimerAutoStart,
  weightUnit,
}: {
  workoutReminder: boolean;
  reminderTime: string | null;
  restTimerSound: boolean;
  restTimerVibration: boolean;
  restTimerAutoStart: boolean;
  weightUnit: string;
}) {
  const [state, formAction, pending] = useActionState<ProfileActionState, FormData>(
    updatePreferences,
    null,
  );

  return (
    <form action={formAction} className="space-y-3">
      <Toggle name="workoutReminder" label="یادآور تمرین" defaultChecked={workoutReminder} />

      <div className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3">
        <span className="text-sm font-medium text-ink">ساعت یادآوری</span>
        <input
          type="time"
          name="reminderTime"
          dir="ltr"
          defaultValue={reminderTime ?? "18:00"}
          className="tnum rounded-xl border border-line bg-surface px-3 py-1.5 text-sm text-ink outline-none focus:border-brand"
        />
      </div>

      <Toggle name="restTimerSound" label="صدای تایمر استراحت" defaultChecked={restTimerSound} />
      <Toggle name="restTimerVibration" label="لرزش تایمر استراحت" defaultChecked={restTimerVibration} />
      <Toggle name="restTimerAutoStart" label="شروع خودکار تایمر" defaultChecked={restTimerAutoStart} />

      <div className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3">
        <span className="text-sm font-medium text-ink">واحد وزن</span>
        <select
          name="weightUnit"
          defaultValue={weightUnit}
          className="rounded-xl border border-line bg-surface px-3 py-1.5 text-sm text-ink outline-none focus:border-brand"
        >
          <option value="KG">کیلوگرم</option>
          <option value="LB">پوند</option>
        </select>
      </div>

      <Alerts state={state} />
      <SubmitButton pending={pending} label="ذخیره تنظیمات" />
    </form>
  );
}
