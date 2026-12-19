// Round 18e (docs/phases/18e.md, parched.ts): the owner's word of 2026-12-03 on 17c2's questions. (1) "yes, keep fighting with
// the iron sword under weakness": weakened so is a hit under 2 (parchedKnobs.weakIron), the iron sword's 2 under Weakness I fights
// on. (2) The stands where there is no way away fight on weakened while the hit does damage; with a hit of none, the walls and
// the hold in them until the Weakness is gone (parchedKnobs.weakStand: weakNoHarm, weakStandWalls, waitOutWeakness). The pure
// decisions, line against fix.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { ActionContext } from "./context";
import { STAND_SWORDS } from "./loneFast";
import { KIT_SWORDS } from "./plainCrowd";
import { STAND_KIT_SWORDS } from "./kinStand";
import { WEAK_HIT_MAX, WEAK_HIT_UNDER, WEAK_NO_HARM_MAX, WEAK_STILL_FOUGHT, hitUnderWeakness, parchedKnobs, waitOutWeakness, weakAtHand, weakFlees, weakFleesFrom, weakHit, weakNoHarm, weakStandWalls, weakWallsAt, weakWords } from "./parched";
import { WITCH_WEAPONS } from "./witch";

function knobs<T>(set: Partial<typeof parchedKnobs>, f: () => T): T {
  const was = { ...parchedKnobs };
  Object.assign(parchedKnobs, set);
  try {
    return f();
  } finally {
    Object.assign(parchedKnobs, was);
  }
}

test("18e (1): weakened so is a hit under 2 (weakIron on): the iron sword's 2 under Weakness I fights on; off, 17c's '2 or less'", () => {
  assert.equal(parchedKnobs.weakIron, true, "on by default");
  assert.equal(WEAK_HIT_UNDER, 2);
  assert.equal(WEAK_HIT_MAX, 2, "the line's, kept for the knob off");
  assert.equal(hitUnderWeakness("iron_sword", 1), 2);
  assert.equal(weakHit("iron_sword", 1), false, "the owner's word: the iron sword fights on");
  assert.equal(knobs({ weakIron: false }, () => weakHit("iron_sword", 1)), true, "the line");
  assert.equal(weakHit("stone_sword", 1), true, "1: still weak (17c2's flight)");
  assert.equal(weakHit("wooden_sword", 1), true, "0");
  assert.equal(weakHit("golden_sword", 1), true, "0");
  assert.equal(weakHit("diamond_sword", 1), false, "3");
  assert.equal(weakHit("iron_sword", 2), true, "Weakness II: 6 less 8");
  assert.equal(weakHit("iron_sword", 0), false, "not weakened");
  // Every reader of the one threshold follows it: 17c2's flight and mc.attack's refusal, 17c's cover at hand and night walls.
  assert.equal(weakFlees("iron_sword", 1), false);
  assert.equal(weakFleesFrom("zombie", "iron_sword", 1), false);
  assert.equal(weakAtHand("iron_sword", 1), false);
  const night = { night: true, weapon: "iron_sword", level: 1, wallsAt: 6, fleeAt: 12 };
  assert.equal(weakWallsAt(night), null, "17c's night walls: the iron sword's 2 is a weapon to defend itself with");
  assert.equal(knobs({ weakIron: false }, () => weakWallsAt(night)), 12, "the line");
  assert.equal(knobs({ weakIron: false }, () => weakFlees("iron_sword", 1)), true, "the line");
  assert.equal(weakFlees("stone_sword", 1), true, "z17d-s5's stone sword: the flight as 17c2");
});

test("18e: the copper sword and axe read by their own hit (5, 9), not a fist's: under Weakness I 1 and 5", () => {
  assert.equal(hitUnderWeakness("copper_sword", 0), 5);
  assert.equal(hitUnderWeakness("copper_sword", 1), 1);
  assert.equal(hitUnderWeakness("copper_axe", 1), 5);
  assert.equal(weakHit("copper_sword", 1), true, "1: weak, as the stone sword");
  assert.equal(weakWords("copper_sword", 1, null), "weakened (Weakness I: the copper_sword's hit 1)");
});

