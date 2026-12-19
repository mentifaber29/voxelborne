// How high a reflex may build the bot (5l, the user's rule after run D R475, where an 8-high
// pillar left the bot with no way down and blazes shot it there from 29 to 36 blocks): no reflex
// builds higher than three above the ground it started from (three is out of a wither skeleton's
// reach: its attack box is its own 2.4 height), the reactions' own blocks not counted as ground, and
// none climbs at all while a shooter sees the bot, since a pillar top is the most exposed spot in
// a fortress. The reflexes that build up are in BUILDS_UP; the pathfinder's towers in any reaction
// are held to the same top (nav.ts).
// 14k (docs/phases/14k.md, the owner's decision of 2026-11-30): against a wither skeleton four, not three (one that jumps at
// the foot reaches 3.65): the pillar out of their reach and climb_away's climb from one (witherClimbMax).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { asSkeleton } from "./parched";

/** The most a reflex builds the bot up: its feet at most this far above the ground it started from. */
export const REFLEX_CLIMB_MAX = 3;

/**
 * The reflexes that put blocks under the bot, each held to REFLEX_CLIMB_MAX: climb_away's pillar,
 * off_magma's and out_of_breath's one step up, and (7h, pillarUp.ts) the break-off's pillar out of the
 * reach of what strikes at hand and the low-health flight's in a closed place, after it. Every other
 * reaction builds up only through the pathfinder (a flight's tower), which the same rule holds
 * (`builtTooHigh`).
 */
// 21b (healFirst.ts): pillar_up, the pillar out of reach instead of the melee at low health or without a shield in the Nether.
export const BUILDS_UP = ["climb_away", "off_magma", "out_of_breath", "break_off", "flee", "pillar_up"] as const;

/**
 * How far each shooter shoots, as the game has it: a blaze at whatever it follows (its follow range,
 * 48), a ghast within 64, a skeleton (and its kinds, a pillager) within 15 or so.
 */
export const SHOOT_RANGE: Record<string, number> = { blaze: 48, ghast: 64, skeleton: 16, stray: 16, bogged: 16, pillager: 16 };

/** The highest the feet may stand in a reflex that started on `ground`; `max` 14k's switch for a pillar against wither skeletons. */
export function climbTop(ground: number, max = REFLEX_CLIMB_MAX): number {
  return ground + max;
}

/** Whether a reflex that started on `ground` may build so the feet stand at `feetY` (no ground known: no limit). */
export function mayStandAt(ground: number | null, feetY: number, max = REFLEX_CLIMB_MAX): boolean {
  return ground === null || feetY <= climbTop(ground, max);
}

/**
 * 10m: the ground the rule holds a reaction's building to on a retreat's leg back along the bot's own trail (reacting.ts
 * trailClimbOf, `top` the feet's y of the trail's point it walks back to): lifted so that the feet may come up to that
 * point (z10b-s2's stair cut under its lowest step: a tower of 3 at the cut, its own way, not a pillar), never lowered.
 */
export function trailClimbGround(ground: number, top: number | null): number {
  return top === null ? ground : Math.max(ground, top - REFLEX_CLIMB_MAX);
}

/**
 * 14k (docs/phases/14k.md, the owner's word on 13u's pillar against wither skeletons on z13a-s1's bridge): the ground the rule
 * counts a pillar out of their reach from (pillarUp.ts, `pillarKnobs.ring`): the highest floor within 2 of its column where that
 * is over the pillar's own ground (a one-high rim two off a bridge's deck: the feet 4 over the deck are 3 over the rim), else its
 * own ground. Never lowered; where the ring is flat the cap is 5l's.
 */
export function ringClimbGround(ground: number, ringFloor: number | null | undefined): number {
  return ringFloor === null || ringFloor === undefined || !Number.isFinite(ringFloor) ? ground : Math.max(ground, ringFloor);
}

/**
 * 14k (the owner's decision, 2026-11-30: against wither skeletons the pillar is always 4 high; pillarUp.ts
 * `pillarKnobs.witherHigh`): the cap of a pillar out of a wither skeleton's reach (planPillar's) and of climb_away's climb from
 * one, over its ground, for `high` the height wanted. 5l's "three is out of a wither skeleton's reach" holds for one that
 * stands: its attack box reaches its own 2.4 up. One that jumps at the foot reaches 2.4 + a jump's 1.25 = 3.65 (13u's 7 pillar
 * reps and 14k's 7 "pillar3" reps on z13a-s1's bridge: struck on a top 3 over the deck by one jumping on the deck, every
 * time): 4 is out of that reach. Never under REFLEX_CLIMB_MAX; every other climb keeps 5l's three.
 */
export function witherClimbMax(high: number): number {
  return Math.max(REFLEX_CLIMB_MAX, high);
}

