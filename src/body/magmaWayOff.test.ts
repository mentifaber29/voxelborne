// 9h: the way off magma (magmaWayOff.ts) on z7b-s6's place (the fixture 9h-z7b-magma, server 6's DIM-1 r.1.-1.mca after
// the death at 199.96 min: a trench in a basalt delta, magma floors with lava holes in them) and on worlds built in memory.
// The line's choice (reflexes.ts escapeBurning with fromMagma before 9h, copied here) for comparison: the cell "one up"
// diagonally over the lava hole, and the step with the hole beside it.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { floorUnder, type FireLookup } from "./fireWayOut";
import { lavaBesideStand, lavaOnWay, magmaHoldsBody, standsOnMagmaFloor, supportsUnder, wayOffMagma } from "./magmaWayOff";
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
const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/** The run's place, basalt outside the box. */
function place(): FireLookup {
  const inner = siteLookup(readSite("9h-z7b-magma"));
  return (p) => (inner(p) as unknown as Block | null) ?? make("basalt[axis=y]");
}

/** A world in memory: `floor` (by "x,z", default basalt) at y 63, air over it up to y 70, stone below and above. */
function world(cells: Record<string, string>, floor: Record<string, string> = {}): FireLookup {
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    const own = cells[key(x, y, z)];
    if (own) return make(own);
    if (y === 63) return make(floor[`${x},${z}`] ?? "basalt[axis=y]");
    if (y < 63 || y > 70) return make("stone");
    return make("air");
  };
}

/** A square of magma floor, x0..x1 by z0..z1, at y 63. */
function magmaSquare(x0: number, x1: number, z0: number, z1: number, into: Record<string, string> = {}): Record<string, string> {
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) into[`${x},${z}`] = "magma_block";
  return into;
}

/** The line's target (escapeBurning with fromMagma before 9h): feet floored, the nearest ring's first footing with no lava in the 3 by 3 beside it, else the first. */
function lineTarget(lookup: FireLookup, here: Vec3): Vec3 | null {
  const feet = here.floored();
  const lavaBeside = (cell: Vec3): boolean => {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const dy of [-1, 0]) if (lookup(cell.offset(dx, dy, dz))?.name === "lava") return true;
    return false;
  };
  let target: Vec3 | null = null;
  let fallback: Vec3 | null = null;
  let fallbackRing = 0;
  for (let radius = 1; radius <= 6 && !target; radius++) {
    if (fallback && radius > fallbackRing + 1) break;
    for (let dx = -radius; dx <= radius && !target; dx++) {
      for (let dz = -radius; dz <= radius && !target; dz++) {
        for (let dy = -1; dy <= 1 && !target; dy++) {
          const cell = feet.offset(dx, dy, dz);
          const at = lookup(cell);
          const above = lookup(cell.offset(0, 1, 0));
          const below = lookup(cell.offset(0, -1, 0));
          const burns = (name: string): boolean => name === "lava" || name === "fire" || name === "soul_fire";
          if (at && above && below && at.boundingBox === "empty" && !burns(at.name) && above.boundingBox === "empty" && !burns(above.name) && below.boundingBox === "block" && below.name !== "magma_block") {
            if (!lavaBeside(cell)) target = cell;
            else if (!fallback) {
              fallback = cell;
              fallbackRing = radius;
            }
          }
        }
      }
    }
  }
  return target ?? fallback;
}

test("9h, the place: from the run's first spot on the magma the line's cell is one up diagonally over the lava hole; no way off clear of lava (the step up)", () => {
  const look = place();
  const here = new Vec3(587.4, 71, -365.5);
  const line = lineTarget(look, here);
  assert.equal(String(line), "(586, 72, -365)");
  // Its way passes over the hole at (586, 70, -366) (the lava the run went into), and a step off it lands there.
  assert.equal(String(lavaOnWay(look, here, line!, 71)), "(586, 70, -366)");
  assert.equal(lavaBesideStand(look, line!), true);
  assert.equal(wayOffMagma(look, here), null);
});

