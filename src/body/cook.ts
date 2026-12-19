// The body cooks meat by itself (round 6j). The owner, 2026-11-20 (translated): "Of course it should roast
// the meat itself; who else should roast it?" In the coordinator's z1b runs a bot had the whole Nether kit
// at 74 min but never more than 26 cooked food, with up to 25 raw meat carried; the gate's 32 held it 43
// minutes in the overworld until a drowned killed it. The line's body cooked nothing by itself; the
// model's own mc.smelt holds the program at the furnace 10 s an item.
//
// As a player does between other work: raw meat or fish (and potatoes) carried, nothing about, in the
// overworld, dry, not in a fight or a flight: a furnace or smoker within reach is loaded, or the carried
// one placed beside the bot, or one made from 8 cobblestone at a crafting table (one near, the carried
// one, or one made of wood beyond the reserve; the table is taken back), and the fuel put in (coal or
// charcoal first, then wood beyond the reserve's minimum, never a blaze rod; cookFuel). It cooks while
// the programs go on: the body takes the food out between programs when the bot is near (FETCH_RANGE),
// waits for the last of it when that is a few seconds off (HOLD_MS), and packs up when the furnace is
// empty (its own furnace dug back with a pickaxe, carried for the next time). A program's walk that
// takes the bot LEAVE_AT off a load not yet taken is cut for it once (the mode "on", the default), as
// the chicken watcher cuts a walk: the food, the raw left and the fuel taken out, the furnace packed.
// Measured on z1b before the build (docs/phases/6j.md): the model's turns 4 s, the gaps between programs
// 4 s, the bot 15 blocks off after 40 s and 26 after 80 s (medians): cooking in the gaps alone would make
// half an item a gap; a load left cooking is near enough to fetch about half the time without the cut.
// The mode (COOK_WATCH=off|between|on) is for the measurements.
// 7p: the raw iron the body's iron budget wants (ironBudget.ts: the iron armour, the pickaxe, the shield, the bucket)
// is smelted the same way, first while it is wanted, in a furnace only (a smoker takes food alone); the ingots are
// made into the things between programs (earlyGear.ts). z1w-s4 carried 18 to 21 raw iron bare for 15 minutes.
// 7x, the owner (2026-11-22): a smelt cut short by a flight is not left behind unless going back is critical for the
// bot's life. z1y-s7 (35.65 min): the model's mc.smelt of 19 raw iron in the carried furnace, set down at y -26, was
// cut by the flight from a creeper; the furnace stood "remembered" and the bot never went back (3 ingots at 40.7).
// Every furnace load left in a station is now a load left behind: the model's smelt cut by a reflex, a death or the
// time limit (noteSmeltLeft, from crafting.ts), and the body's own. It is named in the COOKING line, the reaction's
// outcome and Known places; fetched back between programs within FETCH_FAR once it is safe (backDanger: health and
// food, no group or shooter about the bot or the station, not the night at the surface in poor gear, a way there),
// all taken out and the body's own furnace dug back; a walk going away from it within FETCH_FAR is cut once for it.
// A walk with leaveLoad: true leaves it. After a death it is named in the death line, not fetched from afar.
// 10g, the owner (2026-11-25, translated): "Why did it leave meat in the furnace? Cooking waits until it is done and takes
// everything, the furnace included." z10a-s5 at 16.8 min: the body's load of 5 beef, started between programs, ended its
// reaction at once ("done in about 50 s"); the model's digDown went 20 blocks down a stair from the perch the furnace
// stood on (its pack before leaving found no way back: "not reachable on foot"), the fetch back at 18.1 the same, and
// at 129 min mc.gatherFood walked 114 blocks back to it and stood 6 minutes 3 blocks from it (gatherFood.ts cookAll).
// So the load the body starts between programs is one it waits for: at most COOK_HOLD_MAX_MS of cooking (9 items in a
// furnace, 18 in a smoker), held at the station to its end (the program waiting for the reflexes held with it: Body's
// settle, cookHoldLeftMs), then everything taken out (the food, the fuel left) and the body's furnace dug back. Only a
// danger (cookWhileSafe's rule) cuts it; the load then left is fetched back as 7x does.
// 11s, the owner's word (2026-11-27): the golden helmet is out of the Nether's gate; the gold found in the overworld goes
// along for it. The raw gold the first helmet wants (goldHelmet.ts goldToSmelt) is smelted as the raw iron is, after it,
// in a furnace only; gold ore in reach and sight is taken along the way as coal is (judgeGold, below).
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { countMeals } from "../core/meals";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { peacefulNow } from "./peace";
import { cagePhase } from "./cagePhase";
import { callsInFlight } from "./calls";
import { craft, walkRoundTo } from "./crafting";
import { guarded, sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { eyesInWater, holdsWater } from "./breathing";
import { overWater, stationRefusal } from "./wayOut";
import { ActionError } from "./errors";
import { bedRoomKnobs, clearRoomFor, freeForPlacing, tableHoleByHand } from "./placeRoom";
import { carriesPickaxe, pickaxeMadeFor } from "./pickaxePlan";
import { inPickupReach, mine, place, walkSparing, type MineResult } from "./blocks";
import { dropWalkRange } from "./dropWalk";
import { STATION_SPARED, sparedMet, stationBackKnobs, stationBackSpare, stationRoundWords } from "./stationBack";
import { cheapWay, wayTo } from "./loot";
import { goWithinReach, runGoal } from "./nav";
import { goals } from "mineflayer-pathfinder";
import { blockSight, eyesOf } from "./vanilla";
import { blockInSight } from "./sight";
import { safetyOf, unsafeReason } from "./tidy";
import { armouredNow, gatherDanger } from "./gearDanger";
import { WOOD_RESERVE_MIN, woodKind, woodReserve } from "./woodReserve";
import { ironBudget, ironReserveKnobs, ironReserveOf, ironToSmelt } from "./ironBudget";
import { netherFoodGateOf } from "./netherFirstFood";
import { COAL_LOW, COAL_ORES, GOLD_ORES, cellKey, coalCarried, oreInReach } from "./vein";
import { HELMET_INGOTS, goldToSmelt, goldWanted, goldWorth } from "./goldHelmet";
import { cautionOf, nightHour, thundering } from "./caution";
import { nearbyEntities } from "./observe";
import { waitingOnPurpose } from "./standstill";
import { closeWhenGivenUp, lateWindowKnobs } from "./windows";
import { withParched } from "./parched";
import { smeltKeepKnobs, withoutKept } from "./smeltKeep";
import { noteBodySmelt } from "./smeltWindow";

export type CookMode = "off" | "between" | "on";

/** COOK_WATCH: off, between (between programs only) or on (also cutting a walk that leaves a load; the default). */
export function cookMode(env: NodeJS.ProcessEnv = process.env): CookMode {
  const v = (env.COOK_WATCH ?? "").trim().toLowerCase();
  return v === "off" || v === "between" ? v : "on";
}

/** What the body cooks, and into what: the raw meats and fish, and potatoes (a baked potato counts for the Nether kit too). */
export const RAW_TO_COOKED: Readonly<Record<string, string>> = {
  beef: "cooked_beef",
  porkchop: "cooked_porkchop",
  mutton: "cooked_mutton",
  chicken: "cooked_chicken",
  rabbit: "cooked_rabbit",
  cod: "cooked_cod",
  salmon: "cooked_salmon",
  potato: "baked_potato"
};

/** 7p: ore the body smelts for its iron budget (a furnace only), and into what; 11s: the first golden helmet's raw gold. */
export const ORE_TO_INGOT: Readonly<Record<string, string>> = { raw_iron: "iron_ingot", raw_gold: "gold_ingot" };
/** What the body's ore loads make: taken out as a load's done items. */
const INGOTS: ReadonlySet<string> = new Set(Object.values(ORE_TO_INGOT));

/** What the body's station makes of an input: cooked food, or an ore's ingot (7p). */
export function smeltedOf(name: string): string | undefined {
  return RAW_TO_COOKED[name] ?? ORE_TO_INGOT[name];
}

export type StationKind = "smoker" | "furnace";
/** How long an item takes: a smoker twice as fast as a furnace (food only). */
export const COOK_MS: Readonly<Record<StationKind, number>> = { smoker: 5000, furnace: 10000 };

/** A furnace or smoker this near is used as it stands (a few steps, then within reach). */
export const STATION_NEAR = 6;
/** A load this near is fetched between programs (the way planned, the gathering's bound for it). */
export const FETCH_RANGE = 24;
/** A walk that takes the bot this far from a load not yet taken is cut for it (mode on). */
export const LEAVE_AT = 16;
/** A load this far off (or in another world) is left behind: named in the observation, fetched when the bot comes back within FETCH_RANGE. */
export const LEFT_AT = 48;
/** The rest of a load this soon done: the bot waits by it between programs (the next program held at most so long). */
export const HOLD_MS = 10_000;
/** A furnace placed or made for this many raw items or more; one standing near is loaded for one. */
export const PLACE_MIN = 3;

/**
 * 12x: the raw a station is set up for between programs (pure on the whole inventory): PLACE_MIN, or the iron sword's 2 when
 * the sword is all the iron budget wants (ironBudget.ts: its last thing, once the rest is there). z11t-s4 carried raw iron
 * from 133 min to the portal; 2 of it is the sword, and PLACE_MIN alone would wait for a third raw item that never comes.
 */
export function placeMinFor(inv: Readonly<Record<string, number>>): number {
  const b = ironBudget(inv);
  const covered = b.covered;
  if (covered.length === 1 && covered[0].item === "iron_sword" && (inv.iron_ingot ?? 0) < covered[0].cost) return Math.min(PLACE_MIN, covered[0].cost);
  // 16b (ironReserve.ts ironReserveKnobs.sword, docs/phases/16b.md): the reserve's 10 are more than one furnace load between
  // programs (holdCap: 9). The reserve's last ingots, fewer than PLACE_MIN short of the budget's things and the reserve, are a
  // load of their own; PLACE_MIN alone left the tenth raw iron for good (the 14s drill: 9 ingots and 6 raw iron after the
  // first load), and the Nether's gate refused it.
  const short = b.wanted + ironReserveOf() - (inv.iron_ingot ?? 0);
  if (ironReserveKnobs.sword && short > 0 && short < PLACE_MIN && (inv.raw_iron ?? 0) >= short) return short;
  return PLACE_MIN;
}
/**
 * A furnace is placed or made only where the bot has stayed: within STAY_WITHIN of where it is for the
 * last STAY_MS. The first c1 run (server 4): a load of 11 beef put in between two hunting programs was 62
 * blocks behind 17 s later (the model's mc.attack chased the animals), and the next one, put in where the
 * hunt had led, was cut 5 s later by the model's walk back to the first.
 */
export const STAY_MS = 20_000;
export const STAY_WITHIN = 8;
/** Sticks kept (tools), the rest may burn. */
export const KEEP_STICKS = 8;
/** No cooking again for this long after one (what it could not do waits). */
const AGAIN_MS = 15_000;
/** Nor after one that found no way to cook (no station, no fuel). */
const NOTHING_AGAIN_MS = 60_000;
/** A cut for a load not again within this. */
const CUT_AGAIN_MS = 30_000;
/** After a pack-up for a walk that left the load: no new load for this long (the bot is on its way somewhere). */
const AFTER_PACK_MS = 45_000;
/** A station found busy with something else is passed over this long. */
const SKIP_MS = 120_000;
/** What could be started is looked at again after this (a table's search is 16 blocks round). */
const LOOK_AGAIN_MS = 2_000;
/** The reaction's limit. */
export const COOK_REACTION_MS = 40_000;
/** 10g: a load the body starts between programs is at most this much cooking: waited for to its end, then packed. */
export const COOK_HOLD_MAX_MS = 90_000;
/** 10g: past a whole load's end, what its taking out and the furnace's dig take at most (the program held for them too). */
const COOK_PACK_SLACK_MS = 15_000;
/** 10g: the start's reaction limit: the station made or placed and filled, the whole load waited for, the pack. */
export const COOK_START_REACTION_MS = COOK_HOLD_MAX_MS + 45_000;
/** Once a program waits for the reflexes, the reaction ends within this (the settle limit is 20 s). */
const PROGRAM_WAIT_GRACE_MS = 8_000;
/** The program calls a load may cut: a walk or a gathering's walk. */
const WALKS = new Set(["goTo", "collect"]);
/**
 * 6l: a program's mc.wait this long or longer starts a load (the station set up in its first seconds); a
 * load under way is looked after in any wait. The model waits out the night with mc.wait (z1: 31 to 80
 * minutes of waits in each five hours), often in loops of 10 s or 30 s.
 */
export const WAIT_START_MS = 8_000;
/** 6l: a wait's last seconds are not spent on the station (a fetch, a top-up) unless this many are left. */
const WAIT_FETCH_MS = 2_000;
/** 6l: the model's mc.smelt this long or longer loads the body's own station beside it (the bot stands at the furnace). */
export const BESIDE_MIN_MS = 20_000;
/** 6l: a program call going this far from the body's load packs it first (goTo, mine, attack). */
export const LEAVE_NEAR = 8;
/** 6l: the air the bot is in, this many cells or fewer and closed all round: sealed in (a hole for the night, a niche). */
export const POCKET_CELLS = 8;
/** 6l: sealed in, only a creeper this near stops the cooking (its blast reaches through a wall). */
const POCKET_CREEPER = 5;
/**
 * 7x: a load left behind (the model's smelt cut by a flight, a load a flight or a walk took the bot away from) is fetched
 * back from this far between programs once it is safe, and a walk going away from it within this is cut once for it.
 * z1y-s7: the bot was 16 to 27 blocks from its furnace during the fights and 35 when the last mob was dead.
 */
export const FETCH_FAR = 64;
/**
 * 7x: the fetch back wants this health and food. 12 is the flight's cap (caution.ts fleeAtCap): below it the first mob
 * met on the way back sends the bot off again; below 6 food the bot cannot sprint, so it has no flight.
 */
export const BACK_HEALTH = 12;
export const BACK_FOOD = 6;
/** 7x: hostiles this near the bot or the station count for the fetch back ("no group or shooter about"). */
export const BACK_CLEAR = 16;
/** 7x: and any dangerous mob this near the station keeps the bot off it. */
export const BACK_STATION_CLEAR = 8;
/** 7x: the walk back at most this long, mostly walking (loot.ts cheapWay's factor and slack). */
export const BACK_WAY = 96;
/** 7x: the fetch back's reaction limit (a walk of up to BACK_WAY, the window, the dig). */
export const BACK_REACTION_MS = 75_000;
/** 7x: a walk counts as going away from a load when it is this much farther from it than 2 to 4 s before. */
export const RECEDE_BY = 2;
/** 7x: the shooters that keep the bot off a load (none about, the owner's word: no shooter). 17c (parched.ts): the parched too. */
const BACK_SHOOTERS: ReadonlySet<string> = withParched(["skeleton", "stray", "bogged", "pillager", "witch", "blaze", "ghast"]);
/** 7x: what a furnace makes of the common inputs other than food and raw iron (the model's mc.smelt of them). */
const SMELTS_TO: Readonly<Record<string, string>> = {
  raw_gold: "gold_ingot",
  raw_copper: "copper_ingot",
  iron_ore: "iron_ingot",
  deepslate_iron_ore: "iron_ingot",
  gold_ore: "gold_ingot",
  deepslate_gold_ore: "gold_ingot",
  nether_gold_ore: "gold_ingot",
  copper_ore: "copper_ingot",
  deepslate_copper_ore: "copper_ingot",
  ancient_debris: "netherite_scrap",
  sand: "glass",
  red_sand: "glass",
  cobblestone: "stone",
  stone: "smooth_stone",
  cobbled_deepslate: "deepslate",
  clay_ball: "brick",
  netherrack: "nether_brick",
  kelp: "dried_kelp",
  wet_sponge: "sponge",
  cactus: "green_dye"
};

/** 7x: what a furnace makes of an input, as far as known (food, ores, sand, stone; logs into charcoal); null when not. */
export function smeltOutput(input: string): string | null {
  return smeltedOf(input) ?? SMELTS_TO[input] ?? (/_(log|wood)$/.test(input) ? "charcoal" : null);
}
const STONE_FOR_FURNACE = ["cobblestone", "cobbled_deepslate", "blackstone"];

// ---- fuel -----------------------------------------------------------------------------------------

/**
 * Items one unit of a fuel cooks. Crimson and warped wood is no fuel in vanilla (it does not burn), nor
 * is a blaze rod one here: the rods are for the End (6c's note: crafting.ts's chooseFuel could pick one).
 */
export function cookFuelValue(name: string): number {
  if (name === "coal" || name === "charcoal") return 8;
  if (name === "coal_block") return 80;
  if (name === "dried_kelp_block") return 20;
  if (name === "stick") return 0.5;
  const kind = woodKind(name);
  if (kind && kind !== "crimson" && kind !== "warped" && /_(planks|log|wood)$/.test(name)) return 1.5;
  return 0;
}

export interface FuelChoice {
  name: string;
  /** Units put in. */
  count: number;
  /** Items they cook. */
  items: number;
  /** Logs made into planks first (4 planks a log, 6 items of fuel where the log burnt is 1.5). */
  planksFrom?: { log: string; planks: string; logs: number };
}

/** The wood reserve after `spent` (item name to count) is taken out of `inventory`: still at its minimum, with a boat kind if it had one. */
function reserveHolds(inventory: Record<string, number>, spent: Record<string, number>): boolean {
  const before = woodReserve(inventory);
  const after: Record<string, number> = { ...inventory };
  for (const [name, n] of Object.entries(spent)) after[name] = (after[name] ?? 0) - n;
  const r = woodReserve(after);
  if (r.planks < WOOD_RESERVE_MIN) return false;
  return before.boatKinds.length === 0 || r.boatKinds.length > 0;
}

/**
 * The fuel for `wanted` items from what is carried: coal and charcoal first whenever carried (6o, the owner: cook
 * with coal, keep the wood; the slot takes one kind, so a load short of coal gets the rest of its fuel, wood, once
 * the coal is burnt), else the one that cooks the most of them (up to `wanted`), the least burnt for nothing then.
 * Wood only beyond the reserve's minimum (and a boat's planks kept, 6c); logs made into planks first; sticks beyond
 * KEEP_STICKS; a coal block only for a load of 40 or more. Null when nothing carried may burn.
 */
export function cookFuel(inventory: Record<string, number>, wanted: number, use: { logs?: boolean } = {}): FuelChoice | null {
  if (wanted <= 0) return null;
  const options: FuelChoice[] = [];
  for (const [name, carried] of Object.entries(inventory)) {
    const value = cookFuelValue(name);
    if (value <= 0 || carried <= 0) continue;
    if (name === "coal_block" && wanted < 40) continue;
    if (name === "stick") {
      const spare = carried - KEEP_STICKS;
      const count = Math.min(spare, Math.ceil(wanted / value));
      if (count > 0) options.push({ name, count, items: Math.min(wanted, Math.floor(count * value)) });
      continue;
    }
    if (woodKind(name)) {
      if (/_planks$/.test(name)) {
        let count = Math.min(carried, Math.ceil(wanted / value));
        while (count > 0 && !reserveHolds(inventory, { [name]: count })) count -= 1;
        if (count > 0) options.push({ name, count, items: Math.min(wanted, Math.floor(count * value)) });
      } else if (use.logs !== false && /_log$/.test(name) && !name.startsWith("stripped_")) {
        // Into planks first: the planks this kind's logs make, as many logs as the fuel needs and the reserve spares.
        const planks = `${woodKind(name)}_planks`;
        const needPlanks = Math.ceil(wanted / 1.5);
        let logs = Math.min(carried, Math.ceil(needPlanks / 4));
        while (logs > 0 && !reserveHolds(inventory, { [name]: logs })) logs -= 1;
        if (logs > 0) {
          const count = Math.min(logs * 4, needPlanks);
          options.push({ name: planks, count, items: Math.min(wanted, Math.floor(count * 1.5)), planksFrom: { log: name, planks, logs } });
        }
      }
      continue;
    }
    const count = Math.min(carried, Math.ceil(wanted / value));
    options.push({ name, count, items: Math.min(wanted, Math.floor(count * value)) });
  }
  if (options.length === 0) return null;
  const coalLike = (o: FuelChoice): number => (o.name === "coal" || o.name === "charcoal" ? 0 : woodKind(o.name) || o.name === "stick" ? 2 : 1);
  const waste = (o: FuelChoice): number => o.count * cookFuelValue(o.name) - o.items;
  options.sort((a, b) => (coalLike(a) === 0 ? 0 : 1) - (coalLike(b) === 0 ? 0 : 1) || b.items - a.items || coalLike(a) - coalLike(b) || waste(a) - waste(b));
  return options[0].items > 0 ? options[0] : null;
}

/**
 * 6o: the items all the fuel carried that may burn cooks, up to `wanted`: cookFuel's choice, then the next one on
 * what is left, and so on (coal first now goes in alone, the rest of a load gets wood once it is burnt). Pure.
 */
export function fuelCovers(inventory: Record<string, number>, wanted: number): number {
  let inv = { ...inventory };
  let covered = 0;
  for (let i = 0; i < 6 && covered < wanted; i++) {
    const choice = cookFuel(inv, wanted - covered);
    if (!choice) break;
    covered += choice.items;
    inv = { ...inv };
    if (choice.planksFrom) inv[choice.planksFrom.log] = (inv[choice.planksFrom.log] ?? 0) - choice.planksFrom.logs;
    else inv[choice.name] = (inv[choice.name] ?? 0) - choice.count;
  }
  return Math.min(wanted, covered);
}

/**
 * The raw food carried, the most first: name, count. 7p: first the raw iron the iron budget wants smelted
 * (ironToSmelt, at most what is carried; not with `ores: false`); 11s: then the raw gold the first golden helmet wants
 * (goldToSmelt).
 */
export function rawCarried(inventory: Record<string, number>, opts: { ores?: boolean } = {}): Array<{ name: string; count: number }> {
  const food = Object.entries(inventory)
    .filter(([name, n]) => RAW_TO_COOKED[name] !== undefined && n > 0)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
  const iron = opts.ores === false ? 0 : ironToSmelt(inventory);
  const gold = opts.ores === false ? 0 : goldToSmelt(inventory);
  return [...(iron > 0 ? [{ name: "raw_iron", count: iron }] : []), ...(gold > 0 ? [{ name: "raw_gold", count: gold }] : []), ...food];
}

/** 7p: whether the first of what is carried raw is an ore (a furnace only). */
function oreFirst(inventory: Record<string, number>): boolean {
  const first = rawCarried(inventory)[0];
  return !!first && ORE_TO_INGOT[first.name] !== undefined;
}

// ---- the station ----------------------------------------------------------------------------------

export type StationPlan =
  | { how: "near"; kind: StationKind }
  | { how: "place"; kind: StationKind }
  | { how: "craft"; table: "near" | "carried" | "made"; stone: string }
  | { how: "smoker"; table: "near" | "carried" | "made"; stone: string; logs: string }
  | { how: "none"; why: string };

/** Logs, stems and wood blocks a smoker takes (4 of one kind round a furnace; stripped ones too). */
const SMOKER_LOG = /_(log|wood|stem|hyphae)$/;

/** The table for a craft: one near, the carried one, or one made of 4 planks beyond the reserve (after `spent`); null when none. */
function tableFor(inventory: Record<string, number>, nearTable: boolean, spent: Record<string, number> = {}): "near" | "carried" | "made" | null {
  if (nearTable) return "near";
  if ((inventory.crafting_table ?? 0) > 0) return "carried";
  const planks = Object.entries(inventory).find(([n, c]) => /_planks$/.test(n) && c - (spent[n] ?? 0) >= 4 && reserveHolds(inventory, { ...spent, [n]: (spent[n] ?? 0) + 4 }));
  const log = Object.entries(inventory).find(([n, c]) => /_(log|stem)$/.test(n) && !n.startsWith("stripped_") && c - (spent[n] ?? 0) >= 1 && reserveHolds(inventory, { ...spent, [n]: (spent[n] ?? 0) + 1 }));
  return planks || log ? "made" : null;
}

/**
 * 6l: the logs for a smoker (4 of one kind) the wood reserve can spare, with fuel left after them for `raw`
 * items (up to 8); Nether stems first (they burn as nothing and make no boat). Null when none will do.
 */
export function smokerLogs(inventory: Record<string, number>, raw: number): string | null {
  const kinds = Object.entries(inventory)
    .filter(([n, c]) => SMOKER_LOG.test(n) && c >= 4 && reserveHolds(inventory, { [n]: 4 }))
    .map(([n]) => n)
    .sort((a, b) => (/crimson|warped/.test(a) ? 0 : 1) - (/crimson|warped/.test(b) ? 0 : 1));
  for (const logs of kinds) {
    const after = { ...inventory, [logs]: (inventory[logs] ?? 0) - 4 };
    if (cookFuel(after, Math.min(Math.max(raw, 1), 8)) !== null) return logs;
  }
  return null;
}

/**
 * Where to cook: a smoker or furnace near (smoker first), the carried smoker placed, a smoker made (6l: 8
 * cobblestone and 4 logs of one kind beyond the reserve, with fuel left for `raw` after them: twice a furnace's
 * speed for the same fuel), the carried furnace placed, or a furnace made of 8 cobblestone (or deepslate,
 * blackstone) at a crafting table (near, carried, or made of 4 planks beyond the reserve). A furnace carried is
 * never made into a smoker (it may be the model's, for its iron). Pure: what is near is given.
 */
export function stationPlan(inventory: Record<string, number>, near: { smoker: boolean; furnace: boolean; table: boolean }, raw = 0, ore = false): StationPlan {
  // 7p: an ore (the iron budget's raw iron) only in a furnace: no smoker near, carried or made for it.
  if (near.smoker && !ore) return { how: "near", kind: "smoker" };
  if (near.furnace) return { how: "near", kind: "furnace" };
  if ((inventory.smoker ?? 0) > 0 && !ore) return { how: "place", kind: "smoker" };
  const stone = STONE_FOR_FURNACE.find((s) => (inventory[s] ?? 0) >= 8);
  if (stone && raw > 0 && !ore) {
    const logs = smokerLogs(inventory, raw);
    const table = logs ? tableFor(inventory, near.table, { [logs]: 4 }) : null;
    if (logs && table) return { how: "smoker", table, stone, logs };
  }
  if ((inventory.furnace ?? 0) > 0) return { how: "place", kind: "furnace" };
  if (!stone) return { how: "none", why: "no furnace near or carried, and not 8 cobblestone to make one" };
  const table = tableFor(inventory, near.table);
  if (table) return { how: "craft", table, stone };
  return { how: "none", why: "no crafting table near or carried for a furnace, and no wood beyond the reserve for one" };
}

// ---- the load and what the watcher weighs --------------------------------------------------------

export interface CookLoad {
  at: Vec3Like;
  dimension: string;
  kind: StationKind;
  /** The body placed it (or made it): dug back once empty. */
  ours: boolean;
  input: string;
  /** Raw items put in, all told (a top-up adds to it). */
  count: number;
  /** Cooked items taken out so far. */
  taken: number;
  /** When the items still in it began (the last load or top-up), and how many were in it then. */
  since: number;
  inAtSince: number;
  /** Items the fuel put in cooks (the left of the burning unit not counted). */
  fuelItems: number;
  /** A walk cut for it already. */
  cut?: boolean;
  /** 7x: who put it in: the model's mc.smelt cut short ("smelt"), or the body's own cooking (unset). */
  by?: "smelt";
  /** 7x: what it makes, when known (the model's smelt of any input); unset: smeltedOf(input). */
  output?: string | null;
  /** 7x: the fuel in it when it was left (for the line). */
  fuel?: { name: string; count: number } | null;
  /** 7x: when it was left behind (the smelt cut): for the outcome of the reaction that cut it. */
  leftAt?: number;
  /** 7x: the bot died since: named in the death line; not fetched back from afar, nor a walk cut for it. */
  death?: boolean;
  /** 7x: the model left it on purpose (a walk with leaveLoad: true): not fetched back, no walk cut for it. */
  letGo?: boolean;
  /** 7x: a walk going away from it far off was cut for it already. */
  backCut?: boolean;
}

/** 7x: a load's input in words with what happens to it: "smelting" (a furnace's ore, sand) or "cooking" (food). */
function doing(load: CookLoad): string {
  return RAW_TO_COOKED[load.input] !== undefined ? "cooking" : "smelting";
}

/** 7x: what of a load is done, in words: "smelting, about 2 done", "all smelted by now", "about 4 done, the fuel short for the rest". */
export function loadState(load: CookLoad, now: number): string {
  const left = load.count - load.taken;
  const done = Math.max(0, Math.min(left, cookedBy(load, now) - load.taken));
  const ms = cookLeftMs(load, now);
  if (ms === 0 || done >= left) return `all ${doing(load) === "cooking" ? "cooked" : "smelted"} by now`;
  return `${doing(load)}, about ${done} done${Number.isFinite(ms) ? "" : ", the fuel short for the rest"}`;
}

/** Of a load, how many are cooked by now, by the clock (the furnace's own progress is not sent reliably: crafting.ts). */
export function cookedBy(load: CookLoad, now: number): number {
  const done = Math.floor((now - load.since) / COOK_MS[load.kind]);
  return load.count - load.inAtSince + Math.min(load.inAtSince, Math.max(0, done), Math.max(0, load.fuelItems));
}

/** The ms until all of it is cooked (0 when it is), or Infinity when the fuel does not reach. */
export function cookLeftMs(load: CookLoad, now: number): number {
  if (load.fuelItems < load.inAtSince) return Infinity;
  return Math.max(0, load.since + load.inAtSince * COOK_MS[load.kind] - now);
}

export interface CookWatchState {
  mode: CookMode;
  dimension: string;
  busy: boolean;
  calls: string[];
  /** On the ground, digging, building, using the hand for nothing. */
  free: boolean;
  fighting: boolean;
  caged: boolean;
  wet: boolean;
  riding: boolean;
  now: number;
  quietUntil: number;
  cutQuietUntil: number;
  load: CookLoad | null;
  /** The bot's distance from the load (Infinity in another world). */
  loadDistance: number;
  raw: number;
  /** A station within STATION_NEAR. */
  stationNear: boolean;
  /** A station could be had (placed or made) and fuel is carried. */
  canStart: boolean;
  /** The bot has stayed (STAY_MS within STAY_WITHIN). */
  stayed: boolean;
  /** A walk brings the bot nearer to a load left behind (the model fetching it): not cut for the other. */
  towardLeft: boolean;
  unsafe: () => string | null;
  /** 7x: the nearest load left behind within FETCH_FAR (under way or left), how far, whether the bot goes away from it, whether at hand. */
  back?: BackLoad | null;
  /** 7x: why fetching it back is not safe now (backDanger), or null. */
  backUnsafe?: () => string | null;
  /** 12x: the raw a station is set up for (placeMinFor); PLACE_MIN when not given. */
  placeMin?: number;
}

/** 7x: a load the body may fetch back. */
export interface BackLoad {
  load: CookLoad;
  distance: number;
  /** The bot RECEDE_BY or more farther from it than 2 to 4 s before. */
  receding: boolean;
  atHand: boolean;
}

export type CookCall = {
  what: "fetch" | "start" | "pack" | "pickup" | "coal" | "back";
  why: string;
  cut: boolean;
  /** 7x: the load's station (a fetch back). */
  at?: Vec3Like;
  /** 7x: the reaction's limit, when not COOK_REACTION_MS. */
  limitMs?: number;
};

/** 7x: whether a load is one the body fetches back (not let go, not left at a death, something in it). */
export function fetchable(load: CookLoad): boolean {
  return !load.letGo && !load.death && load.taken < load.count;
}

/** Whether to cook now, and what; null when not (off, where, what the bot does, the load, the raw food, safety). */
export function judgeCook(s: CookWatchState): CookCall | null {
  if (s.mode === "off" || s.dimension !== "overworld") return null;
  if (s.fighting || s.caged || s.wet || s.riding || (!s.busy && s.now < s.quietUntil)) return null;
  const load = s.load && s.load.dimension === s.dimension ? s.load : null;
  const waiting = load ? cookedBy(load, s.now) - load.taken : 0;
  const left = load ? cookLeftMs(load, s.now) : Infinity;
  // 7x: a load left behind (FETCH_FAR): its fetch back, and the cut of a walk going away from it beyond FETCH_RANGE.
  const back = s.back && s.back.load.dimension === s.dimension && fetchable(s.back.load) && s.back.distance <= FETCH_FAR ? s.back : null;
  const backWhy = (): string | null => (s.backUnsafe ?? s.unsafe)();
  const backWords = (b: BackLoad): string => `${b.load.count - b.load.taken} ${b.load.input} left ${doing(b.load)} in the ${b.load.kind} at (${b.load.at.x}, ${b.load.at.y}, ${b.load.at.z}), ${Math.round(b.distance)} blocks away`;
  if (s.busy) {
    if (s.mode === "on" && back && !back.load.backCut && back.distance > FETCH_RANGE && back.receding && s.now >= s.cutQuietUntil && s.free && s.calls.length > 0 && s.calls.every((c) => WALKS.has(c)) && !backWhy()) {
      return { what: "back", why: `the walk goes away from ${backWords(back)}: fetched back first (a walk with leaveLoad: true leaves them)`, cut: true, at: back.load.at, limitMs: BACK_REACTION_MS };
    }
    if (s.mode !== "on" || !load || load.cut || s.now < s.cutQuietUntil || !s.free) return null;
    if (s.calls.length === 0) return null;
    // A walk taking the bot away from a load not yet all taken: packed up on the way out.
    const walking = s.calls.every((c) => WALKS.has(c));
    const leaving = walking && !s.towardLeft && s.loadDistance >= LEAVE_AT && s.loadDistance <= FETCH_RANGE && load.taken < load.count;
    // (A wait beside a load that is done is not cut for it: the c1 run's model waited for the body's food with
    // mc.wait and was cut five times, a model turn each; the food is taken out after the wait.)
    if (!leaving) return null;
    if (s.unsafe()) return null;
    return { what: "pack", why: `a walk ${Math.round(s.loadDistance)} blocks from the ${load.kind} with ${load.count - load.taken} ${load.input} in it: packing up first`, cut: true };
  }
  // 7x: between programs, a load left behind beyond FETCH_RANGE (the model's cut smelt: anywhere not at hand) is
  // fetched back once it is safe; while it is not, the 6j rules below go on as before.
  if (back && (back.distance > FETCH_RANGE || (back.load.by === "smelt" && !back.atHand)) && !backWhy()) {
    return { what: "back", why: `${backWords(back)}, nothing about now: fetched back`, cut: false, at: back.load.at, limitMs: BACK_REACTION_MS };
  }
  if (load && s.loadDistance <= FETCH_RANGE) {
    // Something to take out (all of it, or some within reach), the rest a few seconds off, or raw to add.
    const atHand = s.loadDistance <= 4.5;
    // At hand with the fuel short by the clock: looked at (the clock may be wrong; more fuel may go in).
    const fetch = (waiting > 0 && (left === 0 || atHand)) || left <= HOLD_MS || (s.raw > 0 && atHand) || (!Number.isFinite(left) && atHand && load.taken < load.count);
    if (!fetch) return null;
    if (s.unsafe()) return null;
    return { what: "fetch", why: `${waiting} of ${load.count - load.taken} ${load.input} cooked in the ${load.kind} ${Math.round(s.loadDistance)} blocks away${left > 0 && Number.isFinite(left) ? `, the rest in ${Math.ceil(left / 1000)} s` : ""}`, cut: false };
  }
  if (s.raw <= 0) return null;
  if (!(s.stationNear || (s.raw >= (s.placeMin ?? PLACE_MIN) && s.canStart && s.stayed))) return null;
  if (s.unsafe()) return null;
  return { what: "start", why: `${s.raw} raw food carried${s.stationNear ? ", a furnace near" : ""}`, cut: false, limitMs: COOK_START_REACTION_MS };
}

// ---- the book, per bot ---------------------------------------------------------------------------

interface Book {
  load: CookLoad | null;
  /** Loads the bot went away from, the newest first (for the observation). */
  left: CookLoad[];
  quietUntil: number;
  cutQuietUntil: number;
  programWaitingSince: number | null;
  /** What the last look found in the way of cooking (for the observation's line). */
  blocked: string | null;
  /** Stations found busy with something else (the model's iron), by position, until when they are passed over. */
  skip: Map<string, number>;
  /** The last look at what could be started (stations, a table, the fuel): again after LOOK_AGAIN_MS. */
  looked: { at: number; stationNear: boolean; canStart: boolean } | null;
  /** Where the bot was, a sample a second, for STAY_MS and a little more. */
  trace: Array<{ t: number; x: number; y: number; z: number }>;
  /** The distance to the nearest load left behind at the last look (the model walking back to it). */
  leftDistance: number;
  /** 6l: a program's call is cooking now (a wait, the smelt's start, the pack before leaving): the reflexes keep off. */
  hosting: boolean;
  /** 7p: iron ingots the body took out of its own raw-iron loads, not yet counted for a program's mc.smelt("raw_iron"). */
  oreOut: number;
  /** 6l: the body's station or table dug back whose drop was not picked up: where it lay, until when it is looked for. */
  dropped: Array<{ item: string; at: Vec3Like; until: number; tries: number }>;
  /** 6o: no coal along the way again before this; coal ore cells a take failed at, until when. */
  coalQuietUntil: number;
  coalSkip: Map<string, number>;
  /** The last look round the eyes for coal ore: where the eyes were, when, what it found (looked again after 1 s or a step). */
  coalLook: { eye: string; at: number; cell: Vec3 | null } | null;
  /** 7x: when the bot last died (the loads then left are the death's). */
  diedAt: number;
  /** 10g: a whole load waited for at its station until this (0: none): the program waiting for the reflexes waits with it. */
  holdUntil: number;
  /**
   * 26e2 (docs/phases/26e2.md): a start under way from its plan to its load (the carried furnace set down, the raw put in,
   * the book's load not set yet): what was carried at its plan, in which dimension. The FOOD OUT reading counts its meals
   * then (cookStarting): the 26e2 drill's fix arm read FOOD OUT for 0.8 s there, the furnace out of the inventory and no load.
   */
  starting: { inventory: Record<string, number>; dimension: string } | null;
  /** fuel1 (smeltKeep.ts): while cookBeside cooks beside a program's smelt, what that smelt uses (its input and fuel): not the body's. */
  kept?: Record<string, number> | null;
}

const books = new WeakMap<Bot, Book>();

/** 7x: a smelt cut this soon after a death (the program's end comes after the death event) is left at the death. */
const DEATH_CUT_MS = 10_000;

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) {
    books.set(bot, (book = { load: null, left: [], quietUntil: 0, cutQuietUntil: 0, programWaitingSince: null, blocked: null, skip: new Map(), looked: null, trace: [], leftDistance: Infinity, hosting: false, oreOut: 0, dropped: [], coalQuietUntil: 0, coalSkip: new Map(), coalLook: null, diedAt: 0, holdUntil: 0, starting: null }));
    if (typeof bot.on === "function") {
      bot.on("program_waiting" as never, (() => {
        book!.programWaitingSince = Date.now();
      }) as never);
      // 7x: the respawn is far off: what the bot had in stations is the death's (the death line names it).
      bot.on("death" as never, (() => {
        book!.diedAt = Date.now();
        for (const l of [book!.load, ...book!.left]) if (l) l.death = true;
      }) as never);
    }
  }
  return book;
}

