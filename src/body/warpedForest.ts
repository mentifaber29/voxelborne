// Round 7t: the warped forests the bot has seen in the Nether, the portal it came in by, and the reminder at that
// portal. The owner, 2026-11-22 (translated), after the best run's breakdown (z1o-open-s7: 7 rods at 54 min, back in
// the overworld at 55 with no pearl, then 172 minutes there for one): "Yes, get the pearls directly in the Nether as
// well." The pearls come from a warped forest's endermen (pearlHunt.ts); this file keeps what the hunt and the way
// out need to know of it:
// - where warped forest blocks were seen (the eyes' look every few seconds in the Nether, the profile's findBlocks:
//   in sight in the vanilla profile, through walls in the open one; the F3 line's biome where the bot stands), a
//   point for each 24 blocks, nearest first;
// - the nether portal the bot came into the Nether by (mc.enterPortal's arrival), the hunt's way back;
// - mc.enterPortal out of the Nether with the rods and under 14 pearls (12 before pearl1): said once per visit, with where the last
//   forest was seen and the call that hunts there. Never when the bot must get out: low health, few meals, a
//   weapon or armour short, a mob on it.
// Round 9g, the owner's word (2026-11-24, translated): "in the Nether part he should farm the pearls directly when he
// finds a warped forest ... it makes no sense to walk away from there to find rods first", and made clear the same day:
// "not pearls first, but what is found first: if it is a fortress, the fortress with the blaze rods; if in the search
// for a fortress (which is still the task on entering the Nether) he finds a warped forest, he should collect the
// pearls first." z7b-s6 met three forests at 174 to 178 min with no rod and no pearl and walked on past them in
// mc.findFortress. So: the fortress search stops for a forest met in it while the pearls are short and no fortress was
// found on this visit (forestToStopFor; forestFirst.ts), unless the bot must get out (7t's mustGoOut); the observation's
// WARPED FOREST line says so while that forest is at hand; nothing sends the bot to a forest it is not at (a forest
// only remembered is the 7t hunt's, after the rods). A forest a hunt has worked (its call ended other than for its
// time) is not called again on this visit.
// Round pearl1, the owner's word (2026-12-15, translated): "he should collect at least 14 pearls: 14 stands there as the
// target, but the least is only 12 now." tobycm7-18 left the Nether with 12, lost two eyes to throws below ground and
// stood at the end portal's 12 empty frames with 10. The least is the target now, 14 pearls and 7 rods: the reminder, the
// exit's word and the hunt's way back wait for both (docs/phases/pearl1.md).
import type { Bot } from "mineflayer";
import { countMeals } from "../core/meals";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { biomeAt } from "./biome";
import { unarmedFor } from "./endermen";
import { compassDirection } from "./hearing";
import { nearbyEntities } from "./observe";
import { inSightOnly, perceivedFindBlocks, perceptionOf } from "./perception";
import { sectionsThatMayHold } from "./findBlocks";
import { blockInSight, cachedVisibleSurface, eyePosition, viewDistance, visibleSurfaceOf } from "./sight";
import { recentHits } from "./threats";
import { toolWear } from "./tools";

/** The blocks that make a warped forest seen from afar: its nylium floor, its stems, its wart canopy. */
export const WARPED_BLOCKS: ReadonlySet<string> = new Set(["warped_nylium", "warped_stem", "warped_wart_block"]);
/** The biome's name as the F3 line has it. */
export const WARPED_BIOME = "warped_forest";
/** The pearls the run wants, the least too (the owner: 14; 12 the least until pearl1; the pack "stronghold" counts them). */
export const PEARLS_WANTED = 14;
/** A sighting this near one kept already is that one (a forest's teal is seen from many places). */
export const SAME_FOREST = 24;
/** How often the eyes look for one, at the least (longer when a look costs more: 50 times its time). */
export const WARPED_LOOK_MS = 4000;
/** The look's reach (the Nether's fog hides all beyond about 80). */
export const WARPED_LOOK_RANGE = 96;
/** 9g: the rods the run wants, the least too (the pack "nether": 7; 6 the least until pearl1). The reminder and the hunt's
 * way back wait for them: with fewer the Nether's first work is not done, and the way out is the model's. */
export const RODS_WANTED = 7;
/** 9g: a forest seen this near across is at hand (the look's own reach: one just seen): mc.findFortress stops for it. */
export const FOREST_AT_HAND = WARPED_LOOK_RANGE;
/** The reminder is not said when the bot must get out: health under this, ... */
export const OUT_HEALTH = 14;
/** ...fewer meals than this (the hunt keeps PEARL_MEALS_FLOOR for the way back), ... */
export const OUT_MEALS = 6;
/** ...or a mob within this, or one that hit it in the last 10 s. */
const OUT_MOB_NEAR = 10;
const OUT_HIT_MS = 10_000;
/** A sword with fewer uses left than this, and no other stone or better: worn down (the hunt makes a stone one, or stops; the reminder lets the bot out). */
export const SWORD_LOW = 20;
const SWORD = /^(netherite|diamond|iron|stone|copper)_sword$/;

/** The best stone or better sword's uses left when it is worn down (fewer than SWORD_LOW) and no other is carried: why, else null. Pure. */
export function swordLowOf(wear: Array<{ name: string; usesLeft: number }>): string | null {
  const swords = wear.filter((w) => SWORD.test(w.name)).sort((a, b) => b.usesLeft - a.usesLeft);
  if (swords.length === 0) return null;
  if (swords[0].usesLeft >= SWORD_LOW) return null;
  return `the ${swords[0].name} has ${swords[0].usesLeft} uses left`;
}

