import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Item } from "prismarine-item";

/** Tool tiers from cheap to precious. Gold digs fast but breaks after 32 uses, so it counts as cheap. */
const TIERS: Array<[prefix: string, rank: number]> = [
  ["wooden_", 0],
  ["golden_", 0],
  ["stone_", 1],
  ["copper_", 1],
  ["iron_", 2],
  ["diamond_", 3],
  ["netherite_", 4]
];
/** Tools of this tier and better are kept for blocks that cheaper ones cannot harvest. */
const PRECIOUS_RANK = 2;
/**
 * 7p (the owner's word, 2026-11-22: a spare pickaxe always carried): a tool with less than this of its uses left is
 * worn: kept back while one as quick is not (the spare is used, and the body makes a new spare, earlyGear.ts).
 */
export const WORN_TOOL = 0.15;

/** The share of its uses an item has left (1 for one that does not wear). */
export function usesLeftShare(item: { maxDurability?: number; durabilityUsed?: number } | null): number {
  const max = item?.maxDurability ?? 0;
  if (!item || max <= 0) return 1;
  return Math.max(0, max - (item.durabilityUsed ?? 0)) / max;
}

export function tierRank(name: string): number {
  return TIERS.find(([prefix]) => name.startsWith(prefix))?.[1] ?? -1;
}

export interface ToolChoice {
  /** The item to hold, or null for the bare hand. */
  item: Item | null;
  /** Whether the block drops something when dug with it. */
  harvests: boolean;
}

function carriedItems(bot: Bot): Item[] {
  const items: Item[] = [];
  for (let i = 5; i < bot.inventory.slots.length; i++) {
    const item = bot.inventory.slots[i];
    if (item) items.push(item);
  }
  return items;
}

/**
 * What to dig a block with. Among the carried items (and the bare hand) that make it drop, the
 * fastest one that is not precious; iron and better are used only when nothing cheaper will
 * do. Digging a staircase through a few hundred blocks of stone with the iron pickaxe wears it
 * out before the bot ever reaches a diamond.
 *
 * When nothing carried makes the block drop: with `allowNoDrop`, the fastest item at all, so
 * the block is still dug (its drop is lost); without it, null with harvests false.
 */
export function chooseTool(bot: Bot, block: Block, allowNoDrop: boolean): ToolChoice {
  const effects = bot.entity.effects;
  const time = (item: Item | null): number => block.digTime(item ? item.type : null, false, false, false, [], effects);
  const options: Array<Item | null> = [null, ...carriedItems(bot)];
  const needsTool = Boolean(block.harvestTools);
  const harvesting = needsTool ? options.filter((item) => block.canHarvest(item ? item.type : null)) : options;
  // 7p: of the quickest, what does not wear first (the hand, as before), then a tool not worn, then the one with the
  // fewest uses left (one used up at a time: the other is the spare).
  const wears = (item: Item | null): boolean => !!item && (item.maxDurability ?? 0) > 0;
  const worn = (item: Item | null): boolean => usesLeftShare(item) < WORN_TOOL;
  const left = (item: Item | null): number => (item && wears(item) ? item.maxDurability - (item.durabilityUsed ?? 0) : Infinity);
  const fastest = (items: Array<Item | null>): Item | null =>
    items.reduce((best, item) => {
      const t = time(item);
      const tb = time(best);
      if (t < tb - 1e-9) return item;
      if (t > tb + 1e-9) return best;
      if (wears(item) !== wears(best)) return wears(best) ? item : best;
      if (worn(item) !== worn(best)) return worn(best) ? item : best;
      return left(item) < left(best) ? item : best;
    }, items[0]);

  if (harvesting.length > 0) {
    // 6f: a cobweb gives string only to a sword (shears give the cobweb block, which nothing needs; the
    // server test): the cheapest sword when one is carried.
    const swords = block.name === "cobweb" ? harvesting.filter((item): item is Item => !!item && item.name.endsWith("_sword")) : [];
    if (swords.length > 0) return { item: swords.reduce((best, s) => (tierRank(s.name) < tierRank(best.name) ? s : best)), harvests: true };
    const cheap = harvesting.filter((item) => !item || tierRank(item.name) < PRECIOUS_RANK);
    if (cheap.length > 0) return { item: fastest(cheap), harvests: true };
    // 5s: no cheap one: the lowest tier that harvests it, the fastest of that tier. Before, the
    // fastest of all, so with an iron and a diamond pickaxe the stairs and tunnels of r1's way down
    // were dug with the diamond one, and it wore out before the obsidian (5s's second and third r1
    // runs, at 2,599 s and before 2,741 s; 5m's run in the Nether): obsidian then could not be mined.
    const lowest = Math.min(...harvesting.map((item) => (item ? tierRank(item.name) : -1)));
    return { item: fastest(harvesting.filter((item) => (item ? tierRank(item.name) : -1) === lowest)), harvests: true };
  }
  return { item: allowNoDrop ? fastest(options) : null, harvests: false };
}

