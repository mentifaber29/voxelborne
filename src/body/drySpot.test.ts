// wdig2 (docs/phases/wdig2.md): the dry spot a stair refused for water walks to (drySpot.ts), pure over a built world.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { LandCell } from "./landScan";
import { drySpotFrom, wetNear } from "./drySpot";

/** A world of grass at y 62 (stone under it), air over it; `cells` overrides by "x,y,z". */
function world(cells: Record<string, string> = {}): (p: Vec3) => LandCell | null {
  return (p) => {
    const name = cells[`${p.x},${p.y},${p.z}`] ?? (p.y > 62 ? "air" : p.y === 62 ? "grass_block" : "stone");
    return { name, boundingBox: name === "air" || name === "water" ? "empty" : "block" };
  };
}

/** Water from x0 to x1 (z -80..80) at y 62 and 61: a lake the bot stands in at x 0. */
function lake(x0: number, x1: number, extra: Record<string, string> = {}): Record<string, string> {
  const cells: Record<string, string> = {};
  for (let x = x0; x <= x1; x++) for (let z = -80; z <= 80; z++) for (const y of [61, 62]) cells[`${x},${y},${z}`] = "water";
  return { ...cells, ...extra };
}

const seeAll = (): boolean => true;
const FROM = { x: 0.5, y: 63, z: 0.5 };

test("wdig2: from a lake, the nearest ground with no water within 3 blocks: 4 past the shore", () => {
  const spot = drySpotFrom(world(lake(-12, 4)), FROM, { targetY: 50, spawn: null, seen: seeAll });
  assert.deepEqual(spot, { feet: { x: 8, y: 63, z: 0 }, distance: 8 });
  // The shore itself (x 5) has water 1 off: not a spot, as mc.nearestLand's shore would be.
  assert.equal(wetNear(world(lake(-12, 4)), { x: 5, y: 63, z: 0 }), true);
  assert.equal(wetNear(world(lake(-12, 4)), { x: 8, y: 63, z: 0 }), false);
});

test("wdig2: no spot on sand, on leaves, near the spawn point, out of sight, or with the feet at the target", () => {
  const sand: Record<string, string> = {};
  for (let z = -40; z <= 40; z++) for (const x of [8, 9]) sand[`${x},62,${z}`] = "sand";
  assert.equal(drySpotFrom(world(lake(-12, 4, sand)), FROM, { targetY: 50, spawn: null, seen: seeAll })?.feet.x, 10, "past the sand");
  const leaves: Record<string, string> = {};
  for (let z = -80; z <= 80; z++) leaves[`8,62,${z}`] = "oak_leaves";
  assert.equal(drySpotFrom(world(lake(-12, 4, leaves)), FROM, { targetY: 50, spawn: null, seen: seeAll })?.feet.x, 9, "past the leaves");
  assert.deepEqual(drySpotFrom(world(lake(-12, 4)), FROM, { targetY: 50, spawn: { x: 8, y: 63, z: 0 }, seen: seeAll })?.feet, { x: -16, y: 63, z: 0 }, "16 from the spawn point");
  assert.equal(drySpotFrom(world(lake(-12, 4)), FROM, { targetY: 50, spawn: null, seen: (c) => c.x < 0 })?.feet.x, -16, "the ground in sight only");
  assert.equal(drySpotFrom(world(lake(-12, 4)), FROM, { targetY: 62, spawn: null, seen: seeAll }), null, "the feet over the target");
  // Water under the ground within 3 across (a flooded cave 4 under): not dry.
  const under: Record<string, string> = {};
  for (let x = 5; x <= 12; x++) for (let z = -80; z <= 80; z++) under[`${x},58,${z}`] = "water";
  assert.deepEqual(drySpotFrom(world(lake(-12, 4, under)), FROM, { targetY: 50, spawn: null, seen: seeAll })?.feet, { x: -16, y: 63, z: 0 });
});

test("wdig2: a sea wider than the search: none; the search's reach given", () => {
  assert.equal(drySpotFrom(world(lake(-70, 70)), FROM, { targetY: 50, spawn: null, seen: seeAll }), null);
  assert.equal(drySpotFrom(world(lake(-12, 4)), FROM, { targetY: 50, spawn: null, seen: seeAll, maxDistance: 6 }), null);
});
