import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { boxFreeAsTheGame, fixPhysicsRounding, liftAsTheGame } from "./physicsFix";
import { readSite, siteLookup } from "./testing/siteFixture";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const AABB = require("prismarine-physics/lib/aabb") as new (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
  computeOffsetX(other: unknown, dx: number): number;
  computeOffsetZ(other: unknown, dz: number): number;
  computeOffsetY(other: unknown, dy: number): number;
};

test("a bot flush against a block face at x 2.3 is stopped by it, not let into it by rounding", () => {
  fixPhysicsRounding();
  // As g1 run 3 stood beside the one-block step at x 1: the box is position ± 0.3, and 2.3 - 0.3 is 1.9999999999999998.
  const x = 2.3;
  const z = -37.4996;
  const player = new AABB(x - 0.3, 61.42, z - 0.3, x + 0.3, 63.22, z + 0.3);
  const step = new AABB(1, 61, -38, 2, 62, -37);
  assert.ok(x - 0.3 < 2, "the rounding is there");
  assert.equal(step.computeOffsetX(player, -0.023) > -1e-6, true, "no move into the step");
  // The same on z, and a real overlap of the box still clips nothing, as before.
  const pz = new AABB(3.6, 64, 2.3 - 0.3, 4.2, 65.8, 2.3 + 0.3);
  assert.equal(new AABB(3, 64, 1, 4, 65, 2).computeOffsetZ(pz, -0.05) > -1e-6, true);
  // A block a little further off still lets the bot move up to it.
  const near = new AABB(1, 61, -38, 1.9, 62, -37);
  assert.ok(Math.abs(near.computeOffsetX(player, -0.5) - (1.9 - (x - 0.3))) < 1e-9);
  // Standing on a floor: no move down into it.
  const feet = new AABB(2.0, 61.0, -38, 2.6, 62.8, -37.4);
  assert.equal(new AABB(1, 60, -38, 3, 61, -37).computeOffsetY(feet, -0.08), 0);
});

test("6d: out of a deep lava lake onto the shore one up with the pour's water over it: no lift by mineflayer's test, the lift by the game's (p1 R275)", () => {
  fixPhysicsRounding();
  // The place as the run left it (server 4's region files after rev5m2 R275): the lake's top at y -55,
  // the bot's cell (-2509, -55, 6351) lava, the shore south (-2509, -55, 6352) obsidian with flowing water
  // over it, the wall east (-2508, -55, 6351) obsidian with flowing water over it.
  const site = readSite("p1lake-run");
  const look = siteLookup(site);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const registry = require("prismarine-registry")("1.21.11");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Physics, PlayerState } = require("prismarine-physics");
  const cache = new Map<string, unknown>();
  const world = {
    getBlock(p: Vec3) {
      const k = `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`;
      if (!cache.has(k)) {
        const b = look(p) as unknown as { position?: Vec3 } | null;
        const copy = b ? Object.assign(Object.create(Object.getPrototypeOf(b)), b, { position: new Vec3(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)) }) : null;
        cache.set(k, copy);
      }
      return cache.get(k);
    }
  };
  const physics = Physics(registry, world);
  const run = (aim: Vec3, game: boolean): { out: boolean; top: number; ticks: number } => {
    const bot = { version: "1.21.11", entity: { position: new Vec3(-2508.7, -54.5, 6351.5), velocity: new Vec3(0, 0, 0), onGround: false, isInWater: false, isInLava: false, isInWeb: false, isCollidedHorizontally: false, isCollidedVertically: false, elytraFlying: false, attributes: {}, yaw: 0, pitch: 0, effects: {} }, jumpTicks: 0, jumpQueued: false, fireworkRocketDuration: 0, inventory: { slots: [] } };
    const control = { forward: true, back: false, left: false, right: false, jump: true, sprint: true, sneak: false };
    let top = -Infinity;
    for (let t = 0; t < 40; t++) {
      const e = bot.entity;
      e.yaw = Math.atan2(-(aim.x - e.position.x), -(aim.z - e.position.z));
      const startY = e.position.y;
      const st = new PlayerState(bot, control);
      physics.simulatePlayer(st, world);
      st.apply(bot);
      if (game) {
        const v = liftAsTheGame((q) => look(new Vec3(q.x, q.y, q.z)) as never, { position: e.position, velocity: e.velocity, inLiquid: e.isInWater || e.isInLava, collidedHorizontally: e.isCollidedHorizontally, startY });
        if (v !== null) e.velocity.y = v;
      }
      top = Math.max(top, e.position.y);
      if (e.position.y >= -54 && !e.isInLava && e.onGround) return { out: true, top, ticks: t + 1 };
    }
    return { out: false, top, ticks: 40 };
  };
  assert.equal(look(new Vec3(-2509, -55, 6351))?.name, "lava");
  assert.equal(look(new Vec3(-2509, -55, 6352))?.name, "obsidian");
  assert.equal(look(new Vec3(-2509, -54, 6352))?.name, "water");
  // The step onto the shore south, and the press into the wall east (the pillar's).
  for (const aim of [new Vec3(-2508.5, -52.8, 6352.5), new Vec3(-2507.5, -54.5, 6351.5)]) {
    const plain = run(aim, false);
    assert.equal(plain.out, false, `mineflayer alone: in the lava 40 ticks, rose to ${plain.top.toFixed(2)}`);
    assert.ok(plain.top < -54.3, `no lift: ${plain.top}`);
    const fixed = run(aim, true);
    assert.equal(fixed.out, true, "with the game's lift: out");
    assert.ok(fixed.ticks <= 25, `out in ${fixed.ticks} ticks`);
  }
});

test("6d: the game's test of the raised box: a touch is no overlap, the cell beyond a flush face holds no fluid that counts, one in the box does", () => {
  const stone = { name: "stone", shapes: [[0, 0, 0, 1, 1, 1]] };
  const water = { name: "water", shapes: [] };
  const air = { name: "air", shapes: [] };
  // A wall at z 1 (stone at z 1 for y 0, water over it at y 1); the box flush against it at z 0.7.
  const at = (p: { x: number; y: number; z: number }) => (p.z === 1 ? (p.y === 0 ? stone : p.y === 1 ? water : air) : air);
  assert.equal(boxFreeAsTheGame(at, 0.5, 1.0, 0.7), true, "flush against the face at z 1: the water beyond it does not count");
  assert.equal(boxFreeAsTheGame(at, 0.5, 1.0, 0.71), false, "0.01 into the water's cell");
  assert.equal(boxFreeAsTheGame(at, 0.5, 0.5, 0.7), true, "beside the stone, touching it");
  assert.equal(boxFreeAsTheGame(at, 0.5, 0.5, 0.75), false, "into the stone");
  assert.equal(liftAsTheGame(at, { position: { x: 0.5, y: 0.4, z: 0.7 }, velocity: { x: 0, y: 0, z: 0 }, inLiquid: true, collidedHorizontally: true, startY: 0.4 }), 0.3);
  assert.equal(liftAsTheGame(at, { position: { x: 0.5, y: 0.4, z: 0.7 }, velocity: { x: 0, y: 0, z: 0 }, inLiquid: true, collidedHorizontally: false, startY: 0.4 }), null, "not at a wall");
  assert.equal(liftAsTheGame(at, { position: { x: 0.5, y: 0.4, z: 0.7 }, velocity: { x: 0, y: 0.3, z: 0 }, inLiquid: true, collidedHorizontally: true, startY: 0.4 }), null, "lifted already");
});
