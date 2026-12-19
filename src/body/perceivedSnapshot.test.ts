// The brain's plan checks see what the bot perceives (5p, perceivedSnapshot): a block behind a
// wall is not "near" and not known at its position in the vanilla profile, and is in the open
// profile; a block in sight is near in both. In a world built in memory with the game's own blocks.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { evaluate } from "../core/conditions";
import { OPEN, VANILLA, perceivedSnapshot, setPerception } from "./perception";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const registry = require("minecraft-data")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */

type SyncWorld = Bot["world"] & { setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void; getBlock: (p: Vec3) => { type: number; name: string } | null };

function put(w: SyncWorld, p: Vec3, name: string): void {
  w.setBlockStateId(p, BlockFor.fromProperties(name, {}, 0).stateId);
}

/** A bot at (0.5, 64, 0.5) on a stone floor in the Nether, the bricks 6 east; the loaded world searched as mineflayer's findBlocks does. */
function setup(): { bot: Bot; w: SyncWorld; bricks: Vec3 } {
  const w = new WorldFor(null).sync as SyncWorld;
  for (let cx = -2; cx < 2; cx++) for (let cz = -2; cz < 2; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  for (let x = -20; x < 20; x++) for (let z = -20; z < 20; z++) put(w, new Vec3(x, 63, z), "stone");
  const bricks = new Vec3(6, 64, 0);
  put(w, bricks, "nether_bricks");
  const origin = new Vec3(0.5, 64, 0.5);
  const scan = (matching: number[], maxDistance: number): Vec3[] => {
    const out: Vec3[] = [];
    for (let x = -20; x < 20; x++)
      for (let y = 60; y < 72; y++)
        for (let z = -20; z < 20; z++) {
          const p = new Vec3(x, y, z);
          const b = w.getBlock(p);
          if (b && matching.includes(b.type) && p.offset(0.5, 0.5, 0.5).distanceTo(origin) <= maxDistance) out.push(p);
        }
    return out.sort((a, b) => a.distanceTo(origin) - b.distanceTo(origin));
  };
  const bot = {
    world: w,
    registry,
    version: "1.21.11",
    entity: { position: origin, eyeHeight: 1.62 },
    game: { dimension: "minecraft:the_nether", serverViewDistance: 10 },
    settings: { viewDistance: "far" },
    health: 20,
    food: 20,
    inventory: { slots: [] },
    blockAt: (p: Vec3) => w.getBlock(p),
    findBlocks: (o: { matching: number[]; maxDistance: number; count: number }) => scan(o.matching, o.maxDistance).slice(0, o.count),
    findBlock: (o: { matching: number[]; maxDistance: number }) => {
      const p = scan(o.matching, o.maxDistance)[0];
      return p ? w.getBlock(p) && Object.assign(w.getBlock(p) as object, { position: p }) : null;
    },
    on: () => undefined
  } as unknown as Bot;
  return { bot, w, bricks };
}

const near = { type: "blockNear" as const, block: "nether_bricks", range: 16 };
const at = (p: Vec3) => ({ type: "blockAt" as const, pos: { x: p.x, y: p.y, z: p.z }, block: "nether_bricks" });

test("a block in sight is near and known at its place for the plan's checks in both profiles", () => {
  const { bot, bricks } = setup();
  for (const profile of [VANILLA, OPEN]) {
    setPerception(bot, profile);
    const state = perceivedSnapshot(bot);
    assert.equal(evaluate(near, state).ok, true, `${profile.mode}: ${evaluate(near, state).detail}`);
    assert.equal(evaluate(at(bricks), state).ok, true, `${profile.mode}: ${evaluate(at(bricks), state).detail}`);
  }
});

test("a block behind a wall: not near and unseen at its place in the vanilla profile, near and known in the open one", () => {
  const { bot, w, bricks } = setup();
  for (let y = 64; y < 70; y++) for (let z = -4; z <= 4; z++) put(w, new Vec3(3, y, z), "netherrack");
  setPerception(bot, VANILLA);
  const vanilla = perceivedSnapshot(bot);
  const v = evaluate(near, vanilla);
  assert.equal(v.ok, false, v.detail);
  assert.doesNotMatch(v.detail, /6,64,0/, "says nothing of where the bricks are");
  const va = evaluate(at(bricks), vanilla);
  assert.equal(va.ok, false, va.detail);
  assert.match(va.detail, /unseen/);
  // The bot's own state is as it is.
  assert.equal(vanilla.dimension, "the_nether");
  assert.equal(vanilla.health, 20);
  setPerception(bot, OPEN);
  const open = perceivedSnapshot(bot);
  assert.equal(evaluate(near, open).ok, true, evaluate(near, open).detail);
  assert.equal(evaluate(at(bricks), open).ok, true, evaluate(at(bricks), open).detail);
});
