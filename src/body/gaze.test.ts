// The gaze guard (phase 4l, part B) on a bot made up in memory: the game's cone, the packets it
// rewrites, the looks it holds off an enderman that walks into them, and the faces' other points.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { ENDERMAN_EYE_HEIGHT, freePointOnFace, gazeMeetsEnderman, gazeReport, guardGaze, guardHalfAngle, lookVector, offTheEyes, packetToVector, stareCones, stareHalfAngle, vectorToPacket, yawPitchOf } from "./gaze";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const registry = require("minecraft-data")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */

const DEG = Math.PI / 180;
const KEYS: string[] = registry.entitiesByName.enderman.metadataKeys;

type SyncWorld = Bot["world"] & { setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void };

function world(): SyncWorld {
  const w = new WorldFor(null).sync as SyncWorld;
  for (let cx = -2; cx < 2; cx++) for (let cz = -2; cz < 2; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  return w;
}

interface FakeBot {
  bot: Bot;
  sent: Array<{ name: string; params: Record<string, unknown> }>;
  addEnderman: (id: number, feet: Vec3, flags?: { creepy?: boolean; staredAt?: boolean }) => { position: Vec3; metadata: unknown[] };
  tick: () => void;
  w: SyncWorld;
}

/** A bot standing at (0.5, 64, 0.5) with nothing but what the guard reads, and its packets recorded. */
function fakeBot(): FakeBot {
  const w = world();
  const sent: Array<{ name: string; params: Record<string, unknown> }> = [];
  const emitter = new EventEmitter();
  const entity = { position: new Vec3(0.5, 64, 0.5), yaw: 0, pitch: 0, onGround: true, eyeHeight: 1.62 };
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
    look: async (yaw: number, pitch: number) => {
      entity.yaw = yaw;
      entity.pitch = pitch;
    },
    lookAt: async (point: Vec3) => {
      const d = point.minus(entity.position.offset(0, 1.62, 0));
      const r = yawPitchOf(d);
      entity.yaw = r.yaw;
      entity.pitch = r.pitch;
    }
  }) as unknown as Bot;
  guardGaze(bot);
  const addEnderman = (id: number, feet: Vec3, flags: { creepy?: boolean; staredAt?: boolean } = {}) => {
    const metadata: unknown[] = [];
    metadata[KEYS.indexOf("creepy")] = flags.creepy ?? false;
    metadata[KEYS.indexOf("stared_at")] = flags.staredAt ?? false;
    const e = { id, name: "enderman", position: feet, metadata, isValid: true };
    (bot.entities as Record<number, unknown>)[id] = e;
    return e;
  };
  return { bot, sent, addEnderman, tick: () => emitter.emit("physicsTick"), w };
}

const eye = new Vec3(0.5, 65.62, 0.5);
/** The packet rotation of a look from the bot's eyes at a point. */
const lookAtPacket = (p: Vec3): { yaw: number; pitch: number } => vectorToPacket(p.minus(eye), 0);
const angleTo = (r: { yaw: number; pitch: number }, p: Vec3): number => Math.acos(packetToVector(r).dot(p.minus(eye).normalize())) / DEG;

test("the game's cone: 1 - 0.025/d, about √(0.05/d) rad, as measured on the server", () => {
  assert.ok(Math.abs(stareHalfAngle(4.14) / DEG - 6.3) < 0.05);
  assert.ok(Math.abs(stareHalfAngle(16.04) / DEG - 3.2) < 0.05);
  assert.ok(Math.abs(stareHalfAngle(32.02) / DEG - 2.26) < 0.05);
  assert.ok(Math.abs(stareHalfAngle(60.01) / DEG - 1.65) < 0.05);
  for (const d of [2, 4, 16, 32, 60]) assert.ok(guardHalfAngle(d) > stareHalfAngle(d) * 1.5, `the guard's cone is wider at ${d}`);
});

test("a packet's rotation and a direction convert both ways, the yaw kept near the one asked", () => {
  for (const [yaw, pitch] of [[0, 0], [90, -30], [-170, 45], [725, 10]]) {
    const v = packetToVector({ yaw, pitch });
    const back = vectorToPacket(v, yaw);
    assert.ok(Math.abs(back.yaw - yaw) < 1e-6 && Math.abs(back.pitch - pitch) < 1e-6, `${yaw},${pitch} -> ${back.yaw},${back.pitch}`);
  }
  // mineflayer's yaw 0 looks north (-z), the packet's yaw 0 south (+z).
  assert.ok(lookVector(0, 0).distanceTo(new Vec3(0, 0, -1)) < 1e-9);
  assert.ok(packetToVector({ yaw: 0, pitch: 0 }).distanceTo(new Vec3(0, 0, 1)) < 1e-9);
});

