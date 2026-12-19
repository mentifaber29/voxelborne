// Round 20f (docs/phases/20f.md): the pure halves of the round on z20d-s5's inventories (snap-58b554ce): a craft with no room
// for its result is not made (craftRoom.ts), the program's crafts keep two pickaxes' wood (woodReserve.ts cutsPickaxeWood), the
// spare pickaxe with a furnace carried (earlyGear.ts sparePickaxeKnobs.furnace), and the leg's trunk passed on far (legLogs.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { craftResultFits, craftRoomKnobs, noRoomWords, type RoomSlot } from "./craftRoom";
import { CRAFT_KEEP_PICKAXE_WOOD, craftWoodFloor, cutsPickaxeWood, pickaxeWood, pickaxeWoodWords, woodReserveKnobs } from "./woodReserve";
import { sparePickaxeKnobs, sparePickaxePlan, type GearView } from "./earlyGear";
import { LEG_LOGS, LEG_LOG_TAKES, LOG_FAR, LOG_SIGHT, judgeLegLogs, legLogsKnobs, type LegLogsWatch } from "./legLogs";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const Recipe = require("prismarine-recipe")(mcData).Recipe as { find(id: number, meta: number | null): Array<{ delta: Array<{ id: number; count: number }>; result: { id: number; count: number } }> };
/* eslint-enable @typescript-eslint/no-require-imports */

const id = (name: string): number => mcData.itemsByName[name].id as number;
const stackOf = (name: string): number => mcData.itemsByName[name].stackSize as number;
/** The recipe of `item` that takes `from` (the data's first one). */
function recipeOf(item: string, from: string): { delta: Array<{ id: number; count: number }>; result: { id: number; count: number; stackSize: number } } {
  const r = Recipe.find(id(item), null).find((x) => x.delta.some((d) => d.id === id(from) && d.count < 0));
  assert.ok(r, `a recipe of ${item} from ${from}`);
  return { delta: r.delta, result: { id: r.result.id, count: r.result.count, stackSize: stackOf(item) } };
}
/** A trace's inventory (name to count, the worn armour and the off hand's shield in it) laid into the 36 slots, full stacks first. */
function slotsOf(inventory: Record<string, number>, worn: Record<string, number>): Array<RoomSlot | null> {
  const slots: Array<RoomSlot | null> = [];
  for (const [name, total] of Object.entries(inventory)) {
    let n = total - (worn[name] ?? 0);
    const size = stackOf(name);
    while (n > 0) {
      const c = Math.min(n, size);
      slots.push({ type: id(name), count: c, stackSize: size });
      n -= c;
    }
  }
  assert.ok(slots.length <= 36, `${slots.length} stacks`);
  while (slots.length < 36) slots.push(null);
  return slots;
}
const WORN = { golden_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, shield: 1 };
/** z20d-s5 at 340.51 min (the state before the program's craft("oak_planks", 4); craft("stick", 8)). */
const Z20D_340 = { golden_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, coal: 14, ender_pearl: 15, acacia_door: 3, shield: 3, stick: 2, brown_wool: 2, furnace: 1, arrow: 7, string: 1, blaze_rod: 4, iron_ingot: 1, cooked_beef: 2, acacia_log: 7, oak_log: 7, rotten_flesh: 4, feather: 27, oak_boat: 2, wheat_seeds: 2, soul_sand: 3, gold_ingot: 1, water_bucket: 1, flint: 3, gold_nugget: 8, cooked_porkchop: 16, iron_helmet: 1, netherrack: 51, cobbled_deepslate: 40, cooked_chicken: 18, blackstone: 3, cooked_mutton: 8, stone_pickaxe: 2, cobblestone: 35, iron_sword: 1 };
/** z20d-s5 at 383.85 min (before the program's craft("arrow", 4); craft("stick", 4); craft("bow", 1)). */
const Z20D_384 = { golden_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, coal: 14, blaze_powder: 3, nether_bricks: 2, acacia_planks: 14, shield: 2, feather: 25, brown_wool: 2, furnace: 1, arrow: 19, string: 5, blaze_rod: 1, iron_ingot: 1, bone: 5, blackstone: 5, oak_log: 2, rotten_flesh: 4, flint: 1, stick: 1, wheat_seeds: 2, cooked_beef: 1, soul_sand: 9, gold_ingot: 1, water_bucket: 1, ender_eye: 14, gold_nugget: 8, cooked_porkchop: 16, iron_helmet: 1, warped_roots: 3, stone_pickaxe: 1, ender_pearl: 3, netherrack: 128, cooked_chicken: 1, cooked_mutton: 7, oak_boat: 1, stone_sword: 1 };
/** z20d-s5 at 385.11 min (before the program's craft("stick", 4), "the last planks into sticks, freeing a slot"). */
const Z20D_385 = { ...Z20D_384, acacia_planks: 2 };
const free = (s: Array<RoomSlot | null>): number => s.filter((x) => x === null).length;

