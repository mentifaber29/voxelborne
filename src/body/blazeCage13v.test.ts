// Round 13v (docs/phases/13v.md): z13b-s2 (snap-df303ec1, server 2, 130.7 min, "fireballed by Blaze") in mc.blazeCage on the
// open spawner platform at (-1742, 64, -1587). Offline: the place as the death left it (the fixture 13v-z13b-s2-cage), the
// second emergency's stand and its cells, the cell over the head with no face, and overSupport's pick of the head-level wall a
// block goes on first.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { cageKnobs, overSupport } from "./blazeCage";
import { readSite, siteLookup } from "./testing/siteFixture";

const PLACE = siteLookup(readSite("13v-z13b-s2-cage"));
const at = (x: number, y: number, z: number): string => PLACE(new Vec3(x, y, z))?.name ?? "?";
type P = { x: number; y: number; z: number };
const block = (p: P): { name: string; boundingBox?: string } | null => PLACE(new Vec3(p.x, p.y, p.z)) as never;
/** A full cube (the cage's world: a fence is none) and a fence's post. */
const full = (p: P): boolean => block(p)?.boundingBox === "block" && !/fence|spawner/.test(block(p)?.name ?? "");
const post = (p: P): boolean => /fence/.test(block(p)?.name ?? "");
const open = (p: { x: number; y: number; z: number }): boolean => (PLACE(new Vec3(p.x, p.y, p.z)) as { boundingBox?: string } | null)?.boundingBox === "empty";
/** The second emergency's stand. */
const STAND = { x: -1744, y: 64, z: -1588 };

test("13v: the place as the death left it: the open spawner platform (bricks at y 63, the fence ring, nothing over it), the spawner, the one wall left", () => {
  assert.equal(at(-1742, 64, -1587), "spawner");
  assert.equal(at(-1744, 63, -1588), "nether_bricks");
  assert.equal(at(-1743, 64, -1588), "cobbled_deepslate", "the second emergency's east wall, left by the dig back");
  assert.equal(at(-1745, 64, -1588), "nether_bricks");
  assert.match(at(-1745, 65, -1588), /nether_brick_fence/);
  for (let y = 66; y <= 71; y++) assert.ok(open({ x: STAND.x, y, z: STAND.z }), `open over the stand at y ${y}`);
  assert.equal(at(STAND.x, 72, STAND.z), "soul_soil", "the rock 8 over the floor");
});

test("13v: the cell over the stand's head has no face (air beside it and over it): the place's own blocks give none", () => {
  const over = { x: STAND.x, y: STAND.y + 2, z: STAND.z };
  const sides = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]].map(([dx, dy, dz]) => ({ x: over.x + dx, y: over.y + dy, z: over.z + dz }));
  assert.ok(sides.every((p) => !full(p) && !post(p)), "no full block nor post beside or over the cell over the head");
});

test("13v: overSupport: the head-level wall beside the stand that is a full block with air over it, the nearest a blaze first; none without one", () => {
  // The world with the second emergency's head-level walls in (east and south placed): both full, air over them.
  const placed = new Set(["-1743,65,-1588", "-1744,65,-1587"]);
  const world = { full: (p: P) => placed.has(`${p.x},${p.y},${p.z}`) || full(p), open: (p: P) => !placed.has(`${p.x},${p.y},${p.z}`) && open(p) };
  // The blaze north-east of the stand (-1742.3, y, -1590.1): the east wall is nearer it than the south one.
  const blaze = { x: -1742.3, z: -1590.1 };
  const near = (c: { x: number; z: number }): number => Math.hypot(c.x + 0.5 - blaze.x, c.z + 0.5 - blaze.z);
  assert.deepEqual(overSupport(world, STAND, near), { x: -1743, y: 65, z: -1588 });
  // Without the walls placed: the fences' posts at the head's level (west and north) are the supports, the north one nearer.
  assert.deepEqual(overSupport({ full, open, post }, STAND, near), { x: -1744, y: 65, z: -1589 });
  // Neither a wall nor a post beside it: none.
  assert.equal(overSupport({ full: () => false, open: () => true }, STAND, near), null);
});

test("13v: the three changes are on by default (CAGE13V=off turns them off for a measure)", () => {
  if (process.env.CAGE13V !== undefined) return;
  assert.deepEqual(cageKnobs, { overSupport: true, healShield: true, keepUnhealed: true, healOn: true });
});
