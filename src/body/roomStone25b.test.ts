// Round 25b, part three (docs/phases/25b.md, roomReserves.ts roomReserveKnobs.netherStone): z25e (snap-dfcd9f95) at 152.7 min in
// the Nether carried 10 iron ingots (the iron reserve in full), 128 cobblestone and 36 cobbled deepslate; the room's answer named
// all the stone, and with the iron enough (20d2's cobbleSpare) no reserve kept any of it. The ingots went into two iron pickaxes
// and a sword, both pickaxes wore out by 191.7, and the bot had no stone for the next. The fix keeps STONE_KEPT of it from the
// throw whatever iron is carried. 25b2 (docs/phases/25b2.md, the owner's answer): NETHER_STONE_KEPT (32) of it in the Nether,
// whatever iron or pickaxes' uses are carried; STONE_KEPT elsewhere as before.
import assert from "node:assert/strict";
import { test } from "node:test";
import { STONE_KEPT } from "./pickaxePlan";
import { NETHER_STONE_KEPT, reserveCheck, reservesOf, roomReserveKnobs, type ReserveStack, type ReserveView } from "./roomReserves";

/** z25e's inventory at 152.68 (its state record), the slots in a plausible order, the tools' uses from the hotbar's shares. */
const Z25E_152: ReserveStack[] = [
  { slot: 0, name: "crafting_table", count: 2 },
  { slot: 1, name: "stone_pickaxe", count: 1, uses: "39/131" },
  { slot: 2, name: "iron_sword", count: 1, uses: "47/250" },
  { slot: 3, name: "dirt", count: 4 },
  { slot: 4, name: "cooked_mutton", count: 7 },
  { slot: 5, name: "iron_pickaxe", count: 1, uses: "207/250" },
  { slot: 8, name: "stone_pickaxe", count: 1, uses: "14/131" },
  { slot: 9, name: "cooked_porkchop", count: 7 },
  { slot: 10, name: "shield", count: 1 },
  { slot: 11, name: "shield", count: 1 },
  { slot: 12, name: "cobbled_deepslate", count: 36 },
  { slot: 13, name: "water_bucket", count: 1 },
  { slot: 14, name: "coal", count: 16 },
  { slot: 15, name: "stick", count: 3 },
  { slot: 16, name: "jungle_log", count: 15 },
  { slot: 17, name: "bow", count: 1 },
  { slot: 18, name: "jungle_planks", count: 1 },
  { slot: 19, name: "arrow", count: 12 },
  { slot: 20, name: "cooked_chicken", count: 5 },
  { slot: 21, name: "gold_ingot", count: 1 },
  { slot: 22, name: "feather", count: 10 },
  { slot: 23, name: "jungle_boat", count: 2 },
  { slot: 24, name: "jungle_door", count: 3 },
  { slot: 25, name: "diorite", count: 11 },
  { slot: 26, name: "rotten_flesh", count: 1 },
  { slot: 27, name: "granite", count: 11 },
  { slot: 28, name: "melon_slice", count: 23 },
  { slot: 29, name: "iron_ingot", count: 10 },
  { slot: 30, name: "ender_pearl", count: 2 },
  { slot: 31, name: "cooked_beef", count: 14 },
  { slot: 32, name: "flint_and_steel", count: 1 },
  { slot: 33, name: "furnace", count: 1 },
  { slot: 34, name: "andesite", count: 6 },
  { slot: 35, name: "cobblestone", count: 64 },
  { slot: 6, name: "cobblestone", count: 64 }
];
const WORN = ["golden_helmet", "iron_chestplate", "iron_leggings", "iron_boots", "shield"];
const view = (stacks: ReserveStack[] = Z25E_152): ReserveView => ({ stacks, worn: WORN, dimension: "the_nether", endRun: false, endKit: false, plainKept: 32 });
/** z25e's answer at 152.68 (brain_room), thrown in full at 152.73. */
const ANSWER = { items: [{ item: "cobblestone", count: 128 }, { item: "cobbled_deepslate", count: 36 }, { item: "stone_pickaxe", count: 1 }], reason: "the blocks leave exactly the 32-block reserve" };
const stoneOf = (items: ReadonlyArray<{ item: string; count: number }>): number => items.filter((i) => i.item === "cobblestone" || i.item === "cobbled_deepslate").reduce((n, i) => n + i.count, 0);

function withKnob<T>(on: boolean, f: () => T): T {
  const was = roomReserveKnobs.netherStone;
  roomReserveKnobs.netherStone = on;
  try {
    return f();
  } finally {
    roomReserveKnobs.netherStone = was;
  }
}

test("25b room stone: the line lets z25e's whole overworld stone go with 10 iron in the Nether; the fix keeps NETHER_STONE_KEPT of it", () => {
  const line = withKnob(false, () => reserveCheck(ANSWER, view()));
  assert.equal(stoneOf(line.answer.items), 164, "the line: all 164 thrown");
  assert.ok(!withKnob(false, () => reservesOf(view())).some((r) => r.what.startsWith("stone for spare pickaxes")), "the line: no stone reserve");
  const fix = withKnob(true, () => reserveCheck(ANSWER, view()));
  assert.equal(NETHER_STONE_KEPT, 32, "the owner's 32");
  assert.equal(stoneOf(fix.answer.items), 164 - NETHER_STONE_KEPT, "the fix: 32 kept");
  assert.ok(fix.kept.some((k) => /stone for spare pickaxes/.test(k)), fix.kept.join("; "));
  // The pickaxe beyond the two best (14/131) still goes: the fix keeps the stone only.
  assert.ok(fix.answer.items.some((i) => i.item === "stone_pickaxe" && i.count === 1));
});

test("25b2 room stone: in the Nether 32 kept whatever pickaxes' uses are carried (20d2's SPARE_USES_ENOUGH freed it), out of it nothing changes", () => {
  const many = [...Z25E_152, { slot: 7, name: "iron_pickaxe", count: 1, uses: "250/250" }];
  assert.equal(stoneOf(withKnob(false, () => reserveCheck(ANSWER, view(many))).answer.items), 164, "the line: enough uses, the stone goes");
  const fix = withKnob(true, () => reserveCheck(ANSWER, view(many)));
  assert.equal(stoneOf(fix.answer.items), 164 - NETHER_STONE_KEPT, "two good iron pickaxes and two stone ones: 32 kept all the same");
  // Fewer carried than 32: all of it kept; more named than lies beyond: trimmed to what lies beyond.
  const few = Z25E_152.filter((s) => s.name !== "cobblestone").concat([{ slot: 6, name: "cobblestone", count: 20 }]);
  const some = withKnob(true, () => reserveCheck({ ...ANSWER, items: [{ item: "cobblestone", count: 20 }, { item: "cobbled_deepslate", count: 36 }] }, view(few)));
  assert.equal(stoneOf(some.answer.items), 56 - NETHER_STONE_KEPT, "56 carried, 24 go");
  const over0 = withKnob(true, () => reservesOf({ ...view(), dimension: "overworld" })).find((r) => r.what.startsWith("stone for spare pickaxes"));
  assert.equal(over0?.want, STONE_KEPT, "the overworld: STONE_KEPT as before");
  const over = withKnob(true, () => reservesOf({ ...view(), dimension: "overworld" }));
  const line = withKnob(false, () => reservesOf({ ...view(), dimension: "overworld" }));
  assert.equal(JSON.stringify(over), JSON.stringify(line));
});