export interface WarpedSighting {
  /** A warped block seen (a floor of nylium when one was). */
  at: Vec3Like;
  block: string;
  /** Where the bot was when it saw it, and when (epoch ms; the latest look); when first seen (10a). */
  from: Vec3Like;
  seenAt: number;
  firstSeen?: number;
  /** The hunt walked there and found no way, this many times. */
  failed?: number;
  /** 11t: when a walk there last failed without getting anywhere (epoch ms): the forest round it is set aside SET_ASIDE_MS. */
  failedAt?: number;
  /** 10a: judged from within FOREST_SPAN (judgeForestHere): the forest's blocks in sight round there, and whether that is a forest. */
  judged?: ForestJudgement;
}

/** 10a: what a look round from in or by a forest made of it: its blocks in sight within FOREST_SPAN, and whether that is a forest. */
export interface ForestJudgement {
  blocks: number;
  forest: boolean;
}

interface Book {
  sightings: WarpedSighting[];
  /** The portal of the latest arrival in the Nether, and the visit's number (each arrival is a new one). */
  portal: Vec3Like | null;
  visit: number;
  /** The visit the reminder was said in. */
  remindedIn: number;
  /** 12o: the visit the exit's word (exitWordText) was said in. */
  exitSaidIn?: number;
  /** 9g: the visit a fortress was found in (mc.findFortress): then the rods first, no stop for a forest. */
  fortressIn: number;
  /**
   * 9g: this visit's places a fortress search was stopped at (told) and a hunt walked before it ended other than for its
   * time (hunted). A forest within FOREST_AT_HAND of one is that forest: a part of it seen later (a sighting each 24
   * blocks) is not called again (the server's flow case: two more stops in the same forest after its hunt).
   */
  marks: { visit: number; told: Vec3Like[]; hunted: Vec3Like[]; barren: Array<{ at: Vec3Like; since: number; minutes: number }> };
  watching: boolean;
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) {
    books.set(bot, (book = { sightings: [], portal: null, visit: 0, remindedIn: -1, fortressIn: -1, marks: { visit: 0, told: [], hunted: [], barren: [] }, watching: false }));
    // A death ends the visit: the respawn is in the overworld (or at an anchor), the reminder new with the next one.
    if (typeof bot.on === "function") {
      bot.on("death", () => {
        book!.visit += 1;
      });
    }
  }
  return book;
}

const flat = (a: Vec3Like, b: Vec3Like): number => Math.hypot(a.x - b.x, a.z - b.z);
const cell = (p: Vec3Like): Vec3Like => ({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });

/** For the trace (runner.ts "warped_seen"): a forest seen for the first time. Nothing in the body reads it. */
function tell(bot: Bot, data: Record<string, unknown>): void {
  try {
    (bot.emit as (event: string, data: unknown) => boolean)("warped_seen", data);
  } catch {
    // a listener's trouble is not the watcher's
  }
}

/**
 * Notes a warped block seen at `at` from `from`: a new sighting when none is within SAME_FOREST, else the one there
 * seen again (a nylium floor kept over a stem or a canopy, which the bot cannot stand on). Pure on the book.
 */
export function addSighting(list: WarpedSighting[], at: Vec3Like, block: string, from: Vec3Like, now = Date.now(), max = 32): WarpedSighting | null {
  const same = list.find((s) => flat(s.at, at) <= SAME_FOREST);
  if (same) {
    same.seenAt = now;
    same.from = cell(from);
    if (same.block !== "warped_nylium" && block === "warped_nylium") {
      same.at = cell(at);
      same.block = block;
    }
    return null;
  }
  const added: WarpedSighting = { at: cell(at), block, from: cell(from), seenAt: now, firstSeen: now };
  list.push(added);
  if (list.length > max) list.splice(0, list.length - max);
  return added;
}

/** Notes a warped block the bot sees (the watcher, the hunt's own looks). Only in the Nether. */
export function noteWarped(bot: Bot, at: Vec3Like, block: string): void {
  if (normalizeDimension(bot.game?.dimension) !== "the_nether" || !bot.entity) return;
  const book = bookOf(bot);
  const added = addSighting(book.sightings, at, block, bot.entity.position);
  if (added) tell(bot, { at: added.at, block, from: added.from, distance: Math.round(flat(added.at, bot.entity.position)) });
}

/**
 * 11x (--resume): the forests an earlier run's eyes saw (its trace's warped_seen), kept again as they were seen (where
 * from, when), in any dimension and told to no one. The number kept as new sightings.
 */
export function restoreWarped(bot: Bot, seen: ReadonlyArray<{ at: Vec3Like; block: string; from?: Vec3Like | null; seenAt?: number | null }>): number {
  const book = bookOf(bot);
  let kept = 0;
  for (const s of seen) if (addSighting(book.sightings, s.at, s.block, s.from ?? s.at, s.seenAt ?? Date.now())) kept++;
  return kept;
}

/** The forests seen, nearest to `from` first; those the hunt found no way to (twice) last. */
export function warpedSightings(bot: Bot, from: Vec3Like = bot.entity.position): WarpedSighting[] {
  return [...bookOf(bot).sightings].sort((a, b) => ((a.failed ?? 0) >= 2 ? 1 : 0) - ((b.failed ?? 0) >= 2 ? 1 : 0) || flat(a.at, from) - flat(b.at, from));
}

