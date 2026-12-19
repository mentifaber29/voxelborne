// 13y: the End's food taken on the walk to the stronghold (mc.findStronghold's legs). The owner's word, 2026-11-22,
// on the coordinator's proposal of a food gate of 24 meals before the End ("Yes, that fits"): in the End no food is
// got; food still short then is looked for on the way to the stronghold, where the bot walks far at the surface anyway,
// so joining the walk with taking food costs hardly any time. Neither half was built: no gate at the End's portal
// (portal.ts), nothing on the walk (the pack "stronghold" says nothing of food), and mc.findStronghold walked past
// every animal.
//
// z13d-s4 (line df303ec1, died at 292.9 min, slain by a husk at (-6225, 64, 6410)): out of the Nether at 218.3 with 9
// meals and 12 eyes; the search walked some 1,800 blocks to the start's column (219.3 to 240.5), by night from 220 in
// full iron and a shield, past 3 cows 9 to 28 off (224.2) and 4 cows and 3 pigs 10 to 15 off (228.3) with the meals at 6
// and 5: none taken. The FOOD LOW line (8z's reserve of 6, advice) showed from 229.0; the model walked on through the day
// after it and called mc.gatherFood first at 254.4 with 3 meals, at a flooded start among beaches, sea and desert: 2
// rabbits and a mutton in 9 minutes and 900 blocks south. The meals ran out at 278.6, the night at the surface took it to
// health 3.9 with the bar at 17 and nothing to eat, and at daylight a husk killed it through four flights.
//
// The rule, narrowly where it acts: in a run for the dragon (bowLock.ts isEndRun), in the overworld, while the meals and
// the raw the body cooks are under the End's 24, a leg of mc.findStronghold at the surface (the walk to the second
// throw, the legs toward the crossing and toward the start's column) takes the grown prey in sight within WAY_SIGHT as
// mc.gatherFood takes it (huntOne: a cheap way or none, the gathering's safety rule by the gear; by day, at night only in
// full gear, as gatherFood's own night rule; not from below ground, where gatherFood climbs first), and a leg stops for
// prey coming into sight so. Nothing else of gatherFood:
// no walk off the line to look for prey, no climb, no cooking (the body cooks the raw between programs, cook.ts, and
// eats raw meat when it must, food.ts). The gate at the End's portal stays unbuilt: it is not what killed z13d-s4.
//
// 14i, the other half (docs/phases/14i.md). The owner replaced the End's food gate, 2026-11-29 (translated): "there
// should be no barrier for the End. Still he should gather a little food on the way to the stronghold, not go into the
// End hungry. If he has no food at all any more, he should gather 24 again on the way, which is then enough for entering
// the End and the fight. But he should not, standing before the portal with say 12 meals, go back up again." 13y's hunt
// takes only what a leg passes within 28; with nothing carried that may be nothing for a thousand blocks. So with no food
// at all on a leg (under one meal and no raw meat; rotten flesh and raw chicken, the last-resort foods, aside) the body
// gathers the End's 24 there before it walks on, as mc.gatherFood gathers: its own call (the hunt within 48, the legs
// outward to ground not looked over, the plants, the cooking at the end) on the search's time. As narrowly as 13y: a run
// for the dragon, the overworld, a leg at the surface (never the portal room or below ground), by day or in full gear,
// the gathering's safety rule clear. One gathering at a time: begun at no food, a gathering cut by a reflex or by the
// search's time goes on at the next leg (in the next call), until the 24 are carried, it stops for its own reason (the
// night, danger, ...) or it had GATHER_SECONDS in all; a new one not within WAY_GATHER_AGAIN_MS of the last one's end.
// The portal's side (4 meals with arrows, 12 with blocks only; no climb back from the portal room) is round 14d's; built in
// 19k as the food of the End's gate (endKit.ts endGateCheck, the owner's word of 2026-12-04).
import type { Bot } from "mineflayer";
import { countMeals, roundMeals } from "../core/meals";
import { countInventory, normalizeDimension } from "../core/worldState";
import { isEndRun } from "./bowLock";
import type { ActionContext } from "./context";
import { rawCarried } from "./cook";
import { LAST_RESORT_FOODS } from "./food";
import { GATHER_SECONDS, PREY_STOP, dayLeftMs, gatherFood, huntPrey, huntUnsafe, preyInSight, undergroundAt, type GatherFoodResult, type PreySeen } from "./gatherFood";
import { fullGearNow } from "./gearDanger";
import { freeSlotsOf, roomForItem } from "./makeRoom";
import { peacefulNow } from "./peace";

