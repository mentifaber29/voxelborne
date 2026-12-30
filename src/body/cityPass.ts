// Round pass1 (docs/phases/pass1.md): past an ancient city, for every task. The owner, 2026-12-20 (translated), of the three kinds of
// task at a city: "only through it or past it because one has to get somewhere else: there one only has to see how one
// moves through it", and after the first rounds: "passing by has to work correctly too", and no action or reflex of the
// body may set off the wrong thing there.
// The case, ac3-city-pass (docs/phases/mode1b.md, a task with no task mode: a place 340 blocks off, the city between):
//  - the fixed program's plain mc.goTo walked into the city: warnings after 87, 103, 125 and 139 s, a warden out of the
//    ground 11 blocks off; the run ended 97 blocks from its goal;
//  - the working model went round too near, was warned 416 s in, was refused the next walk, passed { city: true } as the
//    refusal's words offer, and drew warnings 2, 3 and 4 within 70 s: dead at the warden.
// 15k's zone (ancientCity.ts) refuses a walk whose goal lies in a city. A walk to a goal beyond it is none into it, and
// the zone is known only once the city is in sight, which is mostly from inside its cavity. So the body is in a city's
// zone again and again with a place to get to, and what it did there was walk: a walked step is heard by a sculk sensor
// within 8 blocks, a sneaking step is not (16f, mode2: 90 blocks into this city and round its centre sneaking drew no
// warning).
// The rule, where 15k's zone holds for the bot (not in a task of the deep dark's mode, whose model has mc.sneakTo and is
// told what a plain walk costs):
//  - a program's mc.goTo is walked sneaking while the body stands in a city's zone: mode2's walk (sneakWalk.ts: the key
//    held, on no sculk sensor or shrieker, no sprint, no jump over a gap), which here digs and sets blocks where no sculk
//    sensor is within its hearing of the block (a dug or set block is heard as a step is; a way that needs neither is
//    not everywhere in a zone 148 blocks across, most of which is rock and caves round the city);
//  - a walk that comes into a zone on its way (the zone seen only then) stops there and goes on sneaking; out of the zone
//    it stands up and walks on as ever. { city: true } still says the walk is meant into the zone: it is sneaked too;
//  - the body's chores (what cooks, digs, builds, crafts, gathers; a bed set for the night) wait while it stands on a
//    city's ground, in every task, the deep dark's too (mode1b: early_gear and a bed set among the shriekers).
//  - where the sneaking walk finds no way on (it jumps no gap, climbs no tower and drops 2 blocks at the most; the round's
//    first run in a real city crossed it unheard in 200 s and then stood 50 blocks short of its goal at a drop) and no
//    sculk sensor is within 14 blocks of the body (LOUD_CLEAR), a stretch of the way is walked as ever, stopped where a sensor comes
//    that near: a walked step is heard within 8. With a sensor that near the walk fails, in words;
// What it does not do: go round a city (the model's to decide: the walk's result says how far it sneaked, and a sneaked way
// that ends says where the zone ends); hold a skill's own walks (the searches keep out of the zone since 15k); make a
// meal or a fight quiet.
// Knobs: cityPassKnobs.quiet (PASS1=off: the line, a plain walk), cityPassKnobs.chores, cityPassKnobs.again.
//
// Round pass2 (docs/phases/pass2.md): the same with a sculk sensor in hearing on any ground. The first runs of a model at
// four cities (docs/phases/mode4.md): at one of them the start stood in sculk beside deepslate gold ore, 97 and 170 blocks
// from the city's middle and with nothing of the city seen yet, so on no city's ground. The body's cook began there by
// itself, 0.3 s into the task (the gold for a golden helmet: four ores dug), a sculk sensor heard the digs and a shrieker
// warned; and each time a program ended there the cook wanted to begin again, which 16f answers with a walk out of the
// shriekers' reach, heard too (deepDarkWalk.ts, the same round): warnings 3 and 4 of a run whose model had sneaked all
// the way, and a warden. A sensor hears a dig, a block set and a meal within 8 blocks whatever the ground is called, so
// the chores and the meal wait with one that near (sensorNear's distances: the sensor's hearing and what a chore
// reaches), in the overworld, read once a second. Knob: cityPassKnobs.sensors (PASS2=off: the line, a city's ground only).
import type { Bot } from "mineflayer";
import { cityFootprint, cityZoneOn } from "./ancientCity";
import { normalizeDimension } from "../core/worldState";
import { inZone, type BastionZone } from "./bastion";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import type { GoToResult } from "./nav";
import { HEARD_WITHIN, HEARS, sneakTo, standUp } from "./sneakWalk";
import { whileSafe } from "./tidy";

