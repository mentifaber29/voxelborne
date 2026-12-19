// Round 12w (docs/phases/12w.md), z11u-s1 (109.4 min, "doomed to fall by Ghast"): a ghast's burst threw the bot off its own
// tower onto the top of its own pillar, one block wide, 18 over the slope it was built from and 43 over the lava sea beside.
// A ghast 30 to 44 off fired every 3 s; ghast_away answered 8 times, each "nowhere out of its sight: no cell aside clear of
// fire, lava and drops: a drop of 20 or more beside the feet: hit back", standing there and cutting the model's next program
// (its goTo down to the fortress at 0.5 s). The eighth fireball came from below and the swing never met it: its burst threw
// the bot off the pillar, 22.3 down. The pillar under the feet was the way off all along: netherrack to the slope, an iron
// pickaxe in the bag. The owner's rules: ghasts are not stood for ("never stand, take cover or block for them"), a fireball
// is hit back only "when there is no other way, e.g. he finds no way out", and where vanilla allows a way the bot takes it.
//
// So where the ghast's answers find no cell aside and nowhere out of its sight, and the stand is one a burst takes (a drop
// the health does not outlive beside the feet), the way down the column under the feet comes before the hit back: the block
// under the feet dug when the one under it holds (a drop of one, pillar.ts stepDownOrWhy), again while the stand stays such
// a one, as a player comes down its own pillar. Nothing else changes: no column (a bridge one block thick, a ledge over the
// air), no pickaxe that digs it fast, lava or water by the cell dug: the hit back as before. The review's suites (ghastSand10h's
// bridge, z9w-s3's end of a bridge over the lava sea, the model's soul sand under it): the first rule dug the bridge's block
// and stood the bot on one layer of soul sand over the lava, and later dug a shore down to the lava sea's level; so the stand
// a block down must hold a burst too (not one weak layer over a deadly drop: blastFloor.ts weakLayer) and have no lava beside
// it (nav.ts lavaBeside: its feet's level, its floor's, right under its floor).
import { Vec3 } from "vec3";
import type { Entity } from "prismarine-entity";
import type { Bot } from "mineflayer";
import { resistanceOf, weakLayer, type Resistance } from "./blastFloor";
import { throwIfAborted, type ActionContext } from "./context";
import { unsafeDrop } from "./fightEdge";
import { nearestOnLine } from "./fireball";
import { deepestDropBeside, lavaBeside, roundPos } from "./nav";
import { standingCell, stepDownOrWhy } from "./pillar";

/** Blocks dug down the column in one answer at most. */
export const COLUMN_DOWN_MAX = 24;
/** A block under the feet dug no slower than this (a pickaxe's netherrack or stone; not obsidian, not by hand). */
export const COLUMN_DIG_MS = 1000;
/**
 * 16v (docs/phases/16v.md; z16a-s1r's place, delta16v.itest.ts stand): a way down the column of one block (the stand a block down
 * at the same rim, no further dig there) only with the time for it before the ball, its burst due this long off or more when the
 * answer comes to it (the block's dig, COLUMN_DIG_MS at most, then 10h's swing as the ball comes into reach); nearer, the hit back
 * at once. The drill at the lava pool's rim: ghast_away began under a ball due in about a second (the cube fight before it), dug
 * one block down (the pool beside stops a second) and the ball met the body in the dig, its push into the pool. A column of
 * COLUMN_OFF_DEPTH or more (12w's pillar: 17 down to its slope) first as 12w had it, whatever the ball's time.
 */
export const COLUMN_IN_TIME_MS = 1500;
export const COLUMN_OFF_DEPTH = 2;
/** 16v: the switch for measuring (on: the fix). */
export const columnKnobs = { inTime: true };

/** 16v: whether the way down the column comes first: `depth` blocks of it (columnDepth), the ball's burst `leftMs` off. Pure. */
export function columnInTime(leftMs: number, depth: number, on = columnKnobs.inTime): boolean {
  return !on || depth >= COLUMN_OFF_DEPTH || leftMs >= COLUMN_IN_TIME_MS;
}

/** 16v: how many blocks the way down the column from the stand at `cell` digs (columnDownWhy at each stand down), at most COLUMN_DOWN_MAX. Pure. */
export function columnDepth(lookup: Lookup, cell: Vec3, health: number, resistance: Resistance): number {
  let depth = 0;
  for (let c = cell; depth < COLUMN_DOWN_MAX && columnDownWhy(lookup, c, health, resistance); c = c.offset(0, -1, 0)) depth += 1;
  return depth;
}

/**
 * After the way down, the ball still on its way whose line passes the body's middle within this (ghastDodge.ts ON_ITS_WAY, 12b's:
 * a burst further along it within its reach) is hit back as before. The final drill's `base` rep on a ledge at y 44: dug 2
 * under a ball from 18 over the ledge and 20 across, its line down through the new stand: struck there, 5.8 to 2.2.
 */
