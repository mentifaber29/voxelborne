// The head in a block (phase 4o2): sand or gravel that falls into the cell the bot stands in fills
// its feet and its head, and the game hurts it 1 health every half second ("suffocated in a wall").
// In the coordinator's review run 3 (an ocean r3 at 579 s), gravel came down a shaft into the bot's
// cells at (-14286, 43 and 44, 1621) and it lost 15.9 health in 9 s while its program threw an eye
// of ender. A player digs the block at its head at once (and what falls after it), or steps out
// where there is room beside it.
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { blockInBox, holdsWater } from "./breathing";
import { guarded, sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { equipUnlocked } from "./items";

/**
 * Full blocks the game does not suffocate in (its suffocation test is never true for these). 7i: not ice: ice,
 * packed, blue and frosted ice keep the default (a full collision box that blocks motion suffocates); z1p-s2
 * took an in_wall hurt at 64.06 min with ice in the cell of its eyes, the sea's top frozen over its head.
 */
const NO_SUFFOCATION = /(glass|glass_pane|leaves|slime_block|honey_block|scaffolding|^barrier$|tinted_glass|beacon|spawner|mangrove_roots|powder_snow)/;
/** Each dig of the head's block, and after it what falls in: this many at most. */
const MAX_DIGS = 10;

function fullCube(b: Block | null): boolean {
  if (!b || b.boundingBox !== "block") return false;
  const shapes = (b as Block & { shapes?: number[][] }).shapes;
  if (!shapes || shapes.length !== 1) return !shapes;
  const [x0, y0, z0, x1, y1, z1] = shapes[0];
  return x0 <= 0 && y0 <= 0 && z0 <= 0 && x1 >= 1 && y1 >= 1 && z1 >= 1;
}

/** A block the head can suffocate in. */
export function suffocates(b: Block | null): boolean {
  return fullCube(b) && !NO_SUFFOCATION.test(b!.name);
}

/** The eyes' cell. */
function eyeCell(bot: Pick<Bot, "entity">): Vec3 {
  return bot.entity.position.offset(0, eyeHeight(bot), 0).floored();
}

function eyeHeight(bot: Pick<Bot, "entity">): number {
  return bot.entity.height ? bot.entity.height * 0.9 : 1.62;
}

/**
 * 8d (z2a-s7, 140.0 min in the Nether): the cells of vanilla's eye box (the game's in-wall test: 0.8 of the body's width wide
 * at the eyes, `half` its half width), the eyes' own cell first. A pearl set the bot down at x 962.0 against a wall of
 * netherrack: the eye box lay across (961, 54, 991) and (962, 54, 991); the one cell under the eye point was dug, the
 * other never looked at, and the bot took an in_wall hurt every half second from 20 to 0 while free_head said "the
 * head is free" 13 times. `half` wider (freeHead's fallback) takes in the cells a little beyond, where the client's
 * place may be off the server's.
 */
export function eyeCells(bot: Pick<Bot, "entity">, half?: number): Vec3[] {
  const p = bot.entity.position;
  const h = half ?? ((bot.entity.width ?? 0.6) * 0.8) / 2;
  const y = Math.floor(p.y + eyeHeight(bot));
  const own = eyeCell(bot);
  const out: Vec3[] = [own];
  for (let x = Math.floor(p.x - h); x <= Math.floor(p.x + h); x++) {
    for (let z = Math.floor(p.z - h); z <= Math.floor(p.z + h); z++) {
      if (x === own.x && z === own.z && y === own.y) continue;
      out.push(new Vec3(x, y, z));
    }
  }
  return out;
}

/** 8d: the first cell of the eye box the head suffocates in, or null. */
function wallInEyeBox(bot: Pick<Bot, "entity" | "blockAt">, half?: number): Vec3 | null {
  return eyeCells(bot, half).find((c) => suffocates(bot.blockAt(c))) ?? null;
}

/**
 * 7i: with the feet in water, a full block in the body's room over the feet's cell (the head's cell, or the
 * one over it while the body rises): the game has no room to stand the player up there and makes it crawl,
 * the eyes 0.4 over the feet, down in the water (breathing.ts eyeHeightAt). The sea's top that froze over the
 * head of z1p-s2 held it so, and it drowned; a block that does not suffocate (glass, leaves) does the same.
 */
export function crawlBlock(bot: Pick<Bot, "entity" | "blockAt">): { block: Block; cell: Vec3 } | null {
  if (!bot.entity) return null;
  const p = bot.entity.position;
  if (!holdsWater(bot.blockAt(p.floored()))) return null;
  // The standing box from the cell over the feet's up (what is at the feet' own level is the feet's trouble).
  const from = Math.floor(p.y) + 1;
  const found = blockInBox((c) => bot.blockAt(c), { x: p.x, y: from, z: p.z }, p.y + 1.8 - from);
  if (!found || !fullCube(found.block)) return null;
  return found;
}

/** The cell of the block the head is to be freed of: the suffocating one at the eyes, else one the body crawls under in water. */
function headBlockCell(bot: Pick<Bot, "entity" | "blockAt">): Vec3 | null {
  return wallInEyeBox(bot) ?? crawlBlock(bot)?.cell ?? null;
}

/** What the head is in when it suffocates ("head in gravel at (x, y, z)"), or what it crawls under in water; else null. */
export function headInWall(bot: Pick<Bot, "entity" | "blockAt">): string | null {
  if (!bot.entity) return null;
  const cell = wallInEyeBox(bot);
  if (cell) return `head in ${bot.blockAt(cell)!.name} at (${cell.x}, ${cell.y}, ${cell.z})`;
  const crawl = crawlBlock(bot);
  if (crawl) return `${crawl.block.name} at (${crawl.cell.x}, ${crawl.cell.y}, ${crawl.cell.z}) over the feet in water: no room to stand, the eyes held under water`;
  return null;
}

/** The carried tool that digs the block fastest, or null for the hand. */
function bestTool(bot: Bot, block: Block): string | null {
  let best: { name: string; ms: number } | null = null;
  const hand = block.digTime(null, false, false, false, [], bot.entity.effects);
  for (const item of bot.inventory.items()) {
    if (!/_(pickaxe|shovel|axe)$/.test(item.name)) continue;
    const ms = block.digTime(item.type, false, false, false, [], bot.entity.effects);
    if (ms < hand && (!best || ms < best.ms)) best = { name: item.name, ms };
  }
  return best?.name ?? null;
}

/** A cell beside the bot with room for it (feet and head not solid, a floor under it): stepped into at once. */
export function roomBeside(bot: Pick<Bot, "entity" | "blockAt">): Vec3 | null {
  const feet = bot.entity.position.floored();
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const lo = feet.offset(dx, 0, dz);
    const a = bot.blockAt(lo);
    const b = bot.blockAt(lo.offset(0, 1, 0));
    const under = bot.blockAt(lo.offset(0, -1, 0));
    if (a && b && a.boundingBox === "empty" && b.boundingBox === "empty" && a.name !== "lava" && b.name !== "lava" && under && under.boundingBox === "block") return lo;
  }
  return null;
}

