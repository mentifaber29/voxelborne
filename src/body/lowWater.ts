// 7e: under water at low health. z1n-s8 (2026-11-22, 24.4 min) drowned at health 1.7 with no food: the model's
// program went into the sea by its ice, mc.attack followed a salmon 13 down under the ice, and the air reflex began at
// 10 of 20 (under a ceiling it waits for what its way back needs). A drowning tick takes 2 health a second once the air
// is out, so at 2 or less any tick kills and at 4 or less two do. What a player does that hurt: no dive after a fish,
// and under water up at once, not when half the air is gone. Here:
// - the air at which the air reflex starts, by the health (drowningAtFor): at health 4 or less once a second's air is
//   lost, the usual start (6 of 20) from 12 up, between the two in proportion;
// - how deep a chase may take the eyes under the water's top (diveLimit): at health 6 or less no more than 2, else no
//   deeper than the air left brings the bot back up; mc.attack refuses a target out of reach below that (diveRefusal),
//   and a swim at a mob or a drop keeps the eyes within it (diveAim).
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { holdsWater, waterTop } from "./breathing";
import { airSeconds, SWIM_DOWN, SWIM_UP, waterAbove } from "./underwater";

type BlockAt = (p: Vec3) => Block | null;

/** At this health or less the air reflex starts once a second's air is lost: two drowning ticks kill. */
export const RISE_AT_ONCE_HEALTH = 4;
/** The air (of 20) that is a second lost (the client's points round: 18 is 277 ticks or less of the 300). */
export const RISE_AT_ONCE_AIR = 18;
/** From this health up the air reflex keeps its usual start. */
export const USUAL_START_HEALTH = 12;

/**
 * The air (0 to 20) at or below which the air reflex starts, by the health: RISE_AT_ONCE_AIR at
 * RISE_AT_ONCE_HEALTH or less, `usual` from USUAL_START_HEALTH up, in proportion between (17 at 5, 15 at 6,
 * 12 at 8, 9 at 10). A health not known: the usual.
 */
export function drowningAtFor(health: number, usual: number): number {
  if (!Number.isFinite(health) || health >= USUAL_START_HEALTH) return usual;
  if (health <= RISE_AT_ONCE_HEALTH) return Math.max(usual, RISE_AT_ONCE_AIR);
  const k = (health - RISE_AT_ONCE_HEALTH) / (USUAL_START_HEALTH - RISE_AT_ONCE_HEALTH);
  return Math.max(usual, Math.round(RISE_AT_ONCE_AIR - k * (RISE_AT_ONCE_AIR - usual)));
}

/** The reflex's words for its start: the health named when it brought the start forward. */
export function airWhy(oxygen: number, health: number, usual: number): string {
  const at = drowningAtFor(health, usual);
  return at > usual && oxygen > usual ? `running out of air (${oxygen}/20, health ${Math.round(health * 10) / 10}: up early, a drowning tick takes 2)` : `running out of air (${oxygen}/20)`;
}

/** At this health or less a chase keeps the eyes within SHALLOW_DIVE of the water's top. */
export const LOW_HEALTH_DIVE = 6;
export const SHALLOW_DIVE = 2;
/** Seconds of air kept back on a dive at better health: the estimate's error and the way up's start. */
const DIVE_MARGIN_S = 3;
/** The eyes this far over a target's middle still reach it with a sword (3 from the eyes to its box, a step aside). */
export const HIT_BELOW = 2.5;

/**
 * How far `p` is under the water's top over it, in blocks: 0 out of water, Infinity under a ceiling (no
 * air straight over it: a cave's roof, the sea's ice).
 */
export function depthUnderWater(blockAt: BlockAt, p: Vec3Like): number {
  const cell = new Vec3(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
  if (!holdsWater(blockAt(cell))) return 0;
  const above = waterAbove(blockAt, p);
  if (!above.open) return Infinity;
  const last = cell.offset(0, Math.max(0, above.cells - 1), 0);
  const top = waterTop(blockAt, last) ?? last.y + 1;
  return Math.max(0, top - p.y);
}

/**
 * The deepest the eyes may go under the water's top on a chase, in blocks: SHALLOW_DIVE at
 * LOW_HEALTH_DIVE or less; else as deep as the air left takes the bot down (SWIM_DOWN) and back up
 * (SWIM_UP) with DIVE_MARGIN_S to spare, and never less than SHALLOW_DIVE.
 */
export function diveLimit(health: number, oxygen: number): number {
  if (health <= LOW_HEALTH_DIVE) return SHALLOW_DIVE;
  return Math.max(SHALLOW_DIVE, (airSeconds(oxygen) - DIVE_MARGIN_S) / (1 / SWIM_DOWN + 1 / SWIM_UP));
}

const r1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * Why a chase under water does not go on down to a target out of reach whose middle is at `aim`, or
 * null: deeper than the eyes may go (diveLimit) by more than `reach` (a sword's HIT_BELOW; a drop is
 * picked up at the body), or at LOW_HEALTH_DIVE or less under a ceiling (at better health a ceiling is
 * the air reflex's, as before: 6w's flooded caves in full gear).
 */
export function diveRefusal(bot: Bot, aim: Vec3Like, reach = HIT_BELOW): string | null {
  const health = bot.health;
  const oxygen = bot.oxygenLevel ?? 20;
  const depth = depthUnderWater((p) => bot.blockAt(p), aim);
  const low = health <= LOW_HEALTH_DIVE;
  if (depth === Infinity) {
    return low ? `is under a ceiling in the water (no air straight over it), and at health ${r1(health)}/20 the bot goes under none: a drowning tick takes 2 health a second once the air is out. Heal first (eat), then come back` : null;
  }
  const limit = diveLimit(health, oxygen);
  if (depth - reach <= limit) return null;
  if (low) {
    return `is ${r1(depth)} under the water's top, and at health ${r1(health)}/20 the bot dives no deeper than ${SHALLOW_DIVE} (a drowning tick takes 2 health; a player this hurt does not dive). Heal first (eat), or catch fish with a fishing rod from the shore`;
  }
  return `is ${r1(depth)} under the water's top, and the air left (${oxygen}/20) brings the bot back up from no deeper than ${r1(limit)}: up for air first`;
}

/**
 * Where a swim at `aim` (a mob's middle, a drop) steers the feet: `aim`, or the point over it where the
 * eyes are as deep as diveLimit allows, when it is deeper (a ceiling over it: `aim` as it is).
 */
export function diveAim(bot: Bot, aim: Vec3): Vec3 {
  const depth = depthUnderWater((p) => bot.blockAt(p), aim);
  if (!Number.isFinite(depth)) return aim;
  const top = aim.y + depth;
  const lowestFeet = top - diveLimit(bot.health, bot.oxygenLevel ?? 20) - 1.62;
  return aim.y >= lowestFeet ? aim : new Vec3(aim.x, lowestFeet, aim.z);
}
