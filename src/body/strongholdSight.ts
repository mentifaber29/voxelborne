// 12e: the stronghold the bot has seen in the overworld, whatever it was doing then. The owner, 2026-11-27 (translated):
// "he had a goTo task just now, found the stronghold, but dug on; check whether he saw and kept the stronghold: once he
// has found it in the search he is not to go elsewhere because the search task sent him elsewhere." z11f-s5r at 359.4
// min (whole run): at (3679.5, -31, 11377.5) the model's findBlocks("*stone_bricks") gave nothing (rock all round); its
// goTo up to y -5 dug up through the stronghold (the server gave "Eye Spy", entered a stronghold, at 359.8) and on; no
// place was kept or named. In the resume its first findBlocks from (3679.5, -14, 11376.4) saw mossy_stone_bricks at
// (3682, -15, 11376): the stronghold's blocks were beside the walk's way.
//
// As 10a keeps the fortresses (fortressSight.ts), and in the same way:
// - the eyes look every few seconds in the overworld for a stronghold's own blocks in sight, whatever program or
//   reaction runs (sight.ts visibleSurfaceOf for those blocks alone: rays only into the sections whose palette holds
//   one, so nothing to pay with none near); in the open profile the block search through walls, as its every look;
// - a block counts when it can only be a stronghold's: an end portal frame anywhere; an infested stone brick below the
//   strongholds' top (y 52); stone bricks (mossy, cracked, chiseled), their stairs or an iron door at y 40 or lower and
//   dry (a village, an igloo, a ruin or an ocean ruin's bricks are higher up or under water); not one the bot put down;
//   ruin1 (the owner's word of 2026-12-15 after tobycm7-18: a ruin is never taken for a stronghold): the run's watcher took
//   an ocean ruin's chiseled brick at (1381, 34, -202) for the stronghold at 161.6 min, 90 blocks from the start's column
//   with the stronghold under it, and every mc.findStronghold went there to the run's end. Kelp stood on three of its
//   sides and nothing named "water": dry by the rule. Water is now what the game counts as water (holdsWater: kelp,
//   seagrass, a bubble column, anything waterlogged), and a brick with water within WET_ABOVE straight above it is an
//   ocean ruin's too (a ruin is sunk into the sea bed where the bed is uneven: 169 of the 319 bricks of that ruin's cluster
//   lay in stone and gravel with no water beside them; seen through the walls in the open profile);
// - the "Eye Spy" advancement (the server's: the player inside a stronghold's piece) is the sure sign: the feet's cell;
// - a place is kept for each STRONGHOLD_SAME, the nearest first when asked, with where the bot stood and when; the
//   observation's STRONGHOLD line names it until the End is entered, its bricks in view or not (z11f-s5r2 saw them
//   and dug about), not in the portal room (a frame among the blocks round the bot); mc.findStronghold goes from it (no eye thrown), and its own walks stop for one newly seen.
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { holdsWater } from "./breathing";
import { sectionsThatMayHold } from "./findBlocks";
import { chunkWithin, lookDue } from "./fortressSight";
import { compassDirection } from "./hearing";
import { endEntered } from "./pearlsKept";
import type { Perception } from "./perception";
import { eyePosition, viewDistance, visibleSurfaceOf } from "./sight";

/** Sightings this near one kept already (across) are that one: a stronghold reaches about 100 from its start. */
export const STRONGHOLD_SAME = 64;
export const STRONGHOLD_LOOK_MS = 2000;
const SAME_PLACE_MS = 10_000;
/** The look's reach: the view distance, at most this. */
export const STRONGHOLD_LOOK_RANGE = 64;
export const STRONGHOLD_LOOK_RAYS = 6000;
/** The STRONGHOLD line and mc.findStronghold take a sighting this near (across). */
export const STRONGHOLD_GO_MAX = 600;
const SIGHTINGS_MAX = 16;
const PLACED_MAX = 4096;
/** The advancement a player gets inside a stronghold. */
export const EYE_SPY = "minecraft:story/follow_ender_eye";