export const COLUMN_CLEAR_OF_LINE = 2;

type BlockInfo = { name: string; boundingBox: string; hardness?: number | null } | null;
type Lookup = (p: Vec3) => BlockInfo;

const LIQUID = new Set(["lava", "water", "bubble_column"]);
const UNBREAKABLE = new Set(["bedrock", "barrier", "end_portal_frame", "reinforced_deepslate", "command_block", "structure_block", "end_portal", "nether_portal", "end_gateway"]);
const SIDES = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];

/**
 * Why the way off the stand whose feet are in `cell` is one block down its column; null when it is not. The stand one a burst
 * takes for the drop beside (deepestDropBeside, the health's unsafeDrop: burstTakesTheStand's drop); the floor a whole block
 * a player digs; the cell under it a whole block (the landing one down); no lava or water beside the floor's cell or the feet's
 * (it runs into the cell the body drops into); the stand a block down no worse: its floor (the landing) not one layer a burst
 * breaks over a drop the health does not outlive (weakLayer, `resistance` the blocks' blast resistance), no lava beside it
 * (lavaBeside). Pure.
 */
export function columnDownWhy(lookup: Lookup, cell: Vec3, health: number, resistance: Resistance): string | null {
  const drop = deepestDropBeside(lookup as never, cell);
  if (drop < unsafeDrop(health)) return null;
  const floor = lookup(cell.offset(0, -1, 0));
  if (!floor || floor.boundingBox !== "block" || UNBREAKABLE.has(floor.name) || LIQUID.has(floor.name)) return null;
  if (floor.hardness !== undefined && (floor.hardness === null || floor.hardness < 0)) return null;
  const landing = lookup(cell.offset(0, -2, 0));
  if (!landing || landing.boundingBox !== "block") return null;
  for (const level of [cell, cell.offset(0, -1, 0)]) {
    for (const side of SIDES) {
      const b = lookup(level.plus(side));
      if (!b || LIQUID.has(b.name)) return null;
    }
  }
  const below = cell.offset(0, -1, 0);
  if (weakLayer(lookup as never, resistance, below.x, below.y - 1, below.z, unsafeDrop(health))) return null;
  if (lavaBeside(lookup as never, below)) return null;
  return `a drop of ${drop > 20 ? "20 or more (or onto lava)" : drop} beside the feet, the ${floor.name} under them over ${landing.name}`;
}

/**
 * 12w: down the column under the feet while the stand is one a burst takes (columnDownWhy), each block dug with the best
 * tool carried (no slower than COLUMN_DIG_MS) and a drop of one, COLUMN_DOWN_MAX at most. Null when not one block went;
 * else its words (how far, where to, why it stopped).
 */
export async function downTheColumn(ctx: ActionContext): Promise<{ blocks: number; words: string } | null> {
  const { bot } = ctx;
  const from = bot.entity.position.clone();
  const lookup: Lookup = (p) => bot.blockAt(p);
  const resistance = resistanceOf(bot);
  let blocks = 0;
  let stop = "";
  for (; blocks < COLUMN_DOWN_MAX; blocks++) {
    throwIfAborted(ctx);
    const cell = standingCell(bot);
    const why = cell && bot.entity.onGround ? columnDownWhy(lookup, cell, bot.health, resistance) : null;
    if (!why) {
      stop = blocks > 0 ? "the stand no longer over a deadly drop, or no stand that holds a block down" : "";
      break;
    }
    const failed = await ctx.hand.run(() => stepDownOrWhy(ctx, COLUMN_DIG_MS));
    if (failed) {
      stop = failed;
      break;
    }
  }
  if (blocks === 0) return null;
  const at = roundPos(bot.entity.position);
  const words = `down the column under the feet: dug ${blocks} from y ${Math.floor(from.y)} to (${at.x}, ${at.y}, ${at.z})${stop ? ` (${stop})` : ""}`;
  return { blocks, words };
}

/** Whether a ball at `from` flying along `dir` (unit) has the point `middle` ahead on its line within COLUMN_CLEAR_OF_LINE. Pure. */
export function onTheBallsLine(from: Vec3, dir: Vec3, middle: Vec3): boolean {
  if (middle.minus(from).dot(dir) <= 0) return false;
  return nearestOnLine(from, dir, middle).distance < COLUMN_CLEAR_OF_LINE;
}

/** 12w: the shot's ball still in the world and the body's middle where it stands now ahead on its line (onTheBallsLine). */
export function ballStillOnTheBot(bot: Bot, shot: { fireball: Entity | null; dir: Vec3 }): boolean {
  const ball = shot.fireball ? bot.entities[shot.fireball.id] : undefined;
  if (!ball?.position || !bot.entity?.position) return false;
  const v = ball.velocity;
  const dir = v && v.norm() > 0.01 ? v.clone().normalize() : shot.dir;
  return onTheBallsLine(ball.position, dir, bot.entity.position.offset(0, 0.9, 0));
}