/** The nearest forest seen, or null. */
export function nearestWarped(bot: Bot, from?: Vec3Like): WarpedSighting | null {
  return warpedSightings(bot, from)[0] ?? null;
}

/** The hunt found no way to this sighting. */
export function sightingFailed(bot: Bot, at: Vec3Like): void {
  const s = bookOf(bot).sightings.find((x) => flat(x.at, at) <= SAME_FOREST);
  if (s) s.failed = (s.failed ?? 0) + 1;
}

/**
 * 11t (z11c-s2, 238 to 243 min: walks to (-2294, 33, 1972) twice, then to (-2323, 33, 1983) and (-2356, 45, 1994), the same
 * forest, each "unreachable" or cut by the standstill watch where it began): a walk to a forest that failed without getting
 * anywhere sets it aside a while: the sightings within FOREST_SPAN of it (one forest) are no target for SET_ASIDE_MS. Its
 * count (sightingFailed) as before.
 */
export const SET_ASIDE_MS = 180_000;

export function forestSetAside(bot: Bot, at: Vec3Like, now = Date.now()): void {
  sightingFailed(bot, at);
  for (const s of bookOf(bot).sightings) if (flat(s.at, at) <= FOREST_SPAN) s.failedAt = now;
}

/** 11t: a sighting set aside now (forestSetAside). */
export function setAside(s: WarpedSighting, now = Date.now()): boolean {
  return s.failedAt !== undefined && now - s.failedAt < SET_ASIDE_MS;
}

/** One look for warped blocks from where the bot stands (the profile's findBlocks), and the biome at its feet. */
export function lookForWarped(bot: Bot, cheap = false): WarpedSighting | null {
  if (normalizeDimension(bot.game?.dimension) !== "the_nether" || !bot.entity) return null;
  const feet = bot.entity.position.floored();
  const biome = biomeAt(bot, feet);
  // The F3 line names the biome the bot stands in, as a player's screen does: in one, the forest is here.
  if (biome === WARPED_BIOME) noteWarped(bot, { x: feet.x, y: feet.y - 1, z: feet.z }, bot.blockAt(feet.offset(0, -1, 0))?.name ?? "warped_nylium");
  if (cheap && inSightOnly(perceptionOf(bot))) {
    // The watcher in the vanilla profile: no rays of its own, only a look round the eyes made for something else in the
    // last 3 s (the searches', the views'). Its own look, the vanilla findBlocks over a forest out of sight behind the
    // rock, cost the event loop enough to make mc.findSpawner's walks fail (spawnerSearch.itest's side start, 2 of 2;
    // the line 2 of 2 found).
    const cells = cachedVisibleSurface(bot, Math.min(viewDistance(bot), WARPED_LOOK_RANGE));
    if (cells) {
      const states = bot.registry.blocksByStateId;
      const eye = bot.entity.position;
      let best: { c: Vec3Like; name: string; d: number } | null = null;
      for (const c of cells.values()) {
        const name = states[c.stateId]?.name;
        if (!name || !WARPED_BLOCKS.has(name)) continue;
        const d = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z);
        if (!best || (name === "warped_nylium" && best.name !== "warped_nylium") || (d < best.d && (name === "warped_nylium") === (best.name === "warped_nylium"))) best = { c, name, d };
      }
      if (best) noteWarped(bot, best.c, best.name);
    }
    return nearestWarped(bot);
  }
  const found = perceivedFindBlocks(bot, "warped_nylium", { maxDistance: WARPED_LOOK_RANGE, count: 1 })[0] ?? (cheap ? undefined : perceivedFindBlocks(bot, "warped_wart_block", { maxDistance: WARPED_LOOK_RANGE, count: 1 })[0]);
  if (found) noteWarped(bot, found.position, found.name);
  return nearestWarped(bot);
}

/** 10a: the rays of the watcher's own look round for the forest's blocks (the fortress watcher's: about 2.6 degrees apart). */
const OWN_LOOK_RAYS = 6000;
const warpedStates = new WeakMap<object, Set<number>>();

/**
 * 10a: the watcher's own look in the in-sight profile when no look round of this moment is kept (lookForWarped's cheap
 * look found none to read): a look round for the forest's blocks alone (sight.ts visibleSurfaceOf: rays only into the
 * sections whose palette holds one, so nothing to pay with no forest near), up to the view distance; the nearest floor
 * of nylium seen, else the nearest of its blocks, noted. 7t's watcher read only a look round another program made in
 * the last 3 s (its own vanilla findBlocks had cost too much: the candidates' sight checks), so a forest passed on a
 * goTo, a fight or in a cage was kept only when the bot stood in its biome. The owner, 2026-11-24: a forest's own
 * blocks seen are to be recognised as the fortress's bricks are, whatever runs.
 */
