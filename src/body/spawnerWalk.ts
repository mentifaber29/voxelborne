// Round 19e3 (docs/phases/19e3.md), part 2: the walk out of a fortress standing by a blaze spawner. The owner's word of
// 2026-12-04 on 19e2's question 4 (19e2's open point 1): on the walk out past a spawner the walk stood by it,
// "make the walk not stand by a blaze spawner", narrowly: only near a blaze spawner with blazes about.
//
// The drill (fortressFood19e.itest.ts, 19e's place on z19g-s8's fortress: the FOOD OUT walk from the first spawner past the
// second, B (-805, 58, 560), to the portal (-682, 71, 598)), the line (19e2 as merged), 2 reps traced every 0.1 s within 8 of B:
// 30.6 and 23.2 s there, 25.2 and 13.9 of them stood still:
// - the whole-way plan (nav.ts stagedGoto: the plugin's A* for up to its 10 s thinkTimeout, the bot standing): 10.0 and 10.1 s,
//   each a walk begun again beside the spawner (a cut, a "stuck"), "staged_walk round 0: timeout" at 0 to 4 blocks from it,
//   the fire of its blazes on the bot meanwhile (4 hits in rep 1);
// - the guard's shield left up after the plugin's dig: shieldBeside forgets the guard when the hand digs (bot.targetDigBlock)
//   and lowers nothing, so a shield raised to a burst stayed up after the dig with nobody to lower it, the walk at a fifth of its
//   pace (useSlow.ts) and no sprint: 12.2 s at 0.5 a second from 9 to 13 blocks off B in rep 1, until a meal took the hand.
//   A player cannot dig or place a block with the shield raised (the client's attack and use wait while an item is in use);
//   the shield comes down for it;
// - the sneak at the platform's rim: the plugin's own bridging (mineflayer-pathfinder moveToEdge: back and sneak to the edge,
//   the block placed under it to walk on), the guard's shield up beside it (1.3 and 1.7 s at 0.1 a second); not 17e's
//   momentum stop (its edge_hold not once): no change of it.
//
// So, with the walk out's lock (foodOutBlazes.ts walkOutLockOf: FOOD OUT, or all the rods) in the Nether, a spawner within
// SPAWNER_NEAR and a blaze the bot knows of (mobKnown.ts) within BLAZE_NEAR (spawnerWalkOf):
// - `quickPlan`: the whole-way plan of a staged walk taken after QUICK_PLAN_MS when the best way it has found by then is worth
//   walking (nav.ts partialWorthWalking, as a plan out of its 10 s is), walked in stages as such a way is, and planned again
//   where it ends (the next plan a full one away from the spawner); QUICK_PLANS a walk at most, not counted among its
//   PARTIAL_ROUNDS;
// - `shieldDown`: the guard's shield lowered when the plugin digs on the walk (reflexes.ts shieldBeside), not forgotten up;
//   raised again by the guard after the dig as before. Not for the plugin's blocks (its pillar, its bridging at the rim): the
//   drill's first try lowered it for them too, and in the bridging 2 blocks from two blazes 4 fireballs hit, the fire and the
//   hits a break-off's walls (docs/phases/19e3.md, the smoke); the shield beside those stays as it was.
// - `wallsOut`: the walls left by the walk out. The drill's smoke (the fix's first try, 1 rep): fire and 7 blaze hits by the
//   spawner, a break-off's walls 9 off it (health 14 to 16), and then for 325 s a loop: the model's walk to the portal planned
//   its way up through the walls' roof, dug it, and the tick's roof_up (reflexes.ts, 13q: walled in with a blaze about, the
//   cell over the head open) put it back and cut the walk, 31 times, at health 20 (19e2's record has the same in both arms:
//   roof_up 7, 1, 5 and 7 times in 4 of its 12 traced reps). So: with the walk out's lock, the program's walk out under way
//   (mc.goTo, or the hunt's walk out of the fortress first) and the health at WALLS_OUT_HEALTH or more, a spawner within
//   SPAWNER_NEAR, roof_up leaves the walls to the walk (wallsLeftOf; the trace's "walls" line says so). Below that health, or
//   with no walk out under way, the walls' roof as before (the owner's word: a roof over every walling).
// Everything else as before: the shield to a fireball or a burst due beside the walk (20c2's rule for far blazes is its own),
// the cage, the defend's rules of 19e2, the plugin's bridging and 17e's stop at a deadly rim, the break-off and its walls.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { normalizeDimension } from "../core/worldState";
import { walkOutLockOf } from "./foodOutBlazes";
import { mobKnown } from "./mobKnown";

/** 19e3: the round's switches (SPAWNERWALK19E3=off: the line, both off). */
export const spawnerWalkKnobs = {
  /** A staged walk's whole-way plan by a blaze spawner on the walk out taken after QUICK_PLAN_MS when worth walking (nav.ts stagedGoto). */
  quickPlan: process.env.SPAWNERWALK19E3 !== "off",
  /** The guard's shield lowered for the plugin's dig on the walk by a blaze spawner, not forgotten up (reflexes.ts shieldBeside). */
  shieldDown: process.env.SPAWNERWALK19E3 !== "off",
  /** The tick's roof_up leaves the walls to the walk out at WALLS_OUT_HEALTH or more by a spawner (reflexes.ts, wallsLeftOf). */
  wallsOut: process.env.SPAWNERWALK19E3 !== "off"
};