/** The owner's food gate before the End (2026-11-22): meals, the raw the body cooks counted. */
export const END_MEALS = 24;
/** Prey in sight this near is taken on a leg: the distance a gatherFood leg stops for (PREY_STOP), not its whole hunt's 48. */
export const WAY_SIGHT = PREY_STOP;
/** At most so many hunts on one walk of the search (a leg of up to 160 blocks). */
export const WAY_HUNTS = 8;
/** A hunt is begun only with this much of the search's time left (a fight's 20 s and a walk nearer). */
export const WAY_HUNT_MS = 45_000;

/**
 * 13y: the knob for the drill (wayFood13y.itest.ts): `hunt` off, the legs walk past every animal (the line). 14i
 * (wayFood14i.itest.ts): `gather` off, a leg with no food at all takes only the prey in sight, as 13y (its line).
 */
export const wayFoodKnobs = { hunt: true, gather: true };

/** 14i: under this many meals and no raw meat is no food at all (a berry or an apple is none for the End). */
export const NO_FOOD_MEALS = 1;
/** 14i: a gathering of the walk has a whole mc.gatherFood call's time in all, over the calls of the search it is cut into. */
export const WAY_GATHER_MS = GATHER_SECONDS * 1000;
/** 14i: one is begun or gone on with only this much of the search's time left, and this much of its own. */
export const WAY_GATHER_MIN_MS = 60_000;
/** 14i: the search's time kept for the gathering's end (the bread, the chickens in sight) inside the call. */
export const WAY_GATHER_END_MS = 20_000;
/** 14i: a new gathering not within this of the last one's end (one that found nothing is not begun again at once). */
export const WAY_GATHER_AGAIN_MS = 300_000;

/** What the rule weighs, from the bot (wayFoodStateOf) or a test. */
export interface WayFoodState {
  endRun: boolean;
  dimension: string;
  /** Meals carried (core/meals.ts countMeals) and raw meat and fish the body cooks. */
  meals: number;
  raw: number;
  /** Day at the surface (before the dusk: gatherFood's dayLeftMs). */
  day: boolean;
  /** Iron armour or better and a shield (gearDanger.ts fullGear): the night does not hold the gathering then. */
  fullGear: boolean;
  /** Below ground (gatherFood.ts undergroundAt: go_below's covered shaft too): gatherFood climbs first; a leg takes nothing. */
  underground: boolean;
  /** A slot for the meat (a free one, or a stack of raw meat with room). */
  room: boolean;
  /** Why the gathering's rule holds now (gatherFood.ts huntUnsafe), or null. */
  unsafe: string | null;
}

/** Whether a leg takes the prey in sight now: null when it does, else why not. Pure. */
export function wayFoodHold(s: WayFoodState, knobs: { hunt: boolean } = wayFoodKnobs): string | null {
  if (!knobs.hunt) return "off";
  if (!s.endRun) return "not a run for the dragon";
  if (normalizeDimension(s.dimension) !== "overworld") return "not in the overworld";
  if (s.meals + s.raw >= END_MEALS) return `the End's ${END_MEALS} meals carried`;
  if (!s.day && !s.fullGear) return "night, not in full gear";
  if (s.underground) return "below ground";
  if (!s.room) return "no room for the meat";
  return s.unsafe;
}

const MEAT = ["beef", "porkchop", "mutton", "chicken", "rabbit"];

function timeOfDay(bot: Bot): number {
  const t = (bot as unknown as { time?: { timeOfDay?: number } }).time?.timeOfDay;
  return typeof t === "number" ? ((t % 24000) + 24000) % 24000 : 6000;
}

export function wayFoodStateOf(bot: Bot): WayFoodState {
  const inv = countInventory(bot.inventory.slots);
  return {
    endRun: isEndRun(bot),
    dimension: normalizeDimension(bot.game?.dimension),
    meals: countMeals(inv),
    raw: rawCarried(inv, { ores: false }).reduce((n, r) => n + r.count, 0),
    day: dayLeftMs(timeOfDay(bot)) > 0,
    fullGear: fullGearNow(bot),
    underground: undergroundAt(bot),
    room: freeSlotsOf(bot) > 0 || MEAT.some((name) => roomForItem(bot, name)),
    unsafe: huntUnsafe(bot)
  };
}

