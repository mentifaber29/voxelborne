// Round cube1 (tobyclara2 run 20, docs/phases/cube1.md): a small magma cube on a ledge one up struck the bot at its stand beside a
// magma block; each blow put the bot on the magma, out of the cube's touch and in the sword's reach, and off_magma (first in the
// tick) walked it back into the touch before the swat came: ten blows in 11 s, 20 to 0, the cube never struck. The decision:
// off_magma waits for the swat of the small cube that struck the bot when that swat comes now or is under way (swatFirst).
import assert from "node:assert/strict";
import { test } from "node:test";
import { SWAT_AGAIN_MS, SWAT_WITHIN_MS, swatFirst, swatFirstKnobs, type SwatState } from "./smallCubes";

const small = { name: "magma_cube" };
const medium = { name: "magma_cube", metadata: Object.assign([], { 16: 2 }) as unknown[] };

/** run 20's landing on the magma: the blow 0.55 s before, the cube 2.8 across and in the sword's reach, the hand free, on the ground. */
const landing: SwatState = { hitBy: { id: 20156, t: 10_000 }, now: 10_550, cube: small, dead: false, wanted: false, inReach: true, fighting: false, handBusy: false, sweepsANeutral: false, airborne: false, lastSwat: 0 };

test("cube1 swatFirst: run 20's landing on the magma, the cube in reach: off_magma waits for the swat", () => {
  assert.equal(swatFirst(landing), true);
});

test("cube1 swatFirst: the swat under way (the sword's arming holds the hand, its death not seen yet): still waits", () => {
  assert.equal(swatFirst({ ...landing, handBusy: true, lastSwat: 10_450 }), true, "swatArmed holds the hand for the swap and the arming");
  assert.equal(swatFirst({ ...landing, lastSwat: 10_550 - SWAT_AGAIN_MS + 1 }), true, "swatted just now: its death not at the client yet");
  assert.equal(swatFirst({ ...landing, lastSwat: 10_550 - SWAT_AGAIN_MS }), true, "a swat due again: it comes now");
});

test("cube1 swatFirst: no swat to wait for: off_magma as before", () => {
  assert.equal(swatFirst({ ...landing, inReach: false }), false, "out of the sword's reach");
  assert.equal(swatFirst({ ...landing, airborne: true }), false, "in the air: off_magma does not begin there either");
  assert.equal(swatFirst({ ...landing, handBusy: true }), false, "the hand busy with something else (a block, a meal)");
  assert.equal(swatFirst({ ...landing, handBusy: true, lastSwat: 10_550 - SWAT_AGAIN_MS }), false, "the hand busy long after the swat: not the swat's");
  assert.equal(swatFirst({ ...landing, fighting: true }), false, "a fight holds the bot");
  assert.equal(swatFirst({ ...landing, sweepsANeutral: true }), false, "a neutral in the sweep");
  assert.equal(swatFirst({ ...landing, dead: true }), false, "the cube dead: off the magma");
  assert.equal(swatFirst({ ...landing, cube: undefined, lastSwat: 10_450 }), false, "the cube gone after the swat");
  assert.equal(swatFirst({ ...landing, now: 10_000 + SWAT_WITHIN_MS + 1 }), false, "the blow too long ago");
  assert.equal(swatFirst({ ...landing, hitBy: null }), false, "no blow");
  assert.equal(swatFirst({ ...landing, cube: medium }), false, "a medium cube is the cube fight's (25b's hold)");
  assert.equal(swatFirst({ ...landing, wanted: true }), false, "the cubes wanted: every cube fought");
});

test("cube1 swatFirstKnobs.on off: the line, off_magma never waits for a swat", () => {
  swatFirstKnobs.on = false;
  try {
    assert.equal(swatFirst(landing), false);
    assert.equal(swatFirst({ ...landing, handBusy: true, lastSwat: 10_450 }), false);
  } finally {
    swatFirstKnobs.on = true;
  }
});
