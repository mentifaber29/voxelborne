// Round 10a: the fortresses the bot has seen in the Nether, whatever it was doing then. The owner, 2026-11-24
// (translated), watching z9x-s6: "he stood in front of a fortress, maybe 30 blocks off, looked at it, but walks off
// in the other direction again; his task is the pearl hunt ... As soon as he sees nether bricks it should be recognised
// that a fortress is there, also while he is doing the pearl hunt. Is there nothing like that? Then it must be built in."
// Before this round a fortress was recognised only by mc.findFortress's own looks (it stops at the first fortress
// block in sight) and by the brain's note of the blocks in each observation (16 blocks round the bot); bricks seen 30 to
// 90 off while another program ran (mc.pearlHunt, the model's goTo, mc.findSpawner) were kept nowhere. As the warped
// forests are kept (warpedForest.ts, 7t) and the lava lakes (lavaLakes.ts, 9c):
// - the eyes look every few seconds in the Nether for a fortress's blocks (FORTRESS_BLOCKS) in sight, whatever program
//   or reaction runs: in the vanilla profile a look round of the eyes for those blocks alone (sight.ts visibleSurfaceOf:
//   rays only into the sections whose palette holds one, so nothing to pay with no fortress near), up to the view
//   distance (the Nether's fog, at most 96); in the open profile the block search through walls, as that profile's
//   every look. A look with the eyes in the same cell as the last is made again only after SAME_PLACE_MS; a look that
//   costs more waits 50 times its cost (the 7t lesson: a watcher's own vanilla findBlocks over a forest behind the rock
//   held the event loop and made mc.findSpawner's walks fail);
// - the fortress search's own looks (fortressSearch.ts lookRound, for either target: the pearl hunt's search for a
//   forest keeps off a fortress's floors and so saw its bricks and dropped them) note what they see too;
// - a point is kept for each FORTRESS_SAME blocks seen (the nearest first when asked), with where the bot stood when it
//   saw it, when, and on which Nether visit; bricks the bot itself put down (a pillar, a cage, a bridge of the bricks it
//   dug out: z9x-s6 carried 54) are no fortress: a cell that turned into a fortress block after its chunk came is left
//   out (a player knows what they placed);
// - the first sighting of a visit is the fortress found (9g's order: what is found first comes first) unless a forest
//   was made the visit's work before it (a fortress search stopped for one, a hunt worked one): then the hunt goes on
//   and the fortress is there for afterwards;
// - the observation's FORTRESS line names the nearest one seen on this visit while the blaze rods are short and no
//   fortress block is among the blocks round the bot; mc.findFortress walks back to it first (fortressSearch.ts).
import type { Bot } from "mineflayer";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { sectionsThatMayHold } from "./findBlocks";
import { FORTRESS_BLOCKS } from "./fortressSearch";
import { compassDirection } from "./hearing";
import type { Perception } from "./perception";
import { eyePosition, viewDistance, visibleSurfaceOf } from "./sight";
import { noteFortressBlocks } from "./bastion";
import { forestLine, forestWorkBegun, fortressFound, netherVisit, RODS_WANTED } from "./warpedForest";

/** Sightings this near one kept already (across, on x and z) are that one: a fortress is 100 to 200 blocks across. */
export const FORTRESS_SAME = 32;
/** How often the eyes look, at the least (longer when a look costs more: 50 times its time). */
export const FORTRESS_LOOK_MS = 2000;
/** A look with the eyes in the same cell is made again only after this long (a look round sees the same from there). */
const SAME_PLACE_MS = 10_000;
/** The look's reach (the Nether's fog hides all beyond about 80; the view distance when less). */
export const FORTRESS_LOOK_RANGE = 96;
/** The look round's rays: 6,000 (the fortress search's walks' watch), about 2.6 degrees apart: a bridge or a wall at 80. */
export const FORTRESS_LOOK_RAYS = 6000;
/** mc.findFortress walks back to a sighting of this visit within this (about the loaded Nether round the bot and more). */
export const FORTRESS_WALK_MAX = 256;
/** Walks back to one that got nowhere before it is left (no way, or nothing in sight where it was seen from). */
export const FORTRESS_FAILS_MAX = 2;
const SIGHTINGS_MAX = 32;
/** Cells kept as the bot's own bricks, at most. */
const PLACED_MAX = 4096;

