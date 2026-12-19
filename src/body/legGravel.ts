// The gravel of the way to the stronghold: the acting half (round endbow2, docs/phases/endbow2.md). The rule, the owner's
// word and the reasons for its numbers are in gravelKit.ts's header; in short: in a run for the dragon, from the stronghold's
// place reckoned until the bot is below ground, with fewer than 8 flint and gravel together, the body takes gravel it sees
// within 12 blocks on safe ground until they are 8. No search, no bow condition, and never more than the 8.
//
// Built as the leg's wood (legLogs.ts, 20f), whose moment and safety it takes:
// - The watcher (legGravelWanted; Reflexes.tick, the chore leg_gravel beside leg_logs): between programs, and into a
//   program only while it walks or waits (goTo, wait), the bot free, at most once in LOGS_CUT_AGAIN_MS, never a program that
//   names gravel or flint (the model's own). Safe by the chores' rule (legLogs.ts legUnsafe: gearDanger.ts gatherDanger and
//   choreCut), with room for the gravel (a free slot or a stack with room: no room is made for it).
// - The stronghold search's own walk (strongholdSearch.ts walkTo, a leg): the tick never cuts mc.findStronghold, so the leg
//   stops for gravel in sight as it stops for prey and a tree (legGravelOnTheWay), takes it and walks on.
// - The take (fetchLegGravel): the walk to a stand beside the block on foot only (killLoot.ts pickupMovements: no dig, no
//   block placed, 15 s), then the dig with its drop picked up (blocks.ts mine), block after block within the same sight until
//   flint and gravel are 8, LEG_GRAVEL_MS (45 s) at most; a block not reached or not dug is left for LOGS_SKIP_MS.
import type { Bot } from "mineflayer";
import { goals, type Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { mine } from "./blocks";
import { isEndRun, strongholdOnFor } from "./bowLock";
import { eyesInWater } from "./breathing";
import { callsInFlight, programCode } from "./calls";
import { throwIfAborted, type ActionContext } from "./context";
import { undergroundAt } from "./gatherFood";
import { GRAVEL_SIGHT, GRAVEL_TOGETHER, gravelCellRefusal, gravelShort, legGravelKnobs, legGravelOff } from "./gravelKit";
import { pickupMovements } from "./killLoot";
import { LOGS_CUT_AGAIN_MS, LOGS_SKIP_MS, legUnsafe } from "./legLogs";
import { roomForItem } from "./makeRoom";
import { runGoal } from "./nav";
import { blockInSight, eyePosition } from "./sight";

/** A take at most this long (the leg's wood's LEG_LOGS_MS). */
export const LEG_GRAVEL_MS = 45_000;
/** The reaction's limit: the take and its last dig. */
export const LEG_GRAVEL_LIMIT_MS = LEG_GRAVEL_MS + 15_000;
/** Takes a walk of the search at most (the leg's wood's LEG_LOG_TAKES). */
export const LEG_GRAVEL_TAKES = 4;
/** The eyes reach a block this far (the leg's wood's LOG_REACH). */
const REACH = 4.3;
/** The watcher's look at most this often. */
const LOOK_MS = 2000;
const CUT_CALLS: ReadonlySet<string> = new Set(["goTo", "wait"]);
/** A program that names gravel or flint is the model's own: not cut. */
const OWN_PROGRAM = /gravel|flint/i;

interface Book {
  skip: Map<string, number>;
  lookAt: number;
  legLookAt: number;
  cutQuietUntil: number;
}
const books = new WeakMap<Bot, Book>();
function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { skip: new Map(), lookAt: 0, legLookAt: 0, cutQuietUntil: 0 }));
  return book;
}
/** endbow2: the book forgotten (a server test's rep: the cut's quiet minute and the cells left belong to the rep before). */
export function forgetLegGravel(bot: Bot): void {
  books.delete(bot);
}
const key = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;

export interface LegGravelCall {
  why: string;
  cut: boolean;
  at: Vec3Like;
  /** Gravel blocks still to take (8 less the flint and the gravel carried). */
  want: number;
}

