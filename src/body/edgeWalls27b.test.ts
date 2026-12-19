// Round 27b (walls.ts edgeHelperOf, edgeWallKnobs; docs/phases/27b.md): a side over a drop is no wall any more (the owner's word
// after z27a, 2026-12-12); the walls close it as a player bridges: a helper block under the side's feet cell, clicked on the side of
// the block the bot stands on while it leans out over the edge, sneaking, then the feet and head cells on it. Pure, on z27a's place:
// the fixture 27b-z27a-edge (a copy of the run's Nether region at its death), the five blocks the walls placed taken out again.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Vec3 } from "vec3";
import { readSite, siteLookup } from "./testing/siteFixture";
import { boxOf, edgeHelperOf, edgeSidesOrdered, edgeWallKnobs, planWalls, type CellLookup } from "./walls";

const SITE = siteLookup(readSite("27b-z27a-edge"));
const AIR = { name: "air", boundingBox: "empty" };
/** The walls' five netherrack of the run (west feet and head, east feet, north head, the roof's block on the north wall's top). */
const PLACED = ["-862,59,-540", "-862,60,-540", "-860,59,-540", "-861,60,-541", "-861,61,-541"];
function z27a(patches: Record<string, { name: string; boundingBox: string }> = {}): CellLookup {
  return (x, y, z) => {
    const key = `${x},${y},${z}`;
    if (patches[key]) return patches[key];
    if (PLACED.includes(key)) return AIR;
    return SITE(new Vec3(x, y, z));
  };
}
/** The walls' cell of the run: the notch one under the broken bridge's floor. */
const FEET = { x: -861, y: 59, z: -540 };
const replaceable = (n: string): boolean => ["air", "cave_air", "void_air"].includes(n);
const RACK = { name: "netherrack", boundingBox: "block" };
const wither = (x: number, y: number, z: number) => ({ name: "wither_skeleton", box: boxOf({ x, y, z }, 0.7, 2.4) });
const knobsWere = { ...edgeWallKnobs };

afterEach(() => {
  Object.assign(edgeWallKnobs, knobsWere);
});

test("27b z27a: the place as the walls found it: the floor under the feet nether bricks, the south column open down to the chasm", () => {
  const L = z27a();
  assert.equal(L(-861, 58, -540)?.name, "nether_bricks", "the block the bot stood on");
  for (let y = 34; y <= 61; y++) assert.equal(L(-861, y, -539)?.boundingBox, "empty", `south of the feet at y ${y}`);
  assert.equal(L(-861, 59, -541)?.name, "nether_bricks", "north feet: the bridge's floor");
  assert.equal(L(-860, 60, -540)?.name, "nether_bricks", "east head: the bridge's side");
});

test("27b z27a: the line read the run's plan (south over a drop, counted shut); the fix plans a helper under the south edge and the two on it", () => {
  edgeWallKnobs.helper = false;
  const line = planWalls(z27a(), FEET, [], replaceable);
  assert.equal(line.why, "east 1 to place, west 2 to place, south over a drop, north 1 to place", "the run's note at t 10599376");
  assert.equal(line.toFill, 4);
  assert.equal(line.canClose, true);
  edgeWallKnobs.helper = true;
  const fix = planWalls(z27a(), FEET, [], replaceable);
  assert.equal(fix.why, "east 1 to place, west 2 to place, south over a drop, 3 to place (a helper under its edge first), north 1 to place");
  assert.equal(fix.toFill, 7);
  assert.equal(fix.canClose, true);
  const south = fix.sides.find((s) => s.name === "south")!;
  assert.equal(south.state, "fill");
  assert.deepEqual(
    south.cells.map((c) => [c.x, c.y, c.z, c.level, c.state, c.own, c.edge ?? false]),
    [
      [-861, 58, -539, -1, "fill", true, true],
      [-861, 59, -539, 0, "fill", false, false],
      [-861, 60, -539, 1, "fill", false, false]
    ]
  );
  // No side counts as shut while it is open: none is a drop.
  assert.ok(fix.sides.every((s) => s.state !== "drop"), fix.why);
});

test("27b z27a: the helper's click is the south face of the block under the feet; no other side of the place is over a drop", () => {
  const e = edgeHelperOf(z27a(), FEET, 0, 1, [], replaceable);
  assert.deepEqual(e.helper, { x: -861, y: 58, z: -539, against: { x: -861, y: 58, z: -540 }, face: { x: 0, y: 0, z: 1 } });
});

test("27b z27a: the helper in, the south side is an ordinary side (its feet cell against the helper's top, own), then closed", () => {
  const helperIn = planWalls(z27a({ "-861,58,-539": RACK }), FEET, [], replaceable);
  const south = helperIn.sides.find((s) => s.name === "south")!;
  assert.equal(south.state, "fill");
  assert.equal(south.why, "2 to place");
  assert.deepEqual(south.cells.map((c) => [c.y, c.state, c.own]), [[59, "fill", true], [60, "fill", false]]);
  const all = Object.fromEntries([...PLACED.slice(0, 4), "-861,58,-539", "-861,59,-539", "-861,60,-539"].map((k) => [k, RACK]));
  const done = planWalls(z27a(all), FEET, [], replaceable);
  assert.ok(done.sides.every((s) => s.state === "closed"), done.why);
  assert.equal(done.toFill, 0);
});