/** For the trace (runner.ts): what the cooking did. Nothing in the body reads it. */
function note(bot: Bot, data: Record<string, unknown>): void {
  try {
    (bot.emit as (event: string, data: unknown) => boolean)("cook_watch", data);
  } catch {
    // a listener's trouble is not the cooking's
  }
}

/** 6n: how long the body's cooking keeps quiet yet (after a load, a pack-up, a start that found nothing), ms. */
export function cookQuietMs(bot: Bot, now = Date.now()): number {
  return Math.max(0, bookOf(bot).quietUntil - now);
}

/** The load the body has under way, for the observation and the tests. */
export function cookLoad(bot: Bot): CookLoad | null {
  return bookOf(bot).load;
}

/** 26e2 (docs/phases/26e2.md): the start under way (its plan made, its load not set yet), for the FOOD OUT reading; null when none. */
export function cookStarting(bot: Bot): Readonly<{ inventory: Readonly<Record<string, number>>; dimension: string }> | null {
  return books.get(bot)?.starting ?? null;
}

/**
 * rcl1 (docs/phases/rcl1.md), the owner's order of 2026-12-08 ("Yes, then fix it"): mc.gatherFood walks back only to a
 * load the body fetches back (fetchable: not let go with leaveLoad, not left at a death, something in it), as the
 * between-programs fetch and the walk's cut keep to since 7x. Met in 24d2's drill (its open point 13): letLoadsGo had marked
 * the rep before's furnace load let go, and each desert rep after the first still walked 74 to 231 blocks back to it at its
 * start (reclaimLoad, backToLoad), the whole 150 s of a rep. RECLAIM_RCL1=off: the line (the load under way whatever it is,
 * else the nearest left within the walk's reach, let go, left at a death or empty).
 */