/** What the watcher weighs (judgeLegGravel), from the bot or a test; the costly reads are asked last. */
export interface LegGravelWatch {
  on: boolean;
  endRun: boolean;
  dimension: string;
  strongholdOn: boolean;
  underground: boolean;
  carried: Readonly<Record<string, number>>;
  busy: boolean;
  calls: readonly string[];
  /** The running program names gravel or flint. */
  own: boolean;
  free: boolean;
  fighting: boolean;
  /** Room for gravel: a free slot, or a stack of it with room. */
  room: boolean;
  now: number;
  cutQuietUntil: number;
  unsafe: () => string | null;
  /** The nearest gravel in sight on safe ground within GRAVEL_SIGHT, or null. */
  gravel: () => { at: Vec3Like; distance: number } | null;
}

/** Whether to take gravel now, and where; null when not. */
export function judgeLegGravel(s: LegGravelWatch): LegGravelCall | null {
  const r = judgeLegGravelWhy(s);
  return typeof r === "string" ? null : r;
}

/** As judgeLegGravel, with the reason when not (for the tests). Pure. */
export function judgeLegGravelWhy(s: LegGravelWatch): LegGravelCall | string {
  const off = legGravelOff(s);
  if (off) return off;
  if (s.fighting) return "a fight under way";
  if (!s.free) return "the bot not free";
  if (!s.room) return "no room for gravel";
  let cut = false;
  if (s.busy) {
    if (s.now < s.cutQuietUntil) return "a program runs, cut again too soon";
    if (s.calls.length === 0 || !s.calls.every((c) => CUT_CALLS.has(c))) return `a program runs: ${s.calls.join(", ") || "between its calls"}`;
    if (s.own) return "the program's own gravel";
    cut = true;
  }
  const unsafe = s.unsafe();
  if (unsafe) return unsafe;
  const g = s.gravel();
  if (!g) return "no gravel in sight";
  const want = gravelShort(s.carried);
  const have = GRAVEL_TOGETHER - want;
  const why = `gravel in sight ${Math.round(g.distance)} blocks away at (${g.at.x}, ${g.at.y}, ${g.at.z}); ${have} flint and gravel carried of the ${GRAVEL_TOGETHER} for the End's arrows${cut ? `, cutting into the program's ${s.calls.join(", ")}` : ""}`;
  return { why, cut, at: g.at, want };
}

/** The nearest gravel block in sight within GRAVEL_SIGHT that may be taken (gravelCellRefusal), or null. */
export function gravelInSight(bot: Bot, now = Date.now()): { at: Vec3Like; distance: number } | null {
  if (!bot.entity) return null;
  const id = bot.registry.blocksByName.gravel?.id;
  if (id === undefined) return null;
  const feet = bot.entity.position;
  const eye = eyePosition(bot);
  const skip = bookOf(bot).skip;
  const nameAt = (x: number, y: number, z: number): string | undefined => bot.blockAt(new Vec3(x, y, z))?.name;
  const whole = (x: number, y: number, z: number): boolean => bot.blockAt(new Vec3(x, y, z))?.boundingBox === "block";
  const found = bot
    .findBlocks({ matching: id, maxDistance: GRAVEL_SIGHT + 2, count: 64 })
    .map((p) => ({ p, distance: eye.distanceTo(p.offset(0.5, 0.5, 0.5)) }))
    .filter((c) => c.distance <= GRAVEL_SIGHT && (skip.get(key(c.p)) ?? 0) <= now)
    .sort((a, b) => a.distance - b.distance);
  for (const { p, distance } of found) {
    if (gravelCellRefusal(nameAt, whole, p, feet)) continue;
    if (!blockInSight(bot, p, eye, GRAVEL_SIGHT)) continue;
    return { at: { x: p.x, y: p.y, z: p.z }, distance };
  }
  return null;
}

function freeNow(bot: Bot, handLocked: boolean): boolean {
  const pf = bot.pathfinder as unknown as { isBuilding?: () => boolean; isMining?: () => boolean } | undefined;
  return !!bot.entity.onGround && !eyesInWater(bot) && !bot.targetDigBlock && !pf?.isBuilding?.() && !pf?.isMining?.() && !handLocked && !bot.usingHeldItem && !(bot as unknown as { vehicle?: unknown }).vehicle;
}

