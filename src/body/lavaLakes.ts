// Round 9c: the lava lakes the bot has seen, for the bucket-cast portal. The owner, 2026-11-24 (translated), watching
// z7d-s3: "does the agent currently remember when it has already found a lava lake? It should, at least." In z7d-s3
// (line 055c1fa) mc.castPortal failed at a small lake at y -54 (57.7 min, step 9), three calls after it found "no site
// for the cast", and from 60 to 95 minutes the model walked the surface and dug down to -54 again and again, looking
// for lava with mc.findBlocks (in sight only); it found no lake in 37 minutes and kept the places by hand. The cast's
// own memory (castMemory.ts, 7u) keeps what its searches walked, heard and passed; nothing kept the lakes the eyes saw
// during other work. As the warped forests are kept (warpedForest.ts, 7t):
// - the eyes look every few seconds in the overworld for the tops of still lava (no lava over them) in sight, by the
//   profile's sight (in sight only in the vanilla profile, through walls in the open one), and keep the lakes seen per
//   bot and dimension for the run: the tops seen, merged where they lie together at one level, and whether the lake is
//   fit for the cast by the cast's own rules (caves.ts lakeFit: an edge site by castSite's planSite with lava enough
//   past the water's run, or still lava enough for the room beside it, ROOM_LAVA: the row of 4 and the buckets after);
// - mc.castPortal with no lake fit for it in sight goes first to the nearest kept lake that is fit (castFind.ts), not
//   to one its searches passed by or failed at, nor one a cast failed at, nor one it found no way to twice;
// - the observation names that lake while no portal is cast yet (11z: before the cast's buckets too, with what the cast
//   still needs); so does the cast's error when it did not go there itself;
// - 11z: a want of lava (mc.stripMine, mc.exploreCave) is met by such a lake kept within the cast's trip (lakeKnown):
//   no digging or exploring for another.
// The owner's third word the same day (translated): "keep them even before a lake is wanted, so that at least one is
// always remembered and found again easily later while other work is done; and a portal cast already begun, or one
// already standing, of course, he should always find again." So the book also keeps the cast's own frames: where a cast
// began (its site, whether a room, what lava it used) and how far it came, or that it lit the portal. mc.castPortal goes
// back to its own frame begun and finishes it there (castPortal.ts: each step skipped that the blocks show done), and to
// its own portal when one stands; the observation names them. The last lake fit for the cast is never the one let go when
// the book is full.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { castMemory, forgetWithCasts, type CastMemory } from "./castMemory";
import { bucketHint } from "./castKit";
// 11z: the cast's own kit rule for the line and a want met (castPortal.ts imports this file too; used at call time only).
import { castMissing } from "./castPortal";
import { compassDirection } from "./hearing";
import { isSpring, lavaAtOf } from "./lavaKind";
import type { Perception } from "./perception";
import { blockInSight, eyePosition, viewDistance } from "./sight";

/**
 * How often the eyes look, at the least (longer when a look costs more: 50 times its time); a look only when the eyes
 * moved to another cell (or after SAME_PLACE_MS). Once a second (the owner's fourth word: a lake remembered the first
 * time it is seen, even one block of it): a glimpse through a gap while walking lasts a second or two.
 */
export const LAKE_LOOK_MS = 1000;
/** A look with the eyes in the same cell is made again only after this long. */
const SAME_PLACE_MS = 20_000;
/** How far the eyes look (the vanilla profile's view distance when less). */
export const LAKE_LOOK_RANGE = 64;
const SIDE_STEPS: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
/** Lava cells a look takes from the block search, the nearest (a deep lake's cells under its top are nearer than a far top). */
const LOOK_CANDIDATES = 20_000;
/** Tops not kept yet a look checks for sight, the nearest first. */
const SIGHT_CHECKS = 400;
/** Tops this near one another at one level (on x and on z) are one lake: a strip out of sight between two parts seen is no gap. */
export const SAME_LAKE = 2;
/** Tops kept per lake, and lakes per dimension (the oldest seen go first). */
const CELLS_MAX = 2048;
const LAKES_MAX = 64;
/** The still lava a lake needs before its fit for the cast is judged (caves.ts EDGE_LAKE_SEEN: lakeFit says null below it). */
const JUDGE_FROM = 8;
/** The cast goes to a kept lake within this (about the loaded world); one further off the model is told of. */
export const LAKE_TRIP_MAX = 160;
/** The observation names a kept lake within this. */
const LINE_MAX = 400;
/** The cast's walks to a lake that found no way before it is left. */
export const TRIP_FAILS_MAX = 2;

export type LakeFit = "edge" | "room" | null;

