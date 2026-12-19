// Round 10v (docs/phases/10v.md): a push at a deadly edge, the bot's own knockback real since 10n. Here, offline: the
// push's reading along its way (fightEdge.ts pushCarriesOver, 8m's rule generalised) and the ghast's shot beside a program
// that stands (ghastDodge.ts shotPushesOffEdge).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { PUSH_KEEP, pushCarriesOver, pushClearPointBack } from "./fightEdge";
import { shotPushesOffEdge } from "./ghastDodge";

type Cell = { name: string; boundingBox: string };
const STONE: Cell = { name: "stone", boundingBox: "block" };
const AIR: Cell = { name: "air", boundingBox: "empty" };
const LAVA: Cell = { name: "lava", boundingBox: "empty" };
const WATER: Cell = { name: "water", boundingBox: "empty" };

/** A platform in the air: its floor at y 63 (the feet at 64) from x -8 to `rim`, z -4 to 4; `extra` cells by "x,y,z". */
function platform(rim = 0, extra: Record<string, Cell> = {}): (p: Vec3) => Cell | null {
  return (p) => {
    const c = p.floored();
    const own = extra[`${c.x},${c.y},${c.z}`];
    if (own) return own;
    return c.y === 63 && c.x >= -8 && c.x <= rim && Math.abs(c.z) <= 4 ? STONE : AIR;
  };
}

const EAST = { x: 1, z: 0 };
const WEST = { x: -1, z: 0 };

test("10v: a push along its way over a deadly drop within PUSH_KEEP; floor for the whole keep, a push away from the rim or along it is none", () => {
  const air = platform();
  assert.equal(PUSH_KEEP, 3);
  // 1.5 from the rim (the rim cell x 0, the drop from x 1), pushed east: over.
  assert.equal(pushCarriesOver(air, { x: -0.5, y: 64, z: 0.5 }, EAST, 20), true);
  assert.equal(pushCarriesOver(air, { x: -1.5, y: 64, z: 0.5 }, EAST, 20), true, "2.5 from it");
  // 3.5 from it: further than the keep.
  assert.equal(pushCarriesOver(air, { x: -2.5, y: 64, z: 0.5 }, EAST, 20), false);
  // Its way's length does not matter, only its direction.
  assert.equal(pushCarriesOver(air, { x: -0.5, y: 64, z: 0.5 }, { x: 0.05, z: 0 }, 20), true);
  // Away from the rim, along it, none at all.
  assert.equal(pushCarriesOver(air, { x: -0.5, y: 64, z: 0.5 }, WEST, 20), false);
  assert.equal(pushCarriesOver(air, { x: -0.5, y: 64, z: 0.5 }, { x: 0, z: 1 }, 20), false);
  assert.equal(pushCarriesOver(air, { x: -0.5, y: 64, z: 0.5 }, { x: 0, z: 0 }, 20), false);
  // A shorter keep (8m's 2): 2.5 from the rim is clear.
  assert.equal(pushCarriesOver(air, { x: -1.5, y: 64, z: 0.5 }, EAST, 20, 2), false);
});

test("10v: a wall at the feet stops the push; water under the drop breaks the fall; a drop the health outlives is none, at low health it is", () => {
  const at = { x: -0.5, y: 64, z: 0.5 };
  assert.equal(pushCarriesOver(platform(0, { "1,64,0": STONE }), at, EAST, 20), false, "a wall");
  const wet: Record<string, Cell> = {};
  for (let x = 1; x <= 4; x++) for (let z = -4; z <= 4; z++) wet[`${x},60,${z}`] = WATER;
  assert.equal(pushCarriesOver(platform(0, wet), at, EAST, 20), false, "water 3 under");
  const ledge: Record<string, Cell> = {};
  for (let x = 1; x <= 4; x++) for (let z = -4; z <= 4; z++) ledge[`${x},58,${z}`] = STONE;
  assert.equal(pushCarriesOver(platform(0, ledge), at, EAST, 20), false, "a floor 5 under: outlived at 20");
  assert.equal(pushCarriesOver(platform(0, ledge), at, EAST, 6), true, "not at 6");
});

