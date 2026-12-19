// The chicken watcher (6f). The owner, 2026-11-20: the whole time, on the way into the Nether and
// after it on the way to the End, and generally while looking for feathers, ALWAYS look out for
// chickens and by default kill every one round about: they give food, which the bot needs anyway,
// and feathers, the chokepoint for arrows; a watcher in the background for the whole run.
//
// A chicken in sight within CHICKEN_RANGE, grown (a chick drops nothing), with nothing dangerous about
// (6t: the gathering's rule by gear, gearDanger.ts, as mc.gatherFood's: bare, no shooter within 24 seen or
// not nor one in sight within its reach and 8 (a skeleton's 16: 24), no other hostile within 10, not hurt
// for 10 s, health 16 or more, not burning; armoured, only a hostile within 6, a creeper within 10, low
// health or fire. Until 6t tidy.ts's cleanup rule, a skeleton in sight within 64): the bot kills it in melee (combat.ts attack:
// the sword, then its drops picked up: 0 to 2 feathers and a raw chicken), then the next one in sight
// round about, HUNT_MAX at most. Never beside another reaction (the tick comes here only when none
// runs), in a fight, in the blaze cage, under water, in a boat, in the Nether or the End (no chickens
// there). Between programs always (as the gathering, loot.ts); into a program only while it walks or
// waits (goTo, collect, wait, calls.ts), the bot on the ground, digging and building nothing, with a
// chicken within CHICKEN_CUT_RANGE: the program is interrupted, as by any reflex, and the model runs
// the rest again (the owner's "always": a chicken passed on a long walk is not missed). The mode
// (CHICKEN_WATCH=off|between|on, default on) is for the measurements (docs/phases/6f.md).
//
// 11l, the owner's word (2026-11-26): the watcher is a habit of the End run's profile (bowLock.ts isEndRun: a task whose
// ask names the dragon or the End fight, brain/endRun.ts), not every agent's: an agent for building or farming is not
// held up by it. Outside an End run it is off whatever CHICKEN_WATCH says (an explicit "on" forces nothing); inside one
// the knob narrows it as before (chickenWatch). The model's mc.attack on a chicken and mc.gatherFood's prey (and its
// last hunt, huntChickens: the call's own) are every agent's.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import type { Vec3 } from "vec3";
import { countInventory, normalizeDimension } from "../core/worldState";
import { cagePhase } from "./cagePhase";
import { callsInFlight, programCode } from "./calls";
import { isEndRun } from "./bowLock";
import { attack } from "./combat";
import type { ActionContext } from "./context";
import { eyesInWater } from "./breathing";
import { cheapWay, wayTo } from "./loot";
import { entityInSight } from "./sight";
import { inOutpostZone } from "./outpost";
import { isDead } from "./threats";
import { gatherUnsafe } from "./gearDanger";
import { whileSafe } from "./tidy";
import { entityInReach } from "./vanilla";

export type ChickenMode = "off" | "between" | "on";

/** CHICKEN_WATCH: off, between (between programs only) or on (also into a program's walk or wait; the default). */
export function chickenMode(env: NodeJS.ProcessEnv = process.env): ChickenMode {
  const v = (env.CHICKEN_WATCH ?? "").trim().toLowerCase();
  return v === "off" || v === "between" ? v : "on";
}

/**
 * 11l: the watcher's mode for a bot: off outside an End run (the owner's word: not by default; CHICKEN_WATCH=on does not
 * force it on), inside one the knob's (off, between, on: the default).
 */
export function chickenWatch(endRun: boolean, env: NodeJS.ProcessEnv = process.env): ChickenMode {
  return endRun ? chickenMode(env) : "off";
}

/**
 * A chicken this near (and in sight) is hunted between programs, and every other this near the spot
 * the hunt began at. Measured (chickens.itest, open ground, one chicken): 3.5 s at 8, 5 s at 16, 7 to 9
 * s at 24, 7.5 s at 30; so the bound is the sight, not the time: in the vanilla profile a chicken is
 * drawn within 32 at most (sight.ts entityRenderDistance).
 */