const off = (name: string): boolean => (process.env[name] ?? "on").trim().toLowerCase() === "off";

export const cityPassKnobs = {
  /** A program's walk inside an ancient city's zone is the sneaking walk. Off: the line. */
  quiet: !off("PASS1"),
  /** The body's chores wait on an ancient city's ground. Off: the line. */
  chores: !off("PASS1") && !off("PASS1_CHORES"),
  /** A sneaking leg that got somewhere and then stood is begun again from where it stands (legAgain). Off: it ends the walk. */
  again: !off("PASS1_AGAIN"),
  /** pass2: the chores and the meal wait with a sculk sensor in hearing on any ground. Off: the line, on a city's ground only. */
  sensors: !off("PASS2")
};

/** A sneaked leg ends this far out of the zone (no turn about on its rim). */
export const OUT_BY = 3;
/** Legs of one walk at the most (plain and sneaked, in turns). */
export const PASS_LEGS = 24;
/** A stretch walked as ever inside the zone (the sneaking walk had no way on): only with no sculk sensor this near, and this far at the most. */
export const LOUD_CLEAR = 14;
export const LOUD_LEG = 16;
/** Such stretches in one walk at the most. */
export const LOUD_LEGS = 8;
/** A sneaked leg that keeps the body within STALL_MOVE blocks of one place for STALL_MS has no way on. */
export const STALL_MS = 30_000;
export const STALL_MOVE = 3;
/** The pathfinder with no plan it walks, digging and building nothing, for this long: it stands (its longest thought is 10 s). */
export const PLAN_END_MS = 12_000;
const STALLED = "no sneaking way on";
/**
 * A sneaking leg that ended standing this far from its start is begun again from there. The round's runs 8 to 10: the
 * pathfinder's plan was a part of the way (its last one "partial", 40 points), the body walked it to its end, and the
 * plugin planned no further there; the leg stood for STALL_MS and the walk ended 67 and 70 blocks short of its place.
 */
export const AGAIN_MOVED = 4;
/** Such new legs in one walk at the most. */
export const AGAIN_LEGS = 8;

/** Whether a sneaking leg that ended with no way on is begun again where it stands (pure): it got somewhere, and legs are left. */
export function legAgain(movedBlocks: number, againSoFar: number): boolean {
  return movedBlocks >= AGAIN_MOVED && againSoFar < AGAIN_LEGS;
}

type P = { x: number; y?: number; z: number };

/** The ancient city's zone `p` lies in (its circle below its top), `by` blocks wider; a shrieker's warned reach and the deep dark's own are none. Pure. */
export function cityOf(zones: readonly BastionZone[], p: P, by = 0): BastionZone | null {
  return zones.find((z) => z.kind === "city" && !z.warned && !z.deep && inZone(by === 0 ? z : { ...z, radius: z.radius + by }, p)) ?? null;
}

/** The city's ground the bot stands on (every zone of what was seen, whether it bars anything or not), or null. */
export function cityGround(bot: Bot): BastionZone | null {
  const p = bot.entity?.position;
  return p ? cityOf(cityFootprint(bot), { x: p.x, y: p.y, z: p.z }) : null;
}

/**
 * pass1: why a chore of the body waits here, or null: the bot stands on an ancient city's ground; pass2: or a sculk sensor
 * is in hearing of what a chore does where the bot stands (sensorHearsWork).
 */
export function cityHoldsChores(bot: Bot, now = Date.now()): string | null {
  if (!cityPassKnobs.chores) return null;
  const zone = cityGround(bot);
  if (zone) return `on the ground of the ancient city about (${zone.x}, ${zone.z}): what the body cooks, digs, sets, crafts or gathers is heard there (a sculk sensor, then a shrieker, at the fourth a warden); it waits until the bot is out of it`;
  const near = sensorHearsWork(bot, now);
  return near ? `${near}: what the body cooks, digs, sets, crafts or gathers here is heard by it (then a shrieker, at the fourth a warden); it waits until the bot is away from it` : null;
}

