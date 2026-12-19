// Round 14h: out of the Nether for food in time, not at 0. z13u-s3 (snapshot of df303ec1, server 3) died at 200.3 min in
// the overworld, "slain by Zombie": into the Nether at 109.6 min with 27.2 meals (by points, core/meals.ts; 50 items), the
// pearl hunt (pearls first) took them to 11 by 143 and 7 by 157 with 12 pearls and no rod; the fortress and spawner search
// among blazes took the last 7 by 165.5; the model looked for mushrooms and a crimson forest for eight minutes at 0 meals,
// then walked the 514 blocks back to its portal (out at 183.5, at night, 0 meals); at the surface no food, a fall into six
// zombies, no healing at food 11, dead. Nothing in the body watched the meals against the way back: the pearl hunt kept a
// fixed 4 (PEARL_MEALS_FLOOR, 7t), the fortress and spawner searches nothing, the way out (13h, netherExit.ts) opened at a
// fixed 6, and the observation's FOOD LOW line (8z) is the overworld's only.
//
// The owner, 2026-11-29 (translated): "both. first hoglins or e.g. stews, I had built both in before. and otherwise out in
// time." So, beside the Nether food the body takes itself (netherFoodWatch.ts), the mark: out while what is carried still
// covers the way back to the portal and the surface's reserve, measured in z13u-s3:
// - the surface's reserve: FOOD_RESERVE, 6 (8z: healing from 4 to 20 eats some 5, and one for the way up);
// - the way back: its flat length at the walk's measured 64 blocks a minute (176.7 to 183.3 min: 420 blocks in 6.6 minutes,
//   the tunnel at its end included) and the worst sustained use measured, 0.82 meals a minute (the fortress and spawner
//   search among blazes, 157 to 165.5: 7 meals in 8.5 minutes; the pearl hunt 0.58, 23.6 to 7 from 128.5 to 157; the calm
//   fortress search 0.05): a meal for each 80 blocks (OUT_BLOCKS_PER_MEAL);
// - at most KIT_FOOD, 16 (the gate's: what one goes in with at the least; 800 blocks of way).
// z13u-s3's numbers: at 143 the forest 460 blocks from the portal, mark 11.8, 11 carried: out there, with some 5.7 meals
// left at the portal by the worst rate (the walk back alone used 0.4).
// What reads it: the pearl hunt's stop for food (pearlHunt.ts huntStop: the mark, not 4, then its walk back), the fortress
// and spawner searches' stop (fortressSearch.ts, spawnerSearch.ts: none before), the way out (netherExit.ts: a visit whose
// meals went under the mark goes out, 13h's food exception: the mark is latched, so the bot that came back with fewer
// than the far mark is not sent in again at the portal's own 6), and the observation's line under it (render.ts).
// The knob `netherOutKnobs.mark` ("way", the default; "fixed": the line's 4, none and 6) is for the measurements.
//
// Round 26e2 (docs/phases/26e2.md): the meals in the body's own cook count. z26f (snapshot of 94a8e02d, test server 6), 163.66
// min, in the Nether 1,134 blocks from its portal (the mark 16): an eat took the meals from 16 to 15 (13 cooked beef, 2 cooked
// mutton), and 1.3 s later the Nether food watch cut the pearl hunt to cook the 4 raw porkchops carried, with a furnace and 22
// coal carried ("15 meals, under 16: 4 raw meat carried, cooked"). The same result said "FOOD OUT: 15 meals, under the mark of
// 16 ... walk to the portal at (-33, 43, -16), 1134 blocks south". The model took it; its next program, a walk toward the
// portal, cut the cook at the settle limit (20 s) with 2 of the 4 done: 17 meals at 164.17, the line gone, the latch let go. No
// line said so again; the model walked on for 21 minutes and 553 pickaxe uses, and 13h's gate at the portal refused the way out:
// "the kit and food are fine (16 meals)". The line counted the cooked meals carried, not the meat its own body was cooking. The
// owner, 2026-12-11: fix it ("the thing with the roasting"); his rule of 6j: the body cooks meat by itself.
// So (outCookKnobs.on; OUT_COOK=off: the line) the reading weighs, beside the cooked meals carried, the meals in the body's cook:
// its load under way in this world (cook.ts cookLoad, as far as its fuel cooks it), and the raw meat carried that the Nether's
// cook takes (netherFoodWatch.ts cookMealsOf: the watch on, a smoker or furnace or its makings and fuel carried, the cook not held
// as fruitless), as far as the fuel carried cooks it. The watch cooks while the cooked meals are under 16 and the mark is at most
// 16, so wherever the count decides anything the watch is armed to cook that meat. One count for the line, the hunt's and the
// searches' stops and the latch (13h's food exception at the portal, 19e's fortress lock, 19e2's blazes, the cage's latched
// mark): a FOOD OUT that sends the bot to the portal is one the gate lets out. A real shortage (the cooked and the cook's meals
// together under the mark) is out as before, and 13h's own 6 at the portal counts the cooked alone, as before. The words name the
// cook's meals only where they count (" and 4 in the body's cook"); else word for word as before. The reader is given by
// netherFoodWatch.ts (cookReader), no import of it here, as the cage's holdOutLine.
import type { Bot } from "mineflayer";
import { FOOD_RESERVE, countMeals, roundMeals } from "../core/meals";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { compassDirection } from "./hearing";
import { GATHER_MEALS, KIT_FOOD, type KitFoodAhead } from "./netherKit";
import { PEARLS_WANTED, RODS_WANTED, netherPortalOf, netherVisitOf } from "./warpedForest";

