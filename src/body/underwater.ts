// Air under water (phase 4o, part B). The game's rules, measured on the 1.21.11 server (4o.md, A):
// - A player's air is 300 ticks (the client's 20 points, 15 ticks each): 15 s with the eyes in water,
//   then 2 health a second.
// - A door placed under water holds no water in either of its cells (oak and iron alike), nor does a
//   fence gate or a bed; trapdoors, signs, fences, panes, slabs and lanterns are waterlogged. With
//   the eyes in a door's upper cell the air comes back at 4 ticks a tick: from 4/20 to 20/20 in 3 s.
// - A door can be placed in the cell the bot stands in (its panel is at the cell's edge), and dug from
//   inside, the eyes in air: 0.75 s with an iron axe; the item comes back to the feet within a second.
// - The bot sinks at 0.5 b/s, rises at 3.5 b/s with jump held, swims across at 1.9 b/s; sneaking
//   (shift) swims down, as the game's client does it (below).
// 21e2 (docs/phases/21e2.md, z21d at 55.3 min): a door stands only on a block whose top is full (the game's sturdy top
// face). A door's own half, a lower slab, a fence, a pane, a carpet, a lower or open trapdoor or leaves
// are no floor for one; the server refuses the door there (measured: doorOnDoor21e2.itest.ts, case rule). z21d's air
// reaction took the upper half of a door it had left standing in the flooded cave for a floor (its box is a block's), sank
// into the open door's cell, and the server refused the door at 8 of 20 air: 13 s and 12 health lost, the next reaction at
// -1 of 20 (doorSupportKnobs).
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { AIR_MARGIN_S, airNeeded, breatheWithoutDoor, diggableForAir, digUnderWater, drowningSeconds, heldForAir, openingFromBelow, pocketBreath, wayBack } from "./airPocket";
import { canMakeDoor, DOOR_MAKING_S } from "./doorPlan";
import { eyesInWater, eyeWater, holdsWater, leaveDownwardColumn } from "./breathing";
import { guarded, sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { equipUnlocked } from "./items";
import { duckFirst, shortAir, watchedSwim } from "./shortAir";
import { stopNavigation } from "./nav";
import { reactingOf } from "./reacting";
import { sprintOn } from "./sprintPacket";
import { airPushOver, poseInWater, swimFastKnobs, waterTickVelocity, type TickStart } from "./swimFast";

/** The game's air in ticks, and per point of the client's 0 to 20. */
export const AIR_TICKS = 300;
export const TICKS_PER_AIR_POINT = 15;
/** Seconds of air left at this many points (0 to 20). */
export function airSeconds(oxygen: number): number {
  return (Math.max(0, oxygen) * TICKS_PER_AIR_POINT) / 20;
}

/**
 * Measured (4o, A), blocks a second. Not swimming (no sprint, or at the surface): across 1.9 (shift
 * held 0.6), up with jump 3.5, down with shift 4.5, sinking 0.5. Swimming (sprinting under water, the
 * game's swimming pose): across 3.9, and at once down 4.5 looking 45° down or up 3.4 looking 45° up.
 */
export const SWIM_UP = 3.5;
export const SWIM_DOWN = 4.5;
export const SWIM_ACROSS = 1.9;
export const SPRINT_SWIM = 3.8;
export const SINK = 0.5;

/** A swim that takes its own air stops (swim.ts) holds the reflex back to the last few points. */
const takingAir = new WeakMap<Bot, number>();
export function holdAirReflex(bot: Bot, on: boolean): void {
  if (on) takingAir.set(bot, (takingAir.get(bot) ?? 0) + 1);
  else takingAir.set(bot, Math.max(0, (takingAir.get(bot) ?? 0) - 1));
}

/** Any door: oak, spruce, iron, copper. A door placed under water holds no water. */
export function isDoor(name: string): boolean {
  return /_door$/.test(name);
}

export function doorsIn(inventory: Record<string, number>): number {
  return Object.entries(inventory).reduce((n, [name, count]) => (isDoor(name) ? n + count : n), 0);
}

function doorsOf(bot: Bot): Array<{ name: string; count: number }> {
  return bot.inventory.items().filter((i) => isDoor(i.name));
}

export function doorsCarried(bot: Bot): number {
  return doorsOf(bot).reduce((n, i) => n + i.count, 0);
}

/**
 * For the observation: what the doors carried are worth under water. Empty without doors, so a bot
 * without them reads what it read before (4o).
 */
export function airStopsLine(inventory: Record<string, number>): string {
  const n = doorsIn(inventory);
  if (n === 0) return "";
  return `Air under water: ${n} door${n === 1 ? "" : "s"} carried. A door placed under water holds no water: with the eyes in it the air is full again in 3 s, and dug again (under a second with an axe) it is carried on, so even one gives a breath at every stop; the air reflex places one when the surface is out of reach.`;
}

/** Water straight up from the eyes: the cells to air, and whether air (open) or a ceiling ends it. */
export function waterAbove(blockAt: (p: Vec3) => Block | null, eye: Vec3Like): { cells: number; open: boolean } {
  const start = new Vec3(Math.floor(eye.x), Math.floor(eye.y), Math.floor(eye.z));
  for (let dy = 0; dy <= 64; dy++) {
    const b = blockAt(start.offset(0, dy, 0));
    if (!b) return { cells: dy, open: true };
    if (holdsWater(b) && b.boundingBox === "empty") continue;
    return { cells: dy, open: b.boundingBox === "empty" };
  }
  return { cells: 64, open: false };
}

/** 5s: falling water (level 8 and up) in the column from the eyes up, within 8 cells: a waterfall the swim does not get up through. */
export function fallingWaterAbove(blockAt: (p: Vec3) => Block | null, eye: Vec3Like): boolean {
  const start = new Vec3(Math.floor(eye.x), Math.floor(eye.y), Math.floor(eye.z));
  for (let dy = 0; dy <= 8; dy++) {
    const b = blockAt(start.offset(0, dy, 0));
    if (!b || !holdsWater(b)) return false;
    const level = Number((b.getProperties?.() as { level?: number | string } | undefined)?.level ?? 0);
    if (b.name === "water" && level >= 8) return true;
  }
  return false;
}

/** Seconds to air straight up, swimming; null under a ceiling. */
export function secondsToAir(bot: Bot): number | null {
  const eye = bot.entity.position.offset(0, 1.62, 0);
  const above = waterAbove((p) => bot.blockAt(p), eye);
  if (!above.open) return null;
  // The eyes clear the water about half a block above the last water cell's floor.
  return Math.max(0, above.cells - (eye.y - Math.floor(eye.y)) + 0.3) / SWIM_UP;
}

/** 8a: a door's placing and the eyes into it after its making (airFromDoor: onto the floor, the place, a tick). */
const DOOR_PLACING_S = 1.5;
const doorNeedCache = new WeakMap<Bot, { at: number; x: number; y: number; z: number; need: number | null }>();

/**
 * 8a: the air (in seconds) that making a door and breathing in it needs (doorAir.ts), with the margin; null when none
 * can be made of what is carried or none could stand here. Kept for a quarter second (the reflex asks every tick).
 */
export function doorMakingNeed(bot: Bot): number | null {
  const p = bot.entity.position;
  const now = Date.now();
  const cached = doorNeedCache.get(bot);
  if (cached && now - cached.at < 250 && Math.hypot(cached.x - p.x, cached.y - p.y, cached.z - p.z) < 0.5) return cached.need;
  const can = doorsCarried(bot) === 0 && canMakeDoor(bot) && doorSpot((q) => bot.blockAt(q), p, doorReach(bot.oxygenLevel ?? 20)) !== null;
  const need = can ? DOOR_MAKING_S + DOOR_PLACING_S + AIR_MARGIN_S : null;
  doorNeedCache.set(bot, { at: now, x: p.x, y: p.y, z: p.z, need });
  return need;
}

/**
 * The air reflex's trigger (the eyes in water). Without doors in open water it is what it was before
 * 4o: the air at `drowningAt` or below. Without doors under a ceiling (4o2), as soon as the air left
 * is what the way to air needs (back along the trail, or a pocket dug at the under-water speed with
 * the tool carried). With doors carried and the surface out of reach in the air left, two points
 * earlier, for the time to get down onto something to stand the door on.
 */
export function airRunningOut(bot: Bot, drowningAt: number): boolean {
  const oxygen = bot.oxygenLevel ?? 20;
  if (doorsCarried(bot) === 0) {
    if (oxygen <= drowningAt) return true;
    if (oxygen >= 20 || secondsToAir(bot) !== null || (takingAir.get(bot) ?? 0) > 0) return false;
    // 8a: a door the reaction can make of what is carried (doorAir.ts) is a way too: in time for its making.
    const ways = airNeeded(bot);
    const door = doorMakingNeed(bot);
    const need = ways === null ? door : door === null ? ways : Math.max(ways, door);
    return need !== null && airSeconds(oxygen) <= need;
  }
  if (oxygen <= drowningAt) return true;
  // A swim taking its own air stops with doors: not the early trigger, the usual one still (4o: a
  // far ocean r3 run drowned in its flooded shaft with the reflex held to 3 of 20 while the swim was stuck).
  if ((takingAir.get(bot) ?? 0) > 0) return false;
  if (oxygen > drowningAt + 2) return false;
  const up = secondsToAir(bot);
  return up === null || up + 1 >= airSeconds(oxygen);
}

/**
 * The air reflex's way to air. Without doors, or with the surface near enough, `swimUp` as before
 * 4o; else air from a door placed where the bot is, and `swimUp` only if no door could go anywhere.
 */
export async function breatheUnderWater(ctx: ActionContext, swimUp: () => Promise<string>): Promise<string> {
  try {
    return await airReaction(ctx, swimUp);
  } finally {
    // 10s: the hold on the reaction's time limit (a door's rest and the way out) ends with the reaction's way.
    releaseDoorHold(ctx.bot);
  }
}

async function airReaction(ctx: ActionContext, swimUp: () => Promise<string>): Promise<string> {
  const { bot } = ctx;
  const { caughtAtEdge } = await import("./swim");
  // 8h: in a bubble column over magma, out of it sideways before anything: it pulls the bot down faster than any way up
  // lifts it (2.9 a second with jump held, measured; z2f-s2's column took the bot 8 down before the swim's plan got it
  // out), and every way below starts from where the bot is.
  const sideways = await leaveDownwardColumn(ctx);
  // A door carried, or one left standing for air close by (a breath cut short): breathed in, below.
  let doors = doorsCarried(bot) > 0 || leftDoorNear(bot) !== null;
  const falling = fallingWaterAbove((p) => bot.blockAt(p), bot.entity.position.offset(0, 1.62, 0));
  // 6i: the box off its cell's middle under the edge of a block over a cell beside (a bridge laid in
  // the water's top row, a ceiling's corner): the swim straight up presses the head against it.
  const caught = caughtAtEdge((p) => bot.blockAt(p), bot.entity.position);
  const up = secondsToAir(bot);
  // Open water over the whole box: up, as before (with doors, when the surface is within the air and
  // a second to spare). 5s: but water falling down the column over the head (a shaft opened into a lake
  // or a flooded cave over it) is no way up: in a hole of the bot's own a block over the head stops it,
  // and the water under it runs off (below).
  if (up !== null && !falling && !caught && (!doors || up + 1 < airSeconds(bot.oxygenLevel ?? 20))) return sideways ? `${sideways}; ${await swimUp()}` : swimUp();
  const notes: string[] = sideways ? [sideways] : [];
  const said = (out: string): string => (notes.length > 0 ? `${notes.join("; ")}; ${out}` : out);
  // 11q: water falling down the column over the head in a hole of the bot's own: the block over the head first, doors or
  // not (below it came only when no door went in). z11a-s7, 50.2 to 88.7 min: goTo's opening let an aquifer's pocket down
  // the one-wide shaft; with 3 doors each of the 42 air reactions took the door's breath and left the water coming, until
  // the model's own cobblestone over the head (88.7) dried the shaft in seconds.
  let sealTried = false;
  if (sealsFirst((p) => bot.blockAt(p), bot.entity.position)) {
    sealTried = true;
    const sealed = await sealOverHead(ctx).catch((error: unknown) => {
      if (ctx.signal.aborted) throw error;
      return null;
    });
    if (sealed && !eyesInWater(bot)) return said(sealed);
    if (sealed) notes.push(`${sealed}, no air from it`);
  }
  // 6i: the nearest air by the swim's plan first when it is quick, doors or not: round a block over the
  // head, out from under a bridge's edge, to a cave's pocket or the stair a few cells off (it ends the
  // trouble; a door or a pocket only puts it off). Before, with doors the door was the only way tried,
  // then the swim straight up or the pathfinder's way back, which makes no move up or down in water:
  // 9 of the 10 drownings of the z1 and p1 runs of 2026-11-20, every one with air a few cells off.
  // Open water over the whole box: the nearest air is straight up, nothing to plan.
  const open = up !== null && !caught;
  // 6w: the swim watched (stopped where it is once caught under a lip), then the short way for the whole box;
  // the short way first when it ducks under a lip (down, then across under it: the swim's follower presses its head there).
  // 8a: also with open water over the box when it falls (z2b-s3: a sheet of falling water two cells high down a cave's
  // wall, the cave's air one step aside): the swim straight up is not the way there (5s, below), and before, neither it
  // nor these ways were taken; the ways for a flooded cave were, nine times, and the bot drowned a step from the air.
  // The short way first there: along the floor to the air beside, not up the falling water.
  const quickWays = async (): Promise<string | null> => (open && !falling ? null : duckFirst(bot) || falling ? ((await shortAir(ctx)) ?? (await nearestAir(ctx, QUICK_AIR_S))) : ((await nearestAir(ctx, QUICK_AIR_S)) ?? (await shortAir(ctx))));
  // 10s: the air at the reflex's usual start or under (DOOR_FIRST_AIR) with a door at hand (one left standing beside, or
  // one carried and its spot where the bot is or beside): the door's air first, the swims after it only if it gave none.
  // z10l-s6's second air reaction (0 air, health 7.3) and the door drill: the short way to the bank's air 9 cells off took
  // 4 s, 4 hurts, dead on the way, the door one block off.
  const doorFirst = doors && doorAtHand(bot);
  if (!doorFirst) {
    const quick = await quickWays();
    if (quick) return said(quick);
  }
  // 8a: no door carried and none left near: one made of the planks (or logs) and the table carried (doorAir.ts),
  // where a door can stand, then its air as with one carried (the owner's word: doors give air under water).
  if (!doors && doorSpot((p) => bot.blockAt(p), bot.entity.position, doorReach(bot.oxygenLevel ?? 20)) !== null) {
    const { makeDoorForAir } = await import("./doorAir");
    const made = await makeDoorForAir(ctx).catch((error: unknown) => {
      if (ctx.signal.aborted) throw error;
      notes.push(`no door made (${error instanceof Error ? error.message : String(error)})`);
      return null;
    });
    if (made) {
      notes.push(made);
      doors = doorsCarried(bot) > 0;
    }
  }
  if (doors) {
    // 6i: the door's floor looked for as far down as the air lasts for (doorReach). 10s: under a ceiling (the sea's ice),
    // the opening over the door dug from its air, and after it the way out from under, not the program's way back under.
    const ceiling = up === null;
    const door: DoorAir = await airFromDoor(ctx, { deep: true, reflex: { opening: ceiling } }).catch((error: unknown) => {
      if (ctx.signal.aborted) throw error;
      return { breathed: false, text: `no door placed (${error instanceof Error ? error.message : String(error)})` };
    });
    if (door.breathed && ceiling && eyesInWater(bot)) {
      const out = await outFromUnder(ctx, door.at ? new Vec3(door.at.x, door.at.y, door.at.z) : undefined);
      return said(`${door.text}; ${out ?? "no way out from under the ceiling within the full breath (none dug, no air within 10 s, the way back too far)"}`);
    }
    if (door.breathed) return said(door.text);
    notes.push(door.text);
    if (doorFirst) {
      const quick = await quickWays();
      if (quick) return said(quick);
    }
    // No door went in: the surface within the air left (and 2 s of the hurt after), over the whole box: up.
    const upNow = secondsToAir(bot);
    if (upNow !== null && !falling && !caughtAtEdge((p) => bot.blockAt(p), bot.entity.position) && upNow <= airSeconds(bot.oxygenLevel ?? 20) + 2) return said(await swimUp());
  }
  // In a hole of its own (a shaft into a sea bed, or one dug up into falling water), a block over the
  // head: the water under it runs off in a second. Only when it gave air (a shaft of still water keeps
  // its own sources: then the ways below).
  const sealed = sealTried
    ? null
    : await sealOverHead(ctx).catch((error: unknown) => {
        if (ctx.signal.aborted) throw error;
        return null;
      });
  if (sealed && !eyesInWater(bot)) return said(sealed);
  if (sealed) notes.push(`${sealed}, no air from it`);
  // Open water over the whole box (a door refused on a sea bed): up, as before (4o2: in open water nothing else).
  if (open && !falling) return said(await swimUp());
  // Back along the trail, a pocket dug, or the nearest air further off (4o2, 5s; airPocket.ts).
  const out = await breatheWithoutDoor(ctx, (to) => swimBackTo(ctx, to));
  // 6w: the short way from where the ways left the bot, before the swim straight up.
  return said(out ?? (await shortAir(ctx)) ?? (await swimUp()));
}

/** 6i: a swim to the nearest air this short is taken first by the air reflex, doors or not. */
const QUICK_AIR_S = 4;

/**
 * 10s: the air at or under this (4.5 s of it, the reflex's usual start) with a door at hand: the door before any swim. With
 * doors under a ceiling the reflex starts at 8 (airRunningOut), and there the quick swims come first as before (6i); at 6
 * or less (a reaction held it, z10l-s6's flight under the ice) a swim of 8 cells along the bank took 10 s and 6 to 7 hurts
 * in the entry drill, the door at hand 1 to 2 s.
 */
export const DOOR_FIRST_AIR = 6;

/**
 * 10s: a door at hand with the air low (DOOR_FIRST_AIR or less): one left standing for air within 2, or one carried with
 * its spot (doorSpot) in the bot's own column or beside, its floor within 1.5 of the feet.
 */
export function doorAtHand(bot: Bot): boolean {
  if ((bot.oxygenLevel ?? 20) > DOOR_FIRST_AIR) return false;
  if (leftDoorNear(bot, 2) !== null) return true;
  if (doorsCarried(bot) === 0) return false;
  const p = bot.entity.position;
  const spot = doorSpot((q) => bot.blockAt(q), p, 1.5);
  return !!spot && Math.hypot(spot.cell.x + 0.5 - p.x, spot.cell.y - p.y, spot.cell.z + 0.5 - p.z) <= 1.6;
}

/** The swim to the nearest air within `limit` seconds and the air left (2 s of hurt allowed after); null when there is none. */
async function nearestAir(ctx: ActionContext, limit: number): Promise<string | null> {
  const { bot } = ctx;
  const max = Math.min(limit, airSeconds(bot.oxygenLevel ?? 20) + 2);
  const { swimToNearestAir } = await import("./swim");
  try {
    // 6w: watched; caught on the way (A: 9.3 s against a lip) it gives up there, for the next way.
    return await watchedSwim(ctx, (max + SWIM_OVERRUN_S) * 1000, (c) => swimToNearestAir(c, max));
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    return null;
  }
}

/** 6w: a swim to air may take this much longer than its plan's time before it is stopped. */
const SWIM_OVERRUN_S = 3;

/**
 * `mc.breathe()`: a door's air (a door carried, or one left standing close by); without a door
 * (4o2), the way to air a player takes there: back to the last air if near, else a pocket dug (into
 * the ceiling, a wall, or the floor and sealed).
 */
export async function breathe(ctx: ActionContext): Promise<DoorAir> {
  const { bot } = ctx;
  // 6i: nothing at full air (6f a1: "air from a door at (13239, 54, 2766): 20/20 to 20/20 in 0 s; it
  // stays there", the door left on the sea bed).
  if (!eyesInWater(bot)) return { breathed: false, text: "the eyes are not under water: nothing to do" };
  if ((bot.oxygenLevel ?? 20) >= 19) return { breathed: false, text: `the air is full (${bot.oxygenLevel}/20): nothing to do` };
  let door: DoorAir | null = null;
  if (doorsCarried(bot) > 0 || leftDoorNear(bot)) {
    door = await airFromDoor(ctx, { deep: true });
    if (door.breathed) return door;
  }
  // 6i: no door went in (no block to stand it on within 2, or the server refused it): the ways without
  // one, as the air reflex has them (5m3 i's third death: "no door placed: nothing solid to stand one on
  // within 2 blocks", returned to the program at 6/20 with the stair's air a block off).
  const quick = (await nearestAir(ctx, QUICK_AIR_S)) ?? (await shortAir(ctx));
  if (quick) return { breathed: true, text: door ? `${door.text}; ${quick}` : quick };
  // 8a: no door carried and no quick air: one made of the planks (or logs) and the table carried, where a door can
  // stand (doorAir.ts), and its air.
  if (!door && doorSpot((p) => bot.blockAt(p), bot.entity.position, doorReach(bot.oxygenLevel ?? 20)) !== null) {
    const { makeDoorForAir } = await import("./doorAir");
    const made = await makeDoorForAir(ctx).catch((error: unknown) => {
      if (ctx.signal.aborted) throw error;
      return `no door made (${error instanceof Error ? error.message : String(error)})`;
    });
    if (made && doorsCarried(bot) > 0) {
      const fromMade = await airFromDoor(ctx, { deep: true });
      door = { ...fromMade, text: `${made}; ${fromMade.text}` };
      if (door.breathed) return door;
    } else if (made) door = { breathed: false, text: made };
  }
  const out = await breatheWithoutDoor(ctx, (to) => swimBackTo(ctx, to));
  if (out) return { breathed: true, text: door ? `${door.text}; ${out}` : out };
  if (door) return door;
  return { breathed: false, text: "no door carried, and no way to air here that the air left lasts for (back to the last air, or a pocket dug into the ceiling, a wall or the floor with the tool carried)" };
}

/** Back to a point of air by the swim's own plan (the pathfinder makes no move up or down in water). */
async function swimBackTo(ctx: ActionContext, to: Vec3Like): Promise<boolean> {
  const { goUnderWater } = await import("./swim");
  try {
    // 6w: watched as the swim to air (A's way back pressed against the lip until the reaction's time was up).
    // 8h: the air reaction's way: the follower's box line and lane (swim.ts followSwim's `forAir`).
    await watchedSwim(ctx, 15000, (c) => goUnderWater(c, to, { range: 1.2, way: "swim", oneWay: true, timeoutMs: 15000, forAir: true }));
  } catch (error) {
    if (ctx.signal.aborted) throw error;
  }
  // 6w: caught on the way (z1l-open B, 63.5 min: up the trail under the sea's ice, its hole a cell aside): the short
  // way from there, before the next way.
  if (eyesInWater(ctx.bot)) await shortAir(ctx);
  return !eyesInWater(ctx.bot);
}

/** Blocks for a seal over the head. */
const SEAL_BLOCKS = new Set(["cobblestone", "dirt", "stone", "cobbled_deepslate", "netherrack", "end_stone", "andesite", "diorite", "granite", "sandstone", "oak_planks"]);

/**
 * In a hole of the bot's own (solid on all four sides at the head), a carried block over the head:
 * the water left under it has no source and runs off in about a second (4o.md, A), and the air comes
 * back there. Null when that is not the place or no block is carried.
 */
export async function sealOverHead(ctx: ActionContext): Promise<string | null> {
  const { bot } = ctx;
  const spot = sealSpot((p) => bot.blockAt(p), bot.entity.position.offset(0, 1.62, 0));
  if (!spot) return null;
  const { over, side } = spot;
  const fill = bot.inventory.items().find((i) => SEAL_BLOCKS.has(i.name));
  if (!fill) return null;
  const against = bot.blockAt(over.offset(side[0], 0, side[1]));
  if (!against) return null;
  await ctx.hand.run(async () => {
    await equipUnlocked(ctx, fill.name);
    await bot.lookAt(over.offset(0.5 + side[0] * 0.45, 0.5, 0.5 + side[1] * 0.45), true);
    await guarded(ctx, bot.placeBlock(against, new Vec3(-side[0], 0, -side[1])), { timeoutMs: 3000, what: `sealing with ${fill.name}` });
  });
  const dry = (dy: number): boolean => !holdsWater(bot.blockAt(bot.entity.position.offset(0, dy, 0).floored()));
  await waitFor(ctx, () => dry(0.1) && dry(1.62), 3000, 50);
  const before = bot.oxygenLevel ?? 20;
  await waitFor(ctx, () => (bot.oxygenLevel ?? 20) >= 19, 5000, 100);
  return `sealed the hole over the head with ${fill.name} at (${over.x}, ${over.y}, ${over.z}); the water ran off, the air ${before} to ${bot.oxygenLevel}/20`;
}

/**
 * The cell over the head a seal goes into (pure), in a hole of the bot's own: solid on all four sides at the head, water
 * in the cell over it, and a solid side there to set the block against (the side's offset). Null otherwise.
 */
export function sealSpot(blockAt: (p: Vec3) => Block | null, eye: Vec3Like): { over: Vec3; side: [number, number] } | null {
  const head = new Vec3(Math.floor(eye.x), Math.floor(eye.y), Math.floor(eye.z));
  const over = head.offset(0, 1, 0);
  const sides: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const solidAt = (p: Vec3): boolean => solidBlock(blockAt(p));
  if (!sides.every(([dx, dz]) => solidAt(head.offset(dx, 0, dz)))) return null;
  if (!holdsWater(blockAt(over))) return null;
  const side = sides.find(([dx, dz]) => solidAt(over.offset(dx, 0, dz)));
  return side ? { over, side } : null;
}

/**
 * 11q (pure): the air reaction seals the hole over the head before any door or swim: water falling down the column over
 * the eyes (fallingWaterAbove) in a hole of the bot's own (sealSpot), the bot on its floor (a solid block under the feet's
 * cell, the feet within half a block of its top: the water under the block has no source and runs off, and a bot higher up
 * a shaft would fall down it as it does).
 */
export function sealsFirst(blockAt: (p: Vec3) => Block | null, feet: Vec3Like): boolean {
  const eye = { x: feet.x, y: feet.y + 1.62, z: feet.z };
  const cell = new Vec3(Math.floor(feet.x), Math.floor(feet.y), Math.floor(feet.z));
  if (!solidBlock(blockAt(cell.offset(0, -1, 0))) || feet.y - cell.y > 0.5) return false;
  return fallingWaterAbove(blockAt, eye) && sealSpot(blockAt, eye) !== null;
}

/** A block for a seal's walls and its face to set against (11q, as before 21e2): a block's box, no water in it, no magma. */
function solidBlock(b: Block | null): boolean {
  return !!b && b.boundingBox === "block" && !holdsWater(b) && b.name !== "magma_block";
}

/**
 * 21e2 (docs/phases/21e2.md): the door's floor read as the game reads it (`sturdy`, default on; DOOR_SUPPORT21E2=off: the
 * line, any block's box). z21d at 55.3 min: in the flooded cave the air reaction's door spot was the cell over a door the bot
 * had left standing (its upper half's box is a block's), the bot sank into the open door's cell beside its panel, and the
 * server refused the door ("the block is still water") after 13 s of the reaction, the air from 8 to 0 and the health from
 * 20 to 8; the next reaction began at -1 of 20 and breathed at a spot beside only at health 2.
 */
export const doorSupportKnobs = { sturdy: (process.env.DOOR_SUPPORT21E2 ?? "on").trim().toLowerCase() !== "off" };

/** 21e2: blocks whose box is lower than a block's but whose top the game takes as full (their support shape is a whole block). */
const FULL_TOP_LOW_BOX = new Set(["soul_sand", "mud"]);
/** 21e2: blocks whose box is a whole block but whose top the game takes as no support (leaves: their support shape is empty). */
const NO_TOP_FULL_BOX = /_leaves$/;
const TOP_EPS = 1e-6;

/**
 * 21e2 (pure): the block's top face is full (the game's sturdy face up, what a door stands on): its collision boxes that reach
 * the top cover the whole square there. A door's half, a trapdoor, a lower slab, a fence, a wall, a pane, bars, a carpet, a
 * lantern, a chest are not; soul sand and mud are, leaves are not (the game's own support shapes). A block without boxes known
 * (a test's plain block) is a full cube, as `breathing.ts blockInBox` takes it; one with none (an open fence gate) is no floor.
 */
export function sturdyTop(b: { name: string; boundingBox: string; shapes?: number[][] } | null): boolean {
  if (!b || b.boundingBox !== "block") return false;
  if (FULL_TOP_LOW_BOX.has(b.name)) return true;
  if (NO_TOP_FULL_BOX.test(b.name)) return false;
  if (!b.shapes) return true;
  const top = b.shapes.filter((s) => s[4] >= 1 - TOP_EPS);
  if (top.some((s) => s[0] <= TOP_EPS && s[2] <= TOP_EPS && s[3] >= 1 - TOP_EPS && s[5] >= 1 - TOP_EPS)) return true;
  if (top.length < 2) return false;
  // Several boxes together (an upside-down stair): the middle of every sixteenth of the square under one of them.
  for (let i = 0; i < 16; i++) {
    for (let j = 0; j < 16; j++) {
      const x = (i + 0.5) / 16;
      const z = (j + 0.5) / 16;
      if (!top.some((s) => s[0] <= x && x <= s[3] && s[2] <= z && z <= s[5])) return false;
    }
  }
  return true;
}

/** The game's support for a door: a full block under it (21e2: its top full, doorSupportKnobs.sturdy), no water in it, no magma. */
function supports(b: Block | null): boolean {
  return solidBlock(b) && (!doorSupportKnobs.sturdy || sturdyTop(b as Block & { shapes?: number[][] }));
}

/** A cell a door can go into: plain water or air (the server keeps kelp and seagrass: an ocean r3 run). */
function doorRoom(b: Block | null): boolean {
  return !!b && (b.name === "water" || b.name === "air" || b.name === "cave_air");
}

/**
 * corner1 (docs/phases/corner1.md): `corner` (DOOR_CORNER1=off: the line): no door's spot diagonally behind a shut corner. A run's
 * bot drowned in a shaft one wide that it had dug down through an iceberg: rising to the air a block over its head, at y 59.2
 * it turned to a pocket of water at (2070, 60, 247), the diagonal neighbour of its column (2071, 246), and pressed into the
 * shaft's corner until it was dead, 9 s. Both columns beside that step, (2070, 246) and (2071, 247), were ice: no body gets
 * past there. The cells between were looked at for a spot two out, never for a diagonal one.
 */
export const doorCornerKnobs = { corner: (process.env.DOOR_CORNER1 ?? "on").trim().toLowerCase() !== "off" };

/** corner1: a whole solid block, which no part of a body gets into. Anything less (a plant, a slab, a door, a cell not loaded) is none. */
function wholeBlock(b: Block | null): boolean {
  if (!b || b.boundingBox !== "block") return false;
  const shapes = (b as Block & { shapes?: number[][] }).shapes;
  if (!shapes) return true;
  return shapes.some((s) => s[0] <= TOP_EPS && s[1] <= TOP_EPS && s[2] <= TOP_EPS && s[3] >= 1 - TOP_EPS && s[4] >= 1 - TOP_EPS && s[5] >= 1 - TOP_EPS);
}

/**
 * corner1 (pure): the first step of the way from the cell `base` to a door's spot (`dx`, `dz` off, both not 0) goes across a shut
 * corner: in neither of the two columns beside it is there room for a body, two cells on top of each other that are no whole
 * block, anywhere from `from` to `to` (the lower cell's height). One of the two open: not shut, the spot as before.
 */
export function cornerShut(blockAt: (p: Vec3) => Block | null, base: Vec3Like, dx: number, dz: number, from: number, to: number): boolean {
  const shut = (x: number, z: number): boolean => {
    for (let y = from; y <= to; y++) if (!wholeBlock(blockAt(new Vec3(x, y, z))) && !wholeBlock(blockAt(new Vec3(x, y + 1, z)))) return false;
    return true;
  };
  return shut(base.x + Math.sign(dx), base.z) && shut(base.x, base.z + Math.sign(dz));
}

/**
 * Where a door for air can go: the bot's own column first, onto the first solid block under the feet
 * within 2.5 (it sinks or swims down onto it), else the nearest cell within 2 across, 2 down and 1 up
 * with a solid block under it. Null when there is none (open water, far from anything).
 * 14y: `acrossDown`, how far down the cells beside are looked at (2, the line); deeper than 2 only a cell whose column is
 * open from the bot's height down to it (it swims across, then down that column).
 * corner1 (doorCornerKnobs.corner): none whose way starts diagonally across a shut corner (cornerShut), looked at from the spot's
 * floor up (nothing gets into it lower; a spot two out: from the bot's height, if that is lower, as its way has a cell between)
 * to a block over the bot or the spot, whichever is higher.
 */
export function doorSpot(blockAt: (p: Vec3) => Block | null, feet: Vec3Like, down = 2.5, acrossDown = 2): { cell: Vec3; own: boolean } | null {
  const base = new Vec3(Math.floor(feet.x), Math.floor(feet.y), Math.floor(feet.z));
  for (let dy = 0; dy >= -Math.ceil(down + 0.5); dy--) {
    const cell = base.offset(0, dy, 0);
    if (!doorRoom(blockAt(cell)) || !doorRoom(blockAt(cell.offset(0, 1, 0)))) {
      if (dy < 0) break;
      continue;
    }
    if (supports(blockAt(cell.offset(0, -1, 0)))) {
      if (feet.y - cell.y <= down) return { cell, own: true };
      break;
    }
  }
  let best: { cell: Vec3; d: number } | null = null;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      if (dx === 0 && dz === 0) continue;
      for (let dy = 1; dy >= -Math.max(2, Math.ceil(acrossDown)); dy--) {
        const cell = base.offset(dx, dy, dz);
        if (!doorRoom(blockAt(cell)) || !doorRoom(blockAt(cell.offset(0, 1, 0))) || !supports(blockAt(cell.offset(0, -1, 0)))) continue;
        // Reachable from where the bot is: two out, the cell between at the bot's height open too
        // (not a spot behind the wall of the hole it is in).
        if (Math.max(Math.abs(dx), Math.abs(dz)) === 2) {
          const mid = base.offset(Math.sign(dx), 0, Math.sign(dz));
          if (!doorRoom(blockAt(mid)) || !doorRoom(blockAt(mid.offset(0, 1, 0)))) continue;
        } else if (!doorRoom(blockAt(base.offset(dx, 0, dz))) && !doorRoom(blockAt(base.offset(dx, 1, dz)))) continue;
        // corner1: not diagonally past a corner that no body gets through.
        if (doorCornerKnobs.corner && dx !== 0 && dz !== 0) {
          const two = Math.max(Math.abs(dx), Math.abs(dz)) === 2;
          if (cornerShut(blockAt, base, dx, dz, two ? Math.min(cell.y, base.y) : cell.y, Math.max(cell.y, base.y) + 1)) continue;
        }
        // 14y: deeper than the line's 2, the spot's column open from over its door up to the bot's height.
        if (dy < -2) {
          let open = true;
          for (let y = cell.y + 2; y <= base.y + 1 && open; y++) open = doorRoom(blockAt(new Vec3(cell.x, y, cell.z)));
          if (!open) continue;
        }
        const d = Math.hypot(cell.x + 0.5 - feet.x, cell.y - feet.y, cell.z + 0.5 - feet.z);
        if (!best || d < best.d) best = { cell, d };
      }
    }
  }
  return best ? { cell: best.cell, own: false } : null;
}

