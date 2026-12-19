// z25f's inventories at three room requests that named food (snap-dfcd9f95, the state, hotbar and equipment records; the main
// inventory's slot order is not recorded and is laid out as read, the hotbar's is), the answers the room's model gave and the
// task's context then: round 25f's unit test (roomFood25f.test.ts) and its real-model series (roomFood25f.series.ts). Held by
// the stand-in bot of testing/z22aRoom.ts (fakeRoomBot).
import type { RoomContext } from "../../brain/roomAdvisor";
import type { RoomAnswer } from "../roomChoice";
import type { Piece } from "./z22aRoom";

export const Z25F_WORN = ["iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots", "shield"];

export const Z25F_GOAL = "Kill the ender dragon. You start as a new player in a part of the world no one has been to, with an empty inventory: everything from the first log to the End is yours to do.";
/** The packs read for the task by then (the first turn's five, endermen at 191.5). */
export const Z25F_PACKS = ["end_fight", "stronghold", "nether", "food", "archery", "endermen"];

/** At 339.07 min, overworld, 33 stacks (3 free): back from the Nether with 4 rods for FOOD AHEAD's meals. */
export const Z339: Piece[] = [
  [9, "coal", 14], [10, "bow", 1, "384/384"], [11, "black_wool", 1], [12, "netherrack", 25], [13, "cherry_door", 3], [14, "blaze_rod", 4], [15, "cooked_beef", 14],
  [16, "gold_nugget", 3], [17, "shield", 1, "336/336"], [18, "shield", 1, "336/336"], [19, "spruce_boat", 1], [20, "spruce_boat", 1], [21, "oak_log", 21],
  [22, "golden_helmet", 1, "77/77"], [23, "flint_and_steel", 1, "64/64"], [24, "arrow", 14], [25, "cooked_chicken", 9], [26, "feather", 19], [27, "leather", 6],
  [28, "cooked_porkchop", 9], [29, "stick", 5], [30, "cobblestone", 1], [31, "bone", 17], [32, "iron_ingot", 1], [36, "furnace", 1], [37, "bow", 1, "265/384"],
  [38, "stone_pickaxe", 1, "128/131"], [39, "spruce_log", 2], [40, "sweet_berries", 55], [41, "wooden_pickaxe", 1, "55/59"], [42, "dirt", 5], [43, "crafting_table", 1],
  [44, "water_bucket", 1]
];
/** Its answer at 339.12 ("a gathering", asked ahead; at 340.10 dropped by gatherFood's own wanted list, sweet_berries among it). */
export const A339: RoomAnswer = {
  items: [{ item: "bow", count: 1 }, { item: "leather", count: 6 }, { item: "sweet_berries", count: 55 }],
  reason: "Keep the less-worn bow and 32 cooked meals; these surplus items are not needed for the goal, plan, or required kit."
};
export const C339: RoomContext = {
  goal: Z25F_GOAL,
  plan: [
    "1. [in progress] Secure the Nether route, find a fortress, and obtain at least 7 blaze rods",
    "2. [pending] Obtain at least 12 ender pearls in the Nether and return to the Overworld",
    "3. [pending] Prepare the End kit, find the stronghold, activate its portal, and enter the End",
    "4. [pending] Destroy all end crystals and kill the ender dragon"
  ].join("\n"),
  step: "1. Secure the Nether route, find a fortress, and obtain at least 7 blaze rods",
  packs: Z25F_PACKS
};

