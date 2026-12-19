// Round 17b (docs/phases/17b.md, tools.ts snowHandKnobs): snow is dug with the hand like dirt when no shovel is carried, never
// refused (the owner's word of 2026-12-02 after z17e-s6's last program, mc.digDown(58) on the snow layer of its respawn with
// nothing carried: "snow drops nothing without a tool; needs one of: wooden_shovel, ..."). The tool choice with the game's
// own blocks and items (prismarine): the line (the knob off) refuses snow with no shovel, the fix digs it with the hand; a
// shovel still digs it (the snowballs); only snow: stone and the other blocks that drop nothing without their tool are
// refused as before (the owner's "never dig stone by hand"), and what needs no tool (dirt, powder snow, ice) is as it was.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { pickTool } from "./blocks";
import { ActionError } from "./errors";
import { DUG_BY_HAND, breakKnobs, chooseTool, dugByHand, snowHandKnobs } from "./tools";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const registry = require("prismarine-registry")("1.21.11");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const BlockOf = require("prismarine-block")(registry);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Item = require("prismarine-item")(registry);

function block(state: string): Block {
  return BlockOf.fromString(`minecraft:${state}`, 0) as Block;
}

function botWith(names: string[]): Bot {
  const slots: unknown[] = new Array(46).fill(null);
  names.forEach((name, i) => (slots[36 + i] = new Item(registry.itemsByName[name].id, 1)));
  const items = (): unknown[] => slots.filter(Boolean);
  return { registry, entity: { effects: {} }, inventory: { slots, items }, heldItem: null } as unknown as Bot;
}

/** pickTool's answer: the item's name, "hand", or "missing_tool". */
function pick(names: string[], state: string, allowNoDrop = false): string {
  try {
    return pickTool(botWith(names), block(state), allowNoDrop) ?? "hand";
  } catch (error) {
    if (error instanceof ActionError) return error.code;
    throw error;
  }
}

// 17b2 (tools.ts breakKnobs): 17b's rule in pickTool is tried with 17b2's knob off (17b2's own rule: breakDig17b2.test.ts).
beforeEach(() => {
  breakKnobs.on = false;
});

afterEach(() => {
  snowHandKnobs.on = true;
  breakKnobs.on = true;
});

test("17b: the snow layer and the snow block with nothing carried (z17e-s6's respawn): the line refuses them, the fix digs them with the hand", () => {
  snowHandKnobs.on = false;
  assert.equal(pick([], "snow[layers=1]"), "missing_tool");
  assert.equal(pick([], "snow_block"), "missing_tool");
  snowHandKnobs.on = true;
  assert.equal(pick([], "snow[layers=1]"), "hand");
  assert.equal(pick([], "snow[layers=8]"), "hand");
  assert.equal(pick([], "snow_block"), "hand");
});

test("17b: with a pickaxe and a sword but no shovel the snow is dug with the hand (no tool worn for nothing), with a shovel by the shovel (the snowballs)", () => {
  assert.equal(pick(["stone_pickaxe", "stone_sword", "dirt"], "snow[layers=1]"), "hand");
  assert.equal(pick(["stone_pickaxe", "stone_sword"], "snow_block"), "hand");
  assert.equal(pick(["stone_pickaxe", "wooden_shovel"], "snow[layers=1]"), "wooden_shovel");
  assert.equal(pick(["iron_pickaxe", "stone_shovel"], "snow_block"), "stone_shovel");
  const shovel = chooseTool(botWith(["wooden_shovel"]), block("snow_block"), false);
  assert.equal(shovel.harvests, true);
  assert.equal(chooseTool(botWith([]), block("snow_block"), false).harvests, false, "the hand still harvests nothing (the drop is lost)");
});

test("17b: only snow: stone, deepslate and an ore with nothing carried are refused as before (never dug by hand), a cobweb with no sword nor shears too", () => {
  for (const state of ["stone", "deepslate", "coal_ore", "cobblestone", "cobweb"]) {
    assert.equal(pick([], state), "missing_tool", state);
  }
  assert.equal(pick(["wooden_pickaxe"], "iron_ore"), "missing_tool", "iron ore to a wooden pickaxe");
  assert.deepEqual([...DUG_BY_HAND].sort(), ["snow", "snow_block"]);
  assert.equal(dugByHand("powder_snow"), false);
  assert.equal(dugByHand("stone"), false);
});

test("17b: what needs no tool is as it was in both arms (dirt, grass, sand, gravel, powder snow, ice: the hand)", () => {
  for (const on of [false, true]) {
    snowHandKnobs.on = on;
    for (const state of ["dirt", "grass_block[snowy=true]", "sand", "gravel", "powder_snow", "ice", "packed_ice"]) {
      assert.equal(pick([], state), "hand", `${state} ${on ? "fix" : "line"}`);
    }
  }
});

test("17b: allowNoDrop (a way cleared) digs snow in both arms, as before", () => {
  for (const on of [false, true]) {
    snowHandKnobs.on = on;
    assert.equal(pick([], "snow[layers=1]", true), "hand");
    assert.equal(pick(["stone_pickaxe"], "snow_block", true), "hand");
  }
});
