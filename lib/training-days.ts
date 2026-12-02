/**
 * Shared training-day utilities.
 *
 * Persian week starts on Saturday. Throughout the app a weekday is stored as an
 * integer: 0 = Saturday … 6 = Friday. This module is the single source of truth
 * for that convention so the program generator, the program page, the home
 * dashboard and any rescheduling all agree on which day means what.
 *
 * NOTE: JavaScript's `Date.getDay()` returns 0 = Sunday … 6 = Saturday, which is
 * a DIFFERENT convention. Always convert through `faWeekIndex` before touching
 * weekday integers.
 */

const DAY_MS = 86_400_000;

export const WEEKDAY_LABELS = [
  "شنبه",
  "یکشنبه",
  "دوشنبه",
  "سه‌شنبه",
  "چهارشنبه",
  "پنجشنبه",
  "جمعه",
] as const;

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Convert a JS date to the Persian-week index (0 = Saturday … 6 = Friday). */
export function faWeekIndex(date: Date): Weekday {
  return (((date.getDay() + 1) % 7) as Weekday);
}

export function weekdayLabel(weekday: number | null | undefined): string | null {
  if (weekday == null || !Number.isInteger(weekday) || weekday < 0 || weekday > 6) return null;
  return WEEKDAY_LABELS[weekday];
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date: Date, amount: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

/** Saturday-start week: the Saturday on/before the given date. */
export function startOfWeek(date: Date): Date {
  const base = startOfDay(date);
  return addDays(base, -faWeekIndex(base));
}

/**
 * Validate + sanitize a list of weekday integers into unique, sorted values.
 *
 * Strict by design: only real integers — or integer-valued numeric strings —
 * are accepted. Booleans, `null`, `undefined`, empty strings, floats and
 * out-of-range values are dropped, so `true`/`null`/`""` can never silently
 * become Saturday (0).
 */
export function normalizeWeekdays(input: unknown): Weekday[] {
  if (!Array.isArray(input)) return [];
  const set = new Set<number>();
  for (const raw of input) {
    let n: number;
    if (typeof raw === "number") {
      n = raw;
    } else if (typeof raw === "string" && /^-?\d+$/.test(raw.trim())) {
      n = Number(raw.trim());
    } else {
      continue;
    }
    if (Number.isInteger(n) && n >= 0 && n <= 6) set.add(n);
  }
  return Array.from(set).sort((a, b) => a - b) as Weekday[];
}

const ALL_WEEKDAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

/**
 * Circular distance (in days) between two Persian weekdays, 0…3.
 * Saturday and Friday are adjacent, so 0↔6 has distance 1.
 */
export function weekdayDistance(a: number, b: number): number {
  const raw = Math.abs(a - b) % 7;
  return Math.min(raw, 7 - raw);
}

/**
 * Pick the remaining weekdays that spread the week most evenly, given a set of
 * already-fixed days.
 *
 * Greedy: repeatedly split the largest gap between consecutive chosen days at
 * its midpoint. Ties in gap length are resolved by the earliest start day so the
 * result is fully deterministic. Always returns exactly `count - chosen.length`
 * new, distinct days.
 */
function fillEvenly(chosen: Set<number>, count: number): void {
  while (chosen.size < count && chosen.size < 7) {
    const sorted = Array.from(chosen).sort((a, b) => a - b);

    if (sorted.length === 0) {
      chosen.add(0);
      continue;
    }

    // Find the largest circular gap between consecutive chosen days.
    let bestStart = -1;
    let bestLen = -1;
    for (let i = 0; i < sorted.length; i += 1) {
      const a = sorted[i];
      const b = sorted[(i + 1) % sorted.length];
      // Gap length measured as steps forward from a to b (1…7).
      const len = ((b - a + 7) % 7) || 7;
      if (len > bestLen) {
        bestLen = len;
        bestStart = a;
      }
    }

    // Split the chosen gap at its midpoint (rounded toward the later day).
    const offset = Math.max(1, Math.round(bestLen / 2));
    const mid = (bestStart + offset) % 7;
    if (!chosen.has(mid)) {
      chosen.add(mid);
    } else {
      // Defensive: fall back to the nearest free day inside the gap.
      for (let step = 1; step < bestLen; step += 1) {
        const d = (bestStart + step) % 7;
        if (!chosen.has(d)) {
          chosen.add(d);
          break;
        }
      }
    }
  }
}

/**
 * Resolve exactly `count` training weekdays for a program.
 *
 * Rules (in order):
 *  1. Prefer the user's selected days (kept in chronological order, unique).
 *  2. If they selected enough, take the first `count` of them.
 *  3. If they selected too few, keep their picks and fill the rest as evenly as
 *     possible across the week.
 *  4. If they selected none, spread the sessions evenly across the week.
 *
 * The result always has exactly `count` unique weekdays, sorted ascending.
 */
export function resolveTrainingWeekdays(count: number, preferredWeekdays: unknown): Weekday[] {
  const preferred = normalizeWeekdays(preferredWeekdays);

  // A non-finite count falls back to the number of preferred days (or 3).
  const raw = Number.isFinite(count) ? Math.round(count) : preferred.length || 3;
  const c = Math.max(1, Math.min(7, raw));

  // Enough (or too many) preferred days: keep the earliest `c` chosen days.
  if (preferred.length >= c) return preferred.slice(0, c);

  const chosen = new Set<number>(preferred);
  fillEvenly(chosen, c);
  return Array.from(chosen).sort((a, b) => a - b) as Weekday[];
}

export { ALL_WEEKDAYS };

export { DAY_MS };
