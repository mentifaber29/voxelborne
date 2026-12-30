// The wood reserve's count (6c): planks' worth, the overworld part, the kinds a boat can be made of.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BOAT_PLANKS, WOOD_RESERVE_MIN, WOOD_RESERVE_TARGET, woodKind, woodReserve } from "./woodReserve";

test("the amount: 20 planks' worth does a table, sticks for three stone tools, a shield and a boat once; the owner's floor of 32 (8 logs) and restock of 104 (26 logs) hold more", () => {
  const table = 4;
  const sticks = 4; // 5 sticks (pickaxe 2, sword 1, axe 2): two crafts of 2 planks
  const shield = 6;
  assert.ok(table + sticks + shield + BOAT_PLANKS <= WOOD_RESERVE_MIN);
  assert.ok(WOOD_RESERVE_MIN + 2 * shield <= WOOD_RESERVE_TARGET);
  assert.equal(WOOD_RESERVE_TARGET % 4, 0, "a whole number of logs");
});

test("woodKind and woodReserve: logs, wood, stems and stripped ones are 4 planks, planks 1, bamboo blocks 2, sticks nothing", () => {
  assert.equal(woodKind("dark_oak_log"), "dark_oak");
  assert.equal(woodKind("stripped_pale_oak_wood"), "pale_oak");
  assert.equal(woodKind("crimson_hyphae"), "crimson");
  assert.equal(woodKind("mushroom_stem"), null);
  assert.equal(woodKind("stick"), null);
  const r = woodReserve({ oak_log: 3, oak_planks: 2, birch_planks: 4, warped_stem: 2, stick: 10, bamboo_block: 1, cobblestone: 64 });
  assert.equal(r.planks, 12 + 2 + 4 + 8 + 2);
  assert.equal(r.overworld, 12 + 2 + 4 + 2);
  // A boat of oak (14) and none of birch (4) nor of warped (no boat at all).
  assert.deepEqual(r.boatKinds, ["oak"]);
  assert.deepEqual(woodReserve({ crimson_stem: 16 }).boatKinds, [], "a Nether stem makes no boat");
  assert.equal(woodReserve({}).planks, 0);
});