/** The walls are left to the walk out at this health or more (the break-off ends at 16; the walls heal on to it meanwhile). */
export const WALLS_OUT_HEALTH = 18;

/** A spawner this near the bot (blocks) counts as the walk's being by it. */
export const SPAWNER_NEAR = 16;
/** A blaze the bot knows of this near (blocks) counts as blazes about. */
export const BLAZE_NEAR = 16;
/** The whole-way plan by the spawner is taken after this long (ms) when the way it has found is worth walking. */
export const QUICK_PLAN_MS = 2000;
/** So many quick plans a walk at most. */
export const QUICK_PLANS = 3;

/** 19e3 (pure): what spawnerWalkOf reads. */
export interface SpawnerWalkRead {
  /** The walk out's lock ("FOOD OUT", "all the rods"), or null. */
  lock: string | null;
  /** The nearest spawner's distance, or null for none within SPAWNER_NEAR. */
  spawner: number | null;
  /** The nearest blaze the bot knows of, its distance, or null for none within BLAZE_NEAR. */
  blaze: number | null;
}

/** 19e3 (pure): the reason the walk counts as by a blaze spawner on the walk out, or null. */
export function spawnerWalkWhy(r: SpawnerWalkRead): string | null {
  if (r.lock === null || r.spawner === null || r.blaze === null) return null;
  if (r.spawner > SPAWNER_NEAR || r.blaze > BLAZE_NEAR) return null;
  return `${r.lock}, a spawner ${r.spawner.toFixed(1)} off, a blaze ${r.blaze.toFixed(1)} off`;
}

/** 19e3: the nearest blaze the bot knows of within BLAZE_NEAR, its distance, or null. */
function knownBlaze(bot: Bot): number | null {
  const here = bot.entity?.position;
  if (!here) return null;
  let best: number | null = null;
  for (const e of Object.values(bot.entities ?? {}) as Entity[]) {
    if (e?.name !== "blaze" || !e.position) continue;
    const d = e.position.distanceTo(here);
    if (d > BLAZE_NEAR || (best !== null && d >= best) || !mobKnown(bot, e)) continue;
    best = d;
  }
  return best;
}

/** 19e3: the nearest spawner within SPAWNER_NEAR, its distance, or null. */
function spawnerNear(bot: Bot): number | null {
  const id = bot.registry?.blocksByName?.spawner?.id;
  const here = bot.entity?.position;
  if (id === undefined || !here || typeof bot.findBlocks !== "function") return null;
  let best: number | null = null;
  for (const c of bot.findBlocks({ matching: id, maxDistance: SPAWNER_NEAR, count: 4 })) {
    const d = c.offset(0.5, 0.5, 0.5).distanceTo(here);
    if (best === null || d < best) best = d;
  }
  return best;
}

/** 19e3: the reason the walk counts as by a blaze spawner on the walk out now (in the Nether), or null. */
export function spawnerWalkOf(bot: Bot): string | null {
  if (normalizeDimension(bot.game?.dimension) !== "the_nether") return null;
  const lock = walkOutLockOf(bot);
  if (lock === null) return null;
  const blaze = knownBlaze(bot);
  if (blaze === null) return null;
  return spawnerWalkWhy({ lock, spawner: spawnerNear(bot), blaze });
}

/** 19e3 (pure): what wallsLeftOf reads. */
export interface WallsLeftRead {
  /** The walk out's lock, or null. */
  lock: string | null;
  /** The program's walk out under way (mc.goTo in flight, or the hunt's walk out of the fortress first). */
  walking: boolean;
  health: number;
  /** The nearest spawner's distance, or null for none within SPAWNER_NEAR. */
  spawner: number | null;
}

/** 19e3 (pure): whether roof_up leaves the walls to the walk out now. */
export function leavesWalls(r: WallsLeftRead): boolean {
  return r.lock !== null && r.walking && r.health >= WALLS_OUT_HEALTH && r.spawner !== null && r.spawner <= SPAWNER_NEAR;
}

/** 19e3: why roof_up leaves the walls to the walk out now (in the Nether, `walking` the caller's reading), or null. */
export function wallsLeftOf(bot: Bot, walking: boolean): string | null {
  if (!walking || (bot.health ?? 0) < WALLS_OUT_HEALTH) return null;
  const lock = walkOutLockOf(bot);
  if (lock === null) return null;
  const spawner = spawnerNear(bot);
  if (!leavesWalls({ lock, walking, health: bot.health, spawner })) return null;
  return `the walk out (${lock}) at health ${Math.round(bot.health)}, a spawner ${(spawner ?? 0).toFixed(1)} off`;
}

/** 19e3 (pure): whether a whole-way plan under way is taken now: by the spawner, QUICK_PLAN_MS on, its way so far worth walking. */
export function takeQuickPlan(r: { why: string | null; elapsedMs: number; worth: boolean; taken: number }): boolean {
  return r.why !== null && r.taken < QUICK_PLANS && r.elapsedMs >= QUICK_PLAN_MS && r.worth;
}
