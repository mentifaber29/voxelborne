// w15 (the owner, 2026-11-30, in the village run's birch forest): a trunk begun is felled whole.
//
// mc.collect took logs nearest first and near the ground before high up, and skipped what it could
// not reach with the rest of the trunk above it. In a forest of tall birches (trunks of up to 13
// logs) that is every tree's lower seven logs: what a player reaches from the ground. The rest of
// each trunk hung in the air with its whole crown, "a complete tree floating at (177, 71, 80)", and
// the gatherers left dozens of them round the building site. A player who cuts a tree cuts it down:
// he steps into the trunk's place, sets a block under his feet for every log out of reach, takes the
// logs over his head, and digs his way down again.
//
// The rule: after a log of a trunk is mined, the logs over it in the same column are mined too,
// from the bottom up, whatever the count asked for (as a vein's ore, 6c). Where the next log is out
// of reach the bot goes into the trunk's column and steps up on blocks it carries (a pillar's
// blocks, vanilla.ts's reach under every dig; without any, the trunk's own logs), log by log, and
// then digs those blocks out from under itself and takes them back. A branch off the column (a
// large oak's) is not followed; a trunk two by two is felled column by column as its logs are met.
//
// fell1 (the owner, 2026-12-07, the agent's run in a birch grove, two dirt carried): "he even built
// himself up with dirt where he would have reached them without, and left the top log". A player cuts the
// seven lowest logs of a trunk from the ground (4.5 from the eyes), and that the rule did already; what set
// the blocks was the walk to a log's drop. The client hears an item's place about once a second, so right
// after the dig the drop still hangs where the log was, three to six cells up: the walk went there, and with
// blocks carried the pathfinder built a tower in the trunk's place for it. With the two dirt in that tower
// (or set as the first two steps under a tall birch) the next step had "no blocks to step up on", the 13 logs
// in the inventory not counted; and when a drop's walk had taken the bot out of the trunk's place it stepped
// up where it stood (the trunk at (135, 57): 14 of its logs set under itself in the open, the log never in
// reach). Three narrow changes, all behind fellKnobs.ground:
//   - a log's drop is walked to where it comes to rest, under where it hangs (blocks.ts pickUpNewDrops);
//   - a step up is taken only in the trunk's place: out of it, the bot goes back into it first;
//   - when the carried blocks run out the trunk's own logs are stepped on, as with none carried from the start.
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { forgetPlaced, placedAt, placedBlocks } from "./placed";

export const fellKnobs = {
  /** Off: collect leaves what it cannot reach of a trunk (the line before w15). */
  on: true,
  /** The most blocks set under the feet for one trunk: a jungle giant's top is not worth a tower. */
  maxSteps: 14,
  /** The most logs of one trunk taken beyond the count asked for. */
  maxLogs: 32,
  /**
   * fell1: off, the line before it: a log's drop walked to where it hangs in the air (a tower for it with blocks
   * carried), steps set wherever the bot stands, and no step on the trunk's logs once carried blocks ran out.
   */
  ground: true
};

/** Whether a block is a tree's trunk: an overworld log or a Nether stem, not a stripped or worked one. */
export function isTrunk(name: string): boolean {
  return /^(?!stripped_)[a-z_]+_(log|stem)$/.test(name);
}

/** Open cells in a row that a trunk's column may have and still be one trunk: logs the walk to the first one dug. */
const GAP = 3;
const OPEN = new Set(["air", "cave_air", "void_air"]);

/**
 * The logs of `kind` in the column of `at`, from the bottom up, `at` itself among them when it is
 * one. A few open cells in a row do not end the trunk: the walk to a log digs the logs in its way
 * (the one under it for a foothold, the one over it for head room), and what an earlier cut left
 * hanging over open air is the same tree. Anything else ends it: a leaf over the top, the ground.
 */
export function trunkColumn(nameAt: (p: Vec3) => string | null, at: Vec3, kind: string, most = fellKnobs.maxLogs): Vec3[] {
  const run = (step: 1 | -1): Vec3[] => {
    const out: Vec3[] = [];
    let open = 0;
    for (let y = at.y + step; out.length < most; y += step) {
      const p = new Vec3(at.x, y, at.z);
      const name = nameAt(p);
      if (name === kind) {
        out.push(p);
        open = 0;
      } else if (name !== null && OPEN.has(name) && open < GAP) {
        open += 1;
      } else {
        break;
      }
    }
    return out;
  };
  const here = nameAt(at) === kind ? [at.clone()] : [];
  return [...run(-1).reverse(), ...here, ...run(1)].slice(0, most);
}