/** 14h: "way" (the mark from the way back, the default) or "fixed" (the line: the hunt's 4, the searches none, the exit's 6). */
export const netherOutKnobs: { mark: "way" | "fixed" } = { mark: process.env.NETHER_OUT_MARK === "fixed" ? "fixed" : "way" };

/** The surface's share of the mark: core/meals.ts FOOD_RESERVE (healing from 4 to 20 eats some 5, one for the way up). */
export const OUT_SURFACE_MEALS = FOOD_RESERVE;
/** One meal for each this many blocks of the flat way back (64 blocks a minute walked, 0.82 meals a minute at worst: z13u-s3). */
export const OUT_BLOCKS_PER_MEAL = 80;
/** The mark at most: the gate's KIT_FOOD (16), what one goes into the Nether with at the least. */
export const OUT_MARK_MAX = KIT_FOOD;

/** The mark for a flat way back of `wayBlocks` (none known: the surface's share alone), to a tenth. Pure. */
export function netherOutMark(wayBlocks: number | null): number {
  if (wayBlocks === null || !Number.isFinite(wayBlocks)) return OUT_SURFACE_MEALS;
  return Math.min(OUT_MARK_MAX, roundMeals(OUT_SURFACE_MEALS + Math.max(0, wayBlocks) / OUT_BLOCKS_PER_MEAL));
}

/** What the mark weighs where the bot is. */
export interface OutReading {
  meals: number;
  /** The portal of this visit (warpedForest.ts: the arrival's, or the one the hunt kept), and the flat way to it; null when none is known. */
  portal: Vec3Like | null;
  way: number | null;
  mark: number;
  /** Which way the portal lies from here, in words. */
  direction: string | null;
  /** 19j: under the mark, what going back to the work wants carried in (foodAheadNow), or null. */
  ahead?: FoodAhead | null;
  /** 26e2: the meals in the body's cook counted with `meals` (cookingMeals); 0 with the knob off, or where the cooked alone reach the mark. */
  cooking?: number;
}

/** 26e2: the meals in the body's cook counted against the mark (the default); off (OUT_COOK=off): the line, the cooked carried alone. */
export const outCookKnobs: { on: boolean } = { on: (process.env.OUT_COOK ?? "on").trim().toLowerCase() !== "off" };

