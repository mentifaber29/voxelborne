// smelt1 (docs/phases/smelt1.md): mc.smelt's item read as what smelting gives when it is no input carried (smeltFrom.ts), the
// pure choice of the input and the table of the game's smelting recipes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SMELT_FROM, SMELT_INPUTS, inputsWords, smeltInputFor } from "./smeltFrom";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const data = require("minecraft-data")("1.21.11") as { itemsByName: Record<string, { id: number }> };

test("smelt1: an ingot named is its raw ore carried; the input named stays the input (the line)", () => {
  assert.deepEqual(smeltInputFor("iron_ingot", { raw_iron: 3 }, 3), {
    input: "raw_iron",
    read: "iron_ingot is what smelting gives; it is smelted from raw_iron, iron_ore or deepslate_iron_ore"
  });
  assert.deepEqual(smeltInputFor("raw_iron", { raw_iron: 3 }, 3), { input: "raw_iron", read: null });
  assert.equal(smeltInputFor("gold_ingot", { raw_gold: 5, gold_ore: 5 }, 4).input, "raw_gold", "raw before the ore");
  // The first carried in the count asked; else the one carried most.
  assert.equal(smeltInputFor("iron_ingot", { raw_iron: 2, iron_ore: 5 }, 3).input, "iron_ore");
  assert.equal(smeltInputFor("iron_ingot", { raw_iron: 2, deepslate_iron_ore: 1 }, 3).input, "raw_iron");
  // None carried: the first input, whose refusal (need 3 raw_iron) then says the read.
  const none = smeltInputFor("iron_ingot", {}, 3);
  assert.equal(none.input, "raw_iron");
  assert.ok(none.read);
});

test("smelt1: food, glass, charcoal and stone by what they become; stone carried is stone to smelt (into smooth_stone)", () => {
  assert.equal(smeltInputFor("cooked_beef", { beef: 4 }, 4).input, "beef");
  assert.equal(smeltInputFor("glass", { red_sand: 8 }, 8).input, "red_sand");
  assert.equal(smeltInputFor("charcoal", { oak_log: 5, planks: 3 }, 2).input, "oak_log");
  assert.equal(smeltInputFor("stone", { cobblestone: 20 }, 8).input, "cobblestone");
  assert.deepEqual(smeltInputFor("stone", { stone: 4, cobblestone: 20 }, 8), { input: "stone", read: null }, "an input carried is the input");
  // No furnace output at all: as named (its refusal is the line's).
  assert.deepEqual(smeltInputFor("diamond_pickaxe", { diamond: 3 }, 1), { input: "diamond_pickaxe", read: null });
  assert.equal(inputsWords("charcoal"), "dark_oak_log, dark_oak_wood, stripped_dark_oak_log or one of 33 more");
  assert.equal(inputsWords("glass"), "sand or red_sand");
});

test("smelt1: an output's name never melts gear: no nugget of tools and armour in the table", () => {
  for (const nugget of ["iron_nugget", "gold_nugget", "copper_nugget"]) assert.equal(SMELT_FROM[nugget], undefined, nugget);
  const gear = /_(axe|boots|chestplate|helmet|hoe|horse_armor|leggings|nautilus_armor|pickaxe|shovel|spear|sword)$/;
  for (const input of SMELT_INPUTS) assert.ok(!gear.test(input), input);
});

test("smelt1: every name of the table is an item of 1.21.11; the ores' raw kinds first; the knob off is the line", () => {
  for (const [output, inputs] of Object.entries(SMELT_FROM)) {
    assert.ok(data.itemsByName[output], `output ${output}`);
    for (const input of inputs) assert.ok(data.itemsByName[input], `input ${input} of ${output}`);
    const raw = inputs.findIndex((n) => n.startsWith("raw_"));
    if (raw >= 0) assert.equal(raw, 0, `${output}: raw first`);
  }
  assert.deepEqual(SMELT_FROM.iron_ingot, ["raw_iron", "iron_ore", "deepslate_iron_ore"]);
  assert.deepEqual(smeltInputFor("iron_ingot", { raw_iron: 3 }, 3, false), { input: "iron_ingot", read: null });
});