/** The blocks the look is for. */
export const STRONGHOLD_SIGN_BLOCKS: ReadonlySet<string> = new Set([
  "end_portal_frame",
  "infested_stone_bricks",
  "infested_mossy_stone_bricks",
  "infested_cracked_stone_bricks",
  "infested_chiseled_stone_bricks",
  "stone_bricks",
  "mossy_stone_bricks",
  "cracked_stone_bricks",
  "chiseled_stone_bricks",
  "stone_brick_stairs",
  "iron_door"
]);

/** Below this a dry stone brick is a stronghold's (villages, igloos and ruins lie higher). */
export const PLAIN_SIGN_TOP = 40;
/**
 * ruin1: water this far straight above a brick makes it wet (an ocean ruin's, sunk into the sea bed). From tobycm7-18's
 * recording: its ruin's deepest bricks had water 9 above them (with 8, 11 of them were dry); the top of the run's
 * stronghold right under the start's column, (1316, 13, -141), has the flooded cave's water 14 above it, and of the
 * stronghold's 17,476 bricks 14,469 have none within 12 (of the 2,137 within 16 across of the column: 1,163).
 */
export const WET_ABOVE = 12;
/** ruin1: `wet` off, the line: only a block named water on one of the six sides makes a brick wet (a server test's knob). */
export const strongholdSightKnobs = { wet: (process.env.RUIN1_WET ?? "on").trim().toLowerCase() !== "off" };
/** Strongholds' top at most. */
const STRONGHOLD_TOP_Y = 52;

/** Whether a block seen is a stronghold's for sure: by its kind, its height, and water touching it (an ocean ruin's). Pure. */
export function strongholdSign(name: string, y: number, wet: boolean): boolean {
  if (name === "end_portal_frame") return true;
  if (name.startsWith("infested_")) return STRONGHOLD_SIGN_BLOCKS.has(name) && y <= STRONGHOLD_TOP_Y;
  return STRONGHOLD_SIGN_BLOCKS.has(name) && y <= PLAIN_SIGN_TOP && !wet;
}

export interface StrongholdSighting {
  at: Vec3Like;
  block: string;
  /** "seen" by the eyes, or "inside" (the Eye Spy advancement at the feet). */
  how: "seen" | "inside";
  from: Vec3Like;
  seenAt: number;
  firstSeen: number;
}

interface Book {
  sightings: StrongholdSighting[];
  placed: Set<string>;
  listening: boolean;
  watching: boolean;
  stopWatch?: () => void;
  lastEye: string;
  lastLook: number;
  chunks: number;
  lookChunks: number;
  stats: { looks: number; lookMsMax: number; lookMsTotal: number; seen: number };
}

const books = new WeakMap<Bot, Book>();
const key = (p: Vec3Like): string => `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`;
const cell = (p: Vec3Like): Vec3Like => ({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });
const flat = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Whether an advancements packet says Eye Spy was got now (not the list sent at the login: `reset`). Pure. */
export function eyeSpyIn(packet: { reset?: boolean; progressMapping?: Array<{ key: string; value: Array<{ criterionIdentifier: string; criterionProgress?: unknown }> }> }): boolean {
  if (packet.reset) return false;
  return (packet.progressMapping ?? []).some((p) => p.key === EYE_SPY && p.value.some((c) => c.criterionProgress !== undefined && c.criterionProgress !== null));
}

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { sightings: [], placed: new Set(), listening: false, watching: false, lastEye: "", lastLook: 0, chunks: 0, lookChunks: 0, stats: { looks: 0, lookMsMax: 0, lookMsTotal: 0, seen: 0 } }));
  if (!book.listening && typeof bot.on === "function") {
    book.listening = true;
    const b = book;
    bot.on("blockUpdate", (old: { name?: string } | null, now: { name?: string; position?: Vec3Like } | null) => {
      if (!now?.position) return;
      const k = key(now.position);
      if (now.name && STRONGHOLD_SIGN_BLOCKS.has(now.name)) {
        if (!old?.name || !STRONGHOLD_SIGN_BLOCKS.has(old.name)) {
          b.placed.add(k);
          if (b.placed.size > PLACED_MAX) b.placed.delete(b.placed.values().next().value as string);
        }
      } else b.placed.delete(k);
    });
    bot.on("chunkColumnLoad", (corner: Vec3Like | null) => {
      if (!corner || !bot.entity?.position || normalizeDimension(bot.game?.dimension) !== "overworld") return;
      if (chunkWithin(corner, bot.entity.position, STRONGHOLD_LOOK_RANGE)) b.chunks += 1;
    });
    const inside = (): void => {
      // Only while the watcher runs (a server test of the line stops it, Eye Spy with it).
      if (!bot.entity?.position || !b.watching) return;
      noteStronghold(bot, cell(bot.entity.position), "the bot's feet (Eye Spy)", "inside");
    };
    const client = (bot as unknown as { _client?: { on?: (event: string, f: (packet: never) => void) => void } })._client;
    client?.on?.("advancements", (packet: never) => {
      try {
        if (eyeSpyIn(packet)) inside();
      } catch {
        // a packet not read is no reason to stop
      }
    });
    bot.on("messagestr", (message: string) => {
      if (message === `${bot.username} has made the advancement [Eye Spy]`) inside();
    });
  }
  return book;
}

