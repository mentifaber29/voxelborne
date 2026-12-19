// A chase stops at a rim (5k, the coordinator's note). In batch 5's r2 run b an attack on an enderman
// 35 off sprinted along a ledge at y 102 and sprint-jumped off it, 71 blocks into the Nether's lava
// sea: the pathfinder's follow goal plans no drop of more than 2 in a fight, but its sprint and its
// sprint-jumps carry the bot past a rim. A player stops at a rim. While the bot fights, every tick
// after the pathfinder has set its keys: on the ground, moving ahead (forward or sprint), and a step
// within 1.8 along the way it moves with no floor over a deadly drop (cliffEdgeStepCost's rule, the
// cached column: 21 open, or open down to lava or fire) or with lava at the feet or the floor: the
// forward, sprint and jump keys let go for that tick. The bot stands at the rim; the fight's own
// "no progress" ends a chase that cannot go on.
// 7b: in a fight the rim by the health left too (fightEdge.ts's unsafeDrop: a drop whose hurt would leave less
// than 3 hearts), not only at 21: in z1m-s2c a ravine 18 deep at health 14.8 was no rim, and the chase went over
// it. Looked at along the way the bot moves and the way it faces (a look turned to the mob moves the body that
// way), and the jump let go with the one it queued (nav.ts letGoOfTheJump).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { columnDrop, inFight, unsafeDrop } from "./fightEdge";
import { deadlyColumn, letGoOfTheJump, type DeadlyColumn } from "./nav";
import { worldStepCache } from "./stepCostCache";
import { plannedSimpleGap } from "./jumps";

type Lookup = (p: Vec3) => { name: string; boundingBox: string } | null;

/** How far ahead along the way the steps are looked at: a sprint's slide and a sprint-jump's take-off. */
export const RIM_AHEAD = [0.6, 1.2, 1.8];

/** True when a step ahead along (dir.x, dir.z) from the feet at `pos` is a deadly rim or lava. */
export function deadlyAhead(blockAt: Lookup, pos: Vec3Like, dir: { x: number; z: number }, deadly: DeadlyColumn = deadlyColumn): boolean {
  const n = Math.hypot(dir.x, dir.z);
  if (n < 1e-6) return false;
  const ux = dir.x / n;
  const uz = dir.z / n;
  const fy = Math.floor(pos.y + 0.01);
  for (const d of RIM_AHEAD) {
    const x = Math.floor(pos.x + ux * d);
    const z = Math.floor(pos.z + uz * d);
    const feet = blockAt(new Vec3(x, fy, z));
    const floor = blockAt(new Vec3(x, fy - 1, z));
    if (feet?.name === "lava" || floor?.name === "lava") return true;
    // A block in the way at the feet (a wall, a step up): the bot goes no further that way.
    if (feet?.boundingBox === "block") return false;
    // A floor there: no drop at this step.
    if (floor?.boundingBox === "block") continue;
    if (deadly(blockAt as never, x, fy - 1, z)) return true;
  }
  return false;
}

type ColumnDepth = (blockAt: Parameters<DeadlyColumn>[0], x: number, top: number, z: number) => number;
const columns = new WeakMap<Bot, DeadlyColumn>();
const depths = new WeakMap<Bot, ColumnDepth>();

/** 7b: a column the health does not outlive a fall into (fightEdge.ts's unsafeDrop), or deadly by 5k's rule. */
export function tooDeepColumn(depth: ColumnDepth, health: number, deadly: DeadlyColumn = deadlyColumn): DeadlyColumn {
  const limit = unsafeDrop(health);
  return (blockAt, x, top, z) => depth(blockAt, x, top, z) >= limit || deadly(blockAt, x, top, z);
}

/**
 * Whether the bot, on the ground and moving ahead, has a deadly rim or lava within RIM_AHEAD along its way. 7b: in a
 * fight (fightEdge.ts inFight: not the dragon's) a rim the health does not outlive with its margin too, and along
 * the facing as well as the way it moves.
 */
export function rimAhead(bot: Bot): boolean {
  if (!bot.entity?.onGround) return false;
  if (!bot.getControlState("forward") && !bot.getControlState("sprint")) return false;
  let deadly = columns.get(bot);
  if (!deadly) {
    deadly = worldStepCache(bot).column(deadlyColumn);
    columns.set(bot, deadly);
  }
  const fight = inFight(bot);
  let rule = deadly;
  if (fight) {
    let depth = depths.get(bot);
    if (!depth) {
      depth = worldStepCache(bot).column(columnDrop);
      depths.set(bot, depth);
    }
    rule = tooDeepColumn(depth, bot.health, deadly);
  }
  // 10c, the owner's word (a simple jump at any depth): the gap of the simple jump the plugin's path makes next is no rim
  // to hold at (jumps.ts plannedSimpleGap); its take-off is the step guard's (7b: it lands with the keys let go too) and
  // the jump's own (jumps.ts holdJumps: no hostile at the landing, no shot coming over a deadly gap).
  const gap = plannedSimpleGap(bot);
  if (gap.size > 0) {
    const inner = rule;
    rule = (blockAt, x, top, z) => !gap.has(`${x},${z}`) && inner(blockAt, x, top, z);
  }
  const v = bot.entity.velocity;
  const yaw = bot.entity.yaw;
  const facing = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
  const moving = Math.hypot(v.x, v.z) > 0.03;
  const lookup = (p: Vec3) => bot.blockAt(p);
  if (deadlyAhead(lookup, bot.entity.position, moving ? { x: v.x, z: v.z } : facing, rule)) return true;
  return fight && moving && deadlyAhead(lookup, bot.entity.position, facing, rule);
}

/** Lets go of the keys that move the bot ahead this tick when a rim is ahead; true when it did. */
export function holdAtRim(bot: Bot): boolean {
  if (!rimAhead(bot)) return false;
  bot.setControlState("forward", false);
  bot.setControlState("sprint", false);
  letGoOfTheJump(bot);
  (bot as unknown as { emit(event: string): void }).emit("rim_hold");
  return true;
}