export interface FortressSighting {
  /** A fortress block seen (the nearest of a look), its name. */
  at: Vec3Like;
  block: string;
  /** Where the bot stood when it saw it last (its feet's cell), and when (epoch ms); when first seen. */
  from: Vec3Like;
  seenAt: number;
  firstSeen: number;
  /** The Nether visit it was seen on last (warpedForest.ts netherVisit). */
  visit: number;
  /** Walks back to it that got nowhere. */
  failed?: number;
}

interface Book {
  sightings: FortressSighting[];
  /** Cells that turned into a fortress block after their chunk came: the bot's own (or a command's). */
  placed: Set<string>;
  listening: boolean;
  watching: boolean;
  stopWatch?: () => void;
  lastEye: string;
  lastLook: number;
  /** 10f: chunks that came within the look's reach (each one counted), and the count at the last look. */
  chunks: number;
  lookChunks: number;
  stats: { looks: number; lookMsMax: number; lookMsTotal: number; seen: number };
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { sightings: [], placed: new Set(), listening: false, watching: false, lastEye: "", lastLook: 0, chunks: 0, lookChunks: 0, stats: { looks: 0, lookMsMax: 0, lookMsTotal: 0, seen: 0 } }));
  if (!book.listening && typeof bot.on === "function") {
    book.listening = true;
    const placed = book.placed;
    bot.on("blockUpdate", (old: { name?: string } | null, now: { name?: string; position?: Vec3Like } | null) => {
      if (!now?.position) return;
      const k = key(now.position);
      // A fence's or a stair's state changes with its neighbours: only a cell that became a fortress block is the bot's.
      if (now.name && FORTRESS_BLOCKS.has(now.name)) {
        if (!old?.name || !FORTRESS_BLOCKS.has(old.name)) {
          placed.add(k);
          if (placed.size > PLACED_MAX) placed.delete(placed.values().next().value as string);
        }
      } else placed.delete(k);
    });
    // 10f: a chunk come within the look's reach (its corner in blocks): what the eyes can see from where they are changed.
    const counted = book;
    bot.on("chunkColumnLoad", (corner: Vec3Like | null) => {
      if (!corner || !bot.entity?.position || normalizeDimension(bot.game?.dimension) !== "the_nether") return;
      if (chunkWithin(corner, bot.entity.position, FORTRESS_LOOK_RANGE)) counted.chunks += 1;
    });
  }
  return book;
}

/** 10f: whether a chunk column (its corner in blocks) comes within `reach` of `p`, across. Pure. */
export function chunkWithin(corner: Vec3Like, p: Vec3Like, reach: number): boolean {
  const dx = Math.max(0, corner.x - p.x, p.x - (corner.x + 16));
  const dz = Math.max(0, corner.z - p.z, p.z - (corner.z + 16));
  return Math.hypot(dx, dz) <= reach;
}

/**
 * The watcher's rule for a look now (10a; 10f): the eyes in another cell than at the last look, or the last look
 * SAME_PLACE_MS ago, or chunks come within the reach since it (z10a-s5's entry on server 6: the far chunks came after
 * the first look, and the line's watcher, in the same cell, saw the fortress 83 off only 10 s after the arrival). Pure.
 */
export function lookDue(s: { eye: string; lastEye: string; now: number; lastLook: number; chunks: number; lookChunks: number }): boolean {
  return s.eye !== s.lastEye || s.now - s.lastLook >= SAME_PLACE_MS || s.chunks !== s.lookChunks;
}

const key = (p: Vec3Like): string => `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`;
const cell = (p: Vec3Like): Vec3Like => ({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });
const flat = (a: Vec3Like, b: Vec3Like): number => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * Notes a fortress block seen at `at` from `from` on `visit`: a new sighting when none is within FORTRESS_SAME, else the
 * one there seen again (when, from where, on which visit). Pure on the list. `fresh` when it is new or new on this visit.
 */
export function addFortressSighting(list: FortressSighting[], at: Vec3Like, block: string, from: Vec3Like, visit: number, now = Date.now(), max = SIGHTINGS_MAX): { sighting: FortressSighting; fresh: boolean } {
  const same = list.find((s) => flat(s.at, at) <= FORTRESS_SAME);
  if (same) {
    const fresh = same.visit !== visit;
    same.seenAt = now;
    same.from = cell(from);
    same.visit = visit;
    // Seen again on a new visit: its walks' failures were of the old one.
    if (fresh) same.failed = undefined;
    return { sighting: same, fresh };
  }
  const added: FortressSighting = { at: cell(at), block, from: cell(from), seenAt: now, firstSeen: now, visit };
  list.push(added);
  if (list.length > max) list.splice(0, list.length - max);
  return { sighting: added, fresh: true };
}

