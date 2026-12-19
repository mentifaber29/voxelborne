// 9f, the owner's word (2026-11-24): "server 6 is still running but has no pickaxe any more. When the bot really has
// nothing for a pickaxe, no stone or iron or so, it should make one of wood, which the Nether has. Right now it searches
// without one and digs by hand, which must not be." The run (z7b-s6, line 055c1fa): into the Nether at 124 min with 4
// stone pickaxes, 117 cobblestone and 8 cobbled deepslate; the fortress search's tunnels, bridges and towers wore the
// pickaxes down, and its walks' towers took the cobblestone (the plugin's scaffolding is dirt and cobblestone; 100 to
// 148 netherrack carried meanwhile went unused). The spare rule (earlyGear.ts) runs only between programs, and a
// findFortress call runs for minutes: from 138.6 to 142.3 no pickaxe with 56 cobblestone carried; from 152.5 no stone
// left; from 166.3 no pickaxe at all, 10 logs (and from 172.6 8 warped stems) carried, and the search dug on by hand.
//
// The rule (pure here; pickaxeFirst.ts makes it, nav.ts's runGoal and blocks.ts's mine ask for it):
// - a dig that needs a pickaxe (the block's harvest tools are pickaxes: stone, netherrack, blackstone, nether bricks,
//   basalt, ores) with none carried: one is made first, of the best there is: iron (3 ingots), else stone (3 of
//   cobblestone, cobbled deepslate or blackstone), else wood (3 planks of one kind, of a log or a stem if need be,
//   crimson and warped first: they make no boat); 2 sticks (of planks, of a log); a crafting table at hand, the one
//   carried, or one made of what wood is left (crafting.ts sets it down and takes it back). Only when nothing makes one
//   (or it makes one that cannot harvest the block: wood for iron ore) does the dig go on by hand, and it is said so.
// - the stone for the next pickaxes is kept back from the walks' towers and bridges and the pillars while netherrack
//   (for the pillar any of its other blocks) does as well: STONE_KEPT, the 3 of a spare and the furnace's 8 that
//   earlyGear's spare rule keeps (sparePickaxePlan).
//
// Round 20d2, the owner's word of 2026-12-04 on 20d's question 1 (c): "yes, also keep some cobblestone from the overworld as
// a reserve for spare pickaxes, but if enough iron or enough spare pickaxes are carried he does not necessarily need spare
// cobblestone". docs/phases/20d2.md. z20g-s8 went in with
// 122 cobblestone; the kept stone counted the blackstone of the Nether's forests too, so the walks' towers and the model's
// pillars took the cobblestone to 0 (128.6: 8 to 4 with 7 blackstone; 138.6: 3 to 0 with 24), the stone pickaxes then took the
// blackstone (8 of them, 146 to 199 min), and from 198.7 no stone was left for the next. So, behind cobbleKeepKnobs.nether ("on";
// COBBLE_KEEP=off: the line), in the Nether the kept stone is counted on the overworld's (OVERWORLD_STONES) alone as well:
// STONE_KEPT of it is kept back from the same towers, bridges and pillars (nav.ts keepStoneForPickaxes, pillar.ts, netherrack
// in its stead), whatever blackstone is carried; not when enough iron is carried (the iron reserve in full, IRON_RESERVE:
// its ingots make the pickaxes anywhere) or enough pickaxes (SPARE_USES_ENOUGH uses, the one in use and two spares).
//
// Round 20d3, the owner's word of 2026-12-05 on 20d2's question 2 (his 108): "yes": the lava bridges and the
// strip's seals spare the last STONE_KEPT of the overworld's stone in the Nether too (20d2's reserve for spare stone pickaxes);
// the blaze cage may still take it (netherrack burns after a fireball: blazeCage.ts CAGE_BLOCKS as it is). docs/phases/20d3.md.
// When the reserve holds is 20d2's rule (cobbleSpare: in the Nether, short of enough iron and of enough pickaxes). Two knobs:
// - cobbleKeepKnobs.bridge (COBBLE_KEEP_BRIDGE=off: the line): the lava bridge's blocks (lavaBridge.ts bridgeBlocks, its verdict
//   and its pick of the kind) count of the overworld's stone only what lies beyond the reserve (stoneFree); netherrack or another
//   kind bridges in its stead, or no bridge is built (the way round, the walk's gathering, as with too few blocks).
// - cobbleKeepKnobs.seal (COBBLE_KEEP_SEAL=off: the line): the strip's fills (stripMine.ts fillerOf: its seals of lava, water and
//   caves, its floor after an ore) and its stair's (descend.ts filler, mc.digDown's) pick the most carried counting the same
//   way (fillFrom); the reserve's stone only when no other filler is carried: a seal against lava with nothing else is made with
//   it (life first, as the table's wood gives way to the emergencies: 19g4, the owner's 75).
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { normalizeDimension } from "../core/worldState";
import { IRON_RESERVE } from "./ironReserve";
import { reactingOf } from "./reacting";
import { mixedPlanksOn } from "./mixedPlanks";

