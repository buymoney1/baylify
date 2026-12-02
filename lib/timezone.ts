/**
 * Calendar/timezone utilities.
 *
 * The Persian-week contract (0 = Saturday … 6 = Friday) is timezone-independent:
 * it describes *which calendar day of the week* a session runs on. Turning that
 * into an actual instant (e.g. "18:00 local on that day") and deciding *what day
 * it is for this user* must respect the user's timezone, not the server's.
 *
 * When no timezone is supplied we fall back to the server's local calendar,
 * which preserves the behaviour of installations that never configured a zone.
 *
 * All "add N days" arithmetic is done on calendar Y/M/D parts via UTC, never by
 * adding a constant 24h, so it is immune to daylight-saving transitions.
 */
import type { Weekday } from "./training-days";

export type CalendarDate = { year: number; month: number; day: number };

type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
    formatterCache.set(timeZone, f);
  }
  return f;
}

/** Wall-clock parts of `date` as observed in `timeZone`. */
export function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = formatter(timeZone).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  // `hour` can be "24" at midnight in some engines; normalise to 0.
  const hour = get("hour") % 24;
  return { year: get("year"), month: get("month"), day: get("day"), hour, minute: get("minute"), second: get("second") };
}

/** The calendar date the user is currently on (in their zone, else server local). */
export function zonedToday(now: Date, timeZone: string | null | undefined): CalendarDate {
  if (!timeZone) {
    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
  }
  const p = getZonedParts(now, timeZone);
  return { year: p.year, month: p.month, day: p.day };
}

/** Add `n` days to a calendar date (UTC-based; DST-safe). */
export function addCalendarDays(cal: CalendarDate, n: number): CalendarDate {
  const d = new Date(Date.UTC(cal.year, cal.month - 1, cal.day));
  d.setUTCDate(d.getUTCDate() + n);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** Compare two calendar dates: negative if a<b, 0 if equal, positive if a>b. */
export function compareCalendar(a: CalendarDate, b: CalendarDate): number {
  return Date.UTC(a.year, a.month - 1, a.day) - Date.UTC(b.year, b.month - 1, b.day);
}

/** Persian weekday (0 = Saturday … 6 = Friday) of a calendar date. */
export function calendarWeekday(cal: CalendarDate): Weekday {
  const js = new Date(Date.UTC(cal.year, cal.month - 1, cal.day)).getUTCDay(); // 0=Sun … 6=Sat
  return (((js + 1) % 7) as Weekday);
}

/** Calendar date of the Saturday on/before `cal` (start of the Persian week). */
export function calendarStartOfWeek(cal: CalendarDate): CalendarDate {
  return addCalendarDays(cal, -calendarWeekday(cal));
}

/**
 * The exact instant corresponding to a wall-clock hour on a calendar date in a
 * timezone. Uses a two-pass offset correction so DST transitions resolve
 * correctly. With `timeZone = null` this is server-local, matching `setHours`.
 */
export function calendarToInstantAtHour(cal: CalendarDate, hour: number, timeZone: string | null | undefined): Date {
  if (!timeZone) {
    return new Date(cal.year, cal.month - 1, cal.day, hour, 0, 0, 0);
  }
  const targetWallUtc = Date.UTC(cal.year, cal.month - 1, cal.day, hour, 0, 0);
  let instant = targetWallUtc;
  for (let i = 0; i < 2; i += 1) {
    const p = getZonedParts(new Date(instant), timeZone);
    const wallUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const offset = wallUtc - instant; // zone offset in ms at this instant
    instant = targetWallUtc - offset;
  }
  return new Date(instant);
}
