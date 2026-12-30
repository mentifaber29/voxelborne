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
// Round mode5 (docs/phases/mode5.md): the step down the key is let go for. mode4's second wave: two bots stood still in
// the quiet way while the warden walked up to them, and died (ac1-warden at the first city of the tests' seed, in the cell
// (-13667, -50, -2538): 0 blocks in 11.9 s; ac5-warden-called at the second, 2 blocks in 23 s). The rule above took the
// way's next point for a cell's corner and added half a block to it; the plugin's points are the cells' middles. So the
// next point read half a block further east and south than it is, and from a cell's middle a step down to the east, to the
// south and over three of the four diagonals was never "near": the key stayed down, the plugin's own reckoning of the
// step (with the bot's keys, the sneak among them) found no way off the edge and gave no key, and nav.ts's watchdog
// planned the same way again every 2 s. A step down to the west or north was let go for, which is why most quiet ways
// walked. On the first city's cell (quietWayMode5.itest.ts, the knob off and on) the line: 0.1 blocks in 30 s, 11 wedged
// plans, the warden 1.5 off; the fix: 38 blocks in 30 s, no wedged plan, the warden never nearer than 15.4.
// `quietWalkKnobs.stepDown` (MODE5=off: the line). The same round: no diagonal past a corner (quietLegMovements).
import { goals, type Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { sleep, type ActionContext } from "./context";
import { POSE, QUIET_CLEAR, SHRIEKER_REACH, SUMMON_CLEAR, wardenKnown, SNEAK_WITHIN, SUMMON_SPREAD, answerWarning, boxAway, deepDarkKnobs, inBall, lastWarningAt, leaveGoal, leaveSneaksAt, quietGoal, quietPace, readWarden, summonedBy, wardenAttacking, warnedZones, warningState } from "./deepDark";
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

/** mode5: the next point of the way read as the middle it is, when the sneak key is let go for a step down. */
export const quietWalkKnobs = { stepDown: process.env.MODE5 !== "off", corners: process.env.MODE5 !== "off" };
/** mode5: a step down is the way's next move within this many blocks across (a diagonal's 1.41, and the 0.35 a point counts as reached within, each way). */
export const STEP_DOWN_WITHIN = 2;

/**
 * Whether the way's next point `next` (a cell's middle, the plugin's) is a step down from the body at `p` that the sneak
 * key is let go for: lower than the cell stood in, and the next move. With `fixed` false, 16f's reckoning (the point taken
 * for a corner, within 1.4).
 */
export function stepDownNext(next: { x: number; y: number; z: number } | undefined, p: { x: number; y: number; z: number }, fixed = quietWalkKnobs.stepDown): boolean {
  if (!next || !(next.y < Math.floor(p.y) - 0.5)) return false;
  return fixed ? Math.hypot(next.x - p.x, next.z - p.z) < STEP_DOWN_WITHIN : Math.hypot(next.x + 0.5 - p.x, next.z + 0.5 - p.z) < 1.4;
}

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

/** What the plugin says of a cell: `safe` a body can be in it, `physical` it can be stood on. */
export interface CellSaid {
  safe: boolean;
  physical: boolean;
}

/**
 * Whether a sneaking body can take the diagonal step `dir` from where it stands: both cells beside the step are free at
 * the feet and the head and have a floor at the feet's level, so no wall turns the body aside and no edge holds it.
 * `at` is the plugin's word on the cell (dx, dy, dz) from the feet. Pure. (mode2's rule for mc.sneakTo, sneakWalk.ts.)
 */
export function diagonalOpen(at: (dx: number, dy: number, dz: number) => CellSaid, dir: { x: number; z: number }): boolean {
  const beside = (dx: number, dz: number): boolean => at(dx, 0, dz).safe && at(dx, 1, dz).safe && at(dx, -1, dz).physical;
  return beside(dir.x, 0) && beside(0, dir.z);
}

/**
 * mode5: the movements of a quiet leg: quietMovements with no diagonal step past a corner (diagonalOpen), as mc.sneakTo
 * has had since mode2. The plugin plans a diagonal with one of the two cells beside it free; a sneaking body between a
 * wall on one side and a hole on the other is held by the hole's edge, the plugin presses no key, and the walk plans the
 * same way again every 2 s. The round's own run at the fourth city: after a try of the sand trap that failed, the
 * skill's retreat stood so for 48 s, 25 blocks from where the warden had come out (20 "wedged_replan ... to the middle"
 * from one place), the warden walked up and attacked at 1.6 blocks, and the bot was dead 31 s later. The place measured
 * (quietWayMode5.itest.ts): the line stood on that cell for 30 s. Knob quietWalkKnobs.corners.
 */
export function quietLegMovements(usual: Movements): Movements {
  const m = quietMovements(usual);
  if (!quietWalkKnobs.corners) return m;
  type Planner = {
    getMoveDiagonal(node: unknown, dir: { x: number; z: number }, neighbors: unknown[]): void;
    getBlock(node: unknown, dx: number, dy: number, dz: number): CellSaid;
  };
  // The copy's own: the usual movements keep theirs (nav.ts's wrapper round the plugin's).
  const diagonal = (m as unknown as Planner).getMoveDiagonal;
  (m as unknown as Planner).getMoveDiagonal = function (this: Planner, node, dir, neighbors): void {
    if (!diagonalOpen((dx, dy, dz) => this.getBlock(node, dx, dy, dz), dir)) return;
    diagonal.call(this, node, dir, neighbors);
  };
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
    const down = bot.entity.onGround && stepDownNext(next, p);
    const on = want && !down;
    if (bot.getControlState("sneak") !== on) bot.setControlState("sneak", on);
    if (bot.getControlState("sprint")) bot.setControlState("sprint", false);
  };
  bot.pathfinder.setMovements(quietLegMovements(usual));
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
  // pass2: the 10 s in which no warning counts run from the warning, not from this leave's start: a leave begun after
  // them (a chore or a fight that would have held the bot in the reach) sneaks from its first step.
  const cooldownEnds = leaveSneaksAt(t0, lastWarningAt(bot), deepDarkKnobs.leaveFromWarning);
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