/** Notes a stronghold seen (or the bot inside one): a new sighting when none is within STRONGHOLD_SAME, else that one seen again. Pure on the list. */
export function addStrongholdSighting(list: StrongholdSighting[], at: Vec3Like, block: string, how: StrongholdSighting["how"], from: Vec3Like, now = Date.now(), max = SIGHTINGS_MAX): { sighting: StrongholdSighting; fresh: boolean } {
  const same = list.find((s) => flat(s.at, at) <= STRONGHOLD_SAME);
  if (same) {
    same.seenAt = now;
    // Inside it is surer than seen; a nearer block than the one kept is the better way in.
    if (how === "inside" || (same.how === "seen" && flat(at, from) < flat(same.at, same.from))) {
      same.at = cell(at);
      same.block = block;
      same.how = how;
      same.from = cell(from);
    }
    return { sighting: same, fresh: false };
  }
  const added: StrongholdSighting = { at: cell(at), block, how, from: cell(from), seenAt: now, firstSeen: now };
  list.push(added);
  if (list.length > max) list.splice(0, list.length - max);
  return { sighting: added, fresh: true };
}

/** Notes a stronghold block the bot sees, or the bot inside one; only in the overworld, not a block it put down itself. */
export function noteStronghold(bot: Bot, at: Vec3Like, block: string, how: StrongholdSighting["how"] = "seen"): StrongholdSighting | null {
  if (normalizeDimension(bot.game?.dimension) !== "overworld" || !bot.entity) return null;
  const book = bookOf(bot);
  if (how === "seen" && book.placed.has(key(at))) return null;
  const here = bot.entity.position;
  const { sighting, fresh } = addStrongholdSighting(book.sightings, at, block, how, here);
  if (fresh || how === "inside") {
    if (fresh) book.stats.seen++;
    try {
      (bot.emit as (event: string, data: unknown) => boolean)("stronghold_seen", { at: sighting.at, block, how, from: sighting.from, distance: Math.round(Math.hypot(at.x + 0.5 - here.x, at.y + 0.5 - here.y, at.z + 0.5 - here.z)), fresh });
    } catch {
      // a listener's trouble is not the watcher's
    }
  }
  return sighting;
}

/** For a resumed run (its trace's stronghold_seen): the places kept again, told to no one. */
export function restoreStrongholds(bot: Bot, seen: ReadonlyArray<{ at: Vec3Like; block: string; how?: string; from?: Vec3Like | null; seenAt?: number | null }>): number {
  const book = bookOf(bot);
  let kept = 0;
  for (const s of seen) {
    if (addStrongholdSighting(book.sightings, s.at, s.block, s.how === "inside" ? "inside" : "seen", s.from ?? s.at, s.seenAt ?? Date.now()).fresh) kept++;
  }
  return kept;
}

