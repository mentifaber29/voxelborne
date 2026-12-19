// 23b (docs/phases/23b.md): z23d's end (snap-bb0c2db4, 2026-12-08, 407.56 to 408.10 min), the search's loop holding the event
// loop 32.8 s and the bot kicked. The pure parts of the mends (strongholdSearch.ts strongholdLoopKnobs) and the place as the run
// left it (fixtures/sites/23b-z23d-start, read offline from its world): the start's ceiling over the head with the sea floor's
// gravel on it, the bot in it already by the owner's test (a step of the spiral beside the feet).
// The owner's word of 2026-12-08 (the side climb, sideClimbWays): a block over the head refused for gravel on it sends the climb
// sideways, up a column beside it whose way up carries no falling block, water or lava; at z23d's place none goes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { Mutex } from "./context";
import { capRefusal } from "./pillar";
import { PASS_MS, SIDE_TURNS, climbGivenUp, climbKey, climbOpen, passWait, sideClimbWays, strongholdLoopKnobs } from "./strongholdSearch";
import { insideNear, standKind, type InsideCell } from "./strongholdInside";
import { readSite, siteLookup } from "./testing/siteFixture";

const site = siteLookup(readSite("23b-z23d-start"));
const cell: InsideCell = (x, y, z) => {
  const b = site(new Vec3(x, y, z));
  return b ? { name: b.name, open: b.boundingBox === "empty" } : null;
};
/** The feet's cell where the call began, on the bot's own cobblestone in the spiral's middle; the block over the head. */
const FEET = { x: -524, y: 47, z: -1563 };
const CAP = new Vec3(-524, 49, -1563);

test("23b: the place as z23d left it: the start's ceiling over the head, the sea floor's gravel on it, the sea over that", () => {
  assert.equal(site(new Vec3(-524, 46, -1563))?.name, "cobblestone", "the bot's own scaffold in the spiral's open middle");
  assert.equal(site(new Vec3(-524, 48, -1563))?.name, "cave_air");
  assert.equal(site(CAP)?.name, "stone_bricks");
  assert.equal(site(CAP.offset(0, 1, 0))?.name, "gravel");
  assert.equal(site(CAP.offset(0, 2, 0))?.name, "water");
  // The pillar's own rule refuses that block (the run's words), a fact of the place.
  assert.equal(capRefusal((p) => site(p), CAP), "gravel sits on it: dug from under it, it falls onto the head");
  // So does every block of the ceiling over the spiral's middle: the sea floor lies on all of it.
  for (const [x, z] of [[-525, -1564], [-524, -1564], [-523, -1564], [-525, -1563], [-523, -1563]]) assert.match(capRefusal((p) => site(p), new Vec3(x, 49, z)) ?? "", /gravel sits on it/, `${x}, ${z}`);
});

test("23b: by the owner's test the bot was in the stronghold already: not on its floor itself (its cobblestone), but a step of the spiral beside the feet under its ceiling", () => {
  assert.equal(standKind(cell, FEET.x, FEET.y, FEET.z), "off", "its own cobblestone under the feet is not the stronghold's floor");
  assert.deepEqual(insideNear(cell, FEET), { x: -525, y: 47, z: -1564 });
  assert.equal(standKind(cell, -525, 47, -1564), "inside", "a step of the spiral 2 under the feet, its ceiling over it");
});

test("23b: a failed climb given up: as before after CLIMB_FAILS (3); with leaveColumn at once when the pillar's rule refused the block", () => {
  const words = "gravel sits on it: dug from under it, it falls onto the head";
  // The line: 3 tries whatever the reason (z23d: 3 refusals, then chosen again with its count at 0).
  assert.deepEqual([1, 2, 3].map((n) => climbGivenUp(n, words, false)), [false, false, true]);
  // The fix: the rule's refusal at once; another fail (a jump, a dig cut) after 3 as before.
  assert.deepEqual([1, 2, 3].map((n) => climbGivenUp(n, words, true)), [true, true, true]);
  assert.deepEqual([1, 2, 3].map((n) => climbGivenUp(n, null, true)), [false, false, true]);
});

