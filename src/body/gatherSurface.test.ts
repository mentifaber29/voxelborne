// Round gf1 (docs/phases/gf1.md): the pure parts of the rule that keeps mc.gatherFood's walks at the surface: which cell is
// below the surface (under cover or low), which planned way goes there, the height of a leg's end at a column, and prey
// below the surface not chosen.
import assert from "node:assert/strict";
import { test } from "node:test";
import { preyOrder, type PreySeen } from "./gatherFood";
import { LEG_RISE, SURFACE_ROOF, belowSurfaceTest, feetCell, roofBlock, roofLine, surfaceEnd, walkBelowTest, watchOwnDigs, wayBelow, cellKey, type SurfaceLookup } from "./gatherSurface";

const FULL = (name: string) => ({ name, boundingBox: "block" });
const AIR = { name: "air", boundingBox: "empty" };

/** A world of columns: each `x,z` a map of heights to block names; air elsewhere, stone at 63 and under (the ground). */
function worldOf(columns: Record<string, Record<number, string>>): SurfaceLookup {
  return (x, y, z) => {
    const name = columns[`${x},${z}`]?.[y];
    if (name) return name === "air" ? AIR : FULL(name);
    return y <= 63 ? FULL("stone") : AIR;
  };
}

test("gf1: a roof is a full block that is no tree part", () => {
  assert.equal(roofBlock(FULL("stone")), true);
  assert.equal(roofBlock(FULL("dirt")), true);
  assert.equal(roofBlock(FULL("oak_leaves")), false);
  assert.equal(roofBlock(FULL("spruce_log")), false);
  assert.equal(roofBlock(AIR), false);
  assert.equal(roofBlock(null), false);
});

test("gf1: the roof line of a column is its SURFACE_ROOF-th roofing block from the top down", () => {
  assert.equal(SURFACE_ROOF, 3);
  const world = worldOf({ "0,0": { 80: "stone", 81: "stone", 82: "stone" } });
  assert.equal(roofLine(world, 0, 0, 120, 56), 80);
  // Open sky to the ground: the line is in the ground under the feet.
  assert.equal(roofLine(world, 5, 5, 120, 56), 61);
  assert.equal(roofLine(() => AIR, 0, 0, 120, 56), -Infinity);
});

test("gf1: a cell under three blocks of rock is below the surface, under two or in the open it is not", () => {
  const world = worldOf({
    "0,0": { 70: "stone", 71: "stone", 72: "stone" },
    "1,0": { 70: "stone", 71: "stone" },
    "2,0": { 70: "oak_leaves", 71: "oak_leaves", 72: "oak_log", 73: "oak_leaves" },
    "3,0": { 90: "stone", 91: "stone", 92: "stone" }
  });
  const below = belowSurfaceTest(world, 130);
  assert.equal(below(0, 64, 0), true, "a cave under three of rock");
  assert.equal(below(1, 64, 0), false, "under an overhang of two");
  assert.equal(below(2, 64, 0), false, "under a tree");
  assert.equal(below(5, 64, 0), false, "under the open sky");
  // On top of the roof itself: open again.
  assert.equal(below(0, 73, 0), false, "on the rock's top");
  // A cell high in a cliff's cave mouth: covered.
  assert.equal(below(3, 80, 0), true, "under the cliff's rock");
  assert.equal(below(3, 88, 0), true, "right under the rock, the head's cell free");
  assert.equal(below(3, 93, 0), false, "on the cliff's top");
});

test("gf1: a cell lower than OUTSIDE_FROM_Y is below the surface under the open sky too (a ravine's floor)", () => {
  const below = belowSurfaceTest(() => AIR, 130);
  assert.equal(below(0, 55, 0), true);
  assert.equal(below(0, 34, 0), true);
  assert.equal(below(0, 56, 0), false);
});

test("gf1: a walk goes below the surface into a cave's open cell under cover, not through rock it digs (the bot's own stair)", () => {
  // A block of rock 11 high, 65 to 75, on the ground at 63 (6n's below-ground test): the stair dug down inside it is the
  // bot's own; a cave's air under three of rock and any cell under y 56 are below the surface.
  const rock: Record<number, string> = {};
  for (let y = 65; y <= 75; y++) rock[y] = "stone";
  const world = worldOf({ "0,0": rock, "1,0": { ...rock, 66: "air", 67: "air" }, "2,0": { 70: "stone", 71: "stone", 72: "stone" } });
  const walk = walkBelowTest(world, 140);
  assert.equal(belowSurfaceTest(world, 140)(0, 66, 0), true, "under the rock by the cover alone");
  assert.equal(walk(0, 66, 0), false, "a cell of rock the walk digs through");
  assert.equal(walk(1, 66, 0), true, "a hollow in the rock, open now");
  assert.equal(walk(2, 64, 0), true, "a cave mouth's air under three of rock");
  assert.equal(walk(5, 64, 0), false, "under the open sky");
  assert.equal(walk(0, 55, 0), true, "under y 56 whatever the cell holds");
  assert.equal(walk(5, 40, 0), true, "a ravine's floor");
});

