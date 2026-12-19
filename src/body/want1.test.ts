// Round want1 (docs/phases/want1.md): the raw iron the body smelted in the model's blind spot counts as carried for
// mc.stripMine's want of iron (smeltWindow.ts, smeltWindowKnobs.count; off: the line). On the numbers of tobycm9's run 13
// (vb-tobycm9-13-toby, 2026-12-15): the strip mine's result at 62.45 min (6 raw iron, 3 ingots, the iron armour, an iron
// pickaxe and sword, 3 shields, a water bucket, a flint and steel), the model's call written then (want iron 7), the cook
// watcher's 6 raw iron into a furnace at 62.50 and out as ingots at 63.63, the program's start at 63.67 (no raw iron, 9
// ingots): the line looked for 7 raw iron more and took 14.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { noteView } from "./craftWindow";
import { ironWantFloor } from "./ironBudget";
import { forgetSmeltWindow, noteBodySmelt, smeltWindowKnobs, smeltedUnseen, unseenSmelt } from "./smeltWindow";
import { withIronFloor, withUnseenSmelt } from "./stripMine";

const MIN = 60_000;
const at = (minutes: number): number => Math.round(minutes * MIN);

/** A bot for the books (a WeakMap key; nothing else read). */
function botOf(): Bot {
  return {} as Bot;
}

/** Run 13's inventory at the program's start (63.67 min), armour worn counted as carried; `raw` and `ingots` as given. */
function run13(raw: number, ingots: number): Record<string, number> {
  return {
    iron_helmet: 1,
    iron_chestplate: 1,
    iron_leggings: 1,
    iron_boots: 1,
    iron_pickaxe: 1,
    iron_sword: 1,
    stone_pickaxe: 1,
    shield: 3,
    water_bucket: 1,
    flint_and_steel: 1,
    coal: 13,
    cobblestone: 186,
    crafting_table: 1,
    cooked_beef: 15,
    ...(raw > 0 ? { raw_iron: raw } : {}),
    iron_ingot: ingots
  };
}

test("want1 run 13's floor: 7 at the view (6 raw, 3 ingots), 1 at the program's start (0 raw, 9 ingots)", () => {
  assert.equal(ironWantFloor(run13(6, 3)), 7);
  assert.equal(ironWantFloor(run13(0, 9)), 1);
});

test("want1 the line on run 13's start: want iron 7 stays 7 (the floor is 1), 7 raw iron more to dig", () => {
  assert.deepEqual(withIronFloor({ iron: 7 }, run13(0, 9)), { iron: 7 });
  assert.deepEqual(withUnseenSmelt({ iron: 7 }, run13(0, 9), 0), { want: { iron: 7 }, less: 7 });
});

test("want1 the fix on run 13's start: the 6 the body smelted count, on till 1 raw iron is carried", () => {
  assert.deepEqual(withUnseenSmelt({ iron: 7 }, run13(0, 9), 6), { want: { iron: 1 }, less: 1 });
});

test("want1 the floor still holds: fewer ingots carried than the reserve's, the floor wins over the iron asked less the smelted", () => {
  // 3 ingots, the body smelted 6 that went elsewhere (a death, a chest): the floor is 7, the want 7.
  assert.deepEqual(withUnseenSmelt({ iron: 7 }, run13(0, 3), 6), { want: { iron: 7 }, less: 1 });
});

test("want1 all of it smelted and the reserve in hand: no iron left to dig (the call ends at once, stripMine.ts)", () => {
  assert.deepEqual(withUnseenSmelt({ iron: 6, coal: 4 }, run13(0, 12), 6), { want: { iron: 0, coal: 4 }, less: 0 });
  assert.deepEqual(withUnseenSmelt({ iron: 4 }, run13(0, 12), 6), { want: { iron: 0 }, less: 0 });
});

test("want1 no iron asked: nothing counted, the want as asked", () => {
  assert.deepEqual(withUnseenSmelt({ gold: 4 }, run13(0, 9), 6), { want: { gold: 4 }, less: 0 });
  assert.deepEqual(withUnseenSmelt({ lava: true }, run13(0, 9), 6), { want: { lava: true }, less: 0 });
});

test("want1 the book: puts and takes after the view, never below 0, none before a first view", () => {
  assert.equal(unseenSmelt([{ at: at(62.5), n: 6 }], 0), 0);
  assert.equal(unseenSmelt([{ at: at(62.5), n: 6 }], at(62.45)), 6);
  assert.equal(unseenSmelt([{ at: at(62.4), n: 6 }], at(62.45)), 0);
  assert.equal(unseenSmelt([{ at: at(62.5), n: 6 }, { at: at(62.6), n: -2 }], at(62.45)), 4);
  assert.equal(unseenSmelt([{ at: at(62.5), n: -3 }], at(62.45)), 0);
});

test("want1 run 13's book: the view at 62.45, the cook watcher's 6 at 62.50: 6 for the program; the next view: none", () => {
  const bot = botOf();
  forgetSmeltWindow(bot);
  noteView(bot, at(62.45));
  noteBodySmelt(bot, 6, at(62.5));
  assert.equal(smeltedUnseen(bot), 6);
  const was = smeltWindowKnobs.count;
  smeltWindowKnobs.count = false;
  try {
    assert.equal(smeltedUnseen(bot), 0, "the knob off: the line");
  } finally {
    smeltWindowKnobs.count = was;
  }
  noteView(bot, at(66.8));
  assert.equal(smeltedUnseen(bot), 0);
  noteBodySmelt(bot, 5, at(67));
  noteBodySmelt(bot, -5, at(67.2));
  assert.equal(smeltedUnseen(bot), 0, "put in and taken back unsmelted: nothing");
});

test("want1 no view yet (a run's first program): what the body smelted is not counted", () => {
  const bot = botOf();
  noteBodySmelt(bot, 6, at(1));
  assert.equal(smeltedUnseen(bot), 0);
});