/**
 * The four ways a door can face (mineflayer's yaw: π/2 looks west), the clearance of its closed
 * panel from the bot's box (0.6 wide) at (rx, rz) in the cell, the most first. Facing west the
 * panel is on the east edge, east on the west, south on the north, north on the south.
 */
export function doorFacings(rx: number, rz: number): Array<{ yaw: number; clearance: number }> {
  const panel = 3 / 16;
  return [
    { yaw: Math.PI / 2, clearance: 1 - panel - (rx + 0.3) },
    { yaw: -Math.PI / 2, clearance: rx - 0.3 - panel },
    { yaw: Math.PI, clearance: rz - 0.3 - panel },
    { yaw: 0, clearance: 1 - panel - (rz + 0.3) }
  ].sort((a, b) => b.clearance - a.clearance);
}

/**
 * sea1: the panel of a door placed looking at `yaw` (doorFacings) lies on an edge along the way `across` (x or z), not across it:
 * looking west or east the panel is on the east or west edge, across a way along x; looking north or south, across a way along z.
 */
export function panelAlong(yaw: number, across: [number, number]): boolean {
  const eastWest = Math.abs(Math.abs(yaw) - Math.PI / 2) < 0.01;
  return across[0] !== 0 ? !eastWest : eastWest;
}

