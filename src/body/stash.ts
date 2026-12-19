import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { createApi } from "./api";
import { isEndRun } from "./bowLock";
import { throwIfAborted, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { keptClearAt, nearestClear } from "./keepClear";
import { depositFoodRefused } from "./roomFood";
import { codeChests } from "./siteRules";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";

/**
 * 12d (the owner's word, 2026-11-27): a sub-agent that leaves the game puts everything it still
 * carries into a chest placed right beside itself (a second one when one is not enough), never to its
 * parent, so that when it joins again under the same name (the server keeps its place) it stands
 * beside that chest and takes its gear back. What its part asks for it delivers itself before; this
 * is the rest. As a player does it: armour taken off into the inventory, a chest crafted from planks
 * (or planks from a log first), placed, filled through its window. No command.
 */

export interface StashChest {
  position: Vec3Like;
  /** What went into it, counted per deposit (a double chest's window shows both halves). */
  items: Record<string, number>;
}

export interface StashResult {
  dimension: string;
  /** The chests filled (none when nothing was carried or none could be placed). */
  chests: StashChest[];
  /** What is still carried (worn included) afterwards. */
  left: Record<string, number>;
  /** Why not everything went in, when it did not. */
  why?: string;
}

export interface TakeBackResult {
  /** What was taken out of the chests. */
  took: Record<string, number>;
  /** The chests looked into. */
  chests: Vec3Like[];
  /** The armour put on after. */
  wore: string[];
  why?: string;
}

const WORN: Array<{ slot: number; dest: "head" | "torso" | "legs" | "feet" | "off-hand" }> = [
  { slot: 5, dest: "head" },
  { slot: 6, dest: "torso" },
  { slot: 7, dest: "legs" },
  { slot: 8, dest: "feet" },
  { slot: 45, dest: "off-hand" }
];
/** A double chest holds 54 stacks, more than a player carries (41 slots): two chests are always enough. */
const MAX_CHESTS = 2;
const OPEN = new Set(["air", "cave_air", "void_air"]);

/** The planks a log or stem makes ("stripped_oak_log" -> "oak_planks"), or null for anything else. */
export function planksFor(item: string): string | null {
  const m = /^(?:stripped_)?(\w+?)_(?:log|wood|stem|hyphae)$/.exec(item);
  return m ? `${m[1]}_planks` : null;
}

/**
 * Where a chest may stand beside the bot: an open cell on a full block with no full block over it (a
 * chest with one over it does not open), not the cells the bot stands in; the nearest first, and a
 * cell next to `beside` (the first chest, for the second: a double chest) before all others.
 * `planned` (w11, keepClear.ts): what is planned on a column, where no chest goes.
 */
export function chestSpots(
  feet: Vec3Like,
  blockAt: (p: Vec3Like) => { name: string; boundingBox: string } | null,
  beside: Vec3Like | null = null,
  planned: (x: number, z: number) => string | null = () => null
): Vec3Like[] {
  const f = { x: Math.floor(feet.x), y: Math.floor(feet.y), z: Math.floor(feet.z) };
  const spots: Array<{ p: Vec3Like; score: number }> = [];
  for (const dy of [0, -1, 1]) {
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        if (dx === 0 && dz === 0) continue;
        const p = { x: f.x + dx, y: f.y + dy, z: f.z + dz };
        if (beside && p.x === beside.x && p.y === beside.y && p.z === beside.z) continue;
        if (planned(p.x, p.z) !== null) continue;
        const here = blockAt(p);
        const below = blockAt({ x: p.x, y: p.y - 1, z: p.z });
        const over = blockAt({ x: p.x, y: p.y + 1, z: p.z });
        if (!here || !below || !over || !OPEN.has(here.name) || below.boundingBox !== "block" || over.boundingBox === "block") continue;
        const next = beside !== null && p.y === beside.y && Math.abs(p.x - beside.x) + Math.abs(p.z - beside.z) === 1;
        spots.push({ p, score: (next ? -100 : 0) + Math.hypot(dx, dz) + Math.abs(dy) * 0.5 });
      }
    }
  }
  return spots.sort((a, b) => a.score - b.score).map((s) => s.p);
}

/** Armour, tools, weapons and a player's other kit: what a sub-agent takes back from its chest first. */
const KIT = /_(helmet|chestplate|leggings|boots|pickaxe|axe|shovel|hoe|sword|boat|bed)$|^(shield|bow|crossbow|arrow|bucket|water_bucket|flint_and_steel|shears|torch|crafting_table|furnace)$/;
/** Wood: logs, stems and planks (the owner's rules: wood always carried). */
const WOOD = /_(log|wood|stem|hyphae|planks)$/;

