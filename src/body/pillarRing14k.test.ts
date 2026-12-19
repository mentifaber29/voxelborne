// Round 14k (docs/phases/14k.md), the owner's word after 13u's pillar on z13a-s1's fortress bridge: "the 3-high tower must be 3
// high within a buffer of 2 blocks round it; where other blocks stand there, build it 4 high". Pure: the pillar's plan read over
// the ring of 2 round its column (pillarUp.ts planPillar, pillarKnobs.ring) and the climb rule's cap from the highest floor there
// (climbRule.ts ringClimbGround), on flat ground, beside a block one high two off, and on the fixture 13u-z13a-s1-bridge (the
// deck at 53, the rims' tops at 54 two off the deck's middle); and the dead end's far end where a pillar goes up.
// The owner's decision of 2026-11-30: against wither skeletons always 4 high (pillarKnobs.witherHigh), every other mob by the
// ring rule as is; at a wither dead end the pillar by the ring, not 13u's walls (pillarKnobs.deadEnd). The ring rule's own
// tests below run at 5l's three (withRing); the decision's after them, with the defaults.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { REFLEX_CLIMB_MAX, climbBlocks, mayStandAt, ringClimbGround, witherClimbMax } from "./climbRule";
import { deadEndBehind } from "./deadEnd";
import { DEAD_END_PILLAR_CLEAR, clearFrom, deadEndCellOk, pillarKnobs, planPillar } from "./pillarUp";
import { reachableCells } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";
import type { CellLookup } from "./walls";

const WITHER = [{ name: "wither_skeleton", height: 2.4 }];
const ZOMBIE = [{ name: "zombie", height: 1.95 }];
const opts = { carried: 64, digMs: (): number => 560 };

/** A world from a list of blocks over a flat stone floor at y -1 (anything not listed above it is air), within 20 of the origin. */
function flat(blocks: Record<string, string> = {}): CellLookup {
  return (x, y, z) => {
    if (Math.abs(x) > 20 || Math.abs(z) > 20 || Math.abs(y) > 20) return null;
    const name = blocks[`${x},${y},${z}`] ?? (y <= -1 ? "stone" : "air");
    return { name, boundingBox: name === "air" ? "empty" : "block" };
  };
}
const feet = { x: 0, y: 0, z: 0 };

/** The plan with these knobs, set back after. */
function withKnobs<T>(set: Partial<typeof pillarKnobs>, f: () => T): T {
  const was = { ...pillarKnobs };
  Object.assign(pillarKnobs, set);
  try {
    return f();
  } finally {
    Object.assign(pillarKnobs, was);
  }
}
/** The ring rule on or off at 5l's three against a wither skeleton (as measured before the owner's decision). */
const withRing = <T>(ring: boolean, f: () => T): T => withKnobs({ ring, witherHigh: 3 }, f);

test("14k: the ring, the dead end's pillar and 4 high against wither skeletons on by default (the owner's decision of 2026-11-30)", () => {
  assert.equal(pillarKnobs.ring, true);
  assert.equal(pillarKnobs.deadEnd, true);
  assert.equal(pillarKnobs.witherHigh, 4);
  assert.equal(witherClimbMax(4), 4);
  assert.equal(witherClimbMax(3), REFLEX_CLIMB_MAX);
  assert.equal(witherClimbMax(2), REFLEX_CLIMB_MAX, "never under 5l's three");
});

test("the ring flat: as 7h and 5l (a wither skeleton 3 up, a zombie 2), the cap from the pillar's own ground", () => {
  for (const ring of [false, true]) {
    const w = withRing(ring, () => planPillar(flat(), feet, WITHER, opts));
    assert.deepEqual([w.ok, w.blocks, w.top, w.climbMax], [true, 3, 3, undefined], `${ring}: ${w.why}`);
    assert.equal(w.why, "3 up, out of their reach");
    assert.equal(withRing(ring, () => planPillar(flat(), feet, ZOMBIE, opts)).blocks, 2);
  }
  assert.equal(ringClimbGround(64, 64), 64);
  assert.equal(ringClimbGround(64, 62), 64, "a lower floor round it: never lowered");
  assert.equal(ringClimbGround(64, null), 64);
  assert.equal(ringClimbGround(64, undefined), 64);
});

test("a block one high two off the column: 4 up for a wither skeleton by the ring (3 over that floor), 3 by the line", () => {
  const world = flat({ "2,0,1": "stone" });
  const line = withRing(false, () => planPillar(world, feet, WITHER, opts));
  assert.deepEqual([line.ok, line.blocks], [true, 3], "7h's 8 columns: the block two off not read");
  const ring = withRing(true, () => planPillar(world, feet, WITHER, opts));
  assert.deepEqual([ring.ok, ring.blocks, ring.top, ring.floor], [true, 4, 4, 1], ring.why);
  assert.equal(ring.why, "4 up, out of their reach, the floor beside it 1 over its own");
  assert.equal(withRing(true, () => planPillar(world, feet, ZOMBIE, opts)).blocks, 3, "a zombie: 2 over that floor");
  // Three columns off: out of a mob's reach sideways (its box grown 0.83), not read.
  assert.equal(withRing(true, () => planPillar(flat({ "3,0,0": "stone" }), feet, WITHER, opts)).blocks, 3);
  // The cap counted from that floor: the feet at 4 over the own ground are 3 over it.
  assert.equal(mayStandAt(ringClimbGround(0, ring.floor), 4), true);
  assert.equal(mayStandAt(ringClimbGround(0, ring.floor), 5), false);
  assert.equal(mayStandAt(0, 4), false, "5l's cap from the own ground alone");
  assert.equal(REFLEX_CLIMB_MAX, 3);
});

