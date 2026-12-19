// Round 10f: the look round on entering the Nether and the gaze toward a fortress recognised. The owner, 2026-11-25
// (translated): watching z10a-s5, "on entering the Nether the bot never looked toward a big fortress across a lava lake
// right by its portal; it should look round on entry, and look toward a fortress it has recognised"; and later, "a bot
// should always look at a fortress when it gets it scanned".
// What the bot sees does not follow its look: sight is the eyes' all round (sight.ts, 5g: rays in every direction to
// the view distance), and the watchers (fortressSight.ts, warpedForest.ts) look so every few seconds whatever runs. So
// z10a-s5 did not miss the fortress for where it looked: the fortress's nearest blocks in sight from the entry were 82
// to 95 off, past the fog of the pool's view distance of 10 then (80); at 12 (96) they are in sight from the entry (the
// record, docs/phases/10f.md; the pool is at 10 again since pool1, 2026-11-29). What the look is, is what the server
// and a watcher see of the bot (the owner watches it so), and that is what this file asks of the presenter
// (cosmetics.ts), which never changes what the bot does:
// - on entering the Nether (a dimension change into it, or a respawn there), once a look round, a full circle while the
//   bot stands (mc.enterPortal's arrival, the model's think, a search's decision); a walk pauses it;
// - a fortress recognised (fortressSight.ts's fortress_seen: the first sighting of a point on a visit, the watcher's or
//   the fortress search's), the head turned to the bricks seen and held a moment; once a fortress (a sighting within
//   GAZE_SAME of one gazed at) on an arrival;
// - neither while a danger is at hand (lookDanger: a hostile near, hurt a moment ago, fire or lava), nor in a fight, a
//   reflex, an action or with an enderman near (the presenter's own rules).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { cancelPresenterLooks, gazeToward, lookRoundOnce, type GazeEnd, type LookRoundEnd } from "./cosmetics";
import { fortressSightings } from "./fortressSight";
import { nearbyEntities } from "./observe";
import { netherVisit, warpedSightings } from "./warpedForest";

/** A fortress recognised within this of one already gazed at (on the same arrival and visit) is that fortress: a fortress is 100 to 200 across, one to a region of 432. */
export const GAZE_SAME = 160;
/** Danger at hand for a look: a hostile mob this near, the bot hurt this recently. */
export const LOOK_HOSTILE_NEAR = 16;
export const LOOK_HURT_MS = 3000;

/** Whether a (re)spawn is an arrival in the Nether: into it from elsewhere, or a respawn there after a death. Pure. */
export function netherArrival(before: string, now: string, afterDeath: boolean): boolean {
  return now === "the_nether" && (before !== "the_nether" || afterDeath);
}

/** Whether a fortress recognised at `at` gets a gaze: none asked yet toward one within GAZE_SAME of it. Pure. */
export function gazeWanted(asked: readonly Vec3Like[], at: Vec3Like, same = GAZE_SAME): boolean {
  return !asked.some((a) => Math.hypot(a.x - at.x, a.z - at.z) <= same);
}

/** What makes a look wait: the danger at hand, or null. Pure on what the body says. */
export function lookDangerOf(s: { hostileNear: { name: string; distance: number } | null; msSinceHurt: number; burning: boolean; inLava: boolean }): string | null {
  if (s.inLava) return "in lava";
  if (s.burning) return "on fire";
  if (s.msSinceHurt < LOOK_HURT_MS) return "hurt a moment ago";
  if (s.hostileNear) return `a ${s.hostileNear.name} ${s.hostileNear.distance.toFixed(0)} off`;
  return null;
}

/** The danger at hand for the presenter's look round and gaze (the Body's host), or null. */
export function lookDanger(bot: Bot, msSinceHurt: number): string | null {
  const e = bot.entity as unknown as { position?: Vec3; isInLava?: boolean; metadata?: unknown[] } | undefined;
  if (!e?.position) return null;
  const flags = e.metadata?.[0];
  const near = nearbyEntities(bot, { kind: "hostile", maxDistance: LOOK_HOSTILE_NEAR })[0];
  return lookDangerOf({
    hostileNear: near ? { name: near.name, distance: near.distance } : null,
    msSinceHurt,
    burning: typeof flags === "number" && (flags & 1) === 1,
    inLava: e.isInLava === true
  });
}

interface Book {
  watching: boolean;
  /** Arrivals in the Nether so far; the one the look round was asked for. */
  arrivals: number;
  arrivedAt: number;
  /** The gazes asked on this arrival and visit (where). */
  gazeKey: string;
  gazed: Vec3Like[];
  stats: { lookRounds: number; completed: number; gazes: number; presented: number };
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { watching: false, arrivals: 0, arrivedAt: 0, gazeKey: "", gazed: [], stats: { lookRounds: 0, completed: 0, gazes: 0, presented: 0 } }));
  return book;
}