test("10v: lava is deadly at any depth under the drop, at the floor's level and at the feet's", () => {
  const at = { x: -0.5, y: 64, z: 0.5 };
  // A lava pool 6 under the rim (the 10v bridge): over.
  const pool: Record<string, Cell> = {};
  for (let x = 1; x <= 4; x++) for (let z = -4; z <= 4; z++) pool[`${x},57,${z}`] = LAVA;
  for (let x = 1; x <= 4; x++) for (let z = -4; z <= 4; z++) pool[`${x},56,${z}`] = STONE;
  assert.equal(pushCarriesOver(platform(0, pool), at, EAST, 20), true);
  // The lava sea's shore at the floor's level (8m's reading took no drop there) and at the feet's level.
  assert.equal(pushCarriesOver(platform(0, { "1,63,0": LAVA }), at, EAST, 20), true, "at the floor's level");
  assert.equal(pushCarriesOver(platform(1, { "1,64,0": LAVA }), at, EAST, 20), true, "at the feet's level");
});

/** A bot standing at `at` on the platform, for the shot's reading. */
function standingBot(world: (p: Vec3) => Cell | null, at: Vec3, onGround = true): Bot {
  return { entity: { id: 1, position: at, onGround, velocity: new Vec3(0, 0, 0) }, health: 20, blockAt: (p: Vec3) => world(p) } as unknown as Bot;
}

test("10v: a ghast's shot at a program standing by a deadly edge: its burst's push along the shot's way says why; away from the edge, from above, in the air: none", () => {
  const world = platform();
  const rim = standingBot(world, new Vec3(-0.5, 64, 0.5));
  // The 7n drill: the ghast east of the cliff, its shots fly west; here the platform's rim is east: shots flying east.
  const east = { dir: new Vec3(0.96, -0.28, 0) };
  assert.match(shotPushesOffEdge(rim, east) ?? "", /deadly edge within 3/);
  assert.equal(shotPushesOffEdge(rim, { dir: new Vec3(-0.96, -0.28, 0) }), null, "flying west: pushed onto the platform");
  assert.equal(shotPushesOffEdge(rim, { dir: new Vec3(0.05, -0.99, 0.05) }), null, "from straight above");
  assert.equal(shotPushesOffEdge(standingBot(world, new Vec3(-0.5, 64.4, 0.5), false), east), null, "in the air");
  assert.equal(shotPushesOffEdge(standingBot(world, new Vec3(-4.5, 64, 0.5)), east), null, "4.5 from the rim");
});

/** The knock drill's bridge: a shore x -2..0 (z -7..7), a bridge one wide x 1..12 at z 0, the floor at y 63; lava 6 under. */
function bridgeSite(): (p: Vec3) => Cell | null {
  return (p) => {
    const c = p.floored();
    if (c.y === 63 && c.x >= -2 && c.x <= 0 && Math.abs(c.z) <= 7) return STONE;
    if (c.y === 63 && c.x >= 1 && c.x <= 12 && c.z === 0) return STONE;
    if (c.y === 57 && c.x >= 1 && c.x <= 16 && Math.abs(c.z) <= 7) return LAVA;
    if (c.y === 56) return STONE;
    return AIR;
  };
}

test("10v: a skeleton across the lava beside a bridge one block wide: its push carries the bot off anywhere on the bridge; back along the way it came to the shore, where it is clear", () => {
  const world = bridgeSite();
  const skeleton = { x: 9.5, y: 64, z: -6.5 };
  const end = { x: 11.5, y: 64, z: 0.5 };
  const away = (p: { x: number; z: number }) => ({ x: p.x - skeleton.x, z: p.z - skeleton.z });
  assert.equal(pushCarriesOver(world, end, away(end), 20), true, "the bridge's end: off it");
  // The walk from the shore (x -1.5) to the end, a point a block.
  const trail = [];
  for (let x = -1.5; x <= 11.5; x += 1) trail.push({ x, y: 64, z: 0.5 });
  // Beside the lava's drop: the bridge, and the shore's own rim (x 0: the open column at x 1 beside it).
  const deadly = (p: { x: number; z: number }) => p.x >= 0;
  // The nearest back from the end: the shore's cell x -1 (its push runs west over the shore and off its far side, a drop
  // of 7 onto the stone: outlived at 20).
  assert.deepEqual(pushClearPointBack(world, trail, end, skeleton, 20, deadly), { x: -0.5, y: 64, z: 0.5 });
  assert.equal(pushClearPointBack(world, trail, end, skeleton, 6, deadly), null, "at 6 that drop of 7 is deadly too");
  // No point back on the trail clear of it (the trail all on the bridge): none.
  assert.equal(pushClearPointBack(world, trail.slice(3), end, skeleton, 20, deadly), null);
  // Too near or too far is not looked at.
  assert.equal(pushClearPointBack(world, [{ x: 11, y: 64, z: 0.5 }], end, skeleton, 20, () => false), null);
});