export const CHICKEN_RANGE = 30;
/** This near, a program's walk or wait is cut for it: the hunt (5 s at 16) costs about what the model's turn after the cut does (6 s, the median of p1's calls). */
export const CHICKEN_CUT_RANGE = 16;
/** And no more than this above or below the feet: the tick cannot plan the way (a second's search), and a cut for a chicken up a cliff gets nothing. */
export const CHICKEN_CUT_DY = 3;
/** At most this many chickens in one hunt. */
export const HUNT_MAX = 8;
/** The hunt's reaction ends at this. */
export const CHICKEN_HUNT_MS = 60_000;
/** One chicken's fight. */
const CHICKEN_FIGHT_MS = 15_000;
/** Once a program waits to start (Body.runProgram), a new chicken only within this: the hunt ends before the settle limit (20 s) cuts it. */
const WAITING_GRACE_MS = 10_000;
/** A chicken a hunt did not get (no cheap way, out of reach) is left this long. */
const SKIP_MS = 120_000;
/** No hunt again for this long after one. */
const AGAIN_MS = 5_000;
/**
 * No program cut again for this long after a cut (the next program starts some 10 s after one: the
 * hunt, the model's turn). 20 s left a chicken the re-run walk passed (server test, the strip).
 */
const CUT_AGAIN_MS = 10_000;
/** The program calls a chicken may cut: a walk, a gathering's walk, a wait. Not a cast, a cage, a dig down, a craft, a fight. */
export const CUTTABLE_CALLS = new Set(["goTo", "collect", "wait"]);
/**
 * A program that names chickens is the model's own hunt (a1's first run: its walks toward the chickens
 * it had seen were cut twice in 45 s for the same chickens, a model turn each): left to it.
 */
const OWN_HUNT = /chicken/i;
/** The baby flag in a chicken's metadata (an animal's, index 16 in 1.21). */
const BABY = 16;

interface Book {
  skip: Map<number, number>;
  quietUntil: number;
  cutQuietUntil: number;
  /** Chickens first seen in range and sight (for the record: during a program or between). */
  seen: Set<number>;
  /** When a program began to wait for the reflexes (Body.runProgram), while a hunt runs. */
  programWaitingSince: number | null;
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) {
    books.set(bot, (book = { skip: new Map(), quietUntil: 0, cutQuietUntil: 0, seen: new Set(), programWaitingSince: null }));
    if (typeof bot.on === "function") {
      bot.on("program_waiting" as never, (() => {
        book!.programWaitingSince = Date.now();
      }) as never);
      bot.on("death", () => book!.skip.clear());
    }
  }
  return book;
}

/** For the trace (runner.ts): what the watcher saw and did. Nothing in the body reads it. */
function note(bot: Bot, data: Record<string, unknown>): void {
  try {
    (bot.emit as (event: string, data: unknown) => boolean)("chicken_watch", data);
  } catch {
    // a listener's trouble is not the watcher's
  }
}

/** A chick: it drops nothing when killed, and grows into a chicken. */
export function isChick(entity: Pick<Entity, "metadata">): boolean {
  return (entity.metadata as unknown[] | undefined)?.[BABY] === true;
}

export interface ChickenInSight {
  id: number;
  distance: number;
  /** Its height over the bot's feet (a chicken up a cliff or down a pit is no cut's). */
  dy: number;
}

/** The chickens the bot may hunt now, nearest first: grown, alive, in sight within `range`, not left (skip). */
export function huntable(bot: Bot, range: number, now = Date.now(), sees: (bot: Bot, entity: Entity) => boolean = entityInSight, around?: Vec3): ChickenInSight[] {
  const book = bookOf(bot);
  for (const [id, until] of book.skip) if (now >= until) book.skip.delete(id);
  const out: ChickenInSight[] = [];
  const here = bot.entity.position;
  for (const entity of Object.values(bot.entities)) {
    if (entity.name !== "chicken" || !entity.position || book.skip.has(entity.id)) continue;
    const distance = entity.position.distanceTo(here);
    if (distance > range || (around && entity.position.distanceTo(around) > range) || isDead(bot, entity) || isChick(entity)) continue;
    // 7q: not inside a pillager outpost (outpost.ts).
    if (inOutpostZone(bot, entity.position)) continue;
    if (!sees(bot, entity)) continue;
    out.push({ id: entity.id, distance: Math.round(distance * 10) / 10, dy: Math.round((entity.position.y - here.y) * 10) / 10 });
  }
  return out.sort((a, b) => a.distance - b.distance);
}

