// The better sword from what is carried (round 7a). z1m-s1 (the line 52b6d4d) died at 86.4 min at y -52 in
// full iron with three shields, an iron pickaxe and a stone sword, carrying 11 iron ingots: the fights before
// its death took 4 hits to kill a skeleton. A player with iron to spare makes an iron sword (6 against the stone
// sword's 5, 250 uses against 131); the body armed itself only with no weapon at all (armUp.ts, arm_up).
//
// The rule: between programs, in a quiet moment (no program, no fight, nothing near by gearDanger's rule, on the
// ground, not in water), when the best sword carried is below iron (or below diamond) and the iron (diamonds)
// carried beyond what the kit still missing needs covers one (2), the body makes it from what is carried: a
// stick from the planks (of a log) if none is carried, the sword at a table near, or at the table carried set down
// and taken back, or at one made on the spot (crafting.ts's 6s rule). "The kit still missing" (spareOf): the
// armour pieces with no iron or better one worn or carried (5, 8, 7 and 4 ingots), the shields short of the
// owner's three (one each), a bucket when none is carried (the cast portal's one, 12a: 3), a flint and steel, an iron
// pickaxe with none of iron or better; for diamonds a diamond pickaxe with none of diamond or better (3). A
// failure waits as an arming does (armAgainAfter's doubling, 30 s up to 4 min); the inventory must have room
// for what the crafts make, the stacks they use up counted.
import type { Bot } from "mineflayer";
import { countInventory } from "../core/worldState";
import { golemIronKept } from "./golemPhase";
import type { ActionContext } from "./context";
import { craft } from "./crafting";
import { eyesInWater } from "./breathing";
import { armouredNow, choreCut, gatherDanger } from "./gearDanger";
import { freeSlots } from "./junk";
import { safetyOf } from "./tidy";
import { cagePhase } from "./cagePhase";

/** Swords by tier (attack damage: wooden and golden 4, stone and copper 5, iron 6, diamond 7, netherite 8). */
export const SWORD_RANK: Readonly<Record<string, number>> = { wooden_sword: 1, golden_sword: 1, stone_sword: 2, copper_sword: 2, iron_sword: 3, diamond_sword: 4, netherite_sword: 5 };

/** The iron the kit still needs per armour piece missing. */
const ARMOUR_IRON: ReadonlyArray<[kind: string, ingots: number]> = [
  ["helmet", 5],
  ["chestplate", 8],
  ["leggings", 7],
  ["boots", 4]
];
const IRON_OR_BETTER = ["iron", "diamond", "netherite"];
/** The owner's shield rule: three carried in the Nether. */
const SHIELDS_KEPT = 3;
/** The cast portal's bucket (12a, the owner's word: one water bucket does the whole cast; it was 2, the water's and one for the lava). */
export const BUCKETS_KEPT = 1;
export const BUCKETS = /^(bucket|water_bucket|lava_bucket|milk_bucket|powder_snow_bucket|(cod|salmon|pufferfish|tropical_fish|axolotl|tadpole)_bucket)$/;
/** A sword is 2 of its material and a stick. */
export const SWORD_MATERIAL = 2;

export interface SwordPlan {
  sword: "iron_sword" | "diamond_sword";
  material: "iron_ingot" | "diamond";
  /** The best sword carried now, or null (none). */
  over: string | null;
  /** The material carried beyond the kit's needs. */
  spare: number;
  needsSticks: boolean;
  /** The planks to make first (from a log) when the planks carried do not cover the stick. */
  planksFrom?: { log: string; planks: string };
}

export interface SwordView {
  /** Item counts, the armour worn and the off hand included. */
  inventory: Record<string, number>;
  /** A crafting table within reach of a short walk (or carried: then the inventory says so). */
  tableNear: boolean;
  /** Free slots of the 36. */
  free: number;
}

/** The best sword carried, or null. */
export function bestSword(inventory: Record<string, number>): string | null {
  let best: string | null = null;
  for (const name of Object.keys(inventory)) {
    if ((inventory[name] ?? 0) > 0 && SWORD_RANK[name] !== undefined && (best === null || SWORD_RANK[name] > SWORD_RANK[best])) best = name;
  }
  return best;
}

const has = (inv: Record<string, number>, names: string[]): boolean => names.some((n) => (inv[n] ?? 0) > 0);

