// The blaze cage's emergency by the health's fall (5y): the walls at 8 or less, and up to 14 when the
// last 5 s's loss kept up would take the rest within 10 s; burning alone (about 1 a second; 38 of 5w's 40
// emergencies came burning at 8.2 to 11.9) is the meal's.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CAGE_MEALS_RESERVE, EMERGENCY_FLOOR, EMERGENCY_UP_TO, cageFoodNext, cageFoodStop, emergencyDue } from "./blazeCage";
import { STEW_FREE_SLOTS } from "./food";

test("5y: the emergency by the health's fall, not a fixed 12 while burning", () => {
  // At 8 or less always.
  assert.equal(emergencyDue(EMERGENCY_FLOOR, 0), true);
  assert.equal(emergencyDue(5.1, 0), true);
  // 5w's n3-cage run 2 (R442): 11.5 burning with 4.3 lost in the 5 s before (the fire's own) not;
  // 10.5 with 6.9 lost (the blows and the fire: 13.8 in the next 10 s) yes; 8.3 with 3.8 lost not (a meal).
  assert.equal(emergencyDue(11.5, 4.3), false);
  assert.equal(emergencyDue(10.5, 6.9), true);
  assert.equal(emergencyDue(8.3, 3.8), false);
  // Up to 14: 6 lost in 5 s at 12 (12 in the next 10 s) yes, 5.5 not; at 15 never by the rate.
  assert.equal(emergencyDue(12, 6), true);
  assert.equal(emergencyDue(12, 5.5), false);
  assert.equal(emergencyDue(EMERGENCY_UP_TO, 9), true);
  assert.equal(emergencyDue(15, 20), false);
  assert.equal(emergencyDue(20, 0), false);
});

test("8x: the farming stops for food with the reserve still carried, and says what next (z5h-s8: 14 meals eaten, slain at 6 of 7 rods with none)", () => {
  // Above the reserve it farms on; at it and below it stops (a call does not start).
  assert.equal(cageFoodStop(CAGE_MEALS_RESERVE + 1), null);
  assert.equal(cageFoodStop(14), null);
  assert.match(cageFoodStop(CAGE_MEALS_RESERVE) ?? "", new RegExp(`^food: ${CAGE_MEALS_RESERVE} meals left, ${CAGE_MEALS_RESERVE} kept for the way out and back to the portal$`));
  assert.match(cageFoodStop(0) ?? "", /^food: 0 meals left/);
  // The pearl hunt's way back (4) and the way out of the cage among its blazes.
  assert.ok(CAGE_MEALS_RESERVE >= 4);
  // The words (the owner's word: the rods so far, the food left, get food, a hoglin or the overworld's, then back to this cage).
  const next = cageFoodNext({ rods: 3, rodsWanted: 7, meals: 6, spawner: { x: 1173, y: 74, z: 1781 }, out: true });
  assert.match(next, /^3 of 7 rods, 6 meals left/);
  assert.match(next, /: get food now: mushroom stew \(a brown and a red mushroom, common on the Nether's floor, and a bowl from the planks of a crimson or warped stem; the pack "nether"\), a lone hoglin here \(mc\.gatherFood\(\)\) or the overworld's/);
  assert.match(next, /then come back to this cage \(remembered: the blaze cage at 1173,74,1781\) with more than \d+: mc\.blazeCage\(\{ spawner: \{ x: 1173, y: 74, z: 1781 \} \}\) walks in, closes it and farms on \(the cage stays\)$/);
  assert.doesNotMatch(next, /leave the cage/);
  // The owner's stews: with mushrooms carried, from them, as many as the room allows (no new trip while they last).
  const stews = cageFoodNext({ rods: 3, rodsWanted: 7, meals: 6, spawner: { x: 1173, y: 74, z: 1781 }, out: true, mushrooms: 20 });
  assert.match(stews, new RegExp(`get food now: stews from the 20 pairs of a brown and a red mushroom carried \\(a bowl each: mc\\.craft\\("bowl", n\\) from the planks of a crimson or warped stem, then mc\\.craft\\("mushroom_stew", n\\), which makes room for them as far as it goes and as many as the room allows, ${STEW_FREE_SLOTS} slots kept\\), a lone hoglin`));
  // The owner's answer: the reserve kept as meat, the cage's stews eaten first.
  assert.match(stews, /\(6 kept for the way out and back to the portal, as meat: the cage eats its stews first\)/);
  // Not out by itself: the model's goTo takes it out.
  assert.match(cageFoodNext({ rods: 3, rodsWanted: 7, meals: 6, spawner: { x: 1173, y: 74, z: 1781 }, out: false }), /: leave the cage \(mc\.goTo digs out through its wall\), get food now/);
  // Refused at the start with no spawner given.
  assert.match(cageFoodNext({ rods: 0, rodsWanted: 7, meals: 2, spawner: null }), /then come back to this cage with more than \d+: mc\.blazeCage\(\) walks in/);
});
