// Round 23a (docs/phases/23a.md): z23c's death (snap-bb0c2db4, 164.1 min, in lava in the Nether at (2, 31, 177)) on its own place,
// the fixture 23a-z23c-band (the saved world: the band of gravel fallen, the bot's cobblestone at (2, 33, 177)), the band put back
// as the run walked on it (enderGravel23a.itest.ts's BAND). The narrow place under the feet (endermanFight.ts fallingFloorUnder,
// fallingFloorKnobs.on) and the edge way's room over the spot (lavaEscape.ts edgeHeadRoom).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Vec3 } from "vec3";
import { fallingFloorKnobs, fallingFloorUnder, narrowFootingAt } from "./endermanFight";
import { edgeHeadRoom, edgeSpot } from "./lavaEscape";
import { readSite, siteLookup } from "./testing/siteFixture";

type Info = { name: string; boundingBox: string };
const block = (name: string): Info => ({ name, boundingBox: /air|lava|water|fire/.test(name) ? "empty" : "block" });
const saved = siteLookup(readSite("23a-z23c-band"));
/** The band as z23c walked on it (enderGravel23a.itest.ts BAND): [z, y, x0, x1]. */
const BAND: Array<[number, number, number, number]> = [
  [171, 33, 4, 6], [172, 33, 3, 6], [173, 33, 3, 5], [174, 33, 3, 5], [175, 33, 2, 5], [176, 33, 2, 5], [177, 33, 1, 1], [177, 32, 2, 2], [177, 33, 3, 5], [178, 33, 2, 6], [179, 33, 3, 6],
  [180, 33, 4, 6], [181, 33, 4, 7], [182, 33, 4, 7], [183, 32, 4, 7], [184, 32, 4, 7], [185, 32, 4, 7], [186, 32, 4, 7], [187, 32, 5, 7]
];
const bandCells = new Set(BAND.flatMap(([z, y, x0, x1]) => Array.from({ length: x1 - x0 + 1 }, (_, i) => `${x0 + i},${y},${z}`)));
const band = (p: Vec3): Info | null => (bandCells.has(`${p.x},${p.y},${p.z}`) ? block("gravel") : saved(p));

afterEach(() => {
  fallingFloorKnobs.on = true;
  fallingFloorKnobs.wide = true;
});

test("23a: z23c's band: the watch held at its rim; one step in the line reads no narrow place, the fix the gravel over the lava", () => {
  // 9833.86: held at the rim (the drop east of (5, 34, 178) onto the lava), the line's reading as the fix's.
  for (const on of [false, true]) {
    fallingFloorKnobs.on = on;
    assert.match(narrowFootingAt(band, { x: 5.2, y: 34, z: 178.2 }, 20) ?? "", /a drop of 20 or more \(or onto lava\) beside the feet at \(5, 34, 178\)/);
  }
  // 9834.16: the cut, at (4.4, 34, 177.4): gravel all round the feet.
  fallingFloorKnobs.on = false;
  assert.equal(narrowFootingAt(band, { x: 4.4, y: 34, z: 177.4 }, 20), null, "the line: no narrow place");
  fallingFloorKnobs.on = true;
  assert.equal(narrowFootingAt(band, { x: 4.4, y: 34, z: 177.4 }, 20), "a floor of gravel over lava 2 below under the feet at (4, 34, 177)");
  // South of the step the band lies on the lava's top: lavaBeside's already, in both arms.
  fallingFloorKnobs.on = false;
  assert.match(narrowFootingAt(band, { x: 5.5, y: 33, z: 185.5 }, 20) ?? "", /lava beside the feet/);
  // The gravel on netherrack at the band's north end: no floor that falls.
  fallingFloorKnobs.on = true;
  assert.equal(fallingFloorUnder(band, new Vec3(2, 34, 171), 20), null, "gravel on netherrack holds");
});

