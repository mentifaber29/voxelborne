// Round held1 (docs/phases/held1.md): the open flight held by 17e's cave lock while a shooter shoots the bot.
// The coordinator's review of zone1 (zone1.itest.ts, case site17a, the fix arm, rep 2, the south start; the empty inventory, day
// 0, vanilla perception): out of the outpost's zone by 11 s, then the emulated outpost's pillagers followed the bot 65 off the
// tower. No weapon, arm_up with 2 planks could not make a table. The flight from the first bolt (21.7 s) ran 19 blocks up the
// hill onto a birch's top (feet y 82 on its leaves, from y 71): 19c's up rule (caveFlight.ts caveFlightKnobs.up: under the cave
// lock the open flight's refuge never lower than the feet, the higher first) holds wherever the lock does, and the lock holds for
// every bot out of full gear in the overworld, on the surface too. From the tree's top no cell 8 or more across lay at or over the
// feet (the place's fixture read offline: 2,240 such cells, none at y 82 or higher), so the open flight found no refuge and 17e's
// end held it: "no way away but into the open cave, out of gear for it: held". The answers after it (heldOutOfCave) are for a
// mob at hand (the pillar from a striker, 19c's dig-in, the walls before 17e's stand with strikers near, the stand): a pillager
// 7.2 to 7.5 off is none of them. The flight started again and was held again every 0.7 s, about 25 times between 39.5 and
// 92.7 s, while the pillager shot the bot from 20 to 7.8; take_cover came only at 7.8 (4 blocks), dead at 113.5 s, 12 bolts.
// The same hold met a shooter in the runs' traces twice: z19c-s3 (a skeleton 4.1 to 5.9 off in an open cave, zombies at hand:
// 19c's and 22e5's case since) and z20d-s5 (a parched 6.3 and 3 off, in the water at night beside husks).
// The owner's word (2026-12-04): "there is no such thing as not getting away, you can always run somewhere or wall yourself in":
// no flight ends with "0 blocks"; where the way back is shut another free way, else walls or dug in. 2026-12-02: from pillagers
// without armour and shield, out of their sight. 17e's lock stays: no flight into an open cave out of full gear.
// So (`sight`): held by the lock, in the fire of a walking shooter (one in sight of the bot that aims at it, within its shots'
// reach, or that hit it within HELD_HIT_MS) with no striker near (the hold's answers for a mob at hand are 17e's, 19c's and
// 22e's, as before): legs to a cell out of every such shooter's sight (pickOutOfSight) on the flight's search under the lock's
// `pass` (no open cave's cell, its walks under 8u's veto) and 22e2's away rule (no cell toward a known hostile), past none of
// them and no nearer any; on the surface at any height, below ground 19c's up rule (heldUpFrom: out of a cave upward). No such
// cell: the held end's answers as before (reflexes.ts heldOutOfCave: 19c's dig-in after two hits, 22e2's walls with their roof
// where blocks are carried); a second walls step of its own measured nothing more (the drill's `ledge`: both arms walled in, the
// skeleton shooting up through the side over the drop, walls.ts's "over a drop" side left open).
// HELD1=off: the line.
import type { Bot } from "mineflayer";
import { awayFromShooters, STAND_NEAR } from "./caveFlight";
import { WALKING_SHOOTERS } from "./caution";
import { SHOOT_RANGE } from "./climbRule";
import { knownHostiles } from "./mobKnown";
import { asSkeleton } from "./parched";
import { recentHits } from "./threats";

const off = (name: string): boolean => (process.env[name] ?? "on").trim().toLowerCase() === "off";

/** held1's switch (docs/phases/held1.md). */
export const heldShooterKnobs = {
  /** Held in a shooter's fire: out of its sight on a way that is not into the open cave (HELD1=off: the line). */
  sight: !off("HELD1")
};

/** A shooter that hit the bot within this long (ms) is shooting at it, seen or not (its arrows come every 1 to 3 s). */
export const HELD_HIT_MS = 5000;
/** The shooters read within this (twice their shots' reach, climbRule.ts SHOOT_RANGE: one farther that hit the bot counts too). */
export const HELD_FIRE_READ = 32;
/** The cell out of their sight is at least this far across from the bot (takeCover's own nearest: 2). */
export const HELD_MIN_ACROSS = 2;
/** A cell farther than this from the nearest shooter counts no more (the plain pick's FLIGHT_SAFE + 2). */
export const HELD_SAFE = 16;
/** At most this many legs out of their sight (each the open flight's REFUGE_LEG_MS at most). */
export const HELD_LEGS = 2;
/** What flies does not count as a striker near (the flights' NIGHT_FLYERS). */
const NOT_STRIKERS = new Set(["phantom", "vex"]);

/**
 * A walking shooter about the held bot: its id, kind, distance, feet, whether it sees the bot (its eyes to the bot's, blocks
 * only, within HELD_FIRE_READ) and whether it is within its shots' reach.
 */
export interface HeldShooter {
  id: number;
  name: string;
  distance: number;
  sees: boolean;
  inReach: boolean;
  position: { x: number; y: number; z: number };
}

/**
 * held1 (pure): the shooters the held bot stands in the fire of: those that see it and aim at it (within their shots' reach,
 * `inReach`) or hit it within HELD_HIT_MS (`hitBy`, their ids). None with a striker near (`strikersNear`: 17e's stand, 19c's
 * dig-in and 22e's walls and fight are the hold's answers for a mob at hand, kept as they are), nor with the switch off.
 */