/** The eyes in the door's upper cell: feet from 0.62 below the door's floor to 0.38 above it. */
function eyesInCell(bot: Bot, cell: Vec3): boolean {
  const p = bot.entity.position;
  return Math.floor(p.x) === cell.x && Math.floor(p.z) === cell.z && Math.floor(p.y + 1.62) === cell.y + 1;
}

/** 10s: the box's middle this far or more across from the cell's middle (on either axis) is not over the cell yet: its face is at the cell's edge or beyond. */
const OVER_CELL = 0.78;
/** 10s: floating at the cell's edge, the feet are lifted this far over the cell's floor before the box goes over it. */
const OVER_EDGE = 0.2;

/**
 * The keys that steer the bot into a cell's middle at its floor (pure): forward, down by sneaking, up by jumping.
 * 10s (z10l-s6, 85.47 min): floating beside the cell with the feet just under its floor's top, the box presses on the
 * side of the block the floor is and gets no further. The old rule held jump only 0.1 or more under the floor: the box
 * hovered at 58.9 against the sand bank whose top was 59, three seconds at 0 air under the ice before it got over, and
 * the door went in after 10.5 s. Not over the cell yet and floating, the feet are lifted over the floor's edge first
 * (to OVER_EDGE over it), as a player swims up over a bank's lip; standing level with the floor, no jump (a step across).
 */