/** What the kit still missing needs of iron and of diamonds (pure). */
export function kitNeeds(inv: Record<string, number>): { iron: number; diamond: number; words: string[] } {
  const words: string[] = [];
  let iron = 0;
  for (const [kind, ingots] of ARMOUR_IRON) {
    if (!has(inv, IRON_OR_BETTER.map((t) => `${t}_${kind}`))) {
      iron += ingots;
      words.push(`an iron ${kind} (${ingots})`);
    }
  }
  const shields = inv.shield ?? 0;
  if (shields < SHIELDS_KEPT) {
    iron += SHIELDS_KEPT - shields;
    words.push(`${SHIELDS_KEPT - shields} shield${SHIELDS_KEPT - shields === 1 ? "" : "s"} (${SHIELDS_KEPT - shields})`);
  }
  const buckets = Object.entries(inv).filter(([n]) => BUCKETS.test(n)).reduce((s, [, c]) => s + c, 0);
  if (buckets < BUCKETS_KEPT) {
    iron += 3 * (BUCKETS_KEPT - buckets);
    words.push(`${BUCKETS_KEPT - buckets} bucket${BUCKETS_KEPT - buckets === 1 ? "" : "s"} (${3 * (BUCKETS_KEPT - buckets)})`);
  }
  if ((inv.flint_and_steel ?? 0) === 0) {
    iron += 1;
    words.push("a flint and steel (1)");
  }
  if (!has(inv, IRON_OR_BETTER.map((t) => `${t}_pickaxe`))) {
    iron += 3;
    words.push("an iron pickaxe (3)");
  }
  const diamond = has(inv, ["diamond_pickaxe", "netherite_pickaxe"]) ? 0 : 3;
  return { iron, diamond, words };
}

function planksCarried(inv: Record<string, number>): number {
  return Object.entries(inv)
    .filter(([name]) => name.endsWith("_planks"))
    .reduce((sum, [, n]) => sum + n, 0);
}

/**
 * The better sword to make now, or null with the reason (pure): diamond over iron over the best carried, the
 * material beyond the kit's needs covering it, wood for the stick and a table (one near, carried, or 4 planks
 * for one), and room for what is made.
 */
export function swordPlan(view: SwordView): { plan: SwordPlan | null; why: string } {
  const inv = view.inventory;
  const over = bestSword(inv);
  const rank = over ? SWORD_RANK[over] : 0;
  const needs = kitNeeds(inv);
  const candidates: Array<{ sword: SwordPlan["sword"]; material: SwordPlan["material"]; spare: number }> = [
    { sword: "diamond_sword", material: "diamond", spare: (inv.diamond ?? 0) - needs.diamond },
    { sword: "iron_sword", material: "iron_ingot", spare: (inv.iron_ingot ?? 0) - needs.iron }
  ];
  const pick = candidates.find((c) => SWORD_RANK[c.sword] > rank && c.spare >= SWORD_MATERIAL);
  if (!pick) return { plan: null, why: over && rank >= SWORD_RANK.iron_sword && (inv.diamond ?? 0) - needs.diamond < SWORD_MATERIAL ? `${over} carried` : "nothing to spare" };
  const needsSticks = (inv.stick ?? 0) < 1;
  const tableCarried = (inv.crafting_table ?? 0) > 0;
  const planks = planksCarried(inv);
  const log = Object.keys(inv).find((name) => /_(log|stem)$/.test(name) && !name.startsWith("stripped_") && (inv[name] ?? 0) > 0);
  const planksNeeded = (needsSticks ? 2 : 0) + (view.tableNear || tableCarried ? 0 : 4);
  if (planks + (log ? 4 * (inv[log] ?? 0) : 0) < planksNeeded) return { plan: null, why: "no wood for the stick and a table" };
  const planksFrom = needsSticks && planks < 2 && log ? { log, planks: log.replace(/_(log|stem)$/, "_planks") } : undefined;
  // Room: the sword, the sticks and the planks made each want a slot; a stick or the material used up frees one.
  const wanted = 1 + (needsSticks ? 1 : 0) + (planksFrom ? 1 : 0);
  const freed = (!needsSticks && (inv.stick ?? 0) === 1 ? 1 : 0) + ((inv[pick.material] ?? 0) === SWORD_MATERIAL ? 1 : 0);
  if (view.free + freed < wanted) return { plan: null, why: `no room (${view.free} free slots)` };
  return { plan: { sword: pick.sword, material: pick.material, over, spare: pick.spare, needsSticks, ...(planksFrom ? { planksFrom } : {}) }, why: `${pick.spare} ${pick.material} spare beyond the kit` };
}

/** "an iron_sword", "a diamond_sword". */
const an = (word: string): string => (/^[aeiou]/.test(word) ? "an" : "a");

/** A failure's wait before the next try, as an arming's (reflexes.ts armAgainAfter): 30 s, doubling to 4 min. */
export function swordAgainAfter(failures: number): number {
  return failures <= 0 ? 0 : Math.min(240000, 30000 * 2 ** (failures - 1));
}