export function lookForWarpedOwn(bot: Bot): WarpedSighting | null {
  if (normalizeDimension(bot.game?.dimension) !== "the_nether" || !bot.entity || !inSightOnly(perceptionOf(bot))) return null;
  const reach = Math.min(viewDistance(bot), WARPED_LOOK_RANGE);
  if (cachedVisibleSurface(bot, reach)) return null;
  const registry = bot.registry as unknown as object;
  let states = warpedStates.get(registry);
  if (!states) {
    states = new Set();
    for (const name of WARPED_BLOCKS) {
      const b = bot.registry.blocksByName[name] as unknown as { minStateId?: number; maxStateId?: number } | undefined;
      for (let id = b?.minStateId ?? 0; id <= (b?.maxStateId ?? -1); id++) states.add(id);
    }
    warpedStates.set(registry, states);
  }
  const wanted = (id: number): boolean => states!.has(id);
  const cells = visibleSurfaceOf(bot, reach, { key: "10a-warped", wanted, sections: (e, r) => sectionsThatMayHold(bot, wanted, e, r) }, OWN_LOOK_RAYS);
  const eye = eyePosition(bot);
  const names = bot.registry.blocksByStateId;
  let best: { c: Vec3Like; name: string; d: number } | null = null;
  for (const c of cells.values()) {
    const name = names[c.stateId]?.name ?? "";
    const d = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z);
    if (!best || (name === "warped_nylium" && best.name !== "warped_nylium") || (d < best.d && (name === "warped_nylium") === (best.name === "warped_nylium"))) best = { c, name, d };
  }
  if (best) noteWarped(bot, best.c, best.name);
  return best ? nearestWarped(bot) : null;
}

/** The watcher: in the Nether, a look every WARPED_LOOK_MS (longer when a look costs more). Install once (Body). */
export function watchWarpedForests(bot: Bot, everyMs = WARPED_LOOK_MS): void {
  const book = bookOf(bot);
  if (book.watching) return;
  book.watching = true;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const next = (ms: number): void => {
    if (stopped) return;
    timer = setTimeout(look, ms);
    timer.unref?.();
  };
  const look = (): void => {
    let cost = 0;
    try {
      if (bot.entity?.position && normalizeDimension(bot.game?.dimension) === "the_nether") {
        const t0 = Date.now();
        lookForWarped(bot, true);
        // 10a: in sight only, with no look round of the moment to read: its own look for the forest's blocks.
        lookForWarpedOwn(bot);
        cost = Date.now() - t0;
      }
    } catch {
      // a look that failed is no reason to stop looking
    }
    next(Math.max(everyMs, cost * 50));
  };
  bot.once?.("end", () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  });
  next(everyMs);
}

/** mc.enterPortal's arrival in the Nether: the portal (the hunt's way back) and a new visit. */
export function noteNetherArrival(bot: Bot, portal: Vec3Like): void {
  const book = bookOf(bot);
  book.portal = cell(portal);
  book.visit += 1;
}

/** The portal the bot came into the Nether by on this visit, or null (a start by teleport, a respawn). */
export function netherPortalOf(bot: Bot): Vec3Like | null {
  return bookOf(bot).portal;
}

/** 14h: the number of this visit to the Nether (each arrival and each death a new one), for what is kept a visit long (netherOut.ts). */
export function netherVisitOf(bot: Bot): number {
  return bookOf(bot).visit;
}

/** A portal found otherwise (the hunt's first call by a portal in sight): kept as this visit's. */
export function keepNetherPortal(bot: Bot, portal: Vec3Like): void {
  bookOf(bot).portal = cell(portal);
}

/** What the reminder weighs, from the bot (pearlReminder) or a test. */
export interface ReminderState {
  dimension: string;
  /** Ender pearls and eyes of ender carried (an eye was a pearl). */
  pearls: number;
  rods: number;
  meals: number;
  health: number;
  /** Why the bot is not armed for an enderman (endermen.ts unarmedFor), or null. */
  unarmed: string | null;
  /** The sword worn down (swordLowOf), or null. */
  swordLow?: string | null;
  /** A mob on the bot: one hostile within OUT_MOB_NEAR, or one that hit it lately; null when none. */
  mobOn: string | null;
  remindedThisVisit: boolean;
  /** The nearest forest seen and how far, which way from here. */
  forest: { at: Vec3Like; distance: number; direction: string } | null;
}

/** Whether the bot goes out at once (no reminder): the reason, or null. Pure. */
export function mustGoOut(s: Pick<ReminderState, "health" | "meals" | "unarmed" | "swordLow" | "mobOn">): string | null {
  if (s.health < OUT_HEALTH) return `health ${Math.round(s.health)}`;
  if (s.meals < OUT_MEALS) return `${s.meals} meals`;
  if (s.unarmed) return s.unarmed;
  if (s.swordLow) return s.swordLow;
  if (s.mobOn) return s.mobOn;
  return null;
}

/** The reminder's text, or null when none is due. Pure. */
export function reminderText(s: ReminderState): string | null {
  if (s.dimension !== "the_nether") return null;
  if (s.pearls >= PEARLS_WANTED || s.rods < RODS_WANTED || s.remindedThisVisit) return null;
  if (mustGoOut(s)) return null;
  const forest = s.forest
    ? `A warped forest was seen at (${s.forest.at.x}, ${s.forest.at.y}, ${s.forest.at.z}), ${Math.round(s.forest.distance)} blocks ${s.forest.direction} of here.`
    : "No warped forest seen yet: the hunt searches outward for one from here, through the open caverns as the fortress search does.";
  return `Not out of the Nether yet (said once on this visit; mc.enterPortal() again goes through): you carry ${s.pearls} ender pearl${s.pearls === 1 ? "" : "s"} of the run's ${PEARLS_WANTED}, and they come best from here, from a warped forest's endermen, not from the overworld's nights (the owner's word). ${forest} Get them now: return await mc.pearlHunt() in a program of timeout_seconds 600 (it goes to the forest, fights the endermen one at a time, eats, and comes back to this portal when it has ${PEARLS_WANTED}; call it again while its stoppedBecause is "time").`;
}