export function intoCellKeys(p: Vec3Like, cell: Vec3Like, onGround: boolean): { forward: boolean; jump: boolean; sneak: boolean } {
  const mx = cell.x + 0.5;
  const mz = cell.z + 0.5;
  const across = Math.hypot(mx - p.x, mz - p.z);
  // 6w: on a block's edge over the cell (the box overlapping the block beside by a hundredth): walked on
  // until it drops off, and no sneak on the ground, which holds a player at an edge. z1l C (134.1 min)
  // stood so on diorite over its door's cell, sneaking, forward let go at 0.21 off the middle, and
  // drowned in full gear with 3 doors: "could not get onto the block at (19604, 23, 3383)".
  const ledge = p.y > cell.y + 0.35 && onGround;
  const outside = Math.max(Math.abs(mx - p.x), Math.abs(mz - p.z)) >= OVER_CELL;
  const overTheEdge = outside && p.y < cell.y + OVER_EDGE && !(onGround && p.y >= cell.y - 0.01);
  // Not yet over the cell and within a block over its floor: no sneak (a sneak swims down under the edge again, and its
  // stroke is a third of a swim's: the entry drill's box bobbed 3 s at the bank's lip against the client's push of the
  // water there, lavaFlow.ts waterFlow).
  const atTheEdge = outside && p.y < cell.y + 1;
  return {
    forward: across > (ledge ? 0.05 : 0.2),
    jump: p.y < cell.y - 0.1 || overTheEdge,
    sneak: p.y > cell.y + 0.35 && !onGround && !atTheEdge
  };
}

/** Steers the bot into the cell's middle at its floor (intoCellKeys). sea1: also the way into a hole of its own on the sea bed (seaHole.ts). */
export async function swimInto(ctx: ActionContext, cell: Vec3, timeoutMs: number): Promise<boolean> {
  const { bot } = ctx;
  const middle = cell.offset(0.5, 0, 0.5);
  const deadline = Date.now() + timeoutMs;
  try {
    while (Date.now() < deadline) {
      const p = bot.entity.position;
      const across = Math.hypot(middle.x - p.x, middle.z - p.z);
      if (across < 0.25 && Math.abs(p.y - cell.y) < 0.4) return true;
      await bot.lookAt(new Vec3(middle.x, p.y + 1.62, middle.z), true);
      const keys = intoCellKeys(p, cell, bot.entity.onGround);
      bot.setControlState("forward", keys.forward);
      bot.setControlState("jump", keys.jump);
      bot.setControlState("sneak", keys.sneak);
      await sleep(ctx, 50);
    }
    return false;
  } finally {
    bot.clearControlStates();
  }
}

export interface DoorAir {
  breathed: boolean;
  text: string;
  /** Where the door stood. */
  at?: Vec3Like;
  /** Taken back into the inventory after. */
  takenBack?: boolean;
}

/**
 * Air from a door: placed in the bot's cell (or one beside it, then swum into), the eyes in its upper
 * cell until the air is full, then dug again and taken along, unless `leave`. A vanilla player's way
 * to breathe deep under water; it costs 4 to 6 s.
 */
/**
 * Doors placed for air and not dug again: a breath cut short from outside (the program's time limit,
 * a reflex), before the dig (4o: two of three doors stayed on a sea bed in a far ocean run). A door
 * still standing there is breathed in again when the bot comes by, and dug then (4o2).
 */
const leftDoors = new WeakMap<Bot, Vec3[]>();

/** A door left standing for air at `cell` (exported for the server tests: a door the drill sets counts as one the bot left). */
export function noteLeftDoor(bot: Bot, cell: Vec3): void {
  const list = leftDoors.get(bot) ?? [];
  if (!list.some((c) => c.equals(cell))) list.push(cell.clone());
  leftDoors.set(bot, list.slice(-8));
}

function forgetLeftDoor(bot: Bot, cell: Vec3): void {
  leftDoors.set(bot, (leftDoors.get(bot) ?? []).filter((c) => !c.equals(cell)));
}

