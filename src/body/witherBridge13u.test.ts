// Round 13u (docs/phases/13u.md), z13a-s1's fortress bridge without a server: the dead end behind the bot from three wither
// skeletons (deadEnd.ts deadEndBehind, badEndCell), where a rim beside the walls lets them climb in (climbFloorBeside), on the
// fixture 13u-z13a-s1-bridge (server 1's world at the death, read offline), and the lone stand's kit read with the golden
// helmet near its end (caution.ts standGearOf, witherPair.ts WORN_STAND_USES).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { REPLACEABLE } from "./blocks";
import { careGearOf, standGearOf } from "./caution";
import { DEAD_END_KINDS, badEndCell, climbFloorBeside, deadEndBehind, deadEndKnobs } from "./deadEnd";
import { fullKit } from "./plainCrowd";
import { reachableCells } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";
import { WALL_PLANTS, planWalls, type CellLookup } from "./walls";
import { WORN_STAND_USES, witherPairKnobs } from "./witherPair";

const site = siteLookup(readSite("13u-z13a-s1-bridge"));
const lookup: CellLookup = (x, y, z) => {
  const b = site(new Vec3(x, y, z));
  return b ? { name: b.name, boundingBox: b.boundingBox } : null;
};
const wallsClose = (c: { x: number; y: number; z: number }): boolean => planWalls(lookup, c, [], (n) => REPLACEABLE.has(n), (n) => WALL_PLANTS.has(n)).canClose;
const feetOf = (p: { x: number; y: number; z: number }) => ({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });

test("13u: the switches on by default; the dead end is the wither skeletons'", () => {
  assert.equal(deadEndKnobs.walls, true);
  assert.equal(deadEndKnobs.roof, true);
  assert.equal(witherPairKnobs.wornStand, true);
  assert.deepEqual([...DEAD_END_KINDS], ["wither_skeleton"]);
});

test("z13a-s1's flight: the bridge's south stub a dead end of 126 cells behind the bot, its far end short of the lava", () => {
  // The run's moment (-38.3 s): the bot at (458.5, 53, -3677.7), the three north of it on the bridge.
  const here = { x: 458.5, y: 53, z: -3677.7 };
  const group = [{ x: 458.9, y: 53, z: -3681.1 }, { x: 459.5, y: 53, z: -3684.7 }, { x: 458.5, y: 53, z: -3688.2 }];
  const end = deadEndBehind(lookup, here, feetOf(here), group, reachableCells, wallsClose);
  assert.ok(end, "a dead end");
  assert.equal(end.cells, 126);
  assert.deepEqual({ x: end.end.x, y: end.end.y, z: end.end.z }, { x: 458, y: 53, z: -3659 }, "on the deck by the west rim, the lava over the deck two on");
  assert.match(end.why, /a dead end of 126 cells behind the bot, the 3 between it and the way on/);
  // After the first leg (the drill's 4 s: the bot at -3666, they 7 to 11 behind): the same cell, nearer.
  const later = deadEndBehind(lookup, { x: 458.5, y: 53, z: -3666 }, { x: 458, y: 53, z: -3666 }, [{ x: 458.5, y: 53, z: -3672.8 }, { x: 459.5, y: 53, z: -3677 }, { x: 458.5, y: 53, z: -3676.3 }], reachableCells, wallsClose);
  assert.deepEqual(later && { x: later.end.x, z: later.end.z, steps: later.end.steps, cells: later.cells }, { x: 458, z: -3659, steps: 7, cells: 75 });
});

test("no dead end where the bot's side goes on, nor at the stub's end with them at it (no cell left off the lava)", () => {
  // North of them (the crossing and the bridge's north part, more than the pocket's 300 cells): the flight as before.
  const north = { x: 458.5, y: 53, z: -3690 };
  assert.equal(deadEndBehind(lookup, north, feetOf(north), [{ x: 458.5, y: 53, z: -3680 }, { x: 459.5, y: 53, z: -3684 }], reachableCells, wallsClose), null);
  // At the stub's end, they 2 to 6 behind: what is left of it lies by the lava.
  const end = { x: 458.5, y: 53, z: -3657.4 };
  assert.equal(deadEndBehind(lookup, end, feetOf(end), [{ x: 458.5, y: 53, z: -3659.1 }, { x: 459.5, y: 53, z: -3663.3 }, { x: 458.5, y: 53, z: -3662.7 }], reachableCells, wallsClose), null);
  // Open ground: never closed.
  const flat: CellLookup = (_x, y) => (y < 64 ? { name: "netherrack", boundingBox: "block" } : { name: "air", boundingBox: "empty" });
  assert.equal(deadEndBehind(flat, { x: 0.5, y: 64, z: 0.5 }, { x: 0, y: 64, z: 0 }, [{ x: 0.5, y: 64, z: -3.5 }], reachableCells, () => true), null);
});

