// Round 14u (witherThree.ts, docs/phases/14u.md): the owner's answers to three wither skeletons as arms, each a pure decision.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Vec3 } from "vec3";
import { climbFloorBeside } from "./deadEnd";
import type { EntityInfo } from "./observe";
import { readDanger } from "./reflexes";
import { shieldKind } from "./shield";
import { readSite, siteLookup } from "./testing/siteFixture";
import { edgeWallKnobs, planWalls, roofOf, roofStepOf } from "./walls";
import { WITHER_THREE_MOST, deadEndPillarWanted, witherThreeKnobs, witherThreePillars, witherThreeStands } from "./witherThree";

let nextId = 1;
const info = (name: string, distance: number): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance });
const kindOf = (e: EntityInfo) => shieldKind({ name: e.name });
const all = (): boolean => true;
const knobsWere = { ...witherThreeKnobs };
const W = "wither_skeleton";

afterEach(() => {
  Object.assign(witherThreeKnobs, knobsWere);
});

test("14u stand: three wither skeletons alone in the full kit fought (the knob on), not four, not with a shooter, not less than the full kit", () => {
  witherThreeKnobs.stand = true;
  assert.equal(WITHER_THREE_MOST, 3);
  assert.equal(witherThreeStands([W, W, W], 3, 0, true), true);
  assert.equal(witherThreeStands([W, W], 3, 0, true), true, "two at hand, the third within 16");
  assert.equal(witherThreeStands([W, W], 2, 0, true), false, "a pair: 10p's");
  assert.equal(witherThreeStands([W, W, W], 4, 0, true), false, "a fourth within 16");
  assert.equal(witherThreeStands([W, W, "blaze"], 3, 1, true), false, "a blaze in sight");
  assert.equal(witherThreeStands([W, W, W], 3, 0, false), false, "less than the full kit (12x's stone sword is not it)");
  witherThreeKnobs.stand = false;
  assert.equal(witherThreeStands([W, W, W], 3, 0, true), false, "the knob off: the line");
});

test("14u standEdge: no stand where the bot's cell has a drop or lava beside it (the knob on), the stand there with it off", () => {
  witherThreeKnobs.stand = true;
  witherThreeKnobs.standEdge = true;
  assert.equal(witherThreeStands([W, W, W], 3, 0, true, null), true);
  assert.equal(witherThreeStands([W, W, W], 3, 0, true, "a drop beside it at (440, 72, -2104)"), false, "z13n-s6's rim");
  witherThreeKnobs.standEdge = false;
  assert.equal(witherThreeStands([W, W, W], 3, 0, true, "a drop beside it at (440, 72, -2104)"), true);
});

test("14u stand in the group read: three wither skeletons at health 20 in the full kit no flight with the knob, the flight without", () => {
  const three = (): EntityInfo[] => [info(W, 2), info(W, 3.5), info(W, 5)];
  const state = { health: 20, burning: false, withering: false, fullKit: true };
  witherThreeKnobs.stand = false;
  assert.equal(readDanger(three(), kindOf, all, all, state).flee, true, "the line: 3 of the need 3");
  witherThreeKnobs.stand = true;
  assert.equal(readDanger(three(), kindOf, all, all, state).flee, false, "the stand");
  assert.equal(readDanger(three(), kindOf, all, all, { ...state, fullKit: false }).flee, true, "no full kit");
  assert.equal(readDanger([...three(), info(W, 9)], kindOf, all, all, state).flee, true, "four");
  assert.equal(readDanger([...three(), info("blaze", 9)], kindOf, all, all, state).flee, true, "a blaze in sight");
  // The stand's kit as 13u's lone stand reads it (threeKit, given by the reflexes): a golden helmet worn under 15 % but with 5
  // uses left keeps the stand, though the care's read (fullKit) has it as none.
  assert.equal(readDanger(three(), kindOf, all, all, { ...state, fullKit: false, threeKit: true }).flee, false, "a worn helmet, the stand's read");
  assert.equal(readDanger(three(), kindOf, all, all, { ...state, fullKit: true, threeKit: false }).flee, true, "the stand's read says no");
});

