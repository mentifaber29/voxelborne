// Round sea1 (docs/phases/sea1.md; seaStart.ts says the case and the owner's word): the acting half. A hole of the bot's own in
// the sea bed under open water, dug from a door's air and roofed, so that the bot stands dry under the bed and digs on from there.
// 1. Down to the door's cell on the bed beside the column (swim.ts goUnderWater, its own air stops), a full breath first.
// 2. No door carried: the owner's way, a crafting table set on the bed beside the bot and a door made at it (doorAir.ts
//    makeDoorForAir); the table is dug back from the door's air.
// 3. The door placed in the bot's cell, its panel on an edge along the way to the hole (underwater.ts airFromDoor with `cell`,
//    `across` and `leave`), so that it is never between the eyes and the hole: the eyes in the door's air, the air full.
// 4. From there, standing with the eyes in air (the dry speed: gravel by hand 0.9 s, where with the eyes in water it is 4.5 s),
//    the hole's cells dug top first; the helper set beside it (depth 2).
// 5. The door dug (by hand 4.5 s, the eyes still in its air; it comes back to the feet), into the hole (underwater.ts swimInto),
//    the roof set against the helper (or the hole's wall, depth 3), and the water under it runs off: no source over it any more.
// The air reflex is held back to its last points meanwhile (the swim's own air stops, as swim.ts diveInto holds it); a step that
// fails throws, the hold is let go, and the reflex takes the air from there.
import { Vec3 } from "vec3";
import type { Block } from "prismarine-block";
import { holdsWater } from "./breathing";
import { SEAL_BLOCKS } from "./caveSeal";
import { guarded, throwIfAborted, waitFor, type ActionContext } from "./context";
import { makeDoorForAir } from "./doorAir";
import { canMakeDoor } from "./doorPlan";
import { ActionError } from "./errors";
import { equipUnlocked } from "./items";
import { stopNavigation } from "./nav";
import type { SeaHole } from "./seaStart";
import { goUnderWater } from "./swim";
import { airFromDoor, doorsCarried, holdAirReflex, isDoor, swimInto } from "./underwater";

const at = (v: Vec3): string => `(${v.x}, ${v.y}, ${v.z})`;

/** The carried tool that digs the block fastest (a pickaxe for stone, a shovel for gravel), or null for the hand. */
function bestTool(bot: ActionContext["bot"], block: Block): string | null {
  let best: { name: string; ms: number } | null = null;
  for (const item of bot.inventory.items()) {
    if (!/_(pickaxe|shovel|axe)$/.test(item.name)) continue;
    const ms = block.digTime(item.type, false, false, false, [], bot.entity.effects);
    if (!best || ms < best.ms) best = { name: item.name, ms };
  }
  const hand = block.digTime(null, false, false, false, [], bot.entity.effects);
  return best && best.ms < hand ? best.name : null;
}

/** Digs the block at `cell` (nothing when it is no full block), standing where the bot is; throws with the server's or the rules' words. */
async function digCell(ctx: ActionContext, cell: Vec3, what: string): Promise<void> {
  const { bot } = ctx;
  const block = bot.blockAt(cell);
  if (!block || block.boundingBox !== "block") return;
  await ctx.hand.run(async () => {
    const tool = bestTool(bot, block);
    if (tool) await equipUnlocked(ctx, tool);
    stopNavigation(bot);
    await guarded(ctx, bot.dig(block, true), { timeoutMs: bot.digTime(block) + 5000, cancel: () => bot.stopDigging(), what: `digging the ${block.name} ${what}` });
  });
  const now = bot.blockAt(cell);
  if (now && now.boundingBox === "block") throw new ActionError("cannot_dig", `the ${block.name} at ${at(cell)} ${what} is still there`);
}

/** Sets a carried block into `into` against the block at `against` (its face toward `into`); throws when it does not go in. */
async function setBlock(ctx: ActionContext, fill: string, against: Vec3, into: Vec3, what: string): Promise<void> {
  const { bot } = ctx;
  const ref = bot.blockAt(against);
  if (!ref || ref.boundingBox !== "block") throw new ActionError("cannot_place", `${what}: no block to set it against at ${at(against)}`);
  const face = into.minus(against);
  await ctx.hand.run(async () => {
    await equipUnlocked(ctx, fill);
    await bot.lookAt(against.offset(0.5 + face.x * 0.5, 0.5 + face.y * 0.5, 0.5 + face.z * 0.5), true);
    await guarded(ctx, bot.placeBlock(ref, face), { timeoutMs: 4000, what });
  });
  const now = bot.blockAt(into);
  if (!now || now.boundingBox !== "block") throw new ActionError("cannot_place", `${what}: the ${fill} did not go into ${at(into)}`);
}

