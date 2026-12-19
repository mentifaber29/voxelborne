// Round 25e (docs/phases/25e.md): the way back along the known way, the half that acts; trail.ts decides (read its head: z25f,
// the owner's word of 2026-12-10, the design). Not the reflexes' trail (reflexes.ts noteTrail, 10m): that one is the last two
// minutes of positions for a retreat; this one is the Nether's way, cell by cell, kept per world.
// - watchTrails (Body) and trailTick (nav.ts's one physicsTick listener of the body, 5p: no listener more): each physics tick in
//   the Nether the cell the feet stand on (the block's cell over the floor the body
//   stands on: nav.ts supportingCell at an edge; a ladder's or a vine's cell while climbing) goes into the piece being walked,
//   whatever moves the bot. A fall, a teleport, lava, a ride, a death or the way out of the Nether ends the piece (trail.ts).
//   The pieces are the bot's book (in the process); with a store (the brain's, brain/memory/trails.ts, handed at each task's
//   start: keepTrailStore) they are written beside the world's places.json, a piece ended at once, the one being walked every
//   TRAIL_SAVE_MS, and the world's other agents' pieces come back with each write.
// - followTrail (nav.ts goTo, before its walk): in the Nether, not in a reflex's walk, for a goal FOLLOW_FROM or more off with a
//   known way to near it (trail.ts trailRoute, followWhyNot): legs of the body's own walk (nav.ts runGoal) from point to point;
//   a leg that fails gets today's walk (goTo's own, with its lava bridges and boat) to a point DETOUR_AHEAD on; one that fails
//   too, or no point within reach, loses the way: goTo walks on from there as before and its result says so. The walk's
//   time is goTo's (its timeoutMs, else its default for the way's length).
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { throwIfAborted, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { supportingCell } from "./nav";
import { reactingOf } from "./reacting";
import {
  DETOURS_MAX,
  FOLLOW_FROM,
  SPLIT_CELLS,
  TRAIL_FALL,
  TRAIL_TELEPORT,
  addTrailCell,
  detourAim,
  followWhyNot,
  nextLeg,
  prunePieces,
  simplifyTrail,
  trailKnobs,
  trailLength,
  trailRoute,
  type Cell,
  type TrailBreak,
  type TrailGoal,
  type TrailPiece,
  type TrailRoute,
  type TrailStore
} from "./trail";
import { inClimbCell } from "./vines";

/** The piece being walked is written at most this often (an ended one at once). */
export const TRAIL_SAVE_MS = 30_000;
/** A leg's walk has this long at most (a tower up a fall's link takes longest). */
export const TRAIL_LEG_MS = 45_000;
/** A detour (today's walk to a point further on) has this long at most. */
export const TRAIL_DETOUR_MS = 90_000;

interface Live {
  id: string;
  raw: Cell[];
  began: number;
  from: TrailBreak;
  fellFrom: Cell | null;
}

interface Book {
  /** The ended pieces (simplified): the bot's own and, with a store, the world's other agents'. */
  pieces: TrailPiece[];
  live: Live | null;
  /** Why the next piece begins, and the cell a fall began at. */
  nextFrom: TrailBreak;
  nextFellFrom: Cell | null;
  lastPos: Vec3Like | null;
  lastStand: Cell | null;
  store: TrailStore | null;
  storeId: string | null;
  dirty: boolean;
  savedAt: number;
  saveTimer: ReturnType<typeof setTimeout> | null;
  watching: boolean;
  following: boolean;
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) {
    book = { pieces: [], live: null, nextFrom: "start", nextFellFrom: null, lastPos: null, lastStand: null, store: null, storeId: null, dirty: false, savedAt: 0, saveTimer: null, watching: false, following: false };
    books.set(bot, book);
  }
  return book;
}

const nameOf = (bot: Bot): string => String(bot.username ?? "bot");

/** For the trace (runner.ts "trail_walk"): a follow's lines. */
function say(bot: Bot, line: string): void {
  try {
    (bot.emit as (event: string, data: unknown) => boolean)("trail_walk", line);
  } catch {
    // a listener's trouble is not the walk's
  }
}