export interface LavaLake {
  /** The level of its top. */
  y: number;
  /** The still lava tops seen (keys "x,y,z"), at most CELLS_MAX. */
  cells: Set<string>;
  /** A top seen, the nearest to where the bot stood at the latest sighting; where the bot stood, and when. */
  at: Vec3Like;
  from: Vec3Like;
  seenAt: number;
  /** The cast's rule (caves.ts lakeFit), judged with `fitFor` tops seen; undefined until judged. */
  fit?: LakeFit;
  fitFor?: number;
  /** The cast's walks there that found no way. */
  tripFails?: number;
  /** Why a cast failed at it. */
  castFailed?: string;
}

/**
 * A frame the cast began (castPortal.ts): its site's plan (the frame's origin and axes, a 3-long edge, the room), the
 * lava the site was found at, the steps done, and whether it is lit; why the latest call at it stopped, and how many
 * calls back at it failed. `plan` is castSite's SitePlan (not imported: castSite reads castPortal's types).
 */
export interface CastFrame {
  plan: { frame: { origin: Vec3; lake: Vec3; along: Vec3 }; three: boolean; room?: unknown; digs: unknown[]; lavaOff: number; endStands: number };
  lava: Vec3[];
  steps: string[];
  lit: boolean;
  /** Why the latest call at it stopped ("cut": a reflex or the program's end). */
  why?: string;
  /** Calls back at it that failed; at FRAME_RESUMES_MAX it is left (why in `left`). */
  resumesFailed: number;
  left?: string;
  at: number;
}

/** Calls back at a frame begun that may fail before it is left. */
export const FRAME_RESUMES_MAX = 2;
/** The cast goes back to its own frame or portal within this. */
export const FRAME_BACK_MAX = 200;

/** The lakes kept in one dimension, with each kept top's lake; the cast's own frames there. */
export interface LakeBook {
  lakes: LavaLake[];
  byCell: Map<string, LavaLake>;
  frames: CastFrame[];
}

export const newLakeBook = (): LakeBook => ({ lakes: [], byCell: new Map(), frames: [] });

const key = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;
const parse = (k: string): Vec3Like => {
  const [x, y, z] = k.split(",").map(Number);
  return { x, y, z };
};
const cell = (p: Vec3Like): Vec3Like => ({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });
const dist = (a: Vec3Like, b: Vec3Like): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** The keys within SAME_LAKE of `p` on x and z, at its level. */
function around(p: Vec3Like, r = SAME_LAKE): string[] {
  const out: string[] = [];
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) out.push(`${p.x + dx},${p.y},${p.z + dz}`);
  return out;
}

/**
 * Notes still lava tops seen from `from`: those together with a kept lake's tops (SAME_LAKE) go to it, lakes the new
 * tops join become one, the rest make lakes of their own. Pure on the book. The lakes that are new or grew.
 */
export function addTops(book: LakeBook, tops: Vec3Like[], from: Vec3Like, now = Date.now()): LavaLake[] {
  const fresh = new Map<string, Vec3Like>();
  for (const t of tops) {
    const c = cell(t);
    const k = key(c);
    if (!book.byCell.has(k)) fresh.set(k, c);
  }
  const touched = new Set<LavaLake>();
  // The new tops in groups (together at one level), each joined to the kept lakes beside it.
  const done = new Set<string>();
  for (const [k0, t0] of fresh) {
    if (done.has(k0)) continue;
    done.add(k0);
    const group = [t0];
    for (let i = 0; i < group.length; i++) {
      for (const k of around(group[i])) {
        const n = fresh.get(k);
        if (n && !done.has(k)) {
          done.add(k);
          group.push(n);
        }
      }
    }
    const joined = new Set<LavaLake>();
    for (const t of group) for (const k of around(t)) {
      const lake = book.byCell.get(k);
      if (lake) joined.add(lake);
    }
    let lake: LavaLake;
    if (joined.size === 0) {
      lake = { y: t0.y, cells: new Set(), at: t0, from: cell(from), seenAt: now };
      book.lakes.push(lake);
    } else {
      const [first, ...rest] = [...joined];
      lake = first;
      // Lakes the new tops join are one: the others' tops to the first, their marks kept.
      for (const other of rest) {
        for (const k of other.cells) {
          if (lake.cells.size >= CELLS_MAX) break;
          lake.cells.add(k);
          book.byCell.set(k, lake);
        }
        for (const k of other.cells) if (book.byCell.get(k) === other) book.byCell.delete(k);
        lake.tripFails = Math.max(lake.tripFails ?? 0, other.tripFails ?? 0) || undefined;
        lake.castFailed = lake.castFailed ?? other.castFailed;
        book.lakes.splice(book.lakes.indexOf(other), 1);
        touched.delete(other);
      }
    }
    for (const t of group) {
      if (lake.cells.size >= CELLS_MAX) break;
      lake.cells.add(key(t));
      book.byCell.set(key(t), lake);
    }
    touched.add(lake);
  }
  // Each lake seen now: where from, and its top seen now nearest that.
  const f = cell(from);
  const nearest = new Map<LavaLake, Vec3Like>();
  for (const t of tops) {
    const c = cell(t);
    const lake = book.byCell.get(key(c));
    if (!lake) continue;
    const best = nearest.get(lake);
    if (!best || dist(c, f) < dist(best, f)) nearest.set(lake, c);
  }
  for (const [lake, c] of nearest) {
    lake.at = c;
    lake.from = f;
    lake.seenAt = now;
  }
  // The oldest seen out first when there are too many; a lake fit for the cast only when no other is left to go (9c:
  // at least one lake is always remembered).
  while (book.lakes.length > LAKES_MAX) {
    const pool = book.lakes.filter((l) => !l.fit);
    const oldest = (pool.length > 0 ? pool : book.lakes).reduce((a, b) => (b.seenAt < a.seenAt ? b : a));
    for (const k of oldest.cells) if (book.byCell.get(k) === oldest) book.byCell.delete(k);
    book.lakes.splice(book.lakes.indexOf(oldest), 1);
    touched.delete(oldest);
  }
  return [...touched];
}