const stateSets = new WeakMap<object, { states: Set<number>; blocks: number[] }>();
function signIds(bot: Bot): { states: Set<number>; blocks: number[] } {
  const registry = bot.registry as unknown as object;
  let ids = stateSets.get(registry);
  if (!ids) {
    const states = new Set<number>();
    const blocks: number[] = [];
    for (const name of STRONGHOLD_SIGN_BLOCKS) {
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
 * Whether a block is wet, an ocean ruin's: water as the game counts it (holdsWater: kelp, seagrass, a bubble column, anything
 * waterlogged) in it or on one of its six sides, or (ruin1) within WET_ABOVE straight above it. Before ruin1 only a block
 * named "water" on a side counted. Pure on `blockAt`.
 */
export function wetAt(blockAt: (p: Vec3) => Block | null, c: Vec3Like): boolean {
  const wet = strongholdSightKnobs.wet ? holdsWater : (b: Block | null): boolean => b?.name === "water";
  if (strongholdSightKnobs.wet && holdsWater(blockAt(new Vec3(c.x, c.y, c.z)))) return true;
  for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
    if (wet(blockAt(new Vec3(c.x + dx, c.y + dy, c.z + dz)))) return true;
  }
  if (!strongholdSightKnobs.wet) return false;
  for (let dy = 2; dy <= WET_ABOVE; dy++) if (holdsWater(blockAt(new Vec3(c.x, c.y + dy, c.z)))) return true;
  return false;
}

const profiles = new WeakMap<Bot, () => Perception>();

/**
 * One look from the eyes for a stronghold's blocks (in sight in the vanilla profile, through walls in the open one); the
 * nearest that is a sure sign and not the bot's own is noted. The sighting, or null.
 */
export function lookForStronghold(bot: Bot, p: Perception = profiles.get(bot)?.() ?? { mode: "open" }): StrongholdSighting | null {
  if (!bot.entity || normalizeDimension(bot.game?.dimension) !== "overworld") return null;
  const book = bookOf(bot);
  const { states, blocks } = signIds(bot);
  if (blocks.length === 0) return null;
  const sight = p.mode === "vanilla" || p.throughWalls === false;
  const eye = eyePosition(bot);
  let best: { at: Vec3Like; name: string; d: number } | null = null;
  const blockAt = (at: Vec3): Block | null => bot.blockAt(at);
  const consider = (c: Vec3Like, name: string): void => {
    const d = Math.hypot(c.x + 0.5 - eye.x, c.y + 0.5 - eye.y, c.z + 0.5 - eye.z);
    // The nearer only (ruin1: the look into the column above costs blocks, asked of those alone).
    if (best && d >= best.d) return;
    if (book.placed.has(key(c)) || !strongholdSign(name, c.y, false) || !strongholdSign(name, c.y, wetAt(blockAt, c))) return;
    best = { at: { x: c.x, y: c.y, z: c.z }, name, d };
  };
  if (sight) {
    const reach = Math.min(STRONGHOLD_LOOK_RANGE, viewDistance(bot), p.mode === "vanilla" ? Infinity : (p.radius ?? Infinity));
    const wanted = (id: number): boolean => states.has(id);
    const cells = visibleSurfaceOf(bot, reach, { key: `12e-stronghold#${book.chunks}`, wanted, sections: (e, r) => sectionsThatMayHold(bot, wanted, e, r) }, STRONGHOLD_LOOK_RAYS);
    for (const c of cells.values()) consider(c, bot.registry.blocksByStateId[c.stateId]?.name ?? "stone_bricks");
  } else {
    const reach = Math.min(STRONGHOLD_LOOK_RANGE, p.radius ?? STRONGHOLD_LOOK_RANGE);
    for (const c of bot.findBlocks({ matching: blocks, maxDistance: reach, count: 32 })) consider({ x: c.x, y: c.y, z: c.z }, bot.blockAt(c)?.name ?? "stone_bricks");
  }
  const found = best as { at: Vec3Like; name: string; d: number } | null;
  return found ? noteStronghold(bot, found.at, found.name) : null;
}

/** The watcher: in the overworld, a look every STRONGHOLD_LOOK_MS (longer when a look costs more). Install once (Body). */
export function watchStrongholds(bot: Bot, profile: () => Perception, everyMs = STRONGHOLD_LOOK_MS): void {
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
      if (bot.entity?.position && normalizeDimension(bot.game?.dimension) === "overworld" && !endEntered(bot)) {
        const eye = eyePosition(bot).floored().toString();
        if (lookDue({ eye, lastEye: book.lastEye, now: Date.now(), lastLook: book.lastLook, chunks: book.chunks, lookChunks: book.lookChunks })) {
          const t0 = Date.now();
          const chunks = book.chunks;
          lookForStronghold(bot);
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

/** The watcher stopped (a server test measuring the line); the book kept. */
export function stopWatchingStrongholds(bot: Bot): void {
  books.get(bot)?.stopWatch?.();
}

/** The nearest stronghold seen within `max` across of `from`, or null. */
export function strongholdSeen(bot: Bot, from: { x: number; z: number } = bot.entity.position, max = STRONGHOLD_GO_MAX): StrongholdSighting | null {
  if (!bot.entity) return null;
  return [...bookOf(bot).sightings].filter((s) => flat(s.at, from) <= max).sort((a, b) => flat(a.at, from) - flat(b.at, from))[0] ?? null;
}

const agoText = (ms: number): string => (ms < 60_000 ? "under a minute ago" : `${Math.round(ms / 60_000)} min ago`);

export interface StrongholdLineState {
  dimension: string;
  endEntered: boolean;
  /** An end portal frame among the observation's blocks round the bot: in the portal room, the line says nothing more. Its bricks in view hold no line back (z11f-s5r2 saw them and dug about). */
  framesInView: boolean;
  sighting: { at: Vec3Like; block: string; how: StrongholdSighting["how"]; distance: number; direction: string; agoMs: number } | null;
}

/** The observation's STRONGHOLD line (12e), or null. Pure. */
export function strongholdLineText(s: StrongholdLineState): string | null {
  if (s.dimension !== "overworld" || s.endEntered || !s.sighting || s.framesInView) return null;
  const f = s.sighting;
  const what = f.how === "inside" ? `the bot was inside it (Eye Spy) at (${f.at.x}, ${f.at.y}, ${f.at.z})` : `${f.block} at (${f.at.x}, ${f.at.y}, ${f.at.z})`;
  const way = f.direction === "below" || f.direction === "above" ? `${Math.round(f.distance)} blocks ${f.direction}` : `${Math.round(f.distance)} blocks ${f.direction} of here`;
  return `STRONGHOLD seen ${agoText(f.agoMs)}: ${what}, ${way}. mc.findStronghold() goes in there and on to the portal room, no eye thrown.`;
}

/** Which way across, or below or above when it is nearly straight down or up (z11f-s5r's Eye Spy: 15 straight below). */
function wayTo(here: Vec3Like, at: Vec3Like): string {
  const across = Math.hypot(at.x + 0.5 - here.x, at.z + 0.5 - here.z);
  if (across < 4 && Math.abs(at.y - here.y) > across) return at.y < here.y ? "below" : "above";
  return compassDirection(here, at);
}

/** The STRONGHOLD line now, or null. `framesInView`: an end portal frame among the observation's blocks. */
export function strongholdLine(bot: Bot, framesInView: boolean): string | null {
  if (normalizeDimension(bot.game?.dimension) !== "overworld" || !bot.entity) return null;
  const here = bot.entity.position;
  const s = strongholdSeen(bot);
  return strongholdLineText({
    dimension: "overworld",
    endEntered: endEntered(bot),
    framesInView,
    sighting: s ? { at: s.at, block: s.block, how: s.how, distance: Math.hypot(s.at.x - here.x, s.at.y - here.y, s.at.z - here.z), direction: wayTo(here, s.at), agoMs: Date.now() - s.seenAt } : null
  });
}


export function strongholdWatchStats(bot: Bot): Book["stats"] {
  return { ...bookOf(bot).stats };
}

/** For a test: every sighting and every own block forgotten. */
export function forgetStrongholdSightings(bot: Bot): void {
  const book = bookOf(bot);
  book.sightings.length = 0;
  book.placed.clear();
  book.lastEye = "";
  book.lastLook = 0;
  book.lookChunks = book.chunks;
}
