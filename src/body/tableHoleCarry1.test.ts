// carry1 (placeRoom.ts tableHoleByHand, cook.ts nicheCell's `hand` and tableHoleCell): with no pickaxe carried, the hole for a crafting table may
// be dug by hand (the owner's word of 2026-12-16). pc4-02 at 75.98 min: at the bottom of a stair one wide in stone and diorite,
// no pickaxe, a table carried: no spot for it, so no stone pickaxe.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { nicheCell, tableHoleCell, type NicheLook } from "./cook";
import { setPickaxeMadeFor } from "./pickaxePlan";
import { roomPlan, tableHoleByHand, tableHoleKnobs, type RoomLook } from "./placeRoom";

const HARD: Record<string, number | null> = { stone: 1.5, diorite: 1.5, dirt: 0.5, deepslate: 3, iron_ore: 3, coal_ore: 3, deepslate_iron_ore: 4.5, obsidian: 50, bedrock: null, oak_planks: 2 };

/**
 * The bottom of a stair one wide going down to +x, as mc.digDown leaves it: the bot's cell (0, 60, 0) and the one over it
 * open, the step behind it (-1, 61..62, 0) and the one behind that (-2, 62..63, 0) open; the rest is `rock` (stone by default),
 * with `over` named cells.
 */
function stair(over: Record<string, string> = {}, rock = "stone"): NicheLook {
  const open = new Set(["0,60,0", "0,61,0", "-1,61,0", "-1,62,0", "-2,62,0", "-2,63,0", "-2,64,0"]);
  return {
    at: (x, y, z) => {
      const key = `${x},${y},${z}`;
      const name = over[key] ?? (open.has(key) ? "air" : rock);
      return { name, full: !["air", "water", "lava"].includes(name), hardness: name === "air" ? 0 : HARD[name] ?? 1.5 };
    }
  };
}
const feet = { x: 0, y: 60, z: 0 };

test("carry1: tableHoleByHand: a crafting table with no pickaxe carried, nothing else; the knob", () => {
  assert.equal(tableHoleKnobs.hand, true);
  assert.equal(tableHoleByHand("crafting_table", false), true);
  assert.equal(tableHoleByHand("crafting_table", true), false, "with a pickaxe: dug with it, as before");
  assert.equal(tableHoleByHand("furnace", false), false, "a furnace: never (it is not taken back by hand either)");
  assert.equal(tableHoleByHand("smoker", false), false);
  assert.equal(tableHoleByHand("crafting_table", false, false), false, "CARRY1=off: the line");
});

test("carry1: pc4-02's stair, no pickaxe: the line has no niche; by hand the first sealed stone beside the feet", () => {
  // The line: stone wants a pickaxe, none carried.
  assert.equal(nicheCell(stair(), feet, false), null);
  // By hand: ahead (+x) is sealed (the stair's next step not dug yet), the step behind is open over it.
  assert.deepEqual(nicheCell(stair(), feet, false, true), { cell: { x: 1, y: 60, z: 0 }, dig: true });
  // Diorite as stone (pc4-02's walls).
  assert.deepEqual(nicheCell(stair({ "1,60,0": "diorite" }, "diorite"), feet, false, true), { cell: { x: 1, y: 60, z: 0 }, dig: true });
  // Deepslate (hardness 3, about 15 s by hand) still; nothing harder.
  assert.deepEqual(nicheCell(stair({}, "deepslate"), feet, false, true), { cell: { x: 1, y: 60, z: 0 }, dig: true });
  assert.equal(nicheCell(stair({}, "obsidian"), feet, false, true), null);
});