/** What the reminder and the forest call read of the bot: the pearls (eyes counted), the rods (powder halved), the meals, the health, the gear and a mob on it. */
function kitStateOf(bot: Bot, withMob = true): Pick<ForestState, "dimension" | "pearls" | "rods" | "meals" | "health" | "unarmed" | "swordLow" | "mobOn"> {
  const inventory = countInventory(bot.inventory.slots);
  const worn = [5, 6, 7, 8].map((slot) => bot.inventory.slots[slot]?.name ?? null);
  let mobOn: string | null = null;
  if (withMob) {
    const near = nearbyEntities(bot, { kind: "hostile", maxDistance: OUT_MOB_NEAR })[0];
    const hit = recentHits(bot, OUT_HIT_MS).find((h) => (bot.entities[h.id] as { type?: string } | undefined)?.type !== "player");
    mobOn = near ? `${near.name} ${Math.round(near.distance)} blocks away` : hit ? `hit by ${hit.name}` : null;
  }
  return {
    dimension: normalizeDimension(bot.game?.dimension),
    pearls: (inventory.ender_pearl ?? 0) + (inventory.ender_eye ?? 0),
    rods: (inventory.blaze_rod ?? 0) + Math.floor((inventory.blaze_powder ?? 0) / 2),
    meals: countMeals(inventory),
    health: bot.health,
    unarmed: unarmedFor(Object.keys(inventory), worn),
    swordLow: swordLowOf(toolWear(bot)),
    mobOn
  };
}

/** The reminder for mc.enterPortal out of the Nether now (and marks it said), or null. */
export function pearlReminder(bot: Bot): string | null {
  const dimension = normalizeDimension(bot.game?.dimension);
  if (dimension !== "the_nether" || !bot.entity) return null;
  const book = bookOf(bot);
  const nearest = nearestToHunt(bot);
  const here = bot.entity.position;
  const text = reminderText({
    ...kitStateOf(bot),
    remindedThisVisit: book.remindedIn === book.visit,
    forest: nearest ? { at: nearest.at, distance: flat(nearest.at, here), direction: compassDirection(here, nearest.at) } : null
  });
  if (text) book.remindedIn = book.visit;
  return text;
}

// ---- 12o: the way out is no way round a danger ----------------------------------------------------------------------
// The owner's word (2026-11-27, z11j-s4: twice out of the Nether "for a safer Nether entry" from a basalt delta full of
// magma cubes, each time back into the same delta through the same portal, 9 and 20 minutes lost; the third time it walked
// out of the delta and found the fortress 6 minutes later): danger is no reason to leave the Nether, nor to go back. A word
// in mc.enterPortal's result, said once a visit when it goes out with the kit and the food fine and the rods or the pearls
// short; never a refusal (the owner: "add no lock").

/** What the exit's word weighs, from the bot (exitWordOf) or a test. */
export interface ExitState {
  dimension: string;
  rods: number;
  pearls: number;
  meals: number;
  unarmed: string | null;
  swordLow?: string | null;
  saidThisVisit: boolean;
  /** The Nether portal it goes out by (the arrival's, or where it stands). */
  portal: Vec3Like | null;
}

/** The exit's word, or null when none is due (out of the Nether, the rods or the pearls short, the kit and food fine). Pure. */
export function exitWordText(s: ExitState): string | null {
  if (s.dimension !== "the_nether" || s.saidThisVisit) return null;
  if (s.rods >= RODS_WANTED && s.pearls >= PEARLS_WANTED) return null;
  if (s.meals < OUT_MEALS || s.unarmed || s.swordLow) return null;
  const where = s.portal ? ` at (${s.portal.x}, ${s.portal.y}, ${s.portal.z})` : "";
  const short = [s.rods < RODS_WANTED ? `blaze rods ${s.rods} of ${RODS_WANTED}` : null, s.pearls < PEARLS_WANTED ? `ender pearls ${s.pearls} of ${PEARLS_WANTED}` : null].filter(Boolean).join(", ");
  return `Out of the Nether with the kit and food fine and ${short} (said once on this visit): this portal, and any new one within about 128 blocks of it here, leads back into the same place in the Nether (the portal${where}); a Nether block is 8 of the overworld's, so another landing needs a new portal far away. Danger there (lava, a fall, mobs, a basalt delta's magma cubes, a ghast) is no reason to leave the Nether: go back in through this portal, walk out of the dangerous area on foot and search on.`;
}

/** 12o: the exit's word for mc.enterPortal out of the Nether now (not marked said: markExitWord, once the trip is made), or null. */
export function exitWordOf(bot: Bot): string | null {
  const book = bookOf(bot);
  const kit = kitStateOf(bot, false);
  const here = bot.entity?.position;
  return exitWordText({ ...kit, saidThisVisit: book.exitSaidIn === book.visit, portal: book.portal ?? (here ? cell(here) : null) });
}

/** 12o: the exit's word said on this visit. */
export function markExitWord(bot: Bot): void {
  const book = bookOf(bot);
  book.exitSaidIn = book.visit;
}

// ---- 9g: a forest met in the fortress search: its pearls first -------------------------------------------------------

