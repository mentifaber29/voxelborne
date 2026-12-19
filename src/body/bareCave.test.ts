// Round 8u: an open cave's cell (bareCave.ts caveCellTest) on built worlds and on the place of z5a-s1's death (the
// fixture 8u-z5a-cavern, the fatal walk's stair set back), where a way goes into one (caveOnWay), and the refusal's words.
import assert from "node:assert/strict";
import { test } from "node:test";
import { caveCellTest, caveOnWay, caveStepKnobs, caveWalkWords, stepOutOfWater } from "./bareCave";
import { caveGear } from "./caves";
import type { SealLookup } from "./caveSeal";
import { LEDGE, ORE, POCKET, STAIR, cavernLookup } from "./testing/cavern8u";

const STONE = { name: "stone", boundingBox: "block" };
const AIR = { name: "air", boundingBox: "empty" };
const WATER = { name: "water", boundingBox: "empty" };

/** Stone below y 70 and air above it (the surface), the cells `air` names open, `water` water. */
function world(air: (x: number, y: number, z: number) => boolean, water: (x: number, y: number, z: number) => boolean = () => false): SealLookup {
  return (x, y, z) => (water(x, y, z) ? WATER : y >= 70 || air(x, y, z) ? AIR : STONE);
}

test("the bot's own ways are no cave: a tunnel one wide and two high, a two by two tunnel, a stair, a dug room", () => {
  const tunnel = caveCellTest(world((x, y, z) => z === 0 && y >= 30 && y <= 31 && x >= 0 && x <= 40));
  assert.equal(tunnel(20, 30, 0), false);
  const wide = caveCellTest(world((x, y, z) => z >= 0 && z <= 1 && y >= 30 && y <= 31 && x >= 0 && x <= 40));
  assert.equal(wide(20, 30, 0), false, "17 by 2 by 2 within 8: 68 cells");
  const stair = caveCellTest(world((x, y, z) => z === 0 && x >= 0 && x <= 30 && y >= 50 - x && y <= 52 - x));
  assert.equal(stair(10, 40, 0), false);
  const room = caveCellTest(world((x, y, z) => x >= 0 && x <= 3 && z >= 0 && z <= 3 && y >= 30 && y <= 32));
  assert.equal(room(1, 30, 1), false, "48 cells");
});

test("a cave's cells: a mineshaft's corridor three by three, a cavern, a ravine's floor under the sky below y 56", () => {
  const corridor = caveCellTest(world((x, y, z) => z >= 0 && z <= 2 && y >= 30 && y <= 32 && x >= 0 && x <= 40));
  assert.equal(corridor(20, 30, 1), true, "17 by 9 within 8");
  assert.equal(corridor(20, 30, 0), true, "by the wall: 11 of the 26 round it open");
  const cavern = caveCellTest(world((x, y, z) => Math.hypot(x, y - 30, z) <= 9));
  assert.equal(cavern(0, 25, 0), true);
  // A ravine three wide from y 30 up through the surface (open to the sky): below 56 a cave, at 60 the surface's.
  const ravine = caveCellTest(world((x, y, z) => x >= 0 && x <= 2 && y >= 30 && z >= -20 && z <= 20));
  assert.equal(ravine(1, 31, 0), true);
  assert.equal(ravine(1, 60, 0), false, "under the open sky above 56");
});

test("the surface is no cave, nor water", () => {
  const open = caveCellTest(world(() => false));
  assert.equal(open(0, 71, 0), false, "under the open sky");
  const flooded = caveCellTest(world((x, y, z) => Math.hypot(x, y - 30, z) <= 9 && y > 30, (x, y, z) => Math.hypot(x, y - 30, z) <= 9 && y <= 30));
  assert.equal(flooded(0, 25, 0), false, "water");
  assert.equal(flooded(0, 33, 0), true, "the air over it");
});

