// 6t: the climb to the surface (mc.gatherFood's, 6n) as a player climbs, where the pathfinder's stair does not.
// - Under the sea (6o's c3 pair J, both arms): the stages went straight up from the bot's column (within 3 of it),
//   through the sea floor and into the water at y 57 to 58, and stopped there: water over the head is no cover,
//   so the climb counted as done, with the bot in the sea and no ground in sight. Now the stages head for the dry
//   column the climb aims at (the pathfinder digs no block beside water: the stair stays under the sea floor),
//   and a climb that ends in water swims out onto land (swim.ts outOfWater, 6m's way out of a stream).
// - In sand (c3's I before, a desert): "no way up: still below ground ... the pathfinder found no move" twice.
//   The pathfinder digs no block with a falling block over it (its dontMineUnderFallingBlock), and the sand over
//   a desert's caves is all such blocks. A player never digs the block over its own head under sand (it falls
//   onto the head); it drains the column beside it: digs the cells beside its feet and head, the sand above
//   falls into them and is dug again until the column stands open, steps into it and builds up the shaft with
//   what it dug (drainShaft).
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { equipUnlocked } from "./items";
import { runGoal, stopNavigation } from "./nav";
import { pillar, preferPillarBlock } from "./pillar";
import { chooseTool } from "./tools";
import { blockSight, eyesOf } from "./vanilla";

/** Blocks that fall when nothing holds them up. */
export const FALLING = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|.*_concrete_powder)$/;
const FLUID = /^(water|lava|bubble_column)$/;
/** A fluid or a plant that stands in water. */
const WET = /^(water|lava|bubble_column|kelp|kelp_plant|seagrass|tall_seagrass)$/;
const AIRS = /^(air|cave_air|void_air)$/;
/** How far over the head a falling block counts as the sand's ceiling. */
export const SAND_LOOK_UP = 6;
/**
 * The column beside is dug from the feet up to this many over them: the cell beside the head and the one over it
 * (its underside seen past the head; the one over that is hidden by the bot's own column).
 */
const SHAFT_DIG_UP = 2;
/** Digs of the falling blocks that keep coming down, at most. */
const MAX_DRAIN_DIGS = 40;
/** The column counts as drained once it stood open this long. */
const STILL_MS = 700;
/** The shaft built up at most this high in one go. */
const MAX_SHAFT = 12;

type Lookup = (p: Vec3Like) => { name: string; boundingBox: string } | null | undefined;

/** A falling block over the bot within SAND_LOOK_UP, in its column or a column beside it (pure, for the tests). */
export function fallingOver(lookup: Lookup, feet: Vec3Like): boolean {
  for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (let dy = 2; dy <= 1 + SAND_LOOK_UP; dy++) {
      const b = lookup({ x: feet.x + dx, y: feet.y + dy, z: feet.z + dz });
      if (b && FALLING.test(b.name)) return true;
    }
  }
  return false;
}

/**
 * rise1 (docs/phases/rise1.md): how far the bot can go straight up from here, at most `most` (pure): the cells over its head dug or
 * open, no water or lava in them, over them or beside them, nothing that falls, nothing that does not break. The way on when the
 * climb's own walk stopped ("no progress for 12 s" under a cave's floor, once in eight: the climb gave up 8 under the top).
 */
