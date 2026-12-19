// Round 12f (docs/phases/12f.md), the owner's word of 2026-11-27 on g3f-fix-1: with a water bucket the way down off one of
// the End's pillars, however high, is the drop off its edge. findDrops looks off the bot's own cell only: from a wide
// top's middle (or a few blocks in) there was "no open edge at hand", and the model dug the pillar down into a shaft.
// findDropsAcross: the walk across the top to the nearest edge whose drop the clutch catches onto the island. On a fake
// bot over a made-up world with the physics mineflayer moves the bot by.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { MAX_DROP, findDrops, findDropsAcross, onPillarUp } from "./drops";
import type { SimWorld, Simulator } from "./fallBreak";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const registry = require("prismarine-registry")("1.21.11");
const BlockClass = require("prismarine-block")(registry) as { fromStateId(id: number, biome: number): Block };
const physicsModule = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as { Physics: (data: unknown, world: SimWorld) => Simulator };
/* eslint-enable @typescript-eslint/no-require-imports */

/** The island's ground at 60 (end stone to 59) round a pillar of obsidian of radius 4 at (30, 30) up to 103 (its top at 104). */
const PILLAR = { x: 30, z: 30, radius: 4, top: 104 };
function layout(p: Vec3): string {
  if (p.y < 60) return "end_stone";
  const inPillar = Math.hypot(p.x + 0.5 - (PILLAR.x + 0.5), p.z + 0.5 - (PILLAR.z + 0.5)) <= PILLAR.radius + 0.5;
  return inPillar && p.y < PILLAR.top ? "obsidian" : "air";
}

function fakeBot(feet: Vec3, world: (p: Vec3) => string = layout): Bot {
  const w: SimWorld = {
    getBlock: (p: Vec3) => {
      const b = BlockClass.fromStateId(mcData.blocksByName[world(p.floored())].defaultState, 0);
      b.position = p.floored();
      return b;
    }
  };
  return {
    version: "1.21.11",
    registry: mcData,
    game: { dimension: "the_end", minY: 0, gameMode: "survival" },
    entity: { position: feet.clone(), velocity: new Vec3(0, 0, 0), onGround: true, isInWater: false, isInLava: false, isInWeb: false, isCollidedHorizontally: false, isCollidedVertically: false, elytraFlying: false, attributes: {}, yaw: 0, pitch: 0, effects: {} },
    jumpTicks: 0,
    jumpQueued: false,
    fireworkRocketDuration: 0,
    inventory: { slots: [] },
    // 25c: no entities (the walk across reads the breath's clouds: drops.ts dropKnobs.acrossNoDeeper).
    entities: {},
    on: () => undefined,
    physics: physicsModule.Physics(mcData, w),
    blockAt: (p: Vec3) => w.getBlock(p)
  } as unknown as Bot;
}

const byHeight = (d: { height: number }): number => d.height;

test("from the middle of a pillar's top 44 over the island no edge is at hand; across the top the nearest edge's drop is found", () => {
  const bot = fakeBot(new Vec3(PILLAR.x + 0.5, PILLAR.top, PILLAR.z + 0.5));
  assert.equal(findDrops(bot, byHeight).length, 0, "nothing off the bot's own cell (the line's leave_height: no open edge at hand)");
  const across = findDropsAcross(bot, byHeight);
  assert.ok(across.length > 0, "a drop off the top's edge");
  const first = across[0];
  // The nearest edge: 4 cells out from the middle (radius 4), straight.
  assert.equal(first.path.length, 4);
  const last = first.path[first.path.length - 1];
  assert.equal(Math.abs(last.x - PILLAR.x) + Math.abs(last.z - PILLAR.z), 4);
  assert.ok(first.drop.height > 40 && first.drop.height <= MAX_DROP, `a drop of ${first.drop.height.toFixed(1)}`);
  assert.equal(first.drop.prediction.outcome, "ground");
  assert.equal(first.drop.prediction.feet.y, 60, "onto the island at the pillar's foot");
});

test("a few blocks in from the edge (g3f-fix-1 at (29, 102, 24) on the tallest pillar): the walk goes to the nearest edge", () => {
  const bot = fakeBot(new Vec3(PILLAR.x - 2 + 0.5, PILLAR.top, PILLAR.z + 0.5));
  const first = findDropsAcross(bot, byHeight)[0];
  assert.ok(first);
  assert.equal(first.path.length, 2, "two cells west to the edge cell");
  assert.ok(first.drop.dir.x === -1, "off the west edge");
});

test("a landing the caller refuses (the breath, the sitting dragon's reach) is not taken: the next edge is", () => {
  const bot = fakeBot(new Vec3(PILLAR.x - 2 + 0.5, PILLAR.top, PILLAR.z + 0.5));
  const notWest = findDropsAcross(bot, byHeight, (d) => d.dir.x !== -1)[0];
  assert.ok(notWest);
  assert.notEqual(notWest.drop.dir.x, -1);
  assert.ok(notWest.path.length > 2);
});

test("up on a pillar (obsidian under the feet or beside them inside it, over 72, within the ring) the drop is the way down; on the island no", () => {
  assert.equal(onPillarUp(fakeBot(new Vec3(PILLAR.x + 0.5, PILLAR.top, PILLAR.z + 0.5))), true);
  // In a shaft dug down into it at 88: obsidian beside the feet.
  const shaft = (p: Vec3): string => (p.x === PILLAR.x && p.z === PILLAR.z && p.y >= 88 ? "air" : layout(p));
  assert.equal(onPillarUp(fakeBot(new Vec3(PILLAR.x + 0.5, 88, PILLAR.z + 0.5), shaft)), true);
  assert.equal(onPillarUp(fakeBot(new Vec3(PILLAR.x + 10.5, 60, PILLAR.z + 0.5))), false);
});
