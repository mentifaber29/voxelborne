// Round mode5 (docs/phases/mode5.md): the run from a warden that attacks. Five runs of mode4's second wave died of a
// warden that attacked, each with 16k's flight under way. Read at the second city (ac5, dead 49 s after the roar): the
// flight's legs made 5 blocks a second, but each flight ended "no hostile within 14 blocks any more" as soon as the warden
// was 14 or 15 off, the model's program had the body for 1 to 6 s (a walk, a sneaking walk, a way not found), the warden
// was in its boom's reach again and the next flight began: about 120 blocks in 47 s, 2.5 a second, a boom each 5.1 s from
// 24 s after the roar with the warden 11 across, dead at the sixth.
// What a warden that attacks does, measured in a corridor 170 long on a test server (one warden a probe, its anger set to
// 150 at the bot): it walks at 5.6 blocks a second, as fast as the body sprints (5.6) and faster than it walks (4.3); with
// the jump key held on the sprint the body makes 7.0, and the warden fell behind by 1.45 a second (from 10.5 to 36.8 in
// 18 s) and still followed at 36. It walks while it charges its boom, and booms only with the bot within 15 across (a
// sprinting bot it followed at 15.4 to 16.6 for 11 s: no charge). Its anger stood at 147 to 149 while it heard the bot's
// steps (within 16) and fell by 1 a second from there on. A bot that stopped 22 ahead of it, still and sneaking, was
// boomed 3 s later and struck from 5 s on, a blow each second: it knows where the one it attacks is.
// So from a warden that attacks there is no stopping short of it: the body runs on, in long sprinted legs, until the
// warden no longer attacks (its anger under 80, about 70 s out of its hearing: the quiet way is next), it is out of the
// client's view, the run's time is over, or no way leads on. 16k's own answer stays first: a place out of its boom's reach
// that it cannot follow to, where the ground has one (reflexes.ts fleeToRefuge; the body stays there).
// The run begins while the warden is still out of its boom's reach (RUN_FROM across), so that a warden coming at the bot
// is not waited for at 15. The next program waits for the run's end (body.ts settled, runHoldLeftMs): the 20 s after
// which a reaction is stopped for a program were the first city's quiet way's end.
// A leg's goal: of the dry cells the body reaches by ways that do not close on the warden (16k's byWarden), outside the
// zones a flight keeps out of, the one that gains most on it, a block of the way costing a quarter of a block gained.
// What it does not do: no block dug or set, no way past the warden (16k, the owner's word), no fight, no walls (its boom
// goes through them). With no way on it ends, and the flight is not begun again for WARDEN_AGAIN_MS.
// Not built: the jump key on the sprint. Held by hand it made 7.0 a second; held on the straights of the plugin's walk it
// made the body slower than the sprint alone in three tries in the corridor (3.0, 2.7 and 5.0 a second against 5.6): the
// plugin takes a point of its way only less than 1 over it, a jump is 1.25 high, and it walks back to a point it missed.
// Knob: wardenRunKnobs.run (MODE5=off: 16k's flight alone, the line).
//
// Two things the round's own runs with a model showed (docs/phases/mode5.md, section 4), each behind its knob:
//  - `refuge`: 16k's place is looked for again after every leg. At the first city (ac5) a run of 59 s went 200 blocks
//    through caves with the warden behind it, never looked for such a place again after its start, took a boom after 50 s
//    and three more, and the bot died in lava's fire; in another run there (ac1) the flight that followed a run's end
//    found such a place at once, from where the run had brought the body.
//  - `calmGap`: the run does not end the moment the warden's anger reads under 80. At the fourth city (ac1) a run ended
//    "it no longer attacks" with the anger at 79 and the warden 29 behind; the model waited where it stood, the warden came
//    23 blocks nearer in 26 s while its anger fell to 54 (unseen: the reflexes knew of it at 6 blocks), roared again at
//    3.6, and the bot was dead 25 s later. A warden that no longer attacks goes on to where the one it was angry at is
//    while its anger lasts: about a block for each point of it (0.9 there), a point a second. So the run goes on until the
//    warden is too far to be in smelling range before its anger is gone (calmEnough), or one of the other ends.
import type { Bot } from "mineflayer";
import { goals, type Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { outsideBastions } from "./bastion";
import { type ActionContext } from "./context";
import { QUIET_CLEAR, WARDEN_ANGRY, attacksNow, readWarden } from "./deepDark";
import { runGoal } from "./nav";
import { outsideOutposts } from "./outpost";
import { reachableCells } from "./reflexes";
import { outsideSpawners } from "./spawners";
import { whileSafe } from "./tidy";
import { byWarden, shriekerSilenced, wardenDistanceReader } from "./wardenFlight";

const ON = (process.env.MODE5 ?? "on").trim().toLowerCase() !== "off";
export const wardenRunKnobs = { run: ON, refuge: ON, calmGap: ON };

/** A warden that attacks is run from when it is known this near (across and up), before it is in its boom's reach (15). */
export const RUN_FROM = 24;
/**
 * One run's time: a warden's anger falls from its 150 by 1 a second once the bot is out of its hearing, so it is under
 * the 80 at which it attacks 70 s on. The reaction's limit is a little over it.
 */
export const RUN_MS = 90_000;
export const RUN_LIMIT_MS = RUN_MS + 20_000;
/** The next program waits for a run under way this much longer than its time (body.ts settled). */
export const RUN_HOLD_SLACK_MS = 5000;
/** A leg's time: the goal is picked anew after it, from where the warden is then. */
export const RUN_LEG_MS = 6000;
/** The search for a leg's goal. */
export const RUN_NODES = 4000;
export const RUN_RADIUS = 48;
/** A goal gains at least this much on the warden; a block of the way costs STEP_COST of a block gained. */
export const RUN_MIN_GAIN = 6;
export const STEP_COST = 0.25;
/** A warden that no longer attacks comes this many blocks nearer for each point of its anger left (0.9 in the fourth city's run; its anger falls a point a second). */
export const CALM_PACE = 1;

/**
 * Whether a warden that no longer attacks, `gap` blocks off with `anger` left, is too far to be in smelling range of
 * where the body is before its anger is gone (pure). An anger not read counts as one just under the attack's.
 */
export function calmEnough(anger: number | null, gap: number): boolean {
  return gap >= QUIET_CLEAR + CALM_PACE * Math.max(0, anger ?? WARDEN_ANGRY - 1);
}
interface P3 {
  x: number;
  y: number;
  z: number;
}
export type RunCell = P3 & { steps: number; hot?: boolean; approach?: number };

const across = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * A leg's goal (pure): of `cells` the one that gains most on the warden for its way's length; not by the warden (16k's
 * byWarden: not past it, its way not closing on it), not burning ground, none of `ruled`. None that gains RUN_MIN_GAIN: null.
 */
export function runGoalOf<T extends RunCell>(cells: readonly T[], here: P3, warden: P3, ruled: ReadonlySet<string> = new Set()): T | null {
  const now = across(here, warden);
  let best: T | null = null;
  let bestScore = -Infinity;
  for (const c of cells) {
    if (c.hot || ruled.has(`${c.x},${c.y},${c.z}`)) continue;
    const gain = across({ x: c.x + 0.5, z: c.z + 0.5 }, warden) - now;
    if (gain < RUN_MIN_GAIN) continue;
    if (byWarden(here, c, [warden])) continue;
    const score = gain - c.steps * STEP_COST;
    if (score > bestScore) {
      best = c;
      bestScore = score;
    }
  }
  return best;
}

export type RunEnd = "calm" | "gone" | "time" | "no way" | "refuge";

/** How a run ended, for the model (pure). */
export function runWords(end: RunEnd, r: { blocks: number; seconds: number; legs: number; off: number | null; anger: number | null; attacks?: boolean }): string {
  const ran = `ran ${r.blocks} blocks from the warden in ${r.seconds} s (${r.legs} leg${r.legs === 1 ? "" : "s"})`;
  const where = r.off === null ? "" : `, the warden ${r.off} blocks behind`;
  if (end === "calm") return `${ran}${where}: it no longer attacks (its anger ${r.anger ?? "?"} of the ${WARDEN_ANGRY} at which it does, falling by 1 a second while it hears nothing). It still comes looking for you while its anger lasts: stay away from it and quiet, never toward it; it goes back into the ground after a minute with nobody within 24 blocks of it`;
  if (end === "refuge") return `${ran}, to a place out of its sonic boom's reach that it cannot walk to${where ? ` (${where.slice(2)})` : ""}: stay here, a program here is left alone; it still attacks (its anger ${r.anger ?? "?"})`;
  if (end === "gone") return `${ran}: the warden is out of sight. Keep away from where it was, quietly`;
  // The run went on past the warden's last attack (calmGap) and ended for another reason: said as it is.
  if (r.attacks === false && (end === "time" || end === "no way")) {
    const why = end === "time" ? "the run's time is over" : "no way leads further from it (none that does not pass it, nothing dug)";
    return `${ran}${where}: ${why}. It no longer attacks (its anger ${r.anger ?? "?"} of the ${WARDEN_ANGRY} at which it does, falling by 1 a second while it hears nothing) but still comes looking for you while its anger lasts: stay away from it and quiet, never toward it`;
  }
  if (end === "time") return `${ran}${where}: it still attacks (its anger ${r.anger ?? "?"}). The body runs again when it is within ${RUN_FROM} blocks; go on away from it, never toward it`;
  return `${ran}${where}: no way leads further from it (none that does not pass it, nothing dug). It still attacks (its anger ${r.anger ?? "?"}); a walk that digs or bridges (mc.goTo) may lead on away from it, never toward it`;
}

const refuges = new WeakMap<Bot, P3>();
const expected = new WeakSet<Bot>();
const underWay = new WeakMap<object, number>();

/** How long a run under way may still take (its time), 0 when none: the next program waits that long (body.ts settled). */
export function runHoldLeftMs(bot: object, now = Date.now()): number {
  const until = underWay.get(bot);
  return until === undefined ? 0 : Math.max(0, until - now);
}

/** 16k's refuge reached (a place out of its boom's reach it cannot follow to): the body stays there, no run from it. */
export function noteRefuge(bot: Bot, cell: P3 | null): void {
  if (cell) refuges.set(bot, { x: cell.x, y: cell.y, z: cell.z });
  else refuges.delete(bot);
}

export function atRefuge(bot: Bot): boolean {
  const r = refuges.get(bot);
  const p = bot.entity?.position;
  if (!r || !p) return false;
  if (Math.abs(p.y - r.y) <= 1.5 && across(p, { x: r.x + 0.5, z: r.z + 0.5 }) <= 1.5) return true;
  refuges.delete(bot);
  return false;
}

/** The flight under way is the run's first half: 16k's refuge or nothing (reflexes.ts fleeToRefuge reads it). */
export function expectRun(bot: Bot, on: boolean): void {
  if (on) expected.add(bot);
  else expected.delete(bot);
}

export function runExpected(bot: Bot): boolean {
  return wardenRunKnobs.run && expected.has(bot);
}

/** The run's movements: the flight's (nothing dug, no tower, no block set), sprinting. */
function runMovements(usual: Movements): Movements {
  const m = Object.assign(Object.create(Object.getPrototypeOf(usual)) as Movements, usual);
  m.canDig = false;
  m.allow1by1towers = false;
  m.allowSprinting = true;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  return m;
}

export interface RunResult {
  end: RunEnd;
  text: string;
  blocks: number;
}

/**
 * The run from the warden `id` that attacks (see the header). `toRefuge`: 16k's flight to a place out of its boom's reach
 * that it cannot walk to, true when the body stands at one (asked again after every leg).
 */
export async function wardenRun(ctx: ActionContext, id: number, toRefuge?: () => Promise<boolean>): Promise<RunResult> {
  const { bot } = ctx;
  const t0 = Date.now();
  const start = bot.entity.position.clone();
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null | undefined => {
    const state = bot.world.getBlockStateId(new Vec3(x, y, z));
    return state === undefined || state === null ? null : (bot.registry.blocksByStateId[state] as { name: string; boundingBox: string } | undefined);
  };
  const warden = () => {
    const e = bot.entities[id];
    return e && e.isValid && e.position ? e : null;
  };
  const ruled = new Set<string>();
  let legs = 0;
  let lookedAt = 0;
  let end: RunEnd = "time";
  const usual = bot.pathfinder.movements;
  /** It no longer attacks and (calmGap) cannot be in smelling range before its anger is gone. */
  const calm = (w: NonNullable<ReturnType<typeof warden>>): boolean =>
    !attacksNow(bot, w) && (!wardenRunKnobs.calmGap || calmEnough(readWarden(bot, w).anger ?? null, across(w.position, bot.entity.position)));
  underWay.set(bot, t0 + RUN_MS);
  try {
    while (Date.now() - t0 < RUN_MS) {
      const w = warden();
      if (!w) {
        end = "gone";
        break;
      }
      if (calm(w)) {
        end = "calm";
        break;
      }
      // 16k's place, looked for again from where each leg brought the body.
      if (toRefuge && wardenRunKnobs.refuge && legs > lookedAt && attacksNow(bot, w)) {
        lookedAt = legs;
        if (await toRefuge()) {
          end = "refuge";
          break;
        }
        continue;
      }
      const feet = bot.entity.position.floored();
      const here = { x: bot.entity.position.x, y: bot.entity.position.y, z: bot.entity.position.z };
      const at = { x: w.position.x, y: w.position.y, z: w.position.z };
      const cells = reachableCells(lookup as never, { x: feet.x, y: feet.y, z: feet.z }, RUN_NODES, RUN_RADIUS, { dry: true, sight: wardenDistanceReader([at]) }) as RunCell[];
      const allowed = outsideSpawners(bot, outsideBastions(bot, outsideOutposts(bot, cells), (z) => !shriekerSilenced(z, [at])));
      const goal = runGoalOf(allowed, here, at, ruled);
      (bot as unknown as { emit(event: string, data: unknown): void }).emit("warden_run_plan", { cells: cells.length, allowed: allowed.length, goal, warden: Math.round(across(here, at) * 10) / 10 });
      if (!goal) {
        end = "no way";
        break;
      }
      const from = bot.entity.position.clone();
      bot.pathfinder.setMovements(runMovements(usual));
      try {
        await whileSafe(
          ctx,
          (c) => runGoal(c, new goals.GoalNear(goal.x, goal.y, goal.z, 1), Math.max(500, Math.min(RUN_LEG_MS, RUN_MS - (Date.now() - t0))), "away from the warden at a run"),
          () => {
            const ww = warden();
            return !ww ? "the warden gone" : calm(ww) ? "it no longer attacks" : null;
          }
        );
      } catch (error) {
        if (ctx.signal.aborted) throw error;
      }
      legs += 1;
      if (bot.entity.position.distanceTo(from) < 2) ruled.add(`${goal.x},${goal.y},${goal.z}`);
    }
  } finally {
    underWay.delete(bot);
    bot.pathfinder.setMovements(usual);
  }
  const w = warden();
  const blocks = Math.round(bot.entity.position.distanceTo(start));
  const text = runWords(end, {
    blocks,
    seconds: Math.round((Date.now() - t0) / 100) / 10,
    legs,
    off: w ? Math.round(across(w.position, bot.entity.position)) : null,
    anger: w ? (readWarden(bot, w).anger ?? null) : null,
    attacks: w ? attacksNow(bot, w) : undefined
  });
  return { end, text, blocks };
}
