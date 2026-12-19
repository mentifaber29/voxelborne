// Round 8i, the death of z2g-s3 (a witch's poison and harming at night at the surface in full gear): the witch's rule
// (witch.ts witchAnswer, witchStillThrows), the poison's net of the regeneration (poison.ts regenOver, poisonNet), and
// the gathering's hold for a witch in sight (gearDanger.ts gatherDanger).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { chooseFood } from "./food";
import { WITCH_HOLD, gatherDanger } from "./gearDanger";
import { poisonLoss, poisonNet, poisonToCome, regenOver } from "./poison";
import { unsafeReason } from "./tidy";
import { WITCH_CLEAR, WITCH_FIGHT_FROM, WITCH_LATELY_MS, WITCH_SIGHT, witchAnswer, witchPoisonToCome, witchStillThrows, witchesAbout, type WitchState } from "./witch";

const state = (over: Partial<WitchState> = {}): WitchState => ({ witches: [{ id: 7, distance: 12, seen: true }], others: [], health: 20, weapon: "stone_sword", ...over });

test("8i: witchAnswer: one witch in sight with the health and a stone sword or better: gone at and killed", () => {
  const a = witchAnswer(state());
  assert.equal(a?.answer, "fight");
  assert.equal((a as { id: number }).id, 7);
  assert.match(a!.why, /a witch 12 blocks away in sight: gone at and killed/);
  for (const weapon of ["iron_sword", "diamond_sword", "netherite_sword", "stone_axe", "iron_axe"]) assert.equal(witchAnswer(state({ weapon }))?.answer, "fight", weapon);
  // At the fight's health, and a plain mob within 10 but not at hand (the fight leaves it behind).
  assert.equal(witchAnswer(state({ health: WITCH_FIGHT_FROM }))?.answer, "fight");
  assert.equal(witchAnswer(state({ others: [{ name: "zombie", distance: 7, kind: "plain" }] }))?.answer, "fight");
});