/** What the forest call weighs, from the bot (forestStateOf) or a test. */
export interface ForestState {
  dimension: string;
  /** Ender pearls and eyes of ender carried. */
  pearls: number;
  /** Blaze rods carried (2 powder a rod). */
  rods: number;
  meals: number;
  health: number;
  unarmed: string | null;
  swordLow?: string | null;
  mobOn: string | null;
  /** A fortress found on this visit: found first, so the rods first (the owner's word). */
  fortress: boolean;
  /** The forest met, how far across and which way from here. */
  forest: { at: Vec3Like; distance: number; direction: string } | null;
}

/**
 * Whether a forest met is the next work (9g): in the Nether, fewer than PEARLS_WANTED carried, the forest at hand
 * (within FOREST_AT_HAND), no fortress found first on this visit, and the bot not bound out (7t's mustGoOut: health,
 * meals, gear, a mob on it). The rods are not asked. Pure.
 */
export function forestDue(s: ForestState): boolean {
  if (s.dimension !== "the_nether" || !s.forest || s.fortress) return false;
  if (s.pearls >= PEARLS_WANTED || s.forest.distance > FOREST_AT_HAND) return false;
  return mustGoOut(s) === null;
}

/** After the pearls: back to the portal with the rods done, else the fortress search goes on. Pure. */
export function afterPearls(rods: number): string {
  return rods >= RODS_WANTED ? "with the rods done, back to the portal after them (the hunt walks back)" : "after them the fortress search goes on from there: mc.findFortress()";
}

/** The observation's WARPED FOREST line (9g) for a forest the fortress search was stopped for, or null. Pure. */
export function forestLineText(s: ForestState): string | null {
  if (!forestDue(s) || !s.forest) return null;
  const f = s.forest;
  return `WARPED FOREST met in the fortress search, seen at (${f.at.x}, ${f.at.y}, ${f.at.z}), ${Math.round(f.distance)} blocks ${f.direction} of here; ender pearls ${s.pearls} of ${PEARLS_WANTED}, blaze rods ${s.rods} of ${RODS_WANTED}. What is found first comes first (the owner's word): its pearls now, then the search goes on; walking on past it makes no sense. return await mc.pearlHunt() in a program of timeout_seconds 600, again while its stoppedBecause is "time"; a plan step for the fortress or the rods does not hold you from it; ${afterPearls(s.rods)}.`;
}

/** This visit's marks (a new visit, none). */
function marksOf(book: Book): Book["marks"] {
  if (book.marks.visit !== book.visit) book.marks = { visit: book.visit, told: [], hunted: [], barren: [] };
  return book.marks;
}

/** Within FOREST_AT_HAND across of one of the places. */
const nearAny = (places: readonly Vec3Like[], at: Vec3Like): boolean => places.some((p) => flat(p, at) <= FOREST_AT_HAND);

/** The forests seen on this visit still to hunt, nearest first: none a hunt has worked, none it found no way to twice; 10a: no patch, none worked with no enderman met. */
export function forestsToHunt(bot: Bot, from: Vec3Like = bot.entity.position): WarpedSighting[] {
  const hunted = marksOf(bookOf(bot)).hunted;
  return warpedSightings(bot, from).filter((s) => (s.failed ?? 0) < 2 && !nearAny(hunted, s.at) && !forestLeftWhy(bot, s));
}

/** The forest state of the bot now with `forest`; `withMob` false leaves a mob on it out (the line: the hunt deals with mobs itself). */
export function forestStateOf(bot: Bot, forest: WarpedSighting | null, withMob = false): ForestState {
  const book = bookOf(bot);
  const here = bot.entity.position;
  return {
    ...kitStateOf(bot, withMob),
    fortress: book.fortressIn === book.visit,
    forest: forest ? { at: forest.at, distance: flat(forest.at, here), direction: compassDirection(here, forest.at) } : null
  };
}

/** The observation's WARPED FOREST line now (the nearest forest the search was stopped for on this visit, at hand), or null. */
export function forestLine(bot: Bot): string | null {
  if (normalizeDimension(bot.game?.dimension) !== "the_nether" || !bot.entity) return null;
  const marks = marksOf(bookOf(bot));
  const told = forestsToHunt(bot).find((s) => nearAny(marks.told, s.at)) ?? null;
  return told ? forestLineText(forestStateOf(bot, told)) : null;
}

/**
 * The forest a fortress search stops for now (9g), or null: the nearest one still to hunt within FOREST_AT_HAND that no
 * search was stopped for on this visit, no fortress found first, the pearls due (a mob on the bot holds it: asked again
 * a moment later).
 */
export function forestToStopFor(bot: Bot): { sighting: WarpedSighting; state: ForestState } | null {
  if (normalizeDimension(bot.game?.dimension) !== "the_nether" || !bot.entity) return null;
  const marks = marksOf(bookOf(bot));
  const here = bot.entity.position;
  const sighting = forestsToHunt(bot).find((s) => !nearAny(marks.told, s.at) && flat(s.at, here) <= FOREST_AT_HAND);
  if (!sighting) return null;
  const state = forestStateOf(bot, sighting, true);
  return forestDue(state) ? { sighting, state } : null;
}

/** A search was stopped at `from`: the forests within FOREST_AT_HAND of it, seen now or later, are not stopped for again on this visit. */
export function forestTold(bot: Bot, from: Vec3Like): void {
  const told = marksOf(bookOf(bot)).told;
  told.push(cell(from));
  if (told.length > 64) told.shift();
}

