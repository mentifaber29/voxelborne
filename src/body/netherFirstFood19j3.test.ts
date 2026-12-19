// 19j3: the first way into the Nether kept on disk per world and bot (netherFirstFood.ts keepNetherBook, the record a
// NetherRecord here, a fake one; the file itself: brain/memory/netherRecord19j3.test.ts), and the FOOD AHEAD line that names the
// first way in's 40 also while a piece of the set other than the food is missing (render.ts foodAheadLine,
// foodAheadLineKnobs.early). The owner's word of 2026-12-04 on 19j2's questions 1 and 3. Pure, no server
// (docs/phases/19j3.md).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { foodAheadLine, foodAheadLineKnobs, renderObservation } from "../brain/render";
import { fakeObservation } from "../brain/testing/fakeBody";
import { setEndRun } from "./bowLock";
import { firstNetherFoodKnobs, firstWayWords, keepNetherBook, netherEnteredOf, netherFoodGateOf, type NetherRecord } from "./netherFirstFood";
import { aheadWords, foodAheadFor } from "./netherOut";
import type { Observation } from "./observe";

/** A record in memory: `entered` as on disk, the writes counted. */
function fakeRecord(entered = false): NetherRecord & { writes: number } {
  const r = {
    file: "nether.Bot.json",
    writes: 0,
    on: entered,
    entered: () => r.on,
    enter: () => {
      r.writes += 1;
      r.on = true;
    }
  };
  return r;
}

/** A bot in `dimension`, its dimension turned by the "game" event as mineflayer does; the End run's mode on. */
function fakeBot(dimension = "overworld"): Bot & EventEmitter {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  Object.assign(bot, { game: { dimension }, inventory: { slots: new Array(46).fill(null) } });
  setEndRun(bot, true);
  return bot;
}

const turn = (bot: Bot & EventEmitter, dimension: string): void => {
  (bot as unknown as { game: { dimension: string } }).game.dimension = dimension;
  bot.emit("game");
};

test("19j3 the book kept on disk: written at the first way in, read by a new bot object (a restart): 16, not 40", () => {
  const record = fakeRecord();
  const first = fakeBot();
  keepNetherBook(first, record);
  assert.equal(netherFoodGateOf(first), 40, "never in the Nether, the record empty");
  assert.equal(record.writes, 0);
  turn(first, "the_nether");
  assert.equal(record.writes, 1, "written as the dimension turned to the Nether");
  turn(first, "overworld");
  turn(first, "the_nether");
  assert.equal(record.writes, 1, "once");
  // The restart: a new process, a new bot object, the same world and bot's record.
  const again = fakeBot();
  assert.equal(netherFoodGateOf(again), 40, "before the brain hands the record over: this process's book alone");
  keepNetherBook(again, record);
  assert.equal(netherEnteredOf(again), true);
  assert.equal(netherFoodGateOf(again), 16, "the later way in");
  // Without a record (a fresh eval memory, a store in memory): 40.
  const fresh = fakeBot();
  keepNetherBook(fresh, null);
  assert.equal(netherFoodGateOf(fresh), 40);
});

test("19j3 a book that was in before the record came (this process) writes it; a bot that starts in the Nether writes it; the knob off keeps nothing", () => {
  const was = fakeBot();
  assert.equal(netherFoodGateOf(was), 40, "the book watched from the first read on (the first observation, observe.ts)");
  turn(was, "the_nether");
  turn(was, "overworld");
  const record = fakeRecord();
  keepNetherBook(was, record);
  assert.equal(record.writes, 1);
  const there = fakeBot("the_nether");
  const r2 = fakeRecord();
  keepNetherBook(there, r2);
  assert.equal(r2.writes, 1);
  // The knob off (the line): a record that says the bot was in is not read, a way in is not written.
  firstNetherFoodKnobs.disk = false;
  try {
    const off = fakeBot();
    keepNetherBook(off, fakeRecord(true));
    assert.equal(netherFoodGateOf(off), 40, "the line: 40 after a restart");
    const r3 = fakeRecord();
    keepNetherBook(off, r3);
    turn(off, "the_nether");
    assert.equal(r3.writes, 0);
    assert.equal(netherFoodGateOf(off), 16, "this process's book as before");
  } finally {
    firstNetherFoodKnobs.disk = true;
  }
});

const kitWorn = { head: "iron_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
const kitItems = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, iron_sword: 1, iron_pickaxe: 1, shield: 3, oak_boat: 2, cobblestone: 16, coal: 4, iron_ingot: 12 };

