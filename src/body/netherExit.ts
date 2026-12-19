import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { countMeals } from "../core/meals";
import { pearlsOf, rodsOf } from "../core/runItems";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { isEndRun } from "./bowLock";
import { fortressToWalk } from "./fortressSight";
import { compassDirection } from "./hearing";
import { kitViewOf, type KitView } from "./netherKit";
import { PEARLS_WANTED, RODS_WANTED, nearestToHunt } from "./warpedForest";
import { woodReserve } from "./woodReserve";
import { OUT_BLOCKS_PER_MEAL, OUT_SURFACE_MEALS, outLatched } from "./netherOut";

// ---- 13h, the owner's word (2026-11-28): "Portal refused" -------------------------------------------------
// z11z-s3 (line c3278ab, server 3, 125.4 min): hoglins pushed the bot off the warped forest again and again (6 off_the_rim,
// 2 flee_group, 2 defend); then the model walked to its portal and went out with mc.enterPortal, 0 of 7 rods and 6 of 12
// pearls, the kit and food fine. 12o's word came only in the result, after the trip. The owner chose the refusal: out of
// the Nether by mc.enterPortal is refused while the Nether's step is open (rods or pearls short, counted as the stage
// counter counts them) and the kit and food are fine; the refusal says what to do instead. Out as before with the step
// done, or with the food or the gear used up (what the Nether cannot give back). His explicit exception to "no new locks
// or refusals", for this one case. Into the Nether, and the End's portals, as before. Only in the End run (bowLock.ts
// isEndRun: a task whose ask names the dragon, brain/endRun.ts), whose step the Nether's rods and pearls are: a task that is
// only the rods ("bring 6 blaze rods back to the overworld") or anything else goes out as before.

/**
 * The meals kept for the way back: the cage leaves at 6 (8x), the pearl hunt and the pearl reminder too (warpedForest.ts
 * OUT_MEALS); at or under it the food is used up and the way out is open. 14h: and under the mark of the way back that the
 * visit's meals went under (netherOut.ts: 6 and one for each 80 blocks to the portal, latched), however near the portal.
 */
export const EXIT_FOOD_RESERVE = 6;

/**
 * old5 (docs/phases/old5.md; reflexes.ts tick): standing in a nether portal in the Nether while the way out is refused cuts
 * the reaction under way (but what saves a life), out_of_portal next, as a portal in the overworld without the full set
 * cuts it (6a). netherExit13h.itest.ts's "pushed": 20f3's leg_logs (the End run's Nether stems, 2026-12-04) began at the
 * reflexes' start, the bot was put into the portal under it, and the chore held it there: through to the overworld with
 * the step open, or walked out by the chore with no out_of_portal. `cut` false is the line.
 */
export const portalOutKnobs = { cut: true };

const SWORD_TIER: Record<string, number> = { wooden_sword: 1, golden_sword: 1, stone_sword: 2, copper_sword: 2, iron_sword: 3, diamond_sword: 4, netherite_sword: 5 };
const IRON_OR_BETTER = /^(iron|diamond|netherite)_(chestplate|leggings|boots)$/;
/** The stone of a stone tool: cobblestone, blackstone, cobbled deepslate. */
const TOOL_STONE = /^(cobblestone|blackstone|cobbled_deepslate)$/;

export interface ExitReading {
  dimension: string;
  rods: number;
  pearls: number;
  meals: number;
  /** The chest, legs and feet of iron or better worn (the head is none of it: the golden helmet is made in the Nether, 11s). */
  armourWorn: boolean;
  shields: number;
  /** Iron enough for a shield (an ingot; a block, 9 nuggets, or raw iron with fuel to smelt it). */
  ironForShield: boolean;
  pickaxes: number;
  /** A pickaxe made of what is carried (wood, or stone and wood for the sticks). */
  pickaxeFromCarried: boolean;
  /** A warped forest known on this visit (its stems make planks, sticks and a pickaxe by hand). */
  forestKnown: boolean;
  /** The best sword's tier (2: stone). */
  swordTier: number;
  /** A stone or better sword made of what is carried. */
  swordFromCarried: boolean;
  /**
   * 14h (netherOut.ts outLatched): the mark of the way back this visit's meals went under, while they are under it; the
   * food's exception then, not only at the portal's own reserve (the bot that came back from 460 blocks with 9 meals of
   * a mark of 11.8 goes out). Absent or null: none.
   */
  outMark?: number | null;
}

