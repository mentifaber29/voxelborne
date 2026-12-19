// Round 25f2 (docs/phases/25f2.md, roomFood.ts): the owner's answers of 2026-12-10 on 25f's food rule. A lying
// ender pearl beats one meal in a full inventory with nothing else to spare (foodForPearl, makeRoom.ts bodyThrow): a food
// stack of exactly one item, of any kind (the coordinator's word after the review), never a larger stack: with none the pearl
// is left lying; and only for the pearl. And food never goes into a chest in the End run: mc.deposit refuses it
// before anything is moved (depositFoodRefused, storage.ts deposit), the stash of a leaving sub-agent keeps it carried.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { setEndRun } from "./bowLock";
import { Mutex, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { forgetRoom, makeRoom } from "./makeRoom";
import { setRoomAdvisor, type RoomAdvisor, type RoomAnswer } from "./roomChoice";
import { END_RUN_DEPOSIT_WHY, depositFoodRefused, foodForPearl, roomFoodKnobs } from "./roomFood";
import { deposit } from "./storage";
import { fakeRoomBot, type Piece } from "./testing/z22aRoom";
import { Z25F_WORN } from "./testing/z25fRoom";

/* eslint-disable @typescript-eslint/no-require-imports */
const data = require("minecraft-data")("1.21.11") as { itemsByName: Record<string, { id: number; name: string; stackSize: number }>; foodsByName: Record<string, unknown> };
/* eslint-enable @typescript-eslint/no-require-imports */

function ctxOf(bot: Bot, events: string[] = []): ActionContext {
  return { bot, signal: new AbortController().signal, hand: new Mutex(), activity: { fighting: false }, report: (e) => events.push(e.type === "reflex" ? `${e.name}: ${e.detail}` : e.type) };
}

function model(answer: RoomAnswer): RoomAdvisor {
  return { advise: async () => ({ answer, ms: 5, inputTokens: 2000, outputTokens: 60 }) };
}

/** 36 stacks: food and the base kit's things only (roomFood25f.test.ts's FOOD_FULL), nothing leastNeeded may spare. */
const FOOD_FULL: Piece[] = [
  [9, "cooked_beef", 64], [10, "cooked_beef", 64], [11, "cooked_porkchop", 64], [12, "cooked_porkchop", 40], [13, "cooked_chicken", 33], [14, "cooked_mutton", 20],
  [15, "bread", 12], [16, "baked_potato", 30], [17, "carrot", 18], [18, "apple", 5], [19, "sweet_berries", 55], [20, "beef", 9], [21, "porkchop", 4], [22, "mutton", 7],
  [23, "chicken", 3], [24, "rabbit", 2], [25, "potato", 11], [26, "cod", 5], [27, "salmon", 4], [28, "cooked_cod", 6], [29, "cooked_salmon", 6], [30, "golden_carrot", 3],
  [31, "melon_slice", 22], [32, "dried_kelp", 16], [33, "pumpkin_pie", 2], [34, "cookie", 8], [35, "glow_berries", 9], [36, "iron_pickaxe", 1, "250/250"],
  [37, "stone_pickaxe", 1, "131/131"], [38, "iron_sword", 1, "250/250"], [39, "water_bucket", 1], [40, "coal", 16], [41, "furnace", 1], [42, "crafting_table", 1],
  [43, "oak_log", 24], [44, "shield", 1, "336/336"]
];
/** Meals only, no raw food: the cooked meat, a stack of one cooked rabbit among them. */
const MEALS_FULL: Piece[] = FOOD_FULL.map(([slot, name, count, uses]): Piece => (slot >= 20 && slot <= 27 ? [slot, slot === 24 ? "cooked_rabbit" : "cooked_beef", slot === 24 ? 1 : 30] : [slot, name, count, ...(uses ? [uses] : [])] as Piece));

test("25f2 pearl over food (pure): only a lying ender pearl, only a food stack of one item (raw meat as the meal it cooks into, a golden apple last), none of more; the knob", () => {
  assert.equal(roomFoodKnobs.pearl, true);
  const stacks = FOOD_FULL.map(([slot, name, count]) => ({ slot, name, count }));
  // No food stack of one (the smallest is 2 rabbits): nothing goes, the pearl is left lying.
  assert.equal(foodForPearl(stacks, ["ender_pearl"]), null, "no stack of one: the pearl is left lying");
  const meals = MEALS_FULL.map(([slot, name, count]) => ({ slot, name, count }));
  const one = foodForPearl(meals, ["minecraft:ender_pearl"]);
  assert.deepEqual(one && { slot: one.slot, name: one.name, count: one.count }, { slot: 24, name: "cooked_rabbit", count: 1 }, "one meal: the stack of one");
  assert.match(one?.why ?? "", /^a lying ender pearl beats one meal: a food stack of one \(cooked_rabbit\), with nothing else to spare/);
  // A raw meat of one goes too, any kind, worth the meal it cooks into: a raw beef is a cooked beef (1), not 0.
  const rabbit = foodForPearl(FOOD_FULL.map(([slot, name, count]) => ({ slot, name, count: slot === 24 ? 1 : count })), ["ender_pearl"]);
  assert.deepEqual(rabbit && { name: rabbit.name, count: rabbit.count }, { name: "rabbit", count: 1 });
  assert.equal(foodForPearl([{ slot: 9, name: "beef", count: 1 }, { slot: 10, name: "cookie", count: 1 }], ["ender_pearl"])?.name, "cookie", "a cookie (0.4) before a raw beef (1)");
  assert.equal(foodForPearl([{ slot: 9, name: "cooked_beef", count: 1 }, { slot: 10, name: "beef", count: 1 }], ["ender_pearl"])?.name, "cooked_beef", "equals: the first slot");
  assert.equal(foodForPearl([{ slot: 9, name: "carrot", count: 1 }, { slot: 10, name: "potato", count: 1 }], ["ender_pearl"])?.name, "carrot", "a raw potato is a baked one (1)");
  assert.equal(foodForPearl([{ slot: 9, name: "golden_apple", count: 1 }, { slot: 10, name: "cooked_beef", count: 1 }], ["ender_pearl"])?.name, "cooked_beef", "a golden apple last");
  assert.equal(foodForPearl([{ slot: 9, name: "golden_apple", count: 1 }], ["ender_pearl"])?.name, "golden_apple", "any kind: alone it goes");
  // Of more than one item never: 2 berries (0.8 meals) stay, the one cooked beef goes; a stack of 2 alone, nothing.
  assert.equal(foodForPearl([{ slot: 9, name: "cooked_beef", count: 1 }, { slot: 10, name: "sweet_berries", count: 2 }], ["ender_pearl"])?.name, "cooked_beef");
  assert.equal(foodForPearl([{ slot: 9, name: "sweet_berries", count: 2 }, { slot: 10, name: "cooked_beef", count: 64 }], ["ender_pearl"]), null);
  // Not for a rod, an eye or any other wish; nothing that is no food (a bucket of fish, a block of one); the knob off: the 25f line.
  for (const wanted of [["blaze_rod"], ["ender_eye"], ["beef"], []]) assert.equal(foodForPearl(meals, wanted), null, JSON.stringify(wanted));
  assert.equal(foodForPearl([{ slot: 9, name: "cobblestone", count: 1 }, { slot: 10, name: "cod_bucket", count: 1 }], ["ender_pearl"]), null);
  assert.equal(foodForPearl(meals, ["ender_pearl"], undefined, false), null);
});

test("25f2 pearl over food: a full inventory of food and kit, the model naming only food: a pearl's room throws a food stack of one (cooked or raw), none of more; a rod's throws none; the line (pearl off) none", async () => {
  const run = async (pieces: Piece[], wanted: string, on = true): Promise<{ tossed: string[]; freeAfter: number; reason: string; skipped?: string }> => {
    const { bot, tossed } = fakeRoomBot(pieces, Z25F_WORN, "overworld");
    forgetRoom(bot);
    setRoomAdvisor(bot, model({ items: [{ item: "cooked_beef", count: 64 }], reason: "far beyond the 64 meals" }));
    roomFoodKnobs.pearl = on;
    try {
      const made = await makeRoom(ctxOf(bot), { asking: `pick up a ${wanted}`, wanted: [wanted], must: true, want: 1 });
      return { tossed, freeAfter: made.freeAfter, reason: made.reason, ...(made.skipped ? { skipped: made.skipped } : {}) };
    } finally {
      roomFoodKnobs.pearl = true;
      setRoomAdvisor(bot, null);
    }
  };
  const none = await run(FOOD_FULL, "ender_pearl");
  assert.deepEqual(none.tossed, [], "no food stack of one: the pearl is left lying");
  assert.match(none.skipped ?? "", /nothing the kit can spare to throw$/);
  const meal = await run(MEALS_FULL, "ender_pearl");
  assert.deepEqual(meal.tossed, ["cooked_rabbit 1"], "one meal");
  assert.equal(meal.freeAfter, 1);
  assert.match(meal.reason, /^the body's own throw \(the model named only food, never thrown out \(cooked_beef\)\): a lying ender pearl beats one meal: a food stack of one \(cooked_rabbit\)/);
  const RAW_ONE: Piece[] = FOOD_FULL.map(([slot, name, count, uses]): Piece => (slot === 24 ? [slot, name, 1] : [slot, name, count, ...(uses ? [uses] : [])] as Piece));
  const raw = await run(RAW_ONE, "ender_pearl");
  assert.deepEqual(raw.tossed, ["rabbit 1"], "a raw meat of one goes too");
  const rod = await run(RAW_ONE, "blaze_rod");
  assert.deepEqual(rod.tossed, [], "a rod never beats food, not even one meal");
  assert.match(rod.skipped ?? "", /nothing the kit can spare to throw$/);
  const line = await run(MEALS_FULL, "ender_pearl", false);
  assert.deepEqual(line.tossed, [], "25f's line: no food for the pearl");
});

test("25f2 End-run deposit (pure): in the End run the food the room keeps (meals, raw meat, edible not risky) is refused; outside it nothing; the knob", () => {
  assert.equal(roomFoodKnobs.deposit, true);
  const edible = (n: string): boolean => !!data.foodsByName[n];
  const names = ["cooked_beef", "beef", "sweet_berries", "potato", "rotten_flesh", "cod_bucket", "cobblestone", "blaze_rod", "golden_apple"];
  assert.deepEqual(depositFoodRefused(names, true, edible), ["cooked_beef", "beef", "sweet_berries", "potato", "golden_apple"]);
  assert.deepEqual(depositFoodRefused(names, false, edible), []);
  assert.deepEqual(depositFoodRefused(names, true, edible, false), []);
});

/** A bot with the game's registry and `items` carried (no chest near: a deposit that passes its checks fails at the chest). */
function depositBot(items: Record<string, number>): Bot {
  const slots: Array<{ name: string; count: number; type: number; slot: number } | null> = new Array(46).fill(null);
  let slot = 9;
  for (const [name, count] of Object.entries(items)) slots[slot] = { name, count, type: data.itemsByName[name].id, slot: slot++ };
  return { registry: data, inventory: { slots, items: () => slots.filter(Boolean) }, entity: { position: { x: 0.5, y: 64, z: 0.5 } }, entities: {}, game: { dimension: "minecraft:overworld" }, findBlocks: () => [], findBlock: () => null, blockAt: () => null } as unknown as Bot;
}

async function codeOf(p: Promise<unknown>): Promise<{ code: string; message: string }> {
  try {
    await p;
    return { code: "none", message: "" };
  } catch (error) {
    return error instanceof ActionError ? { code: error.code, message: error.message } : { code: "other", message: String(error) };
  }
}

test("25f2 End-run deposit: mc.deposit refuses food in the End run before anything is moved, with the reason; outside the End run the deposit goes on as before", async () => {
  const bot = depositBot({ cooked_beef: 20, beef: 5, cobblestone: 64 });
  setEndRun(bot, true);
  try {
    const refused = await codeOf(deposit(ctxOf(bot), { cobblestone: 32, cooked_beef: 10, beef: "all" }));
    assert.equal(refused.code, "invalid_argument");
    assert.equal(refused.message, `cannot deposit cooked_beef, beef: ${END_RUN_DEPOSIT_WHY}; nothing was moved`);
    // Food the bot does not carry is refused for the rule too (the reason the model reads first).
    assert.match((await codeOf(deposit(ctxOf(bot), { bread: 3 }))).message, /^cannot deposit bread: food never goes into a chest in the End run/);
    // No food named: on to the chest as before (none near here).
    assert.notEqual((await codeOf(deposit(ctxOf(bot), { cobblestone: 32 }))).code, "invalid_argument");
    // The knob off: the line.
    roomFoodKnobs.deposit = false;
    assert.notEqual((await codeOf(deposit(ctxOf(bot), { cooked_beef: 10 }))).code, "invalid_argument");
  } finally {
    roomFoodKnobs.deposit = true;
    setEndRun(bot, false);
  }
  // Outside the End run: food goes as before (to the chest's search; none near here), the missing check as before.
  assert.notEqual((await codeOf(deposit(ctxOf(bot), { cooked_beef: 10 }))).code, "invalid_argument");
  assert.equal((await codeOf(deposit(ctxOf(bot), { bread: 3 }))).code, "missing_item");
  assert.equal(bot.inventory.slots[9]?.count, 20, "nothing moved");
});
