// Water at the eyes as the game counts it for breathing, and the way out of a bubble column that
// pulls down. Before 4h the surface reflex counted only a plain `water` block at the eyes: with the
// eyes in seagrass or kelp the bot lost 2 health a second for 30 s with no reflex (the other
// stream's w7 run, 2026-11-15).
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { sleep, throwIfAborted, type ActionContext } from "./context";

type BlockAt = (p: Vec3) => Block | null;

const EYE = 1.62;
/** The game looks for the fluid a ninth of a block under the eyes. */
const EYE_FLUID_OFFSET = 1 / 9;
/** Blocks whose fluid is water, besides any block with waterlogged=true. */
const WATER_BLOCKS = new Set(["water", "bubble_column", "seagrass", "tall_seagrass", "kelp", "kelp_plant"]);

function propsOf(block: Block): Record<string, unknown> {
  return (block as unknown as { getProperties?: () => Record<string, unknown> }).getProperties?.() ?? {};
}

/** True when the block's fluid is water: water, a bubble column, seagrass, kelp, anything waterlogged. */
export function holdsWater(block: Block | null): boolean {
  return !!block && (WATER_BLOCKS.has(block.name) || propsOf(block).waterlogged === true);
}

/**
 * The top of the water in the cell, as the game's fluid height: a full block with water above it,
 * else a source 8/9 (seagrass, kelp, a bubble column and waterlogged blocks hold a source), flowing
 * water by its level. Null without water.
 */
export function waterTop(blockAt: BlockAt, cell: Vec3): number | null {
  const block = blockAt(cell);
  if (!holdsWater(block)) return null;
  if (holdsWater(blockAt(cell.offset(0, 1, 0)))) return cell.y + 1;
  if (block?.name === "water") {
    const level = Number(propsOf(block).level ?? 0);
    const amount = level >= 8 ? 8 : 8 - level;
    return cell.y + amount / 9;
  }
  return cell.y + 8 / 9;
}

export interface EyeWater {
  /** The eyes are in water, as the game counts it. */
  inWater: boolean;
  /** And the bot loses air there: not in a bubble column, where the game gives air instead. */
  losesAir: boolean;
}

export function eyeWater(blockAt: BlockAt, feet: Vec3Like, eyeHeight = EYE): EyeWater {
  const eyeY = feet.y + eyeHeight;
  const probeY = eyeY - EYE_FLUID_OFFSET;
  const cell = new Vec3(Math.floor(feet.x), Math.floor(probeY), Math.floor(feet.z));
  const top = waterTop(blockAt, cell);
  const inWater = top !== null && top > probeY;
  const eyeBlock = blockAt(new Vec3(Math.floor(feet.x), Math.floor(eyeY), Math.floor(feet.z)));
  return { inWater, losesAir: inWater && eyeBlock?.name !== "bubble_column" };
}

/** The bot's own: its eyes in water at all (a bubble column too), at the eyes' height the game gives its pose. */
export function eyesInWater(bot: Bot): boolean {
  const blockAt = (p: Vec3): Block | null => bot.blockAt(p);
  return eyeWater(blockAt, bot.entity.position, eyeHeightAt(blockAt, bot.entity.position)).inWater;
}

/** The bot's own: its eyes in water where it loses air, at the eyes' height the game gives its pose. */
export function losesAir(bot: Bot): boolean {
  const blockAt = (p: Vec3): Block | null => bot.blockAt(p);
  return eyeWater(blockAt, bot.entity.position, eyeHeightAt(blockAt, bot.entity.position)).losesAir;
}

// 7i: the pose the game gives a player with no room to stand (z1p-s2, 64.06 min: the sea's top froze to ice in
// the cell of the head of a bot standing on the bottom of a pool two deep). The server stands a player up only
// where the standing box (1.8) fits, else crouching (1.5, the eyes at 1.27), else swimming (0.6, the eyes at
// 0.4), and counts the air at those eyes. Mineflayer keeps 1.8 and 1.62 whatever is
// there: the body read the eyes in the ice ("not under water"), the server had them in the water under it,
// and the bot drowned in ten hurts with no reflex and mc.breathe saying "nothing to do".
const STAND_HEIGHT = 1.8;
const CROUCH_HEIGHT = 1.5;
const CRAWL_HEIGHT = 0.6;
const CROUCH_EYE = 1.27;
const CRAWL_EYE = 0.4;
/** The game's deflation of the box for the fit (`deflate(1.0E-7)`): a box that only touches a block fits. */
const FIT_EPSILON = 1e-7;