test("14u pillar: the group's flight from more than a pair of wither skeletons alone goes up first (the knob on)", () => {
  witherThreeKnobs.pillar = true;
  const g = (...names: string[]) => names.map((name) => ({ name }));
  assert.equal(witherThreePillars(g(W, W, W)), true);
  assert.equal(witherThreePillars(g(W, W, W, W)), true, "four");
  assert.equal(witherThreePillars(g(W, W)), false, "a pair");
  assert.equal(witherThreePillars(g(W, W, "blaze")), false, "a blaze with them");
  assert.equal(witherThreePillars(g(W, W, W), { wave: true }), false, "a wave's flight");
  witherThreeKnobs.pillar = false;
  assert.equal(witherThreePillars(g(W, W, W)), false, "the knob off: the line");
});

test("14u walls: the dead end's walls in place of 14k's pillar (the knob on)", () => {
  witherThreeKnobs.walls = false;
  assert.equal(deadEndPillarWanted(true), true, "the line: 14k's pillar");
  assert.equal(deadEndPillarWanted(false), false);
  witherThreeKnobs.walls = true;
  assert.equal(deadEndPillarWanted(true), false, "the walls");
});

// z14g-s1's first wither flight (the fixture 14u-z14g-s1-walkway, server 1's world copy at the death, 80 s later): the two blocks
// the three stood on (dug by the walk out) and the open west side (the run's wall stood) set back as at the flight's start.
const Z14G = siteLookup(readSite("14u-z14g-s1-walkway"));
const PATCHES = new Map<string, { name: string; boundingBox: string }>([
  ["1478,67,1364", { name: "basalt", boundingBox: "block" }],
  ["1478,67,1365", { name: "basalt", boundingBox: "block" }],
  ["1477,66,1363", { name: "air", boundingBox: "empty" }]
]);
const z14g = (x: number, y: number, z: number) => PATCHES.get(`${x},${y},${z}`) ?? Z14G(new Vec3(x, y, z));
const FEET = { x: 1478, y: 66, z: 1363 };
const replaceable = (n: string): boolean => ["air", "cave_air", "void_air"].includes(n);

// 27b (docs/phases/27b.md): the north side over a drop now a helper under its edge and the two on it (was "north over a drop"); the
// run's reading with the helper off.
test("14u z14g-s1: the pocket reads as the run's walls (west 2, south 1, north over a drop); the cell over the head open, no face for a roof but a wall's top", () => {
  assert.equal(planWalls(z14g, FEET, [], replaceable).why, "west 2 to place, south 1 to place, north over a drop, 3 to place (a helper under its edge first)");
  edgeWallKnobs.helper = false;
  try {
    assert.equal(planWalls(z14g, FEET, [], replaceable).why, "west 2 to place, south 1 to place, north over a drop", "the line");
  } finally {
    edgeWallKnobs.helper = true;
  }
  assert.equal(roofOf(z14g, FEET, [], replaceable), null);
  assert.deepEqual(roofStepOf(z14g, FEET, [], replaceable), { x: 1479, y: 68, z: 1363, side: "east" });
});

test("14u roof: a floor two over the feet two off (z14g-s1: the blocks the three stood on) asks for 13u's roof with the knob, not without", () => {
  witherThreeKnobs.roof = false;
  assert.equal(climbFloorBeside(z14g, FEET), null, "the line: only a floor one over the feet");
  witherThreeKnobs.roof = true;
  assert.match(climbFloorBeside(z14g, FEET) ?? "", /a floor two over the feet/);
  // Flat open ground: nothing two over the feet beside it.
  const flat = (x: number, y: number, z: number) => (y < 64 ? { name: "stone", boundingBox: "block" } : { name: "air", boundingBox: "empty" });
  assert.equal(climbFloorBeside(flat, { x: 0, y: 64, z: 0 }), null);
  // A corridor two high (a ceiling over the head): the floor two over is under the ceiling, no room on it.
  const corridor = (x: number, y: number, z: number) => (y < 64 || y >= 66 || Math.abs(x) >= 2 ? { name: "nether_bricks", boundingBox: "block" } : { name: "air", boundingBox: "empty" });
  assert.equal(climbFloorBeside(corridor, { x: 0, y: 64, z: 0 }), null);
});