/**
 * 17b (docs/phases/17b.md), the owner's word of 2026-12-02: snow is never refused by a dig: it is like dirt, and with no
 * fitting tool it is dug with the hand. z17e-s6's last program, `mc.digDown(58, { maxSteps: 10 })` on the snow layer of its
 * respawn with nothing carried, failed at once with "snow drops nothing without a tool; needs one of: wooden_shovel, ...":
 * the snow layer and the snow block drop their snowballs only to a shovel (their harvest tools), so a dig that wants a drop
 * (descend.ts's stair without a pickaxe, mc.mine and mc.collect) refused them, while a player digs either with the bare hand
 * in a moment (the layer 0.5 s, the block 1 s, the snowballs lost). Only these two: not the other blocks that drop nothing
 * without their tool (the owner's "never dig stone by hand" stays), and not powder snow (it has no harvest tool: never
 * refused; 16n's block that hurts). `on` false: the line's refusal.
 */
export const snowHandKnobs = { on: true };
/** 17b: the blocks dug with the hand (their drop lost) when nothing carried makes them drop. */
export const DUG_BY_HAND: ReadonlySet<string> = new Set(["snow", "snow_block"]);

/** 17b: a block dug with the hand when no carried tool makes it drop, as dirt is (snowHandKnobs). 17b2: breakKnobs' rule instead. */
export function dugByHand(name: string): boolean {
  return snowHandKnobs.on && !breakKnobs.on && DUG_BY_HAND.has(name);
}

/**
 * 17b2 (docs/phases/17b2.md), the owner's word of 2026-12-02 on 17b's report: "if one wants to mine something (for its item)
 * but does not have the right tool, it does not work; but if one only wants to break it, because one wants to get down to the
 * stone or out of a hole, there should be no error". The refusal (`missing_tool`) is the body's own (blocks.ts pickTool), not
 * mineflayer's: bot.dig breaks whatever can be broken. So a dig that only breaks (mc.mine, digDown's stair, the body's own digs
 * to clear a way) breaks a block that drops nothing with what is carried; a dig for the item (mc.collect) refuses it, as the
 * game gives nothing. Two kept, with their words: a block a pickaxe harvests, with no pickaxe carried (stone: never dug by hand,
 * the owner's rule; 9f's pickaxe made first) or with too weak a one (an ore, a metal block, obsidian: the drop would be lost).
 * What is left in 1.21.11: the snow layer and the snow block (shovels), the cobweb (a sword or shears). 17b's snow rule (in
 * pickTool, for every dig, mc.collect's too) gives way to this one. `on` false: 17b's line.
 */
export const breakKnobs = { on: true };

/** 17b2: whether a dig that only breaks breaks this block with no tool that makes it drop: harvest tools, none a pickaxe. */
export function breaksWithoutDrop(bot: Pick<Bot, "registry">, block: Pick<Block, "harvestTools">): boolean {
  if (!breakKnobs.on) return false;
  const tools = block.harvestTools ? Object.keys(block.harvestTools) : [];
  if (tools.length === 0) return false;
  return !tools.some((id) => bot.registry.items[Number(id)]?.name.endsWith("_pickaxe"));
}

export const toolKnobs = {
  /** Off: the pathfinder's tool for a block is chosen anew at every block of a search (the line before w12). */
  pathToolCache: true
};

/**
 * Let the pathfinder dig its way with the same care, instead of always taking the fastest tool.
 *
 * w12: chosen once per kind of block until the inventory or the bot's effects change. A search asks
 * for every block it might dig, thousands in a plan, and each choice walked the whole inventory and
 * timed every item: 8 % of the agents' process in the village run's profile (pathBudget.ts). The
 * choice reads only the block's kind, what is carried (with its wear) and the effects.
 */
export function spareToolsWhenPathfinding(bot: Bot): void {
  const chosen = new Map<number, Item | null>();
  const forget = (): void => chosen.clear();
  (bot.inventory as unknown as { on?(event: string, listener: () => void): void } | undefined)?.on?.("updateSlot", forget);
  bot.on("entityEffect", forget);
  bot.on("entityEffectEnd", forget);
  bot.on("spawn", forget);
  bot.pathfinder.bestHarvestTool = (block: Block) => {
    if (!toolKnobs.pathToolCache || typeof block.type !== "number") return chooseTool(bot, block, true).item;
    const had = chosen.get(block.type);
    if (had !== undefined) return had;
    const item = chooseTool(bot, block, true).item;
    chosen.set(block.type, item);
    return item;
  };
}

export interface ToolWear {
  name: string;
  usesLeft: number;
  maxUses: number;
}

/** Every carried item that wears out, with how many uses it has left. */
export function toolWear(bot: Bot): ToolWear[] {
  return carriedItems(bot)
    .filter((item) => typeof item.maxDurability === "number" && item.maxDurability > 0)
    .map((item) => ({ name: item.name, usesLeft: item.maxDurability - (item.durabilityUsed ?? 0), maxUses: item.maxDurability }))
    .sort((a, b) => tierRank(b.name) - tierRank(a.name) || a.name.localeCompare(b.name));
}