test("above y 56 a room under a roof of one or two is the surface's (a house, the test arena's barrier box at y 200); under three or more full blocks of the hill it is a cave", () => {
  const BARRIER = { name: "barrier", boundingBox: "block" };
  // The arena: air 25 by 8 by 25 at y 200, a barrier floor and roof (an outline), the sky round it.
  const arena = caveCellTest((x, y, z) => (Math.abs(x) <= 13 && Math.abs(z) <= 13 && (y === 199 || y === 208) ? BARRIER : y >= 70 ? AIR : STONE));
  assert.equal(arena(0, 200, 0), false);
  // A house of 9 by 4 by 9 at y 71 with a roof two thick.
  const house = caveCellTest((x, y, z) => (Math.abs(x) <= 5 && Math.abs(z) <= 5 && (y === 75 || y === 76) ? STONE : y >= 70 ? AIR : STONE));
  assert.equal(house(0, 71, 0), false);
  // A cavern in a hill: stone up to y 75, the cavern round (0, 62, 0).
  const hill = caveCellTest((x, y, z) => (y >= 76 || Math.hypot(x, y - 62, z) <= 6 ? AIR : STONE));
  assert.equal(hill(0, 60, 0), true);
});

test("z5a-s1's place: the pocket the bot stood in is no cave; the cavern, the mineshaft, the ore's floor and the ledge of 12.86 are", () => {
  const isCave = caveCellTest(cavernLookup());
  assert.equal(isCave(Math.floor(POCKET.x), POCKET.y, Math.floor(POCKET.z)), false, "the pocket");
  assert.equal(isCave(8908, 52, 5127), false, "the bot's shaft from above");
  for (const [x, y, z] of STAIR) assert.equal(isCave(x, y, z), false, `the stair's cell ${x},${y},${z} (rock at the plan)`);
  assert.equal(isCave(8904, 45, 5125), true, "the cavern by the stair's foot");
  assert.equal(isCave(8902, 41, 5124), true, "the mineshaft's floor where the skeleton shot it");
  assert.equal(isCave(ORE.x + 1, ORE.y, ORE.z), true, "beside the ore");
  assert.equal(isCave(ORE.x, ORE.y + 1, ORE.z), true, "over the ore");
  assert.equal(isCave(Math.floor(LEDGE.x), LEDGE.y, Math.floor(LEDGE.z)), true, "the floor block over the cavern (12.86)");
});

test("caveOnWay: from outside a cave its first cell; from in one only a whole way that ends in one", () => {
  const isCave = caveCellTest(cavernLookup());
  // The fatal walk's way as the run's states give it: the stair (rock at the plan), then the cavern, the mineshaft.
  const way = [
    { x: 8907, y: 50, z: 5126 },
    { x: 8906, y: 49, z: 5126 },
    { x: 8905, y: 48, z: 5126 },
    { x: 8904, y: 47, z: 5126 },
    { x: 8903, y: 46, z: 5125 },
    { x: 8904, y: 45, z: 5125 },
    { x: 8902, y: 41, z: 5124 },
    { x: 8912, y: 30, z: 5117 }
  ];
  assert.deepEqual(caveOnWay(way, false, "partial", isCave), { at: { x: 8904, y: 45, z: 5125 }, ends: false });
  assert.equal(caveOnWay(way.slice(0, 5), false, "success", isCave), null, "its own stair only");
  // From the ledge (in the cave): a way to the ore's floor ends in it; a way back up to the pocket does not.
  assert.deepEqual(caveOnWay([{ x: 8915, y: 45, z: 5122 }, { x: 8914, y: 29, z: 5117 }], true, "success", isCave), { at: { x: 8914, y: 29, z: 5117 }, ends: true });
  assert.equal(caveOnWay([{ x: 8915, y: 45, z: 5122 }, { x: 8914, y: 29, z: 5117 }], true, "partial", isCave), null, "not whole yet");
  assert.equal(caveOnWay([{ x: 8910, y: 45, z: 5125 }, { x: 8908, y: 50, z: 5126 }], true, "success", isCave), null, "out to the pocket");
  assert.equal(caveOnWay([], false, "success", isCave), null);
});

