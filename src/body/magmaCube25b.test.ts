// 25b (docs/phases/25b.md): the way off the magma clear of a medium or big magma cube (magmaWayOff.ts magmaWayKnobs.clearOfCubes),
// on z25e's place (the fixture 25b-z25e-delta, a copy of the run's Nether region file read after the death at 209.3 min) and on
// worlds built in memory. The line's choice is wayOffMagma with no cubes (as 9h).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { touchRadius } from "./cubeFight";
import type { FireLookup } from "./fireWayOut";
import { cubeAtStand, cubeOnWay, lavaBesideStand, lavaOnWay, wayOffMagma, type CubeClear } from "./magmaWayOff";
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

/** z25e's place, netherrack outside the box. */
function place(): FireLookup {
  const inner = siteLookup(readSite("25b-z25e-delta"));
  return (p) => (inner(p) as unknown as Block | null) ?? make("netherrack");
}

/** A cube as cubesToClear reads one (cubeFight.ts touchRadius and the hop of 1): NBT Size 1 is size 2, a medium one. */
function cube(x: number, y: number, z: number, size = 2): CubeClear {
  const touch = touchRadius(size);
  return { x, y, z, height: 0.52 * size, stand: touch + 1, way: touch };
}

/** The run's medium cube (its feet at the first blow, 12535.3 s), one floor down in its pocket. */
const RUN_CUBE = cube(-5.7, 39, -878);
/** Where off_magma began (12534.7 s; the defend's 1 s left the bot there, on the magma at (-4, 39, -875)). */
const OFF_START = new Vec3(-3.9, 40, -874.4);

/** A world in memory: `floor` (by "x,z", default basalt) at y 63, air over it to y 70, stone below and above. */
function world(floor: Record<string, string> = {}): FireLookup {
  return (p) => {
    const y = Math.floor(p.y);
    if (y === 63) return make(floor[`${Math.floor(p.x)},${Math.floor(p.z)}`] ?? "basalt[axis=y]");
    if (y < 63 || y > 70) return make("stone");
    return make("air");
  };
}

function magmaSquare(x0: number, x1: number, z0: number, z1: number, into: Record<string, string> = {}): Record<string, string> {
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) into[`${x},${z}`] = "magma_block";
  return into;
}

test("25b, the place: the line's way off the magma ends beside the run's cube (half a block from its middle), in its touch for the last blocks", () => {
  const look = place();
  assert.equal(look(new Vec3(-4, 39, -875))?.name, "magma_block", "the start's floor");
  assert.equal(look(new Vec3(-4, 39, -877))?.name, "lava", "the hole beside the way (the run's lava)");
  const line = wayOffMagma(look, OFF_START);
  assert.equal(String(line?.cell), "(-6, 39, -879)", "the run's cell (\"the way to (-6, 39, -879) held up\")");
  assert.ok(Math.hypot(-5.5 - RUN_CUBE.x, -878.5 - RUN_CUBE.z) < 0.6, "the cell's middle beside the cube's");
  assert.ok(cubeAtStand([RUN_CUBE], line!.cell, 39), "the stand in the cube's touch");
  assert.ok(cubeOnWay([RUN_CUBE], OFF_START, line!.cell, 39), "the way into its touch");
});

test("25b, the place: with the cube read, no cell from the run's start is clear of the lava and the cube: the step up (5l) instead", () => {
  const look = place();
  for (const here of [OFF_START, new Vec3(-4, 40, -874.5), new Vec3(-3.5, 40, -873.5)]) {
    assert.ok(wayOffMagma(look, here), `the line has one from ${here}`);
    assert.equal(wayOffMagma(look, here, new Set(), 5, [RUN_CUBE]), null, `from ${here}`);
  }
});

test("25b, the place: where a cell clear of both is, the way goes away from the cube", () => {
  const look = place();
  const here = new Vec3(-4, 40, -874);
  assert.equal(String(wayOffMagma(look, here)?.cell), "(-6, 39, -879)", "the line's, by the cube");
  const way = wayOffMagma(look, here, new Set(), 5, [RUN_CUBE]);
  assert.ok(way, "a way");
  const from = Math.hypot(here.x - RUN_CUBE.x, here.z - RUN_CUBE.z);
  const to = Math.hypot(way!.cell.x + 0.5 - RUN_CUBE.x, way!.cell.z + 0.5 - RUN_CUBE.z);
  assert.ok(to > from + 3, `further off the cube: ${from.toFixed(2)} to ${to.toFixed(2)} (${way!.cell})`);
  assert.equal(lavaBesideStand(look, way!.cell), false);
  assert.equal(lavaOnWay(look, here, way!.cell, 40), null);
});

test("25b: a cube on the magma's one way off: the way round it, never past it", () => {
  // Magma x -3..3 by z -3..3, the bot at its middle; a medium cube 2 east; basalt all round.
  const look = world(magmaSquare(-3, 3, -3, 3));
  const here = new Vec3(0.5, 64, 0.5);
  const east = cube(2.5, 64, 0.5);
  const line = wayOffMagma(look, here)!;
  const way = wayOffMagma(look, here, new Set(), 5, [east])!;
  assert.ok(line && way);
  assert.equal(cubeAtStand([east], way.cell, 64), null);
  assert.equal(cubeOnWay([east], here, way.cell, 64), null);
  assert.ok(way.cell.x + 0.5 <= here.x, `not east of the bot, toward the cube: ${way.cell}`);
});

test("25b: a body in a cube's touch at the start may only go further off it", () => {
  const c = cube(1.5, 64, 0.5);
  const here = new Vec3(0.5, 64, 0.5);
  assert.equal(cubeOnWay([c], here, new Vec3(-4, 64, 0), 64), null, "straight away");
  assert.ok(cubeOnWay([c], here, new Vec3(4, 64, 0), 64), "through it");
  assert.ok(cubeOnWay([c], here, new Vec3(1, 64, 4), 64), "past it sideways, nearer first");
});

test("25b: a cube far below or above the body's band counts for nothing; one a floor down counts", () => {
  const look = world(magmaSquare(-3, 3, -3, 3));
  const here = new Vec3(0.5, 64, 0.5);
  const below = cube(2.5, 60, 0.5);
  const above = cube(2.5, 67, 0.5);
  assert.deepEqual(wayOffMagma(look, here, new Set(), 5, [below, above]), wayOffMagma(look, here));
  // One a floor down (the run's: its box to 1.04 over its feet, the body's from 64): it counts.
  const pocket = cube(2.5, 63, 0.5);
  assert.ok(cubeOnWay([pocket], here, new Vec3(4, 64, 0), 64));
});