test("27b where no helper goes: the side over a drop as before (counted shut), its words saying why", () => {
  const why = (patches: Record<string, { name: string; boundingBox: string }>, mobs: ReturnType<typeof wither>[] = []): string =>
    planWalls(z27a(patches), FEET, mobs, replaceable).sides.find((s) => s.name === "south")!.why;
  const state = (patches: Record<string, { name: string; boundingBox: string }>, mobs: ReturnType<typeof wither>[] = []): string =>
    planWalls(z27a(patches), FEET, mobs, replaceable).sides.find((s) => s.name === "south")!.state;
  // Lava in the helper's cell (a lava fall at the edge).
  assert.equal(why({ "-861,58,-539": { name: "lava", boundingBox: "empty" } }), "over a drop (no helper: lava in its cell)");
  // No full block under the feet to click (the lean reads a full block's side only).
  assert.equal(why({ "-861,58,-540": { name: "scaffolding", boundingBox: "empty" } }), "over a drop (no helper: no block under the feet to click)");
  // No room to lean out: a block beside the head (the head cell south), or a wither skeleton's box beside the feet.
  assert.equal(why({ "-861,60,-539": RACK }), "over a drop (no helper: no room to lean out (netherrack beside the head))", "the head cell south a wall");
  // A wither skeleton in the side's cells (over the drop): the side as the line read it, held open by the mob.
  const mob = [wither(-860.5, 59, -538.6)];
  edgeWallKnobs.helper = false;
  const lineWhy = why({}, mob);
  edgeWallKnobs.helper = true;
  assert.equal(why({}, mob), lineWhy);
  assert.equal(state({}, mob), "open");
  // The walls gave the helper up (three clicks refused): planWalls's `edge` says no.
  const refused = planWalls(z27a(), FEET, [], replaceable, undefined, undefined, () => false).sides.find((s) => s.name === "south")!;
  assert.equal(refused.state, "drop");
  assert.equal(refused.why, "over a drop (no helper: its click refused 3 times)");
});

test("27b edgeHelperOf: lava or a block in the helper's cell, a wet cell, no room to lean, a mob in the cells: no helper and why", () => {
  // A plain edge: a floor at y 0 on x <= 0, open air east of it down to y -20.
  const edge = (patch: Record<string, { name: string; boundingBox: string }> = {}): CellLookup => (x, y, z) => {
    const key = `${x},${y},${z}`;
    if (patch[key]) return patch[key];
    return x <= 0 && y <= 0 ? { name: "stone", boundingBox: "block" } : AIR;
  };
  const at = { x: 0, y: 1, z: 0 };
  assert.deepEqual(edgeHelperOf(edge(), at, 1, 0, [], replaceable).helper, { x: 1, y: 0, z: 0, against: { x: 0, y: 0, z: 0 }, face: { x: 1, y: 0, z: 0 } });
  assert.equal(edgeHelperOf(edge({ "1,0,0": { name: "lava", boundingBox: "empty" } }), at, 1, 0, [], replaceable).why, "lava in its cell");
  assert.equal(edgeHelperOf(edge({ "1,0,0": { name: "water", boundingBox: "empty" } }), at, 1, 0, [], (n) => n === "air" || n === "water").why, "water in its cell");
  assert.equal(edgeHelperOf(edge({ "1,1,0": { name: "stone", boundingBox: "block" } }), at, 1, 0, [], replaceable).why, "no room to lean out (stone beside the feet)");
  assert.equal(edgeHelperOf(edge({ "1,2,0": { name: "fire", boundingBox: "empty" } }), at, 1, 0, [], replaceable).why, "no room to lean out (fire beside the head)");
  assert.equal(edgeHelperOf(edge(), at, 1, 0, [wither(1.5, 0.2, 0.5)], replaceable).why, "a wither_skeleton in its cell");
  assert.equal(edgeHelperOf(edge(), at, 1, 0, [wither(1.5, 1.0, 0.5)], replaceable).why, "no room to lean out (a wither_skeleton beside the feet)");
  assert.equal(edgeHelperOf(edge({ "0,0,0": { name: "magma_block", boundingBox: "block" } }), at, 1, 0, [], replaceable).helper?.against.x, 0, "a magma block is a block to click");
  assert.equal(edgeHelperOf(edge({ "0,0,0": { name: "lava", boundingBox: "empty" } }), at, 1, 0, [], replaceable).why, "no block under the feet to click");
});

test("27b knob off (WALLEDGE27B=off): every side over a drop as the line read it", () => {
  edgeWallKnobs.helper = false;
  const plan = planWalls(z27a(), FEET, [], replaceable);
  assert.equal(plan.sides.find((s) => s.name === "south")!.state, "drop");
  assert.equal(plan.sides.find((s) => s.name === "south")!.why, "over a drop");
});

test("27b the order: z27a's south side, the one with a helper, after the others by default (last); at its turn; first", () => {
  const plan = planWalls(z27a(), FEET, [], replaceable);
  const sides: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  assert.equal(edgeWallKnobs.order, "last", "the default");
  assert.deepEqual(edgeSidesOrdered(sides, plan), [[1, 0], [-1, 0], [0, -1], [0, 1]]);
  assert.deepEqual(edgeSidesOrdered(sides, plan, "turn"), sides);
  assert.deepEqual(edgeSidesOrdered(sides, plan, "first"), [[0, 1], [1, 0], [-1, 0], [0, -1]]);
  // A plan with no helper (the knob off): every order as given.
  edgeWallKnobs.helper = false;
  const line = planWalls(z27a(), FEET, [], replaceable);
  assert.deepEqual(edgeSidesOrdered(sides, line, "last"), sides);
  assert.deepEqual(edgeSidesOrdered(sides, line, "first"), sides);
});
