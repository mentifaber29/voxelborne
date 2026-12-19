// Round pvp1: a real player's hits (playerFoe.ts, threats.ts, observe.ts; docs/phases/pvp1.md).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { describeEntity, nearbyEntities } from "./observe";
import { FOE_RULES, MAX_FOE_MS, STRIKE_BACK_WITHIN_MS, countHit, isPlayerFoe, lastPlayerHit, notePlayerHit, playerFoes, playerHitAnswered, regardPlayer, strikeBackDone, strikeBackWhyNot, watchPlayerHits, type PlayerHit, type StrikeBackRead } from "./playerFoe";
import { isProvoked, lastAttacker, trackAttackers } from "./threats";

type Fake = { id: number; name: string; type: string; username?: string; position: Vec3; metadata: object[] };
const player = (id: number, username: string, x = 2): Fake => ({ id, name: "player", type: "player", username, position: new Vec3(x, 64, 0), metadata: [] });
const zombie = (id: number, x = 3): Fake => ({ id, name: "zombie", type: "hostile", position: new Vec3(x, 64, 0), metadata: [] });
const wolf = (id: number, x = 3): Fake => ({ id, name: "wolf", type: "animal", position: new Vec3(x, 64, 0), metadata: [] });

function fakeBot(entities: Fake[]): Bot & EventEmitter {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  (bot as unknown as { entity: object }).entity = { id: 1, position: new Vec3(0, 64, 0) };
  (bot as unknown as { username: string }).username = "Dieter";
  const all: Record<number, unknown> = {};
  for (const e of entities) all[e.id] = e;
  (bot as unknown as { entities: object }).entities = all;
  (bot as unknown as { inventory: object }).inventory = { slots: [] };
  return bot;
}
const hurt = (bot: Bot & EventEmitter, by: Fake): void => void bot.emit("entityHurt", bot.entity, by);

test("pvp1: the count: a foe from the fourth hit within half a minute, for five minutes from the last hit; hits further apart never", () => {
  const r = { hits: [] as number[], foeUntil: 0 };
  assert.deepEqual(countHit(r, 1_000), { hits: 1, foe: false, became: false, msLeft: 0 });
  assert.deepEqual(countHit(r, 2_000), { hits: 2, foe: false, became: false, msLeft: 0 });
  assert.deepEqual(countHit(r, 3_000), { hits: 3, foe: false, became: false, msLeft: 0 });
  assert.deepEqual(countHit(r, 4_000), { hits: 4, foe: true, became: true, msLeft: FOE_RULES.foeMs });
  // A foe's hit begins the five minutes anew, and is no second beginning.
  assert.deepEqual(countHit(r, 100_000), { hits: 1, foe: true, became: false, msLeft: FOE_RULES.foeMs });
  assert.equal(r.foeUntil, 100_000 + FOE_RULES.foeMs);
  // Over: three hits again are no foe.
  const later = r.foeUntil + 1;
  assert.equal(countHit(r, later).foe, false);
  // One hit every 11 s: never four within 30 s.
  const slow = { hits: [] as number[], foeUntil: 0 };
  for (let i = 0; i < 20; i++) assert.equal(countHit(slow, i * 11_000).foe, false, `hit ${i + 1}`);
});

test("pvp1: off (no watch), a player's hit is nothing: no count, no foe, the player a player; a mob's hit as ever", () => {
  const ada = player(7, "Ada");
  const bot = fakeBot([ada, wolf(8)]);
  trackAttackers(bot);
  for (let i = 0; i < 6; i++) hurt(bot, ada);
  assert.equal(lastPlayerHit(bot), null);
  assert.equal(isPlayerFoe(bot, ada), false);
  assert.deepEqual(playerFoes(bot), []);
  assert.equal(describeEntity(bot, ada as never).kind, "player");
  assert.equal(describeEntity(bot, ada as never).name, "Ada");
  assert.equal(isProvoked(bot, ada as never), false, "a player is never among the provoked");
  assert.match(regardPlayer(bot, "Ada", "foe", null), /^error: /);
  // A wolf that bites is hostile for half a minute, as since 5s.
  hurt(bot, wolf(8));
  assert.equal(describeEntity(bot, bot.entities[8]).kind, "hostile");
});