/** The zone a walk of this bot is sneaked in: 15k's zone holding for it, the knob on, the bot in the circle. */
function passZone(bot: Bot, by = 0): BastionZone | null {
  if (!cityPassKnobs.quiet || !cityZoneOn(bot)) return null;
  const p = bot.entity?.position;
  return p ? cityOf(cityFootprint(bot), { x: p.x, y: p.y, z: p.z }, by) : null;
}

/** A calibrated sensor hears twice as far as a plain one; a shrieker hears nothing, and shrieks under a body that steps on it. */
export const LOUD_CLEAR_CALIBRATED = 22;
export const LOUD_CLEAR_SHRIEKER = 6;

/** The nearest of `names` within `within` blocks of the bot: how far it is, or null. */
function nearestWithin(bot: Bot, names: readonly string[], within: number): number | null {
  const ids = names.map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => typeof id === "number");
  if (ids.length === 0) return null;
  const [at] = bot.findBlocks({ matching: ids, maxDistance: within, count: 1 });
  return at ? at.distanceTo(bot.entity.position) : null;
}

function blockWithin(bot: Bot, names: readonly string[], within: number): boolean {
  const ids = names.map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => typeof id === "number");
  return ids.length > 0 && bot.findBlocks({ matching: ids, maxDistance: within, count: 1 }).length > 0;
}

/**
 * What hears a walked step near the bot, or a shrieker a step could land on (the loaded world's blocks), in words; null
 * for none. A sensor hears 8 blocks and a calibrated one 16: the rest is the way a walk makes until it is stopped.
 */
export function sensorNear(bot: Bot): string | null {
  for (const [name, within] of [["sculk_sensor", LOUD_CLEAR], ["calibrated_sculk_sensor", LOUD_CLEAR_CALIBRATED], ["sculk_shrieker", LOUD_CLEAR_SHRIEKER]] as const) {
    const d = nearestWithin(bot, [name], within);
    if (d !== null) return `a ${name.replace(/_/g, " ")} ${Math.round(d)} blocks off`;
  }
  return null;
}

const workHeardAt = new WeakMap<Bot, { at: number; is: string | null }>();

/**
 * pass2: what hears the body's own work where it stands (sensorNear: a sculk sensor within LOUD_CLEAR, a calibrated one
 * within LOUD_CLEAR_CALIBRATED, a shrieker a step could land on), in words; null for none, out of the overworld and with
 * the knob off. Read once a second.
 */
export function sensorHearsWork(bot: Bot, now = Date.now()): string | null {
  if (!cityPassKnobs.sensors || !bot.entity || normalizeDimension(bot.game?.dimension) !== "overworld") return null;
  const last = workHeardAt.get(bot);
  if (last && now - last.at < 1000) return last.is;
  let is: string | null = null;
  try {
    is = sensorNear(bot);
  } catch {
    // a bot whose world is not there yet hears of nothing
  }
  workHeardAt.set(bot, { at: now, is });
  return is;
}

const heardAt = new WeakMap<Bot, { at: number; is: boolean }>();

/**
 * The body's own meal waits (reflexes.ts, beside 16f's hold in a warned shrieker's reach): on a city's ground (pass2: on any
 * ground of the overworld) with a sculk sensor in hearing of the body (a meal is heard as a step is). Read once a second. A
 * needed meal is the caller's to let through.
 */
export function cityHoldsMeal(bot: Bot, now = Date.now()): boolean {
  // pass2: on any ground of the overworld with the knob on (a sensor hears a meal wherever it stands).
  if (!cityPassKnobs.chores || (!cityGround(bot) && !(cityPassKnobs.sensors && normalizeDimension(bot.game?.dimension) === "overworld"))) return false;
  const last = heardAt.get(bot);
  if (last && now - last.at < 1000) return last.is;
  const is = blockWithin(bot, [...HEARS], HEARD_WITHIN);
  heardAt.set(bot, { at: now, is });
  return is;
}

