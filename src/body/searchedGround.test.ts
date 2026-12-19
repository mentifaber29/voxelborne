// 9a: the ground a search has searched (searchedGround.ts): the columns seen and the cells walked, how much is searched
// each way, the turn that prefers ground not searched yet.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BEFORE_MS, GROUND_CELL, SEEN_FULL, SearchedGround, freshestWay, leastSearchedWays, turnOrder, waysText } from "./searchedGround";

/** A ground on a clock of its own: `later()` moves it past BEFORE_MS. */
function clocked(): { g: SearchedGround; later: () => void } {
  let t = 1_000_000;
  return { g: new SearchedGround(() => t), later: () => (t += BEFORE_MS) };
}

/** The eyes saw every column of the square x0..x1, z0..z1. */
function seeSquare(g: SearchedGround, x0: number, x1: number, z0: number, z1: number): void {
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) g.addSeen(x, z);
}

test("a cell is searched by the columns the eyes saw in it (each once), or at once by the feet; searched before: 20 s ago or longer", () => {
  const { g, later } = clocked();
  assert.equal(g.empty, true);
  assert.equal(g.shareAt(5, 5), 0);
  for (let i = 0; i < SEEN_FULL / 2; i++) g.addSeen(i % GROUND_CELL, Math.floor(i / GROUND_CELL));
  // The same columns again count nothing.
  for (let i = 0; i < SEEN_FULL / 2; i++) g.addSeen(i % GROUND_CELL + 0.7, Math.floor(i / GROUND_CELL) + 0.2);
  assert.equal(g.shareAt(3, 3), 0, "seen just now: not searched before");
  later();
  assert.equal(g.shareAt(3, 3), 0.5);
  seeSquare(g, 0, 15, 0, 15);
  assert.equal(g.shareAt(15.9, 0), 1, "a cell first seen 20 s ago counts with all its columns");
  assert.equal(g.shareAt(-1, 0), 0, "the cell west of it: none");
  g.addWalked(-8, -8);
  assert.equal(g.shareAt(-16, -1), 0);
  later();
  assert.equal(g.shareAt(-16, -1), 1, "walked through: searched");
  assert.deepEqual(g.size(), { seen: 1, searched: 2, walked: 1 });
  assert.equal(g.empty, false);
});

test("each way: the ground seen east of a place counts east, not west; beyond an area, the ground further out than it", () => {
  const { g, later } = clocked();
  const here = { x: 0, y: 64, z: 0 };
  // Seen before: the ground 48 to 200 east, 200 wide.
  seeSquare(g, 48, 200, -100, 100);
  assert.equal(g.wayShares(here)[2], 0, "seen now is not searched before");
  later();
  const shares = g.wayShares(here);
  assert.ok(shares[2] > 0.6, `east ${shares[2]}`);
  assert.equal(shares[6], 0, "west");
  assert.ok(shares[0] < 0.05, `north ${shares[0]}`);
  assert.deepEqual(leastSearchedWays(shares).slice(0, 3), ["south-west", "west", "north-west"], "the least searched first, by the compass among equals");
  assert.ok(!leastSearchedWays(shares).includes("east"));
  assert.match(waysText(shares), /^south-west 0 %.*east \d+ %$/);
  // An area 40 east: the ground beyond it searched; one 40 west: not.
  assert.ok(g.beyond(here, { x: 40, y: 64, z: 0 }) > 0.6);
  assert.equal(g.beyond(here, { x: -40, y: 64, z: 0 }), 0);
});

test("the turn: the right turn of the square, unless it leads into searched ground and another way's much less", () => {
  const none = [0, 0, 0, 0, 0, 0, 0, 0];
  assert.equal(freshestWay(none, turnOrder(0, false)), 2, "heading north, nothing searched: east, the right turn");
  const eastSearched = [0, 0, 0.9, 0, 0, 0, 0, 0];
  assert.equal(freshestWay(eastSearched, turnOrder(0, false)), 6, "east searched: west, the left turn");
  // Within the slack the square's own turn stays.
  assert.equal(freshestWay([0.2, 0.2, 0.3, 0.2, 0.2, 0.2, 0.1, 0.2], turnOrder(0, false)), 2);
  // All but the way back searched: back.
  assert.equal(freshestWay([1, 1, 1, 1, 0, 1, 1, 1], turnOrder(0, true)), 4);
  // A stalled leg does not go on straight even when that way is the least searched.
  assert.ok(!turnOrder(0, true).includes(0));
  assert.equal(freshestWay([0, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9], turnOrder(0, true)), 2, "straight on failed: the right turn of the rest");
  assert.equal(freshestWay([0, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9], turnOrder(0, false)), 0, "a leg that ran its length goes on straight when only that way is new");
  // Only among the ways open in sight: rock all round, the square's right turn whatever is unseen.
  assert.deepEqual(turnOrder(0, true, new Set()), [2], "in a body of rock: the right turn alone");
  assert.equal(freshestWay(eastSearched, turnOrder(0, true, new Set())), 2);
  // Open east and north-west only, east searched: north-west; open west only (the way it came): west.
  assert.deepEqual(turnOrder(0, true, new Set([2, 7])), [2, 7]);
  assert.equal(freshestWay(eastSearched, turnOrder(0, true, new Set([2, 7]))), 7);
  assert.equal(freshestWay([0, 0, 0, 0, 0, 0, 0.9, 0], turnOrder(0, true, new Set([6]))), 6, "the open way back over searched ground before the rock");
});

test("13k: the cells changed for the trace, once each; restored as searched long ago (walked whole, seen by the count)", () => {
  let now = 1_000_000;
  const g = new SearchedGround(() => now);
  for (let x = 0; x < 16; x++) for (let z = 0; z < 2; z++) g.addSeen(x, z);
  g.addWalked(40, 40);
  const told = new Map<number, number>();
  const first = g.cellsChangedSince(told).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(first, [[0, 0, 32, 0], [2, 2, 0, 1]]);
  assert.deepEqual(g.cellsChangedSince(told), [], "nothing new: nothing again");
  g.addSeen(3, 5);
  assert.deepEqual(g.cellsChangedSince(told), [[0, 0, 33, 0]]);
  // A resumed run's ground: the cells searched before at once (not only after BEFORE_MS).
  now = 5_000_000;
  const back = new SearchedGround(() => now);
  assert.equal(back.restore([...first, [0, 0, 33, 0], [9, 9, Number.NaN, 0]]), 3);
  assert.equal(back.shareAt(5, 5), 1, "32 or more columns: searched in full");
  assert.equal(back.shareAt(40, 40), 1, "walked");
  assert.equal(back.shareAt(200, 200), 0);
});
