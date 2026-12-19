// Round wall3 (docs/phases/wall3.md; tobyclara1 run 13, 2026-12-11, "Toby was slain by Wither Skeleton" at (71, 64, -184) in a
// Nether fortress; the owner's word the same day), pure: the walls' cell after a knock (walls.ts nearKnockCell, knockStepOf's
// `near`), a side over a drop counted shut (wallHold.ts shutRoundWithDrops), and the hold beside the reflexes (wallsBeside.ts).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { idleHeld } from "./holds";
import { knockKnobs, knockStepOf, nearKnockCell, standsIn, type CellLookup, type Point } from "./walls";
import { dropSideOpen, setWallDrops, shutRoundWithDrops, wallDropKnobs, wallDropsAt, type Cell } from "./wallHold";
import { WALLS_HOLD_IDLE, endHeldWalls, forgetHeldWalls, heldWallsActive, holdWallsBeside, standsInHeldWalls, takeHeldWords } from "./wallsBeside";
import type { WallWindow } from "./wallWindow";

const knobsWere = { ...wallDropKnobs };
afterEach(() => {
  Object.assign(wallDropKnobs, knobsWere);
});

const key = (c: Point): string => `${c.x},${c.y},${c.z}`;

/** Run 13's place at the second walls: a fortress bridge at y 63 east of x 72, a drop of 7 west of it (x 71 open down to 57). */
function run13(): { lookup: CellLookup; solid: Set<string> } {
  const solid = new Set<string>();
  for (let x = 72; x <= 74; x++) for (let z = -187; z <= -181; z++) solid.add(key({ x, y: 63, z }));
  const lookup: CellLookup = (x, y, z) => (solid.has(key({ x, y, z })) ? { name: "nether_bricks", boundingBox: "block" } : { name: "air", boundingBox: "empty" });
  return { lookup, solid };
}

test("wall3: near is the default, back the line", () => {
  const raw = process.env.WALLS_KNOCK?.trim().toLowerCase();
  assert.equal(knockKnobs.answer, raw === "off" || raw === "back" || raw === "anew" ? raw : "near");
});

test("wall3: run 13, knocked west to the drop's rim with the wither skeleton in the walls' cell: never back into its cell", () => {
  const { lookup } = run13();
  const feet = { x: 72, y: 64, z: -184 };
  const pos = { x: 71.75, y: 64, z: -183.5 };
  // The wither skeleton at (72.7, 64, -183.3), its box 0.7 wide: the cells (72, -184), (73, -184), (72, -183), (73, -183).
  const mob = { x0: 72.35, x1: 73.05, z0: -183.65, z1: -182.95 };
  const held = (c: Point): boolean => mob.x0 < c.x + 1 && mob.x1 > c.x && mob.z0 < c.z + 1 && mob.z1 > c.z;
  const cells = { stands: (c: Point) => standsIn(lookup, c), held };
  // The line: back into the cell the skeleton stands in (the trace's three steps, a blow at each).
  assert.deepEqual(knockStepOf(feet, pos, "back")?.feet, feet);
  // The fix: the cell over the drop has no floor, the walls' own and the south one hold the skeleton: the north one, anew.
  const step = knockStepOf(feet, pos, "near", cells);
  assert.deepEqual(step, { feet: { x: 72, y: 64, z: -185 }, anew: true, from: { x: 71, y: 64, z: -184 } });
  assert.deepEqual(nearKnockCell(64, pos, cells), { x: 72, y: 64, z: -185 });
});

test("wall3: near steps back into its own cell when that is the nearest free one, and takes none when none is free", () => {
  const { lookup } = run13();
  const feet = { x: 73, y: 64, z: -184 };
  const cells = { stands: (c: Point) => standsIn(lookup, c), held: () => false };
  // Over the edge into the west cell (on the bridge): the nearest is the cell it is in; the walls' own is one further.
  assert.deepEqual(knockStepOf(feet, { x: 72.6, y: 64, z: -183.5 }, "near", cells), { feet: { x: 72, y: 64, z: -184 }, anew: true, from: { x: 72, y: 64, z: -184 } });
  // Over the edge of its own cell only: back to its middle, as 8v5's back.
  assert.deepEqual(knockStepOf(feet, { x: 73.15, y: 64, z: -183.5 }, "near", cells), { feet, anew: false, from: feet });
  // Every cell round it held: no step.
  assert.equal(knockStepOf(feet, { x: 72.6, y: 64, z: -183.5 }, "near", { stands: cells.stands, held: () => true }), null);
  // Without the cells' read (a caller of before), near is back.
  assert.deepEqual(knockStepOf(feet, { x: 72.6, y: 64, z: -183.5 }, "near")?.feet, feet);
});

test("wall3: standsIn: a full floor, the feet and head free, no hazard, no floor a body does not stand on", () => {
  const blocks = new Map<string, { name: string; boundingBox: string }>();
  const lookup: CellLookup = (x, y, z) => blocks.get(key({ x, y, z })) ?? { name: "air", boundingBox: "empty" };
  const c = { x: 0, y: 64, z: 0 };
  assert.equal(standsIn(lookup, c), false, "no floor");
  blocks.set("0,63,0", { name: "stone", boundingBox: "block" });
  assert.equal(standsIn(lookup, c), true);
  blocks.set("0,65,0", { name: "stone", boundingBox: "block" });
  assert.equal(standsIn(lookup, c), false, "the head cell full");
  blocks.delete("0,65,0");
  blocks.set("0,64,0", { name: "lava", boundingBox: "empty" });
  assert.equal(standsIn(lookup, c), false, "lava at the feet");
  blocks.delete("0,64,0");
  blocks.set("0,63,0", { name: "magma_block", boundingBox: "block" });
  assert.equal(standsIn(lookup, c), false, "magma");
});