function tell(bot: Bot, event: string, data: Record<string, unknown>): void {
  try {
    (bot.emit as (event: string, data: unknown) => boolean)(event, data);
  } catch {
    // a listener's trouble is not the look's
  }
}

const round = (p: Vec3Like): Vec3Like => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, z: Math.round(p.z * 10) / 10 });

/** The arrival's look round asked of the presenter; at its end the trace hears what the eyes noted since the arrival. */
function lookRoundOnArrival(bot: Bot, book: Book): void {
  book.arrivals += 1;
  book.arrivedAt = Date.now();
  const arrival = book.arrivals;
  const at = round(bot.entity.position);
  const since = book.arrivedAt;
  const asked = lookRoundOnce(bot, (end: LookRoundEnd) => {
    if (end.completed) book.stats.completed += 1;
    const fortresses = fortressSightings(bot)
      .filter((s) => s.seenAt >= since)
      .map((s) => ({ at: s.at, from: s.from, distance: Math.round(Math.hypot(s.at.x - s.from.x, s.at.y - s.from.y, s.at.z - s.from.z)), seconds: Math.round((s.firstSeen >= since ? s.firstSeen - since : s.seenAt - since) / 100) / 10 }));
    const forests = warpedSightings(bot).filter((s) => s.seenAt >= since).length;
    tell(bot, "nether_look", { phase: "end", arrival, at, ...end, seconds: Math.round((Date.now() - since) / 100) / 10, fortresses, forests });
  });
  if (asked) book.stats.lookRounds += 1;
  tell(bot, "nether_look", { phase: "asked", arrival, at, presenter: asked });
}

/** A fortress recognised (fortress_seen): the gaze toward it, once a fortress on an arrival and visit. */
function gazeOnFortress(bot: Bot, book: Book, data: { at?: Vec3Like; from?: Vec3Like; distance?: number }): void {
  const at = data.at;
  if (!at || normalizeDimension(bot.game?.dimension) !== "the_nether") return;
  const key = `${book.arrivals}/${netherVisit(bot)}`;
  if (book.gazeKey !== key) {
    book.gazeKey = key;
    book.gazed = [];
  }
  if (!gazeWanted(book.gazed, at)) return;
  book.gazed.push({ x: at.x, y: at.y, z: at.z });
  const point = new Vec3(at.x + 0.5, at.y + 0.5, at.z + 0.5);
  const asked = gazeToward(bot, point, `fortress ${at.x},${at.y},${at.z}`, (end: GazeEnd) => {
    if (end.presented) book.stats.presented += 1;
    tell(bot, "fortress_gaze", { at, from: data.from, distance: data.distance, ...end });
  });
  if (asked) book.stats.gazes += 1;
}

/** Installs the look round on entering the Nether and the gaze toward a fortress recognised (Body, after the presenter). */
export function watchNetherLooks(bot: Bot): void {
  const book = bookOf(bot);
  if (book.watching) return;
  book.watching = true;
  let dimension = normalizeDimension(bot.game?.dimension);
  let respawned = false;
  let died = false;
  const events = bot as unknown as { on(event: string, fn: (...args: never[]) => void): void };
  events.on("death", () => {
    died = true;
    cancelPresenterLooks(bot, "died");
  });
  events.on("respawn", () => {
    respawned = true;
  });
  // The first position after a respawn packet: the bot is in its new world.
  events.on("forcedMove", () => {
    if (!respawned || !bot.entity?.position) return;
    respawned = false;
    const now = normalizeDimension(bot.game?.dimension);
    const arrival = netherArrival(dimension, now, died);
    if (dimension === "the_nether" && now !== "the_nether") cancelPresenterLooks(bot, "left the Nether");
    dimension = now;
    died = false;
    if (arrival) lookRoundOnArrival(bot, book);
  });
  events.on("fortress_seen", (data: { at?: Vec3Like; from?: Vec3Like; distance?: number }) => gazeOnFortress(bot, book, data));
}

/** For the tests: the look rounds and gazes asked and made. */
export function netherLookStats(bot: Bot): Book["stats"] {
  return { ...bookOf(bot).stats };
}

/** For a test: the gazes asked forgotten (a fortress gazed at gets one again). */
export function forgetNetherLooks(bot: Bot): void {
  const book = bookOf(bot);
  book.gazed = [];
  book.gazeKey = "";
}