test("a look straight at an enderman's eyes is sent just off them, outside the guard's cone, and one beside them as asked", () => {
  const f = fakeBot();
  const e = f.addEnderman(1, new Vec3(20.5, 64, 0.5));
  const eyes = e.position.offset(0, ENDERMAN_EYE_HEIGHT, 0);
  f.bot._client.write("look", { ...lookAtPacket(eyes), flags: { onGround: true } });
  const turned = f.sent.at(-1)!.params as { yaw: number; pitch: number };
  const off = angleTo(turned, eyes);
  const cone = guardHalfAngle(eyes.distanceTo(eye)) / DEG;
  assert.ok(off > cone && off < cone + 1, `${off.toFixed(2)}° off the eyes, the guard's cone ${cone.toFixed(2)}°`);
  // Straight at the eyes it goes down off them, onto the body.
  assert.ok(packetToVector(turned).y < eyes.minus(eye).normalize().y);
  // 10° aside it is sent as asked.
  const aside = { yaw: lookAtPacket(eyes).yaw + 10, pitch: lookAtPacket(eyes).pitch };
  f.bot._client.write("position_look", { x: 0.5, y: 64, z: 0.5, ...aside, flags: { onGround: true } });
  // From the turned look the old yaw with the new pitch would be at the eyes: the yaw goes first,
  // then (the next tick) the look as asked.
  assert.equal(f.sent.at(-1)!.params.yaw, aside.yaw);
  f.tick();
  assert.deepEqual({ yaw: f.sent.at(-1)!.params.yaw, pitch: f.sent.at(-1)!.params.pitch }, aside);
  assert.equal(gazeReport(f.bot).turned.unknown, 1);
});

test("not turned: an angry enderman, one behind a block, one beyond 66, and any while the bot wears a carved pumpkin", () => {
  const f = fakeBot();
  // 28a2 (angryByFlag): angry at the bot, its target a player (creepy) that is the bot (stared_at, no other player near).
  const angry = f.addEnderman(1, new Vec3(10.5, 64, 0.5), { creepy: true, staredAt: true });
  const at = (p: Vec3): Record<string, unknown> => ({ ...lookAtPacket(p.offset(0, ENDERMAN_EYE_HEIGHT, 0)), flags: { onGround: true } });
  f.bot._client.write("look", at(angry.position));
  assert.deepEqual(f.sent.at(-1)!.params, at(angry.position));
  const behind = f.addEnderman(2, new Vec3(0.5, 64, 12.5));
  f.w.setBlockStateId(new Vec3(0, 66, 6), BlockFor.fromProperties("glass", {}, 0).stateId);
  f.bot._client.write("look", at(behind.position));
  assert.deepEqual(f.sent.at(-1)!.params, at(behind.position));
  const far = f.addEnderman(3, new Vec3(-70.5, 64, 0.5));
  f.bot._client.write("look", at(far.position));
  assert.deepEqual(f.sent.at(-1)!.params, at(far.position));
  const near = f.addEnderman(4, new Vec3(-10.5, 64, 0.5));
  (f.bot.inventory.slots as unknown[])[5] = { name: "carved_pumpkin" };
  f.bot._client.write("look", at(near.position));
  assert.deepEqual(f.sent.at(-1)!.params, at(near.position));
  (f.bot.inventory.slots as unknown[])[5] = undefined;
  f.bot._client.write("look", at(near.position));
  assert.notDeepEqual(f.sent.at(-1)!.params, at(near.position));
});

test("a use's rotation is turned as a look's is (the server turns the player to it)", () => {
  const f = fakeBot();
  const e = f.addEnderman(1, new Vec3(0.5, 64, -15.5));
  const r = lookAtPacket(e.position.offset(0, ENDERMAN_EYE_HEIGHT, 0));
  f.bot._client.write("use_item", { hand: 0, sequence: 1, rotation: { x: r.yaw, y: r.pitch } });
  const rot = f.sent.at(-1)!.params.rotation as { x: number; y: number };
  assert.ok(angleTo({ yaw: rot.x, pitch: rot.y }, e.position.offset(0, ENDERMAN_EYE_HEIGHT, 0)) > stareHalfAngle(16) / DEG);
});

test("an enderman walking into the look the server has: the next tick turns it off, and gives it back when it has gone", () => {
  const f = fakeBot();
  const target = new Vec3(30.5, 66.17, 0.5);
  const asked = lookAtPacket(target);
  f.bot._client.write("look", { ...asked, flags: { onGround: true } });
  assert.equal(f.sent.length, 1);
  // It steps onto the line, its eyes at the eyes' height.
  const e = f.addEnderman(1, new Vec3(15.5, 65.62 - ENDERMAN_EYE_HEIGHT, 0.5));
  f.tick();
  assert.equal(f.sent.length, 2);
  const held = f.sent[1].params as { yaw: number; pitch: number };
  assert.ok(angleTo(held, e.position.offset(0, ENDERMAN_EYE_HEIGHT, 0)) > stareHalfAngle(15) / DEG);
  f.tick();
  assert.equal(f.sent.length, 2, "nothing more while it stands there");
  e.position = new Vec3(15.5, 63, 9.5);
  f.tick();
  assert.equal(f.sent.length, 3);
  assert.deepEqual({ yaw: f.sent[2].params.yaw, pitch: f.sent[2].params.pitch }, asked);
  assert.equal(gazeReport(f.bot).turned["unknown [held]"], 1);
});