type ShapedBlock = Block & { shapes?: number[][] };

/** The first block whose collision box is inside a player's box of `height` at `feet` (0.6 wide), with its cell; null when it fits. */
export function blockInBox(blockAt: BlockAt, feet: Vec3Like, height: number): { block: Block; cell: Vec3 } | null {
  const x0 = feet.x - HALF_WIDTH + FIT_EPSILON;
  const x1 = feet.x + HALF_WIDTH - FIT_EPSILON;
  const y0 = feet.y + FIT_EPSILON;
  const y1 = feet.y + height - FIT_EPSILON;
  const z0 = feet.z - HALF_WIDTH + FIT_EPSILON;
  const z1 = feet.z + HALF_WIDTH - FIT_EPSILON;
  for (let y = Math.floor(y0); y <= Math.floor(y1); y++) {
    for (let x = Math.floor(x0); x <= Math.floor(x1); x++) {
      for (let z = Math.floor(z0); z <= Math.floor(z1); z++) {
        const cell = new Vec3(x, y, z);
        const b = blockAt(cell) as ShapedBlock | null;
        if (!b || b.boundingBox !== "block") continue;
        const shapes = b.shapes && b.shapes.length > 0 ? b.shapes : [[0, 0, 0, 1, 1, 1]];
        for (const s of shapes) {
          if (x + s[0] < x1 && x + s[3] > x0 && y + s[1] < y1 && y + s[4] > y0 && z + s[2] < z1 && z + s[5] > z0) return { block: b, cell };
        }
      }
    }
  }
  return null;
}

/**
 * The eyes' height over the feet as the game has it by the room there: 1.62 standing, 1.27 where only a
 * crouching box fits, 0.4 where only a swimming (crawling) one does. Where none fits the game keeps the
 * pose it had: 1.62 here.
 */
export function eyeHeightAt(blockAt: BlockAt, feet: Vec3Like): number {
  if (!blockInBox(blockAt, feet, STAND_HEIGHT)) return EYE;
  if (!blockInBox(blockAt, feet, CROUCH_HEIGHT)) return CROUCH_EYE;
  if (!blockInBox(blockAt, feet, CRAWL_HEIGHT)) return CRAWL_EYE;
  return EYE;
}

/** Which way a bubble column in the cell moves the bot: down over magma, up over soul sand; null for none. */
export function columnPull(block: Block | null): "down" | "up" | null {
  if (!block || block.name !== "bubble_column") return null;
  return propsOf(block).drag === true || propsOf(block).drag === "true" ? "down" : "up";
}

/**
 * 8h: for the observation, what a bubble column over magma does, when `block` is one; null for any other. In z2f-s2
 * the model read "bubble_column" in its block list as its way out of a flooded cavern ("current best exit route is the
 * visible bubble column"), swam into one twice, and was pulled down 8 blocks each time.
 */
export function magmaColumnLine(block: Block | null, at: Vec3Like): string | null {
  if (columnPull(block) !== "down") return null;
  return `BUBBLE COLUMN over magma at (${at.x}, ${at.y}, ${at.z}): it pulls a swimmer down to the magma at its foot faster than swimming lifts, so it is no way up or out (it gives air there, the magma burns); keep out of it (the body leaves one sideways). A column over soul sand is the one that pushes up.`;
}

/** Half the bot's width: the game moves it by every bubble column its box touches. */
const HALF_WIDTH = 0.3;
const BODY_HEIGHT = 1.8;

/**
 * The pull on the bot's body: of every cell its box touches, not only the one under its middle. A
 * bot 0.1 into the cell beside a column still has 0.2 of its box in the column and is pulled down
 * (4h's first version stopped there, and the bot did not get up: 3 of 6 in the review).
 */