/**
 * What a sub-agent takes back from its chest when it joins: its armour, tools and weapons, then food,
 * then wood, as far as `freeSlots` stacks go; everything else stays in the chest.
 */
export function gearToTake(inChest: Record<string, number>, isFood: (item: string) => boolean, freeSlots: number, stackOf: (item: string) => number = () => 64): Record<string, number> {
  const rank = (item: string): number => (KIT.test(item) ? 0 : isFood(item) ? 1 : WOOD.test(item) ? 2 : -1);
  const wanted = Object.entries(inChest)
    .filter(([item, count]) => count > 0 && rank(item) >= 0)
    .sort((a, b) => rank(a[0]) - rank(b[0]) || b[1] - a[1]);
  const take: Record<string, number> = {};
  let slots = freeSlots;
  for (const [item, count] of wanted) {
    const stack = Math.max(1, stackOf(item));
    const n = Math.min(count, slots * stack);
    if (n <= 0) break;
    take[item] = n;
    slots -= Math.ceil(n / stack);
  }
  return take;
}

/**
 * The deposit's order: the makings of a next chest last (logs and planks, a table, a chest at the very
 * end). The deposit stops at the first item that does not fit, so a chest that fills keeps them out and
 * the second chest can still be had (the server test: a spare chest went into the first one, then the
 * second could not be made).
 */
export function depositOrder(loose: Record<string, number>): Record<string, number> {
  const rank = (item: string): number => (item === "chest" ? 2 : planksFor(item) !== null || item.endsWith("_planks") || item === "crafting_table" ? 1 : 0);
  return Object.fromEntries(Object.entries(loose).sort((a, b) => rank(a[0]) - rank(b[0])));
}

function addCounts(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const out = { ...a };
  for (const [item, n] of Object.entries(b)) out[item] = (out[item] ?? 0) + n;
  return out;
}

/** What the bot carries in its inventory proper (not worn), by item. */
function carriedLoose(bot: Bot): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

/** Takes off what it wears into free inventory slots, as many pieces as fit; how many came off. */
async function takeOff(ctx: ActionContext): Promise<number> {
  const { bot } = ctx;
  let off = 0;
  for (const w of WORN) {
    throwIfAborted(ctx);
    if (!bot.inventory.slots[w.slot] || bot.inventory.emptySlotCount() === 0) continue;
    await ctx.hand.run(() => bot.unequip(w.dest)).catch(() => undefined);
    if (!bot.inventory.slots[w.slot]) off += 1;
  }
  return off;
}

/** One chest carried: the carried one, else crafted (from planks, or planks from a log first). */
async function chestInHand(ctx: ActionContext, api: ReturnType<typeof createApi>): Promise<void> {
  const { bot } = ctx;
  const carried = countInventory(bot.inventory.slots);
  if ((carried.chest ?? 0) > 0) return;
  const planks = Object.entries(carried).filter(([n]) => n.endsWith("_planks")).reduce((a, [, c]) => a + c, 0);
  if (planks < 8) {
    // 8 planks for the chest, 4 more for a table when none is carried (the craft makes one from them).
    const need = 8 - planks + (carried.crafting_table ? 0 : 4);
    const log = Object.keys(carried).find((n) => planksFor(n) !== null);
    if (!log) throw new ActionError("missing_item", `no chest, ${planks} planks and no log to make one`, { item: "chest" });
    await api.craft(planksFor(log) as string, need);
  }
  await api.craft("chest", 1);
}

/**
 * Puts everything the bot carries (worn included) into a chest placed beside it, a second beside the
 * first when it is full. Best effort: what could not go in stays carried and the result says why.
 */