/** The lake's top nearest `p` and its distance (up to `limit` tops looked at). Pure. */
export function nearestTop(lake: LavaLake, p: Vec3Like, limit = CELLS_MAX): { top: Vec3Like; distance: number } {
  let best = lake.at;
  let d = dist(lake.at, p);
  let n = 0;
  for (const k of lake.cells) {
    if (++n > limit) break;
    const c = parse(k);
    const e = dist(c, p);
    if (e < d) {
      d = e;
      best = c;
    }
  }
  return { top: best, distance: d };
}

/** Whether the lake has a top within `r` (on x and z, at its level, or one off in y) of `p`. Pure. */
function lakeNear(lake: LavaLake, p: Vec3Like, r: number): boolean {
  for (const dy of [0, -1, 1]) {
    if (p.y + dy !== lake.y) continue;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) if (lake.cells.has(`${p.x + dx},${lake.y},${p.z + dz}`)) return true;
  }
  return false;
}

/**
 * Why the cast does not go to this lake again, or null: a cast failed at it; no way found to it TRIP_FAILS_MAX
 * times; the cast's search passed it by (castMemory's passed: its tops or where it was passed); a site at it that
 * could not be made or cast at (castMemory's badSites). Pure.
 */
export function leftWhy(lake: LavaLake, mem: Pick<CastMemory, "passed" | "badSites"> | null): string | null {
  if (lake.castFailed) return `a cast failed at it (${lake.castFailed})`;
  if ((lake.tripFails ?? 0) >= TRIP_FAILS_MAX) return `no way found to it ${lake.tripFails} times`;
  if (!mem) return null;
  for (const p of mem.passed) {
    const [small, big] = p.cells.size <= lake.cells.size ? [p.cells, lake.cells] : [lake.cells, p.cells];
    let hit = false;
    for (const k of small) if (big.has(k)) {
      hit = true;
      break;
    }
    if (hit || lakeNear(lake, cell(p.at), SAME_LAKE)) return `the cast's search passed it by (${p.why})`;
  }
  // A site's (0,1,2) is one over the shore, the edge beside it: a top within 3 of the cell under it.
  for (const b of mem.badSites) if (lakeNear(lake, { x: b.at.x, y: b.at.y - 1, z: b.at.z }, 3)) return `a site at it failed (${b.why})`;
  return null;
}

export interface LakeOffer {
  lake: LavaLake;
  top: Vec3Like;
  distance: number;
  /** Not known fit: lava seen there, a block or a few, the rest of the lake perhaps under the rock (to be dug free). */
  partly?: boolean;
}

/**
 * The lake the cast goes to, from `here`: fit for the cast, not left (leftWhy), the nearest top within `max`; none
 * when the bot is at a fit lake already (one with a top within SAME_LAKE of a top in sight now). With `partly` (the
 * owner's fourth word: "even when only one block of the lake is visible and the rest walled in, dig the lava free"):
 * when no fit lake is known and no lava is in sight here, the nearest lava seen that is not left, whatever its size
 * then. Pure.
 */
export function lakeToOffer(lakes: readonly LavaLake[], here: Vec3Like, mem: Pick<CastMemory, "passed" | "badSites"> | null, options: { inSight?: readonly Vec3Like[]; skip?: ReadonlySet<LavaLake>; max?: number; partly?: boolean } = {}): LakeOffer | null {
  const max = options.max ?? LAKE_TRIP_MAX;
  const open = lakes.filter((l) => !leftWhy(l, mem) && !options.skip?.has(l));
  const fit = open.filter((l) => l.fit);
  const inSight = options.inSight ?? [];
  if (inSight.some((t) => lakes.some((l) => l.fit && !leftWhy(l, mem) && lakeNear(l, cell(t), SAME_LAKE)))) return null;
  const nearest = (list: LavaLake[]): LakeOffer | null => {
    let best: LakeOffer | null = null;
    for (const lake of list) {
      const n = nearestTop(lake, here);
      if (n.distance > max) continue;
      if (!best || n.distance < best.distance) best = { lake, ...n };
    }
    return best;
  };
  const best = nearest(fit);
  if (best || !options.partly || inSight.length > 0) return best;
  const some = nearest(open.filter((l) => !l.fit));
  return some ? { ...some, partly: true } : null;
}