export const reclaimKnobs = {
  fetchableOnly: (process.env.RECLAIM_RCL1 ?? "on").trim().toLowerCase() !== "off"
};

/** rcl1: what reclaimLoad does, decided (reclaimChoice). */
export interface ReclaimChoice {
  /** The load mc.gatherFood walks back to: the one under way, or the one of the loads left behind at `fromLeft`; null for none. */
  load: CookLoad | null;
  /** The index in the loads left behind of the one taken up as the load under way, -1 when none is. */
  fromLeft: number;
  /** rcl1: the load under way is no load the body fetches back: set aside with the loads left behind (no longer under way). */
  setAside: boolean;
}

/**
 * 6n, rcl1: the load mc.gatherFood walks back for (pure: `distance` of a load from the bot, Infinity in another world). The
 * load under way when there is one (at any distance, as 6n built it: in a run the watcher has set it aside by LEFT_AT); else
 * the nearest of `left` within `within`. rcl1 (fetchableOnly): only a fetchable one either way; a load under way that is not
 * is set aside, and the nearest fetchable one left within `within` is taken up in its place.
 */
export function reclaimChoice(under: CookLoad | null, left: readonly CookLoad[], distance: (l: CookLoad) => number, within: number, fetchableOnly = reclaimKnobs.fetchableOnly): ReclaimChoice {
  if (under && (!fetchableOnly || fetchable(under))) return { load: under, fromLeft: -1, setAside: false };
  const near = left
    .map((l, i) => ({ l, i, d: distance(l) }))
    .filter((x) => x.d <= within && (!fetchableOnly || fetchable(x.l)))
    .sort((a, b) => a.d - b.d)[0];
  return { load: near?.l ?? null, fromLeft: near?.i ?? -1, setAside: under !== null };
}

/**
 * 6n: a load left behind (LEFT_AT off: a flight from a creeper took the bot away from mc.gatherFood's batch) taken
 * up again as the load under way, the nearest within `within` in this world, when none is under way: mc.gatherFood
 * walks back for it (the between-programs fetch takes one only within FETCH_RANGE). The load, or null.
 * rcl1 (reclaimKnobs.fetchableOnly, reclaimChoice): a fetchable one only. A load under way that is not (let go, left at a
 * death, empty) is put with the loads left behind as the watcher's LEFT_AT puts one: named there as before (the COOKING
 * line's "left behind ... left on purpose (leaveLoad)", Known places), and the batch's station free for a new load (cookAll
 * starts none while a load is under way out of reach: it would wait out the call's time beside nothing).
 */
export function reclaimLoad(bot: Bot, within: number): CookLoad | null {
  const book = bookOf(bot);
  const under = book.load;
  if (!bot.entity) return under && (!reclaimKnobs.fetchableOnly || fetchable(under)) ? under : null;
  const dimension = normalizeDimension(bot.game?.dimension);
  const here = bot.entity.position;
  const d = (l: CookLoad): number => (l.dimension === dimension ? here.distanceTo(new Vec3(l.at.x + 0.5, l.at.y + 0.5, l.at.z + 0.5)) : Infinity);
  const pick = reclaimChoice(under, book.left, d, within);
  if (under && !pick.setAside) return under;
  const rest = book.left.filter((_, i) => i !== pick.fromLeft);
  if (under) {
    book.left = [under, ...rest].slice(0, 4);
    note(bot, { setAside: under.input, count: under.count - under.taken, at: under.at, why: under.letGo ? "letGo" : under.death ? "death" : "empty", by: "gatherFood" });
  } else book.left = rest;
  book.load = pick.load;
  if (pick.load) note(bot, { back: pick.load.input, count: pick.load.count - pick.load.taken, at: pick.load.at, by: "gatherFood" });
  return book.load;
}

/**
 * rcl2 (docs/phases/rcl2.md), rcl1's open point 1: 6n's walk back to a load left behind (reclaimLoad, gatherFood.ts backToLoad)
 * took nothing when the load lay beyond LEFT_AT (48): the watcher's next tick (cookWanted) set the load it had just been made
 * the one under way aside again ("no longer under way"), backToLoad walked the whole way on its own copy, and cookAll at the
 * furnace found no load under way and ended at once (rcl1's drill: 97.8 blocks and 17.5 s for 0 meals from the furnace in 16
 * of 16 reps at 100 blocks, its 6 beef left in it). The owner's 7x (a smelt or a cook cut short by a flight is not left behind
 * unless going back is critical for the bot's life) and 10g ("Cooking waits until it is done and takes everything, the furnace
 * included") want the walk to bring the food. So (atStation) the load backToLoad walked to is taken up again as the load under
 * way once its station is at hand (takeUpAtStation), and cookAll waits for it, takes it all out and digs the furnace back.
 * The other way, the watcher keeping off the load while the walk goes, brought the same in the drill (reclaimRcl2.itest.ts,
 * commit b8d8b6f6); this one is kept because it acts at the station only: the watcher's tick, every 250 ms of every run, is
 * untouched, and no hold has to be let go on each way the walk can end. WALK_BACK_RCL2=off: the line.
 */
export const walkBackKnobs = {
  atStation: (process.env.WALK_BACK_RCL2 ?? "on").trim().toLowerCase() !== "off"
};

/**
 * rcl2: whether the load mc.gatherFood walked back to is taken up again as the load under way at its station (pure): the knob
 * on, no load under way (the watcher set it aside on the walk; one under way is left as it is) and the load still one the body
 * fetches back (rcl1's fetchable: not let go, not left at a death, something in it).
 */
export function takesUpAtStation(under: CookLoad | null, load: CookLoad, on = walkBackKnobs.atStation): boolean {
  return on && under === null && fetchable(load);
}

/**
 * rcl2: backToLoad at the station of the load it walked to (atHand): the load taken up again as the load under way
 * (takesUpAtStation), out of the loads left behind, so that cookAll waits for it and takes everything out, the furnace
 * included (10g). Whether it is the load under way now.
 */
export function takeUpAtStation(bot: Bot, load: CookLoad): boolean {
  const book = bookOf(bot);
  if (takesUpAtStation(book.load, load)) {
    book.left = book.left.filter((l) => l !== load);
    book.load = load;
    note(bot, { back: load.input, count: load.count - load.taken, at: load.at, by: "gatherFood", atStation: true });
  }
  return book.load === load;
}

/** A program's mc.smelt takes the body's furnace over (crafting.ts): the load forgotten, no new one for a while. */
export function releaseBodyLoad(bot: Bot): void {
  const book = bookOf(bot);
  if (book.load) note(bot, { released: book.load.input, count: book.load.count - book.load.taken, at: book.load.at });
  book.load = null;
  book.quietUntil = Math.max(book.quietUntil, Date.now() + AGAIN_MS);
}

/** For the tests: a drop of the body's own noted as left lying at `at` (as digBack notes one). */
export function noteDropped(bot: Bot, item: string, at: Vec3Like): void {
  bookOf(bot).dropped.push({ item, at: { x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) }, until: Date.now() + DROP_LIES_MS, tries: 0 });
}

/** For the tests: forget the loads. */
export function forgetCooking(bot: Bot): void {
  const book = bookOf(bot);
  book.load = null;
  book.left = [];
  book.quietUntil = 0;
  book.cutQuietUntil = 0;
  book.blocked = null;
  book.skip.clear();
  book.looked = null;
  book.trace = [];
  book.leftDistance = Infinity;
  book.hosting = false;
  book.dropped = [];
  book.coalQuietUntil = 0;
  book.coalSkip.clear();
  book.coalLook = null;
  book.diedAt = 0;
  book.oreOut = 0;
}

/** 7x: what the model's mc.smelt left in the furnace when it was cut short (crafting.ts). */
export interface SmeltLeft {
  at: Vec3Like;
  /** The smelt set the furnace down (or made it): the body takes it back with the load. */
  ours: boolean;
  input: string;
  /** In the input slot, and done in the output slot, when the smelt ended. */
  inputLeft: number;
  out: number;
  /** The output's name when one was done, else as far as known (smeltOutput). */
  output: string | null;
  fuel: { name: string; count: number } | null;
}

/**
 * 7x: the model's mc.smelt cut short (a reflex, a death, the program's time limit) with the input in the furnace: a load
 * left behind, the body's to fetch back once it is safe. The load under way when there is none, else the newest left.
 */
export function noteSmeltLeft(bot: Bot, s: SmeltLeft, now = Date.now()): CookLoad {
  const book = bookOf(bot);
  const fuelItems = Math.max(s.inputLeft, Math.floor((s.fuel ? s.fuel.count * cookFuelValue(s.fuel.name) : 0) + 1e-6));
  const load: CookLoad = {
    at: { x: Math.floor(s.at.x), y: Math.floor(s.at.y), z: Math.floor(s.at.z) },
    dimension: normalizeDimension(bot.game?.dimension),
    kind: "furnace",
    ours: s.ours,
    input: s.input,
    count: s.inputLeft + s.out,
    taken: 0,
    since: now,
    inAtSince: s.inputLeft,
    // The smelt's fuel was chosen for all it put in (crafting.ts chooseFuel): the clock runs to the end.
    fuelItems,
    by: "smelt",
    output: s.output ?? smeltOutput(s.input),
    fuel: s.fuel,
    leftAt: now,
    ...((bot.health ?? 20) <= 0 || (book.diedAt > 0 && now - book.diedAt < DEATH_CUT_MS) ? { death: true } : {})
  };
  const same = (l: CookLoad | null): boolean => !!l && l.dimension === load.dimension && l.at.x === load.at.x && l.at.y === load.at.y && l.at.z === load.at.z;
  book.left = book.left.filter((l) => !same(l));
  if (!book.load || same(book.load)) book.load = load;
  else book.left = [load, ...book.left].slice(0, 4);
  note(bot, { smeltLeft: s.input, count: load.count, out: s.out, at: load.at, ours: s.ours, ...(load.death ? { death: true } : {}) });
  return load;
}

/** 7x: what a load of `input` the body knows of makes (the model's mc.smelt of it again counts its output, crafting.ts). */
export function loadOutputFor(bot: Bot, input: string): string | undefined {
  const book = books.get(bot);
  if (!book) return undefined;
  return [book.load, ...book.left].find((l) => l && l.input === input && l.output)?.output ?? undefined;
}

/**
 * 7x: the model's word that it leaves its loads behind (a walk's options with leaveLoad: true, packFirst): none is
 * fetched back or packed first, and no walk is cut for them. What was let go, in words ("" when nothing).
 */
export function letLoadsGo(bot: Bot): string {
  const book = books.get(bot);
  if (!book) return "";
  const loads = [book.load, ...book.left].filter((l): l is CookLoad => !!l && fetchable(l));
  for (const l of loads) {
    l.letGo = true;
    l.cut = true;
    l.backCut = true;
  }
  if (loads.length > 0) note(bot, { letGo: loads.map((l) => ({ input: l.input, count: l.count - l.taken, at: l.at })) });
  return loads.map((l) => `${l.count - l.taken} ${l.input} in the ${l.kind} at (${l.at.x}, ${l.at.y}, ${l.at.z})`).join("; ");
}

/** Whether the bot stayed within `within` of `here` over the last `ms` (the trace reaching back so far). Pure. */
export function stayedAt(trace: ReadonlyArray<{ t: number; x: number; y: number; z: number }>, here: { x: number; y: number; z: number }, now: number, ms = STAY_MS, within = STAY_WITHIN): boolean {
  if (trace.length === 0 || trace[0].t > now - ms) return false;
  return trace.filter((p) => p.t >= now - ms).every((p) => Math.hypot(p.x - here.x, p.y - here.y, p.z - here.z) <= within);
}

/**
 * The safety rule of the gathering (tidy.ts), but the health only from the flight's 8 up: cooking is no
 * walk among mobs, and the bot is often at 14 to 16 when nothing is about (z1b's states). 6o: by the gear, as
 * mc.gatherFood's (gearDanger.ts): armoured, nothing far holds it; bare, a shooter only within its reach.
 */
export function cookUnsafe(bot: Bot): string | null {
  if (!bot.entity) return "not in the world";
  const s = safetyOf(bot);
  if (s.health >= 8) s.health = 20;
  // 6l: sealed in (a hole for the night, dug and roofed), what is outside cannot get at the bot: only a creeper
  // close by (its blast reaches through a wall), a hurt, the fire and low health stop the cooking.
  if (sealedIn(bot)) {
    const creeper = s.hostiles.find((h) => h.name === "creeper" && h.distance <= POCKET_CREEPER);
    if (creeper) return `creeper ${Math.round(creeper.distance)} blocks away`;
    return unsafeReason({ ...s, hostiles: [], projectile: null });
  }
  return gatherDanger(s, armouredNow(bot));
}

/** 7x: what the fetch back weighs (pure, for the tests). */
export interface BackSafety {
  /** The cooking's own rule where the bot is (cookUnsafe), or null. */
  cookUnsafe: string | null;
  health: number;
  food: number;
  /** The hostiles about, each with its distance from the bot and from the station. */
  hostiles: ReadonlyArray<{ name: string; fromBot: number; fromStation: number }>;
  /** Night at the surface (where the bot is, or at the station) and the gear less than full, by the care's read (caution.ts). */
  nightPoorGear: boolean;
}

/**
 * 7x: why the bot does not go back for a load left behind now, or null: the cooking's rule, health under BACK_HEALTH or
 * food under BACK_FOOD, the night at the surface in poor gear, a shooter or two hostiles or more within BACK_CLEAR of
 * the bot or the station, a creeper there, or a dangerous mob within BACK_STATION_CLEAR of the station. Pure.
 */
export function backDanger(s: BackSafety): string | null {
  if (s.cookUnsafe) return s.cookUnsafe;
  if (s.health < BACK_HEALTH) return `health ${Math.round(s.health)}/20 (under ${BACK_HEALTH})`;
  if (s.food < BACK_FOOD) return `food ${Math.round(s.food)}/20 (under ${BACK_FOOD})`;
  if (s.nightPoorGear) return "night at the surface in less than full gear";
  const about = s.hostiles.filter((h) => Math.min(h.fromBot, h.fromStation) <= BACK_CLEAR).sort((a, b) => a.fromStation - b.fromStation);
  const where = (h: { fromBot: number; fromStation: number }): string => (h.fromStation <= h.fromBot ? `${Math.round(h.fromStation)} blocks from the station` : `${Math.round(h.fromBot)} blocks away`);
  const shooter = about.find((h) => BACK_SHOOTERS.has(h.name));
  if (about.length >= 2) {
    const names = new Map<string, number>();
    for (const h of about) names.set(h.name, (names.get(h.name) ?? 0) + 1);
    return `${[...names].map(([n, c]) => `${c} ${n}`).join(", ")} about (the nearest ${where(about[0])})`;
  }
  if (shooter) return `${shooter.name} ${where(shooter)}`;
  const creeper = about.find((h) => h.name === "creeper");
  if (creeper) return `creeper ${where(creeper)}`;
  const atStation = about.find((h) => h.fromStation <= BACK_STATION_CLEAR);
  if (atStation) return `${atStation.name} ${where(atStation)}`;
  return null;
}

/** 7x: the sky over a cell: no full block within 24 above it (as caution.ts underOpenSky for the bot). */
function skyOver(bot: Bot, at: Vec3Like): boolean {
  for (let dy = 1; dy <= 24; dy++) {
    const block = bot.blockAt(new Vec3(at.x, at.y + dy, at.z));
    if (!block) return true;
    if (block.boundingBox === "block" && !block.name.endsWith("_leaves") && block.name !== "barrier") return false;
  }
  return true;
}

/** 7x: why the bot does not go back for `load` now (backDanger on the bot's state), or null. 19g2: a crafting table a cut left too (crafting.ts fetchLeftTable). */
export function backUnsafe(bot: Bot, load: Pick<CookLoad, "at">): string | null {
  if (!bot.entity) return "not in the world";
  const station = new Vec3(load.at.x + 0.5, load.at.y + 0.5, load.at.z + 0.5);
  const here = bot.entity.position;
  const hostiles = nearbyEntities(bot, { kind: "hostile", maxDistance: here.distanceTo(station) + BACK_CLEAR }).flatMap((e) => {
    const p = bot.entities[e.id]?.position;
    return p ? [{ name: e.name, fromBot: e.distance, fromStation: p.distanceTo(station) }] : [];
  });
  const care = cautionOf(bot);
  const night = normalizeDimension(bot.game?.dimension) === "overworld" && nightHour(bot.time?.timeOfDay ?? 6000, thundering(bot));
  const nightPoorGear = care.armour !== "full" && (care.night || (night && skyOver(bot, load.at)));
  return backDanger({ cookUnsafe: cookUnsafe(bot), health: bot.health, food: bot.food, hostiles, nightPoorGear });
}

/** 7x: whether the bot went RECEDE_BY or more farther from `at` than in the trace 2 to 4 s ago. */
export function recedes(trace: ReadonlyArray<{ t: number; x: number; y: number; z: number }>, at: Vec3Like, here: { x: number; y: number; z: number }, now: number): boolean {
  const then = trace.find((p) => p.t >= now - 4000 && p.t <= now - 2000);
  if (!then) return false;
  const c = { x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5 };
  const d = (p: { x: number; y: number; z: number }): number => Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z);
  return d(here) - d(then) >= RECEDE_BY;
}

/**
 * 6l: whether the open cells (no full block) joined to `feet` and the cell over it, through faces, are at most
 * `max` and closed all round: a pocket nothing walks into. Pure: what is open is given.
 */
export function sealedPocket(open: (x: number, y: number, z: number) => boolean, feet: { x: number; y: number; z: number }, max = POCKET_CELLS): boolean {
  const seen = new Set<string>();
  const todo: Array<[number, number, number]> = [
    [feet.x, feet.y, feet.z],
    [feet.x, feet.y + 1, feet.z]
  ];
  while (todo.length > 0) {
    const [x, y, z] = todo.pop() as [number, number, number];
    const key = `${x},${y},${z}`;
    if (seen.has(key) || !open(x, y, z)) continue;
    seen.add(key);
    if (seen.size > max) return false;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) todo.push([x + dx, y + dy, z + dz]);
  }
  return seen.size > 0;
}

/** The bot sealed in, as its client has the blocks (an unloaded cell counts as open). */
export function sealedIn(bot: Bot): boolean {
  if (!bot.entity) return false;
  const feet = bot.entity.position.floored();
  return sealedPocket((x, y, z) => bot.blockAt(new Vec3(x, y, z))?.boundingBox !== "block", feet);
}

function stationBlocks(bot: Bot, range: number, exclude?: Vec3Like | null): Block[] {
  const ids = ["smoker", "furnace"].map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => id !== undefined);
  if (ids.length === 0 || typeof bot.findBlocks !== "function") return [];
  const skip = bookOf(bot).skip;
  const now = Date.now();
  for (const [key, until] of skip) if (now >= until) skip.delete(key);
  return bot
    .findBlocks({ matching: ids, maxDistance: range, count: 8 })
    .filter((p) => !skip.has(`${p.x},${p.y},${p.z}`) && !(exclude && p.x === exclude.x && p.y === exclude.y && p.z === exclude.z))
    .map((p) => bot.blockAt(p))
    .filter((b): b is Block => !!b)
    .sort((a, b) => (a.name === "smoker" ? 0 : 1) - (b.name === "smoker" ? 0 : 1) || a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position));
}

function tableNear(bot: Bot, hosted = false): boolean {
  const id = bot.registry.blocksByName.crafting_table?.id;
  if (id === undefined || typeof bot.findBlock !== "function") return false;
  // 6l: in a program's wait or smelt, or sealed in for the night, only one at hand (the bot does not walk off in
  // the model's wait, nor dig its way out of its hole to one behind the wall).
  if (hosted || sealedIn(bot)) return bot.findBlocks({ matching: id, maxDistance: 5, count: 4 }).some((p) => atHand(bot, p));
  return !!bot.findBlock({ matching: id, maxDistance: 16 });
}

