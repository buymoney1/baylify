import { test } from "node:test";
import assert from "node:assert/strict";

import {
  normalizeWeekdays,
  resolveTrainingWeekdays,
  weekdayDistance,
  weekdayLabel,
  faWeekIndex,
  ALL_WEEKDAYS,
} from "../../lib/training-days";

test("normalizeWeekdays keeps valid integers, unique and sorted", () => {
  assert.deepEqual(normalizeWeekdays([5, 0, 2, 2]), [0, 2, 5]);
  assert.deepEqual(normalizeWeekdays([0, 1, 2, 3, 4, 5, 6]), [0, 1, 2, 3, 4, 5, 6]);
});

test("normalizeWeekdays accepts integer-valued numeric strings", () => {
  assert.deepEqual(normalizeWeekdays(["3", " 1 ", "5"]), [1, 3, 5]);
});

test("normalizeWeekdays rejects null / booleans / empty / floats / out-of-range", () => {
  assert.deepEqual(normalizeWeekdays([null, true, false, "", "abc", 1.5, -1, 7, undefined]), []);
  // `true` must NOT silently become Saturday (0).
  assert.deepEqual(normalizeWeekdays([true]), []);
});

test("normalizeWeekdays returns [] for non-arrays", () => {
  assert.deepEqual(normalizeWeekdays("0,1"), []);
  assert.deepEqual(normalizeWeekdays(3), []);
});

test("weekdayDistance is circular (0 and 6 are adjacent)", () => {
  assert.equal(weekdayDistance(0, 6), 1);
  assert.equal(weekdayDistance(0, 0), 0);
  assert.equal(weekdayDistance(0, 3), 3);
  assert.equal(weekdayDistance(6, 0), 1);
});

test("weekdayLabel maps 0..6 to Persian names and rejects invalid", () => {
  assert.equal(weekdayLabel(0), "شنبه");
  assert.equal(weekdayLabel(6), "جمعه");
  assert.equal(weekdayLabel(7), null);
  assert.equal(weekdayLabel(-1), null);
  assert.equal(weekdayLabel(1.5), null);
});

test("faWeekIndex converts JS getDay to Persian week (Sat=0)", () => {
  // 2024-01-06 is a Saturday.
  assert.equal(faWeekIndex(new Date(2024, 0, 6)), 0);
  // 2024-01-07 is a Sunday.
  assert.equal(faWeekIndex(new Date(2024, 0, 7)), 1);
  // 2024-01-12 is a Friday.
  assert.equal(faWeekIndex(new Date(2024, 0, 12)), 6);
});

test("resolveTrainingWeekdays spreads 2 days with no preference evenly", () => {
  const r = resolveTrainingWeekdays(2, []);
  assert.equal(r.length, 2);
  assert.equal(new Set(r).size, 2);
});

test("resolveTrainingWeekdays pins a single preferred day and fills evenly to 3", () => {
  // Only Saturday chosen, want 3 days → keeps Sat and splits the week evenly.
  assert.deepEqual(resolveTrainingWeekdays(3, [0]), [0, 2, 4]);
});

test("resolveTrainingWeekdays respects two chosen days when 4 wanted", () => {
  assert.deepEqual(resolveTrainingWeekdays(4, [0, 2]), [0, 2, 4, 5]);
});

test("resolveTrainingWeekdays returns all 7 days for count 7", () => {
  assert.deepEqual(resolveTrainingWeekdays(7, []), ALL_WEEKDAYS);
});

test("resolveTrainingWeekdays takes the first N when enough preferred", () => {
  assert.deepEqual(resolveTrainingWeekdays(2, [3, 5, 6]), [3, 5]);
});

test("resolveTrainingWeekdays dedups duplicates and clamps an over-long count to 7", () => {
  // [3,3,3] collapses to a single preferred day; count 9 clamps to 7 and fills
  // the whole week (which necessarily includes the preferred day 3).
  const r = resolveTrainingWeekdays(9, [3, 3, 3]);
  assert.equal(r.length, 7);
  assert.ok(r.includes(3));
  assert.deepEqual(r, ALL_WEEKDAYS);
});

test("resolveTrainingWeekdays clamps count to 1..7", () => {
  assert.equal(resolveTrainingWeekdays(0, []).length, 1);
  assert.equal(resolveTrainingWeekdays(-5, []).length, 1);
  assert.equal(resolveTrainingWeekdays(99, []).length, 7);
});

test("resolveTrainingWeekdays handles NaN count (falls back to preferred length or 3)", () => {
  assert.equal(resolveTrainingWeekdays(Number.NaN, [0, 2]).length, 2);
  assert.equal(resolveTrainingWeekdays(Number.NaN, []).length, 3);
});

test("resolveTrainingWeekdays always returns unique, sorted weekdays", () => {
  for (let count = 1; count <= 7; count += 1) {
    for (const pref of [[], [0], [0, 2], [3, 5, 6], [1, 1, 4]]) {
      const r = resolveTrainingWeekdays(count, pref);
      assert.equal(r.length, count);
      assert.equal(new Set(r).size, count);
      assert.deepEqual(r, [...r].sort((a, b) => a - b));
      assert.ok(r.every((d) => d >= 0 && d <= 6));
    }
  }
});