/** The blocks a stone pickaxe is made of (3 of one kind; vanilla's stone tool materials). */
export const PICKAXE_STONES: readonly string[] = ["cobblestone", "cobbled_deepslate", "blackstone"];
/** A pickaxe's head: 3 iron ingots, 3 stone of one kind, or 3 planks of one kind. */
export const PICKAXE_HEAD = 3;
/** Sticks a pickaxe takes (a craft of 2 planks makes 4). */
export const PICKAXE_STICKS = 2;
/** A crafting table: 4 planks of one kind (or a log). */
const TABLE_PLANKS = 4;
/**
 * The stone-type blocks kept back from towers, bridges and pillars while another block does as well: a spare's 3 and
 * the furnace's 8 (earlyGear.ts's sparePickaxePlan wants 11 for a spare while one pickaxe is left).
 */
export const STONE_KEPT = 11;
/** What a walk's tower or bridge takes in the stone's stead (z7b-s6: 100 to 148 carried while the cobblestone went). */
export const STONE_STAND_INS: readonly string[] = ["netherrack"];
/** 20d2: the overworld's stone for pickaxes ("cobblestone ... from the overworld"); the Nether has blackstone in some places only. */
export const OVERWORLD_STONES: readonly string[] = ["cobblestone", "cobbled_deepslate"];
/** 20d2: "enough iron": the iron reserve in full (ironReserve.ts IRON_RESERVE, 14s and 16b: the pickaxes' and a sword's). */
export const COBBLE_IRON_ENOUGH = IRON_RESERVE;
/** 20d2: "enough spare pickaxes": the uses of three new stone pickaxes (131 each) on those carried, the one in use and two spares. */
export const SPARE_USES_ENOUGH = 3 * 131;
/** 20d2: `nether`, the overworld's stone kept in the Nether whatever blackstone is carried; "off": the line (COBBLE_KEEP=off). */
export const cobbleKeepKnobs: { nether: "on" | "off"; bridge: "on" | "off"; seal: "on" | "off" } = {
  nether: (process.env.COBBLE_KEEP ?? "on").trim().toLowerCase() === "off" ? "off" : "on",
  /** 20d3: the lava bridges spare the reserve too (lavaBridge.ts bridgeBlocks); "off": the line (COBBLE_KEEP_BRIDGE=off). */
  bridge: (process.env.COBBLE_KEEP_BRIDGE ?? "on").trim().toLowerCase() === "off" ? "off" : "on",
  /** 20d3: the strip's and its stair's seals spare it, unless nothing else is carried (fillFrom); "off": the line (COBBLE_KEEP_SEAL=off). */
  seal: (process.env.COBBLE_KEEP_SEAL ?? "on").trim().toLowerCase() === "off" ? "off" : "on"
};
/** Woods that make no boat: used first for a wooden pickaxe (the Nether kit's boats are of overworld wood). */
const NETHER_WOOD = new Set(["crimson", "warped"]);

export type PickaxeItem = "iron_pickaxe" | "stone_pickaxe" | "wooden_pickaxe";