test("23a: fallingFloorUnder: a floor that falls, over what", () => {
  const column = (floor: string, under: string[]) => (p: Vec3): Info | null => {
    if (p.x !== 0 || p.z !== 0) return block("air");
    if (p.y === 63) return block(floor);
    if (p.y > 63) return block("air");
    return block(under[62 - p.y] ?? "stone");
  };
  const feet = new Vec3(0, 64, 0);
  assert.equal(fallingFloorUnder(column("gravel", ["netherrack"]), feet, 20), null, "a block under it: it holds");
  assert.equal(fallingFloorUnder(column("netherrack", ["air", "lava"]), feet, 20), null, "netherrack does not fall");
  // The owner's word after z23c (fallingFloorKnobs.wide): any floating floor, whatever lies under it; off, only over lava or a deadly drop.
  const nothing = "a floor of gravel with nothing under it to hold it under the feet at (0, 64, 0)";
  assert.equal(fallingFloorUnder(column("gravel", ["air", "stone"]), feet, 20), nothing, "a drop of 2 onto stone");
  assert.equal(fallingFloorUnder(column("gravel", ["air", "air", "water"]), feet, 20), nothing, "over water");
  assert.equal(fallingFloorUnder(column("gravel", ["gravel", "air", "stone"]), feet, 20), nothing, "a stack over air");
  fallingFloorKnobs.wide = false;
  assert.equal(fallingFloorUnder(column("gravel", ["air", "stone"]), feet, 20), null, "a drop of 2 onto stone: outlived");
  assert.equal(fallingFloorUnder(column("gravel", ["air", "air", "water"]), feet, 20), null, "water ends the fall");
  assert.equal(fallingFloorUnder(column("gravel", [...Array(9).fill("air"), "stone"]), feet, 20), null, "a drop of 10 at 20 health");
  fallingFloorKnobs.wide = true;
  assert.equal(fallingFloorUnder(column("sand", ["air", "air", "lava"]), feet, 20), "a floor of sand over lava 3 below under the feet at (0, 64, 0)");
  assert.equal(fallingFloorUnder(column("red_concrete_powder", ["cave_air", "fire"]), feet, 20), "a floor of red_concrete_powder over lava 2 below under the feet at (0, 64, 0)");
  assert.equal(fallingFloorUnder(column("gravel", Array(30).fill("air")), feet, 20), "a floor of gravel over a drop of 21 or more under the feet at (0, 64, 0)");
  assert.equal(fallingFloorUnder(column("gravel", [...Array(9).fill("air"), "stone"]), feet, 20), nothing, "a drop of 10 at 20 health: wide");
  assert.match(fallingFloorUnder(column("gravel", [...Array(9).fill("air"), "stone"]), feet, 8) ?? "", /a drop of 10/, "the same at 8 health (unsafeDrop 6)");
});

test("23a: z23c's way out of the pit: the edge (1, 31, 177) the nearest, and its room over the box", () => {
  // 9839.0: at (3, 29, 178), the edge way to (1, 31, 177) pressed (0, 0, -1), as the run chose.
  const spot = edgeSpot(saved, new Vec3(3, 29, 178), { x: 3.8, y: 29.7, z: 178.1 }, 6);
  assert.ok(spot);
  assert.deepEqual(spot.spot, new Vec3(1, 31, 177));
  assert.deepEqual(spot.push, new Vec3(0, 0, -1));
  // 9842.4 to 9843.4: the swim ended at x 1.8 (0.35 off the middle on its east): the box under the cobblestone at (2, 33, 177).
  assert.equal(edgeHeadRoom(saved, { x: 1.8, y: 31.2, z: 177.3 }, spot.spot), false);
  assert.equal(edgeHeadRoom(saved, { x: 1.5, y: 31.2, z: 177.3 }, spot.spot), true, "at its middle");
  assert.equal(edgeHeadRoom(saved, { x: 1.69, y: 31.2, z: 177.3 }, spot.spot), true, "the box in the spot's column alone");
});
