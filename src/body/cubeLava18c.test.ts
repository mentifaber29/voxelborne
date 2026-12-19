// Round 18c (docs/phases/18c.md): a cube's blow by the lava (cubeFight.ts): a big cube's fight keeps 2 to 3 blocks of floor between
// the bot and the lava along its way where a step gets there (chooseCubeStep, cubeLavaKnobs.bigKeep), and the shield comes up
// toward a medium cube whose blow carries the bot into the lava with no step off that edge (mediumShieldFor,
// cubeLavaKnobs.mediumShield). Read offline on 17h's two places (the fixtures 17h-z17c-s3-rim and 17h-z17a-s1-ledge) and on drawn ones.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { BIG_KEEP_WEIGHT, CUBE_LAVA_KEEP, MEDIUM_SHIELD_LEAD, bigKeepShort, chooseCubeStep, cubeLavaKnobs, lavaAlongBlow, mediumShieldFor, touchRadius, type CubeLookup, type CubeSeen } from "./cubeFight";
import { readSite, siteLookup } from "./testing/siteFixture";

function fromSite(name: string): CubeLookup {
  const at = siteLookup(readSite(name));
  return (x, y, z) => at(new Vec3(x, y, z));
}

type Cell = { name: string; boundingBox: string };
const RACK: Cell = { name: "netherrack", boundingBox: "block" };
const AIR: Cell = { name: "air", boundingBox: "empty" };
const LAVA: Cell = { name: "lava", boundingBox: "empty" };

/**
 * A Nether shore: a netherrack floor at y 63 (the feet at 64) where `floor(x, z)`; elsewhere air at the floor's level and lava from
 * y 62 down (a pool one below the floor's level, as at z17c-s3's nook), or with `lavaAt63` the lava at the floor's level itself.
 */
function shore(floor: (x: number, z: number) => boolean, lavaAt63 = false): CubeLookup {
  return (x, y, z) => {
    if (y >= 64) return AIR;
    if (floor(x, z)) return RACK;
    if (y === 63) return lavaAt63 ? LAVA : AIR;
    return LAVA;
  };
}

const big = (x: number, z: number, airborne = false): CubeSeen => ({ id: 2, x, y: 64, z, size: 4, airborne });
const medium = (x: number, z: number): CubeSeen => ({ id: 1, x, y: 64, z, size: 2 });

test("18c: a blow's way to the lava: the pool one below the floor's level and the lava at it are the lava; a wall stops the push; a drop with no lava is not this rule's", () => {
  const pool = shore((x) => x >= 0);
  // The bot 1.5 from the pool's edge, the cube east: the push west meets the pool at 2 (the sample past the edge's cell).
  assert.equal(lavaAlongBlow(pool, { x: 1.5, y: 64, z: 0.5 }, { x: 4, z: 0.5 }), 2);
  assert.equal(lavaAlongBlow(pool, { x: 0.5, y: 64, z: 0.5 }, { x: 3, z: 0.5 }), 1);
  // Further in than CUBE_LAVA_KEEP: none.
  assert.equal(lavaAlongBlow(pool, { x: 3.5, y: 64, z: 0.5 }, { x: 6, z: 0.5 }), null);
  // The cube on the lava's side: the push goes inland.
  assert.equal(lavaAlongBlow(pool, { x: 0.5, y: 64, z: 0.5 }, { x: -2, z: 0.5 }), null);
  // The lava at the floor's level.
  assert.equal(lavaAlongBlow(shore((x) => x >= 0, true), { x: 0.5, y: 64, z: 0.5 }, { x: 3, z: 0.5 }), 1);
  // A wall at the feet's level between the bot and the pool stops the push.
  const walled: CubeLookup = (x, y, z) => (x === 0 && y === 64 ? RACK : pool(x, y, z));
  assert.equal(lavaAlongBlow(walled, { x: 1.5, y: 64, z: 0.5 }, { x: 4, z: 0.5 }), null);
  // A drop with stone at its foot (no lava under it): not the lava (7b's and 10v's).
  const cliff: CubeLookup = (x, y, z) => (y >= 64 ? AIR : x >= 0 || y < 40 ? RACK : AIR);
  assert.equal(lavaAlongBlow(cliff, { x: 0.5, y: 64, z: 0.5 }, { x: 3, z: 0.5 }), null);
  // The cube on the feet: no way.
  assert.equal(lavaAlongBlow(pool, { x: 0.5, y: 64, z: 0.5 }, { x: 0.5, z: 0.5 }), null);
  // The short of the keep: 0 with none, else CUBE_LAVA_KEEP + 0.5 less the way.
  assert.equal(bigKeepShort(pool, { x: 3.5, y: 64, z: 0.5 }, { x: 6, z: 0.5 }), 0);
  assert.equal(bigKeepShort(pool, { x: 0.5, y: 64, z: 0.5 }, { x: 3, z: 0.5 }), CUBE_LAVA_KEEP + 0.5 - 1);
});