test("20f z20d-s5's crafts in a full inventory: 340.6's planks of a log and 383.9's table had no room (the line threw them, three times each); 385.1's sticks of the last planks had", () => {
  assert.equal(craftRoomKnobs.room, true);
  const s340 = slotsOf(Z20D_340, WORN);
  assert.equal(free(s340), 0, "36 stacks: no free slot, as the trace says");
  assert.equal(craftResultFits(s340, recipeOf("oak_planks", "oak_log").delta, recipeOf("oak_planks", "oak_log").result), false, "4 oak planks of one of 7 logs: no slot, no planks carried");
  const s384 = slotsOf(Z20D_384, WORN);
  assert.equal(free(s384), 0);
  const table = recipeOf("crafting_table", "acacia_planks");
  assert.equal(craftResultFits(s384, table.delta, table.result), false, "the table for craft(\"arrow\"): 4 of 14 acacia planks, no slot for it (12 planks lost on the line)");
  const arrow = recipeOf("arrow", "flint");
  assert.equal(craftResultFits(s384, arrow.delta, arrow.result), true, "the arrows themselves: 19 carried, their stack has room");
  const s385 = slotsOf(Z20D_385, WORN);
  const sticks = recipeOf("stick", "acacia_planks");
  assert.equal(craftResultFits(s385, sticks.delta, sticks.result), true, "2 planks used up free their slot (and the stick has room in its stack)");
  // What the model reads.
  assert.equal(noRoomWords("crafting_table", 0), "no room for the crafting_table it makes (0 free slots, no stack of it with room): crafted now, it would drop on the ground; nothing was used, free a slot first");
});

test("20f the room for a craft's result: an empty slot, the room in its own stacks, a stack used up; a tool needs a slot of its own", () => {
  const sticks = recipeOf("stick", "oak_planks");
  const filler = (n: number): Array<RoomSlot | null> => Array.from({ length: n }, () => ({ type: id("netherrack"), count: 64, stackSize: 64 }));
  const planks = (count: number): RoomSlot => ({ type: id("oak_planks"), count, stackSize: 64 });
  const stick = (count: number): RoomSlot => ({ type: id("stick"), count, stackSize: 64 });
  assert.equal(craftResultFits([...filler(34), planks(10), null], sticks.delta, sticks.result), true, "an empty slot");
  assert.equal(craftResultFits([...filler(34), planks(10), stick(60)], sticks.delta, sticks.result), true, "4 sticks into 60");
  assert.equal(craftResultFits([...filler(34), planks(10), stick(61)], sticks.delta, sticks.result), false, "3 of 4 would go into 61: the 4th dropped");
  assert.equal(craftResultFits([...filler(35), planks(2)], sticks.delta, sticks.result), true, "the last 2 planks used up: their slot");
  assert.equal(craftResultFits([...filler(34), planks(1), planks(1)], sticks.delta, sticks.result), true, "two stacks of 1 used up");
  const pick = recipeOf("stone_pickaxe", "cobblestone");
  const pickInv = (stone: number, st: number): Array<RoomSlot | null> => [...filler(33), { type: id("cobblestone"), count: stone, stackSize: 64 }, stick(st), { type: id("stone_pickaxe"), count: 1, stackSize: 1 }];
  assert.equal(craftResultFits(pickInv(5, 3), pick.delta, pick.result), false, "a pickaxe stacks to 1: no slot");
  assert.equal(craftResultFits(pickInv(3, 3), pick.delta, pick.result), true, "its 3 cobblestone used up");
  assert.equal(craftResultFits(pickInv(5, 2), pick.delta, pick.result), true, "its 2 sticks used up");
});

