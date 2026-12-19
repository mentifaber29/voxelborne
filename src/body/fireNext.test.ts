// old5 (fireNext.ts): a reaction cut by the fire at the feet hands straight to out_of_fire.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FIRE_CUT_WHY, fireNextKnobs, fireNextNow } from "./fireNext";

test("old5: a reaction cut standing in fire, the bot still in it: the tick at once; else, or on the line, not", () => {
  assert.equal(fireNextNow(FIRE_CUT_WHY, true), true);
  assert.equal(fireNextNow(FIRE_CUT_WHY, false), false, "out of the fire by then: the next tick as ever");
  assert.equal(fireNextNow("in lava", true), false, "not this module's cut");
  assert.equal(fireNextNow(undefined, true), false, "not cut");
  fireNextKnobs.now = false;
  try {
    assert.equal(fireNextNow(FIRE_CUT_WHY, true), false, "the line");
  } finally {
    fireNextKnobs.now = true;
  }
});
