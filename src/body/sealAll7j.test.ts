// Round 7j, the death of z1r-s8: the health a bogged's poison will still take (poison.ts), counted as lost in the
// group's need (readDanger) and the flight thresholds; the low dig-in at night (respawnNight.ts judgeLowDigIn).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { EntityInfo } from "./observe";
import { POISON_TICKS, UNKNOWN_POISON_TICKS, poisonLoss, poisonToCome } from "./poison";
import { readDanger } from "./reflexes";
import { LOW_DIG_IN_AT, digInKnobs, judgeLowDigIn, type LowDigInState } from "./respawnNight";
import { shieldKind } from "./shield";

let nextId = 1;
const info = (name: string, distance: number): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance });
const kindOf = (e: EntityInfo) => shieldKind({ name: e.name });
const all = (): boolean => true;

test("7j: poisonLoss: one a hurt every 25 ticks (12 at Poison II), never below 1 health", () => {
  assert.equal(POISON_TICKS, 25);
  // A bogged's arrow: Poison I for 4 s (80 ticks), three hurts (z1r-s8: 3 magic hurts of 1 after each arrow).
  assert.equal(poisonLoss(14, 80), 3);
  assert.equal(poisonLoss(14, 24), 0, "less than a hurt's wait left");
  assert.equal(poisonLoss(14, 80, 1), 6, "Poison II every 12 ticks");
  // The game hurts a poisoned entity only above 1: from 3, two (3 to 2 to 1); from 3.5, three (to 0.5).
  assert.equal(poisonLoss(3, 80), 2);
  assert.equal(poisonLoss(3.5, 80), 3);
  assert.equal(poisonLoss(1, 80), 0);
  assert.equal(poisonLoss(14, 0), 0);
  assert.equal(poisonLoss(14, -1), 0);
});

/** A bot as far as poisonToCome reads one: the registry's Poison, the entity's effects, the effect events. */
function fakeBot(health: number): Bot & EventEmitter {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  const entity = { effects: {} as Record<number, { id: number; amplifier: number; duration: number }> };
  Object.assign(bot, { health, entity, registry: { effectsByName: { Poison: { id: 18 }, Wither: { id: 19 } } } });
  return bot;
}

test("7j: poisonToCome reads the bot's Poison by the time since its packet; none, nothing; the game's infinite, 100 ticks", () => {
  const bot = fakeBot(14);
  assert.equal(poisonToCome(bot), 0, "not poisoned");
  const t0 = 1_000_000;
  const effects = (bot.entity as unknown as { effects: Record<number, unknown> }).effects;
  effects[18] = { id: 18, amplifier: 0, duration: 80 };
  // The first read starts the watch; the effect counted from then.
  assert.equal(poisonToCome(bot, t0), 3);
  assert.equal(poisonToCome(bot, t0 + 1300), 2, "26 ticks later: 54 left");
  assert.equal(poisonToCome(bot, t0 + 4100), 0, "over");
  // A new arrow: the packet again (the same 80 ticks), noted when it came.
  const p = effects[18];
  bot.emit("entityEffect", bot.entity, p);
  assert.ok(poisonToCome(bot) >= 2, "renewed");
  // Infinite (-1): UNKNOWN_POISON_TICKS counted.
  effects[18] = { id: 18, amplifier: 0, duration: -1 };
  bot.emit("entityEffect", bot.entity, effects[18]);
  assert.equal(poisonToCome(bot), Math.floor(UNKNOWN_POISON_TICKS / POISON_TICKS));
  // Ended.
  delete effects[18];
  bot.emit("entityEffectEnd", bot.entity, { id: 18 });
  assert.equal(poisonToCome(bot), 0);
  // Another's effect is not the bot's.
  effects[18] = { id: 18, amplifier: 0, duration: 80 };
  bot.emit("entityEffect", { effects: {} }, { id: 18, amplifier: 1, duration: 400 });
  assert.equal(poisonToCome(bot, Date.now()), 3);
});

test("7j: poisoned, the group's need is the health's after the poison (z1r-s8: a bogged and a creeper at 14, poisoned)", () => {
  const group = (): EntityInfo[] => [info("bogged", 4.1), info("creeper", 5.4)];
  const state = { health: 14, burning: false, withering: false, bare: true };
  const clean = readDanger(group(), kindOf, all, all, state);
  assert.equal(clean.score, 2);
  assert.equal(clean.need, 3, "at 14: 3");
  assert.equal(clean.flee, false);
  assert.equal(clean.poisoned, undefined);
  const poisoned = readDanger(group(), kindOf, all, all, { ...state, poisoned: 3 });
  assert.equal(poisoned.need, 2, "14 less 3 to come: 11, the need 2");
  assert.equal(poisoned.flee, true);
  assert.equal(poisoned.poisoned, 3);
  // Below 8 after the poison: 1.5.
  assert.equal(readDanger(group(), kindOf, all, all, { ...state, health: 10, poisoned: 3 }).need, 1.5);
});

test("7j: judgeLowDigIn: low at night at the surface, a walking shooter in sight, none too near for the digs", () => {
  assert.equal(LOW_DIG_IN_AT, 6);
  // z1r-s8 after its flights: health 0.5 at night, a spider 9.5 off and a skeleton about.
  const s: LowDigInState = { night: true, armour: "none", health: 3, sealed: false, hostiles: [{ name: "skeleton", distance: 10.6, inSight: true }, { name: "creeper", distance: 10, inSight: true }] };
  assert.match(judgeLowDigIn(s) ?? "", /health 3\/20 at night at the surface, skeleton 10.6 blocks away in sight: into a hole/);
  assert.equal(judgeLowDigIn({ ...s, night: false }), null, "by day, or below ground");
  // 7r: full gear digs in too by default (digInKnobs.lowFull, measured: docs/phases/7r.md); off, as 7j had it.
  assert.equal(!!judgeLowDigIn({ ...s, armour: "full" }), digInKnobs.lowFull, "in full gear: by the switch");
  const was = digInKnobs.lowFull;
  digInKnobs.lowFull = false;
  assert.equal(judgeLowDigIn({ ...s, armour: "full" }), null, "in full gear with DIGIN_LOW_FULL=off");
  digInKnobs.lowFull = was;
  assert.ok(judgeLowDigIn({ ...s, armour: "part" }), "part armour too");
  assert.equal(judgeLowDigIn({ ...s, health: 7 }), null, "above 6");
  assert.equal(judgeLowDigIn({ ...s, sealed: true }), null, "sealed in already");
  assert.equal(judgeLowDigIn({ ...s, hostiles: [{ name: "skeleton", distance: 10.6, inSight: false }] }), null, "no shooter in sight: the line's");
  assert.equal(judgeLowDigIn({ ...s, hostiles: [{ name: "spider", distance: 8, inSight: true }] }), null, "a spider alone: no shooter");
  // The 6t leads: a narrow mob nearer than 9 follows down an open hole, a spider nearer than 6 bites through the digs.
  assert.equal(judgeLowDigIn({ ...s, hostiles: [...s.hostiles, { name: "creeper", distance: 7.5, inSight: true }] }), null, "z1r-s8 at the surface: the creeper 7.5 off");
  assert.equal(judgeLowDigIn({ ...s, hostiles: [...s.hostiles, { name: "spider", distance: 5.6, inSight: true }] }), null, "a spider 5.6 off");
  assert.ok(judgeLowDigIn({ ...s, hostiles: [...s.hostiles, { name: "spider", distance: 9.5, inSight: true }] }), "a spider 9.5 off");
});
