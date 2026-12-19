// Round 11f (docs/phases/11f.md), without a server: the water clutch's water always back in the bucket.
// g3few-s2: an enderman stood on the landing block; the gaze guard turned the bucket's use off its eyes, the server
// poured the water a block beside the landing, the reflex saw none under the landing ("no water came") and took
// nothing up; the model then tried the spill's flowing rim and was told only "flowing"; the 10t fill did not run in
// the End. Here: the use kept as aimed (gaze.ts useAsAimed), where the water went (fallBreak.ts spillOf), the
// source named from a flowing rim (use.ts sourceNear), and the fill taking the clutch's water left in the End.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { judgeBucketFill, waterInSight } from "./bucketFill";
import { clutchWaterLeft, noteClutchWaterLeft, SPILL_KEEP_MS, spillOf, waterSource } from "./fallBreak";
import { ENDERMAN_EYE_HEIGHT, gazeReport, guardGaze, guardHalfAngle, packetToVector, useAsAimed, vectorToPacket } from "./gaze";
import { sourceNear } from "./use";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const registry = require("minecraft-data")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */

const DEG = Math.PI / 180;
type SyncWorld = Bot["world"] & { setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void; getBlock: (p: Vec3) => Block | null };

function world(): SyncWorld {
  const w = new WorldFor(null).sync as SyncWorld;
  for (let cx = -2; cx < 3; cx++) for (let cz = -2; cz < 4; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  return w;
}
const state = (name: string, props: Record<string, unknown> = {}): number => BlockFor.fromProperties(name, props, 0).stateId;

/** The guard on a bot made up in memory (as gaze.test.ts), its packets recorded, falling at (20.1, 62.4, 37.5). */
function fallingBot(): { bot: Bot; sent: Array<{ name: string; params: Record<string, unknown> }>; tick: () => void } {
  const w = world();
  const sent: Array<{ name: string; params: Record<string, unknown> }> = [];
  const emitter = new EventEmitter();
  const entity = { position: new Vec3(20.1, 62.4, 37.5), yaw: 0, pitch: 0, onGround: false, eyeHeight: 1.62 };
  const bot = Object.assign(emitter, {
    _client: { write: (name: string, params: Record<string, unknown>) => sent.push({ name, params }) },
    entity,
    entities: {} as Record<number, unknown>,
    registry: { entitiesByName: registry.entitiesByName },
    inventory: { slots: [] as Array<{ name: string } | undefined> },
    game: { gameMode: "survival" },
    health: 20,
    world: w,
    blockAt: (p: Vec3) => w.getBlock(p),
    getControlState: () => false,
    attack: () => undefined,
    look: async () => undefined,
    lookAt: async () => undefined
  }) as unknown as Bot;
  guardGaze(bot);
  return { bot, sent, tick: () => emitter.emit("physicsTick") };
}

test("11f: the fall reflex's bucket goes as aimed past a calm enderman on the landing block; any other use is turned as before; the held look is turned the next tick", () => {
  const f = fallingBot();
  // g3few-s2 at the use: the eyes 4.0 over the landing, the enderman on it 0.3 aside (its eyes 1.5 off, 11.7° from straight down).
  const keys: string[] = registry.entitiesByName.enderman.metadataKeys;
  const metadata: unknown[] = [];
  metadata[keys.indexOf("creepy")] = false;
  const feet = new Vec3(20.35, 60, 37.75);
  (f.bot.entities as Record<number, unknown>)[7] = { id: 7, name: "enderman", position: feet, metadata, isValid: true };
  const eye = new Vec3(20.1, 64.02, 37.5);
  const eyes = feet.offset(0, ENDERMAN_EYE_HEIGHT, 0);
  const off = Math.acos(new Vec3(0, -1, 0).dot(eyes.minus(eye).normalize())) / DEG;
  assert.ok(off > 8 && off < 16 && off < guardHalfAngle(eyes.distanceTo(eye)) / DEG, `straight down is ${off.toFixed(1)}° from its eyes, in the guard's cone`);
  // Straight down at the landing block's top, as the reflex aims (fallBreak.ts waterTarget's top click).
  const down = vectorToPacket(new Vec3(0, -1, 0), 0);
  f.bot._client.write("position", { x: 20.1, y: 62.4, z: 37.5, onGround: false });
  // The line's way: turned about 20° aside (the water a block beside the landing).
  f.bot._client.write("use_item", { hand: 0, sequence: 1, rotation: { x: down.yaw, y: down.pitch } });
  const turned = f.sent.at(-1)!.params.rotation as { x: number; y: number };
  const aside = Math.acos(packetToVector({ yaw: turned.x, pitch: turned.y }).dot(new Vec3(0, -1, 0))) / DEG;
  assert.ok(aside > 15, `the line turned the bucket ${aside.toFixed(1)}° off straight down`);
  // 11f: as aimed.
  useAsAimed(f.bot, () => f.bot._client.write("use_item", { hand: 0, sequence: 2, rotation: { x: down.yaw, y: down.pitch } }));
  const kept = f.sent.at(-1)!.params.rotation as { x: number; y: number };
  assert.deepEqual(kept, { x: down.yaw, y: down.pitch });
  assert.equal(gazeReport(f.bot).keptAsAimed, 1);
  // The look the server now has is turned off the eyes on the next tick: held one tick at most.
  const before = f.sent.length;
  f.tick();
  assert.equal(f.sent.length, before + 1);
  assert.equal(f.sent.at(-1)!.name, "look");
  // And a use after it is turned again.
  f.bot._client.write("use_item", { hand: 0, sequence: 3, rotation: { x: down.yaw, y: down.pitch } });
  assert.notDeepEqual(f.sent.at(-1)!.params.rotation, { x: down.yaw, y: down.pitch });
});

test("11f: the guard's own held look carries the ground flag the server has, not the client's of a landing tick not yet sent", () => {
  const f = fallingBot();
  const keys: string[] = registry.entitiesByName.enderman.metadataKeys;
  const metadata: unknown[] = [];
  metadata[keys.indexOf("creepy")] = false;
  (f.bot.entities as Record<number, unknown>)[7] = { id: 7, name: "enderman", position: new Vec3(20.35, 60, 37.75), metadata, isValid: true };
  const down = vectorToPacket(new Vec3(0, -1, 0), 0);
  // The tick of the use: in the air at 61.7, the use as aimed (the guard holds that look on the next tick).
  f.bot._client.write("position", { x: 20.1, y: 61.7, z: 37.5, onGround: false, flags: { onGround: false } });
  useAsAimed(f.bot, () => f.bot._client.write("use_item", { hand: 0, sequence: 1, rotation: { x: down.yaw, y: down.pitch } }));
  // The landing tick: the physics has the bot on the ground, its position not yet sent; the guard's tick turns the look.
  (f.bot.entity as { onGround: boolean }).onGround = true;
  f.tick();
  const look = f.sent.at(-1)!;
  assert.equal(look.name, "look");
  assert.equal(look.params.onGround, false, "g3few-s2's 32-block drops died of a look saying 'on the ground' 1.7 over the water just poured");
  assert.equal((look.params.flags as { onGround: boolean }).onGround, false);
});

test("11f: where the water went: the new source nearest the aimed cell that still holds water; none when none came or it is gone", () => {
  const aimed = new Vec3(20, 60, 37);
  const spills = [new Vec3(23, 61, 40), new Vec3(19, 60, 36)];
  assert.deepEqual(spillOf(spills, aimed, () => true), new Vec3(19, 60, 36));
  assert.deepEqual(spillOf(spills, aimed, (p) => !p.equals(new Vec3(19, 60, 36))), new Vec3(23, 61, 40), "the nearest gone: the other");
  assert.equal(spillOf([], aimed, () => true), null);
  assert.equal(spillOf(spills, aimed, () => false), null);
});

test("11f: a bucket takes a source or a waterlogged block, not flowing water; the source named from the flowing rim 7 off (g3few-s2's spill)", () => {
  const w = world();
  for (let x = 8; x <= 30; x++) for (let z = 24; z <= 46; z++) w.setBlockStateId(new Vec3(x, 59, z), state("end_stone"));
  // The source at (19, 60, 36) and its spread on the level, as the model found it (level 7 at (19, 60, 29)).
  for (let x = 12; x <= 26; x++) {
    for (let z = 29; z <= 43; z++) {
      const d = Math.abs(x - 19) + Math.abs(z - 36);
      if (d <= 7) w.setBlockStateId(new Vec3(x, 60, z), state("water", { level: d }));
    }
  }
  const at = (p: Vec3): Block | null => w.getBlock(p);
  assert.equal(waterSource(at(new Vec3(19, 60, 36))), true);
  assert.equal(waterSource(at(new Vec3(19, 60, 29))), false);
  assert.equal(waterSource(BlockFor.fromStateId(state("oak_slab", { type: "bottom", waterlogged: true }), 0)), true);
  assert.equal(waterSource(at(new Vec3(19, 61, 36))), false, "air");
  assert.deepEqual(sourceNear(at, new Vec3(19, 60, 29), "water"), new Vec3(19, 60, 36));
  assert.deepEqual(sourceNear(at, new Vec3(22, 60, 40), "water"), new Vec3(19, 60, 36));
  w.setBlockStateId(new Vec3(19, 60, 36), state("water", { level: 1 }));
  assert.equal(sourceNear(at, new Vec3(19, 60, 29), "water"), null, "the source gone: none");
});

/** A bot in a little End: end stone at y 59, the bot at (0.5, 60, 0.5), still water at `water`. */
function endBot(water: Vec3, dimension = "the_end"): Bot {
  const w = world();
  for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) w.setBlockStateId(new Vec3(x, 59, z), state("end_stone"));
  w.setBlockStateId(water, state("water", { level: 0 }));
  return {
    registry,
    world: w,
    game: { dimension },
    entity: { position: new Vec3(0.5, 60, 0.5), onGround: true },
    blockAt: (p: Vec3) => w.getBlock(p),
    findBlocks: (o: { matching: number }) => (o.matching === registry.blocksByName.water.id ? [water] : [])
  } as unknown as Bot;
}