export function pullOnBody(blockAt: BlockAt, feet: Vec3Like): "down" | "up" | null {
  const pulls: Array<"down" | "up" | null> = [];
  const xs = new Set([Math.floor(feet.x - HALF_WIDTH + 1e-4), Math.floor(feet.x + HALF_WIDTH - 1e-4)]);
  const zs = new Set([Math.floor(feet.z - HALF_WIDTH + 1e-4), Math.floor(feet.z + HALF_WIDTH - 1e-4)]);
  for (let y = Math.floor(feet.y); y <= Math.floor(feet.y + BODY_HEIGHT - 1e-4); y++) {
    for (const x of xs) for (const z of zs) pulls.push(columnPull(blockAt(new Vec3(x, y, z))));
  }
  return pulls.includes("down") ? "down" : pulls.includes("up") ? "up" : null;
}

/**
 * A cell beside the bot's column to swim into out of a column that pulls down: water without a
 * column (or with one that pushes up) at the feet and the head, the most open water above it first.
 */
export function wayOutOfColumn(blockAt: BlockAt, feet: Vec3Like): Vec3 | null {
  const base = new Vec3(Math.floor(feet.x), Math.floor(feet.y), Math.floor(feet.z));
  let best: { cell: Vec3; open: number } | null = null;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const cell = base.offset(dx, 0, dz);
    const ok = (p: Vec3): boolean => {
      const b = blockAt(p);
      return holdsWater(b) && columnPull(b) !== "down" && (b?.boundingBox === "empty" || b?.name === "water");
    };
    if (!ok(cell) || !ok(cell.offset(0, 1, 0))) continue;
    let open = 0;
    for (let dy = 2; dy <= 24; dy++) {
      const b = blockAt(cell.offset(0, dy, 0));
      if (!b || b.boundingBox === "empty") open++;
      else break;
      if (!holdsWater(b)) break;
    }
    if (!best || open > best.open) best = { cell, open };
  }
  return best?.cell ?? null;
}

/**
 * Out of a bubble column that pulls down, sideways into water beside it: swimming up in it gets
 * nowhere (it pulls 0.03 a tick, more than swimming lifts). Returns what it did, or null when the
 * bot is not in such a column.
 */
export async function leaveDownwardColumn(ctx: ActionContext): Promise<string | null> {
  const { bot } = ctx;
  const blockAt = (p: Vec3): Block | null => bot.blockAt(p);
  if (pullOnBody(blockAt, bot.entity.position) !== "down") return null;
  const target = wayOutOfColumn(blockAt, bot.entity.position);
  if (!target) return "in a bubble column that pulls down, with no water beside it to swim into";
  const middle = target.offset(0.5, 0, 0.5);
  // 8h: aimed at the middle of the cell beside every tick, jump held only against the pull, done once the box is out and
  // near that middle. Before, the look was set once and forward and jump held until within 0.15 of the middle: out of
  // the pull the bot rose, overshot the middle and swam on for the 5 s, 9 blocks off (this round's drill, the reaction
  // then out of time with the air at 0).
  const deadline = Date.now() + 2500;
  try {
    for (;;) {
      throwIfAborted(ctx);
      const p = bot.entity.position;
      const out = pullOnBody(blockAt, p) !== "down";
      const off = Math.hypot(middle.x - p.x, middle.z - p.z);
      if ((out && off < 0.25) || Date.now() > deadline) break;
      await bot.lookAt(new Vec3(middle.x, p.y + 1.62, middle.z), true);
      bot.setControlState("forward", off > 0.1);
      bot.setControlState("jump", !out);
      await sleep(ctx, 50);
    }
    return pullOnBody(blockAt, bot.entity.position) !== "down" ? "swam out of a bubble column that pulled it down" : "could not swim out of a bubble column that pulls down";
  } finally {
    bot.setControlState("forward", false);
  }
}

const pulledSince = new WeakMap<Bot, number>();

/**
 * How long the bot has been held under water by a bubble column that pulls down, in ms (0 the first time it is found
 * so; 8h: null when it is not, so that a reflex can come at once). The game gives air in a bubble column, so the bot
 * does not drown there; it is pulled down onto the magma, which burns it, and swimming up does not lift it out.
 */
export function pulledDownMs(bot: Bot): number | null {
  const blockAt = (p: Vec3): Block | null => bot.blockAt(p);
  const now = Date.now();
  if (pullOnBody(blockAt, bot.entity.position) === "down" && eyeWater(blockAt, bot.entity.position).inWater) {
    const since = pulledSince.get(bot) ?? now;
    pulledSince.set(bot, since);
    return now - since;
  }
  pulledSince.delete(bot);
  return null;
}