test("23b: a block given up is never chosen again for a climb (nor dug); others are; the line chooses it again", () => {
  const left = new Set([climbKey(CAP)]);
  assert.equal(climbKey({ x: -524, y: 49, z: -1563 }), "-524,49,-1563");
  assert.equal(climbOpen(left, CAP, true), false);
  assert.equal(climbOpen(left, { x: -524, y: 49, z: -1564 }, true), true);
  assert.equal(climbOpen(left, { x: -524, y: 48, z: -1563 }, true), true);
  assert.equal(climbOpen(left, CAP, false), true, "the line: chosen again");
  assert.equal(strongholdLoopKnobs.leaveColumn, true, "on by default");
});

test("23b: a pass of the search's loop waits the rest of a tick, and at least 1 ms of real time", () => {
  assert.equal(PASS_MS, 50);
  assert.equal(passWait(1000, 1000), 50);
  assert.equal(passWait(1000, 1012), 38, "z23d's passes took 16 ms each");
  assert.equal(passWait(1000, 1049), 1);
  assert.equal(passWait(1000, 1050), 1);
  assert.equal(passWait(1000, 9000), 1, "a long pass (a walk) still yields once");
  assert.equal(strongholdLoopKnobs.tickAPass, true, "on by default");
});

test("23b Q2: the free hand's run with a refusal thrown in it settles in microtasks only: a loop of such passes runs no timer; a real wait a pass does", async () => {
  // z23d's pass: explore -> climbIn -> pillar: its checks, `await ctx.hand.run(...)` (the hand free: the turn already settled),
  // the block over the head solid, capDug's refusal thrown before any real wait.
  const hand = new Mutex();
  const refusal = async (): Promise<void> => {
    await hand.run(async () => undefined);
    throw new Error("a block above the head stops the pillar after 0");
  };
  let fired = 0;
  const timer = setTimeout(() => fired++, 0);
  for (let i = 0; i < 200; i++) await refusal().catch(() => undefined);
  assert.equal(fired, 0, "the line: 200 passes and the timer (the keepalive's packet, the physics tick) never ran");
  for (let i = 0; i < 3 && fired === 0; i++) {
    const at = Date.now();
    await refusal().catch(() => undefined);
    await new Promise<void>((r) => setTimeout(r, passWait(at, Date.now())));
  }
  clearTimeout(timer);
  assert.equal(fired, 1, "the fix: the first real wait lets it run");
});

test("23b, the owner's word: at z23d's place no column beside goes up: the sea floor's gravel lies on the ceiling beside it too", () => {
  assert.equal(strongholdLoopKnobs.sideClimb, true, "on by default");
  assert.equal(SIDE_TURNS, 3);
  // The run's start, the refused column left: the one way sideways at the feet (1 north) is under gravel as well.
  const r = sideClimbWays((p) => site(p), { x: -523.5, y: 47, z: -1562.5 }, 50, [{ x: -524, z: -1563 }]);
  assert.deepEqual(r.ways, []);
  assert.deepEqual(r.refused, ["1 north: mossy_stone_bricks at (-524, 49, -1564): gravel sits on it: dug from under it, it falls onto the head"]);
});

/** A shaft one wide under a stronghold's floor (stone_bricks at y 2, its corridor's air over it), the feet at (0, 0, 0). */
type Cell = { name: string; boundingBox: string; hardness: number };
const B = (name: string): Cell =>
  name === "air" ? { name, boundingBox: "empty", hardness: 0 } : name === "water" || name === "lava" ? { name, boundingBox: "empty", hardness: 100 } : { name, boundingBox: "block", hardness: name === "gravel" ? 0.6 : 1.5 };
