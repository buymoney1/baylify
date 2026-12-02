import { test } from "node:test";
import assert from "node:assert/strict";

import {
  zonedToday,
  addCalendarDays,
  compareCalendar,
  calendarWeekday,
  calendarStartOfWeek,
  calendarToInstantAtHour,
  getZonedParts,
} from "../../lib/timezone";

test("zonedToday uses the timezone's calendar date, not the server's", () => {
  // 2024-06-15T23:30:00Z → in Asia/Tehran (UTC+3:30) it is already 2024-06-16 03:00.
  const instant = new Date(Date.UTC(2024, 5, 15, 23, 30, 0));
  assert.deepEqual(zonedToday(instant, "Asia/Tehran"), { year: 2024, month: 6, day: 16 });
  // With no timezone it falls back to server-local parts (self-consistent).
  const local = zonedToday(instant, null);
  assert.deepEqual(local, {
    year: instant.getFullYear(),
    month: instant.getMonth() + 1,
    day: instant.getDate(),
  });
});

test("addCalendarDays handles leap day", () => {
  assert.deepEqual(addCalendarDays({ year: 2024, month: 2, day: 28 }, 1), { year: 2024, month: 2, day: 29 });
  assert.deepEqual(addCalendarDays({ year: 2024, month: 2, day: 29 }, 1), { year: 2024, month: 3, day: 1 });
  assert.deepEqual(addCalendarDays({ year: 2023, month: 2, day: 28 }, 1), { year: 2023, month: 3, day: 1 });
});

test("addCalendarDays is DST-safe (crosses March transition on whole days)", () => {
  // US spring-forward 2024-03-10. Adding 1 day must stay on the next date.
  assert.deepEqual(addCalendarDays({ year: 2024, month: 3, day: 9 }, 1), { year: 2024, month: 3, day: 10 });
  assert.deepEqual(addCalendarDays({ year: 2024, month: 3, day: 10 }, 1), { year: 2024, month: 3, day: 11 });
});

test("compareCalendar orders by calendar date", () => {
  assert.ok(compareCalendar({ year: 2024, month: 1, day: 1 }, { year: 2024, month: 1, day: 2 }) < 0);
  assert.equal(compareCalendar({ year: 2024, month: 5, day: 5 }, { year: 2024, month: 5, day: 5 }), 0);
  assert.ok(compareCalendar({ year: 2025, month: 1, day: 1 }, { year: 2024, month: 12, day: 31 }) > 0);
});

test("calendarWeekday: 2024-01-06 is Saturday (0), 2024-01-12 is Friday (6)", () => {
  assert.equal(calendarWeekday({ year: 2024, month: 1, day: 6 }), 0);
  assert.equal(calendarWeekday({ year: 2024, month: 1, day: 7 }), 1);
  assert.equal(calendarWeekday({ year: 2024, month: 1, day: 12 }), 6);
});

test("calendarStartOfWeek returns the Saturday on/before the date (week boundary)", () => {
  // Friday 2024-01-12 → previous Saturday 2024-01-06.
  assert.deepEqual(calendarStartOfWeek({ year: 2024, month: 1, day: 12 }), { year: 2024, month: 1, day: 6 });
  // Saturday 2024-01-06 → itself.
  assert.deepEqual(calendarStartOfWeek({ year: 2024, month: 1, day: 6 }), { year: 2024, month: 1, day: 6 });
});

test("calendarToInstantAtHour round-trips the wall-clock hour in a zone (normal day)", () => {
  const cal = { year: 2024, month: 6, day: 15 };
  const instant = calendarToInstantAtHour(cal, 18, "Asia/Tehran");
  const p = getZonedParts(instant, "Asia/Tehran");
  assert.equal(p.hour, 18);
  assert.deepEqual({ year: p.year, month: p.month, day: p.day }, cal);
});

test("calendarToInstantAtHour round-trips across the US spring-forward day", () => {
  // 2024-03-10 is the US DST spring-forward; 18:00 should still be 18:00 local.
  const cal = { year: 2024, month: 3, day: 10 };
  const instant = calendarToInstantAtHour(cal, 18, "America/New_York");
  const p = getZonedParts(instant, "America/New_York");
  assert.equal(p.hour, 18);
  assert.deepEqual({ year: p.year, month: p.month, day: p.day }, cal);
});

test("calendarToInstantAtHour round-trips across the US fall-back day", () => {
  // 2024-11-03 is the US fall-back day; 18:00 must still be 18:00 local.
  const cal = { year: 2024, month: 11, day: 3 };
  const instant = calendarToInstantAtHour(cal, 18, "America/New_York");
  const p = getZonedParts(instant, "America/New_York");
  assert.equal(p.hour, 18);
  assert.deepEqual({ year: p.year, month: p.month, day: p.day }, cal);
});

test("calendarToInstantAtHour with null zone equals server-local setHours", () => {
  const cal = { year: 2024, month: 6, day: 15 };
  const instant = calendarToInstantAtHour(cal, 18, null);
  const expected = new Date(2024, 5, 15, 18, 0, 0, 0);
  assert.equal(instant.getTime(), expected.getTime());
});
