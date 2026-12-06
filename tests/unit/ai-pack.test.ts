import { test } from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_PACK_SLOTS,
  DEFAULT_PACK_PRICE_TOMAN,
  normalizePackSlots,
  normalizePackPriceToman,
} from "../../lib/ai-pack";

test("pack defaults are 2 slots and 30,000 Toman", () => {
  assert.equal(DEFAULT_PACK_SLOTS, 2);
  assert.equal(DEFAULT_PACK_PRICE_TOMAN, 30000);
});

test("normalizePackSlots accepts valid integers and clamps to 1..10", () => {
  assert.equal(normalizePackSlots(3), 3);
  assert.equal(normalizePackSlots("4"), 4);
  assert.equal(normalizePackSlots(10), 10);
  assert.equal(normalizePackSlots(50), 10);
  assert.equal(normalizePackSlots(2.9), 2);
});

test("normalizePackSlots falls back to default for invalid input", () => {
  assert.equal(normalizePackSlots(undefined), DEFAULT_PACK_SLOTS);
  assert.equal(normalizePackSlots(null), DEFAULT_PACK_SLOTS);
  assert.equal(normalizePackSlots(NaN), DEFAULT_PACK_SLOTS);
  assert.equal(normalizePackSlots("abc"), DEFAULT_PACK_SLOTS);
  assert.equal(normalizePackSlots(0), DEFAULT_PACK_SLOTS);
  assert.equal(normalizePackSlots(-3), DEFAULT_PACK_SLOTS);
});

test("normalizePackPriceToman keeps non-negative integers and rounds", () => {
  assert.equal(normalizePackPriceToman(45000), 45000);
  assert.equal(normalizePackPriceToman("20000"), 20000);
  assert.equal(normalizePackPriceToman(0), 0);
  assert.equal(normalizePackPriceToman(1500.6), 1501);
});

test("normalizePackPriceToman falls back to default for invalid input", () => {
  assert.equal(normalizePackPriceToman(undefined), DEFAULT_PACK_PRICE_TOMAN);
  assert.equal(normalizePackPriceToman(null), DEFAULT_PACK_PRICE_TOMAN);
  assert.equal(normalizePackPriceToman(NaN), DEFAULT_PACK_PRICE_TOMAN);
  assert.equal(normalizePackPriceToman("abc"), DEFAULT_PACK_PRICE_TOMAN);
  assert.equal(normalizePackPriceToman(-1), DEFAULT_PACK_PRICE_TOMAN);
});
