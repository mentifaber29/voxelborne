// The spider watcher (round endbow2, docs/phases/endbow2.md). The owner's word of 2026-12-14 on endbow1's first
// question (17 of 30 runs came to the End with no bow, 12 of them because they never held 3 string; translated): "For the
// cobwebs he should not search extra. Probably it would make sense, after the reckoning of the stronghold, to switch on a
// spider watcher until the step into the End or until he has 3 cobwebs or a bow, so that he kills spiders he sees on the
// way, as he already does for endermen or chickens in the End run; but as said it should be switched off as soon as he has a
// bow or can make himself one." The "3 cobwebs" are read as 3 string: a bow takes 3 string (earlyGear.ts BOW_STRING), a
// spider drops 0 to 2, and he asks for no search for cobwebs.
//
// So, as the chicken watcher (chickens.ts, 6f) and the enderman watcher (endermen.ts, 6k), a habit of the End run's mode
// (bowLock.ts isEndRun), behind spiderKnobs.on (SPIDER_WATCH=off: the line 4879e996, no spider gone for):
// - From when: the stronghold's place reckoned: 20g2's mark (bowLock.ts strongholdOnFor, set by strongholdSearch.ts markKnown
//   once the search's memory holds its point: locate()'s three ways, "the eye went to it", "the lines" and "a guess, no eye to
//   spare"; or its blocks seen on a walk). Until: the step into the End (the overworld only: a spider is no Nether's or End's).
// - Off as soon as a bow is carried or 3 string are (the bow is then the gear moment's to make, earlyGear.ts bowPlan). Read
//   from what is carried at each look, so it is off for as long as the bow or the string stay: the room throws neither
//   (room1), and mc.deposit keeps the last bow (bowKit.ts depositBowRefused).
// - What: a spider (not a cave spider: its poison and its mineshaft are no walk's by-catch; the fights' rules for it are the
//   flight's and the walls', healFirst.ts) alive, in sight (sight.ts entityInSight), within the chicken watcher's range
//   (CHICKEN_RANGE 30 between programs; CHICKEN_CUT_RANGE 16 and CHICKEN_CUT_DY 3 for a cut and on the stronghold's leg), a
//   cheap way to it (loot.ts cheapWay: 32 blocks of walking, no digging or building to speak of). No search: no walk to look
//   for one, no hunt for cobwebs.
// - When, the two watchers' conditions together: never in a fight, the blaze cage, water or a boat; armed as for an enderman
//   (endermen.ts unarmedFor: a stone or better sword, armour worth 10 points worn); safe by the enderman watcher's rule with the
//   spider left out (tidy.ts unsafeReason: no shooter within 24 or in sight, nothing coming, not hurt for 10 s, health 16 or
//   more, not burning, no other hostile within 10; endermen.ts othersHostile: no other hostile mob in sight within 24, none that
//   hit the bot in the last 30 s: so one spider alone, and never a jockey's, whose skeleton is a shooter); no lava within 4,
//   no narrow footing. Between programs always; into a program only while it walks or waits (CUTTABLE_CALLS: goTo, collect,
//   wait), the bot free, never a program that names spiders or string (the model's own hunt). The search's own walk
//   (strongholdSearch.ts walkTo, a leg) stops for one in the cut's range as it stops for prey and logs (spidersOnTheWay): the
//   mc.findStronghold call is not cut.
// - How: the kill in melee with its drops picked up (combat.ts attack), under the fight's own rule (the same safety without
//   the hurt and the health the fight takes: the reflexes end a losing fight at the flee health, reflexes.ts FIGHTS). One
//   spider a hunt; the next look takes the next while the string is short.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { countInventory, normalizeDimension } from "../core/worldState";
import { isEndRun, strongholdOnFor } from "./bowLock";
import { eyesInWater } from "./breathing";
import { cagePhase } from "./cagePhase";
import { callsInFlight, programCode } from "./calls";
import { CHICKEN_CUT_DY, CHICKEN_CUT_RANGE, CHICKEN_HUNT_MS, CHICKEN_RANGE, CUTTABLE_CALLS } from "./chickens";
import { attack } from "./combat";
import type { ActionContext } from "./context";
import { narrowFooting } from "./endermanFight";
import { lavaNear, othersHostile, unarmedFor } from "./endermen";
import { cheapWay, wayTo } from "./loot";
import { entityInSight } from "./sight";
import { isDead } from "./threats";
import { SAFE_HEALTH, safetyOf, unsafeReason, whileSafe } from "./tidy";
import { entityInReach } from "./vanilla";