/** The lowest open cell of the trunk's column the bot can stand in: over the highest solid block under `log`. */
export function footOfColumn(solidAt: (p: Vec3) => boolean, log: Vec3, depth = 16): Vec3 | null {
  for (let y = log.y - 1; y >= log.y - depth; y--) {
    if (solidAt(new Vec3(log.x, y, log.z))) return new Vec3(log.x, y + 1, log.z);
  }
  return null;
}

/** Logs up to this far over the trunk's lowest are cut from beside the tree; the rest from in its place. */
const FROM_THE_GROUND = 4;

/** A survival player's reach from the eyes, with a little kept back: the dig is asked only where it will be taken. */
const REACH = 4.5 - 0.05;
const EYE = 1.62;

/** Whether a block is in reach of the hand of a bot whose feet are at `feet`: from the eyes to the block's nearest point. */
export function withinReach(feet: { x: number; y: number; z: number }, block: Vec3): boolean {
  const eye = { x: feet.x, y: feet.y + EYE, z: feet.z };
  const near = (v: number, low: number): number => Math.max(low, Math.min(low + 1, v));
  const d = Math.hypot(eye.x - near(eye.x, block.x), eye.y - near(eye.y, block.y), eye.z - near(eye.z, block.z));
  return d <= REACH;
}

/** fell1: whether feet at `feet` stand in the column of `trunk` (its place, at any height). */
export function inTrunkPlace(feet: { x: number; z: number }, trunk: { x: number; z: number }): boolean {
  return Math.floor(feet.x) === trunk.x && Math.floor(feet.z) === trunk.z;
}

export interface FellResult {
  /** Logs of the trunk mined after the first. */
  logs: number;
  /** Blocks set under the feet to reach them, and how many of its blocks (those, and a tower its walk set) were dug out again. */
  stepped: number;
  cameDown: number;
  /** Why the trunk was left unfinished, when it was. */
  left?: string;
}

/**
 * Mines the trunk in the column of `first` (a log of `kind` just mined, or one that hangs out of
 * reach), from the bottom up, with `mineOne` (mc.mine's own dig: its walk, its tool, its pickup).
 * Never throws for the trunk's sake: what could not be done is said in `left`; an abort passes
 * through.
 */