/** A hunt ended (other than for its time) having walked these places: the forests within FOREST_AT_HAND of them, seen now or later, are not called again on this visit. */
export function forestHunted(bot: Bot, places: readonly Vec3Like[]): void {
  const hunted = marksOf(bookOf(bot)).hunted;
  hunted.push(...places.map(cell));
  if (hunted.length > 256) hunted.splice(0, hunted.length - 256);
}

/** mc.findFortress found one on this visit: the fortress came first, its rods first (no stop for a forest after it). */
export function fortressFound(bot: Bot): void {
  const book = bookOf(bot);
  book.fortressIn = book.visit;
}

/** 10a: the number of the bot's Nether visit now (a new one at each arrival by mc.enterPortal and at each death). */
export function netherVisit(bot: Bot): number {
  return bookOf(bot).visit;
}

/** 10a: a forest made the visit's work already (a fortress search stopped for one, or a hunt worked one, on this visit): then a fortress seen later is not the one found first. */
export function forestWorkBegun(bot: Bot): boolean {
  const marks = marksOf(bookOf(bot));
  return marks.told.length > 0 || marks.hunted.length > 0;
}

/** For a test: everything forgotten. */
export function resetWarpedForest(bot: Bot): void {
  const book = bookOf(bot);
  book.sightings.length = 0;
  book.portal = null;
  book.remindedIn = -1;
  book.fortressIn = -1;
  book.visit += 1;
}

// ---- 10a: a patch of warped forest is no forest; a forest worked with no enderman met is left ----------------------

// The owner, 2026-11-25 (translated), on z9x-s6: "only a small patch of warped forest should not count as a
// forest when hardly any endermen spawn there; he should look round whether there is more warped forest, but if not,
// not keep walking to that one patch when nothing spawns there because it is so small (it spawns no more there than
// normally in the Nether)". z9x-s6's 7t points (-1947, 31, -2077), (-1945, 37, -2041), (-1937, 63, -2104) and
// (-1897, 73, -2038) lay at a basalt delta's edge by the lava sea; the hunt went there at 138, 196 and 214 min, "no
// enderman in sight" each time, 0 fights.
// Endermen are the warped forest biome's only monster: there every monster spawn is one, elsewhere in the Nether one in
// 168 (the wastes) or one in 71 (a soul sand valley) or none. How many come is the forest's share of the ground round
// the player, so a patch of a few biome cells brings no more than the Nether does anyway. The bot judges it as a player
// does: standing in or by it, how much of the forest is in sight round there (its blocks within FOREST_SPAN in sight:
// the nylium, the stems and the wart canopies, the roots, sprouts, vines and fungi; judgeForestHere); under
// FOREST_BLOCKS_MIN it is a patch, unless a place within FOREST_SPAN of it was judged a forest (then it is that forest's
// edge, or a poorer view inside it: the server test's forest gave 204 from one of its places). Measured on server 1's
// ground of the seed (docs/phases/10a.md 10.2): from six places by z9x-s6's patch 31 to 262 in sight, from eight places in
// two real forests 362 to 1701. Not judged from afar (a forest seen through a gap shows a few of its blocks), so a
// sighting not judged yet is walked to as before; there the look round decides.

/** 10a: the forest round a place is counted this far (from where the bot stands in or by it). */
export const FOREST_SPAN = 48;
/** 10a: a forest has this many of its blocks in sight within FOREST_SPAN at the least; fewer is a patch. */
export const FOREST_BLOCKS_MIN = 320;
/** 10a: the forest's blocks the judging look counts. */
export const FOREST_KINDS: readonly string[] = ["warped_nylium", "warped_stem", "warped_wart_block", "warped_roots", "nether_sprouts", "twisting_vines", "warped_fungus"];
/** 10a: the judging look checks at most this many of them for sight, the nearest first (it stops at FOREST_BLOCKS_MIN). */
const JUDGE_CHECKS = 4000;
/** 10a: a hunt this long in a forest with no enderman in sight and no fight leaves the forest for the visit. */
export const BARREN_MS = 180_000;

/** Why a sighting is no forest to hunt on this visit (10a), or null: judged a patch, or worked with no enderman met. */
export function forestLeftWhy(bot: Bot, s: WarpedSighting): string | null {
  // A patch within FOREST_SPAN of a place judged a forest is that forest's edge (a poorer view in or by it), not a patch.
  if (s.judged && !s.judged.forest && !bookOf(bot).sightings.some((o) => o.judged?.forest && flat(o.at, s.at) <= FOREST_SPAN)) {
    return `a patch: ${s.judged.blocks} of its blocks in sight within ${FOREST_SPAN} (a forest has ${FOREST_BLOCKS_MIN} or more)`;
  }
  const barren = marksOf(bookOf(bot)).barren.find((b) => flat(b.at, s.at) <= FOREST_SPAN && (s.firstSeen ?? s.seenAt) <= b.since);
  return barren ? `hunted ${barren.minutes} min with no enderman in sight` : null;
}

/** 10a: the forests worth the hunt, nearest first: not a patch, not worked with no enderman met, not twice without a way. */
export function sightingsToHunt(bot: Bot, from: Vec3Like = bot.entity.position): WarpedSighting[] {
  return warpedSightings(bot, from).filter((s) => (s.failed ?? 0) < 2 && !setAside(s) && !forestLeftWhy(bot, s));
}