/** A door left for air within `within` of the bot that still stands, the nearest; null if none. */
export function leftDoorNear(bot: Bot, within = 3): Vec3 | null {
  const here = bot.entity.position;
  const standing = (leftDoors.get(bot) ?? []).filter((c) => isDoor(bot.blockAt(c)?.name ?? "") && bot.blockAt(c.offset(0, 1, 0)) && isDoor(bot.blockAt(c.offset(0, 1, 0))?.name ?? ""));
  leftDoors.set(bot, (leftDoors.get(bot) ?? []).filter((c) => standing.some((s) => s.equals(c)) || !bot.blockAt(c)));
  return standing.map((c) => ({ c, d: c.offset(0.5, 0, 0.5).distanceTo(here) })).filter((x) => x.d <= within).sort((a, b) => a.d - b.d)[0]?.c ?? null;
}

/** For the tests: the doors remembered as left. */
export function leftDoorsOf(bot: Bot): Vec3[] {
  return (leftDoors.get(bot) ?? []).slice();
}

/**
 * The door's breath cut short from outside: dug again at once if an axe is carried and the eyes are
 * in its air (under a second: the reflex that cut it waits that long for the program to let go),
 * else remembered for the next breath by it.
 */
async function takeBackAfterStop(ctx: ActionContext, cell: Vec3, name: string): Promise<void> {
  const { bot } = ctx;
  const axe = bot.inventory.items().some((i) => /_axe$/.test(i.name));
  if (axe && eyesInCell(bot, cell)) {
    const quick: ActionContext = { ...ctx, signal: AbortSignal.timeout(1200) };
    await takeDoorBack(quick, cell, name).catch(() => false);
  }
  if (isDoor(bot.blockAt(cell)?.name ?? "")) noteLeftDoor(bot, cell);
}

// 10s, the owner's word (2026-11-26, z10l-s6's drowning under a frozen sea's ice): in a door's air under water the bot
// stays until the air is full again, and while it has lost health until the health is back (a meal when the bar is
// short of full: saturation heals fastest), and goes on only then, or when a danger at the door makes it. In z10l-s6 the
// second air reaction got into its door at 7.3 health and 0 air and was out again a second later, under the ice, and
// drowned. And from under a ceiling (the sea's ice) the way out after the door: the ice over the water above the door
// dug from the door's air (dry, standing: ice by hand in 0.75 s; dug from under, it turns to water open to the air over
// it), else the nearest air within the full breath, not back under the ice with low air.

/** 10s: the longest rest in a door's air for the health. */
export const DOOR_REST_MS = 60000;
/** 10s: a hostile this near ends the rest: a danger at the door (the fight or the flight next, the door left standing). */
export const DOOR_REST_DANGER = 4;
/** 10s: after a door's air (and its rest), the time the opening over it, the door's dig and the way out may take. */
const DOOR_OUT_MS = 20000;
/** 10s: the way out from under a ceiling after a door's breath: the nearest air this many seconds off at most (the full breath's 15, less the margin). */
const OUT_SWIM_S = 10;

const reactionHolds = new WeakMap<Bot, number>();
/** 10s: how much longer (ms) the air reaction around a door's rest and its way out may run past its own time limit; 0 when none. */
export function doorRestHold(bot: Bot): number {
  return Math.max(0, (reactionHolds.get(bot) ?? 0) - Date.now());
}
function holdReaction(bot: Bot, ms: number): void {
  reactionHolds.set(bot, Date.now() + ms);
}
export function releaseDoorHold(bot: Bot): void {
  reactionHolds.delete(bot);
}

/** 10s: whether a rest in a door's air would heal (pure): health under full, and the hunger bar at 18 (where it heals) or food carried. */
export function restHeals(health: number, food: number, foodCarried: boolean): boolean {
  return health < 20 && (food >= 18 || foodCarried);
}

/** 10s: a meal (of `item`, or the food's own choice) within `ms` (its own abort), whether it was eaten. */
async function mealWithin(ctx: ActionContext, ms: number, item?: string): Promise<boolean> {
  const { eat } = await import("./food");
  const meal = new AbortController();
  const onAbort = (): void => meal.abort(ctx.signal.reason);
  if (ctx.signal.aborted) meal.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => meal.abort("the meal took too long"), ms);
  try {
    await eat({ ...ctx, signal: meal.signal }, item);
    return true;
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    return false;
  } finally {
    clearTimeout(timer);
    ctx.signal.removeEventListener("abort", onAbort);
  }
}

/** 10s: a hostile within DOOR_REST_DANGER of the bot in its door, in words; null when none. */
async function doorDanger(bot: Bot): Promise<string | null> {
  const { nearbyEntities } = await import("./observe");
  const near = nearbyEntities(bot, { kind: "hostile", maxDistance: DOOR_REST_DANGER })[0];
  return near ? `${near.name} ${near.distance} blocks away` : null;
}

/**
 * 10s (pure): the middle of a closed door's free part in its cell, where the bot's box (0.6 wide) stands clear of its panel
 * (3/16 on one edge: facing west on the east edge, east on the west, south on the north, north on the south) and of the
 * cells beside.
 */
export function doorFreeMiddle(cell: Vec3Like, facing: string | undefined): { x: number; z: number } {
  const shift = 3 / 32;
  return {
    x: Math.floor(cell.x) + 0.5 + (facing === "west" ? -shift : facing === "east" ? shift : 0),
    z: Math.floor(cell.z) + 0.5 + (facing === "north" ? -shift : facing === "south" ? shift : 0)
  };
}

/**
 * 10s (pure): the box (0.6 wide, the physics' water box: 0.4 in from its bottom and top) reaches into a cell of water. Stood
 * in a door's cell with its box a hundredth into the water beside (z10l-s6's door: the box at x 117.99 to 118.59, the
 * channel's water at x 117), the client's water physics pushed it out of the door at a block a second with no key held (the
 * entry drill on the line: out after 1.4 s at air 5, then 18 hurts, dead), where the game holds a player still there.
 */
export function boxInWaterBeside(blockAt: (p: Vec3) => Block | null, p: Vec3Like): boolean {
  for (const dy of [0.41, 1.39]) {
    for (const dx of [-0.299, 0.299]) {
      for (const dz of [-0.299, 0.299]) {
        if (holdsWater(blockAt(new Vec3(Math.floor(p.x + dx), Math.floor(p.y + dy), Math.floor(p.z + dz))))) return true;
      }
    }
  }
  return false;
}

/**
 * 10s: the box steered to `target` (across) until it is within `within` and out of the water beside its cell: while any of
 * the box is in water a full stroke (a sneak's third does not outdo the client's push of the water, 0.014 a tick against
 * 0.006: the door drill's sneak toward the door's middle went backwards out of the door, 118.26 to 117.72 in a second),
 * on a dry floor slow steps (sneak).
 */
async function centreOn(ctx: ActionContext, target: { x: number; z: number }, within: number, ms: number): Promise<void> {
  const { bot } = ctx;
  const off = (): number => Math.hypot(target.x - bot.entity.position.x, target.z - bot.entity.position.z);
  const wet = (): boolean => boxInWaterBeside((q) => bot.blockAt(q), bot.entity.position);
  const deadline = Date.now() + ms;
  try {
    while (Date.now() < deadline && (off() > within || (wet() && off() > 0.02))) {
      const p = bot.entity.position;
      await bot.lookAt(new Vec3(target.x, p.y + 1.62, target.z), true);
      // A box that reaches into water moves by the water's rules (the client's push too), standing or not.
      bot.setControlState("sneak", bot.entity.onGround && !wet());
      bot.setControlState("forward", off() > 0.03);
      await sleep(ctx, 50);
    }
  } finally {
    bot.setControlState("forward", false);
    bot.setControlState("sneak", false);
  }
}

/** 10s: the box set in the door's free middle (doorFreeMiddle) when it is off it or in the water beside. */
async function settleInDoor(ctx: ActionContext, cell: Vec3): Promise<void> {
  const { bot } = ctx;
  const facing = String((bot.blockAt(cell)?.getProperties?.() as { facing?: string } | undefined)?.facing ?? "");
  const target = doorFreeMiddle(cell, facing);
  const off = Math.hypot(target.x - bot.entity.position.x, target.z - bot.entity.position.z);
  if (off <= 0.12 && !boxInWaterBeside((q) => bot.blockAt(q), bot.entity.position)) return;
  await centreOn(ctx, target, 0.08, 1500);
}

/** 10s: back into the door's air when the eyes have left it (in water now), and the box set in its free middle; whether the eyes are in it. */
async function backIntoDoor(ctx: ActionContext, cell: Vec3, ms: number): Promise<boolean> {
  if (!eyesInCell(ctx.bot, cell)) {
    if (!eyesInWater(ctx.bot)) return false;
    if (!(await swimInto(ctx, cell, ms))) return false;
  }
  await settleInDoor(ctx, cell);
  return eyesInCell(ctx.bot, cell);
}

/** 10s: the wait for the full air in the door, the eyes kept in its air and the box in its free middle (back in when they slip out); whether it is full. */
async function fullAirInDoor(ctx: ActionContext, cell: Vec3, ms: number): Promise<boolean> {
  const { bot } = ctx;
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if ((bot.oxygenLevel ?? 20) >= 20 && eyesInCell(bot, cell)) return true;
    if (eyesInCell(bot, cell)) await settleInDoor(ctx, cell);
    else if (eyesInWater(bot)) await swimInto(ctx, cell, Math.max(50, Math.min(2000, until - Date.now())));
    await sleep(ctx, 50);
  }
  return (bot.oxygenLevel ?? 20) >= 20 && eyesInCell(bot, cell);
}

/**
 * 10s: the rest in a door's air with the air full (restHeals): kept there while the health comes back, a meal (the most
 * saturation) whenever the bar is short of full, until the health is full, DOOR_REST_MS, or a danger at the door. Its
 * words, or null when there was no rest to take.
 */
async function restInDoor(ctx: ActionContext, cell: Vec3, hold: boolean): Promise<string | null> {
  const { bot } = ctx;
  const { chooseFood } = await import("./food");
  const from = bot.health;
  const r1 = (n: number): number => Math.round(n * 10) / 10;
  if (from >= 20) return null;
  if (!restHeals(from, bot.food, chooseFood(bot) !== null)) return `no rest in it for the health (${r1(from)}/20): the hunger bar at ${bot.food} and nothing safe to eat, it does not heal`;
  const until = Date.now() + DOOR_REST_MS;
  if (hold) holdReaction(bot, DOOR_REST_MS + DOOR_OUT_MS);
  let meals = 0;
  let why = "";
  try {
    while (bot.health < 20) {
      throwIfAborted(ctx);
      if (Date.now() >= until) {
        why = `its ${DOOR_REST_MS / 1000} s were up`;
        break;
      }
      const danger = await doorDanger(bot);
      if (danger) {
        why = `a danger at the door: ${danger}`;
        break;
      }
      if (!(await backIntoDoor(ctx, cell, 2000))) {
        why = "the eyes out of the door's air";
        break;
      }
      // The meal with the most saturation (food.ts chooseFood's "saturation"): with the bar full it heals 1 every half
      // second; the door drill's first rests ate the berries that fill the bar best and healed 1 in 8 s.
      const meal = bot.food < 20 ? chooseFood(bot, false, "saturation") : null;
      if (meal) {
        if (await mealWithin(ctx, 4000, meal)) meals++;
      } else if (bot.food < 18) {
        why = "nothing safe left to eat, the bar under 18";
        break;
      }
      await sleep(ctx, 250);
    }
  } finally {
    if (hold) holdReaction(bot, DOOR_OUT_MS);
  }
  return `rested in it for the health, ${r1(from)} to ${r1(bot.health)}/20${meals ? ` (${meals} meal${meals > 1 ? "s" : ""})` : ""}${why ? ` (ended: ${why})` : ""}`;
}

