// z1z-s7: a random z1 start in the open ocean (no land within 160) is redrawn (setup.ts landShareAround).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Vec3 } from "vec3";
import { MIN_LAND_SHARE, landShareAround } from "./setup";

const world = (surface: (x: number, z: number) => string | null, y = 62) => (p: Vec3): { name: string } | null => {
  const top = surface(p.x, p.z);
  if (top === null) return null;
  return { name: p.y > y ? "air" : p.y === y ? top : "stone" };
};

test("the open ocean: no land round the start, under the redraw's share", () => {
  const r = landShareAround(world(() => "water"), { x: 0, z: 0 });
  assert.equal(r.share, 0);
  assert.equal(r.columns, 17 * 17);
  assert.ok(r.share < MIN_LAND_SHARE);
});

test("a coast: half land, half sea, kept", () => {
  const r = landShareAround(world((x) => (x < 0 ? "water" : "grass_block")), { x: 0, z: 0 });
  assert.ok(r.share > MIN_LAND_SHARE, `share ${r.share}`);
});

test("sea grass, kelp and ice count as the sea; sand and leaves as land", () => {
  assert.equal(landShareAround(world(() => "kelp_plant"), { x: 0, z: 0 }).share, 0);
  assert.equal(landShareAround(world(() => "packed_ice"), { x: 0, z: 0 }).share, 0);
  assert.equal(landShareAround(world(() => "sand"), { x: 0, z: 0 }).share, 1);
  assert.equal(landShareAround(world(() => "oak_leaves"), { x: 0, z: 0 }).share, 1);
});

test("columns not loaded are not counted", () => {
  const r = landShareAround(world((x) => (x > 32 ? null : "grass_block")), { x: 0, z: 0 });
  assert.ok(r.columns < 17 * 17);
  assert.equal(r.share, 1);
});
