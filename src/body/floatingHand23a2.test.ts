// Round 23a2 (docs/phases/23a2.md; 23a's open point 14): a reaction that stands begun on a floating floor with a mob at hand steps
// off it first, away from the known hostiles, where the floor lies over lava or a drop the health does not outlive
// (floatingStep.ts floatingDangerUnder, atHandWayOff: endermanFight.ts fallingFloorUnder's first reading); elsewhere 23a's
// answer, the reaction at once with the floor's refusals lifted. On synthetic floors and on z23c's place (the fixture
// 23a-z23c-band with its band put back, enderGravel23a.itest.ts's BAND).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Vec3 } from "vec3";
import { fallingFloorKnobs } from "./endermanFight";
import { floatingFloorAt, floatingFloorsAt } from "./floatingFloor";
import { atHandWayOff, floatingDangerUnder, wayOffFloating } from "./floatingStep";
import { readSite, siteLookup } from "./testing/siteFixture";

type Info = { name: string; boundingBox: string };
const EMPTY = /air|lava|water|fire|grass|fern|vine|snow$/;
const block = (name: string): Info => ({ name, boundingBox: EMPTY.test(name) ? "empty" : "block" });
const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);
const mid = (c: Vec3): { x: number; z: number } => ({ x: c.x + 0.5, z: c.z + 0.5 });

/**
 * 23a's band drill over plain air (floatFloor23a.itest.ts): a band of gravel x -2..2, z -6..6 at y 65 over air down to the stone
 * floor at y 59, stone plateaus at its level x -9..-3 and 3..9; under the band `under` (air by default) from y 64 down to 60.
 */
function airBand(under = "air"): (p: Vec3) => Info {
  return (p) => {
    if (p.y <= 59) return block("stone");
    if (p.y > 65 || Math.abs(p.z) > 6) return block("air");
    if (Math.abs(p.x) >= 3 && Math.abs(p.x) <= 9) return block("stone");
    if (Math.abs(p.x) <= 2) return block(p.y === 65 ? "gravel" : under);
    return block("air");
  };
}

/** The same band with lava from y 63 down, its top 2 under the gravel (z23c's: one gravel thick, air under it, the lava under that). */
function lavaBand(): (p: Vec3) => Info {
  const air = airBand();
  return (p) => (Math.abs(p.x) <= 2 && Math.abs(p.z) <= 6 && p.y >= 60 && p.y <= 63 ? block("lava") : air(p));
}

afterEach(() => {
  fallingFloorKnobs.wide = true;
});

test("23a2: floatingDangerUnder: fallingFloorUnder's first reading under the box, not 23a's widening", () => {
  const feet = { x: 0.5, y: 66, z: 0.5 };
  // Over lava 2 below: whatever the health, and with the widening on or off.
  for (const wide of [true, false]) {
    fallingFloorKnobs.wide = wide;
    assert.equal(floatingDangerUnder(lavaBand(), feet, 20), "a floor of gravel over lava 2 below under the feet at (0, 66, 0)");
  }
  fallingFloorKnobs.wide = true;
  // Over plain air, a fall of 6 onto stone: outlived at 9 health and over (unsafeDrop 7), not under it (unsafeDrop 6 at 8.9).
  assert.equal(floatingDangerUnder(airBand(), feet, 20), null, "a fall of 6 at 20 health: no danger (23a's widening left out)");
  assert.equal(floatingDangerUnder(airBand(), feet, 9), null, "at 9 health");
  assert.equal(floatingDangerUnder(airBand(), feet, 8.9), "a floor of gravel over a drop of 6 under the feet at (0, 66, 0)");
  // Water under it ends the fall; a floor that holds is none.
  assert.equal(floatingDangerUnder(airBand("water"), feet, 2), null, "over water");
  assert.equal(floatingDangerUnder(airBand(), { x: 5.5, y: 66, z: 0.5 }, 2), null, "on the plateau's stone");
  // The box over two columns: one of them over lava is enough.
  const half = (p: Vec3): Info => (p.x === 1 && p.y >= 60 && p.y <= 63 && Math.abs(p.z) <= 6 ? block("lava") : airBand()(p));
  assert.equal(floatingFloorsAt(half, { x: 1.0, y: 66, z: 0.5 }).length, 2, "two columns under the box");
  assert.deepEqual(floatingFloorAt(half, { x: 1.0, y: 66, z: 0.5 })?.cell, new Vec3(0, 65, 0), "floatingFloorAt: the first as before");
  assert.equal(floatingDangerUnder(half, { x: 1.0, y: 66, z: 0.5 }, 20), "a floor of gravel over lava 2 below under the feet at (1, 66, 0)");
  assert.equal(floatingDangerUnder(half, { x: 0.5, y: 66, z: 0.5 }, 20), null, "the box over the air's column alone");
});

