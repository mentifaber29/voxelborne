// Out of the reach of the dragon on the exit portal (4k). Landing, sitting and taking off, its head,
// neck and body hurt what they touch (3.6 through iron, twice a second) and its wings throw it; that
// reach ends 2 below the dragon and 12.5 out from it (dragon.ts). In 4k's first g2 round five of six
// deaths were that, "slain by Ender Dragon" with the feet at 66 to 70 within 7 of the portal's
// middle: on the model's own pillars beside the portal as the dragon landed (twice), and after the
// breath reflex's walk and the flee reflex had taken the bot under the sitting dragon (three times;
// the reflexes did not know it sat, see dragonPerched).
// 22d (docs/phases/22d.md, dragon.ts sittingReachKnobs): sitting, it hurts only with its head and neck; its reach across is
// theirs (inReachAcross), not the 12.5 of its wings' push, which stays for its landing and take-off.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import type { Vec3 } from "vec3";
import { normalizeDimension } from "../core/worldState";
import { breathClouds, inCloud, LANDING_CLEAR_SECONDS } from "./breath";
import { waitFor, type ActionContext } from "./context";
import { CELL_SLACK, ON_THE_PORTAL_PHASES, PERCH_Y, PLACE_SLACK, SITTING_PHASES, dragonPhase, highestSafeFeet, highestSafeFeetLanding, inSittingReachAcross, isDragon, perchY, sittingReachAround, sittingReachKnobs } from "./dragon";
import { canDrop, findDrops, takeDrop } from "./drops";
import { roundPos, runGoal } from "./nav";
import { isDead } from "./threats";
import { homeKnobs } from "./endExit";
import { holeAt, portalFightKnobs } from "./dragonFight";

// 21g: the island's perch (perchY, pillarTop, islandKnobs, islandY) lives in dragon.ts, which this file and the others read.
export { PERCH_Y, islandKnobs, islandY, perchY, pillarTop } from "./dragon";

/** Sideways, how far its reach goes from where it is (the wings: 4.5 out and 6 each way from there). */
export const REACH_AROUND = 12.5;

export interface DragonReach {
  dragon: Entity;
  phase: number;
  /** Where its reach is measured from, across. */
  x: number;
  z: number;
  /** The highest the feet may be within it. */
  safeFeet: number;
  /** 22d: sitting (its reach across by dragon.ts inSittingReachAcross), else landing or taking off (12.5 from the portal's middle). */
  sitting?: boolean;
}

/**
 * 22d (dragon.ts sittingReachKnobs): a bot with its middle at (x, z) is in the reach across: sitting, as dragon.ts
 * inSittingReachAcross reckons it (`slack`: CELL_SLACK for a cell's middle, PLACE_SLACK for the bot's own place); landing and
 * taking off, within REACH_AROUND of the portal's middle.
 */
export function inReachAcross(reach: Pick<DragonReach, "dragon" | "x" | "z" | "sitting">, x: number, z: number, slack = CELL_SLACK): boolean {
  if (reach.sitting) return inSittingReachAcross(reach.dragon, x, z, slack);
  return Math.hypot(x - reach.x, z - reach.z) <= REACH_AROUND;
}

/**
 * The dragon's reach the bot is in now, if any: the dragon landing on, sitting on or taking off from
 * the exit portal, the bot within 12.5 of it across and with its feet above the highest its head and
 * neck do not reach. While it lands or takes off its reach is reckoned from the portal's middle and
 * the height it sits at.
 */