/**
 * 10s (pure): the block over the water above a door's cell (`cell`: its lower cell) whose dig opens that water to the air:
 * the first block within 5 over the door's lower cell, one that may be dug for air (airPocket.ts diggableForAir: a full
 * block, none that falls, no unbreakable one), with air over it or water open to the air; null when there is none (a
 * cave's roof two thick, water to the top of the box). From the door's air the bot digs it standing with its eyes in air,
 * at the dry speed (ice by hand 0.75 s, with a pickaxe 0.15 s), where from the water it is 25 times that.
 */
export function openingOverDoor(blockAt: (p: Vec3) => Block | null, cell: Vec3Like): Vec3 | null {
  const base = new Vec3(Math.floor(cell.x), Math.floor(cell.y), Math.floor(cell.z));
  for (let dy = 2; dy <= 5; dy++) {
    const c = base.offset(0, dy, 0);
    const b = blockAt(c);
    if (!b) return null;
    if (holdsWater(b) && b.boundingBox === "empty") continue;
    if (!diggableForAir(b)) return null;
    const over = blockAt(c.offset(0, 1, 0));
    if (!over) return null;
    const air = over.boundingBox === "empty" && !holdsWater(over) && !/lava|fire/.test(over.name);
    const openWater = holdsWater(over) && over.boundingBox === "empty" && waterAbove(blockAt, { x: c.x + 0.5, y: c.y + 1, z: c.z + 0.5 }).open;
    return air || openWater ? c : null;
  }
  return null;
}

/** 10s: the opening over the door dug from its air (the eyes in air, standing): its words, or null when there is none or it did not go. */
async function openOverDoor(ctx: ActionContext, cell: Vec3): Promise<string | null> {
  const { bot } = ctx;
  const at = openingOverDoor((p) => bot.blockAt(p), cell);
  if (!at || !eyesInCell(bot, cell)) return null;
  const block = bot.blockAt(at);
  if (!block) return null;
  const was = block.name;
  const tool = digUnderWater(bot, block).tool;
  try {
    await ctx.hand.run(async () => {
      if (tool) await equipUnlocked(ctx, tool);
      await guarded(ctx, bot.dig(block, true), { timeoutMs: bot.digTime(block) + 3000, what: `digging the ${was} over the door`, cancel: () => bot.stopDigging() });
    });
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    return null;
  }
  const now = bot.blockAt(at);
  if (now && now.boundingBox === "block") return null;
  return `dug the ${was} at (${at.x}, ${at.y}, ${at.z}) over the door from its air: the water over the door open to the air`;
}

/**
 * 10s: from under a ceiling, after a door's breath (the air full, the door dug again): up through the opening over it
 * (openOverDoor), else the nearest air within QUICK_AIR_S, else up the column to the block over it that opens to the air
 * and that dug from under it (airPocket.ts openingFromBelow), else the nearest air within OUT_SWIM_S by the swim's plan,
 * else back along the way to the last air when the air lasts for it. Its words, or null when none (the program's then).
 */
async function outFromUnder(ctx: ActionContext, cell: Vec3 | undefined): Promise<string | null> {
  const { bot } = ctx;
  if (!eyesInWater(bot)) return null;
  const before = bot.oxygenLevel ?? 20;
  const up = secondsToAir(bot);
  if (up !== null && up + 1 < airSeconds(before)) {
    const { riseCentred } = await import("./swim");
    const column = cell ?? bot.entity.position.floored();
    if (await riseCentred(ctx, column, Math.round((up + 2) * 1000))) {
      await heldForAir(ctx, before);
      return `up through the opening to the air (the air ${bot.oxygenLevel}/20)`;
    }
  }
  // The air a few cells off first (quicker than a dig), then the block over the column dug from under it (the door stood
  // on a floor too far under the ice to dig it from the door: the plain drill's 8 deep), then the air further off.
  const quick = await nearestAir(ctx, QUICK_AIR_S);
  if (quick) return quick;
  const opened = await openingFromBelow(ctx);
  if (opened) return opened;
  const near = await nearestAir(ctx, OUT_SWIM_S);
  if (near) return near;
  const back = wayBack(bot);
  if (back && back.kind === "back" && back.seconds + AIR_MARGIN_S <= airSeconds(bot.oxygenLevel ?? 20) && (await swimBackTo(ctx, back.to))) {
    return `back along its way to the last air at (${Math.floor(back.to.x)}, ${Math.floor(back.to.y)}, ${Math.floor(back.to.z)}) (the air ${bot.oxygenLevel}/20)`;
  }
  return null;
}

/** 10s: what the air reflex asks of a door's breath: the opening over it (under a ceiling), and the hold on its time limit. */
interface ReflexDoor {
  opening: boolean;
}

/**
 * 10s: in the door's air: the air full (the eyes kept in it), the rest for the health (restInDoor), and for the air reflex
 * (`reflex`) the hold on its time limit through the rest and after, and under a ceiling the opening over the door dug from
 * its air. Whether the air is full, and the words.
 */
async function breathInDoor(ctx: ActionContext, cell: Vec3, reflex: ReflexDoor | undefined): Promise<{ full: boolean; words: string[] }> {
  const { bot } = ctx;
  const full = await fullAirInDoor(ctx, cell, 6000);
  const words: string[] = [];
  if (!full) return { full, words };
  if (reflex) holdReaction(bot, DOOR_OUT_MS);
  const rest = await restInDoor(ctx, cell, !!reflex);
  if (rest) words.push(rest);
  if (reflex?.opening && (bot.oxygenLevel ?? 20) >= 15) {
    if (!eyesInCell(bot, cell)) await backIntoDoor(ctx, cell, 2000);
    const opened = await openOverDoor(ctx, cell);
    if (opened) words.push(opened);
  }
  return { full, words };
}