/** The cheap half of the watch: null when no gravel is wanted now (before any look at the world's blocks). */
function wantedNow(bot: Bot): Readonly<Record<string, number>> | null {
  if (!legGravelKnobs.on || !bot.entity || bot.health <= 0 || !isEndRun(bot)) return null;
  if (normalizeDimension(bot.game?.dimension) !== "overworld" || !strongholdOnFor(bot)) return null;
  const carried = countInventory(bot.inventory.slots);
  return gravelShort(carried) > 0 ? carried : null;
}

/** The tick's look (Reflexes.tick, beside leg_logs): gravel to take, or null. */
export function legGravelWanted(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }, now = Date.now()): LegGravelCall | null {
  const carried = wantedNow(bot);
  if (!carried) return null;
  const calls = host.busy ? callsInFlight(bot) : [];
  if (host.busy && (calls.length === 0 || !calls.every((c) => CUT_CALLS.has(c)))) return null;
  const book = bookOf(bot);
  if (now < book.lookAt) return null;
  book.lookAt = now + LOOK_MS;
  const call = judgeLegGravel({
    on: true,
    endRun: true,
    dimension: "overworld",
    strongholdOn: true,
    underground: undergroundAt(bot),
    carried,
    busy: host.busy,
    calls,
    own: host.busy && OWN_PROGRAM.test(programCode(bot) ?? ""),
    free: freeNow(bot, host.hand.locked),
    fighting: host.fighting,
    room: roomForItem(bot, "gravel"),
    now,
    cutQuietUntil: book.cutQuietUntil,
    unsafe: () => legUnsafe(bot),
    gravel: () => gravelInSight(bot, now)
  });
  if (call?.cut) book.cutQuietUntil = now + LOGS_CUT_AGAIN_MS;
  return call;
}

/** The leg's look (strongholdSearch.ts walkTo): gravel to stop the search's walk for, or null; at most every LOOK_MS unless `throttle` is false. */
export function gravelOnTheWay(bot: Bot, now = Date.now(), throttle = true): LegGravelCall | null {
  const carried = wantedNow(bot);
  if (!carried) return null;
  const book = bookOf(bot);
  if (throttle) {
    if (now < book.legLookAt) return null;
    book.legLookAt = now + LOOK_MS;
  }
  return judgeLegGravel({
    on: true,
    endRun: true,
    dimension: "overworld",
    strongholdOn: true,
    underground: undergroundAt(bot),
    carried,
    busy: false,
    calls: [],
    own: false,
    free: freeNow(bot, false),
    fighting: false,
    room: roomForItem(bot, "gravel"),
    now,
    cutQuietUntil: 0,
    unsafe: () => legUnsafe(bot),
    gravel: () => gravelInSight(bot, now)
  });
}

/** A stand beside the block (not on its column), the eyes within reach of it. */
class GoalBesideBlock extends goals.Goal {
  constructor(private readonly at: Vec3Like) {
    super();
  }
  heuristic(node: { x: number; y: number; z: number }): number {
    return Math.max(0, Math.hypot(this.at.x - node.x, this.at.y - node.y, this.at.z - node.z) - 2);
  }
  isEnd(node: { x: number; y: number; z: number }): boolean {
    if (node.x === this.at.x && node.z === this.at.z) return false;
    return Math.hypot(node.x - this.at.x, node.y + 1.62 - (this.at.y + 0.5), node.z - this.at.z) <= REACH - 1;
  }
}

const flintAndGravel = (bot: Bot): number => {
  const c = countInventory(bot.inventory.slots);
  return (c.flint ?? 0) + (c.gravel ?? 0);
};

/**
 * The take: gravel block after gravel block in sight (the call's first), each walked to on foot only and dug with its drop
 * picked up, until flint and gravel carried are 8, none is left in sight, it is not safe, or LEG_GRAVEL_MS is over. The words
 * of what happened (the reaction's result, the leg's step: model-facing).
 */