/** A goal a walk sneaked toward is the walk's to go on to for this long (headedFor). */
export const HEADED_MS = 600_000;
export const HEADED_WITHIN = 4;
const heading = new WeakMap<Bot, { x: number; z: number; until: number }>();

/**
 * The place a walk of the bot sneaked toward through a city's zone in the last ten minutes. A zone grows with what is seen
 * of the city: the round's first run crossed the city unheard toward a place beyond it, and its next mc.goTo to the same
 * place, 21 blocks on, was refused as "deeper into the ancient city" (15k: from inside, any goal in the zone), the zone
 * having grown over the place meanwhile. A walk the body let into the zone goes on to its goal: mc.goTo reads this as it
 * reads the model's {city: true}.
 */
export function headedFor(bot: Bot, goal: { x: number; z: number }, now = Date.now()): boolean {
  const h = heading.get(bot);
  return !!h && now < h.until && Math.hypot(h.x - goal.x, h.z - goal.z) <= HEADED_WITHIN;
}

/** Test hook, and the walk's own note. */
export function headTo(bot: Bot, goal: { x: number; z: number } | null, now = Date.now()): void {
  if (goal) heading.set(bot, { x: goal.x, z: goal.z, until: now + HEADED_MS });
  else heading.delete(bot);
}

/** A leg's line for the trace (the eval's runner forwards the event). */
function said(bot: Bot, what: string): void {
  bot.emit("city_pass" as never, what as never);
}

function at(bot: Bot): string {
  const p = bot.entity.position;
  return `(${Math.floor(p.x)}, ${Math.floor(p.y)}, ${Math.floor(p.z)})`;
}

/** What the next leg of a walk is (pure): sneaked while the body stands in a city's zone, else plain. */
export function passLeg(zones: readonly BastionZone[], here: P): "plain" | "quiet" {
  return cityOf(zones, here) ? "quiet" : "plain";
}

export interface PassResult extends GoToResult {
  /** pass1: blocks of the way sneaked through an ancient city's zone, and their seconds. */
  sneaked?: { blocks: number; seconds: number; city: { x: number; z: number; radius: number } };
}

/**
 * pass2: the words of a walk whose own time ran out while it sneaked in a city's zone (pure; the model reads them): what it
 * got done, what is left, and that the same call goes on from there.
 */
export function timeUpText(goal: P, givenMs: number, zone: { x: number; z: number }, sneaked: { blocks: number; seconds: number }, at: { x: number; y: number; z: number }): string {
  const rest = Math.round(Math.hypot(goal.x - at.x, goal.z - at.z));
  const pace = sneaked.seconds >= 5 ? ` (${(sneaked.blocks / sneaked.seconds).toFixed(1)} blocks a second)` : "";
  return `the walk to (${goal.x}, ${goal.z}) did not finish within the ${Math.round(givenMs / 1000)} s it was given: in the zone of the ancient city about (${zone.x}, ${zone.z}) the body walks sneaking, which no sculk sensor hears and which is slow: ${Math.round(sneaked.blocks)} blocks sneaked in ${Math.round(sneaked.seconds)} s${pace}, ${rest} blocks are left from (${Math.floor(at.x)}, ${Math.floor(at.y)}, ${Math.floor(at.z)}). No way was lost: mc.goTo to the same place goes on from here; give it the time the rest needs (timeoutMs, and the program's timeout_seconds)`;
}

/**
 * pass1: a program's walk to `goal`, sneaked wherever the body stands in an ancient city's zone (see the header). `plain`
 * is the walk as ever (with the zones' refusals in it), given the context to walk under.
 */