test("a block one high right beside the column: the line refuses (4 up, more than 3), the ring goes 4 up", () => {
  const world = flat({ "1,0,0": "stone" });
  const line = withRing(false, () => planPillar(world, feet, WITHER, opts));
  assert.equal(line.ok, false);
  assert.match(line.why, /out of their reach is 4 up, the floor beside it 1 over its own, more than 3/);
  const ring = withRing(true, () => planPillar(world, feet, WITHER, opts));
  assert.deepEqual([ring.ok, ring.blocks], [true, 4], ring.why);
});

test("on its own pillar's top of 4 beside a block one high two off: out of their reach already; on a top of 3 one more", () => {
  const world = flat({ "2,0,0": "stone", "0,0,0": "cobblestone", "0,1,0": "cobblestone", "0,2,0": "cobblestone", "0,3,0": "cobblestone" });
  const four = withRing(true, () => planPillar(world, { x: 0, y: 4, z: 0 }, WITHER, opts));
  assert.deepEqual([four.ok, four.blocks], [true, 0], four.why);
  const three = flat({ "2,0,0": "stone", "0,0,0": "cobblestone", "0,1,0": "cobblestone", "0,2,0": "cobblestone" });
  assert.equal(withRing(true, () => planPillar(three, { x: 0, y: 3, z: 0 }, WITHER, opts)).blocks, 1);
  assert.equal(withRing(false, () => planPillar(three, { x: 0, y: 3, z: 0 }, WITHER, opts)).blocks, 0, "the line: 3 over the floor beside it is enough");
});

const site = siteLookup(readSite("13u-z13a-s1-bridge"));
const bridge: CellLookup = (x, y, z) => {
  const b = site(new Vec3(x, y, z));
  return b ? { name: b.name, boundingBox: b.boundingBox } : null;
};
const none = { carried: 95, digMs: (): null => null };

test("z13a-s1's bridge: the deck's middle, the rims two off at 54: the line 3 up (the feet at 56), the ring 4 up (57)", () => {
  const middle = { x: 459, y: 53, z: -3660 };
  const line = withRing(false, () => planPillar(bridge, middle, WITHER, none));
  assert.deepEqual([line.ok, line.blocks, line.top], [true, 3, 56], line.why);
  const ring = withRing(true, () => planPillar(bridge, middle, WITHER, none));
  assert.deepEqual([ring.ok, ring.blocks, ring.top, ring.floor], [true, 4, 57, 54], ring.why);
  // Beside the west rim: the line refuses, the ring goes 4 up.
  const byRim = { x: 458, y: 53, z: -3659 };
  assert.match(withRing(false, () => planPillar(bridge, byRim, WITHER, none)).why, /out of their reach is 4 up, the floor beside it 1 over its own, more than 3/);
  assert.deepEqual(withRing(true, () => planPillar(bridge, byRim, WITHER, none)).blocks, 4);
});

const here = { x: 458.5, y: 53, z: -3677.7 };
const group = [{ x: 458.9, y: 53, z: -3681.1 }, { x: 459.5, y: 53, z: -3684.7 }, { x: 458.5, y: 53, z: -3688.2 }];
const endOf = () => deadEndBehind(bridge, here, { x: 458, y: 53, z: -3678 }, group, reachableCells, (c) => planPillar(bridge, c, WITHER, none).ok);

test("the dead end's far end where the pillar goes up: the deck's middle by the line, beside the west rim by the ring", () => {
  const line = withRing(false, endOf);
  assert.deepEqual(line && { x: line.end.x, y: line.end.y, z: line.end.z, cells: line.cells }, { x: 459, y: 53, z: -3660, cells: 126 }, "13u's pillar cell");
  const ring = withRing(true, endOf);
  assert.deepEqual(ring && { x: ring.end.x, y: ring.end.y, z: ring.end.z }, { x: 458, y: 53, z: -3659 }, "the walls' cell (13u's test)");
});

