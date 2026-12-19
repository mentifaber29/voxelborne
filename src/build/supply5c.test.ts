// site5c (docs/phases/site5c.md), the owner's word of 2026-12-11 after Toby's wall: the supply keeps the bot's own wood (up to
// the body's LEG_LOGS logs' worth) and one crafting table beside the build's bill, and a take-down puts away only what it
// brought in. Toby put away 20 birch logs and his table after the wall's build and went to the trees for two minutes after.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Supply, supplyKnobs } from "./supply";

function supplyWith(items: Record<string, number>): Supply {
  const bot = { inventory: { items: () => Object.entries(items).map(([name, count]) => ({ name, count })), emptySlotCount: () => 10 } };
  return new Supply(bot as never, {});
}

test("site5c: a crafting table and four logs' worth of wood stay, the rest goes; the bill and the kit stay as before", () => {
  const supply = supplyWith({ birch_log: 26, birch_planks: 2, crafting_table: 1, birch_door: 3, cobblestone: 27, stone_pickaxe: 1, dirt: 70 });
  assert.deepEqual(supply.spoils({}), { birch_log: 22, birch_planks: 2, birch_door: 3, cobblestone: 27, dirt: 6 });
  assert.deepEqual(supply.spoils({ cobblestone: 27 }), { birch_log: 22, birch_planks: 2, birch_door: 3, dirt: 6 }, "the bill's cobblestone stays");
  assert.deepEqual(supply.spoils({ birch_log: 10 }), { birch_log: 12, birch_planks: 2, birch_door: 3, cobblestone: 27, dirt: 6 }, "four logs beyond the bill's");
});

test("site5c: with fewer logs than four, planks by four make up the rest; a second table goes", () => {
  assert.deepEqual(supplyWith({ oak_log: 2, oak_planks: 20, crafting_table: 2 }).spoils({}), { oak_planks: 12, crafting_table: 1 });
  assert.deepEqual(supplyWith({ oak_planks: 6 }).spoils({}), {}, "6 planks: under four logs' worth");
  assert.deepEqual(supplyWith({ spruce_log: 3, oak_log: 3 }).spoils({}), { oak_log: 2 }, "the largest stack first, four in all");
});

test("site5c: a take-down's cap: only what it dug, at most as much as it dug", () => {
  const supply = supplyWith({ birch_log: 26, crafting_table: 1, cobblestone: 40, oak_door: 1 });
  assert.deepEqual(supply.spoils({}, { cobblestone: 27, oak_door: 1 }), { cobblestone: 27, oak_door: 1 });
  assert.deepEqual(supply.spoils({}, {}), {}, "nothing dug, nothing put away");
});

test("site5c: knob off, the line before: wood and the table go too", () => {
  supplyKnobs.keepWood = false;
  try {
    assert.deepEqual(supplyWith({ birch_log: 26, crafting_table: 1 }).spoils({}), { birch_log: 26, crafting_table: 1 });
  } finally {
    supplyKnobs.keepWood = true;
  }
});