test("20f the program's crafts keep two pickaxes' wood (sticks count half): z20d-s5's own crafts were conversions or far over it; one that takes the last is stopped", () => {
  assert.equal(woodReserveKnobs.crafts, true);
  assert.equal(CRAFT_KEEP_PICKAXE_WOOD, 2);
  assert.deepEqual([craftWoodFloor(true), craftWoodFloor(false)], [2, 6]);
  const step = (before: Record<string, number>, delta: Record<string, number>): [Record<string, number>, Record<string, number>] => {
    const after = { ...before };
    for (const [k, v] of Object.entries(delta)) after[k] = (after[k] ?? 0) + v;
    return [before, after];
  };
  // z20d-s5's: 340.6 planks of a log, 385.1 sticks of the last planks: the wood stays (a conversion).
  assert.equal(pickaxeWood(Z20D_340), 56 + 1, "14 logs and 2 sticks");
  assert.equal(cutsPickaxeWood(...step(Z20D_340, { oak_log: -1, oak_planks: 4 }), "oak_planks", false), false);
  assert.equal(cutsPickaxeWood(...step(Z20D_385, { acacia_planks: -2, stick: 4 }), "stick", false), false, "385.1: 10.5 planks' worth either way");
  // 383.9's arrows and bow: 22.5 planks' worth, far over the floor.
  assert.equal(pickaxeWood(Z20D_384), 14 + 8 + 0.5);
  assert.equal(cutsPickaxeWood(...step(Z20D_384, { flint: -1, stick: -1, feather: -1, arrow: 4 }), "arrow", false), false);
  // One that takes the last of it: a bowl of 3 of 4 planks with a table of its own; a boat of 6 planks with none.
  assert.equal(cutsPickaxeWood(...step({ oak_planks: 4, crafting_table: 1 }, { oak_planks: -3, bowl: 4 }), "bowl", true), true, "4 to 1");
  assert.equal(cutsPickaxeWood(...step({ oak_planks: 6 }, { oak_planks: -5, oak_boat: 1 }), "oak_boat", false), true, "6 to 1, no table");
  assert.equal(cutsPickaxeWood(...step({ oak_planks: 8, crafting_table: 1 }, { oak_planks: -5, oak_boat: 1 }), "oak_boat", true), false, "8 to 3: over 2");
  assert.equal(cutsPickaxeWood(...step({ stick: 5, crafting_table: 1 }, { stick: -1, flint: -1, feather: -1, arrow: 4 }), "arrow", true), false, "5 sticks (2.5) to 4 (2): the arrows go on");
  assert.equal(cutsPickaxeWood(...step({ stick: 4, crafting_table: 1 }, { stick: -1, flint: -1, feather: -1, arrow: 4 }), "arrow", true), true, "4 sticks (2) to 3 (1.5): the arrows stop");
  assert.equal(cutsPickaxeWood(...step({ oak_planks: 1, crafting_table: 1 }, { oak_planks: -1, oak_button: 1 }), "oak_button", true), false, "already under: 19g's crossing only");
  // The pickaxe and the table are what the wood is kept for.
  assert.equal(cutsPickaxeWood(...step({ oak_planks: 3, stick: 2, crafting_table: 1 }, { oak_planks: -3, stick: -2, wooden_pickaxe: 1 }), "wooden_pickaxe", true), false);
  assert.equal(cutsPickaxeWood(...step({ oak_planks: 5 }, { oak_planks: -4, crafting_table: 1 }), "crafting_table", false), false);
  // Ordinary crafts: a shield, torches, a chest with wood to spare.
  assert.equal(cutsPickaxeWood(...step({ oak_log: 6, stick: 4 }, { stick: -1, coal: -1, torch: 4 }), "torch", false), false, "torches: 26 to 25.5");
  assert.equal(cutsPickaxeWood(...step({ oak_planks: 20, crafting_table: 1 }, { oak_planks: -6, iron_ingot: -1, shield: 1 }), "shield", true), false);
  assert.equal(cutsPickaxeWood(...step({ oak_planks: 4, crafting_table: 1 }, { oak_planks: -3, bowl: 4 }), "bowl", true, false), false, "WOOD_CRAFTS=off: the line");
  assert.equal(pickaxeWoodWords(false), "the last 6 planks' worth of wood (a stick counts half) is kept for two more pickaxes' sticks and a crafting table: get more wood first (logs off a tree)");
  assert.equal(pickaxeWoodWords(true), "the last 2 planks' worth of wood (a stick counts half) is kept for two more pickaxes' sticks: get more wood first (logs off a tree)");
});

