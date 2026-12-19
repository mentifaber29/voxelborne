// 5s: the diamond pickaxe kept for what only it harvests.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { EventEmitter } from "node:events";
import { chooseTool, spareToolsWhenPathfinding, toolKnobs } from "./tools";

const ITEMS: Record<string, number> = { stone_pickaxe: 1, iron_pickaxe: 2, diamond_pickaxe: 3, shears: 4, iron_sword: 5, stone_sword: 6 };
const SPEED: Record<number, number> = { 1: 4, 2: 6, 3: 8, 4: 15, 5: 15, 6: 15 };

function botWith(names: string[]): Bot {
  const slots: unknown[] = new Array(46).fill(null);
  names.forEach((name, i) => (slots[36 + i] = { name, type: ITEMS[name] }));
  return { entity: { effects: {} }, inventory: { slots } } as unknown as Bot;
}

/** A block of `hardness` that any pickaxe of at least `minTier` harvests (1 stone, 2 iron, 3 diamond). */
function block(name: string, minTier: number): Block {
  return {
    name,
    harvestTools: { 1: true, 2: true, 3: true },
    canHarvest: (type: number | null) => type !== null && type >= minTier,
    digTime: (type: number | null) => (type === null ? 10000 : 1000 / SPEED[type])
  } as unknown as Block;
}

test("chooseTool (5s): stone with an iron and a diamond pickaxe is dug with the iron one; obsidian with the diamond; a stone pickaxe before both", () => {
  assert.equal(chooseTool(botWith(["iron_pickaxe", "diamond_pickaxe"]), block("deepslate", 1), false).item?.name, "iron_pickaxe");
  assert.equal(chooseTool(botWith(["iron_pickaxe", "diamond_pickaxe"]), block("obsidian", 3), false).item?.name, "diamond_pickaxe");
  assert.equal(chooseTool(botWith(["iron_pickaxe", "diamond_pickaxe", "stone_pickaxe"]), block("stone", 1), false).item?.name, "stone_pickaxe");
  assert.equal(chooseTool(botWith(["diamond_pickaxe"]), block("stone", 1), false).item?.name, "diamond_pickaxe", "the diamond one when it is the only one");
  assert.equal(chooseTool(botWith(["iron_pickaxe", "diamond_pickaxe"]), block("diamond_ore", 2), false).item?.name, "iron_pickaxe");
});

test("6f: a cobweb is cut with a sword, the cheapest carried, not with shears (they give the cobweb block, a sword the string)", () => {
  const cobweb = { name: "cobweb", harvestTools: { 4: true, 5: true, 6: true }, canHarvest: (type: number | null) => type !== null && type >= 4, digTime: (type: number | null) => (type === null ? 20000 : 1000 / SPEED[type]) } as unknown as Block;
  assert.equal(chooseTool(botWith(["shears", "iron_sword"]), cobweb, false).item?.name, "iron_sword");
  assert.equal(chooseTool(botWith(["iron_sword", "shears", "stone_sword"]), cobweb, false).item?.name, "stone_sword");
  assert.equal(chooseTool(botWith(["shears"]), cobweb, false).item?.name, "shears", "no sword: the shears");
});

test("w12: the pathfinder's tool for a kind of block is chosen once, until the inventory or the effects change", () => {
  // A search asks for every block it might dig; each choice walked the inventory (8 % of the agents' process in the profile).
  const bot = botWith(["stone_pickaxe"]) as unknown as Bot & EventEmitter & { inventory: EventEmitter & { slots: unknown[] }; pathfinder: { bestHarvestTool(b: Block): { name: string } | null } };
  const events = new EventEmitter();
  Object.assign(bot, { on: events.on.bind(events), emit: events.emit.bind(events), pathfinder: {} });
  const inventory = new EventEmitter();
  Object.assign(bot.inventory, { on: inventory.on.bind(inventory), emit: inventory.emit.bind(inventory) });
  spareToolsWhenPathfinding(bot);
  let timed = 0;
  const stone = block("stone", 1);
  const digTime = stone.digTime.bind(stone);
  (stone as { digTime: unknown }).digTime = (...args: Parameters<typeof digTime>) => (timed++, digTime(...args));
  Object.assign(stone, { type: 1 });
  assert.equal(bot.pathfinder.bestHarvestTool(stone)?.name, "stone_pickaxe");
  const first = timed;
  assert.ok(first > 0);
  assert.equal(bot.pathfinder.bestHarvestTool(stone)?.name, "stone_pickaxe");
  assert.equal(timed, first, "not chosen again");
  inventory.emit("updateSlot");
  assert.equal(bot.pathfinder.bestHarvestTool(stone)?.name, "stone_pickaxe");
  assert.ok(timed > first, "the inventory changed: chosen anew");
  const second = timed;
  events.emit("entityEffect");
  bot.pathfinder.bestHarvestTool(stone);
  assert.ok(timed > second, "an effect changed (haste, mining fatigue): chosen anew");
  toolKnobs.pathToolCache = false;
  try {
    const third = timed;
    bot.pathfinder.bestHarvestTool(stone);
    bot.pathfinder.bestHarvestTool(stone);
    assert.ok(timed >= third + 2, "the knob off: every time, as before");
  } finally {
    toolKnobs.pathToolCache = true;
  }
});