export function straightUpClear(lookup: Lookup, feet: Vec3Like, most: number): number {
  const at = (dx: number, dy: number, dz: number): ReturnType<Lookup> => lookup({ x: feet.x + dx, y: feet.y + dy, z: feet.z + dz });
  let up = 0;
  for (let dy = 2; dy <= most + 1; dy++) {
    const cell = at(0, dy, 0);
    if (!cell || WET.test(cell.name) || FALLING.test(cell.name) || /^(bedrock|barrier)$/.test(cell.name)) break;
    if ([[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].some(([x, y, z]) => {
      const n = at(x, dy + y, z);
      return !n || WET.test(n.name) || (y === 1 && FALLING.test(n.name));
    })) break;
    up = dy - 1;
  }
  return up;
}

/**
 * The columns beside the bot to drain (pure, for the tests), the one toward `toward` first: its feet and head
 * cells dug-able or open (not a fluid, nothing that does not break), no fluid beside them or over the column's
 * cells to SHAFT_DIG_UP, a solid floor under the feet cell, and a falling block in it within SAND_LOOK_UP.
 */
export function shaftColumns(lookup: Lookup, feet: Vec3Like, toward: Vec3Like | null): Vec3Like[] {
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const score = ([dx, dz]: number[]): number => (toward ? -((toward.x - feet.x) * dx + (toward.z - feet.z) * dz) : 0);
  const out: Vec3Like[] = [];
  for (const [dx, dz] of [...dirs].sort((a, b) => score(a) - score(b))) {
    const x = feet.x + dx;
    const z = feet.z + dz;
    const at = (y: number) => lookup({ x, y, z });
    const floor = at(feet.y - 1);
    if (!floor || floor.boundingBox !== "block" || FALLING.test(floor.name) || FLUID.test(floor.name)) continue;
    let ok = true;
    let falling = false;
    for (let dy = 0; dy <= SAND_LOOK_UP + 1 && ok; dy++) {
      const b = at(feet.y + dy);
      if (!b) {
        ok = dy > SHAFT_DIG_UP;
        break;
      }
      if (FLUID.test(b.name) || b.name === "bedrock" || b.name === "barrier") ok = false;
      if (FALLING.test(b.name)) falling = true;
      if (dy <= SHAFT_DIG_UP) {
        for (const [sx, sz] of dirs) {
          const n = lookup({ x: x + sx, y: feet.y + dy, z: z + sz });
          if (n && FLUID.test(n.name)) ok = false;
        }
      }
    }
    if (ok && falling) out.push({ x, y: feet.y, z });
  }
  return out;
}

/** The lowest cell of the column from `from` up `up` cells that is not open, or null. */
function lowestBlock(bot: Bot, from: Vec3, up: number): Vec3 | null {
  for (let dy = 0; dy <= up; dy++) {
    const c = from.offset(0, dy, 0);
    const b = bot.blockAt(c);
    if (b && !AIRS.test(b.name) && b.boundingBox === "block") return c;
  }
  return null;
}

/**
 * Drains a column beside the bot of its falling blocks from the side (never the one over its own head), steps into
 * it and builds up the open shaft with what it dug (sand, or carried blocks first). What it did; throws when there
 * is no column to drain or it does not stand open.
 */
export async function drainShaft(ctx: ActionContext, toward: Vec3Like | null): Promise<string> {
  const { bot } = ctx;
  const feet = bot.entity.position.floored();
  const columns = shaftColumns((p) => bot.blockAt(new Vec3(p.x, p.y, p.z)), feet, toward);
  if (columns.length === 0) throw new ActionError("not_found", "no column beside the bot with sand or gravel over it to drain from the side");
  const side = new Vec3(columns[0].x, columns[0].y, columns[0].z);
  let digs = 0;
  let stillSince = 0;
  stopNavigation(bot);
  await ctx.hand.run(async () => {
    while (digs < MAX_DRAIN_DIGS) {
      throwIfAborted(ctx);
      const cell = lowestBlock(bot, side, SHAFT_DIG_UP);
      if (!cell) {
        if (stillSince === 0) stillSince = Date.now();
        if (Date.now() - stillSince >= STILL_MS) return;
        await sleep(ctx, 100);
        continue;
      }
      stillSince = 0;
      const block = bot.blockAt(cell);
      if (!block) return;
      if (!("sight" in blockSight(bot.world, eyesOf(bot), cell))) throw new ActionError("cannot_dig", `the ${block.name} at (${cell.x}, ${cell.y}, ${cell.z}) beside is out of sight`);
      const tool = chooseTool(bot, block, true).item;
      if (tool) await equipUnlocked(ctx, tool.name);
      await bot.lookAt(cell.offset(0.5, 0.5, 0.5), true);
      try {
        await bot.dig(block, true);
      } catch {
        // a block that fell in meanwhile: the next look digs it
      }
      digs += 1;
      await sleep(ctx, 150);
    }
  });
  if (lowestBlock(bot, side, 1)) throw new ActionError("failed", `the column beside at (${side.x}, ${side.z}) kept filling: ${digs} digs`);
  // Into it, at the feet's level (no jump needed), out from under the bot's own ceiling.
  await runGoal(ctx, new goals.GoalBlock(side.x, side.y, side.z), 6000, `into the drained column at (${side.x}, ${side.y}, ${side.z})`);
  // The open shaft over it: up to the first block that is not air, at most MAX_SHAFT; built up only to the ground
  // round it (the highest block of the columns beside within the shaft's height), not on into the sky.
  let open = 0;
  for (let dy = 2; dy <= MAX_SHAFT + 1; dy++) {
    const b = bot.blockAt(side.offset(0, dy, 0));
    if (!b || !AIRS.test(b.name)) break;
    open = dy - 1;
  }
  let ground = 0;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    for (let dy = open + 1; dy >= 1; dy--) {
      const b = bot.blockAt(side.offset(dx, dy, dz));
      if (b && b.boundingBox === "block") {
        ground = Math.max(ground, dy);
        break;
      }
    }
  }
  // The feet to the ground's level: one over its highest block.
  const height = Math.min(open + 1, ground + 1);
  let built = 0;
  const build = async (n: number): Promise<number> =>
    (await pillar(ctx, n).catch((error: unknown) => {
      if (ctx.signal.aborted) throw error;
      return { placed: (error as { data?: { placed?: number } }).data?.placed ?? 0 };
    })).placed;
  if (height > 0) {
    // What a player has: carried blocks first (the pillar's own), then the sand it dug (on the block under it, it holds).
    built = await build(height);
    if (built < height && bot.inventory.items().some((i) => FALLING.test(i.name))) {
      preferPillarBlock(bot, bot.inventory.items().find((i) => FALLING.test(i.name))!.name);
      try {
        built += await build(height - built);
      } finally {
        preferPillarBlock(bot, null);
      }
    }
  }
  return `drained the column beside at (${side.x}, ${side.z}) of its falling blocks from the side (${digs} digs), stepped in, built up ${built} of the ${height} to the ground's level`;
}