/** What the watcher weighs, from the bot (chickensWanted) or a test. */
export interface ChickenWatchState {
  mode: ChickenMode;
  dimension: string;
  /** A program runs; the mc calls it has in flight (calls.ts). */
  busy: boolean;
  calls: string[];
  /** The running program is about chickens itself (its code names them): its own hunt, not cut. */
  ownHunt: boolean;
  /** The bot on the ground, digging, building, sneaking and using the hand for nothing: a cut does no harm now. */
  free: boolean;
  fighting: boolean;
  caged: boolean;
  wet: boolean;
  riding: boolean;
  /** Room in the inventory for a feather or a raw chicken. */
  room: boolean;
  now: number;
  quietUntil: number;
  cutQuietUntil: number;
  /** The huntable chickens within CHICKEN_RANGE, nearest first. */
  chickens: ChickenInSight[];
  /** Why it is not safe (tidy.ts); asked last, it costs the most. */
  unsafe: () => string | null;
}

export interface ChickenCall {
  why: string;
  /** It cuts into the running program. */
  cut: boolean;
}

/** Whether to hunt now, and why; null when not (the reasons in order: off, where, what the bot does, the chickens, safety). */
export function judgeChickens(s: ChickenWatchState): ChickenCall | null {
  if (s.mode === "off" || s.dimension !== "overworld") return null;
  if (s.fighting || s.caged || s.wet || s.riding || !s.room || s.now < s.quietUntil) return null;
  let cut = false;
  if (s.busy) {
    if (s.mode !== "on" || s.now < s.cutQuietUntil || !s.free) return null;
    if (s.calls.length === 0 || !s.calls.every((c) => CUTTABLE_CALLS.has(c)) || s.ownHunt) return null;
    cut = true;
  }
  const within = s.chickens.filter((c) => (cut ? c.distance <= CHICKEN_CUT_RANGE && Math.abs(c.dy) <= CHICKEN_CUT_DY : c.distance <= CHICKEN_RANGE));
  if (within.length === 0) return null;
  if (s.unsafe()) return null;
  const n = within.length;
  const why = `${n} chicken${n === 1 ? "" : "s"} in sight, the nearest ${Math.round(within[0].distance)} blocks away${cut ? `, cutting into the program's ${s.calls.join(", ")}` : ""}`;
  return { why, cut };
}

function roomForDrops(bot: Bot): boolean {
  const inv = bot.inventory as unknown as { emptySlotCount?: () => number; items: () => Array<{ name: string; count: number }> };
  if ((inv.emptySlotCount?.() ?? 1) > 0) return true;
  return inv.items().some((i) => (i.name === "feather" || i.name === "chicken") && i.count < 64);
}

/** The watcher's look this tick (Reflexes.tick, after the gathering): a hunt to start, or null; outside an End run none (11l: it looks at nothing). */
export function chickensWanted(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }): ChickenCall | null {
  const mode = chickenWatch(isEndRun(bot));
  if (mode === "off" || !bot.entity) return null;
  const dimension = normalizeDimension(bot.game?.dimension);
  if (dimension !== "overworld") return null;
  const book = bookOf(bot);
  const now = Date.now();
  const chickens = huntable(bot, CHICKEN_RANGE, now);
  const calls = host.busy ? callsInFlight(bot) : [];
  for (const c of chickens) {
    if (book.seen.has(c.id)) continue;
    book.seen.add(c.id);
    note(bot, { seen: c.id, distance: c.distance, during: host.busy ? calls.join(",") || "program" : "between" });
  }
  if (chickens.length === 0) return null;
  const pf = bot.pathfinder as unknown as { isBuilding?: () => boolean; isMining?: () => boolean } | undefined;
  const free =
    !!bot.entity.onGround && !bot.targetDigBlock && !pf?.isBuilding?.() && !pf?.isMining?.() && !host.hand.locked && !bot.usingHeldItem && !bot.getControlState?.("sneak");
  const call = judgeChickens({
    mode,
    dimension,
    busy: host.busy,
    calls,
    ownHunt: host.busy && OWN_HUNT.test(programCode(bot) ?? ""),
    free,
    fighting: host.fighting,
    caged: cagePhase(bot) !== null,
    wet: eyesInWater(bot) || (bot.entity as unknown as { isInWater?: boolean }).isInWater === true,
    riding: !!(bot as unknown as { vehicle?: unknown }).vehicle,
    room: roomForDrops(bot),
    now,
    quietUntil: book.quietUntil,
    cutQuietUntil: book.cutQuietUntil,
    chickens,
    unsafe: () => gatherUnsafe(bot)
  });
  if (call?.cut) book.cutQuietUntil = now + CUT_AGAIN_MS;
  if (call) book.programWaitingSince = null;
  return call;
}

