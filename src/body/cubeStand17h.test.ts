// Round 17h (docs/phases/17h.md): the stand on its block away from the lava in a cube fight (cubeFight.ts forwardOnBlock), read
// offline on the two deaths' real places (the fixtures 17h-z17c-s3-rim and 17h-z17a-s1-ledge) and on drawn ones.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { FORWARD_SHIFT, chooseCubeStep, forwardOnBlock, intoATouch, lavaSideAt, touchRadius, type CubeLookup } from "./cubeFight";
import { readSite, siteLookup } from "./testing/siteFixture";

const near = (a: number, b: number, eps = 1e-6): boolean => Math.abs(a - b) < eps;

function fromSite(name: string): CubeLookup {
  const at = siteLookup(readSite(name));
  return (x, y, z) => at(new Vec3(x, y, z));
}

type Cell = { name: string; boundingBox: string };
const STONE: Cell = { name: "stone", boundingBox: "block" };
const AIR: Cell = { name: "air", boundingBox: "empty" };
const LAVA: Cell = { name: "lava", boundingBox: "empty" };

/** A floor of stone at y 63 (the feet at 64) where `floor(x, z)`, lava at y 62 under the rest; air above. */
function drawn(floor: (x: number, z: number) => boolean, lavaUnder = true): CubeLookup {
  return (x, y, z) => {
    if (y === 63) return floor(x, z) ? STONE : AIR;
    if (y === 62) return floor(x, z) ? STONE : lavaUnder ? LAVA : AIR;
    if (y < 62) return lavaUnder ? LAVA : y < 40 ? STONE : AIR;
    return AIR;
  };
}

test("17h: z17c-s3's nook (the lava one below its floor west, north and south, a wall east): the stand 0.2 east of its block's middle, not the run's 54.3 at the west edge", () => {
  const lookup = fromSite("17h-z17c-s3-rim");
  const me = { x: 54.3, y: 33, z: -2190.5 };
  const f = forwardOnBlock(lookup, me);
  assert.ok(f);
  assert.ok(near(f.x, 54.5 + FORWARD_SHIFT), `x ${f.x}`);
  assert.ok(near(f.z, -2190.5), `z ${f.z}`);
  assert.match(f.why, /west/);
  assert.match(f.why, /north/);
  assert.match(f.why, /south/);
  assert.doesNotMatch(f.why, /east/);
  // The line: 5x's steps found no cell to go to (every one about it over the lava): the bot stood where the walk had left it.
  assert.equal(chooseCubeStep(lookup, me, [{ id: 1, x: 55.2, y: 32.2, z: -2189.5, size: 2 }], { id: 1, x: 55.2, y: 32.2, z: -2189.5, size: 2 }), null);
  // The same block from where the box overhangs the west edge (its middle over the air, the box on the basalt): the same stand.
  const over = forwardOnBlock(lookup, { x: 53.85, y: 33, z: -2190.5 });
  assert.ok(over && near(over.x, 54.7) && near(over.z, -2190.5), JSON.stringify(over));
});

test("17h: z17a-s1's bridge (one wide, the lava sea both sides): the stand is the block's middle across, the body's own place along", () => {
  const lookup = fromSite("17h-z17a-s1-ledge");
  const f = forwardOnBlock(lookup, { x: -2087.5, y: 34, z: 138.4 });
  assert.ok(f);
  assert.ok(near(f.x, -2087.5), `x ${f.x}`);
  assert.ok(near(f.z, 138.4), `z ${f.z}`);
  assert.equal(f.why, "lava beside west, east");
  // From its east edge: back to the middle.
  const edge = forwardOnBlock(lookup, { x: -2087.3, y: 34, z: 137.5 });
  assert.ok(edge && near(edge.x, -2087.5) && near(edge.z, 137.5), JSON.stringify(edge));
});