/** Whether a leg of the search looks for the End's food at all: the knob on, a run for the dragon (else the walk is the line's). */
export function wayFoodOn(bot: Bot): boolean {
  // peace1 (peace.ts): not on peaceful, where the bar does not drop.
  return wayFoodKnobs.hunt && isEndRun(bot) && !peacefulNow(bot);
}

/** The prey a leg takes now (in sight within WAY_SIGHT, best first, none a try left), or null. */
export function wayPreyNow(bot: Bot): PreySeen | null {
  if (!wayFoodOn(bot)) return null;
  return wayFoodHold(wayFoodStateOf(bot)) === null ? preyInSight(bot, WAY_SIGHT) : null;
}

/**
 * One prey in sight taken before or in a leg (the search's own step words): true when a hunt was made (killed or tried;
 * a try that failed leaves that prey for gatherFood's SKIP_MS), false when there was none to take.
 */
export async function takePreyOnTheWay(ctx: ActionContext, step: (line: string) => void): Promise<boolean> {
  const { bot } = ctx;
  const prey = wayPreyNow(bot);
  if (!prey) return false;
  const before = wayFoodStateOf(bot);
  const outcome = await huntPrey(ctx, prey);
  const after = wayFoodStateOf(bot);
  const carried = (s: WayFoodState): string => `${roundMeals(s.meals)} meals${s.raw > 0 ? ` and ${s.raw} raw` : ""}`;
  step(`on the way, the End's food (${carried(before)} of ${END_MEALS}): a ${prey.name} ${Math.round(prey.distance)} off ${outcome === "taken" ? "killed" : outcome === "tried" ? "not got, left" : `left: ${outcome}`}; ${carried(after)} now`);
  return true;
}

// ---- 14i: no food at all on the walk: the End's 24 gathered first -------------------------------------------------

/** 14i: no food at all: under NO_FOOD_MEALS meals and no raw meat or fish but the last-resort raw chicken (food.ts). Pure. */
export function noFoodAtAll(inv: Record<string, number>): boolean {
  if (countMeals(inv) >= NO_FOOD_MEALS) return false;
  return !rawCarried(inv, { ores: false }).some((r) => !LAST_RESORT_FOODS.includes(r.name));
}

/** What the gathering's rule weighs besides 13y's: the food, the gathering of the walk so far, the search's time. */
export interface WayGatherState extends WayFoodState {
  /** noFoodAtAll of what is carried. */
  noFood: boolean;
  /** A gathering of the walk begun and not ended (a reflex or the search's time cut it): it goes on, food or not. */
  open: boolean;
  /** One is running now. */
  running: boolean;
  /** Ms since the last gathering of the walk ended (Infinity: none yet). */
  sinceLast: number;
  /** The search's time left, ms. */
  timeLeft: number;
}

/** 14i: whether a leg gathers the End's 24 now: null when it does, else why not. Pure. */
export function wayGatherHold(s: WayGatherState, knobs: { gather: boolean } = wayFoodKnobs): string | null {
  if (!knobs.gather) return "off";
  if (s.running) return "a gathering running";
  if (!s.endRun) return "not a run for the dragon";
  if (normalizeDimension(s.dimension) !== "overworld") return "not in the overworld";
  if (s.meals + s.raw >= END_MEALS) return `the End's ${END_MEALS} meals carried`;
  if (!s.open && !s.noFood) return "food carried";
  if (!s.open && s.sinceLast < WAY_GATHER_AGAIN_MS) return `a gathering of the walk ended ${Math.round(s.sinceLast / 1000)} s ago`;
  if (!s.day && !s.fullGear) return "night, not in full gear";
  if (s.underground) return "below ground";
  if (s.timeLeft < WAY_GATHER_MIN_MS) return "the search's time";
  return s.unsafe;
}

/**
 * 14i: whether the gathering ends after a call of it (else the next leg goes on with it): the 24 carried (the raw the
 * body cooks counted, as 13y), the whole of its time had, or a stop of its own (not the search's time; none when a reflex
 * cut it). Pure.
 */
export function wayGatherEnds(r: { meals: number; raw: number; stoppedBecause?: string; spentMs: number }): boolean {
  if (r.meals + r.raw >= END_MEALS) return true;
  if (r.spentMs > WAY_GATHER_MS - WAY_GATHER_MIN_MS) return true;
  return r.stoppedBecause !== undefined && r.stoppedBecause !== "time";
}