/** Breathes in a door left standing for air (no new one placed), and digs it again. */
async function airFromLeftDoor(ctx: ActionContext, cell: Vec3, reflex?: ReflexDoor): Promise<DoorAir | null> {
  const { bot } = ctx;
  const name = bot.blockAt(cell)?.name ?? "";
  if (!isDoor(name)) return null;
  const item = name.replace(/\[.*$/, "");
  if (!(await swimInto(ctx, cell, 3000))) return null;
  const before = bot.oxygenLevel ?? 20;
  const t0 = Date.now();
  let breath: { full: boolean; words: string[] };
  try {
    breath = await breathInDoor(ctx, cell, reflex);
  } catch (error) {
    if (ctx.signal.aborted) await takeBackAfterStop(ctx, cell, item);
    throw error;
  }
  const taken = await takeDoorBack(ctx, cell, item);
  if (taken) forgetLeftDoor(bot, cell);
  const seconds = Math.round((Date.now() - t0) / 100) / 10;
  return {
    breathed: breath.full || (bot.oxygenLevel ?? 20) > before,
    text: `air from the door left at (${cell.x}, ${cell.y}, ${cell.z}): ${before}/20 to ${bot.oxygenLevel}/20 in ${seconds} s${breath.words.length ? `; ${breath.words.join("; ")}` : ""}${taken ? "; dug again and carried on" : "; it stays there"}`,
    at: cell,
    takenBack: taken
  };
}

/**
 * 6i: how far down the air reflex (and mc.breathe) goes for a door's floor: the sink with shift (4.5 a
 * second) and the place in the air left, 2 s kept, at most 8. The 4o door looked 2.5 down only, and in
 * 5 of the 8 drownings with doors carried it said "no door placed: nothing solid to stand one on within
 * 2 blocks" (the bot pressed up under a cave's ceiling, the floor 5 to 8 under it).
 */
export function doorReach(oxygen: number): number {
  return Math.max(2.5, Math.min(8, (airSeconds(oxygen) - 2) * SWIM_DOWN));
}

/**
 * 14y, the owner's word of 2026-11-30 on z14h-s5's drowning: "yes, when he has no direct way to air or it is too far
 * away he should place the door even if it is further than 2.5 blocks. and best place it only once he is at the target
 * block". The knobs (off: the line):
 * - `far`: the door's floor (airFromDoor, deep: the air reaction's door after its quick ways, mc.breathe) looked for as far
 *   as the air and the health last (doorReachLast, 8h's last way), and that deep beside the bot too. z14h-s5, -8.9 s: at 0
 *   air with 17.8 health over a floor 6.2 under the feet, the reach was 2.5 and no door went in; from where its last
 *   reaction began (8 of 20) the nearest floor was 7 down and 2 aside, past the 2 the cells beside were looked at.
 * - `still`: the facing chosen and the door clicked only once the box rests on its cell (untilStill): z14h-s5, -231.8 s,
 *   and the round's drill, 5 of 12 refused ("the block is still water"), the facing chosen while centreOn still swung the
 *   box across the cell's middle and the server held it where it came from.
 */
export const doorFloorKnobs = { far: true, still: true };

/** 14y (doorFloorKnobs.far): doorReach with the drowning the health lasts through added to the air (8h's last way, drowningSeconds). */
export function doorReachLast(oxygen: number, health: number): number {
  return Math.max(2.5, Math.min(8, (airSeconds(oxygen) + drowningSeconds(Number.isFinite(health) ? health : 0) - 2) * SWIM_DOWN));
}

/** 14y (doorFloorKnobs.still): the box at rest on its cell, the keys let go: x and z the same two ticks on end and no speed across; at most `ms`. */
async function untilStill(ctx: ActionContext, ms: number): Promise<boolean> {
  const { bot } = ctx;
  bot.setControlState("forward", false);
  bot.setControlState("sneak", false);
  bot.setControlState("jump", false);
  const deadline = Date.now() + ms;
  let last = bot.entity.position.clone();
  let still = 0;
  while (Date.now() < deadline) {
    await sleep(ctx, 50);
    const p = bot.entity.position;
    const v = bot.entity.velocity;
    still = Math.abs(p.x - last.x) < 0.002 && Math.abs(p.z - last.z) < 0.002 && Math.hypot(v.x, v.z) < 0.003 ? still + 1 : 0;
    last = p.clone();
    if (still >= 2) return true;
  }
  return false;
}

/**
 * sea1 (seaHole.ts): `cell`, the door's cell given (no doorSpot of its own), and `across`, the way from the door to the hole the bot
 * digs from its air: the panel goes on an edge along that way, never on the hole's side or the one across from it, so that no ray
 * from the eyes to the hole meets it wherever in the cell the bot stands (sea1's first trial: the swim left the bot at the cell's
 * far side, the panel went on the hole's side, and the gravel was "in the way" of the door).
 */
export async function airFromDoor(ctx: ActionContext, options: { leave?: boolean; deep?: boolean; reflex?: ReflexDoor; cell?: Vec3; across?: [number, number] } = {}): Promise<DoorAir> {
  const { bot } = ctx;
  // 10s: a door's breath under the air reaction is the reaction's, whoever asked for it: also a stop of the swim it took to
  // the nearest air (swim.ts followSwim's air stops; the flee drill's reaction placed its door so, and was cut at its 14 s
  // limit 2 s after the door, under the ice, the opening over the door not dug).
  if (!options.reflex && !options.leave && reactingOf(bot) === "surface") options = { ...options, reflex: { opening: secondsToAir(bot) === null } };
  // A door left standing for air close by: breathed in again rather than a new one placed (4o2).
  const left = options.leave ? null : leftDoorNear(bot);
  if (left) {
    stopNavigation(bot);
    bot.clearControlStates();
    const again = await airFromLeftDoor(ctx, left, options.reflex);
    if (again) return again;
  }
  const door = doorsOf(bot)[0];
  if (!door) throw new ActionError("missing_item", "no door in the inventory");
  stopNavigation(bot);
  bot.clearControlStates();
  const blockAt = (p: Vec3): Block | null => bot.blockAt(p);
  const far = options.deep === true && doorFloorKnobs.far;
  const reach = options.deep ? (far ? doorReachLast(bot.oxygenLevel ?? 20, bot.health ?? 0) : doorReach(bot.oxygenLevel ?? 20)) : 2.5;
  const spot = options.cell ? { cell: options.cell.floored(), own: false } : doorSpot(blockAt, bot.entity.position, reach, far ? reach : 2);
  if (!spot) return { breathed: false, text: `no door placed: nothing solid to stand one on within ${Math.floor(reach)} blocks` };
  const { cell } = spot;
  // Into the cell, onto its floor: the door goes into the cell the bot stands in.
  if (!(await swimInto(ctx, cell, 4000))) return { breathed: false, text: `no door placed: could not get onto the block at (${cell.x}, ${cell.y - 1}, ${cell.z})` };
  // 10s: the box inside the cell, none of it in the water beside (there the client's water pushed it out of the door's air
  // once it stood: the entry drill on the line).
  await centreOn(ctx, { x: cell.x + 0.5, z: cell.z + 0.5 }, 0.1, 1000);
  const floor = blockAt(cell.offset(0, -1, 0));
  if (!floor) return { breathed: false, text: "no door placed: the block under it is not loaded" };
  const placedAt = Date.now();
  // The server refuses a door whose panel would cut into the bot's box as the server has it (a tick
  // behind the client, more when it lags, the bot still sinking). Standing first; then the panel on
  // the far edge; then, if refused, at once the other way round (no wait: with the air at 2 of 20 a
  // second matters), and with the air too low for that, no second try.
  await waitFor(ctx, () => bot.entity.onGround, 800, 50);
  let refusal = "";
  for (let attempt = 0; attempt < 2 && !isDoor(blockAt(cell)?.name ?? ""); attempt++) {
    if (attempt > 0 && (bot.oxygenLevel ?? 20) < 4) break;
    try {
      await ctx.hand.run(async () => {
        await equipUnlocked(ctx, door.name);
        // 14y: on the cell and at rest first, the server's box where the client's is (doorFloorKnobs.still).
        if (doorFloorKnobs.still) await untilStill(ctx, 600);
        // A closed door's panel (3/16 thick) is on the cell's edge behind the way it faces, and it faces
        // the way the player looks. Of the four, the one whose panel is furthest from the bot's box
        // first, the next on the second try. Looking down at the floor's top.
        const facings = doorFacings(bot.entity.position.x - cell.x, bot.entity.position.z - cell.z).filter((f) => !options.across || panelAlong(f.yaw, options.across));
        await bot.look(facings[Math.min(attempt, facings.length - 1)].yaw, -Math.PI / 2 + 0.2, true);
        // A forced look reaches the server with the next tick's position packet, the place at once:
        // without the tick the server faced the door by the yaw before (the swim's), and a panel on
        // the bot's side was refused (two far ocean runs' sea beds, 4o.md D).
        await bot.waitForTicks(1);
        const placeWith = (bot as unknown as { _placeBlockWithOptions: (b: Block, f: Vec3, o: object) => Promise<void> })._placeBlockWithOptions.bind(bot);
        await guarded(ctx, placeWith(floor, new Vec3(0, 1, 0), { forceLook: "ignore", swingArm: "right" }), { timeoutMs: 3000, what: `placing ${door.name}` });
      });
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      refusal = error instanceof Error ? error.message : String(error);
    }
  }
  if (!isDoor(blockAt(cell)?.name ?? "") && refusal) {
    const p = bot.entity.position;
    return { breathed: false, text: `no door placed at (${cell.x}, ${cell.y}, ${cell.z}) on ${floor.name}, the bot at (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})${bot.entity.onGround ? "" : " not standing"}: ${refusal}` };
  }
  if (!isDoor(blockAt(cell)?.name ?? "")) return { breathed: false, text: `no door placed at (${cell.x}, ${cell.y}, ${cell.z}): the server kept ${blockAt(cell)?.name}` };
  const before = bot.oxygenLevel ?? 20;
  let breath: { full: boolean; words: string[] };
  try {
    // 10s: the eyes kept in its air until the air is full, then the rest for the health and the opening over it.
    breath = await breathInDoor(ctx, cell, options.leave ? undefined : options.reflex);
  } catch (error) {
    // Cut short from outside: the door dug again at once, or remembered (4o2).
    if (ctx.signal.aborted && !options.leave) await takeBackAfterStop(ctx, cell, door.name);
    throw error;
  }
  const seconds = Math.round((Date.now() - placedAt) / 100) / 10;
  if (!breath.full) {
    const back = !options.leave && (await takeDoorBack(ctx, cell, door.name));
    if (!back && !options.leave && isDoor(blockAt(cell)?.name ?? "")) noteLeftDoor(bot, cell);
    return { breathed: (bot.oxygenLevel ?? 20) > before, text: `a door placed at (${cell.x}, ${cell.y}, ${cell.z}); the air only went from ${before} to ${bot.oxygenLevel}/20 in ${seconds} s${back ? "; dug again" : ""}`, at: cell, takenBack: back };
  }
  let takenBack = false;
  if (!options.leave) takenBack = await takeDoorBack(ctx, cell, door.name);
  if (!options.leave && !takenBack && isDoor(blockAt(cell)?.name ?? "")) noteLeftDoor(bot, cell);
  return {
    breathed: true,
    text: `air from a door at (${cell.x}, ${cell.y}, ${cell.z}): ${before}/20 to 20/20 in ${seconds} s${breath.words.length ? `; ${breath.words.join("; ")}` : ""}${options.leave ? "; left there" : takenBack ? "; dug again and carried on" : "; it stays there (not taken back)"}`,
    at: cell,
    takenBack
  };
}

/** Digs the door the bot stands in (the eyes in air, so at a dry speed) and waits for it at the feet. */
async function takeDoorBack(ctx: ActionContext, cell: Vec3, name: string): Promise<boolean> {
  const { bot } = ctx;
  const count = (): number => bot.inventory.items().filter((i) => i.name === name).reduce((n, i) => n + i.count, 0);
  const had = count();
  const axe = bot.inventory.items().find((i) => /_axe$/.test(i.name));
  try {
    await ctx.hand.run(async () => {
      if (axe) await equipUnlocked(ctx, axe.name);
      const block = bot.blockAt(cell);
      if (!block || !isDoor(block.name)) return;
      await guarded(ctx, bot.dig(block, true), { timeoutMs: 8000, what: `digging the ${name}`, cancel: () => bot.stopDigging() });
    });
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    return false;
  }
  return (await waitFor(ctx, () => count() > had, 2500, 50)) === true;
}

/** The bot swims (the game's swimming pose, 1.13+): sprinting under water, until it stops sprinting or leaves the water. */
const swimmingNow = new WeakMap<Bot, boolean>();
/**
 * The swim's own steering asks for the swimming pose (swim.ts), renewed every tick or two. The
 * pathfinder sprints in water too, but its moves expect the physics they were made for (4o: the
 * swim back under a ceiling in body.itest missed its way in the pose); its sprint stays as it was.
 */
const swimIntent = new WeakMap<Bot, number>();
export function wantSwimming(bot: Bot): void {
  swimIntent.set(bot, Date.now() + 300);
}
export function isSwimming(bot: Bot): boolean {
  return swimmingNow.get(bot) === true;
}

/**
 * The game's client's swimming, which mineflayer's physics lacks (it has only the jump up in water),
 * as the 1.21 game moves a player; added after each physics tick, for the next:
 * - shift held in water: 0.04 down a tick;
 * - sprinting under water starts the swimming pose (sprinting, the eyes
 *   under water, the feet's block water; it lasts while sprinting in water). Swimming, the drag across
 *   is 0.9 a tick instead of 0.8 and the water does not pull down (the game's movement in water),
 *   and the speed up or down goes toward the look's (the game's movement step:
 *   0.085 of the difference a tick looking down more than 0.2, else 0.06).
 * The server takes the moves as a player's (4o.md, A: its positions agree).
 */
export function enableSwimming(bot: Bot): void {
  const marked = bot as Bot & { __swimming?: boolean };
  if (marked.__swimming) return;
  marked.__swimming = true;
  recordSwimTicks(bot);
  bot.on("physicsTick", () => {
    const e = bot.entity as (Bot["entity"] & { isInWater?: boolean }) | undefined;
    if (!e) return;
    const inWater = e.isInWater === true;
    const p = e.position;
    const v = e.velocity;
    if (inWater && bot.getControlState("sneak")) v.y -= 0.04;
    // 16c (docs/phases/16c.md): the sprint the server is told of (sprintOn), not the key as pressed: none with food 6 or less or
    // begun under an item in use, so the swimming pose is the client's only when it is the server's too.
    const sprinting = sprintOn(bot) && bot.getControlState("forward") && (swimIntent.get(bot) ?? 0) > Date.now();
    const wasSwimming = swimmingNow.get(bot) === true;
    let swimming: boolean;
    let waterTick = inWater;
    if (!swimFastKnobs.pose) {
      const eyesUnder = holdsWater(bot.blockAt(new Vec3(Math.floor(p.x), Math.floor(p.y + (wasSwimming ? 0.4 : 1.62)), Math.floor(p.z))));
      swimming = wasSwimming ? sprinting && inWater : sprinting && eyesUnder && holdsWater(bot.blockAt(p.floored()));
    } else {
      // swim1 (swimFast.ts): as the game has it. The pose lasts while its own box (0.6 high) is in water, to 0.89 over a
      // source's floor, where the physics' box (its water box from 0.4 over the feet) is out at 0.6: the swimmer lies at the
      // surface with its eyes out. It begins with the eyes under water at the eyes of the pose the server has: crouching
      // (1.27) with shift held.
      const blockAt = (q: Vec3): Block | null => bot.blockAt(q);
      swimming = wasSwimming
        ? sprinting && poseInWater(blockAt, p)
        : sprinting && eyeWater(blockAt, p, bot.getControlState("sneak") ? CROUCH_EYE : STAND_EYE).inWater && holdsWater(bot.blockAt(p.floored()));
      // The tick just moved in the air by the physics, in water by the game: its velocity as the game's water gives it.
      const start = swimmingTick.get(v);
      if (swimming && !inWater && start && poseInWater(blockAt, start.pos)) {
        const over = airPushOver(start, p);
        p.x -= over.x;
        p.z -= over.z;
        const w = waterTickVelocity(start);
        v.x = w.x;
        v.y = w.y;
        v.z = w.z;
        e.isInWater = true;
        waterTick = false;
      }
    }
    swimmingNow.set(bot, swimming);
    if (!swimming) return;
    if (waterTick) {
      v.x *= 0.9 / 0.8;
      v.z *= 0.9 / 0.8;
      // The physics took the water's pull (gravity / 16) off; a swimming player has none.
      v.y += 0.005;
    }
    const lookY = Math.sin(e.pitch);
    const k = lookY < -0.2 ? 0.085 : 0.06;
    if (lookY <= 0 || bot.getControlState("jump") || holdsWater(bot.blockAt(new Vec3(Math.floor(p.x), Math.floor(p.y + 0.9), Math.floor(p.z))))) v.y += (lookY - v.y) * k;
  });
}

const STAND_EYE = 1.62;
const CROUCH_EYE = 1.27;

/**
 * swim1: the start of each tick the physics moves a swimming bot in (its velocity, keys and yaw), by the velocity object the
 * tick ends with (mineflayer's tick applies the state's own; a preview's is another object and never the body's).
 */
const swimmingTick = new WeakMap<object, TickStart & { pos: Vec3Like }>();

type SwimSim = { simulatePlayer?: (state: SwimSimState, world: unknown) => unknown };
type SwimSimState = { pos?: Vec3Like; vel?: Vec3Like; yaw?: number; control?: Partial<Record<"forward" | "back" | "left" | "right" | "sneak" | "jump" | "sprint", boolean>> };

/** Wraps bot.physics.simulatePlayer (once) to keep the start of each tick it moves a swimming bot in (swimmingTick). */
function recordSwimTicks(bot: Bot): void {
  const physics = (bot as unknown as { physics?: SwimSim }).physics;
  const simulate = physics?.simulatePlayer;
  if (!physics || typeof simulate !== "function") return;
  physics.simulatePlayer = (state, world) => {
    if (swimFastKnobs.pose && swimmingNow.get(bot) === true && state?.vel && state.pos && state.control) {
      const c = state.control;
      swimmingTick.set(state.vel, {
        pos: { x: state.pos.x, y: state.pos.y, z: state.pos.z },
        vel: { x: state.vel.x, y: state.vel.y, z: state.vel.z },
        yaw: state.yaw ?? 0,
        forward: c.forward === true,
        back: c.back === true,
        left: c.left === true,
        right: c.right === true,
        sneak: c.sneak === true,
        jump: c.jump === true,
        sprint: c.sprint === true
      });
    }
    return simulate.call(physics, state, world);
  };
}

/**
 * 6i: treading water while nothing steers the bot (no program, no reaction): jump held, as a player
 * holds the space bar, so that it floats at the surface with its eyes out instead of sinking at half a
 * block a second while the model thinks between its calls. In 6f's a1 run 1 the air reflex fired 21
 * times in 10 minutes at a shipwreck, most of them between programs. Only with the water over the
 * whole box open to the air (under a ceiling nothing: the air reflex's), the feet in water, not on
 * ground with the eyes out (standing in the shallows), not in lava. The jump is let go when it stops,
 * but not under a reaction that took the bot (`reacting`): it steers its own keys (7e: the air
 * reflex's jump up, pressed as it began, was let go here a tick later, and the bot sank 5 blocks at
 * health 2 in the 9 s of its swim up, `lowWater7e.itest.ts` ice-under).
 */
export function treadWater(bot: Bot, idle: () => boolean, reacting: () => boolean = () => false): void {
  const marked = bot as Bot & { __tread?: boolean };
  if (marked.__tread) return;
  marked.__tread = true;
  let holding = false;
  bot.on("physicsTick", () => {
    const want = !!bot.entity && bot.health > 0 && idle() && afloatWanted(bot);
    if (want) {
      if (!bot.getControlState("jump")) bot.setControlState("jump", true);
      holding = true;
    } else if (holding) {
      holding = false;
      if (!reacting()) bot.setControlState("jump", false);
    }
  });
  bot.on("death", () => {
    holding = false;
  });
}

/** 6i: mc.wait in the water: afloat meanwhile (jump held while afloatWanted), as a player waits there (36 programs of the runs' waits were cut by the air reflex). */
export async function waitAfloat(
  ctx: ActionContext,
  ms: number,
  // 6l: the wait itself (cook.ts cookingWait cooks on land meanwhile; it does nothing in the water).
  inner: (ctx: ActionContext, ms: number) => Promise<void> = sleep
): Promise<void> {
  const { bot } = ctx;
  let holding = false;
  const tick = (): void => {
    const want = !!bot.entity && bot.health > 0 && afloatWanted(bot);
    if (want && !bot.getControlState("jump")) {
      bot.setControlState("jump", true);
      holding = true;
    } else if (!want && holding) {
      bot.setControlState("jump", false);
      holding = false;
    }
  };
  bot.on("physicsTick", tick);
  try {
    await inner(ctx, ms);
  } finally {
    bot.removeListener("physicsTick", tick);
    if (holding) bot.setControlState("jump", false);
  }
}

/** Treading water holds the bot at the surface from at most this many cells of water over its eyes. */
const AFLOAT_WITHIN = 3;

/** In water with the water over it open to the air in every column of the box, the eyes in it or the bot not standing. */
export function afloatWanted(bot: Pick<Bot, "entity" | "blockAt">): boolean {
  const p = bot.entity.position;
  if (!holdsWater(bot.blockAt(p.floored()))) return false;
  const eyesIn = holdsWater(bot.blockAt(p.offset(0, 1.62, 0).floored()));
  if (!eyesIn && bot.entity.onGround) return false;
  const eye = p.offset(0, 1.62, 0);
  // Water falling down a shaft over the head: the air reflex's (5s: a block over the head stops it).
  if (fallingWaterAbove((q) => bot.blockAt(q), eye)) return false;
  for (const dx of [-0.299, 0.299]) {
    for (const dz of [-0.299, 0.299]) {
      const above = waterAbove((q) => bot.blockAt(q), { x: eye.x + dx, y: eye.y, z: eye.z + dz });
      // Near the surface only (3 cells of water or less over the eyes): deeper down, on a sea bed between a
      // program's dives, it stays there and the air reflex has it as before (a door, the way up).
      if (!above.open || above.cells > AFLOAT_WITHIN) return false;
    }
  }
  return true;
}

/**
 * Before work under water (a dig): onto the floor first when it is near (a block is dug five times
 * slower floating than standing, and five times again with the eyes in water), and with doors carried
 * a full breath from one when the air would not last the work and the way up. Null when nothing was
 * done; else what was.
 */
export async function readyToWorkUnderWater(ctx: ActionContext, workSeconds: () => number, options: { upSeconds?: number } = {}): Promise<string | null> {
  const { bot } = ctx;
  const eyesIn = (): boolean => holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored()));
  if (!eyesIn()) return null;
  const notes: string[] = [];
  if (!bot.entity.onGround) {
    const spot = doorSpot((p) => bot.blockAt(p), bot.entity.position);
    if (spot?.own && (await swimInto(ctx, spot.cell, 3000))) notes.push("down onto the floor to dig");
  }
  if (doorsCarried(bot) > 0 && eyesIn()) {
    const up = options.upSeconds ?? secondsToAir(bot) ?? 10;
    if (airSeconds(bot.oxygenLevel ?? 20) - 1 < workSeconds() + up) {
      const r = await airFromDoor(ctx);
      notes.push(r.text);
    }
  } else if (eyesIn() && secondsToAir(bot) === null && airSeconds(bot.oxygenLevel ?? 20) - 1 < workSeconds() + 2) {
    // Without doors under a ceiling (4o2): a breath from a pocket dug over the head first, if one can be.
    const r = await pocketBreath(ctx);
    if (r.breathed) notes.push(r.text);
  }
  return notes.length > 0 ? notes.join("; ") : null;
}

/**
 * The bot's own air, read only from its own entity's data. Mineflayer sets `bot.oxygenLevel` from
 * any entity's `air_supply` (its metadata handler does not check whose): under water a fish or an
 * axolotl beside the bot (6000 ticks of air) made it read 400 of 20 (4o, an ocean r3 run), and the
 * air reflex would not have come. Here the reading is the bot's alone, and writes from elsewhere are
 * ignored.
 */
export function ownAirOnly(bot: Bot): void {
  const marked = bot as Bot & { __ownAir?: boolean };
  if (marked.__ownAir) return;
  marked.__ownAir = true;
  let air = 20;
  Object.defineProperty(bot, "oxygenLevel", {
    configurable: true,
    get: () => air,
    set: () => undefined
  });
  bot._client.on("entity_metadata", (packet: { entityId: number; metadata: Array<{ key: number; value: unknown }> }) => {
    if (!bot.entity || packet.entityId !== bot.entity.id) return;
    const keys = (bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined>).player?.metadataKeys;
    const at = keys ? keys.indexOf("air_supply") : 1;
    for (const m of packet.metadata) if (m.key === at && typeof m.value === "number") air = Math.round(m.value / 15);
  });
  bot.on("respawn", () => {
    air = 20;
  });
}