export interface PickaxeNow {
  item: PickaxeItem;
  /** What its head is made of, for the words ("3 iron_ingot", "3 blackstone", "3 warped_planks"). */
  of: string;
  /** 4 sticks made first (of 2 planks), with a log or a stem cut into planks before them when no 2 planks are carried. */
  sticks: { cut: { log: string; planks: string } | null } | null;
  /** For a wooden one: logs or stems of its kind cut into planks (4 each) before it. */
  cuts: Array<{ log: string; planks: string; count: number }>;
  /** The table: one at hand, the one carried, or one made of the wood left. */
  table: "near" | "carried" | "made";
  /** Free slots the making takes at most: the pickaxe, a stack of sticks, of planks of a kind not carried, a table made. */
  slots: number;
}

interface Wood {
  planks: Map<string, number>;
  logs: Map<string, { name: string; count: number }>;
}

/** Planks carried by kind, and logs or stems by kind (not stripped: the ones a planks recipe surely takes), as earlyGear's woodOf. */
function woodOf(carried: Readonly<Record<string, number>>): Wood {
  const planks = new Map<string, number>();
  const logs = new Map<string, { name: string; count: number }>();
  for (const [name, count] of Object.entries(carried)) {
    if (count <= 0) continue;
    const p = /^([a-z_]+)_planks$/.exec(name);
    if (p && p[1] !== "bamboo") planks.set(p[1], (planks.get(p[1]) ?? 0) + count);
    const l = /^([a-z_]+)_(log|stem)$/.exec(name);
    if (l && !name.startsWith("stripped_") && name !== "mushroom_stem") {
      const was = logs.get(l[1]);
      // The kind's commonest item names it (an oak log and oak wood alike cut into oak planks; the data has both).
      logs.set(l[1], { name: was && was.count >= count ? was.name : name, count: (was?.count ?? 0) + count });
    }
  }
  return { planks, logs };
}

/** The kinds in the order a wooden pickaxe takes them: crimson and warped first, then the most planks' worth. */
function kindOrder(w: Wood): string[] {
  const worth = (k: string): number => (w.planks.get(k) ?? 0) + 4 * (w.logs.get(k)?.count ?? 0);
  return [...new Set([...w.planks.keys(), ...w.logs.keys()])].filter((k) => worth(k) > 0).sort((a, b) => Number(NETHER_WOOD.has(b)) - Number(NETHER_WOOD.has(a)) || worth(b) - worth(a) || a.localeCompare(b));
}

const planksIn = (w: Wood): number => [...w.planks.values()].reduce((a, b) => a + b, 0);

function cutOne(w: Wood, kind: string): { log: string; planks: string } | null {
  const l = w.logs.get(kind);
  if (!l || l.count < 1) return null;
  l.count -= 1;
  w.planks.set(kind, (w.planks.get(kind) ?? 0) + 4);
  return { log: l.name, planks: `${kind}_planks` };
}

/** Takes n planks, the kinds with the most first (as the craft would take any). */
function spendPlanks(w: Wood, n: number, avoid?: string): void {
  let left = n;
  const kinds = [...w.planks.entries()].filter(([, c]) => c > 0).sort((a, b) => Number(a[0] === avoid) - Number(b[0] === avoid) || b[1] - a[1]);
  for (const [k, c] of kinds) {
    const take = Math.min(c, left);
    w.planks.set(k, c - take);
    left -= take;
    if (left === 0) return;
  }
}

/**
 * The pickaxe to make now when none is carried (pure), or null with the reason: iron of 3 ingots, else stone of 3 of
 * one kind (cobblestone, cobbled deepslate, blackstone), else wood (3 planks of one kind, crimson and warped first);
 * with 2 sticks (made of 2 planks, of a cut log when no planks) and a crafting table (at hand, carried, or made of 4
 * planks or a log of what is left). `wood: "only"` asks for a wooden one alone (the spare rule's, earlyGear.ts).
 */
