// Round 17c2 (docs/phases/17c2.md, parched.ts): weakened so that the weapon's hit is 2 or less (17c's threshold), no fight but the
// owner's still-fought kinds: the flight (the reflexes), a fight under way ended (boundedByWeakness), mc.attack refused with the
// reason (weakAttackRefusal). Behind parchedKnobs.weakFlee (on: the fix; off: the line). The pure decisions, line against fix.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { WEAK_HIT_MAX, WEAK_STILL_FOUGHT, boundedByWeakness, hitUnderWeakness, parchedKnobs, weakAttackRefusal, weakFlees, weakFleesFrom, weakWords, weaknessLeftMs } from "./parched";
import { shooterAnswer } from "./shooterFight";

function knob<T>(on: boolean, f: () => T): T {
  const was = parchedKnobs.weakFlee;
  parchedKnobs.weakFlee = on;
  try {
    return f();
  } finally {
    parchedKnobs.weakFlee = was;
  }
}

/** 18e: parchedKnobs.weakIron (off: 17c's "WEAK_HIT_MAX or less", this round's line). */
function iron<T>(on: boolean, f: () => T): T {
  const was = parchedKnobs.weakIron;
  parchedKnobs.weakIron = on;
  try {
    return f();
  } finally {
    parchedKnobs.weakIron = was;
  }
}

/** A bot of the registry's Weakness (id 18 as 1.21's), its effects, and the effect events. */
function fakeBot(): EventEmitter & { registry: unknown; entity: { effects: Record<number, { id: number; amplifier: number; duration: number }> } } {
  const bot = new EventEmitter() as EventEmitter & { registry: unknown; entity: { effects: Record<number, { id: number; amplifier: number; duration: number }> } };
  bot.registry = { effectsByName: { Weakness: { id: 18 }, Poison: { id: 19 } } };
  bot.entity = { effects: {} };
  return bot;
}

function weaken(bot: ReturnType<typeof fakeBot>, amplifier: number, ticks: number): void {
  const effect = { id: 18, amplifier, duration: ticks };
  bot.entity.effects[18] = effect;
  bot.emit("entityEffect", bot.entity, effect);
}

test("17c2: one threshold with 17c's: weakened so that the hit is WEAK_HIT_MAX (2) or less, a weapon carried, no fight", () => {
  assert.equal(WEAK_HIT_MAX, 2);
  assert.equal(parchedKnobs.weakFlee, true, "on by default");
  assert.equal(weakFlees("stone_sword", 1), true, "z17d-s5's: the stone sword's 5 is 1");
  assert.equal(weakFlees("wooden_sword", 1), true, "0");
  assert.equal(weakFlees("golden_sword", 1), true, "0");
  assert.equal(iron(false, () => weakFlees("iron_sword", 1)), true, "2: weak by 17c's 'or less' (the owner says 'under 2': the record's question; 18e's weakIron off)");
  assert.equal(weakFlees("iron_sword", 1), false, "18e, the owner's word: the iron sword fights on under Weakness I");
  assert.equal(hitUnderWeakness("iron_sword", 1), 2);
  assert.equal(weakFlees("diamond_sword", 1), false, "3: fights on");
  assert.equal(weakFlees("netherite_sword", 1), false, "4");
  assert.equal(weakFlees("stone_axe", 1), false, "an axe's 9 is 5");
  assert.equal(weakFlees("diamond_sword", 2), true, "Weakness II: 7 less 8");
  assert.equal(weakFlees("stone_sword", 0), false, "not weakened: the line's fights");
  assert.equal(weakFlees(null, 1), false, "no weapon: bare on the line already");
  assert.equal(knob(false, () => weakFlees("stone_sword", 1)), false, "the line");
});

test("17c2: the owner's still-fought kinds are fought weakened too (15c's enderman, 8o's silverfish); every other one is not", () => {
  for (const name of WEAK_STILL_FOUGHT) assert.equal(weakFleesFrom(name, "stone_sword", 1), false, name);
  for (const name of ["zombie", "skeleton", "parched", "husk", "spider", "pillager", "witch", "drowned", "stray", "bogged"]) assert.equal(weakFleesFrom(name, "stone_sword", 1), true, name);
  assert.equal(weakFleesFrom("zombie", "stone_sword", 0), false);
});

test("17c2: the weak words name the level, the time left and the weapon's hit", () => {
  assert.equal(weakWords("stone_sword", 1, 23_400), "weakened (Weakness I, 24 s left: the stone_sword's hit 1)");
  assert.equal(weakWords("iron_sword", 1, null), "weakened (Weakness I: the iron_sword's hit 2)");
  assert.equal(weakWords("diamond_sword", 2, 1000), "weakened (Weakness II, 1 s left: the diamond_sword's hit 0)");
});