/** For the trace (runner.ts "fortress_seen"): a fortress seen the first time on a visit. Nothing in the body reads it. */
function tell(bot: Bot, data: Record<string, unknown>): void {
  try {
    (bot.emit as (event: string, data: unknown) => boolean)("fortress_seen", data);
  } catch {
    // a listener's trouble is not the watcher's
  }
}

/** Notes a fortress block the bot sees (the watcher, the fortress search's looks). Only in the Nether; not one of its own bricks. */
export function noteFortress(bot: Bot, at: Vec3Like, block: string): FortressSighting | null {
  if (normalizeDimension(bot.game?.dimension) !== "the_nether" || !bot.entity) return null;
  const book = bookOf(bot);
  if (book.placed.has(key(at))) return null;
  const visit = netherVisit(bot);
  const here = bot.entity.position;
  const { sighting, fresh } = addFortressSighting(book.sightings, at, block, here, visit);
  if (fresh) {
    book.stats.seen++;
    // 9g's order: the first one seen on a visit is the fortress found first, unless a forest was made the work before.
    const first = !forestWorkBegun(bot);
    if (first) fortressFound(bot);
    tell(bot, { at: sighting.at, block, from: sighting.from, distance: Math.round(Math.hypot(at.x + 0.5 - here.x, at.y + 0.5 - here.y, at.z + 0.5 - here.z)), visit, foundFirst: first });
  }
  return sighting;
}

/**
 * 11x (--resume): the fortresses an earlier run's eyes saw (its trace's fortress_seen), kept again as seen on this visit
 * (warpedForest.ts netherVisit: the resumed run goes on with that run's; the next arrival by a portal is a new one), in
 * any dimension and told to no one: mc.findFortress walks back to one within FORTRESS_WALK_MAX. Not the visit's fortress
 * found first (fortressFound). The number kept as new sightings.
 */
export function restoreFortresses(bot: Bot, seen: ReadonlyArray<{ at: Vec3Like; block: string; from?: Vec3Like | null; seenAt?: number | null }>): number {
  const book = bookOf(bot);
  const visit = netherVisit(bot);
  let kept = 0;
  for (const s of seen) {
    if (addFortressSighting(book.sightings, s.at, s.block, s.from ?? s.at, visit, s.seenAt ?? Date.now()).fresh) kept++;
  }
  return kept;
}

/** The fortress blocks' state ids (cached per registry). */
const stateSets = new WeakMap<object, { states: Set<number>; blocks: number[] }>();
function fortressIds(bot: Bot): { states: Set<number>; blocks: number[] } {
  const registry = bot.registry as unknown as object;
  let ids = stateSets.get(registry);
  if (!ids) {
    const states = new Set<number>();
    const blocks: number[] = [];
    for (const name of FORTRESS_BLOCKS) {
      const b = bot.registry.blocksByName[name] as unknown as { id: number; minStateId?: number; maxStateId?: number } | undefined;
      if (!b) continue;
      blocks.push(b.id);
      for (let s = b.minStateId ?? 0; s <= (b.maxStateId ?? -1); s++) states.add(s);
    }
    stateSets.set(registry, (ids = { states, blocks }));
  }
  return ids;
}

/**
 * One look from the eyes for a fortress's blocks: in sight only (the vanilla profile, or the open one with walls off), a
 * look round for those blocks alone up to the view distance; through walls (the open profile) the block search. The
 * nearest one not the bot's own is noted. The sighting noted, or null.
 */