/** endbow2: the spider watcher (SPIDER_WATCH=off: the line, no spider gone for). */
export const spiderKnobs = { on: (process.env.SPIDER_WATCH ?? "on").trim().toLowerCase() !== "off" };

/** String for a bow (earlyGear.ts BOW_STRING): the watcher's end. */
export const SPIDER_STRING = 3;
/** A spider this near (and in sight) is gone for between programs: the chicken watcher's range. */
export const SPIDER_RANGE = CHICKEN_RANGE;
/** This near, a program's walk or wait is cut for it, and the stronghold's leg stops for it: the chicken watcher's. */
export const SPIDER_CUT_RANGE = CHICKEN_CUT_RANGE;
/** And no more than this above or below the feet then: the chicken watcher's. */
export const SPIDER_CUT_DY = CHICKEN_CUT_DY;
/** The hunt's reaction ends at this (the chicken hunt's). */
export const SPIDER_HUNT_MS = CHICKEN_HUNT_MS;
/** One spider's fight (16 health: an iron sword 3 hits, a stone one 4; the chase with it). */
const SPIDER_FIGHT_MS = 20_000;
/** A spider a hunt did not get (no cheap way, the fight failed) is left this long. */
const SKIP_MS = 120_000;
/** No hunt again for this long after one. */
const AGAIN_MS = 5_000;
/** No program cut again for this long after a cut (the chicken watcher's). */
const CUT_AGAIN_MS = 10_000;
/** A leg's look at most this often (the prey's look of the same walk). */
const LEG_LOOK_MS = 500;
/** A leg's hunts at most this many a walk (3 string: a spider drops 0 to 2). */
export const LEG_SPIDER_HUNTS = 4;
/** A program that names spiders or string is the model's own hunt: left to it. */
const OWN_HUNT = /spider|string/i;

interface Book {
  skip: Map<number, number>;
  quietUntil: number;
  cutQuietUntil: number;
  legLookAt: number;
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) {
    const made: Book = { skip: new Map(), quietUntil: 0, cutQuietUntil: 0, legLookAt: 0 };
    books.set(bot, (book = made));
    if (typeof bot.on === "function") bot.on("death", () => made.skip.clear());
  }
  return book;
}

/** For the trace (runner.ts): what the watcher did. Nothing in the body reads it. */
function note(bot: Bot, data: Record<string, unknown>): void {
  try {
    (bot.emit as (event: string, data: unknown) => boolean)("spider_watch", data);
  } catch {
    // a listener's trouble is not the watcher's
  }
}

/**
 * Why the watcher is off (pure), or null while it is on: the knob, the End run, the overworld, the stronghold's place
 * reckoned (bowLock.ts strongholdOnFor), no bow carried and fewer than 3 string.
 */
export function spiderWatchOff(s: { on: boolean; endRun: boolean; dimension: string; strongholdOn: boolean; carried: Readonly<Record<string, number>> }): string | null {
  if (!s.on) return "off";
  if (!s.endRun) return "no End run";
  if (s.dimension !== "overworld") return `in ${s.dimension}`;
  if (!s.strongholdOn) return "the stronghold's place not reckoned yet";
  if ((s.carried.bow ?? 0) > 0) return "a bow carried";
  const string = s.carried.string ?? 0;
  if (string >= SPIDER_STRING) return `${string} string carried: a bow can be made`;
  return null;
}

export interface SpiderInSight {
  id: number;
  distance: number;
  /** Its height over the bot's feet. */
  dy: number;
}

/** The spiders the bot may go for now, nearest first: alive, in sight within `range`, not left (skip). No cave spider. */
export function spidersInSight(bot: Bot, range: number, now = Date.now(), sees: (bot: Bot, entity: Entity) => boolean = entityInSight): SpiderInSight[] {
  const book = bookOf(bot);
  for (const [id, until] of book.skip) if (now >= until) book.skip.delete(id);
  const out: SpiderInSight[] = [];
  const here = bot.entity.position;
  for (const entity of Object.values(bot.entities)) {
    if (entity.name !== "spider" || !entity.position || book.skip.has(entity.id)) continue;
    const distance = entity.position.distanceTo(here);
    if (distance > range || isDead(bot, entity)) continue;
    if (!sees(bot, entity)) continue;
    out.push({ id: entity.id, distance: Math.round(distance * 10) / 10, dy: Math.round((entity.position.y - here.y) * 10) / 10 });
  }
  return out.sort((a, b) => a.distance - b.distance);
}

