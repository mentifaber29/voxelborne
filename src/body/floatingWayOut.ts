// Round float1 (docs/phases/float1.md): tobycm1 run 10-r2 (vb-tobycm1-10-toby-r2) gave up at 129.9 min with full gear, the
// Nether and 14 pearls. The walk toward the fortress dropped it from a ledge onto one gravel over a lava lake at (-82, 31,
// -159): lava on every side, the fortress's wall three off, a roof of netherrack five over the feet. 23a's rule then refused
// every block (a pillar, a lava bridge, netherrack against the fortress, a crafting table), its step off on foot found "no floor
// that holds within 6 on foot" ten times, and after 20 programs in 3.6 min the model finished with a give-up. Its 14 pearls stayed
// in the bag: the End run's floor (pearlsKept.ts) refuses a program's throw under 14.
//
// The owner's words of 2026-12-13 (translated): "Yes, standing on a floating gravel block he must not build, that is right. But
// then he has to take a step aside, or get away from there. If he wants to build, that is to be cut off and he has to get away.
// Only standing there and then giving up makes no sense."
//
// So the body's way off a floating floor (reflexes.ts off_floating_floor; floatingFloor.ts float1Knobs.ways), the way a player
// gets off, none of it placing a block:
// 1. On foot to the nearest floor that holds (23a's stepOffFloating: straight ways, no lava on them).
// 2. The walk's planner to a floor that holds within PLAN_LOOK (a simple jump over a gap (10c: allowed everywhere, over lava
//    too), a dig into a wall, a way round): the plugin's own moves and prices, a plan that would place a block refused.
// 3. An ender pearl to a landing that holds (lavaPearl.ts aimPearl: a dry floor that is no floating block, two cells of air,
//    no lava beside), only an aim every draw of the throw's spread comes down on (holds): from a floor that still stands, a
//    throw that may miss is no way. The landing's PEARL_DAMAGE is taken only above it. In an End run before the End the floor
//    of 14 kept pearls holds as for a program's throw, but where the floor lies over lava or a drop the health does not outlive
//    (floatingStep.ts floatingDangerUnder): the owner's word of 10o2 ("only in mortal danger"), as escape_lava's pearl; a floor
//    of falling blocks over lava with no other way off is that (one block set or dug beside it, and it goes).
// Where none of them gets it off: its words, and 23a's quiet before the next try.
import { goals } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { sleep, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { type FireLookup } from "./fireWayOut";
import { float1Knobs, floatingAt, floatingFloorAt, noteWayOff, where } from "./floatingFloor";
import { floatingDangerUnder, stepOffFloating } from "./floatingStep";
import { equipUnlocked } from "./items";
import { stateLookup } from "./lavaEscape";
import { isLava, type Lookup } from "./lavaFlow";
import { aimPearl, PEARL_DAMAGE, PEARL_REACH, QUICK_REACH, type PearlAim } from "./lavaPearl";
import { runGoal, stopNavigation, withWalkVeto } from "./nav";
import { PEARLS_KEPT, pearlThrowRefusalOf } from "./pearlsKept";

/** float1: the rings round the feet a floor that holds is looked for in by the planner's way, and the levels under and over. */
export const PLAN_LOOK = 5;
const PLAN_DOWN = 1;
const PLAN_UP = 2;
/** float1: the planner's way off: its time in all (the plan and the walk). */
export const PLAN_WAY_MS = 6000;
/** float1: the pearl's way: health over the landing's PEARL_DAMAGE by this at least. */
const PEARL_HEALTH_MARGIN = 1;
/** float1: the teleport looked for this long after the throw (lavaEscape.ts PEARL_WAIT_MS). */
const PEARL_WAIT_MS = 3000;
/** float1: the time the way off takes at most in all (reflexes.ts off_floating_floor's limit, a margin beside it). */
export const WAYS_OFF_MS = 15000;

const FIRES = new Set(["fire", "soul_fire"]);

/** Off the floating floor: on the ground with no floating block under the box. */
function offNow(ctx: ActionContext): boolean {
  const { bot } = ctx;
  return !!bot.entity?.onGround && !floatingFloorAt((p) => bot.blockAt(p), bot.entity.position);
}

/**
 * float1: the cells the planner's way may end in (GoalCompositeAny of them): over a floor that holds (a full block, no floating
 * one, not magma), the feet's and the head's cells no lava or fire, open or a block the walk may dig, within PLAN_LOOK rings of
 * the feet, PLAN_DOWN under to PLAN_UP over their level; the nearest first. Pure but for the lookup.
 */
export function plannerCells(lookup: FireLookup, feet: Vec3, look = PLAN_LOOK): Vec3[] {
  const fx = Math.floor(feet.x);
  const fz = Math.floor(feet.z);
  const level = Math.floor(feet.y + 0.2);
  const out: Array<{ cell: Vec3; d: number }> = [];
  for (let dx = -look; dx <= look; dx++) {
    for (let dz = -look; dz <= look; dz++) {
      for (let dy = -PLAN_DOWN; dy <= PLAN_UP; dy++) {
        if (dx === 0 && dz === 0) continue;
        const cell = new Vec3(fx + dx, level + dy, fz + dz);
        const below = lookup(cell.offset(0, -1, 0));
        if (!below || below.boundingBox !== "block" || below.name === "magma_block" || floatingAt(lookup, cell.offset(0, -1, 0))) continue;
        const room = [lookup(cell), lookup(cell.offset(0, 1, 0))];
        if (room.some((b) => !b || isLava(b as never) || FIRES.has(b.name) || (b.boundingBox !== "block" && b.boundingBox !== "empty"))) continue;
        out.push({ cell, d: Math.hypot(dx, dz) + Math.abs(dy) * 0.5 });
      }
    }
  }
  return out.sort((a, b) => a.d - b.d).map((o) => o.cell);
}

/** float1: the planner's way off (2): the walk to the nearest floor that holds, no plan that places a block walked. */
async function plannerWayOff(ctx: ActionContext, ms: number): Promise<string> {
  const { bot } = ctx;
  const cells = plannerCells((p) => bot.blockAt(p), bot.entity.position.clone());
  if (cells.length === 0) return `the walk's planner: no floor that holds within ${PLAN_LOOK}`;
  const placing = withWalkVeto(ctx, (path) =>
    path.some((m) => ((m as { toPlace?: unknown[] }).toPlace?.length ?? 0) > 0) ? new ActionError("cannot_place", "a way that places a block (none from a floating floor)") : null
  );
  const goal = new goals.GoalCompositeAny(cells.map((c) => new goals.GoalBlock(c.x, c.y, c.z)));
  const t0 = Date.now();
  try {
    await runGoal(placing, goal, ms, "off the floating floor (the walk's planner: a jump, a dig, a way round; no block placed)");
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    const why = error instanceof Error ? error.message : String(error);
    return `the walk's planner to ${cells.length} floors that hold within ${PLAN_LOOK}: ${why.slice(0, 160)} (${((Date.now() - t0) / 1000).toFixed(1)} s)`;
  } finally {
    stopNavigation(bot);
  }
  await waitFor(ctx, () => bot.entity.onGround, 1000, 50);
  const p = bot.entity.position;
  return `the walk's planner to (${Math.floor(p.x)}, ${Math.floor(p.y + 0.2)}, ${Math.floor(p.z)}) in ${((Date.now() - t0) / 1000).toFixed(1)} s`;
}

/** float1: whether the pearl's way may throw now, and why not (pure): pearls, health, the End run's floor of 14. */
export function pearlWayRefusal(s: { pearls: number; health: number; floorRefusal: string | null; danger: string | null }): string | null {
  if (s.pearls <= 0) return "no ender pearl carried";
  if (s.health <= PEARL_DAMAGE + PEARL_HEALTH_MARGIN) return `health ${Math.round(s.health)}: the landing's ${PEARL_DAMAGE} would leave too little`;
  if (s.floorRefusal && !s.danger) return `no pearl: the ${PEARLS_KEPT} an End run keeps, and the floor lies over a fall the health outlives`;
  return null;
}

/** float1: the pearl's way off (3): an aim that holds at a landing that is no floating floor, thrown standing. */
async function pearlWayOff(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const count = (name: string): number => bot.inventory.items().filter((i) => i.name === name).reduce((n, i) => n + i.count, 0);
  const pearls = count("ender_pearl");
  const blocks: FireLookup = (p) => bot.blockAt(p);
  const danger = floatingDangerUnder(blocks, bot.entity.position, bot.health);
  const refusal = pearlWayRefusal({ pearls, health: bot.health, floorRefusal: pearls > 0 ? pearlThrowRefusalOf(bot, pearls, count("ender_eye")) : null, danger });
  if (refusal) return `pearl: ${refusal}`;
  const fast = stateLookup(bot);
  const seen = new Map<string, Block | null>();
  const lookup: Lookup =
    fast ??
    ((c) => {
      const k = `${c.x},${c.y},${c.z}`;
      let b = seen.get(k);
      if (b === undefined) {
        b = bot.blockAt(c, false);
        seen.set(k, b);
      }
      return b;
    });
  const accept = (cell: Vec3): boolean => !floatingAt(lookup as FireLookup, cell.offset(0, -1, 0));
  const p0 = bot.entity.position;
  const eyes = { x: p0.x, y: p0.y + ((bot.entity as { eyeHeight?: number }).eyeHeight ?? 1.62), z: p0.z };
  const t0 = Date.now();
  let aim: PearlAim | null = aimPearl(lookup, eyes, { x: 0, y: 0, z: 0 }, QUICK_REACH, accept);
  if (!aim?.holds) {
    const far = aimPearl(lookup, eyes, { x: 0, y: 0, z: 0 }, PEARL_REACH, accept);
    if (far?.holds) aim = far;
  }
  const aimMs = Date.now() - t0;
  if (!aim?.holds) return `pearl: no landing that holds a throw reaches surely within ${PEARL_REACH} (${aimMs} ms aiming${aim ? `; the best at ${where(aim.cell)}, ${Math.round((aim.share ?? 0) * 100)} % of the throw's spread landing` : ""})`;
  const under = pearls - 1 < PEARLS_KEPT && danger ? `, ${pearls - 1} left, under the ${PEARLS_KEPT} an End run keeps: ${danger} (the owner's word: in mortal danger the pearl)` : `, ${pearls - 1} left`;
  await equipUnlocked(ctx, "ender_pearl");
  stopNavigation(bot);
  bot.clearControlStates();
  const from = bot.entity.position.clone();
  const jump = Math.min(3, Math.max(1, from.distanceTo(aim.arrive) - 0.5));
  await bot.look(aim.yaw, aim.pitch, true);
  bot.activateItem();
  await sleep(ctx, 100);
  bot.deactivateItem();
  const moved = await waitFor(ctx, () => bot.entity.position.distanceTo(from) > jump, PEARL_WAIT_MS, 25);
  const what = `an ender pearl to ${where(aim.cell)} ${aim.distance.toFixed(1)} off${aim.safe ? "" : " (at a rim)"} (${aimMs} ms aiming${under})`;
  if (!moved) return `pearl: ${what}: no teleport within ${PEARL_WAIT_MS / 1000} s`;
  await waitFor(ctx, () => bot.entity.onGround, 1500, 25);
  const p = bot.entity.position;
  return `${what}: landed at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;
}

/**
 * float1: off a floating floor the way a player gets off (the header): on foot (23a), the walk's planner, an ender pearl; with
 * float1Knobs.ways false, 23a's step on foot alone (the line). Noted for the refusals' words (floatingFloor.ts noteWayOff).
 */
export async function getOffFloating(ctx: ActionContext): Promise<{ off: boolean; text: string; how: string }> {
  const { bot } = ctx;
  const first = floatingFloorAt((p) => bot.blockAt(p), bot.entity.position);
  const step = await stepOffFloating(ctx);
  if (step.off || !float1Knobs.ways) {
    noteWayOff(bot, step, first?.cell ?? null);
    return { ...step, how: step.off ? "foot" : "none" };
  }
  const told = [step.text.replace(/^still on the floating floor: /, "on foot: ")];
  bot.emit("floating_way" as never, `on foot: ${step.text}` as never);
  const planned = await plannerWayOff(ctx, PLAN_WAY_MS);
  bot.emit("floating_way" as never, planned as never);
  told.push(planned);
  let how = "planner";
  if (!offNow(ctx)) {
    const thrown = await pearlWayOff(ctx);
    bot.emit("floating_way" as never, thrown as never);
    told.push(thrown);
    how = "pearl";
  }
  const off = offNow(ctx);
  const p = bot.entity.position;
  const from = first ? `off the ${first.name} at ${where(first.cell)}` : "off the floating floor";
  const text = off ? `${from} to (${Math.floor(p.x)}, ${Math.floor(p.y + 0.2)}, ${Math.floor(p.z)}): ${told.join("; ")}` : `still on the floating floor, no way off found: ${told.join("; ")}`;
  const out = { off, text, how: off ? how : "none" };
  noteWayOff(bot, out, first?.cell ?? null);
  return out;
}