export function pickaxeNowPlan(carried: Readonly<Record<string, number>>, options: { tableNear?: boolean; wood?: "only" } = {}): { plan: PickaxeNow | null; why: string } {
  const c = carried;
  const w = woodOf(c);
  let item: PickaxeItem | null = null;
  let of = "";
  if (options.wood !== "only") {
    const stone = PICKAXE_STONES.filter((m) => (c[m] ?? 0) >= PICKAXE_HEAD).sort((a, b) => (c[b] ?? 0) - (c[a] ?? 0))[0];
    if ((c.iron_ingot ?? 0) >= PICKAXE_HEAD) [item, of] = ["iron_pickaxe", `${PICKAXE_HEAD} iron_ingot`];
    else if (stone) [item, of] = ["stone_pickaxe", `${PICKAXE_HEAD} ${stone}`];
  }
  // The sticks first (they come of any planks): a log or a stem cut when fewer than 2 planks are carried.
  let sticks: PickaxeNow["sticks"] = null;
  if ((c.stick ?? 0) < PICKAXE_STICKS) {
    let cut: { log: string; planks: string } | null = null;
    if (planksIn(w) < 2) {
      const kind = kindOrder(w).find((k) => (w.logs.get(k)?.count ?? 0) > 0);
      cut = kind ? cutOne(w, kind) : null;
      if (!cut) return { plan: null, why: `no ${PICKAXE_STICKS} sticks, nor planks or a log for them${item ? "" : nothing(c)}` };
    }
    sticks = { cut };
  }
  const cuts: PickaxeNow["cuts"] = [];
  if (!item) {
    // Wood: the first kind in the order whose planks (and logs) cover the head after the sticks' planks.
    const order = kindOrder(w);
    const stickPlanks = sticks ? 2 : 0;
    // The sticks' 2 planks from what the head does not need, where there is such.
    const kind = order.find((k) => {
      const trial: Wood = { planks: new Map(w.planks), logs: new Map([...w.logs].map(([kk, l]) => [kk, { ...l }])) };
      if (stickPlanks > 0) spendPlanks(trial, stickPlanks, k);
      return (trial.planks.get(k) ?? 0) + 4 * (trial.logs.get(k)?.count ?? 0) >= PICKAXE_HEAD;
    });
    if (kind) {
      if (stickPlanks > 0) spendPlanks(w, stickPlanks, kind);
      while ((w.planks.get(kind) ?? 0) < PICKAXE_HEAD) {
        const cut = cutOne(w, kind);
        if (!cut) break;
        const same = cuts.find((x) => x.log === cut.log);
        if (same) same.count += 1;
        else cuts.push({ ...cut, count: 1 });
      }
      w.planks.set(kind, (w.planks.get(kind) ?? 0) - PICKAXE_HEAD);
      of = `${PICKAXE_HEAD} ${kind}_planks`;
    } else {
      // 14d (z13i-s3): no kind covers the head, but a player lays planks of mixed kinds in it (vanilla's tag; the craft is
      // mixedPlanks.ts's, MIXED_PLANKS=off for the line's rule).
      const kinds = [...w.planks.values()].filter((n) => n > 0).length;
      if (!mixedPlanksOn() || kinds < 2 || planksIn(w) < PICKAXE_HEAD + stickPlanks) return { plan: null, why: `no ${PICKAXE_HEAD} planks of one kind (nor its logs)${nothing(c)}` };
      if (stickPlanks > 0) spendPlanks(w, stickPlanks);
      spendPlanks(w, PICKAXE_HEAD);
      of = `${PICKAXE_HEAD} planks of mixed kinds`;
    }
    item = "wooden_pickaxe";
  } else if (sticks) spendPlanks(w, 2);
  const table: PickaxeNow["table"] | null = options.tableNear ? "near" : (c.crafting_table ?? 0) > 0 ? "carried" : [...w.planks.values()].some((n) => n >= TABLE_PLANKS) || [...w.logs.values()].some((l) => l.count >= 1) ? "made" : null;
  if (!table) return { plan: null, why: `a ${item} of ${of}, but no crafting table near, none carried, and no wood left for one` };
  const newPlanks = new Set([...(sticks?.cut ? [sticks.cut.planks] : []), ...cuts.map((x) => x.planks)].filter((p) => (c[p] ?? 0) === 0)).size;
  const slots = 1 + ((c.stick ?? 0) === 0 && sticks ? 1 : 0) + newPlanks + (table === "made" ? 1 : 0);
  return { plan: { item, of, sticks, cuts, table, slots }, why: `a ${item} of ${of}` };
}