export async function stashAll(ctx: ActionContext): Promise<StashResult> {
  const { bot } = ctx;
  const api = createApi(ctx);
  const dimension = normalizeDimension(bot.game?.dimension);
  const chests: Array<StashChest & { full: boolean }> = [];
  const all = (): Record<string, number> => countInventory(bot.inventory.slots);
  // 25f2 (roomFood.ts depositFoodRefused): in the End run the food stays carried (mc.deposit refuses it).
  const kept = (name: string): boolean => depositFoodRefused([name], isEndRun(bot), (n) => !!(bot.registry.foodsByName as Record<string, unknown> | undefined)?.[n]).length > 0;
  const toGo = (): number => Object.keys(all()).filter((n) => !kept(n)).length;
  let why: string | undefined;
  try {
    if (toGo() === 0) return { dimension, chests: [], left: all() };
    await takeOff(ctx);
    for (let round = 0; round < 5 && toGo() > 0; round++) {
      throwIfAborted(ctx);
      let chest = chests[chests.length - 1] ?? null;
      if (!chest || chest.full) {
        if (chests.length >= MAX_CHESTS) throw new ActionError("inventory_full", "both chests are full");
        await chestInHand(ctx, api);
        // w11: not on ground planned for a building (the town hall's plot failed on such a chest):
        // off the site first, a few steps, then beside the bot as before.
        const site = chests.length === 0 ? keptClearAt(bot.entity.position.x, bot.entity.position.z) : null;
        const off = site ? nearestClear(bot.entity.position) : null;
        if (off) await api.goTo(off, { range: 1, timeoutMs: 20_000 }).catch(() => undefined);
        const spot = chestSpots(bot.entity.position, (p) => bot.blockAt(new Vec3(p.x, p.y, p.z)), chest?.position ?? null, keptClearAt)[0];
        if (!spot) throw new ActionError("cannot_place", site ? `no open spot beside the bot that is off the planned site of ${site}` : "no open spot on solid ground beside the bot for a chest");
        // site1 (siteRules.ts): its own chest, not a building site's store: beside itself wherever it stands.
        codeChests.add(bot);
        const placed = await api.place("chest", spot).finally(() => codeChests.delete(bot));
        chest = { position: placed.placed.position, items: {}, full: false };
        chests.push(chest);
      }
      const loose = depositOrder(Object.fromEntries(Object.entries(carriedLoose(bot)).filter(([n]) => !kept(n))));
      if (Object.keys(loose).length > 0) {
        try {
          const done = await api.deposit(loose, { position: chest.position });
          chest.items = addCounts(chest.items, done.deposited);
        } catch (error) {
          if (!(error instanceof ActionError) || error.code !== "inventory_full") throw error;
          // What went in before it filled counts too.
          chest.items = addCounts(chest.items, (error.data.deposited as Record<string, number> | undefined) ?? {});
          chest.full = true;
          continue;
        }
      }
      // What is still worn (no room before): off now, into the chest next round.
      if (WORN.some((w) => bot.inventory.slots[w.slot]) && (await takeOff(ctx)) === 0) break;
    }
  } catch (error) {
    why = error instanceof Error ? error.message : String(error);
  }
  const left = all();
  const out: StashResult = { dimension, chests: chests.map((c) => ({ position: c.position, items: c.items })), left };
  const food = Object.keys(left).filter(kept);
  if (why || Object.keys(left).length > food.length) out.why = why ?? "not everything went in";
  else if (food.length) out.why = `the food kept carried (${food.join(", ")}): no food into a chest in the End run`;
  return out;
}

/** Takes its kit back from its own chests (armour, tools, food, wood; the rest stays there) and puts the armour on. */
export async function takeBack(ctx: ActionContext, chests: Vec3Like[]): Promise<TakeBackResult> {
  const { bot } = ctx;
  const api = createApi(ctx);
  const took: Record<string, number> = {};
  const seen: Vec3Like[] = [];
  let why: string | undefined;
  const isFood = (item: string): boolean => Boolean((bot.registry.foodsByName as Record<string, unknown>)[item]);
  const stackOf = (item: string): number => bot.registry.itemsByName[item]?.stackSize ?? 64;
  try {
    for (const position of chests) {
      throwIfAborted(ctx);
      const inside = await api.chestContents(position);
      seen.push(inside.position);
      const take = gearToTake(inside.items, isFood, bot.inventory.emptySlotCount(), stackOf);
      if (Object.keys(take).length === 0) continue;
      const got = await api.withdraw(take, { position });
      for (const [item, n] of Object.entries(got.withdrew)) took[item] = (took[item] ?? 0) + n;
    }
  } catch (error) {
    why = error instanceof Error ? error.message : String(error);
  }
  let wore: string[] = [];
  if (Object.keys(took).length > 0) {
    try {
      wore = (await api.wearArmor()).changed;
    } catch {
      // nothing to wear
    }
  }
  const out: TakeBackResult = { took, chests: seen, wore };
  if (why) out.why = why;
  return out;
}