async function digAt(ctx: ActionContext, cell: Vec3): Promise<string | null> {
  const { bot } = ctx;
  const block = bot.blockAt(cell);
  if (!block || block.boundingBox !== "block") return null;
  await ctx.hand.run(async () => {
    const tool = bestTool(bot, block);
    if (tool) await equipUnlocked(ctx, tool);
    bot.clearControlStates();
    await guarded(ctx, bot.dig(block, true), { timeoutMs: bot.digTime(block) + 4000, cancel: () => bot.stopDigging(), what: `digging ${block.name} at the head` });
  });
  return block.name;
}

/**
 * head2 (docs/phases/head2.md; tobycm5 run 10, vb-tobycm5-10-toby): on a boat's top (boatDrop.ts strandedOnBoat: the physics off
 * until the boat is broken) a free_head that left the head in its block is not begun again: boat_top next (the boat under the feet
 * broken, the body down into the water, the physics on), the one way out a held body has. free_head goes first there (11o: it digs
 * in place); in the run its dig never ended (digWatch.ts stillBegun), it began again at every tick after its limit, 555 times in 74
 * minutes, and boat_top never had its turn. Knob `boatTopNext` (HEAD2_TOP=off: free_head whenever the head is in a block, the line
 * a555372c).
 */
export const headTopKnobs = { boatTopNext: !["off", "line"].includes((process.env.HEAD2_TOP ?? "").trim().toLowerCase()) };