/** The words when there is nothing at all for a pickaxe (no iron, no stone of a kind, no wood). */
function nothing(c: Readonly<Record<string, number>>): string {
  const iron = (c.iron_ingot ?? 0) >= PICKAXE_HEAD;
  const stone = PICKAXE_STONES.some((m) => (c[m] ?? 0) >= PICKAXE_HEAD);
  return iron || stone ? "" : `; no ${PICKAXE_HEAD} iron ingots, no ${PICKAXE_HEAD} cobblestone, cobbled deepslate or blackstone`;
}

/** How a plan is made, in words ("a wooden_pickaxe of 3 warped_planks (1 warped_stem cut, 4 sticks made, the table carried)"). */
export function pickaxeWords(plan: PickaxeNow): string {
  const steps: string[] = [];
  const cuts = new Map<string, number>();
  for (const x of [...(plan.sticks?.cut ? [{ ...plan.sticks.cut, count: 1 }] : []), ...plan.cuts]) cuts.set(x.log, (cuts.get(x.log) ?? 0) + x.count);
  if (cuts.size > 0) steps.push(`${[...cuts].map(([log, n]) => `${n} ${log}`).join(", ")} cut into planks`);
  if (plan.sticks) steps.push("4 sticks made");
  steps.push(plan.table === "near" ? "at the crafting table near" : plan.table === "carried" ? "the crafting table carried set down and taken back" : "a crafting table made of the wood");
  return `a ${plan.item} of ${plan.of} (${steps.join(", ")})`;
}

/**
 * The status's line on the pickaxe when none is carried (pure), or null with one carried: how the body makes one before
 * a dig that needs it; none to be made, why, but in the overworld (`world`), where the first pickaxes are the model's
 * own (a run's start carries nothing: no line for that). A call's error (blocks.ts's missing_tool) says it in any world.
 */
export function noPickaxeWords(carried: Readonly<Record<string, number>>, world?: string): string | null {
  if (Object.entries(carried).some(([n, c]) => c > 0 && n.endsWith("_pickaxe"))) return null;
  const { plan, why } = pickaxeNowPlan(carried);
  if (plan) return `No pickaxe carried: before a dig that needs one the body makes ${pickaxeWords(plan)}.`;
  if (world !== undefined && !/nether|end/.test(world)) return null;
  return `No pickaxe carried, and none can be made (${why}): a dig that needs one goes by hand, slow and with no drop. One takes 3 iron ingots, or 3 cobblestone, cobbled deepslate or blackstone, or 3 planks of one kind (a log or a stem makes 4), with 2 sticks at a crafting table.`;
}

// ---- the bot's side ----

/** What the bot carries in its 36 slots, by name. */
export function carriedNow(bot: Bot): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

/** Whether any pickaxe is carried (or held). */
export function carriesPickaxe(bot: Bot): boolean {
  return bot.inventory.items().some((i) => i.name.endsWith("_pickaxe")) || Boolean(bot.heldItem?.name.endsWith("_pickaxe"));
}

/** Whether the block drops something only to a pickaxe (its harvest tools are pickaxes); `item`: to that one. */
export function needsPickaxe(bot: Bot, block: Pick<Block, "harvestTools"> | null | undefined, item?: string): boolean {
  const tools = block?.harvestTools;
  if (!tools) return false;
  const ids = Object.keys(tools).map(Number);
  if (item !== undefined) {
    const id = bot.registry.itemsByName[item]?.id;
    return id !== undefined && ids.includes(id);
  }
  return ids.some((id) => bot.registry.items[id]?.name.endsWith("_pickaxe"));
}

/** Bots making a pickaxe now (the crafting's own digs and walks ask nothing again). */
const making = new WeakSet<Bot>();
export function pickaxeMaking(bot: Bot): boolean {
  return making.has(bot);
}
export function setPickaxeMaking(bot: Bot, on: boolean): void {
  if (on) making.add(bot);
  else making.delete(bot);
}