test("11f: in the End the bucket fill takes only the water the clutch left lying (the End has none of its own), and only while it is kept", () => {
  const water = new Vec3(3, 60, 1);
  const bot = endBot(water);
  assert.equal(waterInSight(bot, 1_000_000), null, "water not the clutch's: left alone");
  noteClutchWaterLeft(bot, water, 1_000_000);
  assert.deepEqual(clutchWaterLeft(bot, 1_000_000), [water]);
  assert.deepEqual(waterInSight(bot, 1_000_000)?.at, { x: 3, y: 60, z: 1 });
  assert.equal(waterInSight(bot, 1_000_000 + SPILL_KEEP_MS), null, "after the keep");
  // The overworld as before: any still water in sight.
  assert.deepEqual(waterInSight(endBot(water, "overworld"), 1_000_000)?.at, { x: 3, y: 60, z: 1 });
  // And judged in the End now (10t's rule otherwise).
  const call = judgeBucketFill({
    dimension: "the_end",
    buckets: { empty: 1, water: 0, lava: 0 },
    wouldDrop: false,
    busy: false,
    calls: [],
    ownBucket: false,
    free: true,
    fighting: false,
    now: 1,
    cutQuietUntil: 0,
    unsafe: () => null,
    water: () => ({ at: water, distance: 3.2 })
  });
  assert.ok(call);
});