/** 26e2: what the body's cook brings, in meals: its load under way in this world, and the raw meat carried that the Nether's cook takes. */
export interface CookMeals {
  load: number;
  raw: number;
}

/** 26e2: the reader of the body's cook (netherFoodWatch.ts cookMealsOf, given by cookReader); none until it is given. */
let cookRead: (bot: Bot) => CookMeals | null = () => null;

/** 26e2: netherFoodWatch.ts gives the reader of the body's cook (no import of it here). */
export function cookReader(read: (bot: Bot) => CookMeals | null): void {
  cookRead = read;
}

/** 26e2: the meals of the body's cook the reading counts: none with the knob off or no cook. Pure. */
export function cookingMeals(c: CookMeals | null | undefined, on = outCookKnobs.on): number {
  if (!on || !c) return 0;
  return roundMeals(Math.max(0, c.load) + Math.max(0, c.raw));
}

/** 26e2: under the mark: the cooked meals and the cook's together under it (the cook's none: the cooked alone, as before). Pure. */
export function underMark(r: Pick<OutReading, "meals" | "mark" | "cooking">): boolean {
  return r.meals + (r.cooking ?? 0) < r.mark;
}

/** 26e2: the cook's meals in the words, where they count: " and 4 in the body's cook"; else nothing. Pure. */
function cookWords(cooking: number | undefined): string {
  return cooking && cooking > 0 ? ` and ${roundMeals(cooking)} in the body's cook` : "";
}

/** 26e2: the cook's meals where the cooked alone are under `mark` (the reader asked only then). */
function cookingUnder(bot: Bot, meals: number, mark: number): number {
  return outCookKnobs.on && meals < mark ? cookingMeals(cookRead(bot)) : 0;
}

/** Under the mark: why, in words; else null. Pure. 26e2: the meals in the body's cook (`cooking`) counted and named. */
export function outWhy(r: Pick<OutReading, "meals" | "mark" | "way" | "cooking">): string | null {
  if (!underMark(r)) return null;
  const way = r.way === null ? "no portal known on this visit" : `${Math.round(r.way)} blocks to the portal`;
  return `food: ${roundMeals(r.meals)} meals left${cookWords(r.cooking)}, under the mark of ${r.mark} kept for the way back (${way}) and the surface's ${OUT_SURFACE_MEALS}`;
}

const latches = new WeakMap<Bot, { visit: number; mark: number; meals: number }>();

/**
 * The reading in the Nether now; under the mark it is latched for this visit. Null elsewhere, with the knob "fixed", and with
 * no portal known on this visit (a start by teleport, a respawn by an anchor: no way back to measure; the old rules then,
 * the hunt's 4 and the exit's 6, and the searches' none: the server tests that search the Nether with no food carried).
 */
export function outReadingOf(bot: Bot): OutReading | null {
  if (netherOutKnobs.mark !== "way" || !bot.entity || normalizeDimension(bot.game?.dimension) !== "the_nether") return null;
  const portal = netherPortalOf(bot);
  if (!portal) return null;
  const meals = roundMeals(countMeals(countInventory(bot.inventory.slots)));
  const here = bot.entity.position;
  const way = Math.round(Math.hypot(portal.x + 0.5 - here.x, portal.z + 0.5 - here.z));
  const mark = netherOutMark(way);
  // 26e2: the meals in the body's cook beside the cooked (outCookKnobs.on), asked only where the cooked alone are under the mark.
  const cooking = cookingUnder(bot, meals, mark);
  const under = underMark({ meals, mark, cooking });
  if (under) {
    const visit = netherVisitOf(bot);
    const was = latches.get(bot);
    // The highest mark of the visit's latch kept: the way back walked makes the mark smaller, not the need.
    if (!was || was.visit !== visit || was.mark < mark) latches.set(bot, { visit, mark, meals });
    keepStop(bot, visit, way);
  }
  return { meals, portal, way, mark, direction: compassDirection(here, portal), ahead: under ? foodAheadNow(bot) : null, cooking };
}

