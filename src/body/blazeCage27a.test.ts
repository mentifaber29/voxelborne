// Round 27a (docs/phases/27a.md): z27d's death (snap-ea5cfa01, 85.6 min, the Nether, "burned to a crisp while fighting Blaze" in
// mc.blazeCage at the fortress's spawner (-140, 70, -440), an open platform). The pure halves of cageTowardBlazeKnobs (blazeCage.ts):
// `step` (standMobCells): a stand other than the bot's own is read for a mob in every cell its walls take there (24c3's
//   wallCellsOf) but the bot's own cell and the one over it. The last emergency began at (-138, 70, -441) at 9.1, burning; 21a's
//   `fewer` took the cell a step north (5 walls against 7) under a blaze hovering over it (the rim watch's blaze 3.3 off), in no cell
//   the step's test read (its feet and head); the blaze sank into the step's walls as the bot walked there: three blows (5.8 of the
//   9.1), `mm++xx` (2 of 6, not enclosed), the fire the rest.
// `salvo` and `walk` (the owner's word of 2026-12-12: the build's shield to a shot only at its stand, the blocks again at once)
// are the build loop's wiring and the cage phase's flag for the reflexes (cagePhase.ts salvoWalk, tested here); measured on the
// server (blazeCage27a.itest.ts, BLAZE27A_CASE=call).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { boxInCells, cageTowardBlazeKnobs, standMobCells, wallCellsOf, wallInStand } from "./blazeCage";
import { emergencyWalls, fillable, kindOf, planFor, type CellInfo, type CellLookup, type V3, type WorldNow } from "./cagePlan";
import { salvoWalk } from "./cagePhase";
import { readSite } from "./testing/siteFixture";
import { siteWorld } from "./testing/siteWorld";

/** A blaze's box (the game's: 0.6 wide, 1.8 high). */
const BLAZE = { width: 0.6, height: 1.8 };
const k = (c: V3): string => `${c.x},${c.y},${c.z}`;

test("27a3: `step` on by default, `salvo` and `walk` off again (the owner's word); CAGE27A=salvo: all three; off: the line; read when asked, so .env's value counts", () => {
  const was = process.env.CAGE27A;
  try {
    delete process.env.CAGE27A;
    assert.deepEqual({ ...cageTowardBlazeKnobs }, { step: true, salvo: false, walk: false });
    process.env.CAGE27A = "salvo";
    assert.deepEqual({ ...cageTowardBlazeKnobs }, { step: true, salvo: true, walk: true });
    process.env.CAGE27A = "step";
    assert.deepEqual({ ...cageTowardBlazeKnobs }, { step: true, salvo: false, walk: false });
    process.env.CAGE27A = "off";
    assert.deepEqual({ ...cageTowardBlazeKnobs }, { step: false, salvo: false, walk: false });
  } finally {
    if (was === undefined) delete process.env.CAGE27A;
    else process.env.CAGE27A = was;
  }
});

test("27a: a stand's mob cells: its feet and head for the bot's own cell or with the knob off; for another stand every cell its walls take there but the bot's own cell and the one over it", () => {
  const here = { x: -138, y: 70, z: -441 };
  const step = { x: -138, y: 70, z: -442 };
  const feetHead = [step, { ...step, y: 71 }].map(k);
  assert.deepEqual(standMobCells(step, here, false).map(k), feetHead);
  assert.deepEqual(standMobCells(here, here, true).map(k), [here, { ...here, y: 71 }].map(k));
  const cells = standMobCells(step, here, true).map(k);
  // wallCellsOf's 11 but the two of the bot's own cell (a side of the step at the feet and the head).
  assert.equal(cells.length, 9);
  for (const c of ["-138,70,-442", "-138,71,-442", "-138,72,-442", "-137,70,-442", "-139,71,-442", "-138,70,-443", "-138,71,-443"]) assert.ok(cells.includes(c), c);
  for (const c of ["-138,70,-441", "-138,71,-441", "-138,72,-441", "-138,73,-442"]) assert.ok(!cells.includes(c), c);
  assert.deepEqual(new Set(cells), new Set(wallCellsOf(step).map(k).filter((c) => c !== "-138,70,-441" && c !== "-138,71,-441")));
  // A stand two off (wallInStand's floor stands within WALL_IN_NEAR): its walls' cells whole.
  assert.equal(standMobCells({ x: -140, y: 70, z: -441 }, here, true).length, 11);
});

/** z27d's place as its last emergency began (the fixture 27a-z27d-cage: the bot's six blocks of that emergency and the fires out), as the cage reads it. */
function placeOf(): { lookup: CellLookup; world: WorldNow } {
  const site = readSite("27a-z27d-cage");
  const w = siteWorld(site, () => "minecraft:netherrack");
  const full = (p: V3): boolean => {
    const b = w.getBlock(new Vec3(p.x, p.y, p.z)) as unknown as { boundingBox?: string; shapes?: number[][] } | null;
    return !!b && b.boundingBox === "block" && Array.isArray(b.shapes) && b.shapes.length === 1 && b.shapes[0].join() === "0,0,0,1,1,1";
  };
  const lookup: CellLookup = (x, y, z): CellInfo | null => {
    const b = w.getBlock(new Vec3(x, y, z));
    return b ? { name: b.name, full: full({ x, y, z }) } : null;
  };
  const world: WorldNow = { full, open: (p) => fillable(kindOf(lookup(p.x, p.y, p.z))), post: (p) => /fence/.test(lookup(p.x, p.y, p.z)?.name ?? "") };
  return { lookup, world };
}