export function dragonReachAround(bot: Bot): DragonReach | null {
  // Standing only: a jump or a fall goes through heights it does not stay at.
  if (normalizeDimension(bot.game?.dimension) !== "the_end" || !bot.entity?.onGround) return null;
  const p = bot.entity.position;
  for (const entity of Object.values(bot.entities)) {
    if (!isDragon(entity) || !entity.position) continue;
    // 21g, 21f's open point (docs/phases/21f.md, endExit.ts homeKnobs.inPortal, as chargeThreat): a dead dragon has no reach.
    // Killed while it sits it keeps its sitting phase through its 10 s death, over the exit portal the way home goes into.
    if (homeKnobs.inPortal && isDead(bot, entity)) continue;
    const phase = dragonPhase(bot, entity);
    if (phase === null || !ON_THE_PORTAL_PHASES.has(phase)) continue;
    const sitting = SITTING_PHASES.has(phase);
    const x = sitting ? entity.position.x : 0;
    const z = sitting ? entity.position.z : 0;
    // Landing and taking off its head and neck reach a block lower than while it sits (4n, measured). 21g: from this island's perch.
    const safeFeet = sitting ? highestSafeFeet(entity.position.y) : highestSafeFeetLanding(perchY(bot));
    // 22d (dragon.ts sittingReachKnobs): sitting, across as its head and neck reach (the line: 12.5 as the wings' push).
    const reach = { dragon: entity, phase, x, z, safeFeet, sitting };
    if (Math.floor(p.y + 0.05) > safeFeet && inReachAcross(reach, p.x, p.z, PLACE_SLACK)) return reach;
  }
  return null;
}

/**
 * True when feet at `feet` are out of the reach of the dragon landing on or taking off from the exit
 * portal, as dragonReachAround reckons it (from the portal's middle and the perch): more than 12.5
 * out across, or no higher than 64 (the perch at 68.9). 11b: the portal fight's waiting stand keeps out of it.
 * 21g: `perch` is the island's (perchY): on z21a's at 65.9 no higher than 61.
 */
export function outOfLandingReach(feet: { x: number; y: number; z: number }, perch: number = PERCH_Y): boolean {
  return Math.hypot(feet.x, feet.z) > REACH_AROUND || Math.floor(feet.y + 0.05) <= highestSafeFeetLanding(perch);
}

/** A step into the reach costs this much: never taken while the dragon is on the portal (as underHeadMovements' shut cells). */
const IN_REACH_STEP_COST = 1000;
const reachCache = new WeakMap<Bot, { at: number; reach: Pick<DragonReach, "dragon" | "x" | "z" | "safeFeet" | "sitting"> | null }>();

/**
 * For every walk (nav.ts's steps): while the dragon lands on, sits on or takes off from the exit
 * portal, the cells within its reach across and above the highest its head and neck do not reach
 * are shut (4n, part A: the 4l review's `g3` death was at feet 69 beside the portal, where a goTo
 * of the model's had taken the bot as the dragon came in to land; the fountain's top and the rim
 * are in it). The pathfinder passes a move's feet and head cells: shut from the head cell above the
 * highest head. The dragon's state is read at most every 250 ms.
 * 22d (dragon.ts sittingReachKnobs): sitting, across as its head and neck reach (inReachAcross): its heading is read live.
 */
export function dragonReachStepCost(bot: Bot, p: { x: number; y: number; z: number }): number {
  if (normalizeDimension(bot.game?.dimension) !== "the_end") return 0;
  const now = Date.now();
  let cached = reachCache.get(bot);
  if (!cached || now - cached.at > 250) {
    let reach: Pick<DragonReach, "dragon" | "x" | "z" | "safeFeet" | "sitting"> | null = null;
    for (const entity of Object.values(bot.entities)) {
      if (!isDragon(entity) || !entity.position) continue;
      // 21g, 21f's open point: a dead dragon shuts no cell (as dragonReachAround).
      if (homeKnobs.inPortal && isDead(bot, entity)) continue;
      const phase = dragonPhase(bot, entity);
      if (phase === null || !ON_THE_PORTAL_PHASES.has(phase)) continue;
      const sitting = SITTING_PHASES.has(phase);
      reach = { dragon: entity, x: sitting ? entity.position.x : 0, z: sitting ? entity.position.z : 0, safeFeet: sitting ? highestSafeFeet(entity.position.y) : highestSafeFeetLanding(perchY(bot)), sitting };
    }
    cached = { at: now, reach };
    reachCache.set(bot, cached);
  }
  const r = cached.reach;
  if (!r) return 0;
  const inReach = (x: number, y: number, z: number, slack: number): boolean => y > r.safeFeet && inReachAcross(r, x, z, slack);
  // Already in it: every way out is open (the reflex's walk down or away, leaveDragonReach). 22d: the bot's own place as the reflex reads it.
  const b = bot.entity?.position;
  if (b && inReach(b.x, Math.floor(b.y + 0.05), b.z, PLACE_SLACK)) return 0;
  return inReach(p.x + 0.5, p.y - 1, p.z + 0.5, CELL_SLACK) ? IN_REACH_STEP_COST : 0;
}