/** Why the hunt or a search stops for food now (under the mark), or null. */
export function outStopOf(bot: Bot): string | null {
  const r = outReadingOf(bot);
  return r ? outWhy(r) : null;
}

/**
 * 13h's food exception (netherExit.ts usedUp): the mark this visit's meals went under (latched by any reading: the hunt's,
 * a search's, the observation's), while the meals are still under it; null when none (or Nether food brought them back over).
 * 26e2: the meals with the body's cook's, as the reading counts them.
 */
export function outLatched(bot: Bot): { mark: number } | null {
  if (netherOutKnobs.mark !== "way") return null;
  outReadingOf(bot);
  const l = latches.get(bot);
  if (!l || l.visit !== netherVisitOf(bot)) return null;
  const meals = countMeals(countInventory(bot.inventory.slots));
  // 26e2: let go once the cooked and the body's cook's meals are back at the latched mark (the cooked alone: the line).
  if (meals + cookingUnder(bot, meals, l.mark) >= l.mark) {
    latches.delete(bot);
    return null;
  }
  return { mark: l.mark };
}

/** The search's next words after a stop for food (fortressSearch.ts, spawnerSearch.ts). Pure. 19j: `ahead`, the meals going back wants. */
export function outNext(r: Pick<OutReading, "portal" | "way" | "direction" | "ahead">): string {
  const where = r.portal ? `the portal at (${r.portal.x}, ${r.portal.y}, ${r.portal.z}), ${Math.round(r.way ?? 0)} blocks ${r.direction ?? ""}`.trimEnd() : "the portal you came in by";
  return `out for food now, not at 0: walk to ${where} (mc.goTo it), mc.enterPortal() lets you out, then mc.gatherFood() at the surface${r.ahead ? ` ${aheadBackWords(r.ahead)}` : ""}; a lone hoglin or a brown and a red mushroom in sight on the way the body takes itself; then back for the rest`;
}

/**
 * 25f (docs/phases/25f.md; blazeCage.ts cageFinishHere, set from there, no import of it here): the bot at the blaze cage with
 * only its last few rods to get and 6 meals or more: the owner's "stay in the cage and get the rest", so no FOOD OUT line there.
 */
let outHeld: (bot: Bot) => boolean = () => false;

/** 25f: blazeCage.ts gives the test for a FOOD OUT line held back (cageFinishHere). */
export function holdOutLine(held: (bot: Bot) => boolean): void {
  outHeld = held;
}

/**
 * 14h: the observation's line under the mark in the Nether, or "" (render.ts). 25f: none at the cage's finish (holdOutLine).
 * 26e2: the meals in the body's cook counted, and named where they count.
 */
export function outLine(bot: Bot): string {
  const r = outReadingOf(bot);
  if (!r || !underMark(r) || outHeld(bot)) return "";
  return `FOOD OUT: ${r.meals} meals${cookWords(r.cooking)}, under the mark of ${r.mark} (the surface's ${OUT_SURFACE_MEALS} and one for each ${OUT_BLOCKS_PER_MEAL} blocks of the way back). Go ${outNext(r)}.`;
}

/** For the tests: forgets the latch. */
export function forgetOutLatch(bot: Bot): void {
  latches.delete(bot);
}