/** The eyes in the door's upper cell (the door's air). */
function eyesInDoor(ctx: ActionContext, door: Vec3): boolean {
  const p = ctx.bot.entity.position;
  return Math.floor(p.x) === door.x && Math.floor(p.z) === door.z && Math.floor(p.y + 1.62) === door.y + 1 && !holdsWater(ctx.bot.blockAt(p.offset(0, 1.62, 0).floored()));
}

function carried(ctx: ActionContext, name: string): number {
  return ctx.bot.inventory.items().filter((i) => i.name === name).reduce((n, i) => n + i.count, 0);
}

/**
 * A sea plant dug out, and its cell's water waited for: mineflayer ends a dig by its own clock and puts air in the cell of its
 * world, and the server's water comes ticks later (digConfirm.ts). Till then the cell is no plain water to the door's table
 * (doorAir.ts tableCells): the series' ninth trial without a door dug the kelp over the hole and found "no cell beside the bot".
 */
async function digPlant(ctx: ActionContext, plant: Block, what: string): Promise<void> {
  const { bot } = ctx;
  const cell = plant.position.clone();
  await ctx.hand.run(async () => {
    stopNavigation(bot);
    await guarded(ctx, bot.dig(plant, true), { timeoutMs: 3000, cancel: () => bot.stopDigging(), what: `digging the ${plant.name} ${what}` });
  });
  await waitFor(ctx, () => bot.blockAt(cell)?.name === "water", 1500, 50);
}

/**
 * The hole of the plan (seaStart.ts seaHolePlan) made, the bot in it, dry, under its roof. Returns what it did, in words;
 * throws (an ActionError) when a step failed, the bot then wherever that step left it.
 */
