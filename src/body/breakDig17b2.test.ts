// Round 17b2 (docs/phases/17b2.md, tools.ts breakKnobs): the owner's word of 2026-12-02 on 17b: refusing a dig is right when the
// bot wants the item (mc.collect), not when it only breaks a block (mc.mine, digDown's stair, the body's own digs to clear a way).
// With the game's own blocks and items (prismarine): mc.mine's tool (blocks.ts pickForDig) breaks snow, the snow block and a
// cobweb with nothing that makes them drop; refuses stone with no pickaxe (never dug by hand: the existing words) and an ore with
// too weak a pickaxe (the drop would be lost: said so, allowNoDrop named); mc.collect's (forDrop) refuses snow and a cobweb with
// nothing that makes them drop and says mc.mine breaks them. The line (the knob off): 17b's (snow by hand in every dig, a cobweb
// refused by mc.mine).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { pickForDig, type MineOptions } from "./blocks";
import { cobwebKnobs } from "./cobweb";
import { ActionError } from "./errors";
import { breakKnobs, breaksWithoutDrop } from "./tools";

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

/** The dig's answer: the item, "hand", or the error's code and words. */
function dig(names: string[], state: string, options: MineOptions = {}): string {
  try {
    return pickForDig(botWith(names), block(state), options) ?? "hand";
  } catch (error) {
    if (error instanceof ActionError) return `${error.code}: ${error.message}`;
    throw error;
  }
}

afterEach(() => {
  breakKnobs.on = true;
  cobwebKnobs.mineCutter = true;
});

test("17b2: the blocks a dig that only breaks breaks with nothing that makes them drop: those whose harvest tools are no pickaxe", () => {
  const bot = botWith([]);
  for (const name of ["snow[layers=1]", "snow_block", "cobweb"]) assert.equal(breaksWithoutDrop(bot, block(name)), true, name);
  for (const name of ["stone", "deepslate", "iron_ore", "diamond_ore", "obsidian", "ancient_debris", "iron_block", "dirt", "sand", "powder_snow", "oak_log", "ice"]) assert.equal(breaksWithoutDrop(bot, block(name)), false, name);
  breakKnobs.on = false;
  assert.equal(breaksWithoutDrop(bot, block("cobweb")), false, "the line");
});

test("17b2: mc.mine breaks snow, the snow block and a cobweb with nothing that makes them drop; a sword or shears still cut the cobweb (its string)", () => {
  assert.equal(dig([], "snow[layers=1]"), "hand");
  assert.equal(dig([], "snow_block"), "hand");
  assert.equal(dig([], "cobweb"), "hand");
  assert.equal(dig(["stone_pickaxe"], "cobweb"), "hand", "a pickaxe is no faster");
  assert.equal(dig(["stone_sword"], "cobweb"), "stone_sword");
  assert.equal(dig(["wooden_shovel"], "snow_block"), "wooden_shovel");
});

test("17b2: mc.mine keeps refusing stone with no pickaxe (the existing words, never by hand) and an ore with too weak a pickaxe (its drop would be lost, said so)", () => {
  const stone = dig([], "stone");
  assert.match(stone, /^missing_tool: stone drops nothing without a tool; needs one of: wooden_pickaxe/);
  assert.doesNotMatch(stone, /mc\.mine does not break|allowNoDrop/);
  const ore = dig(["wooden_pickaxe"], "iron_ore");
  assert.match(ore, /^missing_tool: iron_ore drops nothing without a tool; needs one of: stone_pickaxe.*: mc\.mine does not break it with what you carry, its drop would be lost \(allowNoDrop: true breaks it anyway\)$/);
  assert.match(dig(["stone_pickaxe"], "obsidian"), /^missing_tool: obsidian .*its drop would be lost/);
  assert.equal(dig(["wooden_pickaxe"], "iron_ore", { allowNoDrop: true }), "wooden_pickaxe", "allowNoDrop as before (the fastest)");
  assert.equal(dig(["wooden_pickaxe"], "stone"), "wooden_pickaxe");
  assert.equal(dig(["stone_pickaxe"], "iron_ore"), "stone_pickaxe");
});

test("17b2: mc.collect (forDrop) refuses snow and a cobweb with nothing that makes them drop and says mc.mine breaks them; what it can take as before", () => {
  assert.match(dig([], "snow[layers=1]", { forDrop: true }), /^missing_tool: snow drops nothing without a tool; needs one of: wooden_shovel.*: mc\.collect is for the drop; mc\.mine breaks it without one$/);
  // 20e2 (docs/phases/20e2.md, cobwebKnobs.mineCutter): mc.mine does not break a cobweb without a sword or shears either (api.ts);
  // mc.collect's words say so. The knob off: 17b2's words.
  assert.match(dig(["stone_pickaxe"], "cobweb", { forDrop: true }), /^missing_tool: cobweb .*: a cobweb is mined only with a sword or shears$/);
  cobwebKnobs.mineCutter = false;
  assert.match(dig(["stone_pickaxe"], "cobweb", { forDrop: true }), /^missing_tool: cobweb .*mc\.mine breaks it without one$/);
  cobwebKnobs.mineCutter = true;
  assert.equal(dig(["shears"], "cobweb", { forDrop: true }), "shears");
  assert.equal(dig([], "dirt", { forDrop: true }), "hand");
  assert.equal(dig(["wooden_shovel"], "snow_block", { forDrop: true }), "wooden_shovel");
  assert.match(dig(["wooden_pickaxe"], "iron_ore", { forDrop: true }), /^missing_tool: iron_ore drops nothing without a tool; needs one of: stone_pickaxe, [a-z_, ]+$/, "an ore: the words as before");
});

test("17b2: the line (breakKnobs off) is 17b's: mc.mine refuses a cobweb with nothing to cut it, snow by hand in every dig (mc.collect's too)", () => {
  breakKnobs.on = false;
  assert.match(dig([], "cobweb"), /^missing_tool: cobweb drops nothing without a tool; needs one of: [a-z_, ]+$/);
  assert.equal(dig([], "snow[layers=1]"), "hand");
  assert.equal(dig([], "snow[layers=1]", { forDrop: true }), "hand");
  assert.match(dig(["wooden_pickaxe"], "iron_ore"), /^missing_tool: iron_ore drops nothing without a tool; needs one of: [a-z_, ]+$/);
});
