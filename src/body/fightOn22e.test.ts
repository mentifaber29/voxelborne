// Round 22e, part two (docs/phases/22e.md; fightOn.ts): in a melee fight under way, the low mark gives way to the fight's own need
// (the cautious estimate and FIGHT_ON_LEFT) with up to three of the zombie's kind or spiders and nothing else near.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { FIGHT_ON_GAP_MS, FIGHT_ON_LEFT, FIGHT_ON_STRIKE_S, creditAfter, fightCost, fightCredit, fightOnKnobs, fightOnRead, markFight, type FightOnState } from "./fightOn";

const state = (over: Partial<FightOnState> = {}): FightOnState => ({
  health: 11,
  hostiles: [
    { name: "zombie", distance: 1.2 },
    { name: "zombie", distance: 2 },
    { name: "zombie", distance: 2.4 }
  ],
  shooterSees: false,
  spawnerNear: false,
  weapon: "iron_sword",
  shield: true,
  armour: 15,
  difficulty: "easy",
  fighting: true,
  hurting: false,
  ...over
});

test("22e fightCost: crowdFightCost's model with the shield rule's third left (full iron, an iron sword)", () => {
  // Normal: a zombie's blow of 3 through 15 points is 1.38, four strikes a zombie at the defend's measured pace, one a second
  // (FIGHT_ON_STRIKE_S; fighton3: the sword's cooldown of 0.625 s was too quick with the shield between the swings).
  assert.equal(FIGHT_ON_STRIKE_S, 1);
  assert.equal(fightCost(["zombie"], "iron_sword", 15, "normal"), 1.84);
  assert.equal(fightCost(["zombie", "zombie"], "iron_sword", 15, "normal"), 5.52);
  assert.equal(fightCost(["zombie", "zombie", "zombie"], "iron_sword", 15, "normal"), 11.04);
  // Easy (the test servers' and the runs'): 1.125 a blow; three 9 (8p's measure lost 1.1 to 2.3 with three at hand; 22e's drill
  // 4.5 for the first of three).
  assert.equal(fightCost(["zombie", "zombie", "zombie"], "iron_sword", 15, "easy"), 9);
  // Diamond armour (20 points): three 6.24 on normal.
  assert.equal(fightCost(["zombie", "zombie", "zombie"], "iron_sword", 20, "normal"), 6.24);
  // A spider: 16 health, no armour, three strikes; the quickest killed first.
  assert.ok((fightCost(["spider", "zombie"], "iron_sword", 15, "normal") ?? 0) < (fightCost(["zombie", "zombie"], "iron_sword", 15, "normal") ?? 0));
  // Not a kind of FIGHT_ON_KINDS, or no sword: null.
  assert.equal(fightCost(["drowned"], "iron_sword", 15, "normal"), null);
  assert.equal(fightCost(["zombie"], null, 15, "normal"), null);
  assert.equal(fightCost(["zombie"], "iron_axe", 15, "normal"), null);
});

const two = [
  { name: "zombie", distance: 1.2 },
  { name: "zombie", distance: 2 }
];

test("22e fightOnRead: on easy in full iron, two zombies at 11 fight on (need 8.5), three keep the line (need 13)", () => {
  const r = fightOnRead(state({ hostiles: two }), true);
  assert.equal(r.on, true);
  if (r.on) assert.equal(r.need, Math.round((4.5 + FIGHT_ON_LEFT) * 10) / 10);
  // Under the need: off.
  assert.equal(fightOnRead(state({ hostiles: two, health: 8.4 }), true).on, false);
  // Three at 11 (fighton3's case): off, the line's flight.
  const three = fightOnRead(state(), true);
  assert.equal(three.on, false);
  if (!three.on) assert.match(three.why, /under the 13 the fight needs/);
  // One zombie at 6 on normal (the line's mark 8): on down to 5.8.
  const one = fightOnRead(state({ health: 6, difficulty: "normal", hostiles: [{ name: "zombie", distance: 1 }] }), true);
  assert.equal(one.on, true);
  if (one.on) assert.equal(one.need, 5.8);
});