/** The stations near; in a program's wait or smelt (`hosted`) only those at hand (in reach and sight: no walk, no dig). */
function stationsFor(bot: Bot, hosted: boolean, exclude?: Vec3Like | null): Block[] {
  const near = stationBlocks(bot, STATION_NEAR, exclude);
  return hosted || sealedIn(bot) ? near.filter((b) => atHand(bot, b.position)) : near;
}

/** peace1: the inventory without the raw food the body would cook (RAW_TO_COOKED); the ores stay. */
export function withoutRawFood(inventory: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(inventory).filter(([name]) => RAW_TO_COOKED[name] === undefined));
}

function inventoryOf(bot: Bot): Record<string, number> {
  // fuel1: beside a program's smelt the body's cooking reads the inventory without what that smelt uses.
  const inv = withoutKept(countInventory(bot.inventory.slots), books.get(bot)?.kept ?? null);
  // peace1 (peace.ts, the owner's word): on peaceful the body cooks no food by itself, between programs or in a program's wait (the
  // bar does not drop there): its cooking does not see the raw food. The raw iron and gold the budget wants still go in, a load
  // under way or left behind is fetched as before, and the model's own mc.gatherFood cooks what it hunts (foodAsked).
  return peacefulNow(bot) && !(askedFood.get(bot) ?? 0) ? withoutRawFood(inv) : inv;
}

/** peace1: the calls for food under way per bot (foodAsked): their cooking sees the raw food on peaceful too. */
const askedFood = new WeakMap<object, number>();

/** peace1: `run`, the model's own call for food (gatherFood.ts mc.gatherFood), cooks on peaceful too while it runs. */
export async function foodAsked<T>(bot: Bot, run: () => Promise<T>): Promise<T> {
  askedFood.set(bot, (askedFood.get(bot) ?? 0) + 1);
  try {
    return await run();
  } finally {
    askedFood.set(bot, Math.max(0, (askedFood.get(bot) ?? 1) - 1));
  }
}

/**
 * In the water, for the watcher: the eyes in it, the physics' own flag, or (7i) water in the box or under it. Afloat at
 * a pit's top with the eyes in its one cell of air the first two read dry, and the cook reflex of z1q-s5 (7.31
 * min) set its crafting table on the stair's last dry step beside the pit, the one way out of the water.
 */
function wetNow(bot: Bot): boolean {
  return eyesInWater(bot) || (bot.entity as unknown as { isInWater?: boolean }).isInWater === true || overWater((p) => bot.blockAt(p), bot.entity.position);
}

/** 7i: a free slot, or a stack of the item with room in it. */
function roomFor(bot: Bot, item: string): boolean {
  return bot.inventory.emptySlotCount() > 0 || bot.inventory.items().some((i) => i.name === item && i.count < i.stackSize);
}

function hasPickaxe(inventory: Record<string, number>): boolean {
  return Object.keys(inventory).some((n) => n.endsWith("_pickaxe"));
}

/** The watcher's look this tick (Reflexes.tick, between programs and beside a program's walk): what to do, or null. */
export function cookWanted(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }): CookCall | null {
  const mode = cookMode();
  if (mode === "off" || !bot.entity) return null;
  const dimension = normalizeDimension(bot.game?.dimension);
  if (dimension !== "overworld") return null;
  const book = bookOf(bot);
  const now = Date.now();
  const here = bot.entity.position;
  const distanceTo = (l: CookLoad): number => (l.dimension === dimension ? here.distanceTo(new Vec3(l.at.x + 0.5, l.at.y + 0.5, l.at.z + 0.5)) : Infinity);
  const last = book.trace[book.trace.length - 1];
  if (!last || now - last.t >= 1000) {
    book.trace.push({ t: now, x: here.x, y: here.y, z: here.z });
    while (book.trace.length > 0 && book.trace[0].t < now - STAY_MS - 5000) book.trace.shift();
  }
  const leftNow = Math.min(Infinity, ...book.left.map(distanceTo));
  const towardLeft = Number.isFinite(leftNow) && leftNow < book.leftDistance - 0.5;
  book.leftDistance = leftNow;
  // A load far behind (or in another world) is no longer under way: left, for the observation.
  if (book.load && distanceTo(book.load) > LEFT_AT) {
    const load = book.load;
    book.left = [load, ...book.left].slice(0, 3);
    book.load = null;
    note(bot, { left: load.input, count: load.count - load.taken, at: load.at });
  }
  // 7x: the nearest load left behind within FETCH_FAR that the body fetches back (under way or left).
  let back: BackLoad | null = null;
  for (const l of [book.load, ...book.left]) {
    if (!l || l.dimension !== dimension || !fetchable(l)) continue;
    const d = distanceTo(l);
    if (d <= FETCH_FAR && (!back || d < back.distance)) back = { load: l, distance: d, receding: false, atHand: false };
  }
  if (back) {
    back.receding = recedes(book.trace, back.load.at, here, now);
    back.atHand = back.distance <= 5.5 && atHand(bot, back.load.at);
  }
  // Beside a program only a load under way matters (the cut); not while the program's own call cooks (6l).
  if (host.busy && ((!book.load && !back) || mode !== "on" || book.hosting)) return null;
  if (!host.busy && book.load === null) {
    // A load left earlier that the bot came back to: under way again.
    const near = book.left.findIndex((l) => distanceTo(l) <= FETCH_RANGE);
    if (near >= 0) {
      book.load = book.left[near];
      book.left.splice(near, 1);
      note(bot, { back: book.load.input, count: book.load.count - book.load.taken, at: book.load.at });
    }
  }
  // Quiet after a reaction between programs; the cut of a walk has its own (cutQuietUntil).
  if (!host.busy && now < book.quietUntil) return null;
  // 6l: the body's own station or table dug back whose drop still lies near: taken up between programs, when safe.
  if (!host.busy && book.dropped.length > 0 && !host.fighting && cagePhase(bot) === null && !eyesInWater(bot) && !(bot as unknown as { vehicle?: unknown }).vehicle) {
    const lying = droppedNear(bot, now);
    // 7i: not into the water for it (z1p-s2, 63.33 and 63.90 min: twice down to the bottom of a pool for a smoker
    // floating in the water's top, the head under, the inventory full so it could not be taken anyway), nor with no room.
    if (lying && !cookUnsafe(bot) && !wetNow(bot) && !holdsWater(bot.blockAt(lying.entity.position.floored())) && roomFor(bot, lying.item)) return { what: "pickup", why: `the ${lying.item} the body dug back lies ${Math.round(lying.entity.position.distanceTo(here))} blocks away`, cut: false };
  }
  // 6o: coal ore in reach and sight while coal is low, mined with its vein, between programs (the fuel for cooking).
  if (!host.busy && now >= book.coalQuietUntil && !host.hand.locked) {
    const coal = coalWantedNow(bot, host.fighting);
    if (coal) return { what: "coal", why: coal.why, cut: false };
  }
  const inv = inventoryOf(bot);
  const raw = rawCarried(inv).reduce((n, r) => n + r.count, 0);
  if (!book.load && raw === 0 && !back) return null;
  const pf = bot.pathfinder as unknown as { isBuilding?: () => boolean; isMining?: () => boolean } | undefined;
  const free = !!bot.entity.onGround && !bot.targetDigBlock && !pf?.isBuilding?.() && !pf?.isMining?.() && !host.hand.locked && !bot.usingHeldItem;
  let stationNear = false;
  let canStart = false;
  // 12x: the iron sword's 2 raw iron are a load of their own (placeMinFor).
  const placeMin = placeMinFor(inv);
  if (!host.busy && !book.load && raw > 0) ({ stationNear, canStart } = lookForStart(bot, inv, raw, now, { placeMin }));
  const call = judgeCook({
    mode,
    dimension,
    busy: host.busy,
    calls: host.busy ? callsInFlight(bot) : [],
    free,
    fighting: host.fighting,
    caged: cagePhase(bot) !== null,
    wet: wetNow(bot),
    riding: !!(bot as unknown as { vehicle?: unknown }).vehicle,
    now,
    quietUntil: book.quietUntil,
    cutQuietUntil: book.cutQuietUntil,
    load: book.load,
    loadDistance: book.load ? distanceTo(book.load) : Infinity,
    raw,
    stationNear,
    canStart,
    stayed: stayedAt(book.trace, here, now),
    towardLeft,
    unsafe: () => cookUnsafe(bot),
    back,
    ...(back ? { backUnsafe: () => backUnsafe(bot, (back as BackLoad).load) } : {}),
    placeMin
  });
  if (call?.cut) {
    book.cutQuietUntil = now + CUT_AGAIN_MS;
    if (book.load && call.what === "pack") book.load.cut = true;
    if (back && call.what === "back") back.load.backCut = true;
  }
  if (call) book.programWaitingSince = null;
  return call;
}

/**
 * What could be started now: a station near with fuel, or one to place or make with fuel (and why not, kept for
 * the observation's line). Looked at again after LOOK_AGAIN_MS; with `exclude` (the model's furnace) afresh.
 */
function lookForStart(bot: Bot, inv: Record<string, number>, raw: number, now: number, opts: { exclude?: Vec3Like | null; hosted?: boolean; placeMin?: number; food?: boolean } = {}): { stationNear: boolean; canStart: boolean } {
  const book = bookOf(bot);
  const { exclude, hosted = false, placeMin = PLACE_MIN } = opts;
  const cached = !exclude && !hosted;
  if (cached && book.looked && now - book.looked.at < LOOK_AGAIN_MS) return { stationNear: book.looked.stationNear, canStart: book.looked.canStart };
  let stationNear = false;
  let canStart = false;
  const fuel = cookFuel(inv, Math.min(64, raw)) !== null;
  const noFuel = fuel ? "" : noFuelWords(bot);
  // 7p: an ore first: furnaces only.
  const ore = !opts.food && oreFirst(inv);
  const near = stationsFor(bot, hosted, exclude).filter((b) => !ore || b.name === "furnace").length > 0;
  if (near) {
    stationNear = fuel;
    book.blocked = fuel ? null : noFuel;
  } else if (raw >= placeMin) {
    const plan = stationPlan(inv, { smoker: false, furnace: false, table: tableNear(bot, hosted) }, raw, ore);
    canStart = plan.how !== "none" && fuel;
    book.blocked = plan.how === "none" ? plan.why : fuel ? null : noFuel;
  }
  if (cached) book.looked = { at: now, stationNear, canStart };
  return { stationNear, canStart };
}

/** 6o: coal ore this near and in sight is named in the COOKING line's "no fuel" (the way to fuel below ground). */
export const COAL_NAMED_WITHIN = 16;

/**
 * 6o: the COOKING line's words for no fuel, coal first (the owner: cook with coal, and not up to the surface for
 * wood while coal will do): the nearest coal ore in sight within COAL_NAMED_WITHIN named, else coal said first.
 */
function noFuelWords(bot: Bot): string {
  const rest = `charcoal, or planks or logs beyond the wood reserve's ${WOOD_RESERVE_MIN} planks' worth (never a blaze rod)`;
  const ids = COAL_ORES.map((n) => bot.registry?.blocksByName?.[n]?.id).filter((id): id is number => id !== undefined);
  let ore: Vec3 | null = null;
  if (ids.length > 0 && typeof bot.findBlocks === "function" && bot.entity) {
    const eye = eyesOf(bot);
    ore = bot.findBlocks({ matching: ids, maxDistance: COAL_NAMED_WITHIN, count: 16 }).find((c) => blockInSight(bot, c, eye, COAL_NAMED_WITHIN + 1)) ?? null;
  }
  const where = ore ? `coal_ore in sight at (${ore.x}, ${ore.y}, ${ore.z}), ${Math.round(bot.entity.position.distanceTo(ore))} blocks away: mine it (mc.mine), one coal cooks 8 items` : `coal (mine coal_ore with a pickaxe: one coal cooks 8 items; with fewer than ${COAL_LOW} carried the body takes coal ore in reach itself)`;
  return `no fuel: ${where}; or ${rest}`;
}

// ---- 6l: the cooking a program's own calls do (a wait, beside a smelt, the pack before leaving) -----------

export interface WaitCookState {
  mode: CookMode;
  dimension: string;
  fighting: boolean;
  caged: boolean;
  wet: boolean;
  riding: boolean;
  now: number;
  /** What is left of the wait, ms. */
  left: number;
  quietUntil: number;
  load: CookLoad | null;
  /** The load's station in reach and sight from where the bot stands (a wait never walks). */
  loadAtHand: boolean;
  /** Since the last fetch in this wait, ms. */
  sinceFetch: number;
  raw: number;
  stationNear: boolean;
  canStart: boolean;
  /** Fuel carried that may burn (a load short of it is topped up). */
  fuel: boolean;
  unsafe: () => string | null;
  /** 6o: a station is set up for this many raw or more (PLACE_MIN by default; mc.gatherFood's Nether batch: 1, a hoglin gives 2 to 4). */
  placeMin?: number;
}

/**
 * 6l: what a program's wait does with its time: starts a load (raw food carried, a station to be had, WAIT_START_MS
 * or more left), or takes out a load at hand that is done (the next kind in, or packed up) or short of fuel (more
 * put in); null when nothing. Pure.
 */
export function judgeWaitCook(s: WaitCookState): CookCall | null {
  // 6o: in the Nether too (hoglin porkchops, the owner's fallback): a wait is the bot standing still at its spot.
  if (s.mode === "off" || !WAIT_COOK_DIMENSIONS.has(s.dimension)) return null;
  if (s.fighting || s.caged || s.wet || s.riding) return null;
  const load = s.load && s.load.dimension === s.dimension ? s.load : null;
  if (load) {
    if (!s.loadAtHand || s.left < WAIT_FETCH_MS || s.sinceFetch < 3000) return null;
    const left = cookLeftMs(load, s.now);
    const due = left === 0 || (!Number.isFinite(left) && s.fuel && s.sinceFetch >= 15_000);
    if (!due) return null;
    if (s.unsafe()) return null;
    return { what: "fetch", why: `${cookedBy(load, s.now) - load.taken} ${load.input} done in the ${load.kind} beside the bot while it waits`, cut: false };
  }
  if (s.raw <= 0 || s.left < WAIT_START_MS || s.now < s.quietUntil) return null;
  if (!(s.stationNear || (s.raw >= (s.placeMin ?? PLACE_MIN) && s.canStart))) return null;
  if (s.unsafe()) return null;
  return { what: "start", why: `${s.raw} raw food carried while the bot waits`, cut: false };
}

/** The station at `at` in reach and in sight from the eyes, as a player clicks it without a step. 10g: gatherFood's too. */
export function atHand(bot: Bot, at: Vec3Like): boolean {
  const pos = new Vec3(at.x, at.y, at.z);
  return "sight" in blockSight(bot.world, eyesOf(bot), pos);
}

/** The program-hosted cooking's words go into the program's events, as the reflexes' do. */
function tell(ctx: ActionContext, call: CookCall, text: string): void {
  try {
    ctx.report?.({ type: "reflex", name: "cook", detail: `${call.why}; ${text}` });
  } catch {
    // the report's trouble is not the cooking's
  }
}

/**
 * 6l: a program's mc.wait: the body cooks while it waits (judgeWaitCook every second), the station placed or made
 * beside the bot in the first seconds, the food taken out as it is done, the station packed when all is cooked.
 * The wait ends at its time; an action under way then finishes first (a second or two). A load not done stays for
 * the next wait, the between-programs fetch, or the pack before leaving.
 */
export async function cookingWait(ctx: ActionContext, ms: number, opts: { placeMin?: number } = {}): Promise<void> {
  const { bot } = ctx;
  const deadline = Date.now() + ms;
  if (cookMode() === "off" || ms < WAIT_FETCH_MS) return sleep(ctx, ms);
  const book = bookOf(bot);
  let lastFetch = 0;
  for (;;) {
    if (deadline - Date.now() <= 0) return;
    const call = waitCall(ctx, deadline - Date.now(), Date.now() - lastFetch, opts.placeMin);
    if (call) {
      book.hosting = true;
      try {
        tell(ctx, call, await cookWhileSafe(ctx, call, { until: deadline, where: "wait" }));
      } catch (error) {
        if (ctx.signal.aborted) throw error;
      } finally {
        book.hosting = false;
        if (call.what === "fetch") lastFetch = Date.now();
      }
      continue;
    }
    // 10k: the food cooking at its station within reach is a wait of its own (standstill.ts); a load out of reach or
    // sight is none (z10a-s5's gatherFood stood 346 s by a furnace it could not get to, waiting here).
    await waitingOnPurpose(bot, "cooking at its station", () => sleep(ctx, Math.max(0, Math.min(deadline - Date.now(), 1000))), () => {
      const load = cookLoad(bot);
      return !!load && load.dimension === normalizeDimension(bot.game?.dimension) && atHand(bot, load.at);
    });
  }
}

/** 6o: where a program's wait cooks: the overworld, and the Nether (porkchops from hoglins; the watcher between programs stays in the overworld). */
const WAIT_COOK_DIMENSIONS: ReadonlySet<string> = new Set(["overworld", "the_nether"]);

function waitCall(ctx: ActionContext, left: number, sinceFetch: number, placeMin?: number): CookCall | null {
  const { bot } = ctx;
  if (!bot.entity) return null;
  const dimension = normalizeDimension(bot.game?.dimension);
  if (!WAIT_COOK_DIMENSIONS.has(dimension)) return null;
  const book = bookOf(bot);
  const now = Date.now();
  const inv = inventoryOf(bot);
  const raw = rawCarried(inv).reduce((n, r) => n + r.count, 0);
  const load = book.load && book.load.dimension === dimension ? book.load : null;
  if (!load && raw === 0) return null;
  const look = !load && raw > 0 && left >= WAIT_START_MS && now >= book.quietUntil ? lookForStart(bot, inv, raw, now, { hosted: true, ...(placeMin !== undefined ? { placeMin } : {}) }) : { stationNear: false, canStart: false };
  return judgeWaitCook({
    mode: cookMode(),
    dimension,
    fighting: ctx.activity.fighting,
    caged: cagePhase(bot) !== null,
    wet: wetNow(bot),
    riding: !!(bot as unknown as { vehicle?: unknown }).vehicle,
    now,
    left,
    quietUntil: book.quietUntil,
    load,
    loadAtHand: load ? atHand(bot, load.at) : false,
    sinceFetch,
    raw,
    stationNear: look.stationNear,
    canStart: look.canStart,
    fuel: cookFuel(inv, 1, { logs: false }) !== null,
    unsafe: () => cookUnsafe(bot),
    ...(placeMin !== undefined ? { placeMin } : {})
  });
}

/**
 * 6l: the model's mc.smelt (crafting.ts), at its furnace before the window opens: the bot stands there 10 s an
 * item, so the body loads its own station beside it (never the furnace the smelt uses), when it would cook raw food
 * carried that the smelt does not take. What is not done by the smelt's end stays under way.
 */
export async function cookBeside(ctx: ActionContext, ms: number, exclude: Vec3Like, smelting: string, uses: Record<string, number> = {}): Promise<void> {
  const { bot } = ctx;
  if (cookMode() === "off" || ms < BESIDE_MIN_MS || RAW_TO_COOKED[smelting] !== undefined || !bot.entity) return;
  const book = bookOf(bot);
  const now = Date.now();
  if (book.load || now < book.quietUntil || ctx.activity.fighting || normalizeDimension(bot.game?.dimension) !== "overworld") return;
  if (cagePhase(bot) !== null || eyesInWater(bot) || (bot as unknown as { vehicle?: unknown }).vehicle) return;
  // fuel1 (smeltKeep.ts): what the smelt uses (its fuel, its input) is not the body's while it cooks beside it. stone1b's
  // run 3: the 1 coal of mc.smelt("raw_iron", 3, { fuel: "coal" }) went into the body's smoker, and the smelt failed.
  book.kept = smeltKeepKnobs.on ? uses : null;
  try {
    // 7p: food only beside the model's smelt (its raw iron is the smelt's own).
    const inv = inventoryOf(bot);
    const food = rawCarried(inv, { ores: false });
    const raw = food.reduce((n, r) => n + r.count, 0);
    if (raw < PLACE_MIN) return;
    const { stationNear, canStart } = lookForStart(bot, inv, raw, now, { exclude, hosted: true, food: true });
    if (!stationNear && !canStart) return;
    if (cookUnsafe(bot)) return;
    const call: CookCall = { what: "start", why: `${raw} raw food carried while the bot smelts ${smelting}`, cut: false };
    book.hosting = true;
    try {
      tell(ctx, call, await cookWhileSafe(ctx, call, { exclude, until: now + ms, where: "smelt" }));
    } catch (error) {
      if (ctx.signal.aborted) throw error;
    } finally {
      book.hosting = false;
    }
  } finally {
    book.kept = null;
  }
}