test("carry1: by hand never an ore (its drop lost), the other rules of 6l's niche kept", () => {
  // The ore ahead: a side cell instead.
  assert.deepEqual(nicheCell(stair({ "1,60,0": "iron_ore" }), feet, false, true), { cell: { x: 0, y: 60, z: 1 }, dig: true });
  const ores: Record<string, string> = {};
  for (const [dx, dz] of [[1, 0], [0, 1], [0, -1]]) for (const dy of [0, 1]) ores[`${dx},${60 + dy},${dz}`] = "coal_ore";
  assert.equal(nicheCell(stair(ores), feet, false, true), null, "ore all round: none");
  // Lava behind the cell ahead, gravel over a side cell, a cave beyond the other: not those.
  assert.equal(nicheCell(stair({ "2,60,0": "lava", "0,61,1": "gravel", "0,60,-2": "air", "1,61,0": "lava", "0,61,-1": "lava" }), feet, false, true), null);
});

test("carry1: `hand` gives only the cells dug by hand: no empty niche, no soft block, none with a pickaxe (those are the line's)", () => {
  // A soft cell: the line's niche takes it by hand already; the hand pass passes it over for the stone.
  assert.deepEqual(nicheCell(stair({ "1,60,0": "dirt" }), feet, false), { cell: { x: 1, y: 60, z: 0 }, dig: true });
  assert.deepEqual(nicheCell(stair({ "1,60,0": "dirt" }), feet, false, true), { cell: { x: 0, y: 60, z: 1 }, dig: true });
  // An empty niche: the line's, not the hand's.
  assert.deepEqual(nicheCell(stair({ "0,60,1": "air" }), feet, false), { cell: { x: 0, y: 60, z: 1 }, dig: false });
  assert.notDeepEqual(nicheCell(stair({ "0,60,1": "air" }), feet, false, true)?.cell, { x: 0, y: 60, z: 1 });
  // A pickaxe carried: the line digs the stone with it; the hand pass has nothing.
  assert.deepEqual(nicheCell(stair(), feet, true), { cell: { x: 1, y: 60, z: 0 }, dig: true });
  assert.equal(nicheCell(stair(), feet, true, true), null);
});

test("carry1: the room made (roomPlan, 14w) keeps the owner's rule: no stone by hand there", () => {
  const look: RoomLook = (x, y, z) => {
    const b = stair().at(x, y, z);
    return b ? { name: b.name, full: b.full, hardness: b.hardness } : null;
  };
  assert.equal(roomPlan(look, feet, false, false), null);
  assert.ok(roomPlan(look, feet, false, true), "with a pickaxe as before");
});

test("carry1: tableHoleCell (setDownStation's and mc.placeNearby's last way): the hand's niche from the bot's world, never the block a pickaxe is being made for", () => {
  const look = stair();
  const items: Array<{ name: string }> = [{ name: "crafting_table" }, { name: "cobblestone" }, { name: "stick" }];
  const bot = {
    entity: { position: new Vec3(0.5, 60, 0.5) },
    heldItem: null,
    inventory: { items: () => items },
    blockAt: (p: Vec3) => {
      const b = look.at(p.x, p.y, p.z);
      return b ? { name: b.name, boundingBox: b.full ? "block" : "empty", hardness: b.hardness } : null;
    }
  } as unknown as Bot;
  assert.deepEqual(tableHoleCell(bot, "crafting_table"), new Vec3(1, 60, 0));
  assert.equal(tableHoleCell(bot, "furnace"), null, "only the crafting table");
  // pickaxeFirst making one for the stone ahead (a model's mc.mine of it): the hole beside, not that block.
  setPickaxeMadeFor(bot, { x: 1, y: 60, z: 0 });
  try {
    assert.deepEqual(tableHoleCell(bot, "crafting_table"), new Vec3(0, 60, 1));
  } finally {
    setPickaxeMadeFor(bot, null);
  }
  tableHoleKnobs.hand = false;
  try {
    assert.equal(tableHoleCell(bot, "crafting_table"), null, "CARRY1=off: the line");
  } finally {
    tableHoleKnobs.hand = true;
  }
  items.push({ name: "wooden_pickaxe" });
  assert.equal(tableHoleCell(bot, "crafting_table"), null, "a pickaxe carried: the line's niche digs with it");
});
