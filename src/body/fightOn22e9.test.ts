// Round 22e9 (docs/phases/22e9.md; 22e7's open point 5): the fight-on credit read just after a kill. The read that opens the next
// defend comes before the next mark (no melee reaction current between the two defends), so the line credited the fresh foe with
// the dead one's strikes; the fix (fightOnKnobs.freshCredit) gives no credit while the foes at hand differ in number from the
// last mark's.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { FIGHT_ON_GAP_MS, fightCredit, fightOnKnobs, fightOnRead, forgetFight, markFight, type FightOnState } from "./fightOn";

/** 19c's kit (z19c-s3's: a stone sword, an iron chestplate's 6 points, a shield) on easy, the fight under way. */
const kit19c = (over: Partial<FightOnState> = {}): FightOnState => ({
  health: 10,
  hostiles: [
    { name: "zombie", distance: 0.8 },
    { name: "zombie", distance: 1.6 }
  ],
  shooterSees: false,
  spawnerNear: false,
  weapon: "stone_sword",
  shield: true,
  armour: 6,
  difficulty: "easy",
  fighting: true,
  hurting: false,
  ...over
});
const one = [{ name: "zombie", distance: 0.8 }];

/** A fight with `foes` at hand marked from `from` to `to` at the reflexes' pace (a mark each 250 ms, always within the gap). */
function marked(bot: Bot, from: number, to: number, foes: number): void {
  for (let t = from; t <= to; t += 250) markFight(bot, t, foes);
}

test("22e9 fightCredit: after a kill, before the next mark, the line credits the dead foe's strikes, the fix none", () => {
  const bot = {} as Bot;
  const t = 2_000_000;
  // Three at hand for 5 s; the first killed at t + 5100, the next defend's read at t + 5300 with two at hand, no mark between.
  marked(bot, t, t + 5000, 3);
  assert.equal(fightCredit(bot, t + 5300, 2, false), 5, "the line: the stale credit (the dead zombie's 5 s)");
  assert.equal(fightCredit(bot, t + 5300, 2, true), 0, "the fix: a kill not yet marked restarts the credit");
  // The same foes at hand: the credit as before in both.
  assert.equal(fightCredit(bot, t + 5300, 3, false), 5);
  assert.equal(fightCredit(bot, t + 5300, 3, true), 5);
  // One more at hand, not yet marked: the fix none either.
  assert.equal(fightCredit(bot, t + 5300, 4, true), 0);
  // The next mark sees the two: both arms count from it.
  markFight(bot, t + 5400, 2);
  assert.equal(fightCredit(bot, t + 6500, 2, false), 1);
  assert.equal(fightCredit(bot, t + 6500, 2, true), 1);
  // The count unknown (no body to read it from): as before.
  assert.equal(fightCredit(bot, t + 6500, undefined, true), 1);
  // No fight under way: none.
  assert.equal(fightCredit(bot, t + 5400 + FIGHT_ON_GAP_MS + 1, 2, false), 0);
  forgetFight(bot);
});

test("22e9 fightOnRead in 19c's kit: after a kill, the stale credit opens a defend the fresh foes' need refuses", () => {
  const bot = {} as Bot;
  const t = 3_000_000;
  marked(bot, t, t + 5000, 3);
  const stale = fightCredit(bot, t + 5300, 2, false);
  const fresh = fightCredit(bot, t + 5300, 2, true);
  // Two fresh zombies at 10 (the line's bar 12): on with the dead one's strikes (need 8.7), off without (14.1).
  const line2 = fightOnRead(kit19c({ credit: stale }), true);
  assert.equal(line2.on, true);
  if (line2.on) assert.equal(line2.need, 8.7);
  const fix2 = fightOnRead(kit19c({ credit: fresh }), true);
  assert.equal(fix2.on, false);
  if (!fix2.on) assert.match(fix2.why, /health 10 under the 14\.1 the fight needs$/);
  // One fresh zombie at 6 (the line's bar 8): 4.7 with the stale credit, 7.4 without.
  const line1 = fightOnRead(kit19c({ health: 6, hostiles: one, credit: stale }), true);
  assert.equal(line1.on, true);
  if (line1.on) assert.equal(line1.need, 4.7);
  const fix1 = fightOnRead(kit19c({ health: 6, hostiles: one, credit: fresh }), true);
  assert.equal(fix1.on, false);
  if (!fix1.on) assert.match(fix1.why, /under the 7\.4 the fight needs/);
  // 22e7's heldC rep 3: one fresh zombie at 7.9 is over both needs: on either way (the defect decided no rep there).
  assert.equal(fightOnRead(kit19c({ health: 7.9, hostiles: one, credit: stale }), true).on, true);
  assert.equal(fightOnRead(kit19c({ health: 7.9, hostiles: one, credit: fresh }), true).on, true);
  forgetFight(bot);
});

test("22e9 fightOnRead in full iron (22e's drill kit): the bands where the stale credit decides", () => {
  const iron = (over: Partial<FightOnState>): FightOnState => kit19c({ weapon: "iron_sword", armour: 15, ...over });
  // Two fresh zombies: 6.3 with the dead one's strikes (3 and more credited), 8.5 without.
  const stale2 = fightOnRead(iron({ health: 7.5, credit: 5 }), true);
  assert.equal(stale2.on, true);
  if (stale2.on) assert.equal(stale2.need, 6.3);
  assert.equal(fightOnRead(iron({ health: 7.5, credit: 0 }), true).on, false);
  // One fresh zombie: 4.4 and 5.5.
  assert.equal(fightOnRead(iron({ health: 5, hostiles: one, credit: 5 }), true).on, true);
  assert.equal(fightOnRead(iron({ health: 5, hostiles: one, credit: 0 }), true).on, false);
});

test("22e9 fightOnKnobs.freshCredit: on by default (FRESHCREDIT22E9=off: the line)", () => {
  if (process.env.FRESHCREDIT22E9 === undefined) assert.equal(fightOnKnobs.freshCredit, true);
  // The default `fresh` is the knob.
  const bot = {} as Bot;
  const t = 4_000_000;
  marked(bot, t, t + 3000, 3);
  assert.equal(fightCredit(bot, t + 3100, 2), fightOnKnobs.freshCredit ? 0 : 3);
  forgetFight(bot);
});
