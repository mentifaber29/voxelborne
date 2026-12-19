// 8a: a door made for air under water when none is carried (z2b-s3, 18.59 min: drowned in the water by a cave's wall
// with 3 oak planks, 5 oak logs and a crafting table carried; the model's own mc.craft("oak_door") came only after the
// air was gone, first short of planks, then cut by the next air reaction, as each of its programs was). The owner's
// word: doors give air under water. A player there makes one in a few seconds: planks of a log in the inventory's
// own grid, the carried crafting table set into the water beside it (a block placed under water takes the water's
// cell), the door crafted at the table (a door needs the 3 by 3 grid: 6 planks of one kind make 3), then the door's
// air (underwater.ts airFromDoor: placed where the bot stands, the eyes in its upper half until the air is full, dug
// again and carried on). The table is left standing and remembered: dug under water it takes five times as long (19 s
// by hand).
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { DOOR_PLANKS, canMakeDoor, carriedOf, doorMaking, knownTo } from "./doorPlan";
import { holdsWater } from "./breathing";
import { guarded, throwIfAborted, type ActionContext } from "./context";
import { craft, craftForLife } from "./crafting";
import { ActionError } from "./errors";
import { equipUnlocked } from "./items";
import { blockSight, eyesOf } from "./vanilla";
import { placeRefusal } from "./wayOut";
import { opensOnClick } from "./windows";

type BlockAt = (p: Vec3) => Block | null;

export interface TableCell {
  cell: Vec3;
  /** The solid block clicked, and the face of it toward the cell. */
  against: Vec3;
  face: Vec3;
}

const NEXT: Array<[number, number, number]> = [
  [0, -1, 0],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
  [0, 1, 0]
];

/**
 * Where a crafting table can go beside the bot in the water (pure): the cells of plain water beside its feet's and its
 * head's (not one its box is in, nor its way up out of the water: wayOut.ts placeRefusal), with a solid block to click
 * on beside them, at the feet's height first. Never a cell of air: an air cell beside is the way out (7i, wayOut.ts: no
 * station set down from the water onto the dry step out of it).
 */
export function tableCells(blockAt: BlockAt, feet: Vec3Like): TableCell[] {
  const f = new Vec3(Math.floor(feet.x), Math.floor(feet.y), Math.floor(feet.z));
  const out: Array<TableCell & { rank: number }> = [];
  for (const dy of [0, 1]) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const cell = f.offset(dx, dy, dz);
      const b = blockAt(cell);
      if (!b || b.name !== "water") continue;
      if (placeRefusal(blockAt, feet, cell)) continue;
      for (const [ox, oy, oz] of NEXT) {
        const at = cell.offset(ox, oy, oz);
        const a = blockAt(at);
        if (!a || a.boundingBox !== "block" || holdsWater(a) || opensOnClick(a.name)) continue;
        out.push({ cell, against: at, face: new Vec3(-ox, -oy, -oz), rank: dy });
        break;
      }
    }
  }
  return out.sort((a, b) => a.rank - b.rank).map(({ cell, against, face }) => ({ cell, against, face }));
}

/** A crafting table in reach and sight of the eyes, or null. */
function tableAtHand(bot: Bot): Block | null {
  const id = bot.registry.blocksByName.crafting_table?.id;
  if (id === undefined || typeof bot.findBlocks !== "function") return null;
  const eyes = eyesOf(bot);
  for (const p of bot.findBlocks({ matching: id, maxDistance: 5, count: 4 })) {
    if ("sight" in blockSight(bot.world, eyes, p)) return bot.blockAt(p);
  }
  return null;
}

/** The carried table set into a cell beside the bot (tableCells), the first the server takes; its cell, or null. */
async function setTableInWater(ctx: ActionContext): Promise<Vec3 | null> {
  const { bot } = ctx;
  const cells = tableCells((p) => bot.blockAt(p), bot.entity.position).slice(0, 4);
  let last = "";
  for (const { cell, against, face } of cells) {
    throwIfAborted(ctx);
    const block = bot.blockAt(against);
    if (!block) continue;
    try {
      await ctx.hand.run(async () => {
        await equipUnlocked(ctx, "crafting_table");
        await bot.lookAt(against.offset(0.5 + face.x * 0.5, 0.5 + face.y * 0.5, 0.5 + face.z * 0.5), true);
        await guarded(ctx, bot.placeBlock(block, face), { timeoutMs: 2500, what: "setting the crafting table into the water" });
      });
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      last = error instanceof Error ? error.message : String(error);
    }
    if (bot.blockAt(cell)?.name === "crafting_table") return cell;
  }
  if (cells.length === 0) throw new ActionError("cannot_place", "no cell beside the bot to set a crafting table into");
  throw new ActionError("cannot_place", `the crafting table did not go into the water beside the bot${last ? ` (${last})` : ""}`);
}

/**
 * Makes a door for air (doorMaking): the planks cut, a table (at hand, the one carried set into the water beside the
 * bot, or one made of 4 planks and set there), 3 doors crafted at it. What it did, or null when nothing carried makes
 * one; throws when a step failed (the caller's next way then).
 */
export async function makeDoorForAir(ctx: ActionContext): Promise<string | null> {
  const { bot } = ctx;
  throwIfAborted(ctx);
  // Nothing to make one of even with a table at hand: nothing looked at in the world.
  if (!canMakeDoor(bot, true)) return null;
  const atHand = tableAtHand(bot);
  const plan = doorMaking(carriedOf(bot), atHand !== null, knownTo(bot));
  if (!plan) return null;
  const t0 = Date.now();
  bot.clearControlStates();
  const words: string[] = [];
  if (plan.cut) {
    await craft(ctx, plan.planks, 4 * plan.cut.count);
    words.push(`${4 * plan.cut.count} ${plan.planks} of ${plan.cut.count} ${plan.cut.log}`);
  }
  let where = atHand ? `at the crafting table at (${atHand.position.x}, ${atHand.position.y}, ${atHand.position.z})` : "";
  if (!atHand) {
    if (plan.table === "made") {
      await craft(ctx, "crafting_table", 1);
      words.push("a crafting table of 4 planks");
    }
    const cell = await setTableInWater(ctx);
    if (!cell) return null;
    where = `at the crafting table ${plan.table === "made" ? "made" : "carried"}, set into the water at (${cell.x}, ${cell.y}, ${cell.z}) and left there`;
    try {
      ctx.report?.({ type: "placed", block: "crafting_table", position: { x: cell.x, y: cell.y, z: cell.z }, dimension: normalizeDimension(bot.game?.dimension) });
    } catch {
      // the report's trouble is not the door's
    }
  }
  // 19g5 (docs/phases/19g5.md, tableKit.ts body, the owner's word: "not for the air door", life first): no table a cut left fetched first.
  const made = await craftForLife(ctx, plan.door, 1);
  const seconds = ((Date.now() - t0) / 1000).toFixed(1);
  return `no door carried: made ${made.crafted.count} ${plan.door} of ${DOOR_PLANKS} ${plan.planks}${words.length > 0 ? ` (${words.join(", ")} first)` : ""} ${where}, in ${seconds} s`;
}