/**
 * 6l: the program's own mc.smelt of raw food the body's load holds (crafting.ts): the load taken back first,
 * everything out and the body's station packed; what the body cooked of it already counts as the smelt's. The n0
 * run R078 at 42.7 min: the body put the model's 2 porkchop into the furnace near 0.4 s before the program's
 * mc.smelt("porkchop", 2), which failed "need 2 porkchop to smelt, have 0". What came back, by name.
 */
export async function takeBackFor(ctx: ActionContext, input: string): Promise<Record<string, number>> {
  const { bot } = ctx;
  const book = bookOf(bot);
  // 7x: a load of it left behind near (the model's own smelt cut short, a flight's) taken up again for it.
  if (!book.load && bot.entity) {
    const dimension = normalizeDimension(bot.game?.dimension);
    const i = book.left.findIndex((l) => l.input === input && l.dimension === dimension && bot.entity.position.distanceTo(new Vec3(l.at.x + 0.5, l.at.y + 0.5, l.at.z + 0.5)) <= FETCH_RANGE);
    if (i >= 0) [book.load] = book.left.splice(i, 1);
  }
  const load = book.load;
  if (!load || load.input !== input || load.dimension !== normalizeDimension(bot.game?.dimension)) return {};
  const before = inventoryOf(bot);
  const call: CookCall = { what: "pack", why: `the program smelts ${input} itself: the body's load of it taken back`, cut: false };
  book.hosting = true;
  try {
    tell(ctx, call, await fetchLoad(ctx, true));
  } catch (error) {
    if (ctx.signal.aborted) throw error;
  } finally {
    book.hosting = false;
  }
  const after = inventoryOf(bot);
  const got: Record<string, number> = {};
  for (const name of [input, smeltedOf(input) ?? load.output ?? smeltOutput(input)].filter((n): n is string => !!n)) {
    const more = (after[name] ?? 0) - (before[name] ?? 0);
    if (more > 0) got[name] = more;
  }
  note(bot, { takenBack: got, for: "smelt", at: load.at });
  return got;
}

/** 6l: the program calls that keep the bot where it is (or within reach of it). */
const STAYING_CALLS = new Set(["wait", "craft", "smelt", "equip", "eat", "place", "placeNearby", "useItem", "useOn", "wearArmor", "chat", "whisper", "give", "breathe", "observe", "inventory", "findBlocks", "blockAt", "nearbyEntities", "recipes", "toolsFor", "nearestLand"]);
/** 6l: calls whose target says whether they leave; with none given they are taken to stay (a chest, a bed: near ones). */
const TARGETED_CALLS = new Set(["goTo", "mine", "attack", "chestContents", "deposit", "withdraw", "sleep"]);
const UNKNOWN_STAYS = new Set(["chestContents", "deposit", "withdraw", "sleep"]);
/** The calls packFirst wraps (all that may take the bot away). */
const PACK_FIRST_CALLS = ["goTo", "bridge", "obsidian", "castPortal", "findFortress", "boatDown", "findSpawner", "blazeCage", "pearlHunt", "gatherFood", "exploreCave", "stripMine", "mine", "collect", "attack", "shoot", "chestContents", "deposit", "withdraw", "sleep", "digDown", "pillar", "enterPortal", "trade"];

/**
 * 6l: whether a program call takes the bot away from a load at `station`, so that it is packed first: a goTo,
 * mine or attack whose target is beyond LEAVE_NEAR of it (a goTo of x and z only, along the ground); a chest or a
 * bed beyond it; every walk, search, descent or climb whatever its target (collect, digDown, pillar, the portal,
 * the boat, the fortress); never a call that stays. Pure.
 */
export function leavesStation(call: string, target: { x: number; y?: number | null; z: number } | null, station: Vec3Like): boolean {
  if (STAYING_CALLS.has(call)) return false;
  if (!TARGETED_CALLS.has(call)) return true;
  if (!target) return !UNKNOWN_STAYS.has(call);
  const dy = target.y === undefined || target.y === null ? 0 : target.y - (station.y + 0.5);
  return Math.hypot(target.x - (station.x + 0.5), dy, target.z - (station.z + 0.5)) > LEAVE_NEAR;
}

function targetOf(bot: Bot, call: string, args: unknown[]): { x: number; y?: number | null; z: number } | null {
  const point = (v: unknown): { x: number; y?: number | null; z: number } | null => {
    const p = v as { x?: unknown; y?: unknown; z?: unknown } | null;
    return p && typeof p.x === "number" && typeof p.z === "number" ? { x: p.x, y: typeof p.y === "number" ? p.y : null, z: p.z } : null;
  };
  if (call === "attack") {
    const t = args[0];
    if (typeof t === "number") return point(bot.entities[t]?.position);
    const name = (t as { name?: unknown } | null)?.name;
    if (typeof name !== "string") return null;
    const here = bot.entity.position;
    const nearest = Object.values(bot.entities)
      .filter((e) => e !== bot.entity && e.name === name && e.position)
      .sort((a, b) => a.position.distanceTo(here) - b.position.distanceTo(here))[0];
    return point(nearest?.position);
  }
  if (call === "deposit" || call === "withdraw") return point((args[1] as { position?: unknown } | undefined)?.position);
  return point(args[0]);
}

/**
 * 6l: before a program call that takes the bot away (leavesStation), everything is taken out of the load under way
 * and the body's station dug back, inside the call: the program is not interrupted. Not when it is unsafe (the
 * reflexes' cut of the walk and the fetch later stay for that).
 */
export async function packBeforeLeaving(ctx: ActionContext, call: string, target: { x: number; y?: number | null; z: number } | null): Promise<void> {
  const { bot } = ctx;
  if (cookMode() === "off" || !bot.entity) return;
  const book = bookOf(bot);
  const load = book.load;
  if (!load || book.hosting || load.letGo || load.dimension !== normalizeDimension(bot.game?.dimension)) return;
  if (!leavesStation(call, target, load.at)) return;
  // 7x: beyond the gathering's way (FETCH_RANGE) not walked back to inside the call: the cut of the walk and the fetch back are for that.
  if (bot.entity.position.distanceTo(new Vec3(load.at.x + 0.5, load.at.y + 0.5, load.at.z + 0.5)) > FETCH_RANGE) return;
  const why = cookUnsafe(bot);
  if (why) {
    note(bot, { packSkipped: call, why, at: load.at });
    return;
  }
  const pack: CookCall = { what: "pack", why: `the program's ${call} goes from the ${load.kind} with ${load.count - load.taken} ${load.input} in it: packed up first`, cut: false };
  book.hosting = true;
  try {
    tell(ctx, pack, await cookWhileSafe(ctx, pack, { where: "leaving" }));
  } catch (error) {
    if (ctx.signal.aborted) throw error;
  } finally {
    book.hosting = false;
  }
}

/** 6l: the program's api with each call that may take the bot away packing the body's load first (api.ts). */
export function packFirst<T extends object>(ctx: ActionContext, api: T): T {
  const out: Record<string, unknown> = { ...(api as Record<string, unknown>) };
  for (const name of PACK_FIRST_CALLS) {
    const fn = out[name];
    if (typeof fn !== "function") continue;
    out[name] = async (...args: unknown[]): Promise<unknown> => {
      // 7x: the model's word that it leaves its loads behind: a walk's options with leaveLoad: true.
      if (args.some((a) => !!a && typeof a === "object" && (a as { leaveLoad?: unknown }).leaveLoad === true)) {
        const gone = letLoadsGo(ctx.bot);
        if (gone) {
          try {
            ctx.report?.({ type: "reflex", name: "cook", detail: `the program's ${name} leaves them behind (leaveLoad): ${gone}, not fetched back` });
          } catch {
            // the report's trouble is not the call's
          }
        }
      }
      await packBeforeLeaving(ctx, name, targetOf(ctx.bot, name, args));
      if (COAL_BEFORE_CALLS.has(name)) await coalBeforeCall(ctx, name, args);
      return (fn as (...a: unknown[]) => unknown)(...args);
    };
  }
  return out as T;
}

// ---- 6o: coal along the way --------------------------------------------------------------------------
// The owner, 2026-11-21: the agent cooks with coal and mines it along the way, rather than burn its wood and go up
// to the surface for more. While coal and charcoal carried are under COAL_LOW (16: two loads of food and a set of
// iron ingots), a coal ore in reach and in sight (vein.ts coalInReach: the vein rule's sight, a player's reach) is
// mined with its vein (mine's vein) where the bot is: between programs (the cook watcher), and inside a program
// before each of its walks and digs (COAL_BEFORE_CALLS), so that no program is cut for it. Never in a fight, the
// cage, water or a boat, never with a mob about (cookUnsafe), only with a pickaxe.

/** Inside a program's call a take is given at most this long (the program's time limit is the model's). */
export const COAL_ALONG_MS = 15_000;
/** The program calls before which coal in reach is taken; after one in COAL_STAY the bot steps back to where it stood. */
export const COAL_BEFORE_CALLS: ReadonlySet<string> = new Set(["goTo", "digDown", "collect", "mine", "gatherFood"]);
const COAL_STAY = new Set(["mine", "digDown"]);
/** Between programs, no take again for this long after one; a cell a take failed at is left this long. */
const COAL_AGAIN_MS = 5_000;
const COAL_SKIP_MS = 120_000;

export interface CoalWatchState {
  mode: CookMode;
  dimension: string;
  /** Coal and charcoal carried. */
  coal: number;
  pickaxe: boolean;
  fighting: boolean;
  caged: boolean;
  wet: boolean;
  riding: boolean;
  /** A coal ore in reach and sight. */
  ore: boolean;
}

/** 6o: whether the coal ore in reach is taken now. Pure. */
export function judgeCoal(s: CoalWatchState): boolean {
  if (s.mode === "off" || s.dimension !== "overworld") return false;
  if (s.coal >= COAL_LOW || !s.pickaxe || !s.ore) return false;
  return !s.fighting && !s.caged && !s.wet && !s.riding;
}

// 11s, the owner's word (2026-11-27, translated): "it should still keep an eye out for gold: when it sees some, it takes it
// for the helmet". In the overworld, while the first golden helmet wants gold (goldHelmet.ts goldWanted: none worn or
// carried, under its 5 ingots' worth), a gold ore in reach and in sight is taken with its vein by coal's rule (6o: where the
// bot is, between programs and before a program's walk or dig, never in a fight, the cage, water or a boat, never with a
// mob about), with an iron (or better) pickaxe carried (gold drops only to one). No search: what the eyes meet in reach.

export interface GoldWatchState {
  mode: CookMode;
  dimension: string;
  /** The first golden helmet still wants gold (goldWanted). */
  wanted: boolean;
  /** An iron, diamond or netherite pickaxe carried. */
  ironPickaxe: boolean;
  fighting: boolean;
  caged: boolean;
  wet: boolean;
  riding: boolean;
  /** A gold ore in reach and sight. */
  ore: boolean;
}

/** 11s: whether the gold ore in reach is taken now. Pure. */
export function judgeGold(s: GoldWatchState): boolean {
  if (s.mode === "off" || s.dimension !== "overworld") return false;
  if (!s.wanted || !s.ironPickaxe || !s.ore) return false;
  return !s.fighting && !s.caged && !s.wet && !s.riding;
}

const IRON_PICKAXE = /^(iron|diamond|netherite)_pickaxe$/;

/** 6o: a program call that is about coal itself (a collect of coal, a mine of a coal ore): nothing taken before it. Pure. */
export function callIsCoal(call: string, args: unknown[], blockName: (p: Vec3Like) => string | undefined = () => undefined): boolean {
  return callIsOre(call, args, /coal/, COAL_ORES, blockName);
}

/** 11s: the same for gold (a collect of gold, a mine of a gold ore). Pure. */
export function callIsGold(call: string, args: unknown[], blockName: (p: Vec3Like) => string | undefined = () => undefined): boolean {
  return callIsOre(call, args, /gold/, GOLD_ORES, blockName);
}

function callIsOre(call: string, args: unknown[], named: RegExp, ores: readonly string[], blockName: (p: Vec3Like) => string | undefined): boolean {
  if (call === "collect") return named.test(String(args[0] ?? ""));
  if (call === "mine") {
    const p = args[0] as { x?: unknown; y?: unknown; z?: unknown } | null;
    if (!p || typeof p.x !== "number" || typeof p.y !== "number" || typeof p.z !== "number") return false;
    return ores.includes(blockName({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) }) ?? "");
  }
  return false;
}

/** The coal ore (11s: or gold ore) in reach now, when judgeCoal (judgeGold) says to take it, with the why; else null. */
function coalWantedNow(bot: Bot, fighting: boolean): { cell: Vec3; why: string; kind: "coal" | "gold" } | null {
  if (!bot.entity) return null;
  const inv = inventoryOf(bot);
  const coal = coalCarried(inv);
  const state = {
    mode: cookMode(),
    dimension: normalizeDimension(bot.game?.dimension),
    coal,
    pickaxe: hasPickaxe(inv),
    fighting,
    caged: cagePhase(bot) !== null,
    wet: wetNow(bot),
    riding: !!(bot as unknown as { vehicle?: unknown }).vehicle
  };
  // The cheap tests first: the look round the eyes only when the rest would take it.
  const coalOk = judgeCoal({ ...state, ore: true });
  const goldOk = judgeGold({ mode: state.mode, dimension: state.dimension, wanted: goldWanted(inv), ironPickaxe: Object.keys(inv).some((n) => IRON_PICKAXE.test(n)), fighting, caged: state.caged, wet: state.wet, riding: state.riding, ore: true });
  if (!coalOk && !goldOk) return null;
  const ores = [...(coalOk ? COAL_ORES : []), ...(goldOk ? GOLD_ORES : [])];
  const book = bookOf(bot);
  const now = Date.now();
  for (const [k, until] of book.coalSkip) if (now >= until) book.coalSkip.delete(k);
  // The look round the eyes (some 1,300 cells) at most once a second from the same spot (the watcher ticks every 250 ms).
  const eye = eyesOf(bot);
  const eyeKey = `${eye.floored()} ${book.coalSkip.size} ${ores.join(",")}`;
  let cell: Vec3 | null;
  if (book.coalLook && book.coalLook.eye === eyeKey && now - book.coalLook.at < 1000) cell = book.coalLook.cell;
  else {
    cell = oreInReach(bot as never, eye, ores, new Set(book.coalSkip.keys()));
    book.coalLook = { eye: eyeKey, at: now, cell };
  }
  if (cell && !ores.includes(bot.blockAt(cell)?.name ?? "")) {
    cell = null;
    book.coalLook = null;
  }
  if (!cell || cookUnsafe(bot)) return null;
  const name = bot.blockAt(cell)?.name ?? "";
  if (GOLD_ORES.includes(name)) return { cell, kind: "gold", why: `no golden helmet, its gold short (${Math.min(goldWorth(inv), HELMET_INGOTS)} of ${HELMET_INGOTS} ingots' worth carried), ${name} in reach at (${cell.x}, ${cell.y}, ${cell.z})` };
  return { cell, kind: "coal", why: `coal low (${coal} carried, under ${COAL_LOW}), ${name || "coal_ore"} in reach at (${cell.x}, ${cell.y}, ${cell.z})` };
}

/**
 * 6o: the coal ore in reach mined with its vein (mine's vein: the rest of it in sight), under the cooking's safety
 * rule, in at most `limitMs`; the cell left for a while when the dig fails. What it got, in words ("" when nothing).
 */
async function coalNow(ctx: ActionContext, limitMs: number): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  book.coalQuietUntil = Date.now() + COAL_AGAIN_MS;
  const wanted = coalWantedNow(bot, ctx.activity.fighting);
  if (!wanted) return "";
  // 11s: a gold ore's raw gold (or the ore block itself) counted as coal's coal is.
  const carried = (): number => {
    const inv = inventoryOf(bot);
    return wanted.kind === "gold" ? (inv.raw_gold ?? 0) + (inv.gold_ore ?? 0) + (inv.deepslate_gold_ore ?? 0) : coalCarried(inv);
  };
  const before = carried();
  const controller = new AbortController();
  const outer = (): void => controller.abort(ctx.signal.reason);
  if (ctx.signal.aborted) controller.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", outer);
  let stopped: string | null = null;
  const timer = setInterval(() => {
    const why = cookUnsafe(bot);
    if (why && !stopped) {
      stopped = `no longer safe: ${why}`;
      controller.abort(stopped);
    }
  }, 100);
  const limit = Number.isFinite(limitMs)
    ? setTimeout(() => {
        if (!stopped) {
          stopped = `the take's ${Math.round(limitMs / 1000)} s`;
          controller.abort(stopped);
        }
      }, limitMs)
    : null;
  let blocks = 0;
  let failed: string | null = null;
  try {
    const r = await mine({ ...quiet(ctx), signal: controller.signal }, wanted.cell, { vein: true });
    blocks = 1 + (r.vein?.mined ?? 0);
  } catch (error) {
    if (ctx.signal.aborted) {
      // Cut from outside (the next program, a reflex): what it got is noted all the same.
      note(bot, { [wanted.kind]: { at: posOf(wanted.cell), got: carried() - before, stopped: String(ctx.signal.reason ?? "aborted").slice(0, 120) } });
      throw error;
    }
    if (!stopped) {
      failed = error instanceof Error ? error.message : String(error);
      book.coalSkip.set(cellKey(wanted.cell), Date.now() + COAL_SKIP_MS);
    }
  } finally {
    clearInterval(timer);
    if (limit) clearTimeout(limit);
    ctx.signal.removeEventListener("abort", outer);
  }
  const got = carried() - before;
  note(bot, { [wanted.kind]: { at: posOf(wanted.cell), blocks, got, ...(stopped ? { stopped } : {}), ...(failed ? { failed: failed.slice(0, 160) } : {}) } });
  const what = wanted.kind === "gold" ? { ore: "gold ore", got: "raw gold", for: "for the golden helmet (the body makes it of 5 ingots)" } : { ore: "coal ore", got: "coal", for: "fuel for cooking" };
  if (got <= 0) return failed ? `${what.ore} at (${wanted.cell.x}, ${wanted.cell.y}, ${wanted.cell.z}) not mined: ${failed.slice(0, 120)}` : "";
  return `mined ${got} ${what.got} along the way (${blocks} ${what.ore}${blocks === 1 ? "" : "s"} from (${wanted.cell.x}, ${wanted.cell.y}, ${wanted.cell.z}), the vein with it): ${what.for}${stopped ? `; stopped: ${stopped}` : ""}`;
}

/**
 * 6o: before a program's walk or dig (COAL_BEFORE_CALLS), the coal ore in reach taken (coalNow, COAL_ALONG_MS at
 * most), not for a call about coal itself; before a dig in place (mine, digDown) the bot steps back to where it
 * stood. Said to the program's report as the cooking is. Never throws but for the program's own abort.
 */
export async function coalBeforeCall(ctx: ActionContext, call: string, args: unknown[]): Promise<void> {
  const { bot } = ctx;
  if (!bot.entity || cookMode() === "off" || bookOf(bot).hosting) return;
  const blockName = (p: Vec3Like): string | undefined => bot.blockAt(new Vec3(p.x, p.y, p.z))?.name;
  const wanted = coalWantedNow(bot, ctx.activity.fighting);
  if (!wanted) return;
  // A call about the ore itself takes it its own way: nothing before it (11s: a call for gold before gold).
  if ((wanted.kind === "coal" ? callIsCoal : callIsGold)(call, args, blockName)) return;
  const from = bot.entity.position.floored();
  const take: CookCall = { what: "coal", why: `before the program's ${call}`, cut: false };
  try {
    const text = await coalNow(ctx, COAL_ALONG_MS);
    if (text) tell(ctx, take, text);
    if (COAL_STAY.has(call) && !bot.entity.position.floored().equals(from)) {
      await runGoal(ctx, new goals.GoalBlock(from.x, from.y, from.z), 8000, "back to where it stood").catch((error: unknown) => {
        if (ctx.signal.aborted) throw error;
      });
    }
  } catch (error) {
    if (ctx.signal.aborted) throw error;
  }
}

