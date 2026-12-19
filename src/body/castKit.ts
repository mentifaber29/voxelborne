// The cast's kit made whole by the body itself before mc.castPortal goes to the lake (7u), as a player
// sorts his inventory and fills his bucket at the next water rather than turning back.
//
// A free slot. In z1v-s5 three calls ended at once with "inventory_full: needs a free inventory slot for
// the lava bucket" (132.7, 183.5 and 226.2 min). Each time the kit was one water bucket and one empty
// bucket, each alone in its slot: a bucket alone turns in its own slot when filled, so no fill would
// have lost one (fillLosesBucket). And there was room to be had: at 132.7 the spoil reflex had thrown
// out 29 tuff and 276 cobbled deepslate in the tunnel, which lay at the bot's feet and came back three
// seconds later; at 183.5 and 226.2 the inventory was full of things junk.ts does not count as spoil
// (terracotta of four colours, a sandstone wall, amethyst blocks, a sapling) and two to four partial
// stacks of one kind. Now: the partial stacks of a kind merged, then the cast's spoil thrown out (plain
// blocks beyond a stack of 64 for the helpers, building and decoration blocks of no use to the run),
// into the lava when it is within a throw (the items burn: they cannot come back), else where junk.ts
// throws; never the kit, the goal's items, wood, food, tools or armour. An error only when a fill would
// lose a bucket (two or more empty in one stack) and no slot could be made.
//
// The water. At 138.3 min the call found "needs a water_bucket": the model had poured it by hand at
// 137.7 (with the lava bucket the failed cast at 135.0 had left it) beside the half-cast frame to make
// obsidian of the lake, then filled the empty bucket again at the source it had made (138.7). A
// player with an empty bucket to spare fills it at the water in sight: the cast does so now, and names
// the water its searches saw last when none is in sight.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { guarded, sleep, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { freeSlots, lavaThrow, throwOutJunk, throwYaw } from "./junk";
import { isWorth } from "./loot";
import { blockInSight } from "./sight";
import { useOn } from "./use";
import { isWoodItem } from "./woodReserve";
import { castMemory } from "./castMemory";

/** Plain blocks the cast keeps (its 8 helpers and the pillars of its search), all kinds together. */
export const CAST_KEEP_BLOCKS = 64;
const PLAIN = ["cobblestone", "cobbled_deepslate", "netherrack", "blackstone", "stone", "deepslate", "dirt", "coarse_dirt", "andesite", "diorite", "granite", "tuff", "calcite", "basalt", "smooth_basalt", "dripstone_block", "end_stone", "mud", "rooted_dirt", "gravel", "sand", "red_sand"];
/** Blocks of no use to the run (building, decoration, plants), thrown out before plain blocks. */
const DECOR = /(^|_)terracotta$|_glazed_terracotta$|_wall$|_stairs$|_slab$|_fence$|_fence_gate$|^amethyst_block$|^amethyst_cluster$|_amethyst_bud$|_sapling$|^(dandelion|poppy|allium|azure_bluet|oxeye_daisy|cornflower|lily_of_the_valley|blue_orchid|sunflower|lilac|rose_bush|peony|pink_petals|short_grass|tall_grass|fern|large_fern|dead_bush|vine|glow_lichen|moss_carpet|moss_block|leaf_litter|seagrass|kelp|lily_pad|cactus|sugar_cane|pointed_dripstone|cobweb|snowball|clay_ball)$|_tulip$|^(red_|chiseled_|cut_|smooth_)?(red_)?sandstone$|^packed_ice$|^ice$|^snow_block$|^magma_block$/;

export interface SlotItem {
  slot: number;
  name: string;
  count: number;
  stackSize: number;
}

/**
 * How to free `need` slots (pure): first merges of a kind's partial stacks (each frees a slot), then
 * whole stacks to throw out, the least wanted first: blocks of no use to the run (DECOR), then plain
 * blocks while CAST_KEEP_BLOCKS stay. Never a kind `keep` names.
 */
