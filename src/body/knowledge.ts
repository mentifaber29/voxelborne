import type { Bot } from "mineflayer";
import { matchesName } from "../core/conditions";
import { ActionError } from "./errors";

type Registry = Bot["registry"];

function suggestions(names: string[], query: string): string[] {
  const token = query.replace(/^minecraft:/, "").split("_").sort((a, b) => b.length - a.length)[0] ?? query;
  return names.filter((n) => n.includes(token)).slice(0, 6);
}

function stripNamespace(name: unknown, what: string): string {
  if (typeof name !== "string" || !name) {
    throw new ActionError("invalid_argument", `${what} must be a name like "oak_log", got ${JSON.stringify(name)}`);
  }
  return name.replace(/^minecraft:/, "");
}

/**
 * The 1.21.11 game data gives 108 pickaxe blocks (iron, gold, redstone and diamond ores, obsidian,
 * ancient debris, metal and copper blocks) a tool-tier tag such as "incorrect_for_wooden_tool"
 * as their material instead of "mineable/pickaxe". Their dig time then ignores the pickaxe:
 * obsidian takes 75 s with a diamond pickaxe instead of 9.4 s, and mineflayer holds the dig for
 * all of it. Every one of them is a pickaxe block, so they get the pickaxe material back.
 * Blocks copy the material from the registry when they are made, so this fixes every dig time
 * from then on, the pathfinder's included. Returns how many blocks it fixed.
 */
export function fixPickaxeMaterials(registry: Registry): number {
  const pickaxe = "mineable/pickaxe";
  if (!(registry.materials as Record<string, unknown>)[pickaxe]) return 0;
  let fixed = 0;
  for (const block of registry.blocksArray) {
    if (typeof block.material === "string" && block.material.startsWith("incorrect_for_")) {
      block.material = pickaxe;
      fixed += 1;
    }
  }
  return fixed;
}

/** Looks an item up by exact name; the error lists similar names so a typo is easy to fix. */
export function requireItem(registry: Registry, name: unknown): { id: number; name: string; stackSize: number } {
  const clean = stripNamespace(name, "item");
  const item = registry.itemsByName[clean];
  if (!item) {
    const similar = suggestions(Object.keys(registry.itemsByName), clean);
    throw new ActionError("invalid_argument", `unknown item "${clean}"${similar.length ? `; similar: ${similar.join(", ")}` : ""}`);
  }
  return item;
}

/** 7g: a pattern's block ids, by registry: a wildcard's match over the 1,100 block names took 0.3 to 0.5 ms a search. */
const blockIdsByPattern = new WeakMap<object, Map<string, number[]>>();

/** Block ids whose name matches the pattern ("*" wildcard allowed). Throws when nothing matches. */
export function requireBlockIds(registry: Registry, pattern: unknown): number[] {
  const clean = stripNamespace(pattern, "block");
  let known = blockIdsByPattern.get(registry as unknown as object);
  const kept = known?.get(clean);
  if (kept) return kept.slice();
  const ids = registry.blocksArray.filter((b) => matchesName(clean, b.name)).map((b) => b.id);
  if (ids.length === 0) {
    const similar = suggestions(registry.blocksArray.map((b) => b.name), clean.replace(/\*/g, ""));
    throw new ActionError("invalid_argument", `no block is named "${clean}"${similar.length ? `; similar: ${similar.join(", ")}` : ""}`);
  }
  if (!known) {
    known = new Map();
    blockIdsByPattern.set(registry as unknown as object, known);
  }
  // A program may make up names in a loop: the first thousand kept.
  if (known.size < 1000) known.set(clean, ids.slice());
  return ids;
}

export interface RecipeInfo {
  /** Item name -> how many one craft consumes. */
  ingredients: Record<string, number>;
  /** How many items one craft produces. */
  yields: number;
  needsTable: boolean;
}

/** Every way to craft an item, whether or not the ingredients are at hand. */
export function recipesFor(bot: Bot, itemName: unknown): RecipeInfo[] {
  const item = requireItem(bot.registry, itemName);
  const seen = new Set<string>();
  const out: RecipeInfo[] = [];
  for (const recipe of bot.recipesAll(item.id, null, true)) {
    const ingredients: Record<string, number> = {};
    for (const delta of recipe.delta) {
      if (delta.count < 0) {
        const name = bot.registry.items[delta.id]?.name ?? String(delta.id);
        ingredients[name] = (ingredients[name] ?? 0) - delta.count;
      }
    }
    const key = JSON.stringify(Object.entries(ingredients).sort());
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ingredients, yields: recipe.result.count, needsTable: recipe.requiresTable });
  }
  return out;
}

export interface ToolInfo {
  /** False when the block drops its items even when broken by hand. */
  needsTool: boolean;
  /** Tools that make the block drop, weakest first. Empty when no tool is needed. */
  tools: string[];
}

const TIER_ORDER = ["wooden", "golden", "stone", "copper", "iron", "diamond", "netherite"];

function tierRank(toolName: string): number {
  const index = TIER_ORDER.findIndex((tier) => toolName.startsWith(`${tier}_`));
  return index === -1 ? TIER_ORDER.length : index;
}

export function toolsForBlock(bot: Bot, blockName: unknown): ToolInfo {
  const clean = stripNamespace(blockName, "block");
  const block = bot.registry.blocksByName[clean];
  if (!block) {
    const similar = suggestions(bot.registry.blocksArray.map((b) => b.name), clean);
    throw new ActionError("invalid_argument", `unknown block "${clean}"${similar.length ? `; similar: ${similar.join(", ")}` : ""}`);
  }
  const harvest = block.harvestTools;
  if (!harvest) {
    return { needsTool: false, tools: [] };
  }
  const tools = Object.keys(harvest)
    .map((id) => bot.registry.items[Number(id)]?.name)
    .filter((name): name is string => Boolean(name))
    .sort((a, b) => tierRank(a) - tierRank(b));
  return { needsTool: true, tools };
}