export function heldFire<T extends { id: number; sees: boolean; inReach: boolean }>(shooters: ReadonlyArray<T>, hitBy: ReadonlySet<number>, strikersNear: number, on = heldShooterKnobs.sight): T[] {
  if (!on || strikersNear > 0) return [];
  return shooters.filter((s) => s.sees && (s.inReach || hitBy.has(s.id)));
}

/**
 * held1: heldFire on the bot: the walking shooters it knows within HELD_FIRE_READ (vanilla perception: seen, heard or hitting),
 * each one's sight of the bot's eyes from its own (climbRule.ts shooterSeeing's test) and its shots' reach, the hits the server
 * named within HELD_HIT_MS, and the other hostiles within STAND_NEAR (caveFlight.ts: the stand's near).
 */
export function heldFireOf(bot: Bot, now = Date.now()): HeldShooter[] {
  if (!bot.entity || bot.health <= 0) return [];
  const eyes = bot.entity.position.offset(0, 1.62, 0);
  const hostiles = knownHostiles(bot, HELD_FIRE_READ, undefined, now);
  const strikers = hostiles.filter((e) => e.distance <= STAND_NEAR && !WALKING_SHOOTERS.has(e.name) && !NOT_STRIKERS.has(e.name)).length;
  const hitBy = new Set(recentHits(bot, HELD_HIT_MS, now).map((h) => h.id));
  const shooters: HeldShooter[] = [];
  for (const e of hostiles) {
    if (!WALKING_SHOOTERS.has(e.name)) continue;
    const entity = bot.entities[e.id];
    if (!entity?.position) continue;
    const from = entity.position.offset(0, (entity.height ?? 1.8) * 0.85, 0);
    const d = from.distanceTo(eyes);
    const reach = SHOOT_RANGE[asSkeleton(e.name)] ?? SHOOT_RANGE.skeleton;
    const sees = d <= HELD_FIRE_READ && (d < 0.5 || !bot.world.raycast(from, eyes.minus(from).normalize(), d));
    shooters.push({ id: e.id, name: e.name, distance: e.distance, sees, inReach: d <= reach, position: { x: entity.position.x, y: entity.position.y, z: entity.position.z } });
  }
  return heldFire(shooters, hitBy, strikers);
}

/**
 * held1 (pure): 19c's up rule for the pick out of their sight: the feet's y below ground (`below`: gatherFood.ts undergroundAt,
 * passed in; the owner's word of 2026-12-03 is the way out of a cave, "always up if at all possible, never down"), none on the
 * surface (the review's tree top: no cell at or over its feet).
 */
export function heldUpFrom(below: boolean, feetY: number): number | undefined {
  return below ? feetY : undefined;
}

/**
 * held1 (pure): where the held bot at `here` goes out of the shooters' fire: of the cells the flight's search reached (under the
 * lock's pass and the away rule, outside the zones), the one safest soonest that no shooter sees a bot standing in (`sight`,
 * Infinity for none: reflexes.ts witchSightReader with the shooters' feet), at least HELD_MIN_ACROSS across, past none of them and
 * no nearer to any than the bot is now (caveFlight.ts awayFromShooters), not lower than `upFrom` where given, none ruled out;
 * its score the plain pick's (the nearest shooter's distance up to HELD_SAFE, less a quarter a step). Null: none.
 */
export function pickOutOfSight<C extends { x: number; y: number; z: number; steps: number; hot?: boolean }>(cells: ReadonlyArray<C>, here: { x: number; y: number; z: number }, shooters: ReadonlyArray<{ x: number; z: number }>, sight: (c: C) => number, upFrom?: number, ruledOut: ReadonlySet<string> = new Set()): (C & { safety: number }) | null {
  if (shooters.length === 0) return null;
  let best: (C & { safety: number }) | null = null;
  let bestScore = -Infinity;
  for (const c of cells) {
    if (c.hot || ruledOut.has(`${c.x},${c.y},${c.z}`)) continue;
    if (Math.hypot(c.x + 0.5 - here.x, c.z + 0.5 - here.z) < HELD_MIN_ACROSS) continue;
    if (upFrom !== undefined && c.y < upFrom) continue;
    if (!awayFromShooters(here, c, shooters)) continue;
    const safety = Math.min(...shooters.map((s) => Math.hypot(c.x + 0.5 - s.x, c.z + 0.5 - s.z)));
    const score = Math.min(safety, HELD_SAFE) - c.steps / 4;
    // The sight (rays) read last, only for a cell that would be the best so far.
    if (score <= bestScore || sight(c) !== Infinity) continue;
    bestScore = score;
    best = { ...c, safety };
  }
  return best;
}

/** held1: the shooters in words: "pillager 7.2 blocks away, skeleton 21.3 blocks away", at most three. */
export function fireWords(fire: ReadonlyArray<{ name: string; distance: number }>): string {
  const words = fire.slice(0, 3).map((s) => `${s.name} ${Math.round(s.distance * 10) / 10} blocks away`);
  return `${words.join(", ")}${fire.length > 3 ? ` and ${fire.length - 3} more` : ""}`;
}