test("9h, the place: from the magma at (584, 70, -366) the line's step up has the lava hole beside it; no way off clear of lava", () => {
  const look = place();
  for (const here of [new Vec3(584.5, 71, -365.5), new Vec3(584.5, 71.4, -365.3)]) {
    const line = lineTarget(look, here);
    assert.equal(String(line), "(584, 72, -365)", `from ${here}`);
    assert.equal(lavaBesideStand(look, line!), true, "the hole at (585, 70, -366) under the air beside it");
    assert.equal(wayOffMagma(look, here), null, `from ${here}`);
  }
});

test("9h, the place: on the magma's corner with the body's middle over the lava hole, the floor is the magma, read as the game reads it", () => {
  const look = place();
  // 199.73: "off it" at (585.1, 71, -365.3), the middle over the lava at (585, 70, -366); 199.66 to 199.68: hurt by the
  // magma at (586.9, 71, -365.3) three times with no reflex.
  for (const [here, magma] of [
    [new Vec3(585.09, 71, -365.3), "(584, 70, -366)"],
    [new Vec3(586.88, 71, -365.3), "(587, 70, -366)"]
  ] as const) {
    assert.equal(look(here.offset(0, -0.2, 0).floored())?.name, "lava", "the block under the middle (the line's read)");
    assert.equal(standsOnMagmaFloor(look, here), true);
    assert.equal(magmaHoldsBody(look, here), true);
    assert.equal(String(supportsUnder(look, here)[0]?.cell), magma);
    assert.deepEqual(floorUnder(look, here), { top: 71, level: 71 });
  }
  // In the air of a jump on it: no block holds the body (the reflex's own check wants the ground).
  assert.equal(standsOnMagmaFloor(look, new Vec3(584.5, 71.4, -365.3)), null);
});

test("9h: the game's rule for the block stood on: across magma and basalt, the one nearest the body's middle", () => {
  const look = world({}, { "0,0": "magma_block" });
  assert.equal(standsOnMagmaFloor(look, new Vec3(0.8, 64, 0.5)), true, "the middle over the magma");
  assert.equal(standsOnMagmaFloor(look, new Vec3(1.2, 64, 0.5)), false, "the middle over the basalt beside, a corner on the magma");
  assert.equal(magmaHoldsBody(look, new Vec3(1.2, 64, 0.5)), true);
  assert.equal(magmaHoldsBody(look, new Vec3(1.5, 64, 0.5)), false);
});

test("9h: a magma floor beside lava pools: off away from them, not onto the basalt between them", () => {
  // Magma x -3..2 (z -9..9) round the bot, east of it lava pools in the floor (x 3 and x 5) with a strip of basalt between
  // (x 4), basalt beyond; west of the magma basalt from x -4.
  const floor = magmaSquare(-3, 2, -9, 9);
  for (let z = -9; z <= 9; z++) {
    floor[`3,${z}`] = "lava";
    floor[`5,${z}`] = "lava";
  }
  const look = world({}, floor);
  const here = new Vec3(1.5, 64, 0.5);
  // The line's: the nearest basalt, the strip between the pools (no cell clear of lava within a ring more).
  const line = lineTarget(look, here)!;
  assert.equal(line.x, 4, `the line's ${line}`);
  assert.equal(lavaBesideStand(look, line), true, `the line's ${line} beside the pools`);
  assert.ok(lavaOnWay(look, here, line, 64), "its way over the pool at x 3");
  const way = wayOffMagma(look, here)!;
  assert.ok(way, "a way off");
  assert.equal(look(way.cell.offset(0, -1, 0))?.name, "basalt");
  assert.equal(lavaBesideStand(look, way.cell), false);
  assert.equal(way.cell.x, -4, `west, away from the pools: ${way.cell}`);
});