export async function fetchLegGravel(ctx: ActionContext, call: Pick<LegGravelCall, "at">): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const t0 = Date.now();
  const before = flintAndGravel(bot);
  const usual: Movements = bot.pathfinder.movements;
  bot.pathfinder.setMovements(pickupMovements(usual));
  let blocks = 0;
  let ended = "";
  let next: Vec3Like | null = call.at;
  const done = (): string => {
    const now = flintAndGravel(bot);
    const got = now - before;
    return `${got > 0 ? `took ${got} gravel` : "no gravel taken"}${blocks > 0 ? ` of ${blocks} block${blocks === 1 ? "" : "s"}` : ""} in ${Math.round((Date.now() - t0) / 100) / 10} s: ${now} flint and gravel carried of the ${GRAVEL_TOGETHER} for the End's arrows${ended ? `; ${ended}` : ""}`;
  };
  try {
    while (next) {
      throwIfAborted(ctx);
      if (flintAndGravel(bot) >= GRAVEL_TOGETHER) break;
      if (Date.now() - t0 > LEG_GRAVEL_MS) {
        ended = `${LEG_GRAVEL_MS / 1000} s over`;
        break;
      }
      const stop = legUnsafe(bot);
      if (stop) {
        ended = `stopped: ${stop}`;
        break;
      }
      if (!roomForItem(bot, "gravel")) {
        ended = "no room for more gravel";
        break;
      }
      const at = new Vec3(next.x, next.y, next.z);
      const where = `(${at.x}, ${at.y}, ${at.z})`;
      const leave = (): void => void book.skip.set(key(at), Date.now() + LOGS_SKIP_MS);
      if (bot.blockAt(at)?.name !== "gravel") {
        leave();
      } else {
        const reach = (): boolean => eyePosition(bot).distanceTo(at.offset(0.5, 0.5, 0.5)) <= REACH && !(Math.floor(bot.entity.position.x) === at.x && Math.floor(bot.entity.position.z) === at.z);
        try {
          if (!reach()) await runGoal(ctx, new GoalBesideBlock(at), 15_000, `walk to the gravel at ${where}`);
          if (!reach()) {
            leave();
            ended = `the gravel at ${where} not reached on foot, left`;
          } else {
            await mine(ctx, at, { vein: false });
            blocks += 1;
          }
        } catch (error) {
          if (ctx.signal.aborted) throw error;
          leave();
          ended = `the gravel at ${where} left (${error instanceof Error ? error.message.slice(0, 100) : String(error)})`;
        }
      }
      next = flintAndGravel(bot) >= GRAVEL_TOGETHER ? null : (gravelInSight(bot)?.at ?? null);
    }
  } finally {
    bot.pathfinder.setMovements(usual);
  }
  return done();
}

/**
 * The gravel of one walk of the stronghold search (strongholdSearch.ts walkTo, as legLogs.ts legLogsOnTheWay): `stop`,
 * whileSafe's check during the walk (gravel in sight: the walk stops, the call kept); `take`, before each walk, the take of the
 * gravel the stop saw (or some in sight now) with the search's step words; true when a take was made or tried.
 */
export function legGravelOnTheWay(): { stop: (bot: Bot) => string | null; take: (ctx: ActionContext, step: (line: string) => void) => Promise<boolean> } {
  let pending: LegGravelCall | null = null;
  return {
    stop: (bot) => {
      const c = gravelOnTheWay(bot);
      if (!c) return null;
      pending = c;
      return `gravel: in sight at (${c.at.x}, ${c.at.y}, ${c.at.z})`;
    },
    take: async (ctx, step) => {
      const c = pending ?? gravelOnTheWay(ctx.bot, Date.now(), false);
      pending = null;
      if (!c) return false;
      let words: string;
      try {
        words = await fetchLegGravel(ctx, c);
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        bookOf(ctx.bot).skip.set(key(c.at), Date.now() + LOGS_SKIP_MS);
        words = `no gravel taken at (${c.at.x}, ${c.at.y}, ${c.at.z}): ${error instanceof Error ? error.message.slice(0, 120) : String(error)}`;
      }
      step(`on the way, gravel for the End's arrows' flint: ${words}`);
      return true;
    }
  };
}