interface WayGathering {
  open: boolean;
  running: boolean;
  spentMs: number;
  /** When the last one ended (0: none yet). */
  endedAt: number;
}

const gatherings = new WeakMap<Bot, WayGathering>();

function gatheringOf(bot: Bot): WayGathering {
  let g = gatherings.get(bot);
  if (!g) gatherings.set(bot, (g = { open: false, running: false, spentMs: 0, endedAt: 0 }));
  return g;
}

/** For the drill: the walk's gathering forgotten (a fresh arm), and whether one is open now. */
export function forgetWayGathering(bot: Bot): void {
  gatherings.delete(bot);
}

export function wayGatheringOpen(bot: Bot): boolean {
  return gatherings.get(bot)?.open ?? false;
}

export function wayGatherStateOf(bot: Bot, deadline: number): WayGatherState {
  const g = gatheringOf(bot);
  return {
    ...wayFoodStateOf(bot),
    noFood: noFoodAtAll(countInventory(bot.inventory.slots)),
    open: g.open,
    running: g.running,
    sinceLast: g.endedAt > 0 ? Date.now() - g.endedAt : Infinity,
    timeLeft: deadline - Date.now()
  };
}

/**
 * 14i: on a leg of the search with no food at all (or a gathering of the walk cut before), the End's 24 gathered as
 * mc.gatherFood gathers (its legs outward to ground not looked over, whichever way that is), on the search's time, in
 * the search's step words; true when it ran (the leg then looks again from where it left the bot), false when its rule
 * held. A reflex's cut goes through as for any action. Its legs are not weighed along the walk: the round measured
 * that and dropped it (a way kept as a direction led the gathering on past the leg's end: from z13d-s4's 224.2 on
 * server 3 some 510 blocks beyond the second throw's spot, then 390 back to it; docs/phases/14i.md section 3).
 */
export async function gatherOnTheWay(ctx: ActionContext, deadline: number, step: (line: string) => void): Promise<boolean> {
  const { bot } = ctx;
  // Outside a run for the dragon, or the knob off, the leg is 13y's.
  // peace1 (peace.ts): nor on peaceful.
  if (!wayFoodKnobs.gather || !isEndRun(bot) || peacefulNow(bot)) return false;
  const s = wayGatherStateOf(bot, deadline);
  if (wayGatherHold(s) !== null) return false;
  const g = gatheringOf(bot);
  const goesOn = g.open;
  if (!g.open) {
    g.open = true;
    g.spentMs = 0;
  }
  const seconds = Math.floor(Math.min(WAY_GATHER_MS - g.spentMs, deadline - Date.now() - WAY_GATHER_END_MS) / 1000);
  const carried = (meals: number, raw: number): string => `${roundMeals(meals)} meals${raw > 0 ? ` and ${raw} raw` : ""}`;
  step(`no food left on the way (${carried(s.meals, s.raw)}): ${goesOn ? "the gathering goes on" : "the End's food gathered first"}, as mc.gatherFood gathers, to ${END_MEALS} meals, for up to ${seconds} s`);
  const t0 = Date.now();
  g.running = true;
  let r: GatherFoodResult | undefined;
  const end = (): void => {
    g.open = false;
    g.endedAt = Date.now();
  };
  try {
    r = await gatherFood(ctx, { meals: END_MEALS, maxSeconds: seconds });
  } catch (error) {
    // Cut by a reflex (or the program): it goes on at the next leg; any other trouble ends it.
    if (!ctx.signal.aborted) end();
    throw error;
  } finally {
    g.running = false;
    g.spentMs += Date.now() - t0;
    const after = wayFoodStateOf(bot);
    if (g.open && wayGatherEnds({ meals: after.meals, raw: after.raw, stoppedBecause: r?.stoppedBecause, spentMs: g.spentMs })) end();
  }
  const now = wayFoodStateOf(bot);
  const killed = Object.entries(r.killed).map(([name, n]) => `${n} ${name}`).join(", ") || "nothing";
  step(`the gathering on the way: ${killed} killed in ${Math.round(r.seconds)} s (${r.stoppedBecause}); ${carried(now.meals, now.raw)} now${g.open ? "; it goes on at the next leg" : ""}`);
  return true;
}
