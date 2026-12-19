// Round 23a (docs/phases/23a.md): the half that acts of floatingFloor.ts (read its header): off a floating floor on foot, to the
// nearest cell over a floor that holds, as magmaWayOff.ts steps off magma (its reading of lava on the way and beside the stand),
// with no block placed and none dug (fireWayOut.ts walkToCell: the keys alone).
//
// 23a2 (docs/phases/23a2.md; 23a's open point 14, taken with its recommendation by the owner's standing word): a reaction that
// stands begun on a floating floor with a known hostile within 3 ran at once with the floor's refusals lifted (no walk under a
// mob's blows: 23a's band drill, the step off under two zombies' blows 9.2 to 2.5, dead). Its own blocks then go up on the
// floating floor, which falls with the bot in it: over plain air a fall of 5 (23a's final fix, `break_off`'s walls, dead after
// it), over lava as at z23c's place (one gravel thick, air under it, the lava sea 2 below that) the bot into the lava with the
// band. Now where the floor lies over lava or a drop the health does not outlive (floatingDangerUnder: endermanFight.ts
// fallingFloorUnder's first reading, before 23a's widening), such a reaction steps off it first even with a mob at hand: away
// from the known hostiles (wayOffFloating's `away` with `wholeWay`: no point of the way nearer to one of them than the bot is,
// never toward them nor past one), for a short time at most (reflexes.ts FLOAT_AT_HAND_MS);
// where no floor that holds lies away from them, or over a fall the health outlives, 23a's answer as before (atHandWayOff;
// atHandStepKnobs.on, false: the line).
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import type { ActionContext } from "./context";
import { fallingFloorUnder } from "./endermanFight";
import { type FireLookup, feetIn, floorUnder, openWay, standableOutOfFire, walkToCell } from "./fireWayOut";
import { floatingAt, floatingFloorAt, floatingFloorsAt, where } from "./floatingFloor";
import { type ColumnMemo, lavaBesideStand, lavaOnWay } from "./magmaWayOff";

/** 23a2 (docs/phases/23a2.md): a reaction that stands steps off a floating floor over lava or a deadly drop first even with a mob at hand; false: 23a's answer (the line). */
export const atHandStepKnobs = { on: true };

/** Rings a cell off the floor is looked for in. */
const LOOK = 6;
/** The most a cell's floor may stand over the floor the bot stands on: a jump lifts the feet 1.25. */
const MAX_RISE = 1.2;
/** The walk off: its time in all, a way held up this long given up for the next cell, cells tried at most. */
export const STEP_OFF_MS = 4000;
const STALL_MS = 750;
const TRIES = 4;

export interface FloatingWayOff {
  cell: Vec3;
  ring: number;
  rise: number;
}

/**
 * The cell to step to off a floating floor from `here` (the feet), or null: a stand out of fire and lava over a block that is
 * no floating block (standableOutOfFire), at most a jump up, no lava beside it (lavaBesideStand), a straight way with room
 * (openWay) and no lava on it (lavaOnWay); the nearest by the way's length, a level up or down counting half a block.
 * `given` (cells as "(x, y, z)") are left out. With `away` (the known hostiles' places), only a cell no nearer to any of them
 * than `here` is (the owner's flee-first rule: never toward the danger). With `wholeWay` too (23a2, a step off with a mob at
 * hand), no point of the straight way to the cell nearer to any of them than `here` (never past one, nor through the group).
 * Pure but for the lookups.
 */
export function wayOffFloating(lookup: FireLookup, here: Vec3Like, given: Set<string> = new Set(), look = LOOK, away: readonly Vec3Like[] = [], wholeWay = false): FloatingWayOff | null {
  const floor = floorUnder(lookup, here);
  const level = floor ? floor.level : Math.floor(here.y + 0.2);
  const feetFrom = floor ? floor.top : here.y;
  const fx = Math.floor(here.x);
  const fz = Math.floor(here.z);
  const memo: ColumnMemo = new Map();
  let best: (FloatingWayOff & { cost: number }) | null = null;
  for (let r = 1; r <= look; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        for (let dy = -1; dy <= 1; dy++) {
          const cell = new Vec3(fx + dx, level + dy, fz + dz);
          if (given.has(cell.toString())) continue;
          const cost = Math.hypot(cell.x + 0.5 - here.x, cell.z + 0.5 - here.z) + Math.abs(dy) * 0.5;
          if (best && cost >= best.cost) continue;
          if (away.some((m) => Math.hypot(cell.x + 0.5 - m.x, cell.z + 0.5 - m.z) < Math.hypot(here.x - m.x, here.z - m.z))) continue;
          // 23a2: the way's distance to a mob grows from `here` on only where it leads no part toward it.
          if (wholeWay && away.some((m) => (cell.x + 0.5 - here.x) * (m.x - here.x) + (cell.z + 0.5 - here.z) * (m.z - here.z) > 0)) continue;
          if (!standableOutOfFire(lookup, cell)) continue;
          if (floatingAt(lookup, cell.offset(0, -1, 0))) continue;
          const rise = feetIn(lookup, cell) - feetFrom;
          if (rise > MAX_RISE) continue;
          if (lavaBesideStand(lookup, cell, memo)) continue;
          if (!openWay(lookup, here, cell, level)) continue;
          if (lavaOnWay(lookup, here, cell, level, memo)) continue;
          best = { cell, ring: r, rise, cost };
        }
      }
    }
  }
  if (!best) return null;
  const { cell, ring, rise } = best;
  return { cell, ring, rise };
}