/** How often the quiet moments look at what is carried. */
const LOOK_MS = 5000;
/** A table this near counts as near (crafting.ts walks to one this far, STATION_WALK 12). */
const TABLE_NEAR = 12;
/** The reaction's time. */
export const BETTER_SWORD_MS = 30000;

interface Book {
  failures: number;
  againAt: number;
  lookAt: number;
}
const books = new WeakMap<Bot, Book>();
function bookOf(bot: Bot): Book {
  let b = books.get(bot);
  if (!b) books.set(bot, (b = { failures: 0, againAt: 0, lookAt: 0 }));
  return b;
}

/** The bot's own view for swordPlan: every slot it owns (armour and off hand too), a table near, the free slots. */
export function swordViewOf(bot: Bot): SwordView {
  const inventory = countInventory(bot.inventory.slots);
  const golemIron = golemIronKept(bot, inventory);
  if (golemIron > 0) inventory.iron_ingot -= golemIron;
  const table = bot.registry.blocksByName.crafting_table?.id;
  const tableNear = (inventory.crafting_table ?? 0) === 0 && table !== undefined && bot.findBlock({ matching: table, maxDistance: TABLE_NEAR }) !== null;
  return { inventory, tableNear, free: freeSlots(bot) };
}

/**
 * Whether the better sword is to be made now: between programs (the caller says busy), no fight, the hand free,
 * the bot on the ground, out of water, nothing near by gearDanger's rule; no sooner than LOOK_MS after the last
 * look nor before a failure's wait is over. The plan and the words for the reaction, or null.
 */
export function betterSwordWanted(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }, now = Date.now()): { plan: SwordPlan; why: string } | null {
  if (host.busy || host.fighting || host.hand.locked || !bot.entity || bot.health <= 0) return null;
  const book = bookOf(bot);
  if (now < book.againAt || now < book.lookAt) return null;
  book.lookAt = now + LOOK_MS;
  if (!bot.entity.onGround || eyesInWater(bot) || (bot as unknown as { vehicle?: unknown }).vehicle || bot.usingHeldItem || cagePhase(bot) !== null) return null;
  const { plan, why } = swordPlan(swordViewOf(bot));
  if (!plan) return null;
  // 8c: nor within a hurt's 1.5 s or with a mob at hand (the reflex would cut it at once: gearDanger.ts choreCut).
  const safety = safetyOf(bot);
  if (gatherDanger(safety, armouredNow(bot)) !== null || choreCut(safety) !== null) return null;
  return { plan, why: `the best sword ${plan.over ?? "none"}, ${why}: ${an(plan.sword)} ${plan.sword} made from what is carried` };
}

/**
 * Makes the sword (the stick first, its planks first if need be; the table as craft finds or makes one); counts a
 * failure. Something come near before a step stops it there, no failure (the reflexes fight; the next quiet moment
 * tries again); a step under way is finished, a second or two, so that a table set down is taken back.
 */
export async function makeBetterSword(ctx: ActionContext, plan: SwordPlan): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const danger = (): string | null => {
    if (!bot.entity) return "not in the world";
    const s = safetyOf(bot);
    return gatherDanger(s, armouredNow(bot)) ?? choreCut(s);
  };
  try {
    const done: string[] = [];
    const steps: Array<[string, number, string]> = [];
    if (plan.planksFrom) steps.push([plan.planksFrom.planks, 1, `4 ${plan.planksFrom.planks}`]);
    if (plan.needsSticks) steps.push(["stick", 1, "sticks"]);
    let table: string | undefined;
    for (const [item, count, words] of [...steps, [plan.sword, 1, ""] as [string, number, string]]) {
      const near = danger();
      if (near) return `stopped before ${words || `the ${plan.sword}`}: ${near}${done.length > 0 ? ` (made ${done.join(" and ")})` : ""}`;
      const result = await craft(ctx, item, count);
      if (words) done.push(words);
      table = result.table;
    }
    book.failures = 0;
    book.againAt = 0;
    const left = countInventory(bot.inventory.slots)[plan.material] ?? 0;
    return `made ${done.length > 0 ? `${done.join(" and ")}, then ` : ""}${an(plan.sword)} ${plan.sword} of 2 ${plan.material} (${left} left)${plan.over ? `, over the ${plan.over}` : ""}${table ? `; ${table}` : ""}`;
  } catch (error) {
    // 8c: cut from outside (the reflex's choreCut, a program's start) is no failure: the next quiet moment goes on.
    if (ctx.signal.aborted) throw error;
    book.failures += 1;
    book.againAt = Date.now() + swordAgainAfter(book.failures);
    throw error;
  }
}

/** A respawn is a fresh start: the count of failures with it (as the arming's). */
export function forgetSwordFailures(bot: Bot): void {
  const book = bookOf(bot);
  book.failures = 0;
  book.againAt = 0;
}
