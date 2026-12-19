// Round 11m (wallHold.ts, wallWindow.ts): the guard on the bot's own walls while two or more that strike stand at them, the
// hold's limit, and the window's side, on z10y-s5's walls at (791, 72, 1380).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { HOLD_ARRIVE_MS, SHUT_FOR, WALL_HOLD_LONG_MS, guardCost, holdLimitMs, insideCell, shutRound, strikesAtWalls, wallCellsOf, wallHoldKnobs, wallsStandingRound, type Cell } from "./wallHold";
import { WINDOW_PASSES, windowPick, type WindowMob } from "./wallWindow";

const knobsWere = { ...wallHoldKnobs };
afterEach(() => {
  Object.assign(wallHoldKnobs, knobsWere);
});

const FEET: Cell = { x: 791, y: 72, z: 1380 };
const key = (c: Cell): string => `${c.x},${c.y},${c.z}`;
/** z10y-s5's place round the walls: the fortress's roof at y 71 (nether bricks) under the pocket, air above the walls. */
function placeWith(walls: ReadonlyArray<Cell>, extra: ReadonlyArray<Cell> = []): { solid: (c: Cell) => boolean; free: (c: Cell) => boolean } {
  const blocks = new Set([...walls, ...extra].map(key));
  const solid = (c: Cell): boolean => c.y <= 71 || blocks.has(key(c));
  return { solid, free: (c) => !solid(c) };
}
const WALLS = wallCellsOf(FEET);
const mob = (id: number, x: number, z: number, height = 2.4, y = 72, name = "wither_skeleton"): WindowMob => ({ id, name, x, y, z, height });

test("the walls' eight cells and when they are shut (11m)", () => {
  assert.equal(WALLS.length, 8);
  assert.deepEqual(new Set(WALLS.map(key)), new Set(["792,72,1380", "792,73,1380", "790,72,1380", "790,73,1380", "791,72,1381", "791,73,1381", "791,72,1379", "791,73,1379"]));
  const all = placeWith(WALLS);
  assert.equal(wallsStandingRound(all.solid, FEET), 8);
  assert.equal(shutRound(all.solid, FEET), true);
  // z10y-s5 at -10.6 s: the walk dug the east head wall.
  const dug = placeWith(WALLS.filter((c) => key(c) !== "792,73,1380"));
  assert.equal(shutRound(dug.solid, FEET), false, "one dug: not shut");
  assert.equal(shutRound(dug.solid, FEET, null, true), true, "a gap of one still counts for the guard (no bot passes it)");
  const window = { x: 792, y: 72, z: 1380 };
  const windowed = placeWith(WALLS.filter((c) => key(c) !== key(window)));
  assert.equal(shutRound(windowed.solid, FEET, window), true, "the hold's own window");
  const two = placeWith(WALLS.filter((c) => key(c) !== "792,73,1380" && key(c) !== "792,72,1380"));
  assert.equal(shutRound(two.solid, FEET, null, true), false, "two open: a door, not walls");
});

test("the guard: no dig of a wall cell, no tower step in the cell, only while the walls stay shut (11m)", () => {
  for (const w of WALLS) assert.equal(guardCost(FEET, w, "dig") >= 100, true, `dig ${key(w)}`);
  assert.equal(guardCost(FEET, { x: 791.5, y: 73.2, z: 1380.5 }, "dig"), 0, "the cell over the head (not a wall): as ever");
  assert.equal(guardCost(FEET, { x: 791, y: 71, z: 1380 }, "dig"), 0, "the floor: as ever");
  assert.equal(guardCost(FEET, { x: 793, y: 72, z: 1380 }, "dig"), 0, "beyond the walls");
  assert.equal(guardCost(FEET, { x: 792, y: 72, z: 1379 }, "dig"), 0, "a corner cell: not a wall");
  assert.equal(guardCost(FEET, FEET, "place") >= 100, true, "the plugin's tower step: a block into the feet's cell");
  assert.equal(guardCost(FEET, { x: 792, y: 72, z: 1380 }, "place"), 0, "a block elsewhere: as ever");
  assert.equal(guardCost(null, { x: 792, y: 73, z: 1380 }, "dig"), 0, "no guard now (fewer than two, not shut, the knob off)");
  assert.equal(guardCost(null, FEET, "place"), 0);
});

