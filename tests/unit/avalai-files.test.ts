import { test } from "node:test";
import assert from "node:assert/strict";

import { buildExerciseCatalogFile, isAvalaiBaseUrl } from "../../lib/avalai-files";
import type { PoolExercise } from "../../lib/program-planner";

function row(id: string, slug: string): PoolExercise {
  return {
    id,
    slug,
    name: `Name ${id}`,
    nameFa: `نام ${id}`,
    primaryMuscles: ["CHEST"],
    secondaryMuscles: [],
    equipment: ["BARBELL"],
    category: "STRENGTH",
    isBodyweight: false,
    isCalisthenics: false,
    isCompound: true,
    isUnilateral: false,
  } as unknown as PoolExercise;
}

test("isAvalaiBaseUrl matches only avalai.ir hosts", () => {
  assert.equal(isAvalaiBaseUrl("https://api.avalai.ir/v1"), true);
  assert.equal(isAvalaiBaseUrl("https://avalai.ir/v1/"), true);
  assert.equal(isAvalaiBaseUrl("https://api.gapgpt.ir/v1"), false);
  assert.equal(isAvalaiBaseUrl("https://notavalai.ir/v1"), false);
  assert.equal(isAvalaiBaseUrl("not a url"), false);
});

test("catalog file is stable regardless of pool order", () => {
  const a = buildExerciseCatalogFile([row("ex2", "b"), row("ex1", "a")]);
  const b = buildExerciseCatalogFile([row("ex1", "a"), row("ex2", "b")]);
  assert.equal(a.contentHash, b.contentHash);
  assert.equal(a.fileName, b.fileName);

  const parsed = JSON.parse(a.content) as {
    availableExercises: unknown[][];
  };
  assert.deepEqual(
    parsed.availableExercises.map((r) => r[0]),
    ["ex1", "ex2"],
  );
});

test("catalog content change produces a new file name", () => {
  const first = buildExerciseCatalogFile([row("ex1", "a")]);
  const second = buildExerciseCatalogFile([row("ex1", "a"), row("ex2", "b")]);
  assert.notEqual(first.contentHash, second.contentHash);
  assert.notEqual(first.fileName, second.fileName);
  assert.ok(first.fileName.endsWith(".json"));
  assert.ok(second.bytes > first.bytes);
});
