// Round 16f: the deep dark's two walks (deepDark.ts decides; docs/phases/16f.md). The owner, 2026-12-01: out of a shrieker's
// reach at the first warning ("Yes, as proposed", 15k's proposal), and away from a warden that does not attack yet,
// walking or sneaking ("Measure + quiet flight").
//  - leaveShriekers: at a warning with the bot in the reach of the shriekers known, to the nearest place out of it the bot
//    can walk to (the flights' reachable cells: no digging, no block placed, drops of 3 at the most), walking: no sprint, no
//    parkour jump, within the 10 s after the warning in which none counts (the game's cooldown); still in it after them,
//    sneaking (a sneaking step is no vibration). At the fourth: SUMMON_CLEAR every way from its shrieker, out of the smell of
//    the warden coming out by it, walking while it comes out (deaf: 4.5 s to its coming and 6.7 s out of the ground), sneaking
//    after that within its hearing (and a sensor's) of the shrieker.
//  - quietAway: from a warden known that does not attack, to the nearest place QUIET_CLEAR from it out of the shriekers'
//    reach (each leg picked again: it moves), sneaking within its hearing (it hears no sneaking step, no landing), walking
//    beyond; no sprint, no parkour, nothing dug, placed or eaten. Ends when it is QUIET_CLEAR off or gone, or when it attacks
//    (roaring, its anger at 80, its blow): then 15i's flight, the reflexes' next tick. No way further: it waits sneaking.
// Both walk the plugin's way with movements of their own (deepDark's `quietMovements`) and press the sneak key on every
// physics tick it is wanted, but at a step down (the vanilla sneak stops at an edge; pressed again in the air, the landing is
// a sneaking one).
import { goals, type Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { sleep, type ActionContext } from "./context";
import { POSE, QUIET_CLEAR, SHRIEKER_REACH, SUMMON_CLEAR, wardenKnown, SNEAK_WITHIN, SUMMON_SPREAD, WARN_COOLDOWN_TICKS, answerWarning, boxAway, inBall, leaveGoal, quietGoal, quietPace, readWarden, summonedBy, wardenAttacking, warnedZones, warningState } from "./deepDark";
import { runGoal } from "./nav";
import { reachableCells } from "./reflexes";
import { whileSafe } from "./tidy";

/** The walks' cells: as far as the flights look, and their count. */
const CELLS = 2500;
const CELL_RADIUS = 40;
/** A place out of the reach by this much more (no stop on its rim). */
const OUT_BY = 1.5;
/** At the fourth warning: the warden deaf this long from the shriek (its reply 4.5 s, out of the ground 6.7 s). */
const SUMMON_DEAF_MS = 11000;
/** A leg's time at the most (the goal picked again after it). */
const LEG_MS = 8000;
/** The leave's time: out of 16 sneaking at the worst takes 13 s. */
export const LEAVE_MS = 25000;
/** The quiet way's time. */
export const QUIET_MS = 60000;

type Cell = { x: number; y: number; z: number; steps: number };

/** The walks' movements: the bot's own, no sprint, no parkour, no digging, no block placed, no towers. */
export function quietMovements(usual: Movements): Movements {
  const m = Object.assign(Object.create(Object.getPrototypeOf(usual)) as Movements, usual);
  m.canDig = false;
  m.allow1by1towers = false;
  m.allowSprinting = false;
  m.allowParkour = false;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  return m;
}

function cellsFrom(ctx: ActionContext): Cell[] {
  const { bot } = ctx;
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => {
    const id = bot.world.getBlockStateId(new Vec3(x, y, z));
    return id === undefined || id === null ? null : ((bot.registry.blocksByStateId[id] as { name: string; boundingBox: string } | undefined) ?? null);
  };
  const feet = bot.entity.position.floored();
  return reachableCells(lookup, { x: feet.x, y: feet.y, z: feet.z }, CELLS, CELL_RADIUS, { dry: true });
}

/**
 * Walks to `cell` with the quiet movements, the sneak key held while `sneak()` says so (but at a step down, on the ground),
 * stopped when `stop()` gives a reason. The reason, or null when it got there or its time ran out.
 */
async function quietLeg(ctx: ActionContext, cell: { x: number; y: number; z: number }, sneak: () => boolean, stop: () => string | null, ms = LEG_MS): Promise<string | null> {
  const { bot } = ctx;
  const usual = bot.pathfinder.movements;
  let path: Array<{ x: number; y: number; z: number }> = [];
  const onPath = (r: { path?: Array<{ x: number; y: number; z: number }> }): void => {
    if (Array.isArray(r.path)) path = r.path;
  };
  const onTick = (): void => {
    const want = sneak();
    const p = bot.entity.position;
    const next = path[0];
    // The vanilla sneak keeps the feet on an edge: let go for a step down, pressed again in the air.
    const down = !!next && bot.entity.onGround && next.y < Math.floor(p.y) - 0.5 && Math.hypot(next.x + 0.5 - p.x, next.z + 0.5 - p.z) < 1.4;
    const on = want && !down;
    if (bot.getControlState("sneak") !== on) bot.setControlState("sneak", on);
    if (bot.getControlState("sprint")) bot.setControlState("sprint", false);
  };
  bot.pathfinder.setMovements(quietMovements(usual));
  bot.on("path_update" as never, onPath as never);
  bot.on("physicsTick", onTick);
  try {
    const r = await whileSafe(ctx, (c) => runGoal(c, new goals.GoalBlock(cell.x, cell.y, cell.z), ms, "a quiet way"), () => stop());
    return r.stopped ?? null;
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    return null;
  } finally {
    bot.removeListener("path_update" as never, onPath as never);
    bot.removeListener("physicsTick", onTick);
    bot.pathfinder.setMovements(usual);
    bot.setControlState("sneak", false);
  }
}

/**
 * 16f: out of the reach of the shriekers known after a warning (deepDark.ts warnedZones): the nearest place out of it by the
 * way, walking within the 10 s after the warning, sneaking after them. What it did, for the model.
 */
export async function leaveShriekers(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  answerWarning(bot);
  const start = bot.entity.position.clone();
  const t0 = Date.now();
  const state = warningState(bot);
  const zonesNow = () => warnedZones(bot);
  const inReach = (p: { x: number; y: number; z: number }, by = 0): boolean => zonesNow().some((z) => inBall({ ...z, radius: z.radius + by }, p));
  const cooldownEnds = t0 + WARN_COOLDOWN_TICKS * 50 - 500;
  // 16f: at the fourth, out of the smell of the warden coming out by its shrieker.
  const summon = summonedBy(bot);
  const deafUntil = t0 + SUMMON_DEAF_MS;
  const away = (p: { x: number; y: number; z: number }): boolean => !inReach(p) && (!summon || boxAway(p, summon) >= SUMMON_CLEAR);
  let sneaked = false;
  let legs = 0;
  const ruled = new Set<string>();
  while (Date.now() - t0 < LEAVE_MS && !away(bot.entity.position)) {
    const cells = cellsFrom(ctx).filter((c) => !ruled.has(`${c.x},${c.y},${c.z}`));
    const out = (c: { x: number; y: number; z: number }): boolean => !inReach({ x: c.x + 0.5, y: c.y, z: c.z + 0.5 }, OUT_BY);
    const goal = summon ? quietGoal(cells, summon, bot.entity.position, out, SUMMON_CLEAR + OUT_BY) : leaveGoal(cells, out);
    if (!goal) break;
    const from = bot.entity.position.clone();
    const sneak = (): boolean => {
      const p = bot.entity.position;
      const on = summon ? Date.now() >= deafUntil && Math.hypot(p.x - summon.x, p.y - summon.y, p.z - summon.z) <= SNEAK_WITHIN + SUMMON_SPREAD : Date.now() >= cooldownEnds && inReach(p);
      if (on) sneaked = true;
      return on;
    };
    // A warden known near (after the fourth: once it is out and seen) is the warden's answers' (the quiet way, 15i's flight).
    const stopped = await quietLeg(ctx, goal, sneak, () => (wardenKnown(bot) ? "a warden near" : null), Math.max(1000, Math.min(LEG_MS * 2, LEAVE_MS - (Date.now() - t0))));
    legs += 1;
    if (stopped) {
      const w = wardenKnown(bot);
      return `stopped: a warden ${w ? `${w.distance} blocks away` : "near"} (its answers first); ${Math.round(bot.entity.position.distanceTo(start))} blocks walked in ${((Date.now() - t0) / 1000).toFixed(1)} s`;
    }
    if (bot.entity.position.distanceTo(from) < 1) ruled.add(`${goal.x},${goal.y},${goal.z}`);
    if (ruled.size >= 4) break;
  }
  const out = away(bot.entity.position);
  const moved = Math.round(bot.entity.position.distanceTo(start));
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const n = zonesNow().length;
  const how = `walking (no sprint, nothing dug or placed${sneaked ? (summon ? ", sneaking near it once the warden was out" : ", sneaking after the warning's 10 s") : ""})`;
  if (out && summon) return `the fourth warning: a warden comes out of the ground by the shrieker; out of its smell (${SUMMON_CLEAR} every way from the shrieker) and the reach of ${n} sculk shrieker${n === 1 ? "" : "s"} known: ${moved} blocks in ${secs} s ${how}; about ${state.minutes} min until the warnings die down`;
  if (out) return `out of the reach of ${n} sculk shrieker${n === 1 ? "" : "s"} known (${SHRIEKER_REACH} blocks round each): ${moved} blocks in ${secs} s ${how}; warning ${state.level} of 4, about ${state.minutes} min until they die down`;
  return `still in the reach of the sculk shriekers known after ${secs} s (${moved} blocks ${how}, ${legs} leg${legs === 1 ? "" : "s"}): no way out of it found; warning ${state.level} of 4: no fight, cooking or meal here, and quiet`;
}

/**
 * 16f: away from the warden `id` while it does not attack: legs to the nearest place QUIET_CLEAR from it (out of the shriekers'
 * reach), sneaking within its hearing, walking beyond. Ends when it is that far or gone, or when it attacks (said: the
 * reflexes' 15i flight next). What it did, for the model.
 */
export async function quietAway(ctx: ActionContext, id: number): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  const start = bot.entity.position.clone();
  const secs = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const warden = () => bot.entities[id];
  const dist = (): number => {
    const w = warden();
    return w?.position ? w.position.distanceTo(bot.entity.position) : Infinity;
  };
  // Its smell is a box (its sensor's): clear of it every way.
  const smell = (): number => {
    const w = warden();
    return w?.position ? boxAway(w.position, bot.entity.position) : Infinity;
  };
  const attacks = (): string | null => {
    const w = warden();
    if (!w) return null;
    const read = readWarden(bot, w);
    if (!wardenAttacking(read)) return null;
    return read.pose === POSE.ROARING ? "it roars" : (read.hitMs ?? Infinity) < Infinity ? "its blow" : `its anger ${read.anger}`;
  };
  let sneakMs = 0;
  let walkMs = 0;
  let last = Date.now();
  let lowest = Infinity;
  const count = (): void => {
    const now = Date.now();
    if (bot.getControlState("sneak")) sneakMs += now - last;
    else walkMs += now - last;
    last = now;
    lowest = Math.min(lowest, dist());
  };
  const said = (end: string): string => {
    const moved = Math.round(bot.entity.position.distanceTo(start));
    return `${end}: ${moved} blocks in ${secs()} s, quietly (${(sneakMs / 1000).toFixed(1)} s sneaking within its hearing, ${(walkMs / 1000).toFixed(1)} s walking; no sprint, nothing dug, placed or eaten), the warden ${Number.isFinite(lowest) ? `${lowest.toFixed(1)} at the nearest, ` : ""}${Number.isFinite(dist()) ? `${dist().toFixed(1)} off now` : "out of sight"}`;
  };
  const ruled = new Set<string>();
  try {
    return await quietLegs();
  } finally {
    bot.setControlState("sneak", false);
  }
  async function quietLegs(): Promise<string> {
  while (Date.now() - t0 < QUIET_MS) {
    const why = attacks();
    if (why) return said(`the warden attacks (${why}): away from it at speed next`);
    const w = warden();
    if (!w?.position || smell() >= QUIET_CLEAR) return said(w?.position ? `${QUIET_CLEAR} or more every way from the warden, out of its smell` : "the warden gone");
    const at = { x: w.position.x, y: w.position.y, z: w.position.z };
    const here = { x: bot.entity.position.x, y: bot.entity.position.y, z: bot.entity.position.z };
    const zones = warnedZones(bot);
    const cells = cellsFrom(ctx).filter((c) => !ruled.has(`${c.x},${c.y},${c.z}`));
    const goal = quietGoal(cells, at, here, (c) => !zones.some((z) => inBall(z, { x: c.x + 0.5, y: c.y, z: c.z + 0.5 })));
    if (!goal) {
      // No way further from it: still, sneaking (no step to hear), until it attacks, goes or a way opens.
      bot.setControlState("sneak", true);
      try {
        await sleep(ctx, 500);
      } finally {
        count();
      }
      continue;
    }
    const from = bot.entity.position.clone();
    const tick = setInterval(count, 100);
    try {
      const stopped = await quietLeg(
        ctx,
        goal,
        () => {
          const ww = warden();
          return ww ? quietPace(dist(), readWarden(bot, ww)) === "sneak" : false;
        },
        () => attacks() ?? (smell() >= QUIET_CLEAR ? "clear" : null),
        LEG_MS
      );
      if (stopped && stopped !== "clear") continue;
    } finally {
      clearInterval(tick);
      count();
      bot.setControlState("sneak", false);
    }
    if (bot.entity.position.distanceTo(from) < 1) ruled.add(`${goal.x},${goal.y},${goal.z}`);
  }
  return said("its time up");
  }
}