test("pvp1: on: each hit of a real player told with its count; the fourth makes a foe, hostile to observe; mobs as before", () => {
  const ada = player(7, "Ada");
  const z = zombie(9);
  const w = wolf(8);
  const bot = fakeBot([ada, z, w]);
  trackAttackers(bot);
  const told: PlayerHit[] = [];
  const ended: string[] = [];
  watchPlayerHits(bot, { onHit: (h) => told.push(h), onEnd: (p, why) => ended.push(`${p}: ${why}`) });
  // The kinds of the mobs before any hit of the player, to compare after.
  const before = [describeEntity(bot, z as never), describeEntity(bot, w as never)].map((e) => `${e.name} ${e.kind}`);
  for (let i = 0; i < 3; i++) hurt(bot, ada);
  assert.deepEqual(told.map((h) => [h.by, h.hits, h.foe, h.became]), [["Ada", 1, false, false], ["Ada", 2, false, false], ["Ada", 3, false, false]]);
  assert.equal(describeEntity(bot, ada as never).kind, "player", "three hits: still a player");
  assert.equal(lastAttacker(bot)?.id, 7, "threats.ts keeps who hit last, as before");
  hurt(bot, ada);
  assert.deepEqual([told[3].hits, told[3].foe, told[3].became], [4, true, true]);
  const seen = describeEntity(bot, ada as never);
  assert.deepEqual([seen.kind, seen.name, seen.player], ["hostile", "player", "Ada"], "the entity's own name for the reflexes' tables, who it is beside it");
  assert.deepEqual(nearbyEntities(bot, { kind: "hostile" }).map((e) => e.player ?? e.name), ["Ada", "zombie"]);
  assert.deepEqual(nearbyEntities(bot, { name: "Ada" }).map((e) => e.id), [7], "found by the player's name too");
  assert.deepEqual(nearbyEntities(bot, { kind: "player" }), []);
  assert.deepEqual(playerFoes(bot).map((f) => f.player), ["Ada"]);
  assert.equal(isProvoked(bot, ada as never), false, "not by way of the provoked mobs");
  // The mobs are what they were.
  assert.deepEqual([describeEntity(bot, z as never), describeEntity(bot, w as never)].map((e) => `${e.name} ${e.kind}`), before);
  // Its time over: a player again, told once.
  const until = Date.now() + FOE_RULES.foeMs + 1_000;
  assert.equal(isPlayerFoe(bot, ada, until), false);
  assert.deepEqual(ended, ["Ada: its time is over"]);
  assert.equal(describeEntity(bot, ada as never).kind, "player");
});

test("pvp1: never an agent, never the bot itself, never a mob; another player's hits are counted apart", () => {
  const leo = player(5, "Leo");
  const ada = player(7, "Ada");
  const bob = player(6, "Bob");
  const bot = fakeBot([leo, ada, bob, zombie(9)]);
  trackAttackers(bot);
  const told: string[] = [];
  watchPlayerHits(bot, { isAgent: (name) => name.toLowerCase() === "leo", onHit: (h) => told.push(`${h.by} ${h.hits}`) });
  for (let i = 0; i < 6; i++) hurt(bot, leo);
  assert.deepEqual(told, [], "a teammate's sweep is no attack");
  assert.equal(isPlayerFoe(bot, leo), false);
  assert.equal(notePlayerHit(bot, zombie(9) as never), null);
  assert.equal(notePlayerHit(bot, bot.entity), null);
  assert.equal(notePlayerHit(bot, player(4, "Dieter") as never), null, "its own name");
  hurt(bot, ada);
  hurt(bot, bob);
  hurt(bot, ada);
  hurt(bot, bob);
  hurt(bot, ada);
  hurt(bot, bob);
  assert.deepEqual(told, ["Ada 1", "Bob 1", "Ada 2", "Bob 2", "Ada 3", "Bob 3"]);
  assert.deepEqual(playerFoes(bot), [], "three each: no foe");
  hurt(bot, bob);
  assert.deepEqual(playerFoes(bot).map((f) => f.player), ["Bob"]);
  assert.equal(describeEntity(bot, ada as never).kind, "player");
});

test("pvp1: a foe no longer when it dies or the bot dies; the hits forgotten with it", () => {
  const ada = player(7, "Ada");
  const bob = player(6, "Bob");
  const bot = fakeBot([ada, bob]);
  trackAttackers(bot);
  const ended: string[] = [];
  watchPlayerHits(bot, { onEnd: (p, why) => ended.push(`${p}: ${why}`) });
  for (let i = 0; i < 4; i++) hurt(bot, ada);
  for (let i = 0; i < 4; i++) hurt(bot, bob);
  assert.deepEqual(playerFoes(bot).map((f) => f.player).sort(), ["Ada", "Bob"]);
  bot.emit("entityDead", ada);
  assert.deepEqual(playerFoes(bot).map((f) => f.player), ["Bob"]);
  assert.deepEqual(ended, ["Ada: it died"]);
  // A zombie's death ends nothing.
  bot.emit("entityDead", zombie(9));
  assert.deepEqual(playerFoes(bot).map((f) => f.player), ["Bob"]);
  bot.emit("death");
  assert.deepEqual(playerFoes(bot), []);
  assert.deepEqual(ended, ["Ada: it died", "Bob: you died"]);
  assert.equal(lastPlayerHit(bot), null);
  // Anew: one hit is one hit.
  hurt(bot, bob);
  assert.equal(lastPlayerHit(bot)?.hits, 1);
});