test("23a2: atHandWayOff: over lava, a way off away from the mobs at hand; none toward them; none over a fall outlived", () => {
  const feet = { x: 0.5, y: 66, z: 0.5 };
  // A zombie east at hand: the way west, the plateau's edge 3 off, no nearer to it.
  const east = [{ x: 2.5, y: 66, z: 0.5 }];
  const way = atHandWayOff(lavaBand(), feet, 20, east);
  assert.ok(way);
  assert.equal(way.danger, "a floor of gravel over lava 2 below under the feet at (0, 66, 0)");
  assert.deepEqual(way.way.cell, new Vec3(-3, 66, 0));
  // One west: the way east.
  assert.deepEqual(atHandWayOff(lavaBand(), feet, 20, [{ x: -1.5, y: 66, z: 0.5 }])?.way.cell, new Vec3(3, 66, 0));
  // One on each side across the band: the floors that hold lie east and west, each way toward one of them: none (wayOffFloating's
  // end-cell rule alone would take a cell far along a plateau, its way past the mob).
  const two = [{ x: 2.5, y: 66, z: 0.5 }, { x: -1.5, y: 66, z: 0.5 }];
  assert.equal(atHandWayOff(lavaBand(), feet, 20, two), null);
  const past = wayOffFloating(lavaBand(), feet, new Set(), 6, two);
  assert.ok(past, "the end-cell rule alone: a cell past one of them");
  for (const m of two) assert.ok(dist(mid(past.cell), m) >= dist(feet, m));
  // One at hand south-east: the way west (no part of it toward the mob); north-west too, never east or south.
  const se = atHandWayOff(lavaBand(), feet, 20, [{ x: 2, y: 66, z: 2 }]);
  assert.ok(se);
  assert.ok(se.way.cell.x < 0 && se.way.cell.z <= 0, `west or north-west: ${se.way.cell}`);
  // Mobs along both plateaus' edges (one at hand): every floor that holds lies toward one of them: 23a's answer (null).
  const lined = [-6, -4, -2, 0, 2, 4, 6].flatMap((z) => [{ x: 3.5, y: 66, z: z + 0.5 }, { x: -2.5, y: 66, z: z + 0.5 }]);
  assert.equal(atHandWayOff(lavaBand(), feet, 20, lined), null);
  // Over plain air at 10 health (the band drill's start): no danger, 23a's answer; at 8 the fall of 6 is not outlived.
  assert.equal(atHandWayOff(airBand(), feet, 10, east), null);
  assert.deepEqual(atHandWayOff(airBand(), feet, 8, east)?.way.cell, new Vec3(-3, 66, 0));
});

/** z23c's place: the saved world (the band fallen) with the band put back as the run walked on it. */
const saved = siteLookup(readSite("23a-z23c-band"));
const BAND: Array<[number, number, number, number]> = [
  [171, 33, 4, 6], [172, 33, 3, 6], [173, 33, 3, 5], [174, 33, 3, 5], [175, 33, 2, 5], [176, 33, 2, 5], [177, 33, 1, 1], [177, 32, 2, 2], [177, 33, 3, 5], [178, 33, 2, 6], [179, 33, 3, 6],
  [180, 33, 4, 6], [181, 33, 4, 7], [182, 33, 4, 7], [183, 32, 4, 7], [184, 32, 4, 7], [185, 32, 4, 7], [186, 32, 4, 7], [187, 32, 5, 7]
];
const bandCells = new Set(BAND.flatMap(([z, y, x0, x1]) => Array.from({ length: x1 - x0 + 1 }, (_, i) => `${x0 + i},${y},${z}`)));
const z23c = (p: Vec3): Info | null => (bandCells.has(`${p.x},${p.y},${p.z}`) ? block("gravel") : saved(p));

test("23a2: z23c's band: two zombies at hand south-east, the way off to the netherrack's gravel north-west, away from them", () => {
  // Where z23c's hunt began (enderGravel23a.itest.ts START), the zombies of the drill's `hand` case.
  const start = { x: 4.4, y: 34, z: 177.4 };
  const zombies = [{ x: 5.5, y: 34, z: 179.5 }, { x: 6.5, y: 34, z: 178.5 }];
  for (const z of zombies) assert.ok(dist(start, z) <= 3, "at hand");
  for (const health of [20, 8]) {
    const way = atHandWayOff(z23c, start, health, zombies);
    assert.ok(way, `a way at ${health} health`);
    assert.equal(way.danger, "a floor of gravel over lava 2 below under the feet at (4, 34, 177)");
    assert.deepEqual(way.way.cell, new Vec3(2, 34, 174), "the nearest floor that holds, 3 off");
    for (const z of zombies) assert.ok(dist(mid(way.way.cell), z) >= dist(start, z));
  }
  // A zombie between the bot and every floor that holds (north-west, on the band): none away from it, 23a's answer.
  assert.equal(atHandWayOff(z23c, start, 20, [{ x: 2.5, y: 34, z: 175.5 }]), null);
  // On the netherrack's gravel itself: no floating floor, no danger.
  assert.equal(floatingDangerUnder(z23c, { x: 2.5, y: 34, z: 174.5 }, 20), null);
});