test("8i: witchAnswer: poisoned low, two witches, no weapon or a weak one, a mob that strikes near: out of its throw and its sight", () => {
  // Hurt: 11, and 3 of the poison within the fight's 6 s.
  const low = witchAnswer(state({ health: 11 - 3 }));
  assert.equal(low?.answer, "away");
  assert.match(low!.why, /health 8 \(less the poison's next 6 s\), under the 14 its fight needs, out of its throw and its sight/);
  assert.equal(witchAnswer(state({ health: WITCH_FIGHT_FROM - 0.5 }))?.answer, "away");
  assert.match(witchAnswer(state({ witches: [{ id: 7, distance: 9, seen: true }, { id: 8, distance: 15, seen: false }] }))!.why, /two throw more/);
  assert.match(witchAnswer(state({ weapon: null }))!.why, /no weapon/);
  assert.match(witchAnswer(state({ weapon: "wooden_sword" }))!.why, /a wooden_sword kills it too slowly/);
  assert.match(witchAnswer(state({ weapon: "golden_sword" }))!.why, /too slowly/);
  assert.match(witchAnswer(state({ others: [{ name: "skeleton", distance: 9, kind: "projectile" }] }))!.why, /skeleton 9 blocks away: out of their reach/);
  assert.equal(witchAnswer(state({ others: [{ name: "creeper", distance: 8, kind: "always_flee" }] }))?.answer, "away");
  // The fight switched off (WITCH8I_FIGHT=off): always away.
  assert.equal(witchAnswer(state(), { fight: false })?.answer, "away");
});

test("8i: witchAnswer: none throwing (out of sight, or beyond its 16), or a mob at hand beside it (the defend's first): no answer", () => {
  assert.equal(witchAnswer(state({ witches: [] })), null);
  assert.equal(witchAnswer(state({ witches: [{ id: 7, distance: 8, seen: false }] })), null, "behind a block it throws nothing");
  assert.equal(witchAnswer(state({ witches: [{ id: 7, distance: WITCH_SIGHT + 0.5, seen: true }] })), null, "beyond its follow range");
  assert.equal(witchAnswer(state({ others: [{ name: "zombie", distance: 2.3, kind: "plain" }] })), null);
});

test("8i: witchStillThrows: a flight goes on from a witch in sight within 18; not one out of sight, farther, or another mob", () => {
  assert.equal(WITCH_CLEAR, 18);
  assert.equal(witchStillThrows({ name: "witch", distance: 15 }, true), true);
  assert.equal(witchStillThrows({ name: "witch", distance: 17.9 }, true), true);
  assert.equal(witchStillThrows({ name: "witch", distance: 18.5 }, true), false);
  assert.equal(witchStillThrows({ name: "witch", distance: 9 }, false), false);
  assert.equal(witchStillThrows({ name: "zombie", distance: 9 }, true), false);
});

test("8i: regenOver: a full bar's saturation at 1 a 10 ticks, then 1 a 80 ticks while the bar is 18 or more; none under 18", () => {
  assert.equal(regenOver(900, 17, 5), 0, "under 18: none");
  assert.equal(regenOver(900, 20, 0), 3, "from 20 without saturation: 3 (1.5 of the bar each)");
  assert.equal(regenOver(900, 19, 0), 2);
  assert.equal(regenOver(900, 18, 0), 1);
  assert.equal(regenOver(160, 20, 0), 2, "the time: 1 a 80 ticks");
  assert.equal(regenOver(900, 19, 12), 2, "saturation heals fast only with the bar at 20");
  // A full bar with 12 saturation: 8 in 80 ticks, then the slow 3 (the bar still 20).
  assert.equal(regenOver(900, 20, 12), 11);
  assert.equal(regenOver(50, 20, 12), 5, "the time: 1 a 10 ticks");
  assert.equal(regenOver(0, 20, 12), 0);
});

test("8i: poisonNet: the witch's 45 s at 20: 19 to take, 16 net on a full bar without saturation, 2.7 with 20; z1r-s8's 17 as before", () => {
  assert.equal(poisonLoss(20, 900), 19);
  assert.equal(poisonNet(20, 900, 0, 20, 0), 16);
  assert.equal(poisonNet(20, 900, 0, 20, 20), 2.7);
  assert.equal(poisonNet(20, 900, 0, 16, 20), 19, "under 18 no regeneration");
  // z1r-s8: a bogged's arrow, 80 ticks at 14 with the bar at 17: 3, as in 7j.
  assert.equal(poisonNet(14, 80, 0, 17, 0), 3);
  // The same arrow on a full bar with 5 saturation: given back as it is taken.
  assert.equal(poisonNet(14, 80, 0, 20, 5), 0);
  assert.equal(poisonNet(1, 900, 0, 20, 0), 0, "at 1 the poison takes nothing");
});

test("8i: poisonToCome with `regen` reads the bar and its saturation (the witch's rules); without it 7j's count, as on the line", () => {
  const make = (food?: number, saturation?: number): Bot & EventEmitter => {
    const bot = new EventEmitter() as unknown as Bot & EventEmitter;
    const entity = { effects: { 18: { id: 18, amplifier: 0, duration: 900 } } };
    Object.assign(bot, { health: 20, entity, registry: { effectsByName: { Poison: { id: 18 } } } }, food === undefined ? {} : { food, foodSaturation: saturation });
    return bot;
  };
  const t0 = 2_000_000;
  // 7j's count (the flight thresholds, the group's need): the regeneration not read.
  assert.equal(poisonToCome(make(20, 20), t0), 19);
  assert.equal(poisonToCome(make(20, 20), t0, 6000), 4);
  // The witch's rules: the net.
  assert.equal(poisonToCome(make(), t0, Infinity, true), 19, "a bot with no bar (7j's fakes) counts no regeneration");
  assert.equal(poisonToCome(make(20, 0), t0, Infinity, true), 16);
  assert.equal(poisonToCome(make(20, 20), t0, Infinity, true), 2.7);
  assert.equal(poisonToCome(make(17, 3), t0, Infinity, true), 19);
  // Within the witch fight's 6 s (120 ticks): 4 hurts, 1 given back from a full bar without saturation.
  assert.equal(poisonToCome(make(20, 0), t0, 6000, true), 3);
  assert.equal(poisonToCome(make(16, 0), t0, 6000, true), 4);
});

test("8i: gatherDanger: a witch in sight within 20 holds the gathering, armoured or not; unseen or farther not", () => {
  assert.equal(WITCH_HOLD, 20);
  const s = (witch: { distance: number; seesBot: boolean }) => ({ health: 20, burning: false, msSinceHurt: Infinity, hostiles: [{ name: "witch", ...witch }], projectile: null });
  assert.equal(gatherDanger(s({ distance: 18, seesBot: true }), true), "witch in sight 18 blocks away");
  assert.equal(gatherDanger(s({ distance: 14, seesBot: true }), false), "witch in sight 14 blocks away");
  assert.equal(gatherDanger(s({ distance: 18, seesBot: false }), true), null, "armoured: an unseen one 18 off holds nothing");
  assert.equal(gatherDanger(s({ distance: 22, seesBot: true }), true), null);
  assert.equal(gatherDanger(s({ distance: 5, seesBot: false }), true), "witch 5 blocks away", "at hand: the armoured rule's 6");
});

test("8i: chooseFood: poisoned, the most saturation (a cooked porkchop's before a cooked chicken's), else the least waste", () => {
  const foods: Record<string, { foodPoints: number; saturationRatio: number }> = {
    cooked_chicken: { foodPoints: 6, saturationRatio: 14.4 },
    cooked_porkchop: { foodPoints: 8, saturationRatio: 25.6 },
    bread: { foodPoints: 5, saturationRatio: 12 }
  };
  // Slots 0 to 8 are the crafting grid and the armour (countInventory reads from 5 on): the food from 9.
  const slots = [...new Array(9).fill(null), { name: "cooked_chicken", count: 3 }, { name: "cooked_porkchop", count: 10 }, { name: "bread", count: 2 }];
  const bot = { food: 19, inventory: { slots }, registry: { foodsByName: foods } } as unknown as Bot;
  assert.equal(chooseFood(bot), "bread", "the least waste at 19");
  assert.equal(chooseFood(bot, false, "saturation"), "cooked_porkchop");
});

test("8i: witchPoisonToCome: a poison with no witch about reads 0 (a bogged's arrow keeps the line's rules); with one about, the net; 0 again after 60 s", () => {
  const me = { id: 1, position: new Vec3(0, 64, 0), effects: { 18: { id: 18, amplifier: 0, duration: 900 } } };
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  Object.assign(bot, { health: 20, food: 20, foodSaturation: 0, entity: me, entities: { 1: me }, world: { raycast: () => null }, registry: { effectsByName: { Poison: { id: 18 } } } });
  const now = Date.now();
  assert.equal(poisonToCome(bot, now), 19, "7j's count for the flight thresholds, as on the line");
  assert.equal(witchPoisonToCome(bot, now), 0, "no witch about: not a witch's poison");
  assert.equal(witchesAbout(bot).length, 0);
  assert.equal(witchPoisonToCome(bot, now), 0, "a look round with no witch notes none");
  (bot.entities as Record<number, unknown>)[7] = { id: 7, name: "witch", type: "hostile", position: new Vec3(0, 64, -10) };
  assert.equal(witchesAbout(bot)[0]?.seen, true);
  assert.equal(witchPoisonToCome(bot, Date.now()), 16, "a witch about: the net (a full bar without saturation gives 3 back)");
  assert.equal(witchPoisonToCome(bot, Date.now() + WITCH_LATELY_MS + 1000), 0, "the witch not about for 60 s: the line's rules again");
});

test("8i: the cleanup's safety rule (tidy.ts unsafeReason) reads the same whether a witch sees the bot or not (safetyOf reads its sight for the gathering only)", () => {
  const s = (distance: number, seesBot: boolean) => ({ health: 20, burning: false, msSinceHurt: Infinity, hostiles: [{ name: "witch", distance, seesBot }], projectile: null });
  for (const d of [5, 9, 12, 20, 40]) assert.equal(unsafeReason(s(d, true)), unsafeReason(s(d, false)), `a witch ${d} off`);
  assert.equal(unsafeReason(s(20, true)), null);
  assert.equal(unsafeReason(s(9, true)), "witch 9 blocks away", "within 10: as any plain mob, as on the line");
});