export function lookForFortress(bot: Bot, p: Perception = profiles.get(bot)?.() ?? { mode: "open" }): FortressSighting | null {
  if (!bot.entity || normalizeDimension(bot.game?.dimension) !== "the_nether") return null;
  const book = bookOf(bot);
  const { states, blocks } = fortressIds(bot);
  if (blocks.length === 0) return null;
  // perception.ts's inSightOnly (not imported: perception.ts reads observe.ts, which says this file's line).
  const sight = p.mode === "vanilla" || p.throughWalls === false;
  const eye = eyePosition(bot);
  let best: { at: Vec3Like; name: string; d: number } | null = null;
  if (sight) {
    const reach = Math.min(FORTRESS_LOOK_RANGE, viewDistance(bot), p.mode === "vanilla" ? Infinity : (p.radius ?? Infinity));
    const wanted = (id: number): boolean => states.has(id);
    // 10f: a look kept by sight.ts for these eyes is the world's before the chunks come since (the key names them).
    const cells = visibleSurfaceOf(bot, reach, { key: `10a-fortress#${book.chunks}`, wanted, sections: (e, r) => sectionsThatMayHold(bot, wanted, e, r) }, FORTRESS_LOOK_RAYS);
    // 14l: every one of them into the fortress zone's book (bastion.ts), not the bot's own.
    const zoneCells: Array<{ x: number; y: number; z: number; name: string }> = [];
    for (const c of cells.values()) {
      if (book.placed.has(key(c))) continue;
      zoneCells.push({ x: c.x, y: c.y, z: c.z, name: bot.registry.blocksByStateId[c.stateId]?.name ?? "nether_bricks" });
      const d = Math.hypot(c.x + 0.5 - eye.x, c.y + 0.5 - eye.y, c.z + 0.5 - eye.z);
      if (!best || d < best.d) best = { at: { x: c.x, y: c.y, z: c.z }, name: bot.registry.blocksByStateId[c.stateId]?.name ?? "nether_bricks", d };
    }
    noteFortressBlocks(bot, zoneCells);
  } else {
    const reach = Math.min(FORTRESS_LOOK_RANGE, p.radius ?? FORTRESS_LOOK_RANGE);
    for (const c of bot.findBlocks({ matching: blocks, maxDistance: reach, count: 16 })) {
      if (book.placed.has(key(c))) continue;
      best = { at: { x: c.x, y: c.y, z: c.z }, name: bot.blockAt(c)?.name ?? "nether_bricks", d: c.distanceTo(eye) };
      break;
    }
  }
  return best ? noteFortress(bot, best.at, best.name) : null;
}

/** The profile each bot's looks use (perception.ts perceptionOf, given by the Body). */
const profiles = new WeakMap<Bot, () => Perception>();

/** The watcher: in the Nether, a look every FORTRESS_LOOK_MS (longer when a look costs more). Install once (Body), with the bot's perception profile. */
export function watchFortresses(bot: Bot, profile: () => Perception, everyMs = FORTRESS_LOOK_MS): void {
  profiles.set(bot, profile);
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
        const eye = eyePosition(bot).floored().toString();
        if (lookDue({ eye, lastEye: book.lastEye, now: Date.now(), lastLook: book.lastLook, chunks: book.chunks, lookChunks: book.lookChunks })) {
          const t0 = Date.now();
          const chunks = book.chunks;
          lookForFortress(bot);
          cost = Date.now() - t0;
          book.lastEye = eye;
          book.lastLook = Date.now();
          book.lookChunks = chunks;
          book.stats.looks++;
          book.stats.lookMsTotal += cost;
          book.stats.lookMsMax = Math.max(book.stats.lookMsMax, cost);
        }
      }
    } catch {
      // a look that failed is no reason to stop looking
    }
    next(Math.max(everyMs, cost * 50));
  };
  const stop = (): void => {
    stopped = true;
    if (timer) clearTimeout(timer);
    book.watching = false;
    book.stopWatch = undefined;
  };
  book.stopWatch = stop;
  bot.once?.("end", stop);
  next(everyMs);
}

/** The watcher stopped (a server test that measures the line, or something its looks' time could shift); the book kept. */
export function stopWatchingFortresses(bot: Bot): void {
  books.get(bot)?.stopWatch?.();
}

/** The fortresses seen, nearest to `from` first. */
export function fortressSightings(bot: Bot, from: Vec3Like = bot.entity.position): FortressSighting[] {
  return [...bookOf(bot).sightings].sort((a, b) => flat(a.at, from) - flat(b.at, from));
}

