// Round 25c (docs/phases/25c.md): z25c's death at 502.8 min on pillar 2's top (x 12, z 39, its bedrock at 100) in a fireball's
// cloud of the dragon's over its stand. leave_height's walk across the top to the nearest edge (drops.ts findDropsAcross)
// went past the cloud's middle, sneaking: dropKnobs.acrossNoDeeper keeps it out (breath.ts stepDeeperIn). On a fake bot over
// the run's place as the saved world has it (the pillar as the game makes it, the bot's own tower and cover block), with the
// physics mineflayer moves the bot by.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { breathClouds, stepDeeperIn, type BreathCloud } from "./breath";
import { dropKnobs, findDropsAcross } from "./drops";
import type { SimWorld, Simulator } from "./fallBreak";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const registry = require("prismarine-registry")("1.21.11");
const BlockClass = require("prismarine-block")(registry) as { fromStateId(id: number, biome: number): Block };
const physicsModule = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as { Physics: (data: unknown, world: SimWorld) => Simulator };
/* eslint-enable @typescript-eslint/no-require-imports */

/** Pillar 2 of z25c's End (the saved world's DIM1): radius 4 (the game's disc, distToLowCornerSqr <= 17), obsidian to 99, its bedrock at 100. */
const PILLAR = { x: 12, z: 39 };
/** The bot's tower beside its east edge (andesite, diorite on top at 99) and the cover block of mc.smashCrystal on the top. */
const TOWER = { x: 17, z: 39 };
const COVER = new Vec3(14, 100, 39);
/** The cloud as the trace has it at the first hit: over the stand at (15.5, 101.2, 39.5), radius 3.1. */
const CLOUD = { position: new Vec3(15.5, 101.2, 39.5), radius: 3.1 };

function layout(p: Vec3): string {
  if (p.y < 60) return "end_stone";
  const dx = p.x - PILLAR.x;
  const dz = p.z - PILLAR.z;
  if (dx === 0 && dz === 0 && p.y === 100) return "bedrock";
  if (dx * dx + dz * dz <= 17 && p.y < 100) return "obsidian";
  if (p.x === TOWER.x && p.z === TOWER.z && p.y < 100) return p.y === 99 ? "diorite" : "andesite";
  if (p.equals(COVER)) return "cobbled_deepslate";
  return "air";
}

function fakeBot(feet: Vec3): Bot {
  const w: SimWorld = {
    getBlock: (p: Vec3) => {
      const b = BlockClass.fromStateId(mcData.blocksByName[layout(p.floored())].defaultState, 0);
      b.position = p.floored();
      return b;
    }
  };
  const metadata: unknown[] = [];
  metadata[8] = CLOUD.radius;
  return {
    version: "1.21.11",
    registry: mcData,
    game: { dimension: "the_end", minY: 0, gameMode: "survival" },
    entity: { position: feet.clone(), velocity: new Vec3(0, 0, 0), onGround: true, isInWater: false, isInLava: false, isInWeb: false, isCollidedHorizontally: false, isCollidedVertically: false, elytraFlying: false, attributes: {}, yaw: 0, pitch: 0, effects: {} },
    entities: { 73460: { id: 73460, name: "area_effect_cloud", position: CLOUD.position, metadata } },
    on: () => undefined,
    jumpTicks: 0,
    jumpQueued: false,
    fireworkRocketDuration: 0,
    inventory: { slots: [] },
    physics: physicsModule.Physics(mcData, w),
    blockAt: (p: Vec3) => w.getBlock(p)
  } as unknown as Bot;
}

const byHeight = (d: { height: number }): number => d.height;
const across = (c: { x: number; z: number }): number => Math.hypot(c.x + 0.5 - CLOUD.position.x, c.z + 0.5 - CLOUD.position.z);

test("25c: a step across a top into a cloud's room, or within it nearer its middle, is deeper in; out of it or along it is not", () => {
  const cloud: BreathCloud = { id: 1, position: CLOUD.position, radius: CLOUD.radius, growth: 4 / 30 };
  const from = new Vec3(13, 100, 39);
  // The line's walk: (14, 40) is 1.8 from the middle, the start 2.0.
  assert.equal(stepDeeperIn([cloud], from, new Vec3(14, 100, 40)), true);
  // Away from it, or round it no nearer.
  assert.equal(stepDeeperIn([cloud], from, new Vec3(13, 100, 40)), false);
  assert.equal(stepDeeperIn([cloud], from, new Vec3(12, 100, 38)), false);
  // From out of its room into it.
  assert.equal(stepDeeperIn([cloud], new Vec3(10, 100, 39), new Vec3(11, 100, 39)), true);
  // Under its box (feet two under the cloud's y and more): no room of it there.
  assert.equal(stepDeeperIn([cloud], new Vec3(13, 99, 39), new Vec3(14, 99, 39)), false);
  assert.equal(stepDeeperIn([], from, new Vec3(14, 100, 40)), false);
});

test("25c: from where the cloud's first hit found the bot (13.3, 100.4, 39.5), the walk to the top's edge: the line's past the cloud's middle, the fix's never nearer it", () => {
  const knob = dropKnobs.acrossNoDeeper;
  try {
    const bot = fakeBot(new Vec3(13.3, 100, 39.5));
    assert.equal(breathClouds(bot).length, 1);
    const start = across({ x: 13, z: 39 });
    dropKnobs.acrossNoDeeper = false;
    const line = findDropsAcross(bot, byHeight)[0];
    assert.ok(line, "the line finds an edge");
    const lineNearest = Math.min(...line.path.map(across));
    assert.ok(lineNearest < start, `the line's walk comes within ${lineNearest.toFixed(2)} of the middle (the start ${start.toFixed(2)}): ${line.path.map((c) => `(${c.x}, ${c.z})`).join(" ")}`);
    dropKnobs.acrossNoDeeper = true;
    const fix = findDropsAcross(bot, byHeight)[0];
    assert.ok(fix, "the fix finds an edge too");
    let last = { x: 13, y: 100, z: 39 };
    for (const c of fix.path) {
      assert.equal(stepDeeperIn(breathClouds(bot), last, c), false, `a step deeper in at (${c.x}, ${c.z})`);
      last = c;
    }
    assert.ok(Math.min(...fix.path.map(across)) >= start - 1e-9, fix.path.map((c) => `(${c.x}, ${c.z})`).join(" "));
    assert.ok(fix.drop.prediction.outcome === "ground", "onto the island");
  } finally {
    dropKnobs.acrossNoDeeper = knob;
  }
});
