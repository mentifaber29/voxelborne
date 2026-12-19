// 18j (docs/phases/18j.md): no rest in a blaze's fire (blazeRest.ts restInBlazeFire).
import assert from "node:assert/strict";
import test from "node:test";
import { BLAZE_REST_RANGE, REST_COVERS, restInBlazeFire } from "./blazeRest";

test("18j restInBlazeFire: the rest after a flight takes cover from the blazes that see the bot, then ends; the line rests", () => {
  const base = { on: true, outOfReach: false, seeing: 3, covers: 0 };
  assert.equal(restInBlazeFire(base), "cover", "z18b-s2's rest at (244.9, 64, 734.7): blazes 16 to 35 off saw it");
  assert.equal(restInBlazeFire({ ...base, on: false }), "rest", "the line: the rest stood there");
  assert.equal(restInBlazeFire({ ...base, seeing: 0 }), "rest", "out of their sight: the meal and the wait as before");
  assert.equal(restInBlazeFire({ ...base, outOfReach: true }), "rest", "a climb's top is never left for it");
  assert.equal(restInBlazeFire({ ...base, covers: REST_COVERS - 1 }), "cover");
  assert.equal(restInBlazeFire({ ...base, covers: REST_COVERS }), "end", "still in their sight after the covers: no rest there");
  assert.equal(BLAZE_REST_RANGE, 48, "a blaze's follow range");
});