test("17h: a shore (the lava from x -1 west, one below the floor's level): the stand 0.7 into the block at the rim, the middle of the next one in", () => {
  const lookup = drawn((x) => x >= 0);
  const rim = forwardOnBlock(lookup, { x: 0.3, y: 64, z: 5.5 });
  assert.ok(rim && near(rim.x, 0.7) && near(rim.z, 5.5), JSON.stringify(rim));
  assert.equal(rim.why, "lava beside west");
  // One block in: no lava beside, nothing to move for.
  assert.equal(forwardOnBlock(lookup, { x: 1.3, y: 64, z: 5.5 }), null);
  // A corner of the shore (lava west and north): away from both.
  const corner = drawn((x, z) => x >= 0 && z >= 0);
  const c = forwardOnBlock(corner, { x: 0.3, y: 64, z: 0.3 });
  assert.ok(c && c.x > 0.6 && c.z > 0.6 && c.x <= 0.7 && c.z <= 0.7, JSON.stringify(c));
});

test("17h: no lava, no stand: a drop beside with no lava under it, a block under the column, the body in the air", () => {
  // A drop of 22 with stone at its foot (lavaUnder false): not the lava's side (the owner's word is the lava).
  const cliff = drawn((x) => x >= 0, false);
  assert.equal(forwardOnBlock(cliff, { x: 0.3, y: 64, z: 0.5 }), null);
  // The lava under a block beside (a floor over it): no side of the lava.
  const covered = drawn(() => true);
  assert.equal(lavaSideAt(covered, -1, 64, 0), false);
  assert.equal(forwardOnBlock(covered, { x: 0.3, y: 64, z: 0.5 }), null);
  // Lava at the feet's level beside: its side.
  const pool: CubeLookup = (x, y, z) => (y === 63 ? STONE : y === 64 && x < 0 ? LAVA : AIR);
  assert.equal(lavaSideAt(pool, -1, 64, 0), true);
  // The body over no block within its box (in the air beside the shore): none.
  assert.equal(forwardOnBlock(drawn((x) => x >= 0), { x: -0.6, y: 64, z: 0.5 }), null);
});

test("17h: the walk forward never into a cube's touch the body is out of; within one already (z17c-s3's), the stand is walked to", () => {
  // A medium cube 2 east of the shore's rim stand: the bot at 0.3 out of its touch (1.65), the stand at 0.7 inside it.
  const medium = { id: 1, x: 2.2, y: 64, z: 5.5, size: 2 };
  assert.ok(Math.hypot(2.2 - 0.3, 0) >= touchRadius(2) && Math.hypot(2.2 - 0.7, 0) < touchRadius(2));
  assert.equal(intoATouch([medium], { x: 0.3, z: 5.5 }, { x: 0.7, z: 5.5 }), true);
  // Further off: out of its touch at the stand too.
  assert.equal(intoATouch([{ ...medium, x: 3 }], { x: 0.3, z: 5.5 }, { x: 0.7, z: 5.5 }), false);
  // z17c-s3: the cube where it struck from, the bot within its touch at 54.3 already: the walk to 54.7 goes.
  assert.equal(intoATouch([{ id: 1, x: 55.2, y: 32.2, z: -2189.5, size: 2 }], { x: 54.3, z: -2190.5 }, { x: 54.7, z: -2190.5 }), false);
  // A big one in the air (its leap): a block more.
  assert.equal(intoATouch([{ id: 2, x: 3.5, y: 65, z: 5.5, size: 4, airborne: true }], { x: 0.3, z: 5.5 }, { x: 0.7, z: 5.5 }), true);
});

test("17h: no walk sideways: an axis with no lava's side keeps the body's place (16v's stand: the pool north only, the corners not counted)", () => {
  // A shore with the lava north (z < 0) only: the body at x 0.3 stays at x 0.3, z to 0.7.
  const lookup = drawn((_x, z) => z >= 0);
  const f = forwardOnBlock(lookup, { x: 0.3, y: 64, z: 0.35 });
  assert.ok(f && near(f.x, 0.3) && near(f.z, 0.7), JSON.stringify(f));
  assert.equal(f.why, "lava beside north");
  // A floor whose only lava is at a corner (north-west): away from it on both axes.
  const corner: CubeLookup = (x, y, z) => (y === 63 ? (x === -1 && z === -1 ? AIR : STONE) : y === 62 && x === -1 && z === -1 ? LAVA : y < 62 ? STONE : AIR);
  const k = forwardOnBlock(corner, { x: 0.3, y: 64, z: 0.3 });
  assert.ok(k && near(k.x, 0.7) && near(k.z, 0.7), JSON.stringify(k));
  assert.equal(k.why, "lava beside at the corners");
});