/** For the trace (runner.ts "trail_piece"): a piece ended. */
function tellPiece(bot: Bot, piece: TrailPiece): void {
  try {
    const first = piece.points[0];
    const last = piece.points[piece.points.length - 1];
    (bot.emit as (event: string, data: unknown) => boolean)("trail_piece", { from: piece.from, to: piece.to, points: piece.points.length, blocks: Math.round(trailLength(piece.points)), first, last, ...(piece.fellFrom ? { fellFrom: piece.fellFrom } : {}) });
  } catch {
    // as above
  }
}

/** The piece being walked as a piece (simplified), or null. */
function livePiece(bot: Bot, book: Book): TrailPiece | null {
  const live = book.live;
  if (!live || live.raw.length < 2) return null;
  return { id: live.id, by: nameOf(bot), began: live.began, ended: null, from: live.from, to: null, fellFrom: live.fellFrom, points: simplifyTrail(live.raw) };
}

/** The bot's own pieces with the one being walked, for the store. */
function ownPieces(bot: Bot, book: Book): TrailPiece[] {
  const own = book.pieces.filter((p) => p.by === nameOf(bot));
  const live = livePiece(bot, book);
  return live ? [...own, live] : own;
}

function saveNow(bot: Bot, book: Book): void {
  book.saveTimer = null;
  if (!book.store || !book.dirty) return;
  book.dirty = false;
  book.savedAt = Date.now();
  try {
    const all = book.store.save(ownPieces(bot, book));
    if (!all) return;
    // The world's other agents' pieces as the file has them now; the bot's own as the book has them (the file pruned some).
    const liveId = book.live?.id;
    const mine = new Set(book.pieces.filter((p) => p.by === nameOf(bot)).map((p) => p.id));
    const others = all.filter((p) => p.by !== nameOf(bot) && p.id !== liveId && !mine.has(p.id));
    book.pieces = prunePieces([...book.pieces.filter((p) => p.by === nameOf(bot)), ...others]);
  } catch {
    // a write that failed is tried again with the next change
    book.dirty = true;
  }
}

function saveSoon(bot: Bot, book: Book, ended: boolean): void {
  if (!book.store || book.saveTimer) return;
  const wait = ended ? 500 : Math.max(500, TRAIL_SAVE_MS - (Date.now() - book.savedAt));
  book.saveTimer = setTimeout(() => saveNow(bot, book), wait);
  book.saveTimer.unref?.();
}

/** Ends the piece being walked (`why`): kept when it holds two points or more. */
function seal(bot: Bot, book: Book, why: TrailBreak): void {
  const live = book.live;
  book.live = null;
  if (!live) return;
  if (live.raw.length >= 2) {
    const piece: TrailPiece = { id: live.id, by: nameOf(bot), began: live.began, ended: Date.now(), from: live.from, to: why, fellFrom: live.fellFrom, points: simplifyTrail(live.raw) };
    book.pieces = prunePieces([...book.pieces, piece]);
    tellPiece(bot, piece);
  }
  book.dirty = true;
  saveSoon(bot, book, true);
}