test("17c2: what mc.attack says weakened at a hostile: the hit, the mob's health, the way, the time", () => {
  assert.equal(
    weakAttackRefusal({ weapon: "stone_sword", level: 1, leftMs: 23_400, target: "zombie", health: 20 }),
    "weakened (Weakness I): your stone_sword's hit does 1, the zombie has 20 health: no fight now; get away from it (out of its reach, out of a shooter's sight) until the weakness ends (24 s)"
  );
  assert.equal(
    weakAttackRefusal({ weapon: "iron_sword", level: 1, leftMs: null, target: "parched" }),
    "weakened (Weakness I): your iron_sword's hit does 2: no fight now; get away from it (out of its reach, out of a shooter's sight) until the weakness ends"
  );
});

test("17c2: the Weakness's time left counts from the effect's packet (as poison.ts), none without one", () => {
  const bot = fakeBot();
  assert.equal(weaknessLeftMs(bot), null, "none");
  const t0 = Date.now();
  // The first read installs the watch (the effect then counts from that read); every later one is noted as it comes.
  bot.entity.effects[18] = { id: 18, amplifier: 0, duration: 600 };
  assert.equal(weaknessLeftMs(bot, t0), 30_000);
  assert.equal(weaknessLeftMs(bot, t0 + 6_000), 24_000);
  weaken(bot, 0, 600);
  const left = weaknessLeftMs(bot, Date.now() + 1_000);
  assert.ok(left !== null && left <= 29_000 && left > 28_500, `a new arrow: 30 s from its packet (${left})`);
  delete bot.entity.effects[18];
  bot.emit("entityEffectEnd", bot.entity, { id: 18, amplifier: 0, duration: 0 });
  assert.equal(weaknessLeftMs(bot), null, "ended");
  bot.entity.effects[18] = { id: 18, amplifier: 0, duration: -1 };
  assert.equal(weaknessLeftMs(bot), null, "of no known end (an infinite one)");
});

test("17c2: a fight under way is ended once the bot is weakened so (boundedByWeakness), with the words; not before, not the line", async () => {
  const bot = fakeBot();
  const outer = new AbortController();
  const ctx = { bot, signal: outer.signal, hand: "kept" };
  const weak = boundedByWeakness(ctx, { target: "zombie", weapon: () => "stone_sword" });
  try {
    assert.equal(weak.ctx.hand, "kept", "the rest of the context as it was");
    await new Promise((r) => setTimeout(r, 250));
    assert.equal(weak.ctx.signal.aborted, false, "not weakened: on");
    weaken(bot, 0, 600);
    await new Promise((r) => setTimeout(r, 250));
    assert.equal(weak.ctx.signal.aborted, true, "weakened so: ended");
    assert.match(String(weak.ctx.signal.reason), /^weakened \(Weakness I, (29|30) s left: the stone_sword's hit 1\): no fight, away from the zombie$/);
    assert.equal(weak.why(), String(weak.ctx.signal.reason));
    assert.equal(outer.signal.aborted, false, "the outer one not touched");
  } finally {
    weak.stop();
  }
  // A diamond sword (3) fights on.
  const strong = boundedByWeakness({ bot, signal: new AbortController().signal }, { target: "zombie", weapon: () => "diamond_sword" });
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(strong.ctx.signal.aborted, false);
  strong.stop();
  // The outer abort reaches it.
  const o2 = new AbortController();
  const w2 = boundedByWeakness({ bot: fakeBot(), signal: o2.signal }, { target: "zombie", weapon: () => "stone_sword" });
  o2.abort("reflex time limit");
  assert.equal(w2.ctx.signal.aborted, true);
  assert.equal(w2.ctx.signal.reason, "reflex time limit");
  assert.equal(w2.why(), null);
  w2.stop();
  // The line, and a kind still fought: the fight's own context.
  const line = knob(false, () => boundedByWeakness(ctx, { target: "zombie", weapon: () => "stone_sword" }));
  assert.equal(line.ctx, ctx);
  const ender = boundedByWeakness(ctx, { target: "enderman", weapon: () => "stone_sword" });
  assert.equal(ender.ctx, ctx);
});

test("17c2: 8v's answer for a bot it reads unarmed (weakened so) with a shield: no cycle above the run's health, its flight at it, the walls at 6", () => {
  const base = { shooters: 1, others: 0, armour: "full" as const, shield: true, walls: true, engaged: true };
  assert.equal(shooterAnswer({ ...base, health: 18, armed: true })?.answer, "fight", "the line (armed read): the cycle");
  assert.equal(shooterAnswer({ ...base, health: 18, armed: false }), null, "the fix: no cycle, the bare rules");
  assert.equal(shooterAnswer({ ...base, health: 7, armed: false })?.answer, "flee", "at the run's health its flight as before");
  assert.equal(shooterAnswer({ ...base, health: 5, armed: false })?.answer, "walls", "at the walls' health the walls as before");
});