test("the kinds the walls keep out: the shield rule's melee and axe mobs, a big cube (11m)", () => {
  assert.equal(strikesAtWalls({ name: "wither_skeleton" }), true);
  assert.equal(strikesAtWalls({ name: "piglin_brute" }), true);
  assert.equal(strikesAtWalls({ name: "hoglin" }), true);
  assert.equal(strikesAtWalls({ name: "magma_cube" }, true), true, "a big cube");
  assert.equal(strikesAtWalls({ name: "magma_cube" }), false, "a small one");
  assert.equal(strikesAtWalls({ name: "blaze" }), false, "a shooter: the walls are no shelter from it");
  assert.equal(strikesAtWalls({ name: "skeleton" }), false);
  assert.equal(strikesAtWalls({ name: "zombie" }), false, "a plain mob");
});

test("the hold's limit: 60 s as before, the long hold with two or more at the walls or the window's fight under way (11m)", () => {
  assert.equal(SHUT_FOR, 2);
  assert.equal(holdLimitMs(60_000, 0, null), 60_000);
  assert.equal(holdLimitMs(60_000, 1, null), 60_000, "one alone: the shield rule outside, as before");
  assert.equal(holdLimitMs(60_000, 2, null), WALL_HOLD_LONG_MS, "z10y-s5's two at the walls");
  assert.equal(holdLimitMs(60_000, 3, null), WALL_HOLD_LONG_MS);
  assert.equal(holdLimitMs(60_000, 1, 4000), WALL_HOLD_LONG_MS, "the window struck 4 s ago: the last one fought to its end");
  assert.equal(holdLimitMs(60_000, 1, 30_000), 60_000, "the window quiet: as before");
  wallHoldKnobs.longHold = false;
  assert.equal(holdLimitMs(60_000, 2, 1000), 60_000, "the knob off: the line's 60 s");
});

test("one inside the walls: its box in the bot's cell's column, or over a gap of them; the arrival's hold (11m)", () => {
  // The second A/B's hold rep 3: the skeleton at (791.4, 72, 1380.7) in the cell with the bot, 14 blows.
  assert.equal(insideCell(FEET, { x: 791.4, y: 72, z: 1380.7 }), true);
  // z10y-s5 at -6.1 s: 35199 at (792.8, 73, 1380.3) on the dug head wall's feet wall; at -7.3 35201 at (792, 73, 1380.4).
  assert.equal(insideCell(FEET, { x: 792, y: 73, z: 1380.4 }), true, "on the stub, its box in the cell's column");
  assert.equal(insideCell(FEET, { x: 792.8, y: 73, z: 1380.3 }), false, "beyond the cell (its box 792.45 on)");
  assert.equal(insideCell(FEET, { x: 793.5, y: 72, z: 1380.5 }), false, "beyond the wall");
  assert.equal(insideCell(FEET, { x: 792.5, y: 72, z: 1379.4 }), false, "the corner cell");
  assert.equal(insideCell(FEET, { x: 791.5, y: 75, z: 1380.5 }), false, "over the walls' top");
  assert.equal(HOLD_ARRIVE_MS >= 5000 && HOLD_ARRIVE_MS <= 15_000, true, "a few seconds for a group 8 off to come");
});

test("the window's side: a wither skeleton beyond a wall, the head wall over it, the floor under it, the cell beyond free (11m)", () => {
  const p = placeWith(WALLS);
  // The line's probe at 61.5 s: one at (793.5, 72, 1380.4), east beyond the wall.
  const east = windowPick(FEET, [mob(1, 793.5, 1380.4)], p.solid, p.free);
  assert.ok(east, "east");
  assert.deepEqual(east.window, { x: 792, y: 72, z: 1380 }, "the window at the feet, the head wall over it");
  assert.deepEqual(east.side, [1, 0]);
  assert.equal(windowPick(FEET, [mob(1, 791.5, 1378.3)], p.solid, p.free)?.window.z, 1379, "north");
  assert.equal(windowPick(FEET, [mob(1, 789.4, 1380.6)], p.solid, p.free)?.window.x, 790, "west");
  // Not at a window: too far out, off the line, another level.
  assert.equal(windowPick(FEET, [mob(1, 795.3, 1380.3)], p.solid, p.free), null, "3.8 out: beyond the sword through the window");
  assert.equal(windowPick(FEET, [mob(1, 793.5, 1381.5)], p.solid, p.free)?.corner, 1, "a block off the line beyond: through the corner cell beside");
  assert.equal(windowPick(FEET, [mob(1, 793.5, 1382.6)], p.solid, p.free), null, "two off the line");
  assert.equal(windowPick(FEET, [mob(1, 793.5, 1380.5, 2.4, 73)], p.solid, p.free), null, "a level up");
  // Never for a mob that passes a block's height.
  assert.equal(WINDOW_PASSES < 1.95, true);
  assert.equal(windowPick(FEET, [mob(1, 793.5, 1380.5, 0.52, 72, "magma_cube")], p.solid, p.free), null, "a small cube");
  // The place: the head wall standing (the lintel), the floor under the window, the cell beyond free.
  const noLintel = placeWith(WALLS.filter((c) => key(c) !== "792,73,1380"));
  assert.equal(windowPick(FEET, [mob(1, 793.5, 1380.5)], noLintel.solid, noLintel.free), null, "the head wall gone: a mob would climb in over the feet wall (z10y-s5)");
  const blocked = placeWith(WALLS, [{ x: 793, y: 72, z: 1380 }]);
  assert.equal(windowPick(FEET, [mob(1, 793.5, 1380.5)], blocked.solid, blocked.free), null, "the cell beyond solid");
  const noFloor = { solid: (c: Cell) => (c.x === 792 && c.y === 71 && c.z === 1380 ? false : p.solid(c)), free: (c: Cell) => !(c.x === 792 && c.y === 71 && c.z === 1380 ? false : p.solid(c)) };
  assert.equal(windowPick(FEET, [mob(1, 793.5, 1380.5)], noFloor.solid, noFloor.free), null, "no floor to set the block back on");
});