/** The lake in a few words: where, its size, its fit, how far which way. */
export function lakeWord(lake: LavaLake, here: Vec3Like): string {
  const { top, distance } = nearestTop(lake, here);
  const dir = compassDirection(here, top);
  const where = dir === "here" ? `${Math.round(distance)} blocks ${top.y < here.y ? "below" : "above"} here` : `${Math.round(distance)} blocks ${dir} of here`;
  if (!lake.fit) return `(${top.x}, ${top.y}, ${top.z}), ${lake.cells.size} still lava seen (more of the lake may lie under the rock), ${where}`;
  const kind = lake.fit === "edge" ? "an edge to cast at" : "a room beside it";
  return `(${top.x}, ${top.y}, ${top.z}), ${lake.cells.size} still lava seen, fit for the cast (${kind}), ${where}`;
}

// ---- the bot's book --------------------------------------------------------------------------------------

interface Book {
  dims: Map<string, LakeBook>;
  watching: boolean;
  /** A portal cast by mc.castPortal in this run: the observation's line is said no more. */
  cast: boolean;
  judging: boolean;
  /** The watcher's stop (stopWatchingLavaLakes), while it runs. */
  stopWatch?: () => void;
  lastEye: string;
  lastLook: number;
  stats: { looks: number; lookMsMax: number; lookMsTotal: number; judged: number; judgeMsMax: number };
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) {
    book = { dims: new Map(), watching: false, cast: false, judging: false, lastEye: "", lastLook: 0, stats: { looks: 0, lookMsMax: 0, lookMsTotal: 0, judged: 0, judgeMsMax: 0 } };
    books.set(bot, book);
  }
  return book;
}

/** The lakes kept in the dimension the bot is in. */
export function lakeBook(bot: Bot): LakeBook {
  return dimBook(bot, normalizeDimension(bot.game?.dimension));
}

function dimBook(bot: Bot, dimension: string): LakeBook {
  const book = bookOf(bot);
  let b = book.dims.get(dimension);
  if (!b) book.dims.set(dimension, (b = newLakeBook()));
  return b;
}

/**
 * 11x (--resume): the lakes an earlier run's eyes judged fit for the cast (its trace's lava_lake_seen), kept again in the
 * overworld's book whatever dimension the bot is in: the top seen as a lake's (a lake kept there already or beside it
 * takes it), with the fit judged then for the still lava seen then; the rest of each lake joins it when the eyes see it
 * again. Told to no one. The number of lakes kept as new.
 */
export function restoreLavaLakes(bot: Bot, lakes: ReadonlyArray<{ at: Vec3Like; fit: LakeFit; still?: number; from?: Vec3Like | null; seenAt?: number | null }>, dimension = "overworld"): number {
  const b = dimBook(bot, dimension);
  let kept = 0;
  for (const l of lakes) {
    const top = cell(l.at);
    const had = new Set(b.lakes);
    if (addTops(b, [top], l.from ?? top, l.seenAt ?? Date.now()).some((lake) => !had.has(lake))) kept++;
    const lake = b.byCell.get(key(top));
    if (lake && lake.fit === undefined && l.fit) {
      lake.fit = l.fit;
      lake.fitFor = Math.max(lake.cells.size, l.still ?? 0);
    }
  }
  return kept;
}

/** For the trace (runner.ts "lava_lake_seen"): a lake judged fit for the cast the first time. Nothing in the body reads it. */
function tell(bot: Bot, data: Record<string, unknown>): void {
  try {
    (bot.emit as (event: string, data: unknown) => boolean)("lava_lake_seen", data);
  } catch {
    // a listener's trouble is not the watcher's
  }
}

/** Still lava tops seen (the watcher, the cast's own looks): kept. */
export function noteLavaTops(bot: Bot, tops: Vec3Like[]): LavaLake[] {
  if (tops.length === 0 || !bot.entity) return [];
  return addTops(lakeBook(bot), tops, bot.entity.position);
}

/** The lava block's still state and its states' range, or null in a registry with none. */
function lavaStates(bot: Bot): { id: number; still: number; min: number; max: number } | null {
  const lava = bot.registry.blocksByName.lava as unknown as { id: number; minStateId?: number; maxStateId?: number; defaultState?: number } | undefined;
  if (!lava || lava.minStateId === undefined || lava.maxStateId === undefined) return null;
  // The only property is the level, 0 (a source) first.
  return { id: lava.id, still: lava.minStateId, min: lava.minStateId, max: lava.maxStateId };
}

