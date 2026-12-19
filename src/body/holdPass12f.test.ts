// Round 12f (docs/phases/12f.md): the hole's hold and when the dragon has passed (dragonCharge.ts dragonPassed), 11r's
// open point 1. In 3 of the 13 holes of 11r's g3d runs the dragon struck the bot 0.6 to 2.4 s after the hold let it out:
// g3d-fix-1 at 551 s (phase 0, 8 across, its closest 7.3; blows 1.1 and 1.6 s after), g3d-fix-3 at 350 s (phase 0, 7
// across, its closest 7.0; blows 1.9 and 2.4 s after, thrown 22.1) and at 663 s (phase 8 still, 14 across, its closest
// 10.1: the charge had missed its target and came back over the hole; blows 0.6 and 1.1 s after, thrown 9.5, a fall of
// 19.2 into the clutch).
import assert from "node:assert/strict";
import { test } from "node:test";
import { CHARGING, PASSED_FAR, PASS_SETTLE_MS, dragonPassed } from "./dragonCharge";

test("in the charge still the dragon has not passed, however far and whichever way it flies (g3d-fix-3 at 663 s)", () => {
  assert.equal(dragonPassed({ phase: CHARGING, across: 14.2, off: 120, sinceNearestMs: 600 }), false);
  assert.equal(dragonPassed({ phase: CHARGING, across: 40, off: 170, sinceNearestMs: 5000 }), false);
});

test("in the holding pattern at 7 to 8 across a moment after its pass: not yet (g3d-fix-1 at 551 s, g3d-fix-3 at 350 s)", () => {
  assert.equal(dragonPassed({ phase: 0, across: 8, off: 120, sinceNearestMs: 400 }), false);
  assert.equal(dragonPassed({ phase: 0, across: 7.2, off: 150, sinceNearestMs: 300 }), false);
  assert.equal(dragonPassed({ phase: 0, across: 10, off: null, sinceNearestMs: 1000 }), false);
});

test("beyond the push's reach across and going away: passed", () => {
  assert.equal(dragonPassed({ phase: 0, across: PASSED_FAR + 0.5, off: 100, sinceNearestMs: 500 }), true);
  assert.equal(dragonPassed({ phase: 1, across: 30, off: 170, sinceNearestMs: 900 }), true);
  // Beyond it but turning at the bot (a right angle off or less): not by that.
  assert.equal(dragonPassed({ phase: 0, across: PASSED_FAR + 0.5, off: 80, sinceNearestMs: 500 }), false);
});

test("a while after its nearest pass with it no nearer, beyond half the reach: passed; never while it heads back at the bot from near", () => {
  assert.equal(dragonPassed({ phase: 0, across: 9, off: 100, sinceNearestMs: PASS_SETTLE_MS }), true);
  assert.equal(dragonPassed({ phase: 0, across: 9, off: null, sinceNearestMs: PASS_SETTLE_MS + 500 }), true);
  assert.equal(dragonPassed({ phase: 0, across: PASSED_FAR / 2 - 0.5, off: 100, sinceNearestMs: 6000 }), false);
  // Coming back: its course within 60 degrees of the bot, nearer than twice the reach.
  assert.equal(dragonPassed({ phase: 0, across: 20, off: 30, sinceNearestMs: 6000 }), false);
  assert.equal(dragonPassed({ phase: 0, across: PASSED_FAR * 2 + 1, off: 30, sinceNearestMs: 6000 }), true);
});

test("up high (a tower's wait) the charge passing under the bot lets it go as 11r's rule did: within the reach once, going away beyond it", () => {
  assert.equal(dragonPassed({ phase: CHARGING, across: 15, off: 120, sinceNearestMs: 500, high: true, nearestAcross: 12.9 }), true);
  // Not before it came within the reach, nor coming back; and never on the ground (the hole).
  assert.equal(dragonPassed({ phase: CHARGING, across: 20, off: 120, sinceNearestMs: 500, high: true, nearestAcross: 18 }), false);
  assert.equal(dragonPassed({ phase: CHARGING, across: 15, off: 40, sinceNearestMs: 500, high: true, nearestAcross: 12.9 }), false);
  assert.equal(dragonPassed({ phase: CHARGING, across: 15, off: 120, sinceNearestMs: 500, high: false, nearestAcross: 12.9 }), false);
});