/** What the watcher weighs, from the bot (spidersWanted, spiderOnTheWay) or a test; the costly reads last. */
export interface SpiderWatchState {
  on: boolean;
  endRun: boolean;
  dimension: string;
  /** The stronghold's place reckoned (bowLock.ts strongholdOnFor). */
  strongholdOn: boolean;
  carried: Readonly<Record<string, number>>;
  /** A program runs; the mc calls it has in flight (calls.ts). */
  busy: boolean;
  calls: readonly string[];
  /** The stronghold search's own walk asks (strongholdSearch.ts walkTo): the cut's range, no call weighed. */
  leg?: boolean;
  /** The running program names spiders or string: the model's own hunt, not cut. */
  ownHunt: boolean;
  /** On the ground, digging, building, sneaking and using the hand for nothing. */
  free: boolean;
  fighting: boolean;
  caged: boolean;
  wet: boolean;
  riding: boolean;
  /** Room in the inventory for string. */
  room: boolean;
  /** Why the bot is not armed for it (endermen.ts unarmedFor), or null. */
  unarmed: string | null;
  now: number;
  quietUntil: number;
  cutQuietUntil: number;
  /** The spiders in sight within SPIDER_RANGE, nearest first. */
  spiders: readonly SpiderInSight[];
  /** Why it is not safe with this spider left out (the enderman watcher's rule); asked late. */
  unsafe: (target: number) => string | null;
  /** Lava within 4; asked after the safety. */
  lavaNear: () => boolean;
  /** Why the footing is narrow, or null; asked last. */
  narrow: () => string | null;
}

export interface SpiderCall {
  why: string;
  /** It cuts into the running program. */
  cut: boolean;
  target: number;
  distance: number;
}

/** Whether to go for a spider now, and which; null when not. */
export function judgeSpiders(s: SpiderWatchState): SpiderCall | null {
  const r = judgeSpidersWhy(s);
  return typeof r === "string" ? null : r;
}

/** As judgeSpiders, with the reason when not (for the tests). Pure. */
export function judgeSpidersWhy(s: SpiderWatchState): SpiderCall | string {
  const off = spiderWatchOff(s);
  if (off) return off;
  if (s.fighting) return "a fight under way";
  if (s.caged) return "the blaze cage";
  if (s.wet) return "in water";
  if (s.riding) return "riding";
  if (!s.room) return "no room for string";
  if (s.now < s.quietUntil) return "quiet after a hunt";
  if (s.spiders.length === 0) return "no spider in sight";
  if (s.unarmed) return s.unarmed;
  let cut = false;
  if (s.busy && !s.leg) {
    if (s.now < s.cutQuietUntil) return "a program runs, cut again too soon";
    if (!s.free) return "a program runs, the bot not free";
    if (s.calls.length === 0 || !s.calls.every((c) => CUTTABLE_CALLS.has(c))) return `a program runs: ${s.calls.join(", ") || "between its calls"}`;
    if (s.ownHunt) return "the program's own hunt";
    cut = true;
  }
  if (s.leg && !s.free) return "the bot not free";
  const near = cut || s.leg;
  const within = s.spiders.filter((e) => (near ? e.distance <= SPIDER_CUT_RANGE && Math.abs(e.dy) <= SPIDER_CUT_DY : e.distance <= SPIDER_RANGE));
  if (within.length === 0) return near ? "none within the cut's range and height" : "none within range";
  const target = within[0];
  const unsafe = s.unsafe(target.id);
  if (unsafe) return unsafe;
  if (s.lavaNear()) return "lava near";
  const narrow = s.narrow();
  if (narrow) return `a narrow place: ${narrow}`;
  const string = s.carried.string ?? 0;
  const why = `a spider in sight ${Math.round(target.distance)} blocks away, alone; no bow and ${string} of the ${SPIDER_STRING} string for one carried${cut ? `, cutting into the program's ${s.calls.join(", ")}` : ""}`;
  return { why, cut, target: target.id, distance: target.distance };
}