export async function passCities(ctx: ActionContext, goal: P, range: number, timeoutMs: number | undefined, plain: (c: ActionContext) => Promise<GoToResult>): Promise<PassResult> {
  const { bot } = ctx;
  // The knob off, or a task of the deep dark's mode (its zone bars nothing, its model sneaks by its own call): as ever.
  if (!cityPassKnobs.quiet || !cityZoneOn(bot)) return plain(ctx);
  const t0 = Date.now();
  const left = (): number | undefined => (typeof timeoutMs === "number" && timeoutMs > 0 ? Math.max(1000, timeoutMs - (Date.now() - t0)) : undefined);
  let blocks = 0;
  let seconds = 0;
  let loud = 0;
  let again = 0;
  let city: BastionZone | null = null;
  const withSneaked = (r: GoToResult): PassResult => (city && blocks >= 1 ? { ...r, sneaked: { blocks: Math.round(blocks), seconds: Math.round(seconds), city: { x: city.x, z: city.z, radius: city.radius } } } : r);
  // pass2: the walk's own time used up while it sneaks is no way lost. Before, the leg's rest of the time stood in the
  // words ("did not finish within 1 s") with the advice for a walk that found no way (round the city, over it), after
  // 195 blocks sneaked in 203 s of the 200 the program had asked for.
  const timeUp = (zone: BastionZone): ActionError => {
    const p = bot.entity.position;
    return new ActionError("timeout", timeUpText(goal, timeoutMs ?? 0, zone, { blocks, seconds }, p), { position: { x: p.x, y: p.y, z: p.z }, city: { x: zone.x, z: zone.z, radius: zone.radius }, sneaked: Math.round(blocks), left: Math.round(Math.hypot(goal.x - p.x, goal.z - p.z)) });
  };
  const timeGone = (): boolean => typeof timeoutMs === "number" && timeoutMs > 0 && Date.now() - t0 >= timeoutMs;
  for (let leg = 0; leg < PASS_LEGS; leg++) {
    const zone = passZone(bot);
    if (zone && city && timeGone()) throw timeUp(zone);
    if (!zone) {
      // Plain, until the body comes to stand in a city's zone.
      standUp(bot);
      const r = await whileSafe(ctx, plain, (b) => (passZone(b) ? "in an ancient city's zone" : null));
      if (r.stopped === undefined) return withSneaked(r.value as GoToResult);
      continue;
    }
    city = zone;
    headTo(bot, goal);
    const from = bot.entity.position.clone();
    said(bot, `sneaking from ${at(bot)} in the zone about (${zone.x}, ${zone.z})`);
    const began = Date.now();
    let reached: GoToResult | null = null;
    // Where the body was STALL_MS ago: a sneaking walk that plans again and again at one place is no way on.
    let mark = { at: began, x: from.x, y: from.y, z: from.z };
    const took: { stepsUp: number; way?: () => unknown; idle?: () => boolean } = { stepsUp: 0 };
    let idleSince = 0;
    // What the walk was at where the stall watch found it (read while it still walks).
    let stalledAt: unknown = null;
    try {
      // Sneaking, toward the goal, until the body is out of the zone (by OUT_BY) or there.
      const r = await whileSafe(
        ctx,
        (c) => sneakTo(c, typeof goal.y === "number" ? { x: goal.x, y: goal.y, z: goal.z } : { x: goal.x, z: goal.z }, { range, timeoutMs: left() }, { digs: true, took }),
        (b) => {
          if (!passZone(b, OUT_BY)) return "out of the ancient city's zone";
          const p = b.entity.position;
          if (Math.hypot(p.x - mark.x, p.y - mark.y, p.z - mark.z) >= STALL_MOVE) mark = { at: Date.now(), x: p.x, y: p.y, z: p.z };
          if (!took.idle?.()) idleSince = 0;
          else if (idleSince === 0) idleSince = Date.now();
          if (Date.now() - mark.at <= STALL_MS && !(idleSince > 0 && Date.now() - idleSince > PLAN_END_MS)) return null;
          stalledAt = took.way?.() ?? null;
          return STALLED;
        }
      );
      if (r.stopped === STALLED) throw new ActionError("unreachable", `no sneaking way on toward (${goal.x}, ${goal.z}) from (${Math.floor(bot.entity.position.x)}, ${Math.floor(bot.entity.position.y)}, ${Math.floor(bot.entity.position.z)}): ${idleSince > 0 && Date.now() - idleSince > PLAN_END_MS ? Math.round(PLAN_END_MS / 1000) : Math.round(STALL_MS / 1000)} s at one place`);
      if (r.stopped === undefined && r.value) reached = { position: r.value.position, distance: r.value.distance };
      said(bot, `sneaked to ${at(bot)}: ${Math.round(bot.entity.position.distanceTo(from))} blocks off its start in ${Math.round((Date.now() - began) / 1000)} s, ${took.stepsUp} steps up of its own${r.stopped ? ` (${r.stopped})` : ""}`);
    } catch (error) {
      if (ctx.signal.aborted || !(error instanceof ActionError)) throw error;
      blocks += bot.entity.position.distanceTo(from);
      seconds += (Date.now() - began) / 1000;
      // pass2: the time the program gave the walk is over (the leg's own limit, or the walk's): said as that.
      const timedIn = passZone(bot) ?? city;
      if (error.code === "timeout" && typeof timeoutMs === "number" && timeoutMs > 0 && timedIn) throw timeUp(timedIn);
      // No sneaking way on. With no sculk sensor near, a stretch as ever (heard by nothing), until one comes near.
      const near0 = sensorNear(bot);
      const why = { stepsUp: took.stepsUp, ...(stalledAt ? { way: stalledAt } : {}), ...((error.data as { diagnostics?: unknown; plan?: unknown; way?: unknown } | undefined) ?? {}) };
      said(bot, `no sneaking way on at ${at(bot)} (${error.message.slice(0, 120)}${why.diagnostics ? ` ${JSON.stringify(why.diagnostics).slice(0, 400)}` : ""}${why.plan ? ` plan ${String(why.plan)}` : ""}${why.way ? ` way ${JSON.stringify(why.way).slice(0, 900)}` : ""}${typeof (why as { stepsUp?: unknown }).stepsUp === "number" ? ` steps up of its own ${(why as { stepsUp: number }).stepsUp}` : ""}); ${near0 ? `${near0}: the walk ends` : loud < LOUD_LEGS ? "nothing that hears near: a stretch as ever" : "its stretches as ever are used up"}`);
      // A leg that got somewhere and stood (a plan that was a part of the way): a new leg plans on from here.
      const got = bot.entity.position.distanceTo(from);
      if (cityPassKnobs.again && legAgain(got, again)) {
        again += 1;
        said(bot, `a new sneaking leg from ${at(bot)}: the last got ${Math.round(got)} blocks and stood`);
        continue;
      }
      if (loud < LOUD_LEGS && !near0) {
        loud += 1;
        const start = bot.entity.position.clone();
        let near: { at: number; is: string | null } = { at: 0, is: null };
        standUp(bot);
        const r = await whileSafe(ctx, plain, (b) => {
          if (!passZone(b)) return null;
          if (b.entity.position.distanceTo(start) >= LOUD_LEG) return "a stretch walked";
          if (Date.now() - near.at > 400) near = { at: Date.now(), is: sensorNear(b) };
          return near.is;
        });
        said(bot, `the stretch as ever ended at ${at(bot)}, ${Math.round(bot.entity.position.distanceTo(start))} blocks: ${r.stopped ?? "there"}`);
        if (r.stopped === undefined) return withSneaked(r.value as GoToResult);
        if (bot.entity.position.distanceTo(start) >= 2) continue;
      }
      const p = bot.entity.position;
      // The zone as it is now: it grew with what the walk saw.
      const zone = passZone(bot) ?? city;
      const out = Math.max(0, Math.round(zone.radius - Math.hypot(p.x - zone.x, p.z - zone.z)));
      throw new ActionError(
        error.code,
        `${error.message}. The body stands in the zone of the ancient city about (${zone.x}, ${zone.z}) (${zone.radius} blocks round it below y ${zone.top}; its rim is ${out} blocks from here) and walks there sneaking, digging and building nothing a sculk sensor hears (a stretch as ever only with no sensor within ${LOUD_CLEAR} blocks): ${Math.round(blocks)} blocks sneaked in ${Math.round(seconds)} s. Another way: round the city (a place outside the zone first) or over it (above y ${zone.top})`,
        { ...(error.data ?? {}), city: { x: zone.x, z: zone.z, radius: zone.radius }, sneaked: Math.round(blocks) }
      );
    }
    blocks += bot.entity.position.distanceTo(from);
    seconds += (Date.now() - began) / 1000;
    if (reached) return withSneaked(reached);
  }
  throw new ActionError("unreachable", `the walk to (${goal.x}, ${goal.z}) went in and out of an ancient city's zone ${PASS_LEGS} times and is not there: go round the city`);
}
