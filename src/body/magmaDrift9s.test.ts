// 9s: z9r-s3's death (docs/phases/9s.md) on its place (the fixture 9s-z9r-magma, server 3's Nether read after the death,
// the lava escape's two wall-off blocks set back to lava) and on worlds built in memory. off_magma's way from the magma
// step (801, 33, -2960) went to (796, 35, -2963) across a gap in the shore: the lava sea 2 under the floor's level there
// (past lavaOnWay's look of 2 under the feet's level) and 4 under the cell beside it (past lavaBesideStand's 3). And
// pearlHunt's walk toward a lone enderman over the lava sea's shore, which brought the bot down there.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { FireLookup } from "./fireWayOut";
import { lavaBesideStand, lavaOnWay, lavaUnder, supportsUnder, wayOffMagma } from "./magmaWayOff";
import { ROVE_LAVA, lavaByCellIn, loneFarEnderman, type SeenEnderman } from "./pearlHunt";
import { readSite, siteLookup } from "./testing/siteFixture";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromString(state: string, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const cache = new Map<string, Block>();
function make(state: string): Block {
  let b = cache.get(state);
  if (!b) {
    b = BlockFor.fromString(state.includes(":") ? state : `minecraft:${state}`, 0);
    cache.set(state, b);
  }
  return b;
}

/** The run's place; outside the box netherrack over the lava sea (y 31 and down). */
function place(): FireLookup {
  const inner = siteLookup(readSite("9s-z9r-magma"));
  return (p) => (inner(p) as unknown as Block | null) ?? make(p.y <= 31 ? "lava" : "netherrack");
}

/** Where the magma first hurt the bot (177.58 min) and off_magma's way of the run. */
const SPOT = { x: 801.7, y: 34, z: -2959.9 };
const LINE_CELL = new Vec3(796, 35, -2963);

test("9s: the run's spot stands on the magma step (801, 33, -2960), the lava sea open under the shore round it", () => {
  const lookup = place();
  assert.deepEqual(supportsUnder(lookup, SPOT).map((s) => `${s.cell} ${s.name}`), ["(801, 33, -2960) magma_block"]);
  // The gap the way crossed: open from the shore's level (33) down to the lava sea at 31.
  for (const [x, z] of [[799, -2961], [798, -2962], [799, -2962]]) assert.equal(lavaUnder(lookup, x, 33, z)?.toString(), `(${x}, 31, ${z})`);
  // The bridge's block of 177.44 and the nylium under the shore's step: no lava under them.
  assert.equal(lookup(new Vec3(800, 32, -2961))?.name, "netherrack");
  assert.equal(lavaUnder(lookup, 800, 33, -2961), null);
});

test("9s: the run's cell (796, 35, -2963) has the lava sea 4 below beside it, and the way to it the gap's lava 3 below the feet", () => {
  const lookup = place();
  assert.equal(lavaBesideStand(lookup, LINE_CELL), true);
  assert.notEqual(lavaOnWay(lookup, SPOT, LINE_CELL, 34), null);
  // Every way off from the spot passes beside lava or ends beside it: none (off_magma's step up or sneak follows).
  assert.equal(wayOffMagma(lookup, SPOT), null);
  // Nor from the other points of the step the reaction may start at (the body's middle over the step's edges).
  for (const here of [{ x: 801.5, y: 34, z: -2959.5 }, { x: 801.3, y: 34, z: -2959.75 }, { x: 801.65, y: 34, z: -2959.35 }]) assert.equal(wayOffMagma(lookup, here), null, `from ${JSON.stringify(here)}`);
});

/** A world in memory: a shelf of `floor` (by "x,z") at y 63, air over it to y 70, lava from y 54 down (a lava sea 8 under the shelf) where no floor is, `deep` columns ending on stone at y 56 instead. */
function shelf(floor: Record<string, string>, deep: Set<string> = new Set()): FireLookup {
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    const f = floor[`${x},${z}`];
    if (y > 70) return make("stone");
    if (y >= 64) return make("air");
    if (f) return y === 63 ? make(f) : make("stone");
    if (deep.has(`${x},${z}`)) return y <= 56 ? make("stone") : make("air");
    return y <= 54 ? make("lava") : make("air");
  };
}