/** 10a: the nearest forest worth the hunt, or null. */
export function nearestToHunt(bot: Bot, from?: Vec3Like): WarpedSighting | null {
  return sightingsToHunt(bot, from)[0] ?? null;
}

/** 10a: the sighting kept at or by `p` (within SAME_FOREST) that is no forest to hunt, and why; or null. */
export function leftForestAt(bot: Bot, p: Vec3Like): { sighting: WarpedSighting; why: string } | null {
  // 11t: every sighting near, a failed one too (warpedSightings puts those last, after the far ones).
  for (const s of warpedSightings(bot, p)) {
    if (flat(s.at, p) > SAME_FOREST) continue;
    const why = forestLeftWhy(bot, s);
    if (why) return { sighting: s, why };
  }
  return null;
}

/** 10a: the places left (patches, forests worked with none met): a search for more forest goes on past their blocks. */
export function leftForestPlaces(bot: Bot): Vec3Like[] {
  return bookOf(bot).sightings.filter((s) => forestLeftWhy(bot, s)).map((s) => s.at);
}

/** Pure: a forest when its blocks in sight reach FOREST_BLOCKS_MIN. */
export function judgeBlocks(blocks: number): ForestJudgement {
  return { blocks, forest: blocks >= FOREST_BLOCKS_MIN };
}

/**
 * 10a: the look round from where the bot stands in or by a forest: the forest's blocks (FOREST_KINDS) within FOREST_SPAN
 * in sight (in the open profile through walls, that profile's rule), counted up to FOREST_BLOCKS_MIN, the nearest first;
 * the verdict given to the sightings within SAME_FOREST (a forest's verdict is not taken back by a patch's; a patch within
 * FOREST_SPAN of a place judged a forest is no patch: forestLeftWhy). A sighting is noted here first when none is near.
 * The verdict, or null outside the Nether.
 */
export function judgeForestHere(bot: Bot): ForestJudgement | null {
  if (normalizeDimension(bot.game?.dimension) !== "the_nether" || !bot.entity) return null;
  const names = bot.registry.blocksByName as Record<string, { id: number } | undefined>;
  const ids = FOREST_KINDS.map((k) => names[k]?.id).filter((id): id is number => id !== undefined);
  const nylium = names.warped_nylium?.id;
  if (ids.length === 0) return null;
  const here = bot.entity.position;
  const sight = inSightOnly(perceptionOf(bot));
  const eye = eyePosition(bot);
  const reach = Math.min(FOREST_SPAN, sight ? viewDistance(bot) : FOREST_SPAN);
  const candidates = bot.findBlocks({ matching: ids, maxDistance: reach, count: 20_000 }).sort((a, b) => a.distanceSquared(here) - b.distanceSquared(here));
  let blocks = 0;
  let checks = 0;
  let first: Vec3Like | null = null;
  let firstAny: { at: Vec3Like; name: string } | null = null;
  for (const c of candidates) {
    if (blocks >= FOREST_BLOCKS_MIN) break;
    if (sight) {
      if (++checks > JUDGE_CHECKS) break;
      if (!blockInSight(bot, c, eye, reach)) continue;
    }
    blocks += 1;
    const type = bot.blockAt(c)?.type;
    if (!first && type === nylium) first = { x: c.x, y: c.y, z: c.z };
    if (!firstAny) firstAny = { at: { x: c.x, y: c.y, z: c.z }, name: bot.blockAt(c)?.name ?? "warped_stem" };
  }
  const verdict = judgeBlocks(blocks);
  // 11t (z11c-s2 at 237.55 min: "8 of its blocks in sight: a patch", said every 0.6 s, then the hunt took the place for a forest
  // reached and walked on foot from then on): with no nylium in sight the verdict had no sighting to stay with, so the place
  // was judged again and again and no patch was left. Now kept with the nearest of the forest's blocks counted (or seen).
  const near = bookOf(bot).sightings.some((s) => flat(s.at, here) <= SAME_FOREST);
  if (first && !near) noteWarped(bot, first, "warped_nylium");
  else if (!near) {
    const any = firstAny ?? (candidates[0] ? { at: { x: candidates[0].x, y: candidates[0].y, z: candidates[0].z }, name: bot.blockAt(candidates[0])?.name ?? "warped_stem" } : null);
    if (any) addSighting(bookOf(bot).sightings, any.at, any.name, here);
  }
  // The verdict for the sightings within SAME_FOREST (the place's own points; one further off is judged when the bot
  // stands by it).
  for (const s of bookOf(bot).sightings) {
    if (flat(s.at, here) > SAME_FOREST) continue;
    if (s.judged?.forest && !verdict.forest) continue;
    s.judged = verdict;
  }
  return verdict;
}

/** 10a: a sighting within SAME_FOREST of here judged already: the hunt judges a place once. */
export function judgedNear(bot: Bot, here: Vec3Like = bot.entity.position): boolean {
  return bookOf(bot).sightings.some((s) => s.judged !== undefined && flat(s.at, here) <= SAME_FOREST);
}

/** 10a: a hunt worked these places for `minutes` with no enderman in sight and no fight: the forest there is left for this visit (forests first seen after it are not). */
export function forestBarren(bot: Bot, places: readonly Vec3Like[], minutes: number): void {
  const barren = marksOf(bookOf(bot)).barren;
  const since = Date.now();
  for (const p of places) barren.push({ at: cell(p), since, minutes });
  if (barren.length > 256) barren.splice(0, barren.length - 256);
}