/**
 * Runs the cooking under the safety rule (cookUnsafe), looked at every 100 ms as tidy.ts's whileSafe
 * does: a walk or a wait at the furnace stops the moment a mob comes near.
 */
export async function cookWhileSafe(ctx: ActionContext, call: CookCall, opts: CookOptions = {}): Promise<string> {
  const controller = new AbortController();
  const outer = (): void => controller.abort(ctx.signal.reason);
  if (ctx.signal.aborted) controller.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", outer);
  let stopped: string | undefined;
  // 7x: the fetch back rechecks its own rule on the way (backDanger): danger again, it breaks off and the load stays.
  const backTo = call.what === "back" && call.at ? loadAt(ctx.bot, call.at) : null;
  const timer = setInterval(() => {
    const why = backTo ? backUnsafe(ctx.bot, backTo) : cookUnsafe(ctx.bot);
    if (why && !stopped) {
      stopped = why;
      controller.abort(`no longer safe: ${why}`);
    }
  }, 100);
  try {
    return await cookNow({ ...ctx, signal: controller.signal }, call, opts);
  } catch (error) {
    if (stopped && !ctx.signal.aborted) return `stopped: ${stopped}`;
    throw error;
  } finally {
    clearInterval(timer);
    ctx.signal.removeEventListener("abort", outer);
  }
}

// ---- the actions ----------------------------------------------------------------------------------

/** The reaction's own context for what it places: no "placed" event (the memory would keep a furnace that is dug back). */
function quiet(ctx: ActionContext): ActionContext {
  return { ...ctx, report: undefined };
}

/** A program waits for the reflexes, longer than the grace: the reaction ends what it does (the load stays). */
function programWaits(bot: Bot): boolean {
  const since = bookOf(bot).programWaitingSince;
  return since !== null && Date.now() - since > PROGRAM_WAIT_GRACE_MS;
}

const AIR = new Set(["air", "cave_air", "void_air"]);
/** Blocks a click opens (placing against them would open them instead). */
const OPENS = /(chest|barrel|furnace|smoker|crafting_table|_door|_trapdoor|_gate|_bed|shulker_box|anvil|lever|_button|enchanting_table|brewing_stand|hopper|dispenser|dropper|loom|cartography_table|smithing_table|stonecutter|grindstone|lectern|bell)$/;

/**
 * Places a carried furnace, smoker or table beside the bot (placeNearby's spots: within 3, on solid ground,
 * air over it, not the bot's own column), but never where it fills a passage one block wide: a cell with solid
 * blocks on two opposite sides at the feet or the head (a tunnel's floor: the body's own furnace would wall the
 * way it came or goes; nav.ts does not dig a furnace or a table), and only where the ground's face is in reach
 * and sight from where the bot stands (no walk for it).
 */
async function placeStation(ctx: ActionContext, itemName: string): Promise<Vec3> {
  const { bot } = ctx;
  // 7i: never from the water (wayOut.ts).
  const wet = stationRefusal((p) => bot.blockAt(p), bot.entity.position, itemName);
  if (wet) throw new ActionError("cannot_place", wet);
  const feet = bot.entity.position.floored();
  const eyes = bot.entity.position.offset(0, 1.62, 0);
  const solid = (c: Vec3): boolean => bot.blockAt(c)?.boundingBox === "block";
  const candidates: Vec3[] = [];
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (dx === 0 && dz === 0) continue;
        const cell = feet.offset(dx, dy, dz);
        const here = bot.blockAt(cell);
        const below = bot.blockAt(cell.offset(0, -1, 0));
        const above = bot.blockAt(cell.offset(0, 1, 0));
        // 14w (placeRoom.ts): thin cover (a snow layer, short grass) is room too, as the game's click replaces it.
        if (!here || !below || !above || !freeForPlacing(here) || below.boundingBox !== "block" || OPENS.test(below.name) || !freeForPlacing(above)) continue;
        const corridor = [0, 1].some((up) => {
          const c = cell.offset(0, up, 0);
          return (solid(c.offset(1, 0, 0)) && solid(c.offset(-1, 0, 0))) || (solid(c.offset(0, 0, 1)) && solid(c.offset(0, 0, -1)));
        });
        if (corridor) continue;
        // The ground's top face in reach and in sight from where the bot stands: no walk for it (place() walks to
        // a stand otherwise: in the server test it went out of the tunnel and round to the far side of its wall).
        const top = cell.offset(0.5, 0.02, 0.5);
        const d = eyes.distanceTo(top);
        if (d > 4.5) continue;
        const hit = bot.world.raycast(eyes, top.minus(eyes).normalize(), d + 0.1) as { position?: Vec3 } | null;
        if (hit?.position && !hit.position.equals(cell.offset(0, -1, 0))) continue;
        candidates.push(cell);
      }
    }
  }
  candidates.sort((a, b) => a.distanceTo(feet) - b.distanceTo(feet));
  let last = "";
  for (const cell of candidates.slice(0, 6)) {
    try {
      const r = await place(quiet(ctx), itemName, cell);
      return new Vec3(r.placed.position.x, r.placed.position.y, r.placed.position.z);
    } catch (error) {
      if (!(error instanceof ActionError) || error.code !== "cannot_place") throw error;
      last = error.message;
    }
  }
  // 6l: no open spot (a hole for the night, a tunnel one block wide): into the wall beside the feet, a niche.
  const niche = nicheFor(bot, hasPickaxe(inventoryOf(bot)));
  if (niche) {
    try {
      if (niche.dig) await mine(quiet(ctx), niche.cell, { allowNoDrop: true });
      const r = await place(quiet(ctx), itemName, niche.cell);
      return new Vec3(r.placed.position.x, r.placed.position.y, r.placed.position.z);
    } catch (error) {
      if (ctx.signal.aborted || !(error instanceof ActionError)) throw error;
      last = error.message;
    }
  }
  // 14w, the owner's word: never "no place for a crafting table": none free and no niche, the room made (placeRoom.ts).
  if (bedRoomKnobs.dig && itemName === "crafting_table") {
    try {
      const room = await clearRoomFor(quiet(ctx), itemName, false);
      const r = await place(quiet(ctx), itemName, room.cells[0]);
      return new Vec3(r.placed.position.x, r.placed.position.y, r.placed.position.z);
    } catch (error) {
      if (ctx.signal.aborted || !(error instanceof ActionError)) throw error;
      last = error.message;
    }
  }
  throw new ActionError("cannot_place", `no spot beside the bot for the ${itemName} that leaves the way open${last ? ` (${last})` : ""}`);
}

/** 6l: blocks never dug for a niche (what holds something, what a player keeps, what will not break). */
const NO_NICHE = /^(bedrock|barrier|obsidian|crying_obsidian|reinforced_deepslate|end_portal_frame|spawner|trial_spawner|vault|budding_amethyst|nether_portal|end_portal)$|chest|shulker_box/;
/** Blocks that fall when what is under them goes: over a niche they would fill it. */
const FALLS = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|[a-z_]+_concrete_powder|anvil|chipped_anvil|damaged_anvil|pointed_dripstone)$/;
const LIQUIDS = new Set(["water", "lava", "bubble_column"]);
/** The cells round one, through its four sides, as [dx, dz]. */
const SIDES: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export interface NicheLook {
  /** The block at a cell: its name, whether it is a full block, its hardness (null: none breaks it). */
  at(x: number, y: number, z: number): { name: string; full: boolean; hardness: number | null } | null;
}

/** carry1: an ore is never a niche dug by hand (its drop would be lost). */
const ORE = /_ore$/;

/**
 * carry1 (placeRoom.ts tableHoleByHand, the owner's word of 2026-12-16): the niche beside the feet for a crafting table, dug by
 * hand with no pickaxe carried; the last way of crafting.ts setDownStation and of blocks.ts placeNearby. nicheCell's `hand` on
 * the bot's world, never the block a pickaxe is being made for now (pickaxePlan.ts pickaxeMadeFor: the dig that asked for it
 * would find it gone). Null where the rule does not allow it or no cell will do.
 */
export function tableHoleCell(bot: Bot, item: string): Vec3 | null {
  if (!tableHoleByHand(item, carriesPickaxe(bot))) return null;
  const target = pickaxeMadeFor(bot);
  const found = nicheCell(
    {
      at: (x, y, z) => {
        const b = bot.blockAt(new Vec3(x, y, z));
        if (!b) return null;
        const hardness = target && x === target.x && y === target.y && z === target.z ? null : ((b as unknown as { hardness?: number | null }).hardness ?? null);
        return { name: b.name, full: b.boundingBox === "block", hardness };
      }
    },
    bot.entity.position.floored(),
    false,
    true
  );
  return found ? new Vec3(found.cell.x, found.cell.y, found.cell.z) : null;
}

/**
 * 6l: a cell in the wall beside the feet (or the head) for the station, where no open spot will do: an empty
 * niche dug before, or a wall block to dig (soft by hand, stone with a pickaxe; nothing a player keeps). Every
 * other side of the cell is a full block and no liquid touches it, and nothing over it falls in: dug and the
 * station put in its place, the hole stays as sealed as it was. The feet's level first. Pure: the blocks are given.
 * carry1 (placeRoom.ts tableHoleByHand, the owner's word): `hand` gives instead only the cells of a block that wants a
 * pickaxe, with none carried (up to hardness 3), to dig by hand; never an ore.
 */
export function nicheCell(look: NicheLook, feet: { x: number; y: number; z: number }, pickaxe: boolean, hand = false): { cell: { x: number; y: number; z: number }; dig: boolean } | null {
  const found: Array<{ cell: { x: number; y: number; z: number }; dig: boolean; rank: number }> = [];
  for (const dy of [0, 1]) {
    for (const [dx, dz] of SIDES) {
      const cell = { x: feet.x + dx, y: feet.y + dy, z: feet.z + dz };
      const b = look.at(cell.x, cell.y, cell.z);
      if (!b) continue;
      // The four other sides round it and the one beyond: full blocks, no liquid.
      const others: Array<[number, number, number]> = [
        [dx, 0, dz],
        [dz, 0, dx],
        [-dz, 0, -dx],
        [0, 1, 0],
        [0, -1, 0]
      ];
      const closed = others.every(([ox, oy, oz]) => {
        const o = look.at(cell.x + ox, cell.y + oy, cell.z + oz);
        return !!o && o.full && !LIQUIDS.has(o.name);
      });
      if (!closed) continue;
      if (FALLS.test(look.at(cell.x, cell.y + 1, cell.z)?.name ?? "")) continue;
      if (AIR.has(b.name)) {
        if (!hand) found.push({ cell, dig: false, rank: dy });
        continue;
      }
      if (!b.full || LIQUIDS.has(b.name) || NO_NICHE.test(b.name) || OPENS.test(b.name) || FALLS.test(b.name)) continue;
      if (b.hardness === null || b.hardness > 3) continue;
      const byHand = b.hardness > 0.8 && !pickaxe;
      if (byHand !== hand || (byHand && ORE.test(b.name))) continue;
      found.push({ cell, dig: true, rank: 2 + dy });
    }
  }
  found.sort((a, b) => a.rank - b.rank);
  return found[0] ? { cell: found[0].cell, dig: found[0].dig } : null;
}

function nicheFor(bot: Bot, pickaxe: boolean): { cell: Vec3; dig: boolean } | null {
  const feet = bot.entity.position.floored();
  const found = nicheCell(
    {
      at: (x, y, z) => {
        const b = bot.blockAt(new Vec3(x, y, z));
        return b ? { name: b.name, full: b.boundingBox === "block", hardness: (b as unknown as { hardness?: number | null }).hardness ?? null } : null;
      }
    },
    feet,
    pickaxe
  );
  return found ? { cell: new Vec3(found.cell.x, found.cell.y, found.cell.z), dig: found.dig } : null;
}

/** Gets a station by the plan; its block. */
async function getStation(ctx: ActionContext, plan: StationPlan, near: Block[]): Promise<{ block: Block; ours: boolean; made?: string }> {
  const { bot } = ctx;
  if (plan.how === "none") throw new ActionError("failed", plan.why);
  if (plan.how === "near") return { block: near[0], ours: false };
  if (plan.how === "place") {
    const block = bot.blockAt(await placeStation(ctx, plan.kind));
    if (!block || block.name !== plan.kind) throw new ActionError("failed", `the ${plan.kind} placed is not there`);
    return { block, ours: true };
  }
  // Made: a furnace of 8 stone (6l: and a smoker of it with 4 logs round it) at a table, the table taken back when
  // it was not standing there.
  const keep: Record<string, number> = plan.how === "smoker" ? { [plan.logs]: 4 } : {};
  let made = "";
  let kind: StationKind = "furnace";
  let tableAt: Vec3 | null = null;
  let tableLeft = "";
  if (plan.table === "made") {
    const inv = inventoryOf(bot);
    const planks = Object.entries(inv).find(([n, c]) => /_planks$/.test(n) && c >= 4 && reserveHolds(inv, { ...keep, [n]: 4 }));
    if (!planks) {
      const log = Object.entries(inv).find(([n, c]) => /_(log|stem)$/.test(n) && !n.startsWith("stripped_") && c - (keep[n] ?? 0) >= 1 && reserveHolds(inv, { ...keep, [n]: (keep[n] ?? 0) + 1 }));
      if (!log) throw new ActionError("failed", "no wood beyond the reserve for a crafting table");
      await craft(ctx, `${woodKind(log[0])}_planks`, 4);
    }
    await craft(ctx, "crafting_table", 1);
    made = "a crafting table, ";
  }
  if (plan.table !== "near") {
    tableAt = await placeStation(ctx, "crafting_table");
  }
  try {
    await craft(ctx, "furnace", 1);
    made += "a furnace";
    if (plan.how === "smoker") {
      // The recipe craft takes (the first that fits what is carried) must leave the reserve whole; else the furnace.
      const logs = smokerRecipeLogs(bot);
      if (logs && reserveHolds(inventoryOf(bot), { [logs]: 4 })) {
        await craft(ctx, "smoker", 1);
        made += ` and of it a smoker (4 ${logs})`;
        kind = "smoker";
      }
    }
  } finally {
    if (tableAt) {
      // Back into the inventory for the next time: a table drops itself to any tool or none (6l: its drop made sure of).
      const back = await digBack(ctx, tableAt, "crafting_table").catch((error: unknown) => {
        if (ctx.signal.aborted) throw error;
        return null;
      });
      if (back && !back.ok) tableLeft = ` (${back.words})`;
    }
  }
  const block = bot.blockAt(await placeStation(ctx, kind));
  if (!block || block.name !== kind) throw new ActionError("failed", `the ${kind} placed is not there`);
  return { block, ours: true, made: `${made}${tableLeft}` };
}

/** 6l: the logs the smoker's recipe would take now (the first that fits what is carried), or null when none fits. */
function smokerRecipeLogs(bot: Bot): string | null {
  const smoker = bot.registry.itemsByName.smoker;
  const furnace = bot.registry.itemsByName.furnace;
  if (!smoker || !furnace) return null;
  const recipe = bot.recipesFor(smoker.id, null, 1, true)[0] as unknown as { delta?: Array<{ id: number; count: number }> } | undefined;
  const used = recipe?.delta?.find((d) => d.count < 0 && d.id !== furnace.id);
  return used ? (bot.registry.items[used.id]?.name ?? null) : null;
}

type FurnaceWindow = Awaited<ReturnType<Bot["openFurnace"]>>;

/**
 * Opens the station within reach (walking there), runs `work` on its window, and closes it as crafting.ts's
 * smelt does. `burnLeft` is the items the fuel burning now still cooks, from the window's lit time (property
 * 0), with the part of the current item already cooked (property 2), watched from before the window opens
 * (crafting.ts: mineflayer misses the first properties).
 */
async function withStation<T>(ctx: ActionContext, at: Vec3, work: (furnace: FurnaceWindow, burnLeft: () => number) => Promise<T>): Promise<T> {
  const { bot } = ctx;
  await goWithinReach(ctx, at, "reach the furnace");
  const block = bot.blockAt(at);
  if (!block || (block.name !== "furnace" && block.name !== "smoker")) throw new ActionError("not_found", `no furnace at (${at.x}, ${at.y}, ${at.z}) any more`);
  const perItemTicks = block.name === "smoker" ? 100 : 200;
  return ctx.hand.run(async () => {
    const lit = new Map<number, number>();
    const progress = new Map<number, number>();
    const onProperty = (packet: { windowId: number; property: number; value: number }): void => {
      if (packet.property === 0) lit.set(packet.windowId, packet.value);
      if (packet.property === 2) progress.set(packet.windowId, packet.value);
    };
    bot._client.on("craft_progress_bar", onProperty);
    let furnace: FurnaceWindow;
    const opening = bot.openFurnace(block);
    // 9t2 (docs/phases/9t2.md, windows.ts): the window come after the open was given up on (a cut) closed at once, as 8g's chest.
    const giveUp = lateWindowKnobs.furnace ? closeWhenGivenUp(opening) : () => undefined;
    try {
      furnace = await guarded(ctx, opening, { timeoutMs: 8000, what: "opening the furnace", cancel: giveUp });
    } catch (error) {
      giveUp();
      bot._client.removeListener("craft_progress_bar", onProperty);
      throw error;
    }
    const id = furnace.id;
    try {
      await bot.waitForTicks(2).catch(() => undefined);
      // The burn left in items, and the current item's cooking already done (paid for by fuel burnt before).
      return await work(furnace, () => (lit.get(id) ?? 0) / perItemTicks + Math.min(1, (progress.get(id) ?? 0) / perItemTicks));
    } finally {
      // Window clicks are not acknowledged at once (crafting.ts): a few ticks before closing.
      await bot.waitForTicks(4).catch(() => undefined);
      furnace.close();
      bot._client.removeListener("craft_progress_bar", onProperty);
      await bot.waitForTicks(2).catch(() => undefined);
    }
  });
}

/**
 * Puts raw food and fuel in an open window: the most carried kind the input takes, and fuel for it and for
 * what is in it already (also with no raw food to add: a load whose fuel ran short gets more). The numbers
 * for the load; null when nothing was put in.
 */
async function fillStation(ctx: ActionContext, furnace: FurnaceWindow, input: string | null, burnLeft = 0, food = false, max = 64): Promise<{ input: string; put: number; fuelItems: number; fuel: string; fuelPut: number } | null> {
  const { bot } = ctx;
  const inv = inventoryOf(bot);
  // 7p: food only into a smoker (and beside the model's smelt): no ore.
  const raw = rawCarried(inv, { ores: !food }).filter((r) => input === null || r.name === input)[0] ?? null;
  const inside = furnace.inputItem();
  if (!raw && !inside) return null;
  const room = 64 - (inside?.count ?? 0);
  // Fuel already in its slot counts; a different kind there takes no more.
  const fuelIn = furnace.fuelItem();
  // And what the unit burning now still cooks (a coal lit for one beef cooks 7 more).
  const fuelInItems = (fuelIn ? (fuelIn.count ?? 0) * cookFuelValue(fuelIn.name) : 0) + burnLeft;
  // 10g: a load waited for takes at most `max` (holdCap), what is in it already counted.
  const wanted = raw ? Math.max(0, Math.min(raw.count, room, max - (inside?.count ?? 0))) : 0;
  const needFuel = Math.max(0, Math.ceil(wanted + (inside?.count ?? 0) - fuelInItems - 1e-6));
  let fuelItems = fuelInItems;
  let fuelName = fuelIn?.name ?? "";
  let fuelPut = 0;
  if (needFuel > 0) {
    // The window is open: no planks made now (the 2x2 grid is the inventory's), only fuel carried as it is.
    let choice = cookFuel(inv, needFuel, { logs: false });
    if (choice && fuelIn && choice.name !== fuelIn.name) choice = null;
    if (choice) {
      const type = bot.registry.itemsByName[choice.name].id;
      await furnace.putFuel(type, null, choice.count);
      fuelItems += choice.items;
      fuelName = choice.name;
      fuelPut = choice.count;
    }
  }
  const put = raw ? Math.min(wanted, Math.max(0, Math.floor(fuelItems + 1e-6) - (inside?.count ?? 0))) : 0;
  if (put > 0 && raw) await furnace.putInput(bot.registry.itemsByName[raw.name].id, null, put);
  // want1 (smeltWindow.ts): the body's raw iron into a furnace, for a program's mc.stripMine after the model's view.
  if (put > 0 && raw?.name === "raw_iron") noteBodySmelt(bot, put);
  if (put <= 0 && fuelPut === 0) return null;
  return { input: put > 0 && raw ? raw.name : (inside?.name ?? ""), put, fuelItems: Math.floor(fuelItems + 1e-6), fuel: fuelName, fuelPut };
}