export function castRoomPlan(items: SlotItem[], need: number, keep: (name: string) => boolean = () => false): { merges: Array<{ from: number; to: number; name: string }>; throws: SlotItem[] } {
  const merges: Array<{ from: number; to: number; name: string }> = [];
  const throws: SlotItem[] = [];
  let freed = 0;
  // Merges: the kind's partial stacks poured onto each other, the fullest kept as the target.
  const byName = new Map<string, SlotItem[]>();
  for (const it of items) if (it.count < it.stackSize) byName.set(it.name, [...(byName.get(it.name) ?? []), { ...it }]);
  for (const [name, list] of byName) {
    if (freed >= need) break;
    list.sort((a, b) => b.count - a.count);
    while (list.length >= 2 && freed < need) {
      const to = list[0];
      const from = list[list.length - 1];
      if (to.count + from.count > to.stackSize) {
        // Not all of it fits: the rest stays in the slot it came from, no slot freed by this pair.
        list.shift();
        continue;
      }
      merges.push({ from: from.slot, to: to.slot, name });
      to.count += from.count;
      list.pop();
      freed++;
      if (to.count >= to.stackSize) list.shift();
    }
  }
  if (freed >= need) return { merges, throws };
  const merged = new Set(merges.map((m) => m.from));
  const left = items.filter((it) => !merged.has(it.slot) && !keep(it.name) && !isWoodItem(it.name));
  for (const it of left.filter((i) => DECOR.test(i.name)).sort((a, b) => a.count - b.count)) {
    if (freed >= need) break;
    throws.push(it);
    freed++;
  }
  // Plain blocks beyond the stack kept: the least preferred kinds first, smaller stacks first.
  let plain = items.filter((it) => !merged.has(it.slot) && PLAIN.includes(it.name)).reduce((n, it) => n + it.count, 0);
  const rank = (n: string): number => -PLAIN.indexOf(n);
  for (const it of left.filter((i) => PLAIN.includes(i.name)).sort((a, b) => rank(a.name) - rank(b.name) || a.count - b.count)) {
    if (freed >= need) break;
    if (plain - it.count < CAST_KEEP_BLOCKS) continue;
    throws.push(it);
    plain -= it.count;
    freed++;
  }
  return { merges, throws };
}

const carried = (bot: Bot, name: string): number => bot.inventory.items().filter((i) => i.name === name).reduce((n, i) => n + i.count, 0);

/** Whether a fill now would lose a bucket: two or more empty in one stack and no free slot (castPortal's fillLosesBucket). */
const stackedBuckets = (bot: Bot): boolean => bot.inventory.items().some((i) => i.name === "bucket" && i.count >= 2);

/**
 * A free slot (or `need`) made by the body: the spoil thrown out as junk.ts does, the partial stacks
 * merged, the cast's spoil thrown into lava in reach or out of the pickup's reach. What it did, for the
 * cast's log. Throws inventory_full only when a fill would lose a bucket and no slot could be made.
 */
export async function roomForCast(ctx: ActionContext, need = 1): Promise<string> {
  const { bot } = ctx;
  const said: string[] = [];
  if (freeSlots(bot) >= need) return "";
  const junk = await throwOutJunk(ctx).catch((e: unknown) => (e instanceof ActionError && e.code === "aborted" ? Promise.reject(e) : ""));
  if (junk && !/threw out nothing/.test(junk)) said.push(junk.replace(/ \(spoil;.*?\)/, ""));
  for (let round = 0; round < 2 && freeSlots(bot) < need; round++) {
    const items: SlotItem[] = bot.inventory.items().map((i) => ({ slot: i.slot, name: i.name, count: i.count, stackSize: i.stackSize }));
    const plan = castRoomPlan(items, need - freeSlots(bot), (name) => isWorth(bot, name));
    if (plan.merges.length === 0 && plan.throws.length === 0) break;
    await ctx.hand.run(async () => {
      for (const m of plan.merges) {
        await guarded(ctx, bot.moveSlotItem(m.from, m.to), { timeoutMs: 5000, what: `merging ${m.name}` }).catch(() => undefined);
      }
      if (plan.merges.length) said.push(`merged ${plan.merges.map((m) => m.name).join(", ")}`);
      if (plan.throws.length === 0) return;
      if (bot.usingHeldItem) bot.deactivateItem();
      const lava = lavaThrow(bot);
      await bot.look(lava?.yaw ?? throwYaw(bot) ?? bot.entity.yaw + Math.PI, lava?.pitch ?? 0, true);
      await sleep(ctx, 150);
      for (const t of plan.throws) {
        const item = bot.inventory.slots[t.slot];
        if (!item || item.name !== t.name) continue;
        await guarded(ctx, bot.tossStack(item), { timeoutMs: 5000, what: `throwing out ${t.name}` }).catch(() => undefined);
      }
      said.push(`threw out ${plan.throws.map((t) => `${t.count} ${t.name}`).join(", ")}${lava ? " into the lava" : ""}`);
    });
    // Past the thrown items' 2 s: did they come back?
    await sleep(ctx, 2500);
  }
  const free = freeSlots(bot);
  said.push(`${free} free slot${free === 1 ? "" : "s"}`);
  if (free < 1 && stackedBuckets(bot)) {
    throw new ActionError("inventory_full", `the bucket-cast portal needs a free inventory slot: the empty buckets are in one stack (a filled one would drop to the floor) and nothing here is spoil to throw out (${said.join("; ")}): throw or place something out of the inventory first`);
  }
  return said.join("; ");
}