test("offTheEyes: the nearest free look, past two cones side by side, and none at all without a cone", () => {
  const f = fakeBot();
  f.addEnderman(1, new Vec3(10.5, 63.07, 0.5));
  f.addEnderman(2, new Vec3(10.5, 63.07, 1.3));
  const cones = stareCones(f.bot, eye);
  assert.equal(cones.length, 2);
  const dir = new Vec3(10, 0, 0.4).normalize();
  const free = offTheEyes(dir, cones, () => true);
  for (const c of cones) assert.ok(free.dot(c.axis) <= Math.cos(c.half) + 1e-9);
  assert.ok(Math.acos(free.dot(dir)) / DEG < 30, "near the asked one");
  assert.ok(offTheEyes(dir, [], () => true).distanceTo(dir) < 1e-12);
});

test("a dig's look at a face whose middle is in an enderman's cone takes another point of that face", () => {
  const f = fakeBot();
  // A block three out east, its top at the eyes' height less 0.62; an enderman 20 out, its eyes seen
  // just over the block's far edge, 8° below level.
  f.w.setBlockStateId(new Vec3(3, 64, 0), BlockFor.fromProperties("stone", {}, 0).stateId);
  const toEyes = new Vec3(Math.cos(8 * DEG), -Math.sin(8 * DEG), 0);
  const eyes = eye.plus(toEyes.scaled(20));
  f.addEnderman(1, eyes.offset(0, -ENDERMAN_EYE_HEIGHT, 0));
  const middle = new Vec3(3.5, 65, 0.5);
  assert.ok(Math.acos(middle.minus(eye).normalize().dot(toEyes)) < guardHalfAngle(20), "the middle of the top is in its cone");
  const free = freePointOnFace(f.bot, middle, eye);
  assert.ok(free, "another point");
  assert.equal(free.y, 65, "on the same face");
  assert.ok(free.x >= 3 && free.x <= 4 && free.z >= 0 && free.z <= 1);
  assert.ok(Math.acos(free.minus(eye).normalize().dot(toEyes)) > guardHalfAngle(20));
  // And gazeMeetsEnderman sees the eyes on a bow's line over the block.
  const r = yawPitchOf(toEyes);
  assert.equal(gazeMeetsEnderman(f.bot, r.yaw, r.pitch)?.id, 1);
});

test("one the bot fights is left alone: a lookAt at its eyes on purpose (a fight's stare), or a hit", async () => {
  const f = fakeBot();
  const e = f.addEnderman(1, new Vec3(8.5, 64, 0.5));
  const eyes = e.position.offset(0, ENDERMAN_EYE_HEIGHT, 0);
  const at = { ...lookAtPacket(eyes), flags: { onGround: true } };
  f.bot._client.write("look", at);
  assert.notDeepEqual(f.sent.at(-1)!.params, at, "turned while calm and not fought");
  await f.bot.lookAt(e.position.offset(0, 2.65, 0), true);
  f.bot._client.write("look", at);
  assert.deepEqual(f.sent.at(-1)!.params, at, "let through once the bot stares at it on purpose");
  const other = f.addEnderman(2, new Vec3(-8.5, 64, 0.5));
  const at2 = { ...lookAtPacket(other.position.offset(0, ENDERMAN_EYE_HEIGHT, 0)), flags: { onGround: true } };
  f.bot.attack(other as never);
  f.bot._client.write("look", at2);
  assert.deepEqual(f.sent.at(-1)!.params, at2, "let through once hit");
});

test("a turn of yaw and pitch at once whose old yaw with the new pitch meets an enderman's eyes goes yaw first, the pitch on the next tick", () => {
  const f = fakeBot();
  // North, 30 out, its eyes level with the bot's.
  const e = f.addEnderman(1, new Vec3(0.5, 65.62 - ENDERMAN_EYE_HEIGHT, -29.5));
  const eyes = e.position.offset(0, ENDERMAN_EYE_HEIGHT, 0);
  const north = lookAtPacket(eyes);
  // Looking down along its bearing, then a turn 20° aside and up to level.
  f.bot._client.write("look", { yaw: north.yaw, pitch: 90, flags: { onGround: true } });
  const asked = { yaw: north.yaw + 20, pitch: 0 };
  f.bot._client.write("look", { ...asked, flags: { onGround: true } });
  const first = f.sent.at(-1)!.params as { yaw: number; pitch: number };
  assert.ok(Math.abs(first.yaw - asked.yaw) < 1e-6 && Math.abs(first.pitch - 90) < 1e-6, `the yaw first, still looking down: ${JSON.stringify(first)}`);
  f.tick();
  assert.deepEqual({ yaw: f.sent.at(-1)!.params.yaw, pitch: f.sent.at(-1)!.params.pitch }, asked, "then the pitch");
  // A turn that does not pass its eyes on the way goes at once.
  const away = { yaw: north.yaw + 180, pitch: 10 };
  f.bot._client.write("look", { ...away, flags: { onGround: true } });
  assert.deepEqual({ yaw: f.sent.at(-1)!.params.yaw, pitch: f.sent.at(-1)!.params.pitch }, away);
});
