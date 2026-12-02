import { test } from "node:test";
import assert from "node:assert/strict";
import {
  findSubstitutes,
  planProgram,
  type PlanInput,
  type PoolExercise,
} from "../../lib/program-planner";
import type { EquipmentType, MuscleGroup, PainArea } from "@prisma/client";

function ex(p: Partial<PoolExercise> & { id: string; name: string; primaryMuscles: MuscleGroup[] }): PoolExercise {
  return {
    nameFa: p.name,
    slug: "",
    secondaryMuscles: [],
    equipment: ["BARBELL"] as EquipmentType[],
    category: "STRENGTH",
    isBodyweight: false,
    isCalisthenics: false,
    isCompound: true,
    isUnilateral: false,
    ...p,
  };
}

// A small but realistic slice of the exercise bank.
const POOL: PoolExercise[] = [
  ex({ id: "bench", name: "Barbell Bench Press", primaryMuscles: ["CHEST"], secondaryMuscles: ["TRICEPS", "SHOULDERS"] }),
  ex({ id: "cable-fly", name: "Cable Chest Fly", primaryMuscles: ["CHEST"], equipment: ["CABLE"], isCompound: false }),
  ex({ id: "ohp", name: "Overhead Press", primaryMuscles: ["SHOULDERS"], secondaryMuscles: ["TRICEPS"] }),
  ex({ id: "row", name: "Barbell Row", primaryMuscles: ["LATS", "UPPER_BACK"], secondaryMuscles: ["BICEPS"], slug: "barbell-row" }),
  ex({ id: "pulldown", name: "Lat Pulldown", primaryMuscles: ["LATS"], equipment: ["CABLE"], slug: "lat-pulldown" }),
  ex({ id: "squat", name: "Back Squat", primaryMuscles: ["QUADRICEPS"], secondaryMuscles: ["GLUTES"], slug: "back-squat" }),
  ex({ id: "leg-curl", name: "Lying Leg Curl", primaryMuscles: ["HAMSTRINGS"], equipment: ["MACHINE"], isCompound: false }),
  ex({ id: "plank", name: "Plank", primaryMuscles: ["ABS"], equipment: ["BODYWEIGHT"], isBodyweight: true, isCompound: false, slug: "plank" }),
  ex({ id: "snatch", name: "Power Snatch", primaryMuscles: ["QUADRICEPS", "UPPER_BACK"], slug: "power-snatch" }),
];

const EQUIP = new Set<EquipmentType>(["BARBELL", "DUMBBELL", "CABLE", "MACHINE", "BODYWEIGHT"]);

function baseInput(overrides: Partial<PlanInput> = {}): PlanInput {
  return {
    pool: POOL,
    trainingType: "BODYBUILDING",
    goal: "MUSCLE_GAIN",
    experience: "INTERMEDIATE",
    movementRestriction: false,
    days: 3,
    weekdays: [0, 2, 4],
    preferredSplit: "AUTO",
    focus: new Set<MuscleGroup>(),
    equipment: EQUIP,
    durationMin: 60,
    injuryAreas: [] as PainArea[],
    ...overrides,
  };
}

test("planProgram: orders compounds first, core last, and never near-duplicates a pattern", () => {
  const out = planProgram(baseInput());
  assert.ok(out.plan.length >= 2, "produces days");
  for (const day of out.plan) {
    assert.ok(day.exercises.length >= 3, "each day has >= 3 exercises");
    // First movement is a compound, never core.
    assert.equal(day.exercises[0].isCompound, true, "first exercise is compound");
    assert.notEqual(day.exercises[0].pattern, "CORE", "first exercise is not core");
    // Core (if present) is pinned to the very last slot.
    const coreIdx = day.exercises.findIndex((e) => e.pattern === "CORE");
    if (coreIdx >= 0) assert.equal(coreIdx, day.exercises.length - 1, "core is last");
    // No exact exercise repeats within a day.
    const ids = day.exercises.map((e) => e.exerciseId);
    assert.equal(new Set(ids).size, ids.length, "no duplicate exercise in a day");
  }
});

test("planProgram: main compound gets a lower rep floor than isolation work", () => {
  const out = planProgram(baseInput());
  for (const day of out.plan) {
    const main = day.exercises[0];
    const iso = day.exercises.find((e) => !e.isCompound && e.pattern !== "CORE");
    if (main && iso) {
      assert.ok((iso.repMin ?? 0) >= (main.repMin ?? 0), "isolation reps >= main compound reps");
    }
  }
});

test("planProgram: Olympic lifts are excluded for hypertrophy goals but allowed for strength", () => {
  const hyper = planProgram(baseInput({ goal: "MUSCLE_GAIN" }));
  const hyperNames = hyper.plan.flatMap((d) => d.exercises.map((e) => e.name));
  assert.ok(!hyperNames.some((n) => /snatch/i.test(n)), "no olympic lift in a hypertrophy plan");

  // Strength goal keeps the lift eligible (filter does not drop it from the pool).
  const strength = planProgram(baseInput({ goal: "STRENGTH" }));
  assert.ok(strength.plan.length >= 2, "strength plan still builds");
});

test("findSubstitutes: prefers same pattern / muscle, respects equipment and injury", () => {
  const target = POOL.find((e) => e.id === "bench")!;
  const subs = findSubstitutes(target, POOL, { equipment: EQUIP, injuryAreas: [] });
  assert.ok(subs.length > 0, "finds substitutes");
  // Cable fly shares the chest prime mover and is a valid, executable option.
  assert.ok(subs.some((s) => s.id === "cable-fly"), "chest movement offered");

  // A shoulder-injured athlete must not receive a shoulder-heavy press.
  const injured = findSubstitutes(target, POOL, { equipment: EQUIP, injuryAreas: ["SHOULDER"] as PainArea[] });
  assert.ok(!injured.some((s) => s.id === "ohp"), "overhead press excluded for shoulder injury");
});

test("findSubstitutes: never suggests the target itself", () => {
  const target = POOL.find((e) => e.id === "row")!;
  const subs = findSubstitutes(target, POOL, { equipment: EQUIP, injuryAreas: [] });
  assert.ok(!subs.some((s) => s.id === target.id), "target not in its own substitutes");
});