/** The blocks a climb from `feetY` may still put under the bot, of the `wanted` (`max`: witherClimbMax). */
export function climbBlocks(ground: number, feetY: number, wanted: number, max = REFLEX_CLIMB_MAX): number {
  return Math.max(0, Math.min(wanted, climbTop(ground, max) - feetY));
}

/**
 * Whether a move of the pathfinder in a reaction builds the bot too high: a move up (the node's y
 * above the one it comes from) that places a block (a tower's, a staircase's), to above the top,
 * or at all while a shooter sees the bot. Moves that place nothing (stairs walked up) are not built.
 */
export function builtTooHigh(ground: number | null, from: { y: number }, to: { y: number; toPlace?: unknown[] }, shooterSees: boolean): boolean {
  if (ground === null || to.y <= from.y || !to.toPlace || to.toPlace.length === 0) return false;
  return shooterSees || !mayStandAt(ground, to.y);
}

export interface SeenBy {
  id: number;
  name: string;
  distance: number;
}

const EYE_HEIGHT = 1.62;

/**
 * The nearest shooter (SHOOT_RANGE) within its range with nothing solid between its eyes and the
 * bot's: the one a climb would stand up for. Null when none sees the bot.
 * 20a2 (flightWay.ts shooterBarsDeadEnd): `counts`, the kinds asked for (all by default).
 */
export function shooterSeeing(bot: Bot, counts: (name: string) => boolean = () => true): SeenBy | null {
  if (!bot.entity) return null;
  const eyes = bot.entity.position.offset(0, EYE_HEIGHT, 0);
  let best: SeenBy | null = null;
  for (const entity of Object.values(bot.entities)) {
    const name = entity.name ?? "";
    // 17c (parched.ts): a parched shoots as far as a skeleton.
    const range = SHOOT_RANGE[asSkeleton(name)];
    if (!range || entity === bot.entity || !entity.position || !counts(name)) continue;
    if ((entity as unknown as { isValid?: boolean }).isValid === false) continue;
    const from = entity.position.offset(0, (entity.height ?? 1.8) * 0.85, 0);
    const distance = from.distanceTo(eyes);
    if (distance > range || (best && distance >= best.distance)) continue;
    if (distance >= 0.5 && bot.world.raycast(from, eyes.minus(from).normalize(), distance)) continue;
    best = { id: entity.id, name, distance: Math.round(distance) };
  }
  return best;
}

/** A shooter's sight, looked up at most every 500 ms (for the pathfinder, which asks per move it weighs). */
export function cachedShooterSeeing(bot: Bot): () => SeenBy | null {
  let at = 0;
  let seen: SeenBy | null = null;
  return () => {
    const now = Date.now();
    if (now - at > 500) {
      seen = shooterSeeing(bot);
      at = now;
    }
    return seen;
  };
}

/** Vec3 of the cell under a position's feet, for the ground search. */
export function feetCellOf(p: { x: number; y: number; z: number }): Vec3 {
  return new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
}

/**
 * Near a fortress mc.pillar goes up at most this far (5n, the owner's note on the towers up and down
 * with no mob near): in 5l's run I the model pillared 10, 20, 20 and 18 up from a start below the
 * fortress ("tower", "raised above magma fields", "escape tower"), and each next goTo dug the pillar
 * down again, the top a dead end; a goTo to the fortress's floor walks its stairs where they lead.
 */
export const FORTRESS_PILLAR_MAX = 3;
/** Fortress blocks this near and in sight: near a fortress. */
export const FORTRESS_NEAR = 24;
const FORTRESS_BLOCKS = ["nether_bricks", "nether_brick_fence", "nether_brick_stairs", "nether_brick_slab", "nether_brick_wall", "cracked_nether_bricks", "chiseled_nether_bricks", "spawner"];
/** At most this many fortress blocks looked at for one in sight. */
const FORTRESS_LOOKS = 48;

/** The nearest fortress block within FORTRESS_NEAR that the eyes see, in the Nether; null when none. */
export function fortressInSight(bot: Bot, seen: (cell: Vec3) => boolean): { name: string; distance: number } | null {
  if (!bot.entity || String(bot.game?.dimension ?? "").replace(/^minecraft:/, "") !== "the_nether") return null;
  const ids = FORTRESS_BLOCKS.map((name) => bot.registry.blocksByName[name]?.id).filter((id): id is number => id !== undefined);
  const eyes = bot.entity.position.offset(0, EYE_HEIGHT, 0);
  const cells = bot.findBlocks({ matching: ids, maxDistance: FORTRESS_NEAR, count: FORTRESS_LOOKS });
  cells.sort((a, b) => a.offset(0.5, 0.5, 0.5).distanceTo(eyes) - b.offset(0.5, 0.5, 0.5).distanceTo(eyes));
  for (const cell of cells) {
    if (!seen(cell)) continue;
    return { name: bot.blockAt(cell)?.name ?? "nether_bricks", distance: Math.round(cell.offset(0.5, 0.5, 0.5).distanceTo(eyes)) };
  }
  return null;
}