/** The sightings mc.findFortress walks back to from `here`, nearest first: seen on `visit`, not left, within `max`. Pure. */
export function sightingsToWalk(list: readonly FortressSighting[], here: Vec3Like, visit: number, max = FORTRESS_WALK_MAX): FortressSighting[] {
  return list
    .filter((s) => s.visit === visit && (s.failed ?? 0) < FORTRESS_FAILS_MAX && flat(s.at, here) <= max)
    .sort((a, b) => flat(a.at, here) - flat(b.at, here));
}

/** The fortress mc.findFortress walks back to now (seen on this visit, not left, within FORTRESS_WALK_MAX), or null. */
export function fortressToWalk(bot: Bot): FortressSighting | null {
  if (normalizeDimension(bot.game?.dimension) !== "the_nether" || !bot.entity) return null;
  return sightingsToWalk(bookOf(bot).sightings, bot.entity.position, netherVisit(bot))[0] ?? null;
}

/** A walk back to it got nowhere (`left`: nothing in sight where it was seen from, so it is left at once). */
export function fortressWalkFailed(bot: Bot, s: FortressSighting, left = false): void {
  s.failed = left ? FORTRESS_FAILS_MAX : (s.failed ?? 0) + 1;
}

/** How long ago, in words. Pure. */
export function agoText(ms: number): string {
  const min = ms / 60_000;
  return min < 1 ? "under a minute ago" : `${Math.round(min)} min ago`;
}

/** What the FORTRESS line weighs, from the bot (fortressLine) or a test. */
export interface FortressLineState {
  dimension: string;
  /** Blaze rods carried (2 powder a rod). */
  rods: number;
  /** A fortress block among the observation's blocks round the bot (the model sees it there). */
  bricksInView: boolean;
  /** The 9g WARPED FOREST line holds: a forest met first, its pearls first. */
  forestFirst: boolean;
  /** The nearest sighting of this visit not left: where, how far which way, how long ago. */
  sighting: { at: Vec3Like; block: string; distance: number; direction: string; agoMs: number } | null;
}

/** The observation's FORTRESS line (10a), or null. Pure. */
export function fortressLineText(s: FortressLineState): string | null {
  if (s.dimension !== "the_nether" || !s.sighting || s.bricksInView || s.rods >= RODS_WANTED) return null;
  const f = s.sighting;
  const then = s.forestFirst ? "After the pearls of the warped forest met first (what is found first comes first), mc.findFortress()" : "mc.findFortress()";
  return `FORTRESS seen ${agoText(f.agoMs)}: ${f.block} at (${f.at.x}, ${f.at.y}, ${f.at.z}), ${Math.round(f.distance)} blocks ${f.direction} of here; blaze rods ${s.rods} of ${RODS_WANTED}. ${then} walks back there first, no new search ({ fresh: true } searches for another).`;
}

/** The FORTRESS line now (the observation's), or null. `bricksInView`: a fortress block among the observation's blocks. */
export function fortressLine(bot: Bot, bricksInView: boolean): string | null {
  if (normalizeDimension(bot.game?.dimension) !== "the_nether" || !bot.entity) return null;
  const here = bot.entity.position;
  const s = fortressToWalk(bot);
  const inventory = countInventory(bot.inventory.slots);
  return fortressLineText({
    dimension: "the_nether",
    rods: (inventory.blaze_rod ?? 0) + Math.floor((inventory.blaze_powder ?? 0) / 2),
    bricksInView,
    forestFirst: s ? forestLine(bot) !== null : false,
    sighting: s ? { at: s.at, block: s.block, distance: flat(s.at, here), direction: compassDirection(here, s.at), agoMs: Date.now() - s.seenAt } : null
  });
}

/** 14l: a fortress block at `at` that the bot put down itself (a cell that became one after its chunk came): no fortress's. */
export function ownFortressBlock(bot: Bot, at: Vec3Like): boolean {
  return bookOf(bot).placed.has(key(at));
}

/** Whether a block name is a fortress's (for the observation's blocks). */
export function isFortressBlock(name: string): boolean {
  return FORTRESS_BLOCKS.has(name);
}

/** For the server tests: the watcher's costs. */
export function fortressWatchStats(bot: Bot): Book["stats"] {
  return { ...bookOf(bot).stats };
}

/** For a test: every sighting and every own brick forgotten. */
export function forgetFortressSightings(bot: Bot): void {
  const book = bookOf(bot);
  book.sightings.length = 0;
  book.placed.clear();
  book.lastEye = "";
  book.lastLook = 0;
  book.lookChunks = book.chunks;
}