test("22e fightOnRead: the old line where any condition fails", () => {
  assert.equal(fightOnRead(state(), false).on, false, "the knob off");
  assert.equal(fightOnRead(state({ fighting: false }), true).on, false, "no fight under way");
  assert.equal(fightOnRead(state({ shield: false }), true).on, false, "no shield");
  assert.equal(fightOnRead(state({ hurting: true }), true).on, false, "burning or poisoned");
  assert.equal(fightOnRead(state({ shooterSees: true }), true).on, false, "a shooter sees the bot");
  assert.equal(fightOnRead(state({ spawnerNear: true }), true).on, false, "a spawner's reach");
  assert.equal(fightOnRead(state({ weapon: "stone_pickaxe" }), true).on, false, "no sword");
  const four = state({ hostiles: [...state().hostiles, { name: "zombie", distance: 3 }] });
  assert.equal(fightOnRead(four, true).on, false, "four foes");
  const skeleton = state({ hostiles: [...state().hostiles, { name: "skeleton", distance: 12 }] });
  assert.equal(fightOnRead(skeleton, true).on, false, "a skeleton 12 off");
  const drowned = state({ hostiles: [{ name: "drowned", distance: 1 }] });
  assert.equal(fightOnRead(drowned, true).on, false, "a drowned (its rule is the flight)");
  const creeper = state({ hostiles: [{ name: "zombie", distance: 1 }, { name: "creeper", distance: 5 }] });
  assert.equal(fightOnRead(creeper, true).on, false, "a creeper among them");
});

test("22e fightOnKnobs: on by default (FIGHTON22E=off: the line)", () => {
  if (process.env.FIGHTON22E === undefined) assert.equal(fightOnKnobs.on, true);
});

test("22e fightCost: the strikes credited to the foe being fought (at most its strikes less one)", () => {
  // Three zombies on easy in full iron: 9 whole; the first with 2 of its 4 strikes had, 6.75; with 3 (or more), 5.63.
  assert.equal(fightCost(["zombie", "zombie", "zombie"], "iron_sword", 15, "easy", 2), 6.75);
  assert.equal(fightCost(["zombie", "zombie", "zombie"], "iron_sword", 15, "easy", 3), 5.63);
  assert.equal(fightCost(["zombie", "zombie", "zombie"], "iron_sword", 15, "easy", 10), 5.63);
  assert.equal(fightCost(["zombie", "zombie", "zombie"], "iron_sword", 15, "easy", 0), 9);
});

test("22e fightOnRead: two zombies at 7.2 after two blows: on with two strikes credited, off without", () => {
  const credited = fightOnRead(state({ hostiles: two, health: 7.2, credit: 2 }), true);
  assert.equal(credited.on, true);
  if (credited.on) assert.equal(credited.need, 7);
  assert.equal(fightOnRead(state({ hostiles: two, health: 7.2 }), true).on, false);
  // A fight that goes worse than the estimate: the credit at its most (3), the health under what is left (6.3).
  assert.equal(fightOnRead(state({ hostiles: two, health: 6.1, credit: 3 }), true).on, false);
});

test("22e creditAfter, markFight, fightCredit: one strike a second on the same foes, restarted by a kill or a new fight", () => {
  assert.equal(creditAfter(999), 0);
  assert.equal(creditAfter(2400), 2);
  assert.equal(creditAfter(-5), 0);
  const bot = {} as Bot;
  const t = 1_000_000;
  markFight(bot, t, 3);
  markFight(bot, t + 500, 3);
  assert.equal(fightCredit(bot, t + 2100), 2);
  // A kill: two at hand, the credit from now.
  markFight(bot, t + 2200, 2);
  assert.equal(fightCredit(bot, t + 2300), 0);
  assert.equal(fightCredit(bot, t + 3300), 1);
  // No mark for longer than the gap: no fight under way, no credit; the next mark begins a new fight.
  assert.equal(fightCredit(bot, t + 2200 + FIGHT_ON_GAP_MS + 1), 0);
  markFight(bot, t + 9000, 2);
  assert.equal(fightCredit(bot, t + 9500), 0);
});
