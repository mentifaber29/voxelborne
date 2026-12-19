// Round 21e (docs/phases/21e.md, floodClimb.ts): z21d's climb into a flooded cave, on its place (the fixture 21e-z21d-shaft: z21d's
// seed as it generates, the run's strip mine at y 16 and 17). The pure halves: the water the climb meets and whether it lies under
// cover, the seal's spot over the head, the ways sideways out of the shaft, and the dig the walk's own rule let through.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { climbDigRule, floodMet, floodOver, sealSpots, setClimbing, sideWays, swimmingIn, underCover, waterBesideDig, floodClimbKnobs, type FloodCell, type FloodLookup } from "./floodClimb";
import { holdsWater } from "./breathing";
import { readSite, siteLookup } from "./testing/siteFixture";

const SITE = siteLookup(readSite("21e-z21d-shaft"));
const k = (x: number, y: number, z: number): string => `${x},${y},${z}`;
const AIR = SITE(new Vec3(-203, 70, -183));
const COBBLE = { name: "cobblestone", boundingBox: "block", hardness: 2, getProperties: () => ({}) };
const FALLING = { name: "water", boundingBox: "empty", hardness: 100, getProperties: () => ({ level: 8 }) };

/** The place with cells changed (`air`, `cobble`, `fall`: falling water). */
function placeWith(changes: Record<string, "air" | "cobble" | "fall">): FloodLookup {
  return (p) => {
    const c = changes[k(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))];
    if (c === "air") return AIR as FloodCell;
    if (c === "cobble") return COBBLE;
    if (c === "fall") return FALLING;
    return SITE(p) as FloodCell;
  };
}

/** The run at 21.6 min: the tower at (-203, 17..31, -183), the walk on a column south at (-203, 33..35, -182) (feet 34, head 35). */
const CLIMB: Record<string, "air" | "cobble" | "fall"> = {
  [k(-203, 16, -183)]: "cobble",
  ...Object.fromEntries(Array.from({ length: 15 }, (_, i) => [k(-203, 17 + i, -183), "cobble" as const])),
  [k(-203, 32, -183)]: "air",
  [k(-203, 33, -183)]: "air",
  [k(-203, 34, -183)]: "air",
  [k(-203, 33, -182)]: "cobble",
  [k(-203, 34, -182)]: "air",
  [k(-203, 35, -182)]: "air"
};
const FEET = { x: -202.5, y: 34, z: -181.5 };

test("21e: z21d's dig under the waterlogged glow lichen on the flooded cave's floor: no water block beside it (the plugin's rule let it through), but a block that holds water over it", () => {
  const at = new Vec3(-203, 36, -182);
  assert.equal(SITE(at)?.name, "stone");
  const over = SITE(at.offset(0, 1, 0));
  assert.equal(over?.name, "glow_lichen");
  assert.equal(over?.getProperties().waterlogged, true);
  // mineflayer-pathfinder's dontCreateFlow looks for a water or lava block over it and on its four sides: none.
  const sides = [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].map(([dx, dy, dz]) => SITE(at.offset(dx, dy, dz))?.name);
  assert.ok(!sides.includes("water") && !sides.includes("lava"), sides.join(","));
  assert.equal(waterBesideDig(SITE as FloodLookup, at), true);
  // The block under it, and the shaft's top below: nothing that holds water touches them.
  assert.equal(waterBesideDig(SITE as FloodLookup, new Vec3(-203, 35, -182)), false);
  assert.equal(waterBesideDig(SITE as FloodLookup, new Vec3(-203, 34, -183)), false);
});

test("21e: the climb's dig rule refuses that dig only while a climb is under way and with the knob on", () => {
  const bot = { blockAt: (p: Vec3) => SITE(p) } as never;
  const rule = climbDigRule(bot);
  const block = { position: new Vec3(-203, 36, -182) };
  assert.equal(rule(block), 0);
  setClimbing(bot, true);
  try {
    assert.equal(rule(block), 100);
    assert.equal(rule({ position: new Vec3(-203, 35, -182) }), 0);
    floodClimbKnobs.waterlogged = false;
    assert.equal(rule(block), 0);
  } finally {
    floodClimbKnobs.waterlogged = true;
    setClimbing(bot, false);
  }
  assert.equal(rule(block), 0);
});