export async function finishTrunk(ctx: ActionContext, first: Vec3, kind: string, mineOne: (p: Vec3) => Promise<unknown>): Promise<FellResult> {
  const { bot } = ctx;
  const result: FellResult = { logs: 0, stepped: 0, cameDown: 0 };
  if (!fellKnobs.on || !isTrunk(kind)) return result;
  const nameAt = (p: Vec3): string | null => bot.blockAt(p)?.name ?? null;
  // Loaded when used: pillar.ts digs with blocks.ts, which calls this module.
  const { stepUpOrWhy, stepDownOrWhy, pillarBlockCarried, preferPillarBlock } = await import("./pillar");
  const { runGoal } = await import("./nav");
  const began = Date.now();
  let ownBlocks = false;
  /** Standing in the trunk's column, from the first log that was out of reach on. */
  let under = false;
  const reach = (error: unknown): boolean => error instanceof ActionError && ["unreachable", "stuck", "timeout"].includes(error.code);
  /** Into the trunk's place under `log`: on the highest solid block under it (the ground, or the bot's own steps). Null when there, else why not. */
  const intoPlace = async (log: Vec3): Promise<string | null> => {
    const foot = footOfColumn((p) => bot.blockAt(p)?.boundingBox === "block", log);
    if (!foot || nameAt(foot) === kind || nameAt(foot.offset(0, 1, 0)) === kind) return "the trunk's foot is not free to stand in";
    try {
      await runGoal(ctx, new goals.GoalBlock(foot.x, foot.y, foot.z), 15_000, `into the trunk's place at (${foot.x}, ${foot.y}, ${foot.z}) to fell the rest of it`);
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      return `could not get under the trunk: ${error instanceof Error ? error.message : String(error)}`;
    }
    return null;
  };
  // The whole column: the logs under the first one too (the nearest log is not always the lowest).
  const column = trunkColumn(nameAt, first, kind);
  if (column.length === 0) return result;
  // The ground the tree stood on: under the column's lowest log, through no log of it. What is left
  // of a trunk cut before hangs far over it, and is all taken from in its place.
  const ground = footOfColumn((p) => bot.blockAt(p)?.boundingBox === "block" && nameAt(p) !== kind, column[0], 32);
  const base = ground ? ground.y : column[0].y;
  try {
    for (const log of column) {
      if (ctx.signal.aborted) break;
      if (nameAt(log) !== kind) continue;
      if (!under && log.y <= base + FROM_THE_GROUND) {
        // What a player cuts standing beside the tree: mc.mine's own walk and dig.
        try {
          await mineOne(log);
          result.logs += 1;
          continue;
        } catch (error) {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          if (!reach(error)) {
            result.left = error instanceof Error ? error.message : String(error);
            break;
          }
        }
      }
      if (!under) {
        // Higher: into the trunk's place, and from now on up under it. Never the walk's own tower for
        // these: with blocks carried it set one beside the tree and left it, the bot on top.
        const why = await intoPlace(log);
        if (why) {
          result.left = why;
          break;
        }
        under = true;
        // No block to climb on carried: the trunk's own logs, taken back on the way down.
        if (!pillarBlockCarried(bot)) {
          preferPillarBlock(bot, kind);
          ownBlocks = true;
        }
      }
      // Under the trunk: a step up for every log the hand does not reach, never a walk off the steps.
      let got = false;
      for (let tries = 0; tries < 3 && !got && !result.left && !ctx.signal.aborted; tries++) {
        let walksBack = 0;
        while (!withinReach(bot.entity.position, log) && result.stepped < fellKnobs.maxSteps && !ctx.signal.aborted) {
          if (fellKnobs.ground) {
            // fell1: a step only in the trunk's place. A walk to a drop that fell beside it took the bot out of it,
            // and the steps went up where it stood, the log never in reach (14 of them at (135, 57)).
            if (!inTrunkPlace(bot.entity.position, first)) {
              const why = walksBack < 2 ? await intoPlace(log) : "the bot does not stay in the trunk's place";
              walksBack += 1;
              if (why) {
                result.left = why;
                break;
              }
              continue;
            }
            // fell1: the carried blocks all set (two dirt under a birch of twelve logs): the trunk's own logs from here.
            if (!ownBlocks && !pillarBlockCarried(bot)) {
              preferPillarBlock(bot, kind);
              ownBlocks = true;
            }
          }
          const why = await stepUpOrWhy(ctx);
          if (why) {
            result.left = `could not step up under the trunk: ${why}`;
            break;
          }
          result.stepped += 1;
        }
        if (result.left || !withinReach(bot.entity.position, log)) break;
        try {
          await mineOne(log);
          result.logs += 1;
          got = true;
        } catch (error) {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          if (!reach(error)) {
            result.left = error instanceof Error ? error.message : String(error);
            break;
          }
        }
      }
      if (!got) {
        result.left ??= result.stepped >= fellKnobs.maxSteps ? `the top of the trunk is more than ${fellKnobs.maxSteps} steps up` : "a log over the head could not be dug";
        break;
      }
    }
  } finally {
    // Down again, the blocks back in the inventory: nothing of the bot's stays where the tree stood.
    // Its own steps, and a tower the walk to a log set (with blocks carried the pathfinder climbs by
    // itself and left its tower standing, the bot on top of it): every block this bot set since the
    // felling began that is no reflex's (those are the cleanup's, tidy.ts).
    const ours = (cell: Vec3): boolean => {
      const e = placedAt(bot, cell);
      return !!e && e.by === null && e.at >= began;
    };
    for (let i = 0; i < 2 * fellKnobs.maxSteps && !ctx.signal.aborted; i++) {
      const feet = new Vec3(Math.floor(bot.entity.position.x), Math.floor(bot.entity.position.y + 0.2), Math.floor(bot.entity.position.z));
      const under = feet.offset(0, -1, 0);
      if (!ours(under)) break;
      const why = await stepDownOrWhy(ctx, 8_000).catch((error: unknown) => (error instanceof Error ? error.message : String(error)));
      if (why) {
        result.left = `${result.left ? `${result.left}; ` : ""}its steps were not all taken down: ${why}`;
        break;
      }
      forgetPlaced(bot, under);
      result.cameDown += 1;
    }
    // What it set beside its way and does not stand on: dug back from the ground, nearest first.
    if (!ctx.signal.aborted) {
      const rest = placedBlocks(bot)
        .filter((e) => e.by === null && e.at >= began)
        .map((e) => new Vec3(e.x, e.y, e.z))
        .filter((c) => ours(c))
        .sort((a, b2) => b2.y - a.y)
        .slice(0, 2 * fellKnobs.maxSteps);
      for (const cell of rest) {
        if (ctx.signal.aborted) break;
        try {
          await mineOne(cell);
          forgetPlaced(bot, cell);
          result.cameDown += 1;
        } catch (error) {
          if (error instanceof ActionError && error.code === "aborted") break;
          result.left = `${result.left ? `${result.left}; ` : ""}a block it set at (${cell.x}, ${cell.y}, ${cell.z}) stays: ${error instanceof Error ? error.message : String(error)}`;
          break;
        }
      }
    }
    if (ownBlocks) preferPillarBlock(bot, null);
  }
  return result;
}