const NONE = { head: null, chest: null, legs: null, feet: null };
const BARE = caveGear(NONE, false);
/** 7p's 8 points (an iron chestplate and boots) and a shield: 13, out of full gear since 9d. */
const PART = caveGear({ ...NONE, chest: "iron_chestplate", feet: "iron_boots" }, true);
const FULL = caveGear({ ...NONE, chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" }, true);

test("the refusal's words: the walk, where the cave is, the own tunnels, and what is missing: full gear (by what is carried; 9d), the food, or both", () => {
  const into = caveWalkWords("reach iron_ore at (8913, 29, 5117)", { at: { x: 8904, y: 45, z: 5125 }, ends: false }, { gear: BARE, noFood: false }, { raw_iron: 3, cobblestone: 60, chicken: 3 });
  assert.match(into, /^reach iron_ore at \(8913, 29, 5117\): refused, its way goes into an open cave at \(8904, 45, 5125\)/);
  assert.match(into, /Mine your own tunnels and stairs instead; not into a cave out of full gear: 0 of 18 points/);
  assert.match(into, /get 17 iron more first \(3 of 20 carried\)/);
  assert.doesNotMatch(into, /food/);
  const ends = caveWalkWords("goTo (8913, 29, 5117)", { at: { x: 8914, y: 29, z: 5117 }, ends: true }, { gear: PART, noFood: false }, { iron_ingot: 12 });
  assert.match(ends, /its way ends in the open cave you are in, at \(8914, 29, 5117\)/);
  assert.match(ends, /out of full gear: 13 of 18 points .*iron leggings \(7 iron\) make it 18/);
  assert.match(ends, /you carry 12 iron ingots/);
  // The owner, 2026-11-23: no food, no cave (in full gear or not); mining needs none.
  const hungry = caveWalkWords("goTo (8913, 29, 5117)", { at: { x: 8904, y: 45, z: 5125 }, ends: false }, { gear: FULL, noFood: true }, { iron_ingot: 2 });
  assert.match(hungry, /Mine your own tunnels and stairs instead \(mining needs no food\); not into a cave without food/);
  assert.match(hungry, /mc\.gatherFood\(\)/);
  assert.doesNotMatch(hungry, /full gear/);
  const both = caveWalkWords("goTo (8913, 29, 5117)", { at: { x: 8904, y: 45, z: 5125 }, ends: false }, { gear: BARE, noFood: true }, {});
  assert.match(both, /two things are missing: not into a cave out of full gear: .*; and not into a cave without food/);
});

test("old4b stepOutOfWater: the one step out of the water onto a dry cell of a cave, and no farther; the knob is on (old4c)", () => {
  assert.equal(caveStepKnobs.outOfWater, process.env.CAVE_STEP_OUT?.trim().toLowerCase() !== "off", "on by the owner's word of 2026-12-10 unless CAVE_STEP_OUT=off");
  // z1q-s5's pit (headBlock7i "craft"): the water at y 46 from x -3044 east, the dry step (-3045, 47, -5454) a cave's cell.
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } =>
    y === 46 && x >= -3044 ? { name: "water", boundingBox: "empty" } : y <= 46 ? { name: "stone", boundingBox: "block" } : { name: "air", boundingBox: "empty" };
  const hit = { at: { x: -3045, y: 47, z: -5454 }, ends: false };
  // Afloat over the water (feet 47.1): the node over the water, then the step.
  assert.equal(stepOutOfWater([{ x: -3043.5, y: 47, z: -5453.5 }, { x: -3044.5, y: 47, z: -5453.5 }, { x: -3045, y: 47, z: -5454 }], hit, true, lookup), true);
  // In the water (feet 46.5): swum, then the step.
  assert.equal(stepOutOfWater([{ x: -3043.5, y: 46, z: -5453.5 }, { x: -3043.5, y: 46, z: -5454.5 }, { x: -3044.5, y: 47, z: -5453.5 }, { x: -3044.5, y: 47, z: -5453.5 }], hit, true, lookup), true, "the goal's node twice at the end");
  // No farther: a way that goes on past the dry cell into the cave.
  assert.equal(stepOutOfWater([{ x: -3043.5, y: 46, z: -5453.5 }, { x: -3045, y: 47, z: -5454 }, { x: -3046, y: 47, z: -5454 }], hit, true, lookup), false, "on into the cave");
  // Not from dry ground, nor over dry ground before the cave's cell.
  assert.equal(stepOutOfWater([{ x: -3045, y: 47, z: -5454 }], hit, false, lookup), false, "the walk begins dry");
  assert.equal(stepOutOfWater([{ x: -3043.5, y: 46, z: -5453.5 }, { x: -3047, y: 47, z: -5450 }, { x: -3045, y: 47, z: -5454 }], hit, true, lookup), false, "dry ground crossed first");
  // From in a cave (a way that ends in one) it is no step out.
  assert.equal(stepOutOfWater([{ x: -3045, y: 47, z: -5454 }], { at: hit.at, ends: true }, true, lookup), false);
});