/** What the reading counts of what is carried: planks' worth as the wood reserve counts it, sticks, tool stone. */
function woodOf(items: Record<string, number>): { planks: number; sticks: number; stone: number } {
  let stone = 0;
  for (const [name, n] of Object.entries(items)) if (TOOL_STONE.test(name)) stone += n;
  // woodReserve.ts: a log, a wood block or a stem 4 planks, a bamboo block 2, planks 1 (a mushroom stem none).
  return { planks: woodReserve(items).planks, sticks: items.stick ?? 0, stone };
}

/** The reading of the bot's kit for the way out (pure but for the arguments). */
export function exitReadingOf(view: KitView, dimension: string, forestKnown: boolean): ExitReading {
  const items = view.items;
  const count = (test: (n: string) => boolean): number => Object.entries(items).reduce((n, [name, c]) => n + (test(name) ? c : 0), 0);
  const { planks, sticks, stone } = woodOf(items);
  // Sticks from planks: 2 planks make 4.
  const sticksAvailable = (needPlanksForHead: number): number => sticks + Math.max(0, Math.floor((planks - needPlanksForHead) / 2)) * 4;
  const fuel = count((n) => n === "coal" || n === "charcoal" || n === "coal_block") > 0;
  const ironForShield = (items.iron_ingot ?? 0) > 0 || (items.iron_block ?? 0) > 0 || (items.iron_nugget ?? 0) >= 9 || ((items.raw_iron ?? 0) > 0 && fuel);
  const pickaxeFromCarried = (planks >= 3 && sticksAvailable(3) >= 2) || (stone >= 3 && sticksAvailable(0) >= 2);
  const swordFromCarried = stone >= 2 && sticksAvailable(0) >= 1;
  return {
    dimension,
    rods: rodsOf(items),
    pearls: pearlsOf(items),
    meals: countMeals(items),
    armourWorn: (["chest", "legs", "feet"] as const).every((slot) => !!view.worn[slot] && IRON_OR_BETTER.test(view.worn[slot]!)),
    shields: items.shield ?? 0,
    ironForShield,
    pickaxes: count((n) => n.endsWith("_pickaxe")),
    pickaxeFromCarried,
    forestKnown,
    swordTier: Object.keys(items).reduce((best, n) => Math.max(best, SWORD_TIER[n] ?? 0), 0),
    swordFromCarried
  };
}

/** The Nether's step open: rods under 7 or pearls under 14 (12 before pearl1; the stage counter's counting: powder and eyes count back). */
export function stepOpen(r: Pick<ExitReading, "rods" | "pearls">): boolean {
  return r.rods < RODS_WANTED || r.pearls < PEARLS_WANTED;
}

/**
 * What is used up that the Nether cannot give back, or null when the kit and food are fine: the food at or under the
 * reserve; the armour (iron or better, worn); no shield and no iron for one; no pickaxe, nothing carried to make one and no
 * forest known for its stems; no stone or better sword and nothing carried to make one. A shield, a pickaxe or a sword
 * that can be made here is no reason to go (the refusal says to make it). Pure.
 */
export function usedUp(r: ExitReading): string | null {
  if (r.meals <= EXIT_FOOD_RESERVE) return `${Math.round(r.meals * 10) / 10} meals, at or under the reserve of ${EXIT_FOOD_RESERVE}`;
  if (r.outMark !== undefined && r.outMark !== null && r.meals < r.outMark) return `${Math.round(r.meals * 10) / 10} meals, under the mark of ${r.outMark} for the way back`;
  if (!r.armourWorn) return "the iron chestplate, leggings or boots no longer worn";
  if (r.shields === 0 && !r.ironForShield) return "no shield and no iron for one";
  if (r.pickaxes === 0 && !r.pickaxeFromCarried && !r.forestKnown) return "no pickaxe and nothing to make one";
  if (r.swordTier < 2 && !r.swordFromCarried) return "no stone or better sword and nothing to make one";
  return null;
}

