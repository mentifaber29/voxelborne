// 10n: the motion of 1.21.11's spawn and velocity packets, encoded and decoded by node-minecraft-protocol as the server
// sends them, through mineflayer's own entities plugin, with and without the fix (motionFix.ts).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { describe, test } from "node:test";
import { motionInBlocksPerTick, motionKnobs, ownPushes, readMotionAsSent, type MotionBot } from "./motionFix";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const mc = require("minecraft-protocol") as {
  createSerializer(o: { state: string; isServer: boolean; version: string }): { createPacketBuffer(p: { name: string; params: unknown }): Buffer };
  createDeserializer(o: { state: string; isServer: boolean; version: string }): { parsePacketBuffer(b: Buffer): { data: { name: string; params: Record<string, unknown> } } };
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const registryFor = require("prismarine-registry") as (version: string) => { supportFeature(f: string): boolean; entitiesByName: Record<string, { id: number }> };
// The plugin mineflayer's bot loads (the copy it resolves).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const entitiesPlugin = require(require.resolve("mineflayer/lib/plugins/entities", { paths: [require.resolve("mineflayer")] })) as (bot: unknown) => void;

interface V {
  x: number;
  y: number;
  z: number;
}

interface TestBot extends EventEmitter {
  _client: EventEmitter & { username: string };
  registry: ReturnType<typeof registryFor>;
  version: string;
  supportFeature(f: string): boolean;
  entities: Record<number, { id: number; name?: string; velocity: V & { set(x: number, y: number, z: number): unknown } }>;
  entity: { id: number; velocity: V & { set(x: number, y: number, z: number): unknown } };
}

const OWN_ID = 7;

/** A bot as far as mineflayer's entities plugin goes, logged in as entity OWN_ID; the fix installed when `fix`. */
function botOf(version: string, fix: boolean): { bot: TestBot; send: (name: string, params: Record<string, unknown>) => Record<string, unknown> } {
  const bot = new EventEmitter() as TestBot;
  bot.registry = registryFor(version);
  bot.version = version;
  bot.supportFeature = (f) => bot.registry.supportFeature(f);
  bot._client = Object.assign(new EventEmitter(), { username: "MotionTest" });
  entitiesPlugin(bot);
  if (fix) readMotionAsSent(bot as unknown as MotionBot);
  bot._client.emit("login", { entityId: OWN_ID });
  const ser = mc.createSerializer({ state: "play", isServer: true, version });
  const des = mc.createDeserializer({ state: "play", isServer: false, version });
  // The packet as the server writes it and the client's protocol reads it, handed to the client's listeners.
  const send = (name: string, params: Record<string, unknown>): Record<string, unknown> => {
    const packet = des.parsePacketBuffer(ser.createPacketBuffer({ name, params })).data;
    assert.equal(packet.name, name);
    bot._client.emit(name, packet.params);
    return packet.params;
  };
  return { bot, send };
}

function spawnArrow(bot: TestBot, send: (name: string, params: Record<string, unknown>) => Record<string, unknown>, id: number, velocity: V): V {
  const params = send("spawn_entity", { entityId: id, objectUUID: "00000000-0000-0000-0000-00000000002a", type: bot.registry.entitiesByName.arrow.id, x: 1, y: 2, z: 3, velocity, pitch: 0, yaw: 0, headPitch: 0, objectData: 0 });
  return params.velocity as V;
}

function near(a: V, b: V, eps = 1e-9): boolean {
  return Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps && Math.abs(a.z - b.z) <= eps;
}

const fmt = (v: V): string => `(${v.x}, ${v.y}, ${v.z})`;

describe("10n: entity motion as 1.21.11 sends it", () => {
  test("1.21.9+ sends motion in blocks a tick (the gate); 1.21.8 does not", () => {
    assert.equal(motionInBlocksPerTick(registryFor("1.21.11")), true);
    assert.equal(motionInBlocksPerTick(registryFor("1.21.9")), true);
    assert.equal(motionInBlocksPerTick(registryFor("1.21.8")), false);
    assert.equal(motionInBlocksPerTick({ supportFeature: () => { throw new Error("unknown feature"); } }), false);
  });

  test("without the fix mineflayer reads it 8000 times too short (the bug; if this fails, mineflayer has fixed it)", () => {
    const { bot, send } = botOf("1.21.11", false);
    const sent = spawnArrow(bot, send, 42, { x: 1.5, y: 0.5, z: 0.2 });
    const read = bot.entities[42].velocity;
    assert.ok(near(read, { x: sent.x / 8000, y: sent.y / 8000, z: sent.z / 8000 }, 1e-12), `read ${fmt(read)} for ${fmt(sent)}`);
    const blow = send("entity_velocity", { entityId: OWN_ID, velocity: { x: -0.4, y: 0.3608, z: 0 } }).velocity as V;
    assert.ok(Math.abs(bot.entity.velocity.x - blow.x / 8000) < 1e-12, `own knockback read ${fmt(bot.entity.velocity)} for ${fmt(blow)}`);
  });

  test("a spawn's motion is read as sent, already when entitySpawn is heard (a listener of before the fix too)", () => {
    const { bot, send } = botOf("1.21.11", false);
    const heard: V[] = [];
    bot.on("entitySpawn", (e: { velocity: V }) => heard.push({ x: e.velocity.x, y: e.velocity.y, z: e.velocity.z }));
    readMotionAsSent(bot as unknown as MotionBot);
    const sent = spawnArrow(bot, send, 42, { x: 1.5, y: 0.5, z: 0.2 });
    assert.ok(Math.abs(sent.x - 1.5) < 1e-3, "the packet's own value (lpVec3's 15 bits)");
    assert.ok(near(bot.entities[42].velocity, sent), `read ${fmt(bot.entities[42].velocity)} for ${fmt(sent)}`);
    assert.equal(heard.length, 1);
    assert.ok(near(heard[0], sent), `heard at the spawn ${fmt(heard[0])} for ${fmt(sent)}`);
  });

  test("a velocity packet for another entity is read as sent, a fast one (lpVec3's long form) too", () => {
    const { bot, send } = botOf("1.21.11", true);
    spawnArrow(bot, send, 42, { x: 0, y: 0, z: 0 });
    assert.ok(near(bot.entities[42].velocity, { x: 0, y: 0, z: 0 }), "no motion: the one-byte zero");
    for (const v of [{ x: 0.2755, y: 0, z: 0 }, { x: 1.0035, y: -1.3206, z: 0.1338 }, { x: 5.5, y: -3.25, z: 0.75 }]) {
      const sent = send("entity_velocity", { entityId: 42, velocity: v }).velocity as V;
      assert.ok(near(sent, v, v.x > 4 ? 1e-3 : 1e-4), `decoded ${fmt(sent)} for ${fmt(v)}`);
      assert.ok(near(bot.entities[42].velocity, sent), `read ${fmt(bot.entities[42].velocity)} for ${fmt(sent)}`);
    }
  });

  test("the position sync's motion and the velocity packet after it agree", () => {
    const { bot, send } = botOf("1.21.11", true);
    spawnArrow(bot, send, 42, { x: 1.5, y: 0.5, z: 0.2 });
    send("sync_entity_position", { entityId: 42, x: 28.81, y: 2.15, z: 6.64, dx: 1.2269, dy: -0.5015, dz: 0.1636, yaw: 0, pitch: 0, onGround: false });
    const sent = send("entity_velocity", { entityId: 42, velocity: { x: 1.2269, y: -0.5015, z: 0.1636 } }).velocity as V;
    assert.ok(near(bot.entities[42].velocity, sent) && near(sent, { x: 1.2269, y: -0.5015, z: 0.1636 }, 1e-4), `read ${fmt(bot.entities[42].velocity)}`);
  });

  test("the bot's own knockback is read as sent (a player's client takes it so); the knob leaves it as mineflayer reads it", () => {
    const { bot, send } = botOf("1.21.11", true);
    const blow = send("entity_velocity", { entityId: OWN_ID, velocity: { x: -0.4, y: 0.3608, z: 0 } }).velocity as V;
    assert.ok(near(bot.entity.velocity, blow), `read ${fmt(bot.entity.velocity)} for ${fmt(blow)}`);
    motionKnobs.ownKnockback = false;
    try {
      const again = send("entity_velocity", { entityId: OWN_ID, velocity: { x: 0, y: 0.42, z: 0.4 } }).velocity as V;
      assert.ok(Math.abs(bot.entity.velocity.z - again.z / 8000) < 1e-12, `knob off: read ${fmt(bot.entity.velocity)}`);
    } finally {
      motionKnobs.ownKnockback = true;
    }
  });

  test("1.21.8 (vec3i16 in 1/8000 of a block): left to mineflayer, whose reading is right there", () => {
    const { bot, send } = botOf("1.21.8", false);
    assert.equal(readMotionAsSent(bot as unknown as MotionBot), false);
    send("spawn_entity", { entityId: 42, objectUUID: "00000000-0000-0000-0000-00000000002a", type: bot.registry.entitiesByName.arrow.id, x: 1, y: 2, z: 3, pitch: 0, yaw: 0, headPitch: 0, objectData: 0, velocity: { x: 12000, y: 4000, z: 1600 } });
    assert.ok(near(bot.entities[42].velocity, { x: 1.5, y: 0.5, z: 0.2 }, 1e-12), `read ${fmt(bot.entities[42].velocity)}`);
    send("entity_velocity", { entityId: OWN_ID, velocity: { x: -3200, y: 2886, z: 0 } });
    assert.ok(near(bot.entity.velocity, { x: -0.4, y: 0.36075, z: 0 }, 1e-12), `own read ${fmt(bot.entity.velocity)}`);
  });

  test("installed once per bot", () => {
    const { bot, send } = botOf("1.21.11", true);
    assert.equal(readMotionAsSent(bot as unknown as MotionBot), true);
    assert.equal(bot._client.listenerCount("entity_velocity"), 2, "mineflayer's and the fix's");
    const sent = send("entity_velocity", { entityId: OWN_ID, velocity: { x: 0.1, y: 0.2, z: 0.3 } }).velocity as V;
    assert.ok(near(bot.entity.velocity, sent));
  });

  test("the bot's own pushes are kept (a blow's, 0.05 across or more), not another entity's, not with the knob off", () => {
    const { bot, send } = botOf("1.21.11", true);
    const t0 = Date.now();
    send("entity_velocity", { entityId: OWN_ID, velocity: { x: -0.4, y: 0.3608, z: 0 } });
    send("entity_velocity", { entityId: OWN_ID, velocity: { x: 0, y: -0.0784, z: 0 } });
    spawnArrow(bot, send, 42, { x: 1.5, y: 0.5, z: 0.2 });
    send("entity_velocity", { entityId: 42, velocity: { x: 1, y: 0, z: 0 } });
    const kept = ownPushes(bot, t0);
    assert.equal(kept.length, 1, JSON.stringify(kept));
    assert.ok(Math.abs(kept[0].x + 0.4) < 1e-3 && kept[0].z === 0);
    motionKnobs.ownKnockback = false;
    try {
      send("entity_velocity", { entityId: OWN_ID, velocity: { x: 0, y: 0.4, z: 0.4 } });
      assert.equal(ownPushes(bot, t0).length, 1, "the knob off: not set, not kept");
    } finally {
      motionKnobs.ownKnockback = true;
    }
  });
});
