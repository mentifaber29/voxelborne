// 5s: a mob the game does not file as hostile that attacks the bot counts as hostile for a while
// (5s's third r1 run: slain by a polar bear with the reflexes never acting).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { describeEntity } from "./observe";
import { trackAttackers } from "./threats";

function fakeBot(): Bot & EventEmitter {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  (bot as unknown as { entity: object }).entity = { id: 1, position: new Vec3(0, 64, 0) };
  (bot as unknown as { entities: object }).entities = {};
  (bot as unknown as { inventory: object }).inventory = { slots: [] };
  return bot;
}

test("an animal that attacks the bot is hostile for 30 s; one that does not stays an animal; a player never so (7o: an iron golem now too)", () => {
  const bot = fakeBot();
  trackAttackers(bot);
  const bear = { id: 7, name: "polar_bear", type: "animal", position: new Vec3(2, 64, 0) };
  const cow = { id: 8, name: "cow", type: "animal", position: new Vec3(3, 64, 0) };
  const golem = { id: 9, name: "iron_golem", type: "mob", position: new Vec3(4, 64, 0) };
  const player = { id: 10, name: "player", username: "Someone", type: "player", position: new Vec3(5, 64, 0) };
  assert.equal(describeEntity(bot, bear as never).kind, "animal");
  bot.emit("entityHurt", bot.entity, bear);
  assert.equal(describeEntity(bot, bear as never).kind, "hostile", "the bear after its hit");
  assert.equal(describeEntity(bot, cow as never).kind, "animal", "the cow that did nothing");
  // 7o: an iron golem that hit the bot is hostile too, and the reflexes run from it, never fight it (reflexes.ts ALWAYS_FLEE).
  assert.notEqual(describeEntity(bot, golem as never).kind, "hostile", "an iron golem that did nothing");
  bot.emit("entityHurt", bot.entity, golem);
  assert.equal(describeEntity(bot, golem as never).kind, "hostile", "an iron golem after its hit (7o)");
  bot.emit("entityHurt", bot.entity, player);
  assert.equal(describeEntity(bot, player as never).kind, "player");
});