test("no walls' cell beside the lava nor on a rim's top over the drop", () => {
  assert.match(badEndCell(lookup, { x: 457, y: 54, z: -3655 }) ?? "", /lava beside it/, "the west rim beside the lava over the deck");
  assert.match(badEndCell(lookup, { x: 459, y: 53, z: -3659 }) ?? "", /lava beside it/, "the deck's middle by the lava");
  assert.match(badEndCell(lookup, { x: 457, y: 54, z: -3690 }) ?? "", /a drop beside it/, "the rim's top, open air to the west");
  assert.equal(badEndCell(lookup, { x: 458, y: 53, z: -3659 }), null);
});

test("the rims beside the walls: a floor one over the feet, the climb in over a two-high wall; none on a floor all level", () => {
  assert.match(climbFloorBeside(lookup, { x: 458, y: 53, z: -3659 }) ?? "", /a floor one over the feet at \(457, 54, -36\d\d\)/);
  assert.ok(climbFloorBeside(lookup, { x: 459, y: 53, z: -3690 }), "the deck's middle: the rims two off");
  const flat: CellLookup = (_x, y) => (y < 64 ? { name: "netherrack", boundingBox: "block" } : { name: "air", boundingBox: "empty" });
  assert.equal(climbFloorBeside(flat, { x: 0, y: 64, z: 0 }), null);
  // A corridor with walls three high two off: no floor one over the feet.
  const corridor: CellLookup = (x, y) => (y < 64 || Math.abs(x) >= 2 ? { name: "nether_bricks", boundingBox: "block" } : { name: "air", boundingBox: "empty" });
  assert.equal(climbFloorBeside(corridor, { x: 0, y: 64, z: 0 }), null);
});

type Piece = { name: string; maxDurability: number; durabilityUsed: number };
function botWearing(helmetLeft: number): Bot {
  const slots: Array<Piece | null> = new Array(46).fill(null);
  slots[5] = { name: "golden_helmet", maxDurability: 77, durabilityUsed: 77 - helmetLeft };
  slots[6] = { name: "iron_chestplate", maxDurability: 240, durabilityUsed: 75 };
  slots[7] = { name: "iron_leggings", maxDurability: 225, durabilityUsed: 75 };
  slots[8] = { name: "iron_boots", maxDurability: 195, durabilityUsed: 75 };
  slots[36] = { name: "iron_sword", maxDurability: 250, durabilityUsed: 133 };
  slots[45] = { name: "shield", maxDurability: 336, durabilityUsed: 244 };
  const items = slots.filter((s, i) => s && i >= 9 && i < 45);
  return { inventory: { slots, items: () => items.map((s) => ({ ...s, count: 1 })) }, heldItem: null } as unknown as Bot;
}

test("z13a-s1's lone stand: the golden helmet at 11 of 77 counts in its kit (15 points, the full kit), not in the care's read", () => {
  const run = botWearing(11);
  assert.equal(careGearOf(run).armour, 13, "the care's read: the helmet under 15 % counts for none");
  assert.equal(fullKit(careGearOf(run)), false);
  assert.equal(standGearOf(run, WORN_STAND_USES).armour, 15);
  assert.equal(fullKit(standGearOf(run, WORN_STAND_USES)), true, "the stand's read: the full kit");
  assert.equal(standGearOf(botWearing(4), WORN_STAND_USES).armour, 13, "4 uses left: none in the stand's read either");
  assert.equal(standGearOf(botWearing(40), WORN_STAND_USES).armour, 15, "not worn out: as ever");
});