test("21e: dry in the shaft nothing is met; the lichen's water come down over the head is met, under the cave's cover", () => {
  const dry = placeWith(CLIMB);
  assert.equal(floodOver(dry, FEET), null);
  assert.equal(floodMet(dry, FEET), null);
  const flooded = placeWith({ ...CLIMB, [k(-203, 36, -182)]: "fall" });
  assert.deepEqual(floodOver(flooded, FEET), new Vec3(-203, 36, -182));
  assert.equal(underCover(flooded, new Vec3(-203, 36, -182)), true);
  assert.match(floodMet(flooded, FEET) ?? "", /water over the climb at \(-203, 36, -182\)/);
  // Also with the water in the head's cell (it ran on down).
  const deeper = placeWith({ ...CLIMB, [k(-203, 36, -182)]: "fall", [k(-203, 35, -182)]: "fall" });
  assert.ok(floodMet(deeper, FEET));
});

test("21e: water under the open sky is not a flooded cave (6t: a climb that comes up into a sea swims out)", () => {
  const sea: FloodLookup = (p) => (p.y <= 50 ? (COBBLE as FloodCell) : p.y <= 62 ? ({ name: "water", boundingBox: "empty", getProperties: () => ({ level: 0 }) } as FloodCell) : (AIR as FloodCell));
  assert.equal(underCover(sea, new Vec3(0, 52, 0)), false);
  assert.equal(floodMet(sea, { x: 0.5, y: 51, z: 0.5 }), null);
  // The same sea with a roof over its air (an underground lake): 21e's line under cover; 21e3 (the owner's word): air over the
  // water's top, swum up, not a flooded cave.
  const lake: FloodLookup = (p) => (p.y === 70 ? (COBBLE as FloodCell) : sea(p));
  assert.equal(underCover(lake, new Vec3(0, 52, 0)), false);
  assert.equal(floodMet(lake, { x: 0.5, y: 51, z: 0.5 }), null);
  floodClimbKnobs.airOver = false;
  try {
    assert.equal(underCover(lake, new Vec3(0, 52, 0)), true);
  } finally {
    floodClimbKnobs.airOver = true;
  }
});

test("21e3: only water with no air over its top is a flooded cave: up to a roof, to a slab, all water; air, leaves, unloaded are not", () => {
  const WATER = { name: "water", boundingBox: "empty", getProperties: () => ({ level: 0 }) } as FloodCell;
  const pool = (top: number, over: FloodCell): FloodLookup => (p) => (p.y <= 50 ? (COBBLE as FloodCell) : p.y <= top ? WATER : p.y === top + 1 ? over : (AIR as FloodCell));
  // Its water right up to the stone (z21d's cave): under cover.
  assert.equal(underCover(pool(62, COBBLE as FloodCell), new Vec3(0, 52, 0)), true);
  assert.equal(underCover(pool(62, { name: "stone_slab", boundingBox: "block" } as FloodCell), new Vec3(0, 52, 0)), true);
  // Air over the top (a sea, a lake), a leaf (the sky shows through), the world not loaded there: not.
  assert.equal(underCover(pool(62, AIR as FloodCell), new Vec3(0, 52, 0)), false);
  assert.equal(underCover(pool(62, { name: "oak_leaves", boundingBox: "block" } as FloodCell), new Vec3(0, 52, 0)), false);
  assert.equal(underCover(pool(62, null), new Vec3(0, 52, 0)), false);
  // Water 200 up (no air within reach of a swim): under cover.
  const deep: FloodLookup = (p) => (p.y <= 50 ? (COBBLE as FloodCell) : WATER);
  assert.equal(underCover(deep, new Vec3(0, 52, 0)), true);
  // The climb's water met under a lake's air: no rule (6t's swim).
  assert.equal(floodMet(pool(62, AIR as FloodCell), { x: 0.5, y: 50.95, z: 0.5 }), null);
});

test("21e: the opening is closed where the climb came from: the water's cell over the head, set against the shaft's rock", () => {
  const flooded = placeWith({ ...CLIMB, [k(-203, 36, -182)]: "fall" });
  const spots = sealSpots(flooded, FEET);
  assert.equal(spots.length, 1);
  assert.deepEqual(spots[0].cell, new Vec3(-203, 36, -182));
  assert.equal(flooded(spots[0].against)?.boundingBox, "block");
  assert.deepEqual(spots[0].against.plus(spots[0].face), spots[0].cell);
  // Dry over the head: nothing to close.
  assert.deepEqual(sealSpots(placeWith(CLIMB), FEET), []);
});