/** Whether mc.enterPortal out of the Nether is refused: in the Nether, the step open, nothing used up. Pure. */
export function exitRefused(r: ExitReading): boolean {
  return r.dimension === "the_nether" && stepOpen(r) && usedUp(r) === null;
}

/** A place known, in words from `here`. */
export interface KnownPlace {
  at: Vec3Like;
  distance: number;
  direction: string;
}

/** The refusal's words (pure, for the tests): what is open, where to go for it, what to do about what blocks the way. */
export function exitRefusalText(r: ExitReading, known: { fortress: KnownPlace | null; forest: KnownPlace | null }): string {
  const where = (p: KnownPlace): string => `at (${p.at.x}, ${p.at.y}, ${p.at.z}), ${Math.round(p.distance)} blocks ${p.direction} of here`;
  const rods = Math.round(r.rods * 10) / 10;
  const open = [rods < RODS_WANTED ? `blaze rods ${rods} of ${RODS_WANTED}` : null, r.pearls < PEARLS_WANTED ? `ender pearls ${r.pearls} of ${PEARLS_WANTED}` : null].filter(Boolean).join(", ");
  const todo: string[] = [];
  if (rods < RODS_WANTED) {
    todo.push(
      known.fortress
        ? `the rods: the fortress seen ${where(known.fortress)}: return await mc.findFortress({ maxSeconds: 560 }) walks back to it, then mc.blazeCage({ rods: ${RODS_WANTED} }) (programs of timeout_seconds 600)`
        : "the rods: return await mc.findFortress({ maxSeconds: 560 }) in a program of timeout_seconds 600, again while its stoppedBecause is \"time\", then mc.blazeCage"
    );
  }
  if (r.pearls < PEARLS_WANTED) {
    todo.push(
      known.forest
        ? `the pearls: the warped forest seen ${where(known.forest)}: return await mc.pearlHunt() in a program of timeout_seconds 600 (it goes there and fights the endermen one at a time)`
        : "the pearls: return await mc.pearlHunt() in a program of timeout_seconds 600 (it searches for a warped forest itself)"
    );
  }
  const make: string[] = [];
  if (r.shields === 0) make.push("a shield (6 planks of the stems and 1 iron ingot)");
  if (r.pickaxes === 0) make.push(r.pickaxeFromCarried ? "a pickaxe of what you carry" : "a pickaxe of the forest's stems (break them by hand: planks and sticks)");
  if (r.swordTier < 2) make.push("a stone sword of blackstone or cobblestone");
  return [
    `Not out of the Nether: its work is open (${open}) and the kit and food are fine (${Math.round(r.meals * 10) / 10} meals); the owner's rule: danger is no reason to leave the Nether (a scare, a fall, mobs, hoglins pushing you off a ledge).`,
    `Do instead: ${todo.join("; ")}.`,
    `What blocks the way is gone round or fought: a way round it (the long way, a bridge over the lava, another approach to the forest away from the rim it holds), or the fight one at a time in the full kit by the shield rule (a hoglin: mc.attack it alone, the shield up until its blow, the sword at once after; away from a deadly edge first, the body keeps off one with a hoglin coming); from a group the body runs by itself, then go on.`,
    make.length ? `Make first, here: ${make.join("; ")}.` : "",
    `The way out stays open for the work done (${RODS_WANTED} rods and ${PEARLS_WANTED} pearls) and for what the Nether cannot give back: the food down to ${EXIT_FOOD_RESERVE} meals or under the mark of the way back (${OUT_SURFACE_MEALS} and one for each ${OUT_BLOCKS_PER_MEAL} blocks to the portal), the iron armour gone, no shield and no iron for one, no pickaxe and nothing to make one.`
  ]
    .filter(Boolean)
    .join(" ");
}