test("the window's corner: a wither skeleton in the corner cell beside a window's cell, where the drill's stood most (11m)", () => {
  const p = placeWith(WALLS);
  // The fix's first A/B rep: W279 at (792.5, 72, 1379.4) and (792.5, 72, 1381.6), W277 at (789.6, 72, 1379.3) for long.
  const ne = windowPick(FEET, [mob(1, 792.5, 1379.4)], p.solid, p.free);
  assert.ok(ne, "the north-east corner");
  assert.deepEqual(ne.side, [1, 0], "the east window (the first of the two beside it)");
  assert.equal(ne.corner, -1, "the corner north of the window's line (z less): the bot crouches south");
  const se = windowPick(FEET, [mob(1, 792.5, 1381.6)], p.solid, p.free);
  assert.deepEqual(se?.side, [1, 0]);
  assert.equal(se?.corner, 1);
  const nw = windowPick(FEET, [mob(1, 789.6, 1379.3)], p.solid, p.free);
  assert.ok(nw && (nw.window.x === 790 || nw.window.z === 1379), "the north-west corner: the west or the north window");
  assert.equal(windowPick(FEET, [mob(1, 792.5, 1380.5)], p.solid, p.free), null, "in the window's own cell: none can stand there (the lintel)");
  // The open window first: a corner mob beside the north window, the north window open.
  const north = { x: 791, y: 72, z: 1379 };
  const opened = placeWith(WALLS.filter((c) => key(c) !== key(north)));
  assert.deepEqual(windowPick(FEET, [mob(1, 792.5, 1379.4)], opened.solid, opened.free, north)?.window, north);
  // Beyond a solid corner cell, the cell beyond the window free: through that one; both solid: none.
  const filled = placeWith(WALLS, [{ x: 792, y: 72, z: 1379 }]);
  assert.deepEqual(windowPick(FEET, [mob(1, 793.5, 1379.4)], filled.solid, filled.free)?.side, [1, 0], "through the cell beyond");
  const both = placeWith(WALLS, [{ x: 792, y: 72, z: 1379 }, { x: 793, y: 72, z: 1380 }, { x: 791, y: 72, z: 1378 }]);
  assert.equal(windowPick(FEET, [mob(1, 793.5, 1379.4)], both.solid, both.free), null, "no way for the sight");
  // A line mob before a corner one when nearer by the score (the line's 2 against the corner's 1.41: the corner first).
  const two = windowPick(FEET, [mob(1, 793.5, 1380.5), mob(2, 790.5, 1381.5)], p.solid, p.free);
  assert.equal(two?.mob.id, 2, "the corner's 1.41 before the line's 2");
});

test("the window's pick: the open window's mob first, else the nearest; a wall cell open but not the window is no window (11m)", () => {
  const open = { x: 792, y: 72, z: 1380 };
  const p = placeWith(WALLS.filter((c) => key(c) !== key(open)));
  const both = [mob(1, 793.9, 1380.5), mob(2, 791.5, 1378.5)];
  assert.deepEqual(windowPick(FEET, both, p.solid, p.free, open)?.window, open, "the open one's (2.4 out) before the nearer north (2.0)");
  assert.equal(windowPick(FEET, both, p.solid, p.free, null)?.mob.id, 2, "no window of its own open: the nearest, north (the east cell is a gap)");
  const shut = placeWith(WALLS);
  assert.equal(windowPick(FEET, both, shut.solid, shut.free)?.mob.id, 2, "both shut: the nearest");
});