test("21e: the ways sideways out of the shaft never into or beside water, away from the cave first", () => {
  const sealed = placeWith({ ...CLIMB, [k(-203, 36, -182)]: "cobble" });
  const ways = sideWays(sealed, FEET);
  assert.ok(ways.length > 0, "a way");
  for (const w of ways) {
    const own = new Set([...w.dig, ...Array.from({ length: w.down + 2 }, (_, i) => new Vec3(-203, 35 - i, -182))].map((c) => `${c.x},${c.y},${c.z}`));
    for (const c of w.dig) {
      assert.equal(holdsWater(sealed(c) as never), false);
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]]) {
        const n = c.offset(dx, dy, dz);
        if (!own.has(`${n.x},${n.y},${n.z}`)) assert.equal(holdsWater(sealed(n) as never), false, `water beside ${c} at ${n}`);
      }
    }
    assert.equal(sealed(w.stand.offset(0, -1, 0))?.boundingBox, "block", "a floor under the stand");
  }
  // West 2 at the feet's level lies under the cave's water at (-205, 36, -182): not 2 that way there.
  assert.ok(!ways.some((w) => w.down === 0 && w.dir[0] === -1 && w.steps === 2));
  // The feet's level first, then away from the water.
  for (let i = 1; i < ways.length; i++) assert.ok(ways[i - 1].down < ways[i].down || (ways[i - 1].down === ways[i].down && ways[i - 1].clear >= ways[i].clear));
  assert.equal(ways[0].down, 0);
  // A column where water was met is not gone back to.
  const first = ways[0];
  assert.ok(!sideWays(sealed, FEET, [{ x: first.stand.x, z: first.stand.z }]).some((w) => w.stand.equals(first.stand)));
});

test("21e: right under the cave's floor no side goes at the head's level (water over every cell beside the head): down the own shaft first, then sideways", () => {
  const STONE = { name: "stone", boundingBox: "block", hardness: 1.5, getProperties: () => ({}) };
  const SOURCE = { name: "water", boundingBox: "empty", hardness: 100, getProperties: () => ({ level: 0 }) };
  // Rock to 36, the cave's water 37 to 39, rock over it; the shaft at (0, ·, 0) open at 35 and 36 (the bot: feet 35, head 36).
  const cave: FloodLookup = (p) => {
    const x = Math.floor(p.x), y = Math.floor(p.y), z = Math.floor(p.z);
    if (x === 0 && z === 0 && (y === 35 || y === 36)) return AIR as FloodCell;
    if (y >= 37 && y <= 39) return SOURCE;
    return STONE;
  };
  const feet = { x: 0.5, y: 35, z: 0.5 };
  assert.equal(sideWays(cave, feet, [], 0).length, 0, "none at the head's level");
  const ways = sideWays(cave, feet);
  assert.ok(ways.length > 0);
  assert.ok(ways.every((w) => w.down >= 1));
  const first = ways[0];
  assert.equal(first.down, 1);
  assert.deepEqual(first.dig[0], new Vec3(0, 34, 0), "the own floor dug first");
  assert.equal(first.stand.y, 34);
  assert.equal(cave(first.stand.offset(0, -1, 0))?.boundingBox, "block", "a floor under the stand");
  // No way down past a drop: with nothing under the floor's cell no way goes down.
  const overDrop: FloodLookup = (p) => (Math.floor(p.x) === 0 && Math.floor(p.z) === 0 && Math.floor(p.y) <= 33 ? (AIR as FloodCell) : cave(p));
  assert.equal(sideWays(overDrop, feet).filter((w) => w.down > 0 && w.stand.x === 0 && w.stand.z === 0).length, 0);
  assert.ok(sideWays(overDrop, feet).every((w) => w.down === 0 || overDrop(w.stand.offset(0, -1, 0))?.boundingBox === "block"));
});

test("21e: a lake under a ceiling the walk went into is not water let in over the climb (the bot swims in it: standing water at its feet)", () => {
  // The react arm's rep (2026-12-06): the climb's stage walked into the lake at (-203, 49..55, -167) under the sandstone at 59.
  const lakeFeet = { x: -202.5, y: 52, z: -166.5 };
  assert.equal(SITE(new Vec3(-203, 52, -167))?.name, "water");
  assert.equal(SITE(new Vec3(-203, 59, -167))?.name, "sandstone");
  assert.ok(floodOver(SITE as FloodLookup, lakeFeet));
  assert.equal(swimmingIn(SITE as FloodLookup, lakeFeet), true);
  assert.equal(floodMet(SITE as FloodLookup, lakeFeet), null);
  // Water running down a dug shaft onto the feet is still met.
  const running = placeWith({ ...CLIMB, [k(-203, 36, -182)]: "fall", [k(-203, 35, -182)]: "fall", [k(-203, 34, -182)]: "fall" });
  assert.equal(swimmingIn(running, FEET), false);
  assert.ok(floodMet(running, FEET));
});