// ---- 19j: the food for the way back in -------------------------------------------------------------------------------
// z19b-s2 and z19d-s5 (snapshot of e8efd24d) reached the 8 h stage cut short of the rods and the pearls, some 77 % of their
// time in the overworld (docs/phases/19j.md). The words that sent them for food named the gate's 16 (netherKit.ts KIT_FOOD,
// the owner's word of 6o) and "come back with more than" the mark, and the model gathered to the gate: z19b-s2's cage was
// 680 blocks from its portal (the mark there 14.5); it went in with 16 to 18 five times (118 to 297 min), came to the cage
// with 13 or 14, under the mark, and the cage refused ("only 13 meals: 14.5 are kept for the way out and back to the
// portal"): no rod after 98 min. z19d-s5's forest lay 441 blocks off (the mark 11.5): one pearl a trip, then FOOD OUT; in
// with 16 at 457 min, FOOD OUT at once. The owner (2026-12-04) has not decided whether a gate follows the distance: words
// only, the gate stays 16. So the lines that send the bot for food name what going back to the work wants carried in:
// - the mark there (netherOutMark), to get back out;
// - the way to it at the mark's own rate, a meal each OUT_BLOCKS_PER_MEAL (z19b-s2's walks in ate 2 to 4 over 600 to 720
//   blocks: the rate keeps a margin);
// - the work left: the cage about CAGE_MEALS_PER_ROD a rod short (z19a-s1 and z19d-s5 17 meals for 7 rods, z19b-s2 8 for 4),
//   the pearl hunt about HUNT_MEALS_PER_PEARL a pearl short of the 14 while under the 12 (z19a-s1 13 for 14, z19g-s8 11.2
//   for 5 and 17.6 for 9);
// at most mc.gatherFood's own 64 (GATHER_MEALS); none said when the gate's 16 cover it. The work's place is where the latest
// visit's meals went under the mark, the farthest from its portal (the cage's stop or refusal, the hunt's, a search's, the
// observation's: all read outReadingOf): what the bot goes back to. Kept past the visit (the overworld's words read it),
// a new visit's first stop takes its place.
// Read by the FOOD OUT line and the searches' next (outNext), the cage's stop and refusal (blazeCage.ts cageFoodNext), the
// pearl hunt's next (pearlHunt.ts nextOf), the kit's refusal and the PORTAL line (netherKit.ts with kitAheadOf,
// deathWatch.ts), mc.gatherFood's next words (gatherFood.ts nextWords). The knob `foodAheadKnobs.words` (FOOD_AHEAD=off:
// the line's words); `foodAheadKnobs.gate` (FOOD_AHEAD_GATE=on; off, the default: the owner's to decide) makes the kit's
// gate want the number too.

/** 19j: `words`, the meals going back wants named (the default; off: the line); `gate`, the kit's gate wants them too (off). */
export const foodAheadKnobs: { words: boolean; gate: boolean } = { words: process.env.FOOD_AHEAD !== "off", gate: process.env.FOOD_AHEAD_GATE === "on" };

/** 19j: the cage's use, meals a rod short (z19a-s1 and z19d-s5: 17 for 7; z19b-s2: 8 for 4). */
export const CAGE_MEALS_PER_ROD = 2.5;
/** 19j: the pearl hunt's use, meals a pearl short of the 14 (z19a-s1: 13 for 14; z19g-s8: 11.2 for 5, 17.6 for 9). */
export const HUNT_MEALS_PER_PEARL = 1.5;

/** 19j: what going back to the work left in the Nether wants carried in at the portal, and of what. */
export interface FoodAhead {
  /** The meals to carry in, a whole number: mark + wayMeals + work, at most GATHER_MEALS. */
  need: number;
  /** The flat way from the visit's portal to where its meals went under the mark (the farthest). */
  way: number;
  /** The mark there, the meals of the way to it, the work's. */
  mark: number;
  wayMeals: number;
  work: number;
  /** The rods short of RODS_WANTED, the pearls short of PEARLS_WANTED (none while 12 or more are carried). */
  rods: number;
  pearls: number;
  /** foodAheadKnobs.gate when it was read. */
  gate: boolean;
}