test("18c: z17c-s3's nook: the medium cube's blow from where it struck meets the pool at 0.5 from the run's stand, at 1 from 17h's; the shield is for it, for one coming from 3.3 off in its leap, not for one in the pool below the floor's level", () => {
  const rim = fromSite("17h-z17c-s3-rim");
  const struck = medium(55.2, -2189.5);
  assert.equal(lavaAlongBlow(rim, { x: 54.3, y: 33, z: -2190.5 }, struck), 0.5);
  assert.equal(lavaAlongBlow(rim, { x: 54.7, y: 33, z: -2190.5 }, struck), 1);
  const me = { x: 54.3, y: 33, z: -2190.5 };
  assert.equal(mediumShieldFor(rim, me, me, { ...struck, y: 32.2 }), true);
  // 17h's rimc: the medium cube 3.3 south-east, within MEDIUM_SHIELD_LEAD of its touch: in the pool (its box's top at 32.5, under
  // the feet at 33: it strikes no one on the floor) not, in its leap out of it yes.
  const coming = { ...medium(56.5, -2188.1), y: 31.5 };
  assert.ok(Math.hypot(56.5 - 54.3, -2188.1 + 2190.5) - touchRadius(2) < MEDIUM_SHIELD_LEAD);
  assert.equal(mediumShieldFor(rim, me, me, coming), false, "in the pool");
  assert.equal(mediumShieldFor(rim, me, me, { ...coming, airborne: true }), true, "in its leap");
  assert.equal(mediumShieldFor(rim, me, me, { ...coming, y: 32 }), true, "its box's top over the feet");
  // Not for a big one or a small one (the big one's shield is 5x's), nor for one further off than the lead.
  assert.equal(mediumShieldFor(rim, me, me, { ...coming, airborne: true, size: 4 }), false);
  assert.equal(mediumShieldFor(rim, me, me, { ...coming, airborne: true, size: 1 }), false);
  assert.equal(mediumShieldFor(rim, me, me, { ...coming, airborne: true, x: 58.5, z: -2186.1 }), false);
});

test("18c: the shield comes up only where the step leaves the bot by the lava: a step that gets it off that edge needs none", () => {
  // A shore with the pool west; the medium cube east, 2.6 off.
  const pool = shore((x) => x >= 0);
  const me = { x: 0.5, y: 64, z: 0.5 };
  const c = medium(3.1, 0.5);
  assert.equal(mediumShieldFor(pool, me, me, c), true, "standing at the edge");
  // A step that leaves the body 3.5 in from the edge (its blow then meets no lava within the keep).
  assert.equal(mediumShieldFor(pool, me, { x: 3.5, z: 3.5 }, c), false);
  // Away from any lava: none.
  const flat = shore(() => true);
  assert.equal(mediumShieldFor(flat, me, me, c), false);
});

test("18c: a big cube on a Nether shore: the line backs the bot toward the pool before its leap, the fix stands; inland of it the fix steps where its way has more floor, out of its touch", () => {
  const pool = shore((x) => x >= 0);
  const me = { x: 2.5, y: 64, z: 0.5 };
  // The big cube leaping in from 3.4 east: the line steps back toward the pool (west), the fix does not.
  const leap = big(5.9, 0.5, true);
  const line = chooseCubeStep(pool, me, [leap], leap, false);
  assert.ok(line && line.dx < 0, `the line backs toward the pool: ${JSON.stringify(line)}`);
  const fix = chooseCubeStep(pool, me, [leap], leap, true);
  assert.ok(!fix || fix.dx >= 0, `the fix: ${JSON.stringify(fix)}`);
  // 1.5 from the pool, the cube 3.4 east on the ground: the line stands with 1.5 of floor behind; the fix steps aside and toward
  // the cube, out of its touch (2.17), to more floor along its way.
  const near = { x: 1.5, y: 64, z: 0.5 };
  const ground = big(4.9, 0.5);
  assert.equal(chooseCubeStep(pool, near, [ground], ground, false), null);
  const step = chooseCubeStep(pool, near, [ground], ground, true);
  assert.ok(step && step.dx > 0, JSON.stringify(step));
  const to = { x: near.x + step.dx * 0.9, y: 64, z: near.z + step.dz * 0.9 };
  assert.ok(Math.hypot(to.x - ground.x, to.z - ground.z) > touchRadius(4), "out of its touch");
  assert.ok(bigKeepShort(pool, to, ground) < bigKeepShort(pool, near, ground), "more floor along its way");
  // Its weight: a block short costs BIG_KEEP_WEIGHT.
  assert.ok(BIG_KEEP_WEIGHT > 0.6, "more than the reach's pull a block (0.6)");
});

test("18c: where no step gets more floor along its way (z17a-s1's bridge, one wide over the lava sea), the fix's step is the line's", () => {
  const ledge = fromSite("17h-z17a-s1-ledge");
  const me = { x: -2087.5, y: 34, z: 138.4 };
  const cube: CubeSeen = { id: 2, x: -2089.1, y: 32.2, z: 139.3, size: 4 };
  assert.equal(lavaAlongBlow(ledge, me, cube), 1);
  const line = chooseCubeStep(ledge, me, [cube], cube, false);
  const fix = chooseCubeStep(ledge, me, [cube], cube, true);
  assert.deepEqual(fix && { dx: fix.dx, dz: fix.dz }, line && { dx: line.dx, dz: line.dz });
  // A medium cube there has no part in the big cube's keep.
  const m = { ...cube, size: 2 };
  assert.deepEqual(chooseCubeStep(ledge, me, [m], m, true), chooseCubeStep(ledge, me, [m], m, false));
});

test("18c: the knobs on by default (the owner's word)", () => {
  assert.deepEqual(cubeLavaKnobs, { bigKeep: true, mediumShield: true });
});
