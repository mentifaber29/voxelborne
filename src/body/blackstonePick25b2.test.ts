// Round 25b2 (docs/phases/25b2.md), the owner's answer of 2026-12-10: in the Nether 32 of the overworld's stone kept from the
// room's throw (roomReserves.ts NETHER_STONE_KEPT), not a gate; and a stone pickaxe of blackstone where a wooden one would be
// made, the blackstone at hand mined for it (blackstonePick.ts), else wood.
import assert from "node:assert/strict";
import { test } from "node:test";
import { blackstonePickKnobs, blackstoneStep, blackstoneWanted } from "./blackstonePick";
import { KIT_COOK_STONE, netherKitCheck, type KitView } from "./netherKit";
import { pickaxeNowPlan, STONE_KEPT } from "./pickaxePlan";
import { NETHER_STONE_KEPT, reservesOf, roomReserveKnobs, type ReserveView } from "./roomReserves";

const stoneWant = (dimension: string, items: Record<string, number>, on: boolean): number => {
  const was = roomReserveKnobs.netherStone;
  roomReserveKnobs.netherStone = on;
  try {
    const view: ReserveView = { stacks: Object.entries(items).map(([name, count], slot) => ({ slot, name, count, ...(name.endsWith("_pickaxe") ? { uses: "250/250" } : {}) })), worn: [], dimension, endRun: false, endKit: false, plainKept: 32 };
    return reservesOf(view).find((r) => r.what.startsWith("stone for spare pickaxes"))?.want ?? 0;
  } finally {
    roomReserveKnobs.netherStone = was;
  }
};

test("25b2 room stone: the throw keeps 32 in the Nether whatever iron or pickaxes are carried, STONE_KEPT elsewhere; the line 20d2's", () => {
  assert.equal(NETHER_STONE_KEPT, 32);
  assert.equal(roomReserveKnobs.netherStone, true, "on by default (ROOM_RESERVE_NETHER_STONE=off: the line)");
  const poor = { cobblestone: 40, stone_pickaxe: 1 };
  const rich = { cobblestone: 40, iron_ingot: 10, iron_pickaxe: 2 };
  assert.equal(stoneWant("the_nether", poor, true), 32);
  assert.equal(stoneWant("the_nether", rich, true), 32, "the iron reserve and two iron pickaxes: 32 all the same");
  assert.equal(stoneWant("overworld", poor, true), STONE_KEPT);
  assert.equal(stoneWant("overworld", rich, true), STONE_KEPT);
  assert.equal(stoneWant("the_nether", poor, false), STONE_KEPT, "the line: 20d2's 11 short of iron");
  assert.equal(stoneWant("the_nether", rich, false), 0, "the line: none with the iron reserve");
});

test("25b2 room stone: no gate: the Nether kit's check is the same with the throw's 32 on or off, and asks for no stone beyond its own", () => {
  const view: KitView = {
    worn: { head: "golden_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" },
    items: { golden_helmet: 1, iron_sword: 1, iron_pickaxe: 1, iron_ingot: 10, shield: 3, cooked_beef: 32, oak_boat: 2, furnace: 1, coal: 8 }
  };
  const was = roomReserveKnobs.netherStone;
  try {
    roomReserveKnobs.netherStone = true;
    const on = netherKitCheck(view);
    roomReserveKnobs.netherStone = false;
    const off = netherKitCheck(view);
    assert.deepEqual(on, off);
    assert.deepEqual(on.missing, [], "no stone carried and nothing missing: the way in is not held for it");
    assert.ok(![...on.missing, ...on.short, ...on.make].some((s) => /\b32\b/.test(s)), [...on.short, ...on.make].join("; "));
  } finally {
    roomReserveKnobs.netherStone = was;
  }
  assert.equal(KIT_COOK_STONE, 8, "the kit's own stone (a furnace's) as before");
});

test("25b2 blackstone: the pickaxe in the Nether: iron, the overworld's stone, blackstone carried, blackstone at hand, else wood", () => {
  const wood = { warped_stem: 2, stick: 2, crafting_table: 1 };
  const choice = (carried: Record<string, number>, atHand: number, pickaxe = false): string => {
    const plan = pickaxeNowPlan(carried).plan;
    if (!plan) return "none";
    const step = blackstoneStep({ dimension: "minecraft:the_nether", item: plan.item, carried, pickaxe, atHand }, true);
    return step ? `stone of blackstone at hand (${step})` : `${plan.item} of ${plan.of}`;
  };
  assert.equal(choice({ ...wood, iron_ingot: 3, cobblestone: 3, blackstone: 3 }, 9), "iron_pickaxe of 3 iron_ingot");
  assert.equal(choice({ ...wood, cobblestone: 3 }, 9), "stone_pickaxe of 3 cobblestone");
  assert.equal(choice({ ...wood, blackstone: 4 }, 0), "stone_pickaxe of 3 blackstone", "carried: as before 25b2");
  assert.equal(choice({ ...wood }, 3), "stone of blackstone at hand (after)", "none carried: the wooden one first, then the blackstone");
  assert.equal(choice({ ...wood }, 3, true), "stone of blackstone at hand (first)", "a worn one carried: the blackstone with it, no wooden one");
  assert.equal(choice({ ...wood, blackstone: 2 }, 1), "stone of blackstone at hand (after)", "2 carried, 1 at hand: the 3");
  assert.equal(choice({ ...wood }, 2), "wooden_pickaxe of 3 warped_planks", "2 at hand: too few, wood as before");
  assert.equal(choice({ ...wood }, 0), "wooden_pickaxe of 3 warped_planks");
});

test("25b2 blackstone: only for a wooden one, only in the Nether, only with the knob on", () => {
  const v = { dimension: "the_nether", item: "wooden_pickaxe" as const, carried: {}, pickaxe: false, atHand: 5 };
  assert.equal(blackstonePickKnobs.on, true, "on by default (BLACKSTONE_PICKAXE=off: the line)");
  assert.equal(blackstoneStep(v, true), "after");
  assert.equal(blackstoneStep(v, false), null, "the line: wood");
  assert.equal(blackstoneStep({ ...v, dimension: "overworld" }, true), null, "the overworld: as before");
  assert.equal(blackstoneStep({ ...v, dimension: "the_end" }, true), null);
  assert.equal(blackstoneStep({ ...v, item: "stone_pickaxe" }, true), null, "a stone one of what is carried: nothing to mine");
  assert.equal(blackstoneWanted({}), 3);
  assert.equal(blackstoneWanted({ blackstone: 2 }), 1);
  assert.equal(blackstoneWanted({ blackstone: 7 }), 0);
});