export async function holeAtSeaBed(ctx: ActionContext, plan: SeaHole): Promise<string[]> {
  const { bot } = ctx;
  const words: string[] = [];
  const fill = SEAL_BLOCKS.find((n) => carried(ctx, n) >= (plan.helper ? 2 : 1));
  if (!fill) throw new ActionError("missing_item", `the hole in the sea bed is roofed with a block${plan.helper ? " set against a helper block (2 in all)" : ""}: carry cobblestone, dirt or stone`);
  if (doorsCarried(bot) === 0 && !canMakeDoor(bot, false)) throw new ActionError("missing_item", "a door on the sea bed is the air for the hole: carry a door, or 6 planks and a crafting table (or the logs for them)");
  holdAirReflex(bot, true);
  try {
    const t0 = Date.now();
    // 1. A full breath at the surface, then down to the door's cell.
    if (!holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored())) && (bot.oxygenLevel ?? 20) < 19) {
      bot.clearControlStates();
      bot.setControlState("jump", true);
      await waitFor(ctx, () => (bot.oxygenLevel ?? 20) >= 19, 6000, 100);
      bot.clearControlStates();
    }
    const there = bot.entity.position.floored().equals(plan.door);
    if (!there) {
      const down = await goUnderWater(ctx, { x: plan.door.x + 0.5, y: plan.door.y, z: plan.door.z + 0.5 }, { range: 0.8, way: "swim", oneWay: true });
      if (down.air.length > 0) words.push(...down.air);
      words.push(`down to the bed at ${at(plan.door)} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    }
    throwIfAborted(ctx);
    // Seagrass or kelp in the door's cells and over the hole: dug out first (broken at a touch, under water too); the server keeps
    // a plant under a door, and a door's table goes into plain water only.
    for (const cell of plan.plants.filter((c) => !plan.helper || !c.equals(plan.helper))) {
      const b = bot.blockAt(cell);
      if (!b || !/seagrass|kelp/.test(b.name)) continue;
      await digPlant(ctx, b, "out of the door's cell");
      words.push(`dug the ${b.name} out of ${at(cell)}`);
    }
    // 2. No door: made at a table set on the bed (the owner's way); the table dug back from the door's air.
    let table: Vec3 | null = null;
    if (doorsCarried(bot) === 0) {
      const made = await makeDoorForAir(ctx);
      if (!made || doorsCarried(bot) === 0) throw new ActionError("missing_item", `no door made on the sea bed${made ? `: ${made}` : ""}`);
      words.push(made);
      const m = /set into the water at \((-?\d+), (-?\d+), (-?\d+)\)/.exec(made);
      if (m) table = new Vec3(Number(m[1]), Number(m[2]), Number(m[3]));
    }
    // 3. The door in the bot's cell, its panel along the way to the hole, its air.
    const door = await airFromDoor(ctx, { leave: true, cell: plan.door, across: [0 - plan.side[0], 0 - plan.side[1]] });
    words.push(door.text);
    const doorBlock = bot.blockAt(plan.door);
    if (!doorBlock || !isDoor(doorBlock.name)) throw new ActionError("cannot_place", `no door stands at ${at(plan.door)} on the sea bed: ${door.text}`);
    const doorItem = doorBlock.name;
    const props = doorBlock.getProperties() as { facing?: string; open?: boolean; hinge?: string };
    words.push(`the door faces ${props.facing}${props.open ? ", open" : ""} (hinge ${props.hinge})`);
    if (!eyesInDoor(ctx, plan.door)) throw new ActionError("failed", `the eyes are not in the door's air at ${at(plan.door)}: ${door.text}`);
    if (table && bot.blockAt(table)?.name === "crafting_table") {
      try {
        await digCell(ctx, table, "set on the bed, from the door's air");
        words.push(`the crafting table at ${at(table)} dug back from the door's air`);
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        words.push(`the crafting table at ${at(table)} left there (${error instanceof Error ? error.message.slice(0, 120) : String(error)})`);
      }
    }
    // 4. The hole, top first, from the door's air; the helper beside it.
    const t1 = Date.now();
    for (const cell of plan.hole) {
      throwIfAborted(ctx);
      if (!eyesInDoor(ctx, plan.door)) throw new ActionError("failed", `the eyes left the door's air at ${at(plan.door)} while the hole was dug`);
      await digCell(ctx, cell, "for the hole, from the door's air");
    }
    words.push(`dug the hole ${plan.hole.length} deep at ${at(plan.hole[0])} from the door's air in ${((Date.now() - t1) / 1000).toFixed(1)} s`);
    if (plan.helper) {
      const weed = bot.blockAt(plan.helper);
      if (weed && /seagrass|kelp/.test(weed.name)) await digPlant(ctx, weed, "out of the helper's cell");
      await setBlock(ctx, fill, plan.helper.offset(0, -1, 0), plan.helper, `setting the ${fill} beside the hole for its roof`);
      words.push(`set the helper ${fill} at ${at(plan.helper)}`);
    }
    // 5. The door dug (the eyes in its air), into the hole, the roof, the water under it gone.
    const doors = doorsCarried(bot);
    await ctx.hand.run(async () => {
      const axe = bot.inventory.items().find((i) => /_axe$/.test(i.name));
      if (axe) await equipUnlocked(ctx, axe.name);
      const block = bot.blockAt(plan.door);
      if (!block || !isDoor(block.name)) return;
      stopNavigation(bot);
      await guarded(ctx, bot.dig(block, true), { timeoutMs: bot.digTime(block) + 5000, what: `digging the ${doorItem}`, cancel: () => bot.stopDigging() });
    });
    const back = await waitFor(ctx, () => doorsCarried(bot) > doors, 2500, 50);
    words.push(`dug the door${back ? " and took it back" : " (not taken back)"}`);
    const t2 = Date.now();
    if (!(await swimInto(ctx, plan.bottom, 5000))) {
      const p = bot.entity.position;
      throw new ActionError("stuck", `not into the hole at ${at(plan.bottom)}: at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`);
    }
    bot.clearControlStates();
    await waitFor(ctx, () => bot.entity.onGround, 1000, 50);
    await setBlock(ctx, fill, plan.against, plan.roof, `roofing the hole with ${fill}`);
    const dry = (dy: number): boolean => !holdsWater(bot.blockAt(bot.entity.position.offset(0, dy, 0).floored()));
    const dried = await waitFor(ctx, () => dry(0.1) && dry(1.62), 6000, 100);
    words.push(`into the hole and roofed it at ${at(plan.roof)} against ${at(plan.against)}${dried ? ", the water ran off" : ", the water still in it"} (${((Date.now() - t2) / 1000).toFixed(1)} s in the water, the air ${bot.oxygenLevel}/20)`);
    if (!dried) throw new ActionError("failed", `the hole at ${at(plan.bottom)} is roofed but not dry`);
    return words;
  } catch (error) {
    // What was done before the step that failed goes with its words.
    if (error instanceof ActionError && words.length > 0) throw new ActionError(error.code, `${error.message} (done before: ${words.join("; ").slice(0, 500)})`);
    throw error;
  } finally {
    holdAirReflex(bot, false);
    bot.clearControlStates();
  }
}