/**
 * carry1 (crafting.ts setDownStation): the block a bot's pickaxe is being made for now (pickaxeFirst), never the crafting
 * table's niche dug by hand: the dig that asked for the pickaxe would find it gone.
 */
const madeFor = new WeakMap<Bot, { x: number; y: number; z: number }>();
export function pickaxeMadeFor(bot: Bot): { x: number; y: number; z: number } | null {
  return madeFor.get(bot) ?? null;
}
export function setPickaxeMadeFor(bot: Bot, cell: { x: number; y: number; z: number } | null): void {
  if (cell) madeFor.set(bot, { x: cell.x, y: cell.y, z: cell.z });
  else madeFor.delete(bot);
}

/** A crafting table this near counts as at hand for the plan (crafting.ts uses one in reach and sight where the bot stands). */
const TABLE_AT_HAND = 4.5;

function tableAtHand(bot: Bot): boolean {
  const id = bot.registry.blocksByName.crafting_table?.id;
  return id !== undefined && typeof bot.findBlock === "function" && bot.findBlock({ matching: id, maxDistance: TABLE_AT_HAND }) !== null;
}

/**
 * The pickaxe to make before digging this block, or null: none while one is made already or a reflex steers the bot (a
 * flight digs on as it did), with a pickaxe carried, for a block no pickaxe is needed for, or when nothing makes one
 * that harvests it. `refusal` gets the reason when a pickaxe is needed and none can be made.
 */
export function pickaxeWantedFor(bot: Bot, block: Block | null | undefined, refusal?: (why: string) => void): PickaxeNow | null {
  if (!block || !bot.inventory || making.has(bot) || reactingOf(bot) !== null) return null;
  if (carriesPickaxe(bot) || !needsPickaxe(bot, block)) return null;
  const carried = carriedNow(bot);
  let { plan, why } = pickaxeNowPlan(carried);
  // A table at hand only looked for when none is carried and the wood makes none.
  if (!plan && (carried.crafting_table ?? 0) === 0 && /no crafting table near/.test(why) && tableAtHand(bot)) ({ plan, why } = pickaxeNowPlan(carried, { tableNear: true }));
  if (!plan) {
    refusal?.(why);
    return null;
  }
  if (!needsPickaxe(bot, block, plan.item)) {
    refusal?.(`${pickaxeWords(plan)} would not harvest ${block.name}`);
    return null;
  }
  return plan;
}

// ---- the stone kept for the next pickaxes ----

/** 20d2: where the bot is and the uses of its pickaxes, for the overworld's stone kept in the Nether (cobbleKept). */
export interface StoneKeep {
  dimension?: string;
  /** The uses left on the pickaxes carried (castFind.ts pickaxeUses). */
  pickaxeUses?: number;
}

/**
 * Whether the stone-type blocks carried are down to what the next pickaxes take (pure). 20d2: or, in the Nether, the
 * overworld's stone alone is (cobbleKept).
 */
export function stoneKept(carried: Readonly<Record<string, number>>, keep: StoneKeep = {}): boolean {
  return PICKAXE_STONES.reduce((n, m) => n + (carried[m] ?? 0), 0) <= STONE_KEPT || cobbleKept(carried, keep);
}

/**
 * 20d2, the owner's (c) (pure): in the Nether, the overworld's stone carried (cobblestone, cobbled deepslate) is down to
 * STONE_KEPT, whatever blackstone is carried, while neither enough iron (COBBLE_IRON_ENOUGH ingots) nor enough pickaxes
 * (SPARE_USES_ENOUGH uses) are carried. The knob off, out of the Nether or none carried: false.
 */
export function cobbleKept(carried: Readonly<Record<string, number>>, keep: StoneKeep = {}, knob = cobbleKeepKnobs.nether): boolean {
  if (knob === "off" || normalizeDimension(keep.dimension) !== "the_nether") return false;
  const cobble = OVERWORLD_STONES.reduce((n, m) => n + (carried[m] ?? 0), 0);
  if (cobble <= 0 || cobble > STONE_KEPT) return false;
  if ((carried.iron_ingot ?? 0) >= COBBLE_IRON_ENOUGH) return false;
  return (keep.pickaxeUses ?? 0) < SPARE_USES_ENOUGH;
}