/** Planks made from a log beyond the reserve, before the window opens, when that is the fuel. */
async function planksForFuel(ctx: ActionContext, wanted: number): Promise<string> {
  const inv = inventoryOf(ctx.bot);
  const direct = cookFuel(inv, wanted, { logs: false });
  if (direct && direct.items >= wanted) return "";
  const choice = cookFuel(inv, wanted);
  if (!choice?.planksFrom || choice.items <= (direct?.items ?? 0)) return "";
  await craft(ctx, choice.planksFrom.planks, choice.planksFrom.logs * 4);
  return `${choice.planksFrom.logs * 4} ${choice.planksFrom.planks} made for fuel, `;
}

function posOf(v: Vec3): Vec3Like {
  return { x: v.x, y: v.y, z: v.z };
}

/** Takes the cooked food out; with `all`, the raw left and the fuel too. What was taken, by name. */
async function emptyStation(furnace: FurnaceWindow, all: boolean): Promise<Record<string, number>> {
  const got: Record<string, number> = {};
  const add = (item: { name: string; count: number } | null): void => {
    if (item) got[item.name] = (got[item.name] ?? 0) + item.count;
  };
  const out = furnace.outputItem();
  if (out) {
    add({ name: out.name, count: out.count });
    await furnace.takeOutput();
  }
  if (all) {
    const input = furnace.inputItem();
    if (input) {
      add({ name: input.name, count: input.count });
      await furnace.takeInput();
    }
    const fuel = furnace.fuelItem();
    if (fuel) {
      add({ name: fuel.name, count: fuel.count });
      await furnace.takeFuel();
    }
  }
  return got;
}

function said(got: Record<string, number>): string {
  const parts = Object.entries(got).map(([n, c]) => `${c} ${n}`);
  return parts.length ? parts.join(", ") : "nothing";
}

/** Digs the body's own station back (a pickaxe needed for its drop); "dug back" only once it is in the inventory (6l). */
async function packStation(ctx: ActionContext, at: Vec3, kind: StationKind): Promise<string> {
  if (!hasPickaxe(inventoryOf(ctx.bot))) return `; the ${kind} left standing (no pickaxe to take it back)`;
  try {
    const back = await digBack(ctx, at, kind);
    return back.ok ? `; the ${kind} dug back` : `; the ${kind} dug, ${back.words}`;
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    return `; the ${kind} left standing (${error instanceof Error ? error.message : String(error)})`;
  }
}

/** 6l: the body's drops are looked for this long after a dig (the drop's entity may come late, its pickup later). */
export const DROP_BACK_MS = 10_000;
/** 6l: a drop left lying is looked for again between programs this long (an item lies five minutes). */
const DROP_LIES_MS = 4 * 60_000;
/** 6l: and taken up when this near (and safe). */
export const DROP_FETCH_RANGE = 12;

/** The item entities lying round `at` (within `range`): their id, what they are (null while the metadata has not come), where. */
function dropsNear(bot: Bot, at: Vec3Like, range: number): Array<{ id: number; item: string | null; position: Vec3 }> {
  const centre = new Vec3(at.x + 0.5, at.y + 0.5, at.z + 0.5);
  const out: Array<{ id: number; item: string | null; position: Vec3 }> = [];
  for (const e of Object.values(bot.entities)) {
    if (e.name !== "item" || !e.position || e.position.distanceTo(centre) > range) continue;
    const item = (e as unknown as { getDroppedItem?: () => { name: string } | null }).getDroppedItem?.()?.name ?? null;
    out.push({ id: e.id, item, position: e.position.clone() });
  }
  return out;
}

/**
 * 6l: digs a block of the body's own (its station, its table) and makes sure its drop is in the inventory before it
 * says so. mine() picks drops up itself, but under server lag it misses them: its look for new drops comes 0.6 s
 * after the dig (a drop whose entity comes later is not seen, and none is counted missed), and it waits 1.5 s on
 * the drop for the pickup (the drop's own half second of pickup delay takes longer at a low tick rate). The
 * coordinator's cook.itest runs on ef86661: the words said "the furnace dug back" and 30 s later no furnace was
 * carried. So: the inventory looked at; if the item is not there, its drop waited for (it may come late), walked to
 * when it is not in pickup reach, and waited on, all within DROP_BACK_MS; if it still lies there, it is named with
 * where it lies and noted for a later tick (pickUpDropped). The trace's note says what was seen, for the cause.
 * 20d4 (stationBack.ts, the owner's 142): every take-back's dig spares obsidian and a portal's frame (stationBackSpare), walks
 * round on foot when it meets one (digSparing), and else leaves the station (thrown: the caller's "left it standing").
 */
export async function digBack(ctx: ActionContext, at: Vec3, item: string, spare?: readonly string[]): Promise<{ ok: boolean; words: string }> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const had = inventoryOf(bot)[item] ?? 0;
  const known = new Set(dropsNear(bot, at, 8).map((d) => d.id));
  const t0 = Date.now();
  // 20d3 (`spare`, blocks.ts MineOptions.spare): the table fetch's dig breaks no obsidian or portal frame in the way.
  // 20d4 (stationBack.ts, stationBackKnobs.spare): nor any other take-back's; met in the way, walked round on foot first.
  const r = await digSparing(ctx, at, item, stationBackSpare(spare));
  const carried = (): boolean => (inventoryOf(bot)[item] ?? 0) > had;
  const diag: Record<string, unknown> = { dug: item, at: posOf(at), missedDrops: r.missedDrops ?? 0, mineMs: Date.now() - t0 };
  if (carried()) {
    note(bot, { ...diag, back: true, afterMs: Date.now() - t0 });
    return { ok: true, words: "" };
  }
  const ours = (): { id: number; item: string | null; position: Vec3 } | undefined =>
    dropsNear(bot, at, 6).filter((d) => !known.has(d.id) && (d.item === item || d.item === null)).sort((a, b) => (a.item === item ? 0 : 1) - (b.item === item ? 0 : 1))[0];
  const deadline = t0 + DROP_BACK_MS;
  // The drop's entity may come late: waited for (or the item carried meanwhile).
  const seen = await waitFor(ctx, () => (carried() ? ("carried" as const) : ours()), Math.max(0, Math.min(3000, deadline - Date.now())), 100);
  let drop = seen && seen !== "carried" ? seen : undefined;
  diag.seenAfterMs = seen ? Date.now() - t0 : null;
  diag.seenAt = drop ? posOf(drop.position) : null;
  while (drop && !carried() && Date.now() < deadline) {
    if (!inPickupReach(bot.entity.position, drop.position)) {
      const p = drop.position.floored();
      diag.walked = true;
      // old2 (dropWalk.ts): into the drop's cell where the walk of range 1 would end where the bot stands.
      const range = dropWalkRange(bot.entity.position, drop.position);
      if (range === 0) diag.into = true;
      await runGoal(ctx, new goals.GoalNear(p.x, p.y, p.z, range), Math.max(1000, deadline - Date.now()), "pick up the station's drop").catch((error: unknown) => {
        if (ctx.signal.aborted) throw error;
      });
    }
    const id = drop.id;
    await waitFor(ctx, () => carried() || !bot.entities[id], Math.max(0, Math.min(3000, deadline - Date.now())), 50);
    if (carried()) break;
    // Gone and not carried (picked up by another, or the inventory's update still to come), or still there.
    await waitFor(ctx, carried, 500, 50);
    drop = carried() ? undefined : ours();
  }
  if (carried()) {
    note(bot, { ...diag, back: true, afterMs: Date.now() - t0 });
    return { ok: true, words: "" };
  }
  const lies = drop ? drop.position : null;
  note(bot, { ...diag, back: false, lies: lies ? posOf(lies) : null, afterMs: Date.now() - t0 });
  if (lies) {
    book.dropped = [{ item, at: posOf(lies.floored()), until: Date.now() + DROP_LIES_MS, tries: 0 }, ...book.dropped.filter((d) => d.item !== item)].slice(0, 3);
    return { ok: false, words: `but its drop lies at (${Math.floor(lies.x)}, ${Math.floor(lies.y)}, ${Math.floor(lies.z)}), not picked up yet: the body takes it up when near` };
  }
  return { ok: false, words: "but its drop was not seen and it is not in the inventory" };
}

/**
 * 20d4 (stationBack.ts): a take-back's dig (mine, its drop not left: allowNoDrop false) sparing `spare` in the way and on its walk
 * to reach (blocks.ts MineOptions.spare). Refused at one of them (clearLineTo's cannot_dig), with the knob on: on foot round to
 * where the block is in reach and in sight (crafting.ts walkRoundTo: nothing dug or built), and dug from there; no such stand:
 * refused (cannot_dig, stationRoundWords), the station left standing by the caller. Any other failure, or cut: thrown as before.
 */
async function digSparing(ctx: ActionContext, at: Vec3, item: string, spare: readonly string[] | undefined): Promise<MineResult> {
  const dig = (): Promise<MineResult> => mine(quiet(ctx), at, { allowNoDrop: false, ...(spare ? { spare } : {}) });
  try {
    return await dig();
  } catch (error) {
    const met = stationBackKnobs.spare && !ctx.signal.aborted ? sparedMet(error, spare) : null;
    if (!met) throw error;
    const stuck = await walkRoundTo(ctx, at, `walk round to the ${item}`);
    if (stuck !== null) {
      note(ctx.bot, { roundBack: item, at: posOf(at), past: met.name, stuck });
      throw new ActionError("cannot_dig", stationRoundWords(item, posOf(at), met, stuck), { inTheWay: met, block: item });
    }
    note(ctx.bot, { roundBack: item, at: posOf(at), past: met.name, walked: true });
    return await dig();
  }
}

/** 6l: a drop of the body's own left lying, near (DROP_FETCH_RANGE) and still there: what to take up, or null. */
function droppedNear(bot: Bot, now: number): { item: string; entity: { id: number; position: Vec3 } } | null {
  const book = bookOf(bot);
  // Two tries at most for each (a drop that fell where no walk gets is not walked at for minutes).
  book.dropped = book.dropped.filter((d) => now < d.until && d.tries < 2);
  for (const d of book.dropped) {
    const e = dropsNear(bot, d.at, 3).find((x) => x.item === d.item || x.item === null);
    if (!e) continue;
    if (e.position.distanceTo(bot.entity.position) <= DROP_FETCH_RANGE) return { item: d.item, entity: { id: e.id, position: e.position } };
  }
  return null;
}

/** 6l: takes up a drop of the body's own left lying (walks onto it, waits for the pickup), bounded in time. */
async function pickUpDropped(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const found = droppedNear(bot, Date.now());
  if (!found) return "no drop of the body's own near";
  const had = inventoryOf(bot)[found.item] ?? 0;
  const p = found.entity.position.floored();
  for (const d of book.dropped) if (d.item === found.item) d.tries += 1;
  // old2 (dropWalk.ts): into the drop's cell where the walk of range 1 would end where the bot stands.
  if (!inPickupReach(bot.entity.position, found.entity.position)) await runGoal(ctx, new goals.GoalNear(p.x, p.y, p.z, dropWalkRange(bot.entity.position, found.entity.position)), 8000, `pick up the ${found.item} the body dug back`);
  await waitFor(ctx, () => (inventoryOf(bot)[found.item] ?? 0) > had, 4000, 50);
  const ok = (inventoryOf(bot)[found.item] ?? 0) > had;
  if (ok) book.dropped = book.dropped.filter((d) => d.item !== found.item);
  note(bot, { pickedUp: found.item, ok, at: posOf(p) });
  return ok ? `picked up the ${found.item} the body had dug back` : `the ${found.item}'s drop at (${p.x}, ${p.y}, ${p.z}) not picked up`;
}

/**
 * The cooking reaction (Reflexes.tick): "start" gets a station and loads it; "fetch" takes out what is
 * cooked, tops up with raw food carried, waits for the rest when it is HOLD_MS or less off, and packs up
 * an empty station of its own; "pack" (a walk cut) takes everything out and packs up. Run under the
 * safety rule (whileSafe in the caller). What it did, in words.
 */
export interface CookOptions {
  /** 6l: the time the cooking must be done by (a wait's end): no hold for the rest beyond it. */
  until?: number;
  /** 6l: a furnace not to cook in (the one the model's mc.smelt uses). */
  exclude?: Vec3Like | null;
  /** 6l: where the cooking runs, for the trace: between programs, in a wait, beside a smelt, before leaving. */
  where?: "between" | "wait" | "smelt" | "leaving";
}

export async function cookNow(ctx: ActionContext, call: CookCall, opts: CookOptions = {}): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const t0 = Date.now();
  const parts: string[] = [];
  const where = opts.where ?? "between";
  // 26e2: this call's start under way (book.starting), let go at its end.
  let starting: Book["starting"] = null;
  try {
    if (call.what === "pickup") return await pickUpDropped(ctx);
    if (call.what === "coal") return await coalNow(ctx, Infinity);
    // 7x: back to a load left behind: all of it taken out (the rest waited for when it is due within the hold), the fuel, the body's own furnace dug back.
    if (call.what === "back") {
      const load = call.at ? loadAt(bot, call.at) : null;
      if (!load) return "the load is no longer remembered";
      const text = await fetchLoad(ctx, true, opts.until, { load, hold: true, wayMax: BACK_WAY });
      note(bot, { fetchedBack: load.input, at: load.at, by: load.by ?? "body", cut: call.cut });
      return `back to the ${load.kind} at (${load.at.x}, ${load.at.y}, ${load.at.z}): ${text}`;
    }
    if (call.what === "start" && !book.load) {
      const inv = inventoryOf(bot);
      // 7p: beside the model's own smelt food only (its raw iron is the smelt's).
      const raw = rawCarried(inv, { ores: where !== "smelt" });
      const hosted = where === "wait" || where === "smelt";
      // 7p: an ore first (the iron budget's raw iron): furnaces only.
      const ore = !!raw[0] && ORE_TO_INGOT[raw[0].name] !== undefined;
      const near = stationsFor(bot, hosted, opts.exclude).filter((b) => !ore || b.name === "furnace");
      const rawCount = raw.reduce((n, r) => n + r.count, 0);
      const plan = stationPlan(inv, { smoker: near.some((b) => b.name === "smoker"), furnace: near.some((b) => b.name === "furnace"), table: tableNear(bot, hosted) }, rawCount, ore);
      if (plan.how === "none") {
        book.blocked = plan.why;
        book.quietUntil = Date.now() + NOTHING_AGAIN_MS;
        return `not cooked: ${plan.why}`;
      }
      // 26e2: from here to its load the FOOD OUT reading counts what was carried now (a load of an ore first: not).
      if (!ore) book.starting = starting = { inventory: { ...inv }, dimension: normalizeDimension(bot.game?.dimension) };
      const wanted = Math.min(64, raw[0]?.count ?? 0);
      // The station first (a table of planks beyond the reserve takes its 4), then planks for the fuel of what is
      // left beyond it (the first c1 run: the planks made for fuel went into the table, and nothing would burn).
      const station = await getStation(ctx, plan, near);
      parts.push(await planksForFuel(ctx, wanted));
      const kind = station.block.name as StationKind;
      if (station.made) parts.push(`made ${station.made}, `);
      const at = station.block.position.clone();
      let busy: string | null = null;
      const filled = await withStation(ctx, at, async (furnace, burnLeft) => {
        const occupied = furnace.inputItem();
        if (occupied && RAW_TO_COOKED[occupied.name] === undefined) {
          busy = occupied.name;
          return { f: null, got: {}, before: 0, inside: null };
        }
        const got = await emptyStation(furnace, false);
        // 10g: between programs no more than the body waits for (holdCap).
        const f = await fillStation(ctx, furnace, occupied?.name ?? null, burnLeft(), kind === "smoker" || where === "smelt", where === "between" ? holdCap(kind) : 64);
        const fuel = furnace.fuelItem();
        return { f, got, before: occupied?.count ?? 0, inside: occupied ? { name: occupied.name, count: occupied.count, fuelItems: Math.max(occupied.count, Math.floor((fuel ? fuel.count * cookFuelValue(fuel.name) : 0) + burnLeft() + 1e-6)) } : null };
      });
      if (busy) {
        // The model's own smelt (iron, gold) in it: passed over for a while.
        book.skip.set(`${at.x},${at.y},${at.z}`, Date.now() + SKIP_MS);
        book.looked = null;
        return `${parts.join("")}the ${kind} at (${at.x}, ${at.y}, ${at.z}) is busy with ${busy as string}: left alone`;
      }
      if (Object.keys(filled.got).length) parts.push(`took out ${said(filled.got)} it held, `);
      if (!filled.f && filled.inside) {
        // Raw food of another kind cooking in it already (a load left earlier): under way as it is.
        book.load = { at: posOf(at), dimension: normalizeDimension(bot.game?.dimension), kind, ours: station.ours, input: filled.inside.name, count: filled.inside.count, taken: 0, since: Date.now(), inAtSince: filled.inside.count, fuelItems: filled.inside.fuelItems };
        book.starting = starting = null; // 26e2: its load counts from here
        return `${parts.join("")}${filled.inside.count} ${filled.inside.name} cooking in the ${kind} at (${at.x}, ${at.y}, ${at.z}) already: left to cook`;
      }
      if (!filled.f) {
        book.quietUntil = Date.now() + NOTHING_AGAIN_MS;
        book.blocked = "no fuel that may burn";
        const pack = station.ours ? await packStation(ctx, at, kind) : "";
        return `${parts.join("")}not cooked: no fuel for it${pack}`;
      }
      book.blocked = null;
      book.load = { at: posOf(at), dimension: normalizeDimension(bot.game?.dimension), kind, ours: station.ours, input: filled.f.input, count: filled.f.put + filled.before, taken: 0, since: Date.now(), inAtSince: filled.f.put + filled.before, fuelItems: filled.f.fuelItems };
      book.starting = starting = null; // 26e2: its load counts from here
      note(bot, { start: filled.f.input, count: filled.f.put, kind, ours: station.ours, how: plan.how, fuel: filled.f.fuel, fuelItems: filled.f.fuelItems, at: book.load.at, where });
      parts.push(`put ${filled.f.put} ${filled.f.input} in ${station.ours ? (plan.how === "craft" || plan.how === "smoker" ? "it" : `the carried ${kind}, placed`) : `the ${kind}`} at (${at.x}, ${at.y}, ${at.z})${filled.f.fuelPut ? ` with ${filled.f.fuelPut} ${filled.f.fuel}` : ""}: done in about ${Math.ceil((book.load.inAtSince * COOK_MS[kind]) / 1000)} s`);
      // 10g, the owner's word: between programs the whole load is waited for at the station, then everything taken out and
      // the furnace packed (cookWhileSafe stops it for a danger only: the load then left is fetched back, 7x).
      if (where === "between") {
        // The program waiting for the reflexes held to the end of it all (cookHoldLeftMs): the wait, the taking out, the dig.
        book.holdUntil = Date.now() + COOK_PACK_SLACK_MS;
        try {
          parts.push(`; ${await holdWholeLoad(ctx, book.load)}`);
        } finally {
          book.holdUntil = 0;
        }
        return parts.join("");
      }
      // A short load is waited out here (the next program held at most HOLD_MS past its wait; a wait's not past its end).
      const short = cookLeftMs(book.load, Date.now());
      if (short <= HOLD_MS && (opts.until === undefined || Date.now() + short + 1500 <= opts.until)) parts.push(`; ${await fetchLoad(ctx, false, opts.until)}`);
      return parts.join("");
    }
    if (!book.load) return "no load under way";
    const text = await fetchLoad(ctx, call.what === "pack", opts.until);
    // Packed up on a walk's way out (the reflexes' cut): the bot is going somewhere; no new load at once.
    if (call.what === "pack" && call.cut) book.quietUntil = Date.now() + AFTER_PACK_MS;
    return text;
  } catch (error) {
    // What failed (no spot for the furnace, a craft refused, the way): not tried again for a minute.
    if (!ctx.signal.aborted) book.quietUntil = Date.now() + NOTHING_AGAIN_MS;
    throw error;
  } finally {
    if (starting && book.starting === starting) book.starting = null;
    book.quietUntil = Math.max(book.quietUntil, Date.now() + AGAIN_MS);
    book.programWaitingSince = null;
    note(bot, { what: call.what, cut: call.cut, where, seconds: Math.round((Date.now() - t0) / 100) / 10 });
  }
}