function roomForString(bot: Bot): boolean {
  const inv = bot.inventory as unknown as { emptySlotCount?: () => number; items: () => Array<{ name: string; count: number }> };
  if ((inv.emptySlotCount?.() ?? 1) > 0) return true;
  return inv.items().some((i) => i.name === "string" && i.count < 64);
}

function wornNames(bot: Bot): Array<string | null> {
  return [5, 6, 7, 8].map((slot) => bot.inventory.slots[slot]?.name ?? null);
}

/** The enderman watcher's safety with the target left out; `fight`: without the hurt and the health the fight takes (endermen.ts huntUnsafe). */
export function spiderUnsafe(bot: Bot, target: number, fight = false): string | null {
  if (!bot.entity) return "not in the world";
  const except = new Set([target]);
  const s = safetyOf(bot, except);
  return unsafeReason(fight ? { ...s, health: SAFE_HEALTH, msSinceHurt: Number.POSITIVE_INFINITY } : s) ?? othersHostile(bot, except);
}

/** The watcher's state of the bot now: the cheap reads; null when it is off or no spider is in sight. */
function stateOf(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }, leg: boolean, now: number): SpiderWatchState | null {
  if (!spiderKnobs.on || !bot.entity || bot.health <= 0) return null;
  const endRun = isEndRun(bot);
  if (!endRun) return null;
  const dimension = normalizeDimension(bot.game?.dimension);
  if (dimension !== "overworld" || !strongholdOnFor(bot)) return null;
  const carried = countInventory(bot.inventory.slots);
  if (spiderWatchOff({ on: true, endRun, dimension, strongholdOn: true, carried })) return null;
  const spiders = spidersInSight(bot, SPIDER_RANGE, now);
  if (spiders.length === 0) return null;
  const book = bookOf(bot);
  const calls = host.busy && !leg ? callsInFlight(bot) : [];
  const pf = bot.pathfinder as unknown as { isBuilding?: () => boolean; isMining?: () => boolean } | undefined;
  const free = !!bot.entity.onGround && !bot.targetDigBlock && !pf?.isBuilding?.() && !pf?.isMining?.() && !host.hand.locked && !bot.usingHeldItem && !bot.getControlState?.("sneak");
  return {
    on: true,
    endRun,
    dimension,
    strongholdOn: true,
    carried,
    busy: host.busy,
    calls,
    ...(leg ? { leg: true } : {}),
    ownHunt: host.busy && !leg && OWN_HUNT.test(programCode(bot) ?? ""),
    free,
    fighting: host.fighting,
    caged: cagePhase(bot) !== null,
    wet: eyesInWater(bot) || (bot.entity as unknown as { isInWater?: boolean }).isInWater === true,
    riding: !!(bot as unknown as { vehicle?: unknown }).vehicle,
    room: roomForString(bot),
    unarmed: unarmedFor(Object.keys(carried), wornNames(bot)),
    now,
    quietUntil: book.quietUntil,
    cutQuietUntil: book.cutQuietUntil,
    spiders,
    unsafe: (target) => spiderUnsafe(bot, target),
    lavaNear: () => lavaNear(bot),
    narrow: () => narrowFooting(bot)
  };
}

/** The watcher's look this tick (Reflexes.tick, beside the chickens): a hunt to start, or null. */
export function spidersWanted(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }, now = Date.now()): SpiderCall | null {
  const s = stateOf(bot, host, false, now);
  if (!s) return null;
  const call = judgeSpiders(s);
  if (call?.cut) bookOf(bot).cutQuietUntil = now + CUT_AGAIN_MS;
  return call;
}

/** The leg's look (strongholdSearch.ts walkTo): a spider to stop the walk for, or null; at most every LEG_LOOK_MS unless `throttle` is false. */
export function spiderOnTheWay(bot: Bot, now = Date.now(), throttle = true): SpiderCall | null {
  if (!spiderKnobs.on || !bot.entity) return null;
  const book = bookOf(bot);
  if (throttle) {
    if (now < book.legLookAt) return null;
    book.legLookAt = now + LEG_LOOK_MS;
  }
  const s = stateOf(bot, { busy: true, fighting: false, hand: { locked: false } }, true, now);
  return s ? judgeSpiders(s) : null;
}

