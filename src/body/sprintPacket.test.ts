// Round 16c (docs/phases/16c.md): the sprint told to the server by the version's own action ids, on mineflayer's own physics
// plugin (its setControlState and its write) and the client's own compiled serializer: the bytes that reach the server.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { SPRINT_FOOD, STRING_MAPPER_FEATURE, installSprintPacket, sprintByName, sprintFoodAllows, sprintOn, sprintPacketKnobs } from "./sprintPacket";

/* eslint-disable @typescript-eslint/no-require-imports */
const mineflayerDir = require.resolve("mineflayer");
const injectPhysics = require(require.resolve("mineflayer/lib/plugins/physics", { paths: [mineflayerDir] })) as (bot: unknown, options: { physicsEnabled: boolean }) => void;
const registryFor = require(require.resolve("prismarine-registry", { paths: [mineflayerDir] })) as (version: string) => { protocol: unknown; supportFeature: (f: string) => boolean };
const { createSerializer } = require(require.resolve("minecraft-protocol/src/transforms/serializer", { paths: [mineflayerDir] })) as {
  createSerializer: (o: { state: string; isServer: boolean; version: string }) => { createPacketBuffer: (p: { name: string; params: unknown }) => Buffer };
};
/* eslint-enable @typescript-eslint/no-require-imports */

afterEach(() => {
  sprintPacketKnobs.on = true;
  sprintPacketKnobs.food = true;
});

type Sent = { name: string; params: Record<string, unknown> };

/** A bot with mineflayer's own physics plugin on it (its timer never started), its writes kept. */
function fakeBot(version: string): { bot: Bot; sent: Sent[]; wire: (s: Sent) => number } {
  const registry = registryFor(version);
  const client = new EventEmitter() as EventEmitter & { write: (name: string, params: Record<string, unknown>) => void; state: string };
  const sent: Sent[] = [];
  client.write = (name, params) => {
    sent.push({ name, params: { ...params } });
  };
  client.state = "play";
  const bot = new EventEmitter() as unknown as Bot & Record<string, unknown>;
  Object.assign(bot, { registry, supportFeature: registry.supportFeature, _client: client, entity: { id: 4242 }, food: 20, game: { gameMode: "survival" } });
  injectPhysics(bot, { physicsEnabled: false });
  const serializer = createSerializer({ state: "play", isServer: false, version });
  /** The action's id as the serializer puts it on the wire (entity_action: packet id, entity id, action id, jump boost). */
  const wire = (s: Sent): number => {
    const buf = serializer.createPacketBuffer({ name: s.name, params: s.params });
    let i = 1;
    while (buf[i] & 0x80) i++; // the entity id's varint
    return buf[i + 1];
  };
  return { bot, sent, wire };
}

const actions = (sent: Sent[]): Sent[] => sent.filter((s) => s.name === "entity_action");

test("16c: which versions name their entity_action's actions with the sprint's names", () => {
  assert.equal(sprintByName(registryFor("1.21.11").protocol), true);
  assert.equal(sprintByName(registryFor("1.20.4").protocol), true);
  assert.equal(sprintByName(undefined), false);
  assert.equal(sprintByName({ play: { toServer: { types: { packet_entity_action: ["container", [{ name: "actionId", type: "varint" }]] } } } }), false);
});

test("16c: the food rule: no sprint at 6 or less, in creative any, the rule off any", () => {
  assert.equal(SPRINT_FOOD, 6);
  assert.equal(sprintFoodAllows(6, false, true), false);
  assert.equal(sprintFoodAllows(7, false, true), true);
  assert.equal(sprintFoodAllows(0, true, true), true);
  assert.equal(sprintFoodAllows(3, false, false), true);
});