/** 13h: the reading of the way out when it is refused now (the End run, the Nether, the step open, nothing used up), else null. */
function heldReading(bot: Bot): ExitReading | null {
  if (!bot.entity || !isEndRun(bot)) return null;
  const dimension = normalizeDimension(bot.game?.dimension);
  if (dimension !== "the_nether") return null;
  let reading = exitReadingOf(kitViewOf(bot), dimension, false);
  if (!stepOpen(reading)) return null;
  // A known forest counts only for a pickaxe neither carried nor makeable of what is carried: looked up only then.
  if (reading.pickaxes === 0 && !reading.pickaxeFromCarried) reading = { ...reading, forestKnown: !!nearestToHunt(bot) };
  // 14h: the food's exception at the mark of the way back, latched for the visit (netherOut.ts).
  const out = outLatched(bot);
  if (out) reading = { ...reading, outMark: out.mark };
  return exitRefused(reading) ? reading : null;
}

/** How long a reading of the hold is kept for the walks' rule (the pathfinder asks for every cell it weighs). */
export const EXIT_HELD_MS = 500;
const held = new WeakMap<object, { at: number; dimension: string; held: boolean }>();

/**
 * 13h: whether the way out of the Nether is refused now, read again at most every EXIT_HELD_MS (at once in another
 * dimension, and on every mc.enterPortal: exitRefusalOf). For the walks (shutPortalsWhileHeld).
 */
export function exitHeld(bot: Bot, now = Date.now()): boolean {
  const dimension = String(bot.game?.dimension ?? "");
  const kept = held.get(bot);
  if (kept && kept.dimension === dimension && now - kept.at < EXIT_HELD_MS) return kept.held;
  const value = heldReading(bot) !== null;
  held.set(bot, { at: now, dimension, held: value });
  return value;
}

/** 13h: the refusal for mc.enterPortal out of the Nether now, or null (the way out open; never outside the End run). */
export function exitRefusalOf(bot: Bot): string | null {
  const reading = heldReading(bot);
  held.set(bot, { at: Date.now(), dimension: String(bot.game?.dimension ?? ""), held: reading !== null });
  if (!reading || !bot.entity) return null;
  const here = bot.entity.position;
  const forest = nearestToHunt(bot);
  const flat = (p: Vec3Like): number => Math.hypot(p.x - here.x, p.z - here.z);
  // The fortress mc.findFortress walks back to (seen on this visit, not left, within its reach).
  const fortress = fortressToWalk(bot);
  return exitRefusalText(reading, {
    fortress: fortress ? { at: fortress.at, distance: flat(fortress.at), direction: compassDirection(here, fortress.at) } : null,
    forest: forest ? { at: forest.at, distance: flat(forest.at), direction: compassDirection(here, forest.at) } : null
  });
}

/**
 * 13h, the coordinator's word on the owner's "Portal refused": while the way out is refused, no walk takes the bot
 * through a nether portal either. Its cells are blocks the walks avoid then (the pathfinder's blocksToAvoid: no cell to
 * stand in; never broken, the game's portal is no block to dig): every copy of the movements (Object.assign) shares the
 * set, so mc.goTo's walk, the reflexes' and every skill's keep out of them. As before once the hold ends.
 */
export function shutPortalsWhileHeld(bot: Bot, movements: { blocksToAvoid: Set<number> }): void {
  const portal = bot.registry.blocksByName.nether_portal?.id;
  if (portal === undefined) return;
  const avoid = movements.blocksToAvoid as Set<number> & { has(id: number): boolean };
  const has = avoid.has.bind(avoid);
  avoid.has = (id: number): boolean => has(id) || (id === portal && exitHeld(bot));
}

/**
 * 13h: mc.goTo into a nether portal's cell (range under 1) while the way out is refused: the refusal's words (the walk
 * would find no way in: the cells are avoided), else null.
 */
export function goToPortalRefusal(bot: Bot, target: unknown, range: number): string | null {
  if (range >= 1 || !target || typeof target !== "object") return null;
  const t = target as Partial<Vec3Like>;
  if (typeof t.x !== "number" || typeof t.y !== "number" || typeof t.z !== "number") return null;
  if (bot.blockAt(new Vec3(Math.floor(t.x), Math.floor(t.y), Math.floor(t.z)))?.name !== "nether_portal") return null;
  return exitRefusalOf(bot);
}