/**
 * One look from the eyes: the lava cells within reach (the block search), their tops (still, no lava over them), those
 * not kept yet checked for sight (the vanilla profile; the open one sees through walls), the nearest first, kept.
 * Not a spring (10w, lavaKind.ts: a single source a fall or a stream runs out of is no lake). The number of tops newly kept.
 */
export function lookForLakes(bot: Bot, p: Perception = profiles.get(bot)?.() ?? { mode: "open" }): number {
  if (!bot.entity || normalizeDimension(bot.game?.dimension) !== "overworld") return 0;
  const states = lavaStates(bot);
  if (!states) return 0;
  // perception.ts's inSightOnly (not imported: perception.ts reads observe.ts, which says this file's line).
  const sight = p.mode === "vanilla" || p.throughWalls === false;
  const reach = Math.min(LAKE_LOOK_RANGE, sight && p.mode === "vanilla" ? viewDistance(bot) : (p.radius ?? LAKE_LOOK_RANGE));
  const found = bot.findBlocks({ matching: states.id, maxDistance: reach, count: LOOK_CANDIDATES });
  const world = bot.world as unknown as { getBlockStateId(p: Vec3): number | null | undefined };
  const book = lakeBook(bot);
  const eye = eyePosition(bot);
  const tops: Vec3Like[] = [];
  let checks = 0;
  const over = new Vec3(0, 0, 0);
  const lavaAt = lavaAtOf(bot);
  for (const c of found) {
    if (world.getBlockStateId(c) !== states.still) continue;
    over.set(c.x, c.y + 1, c.z);
    const above = world.getBlockStateId(over);
    if (above === null || above === undefined || (above >= states.min && above <= states.max)) continue;
    if (book.byCell.has(key(c))) continue;
    if (isSpring(c, lavaAt)) continue;
    // Through walls (the open profile) only lava open to the air over it: deep down every pocket in the rock is lava.
    const shapes = bot.registry.blocksByStateId as Record<number, { boundingBox?: string } | undefined>;
    const empty = (id: number | null | undefined): boolean => id !== null && id !== undefined && !(id >= states.min && id <= states.max) && shapes[id]?.boundingBox === "empty";
    if (!sight && !empty(above)) continue;
    if (sight) {
      // Only a top with an open cell over or beside it can be in sight: deep down most tops near are pockets with rock
      // all round, and they would use up the look's sight checks before a lake further off is looked at.
      if (!empty(above) && !SIDE_STEPS.some(([dx, dz]) => empty(world.getBlockStateId(over.set(c.x + dx, c.y, c.z + dz))))) continue;
      if (++checks > SIGHT_CHECKS) break;
      if (!blockInSight(bot, c, eye, reach)) continue;
    }
    tops.push({ x: c.x, y: c.y, z: c.z });
  }
  noteLavaTops(bot, tops);
  return tops.length;
}

/** The lake as caves.ts's lakeFit takes it. */
function asSeen(lake: LavaLake): { still: number; y: number; nearest: Vec3Like; middle: Vec3Like; cells: Vec3Like[] } {
  const cells = [...lake.cells].map(parse);
  const n = cells.length || 1;
  const middle = { x: cells.reduce((s, c) => s + c.x, 0) / n, y: lake.y, z: cells.reduce((s, c) => s + c.z, 0) / n };
  // The tops nearest where it was seen from first: lakeFit looks at the first tops' frames only.
  cells.sort((a, b) => dist(a, lake.from) - dist(b, lake.from));
  return { still: lake.cells.size, y: lake.y, nearest: lake.at, middle, cells };
}

/** Whether the lake's fit is to be judged (again): never judged, or grown by a quarter since, and not an edge already. */
function toJudge(lake: LavaLake): boolean {
  if (lake.cells.size < JUDGE_FROM) return false;
  if (lake.fit === undefined) return true;
  return lake.fit !== "edge" && lake.cells.size >= (lake.fitFor ?? 0) * 1.25 + 2;
}

/**
 * The cast's rule for the lakes to judge (caves.ts lakeFit, loaded when first needed: caves.ts reads castFind's
 * bounds, and castFind reads this file), at most `most` of them, the nearest first.
 */