/**
 * 23a2: the danger under the floating floor the body with its feet at `feet` stands on: endermanFight.ts fallingFloorUnder's
 * first reading (a floor that falls over lava or fire, or over a drop the health does not outlive; not 23a's widening) in a
 * column of its box, or null (a fall the health outlives, water under it, no floating floor). Pure but for the lookup.
 */
export function floatingDangerUnder(lookup: FireLookup, feet: Vec3Like, health: number): string | null {
  for (const floor of floatingFloorsAt(lookup, feet)) {
    const reading = fallingFloorUnder(lookup, floor.cell.offset(0, 1, 0), health, false);
    if (reading) return reading;
  }
  return null;
}

/**
 * 23a2: a reaction that stands begun on a floating floor with a known hostile at hand: the danger under the floor and the way
 * off it away from the known hostiles (`away`, their places: no cell nor any point of the straight way to it nearer to any of
 * them than the bot is: never toward them, never past one), or null for 23a's answer (the reaction at once with the floor's
 * refusals lifted): no danger under it (floatingDangerUnder), or no floor that holds so within reach on foot (wayOffFloating).
 * stepOffFloating(ctx, ms, away, true) walks the same way. Pure but for the lookup.
 */
export function atHandWayOff(lookup: FireLookup, feet: Vec3Like, health: number, away: readonly Vec3Like[]): { danger: string; way: FloatingWayOff } | null {
  const danger = floatingDangerUnder(lookup, feet, health);
  if (!danger) return null;
  const way = wayOffFloating(lookup, feet, new Set(), LOOK, away, true);
  return way ? { danger, way } : null;
}

/**
 * Off a floating floor on foot (stepOff): to the cell wayOffFloating gives, by fireWayOut's walk to the cell's middle at rest
 * (no block placed, none dug), a way held up STALL_MS given up for the next, at most TRIES cells in `ms`. Off once on the
 * ground with no floating block under the box. Every key let go at the end. `away`: the known hostiles' places, never
 * stepped toward (wayOffFloating; `wholeWay`: nor past one on the way, 23a2).
 */
export async function stepOffFloating(ctx: ActionContext, ms = STEP_OFF_MS, away: readonly Vec3Like[] = [], wholeWay = false): Promise<{ off: boolean; text: string }> {
  const { bot } = ctx;
  const lookup: FireLookup = (p) => bot.blockAt(p);
  const start = Date.now();
  const deadline = start + ms;
  const given = new Set<string>();
  const told: string[] = [];
  const first = floatingFloorAt(lookup, bot.entity.position);
  const offNow = (): boolean => bot.entity.onGround && !floatingFloorAt(lookup, bot.entity.position);
  for (let tries = 0; tries < TRIES && Date.now() < deadline - 300 && !offNow(); tries++) {
    const way = wayOffFloating(lookup, bot.entity.position.clone(), given, LOOK, away, wholeWay);
    if (!way) {
      if (tries === 0) told.push(`no floor that holds within ${LOOK} on foot${away.length ? " away from the danger" : ""}`);
      break;
    }
    const walked = await walkToCell(ctx, way.cell, {
      ms: deadline - Date.now(),
      sprint: false,
      stallMs: STALL_MS,
      precise: true,
      edgeStops: true,
      done: (atCell) => atCell && offNow(),
      stale: () => !standableOutOfFire(lookup, way.cell) || floatingAt(lookup, way.cell.offset(0, -1, 0))
    });
    told.push(`the way to ${way.cell} ${walked === "done" ? "walked" : walked === "time" ? "not walked in time" : walked === "edge" ? "held at an edge" : "held up"}`);
    if (walked === "done") break;
    given.add(way.cell.toString());
  }
  const secs = ((Date.now() - start) / 1000).toFixed(1);
  const off = offNow();
  const p = bot.entity.position;
  const from = first ? `off the ${first.name} at ${where(first.cell)}` : "off the floating floor";
  return { off, text: off ? `${from} on foot to (${Math.floor(p.x)}, ${Math.floor(p.y + 0.2)}, ${Math.floor(p.z)}) in ${secs} s (${told.join("; ")})` : `still on the floating floor: ${told.join("; ") || "no way"}, ${secs} s` };
}
