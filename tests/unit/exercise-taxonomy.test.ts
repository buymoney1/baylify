import { test } from "node:test";
import assert from "node:assert/strict";
import {
  deriveDifficulty,
  deriveJointStress,
  derivePattern,
  injuryVerdict,
  isHighJointRisk,
  isIsometric,
  isOlympicLift,
  isPlyometric,
  isUnilateral,
  isUnorthodox,
  equipmentSatisfied,
  stabilityScore,
  type TaxonomyInput,
} from "../../lib/exercise-taxonomy";
import type { EquipmentType, MuscleGroup } from "@prisma/client";

function ex(partial: Partial<TaxonomyInput> & { name: string }): TaxonomyInput {
  return {
    category: "STRENGTH",
    primaryMuscles: ["CHEST"] as MuscleGroup[],
    secondaryMuscles: [] as MuscleGroup[],
    equipment: ["BARBELL"] as EquipmentType[],
    isCompound: true,
    isBodyweight: false,
    isCalisthenics: false,
    ...partial,
  };
}

test("derivePattern: explicit slug override beats regex", () => {
  // 'pull-up' would also match the generic pull regex; the override pins PULL_V.
  const a = ex({ name: "Pull-Up", slug: "pull-up", isBodyweight: true, isCalisthenics: true, primaryMuscles: ["LATS"] });
  assert.equal(derivePattern(a), "PULL_V");
  const p = ex({ name: "Pistol Squat", slug: "pistol-squat", primaryMuscles: ["QUADRICEPS"] });
  assert.equal(derivePattern(p), "SQUAT");
});

test("isUnilateral: slug override and name heuristics", () => {
  assert.equal(isUnilateral(ex({ name: "Bulgarian Split Squat", slug: "bulgarian-split-squat" })), true);
  assert.equal(isUnilateral(ex({ name: "Barbell Bench Press" })), false);
  assert.equal(isUnilateral(ex({ name: "Single-Arm Row" })), true);
});

test("isPlyometric / isIsometric: name + category + override", () => {
  assert.equal(isPlyometric(ex({ name: "Box Jump" })), true);
  assert.equal(isPlyometric(ex({ name: "Bench Press" })), false);
  assert.equal(isPlyometric(ex({ name: "Custom", category: "PLYOMETRIC" })), true);
  assert.equal(isIsometric(ex({ name: "Plank", slug: "plank" })), true);
  assert.equal(isIsometric(ex({ name: "Wall Sit" })), true);
  assert.equal(isIsometric(ex({ name: "Back Squat" })), false);
});

test("deriveDifficulty uses the FULL equipment array (not just the first)", () => {
  // First entry is a bodyweight/other marker but the kit also includes a machine.
  const machineMix = ex({ name: "Chest Press", equipment: ["BODYWEIGHT", "MACHINE"] as EquipmentType[], isCompound: false });
  assert.equal(deriveDifficulty(machineMix), "BEGINNER");
  // A heavy free-weight compound is intermediate.
  assert.equal(deriveDifficulty(ex({ name: "Barbell Row", equipment: ["BARBELL", "DUMBBELL"] as EquipmentType[] })), "INTERMEDIATE");
});

test("deriveJointStress considers secondary muscles and full equipment", () => {
  const j = deriveJointStress(ex({ name: "Overhead Press", primaryMuscles: ["SHOULDERS"], secondaryMuscles: ["TRICEPS"], equipment: ["DUMBBELL"] }));
  assert.ok(j.has("shoulder"));
  assert.ok(j.has("elbow"));
});

test("isHighJointRisk flags high-shear / advanced joint loading", () => {
  assert.equal(isHighJointRisk(ex({ name: "Behind the Neck Press", primaryMuscles: ["SHOULDERS"] })), true);
  assert.equal(isHighJointRisk(ex({ name: "Box Jump", category: "PLYOMETRIC" })), true);
  assert.equal(isHighJointRisk(ex({ name: "Seated Cable Row", equipment: ["CABLE"], primaryMuscles: ["LATS"] })), false);
});

test("injuryVerdict blocks the injured prime mover with a Persian reason", () => {
  const bench = ex({ name: "Barbell Bench Press", primaryMuscles: ["CHEST"] });
  const v = injuryVerdict(bench, ["CHEST"]);
  assert.equal(v.level, "blocked");
  assert.ok(v.reasons.some((r) => /[\u0600-\u06FF]/.test(r)), "reason is Persian");
});

test("injuryVerdict blocks high-shear load on the injured joint (shoulder)", () => {
  const btn = ex({ name: "Behind the Neck Press", primaryMuscles: ["SHOULDERS"] });
  const v = injuryVerdict(btn, ["SHOULDER"]);
  assert.equal(v.level, "blocked");
});

test("injuryVerdict downgrades gentler loading to caution (no whole-region strip)", () => {
  // A machine chest press: shoulder involvement as secondary/loading is a caution,
  // not a full block.
  const press = ex({ name: "Chest Press Machine", primaryMuscles: ["CHEST"], equipment: ["MACHINE"], isCompound: false });
  const v = injuryVerdict(press, ["SHOULDER"]);
  assert.notEqual(v.level, "blocked");
});

test("stabilityScore prefers machines over high-shear free-weight unilaterals", () => {
  const machine = ex({ name: "Machine Row", equipment: ["MACHINE"], isCompound: false, primaryMuscles: ["LATS"] });
  const unilateral = ex({ name: "Single-Leg Jump", equipment: ["BODYWEIGHT"], isCompound: false, primaryMuscles: ["QUADRICEPS"] });
  assert.ok(stabilityScore(machine) > stabilityScore(unilateral));
});

test("equipmentSatisfied requires every non-bodyweight item", () => {
  const e = ex({ name: "Lat Pulldown", equipment: ["CABLE", "PULL_UP_BAR"] as EquipmentType[] });
  assert.equal(equipmentSatisfied(e, new Set<EquipmentType>(["CABLE"])), false);
  assert.equal(equipmentSatisfied(e, new Set<EquipmentType>(["CABLE", "PULL_UP_BAR"])), true);
  assert.equal(equipmentSatisfied(ex({ name: "Push-Up", equipment: ["BODYWEIGHT"], isBodyweight: true }), new Set()), true);
});

test("isOlympicLift flags technical weightlifting movements", () => {
  assert.equal(isOlympicLift(ex({ name: "Power Snatch" })), true);
  assert.equal(isOlympicLift(ex({ name: "Clean and Jerk" })), true);
  assert.equal(isOlympicLift(ex({ name: "Overhead Squat" })), true);
  // Slug-only detection.
  assert.equal(isOlympicLift(ex({ name: "Barbell Lift", slug: "power-clean" })), true);
  assert.equal(isOlympicLift(ex({ name: "Barbell Bench Press" })), false);
});

test("isUnorthodox flags off-target dataset entries", () => {
  assert.equal(isUnorthodox(ex({ name: "Smith Machine Crunch" })), true);
  assert.equal(isUnorthodox(ex({ name: "Behind the Back Cable Curl" })), true);
  assert.equal(isUnorthodox(ex({ name: "Barbell Bench Press" })), false);
});