test("20f the spare pickaxe with a furnace carried: z20d-s5 at 386.2 min (blackstone 5, a furnace, 3 sticks, a log): no furnace's stone kept, so only the room stops it", () => {
  assert.equal(sparePickaxeKnobs.furnace, true);
  const carried = { blackstone: 5, furnace: 1, stick: 3, oak_log: 1, netherrack: 176 };
  const v = (free: number, more: Record<string, number> = {}): GearView => ({ worn: { head: "golden_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" }, offHand: "shield", carried: { ...carried, ...more }, tableNear: false, free, pickaxes: [{ name: "stone_pickaxe", left: 0.85 }] });
  const all = { ...carried, stone_pickaxe: 1 };
  // 20f2 (sparePickaxeKnobs.room): the spare is no longer refused for room (its crafts make it); the line's refusal with it off.
  sparePickaxeKnobs.room = false;
  try {
    assert.match(sparePickaxePlan(v(0), all).why, /no room \(0 free slots\)/, "the case: 0 free slots");
  } finally {
    sparePickaxeKnobs.room = true;
  }
  assert.equal(sparePickaxePlan(v(0), all).plan?.item, "stone_pickaxe", "20f2: at 0 free slots too, the craft makes the room");
  assert.equal(sparePickaxePlan(v(1), all).plan?.item, "stone_pickaxe", "a slot free: made while the sticks are there");
  sparePickaxeKnobs.furnace = false;
  try {
    assert.match(sparePickaxePlan(v(1), all).why, /no 11 cobblestone \(3 and a furnace's 8 kept\)/, "the line: 12 refusals of 370 to 386 min");
  } finally {
    sparePickaxeKnobs.furnace = true;
  }
  // No furnace carried: the furnace's 8 kept as before.
  assert.match(sparePickaxePlan(v(1, { furnace: 0 }), { ...all, furnace: 0 }).why, /no 11 cobblestone/);
  assert.equal(sparePickaxePlan(v(1, { furnace: 0, blackstone: 11 }), { ...all, furnace: 0, blackstone: 11 }).plan?.item, "stone_pickaxe");
});

test("20f the leg's trunk: a far one (the wider look, beyond 12) is passed on so the take walks longer; the knobs and bounds", () => {
  assert.deepEqual([legLogsKnobs.leg, legLogsKnobs.far, LOG_SIGHT, LOG_FAR, LEG_LOG_TAKES], [true, true, 12, 32, 4]);
  const base: LegLogsWatch = { endRun: true, dimension: "overworld", carried: { ender_eye: 13, stick: 3 }, busy: false, calls: [], ownWood: false, free: true, fighting: false, now: 0, cutQuietUntil: 0, unsafe: () => null, trunk: () => ({ at: { x: 13079, y: 68, z: 13715 }, name: "jungle_log", distance: 26.7, far: true }) };
  const call = judgeLegLogs(base);
  assert.deepEqual([call?.want, call?.far, call?.name], [LEG_LOGS, true, "jungle_log"]);
  assert.equal(judgeLegLogs({ ...base, trunk: () => ({ at: { x: 0, y: 64, z: 0 }, name: "oak_log", distance: 4.3 }) })?.far, undefined, "a near one: the walk as before");
  // 14d's rule stays: the chore never cuts the search's call; the leg's own walk takes them (strongholdSearch.ts walkTo).
  assert.equal(judgeLegLogs({ ...base, busy: true, calls: ["findStronghold"] }), null);
});