test("9h: lava in the cell or under it (the floor) is no stand; lava beside it at the floor or a level down neither", () => {
  const floor = magmaSquare(-1, 1, -1, 1);
  // East: basalt at (2, 63, 0) with lava in the floor beside it at (3, 63, 0).
  floor["3,0"] = "lava";
  // West: a hole beside (-2, 63, 0) at (-3, 63, 0), lava a level down in it.
  floor["-3,0"] = "air";
  const cells: Record<string, string> = { [key(-3, 62, 0)]: "lava" };
  // North: lava as the floor of (0, 64, -2).
  floor["0,-2"] = "lava";
  const look = world(cells, floor);
  assert.equal(lavaBesideStand(look, new Vec3(2, 64, 0)), true, "lava in the floor beside");
  assert.equal(lavaBesideStand(look, new Vec3(-2, 64, 0)), true, "lava a level down in a hole beside");
  assert.equal(lavaBesideStand(look, new Vec3(2, 64, 2)), false);
  const way = wayOffMagma(look, new Vec3(0.5, 64, 0.5))!;
  assert.ok(way, "a way off");
  assert.notEqual(String(way.cell), "(0, 64, -2)", "not onto the lava");
  assert.ok(![`(2, 64, 0)`, `(-2, 64, 0)`].includes(String(way.cell)), `not beside the lava: ${way.cell}`);
  assert.equal(lavaBesideStand(look, way.cell), false);
});

test("9h: a way over a lava hole is no way; the way round it is", () => {
  // A magma strip x -1..1 at z 0, the basalt exit straight east past a lava hole at (2, 63, 0), basalt round the hole's far side.
  const floor = magmaSquare(-3, 1, -3, 3);
  floor["2,0"] = "lava";
  const look = world({}, floor);
  const here = new Vec3(1.5, 64, 0.5);
  assert.ok(lavaOnWay(look, here, new Vec3(3, 64, 0), 64), "straight east over the hole");
  const way = wayOffMagma(look, here)!;
  assert.ok(way, "a way off");
  assert.equal(lavaOnWay(look, here, way.cell, 64), null);
  assert.equal(lavaBesideStand(look, way.cell), false);
});

test("9h: on magma beside a lava hole, a way away from it is taken; one over it is not", () => {
  // The bot on the magma at (0, 63, 0) right by the hole at (-1, 63, 0); basalt east from x 2 and north and south from |z| 3.
  const floor = magmaSquare(-2, 1, -2, 2);
  floor["-1,0"] = "lava";
  const look = world({}, floor);
  const here = new Vec3(0.35, 64, 0.5);
  assert.equal(lavaOnWay(look, here, new Vec3(3, 64, 0), 64), null, "east, away from the hole");
  assert.ok(lavaOnWay(look, here, new Vec3(-3, 64, 0), 64), "west, over the hole");
  const way = wayOffMagma(look, here)!;
  assert.ok(way);
  assert.ok(way.cell.x >= 2, `east: ${way.cell}`);
});

test("9h: a way held up is given up for the next cell at once", () => {
  const floor = magmaSquare(-2, 2, -2, 2);
  const look = world({}, floor);
  const here = new Vec3(0.5, 64, 0.5);
  const first = wayOffMagma(look, here)!;
  const next = wayOffMagma(look, here, new Set([first.cell.toString()]))!;
  assert.ok(next);
  assert.notEqual(String(next.cell), String(first.cell));
  const third = wayOffMagma(look, here, new Set([first.cell.toString(), next.cell.toString()]))!;
  assert.ok(![String(first.cell), String(next.cell)].includes(String(third.cell)));
});

test("9h: the rise from the real floor, in the air of a jump too: one up taken, two up not", () => {
  // Magma round the bot; the only floors off it: a step one up east (its floor at y 64) and two up west (at y 65).
  const floor = magmaSquare(-6, 6, -6, 6);
  const cells: Record<string, string> = { [key(2, 64, 0)]: "basalt[axis=y]", [key(-2, 64, 0)]: "basalt[axis=y]", [key(-2, 65, 0)]: "basalt[axis=y]" };
  const look = world(cells, floor);
  for (const here of [new Vec3(0.5, 64, 0.5), new Vec3(0.5, 64.9, 0.5)]) {
    const way = wayOffMagma(look, here)!;
    assert.ok(way, `from ${here}`);
    assert.equal(String(way.cell), "(2, 65, 0)", `from ${here}`);
    assert.equal(way.rise, 1);
  }
});

test("9h: a magma pit (a one-wide shaft): no way off on foot", () => {
  const cells: Record<string, string> = {};
  for (let y = 64; y <= 67; y++) for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) if (x !== 0 || z !== 0) cells[key(x, y, z)] = "basalt[axis=y]";
  const look = world(cells, { "0,0": "magma_block" });
  assert.equal(wayOffMagma(look, new Vec3(0.5, 64, 0.5)), null);
});