test("wall3: a side over a drop counts shut while it is a drop; a floor put under it, or the knob off, opens it", () => {
  const feet = { x: 72, y: 64, z: -185 };
  const solid = new Set<string>();
  for (const [dx, dz] of [[1, 0], [0, 1], [0, -1]]) for (const dy of [0, 1]) solid.add(key({ x: feet.x + dx, y: feet.y + dy, z: feet.z + dz }));
  const isSolid = (c: Cell): boolean => solid.has(key(c));
  const west = [[-1, 0]] as const;
  assert.equal(dropSideOpen(isSolid, feet, west[0]), true);
  assert.equal(shutRoundWithDrops(isSolid, feet, [], null), false, "the line: the west side's two cells open");
  assert.equal(shutRoundWithDrops(isSolid, feet, west, null), true);
  // A block placed under the west cell: a mob walks in there now.
  solid.add(key({ x: 71, y: 63, z: -185 }));
  assert.equal(dropSideOpen(isSolid, feet, west[0]), false);
  assert.equal(shutRoundWithDrops(isSolid, feet, west, null), false);
  solid.delete(key({ x: 71, y: 63, z: -185 }));
  // Or two under it (a mob standing one lower reaches the bot, planWalls's drop).
  solid.add(key({ x: 71, y: 62, z: -185 }));
  assert.equal(dropSideOpen(isSolid, feet, west[0]), false);
  solid.delete(key({ x: 71, y: 62, z: -185 }));
  // The north wall dug (a walk's dig): open, drop or not.
  solid.delete(key({ x: 72, y: 64, z: -186 }));
  assert.equal(shutRoundWithDrops(isSolid, feet, west, null), false);
  assert.equal(shutRoundWithDrops(isSolid, feet, west, null, true), true, "11m's guard reads one gap as shut");
});

/** A bot of the test: its position and the cells it reads; no server. */
function fakeBot(pos: { x: number; y: number; z: number }, solid: Set<string>): Bot {
  return {
    entity: { position: pos, height: 1.8, onGround: true },
    entities: {},
    blockAt: (p: Point) => (solid.has(key({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) })) ? { name: "nether_bricks", boundingBox: "block" } : { name: "air", boundingBox: "empty" })
  } as unknown as Bot;
}

test("wall3: the hold beside the reflexes: under way in its walls (a drop side counted), chores held, over and said once", () => {
  wallDropKnobs.on = true;
  const feet = { x: 72, y: 64, z: -185 };
  const solid = new Set<string>();
  for (const [dx, dz] of [[1, 0], [0, 1], [0, -1]]) for (const dy of [0, 1]) solid.add(key({ x: feet.x + dx, y: feet.y + dy, z: feet.z + dz }));
  const pos = { x: 72.5, y: 64, z: -184.5 };
  const bot = fakeBot(pos, solid);
  const isSolid = (c: Cell): boolean => solid.has(key(c));
  let near = true;
  const window = { open: null } as unknown as WallWindow;
  setWallDrops(bot, feet, [[-1, 0]]);
  assert.deepEqual(wallDropsAt(bot, feet), [[-1, 0]]);
  assert.deepEqual(wallDropsAt(bot, { x: 0, y: 0, z: 0 }), [], "another cell's walls have none");
  holdWallsBeside(bot, { cell: feet, window, from: Date.now(), goesOn: () => near, limitMs: () => 60_000, dangerous: () => [] });
  assert.equal(idleHeld(bot), WALLS_HOLD_IDLE);
  assert.equal(standsInHeldWalls(bot, isSolid), true);
  assert.equal(heldWallsActive(bot, isSolid), true);
  // Nobody near any more: over.
  near = false;
  assert.equal(heldWallsActive(bot, isSolid), false);
  near = true;
  // Out of its cell: over.
  pos.x = 73.5;
  assert.equal(standsInHeldWalls(bot, isSolid), false);
  assert.equal(heldWallsActive(bot, isSolid), false);
  pos.x = 72.5;
  // The knob off: the line knows no such hold.
  wallDropKnobs.on = false;
  assert.equal(heldWallsActive(bot, isSolid), false);
  assert.deepEqual(wallDropsAt(bot, feet), []);
  wallDropKnobs.on = true;
  const since = Date.now();
  endHeldWalls(bot, "the hold in its walls over after 12 s (none near any more)");
  assert.equal(idleHeld(bot), null);
  assert.equal(heldWallsActive(bot, isSolid), false);
  assert.equal(takeHeldWords(bot, since), "the hold in its walls over after 12 s (none near any more)");
  assert.equal(takeHeldWords(bot, since), null, "taken once");
  forgetHeldWalls(bot);
  setWallDrops(bot, null);
  assert.equal(standsInHeldWalls(bot, isSolid), false);
});