test("pvp1: a player that died and came back under its entity id is no dead body: a foe again by its hits, hostile again; a mob's death stays one", () => {
  const ada = player(7, "Ada");
  const dead = zombie(9);
  const bot = fakeBot([ada, dead]);
  trackAttackers(bot);
  watchPlayerHits(bot);
  for (let i = 0; i < 4; i++) hurt(bot, ada);
  bot.emit("entityDead", ada);
  bot.emit("entityDead", dead);
  assert.deepEqual(nearbyEntities(bot), [], "the dying are no entities near");
  // Its respawn: the same id, a new entity.
  const back = player(7, "Ada");
  (bot.entities as unknown as Record<number, unknown>)[7] = back;
  bot.emit("entitySpawn", back);
  bot.emit("entitySpawn", dead);
  assert.deepEqual(nearbyEntities(bot).map((e) => [e.name, e.kind]), [["Ada", "player"]], "back, a player; the zombie dead still");
  for (let i = 0; i < 4; i++) hurt(bot, back);
  assert.deepEqual(nearbyEntities(bot, { kind: "hostile" }).map((e) => e.player), ["Ada"]);
});

test("pvp1: the model's word: a foe from now for the minutes named (5 by default, 30 at most), a friend with the hits forgotten; never an agent", () => {
  const ada = player(7, "Ada");
  const bot = fakeBot([ada, player(5, "Leo")]);
  trackAttackers(bot);
  const ended: string[] = [];
  watchPlayerHits(bot, { isAgent: (n) => n === "Leo", onEnd: (p, why) => ended.push(`${p}: ${why}`) });
  const now = 1_000_000;
  assert.match(regardPlayer(bot, "Ada", "foe", null, now), /Ada is a foe for the next 5 minutes/);
  assert.equal(isPlayerFoe(bot, ada, now + 4 * 60_000), true);
  assert.match(regardPlayer(bot, "Ada", "foe", 500, now), /next 30 minutes/);
  assert.equal(playerFoes(bot, now)[0].msLeft, MAX_FOE_MS);
  assert.match(regardPlayer(bot, "ada", "friend", null, now), /no foe any more/);
  assert.deepEqual(ended, ["Ada: you said so"]);
  assert.equal(isPlayerFoe(bot, ada, now), false);
  assert.match(regardPlayer(bot, "Ada", "friend", null, now), /was no foe/);
  assert.match(regardPlayer(bot, "Leo", "foe", null, now), /^error: Leo is an agent like you/);
  assert.match(regardPlayer(bot, "Dieter", "foe", null, now), /^error: /);
  // Three hits, then a friend: the count begins anew.
  for (let i = 0; i < 3; i++) hurt(bot, ada);
  regardPlayer(bot, "Ada", "friend", null);
  hurt(bot, ada);
  assert.equal(lastPlayerHit(bot)?.hits, 1);
  assert.equal(isPlayerFoe(bot, ada), false);
});

test("pvp1: the blow back: once a hit, in reach, the hand free, on the ground; a foe's hit is the reflexes'", () => {
  const base: StrikeBackRead = { hit: { t: 10_000, foe: false }, now: 10_600, answered: 0, there: true, inReach: true, reacting: false, fighting: false, handBusy: false, sweepsANeutral: false, airborne: false };
  assert.equal(strikeBackWhyNot(base), null);
  assert.equal(strikeBackWhyNot({ ...base, hit: null }), "no hit of a player");
  assert.equal(strikeBackWhyNot({ ...base, answered: 10_000 }), "answered already");
  assert.equal(strikeBackWhyNot({ ...base, now: 10_000 + STRIKE_BACK_WITHIN_MS + 1 }), "too long ago");
  assert.equal(strikeBackWhyNot({ ...base, hit: { t: 10_000, foe: true } }), "a foe: the reflexes fight it");
  assert.equal(strikeBackWhyNot({ ...base, there: false }), "the player is gone");
  assert.equal(strikeBackWhyNot({ ...base, reacting: true }), "a reaction has the body");
  assert.equal(strikeBackWhyNot({ ...base, fighting: true }), "a fight runs");
  assert.equal(strikeBackWhyNot({ ...base, airborne: true }), "in the air");
  assert.equal(strikeBackWhyNot({ ...base, handBusy: true }), "the hand is busy");
  assert.equal(strikeBackWhyNot({ ...base, inReach: false }), "out of reach");
  assert.equal(strikeBackWhyNot({ ...base, sweepsANeutral: true }), "the sweep would hit a neutral mob");
  // Done with a hit: not again; the next hit is a new one.
  const bot = fakeBot([player(7, "Ada")]);
  trackAttackers(bot);
  watchPlayerHits(bot);
  hurt(bot, player(7, "Ada"));
  const hit = lastPlayerHit(bot);
  assert.ok(hit);
  assert.equal(playerHitAnswered(bot), 0);
  strikeBackDone(bot, hit.t);
  assert.equal(strikeBackWhyNot({ ...base, hit, now: hit.t + 100, answered: playerHitAnswered(bot) }), "answered already");
});
