// Round 14s3 (docs/phases/14s3.md), the second part: the owner's word on the model's crafts (2026-11-30):
// a program's mc.craft leaves out only what the body itself made of that item after the state the model last saw and before
// the program ran (craftWindow.ts, craftWindowKnobs.skip; off: the line). On z14j-s1's numbers (line a1f6ae18, server 1):
// the smelt's result at 45.29 min (43 ingots, no iron armour), the body's early_gear at 45.30 to 45.44 (the chestplate, the
// boots, the leggings, the helmet, each made and worn), the model's program at 45.54 (a helmet, a chestplate, leggings,
// boots, a sword, a bucket).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { blindSkip, craftWindowKnobs, forgetCraftWindow, noteBodyCraft, noteView, takeBlind, type BodyMade } from "./craftWindow";

const MIN = 60_000;
const at = (minutes: number): number => Math.round(minutes * MIN);

/** A bot for the book (a WeakMap key; nothing else read). */
function botOf(): Bot {
  return {} as Bot;
}

function withKnob<T>(on: boolean, run: () => T): T {
  const was = craftWindowKnobs.skip;
  craftWindowKnobs.skip = on;
  try {
    return run();
  } finally {
    craftWindowKnobs.skip = was;
  }
}

/** z14j-s1's book at 45.54 min: the view at 45.29, the body's four pieces after it. */
function z14j(): Bot {
  const bot = botOf();
  noteView(bot, at(45.29));
  noteBodyCraft(bot, "iron_chestplate", 1, at(45.31));
  noteBodyCraft(bot, "iron_boots", 1, at(45.36));
  noteBodyCraft(bot, "iron_leggings", 1, at(45.4));
  noteBodyCraft(bot, "iron_helmet", 1, at(45.44));
  return bot;
}

test("14s3 the knob's default: on (the fix)", () => {
  assert.equal(craftWindowKnobs.skip, true);
});

test("14s3 z14j-s1 at 45.54 min: the helmet and the chestplate the body made after the model's view are left out; the line crafts them again", () => {
  const bot = z14j();
  withKnob(true, () => {
    // Each worn (carried 1), each asked once.
    assert.deepEqual(takeBlind(bot, "iron_helmet", 1, 1), { skip: 1, words: "the body made 1 iron_helmet since your last view: 1 skipped, 0 crafted" });
    assert.deepEqual(takeBlind(bot, "iron_chestplate", 1, 1), { skip: 1, words: "the body made 1 iron_chestplate since your last view: 1 skipped, 0 crafted" });
    assert.equal(takeBlind(bot, "iron_leggings", 1, 1)?.skip, 1);
    assert.equal(takeBlind(bot, "iron_boots", 1, 1)?.skip, 1);
    // The sword and the bucket the body had not made: as asked.
    assert.equal(takeBlind(bot, "iron_sword", 1, 0), null);
    assert.equal(takeBlind(bot, "bucket", 1, 0), null);
  });
  assert.equal(withKnob(false, () => takeBlind(z14j(), "iron_helmet", 1, 1)), null, "the line: crafted again");
});

test("14s3 the ingots: 43 less the body's 24 and the model's 13 again: 6 on the line; 19 with the fix, for the sword and the reserve", () => {
  const body = 8 + 4 + 7 + 5;
  const model = { iron_helmet: 5, iron_chestplate: 8 };
  assert.equal(43 - body - model.iron_helmet - model.iron_chestplate, 6);
  const bot = z14j();
  const crafted = withKnob(true, () => Object.entries(model).reduce((n, [item, cost]) => n + ((takeBlind(bot, item, 1, 1)?.skip ?? 0) > 0 ? 0 : cost), 0));
  assert.equal(43 - body - crafted, 19);
});

test("14s3 what the model saw already carried and asks for again is crafted as asked (the owner: 'it stays possible')", () => {
  const bot = botOf();
  noteBodyCraft(bot, "iron_helmet", 1, at(45.44));
  noteView(bot, at(45.5)); // the model's view shows the helmet worn
  withKnob(true, () => assert.equal(takeBlind(bot, "iron_helmet", 1, 1), null));
});

test("14s3 more asked than the body made: the rest crafted; each made taken off once; nothing carried any more: nothing left out", () => {
  withKnob(true, () => {
    const bot = z14j();
    assert.deepEqual(takeBlind(bot, "iron_helmet", 2, 1), { skip: 1, words: "the body made 1 iron_helmet since your last view: 1 skipped, 1 crafted" });
    assert.equal(takeBlind(bot, "iron_helmet", 1, 2), null, "the same program's second craft: as asked");
    assert.equal(takeBlind(z14j(), "iron_chestplate", 1, 0), null, "the body's chestplate not carried any more (lost, thrown): crafted");
  });
});

test("14s3 no view yet (a run's first program): nothing left out; a later view drops what came before it", () => {
  withKnob(true, () => {
    const bot = botOf();
    noteBodyCraft(bot, "shield", 1, at(10));
    assert.equal(takeBlind(bot, "shield", 1, 1), null);
    noteView(bot, at(11));
    noteBodyCraft(bot, "shield", 1, at(12));
    assert.equal(takeBlind(bot, "shield", 1, 2)?.skip, 1);
    forgetCraftWindow(bot);
    assert.equal(takeBlind(bot, "shield", 1, 2), null);
  });
});

test("14s3 the window's arithmetic (pure): the made after the view, at most what is asked and what is carried", () => {
  const made: BodyMade[] = [
    { item: "iron_helmet", count: 1, at: 100, left: 1 },
    { item: "iron_helmet", count: 1, at: 300, left: 1 },
    { item: "iron_helmet", count: 1, at: 400, left: 0 },
    { item: "shield", count: 1, at: 350, left: 1 }
  ];
  assert.deepEqual(blindSkip(made, "iron_helmet", 200, 3, 5), { made: 1, skip: 1 });
  assert.deepEqual(blindSkip(made, "iron_helmet", 50, 3, 5), { made: 2, skip: 2 });
  assert.deepEqual(blindSkip(made, "iron_helmet", 50, 1, 5), { made: 2, skip: 1 });
  assert.deepEqual(blindSkip(made, "iron_helmet", 50, 3, 1), { made: 2, skip: 1 });
  assert.deepEqual(blindSkip(made, "iron_helmet", 0, 3, 5), { made: 0, skip: 0 });
});