/** 19j: what going back to a work `way` blocks from the portal wants with `rods` and `pearls` carried; null when nothing is left there or the gate's 16 cover it. Pure. */
export function foodAheadFor(s: { way: number | null; rods: number; pearls: number }): FoodAhead | null {
  if (s.way === null || !Number.isFinite(s.way)) return null;
  const rods = Math.max(0, RODS_WANTED - s.rods);
  const pearls = Math.max(0, PEARLS_WANTED - s.pearls);
  if (rods === 0 && pearls === 0) return null;
  const way = Math.round(Math.max(0, s.way));
  const mark = netherOutMark(way);
  const wayMeals = roundMeals(way / OUT_BLOCKS_PER_MEAL);
  const work = roundMeals(rods * CAGE_MEALS_PER_ROD + pearls * HUNT_MEALS_PER_PEARL);
  const need = Math.min(GATHER_MEALS, Math.ceil(roundMeals(mark + wayMeals + work)));
  if (need <= KIT_FOOD) return null;
  return { need, way, mark, wayMeals, work, rods, pearls, gate: foodAheadKnobs.gate };
}

const stops = new WeakMap<Bot, { visit: number; way: number }>();

/** 19j: a reading under the mark: the latest visit's farthest kept. */
function keepStop(bot: Bot, visit: number, way: number): void {
  const was = stops.get(bot);
  if (!was || was.visit !== visit || was.way < way) stops.set(bot, { visit, way });
}

/** 19j: what going back to the latest visit's work wants now (the rods and the pearls carried, eyes and powder counted), in any dimension; null with the knob off or none known. */
export function foodAheadNow(bot: Bot): FoodAhead | null {
  if (!foodAheadKnobs.words) return null;
  const stop = stops.get(bot);
  if (!stop) return null;
  const inv = countInventory(bot.inventory.slots);
  return foodAheadFor({ way: stop.way, rods: (inv.blaze_rod ?? 0) + Math.floor((inv.blaze_powder ?? 0) / 2), pearls: (inv.ender_pearl ?? 0) + (inv.ender_eye ?? 0) });
}

/** For the tests: forgets the work's place. */
export function forgetFoodAhead(bot: Bot): void {
  stops.delete(bot);
}

/** 19j: what is still to get, in words: "3 rods and 14 pearls", "10 pearls". */
function shortOf(a: Pick<FoodAhead, "rods" | "pearls">): string {
  return [a.rods > 0 ? `${a.rods} rod${a.rods === 1 ? "" : "s"}` : "", a.pearls > 0 ? `${a.pearls} pearl${a.pearls === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ");
}

/** 19j: what the rods and the pearls are, in words: "the rods and pearls", "the pearls". */
function workOf(a: Pick<FoodAhead, "rods" | "pearls">): string {
  return a.rods > 0 && a.pearls > 0 ? "the rods and pearls" : a.rods > 0 ? "the rods" : "the pearls";
}

/** 19j: the overworld's words (the kit, the PORTAL line, mc.gatherFood's next): what going back takes carried in. Pure. */
export function aheadWords(a: FoodAhead): string {
  return `going back for the ${shortOf(a)} still to get (${a.way} blocks from the Nether portal) takes about ${a.need} meals carried in: ${a.mark} to get back out from there, ${a.wayMeals} for the way to it, about ${a.work} for ${workOf(a)}; with the gate's ${KIT_FOOD} the food runs out before them`;
}

/**
 * 19j: the Nether's words at a stop for food (FOOD OUT, the searches, the cage, the hunt), after the call they name: the call
 * with no meals given (mc.gatherFood's own 64, the owner's stock) and the number as the least (the series: named alone it
 * was asked for as it stood, 45 where the line had asked 64). Pure.
 */
export function aheadBackWords(a: FoodAhead): string {
  return `with no meals given (it goes on to ${GATHER_MEALS}), about ${a.need} at the least before you come back for the ${shortOf(a)} still to get (${a.way} blocks from the portal: ${a.mark} to get back out from there, ${a.wayMeals} for the way in, about ${a.work} for ${workOf(a)}; with the gate's ${KIT_FOOD} the food runs out before them)`;
}

/** 19j: the kit's view of it (netherKit.ts: no import of this file there, it is read at load), or null. Pure. */
export function kitAheadOf(a: FoodAhead | null | undefined): KitFoodAhead | null {
  return a ? { need: a.need, words: aheadWords(a), gate: a.gate } : null;
}