export async function judgeLakes(bot: Bot, most = 2): Promise<number> {
  const book = bookOf(bot);
  if (book.judging || !bot.entity) return 0;
  const here = bot.entity.position;
  const todo = lakeBook(bot)
    .lakes.filter(toJudge)
    .sort((a, b) => dist(a.at, here) - dist(b.at, here))
    .slice(0, most);
  if (todo.length === 0) return 0;
  book.judging = true;
  try {
    const { lakeFit } = await import("./caves");
    for (const lake of todo) {
      const t0 = Date.now();
      const had = lake.fit;
      lake.fit = lakeFit(asSeen(lake), (p) => bot.blockAt(p) as never);
      lake.fitFor = lake.cells.size;
      book.stats.judged++;
      book.stats.judgeMsMax = Math.max(book.stats.judgeMsMax, Date.now() - t0);
      if (lake.fit && !had) tell(bot, { at: lake.at, still: lake.cells.size, fit: lake.fit, from: lake.from, distance: Math.round(dist(lake.at, bot.entity.position)) });
      await new Promise((r) => setImmediate(r));
    }
  } finally {
    book.judging = false;
  }
  return todo.length;
}

/** The profile each bot's looks use (perception.ts perceptionOf, given by the Body). */
const profiles = new WeakMap<Bot, () => Perception>();

/**
 * The watcher: in the overworld, a look every LAKE_LOOK_MS (longer when a look costs more), the lakes grown judged.
 * Install once (Body), with the bot's perception profile.
 */