test("16c: on 1.21.11 the line's sprint goes out as 3 and 4 (a riding jump); the fix's as 1 and 2 (start_sprinting, stop_sprinting)", () => {
  for (const on of [false, true]) {
    sprintPacketKnobs.on = on;
    const { bot, sent, wire } = fakeBot("1.21.11");
    const feature = (bot as unknown as { supportFeature: unknown }).supportFeature;
    installSprintPacket(bot);
    bot.setControlState("sprint", true);
    bot.setControlState("sprint", true); // no change, no packet (mineflayer's own rule)
    bot.setControlState("sprint", false);
    const a = actions(sent);
    assert.equal(a.length, 2, `two packets with the knob ${on ? "on" : "off"}`);
    assert.deepEqual(a.map(wire), on ? [1, 2] : [3, 4]);
    assert.deepEqual(a.map((s) => s.params.actionId), on ? ["start_sprinting", "stop_sprinting"] : [3, 4]);
    assert.equal(a[0].params.entityId, 4242);
    assert.equal((bot as unknown as { supportFeature: unknown }).supportFeature, feature, "the feature given back after the write");
    assert.equal((bot as unknown as { supportFeature: (f: string) => boolean }).supportFeature(STRING_MAPPER_FEATURE), false, "not answered outside the write");
  }
});

test("16c: on 1.20.4 the names give that version's own 3 and 4", () => {
  const { bot, sent, wire } = fakeBot("1.20.4");
  installSprintPacket(bot);
  bot.setControlState("sprint", true);
  bot.setControlState("sprint", false);
  assert.deepEqual(actions(sent).map(wire), [3, 4]);
});

test("16c: food 6: no sprint begins (the physics and the server), it begins once the bar is over 6 with the key held, and stops at 6", () => {
  const { bot, sent, wire } = fakeBot("1.21.11");
  installSprintPacket(bot);
  const b = bot as unknown as { food: number; getControlState: (c: string) => boolean };
  b.food = 6;
  bot.setControlState("sprint", true);
  assert.equal(b.getControlState("sprint"), false, "the physics has no sprint");
  assert.equal(sprintOn(bot), false);
  assert.equal(actions(sent).length, 0, "the server told nothing");
  b.food = 7;
  bot.emit("physicsTick");
  assert.equal(sprintOn(bot), true, "begun with the key held");
  b.food = 6;
  bot.emit("physicsTick");
  assert.equal(sprintOn(bot), false, "stopped at 6");
  assert.deepEqual(actions(sent).map(wire), [1, 2]);
  // The key let go meanwhile: nothing begins when the bar rises.
  bot.setControlState("sprint", false);
  b.food = 20;
  bot.emit("physicsTick");
  assert.equal(sprintOn(bot), false);
  assert.equal(actions(sent).length, 2);
});

test("16c: the knob off is the line: a sprint at any food, by mineflayer's numbers", () => {
  sprintPacketKnobs.on = false;
  const { bot, sent } = fakeBot("1.21.11");
  installSprintPacket(bot);
  (bot as unknown as { food: number }).food = 3;
  bot.setControlState("sprint", true);
  bot.emit("physicsTick");
  assert.equal(bot.getControlState("sprint"), true);
  assert.equal(sprintOn(bot), true);
  assert.deepEqual(actions(sent).map((s) => s.params.actionId), [3]);
});

test("16c: the food rule alone off (`food` false): the names, at any food", () => {
  sprintPacketKnobs.food = false;
  const { bot, sent, wire } = fakeBot("1.21.11");
  installSprintPacket(bot);
  (bot as unknown as { food: number }).food = 3;
  bot.setControlState("sprint", true);
  assert.equal(sprintOn(bot), true);
  assert.deepEqual(actions(sent).map(wire), [1]);
});

test("16c: installed once; other keys pass through untouched", () => {
  const { bot, sent } = fakeBot("1.21.11");
  installSprintPacket(bot);
  const set = bot.setControlState;
  installSprintPacket(bot);
  assert.equal(bot.setControlState, set);
  bot.setControlState("forward", true);
  assert.equal(bot.getControlState("forward"), true);
  assert.equal(actions(sent).length, 0);
});