function obs(items: Record<string, number>, extra: Partial<Observation> = {}): Observation {
  return { dimension: "overworld", position: { x: 0, y: 64, z: 0 }, armor: { ...kitWorn, offhand: "shield" }, inventory: items, blocks: [], ...extra } as unknown as Observation;
}

const EARLY = (meals: string, raw = ""): string =>
  `FOOD AHEAD: ${meals} meals carried${raw}, the rest of the Nether set still to make: ${firstWayWords(40)}. Get the food early, by day at the surface before you go below ground again (mc.gatherFood(): with no meals given it stops at 64), so that the 40 are there when the set stands.`;

test("19j3 the FOOD AHEAD line names the 40 with a piece of the set missing too (z20c-s3 at 36.0 min: no iron armour, no shield, no boat, 23 meals), from the first pickaxe on", () => {
  const early = { stone_pickaxe: 1, stone_sword: 1, crafting_table: 1, cooked_beef: 23, beef: 2, coal: 6 };
  const bare = { head: null, chest: null, legs: null, feet: null, offhand: null };
  assert.equal(foodAheadLine(obs(early, { netherFoodGate: 40, armor: bare } as Partial<Observation>)), EARLY("23", " and 2 raw"));
  assert.equal(foodAheadLine(obs({ ...kitItems, shield: 0, cooked_beef: 22 }, { netherFoodGate: 40, armor: { ...kitWorn, offhand: null } } as Partial<Observation>)), EARLY("22"), "only the shield short");
  assert.equal(foodAheadLine(obs({ wooden_pickaxe: 1 }, { netherFoodGate: 40, armor: bare } as Partial<Observation>)), EARLY("0"), "nothing yet but the pickaxe");
  assert.equal(foodAheadLine(obs({ oak_log: 3, cooked_beef: 2 }, { netherFoodGate: 40, armor: bare } as Partial<Observation>)), "", "before the first pickaxe: none (8z)");
  assert.equal(foodAheadLine(obs({ ...early, cooked_beef: 40 }, { netherFoodGate: 40, armor: bare } as Partial<Observation>)), "", "40 carried");
  assert.equal(foodAheadLine(obs({ ...early, beef: 20 }, { netherFoodGate: 40, armor: bare } as Partial<Observation>)), "", "the raw covers it: the COOKING line says it");
  assert.equal(foodAheadLine(obs(early, { armor: bare } as Partial<Observation>)), "", "the gate's 16 (a later way in, outside the End run): none");
  assert.equal(foodAheadLine(obs(early, { netherFoodGate: 40, armor: bare, dimension: "the_nether" } as Partial<Observation>)), "", "the Nether");
  // All of the set but the food: 19j2's words as they were.
  // night1 (render.ts inGearAtNight): the kit worn with its shield is full gear: no "by day".
  assert.equal(
    foodAheadLine(obs({ ...kitItems, cooked_beef: 22 }, { netherFoodGate: 40 })),
    `FOOD AHEAD: 22 meals carried, and all of the Nether set but the food: ${firstWayWords(40)}. Get them first, in one go, before you go down to cast the portal or to it (in full gear the night is no reason to wait for the day: mc.gatherFood() hunts on at night then; with no meals given it stops at 64).`
  );
  // 19j's number first, as before.
  const a = foodAheadFor({ way: 680, rods: 4, pearls: 0 })!;
  assert.match(foodAheadLine(obs(early, { netherFoodGate: 40, armor: bare, foodAhead: a } as Partial<Observation>)), new RegExp(`^FOOD AHEAD: 23 meals carried; ${aheadWords(a).replace(/[()]/g, "\\$&")}`));
  // The knob off: the line (none while a piece is missing).
  foodAheadLineKnobs.early = false;
  try {
    assert.equal(foodAheadLine(obs(early, { netherFoodGate: 40, armor: bare } as Partial<Observation>)), "");
  } finally {
    foodAheadLineKnobs.early = true;
  }
});

test("19j3 the observation: the early FOOD AHEAD line after FOOD LOW, in every result's 'Now:'", () => {
  const o = fakeObservation({ inventory: { stone_pickaxe: 1, stone_sword: 1, cooked_beef: 3 }, netherFoodGate: 40 });
  const text = renderObservation(o);
  const lines = text.split("\n");
  const low = lines.findIndex((l) => l.startsWith("FOOD LOW:"));
  const ahead = lines.findIndex((l) => l.startsWith("FOOD AHEAD:"));
  assert.ok(low >= 0 && ahead === low + 1, text);
  assert.equal(lines[ahead], EARLY("3"));
  foodAheadLineKnobs.early = false;
  try {
    assert.ok(!renderObservation(o).includes("FOOD AHEAD"), "the line: none");
  } finally {
    foodAheadLineKnobs.early = true;
  }
});