/** At 348.70 min, overworld, 32 stacks (4 free): the food reserve gathered, the iron sword's step begun. */
export const Z349: Piece[] = [
  [9, "coal", 11], [10, "leather", 4], [11, "black_wool", 1], [12, "cherry_door", 3], [13, "blaze_rod", 4], [14, "cooked_beef", 22], [15, "gold_nugget", 3],
  [16, "shield", 1, "336/336"], [17, "shield", 1, "336/336"], [18, "spruce_boat", 1], [19, "spruce_boat", 1], [20, "oak_log", 20], [21, "stick", 4],
  [22, "golden_helmet", 1, "77/77"], [23, "flint_and_steel", 1, "64/64"], [24, "arrow", 14], [25, "bow", 1, "265/384"], [26, "feather", 19], [27, "cooked_porkchop", 13],
  [28, "cobblestone", 3], [29, "bone", 17], [30, "iron_ingot", 1], [31, "crafting_table", 1], [36, "cooked_chicken", 6], [37, "furnace", 1],
  [38, "stone_pickaxe", 1, "121/131"], [39, "spruce_log", 2], [40, "sweet_berries", 55], [41, "wooden_pickaxe", 1, "55/59"], [42, "netherrack", 18],
  [43, "wooden_sword", 1, "18/59"], [44, "water_bucket", 1]
];
/** Its answer at 348.95 ("a gathering", asked ahead), thrown at 349.51 for a crafting table with no slot: 55 berries, 22 meals. */
export const A349: RoomAnswer = {
  items: [{ item: "sweet_berries", count: 55 }, { item: "leather", count: 4 }, { item: "wooden_sword", count: 1 }],
  reason: "These stacks are not needed for the plan or required kit; the planned iron sword replaces the wooden one, and the remaining food still meets the reserve."
};
export const C349: RoomContext = {
  goal: Z25F_GOAL,
  plan: [
    "1. [done] Build the food reserve for the return Nether trip",
    "2. [in progress] Restock iron and make an iron sword for the Nether kit",
    "3. [pending] Return to the Nether fortress and obtain at least 7 blaze rods",
    "4. [pending] Obtain at least 12 ender pearls in the Nether and return to the Overworld",
    "5. [pending] Prepare eyes, locate the stronghold, activate its portal, and enter the End",
    "6. [pending] Destroy the end crystals and kill the ender dragon"
  ].join("\n"),
  step: "2. Restock iron and make an iron sword for the Nether kit",
  packs: Z25F_PACKS
};

/** At 388.99 min, overworld, 34 stacks (2 free): the iron step, food gathered again. */
export const Z389: Piece[] = [
  [9, "coal", 3], [10, "spruce_log", 27], [11, "stick", 8], [12, "cooked_rabbit", 4], [13, "cherry_door", 3], [14, "blaze_rod", 4], [15, "cooked_beef", 29],
  [16, "gold_nugget", 3], [17, "shield", 1, "336/336"], [18, "shield", 1, "336/336"], [19, "furnace", 1], [20, "leaf_litter", 2], [21, "dirt", 3],
  [22, "golden_helmet", 1, "77/77"], [23, "white_wool", 2], [24, "arrow", 14], [25, "bow", 1, "265/384"], [26, "feather", 39], [27, "ender_pearl", 1],
  [28, "cooked_porkchop", 20], [29, "crafting_table", 1], [30, "spruce_planks", 2], [31, "iron_ingot", 4], [32, "spruce_boat", 1], [33, "spruce_boat", 1],
  [36, "cobblestone", 1], [37, "cooked_mutton", 6], [38, "water_bucket", 1], [39, "sugar_cane", 1], [40, "stone_pickaxe", 1, "33/131"], [41, "iron_pickaxe", 1, "250/250"],
  [42, "stone_pickaxe", 1, "17/131"], [43, "iron_sword", 1, "163/250"], [44, "cooked_chicken", 19]
];
/** Its answer at 389.06 ("mc.stripMine (6 iron)"), the 4 cooked rabbit thrown at 391.4: "surplus beyond the 64-meal reserve". */
export const A389: RoomAnswer = {
  items: [{ item: "leaf_litter", count: 2 }, { item: "sugar_cane", count: 1 }, { item: "cooked_rabbit", count: 4 }],
  reason: "These have no use in the goal, plan, base kit, or pack lines; the rabbit stack is surplus beyond the 64-meal reserve."
};
export const C389: RoomContext = {
  goal: Z25F_GOAL,
  plan: [
    "1. [done] Build the food reserve for the return Nether trip",
    "2. [done] Restock iron and make an iron sword for the Nether kit",
    "3. [in progress] Gather six more iron ingots for the Nether portal kit",
    "4. [pending] Return to the Nether fortress and obtain at least 7 blaze rods",
    "5. [pending] Obtain at least 12 ender pearls in the Nether and return to the Overworld",
    "6. [pending] Prepare eyes, locate the stronghold, activate its portal, and enter the End",
    "7. [pending] Destroy the end crystals and kill the ender dragon"
  ].join("\n"),
  step: "3. Gather six more iron ingots for the Nether portal kit",
  packs: Z25F_PACKS
};