export class GoalOutOfDragonReach extends goals.Goal {
  constructor(
    private readonly reach: DragonReach,
    private readonly feet: number,
    private readonly bot?: Bot
  ) {
    super();
  }
  private across(node: { x: number; z: number }): number {
    return Math.hypot(node.x + 0.5 - this.reach.x, node.z + 0.5 - this.reach.z);
  }
  /** 22d: how far across its reach goes (sitting: dragon.ts sittingReachAround, at most). */
  private around(): number {
    return this.reach.sitting ? sittingReachAround() : REACH_AROUND;
  }
  heuristic(node: { x: number; y: number; z: number }): number {
    return Math.min(Math.max(0, node.y - this.feet), Math.max(0, this.around() + 1 - this.across(node)));
  }
  isEnd(node: { x: number; y: number; z: number }): boolean {
    // 21g (dragonFight.ts portalFightKnobs.noHole): down, but not into a hole a cloud can fill (holeAt). With the island's
    // heights on z21a's flat island only its pits and holes dug 2 down lie below the landing reach.
    // 22d: sitting with dragon.ts's headTip, out across as its head and neck reach (inReachAcross, the cell's middle);
    // else the middle half a block beyond the reach's radius (sitting: sittingReachAround).
    if (this.reach.sitting && sittingReachKnobs.headTip ? !inReachAcross(this.reach, node.x + 0.5, node.z + 0.5, CELL_SLACK) : this.across(node) > this.around() + 0.5) return true;
    return node.y <= this.feet && !(this.bot && portalFightKnobs.noHole && holeAt(this.bot, node.x, node.z, node.y));
  }
}

/**
 * Out of its reach: with a full water bucket a drop off the perch the fall reflex catches, landing
 * out of reach and out of the breath; otherwise down (dug under the feet) or away, by the pathfinder.
 */
export async function leaveDragonReach(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  await waitFor(ctx, () => bot.entity.onGround, 1500, 25);
  const reach = dragonReachAround(bot);
  if (!reach) return "out of its reach already";
  const here = (): string => {
    const p = roundPos(bot.entity.position);
    return `(${p.x}, ${p.y}, ${p.z})`;
  };
  const outNow = (): boolean => !dragonReachAround(bot);
  const feet = Math.floor(reach.safeFeet);
  const tried: string[] = [];
  if (canDrop(bot)) {
    const clouds = breathClouds(bot);
    // 22d: out across as dragonReachAround reckons it (sitting: its head and neck).
    const out = (q: Vec3): boolean => q.y <= reach.safeFeet || !inReachAcross(reach, q.x, q.z, CELL_SLACK);
    const drop = findDrops(
      bot,
      (d) => -Math.hypot(d.prediction.feet.x - reach.x, d.prediction.feet.z - reach.z),
      (d) => out(d.prediction.feet) && clouds.every((c) => !inCloud(c, d.prediction.feet, LANDING_CLEAR_SECONDS))
    )[0];
    if (drop) {
      const account = await takeDrop(ctx, drop);
      if (outNow()) return `out of its reach at ${here()}, a drop of ${Math.round(drop.height)} blocks`;
      tried.push(`a drop: ${account}`);
    } else tried.push("a drop: none caught and out of its reach");
  }
  try {
    await runGoal(ctx, new GoalOutOfDragonReach(reach, feet, bot), 15000, "out of the dragon's reach");
    await waitFor(ctx, () => bot.entity.onGround, 1000, 50);
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    tried.push(`the pathfinder: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (outNow()) return `out of its reach at ${here()}${tried.length > 0 ? ` (${tried.join("; ")})` : ""}, by the pathfinder`;
  return `still in its reach at ${here()} (${tried.join("; ") || "the pathfinder: still in it at its end"})`;
}