/** A strip of floor x0..x1 by z0..z1 into `into`. */
function strip(x0: number, x1: number, z0: number, z1: number, block: string, into: Record<string, string> = {}): Record<string, string> {
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) into[`${x},${z}`] = block;
  return into;
}

test("9s: on a shelf over a lava sea 8 down, the way across a gap in the shelf is no way, nor a stand by the gap; a way on a floor clear of it is", () => {
  // Magma at x 0..1 (z 0..4), a gap at x 2..3 open down to the sea, basalt beyond it at x 4..6; north and south of the
  // strip (z -1, z 5) the sea's open edge too.
  const floor = strip(0, 1, 0, 4, "magma_block");
  strip(4, 6, 0, 4, "basalt[axis=y]", floor);
  const here = { x: 1.5, y: 64, z: 2.5 };
  const lookup = shelf(floor);
  // Across the gap to (5, 64, 2), no lava beside that stand itself: the gap's lava 10 under the feet on the way.
  assert.equal(lavaBesideStand(lookup, new Vec3(5, 64, 2)), false);
  assert.notEqual(lavaOnWay(lookup, here, new Vec3(5, 64, 2), 64), null);
  // By the gap's far rim: the gap beside it.
  assert.equal(lavaBesideStand(lookup, new Vec3(4, 64, 2)), true);
  assert.equal(wayOffMagma(lookup, here), null);
  // A wide floor west of the magma: a way onto it, clear of every open edge, is taken.
  strip(-8, -1, -6, 10, "basalt[axis=y]", floor);
  const wide = shelf(floor);
  const way = wayOffMagma(wide, here);
  assert.ok(way, "a way west");
  assert.ok(way.cell.x <= -1, `west: ${way.cell}`);
  assert.equal(lavaBesideStand(wide, way.cell), false);
});

test("9s: a gap with a stone floor 7 down (no lava) is as 9h had it: its depth alone is no lava", () => {
  const floor = strip(0, 1, 0, 4, "magma_block");
  strip(4, 8, -4, 8, "basalt[axis=y]", floor);
  strip(-6, -1, -4, 8, "basalt[axis=y]", floor);
  strip(0, 3, -4, -1, "basalt[axis=y]", floor);
  strip(0, 3, 5, 8, "basalt[axis=y]", floor);
  const deep = new Set<string>();
  for (let x = 2; x <= 3; x++) for (let z = 0; z <= 4; z++) deep.add(`${x},${z}`);
  const lookup = shelf(floor, deep);
  assert.equal(lavaUnder(lookup, 2, 63, 2), null);
  assert.equal(lavaOnWay(lookup, { x: 1.5, y: 64, z: 2.5 }, new Vec3(5, 64, 2), 64), null);
});

test("9s: pearlHunt walks toward no lone enderman with lava by its place (the run's one over the lava sea's shore at (772, 33, -2954))", () => {
  const lookup = siteLookup(readSite("9s-z9r-magma"));
  const lavaBy = (p: { x: number; y: number; z: number }): boolean => lavaByCellIn(lookup, p, ROVE_LAVA);
  const run: SeenEnderman = { id: 1, position: { x: 772.4, y: 33, z: -2953.6 }, distance: 48, calm: true, crowd: 0 };
  assert.equal(lavaBy(run.position), true);
  assert.equal(loneFarEnderman([run], [], lavaBy), null);
  // The line's choice (no lava rule): the run's walk.
  assert.equal(loneFarEnderman([run], [])?.id, 1);
  // One on the slope's nylium (805, 42, -2960) the bot walked down by, clear of lava: walked toward.
  const dry: SeenEnderman = { id: 2, position: { x: 805.5, y: 43, z: -2959.5 }, distance: 40, calm: true, crowd: 0 };
  assert.equal(lookup(new Vec3(805, 42, -2960))?.name, "warped_nylium");
  assert.equal(lavaBy(dry.position), false);
  assert.equal(loneFarEnderman([run, dry], [], lavaBy)?.id, 2);
});