/** Still water sources in sight within `within` of the bot, the nearest first (the cast's fill, and castMissing's word on it). */
export function stillWaterInSight(bot: Bot, within = 24): Vec3[] {
  const waterId = bot.registry?.blocksByName?.water?.id;
  if (waterId === undefined || typeof bot.findBlocks !== "function" || !bot.entity) return [];
  const here = bot.entity.position;
  return bot
    .findBlocks({ matching: waterId, maxDistance: within, count: 400 })
    .filter((p) => Number((bot.blockAt(p)?.getProperties?.() as { level?: number | string } | undefined)?.level ?? 1) === 0 && blockInSight(bot, p))
    .sort((a, b) => a.distanceTo(here) - b.distanceTo(here));
}

/**
 * The water bucket filled at still water in sight when an empty bucket is carried and no water bucket. 10t (the owner's
 * word: the water bucket is the basic kit, "he saves a trip up when casting"): with one empty bucket only, that one too
 * (before, it was kept for the lava and the call said "needs a water_bucket" with water in sight; z10l-s6 climbed 120
 * blocks for it). 12a (the owner's word): that one bucket does the whole cast, the water first, then the lava in the same
 * bucket. What it did, or "".
 */
export async function waterForCast(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  if (carried(bot, "water_bucket") > 0) return "";
  const empty = carried(bot, "bucket");
  if (empty === 0) return "";
  const sources = stillWaterInSight(bot);
  const tried: string[] = [];
  for (const p of sources.slice(0, 4)) {
    const ok = await useOn(ctx, "bucket", p).then(
      () => carried(bot, "water_bucket") > 0,
      (e: unknown) => {
        if (e instanceof ActionError && e.code === "aborted") throw e;
        tried.push(`(${p.x}, ${p.y}, ${p.z}): ${e instanceof Error ? e.message.slice(0, 80) : String(e)}`);
        return false;
      }
    );
    if (ok) return `the water bucket filled at (${p.x}, ${p.y}, ${p.z})`;
  }
  const m = castMemory(bot);
  if (tried.length) return `no water bucket filled (${tried.join("; ")})`;
  return m.water ? `no still water in sight; the cast's search saw some at (${m.water.x}, ${m.water.y}, ${m.water.z})` : "no still water in sight";
}

/** What to say when the kit lacks buckets: the iron for one. */
export function bucketHint(bot: Bot): string {
  const iron = carried(bot, "iron_ingot");
  const raw = carried(bot, "raw_iron");
  return ` (a bucket is 3 iron_ingot at a crafting table: ${iron} carried${raw ? `, ${raw} raw_iron to smelt` : ""})`;
}

/** The still water noted for a refill, from a look round (called by the search). */
export function noteWater(bot: Bot): void {
  const waterId = bot.registry.blocksByName.water?.id;
  if (waterId === undefined) return;
  const here = bot.entity.position;
  const p = bot
    .findBlocks({ matching: waterId, maxDistance: 16, count: 64 })
    .filter((q) => Number((bot.blockAt(q)?.getProperties?.() as { level?: number | string } | undefined)?.level ?? 1) === 0)
    .sort((a, b) => a.distanceTo(here) - b.distanceTo(here))
    .find((q) => blockInSight(bot, q));
  if (p) castMemory(bot).water = new Vec3(p.x, p.y, p.z);
}