export function watchLavaLakes(bot: Bot, profile: () => Perception, everyMs = LAKE_LOOK_MS): void {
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
      if (bot.entity?.position && normalizeDimension(bot.game?.dimension) === "overworld") {
        const eye = eyePosition(bot).floored().toString();
        if (eye !== book.lastEye || Date.now() - book.lastLook >= SAME_PLACE_MS) {
          const t0 = Date.now();
          lookForLakes(bot);
          cost = Date.now() - t0;
          book.lastEye = eye;
          book.lastLook = Date.now();
          book.stats.looks++;
          book.stats.lookMsTotal += cost;
          book.stats.lookMsMax = Math.max(book.stats.lookMsMax, cost);
          void judgeLakes(bot).catch(() => undefined);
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

/** The watcher stopped (a server test that measures something the looks' time could shift); the book kept. */
export function stopWatchingLavaLakes(bot: Bot): void {
  books.get(bot)?.stopWatch?.();
}

/** The lake the cast goes to from here (lakeToOffer with the cast memory), the lakes not judged yet judged first. */
export async function lakeForCast(bot: Bot, inSight: readonly Vec3Like[], skip?: ReadonlySet<LavaLake>, max = LAKE_TRIP_MAX): Promise<LakeOffer | null> {
  if (normalizeDimension(bot.game?.dimension) !== "overworld" || !bot.entity) return null;
  if (inSight.length > 0) noteLavaTops(bot, inSight as Vec3Like[]);
  await judgeLakes(bot, 4).catch(() => 0);
  return lakeToOffer(lakeBook(bot).lakes, bot.entity.position, castMemory(bot), { inSight, ...(skip ? { skip } : {}), max, partly: true });
}

/** The cast found no way to the lake. */
export function lakeTripFailed(lake: LavaLake): void {
  lake.tripFails = (lake.tripFails ?? 0) + 1;
}

/** A cast failed at the lake whose lava it used (`lava`: the tops the cast saw): those lakes are not offered again. */
export function lakeCastFailed(bot: Bot, lava: readonly Vec3Like[], why: string): void {
  if (lava.length === 0) return;
  noteLavaTops(bot, lava as Vec3Like[]);
  const book = lakeBook(bot);
  for (const t of lava) {
    const lake = book.byCell.get(key(cell(t)));
    if (lake && !lake.castFailed) lake.castFailed = why;
  }
}

/** mc.castPortal lit a portal: the observation's line is said no more in this run. */
export function notePortalCast(bot: Bot): void {
  bookOf(bot).cast = true;
}

/**
 * Whether the cast passed by or failed at the lake whose tops are `cells` (exploreCave's lake fit for the cast, 9c):
 * why, or null. In z7d-s3 four calls of mc.exploreCave({ want: { lava: true } }) stopped within 0.1 s at the small
 * lake a cast had just failed at (59.3 to 61.7 min), "a lava lake fit for the cast: 13 still lava".
 */
export function castLeftAt(bot: Bot, cells: readonly Vec3Like[]): string | null {
  if (cells.length === 0 || normalizeDimension(bot.game?.dimension) !== "overworld") return null;
  const mem = castMemory(bot);
  const keys = new Set(cells.map((c) => key(cell(c))));
  const book = lakeBook(bot);
  for (const k of keys) {
    const lake = book.byCell.get(k);
    if (lake?.castFailed) return `a cast failed at it (${lake.castFailed})`;
  }
  const probe: LavaLake = { y: cell(cells[0]).y, cells: keys, at: cell(cells[0]), from: cell(cells[0]), seenAt: 0 };
  return leftWhy(probe, mem);
}

/**
 * 11z: the buckets the cast still needs, in words ("" when none): the bucket part of castPortal's own castMissing and
 * the iron for a bucket (castKit's bucketHint), so the words follow the cast's kit rule wherever it changes.
 */
export function bucketsMissing(bot: Bot): string {
  const need = castMissing(bot).filter((m) => /bucket/.test(m));
  return need.length > 0 ? `${need.join(" and ")}; ${bucketHint(bot).trim().replace(/^\(|\)$/g, "")}` : "";
}

/**
 * The observation's line (9c): in the overworld, no portal cast in this run, and a kept lake fit for the cast not
 * left: where it is and that mc.castPortal goes there itself (within LAKE_TRIP_MAX), or that the bot goes there first.
 * "" otherwise. Lava of unknown size (partly) only with the cast's buckets carried. 11z (z11f-s5, server 5): the line
 * came only with both buckets carried; the bot had a water bucket and 1 iron ingot, so the lake it saw at the surface
 * at 2.1 min (16 still lava, fit for a room, 37 blocks off at 49.5 min) was never named, and the model dug down for a
 * lake (mc.stripMine({ want: { lava: true } }) at 49.8 min). Now a fit lake is named before the buckets too, with what
 * the cast still needs.
 */
export function lavaLakeLine(bot: Bot): string {
  if (!bot.entity || normalizeDimension(bot.game?.dimension) !== "overworld" || bookOf(bot).cast) return "";
  const need = bucketsMissing(bot);
  const here = bot.entity.position;
  const offer = lakeToOffer(lakeBook(bot).lakes, here, castMemory(bot), { max: LINE_MAX, partly: !need });
  if (!offer) return "";
  const how = offer.distance > LAKE_TRIP_MAX ? `mc.goTo there first, then mc.castPortal()` : offer.partly ? "mc.castPortal() goes there and digs it free when no lava is in sight" : "mc.castPortal() goes there itself when no lake fit for it is in sight";
  return `${offer.partly ? "LAVA" : "LAVA LAKE"} seen: ${lakeWord(offer.lake, here)}; ${how}${need ? `; the cast still needs ${need}` : ""}.`;
}

/**
 * 11z: a want of lava already met by memory (mc.stripMine, mc.exploreCave with want: { lava: true }): a kept lake fit
 * for the cast within the cast's own trip (LAKE_TRIP_MAX, lakeToOffer as the cast's search takes it), not left (no
 * cast failed at it, no way found twice, not passed by, no site failed at it). Null outside the overworld or with none.
 * In z11f-s5 the model called mc.stripMine({ want: { lava: true } }) 37 blocks from a fit lake the eyes had kept.
 */
export function lakeKnown(bot: Bot): LakeOffer | null {
  if (!bot.entity || normalizeDimension(bot.game?.dimension) !== "overworld") return null;
  return lakeToOffer(lakeBook(bot).lakes, bot.entity.position, castMemory(bot), { max: LAKE_TRIP_MAX });
}

/** 11z: the lake that met a want of lava, for a call's result. */
export interface LakeKnown {
  at: Vec3Like;
  still: number;
  fit: "edge" | "room";
  distance: number;
}

/**
 * 11z: the words of a want of lava met by a kept lake (lakeKnown), from where the bot stands now: `lake` (a lava lake
 * seen before: where, its size and fit, how far which way), `found` for stoppedBecause, `next` (mc.castPortal() goes
 * there itself; first what the cast still needs, by castPortal's own castMissing), and `known` for the result.
 */
export function lakeKnownWords(bot: Bot, lake: LavaLake): { lake: string; found: string; next: string; known: LakeKnown } {
  const here = bot.entity.position;
  const { top, distance } = nearestTop(lake, here);
  const missing = castMissing(bot);
  const hint = missing.some((m) => /bucket/.test(m)) ? ` (${bucketHint(bot).trim().replace(/^\(|\)$/g, "")})` : "";
  const first = missing.length > 0 ? `first get what the cast still needs: ${missing.join(", ")}${hint}; then ` : "";
  const words = `a lava lake seen before, ${lakeWord(lake, here)}`;
  return {
    lake: words,
    found: `found: ${words}: no digging for another`,
    next: `${first}mc.castPortal() goes to that lake itself and casts there, timeout_seconds 600`,
    known: { at: top, still: lake.cells.size, fit: lake.fit === "edge" ? "edge" : "room", distance: Math.round(distance) }
  };
}

// ---- the cast's own frames ---------------------------------------------------------------------------------

/** The frame's ten cells in the scheme's (x, z, y): the bottom, the two columns, the top. */
export const FRAME_CELLS: Array<[number, number, number]> = [[1, 1, 0], [1, 2, 0], [1, 0, 1], [1, 0, 2], [1, 0, 3], [1, 3, 1], [1, 3, 2], [1, 3, 3], [1, 1, 4], [1, 2, 4]];

/** The world cell of a frame's scheme cell (castPortal.ts cellOf). */
export function frameAt(f: Pick<CastFrame, "plan">, x: number, z: number, y: number): Vec3 {
  const { origin, lake, along } = f.plan.frame;
  return origin.plus(lake.scaled(x)).plus(along.scaled(z)).offset(0, y, 0);
}

/** The cell that names a frame: the scheme's (1,0,1), the edge's first cell (or the room's row's). */
export function frameCell(f: Pick<CastFrame, "plan">): Vec3 {
  const { origin, lake } = f.plan.frame;
  return origin.plus(lake).offset(0, 1, 0);
}

/** A frame begun (the site dug out, the build about to start), kept; the same site begun again is the one kept. */
export function noteCastFrame(bot: Bot, plan: CastFrame["plan"], lava: Vec3[], steps: string[]): CastFrame {
  const frames = lakeBook(bot).frames;
  const { origin, lake, along } = plan.frame;
  let f = frames.find((x) => x.plan.frame.origin.equals(origin) && x.plan.frame.lake.equals(lake) && x.plan.frame.along.equals(along));
  if (!f) {
    f = { plan, lava, steps, lit: false, resumesFailed: 0, at: Date.now() };
    frames.push(f);
  } else {
    f.steps = steps;
    f.at = Date.now();
  }
  return f;
}

/** The frame lit: a portal of the bot's own. */
export function noteFrameLit(f: CastFrame): void {
  f.lit = true;
  f.why = undefined;
}

/** The latest call at the frame stopped: why ("cut" when a reflex or the program's end broke it off). A failed call that had come back to it counts. */
export function noteFrameStopped(f: CastFrame, why: string, resumed: boolean): void {
  f.why = why;
  if (resumed && why !== "cut") f.resumesFailed++;
  if (f.resumesFailed >= FRAME_RESUMES_MAX) f.left = `${f.resumesFailed} calls back at it failed (${why.slice(0, 100)})`;
}

/** The cast's own frame to go back to from `here`: a lit portal first, then one begun and not left; the nearest, within `max`. Pure. */
export function frameToResume(frames: readonly CastFrame[], here: Vec3Like, max = FRAME_BACK_MAX): CastFrame | null {
  const near = frames.filter((f) => !f.left && dist(frameCell(f), here) <= max);
  const by = (a: CastFrame, b: CastFrame): number => dist(frameCell(a), here) - dist(frameCell(b), here);
  return near.filter((f) => f.lit).sort(by)[0] ?? near.sort(by)[0] ?? null;
}

/** The cast's frames in the bot's dimension. */
export function castFrames(bot: Bot): CastFrame[] {
  return lakeBook(bot).frames;
}

/** The frame in a few words: where, how far which way. */
function frameWord(f: CastFrame, here: Vec3Like): string {
  const c = frameCell(f);
  return `(${c.x}, ${c.y}, ${c.z}), ${Math.round(dist(c, here))} blocks ${compassDirection(here, c)} of here`;
}

/**
 * The observation's line for the cast's own places (9c): its portal ("the way into the Nether and back"), else a frame
 * it began and has not left ("mc.castPortal() goes back to it and finishes it"), else a lake fit for the cast
 * (lavaLakeLine). "" with none.
 */
export function castPlaceLine(bot: Bot): string {
  if (!bot.entity || normalizeDimension(bot.game?.dimension) !== "overworld") return "";
  const here = bot.entity.position;
  const by = (a: CastFrame, b: CastFrame): number => dist(frameCell(a), here) - dist(frameCell(b), here);
  const lit = castFrames(bot).filter((f) => f.lit && !f.left).sort(by)[0];
  if (lit) return `NETHER PORTAL cast by you at ${frameWord(lit, here)}: the way into the Nether and back (mc.goTo there, then mc.enterPortal()).`;
  const begun = castFrames(bot).filter((f) => !f.lit && !f.left).sort(by)[0];
  if (begun) return `PORTAL CAST BEGUN at ${frameWord(begun, here)}, not lit (${begun.steps.length ? `done: ${begun.steps[begun.steps.length - 1]}` : "its site dug out"}${begun.why ? `; stopped: ${begun.why.slice(0, 80)}` : ""}): mc.castPortal() goes back to it and finishes it.`;
  return lavaLakeLine(bot);
}

/** For the server tests: the watcher's costs. */
export function lakeWatchStats(bot: Bot): Book["stats"] {
  return { ...bookOf(bot).stats };
}

/** For a test: everything forgotten (castMemory's forgetCasts does it too). */
export function forgetLavaLakes(bot: Bot): void {
  const book = bookOf(bot);
  book.dims.clear();
  book.judging = false;
  book.cast = false;
  book.lastEye = "";
  book.lastLook = 0;
}

forgetWithCasts(forgetLavaLakes);