/**
 * 10g: the ms the body still holds the bot at its station for a whole load (cookNow's start between programs: the wait,
 * the taking out, the dig back), 0 when it does not: the program waiting for the reflexes is held for it (Body.settled),
 * past the settle's limit.
 */
export function cookHoldLeftMs(bot: Bot, now = Date.now()): number {
  const until = books.get(bot)?.holdUntil ?? 0;
  return until > now ? until - now : 0;
}

/** 10g: the items of one kind a load the body waits for takes at most (COOK_HOLD_MAX_MS of cooking). Pure. */
export function holdCap(kind: StationKind): number {
  return Math.max(1, Math.floor(COOK_HOLD_MAX_MS / COOK_MS[kind]));
}

/** 7x: the load the body knows of at a station (under way or left), or null. */
function loadAt(bot: Bot, at: Vec3Like): CookLoad | null {
  const book = bookOf(bot);
  return [book.load, ...book.left].find((l): l is CookLoad => !!l && l.at.x === at.x && l.at.y === at.y && l.at.z === at.z) ?? null;
}

/**
 * 10g, the owner's word: the load the body started between programs waited for to its end at the station, then everything
 * taken out and the body's furnace dug back. The wait is the load's clock, out of the window (the hand free; the window is
 * opened for the taking out: a rest the clock missed waited for there, HOLD_MS at most). As one kind ends, the next raw
 * food carried goes in through the window then open (the cooked kind taken out first; a smoker's or a furnace's food only,
 * never the iron), while the hold's COOK_HOLD_MAX_MS last: one station and one hold for what is carried. The program
 * waiting for the reflexes is held for it (book.holdUntil, Body.settled). A danger stops it (cookWhileSafe): the load stays.
 */
async function holdWholeLoad(ctx: ActionContext, load: CookLoad): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const at = new Vec3(load.at.x, load.at.y, load.at.z);
  const holdEnd = Date.now() + COOK_HOLD_MAX_MS;
  const got: Record<string, number> = {};
  const merge = (g: Record<string, number>): void => {
    for (const [n, c] of Object.entries(g)) got[n] = (got[n] ?? 0) + c;
  };
  const then: string[] = [];
  for (let round = 0; round < 8; round++) {
    const left = cookLeftMs(load, Date.now());
    if (Number.isFinite(left) && left > 0) {
      const until = Date.now() + Math.min(left, COOK_HOLD_MAX_MS) + 1000;
      book.holdUntil = until + COOK_PACK_SLACK_MS;
      while (Date.now() < until) {
        throwIfAborted(ctx);
        await sleep(ctx, 250);
      }
    }
    let next: Awaited<ReturnType<typeof fillStation>> = null;
    book.holdUntil = Date.now() + HOLD_MS + COOK_PACK_SLACK_MS;
    await withStation(ctx, at, async (furnace, burnLeft) => {
      const rest = Date.now() + HOLD_MS;
      while (furnace.inputItem() && Number.isFinite(cookLeftMs(load, Date.now())) && Date.now() < rest) {
        throwIfAborted(ctx);
        await sleep(ctx, 250);
      }
      const out = furnace.outputItem();
      if (out && !load.output) load.output = out.name;
      merge(await emptyStation(furnace, false));
      const room = Math.round((holdEnd - Date.now()) / COOK_MS[load.kind]);
      if (!furnace.inputItem() && room >= 1) {
        await bot.waitForTicks(2).catch(() => undefined);
        next = await fillStation(ctx, furnace, null, burnLeft(), true, room).catch(() => null);
      }
      if (!next) merge(await emptyStation(furnace, true));
    });
    const f = next as Awaited<ReturnType<typeof fillStation>>;
    if (!f || f.put <= 0) break;
    load.count += f.put;
    load.since = Date.now();
    load.inAtSince = f.put;
    load.input = f.input;
    load.output = undefined;
    load.fuelItems = Math.max(f.put, f.fuelItems);
    then.push(`${f.put} ${f.input}${f.fuelPut ? ` with ${f.fuelPut} ${f.fuel}` : ""}`);
  }
  const cooked = Object.entries(got).filter(([n]) => n.startsWith("cooked_") || n === "baked_potato" || INGOTS.has(n) || (!!load.output && n === load.output)).reduce((n, [, c]) => n + c, 0);
  load.taken += cooked;
  book.oreOut += got.iron_ingot ?? 0;
  // want1 (smeltWindow.ts): raw iron of the body's own load taken back unsmelted.
  if (got.raw_iron && load.by !== "smelt") noteBodySmelt(bot, -got.raw_iron);
  note(bot, { fetched: got, all: true, at: load.at, whole: true });
  book.holdUntil = Date.now() + COOK_PACK_SLACK_MS;
  const pack = load.ours ? await packStation(ctx, at, load.kind) : "";
  if (book.load === load) book.load = null;
  return `${then.length ? `then ${then.join(", then ")}; ` : ""}took out ${said(got)} from the ${load.kind} at (${at.x}, ${at.y}, ${at.z})${pack}`;
}

/**
 * Takes out what is cooked (with `all`: everything, and packs up); tops up; waits out a short rest. 7x: `load` one
 * left behind (else the load under way), `hold` the rest due within HOLD_MS waited for with `all` too, `wayMax` the
 * walk there at most so long (else the gathering's cheap way).
 */
async function fetchLoad(ctx: ActionContext, all: boolean, until?: number, opts: { load?: CookLoad; hold?: boolean; wayMax?: number } = {}): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const load = opts.load ?? book.load;
  if (!load) return "no load under way";
  const forget = (): void => {
    if (book.load === load) book.load = null;
    else book.left = book.left.filter((l) => l !== load);
  };
  const at = new Vec3(load.at.x, load.at.y, load.at.z);
  const block = bot.blockAt(at);
  // 7x: a cell the client has not loaded says nothing of the station: the load stays.
  if (!block) return `the ${load.kind} at (${at.x}, ${at.y}, ${at.z}) is not loaded: left for now`;
  if (block.name !== load.kind) {
    forget();
    return `the ${load.kind} at (${at.x}, ${at.y}, ${at.z}) is gone`;
  }
  // Not at hand (beyond reach, or behind a wall: 6l, a hole for the night): only by a cheap way, never dug to.
  if (!atHand(bot, at)) {
    // 20d4 (stationBack.ts, the owner's 142): the way and the walk to it break no obsidian or portal frame (a diamond pickaxe's
    // obsidian, cost about 29, passes the cheap check on a way of 38 or more): on foot round it, else no way and the load waits.
    const spared = stationBackKnobs.spare ? STATION_SPARED : [];
    const way = await walkSparing(bot, spared, () => wayTo(bot, load.at));
    const cheap = !!way && (opts.wayMax !== undefined ? way.length <= opts.wayMax && way.cost <= way.length * 1.6 + 6 : cheapWay(way.length, way.cost, false));
    if (!way || !cheap) {
      book.quietUntil = Date.now() + NOTHING_AGAIN_MS;
      return `the ${load.kind} at (${at.x}, ${at.y}, ${at.z}) is ${way ? `${Math.round(way.length)} blocks of walking` : "not reachable on foot"} off: left for now`;
    }
    if (spared.length > 0) await walkSparing(bot, spared, () => goWithinReach(ctx, at, "reach the furnace"));
  }
  const got: Record<string, number> = {};
  const merge = (g: Record<string, number>): void => {
    for (const [n, c] of Object.entries(g)) got[n] = (got[n] ?? 0) + c;
  };
  let topped = "";
  // A rest due within HOLD_MS is waited for at the station (not when a program has waited long already).
  const holdUntil = (): number => {
    const left = cookLeftMs(load, Date.now());
    if ((all && !opts.hold) || !Number.isFinite(left) || left > HOLD_MS) return 0;
    return Math.min(Date.now() + left + 600, until === undefined ? Infinity : until - 1000);
  };
  let empty = false;
  await withStation(ctx, at, async (furnace, burnLeft) => {
    const until = holdUntil();
    if (until > 0) {
      while (Date.now() < until && !programWaits(bot)) {
        throwIfAborted(ctx);
        const inside = furnace.inputItem();
        if (!inside) break;
        await sleep(ctx, 250);
      }
    }
    // 7x: the output's name, for a load of the model's (any input) and its count below.
    const out = furnace.outputItem();
    if (out && !load.output) load.output = out.name;
    merge(await emptyStation(furnace, all));
    if (!all) {
      const inside = furnace.inputItem();
      const f = await fillStation(ctx, furnace, inside?.name ?? null, burnLeft(), load.kind === "smoker");
      if (f) {
        load.count += f.put;
        topped = `${f.put ? `; put ${f.put} more ${f.input} in` : ""}${f.fuelPut ? `; ${f.fuelPut} ${f.fuel} more as fuel` : ""}`;
      }
      const now = furnace.inputItem();
      empty = !now;
      // The clock again from now, for what is in it now.
      load.since = Date.now();
      load.inAtSince = now?.count ?? 0;
      load.input = now?.name ?? load.input;
      const fuel = furnace.fuelItem();
      load.fuelItems = Math.floor((fuel ? (fuel.count ?? 0) * cookFuelValue(fuel.name) : 0) + burnLeft() + 1e-6);
      // The lit time not seen (no property came): counted as enough for what is in it.
      if (load.inAtSince > 0 && load.fuelItems < load.inAtSince && burnLeft() === 0) load.fuelItems = load.inAtSince;
    } else empty = true;
  });
  const cooked = Object.entries(got).filter(([n]) => n.startsWith("cooked_") || n === "baked_potato" || INGOTS.has(n) || (!!load.output && n === load.output)).reduce((n, [, c]) => n + c, 0);
  load.taken += cooked;
  // 7p: the ingots of the body's own raw-iron load, for a program's mc.smelt of raw iron the body smelted first.
  book.oreOut += got.iron_ingot ?? 0;
  // want1 (smeltWindow.ts): raw iron of the body's own load taken back unsmelted.
  if (got.raw_iron && load.by !== "smelt") noteBodySmelt(bot, -got.raw_iron);
  note(bot, { fetched: got, all, at: load.at });
  let pack = "";
  if (empty) {
    if (load.ours) pack = await packStation(ctx, at, load.kind);
    forget();
  }
  const left = cookLeftMs(load, Date.now());
  const still = Number.isFinite(left) ? `done in about ${Math.ceil(left / 1000)} s` : "the fuel short for the rest (no more that may burn)";
  return `took out ${said(got)} from the ${load.kind} at (${at.x}, ${at.y}, ${at.z})${topped}${empty ? "" : `; ${load.inAtSince} ${load.input} still cooking, ${still}`}${pack}`;
}

// ---- the observation -------------------------------------------------------------------------------

/**
 * The observation's COOKING line (6l: with the cooked meals and the raw food carried, as the Nether gate counts
 * them): the load under way (what, where, how far, how much done), loads left behind, the raw food carried and
 * why it cannot be cooked now, and when the body cooks it. Empty when there is nothing to say.
 */
export function cookingLine(bot: Bot, now = Date.now()): string {
  if (!bot.entity) return "";
  const book = books.get(bot);
  const dimension = normalizeDimension(bot.game?.dimension);
  const here = bot.entity.position;
  const where = (l: CookLoad): string => {
    const d = l.dimension === dimension ? Math.round(here.distanceTo(new Vec3(l.at.x + 0.5, l.at.y + 0.5, l.at.z + 0.5))) : null;
    return `the ${l.kind} at (${l.at.x}, ${l.at.y}, ${l.at.z})${d === null ? ` in ${l.dimension}` : `, ${d} blocks away`}`;
  };
  const inv = countInventory(bot.inventory.slots);
  const raw = rawCarried(inv);
  const rawCount = raw.reduce((n, r) => n + r.count, 0);
  const load = book?.load;
  const left = book?.left ?? [];
  if (!load && left.length === 0 && rawCount < PLACE_MIN && !(book?.dropped ?? []).some((x) => now < x.until && x.tries < 2)) return "";
  // 8z: by points, as the gate counts them (core/meals.ts countMeals).
  const meals = countMeals(inv);
  // 19j2: the gate's meals now (40 on the End run's first way in: netherFirstFood.ts).
  const parts: string[] = [`${meals} cooked meal${meals === 1 ? "" : "s"} carried (the Nether kit's ${netherFoodGateOf(bot)})`];
  // 7x: a load left behind (the model's smelt cut short, one the bot went away from): what, how much done, where, and
  // whether and when the body fetches it back.
  let fetchBack = false;
  const leftWords = (l: CookLoad): string => {
    const d = l.dimension === dimension ? here.distanceTo(new Vec3(l.at.x + 0.5, l.at.y + 0.5, l.at.z + 0.5)) : Infinity;
    const fuel = l.fuel ? `, with its fuel (${l.fuel.name})` : "";
    let fetch: string;
    if (l.death) fetch = "left at your death: the body does not fetch it; a furnace keeps it, so go back for it yourself when the way is safe, or go on without it";
    else if (l.letGo) fetch = "left on purpose (leaveLoad)";
    else if (d > FETCH_FAR) fetch = `come within ${FETCH_FAR} blocks and the body fetches it once it is safe`;
    else {
      fetchBack = true;
      const why = backUnsafe(bot, l);
      fetch = `the body fetches it once it is safe (no group or shooter about, health ${BACK_HEALTH}+, food ${BACK_FOOD}+)${why ? `; not yet: ${why}` : ""}`;
    }
    return `left behind: ${l.count - l.taken} ${l.input} (${loadState(l, now)}) in ${where(l)}${fuel}; ${fetch}`;
  };
  if (load && (load.by === "smelt" || load.death || load.letGo)) parts.push(leftWords(load));
  else if (load) {
    const done = Math.max(0, cookedBy(load, now) - load.taken);
    const ms = cookLeftMs(load, now);
    parts.push(`${load.count - load.taken} ${load.input} in ${where(load)}: ${done} done${ms > 0 && Number.isFinite(ms) ? `, all in about ${Math.ceil(ms / 1000)} s` : ms === 0 ? " (all)" : ", the fuel short for the rest"}`);
  }
  for (const l of left) parts.push(leftWords(l));
  if (fetchBack) parts.push("to leave a load behind instead, pass leaveLoad: true in the walk's options (mc.goTo(p, {leaveLoad: true}))");
  // 6l: a drop of the body's own station or table left lying (digBack), named with where it lies.
  for (const d of (book?.dropped ?? []).filter((x) => now < x.until && x.tries < 2)) parts.push(`the ${d.item} the body dug back lies at (${d.at.x}, ${d.at.y}, ${d.at.z}), not picked up yet; the body takes it up when near and safe`);
  const list = raw.map((r) => `${r.count} ${r.name}`).join(", ");
  const blocked = !load && rawCount >= PLACE_MIN ? book?.blocked : null;
  if (blocked) parts.push(`${list} carried raw, not cooked: ${blocked}; the body cooks raw food itself once it has both`);
  else if (rawCount > 0) parts.push(`${list} carried raw`);
  if (!blocked) parts.push(dimension === "the_nether" ? "in the Nether the body cooks raw food only while you wait (mc.wait), with a smoker or furnace carried (or 8 cobblestone or blackstone and a crafting table) and coal (Nether wood does not burn)" : "the body cooks raw food itself whenever you wait (mc.wait) or stay in one place (in a smoker about 5 s an item, a furnace 10 s), takes the food out as it is done, and packs up before you walk off");
  return `COOKING: ${parts.join("; ")}.`;
}

/**
 * 7p: a program's mc.smelt("raw_iron", n) short of raw iron the body smelted first (for its iron budget): up to
 * `wanted` of the ingots the body took out of its own loads count as the smelt's (crafting.ts), as raw food the body
 * cooked does. The ingots counted (taken off the body's tally).
 */
export function creditOreSmelted(bot: Bot, wanted: number): number {
  const book = bookOf(bot);
  const n = Math.max(0, Math.min(book.oreOut, wanted));
  book.oreOut -= n;
  return n;
}

/** 6j: the furnace the body cooks in now, if any (crafting.ts's smelt keeps off it): where, and what, in words. */
export function bodyCookingAt(bot: Bot, now = Date.now()): { at: Vec3; what: string } | null {
  const load = books.get(bot)?.load;
  if (!load || load.kind !== "furnace" || load.dimension !== normalizeDimension(bot.game?.dimension)) return null;
  const left = cookLeftMs(load, now);
  return { at: new Vec3(load.at.x, load.at.y, load.at.z), what: `${load.count - load.taken} ${load.input}${Number.isFinite(left) ? `, done in about ${Math.ceil(left / 1000)} s` : ""}` };
}

/** For the tests and the watcher's measurements: the station kinds near (smoker first). */
export function stationsNear(bot: Bot, range = STATION_NEAR): Array<{ name: string; position: Vec3Like }> {
  return stationBlocks(bot, range).map((b) => ({ name: b.name, position: posOf(b.position) }));
}

/** Waits until the load under way is all cooked (the tests), at most `ms`. */
export async function cookedWithin(ctx: ActionContext, ms: number): Promise<boolean> {
  const book = bookOf(ctx.bot);
  return (await waitFor(ctx, () => !book.load || cookLeftMs(book.load, Date.now()) === 0, ms, 250)) === true;
}

// ---- 7x: the loads left behind, for the observation's other lines and the reactions' outcomes ------------------

/** 7x: a load in a station as the observation carries it (Known places, the death line). */
export interface LoadNote {
  position: Vec3Like;
  dimension: string;
  kind: StationKind;
  input: string;
  /** Items in it (the input left and the output done). */
  count: number;
  output: string | null;
  /** The bot died since it was left: the body does not fetch it. */
  death: boolean;
  /** "19 raw_iron (smelting, about 2 done)". */
  text: string;
}

/** 7x: the loads the body knows of in stations (under way and left behind), for the observation. */
export function loadNotes(bot: Bot, now = Date.now()): LoadNote[] {
  const book = books.get(bot);
  if (!book) return [];
  return [book.load, ...book.left]
    .filter((l): l is CookLoad => !!l && l.taken < l.count)
    .map((l) => ({ position: { ...l.at }, dimension: l.dimension, kind: l.kind, input: l.input, count: l.count - l.taken, output: l.output ?? smeltedOf(l.input) ?? null, death: !!l.death, text: `${l.count - l.taken} ${l.input} (${loadState(l, now)})` }));
}

/**
 * 7x: a reaction's outcome with the loads it left behind: the model's smelt it cut (left since `since`), and the load
 * under way the reaction took the bot away from (within LEAVE_AT at its start, beyond it now). "N raw_iron left
 * smelting in the furnace at (x, y, z); the body fetches them once it is safe" (reflexes.ts).
 */
export function withLoadsLeft(bot: Bot, outcome: string, since: number): string {
  const book = books.get(bot);
  if (!book || !bot.entity) return outcome;
  const here = bot.entity.position;
  const dimension = normalizeDimension(bot.game?.dimension);
  const distance = (l: CookLoad, p: { x: number; y: number; z: number }): number => (l.dimension === dimension ? Math.hypot(p.x - (l.at.x + 0.5), p.y - (l.at.y + 0.5), p.z - (l.at.z + 0.5)) : Infinity);
  const before = [...book.trace].reverse().find((p) => p.t <= since);
  const words = [book.load, ...book.left]
    .filter((l): l is CookLoad => !!l && !l.letGo && l.taken < l.count)
    .filter((l) => (l.leftAt !== undefined && l.leftAt >= since) || (l === book.load && !!before && distance(l, before) < LEAVE_AT && distance(l, here) >= LEAVE_AT))
    .map((l) => `${l.count - l.taken} ${l.input} left ${doing(l)} in the ${l.kind} at (${l.at.x}, ${l.at.y}, ${l.at.z}); ${l.death ? "left at the death: the body does not fetch them" : "the body fetches them once it is safe"}`);
  return words.length > 0 ? `${outcome}; ${words.join("; ")}` : outcome;
}