/** Adds the cell the feet stand on to the piece being walked (a new one begun when none is). */
function record(bot: Bot, book: Book, cell: Cell): void {
  if (!book.live) {
    book.live = { id: `${nameOf(bot)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, raw: [], began: Date.now(), from: book.nextFrom, fellFrom: book.nextFrom === "fall" ? book.nextFellFrom : null };
    book.nextFrom = "start";
    book.nextFellFrom = null;
  }
  if (addTrailCell(book.live.raw, cell) === "same") return;
  book.dirty = true;
  if (book.live.raw.length >= SPLIT_CELLS) {
    seal(bot, book, "split");
    book.nextFrom = "split";
    record(bot, book, cell);
    return;
  }
  saveSoon(bot, book, false);
}

/**
 * The cell the feet stand on: over the block under them (supportingCell at a block's edge, the cell over the floor the box
 * stands on); a ladder's or a vine's own cell while climbing; null when none is read.
 */
export function standingCell(bot: Bot, climbing: boolean): Cell | null {
  const p = bot.entity?.position;
  if (!p || typeof bot.blockAt !== "function") return null;
  if (climbing) return { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
  // The cell over the floor: for a full block the feet's own, for soul sand, a slab or a path the one over it as well.
  const y = Math.floor(p.y - 0.01) + 1;
  const c = new Vec3(Math.floor(p.x), y, Math.floor(p.z));
  const under = bot.blockAt(c.offset(0, -1, 0));
  if (!under) return null;
  if (under.boundingBox === "block") return { x: c.x, y: c.y, z: c.z };
  const onto = supportingCell((q) => bot.blockAt(q), { x: p.x, y: p.y, z: p.z });
  return onto ? { x: onto.x, y: onto.y, z: onto.z } : { x: c.x, y: c.y, z: c.z };
}

/** One physics tick of the recorder (watchTrails). Exported for a test with a bot in memory. */
export function noteTrailTick(bot: Bot): void {
  const book = bookOf(bot);
  if (!trailKnobs.record) {
    if (book.live) seal(bot, book, "off");
    return;
  }
  const e = bot.entity as (Bot["entity"] & { isInLava?: boolean }) | undefined;
  if (!e?.position) return;
  // A death (the tick that reads it; else the respawn's jump below ends the piece as a teleport).
  if (typeof bot.health === "number" && bot.health <= 0) {
    if (book.live) seal(bot, book, "death");
    book.nextFrom = "respawn";
    book.lastPos = null;
    book.lastStand = null;
    return;
  }
  if (normalizeDimension(bot.game?.dimension) !== "the_nether") {
    if (book.live) seal(bot, book, "left");
    book.lastPos = null;
    book.lastStand = null;
    book.nextFrom = "arrival";
    return;
  }
  const p = e.position;
  if (book.lastPos && Math.hypot(p.x - book.lastPos.x, p.y - book.lastPos.y, p.z - book.lastPos.z) > TRAIL_TELEPORT) {
    seal(bot, book, "teleport");
    book.nextFrom = "teleport";
    book.lastStand = null;
  }
  book.lastPos = { x: p.x, y: p.y, z: p.z };
  if ((bot as unknown as { vehicle?: unknown }).vehicle) {
    if (book.live) seal(bot, book, "ride");
    book.nextFrom = "ride";
    book.lastStand = null;
    return;
  }
  if (e.isInLava) {
    if (book.live) seal(bot, book, "lava");
    book.nextFrom = "lava";
    book.lastStand = null;
    return;
  }
  const climbing = inClimbCell(bot);
  if (!e.onGround && !climbing) return;
  const cell = standingCell(bot, climbing);
  if (!cell) return;
  const from = book.lastStand;
  if (from && from.y - cell.y >= TRAIL_FALL) {
    seal(bot, book, "fall");
    book.nextFrom = "fall";
    book.nextFellFrom = from;
  }
  book.lastStand = cell;
  record(bot, book, cell);
}

/**
 * The recorder of a body's bot, once (Body): its ticks are nav.ts's listener's (trailTick); here only the last write when the
 * bot leaves.
 */
export function watchTrails(bot: Bot): void {
  const book = bookOf(bot);
  if (book.watching || typeof bot.once !== "function") return;
  book.watching = true;
  bot.once("end", () => {
    if (book.live) seal(bot, book, "left");
    if (book.saveTimer) clearTimeout(book.saveTimer);
    saveNow(bot, book);
  });
}

/** One physics tick of a body's bot (nav.ts setupNavigation's listener): recorded when watchTrails was called for it. */
export function trailTick(bot: Bot): void {
  if (!books.get(bot)?.watching) return;
  try {
    noteTrailTick(bot);
  } catch {
    // a reading that failed is no reason to stop recording
  }
}

/**
 * The store of the world the bot is in (the brain's, at each task's start), or null for none. Another world's store (another
 * file) forgets the pieces of the one before; the pieces recorded before any store are kept and written to the first.
 */
export function keepTrailStore(bot: Bot, store: TrailStore | null): void {
  const book = bookOf(bot);
  if (!store) {
    book.store = null;
    return;
  }
  if (book.storeId !== null && book.storeId !== store.id) {
    book.pieces = [];
    book.live = null;
  }
  book.store = store;
  book.storeId = store.id;
  let loaded: TrailPiece[] = [];
  try {
    loaded = store.load();
  } catch {
    loaded = [];
  }
  const have = new Set(book.pieces.map((p) => p.id));
  const liveId = book.live?.id;
  book.pieces = prunePieces([...book.pieces, ...loaded.filter((p) => !have.has(p.id) && p.id !== liveId)]);
  book.dirty = book.pieces.some((p) => p.by === nameOf(bot)) || book.live !== null;
  saveSoon(bot, book, true);
}

/** The pieces the router sees now: the ended ones and the one being walked. */
export function trailPieces(bot: Bot): TrailPiece[] {
  const book = bookOf(bot);
  const live = livePiece(bot, book);
  return live ? [...book.pieces, live] : [...book.pieces];
}

/** For a test: the book's pieces set (the one being walked ended first, and dropped). */
export function setTrailPieces(bot: Bot, pieces: readonly TrailPiece[]): void {
  const book = bookOf(bot);
  book.live = null;
  book.pieces = pieces.map((p) => ({ ...p, points: p.points.map((c) => ({ ...c })) }));
  book.lastStand = null;
  book.lastPos = null;
}

/** For a test: the piece being walked ended now (`why`). */
export function endTrailPiece(bot: Bot, why: TrailBreak = "split"): void {
  const book = bookOf(bot);
  if (book.live) seal(bot, book, why);
}

/** For a test: everything forgotten (no store). */
export function forgetTrails(bot: Bot): void {
  const book = bookOf(bot);
  book.pieces = [];
  book.live = null;
  book.store = null;
  book.storeId = null;
  book.nextFrom = "start";
  book.nextFellFrom = null;
  book.lastPos = null;
  book.lastStand = null;
}

/** What a follow did. */
export interface TrailFollow {
  /** Blocks of the known way walked, and its length. */
  walked: number;
  total: number;
  /** Why the way was lost (goTo walks on from there as before), or null: followed to its end. */
  lost: string | null;
  detours: number;
  legs: number;
  seconds: number;
}

/** The walks a follow uses (nav.ts): a leg (the body's walk, runGoal), a detour (goTo's own walk, without the trail). */
export interface TrailWalks {
  leg: (goal: goals.Goal, timeoutMs: number, what: string) => Promise<unknown>;
  detour: (to: Cell, timeoutMs: number, what: string) => Promise<unknown>;
}

const fmt = (c: Vec3Like): string => `${Math.floor(c.x)}, ${Math.floor(c.y)}, ${Math.floor(c.z)}`;

/** The known way to `goal` from where the bot stands, when goTo follows one (followWhyNot null), else null. */
export function trailToFollow(bot: Bot, goal: TrailGoal): TrailRoute | null {
  if (!trailKnobs.follow || !bot.entity?.position || normalizeDimension(bot.game?.dimension) !== "the_nether") return null;
  const here = bot.entity.position;
  if (Math.hypot(goal.x - here.x, goal.z - here.z) < FOLLOW_FROM) return null;
  const route = trailRoute(trailPieces(bot), here, goal);
  return followWhyNot(route, here, goal) === null ? route : null;
}

/**
 * goTo's walk along the known way to near `goal` (the file's head), or null when it follows none: in the Nether, not in a
 * reflex's walk nor inside another follow, with a way worth it (trailToFollow). Throws as a walk does: aborted, and timeout
 * when `timeoutMs` is over (the words then say how far along it came).
 */
export async function followTrail(ctx: ActionContext, goal: TrailGoal, walks: TrailWalks, what: string, timeoutMs: number): Promise<TrailFollow | null> {
  const { bot } = ctx;
  const book = bookOf(bot);
  if (book.following || reactingOf(bot)) return null;
  const route = trailToFollow(bot, goal);
  if (!route) return null;
  book.following = true;
  const started = Date.now();
  const last = route.points.length - 1;
  const total = route.length;
  let at = 0;
  let reached = 0;
  let detours = 0;
  let legs = 0;
  /** Legs in a row that ended where the one before began (a goal reached with no step on): the way is not walked on. */
  let stalls = 0;
  let legFrom = -1;
  /** The point the last leg reached (its goal met), or null. */
  let reachedLeg: number | null = null;
  const done = (lost: string | null): TrailFollow => {
    const seconds = Math.round((Date.now() - started) / 100) / 10;
    const walked = route.along[reached];
    say(bot, `${what}: ${lost ? `the known way lost after ${Math.round(walked)} of ${Math.round(total)} blocks: ${lost}` : `the known way followed: ${Math.round(walked)} of ${Math.round(total)} blocks`}, ${legs} legs, ${detours} detours, ${seconds} s, at (${fmt(bot.entity.position)})`);
    return { walked, total, lost, detours, legs, seconds };
  };
  const timedOut = (): ActionError => {
    say(bot, `${what}: out of time on the known way after ${Math.round(route.along[reached])} of ${Math.round(total)} blocks, at (${fmt(bot.entity.position)})`);
    return new ActionError("timeout", `${what} did not finish within ${Math.round(timeoutMs / 1000)} s (followed the known way: ${Math.round(route.along[reached])} of ${Math.round(total)} blocks, at (${fmt(bot.entity.position)}))`, { position: bot.entity.position.floored() });
  };
  try {
    const first = route.points[0];
    const end = route.points[last];
    say(bot, `${what}: along the known way: ${Math.round(total)} blocks, ${route.points.length} points, from (${fmt(first)}) ${Math.round(route.startOff)} off to (${fmt(end)}), ${Math.round(route.endOff)} short of the goal`);
    for (;;) {
      throwIfAborted(ctx);
      const left = timeoutMs - (Date.now() - started);
      if (left <= 0) throw timedOut();
      const leg = nextLeg(route, at, bot.entity.position, reachedLeg);
      if (leg === "end") {
        reached = last;
        return done(null);
      }
      if (leg === null) return done(`nothing of it within reach of (${fmt(bot.entity.position)})`);
      if (!leg.rejoin) {
        stalls = leg.at > legFrom ? 0 : stalls + 1;
        legFrom = leg.at;
        at = leg.at;
        reached = Math.max(reached, at);
      }
      if (stalls >= 3) return done(`no step on along it from (${fmt(bot.entity.position)})`);
      const aim = route.points[leg.aim];
      const legWhat = `${what}: along the known way`;
      try {
        legs++;
        reachedLeg = null;
        await walks.leg(new goals.GoalNear(aim.x, aim.y, aim.z, 1), Math.min(TRAIL_LEG_MS, Math.max(1000, left)), legWhat);
        at = leg.aim;
        reachedLeg = leg.aim;
        reached = Math.max(reached, at);
      } catch (error) {
        if (!(error instanceof ActionError) || error.code === "aborted" || ctx.signal.aborted) throw error;
        if (Date.now() - started >= timeoutMs) throw timedOut();
        // A cell gone (a bridge broken, lava flowed in), a mob in the way: today's walk to a point further on.
        if (detours >= DETOURS_MAX) return done(`${detours} detours, then: ${error.message}`);
        detours++;
        const to = detourAim(route, Math.max(at, leg.aim));
        const target = route.points[to];
        say(bot, `${what}: a leg of the known way to (${fmt(aim)}) failed (${error.message}); today's walk to (${fmt(target)}), further on it`);
        try {
          await walks.detour(target, Math.min(TRAIL_DETOUR_MS, Math.max(1000, timeoutMs - (Date.now() - started))), legWhat);
          at = to;
          reachedLeg = to;
          reached = Math.max(reached, at);
        } catch (detour) {
          if (!(detour instanceof ActionError) || detour.code === "aborted" || ctx.signal.aborted) throw detour;
          if (Date.now() - started >= timeoutMs) throw timedOut();
          return done(`at (${fmt(aim)}): ${error.message}; and today's walk to (${fmt(target)}): ${detour.message}`);
        }
      }
    }
  } finally {
    book.following = false;
  }
}