/**
 * 20d3 (pure): how many of the overworld's stone carried (OVERWORLD_STONES, together) may go to a bridge or a seal: all of it
 * (Infinity) with the knob off, out of the Nether, with enough iron (COBBLE_IRON_ENOUGH ingots) or enough pickaxes
 * (SPARE_USES_ENOUGH uses) carried; else what lies beyond STONE_KEPT (20d2's reserve: cobbleKept holds when this is 0).
 */
export function cobbleSpare(carried: Readonly<Record<string, number>>, keep: StoneKeep = {}, knob: "on" | "off" = "on"): number {
  if (knob === "off" || normalizeDimension(keep.dimension) !== "the_nether") return Infinity;
  if ((carried.iron_ingot ?? 0) >= COBBLE_IRON_ENOUGH) return Infinity;
  if ((keep.pickaxeUses ?? 0) >= SPARE_USES_ENOUGH) return Infinity;
  const cobble = OVERWORLD_STONES.reduce((n, m) => n + (carried[m] ?? 0), 0);
  return Math.max(0, cobble - STONE_KEPT);
}

/** 20d3 (pure): of `name` carried, how many may go to a bridge or a seal: the overworld's stone up to cobbleSpare, any other all. */
export function stoneFree(name: string, carried: Readonly<Record<string, number>>, keep: StoneKeep = {}, knob: "on" | "off" = "on"): number {
  const n = carried[name] ?? 0;
  return OVERWORLD_STONES.includes(name) ? Math.min(n, cobbleSpare(carried, keep, knob)) : n;
}

/**
 * 20d3 (pure): the block to fill an opening with (the strip's seals, its stair's): of `counts` (the fillers carried, in the
 * caller's order), the most carried, as the fills always picked; with the knob on, the overworld's stone counted only beyond
 * the reserve (stoneFree), and the most carried of all only when no filler is left beyond it (a seal with nothing else: life
 * first). `carried`: the whole inventory (the iron for cobbleSpare).
 */
export function fillFrom(counts: ReadonlyArray<readonly [string, number]>, carried: Readonly<Record<string, number>>, keep: StoneKeep = {}, knob: "on" | "off" = cobbleKeepKnobs.seal): string | null {
  const most = (xs: ReadonlyArray<readonly [string, number]>): string | null => [...xs].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  if (knob === "off") return most(counts);
  const free = counts.map(([name, n]) => [name, Math.min(n, stoneFree(name, carried, keep))] as const).filter(([, n]) => n > 0);
  return most(free) ?? most(counts);
}

/** 20d2: the bot's side of StoneKeep: its dimension and the uses left on the pickaxes it carries. */
export function stoneKeepOf(bot: Bot): StoneKeep {
  let uses = 0;
  for (const i of bot.inventory?.items() ?? []) {
    if (!i.name.endsWith("_pickaxe")) continue;
    const item = i as unknown as { maxDurability?: number; durabilityUsed?: number; count: number };
    uses += Math.max(0, (item.maxDurability ?? 0) - (item.durabilityUsed ?? 0)) * Math.max(1, item.count);
  }
  return { dimension: normalizeDimension(bot.game?.dimension), pickaxeUses: uses };
}

/**
 * The block to build with of `chosen` (the caller's own pick, in its order): a stone-type one while the stone is kept
 * (stoneKept) gives way to the first of `others` carried that is no stone-type block (pure); else the pick as it was.
 * 20d2 `keep`: the bot's dimension and pickaxe uses (stoneKeepOf), for the overworld's stone kept in the Nether.
 */
export function standInForStone(chosen: string | null, carried: Readonly<Record<string, number>>, others: readonly string[], keep: StoneKeep = {}): string | null {
  if (!chosen || !PICKAXE_STONES.includes(chosen) || !stoneKept(carried, keep)) return chosen;
  return others.find((n) => !PICKAXE_STONES.includes(n) && (carried[n] ?? 0) > 0) ?? chosen;
}
