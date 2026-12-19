// Round 24c4 (docs/phases/24c4.md): the owner's word of 2026-12-08 on 24c3's question ("Regarding the burning and the eating,
// switch it on"): the meal before the build's emergency's walls while burning at 6 or under is on (cageAtHandKnobs.meal), and the
// emergency's walk to its stand after it holds (cageStepWalkKnobs.shieldDown: the shield down and the hand held for that walk,
// raised again at its end). The pure half: standWalkShieldDown.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MEAL_FIRST_AT, cageAtHandKnobs, cageStepWalkKnobs, mealBeforeWalls, standWalkShieldDown } from "./blazeCage";

test("24c4: the meal before the walls and the walk with the shield down on by default (CAGE24C4=off: the line 7f651a3b)", () => {
  assert.equal(cageAtHandKnobs.meal, true);
  assert.deepEqual(cageStepWalkKnobs, { shieldDown: true });
  // The owner's case: burning at 6 or under with room in the bar (24c3's w2: from 3.8 to 4.0, the bar at 19).
  assert.equal(mealBeforeWalls({ knob: cageAtHandKnobs.meal, building: true, burning: true, health: 4.0, food: 19, hasFood: true }), true);
  // Otherwise "wall in, heal, build on" as before: over 6, or not burning.
  assert.equal(mealBeforeWalls({ knob: cageAtHandKnobs.meal, building: true, burning: true, health: MEAL_FIRST_AT + 0.5, food: 19, hasFood: true }), false);
  assert.equal(mealBeforeWalls({ knob: cageAtHandKnobs.meal, building: true, burning: false, health: 4.0, food: 19, hasFood: true }), false);
});

test("24c4: the emergency's walk to its stand with the shield down only in the build's emergency at the bot's own cell, the knob on, a walk wanted", () => {
  const s = { knob: true, building: true, ownCell: true, there: false };
  assert.equal(standWalkShieldDown(s), true);
  assert.equal(standWalkShieldDown({ ...s, knob: false }), false);
  // The farm's and the rods' end's emergencies (not `building`, or `leaving`): their walks as before.
  assert.equal(standWalkShieldDown({ ...s, building: false }), false);
  // 21a's `here` off (CAGE21A=off) or the rods' end's stand with a way out: the line's walk.
  assert.equal(standWalkShieldDown({ ...s, ownCell: false }), false);
  // At its stand's middle already: no walk, the shield as it is.
  assert.equal(standWalkShieldDown({ ...s, there: true }), false);
});