/**
 * Kills the chickens in sight round about, nearest first, each in melee with its drops picked up
 * (attack), while it is safe (whileSafe: the walk and the fight stop the moment it is not); one with
 * no cheap way to it (the gathering's bound: 32 blocks of walking, no digging or building to speak
 * of), or that a fight did not get, is left for SKIP_MS.
 */
export async function huntChickens(ctx: ActionContext, options: { range?: number; cut?: boolean } = {}): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const range = options.range ?? CHICKEN_RANGE;
  // Round about where the hunt began (the server test's line of chickens: from each kill the next one
  // within 24 of the bot, the hunt walked the whole strip back): the next program starts near where
  // the last one left the bot.
  const around = bot.entity.position.clone();
  const t0 = Date.now();
  const before = countInventory(bot.inventory.slots);
  const killed: number[] = [];
  const left: string[] = [];
  let stopped: string | null = null;
  try {
    for (let n = 0; n < HUNT_MAX; n++) {
      const waited = book.programWaitingSince;
      if (waited !== null && Date.now() - waited > WAITING_GRACE_MS) {
        stopped = "the next program waits";
        // The ones left may cut that program's walk at once (the server test: the walk run again was not
        // cut within the quiet and passed the last chicken).
        book.cutQuietUntil = 0;
        break;
      }
      const unsafe = gatherUnsafe(bot);
      if (unsafe) {
        stopped = unsafe;
        break;
      }
      const [next] = huntable(bot, range, Date.now(), entityInSight, around);
      if (!next) break;
      const leave = (why: string): void => {
        book.skip.set(next.id, Date.now() + SKIP_MS);
        left.push(`a chicken ${Math.round(next.distance)} blocks away: ${why}`);
      };
      const entity = bot.entities[next.id];
      if (!entity) continue;
      if (!entityInReach(bot, entity).ok) {
        const way = await wayTo(bot, entity.position);
        if (!way) {
          leave("no way there");
          continue;
        }
        if (!cheapWay(way.length, way.cost, true)) {
          leave(`the way is ${Math.round(way.length)} blocks at a cost of ${Math.round(way.cost)}`);
          continue;
        }
      }
      let failed: string | null = null;
      let fight: { stopped?: string };
      try {
        fight = await whileSafe(ctx, async (safe) => {
          try {
            await attack(safe, next.id, { timeoutMs: CHICKEN_FIGHT_MS, heal: false });
          } catch (error) {
            if (safe.signal.aborted) throw error;
            failed = error instanceof Error ? error.message : String(error);
          }
        }, gatherUnsafe);
      } catch (error) {
        // The reaction stopped from outside (its time, a flight, a death, the next program's settle limit): said, not thrown.
        if (!ctx.signal.aborted) throw error;
        stopped = String(ctx.signal.reason ?? "stopped");
        break;
      }
      if (fight.stopped) {
        stopped = fight.stopped;
        break;
      }
      if (failed) leave(failed);
      else killed.push(next.id);
    }
  } finally {
    book.quietUntil = Date.now() + AGAIN_MS;
    book.programWaitingSince = null;
  }
  const after = countInventory(bot.inventory.slots);
  const got = ["feather", "chicken", "cooked_chicken", "egg"].map((name) => [name, (after[name] ?? 0) - (before[name] ?? 0)] as const).filter(([, n]) => n > 0);
  const seconds = Math.round((Date.now() - t0) / 100) / 10;
  note(bot, { hunt: options.cut ? "cut" : "between", killed: killed.length, ids: killed, got: Object.fromEntries(got), left: left.length, stopped, seconds });
  const picked = got.map(([name, n]) => `${n} ${name}`).join(", ");
  return `killed ${killed.length} chicken${killed.length === 1 ? "" : "s"}${picked ? `, picked up ${picked}` : ""} in ${seconds} s${left.length ? `; left ${left.slice(0, 2).join("; ")}` : ""}${stopped ? `; stopped: ${stopped}` : ""}`;
}