test("the owner's decision: against a wither skeleton 4 up on flat ground, the cap 4 for it; a zombie by the ring rule as is", () => {
  const w = planPillar(flat(), feet, WITHER, opts);
  assert.deepEqual([w.ok, w.blocks, w.top, w.climbMax], [true, 4, 4, 4], w.why);
  assert.equal(w.why, "4 up, out of their reach");
  // The climb rule's cap for it: 4 over the ground, not 5 (5l's 3 for every other climb).
  assert.equal(mayStandAt(0, 4, w.climbMax), true);
  assert.equal(mayStandAt(0, 5, w.climbMax), false);
  assert.equal(mayStandAt(0, 4), false);
  assert.equal(climbBlocks(0, 0, 4, witherClimbMax(4)), 4);
  assert.equal(climbBlocks(0, 0, 4), 3, "5l's cap");
  // Not against the others: a zombie 2 up, a zombie with a wither skeleton 4.
  const z = planPillar(flat(), feet, ZOMBIE, opts);
  assert.deepEqual([z.blocks, z.climbMax], [2, undefined]);
  assert.equal(planPillar(flat(), feet, [...ZOMBIE, ...WITHER], opts).blocks, 4);
  // Three carried: not enough for it.
  assert.match(planPillar(flat(), feet, WITHER, { carried: 3, digMs: opts.digMs }).why, /3 blocks carried, 4 wanted/);
  // The line's 3 with the knob at 5l's three.
  assert.equal(withKnobs({ witherHigh: 3 }, () => planPillar(flat(), feet, WITHER, opts)).blocks, 3);
});

test("the owner's decision beside other floors: the ring rule as is where it asks more (3 over a rim), 4 over the foot", () => {
  // A block one high two off, or right beside: 4 up both ways (3 over that floor, 4 over the own ground).
  for (const at of ["2,0,1", "1,0,0"]) {
    const p = planPillar(flat({ [at]: "stone" }), feet, WITHER, opts);
    assert.deepEqual([p.ok, p.blocks, p.top], [true, 4, 4], `${at}: ${p.why}`);
  }
  // A block two high right beside: the ring's 3 over it, 5 up (3 over that floor, the cap counted from it), as before the decision.
  const two = planPillar(flat({ "1,0,0": "stone", "1,1,0": "stone" }), feet, WITHER, opts);
  assert.deepEqual([two.ok, two.blocks, two.top, two.floor], [true, 5, 5, 2], two.why);
  assert.equal(withKnobs({ witherHigh: 3 }, () => planPillar(flat({ "1,0,0": "stone", "1,1,0": "stone" }), feet, WITHER, opts)).blocks, 5);
  // On a bump one high, the floor round it 1 under the feet: 4 over that floor, 3 blocks.
  const onBump = planPillar(flat({ "0,0,0": "stone" }), { x: 0, y: 1, z: 0 }, WITHER, opts);
  assert.deepEqual([onBump.ok, onBump.blocks, onBump.top], [true, 3, 4], onBump.why);
  // On its own pillar's top: of 4, out of their reach already; of 3, one more.
  const four = planPillar(flat({ "0,0,0": "cobblestone", "0,1,0": "cobblestone", "0,2,0": "cobblestone", "0,3,0": "cobblestone" }), { x: 0, y: 4, z: 0 }, WITHER, opts);
  assert.deepEqual([four.ok, four.blocks], [true, 0], four.why);
  const three = planPillar(flat({ "0,0,0": "cobblestone", "0,1,0": "cobblestone", "0,2,0": "cobblestone" }), { x: 0, y: 3, z: 0 }, WITHER, opts);
  assert.deepEqual([three.ok, three.blocks, three.top], [true, 1, 4], three.why);
});

test("the owner's decision on z13a-s1's bridge: 4 up at the deck's middle and beside the west rim (57); the dead end's far end beside the rim", () => {
  for (const at of [{ x: 459, y: 53, z: -3660 }, { x: 458, y: 53, z: -3659 }]) {
    const p = planPillar(bridge, at, WITHER, none);
    assert.deepEqual([p.ok, p.blocks, p.top, p.climbMax], [true, 4, 57, 4], p.why);
  }
  const end = endOf();
  assert.deepEqual(end && { x: end.end.x, y: end.end.y, z: end.end.z, cells: end.cells }, { x: 458, y: 53, z: -3659, cells: 126 }, "the measured \"pillarring\" arm's cell");
});

test("the dead end's pillar only 8 or more from them at the read (witherPair10p's gate: 3.5 off, struck in the climb), nearer the walls", () => {
  assert.equal(DEAD_END_PILLAR_CLEAR, 8);
  assert.equal(clearFrom([{ x: 0.5, z: 3.5 }], { x: 0, z: 0 }), 3);
  const asked: string[] = [];
  const ok = deadEndCellOk([{ x: 0.5, z: 0.5 }], (c) => (asked.push(`pillar ${c.x}`), true), (c) => (asked.push(`walls ${c.x}`), false));
  assert.equal(ok({ x: 8, y: 0, z: 0 }), true, "8 off: the pillar's");
  assert.equal(ok({ x: 3, y: 0, z: 0 }), false, "3 off: the walls'");
  assert.deepEqual(asked, ["pillar 8", "walls 3"]);
  // On the bridge they are 19 and more off its far end: the pillar's, as measured.
  const end = deadEndBehind(bridge, here, { x: 458, y: 53, z: -3678 }, group, reachableCells, deadEndCellOk(group, (c) => planPillar(bridge, c, WITHER, none).ok, () => false));
  assert.deepEqual(end && { x: end.end.x, y: end.end.y, z: end.end.z, clear: end.end.clear >= DEAD_END_PILLAR_CLEAR }, { x: 458, y: 53, z: -3659, clear: true });
});
