import { test } from "node:test";
import assert from "node:assert/strict";
import { applyProgression, normalizeRule, DEFAULT_PROGRESSION } from "../../lib/progression";

const rule = { type: "double" as const, weeklyLoadPct: 2.5, deloadWeek: 8, cycleWeeks: 8 };

test("progression: no history → start, no suggested load", () => {
  const r = applyProgression({ rule, week: 1, baseSets: 3, repMin: 8, repMax: 12, last: null });
  assert.equal(r.action, "start");
  assert.equal(r.suggestedWeightKg, null);
  assert.equal(r.setMultiplier, 1);
});

test("progression: top of rep range reached → progress (load increases)", () => {
  const r = applyProgression({ rule, week: 2, baseSets: 3, repMin: 8, repMax: 12, last: { weightKg: 100, reps: 12, rir: 1 } });
  assert.equal(r.action, "progress");
  assert.ok((r.suggestedWeightKg ?? 0) > 100);
});

test("progression: below bottom of range → reduce load", () => {
  const r = applyProgression({ rule, week: 2, baseSets: 3, repMin: 8, repMax: 12, last: { weightKg: 100, reps: 5, rir: 0 } });
  assert.equal(r.action, "reduce");
  assert.ok((r.suggestedWeightKg ?? 0) < 100);
});

test("progression: mid-range → hold the same load", () => {
  const r = applyProgression({ rule, week: 2, baseSets: 3, repMin: 8, repMax: 12, last: { weightKg: 100, reps: 10, rir: 2 } });
  assert.equal(r.action, "hold");
  assert.equal(r.suggestedWeightKg, 100);
});

test("progression: deload week cuts volume and load", () => {
  const r = applyProgression({ rule, week: 8, baseSets: 4, repMin: 8, repMax: 12, last: { weightKg: 100, reps: 10, rir: 2 } });
  assert.equal(r.isDeload, true);
  assert.equal(r.action, "deload");
  assert.equal(r.setMultiplier, 0.6);
  assert.ok((r.suggestedWeightKg ?? 0) < 100);
});

test("progression: deload repeats every cycle (week 16)", () => {
  const r = applyProgression({ rule, week: 16, baseSets: 4, repMin: 8, repMax: 12, last: { weightKg: 120, reps: 10, rir: 2 } });
  assert.equal(r.isDeload, true);
});

test("progression: week 1 is not a deload week", () => {
  const r = applyProgression({ rule, week: 1, baseSets: 3, repMin: 8, repMax: 12, last: null });
  assert.equal(r.isDeload, false);
});

test("normalizeRule clamps and defaults malformed input", () => {
  assert.deepEqual(normalizeRule(null), DEFAULT_PROGRESSION);
  const r = normalizeRule({ weeklyLoadPct: 99, type: "weird", cycleWeeks: "x" });
  assert.ok(r.weeklyLoadPct <= 5 && r.weeklyLoadPct >= 0);
  assert.equal(r.type, "double");
});
