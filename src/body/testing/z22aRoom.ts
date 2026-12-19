// z22a's inventories at its room needs of 102.7 and 133.2 min (snap-69573e66, the state and hotbar records) and a stand-in bot
// that holds them for makeRoom: round dia1's unit test (roomReservesDia1.test.ts) and its real-model series
// (roomReservesDia1.series.ts).
import { EventEmitter } from "node:events";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { RoomAnswer } from "../roomChoice";

export type Piece = [slot: number, name: string, count: number, uses?: string];

/**
 * z22a at 102.67 min (state and hotbar records), overworld, 33 stacks (3 free): full iron worn, a shield in the off hand. The
 * spare iron pickaxe made at 102.5 and the stone one made at 102.6 are in the main inventory; the iron one of 7 % in the hotbar.
 */
export const Z102: Piece[] = [
  [9, "oak_log", 6], [10, "oak_planks", 9], [11, "flint", 4], [12, "black_wool", 1], [13, "rotten_flesh", 1], [14, "andesite", 3], [15, "feather", 3],
  [16, "golden_helmet", 1, "77/77"], [17, "coal", 13], [18, "raw_gold", 9], [19, "cooked_porkchop", 23], [20, "shield", 1, "336/336"], [21, "shield", 1, "336/336"],
  [22, "oak_door", 3], [23, "gray_wool", 1], [24, "cooked_beef", 5], [25, "furnace", 1], [26, "oak_boat", 1], [27, "oak_boat", 1], [28, "iron_ingot", 9],
  [29, "flint_and_steel", 1, "64/64"], [30, "cobblestone", 28], [31, "white_wool", 1], [32, "stick", 3], [33, "water_bucket", 1], [34, "iron_pickaxe", 1, "250/250"],
  [35, "stone_pickaxe", 1, "131/131"], [36, "iron_sword", 1, "220/250"], [37, "crafting_table", 1], [38, "smoker", 1], [39, "cooked_mutton", 8], [40, "cooked_chicken", 4],
  [43, "iron_pickaxe", 1, "17/250"]
];
export const Z102_WORN = ["iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots", "shield"];
/** Its answer at 102.72 ("mine a block", 3 free, 6 wanted): "two other pickaxes satisfy the kit". */
export const A102: RoomAnswer = { items: [{ item: "rotten_flesh", count: 1 }, { item: "smoker", count: 1 }, { item: "iron_pickaxe", count: 1 }], reason: "two other pickaxes satisfy the kit" };

/** z22a at 133.0 min, the Nether, 36 stacks (0 free): the golden helmet on, iron below it, a shield in the off hand. */
export const Z133: Piece[] = [
  [9, "oak_log", 6], [10, "oak_planks", 7], [11, "flint", 4], [12, "allium", 3], [13, "stick", 3], [14, "iron_sword", 1, "200/250"], [15, "feather", 3],
  [16, "iron_helmet", 1, "165/165"], [17, "coal", 13], [18, "raw_gold", 9], [19, "cooked_porkchop", 28], [20, "shield", 1, "336/336"], [21, "shield", 1, "336/336"],
  [22, "oak_door", 3], [23, "smoker", 1], [24, "cooked_beef", 5], [25, "furnace", 1], [26, "oak_boat", 1], [27, "oak_boat", 1], [28, "iron_ingot", 10],
  [29, "flint_and_steel", 1, "64/64"], [30, "crafting_table", 2], [31, "netherrack", 41], [32, "cooked_mutton", 6], [33, "porkchop", 2], [34, "water_bucket", 1],
  [35, "gravel", 2], [36, "cobbled_deepslate", 7], [37, "cooked_chicken", 1], [38, "stone_pickaxe", 1, "100/131"], [39, "iron_pickaxe", 1, "128/250"],
  [40, "cobblestone", 12], [41, "cobblestone", 2], [42, "cobbled_deepslate", 64], [43, "crimson_fungus", 1], [44, "iron_pickaxe", 1, "10/250"]
];
export const Z133_WORN = ["golden_helmet", "iron_chestplate", "iron_leggings", "iron_boots", "shield"];
/** Its answer at 133.2 ("collect 49 netherrack", 0 free, 4 wanted): "keep two pickaxes for the required kit". */
export const A133: RoomAnswer = {
  items: [{ item: "allium", count: 3 }, { item: "crimson_fungus", count: 1 }, { item: "smoker", count: 1 }, { item: "iron_pickaxe", count: 1 }],
  reason: "These are unused extras; keep two pickaxes for the required kit and retain the Nether/End supplies."
};

interface FakeItem {
  name: string;
  count: number;
  slot: number;
  type: number;
  stackSize: number;
  maxDurability?: number;
  durabilityUsed?: number;
}
let types = 5000;

export function fakeRoomBot(pieces: readonly Piece[], worn: readonly string[], dimension: string): { bot: Bot; tossed: string[] } {
  const slots: Array<FakeItem | null> = new Array(46).fill(null);
  const item = (slot: number, name: string, count: number, uses?: string): FakeItem => {
    const [left, max] = uses ? uses.split("/").map(Number) : [0, 0];
    return { name, count, slot, type: types++, stackSize: max > 0 ? 1 : 64, ...(max > 0 ? { maxDurability: max, durabilityUsed: max - left } : {}) };
  };
  [5, 6, 7, 8, 45].forEach((slot, k) => {
    if (worn[k]) slots[slot] = item(slot, worn[k], 1);
  });
  for (const [slot, name, count, uses] of pieces) slots[slot] = item(slot, name, count, uses);
  const inventory = Object.assign(new EventEmitter(), { inventoryStart: 9, inventoryEnd: 45, slots });
  const tossed: string[] = [];
  const bot = Object.assign(new EventEmitter(), {
    entity: { position: new Vec3(0.5, 64, 0.5), onGround: true, metadata: [], yaw: 0 },
    entities: {},
    players: {},
    health: 20,
    game: { dimension: `minecraft:${dimension}` },
    usingHeldItem: false,
    inventory,
    blockAt: (p: Vec3) => ({ name: p.y < 64 ? "grass_block" : "air", boundingBox: p.y < 64 ? "block" : "empty", position: p }),
    look: async () => undefined,
    deactivateItem: () => undefined,
    tossStack: async (it: FakeItem) => {
      tossed.push(`${it.name} ${it.count}${it.maxDurability ? ` (${it.maxDurability - (it.durabilityUsed ?? 0)}/${it.maxDurability})` : ""}`);
      slots[it.slot] = null;
    },
    toss: async (type: number, _meta: unknown, count: number) => {
      const it = slots.find((s) => s?.type === type);
      if (!it) return;
      tossed.push(`${it.name} ${count} of ${it.count}`);
      it.count -= count;
      if (it.count <= 0) slots[it.slot] = null;
    },
    world: { raycast: () => null }
  });
  return { bot: bot as unknown as Bot, tossed };
}