test("gf1: a cell of rock the walk has dug stays its own when the plugin plans again", () => {
  const cells = new Map<string, string>();
  for (let y = 65; y <= 75; y++) cells.set(`0,${y},0`, "stone");
  cells.set("1,66,0", "air");
  for (let y = 67; y <= 75; y++) cells.set(`1,${y},0`, "stone");
  const world: SurfaceLookup = (x, y, z) => {
    const name = cells.get(`${x},${y},${z}`) ?? (y <= 63 ? "stone" : "air");
    return name === "air" ? AIR : FULL(name);
  };
  const walk = walkBelowTest(world, 140);
  assert.equal(walk(0, 66, 0), false);
  assert.equal(walk(1, 66, 0), true);
  cells.set("0,66,0", "air");
  cells.set("1,66,0", "stone");
  assert.equal(walk(0, 66, 0), false, "dug by the walk: still its own stair");
  assert.equal(walk(1, 66, 0), true, "open at the first look: still a hollow");
});

test("gf1: a cell the call dug before the walk (its climb's stair) is the bot's own, a hollow beside it is not", () => {
  const rock: Record<number, string> = {};
  for (let y = 65; y <= 75; y++) rock[y] = "stone";
  const world = worldOf({ "0,0": { ...rock, 66: "air", 67: "air" }, "1,0": { ...rock, 66: "air", 67: "air" } });
  const walk = walkBelowTest(world, 140, new Set([cellKey(0, 66, 0), cellKey(0, 67, 0)]));
  assert.equal(walk(0, 66, 0), false, "the stair the call dug");
  assert.equal(walk(1, 66, 0), true, "a hollow it did not dig");
  assert.equal(walk(0, 50, 0), true, "under y 56 all the same");
});

test("gf1: the call's digs are watched from the start until the stop, the listener put back after the plugin's wipe", () => {
  const listeners = new Map<string, Array<(arg?: unknown) => void>>();
  const of = (event: string) => listeners.get(event) ?? [];
  const bot = {
    on: (event: string, f: (arg?: unknown) => void) => listeners.set(event, [...of(event), f]),
    removeListener: (event: string, f: (arg?: unknown) => void) => listeners.set(event, of(event).filter((g) => g !== f)),
    listeners: (event: string) => of(event)
  } as unknown as Parameters<typeof watchOwnDigs>[0];
  const stop = watchOwnDigs(bot);
  assert.equal(of("diggingCompleted").length, 1);
  // mineflayer-pathfinder's detectDiggingStopped: removeAllListeners("diggingCompleted", fn) takes them all.
  listeners.set("diggingCompleted", []);
  for (const tick of of("physicsTick")) tick();
  assert.equal(of("diggingCompleted").length, 1, "put back at the next tick");
  for (const tick of of("physicsTick")) tick();
  assert.equal(of("diggingCompleted").length, 1, "not twice");
  stop();
  assert.equal(of("diggingCompleted").length, 0);
  assert.equal(of("physicsTick").length, 0);
});

test("gf1: a way goes below the surface at its first such cell, the walk's own start not counted", () => {
  const below = (_x: number, y: number) => y < 60;
  const start = { x: 0, y: 50, z: 0 };
  assert.deepEqual(
    wayBelow(
      [
        { x: 0.5, y: 50, z: 0.5 },
        { x: 1.5, y: 64, z: 0.5 },
        { x: 2.5, y: 58, z: 0.5 },
        { x: 3.5, y: 40, z: 0.5 }
      ],
      below,
      start
    ),
    { x: 2, y: 58, z: 0 }
  );
  assert.equal(wayBelow([{ x: 1, y: 64, z: 0 }, { x: 2, y: 65, z: 0 }], below), null);
  assert.equal(wayBelow([], below), null);
});

test("gf1: a leg's end at a column is the cell over its top, within LEG_RISE of the feet and dry", () => {
  assert.equal(LEG_RISE, 24);
  assert.deepEqual(surfaceEnd(10, 20, { y: 70, name: "grass_block" }, 68), { x: 10, y: 71, z: 20 });
  assert.deepEqual(surfaceEnd(10, 20, { y: 92, name: "stone" }, 69), { x: 10, y: 93, z: 20 });
  // z21c: the leg's column under a mountain, its top 118 and the feet at 69: no end there.
  assert.equal(surfaceEnd(981, 1026, { y: 118, name: "stone" }, 69), null);
  assert.equal(surfaceEnd(0, 0, { y: 40, name: "stone" }, 69), null);
  assert.equal(surfaceEnd(0, 0, { y: 62, name: "water" }, 64), null);
  assert.equal(surfaceEnd(0, 0, { y: 62, name: "kelp_plant" }, 64), null);
  assert.equal(surfaceEnd(0, 0, null, 64), null);
});

test("gf1: the feet's cell of a body on a slab or a path block is the cell it stands in", () => {
  assert.deepEqual(feetCell({ x: 1.5, y: 64, z: -0.5 }), { x: 1, y: 64, z: -1 });
  assert.deepEqual(feetCell({ x: 1.5, y: 63.9375, z: 2.5 }), { x: 1, y: 63, z: 2 });
  assert.deepEqual(feetCell({ x: 1.5, y: 63.96, z: 2.5 }), { x: 1, y: 64, z: 2 });
});

test("gf1: prey below the surface is not chosen, the same prey at the surface is", () => {
  const cow: PreySeen = { id: 1, name: "cow", distance: 8, dy: -3, baby: false };
  const deep: PreySeen = { id: 2, name: "cow", distance: 5, dy: -4, baby: false, below: true };
  assert.deepEqual(
    preyOrder([deep, cow]).map((p) => p.id),
    [1]
  );
  assert.deepEqual(
    preyOrder([{ ...deep, below: false }, cow]).map((p) => p.id),
    [2, 1]
  );
});