test("27a: at z27d's place the step north under the hovering blaze is the line's choice and not the fix's: its own cell then (7 walls, closable); with no blaze the step as before, and a blaze in the step's head cell or in the bot's own cell is read as before", () => {
  const { lookup, world } = placeOf();
  const plan = planFor(lookup, { x: -140, y: 70, z: -440 }, 3);
  assert.deepEqual(plan.interior, { x0: -142, x1: -138, y0: 70, y1: 72, z0: -442, z1: -438 });
  const sides = (s: V3): V3[] | null => emergencyWalls(plan, world, s)?.cells.filter((c) => c.y !== s.y + 2) ?? null;
  // The bot at (-137.52, 70, -440.01): its cell (-138, 70, -441), on the line to the one south.
  const here = { x: -138, y: 70, z: -441 };
  const step = { x: -138, y: 70, z: -442 };
  assert.equal(sides(here)!.length, 6);
  assert.equal(emergencyWalls(plan, world, here)!.cells.length, 7);
  assert.equal(emergencyWalls(plan, world, step)!.cells.length, 5);
  assert.deepEqual(new Set(emergencyWalls(plan, world, step)!.cells.map(k)), new Set(["-139,70,-442", "-138,70,-441", "-139,71,-442", "-138,71,-441", "-138,72,-442"]));
  const mobs = (blazes: V3[], walls: boolean) => (s: V3): boolean => blazes.some((b) => boxInCells(b, BLAZE.width, BLAZE.height, standMobCells(s, here, walls)));
  // No blaze: 21a's `fewer` steps north (5 against 7), knob or not.
  for (const walls of [false, true]) assert.deepEqual(wallInStand(plan, lookup, here, sides, mobs([], walls), true), { stand: step, closable: true });
  // The rim watch's blaze 3.3 off at the emergency's start (13 s before at (-136.9, 72.1, -441.7) and (-136.9, 71.2, -441.7), the
  // east fence's line; 3.3 off the bot there is 72.8): over the step's head, in the cell over it and in no cell of the bot's own walls.
  const rim = { x: -136.9, y: 72.8, z: -441.7 };
  assert.ok(Math.abs(Math.hypot(rim.x + 137.52, rim.y - 70, rim.z + 440.01) - 3.3) < 0.05);
  assert.equal(boxInCells(rim, BLAZE.width, BLAZE.height, [step, { ...step, y: 71 }]), false);
  assert.equal(boxInCells(rim, BLAZE.width, BLAZE.height, [{ ...step, y: 72 }]), true);
  assert.equal(boxInCells(rim, BLAZE.width, BLAZE.height, emergencyWalls(plan, world, here)!.cells), false);
  // The line: under it (the run's walk of 1.4 s); the fix: where it stands.
  assert.deepEqual(wallInStand(plan, lookup, here, sides, mobs([rim], false), true), { stand: step, closable: true });
  assert.deepEqual(wallInStand(plan, lookup, here, sides, mobs([rim], true), true), { stand: here, closable: true });
  // Where it struck from first, 0.7 s in (-137.4, 71.5, -441.6): in the step's head cell, which the line read too.
  const struck = { x: -137.4, y: 71.5, z: -441.6 };
  for (const walls of [false, true]) assert.deepEqual(wallInStand(plan, lookup, here, sides, mobs([struck], walls), true), { stand: here, closable: true });
  // A blaze in the bot's own cell (24c3's d1 rep 1): its own refused, the step north as before (its side there is the bot's own cell).
  const inOwn = { x: -137.5, y: 70.2, z: -440.6 };
  for (const walls of [false, true]) assert.deepEqual(wallInStand(plan, lookup, here, sides, mobs([inOwn], walls), true), { stand: step, closable: true });
});

test("27a: a blaze beside the step's walls but in none of their cells (the diagonal, two cells off, over the cell over the head) does not pass the step over", () => {
  const here = { x: -138, y: 70, z: -441 };
  const step = { x: -138, y: 70, z: -442 };
  const cells = standMobCells(step, here, true);
  for (const b of [{ x: -136.5, y: 70.2, z: -442.5 }, { x: -138.5, y: 70.2, z: -444.5 }, { x: -137.5, y: 73.1, z: -441.5 }]) assert.equal(boxInCells(b, BLAZE.width, BLAZE.height, cells), false, k(b));
});


test("27a: the reflexes' shield beside the program stays down only on the build's own walks (salvoWalk)", () => {
  const interior = { x0: -142, x1: -138, y0: 70, y1: 72, z0: -442, z1: -438 };
  const build = { phase: "build" as const, interior, since: 0 };
  // The build's own passes (`salvo`): down while it walks, up beside it standing (the stand's shield to a shot).
  assert.equal(salvoWalk({ ...build, salvo: true }, true), true);
  assert.equal(salvoWalk({ ...build, salvo: true }, false), false);
  // The line, the way in, the thinning (no `salvo`), the build through (21a: no shield beside anyway), the farm, no cage.
  assert.equal(salvoWalk(build, true), false);
  assert.equal(salvoWalk({ ...build, salvo: true, through: true }, true), false);
  assert.equal(salvoWalk({ phase: "farm", interior, since: 0, salvo: true }, true), false);
  assert.equal(salvoWalk(null, true), false);
});