test("18e (2): a hit of none under the Weakness (weakNoHarm): a wooden or golden sword under Weakness I; the stone, copper and iron ones do damage", () => {
  assert.equal(parchedKnobs.weakStand, true, "on by default");
  assert.equal(WEAK_NO_HARM_MAX, 0);
  assert.equal(weakNoHarm("wooden_sword", 1), true);
  assert.equal(weakNoHarm("golden_sword", 1), true);
  assert.equal(weakNoHarm("stone_sword", 1), false, "1: the stand fights (the owner's 'he should fight')");
  assert.equal(weakNoHarm("copper_sword", 1), false, "1");
  assert.equal(weakNoHarm("iron_sword", 1), false, "2");
  assert.equal(weakNoHarm("iron_sword", 2), true, "Weakness II: 6 less 8, none");
  assert.equal(weakNoHarm("stone_axe", 2), false, "Weakness II: 9 less 8, 1");
  assert.equal(weakNoHarm("wooden_sword", 0), false, "not weakened");
  assert.equal(weakNoHarm(null, 1), false, "no weapon: the stands need one; the bare rules are the line's");
  assert.equal(knobs({ weakStand: false }, () => weakNoHarm("wooden_sword", 1)), false, "the line");
});

test("18e (2): the walls at a stand not against the owner's still-fought kinds (15c's enderman, 8o's silverfish)", () => {
  for (const name of ["zombie", "husk", "spider", "cave_spider", "wither_skeleton", "witch", "skeleton", "parched"]) assert.equal(weakStandWalls(name, "wooden_sword", 1), true, name);
  for (const name of WEAK_STILL_FOUGHT) assert.equal(weakStandWalls(name, "wooden_sword", 1), false, name);
  assert.equal(weakStandWalls("zombie", "stone_sword", 1), false, "a hit of 1: the stand");
});

test("18e (2): under a survival Weakness (I) no stand whose gear asks a stone sword or better meets a hit of none (only 16o's and 9m's, any weapon)", () => {
  for (const weapon of STAND_SWORDS) assert.equal(weakNoHarm(weapon, 1), false, `7l/7r ${weapon}`);
  for (const weapon of KIT_SWORDS) assert.equal(weakNoHarm(weapon, 1), false, `12x ${weapon}`);
  for (const weapon of STAND_KIT_SWORDS) assert.equal(weakNoHarm(weapon, 1), false, `12r/15m ${weapon}`);
  for (const weapon of WITCH_WEAPONS) assert.equal(weakNoHarm(weapon, 1), false, `the witch ${weapon}`);
});

/** A bot of the registry's Weakness (id 18 as 1.21's), its effects, and the effect events (as weak17c2.test.ts's). */
function fakeBot(): EventEmitter & { registry: unknown; entity: { effects: Record<number, { id: number; amplifier: number; duration: number }> } } {
  const bot = new EventEmitter() as EventEmitter & { registry: unknown; entity: { effects: Record<number, { id: number; amplifier: number; duration: number }> } };
  bot.registry = { effectsByName: { Weakness: { id: 18 } } };
  bot.entity = { effects: {} };
  return bot;
}

function ctxOf(bot: ReturnType<typeof fakeBot>, signal = new AbortController().signal): ActionContext {
  return { bot, signal } as unknown as ActionContext;
}

test("18e (2): the hold in the walls ends with the Weakness, or a wall gone, or its limit", async () => {
  // The Weakness ends 0.6 s in.
  const bot = fakeBot();
  bot.entity.effects[18] = { id: 18, amplifier: 0, duration: 600 };
  setTimeout(() => delete bot.entity.effects[18], 600);
  const t0 = Date.now();
  const gone = await waitOutWeakness(ctxOf(bot), () => true);
  assert.match(gone, /^held in the walls \d+ s until the Weakness was gone/);
  assert.ok(Date.now() - t0 >= 550 && Date.now() - t0 < 2000, `${Date.now() - t0} ms`);
  // A wall gone: at once.
  const b2 = fakeBot();
  b2.entity.effects[18] = { id: 18, amplifier: 0, duration: 600 };
  assert.match(await waitOutWeakness(ctxOf(b2), () => false), /^out of the walls after 0 s \(a wall gone\), still weakened/);
  // Its limit: the Weakness's time left read at the start (2 ticks: 0.1 s) and the slack, the effect never ending here.
  const b3 = fakeBot();
  b3.entity.effects[18] = { id: 18, amplifier: 0, duration: 2 };
  assert.match(await waitOutWeakness(ctxOf(b3), () => true), /the Weakness not gone \(the hold's limit\)/);
  // Not weakened: at once.
  assert.match(await waitOutWeakness(ctxOf(fakeBot()), () => true), /^held in the walls 0 s until the Weakness was gone/);
  // An abort ends it.
  const b4 = fakeBot();
  b4.entity.effects[18] = { id: 18, amplifier: 0, duration: 600 };
  const abort = new AbortController();
  setTimeout(() => abort.abort("a reflex"), 300);
  await assert.rejects(waitOutWeakness(ctxOf(b4, abort.signal), () => true), /stopped: a reflex/);
});
