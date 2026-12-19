import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { fixPickaxeMaterials } from "./knowledge";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const loadRegistry = require("prismarine-registry") as (version: string) => Bot["registry"];
// eslint-disable-next-line @typescript-eslint/no-require-imports
const loadBlock = require("prismarine-block") as (registry: Bot["registry"]) => { fromStateId(stateId: number, biome: number): { digTime(tool: number | null, creative: boolean, inWater: boolean, notOnGround: boolean, enchantments: unknown[], effects: object): number } };

test("pickaxe blocks dig as fast as in the game once their material is fixed", () => {
  const registry = loadRegistry("1.21.11");
  const digMs = (block: string, tool: string): number => {
    const Block = loadBlock(registry);
    return Block.fromStateId(registry.blocksByName[block].defaultState, 0).digTime(registry.itemsByName[tool].id, false, false, false, [], {});
  };
  const brokenObsidian = digMs("obsidian", "diamond_pickaxe");
  const fixed = fixPickaxeMaterials(registry);
  if (brokenObsidian === 75000) assert.ok(fixed >= 100, `fixed ${fixed} blocks`);
  // The game: hardness x 1.5 / tool speed, in whole ticks.
  assert.ok(Math.abs(digMs("obsidian", "diamond_pickaxe") - 9400) <= 100, `obsidian: ${digMs("obsidian", "diamond_pickaxe")} ms`);
  assert.ok(Math.abs(digMs("iron_ore", "stone_pickaxe") - 1150) <= 100, `iron ore: ${digMs("iron_ore", "stone_pickaxe")} ms`);
  assert.ok(Math.abs(digMs("diamond_ore", "iron_pickaxe") - 750) <= 100, `diamond ore: ${digMs("diamond_ore", "iron_pickaxe")} ms`);
  // Stone was right all along and stays so.
  assert.ok(Math.abs(digMs("stone", "stone_pickaxe") - 600) <= 100, `stone: ${digMs("stone", "stone_pickaxe")} ms`);
  assert.equal(fixPickaxeMaterials(registry), 0, "nothing left to fix");
});
