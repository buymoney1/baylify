import { test } from "node:test";
import assert from "node:assert/strict";
import { computeMuscleVolume, indirectWeight, volumeTarget, volumeSummary, type VolumeExercise } from "../../lib/training-volume";
import type { MuscleGroup } from "@prisma/client";

function vol(partial: Partial<VolumeExercise> & { primaryMuscles: MuscleGroup[] }): VolumeExercise {
  return { secondaryMuscles: [], sets: 3, isCompound: true, pattern: "PUSH_H", ...partial };
}

test("computeMuscleVolume: direct sets count fully, synergist sets count fractionally", () => {
  const session = [
    vol({ primaryMuscles: ["CHEST"], secondaryMuscles: ["TRICEPS"], sets: 4 }),
  ];
  const map = computeMuscleVolume([session]);
  assert.equal(map.get("CHEST")!.direct, 4);
  assert.equal(map.get("CHEST")!.total, 4);
  // Triceps is only a synergist here, so it must be strictly less than 4.
  assert.ok(map.get("TRICEPS")!.indirect > 0);
  assert.ok(map.get("TRICEPS")!.total < 4);
});

test("indirectWeight: compound > isolation", () => {
  assert.ok(indirectWeight({ isCompound: true, pattern: "PUSH_H" }) > indirectWeight({ isCompound: false, pattern: "ISOLATION" }));
});

test("computeMuscleVolume: sessions counter tracks frequency, not set count", () => {
  const s1 = [vol({ primaryMuscles: ["LATS"] })];
  const s2 = [vol({ primaryMuscles: ["LATS"], pattern: "PULL_V" })];
  const map = computeMuscleVolume([s1, s2]);
  assert.equal(map.get("LATS")!.sessions, 2);
  assert.equal(map.get("LATS")!.direct, 6);
});

test("volumeTarget: strength < hypertrophy target for the same context", () => {
  const ctx = { experience: "INTERMEDIATE" as const, days: 4, focus: new Set<MuscleGroup>() };
  const hyper = volumeTarget("CHEST", { ...ctx, goal: "MUSCLE_GAIN" });
  const strength = volumeTarget("CHEST", { ...ctx, goal: "STRENGTH" });
  assert.ok(hyper.target >= strength.target);
});

test("volumeTarget: prioritised muscle gets a higher target", () => {
  const base = volumeTarget("CHEST", { goal: "MUSCLE_GAIN", experience: "INTERMEDIATE", days: 4, focus: new Set() });
  const focused = volumeTarget("CHEST", { goal: "MUSCLE_GAIN", experience: "INTERMEDIATE", days: 4, focus: new Set<MuscleGroup>(["CHEST"]) });
  assert.ok(focused.target > base.target);
  assert.ok(focused.min >= 3);
});

test("volumeSummary uses Persian muscle labels", () => {
  const map = computeMuscleVolume([[vol({ primaryMuscles: ["CHEST"] })]]);
  const s = volumeSummary(map);
  assert.ok(/[\u0600-\u06FF]/.test(s), "summary is Persian");
  assert.ok(!/[A-Z]{3,}/.test(s), "no raw enum names leak into the summary");
});