/**
 * head2 (pure): the reaction to a head in a block. `stranded`: the bot is held on a boat's top with no boat call under way;
 * `headKept`: the last free_head there ended with the head still in its block.
 */
export function headReaction(walled: boolean, stranded: boolean, headKept: boolean, on = headTopKnobs.boatTopNext): "free_head" | "boat_top" | null {
  if (!walled) return null;
  return on && stranded && headKept ? "boat_top" : "free_head";
}

/** 8d: the wider eye box of freeHead's fallback (the server's in_wall hurts go on while the client sees the head free). */
export const UNSEEN_WALL_HALF = 0.5;

/**
 * The head out of the block: into room beside it when there is some, else the block at the head
 * dug, and again for each that falls in after it, then the feet's block (so the bot can move).
 * 8d: `hurting` (the air watchdog's in_wall hurts with no reaction to them): with the head looking free, the
 * suffocating cells round the eyes (UNSEEN_WALL_HALF) are dug all the same, the client's place may be off the server's.
 */
export async function freeHead(ctx: ActionContext, opts: { hurting?: boolean } = {}): Promise<string> {
  const { bot } = ctx;
  const start = headInWall(bot);
  if (!start && opts.hurting) return digUnseenWall(ctx);
  if (!start) return "the head is free";
  const from = bot.entity.position.clone();
  const beside = roomBeside(bot);
  if (beside) {
    try {
      await bot.lookAt(beside.offset(0.5, 1.62, 0.5), true);
      bot.setControlState("forward", true);
      await waitFor(ctx, () => !headInWall(bot), 1500, 50);
    } finally {
      bot.clearControlStates();
    }
    if (!headInWall(bot)) return `${start}: stepped out to (${beside.x}, ${beside.y}, ${beside.z})`;
  }
  const dug: string[] = [];
  for (let i = 0; i < MAX_DIGS && headInWall(bot); i++) {
    throwIfAborted(ctx);
    const name = await digAt(ctx, headBlockCell(bot) ?? eyeCell(bot));
    if (!name) break;
    dug.push(name);
    // What falls after it comes within a few ticks.
    await sleep(ctx, 150);
  }
  if (headInWall(bot)) return `${start}: dug ${dug.length} (${dug.join(", ")}) and the head is still in a block`;
  // The feet's block too, so the bot can move again (gravel fills both cells).
  const feet = bot.entity.position.floored();
  const atFeet = bot.blockAt(feet);
  let feetText = "";
  if (atFeet && atFeet.boundingBox === "block" && bot.entity.position.y - feet.y < 0.5) {
    try {
      const name = await digAt(ctx, feet);
      if (name) feetText = `, then the ${name} at the feet`;
    } catch (error) {
      if (ctx.signal.aborted) throw error;
    }
  }
  const moved = Math.round(bot.entity.position.distanceTo(from) * 10) / 10;
  return `${start}: dug ${dug.length === 1 ? `the ${dug[0]}` : `${dug.length} blocks (${dug.join(", ")})`} at the head${feetText}${moved >= 0.5 ? `; moved ${moved}` : ""}`;
}

/**
 * 8d: in_wall hurts go on, the head looks free: each suffocating cell round the eyes (UNSEEN_WALL_HALF each way) dug,
 * nearest the eyes first; then whether the hurts stopped is the watchdog's again.
 */
async function digUnseenWall(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const eyes = bot.entity.position.offset(0, eyeHeight(bot), 0);
  const cells = eyeCells(bot, UNSEEN_WALL_HALF)
    .filter((c) => suffocates(bot.blockAt(c)))
    .sort((a, b) => a.offset(0.5, 0.5, 0.5).distanceTo(eyes) - b.offset(0.5, 0.5, 0.5).distanceTo(eyes));
  if (cells.length === 0) return "in-wall hurts with the head looking free, and no block round the eyes to dig";
  const dug: string[] = [];
  for (const c of cells) {
    throwIfAborted(ctx);
    const name = await digAt(ctx, c);
    if (name) dug.push(`${name} at (${c.x}, ${c.y}, ${c.z})`);
  }
  return `in-wall hurts with the head looking free: dug ${dug.length} round the eyes (${dug.join(", ")})`;
}
