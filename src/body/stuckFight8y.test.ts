// Round 8y: the fight where the low-health flight stood (stuckFight.ts; reflexes.ts outOfReachAfterStalls). The server
// test is stuckWeb8y.itest.ts (z6c-s3's cobwebs).
import assert from "node:assert/strict";
import { test } from "node:test";
import { STALLS_OUT } from "./flightStall";
import { diagonalPastWeb } from "./cobweb";
import { stuckFightWanted, stuckTarget } from "./stuckFight";

test("stuckFightWanted: only a flight that stood still STALLS_OUT times, a mob still at hand, a weapon carried", () => {
  assert.equal(STALLS_OUT, 2);
  // z6c-s3 at 94.777: two stalls, the zombie and the spider at hand, a diamond sword.
  assert.equal(stuckFightWanted({ stalls: 2, atHand: 2, weapon: "diamond_sword" }), true);
  assert.equal(stuckFightWanted({ stalls: 3, atHand: 1, weapon: "stone_sword" }), true);
  // A flight that moves (no stall, or one): as before.
  assert.equal(stuckFightWanted({ stalls: 0, atHand: 2, weapon: "diamond_sword" }), false);
  assert.equal(stuckFightWanted({ stalls: 1, atHand: 2, weapon: "diamond_sword" }), false);
  // None at hand any more: nothing to fight.
  assert.equal(stuckFightWanted({ stalls: 2, atHand: 0, weapon: "diamond_sword" }), false);
  // No weapon: as before (the flight's end).
  assert.equal(stuckFightWanted({ stalls: 2, atHand: 2, weapon: null }), false);
});

test("stuckTarget: the nearest the sword reaches, else the nearest; none at hand, none", () => {
  const zombie = { name: "zombie", distance: 1 };
  const spider = { name: "spider", distance: 1.4 };
  assert.equal(stuckTarget([zombie, spider], () => true), zombie, "both in reach: the nearest");
  assert.equal(stuckTarget([zombie, spider], (e) => e === spider), spider, "only the spider in reach (the zombie behind a web's edge): the spider");
  assert.equal(stuckTarget([zombie, spider], () => false), zombie, "none in reach: the nearest, the shield up facing it");
  assert.equal(stuckTarget([], () => true), null);
});

test("diagonalPastWeb: a diagonal step past a cobweb's corner (z6c-s3's nook and ledge), not one that digs it, nor one past rock or air", () => {
  // The fixture's webs round the broken spawner (6283, -10, -13872): (6284, -10, -13871), (6282, -9, -13871).
  const webs = new Set(["6284,-10,-13871", "6282,-9,-13871", "6282,-10,-13871"]);
  const rock = new Set(["6281,-10,-13871", "6281,-10,-13872"]);
  const name = (p: { x: number; y: number; z: number }): string => (webs.has(`${p.x},${p.y},${p.z}`) ? "cobweb" : rock.has(`${p.x},${p.y},${p.z}`) ? "deepslate" : "air");
  const lookup = (p: { x: number; y: number; z: number }): boolean => name(p) === "cobweb";
  // "nook": the line's step from (6285, -10, -13871) to (6284, -10, -13872), past (6284, -10, -13871).
  assert.deepEqual(diagonalPastWeb(lookup, { x: 6285, y: -10, z: -13871 }, { x: -1, z: -1 }, -10)?.toArray(), [6284, -10, -13871]);
  // "cell": from the ledge (6281, -9, -13871) to (6282, -9, -13872), past the web at the feet's height (6282, -9, -13871).
  assert.deepEqual(diagonalPastWeb(lookup, { x: 6281, y: -9, z: -13871 }, { x: 1, z: -1 }, -9)?.toArray(), [6282, -9, -13871]);
  // A web the step digs (in its toBreak) is no corner left.
  assert.equal(diagonalPastWeb(lookup, { x: 6285, y: -10, z: -13871 }, { x: -1, z: -1 }, -10, [{ x: 6284, y: -10, z: -13871 }]), null);
  // Past rock only (the box slides along it) or air: as before.
  assert.equal(diagonalPastWeb(lookup, { x: 6280, y: -10, z: -13870 }, { x: 1, z: -1 }, -10), null, "(6281, -10, -13870) air and (6280, -10, -13871) air");
  assert.equal(diagonalPastWeb(lookup, { x: 6280, y: -10, z: -13872 }, { x: 1, z: 1 }, -10), null, "past the rock (6281, -10, -13872)");
  // The web at the head's height still counts when the step digs only the one at the feet.
  assert.deepEqual(diagonalPastWeb(lookup, { x: 6282, y: -10, z: -13870 }, { x: -1, z: -1 }, -10, [{ x: 6282, y: -10, z: -13871 }])?.toArray(), [6282, -9, -13871]);
  // A web a step down passes at the head's height of the start: (6284, -9, -13871) is no web here, (6284, -10, -13871) is, one under the start's feet.
  assert.deepEqual(diagonalPastWeb(lookup, { x: 6285, y: -9, z: -13871 }, { x: -1, z: -1 }, -10)?.toArray(), [6284, -10, -13871]);
  // A web two over the higher feet is above the box: not in the way.
  assert.equal(diagonalPastWeb(lookup, { x: 6285, y: -12, z: -13871 }, { x: -1, z: -1 }, -12), null);
});