function shaft(extra: Record<string, string> = {}): (p: Vec3) => Cell {
  return (p) => {
    const k = `${p.x},${p.y},${p.z}`;
    if (k in extra) return B(extra[k]);
    if (p.x === 0 && p.z === 0 && (p.y === 0 || p.y === 1)) return B("air");
    if (p.y < 2) return B("stone");
    if (p.y === 2) return B("stone_bricks");
    return p.x === 0 && p.z === 0 && p.y === 3 ? B("gravel") : B("air");
  };
}
const FROM = { x: 0.5, y: 0, z: 0.5 };
const AVOID = [{ x: 0, z: 0 }];

test("23b, the owner's word: refused for the gravel on its block, the climb goes 2 along a side at the feet and the head, to a column of the stronghold with none", () => {
  const r = sideClimbWays(shaft(), FROM, 3, AVOID);
  assert.deepEqual(r.refused, []);
  assert.equal(r.ways.length, 4, "each side");
  const first = r.ways[0];
  assert.deepEqual([first.way.dir, first.way.steps, first.way.down], [[1, 0], 2, 0]);
  assert.deepEqual([first.way.stand.x, first.way.stand.y, first.way.stand.z], [2, 0, 0]);
  assert.deepEqual([first.brick.x, first.brick.y, first.brick.z], [2, 2, 0], "up through the stronghold's floor there");
  assert.deepEqual(first.way.dig.map((c) => `${c.x},${c.y},${c.z}`), ["1,1,0", "1,0,0", "2,1,0", "2,0,0"], "the head's cell and the feet's, step by step");
});

test("23b, the owner's word: a column with gravel over its block, water or lava on its way up, outside the stronghold, or over a floating floor is no climb; 1 along where 2 are not", () => {
  const east = (extra: Record<string, string>) => {
    const r = sideClimbWays(shaft(extra), FROM, 3, [...AVOID, { x: 0, z: 1 }, { x: 0, z: 2 }, { x: 0, z: -1 }, { x: 0, z: -2 }, { x: -1, z: 0 }, { x: -2, z: 0 }]);
    return { ways: r.ways.map((w) => `${w.way.steps} to ${w.way.stand.x},${w.way.stand.z}`), refused: r.refused };
  };
  assert.deepEqual(east({}), { ways: ["2 to 2,0"], refused: [] });
  // Gravel on the block 2 along: refused there, 1 along goes.
  assert.deepEqual(east({ "2,3,0": "gravel" }), { ways: ["1 to 1,0"], refused: ["2 east: stone_bricks at (2, 2, 0): gravel sits on it: dug from under it, it falls onto the head"] });
  // Water on the way up, 2 along and 1 along.
  assert.deepEqual(east({ "2,4,0": "water", "1,4,0": "water" }).refused, ["2 east: water at (2, 4, 0)", "1 east: water at (1, 4, 0)"]);
  // Lava beside the block to dig.
  assert.deepEqual(east({ "3,2,0": "lava", "1,3,0": "gravel" }).refused, ["2 east: water or lava over or beside (2, 2, 0)", "1 east: stone_bricks at (1, 2, 0): gravel sits on it: dug from under it, it falls onto the head"]);
  // No block of the stronghold at its level over there: not under it.
  assert.deepEqual(east({ "2,2,0": "stone", "1,2,0": "andesite" }).refused, ["2 east: no block of it at (2, 2, 0) (stone)", "1 east: no block of it at (1, 2, 0) (andesite)"]);
  // 23a: a floating floor under a step (gravel over a free cell) is no step.
  assert.deepEqual(east({ "1,-1,0": "gravel", "1,-2,0": "air" }).refused, ["2 east: gravel floating under (1, 0, 0)", "1 east: gravel floating under (1, 0, 0)"]);
  // The columns already left are never chosen again.
  assert.deepEqual(sideClimbWays(shaft(), FROM, 3, [...AVOID, { x: 2, z: 0 }, { x: 1, z: 0 }]).ways.map((w) => w.way.dir), [[-1, 0], [0, 1], [0, -1]]);
});
