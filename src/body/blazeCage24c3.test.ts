// Round 24c3 (docs/phases/24c3.md): the build's emergency among the blazes at hand in the spawner's room (24c2's open points 8 to
// 10, 24c's point 6, 5y's item 3). The pure halves of cageAtHandKnobs (blazeCage.ts):
// - `atHand`: a hostile within the sword's reach whose box is in the bot's cell or a cell its walls take there (wallCellsOf, the
//   box test boxInCells) fought before the walls (fightFirst: the build's emergency at its own cell, AT_HAND_MS at most);
// - `meal` (off in 24c3, on since 24c4 by the owner's word: docs/phases/24c4.md): the most saturating meal before the walls,
//   burning at MEAL_FIRST_AT or under with room in the bar (mealBeforeWalls).
import assert from "node:assert/strict";
import { test } from "node:test";
import { AT_HAND_MS, MEAL_FIRST_AT, boxInCells, cageAtHandKnobs, fightFirst, mealBeforeWalls, wallCellsOf } from "./blazeCage";

/** A blaze's box (the game's: 0.6 wide, 1.8 high). */
const BLAZE = { width: 0.6, height: 1.8 };

test("24c3: atHand and ground on by default; 24c4: the meal on too (CAGE24C3=off: the line 186f6f1d; CAGE24C4=off: the meal off)", () => {
  assert.deepEqual(cageAtHandKnobs, { atHand: true, ground: true, meal: true });
  assert.equal(AT_HAND_MS, 4000);
});

test("24c3: the walls' cells round the bot's cell: its column at the feet, the head and over the head, the four sides at the feet and the head, no diagonal", () => {
  const here = { x: -626, y: 56, z: -567 };
  const cells = wallCellsOf(here);
  assert.equal(cells.length, 11);
  const keys = new Set(cells.map((c) => `${c.x},${c.y},${c.z}`));
  for (const k of ["-626,56,-567", "-626,57,-567", "-626,58,-567", "-625,56,-567", "-627,57,-567", "-626,56,-566", "-626,57,-568"]) assert.ok(keys.has(k), k);
  for (const k of ["-625,56,-566", "-627,58,-567", "-626,55,-567", "-624,56,-567"]) assert.ok(!keys.has(k), k);
});

test("24c3: a blaze straddling the bot's cell and the side beside it (this round's d1 rep 1: 0.5 off) is in the walls' cells; one in a diagonal cell, two cells off, or over the cell over the head is not", () => {
  const here = { x: -626, y: 56, z: -567 };
  const cells = wallCellsOf(here);
  // The bot at its cell's middle (-625.5, -566.5), the blaze 0.5 east of it, hovering a little: its box in both cells.
  assert.equal(boxInCells({ x: -625.0, y: 56.3, z: -566.6 }, BLAZE.width, BLAZE.height, cells), true);
  // In the side cell east at the head (24c2's m1 rep 5: 0.9 to 1.3 off).
  assert.equal(boxInCells({ x: -624.5, y: 57.2, z: -566.5 }, BLAZE.width, BLAZE.height, cells), true);
  // Over the head (the roof's cell).
  assert.equal(boxInCells({ x: -625.5, y: 58.4, z: -566.5 }, BLAZE.width, BLAZE.height, cells), true);
  // In the diagonal cell's middle (1.41 off): the walls of the two sides beside it stand between.
  assert.equal(boxInCells({ x: -624.5, y: 56.3, z: -565.5 }, BLAZE.width, BLAZE.height, cells), false);
  // Two cells off east.
  assert.equal(boxInCells({ x: -623.5, y: 56.3, z: -566.5 }, BLAZE.width, BLAZE.height, cells), false);
  // Over the cell over the head (its feet at 59.0 or higher).
  assert.equal(boxInCells({ x: -625.5, y: 59.0, z: -566.5 }, BLAZE.width, BLAZE.height, cells), false);
  // Under the floor (its head at 56.0 or lower).
  assert.equal(boxInCells({ x: -625.5, y: 54.2, z: -566.5 }, BLAZE.width, BLAZE.height, cells), false);
});

test("24c3: the mob at hand fought first only in the build's emergency at the bot's own cell, the knob on, with one in reach in the walls' cells, within AT_HAND_MS", () => {
  const s = { knob: true, building: true, here: true, held: true, ms: 0 };
  assert.equal(fightFirst(s), true);
  assert.equal(fightFirst({ ...s, ms: AT_HAND_MS - 1 }), true);
  assert.equal(fightFirst({ ...s, ms: AT_HAND_MS }), false);
  assert.equal(fightFirst({ ...s, knob: false }), false);
  // The farm's and the rods' end's emergencies (not `building`, or `leaving`): as before.
  assert.equal(fightFirst({ ...s, building: false }), false);
  // 21a's `here` off (CAGE21A=off): the line's corner and its 3 s for each cell, as before.
  assert.equal(fightFirst({ ...s, here: false }), false);
  assert.equal(fightFirst({ ...s, held: false }), false);
});

test("24c3: the meal before the walls (on by default since 24c4) only in the build's emergency, burning at a low health, with room in the bar and food carried", () => {
  const s = { knob: true, building: true, burning: true, health: 3.8, food: 19, hasFood: true };
  assert.equal(MEAL_FIRST_AT, 6);
  assert.equal(mealBeforeWalls(s), true);
  assert.equal(mealBeforeWalls({ ...s, health: MEAL_FIRST_AT }), true);
  // The drill's walls case from 7.2: the walls first kept 7.2 (docs/phases/24c3.md, section 4.3).
  assert.equal(mealBeforeWalls({ ...s, health: 7.2 }), false);
  assert.equal(mealBeforeWalls({ ...s, knob: cageAtHandKnobs.meal }), true);
  assert.equal(mealBeforeWalls({ ...s, knob: false }), false);
  // A full bar takes no meal (17j: the coordinator's review death of 24c2 burned at 20 with no saturation).
  assert.equal(mealBeforeWalls({ ...s, food: 20 }), false);
  assert.equal(mealBeforeWalls({ ...s, burning: false }), false);
  assert.equal(mealBeforeWalls({ ...s, hasFood: false }), false);
  assert.equal(mealBeforeWalls({ ...s, building: false }), false);
});