/**
 * The hunt: the spider killed in melee with its drops picked up (combat.ts attack), while it is safe by the fight's own rule
 * (spiderUnsafe); one with no cheap way to it, or that the fight did not get, is left for SKIP_MS. The words of what
 * happened (the reaction's result, the leg's step: model-facing).
 */
export async function huntSpider(ctx: ActionContext, call: Pick<SpiderCall, "target" | "cut">, how: "cut" | "between" | "leg" = call.cut ? "cut" : "between"): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const t0 = Date.now();
  const before = countInventory(bot.inventory.slots);
  let killed = false;
  let left: string | null = null;
  let stopped: string | null = null;
  const leave = (why: string): void => {
    book.skip.set(call.target, Date.now() + SKIP_MS);
    left = why;
  };
  try {
    const entity = bot.entities[call.target];
    if (!entity || isDead(bot, entity)) left = "gone";
    else {
      let way: Awaited<ReturnType<typeof wayTo>> | "reach" = "reach";
      if (!entityInReach(bot, entity).ok) way = await wayTo(bot, entity.position);
      if (!way) leave("no way there");
      else if (way !== "reach" && !cheapWay(way.length, way.cost, true)) leave(`the way is ${Math.round(way.length)} blocks at a cost of ${Math.round(way.cost)}`);
      else {
        let failed: string | null = null;
        try {
          const fight = await whileSafe(
            ctx,
            async (safe) => {
              try {
                await attack(safe, call.target, { timeoutMs: SPIDER_FIGHT_MS, heal: false });
                killed = true;
              } catch (error) {
                if (safe.signal.aborted) throw error;
                failed = error instanceof Error ? error.message : String(error);
              }
            },
            (b) => spiderUnsafe(b, call.target, true)
          );
          if (fight.stopped) stopped = fight.stopped;
        } catch (error) {
          // The reaction stopped from outside (its time, the flee health, a flight, a death): said, not thrown.
          if (!ctx.signal.aborted) throw error;
          stopped = String(ctx.signal.reason ?? "stopped");
        }
        if (failed) leave(String(failed).slice(0, 120));
        else if (stopped && !killed) book.skip.set(call.target, Date.now() + SKIP_MS / 4);
      }
    }
  } finally {
    book.quietUntil = Date.now() + AGAIN_MS;
  }
  const after = countInventory(bot.inventory.slots);
  const got = (after.string ?? 0) - (before.string ?? 0);
  const string = after.string ?? 0;
  const seconds = Math.round((Date.now() - t0) / 100) / 10;
  note(bot, { hunt: how, target: call.target, killed, string: got, carried: string, left, stopped, seconds });
  const enough = string >= SPIDER_STRING ? `: the bow's ${SPIDER_STRING} string are carried, the body makes the bow` : ` (${string} of the ${SPIDER_STRING} string for a bow carried)`;
  return `${killed ? "killed a spider" : "no spider killed"}${got > 0 ? `, picked up ${got} string` : killed ? ", it dropped no string" : ""} in ${seconds} s${enough}${left ? `; left: ${left}` : ""}${stopped ? `; stopped: ${stopped}` : ""}`;
}

/**
 * The spiders of one walk of the stronghold search (strongholdSearch.ts walkTo, as legLogs.ts legLogsOnTheWay): `stop`,
 * whileSafe's check during the walk (a spider in sight in the cut's range: the walk stops, the call kept); `take`, before each
 * walk, the hunt of the spider the stop saw (or one in sight now) with the search's step words; true when a hunt was made or
 * tried.
 */
export function spidersOnTheWay(): { stop: (bot: Bot) => string | null; take: (ctx: ActionContext, step: (line: string) => void) => Promise<boolean> } {
  let pending: SpiderCall | null = null;
  return {
    stop: (bot) => {
      const c = spiderOnTheWay(bot);
      if (!c) return null;
      pending = c;
      return `spider: one in sight ${Math.round(c.distance)} blocks away`;
    },
    take: async (ctx, step) => {
      const c = pending ?? spiderOnTheWay(ctx.bot, Date.now(), false);
      pending = null;
      if (!c) return false;
      const words = await huntSpider(ctx, c, "leg");
      step(`on the way, a spider for the bow's string (${c.why.replace(/^a spider in sight /, "")}): ${words}`);
      return true;
    }
  };
}
