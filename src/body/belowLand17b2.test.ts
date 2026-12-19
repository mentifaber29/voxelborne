// Round 17b2 (docs/phases/17b2.md, nightBelow.ts goBelowKnobs.land): go_below at night with only ice or water under the bot walks
// to the nearest ground it can dig and digs there (the owner's word of 2026-12-02). On z17e-s6's frozen sea (the fixture
// 17b-z17e-s6-ice, read from the death world): where its go_below ran, (-20248.5, 63, -11978.5), no shaft within 2 (ice over
// water); the shore about 18 west is a sand beach (sand falls: no shaft in it, 7q's rule); the nearest cell it can walk to with a
// shaft under it is the grass past the beach, 26 west (30 steps).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { LAND_NEAR, landShaftSpot, shaftColumn, shaftSpots } from "./nightBelow";
import { reachableCells } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";

const ICE = siteLookup(readSite("17b-z17e-s6-ice"));
const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => ICE(new Vec3(x, y, z));

test("17b2: where z17e-s6's go_below ran no shaft within 2 (ice over water); the nearest ground to dig it can walk to is past the sand beach, 26 west", () => {
  const feet = { x: -20249, y: 63, z: -11979 };
  assert.deepEqual(shaftSpots(lookup, feet), []);
  const cells = reachableCells(lookup, feet, 4000, LAND_NEAR, { dry: true });
  const land = landShaftSpot(lookup, cells);
  assert.ok(land, "a spot");
  assert.deepEqual(land, { x: -20275, y: 64, z: -11975, steps: 30 });
  // The beach on the way (sand under the snow at 63 to 60): no shaft.
  assert.equal(shaftColumn(lookup, -20268, 64, -11979), false);
  assert.equal(shaftColumn(lookup, land.x, land.y, land.z), true);
  for (let k = 1; k <= 3; k++) assert.notEqual(lookup(land.x, land.y - k, land.z)?.name, "water");
});

test("17b2: the ice itself is no ground to dig (water under it), and the nearest of several spots by steps comes first", () => {
  assert.equal(shaftColumn(lookup, -20249, 63, -11979), false);
  const solid = (x: number, y: number) => (y <= 62 ? { name: "dirt", boundingBox: "block" } : { name: "air", boundingBox: "empty" });
  const plain = (x: number, y: number, _z: number) => solid(x, y);
  assert.deepEqual(landShaftSpot(plain, [{ x: 5, y: 63, z: 0, steps: 5 }, { x: 2, y: 63, z: 0, steps: 2 }, { x: 9, y: 63, z: 0, steps: 9 }]), { x: 2, y: 63, z: 0, steps: 2 });
  assert.equal(landShaftSpot(plain, []), null);
});
