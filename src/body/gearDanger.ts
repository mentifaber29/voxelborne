// The danger of the food gathering by what the bot wears (round 6o). The owner, 2026-11-21 (translated):
// "With gatherFood it should not go out of its way to avoid mobs, at least not when it has armour." Until
// 6o mc.gatherFood and the body's cooking stopped by tidy.ts's rule, the cleanup's after a fight among
// blazes: a skeleton in sight within 64 or any within 24, any other hostile within 10, a hurt in the last
// 10 s. In 6n's counted runs and the coordinator's pair the call stopped for "skeleton in sight 36 blocks
// away" and walked away from skeletons 55 to 60 off; a skeleton shoots at about 16 (it takes a player as
// its target within 16, vanilla's follow range).
//
// So, by what is worn:
// - Armoured (ARMOURED_PIECES or more of the four pieces iron or better: the Nether kit's golden helmet over
//   iron is 3): nothing far stops it. It goes on and the reflexes take what comes near (the defence at 3.5,
//   the flight from groups first and from drowned always, the shield by the mob's kind, the answer to a
//   shooter's hits). What still holds it: a hostile within ARMOURED_NEAR (about to be at hand: the reflexes'
//   then, not a walk into its reach), a creeper within CREEPER_NEAR (its blast goes through iron), health
//   under SAFE_HEALTH (it heals first, the owner's "never at low health"), fire.
// - Bare (less than that): careful as before, but a shooter only within its reach: any within SAFE_CLEAR_OF
//   (24) seen or not, and one in sight within its kind's reach and a margin (a skeleton's 16 and 8: the same
//   24; a blaze's 48, a ghast's 64 in the Nether); a projectile coming, a hurt in the last 10 s, health under
//   16, fire, another hostile within 10.
// Pure but for `armouredNow` and `gatherUnsafe`, which read the bot.
import type { Bot } from "mineflayer";
import { DANGEROUS, SAFE_CLEAR_OF, SAFE_CLEAR_OF_OTHERS, SAFE_HEALTH, SAFE_QUIET_MS, safetyOf, type Safety } from "./tidy";
import { BEAR_CLEAR } from "./bears";
import { asSkeleton } from "./parched";

/** Pieces of iron or better worn that make the bot armoured for the gathering. */
export const ARMOURED_PIECES = 3;
/** Armoured, a hostile this near holds the gathering (the reflexes' defence is at 3.5). */
export const ARMOURED_NEAR = 6;
/** Armoured, a creeper this near holds it all the same. */
export const CREEPER_NEAR = 10;
/** How far a shooter of each kind shoots at a player (vanilla's follow ranges); others in DANGEROUS strike at hand. */
export const SHOOTER_REACH: Readonly<Record<string, number>> = { skeleton: 16, stray: 16, bogged: 16, blaze: 48, ghast: 64 };
/** Beyond its reach a shooter in sight is let be once it is this much farther still. */
export const REACH_MARGIN = 8;
/**
 * 8i (z2g-s3: gathering at night in full gear, a witch's poison and harming): a witch takes a player it sees within 16
 * as its target and throws as it comes (witch.ts), and no armour stops a potion: in sight within this the gathering
 * holds, armoured or not (the reflexes go at it or keep out of its throw).
 */
export const WITCH_HOLD = 20;

const IRON_OR_BETTER = /^(iron|diamond|netherite)_(helmet|chestplate|leggings|boots)$/;

export interface Worn {
  head: string | null;
  chest: string | null;
  legs: string | null;
  feet: string | null;
}

/** The pieces of iron or better worn. */
export function ironPieces(worn: Worn): number {
  return [worn.head, worn.chest, worn.legs, worn.feet].filter((n) => !!n && IRON_OR_BETTER.test(n)).length;
}

/** Armoured for the gathering: ARMOURED_PIECES or more pieces of iron or better worn. */
export function armouredBy(worn: Worn): boolean {
  return ironPieces(worn) >= ARMOURED_PIECES;
}

/** The bot's armour slots (5 to 8). */
export function armouredNow(bot: Bot): boolean {
  const slot = (i: number): string | null => bot.inventory?.slots?.[i]?.name ?? null;
  return armouredBy({ head: slot(5), chest: slot(6), legs: slot(7), feet: slot(8) });
}

/**
 * Why the gathering (or the body's cooking) holds now, by the gear: the first reason, or null. 9b: `floor`, the health
 * under which it holds (SAFE_HEALTH; mc.gatherFood's lower floor while the body cannot heal: gatherFood.ts huntFloor).
 */
export function gatherDanger(s: Safety, armoured: boolean, floor = SAFE_HEALTH): string | null {
  const byDistance = [...s.hostiles].sort((a, b) => a.distance - b.distance);
  // 7o (z1v-s6b): a polar bear that counts as hostile (about its cub, or angry) within BEAR_CLEAR, whatever is worn: 30
  // health, 4 to 9 a blow, as fast as a flight (bears.ts); the gathering does not walk on toward it.
  const bear = byDistance.find((h) => h.name === "polar_bear" && h.distance <= BEAR_CLEAR);
  if (bear) return `polar_bear ${Math.round(bear.distance)} blocks away`;
  const witch = byDistance.find((h) => h.name === "witch" && h.seesBot && h.distance <= WITCH_HOLD);
  if (witch) return `witch in sight ${Math.round(witch.distance)} blocks away`;
  if (armoured) {
    const creeper = byDistance.find((h) => h.name === "creeper" && h.distance <= CREEPER_NEAR);
    if (creeper) return `creeper ${Math.round(creeper.distance)} blocks away`;
    const near = byDistance.find((h) => h.distance <= ARMOURED_NEAR);
    if (near) return `${near.name} ${Math.round(near.distance)} blocks away`;
    if (s.health < floor) return `health ${Math.round(s.health)}/20`;
    if (s.burning) return "burning";
    return null;
  }
  const danger = byDistance.filter((h) => DANGEROUS.has(h.name));
  const near = danger.find((h) => h.distance <= SAFE_CLEAR_OF);
  if (near) return `${near.name} ${Math.round(near.distance)} blocks away`;
  const seeing = danger.find((h) => h.seesBot && h.distance <= (SHOOTER_REACH[asSkeleton(h.name)] ?? 0) + REACH_MARGIN);
  if (seeing) return `${seeing.name} in sight ${Math.round(seeing.distance)} blocks away`;
  if (s.projectile) return `a ${s.projectile} coming`;
  if (s.msSinceHurt < SAFE_QUIET_MS) return `hurt ${Math.round(s.msSinceHurt / 1000)} s ago`;
  if (s.health < floor) return `health ${Math.round(s.health)}/20`;
  if (s.burning) return "burning";
  const other = byDistance.find((h) => !DANGEROUS.has(h.name) && h.distance <= SAFE_CLEAR_OF_OTHERS);
  if (other) return `${other.name} ${Math.round(other.distance)} blocks away`;
  return null;
}

// ---- 8c, the coordinator's (the 7y merge check's neutrals7o "golem"): a quiet chore under way gives way ----------
// The body's quiet chores (early gear, the better sword, junk thrown out) looked at gatherDanger only before each step
// and finished the step under way. A step can be long (a table made, set down, the craft, the table taken back), and
// an iron golem made angry 4 off hit the bot from 20 to 8.4 and then to 0 while 7p's spare stone pickaxe was being
// made: no flight started, as a chore is no HOLDS_IN_PLACE reaction. The reflex now cuts such a chore by choreCut, at
// once and whatever is worn; between the steps gatherDanger's fuller rule holds as before.

/** A hurt this recent cuts a quiet chore under way. */
export const CHORE_HURT_MS = 1500;

/** Why a quiet chore under way gives way now (a hurt just now, a hostile at hand, a creeper or a polar bear near, fire), or null. */
export function choreCut(s: Safety): string | null {
  if (s.msSinceHurt < CHORE_HURT_MS) return `hurt ${(s.msSinceHurt / 1000).toFixed(1)} s ago`;
  const byDistance = [...s.hostiles].sort((a, b) => a.distance - b.distance);
  const bear = byDistance.find((h) => h.name === "polar_bear" && h.distance <= BEAR_CLEAR);
  if (bear) return `polar_bear ${Math.round(bear.distance)} blocks away`;
  const creeper = byDistance.find((h) => h.name === "creeper" && h.distance <= CREEPER_NEAR);
  if (creeper) return `creeper ${Math.round(creeper.distance)} blocks away`;
  const near = byDistance.find((h) => h.distance <= ARMOURED_NEAR);
  if (near) return `${near.name} ${Math.round(near.distance)} blocks away`;
  if (s.burning) return "burning";
  return null;
}

// ---- 6o, from round 6p (the owner's night rule): full gear ------------------------------------------------
// In full gear mc.gatherFood goes on at night at the surface; bare or in part gear it stops at dusk. 6p's caution.ts
// measures it as armour points worn and 5 for a shield, 18 or more; it is not on this round's line yet, so the same
// measure here, to be made one at the merge.

/** The armour points of a piece by its material and slot (vanilla's). */
const ARMOUR_POINTS: Readonly<Record<string, readonly [number, number, number, number]>> = {
  leather: [1, 3, 2, 1],
  golden: [2, 5, 3, 1],
  chainmail: [2, 5, 4, 1],
  iron: [2, 6, 5, 2],
  diamond: [3, 8, 6, 3],
  netherite: [3, 8, 6, 3]
};
/** A shield carried counts this much (6p's caution.ts). */
export const SHIELD_POINTS = 5;
/** Full gear from this many points (6p's caution.ts). */
export const FULL_GEAR_POINTS = 18;

/** The armour points of what is worn (a turtle helmet 2). */
export function armourPoints(worn: Worn): number {
  const slots: Array<[string | null, number, string]> = [
    [worn.head, 0, "helmet"],
    [worn.chest, 1, "chestplate"],
    [worn.legs, 2, "leggings"],
    [worn.feet, 3, "boots"]
  ];
  let points = 0;
  for (const [name, i, piece] of slots) {
    if (!name) continue;
    if (name === "turtle_helmet") {
      points += 2;
      continue;
    }
    if (!name.endsWith(`_${piece}`)) continue;
    points += ARMOUR_POINTS[name.slice(0, -(piece.length + 1))]?.[i] ?? 0;
  }
  return points;
}

/** Full gear: the armour worn and a shield carried come to FULL_GEAR_POINTS or more. */
export function fullGear(worn: Worn, shield: boolean): boolean {
  return armourPoints(worn) + (shield ? SHIELD_POINTS : 0) >= FULL_GEAR_POINTS;
}

/** The bot's armour slots (5 to 8) by name. */
export function wornNow(bot: Bot): Worn {
  const slots = bot.inventory?.slots ?? [];
  const slot = (i: number): string | null => slots[i]?.name ?? null;
  return { head: slot(5), chest: slot(6), legs: slot(7), feet: slot(8) };
}

/** A shield in the off hand or carried. */
export function shieldNow(bot: Bot): boolean {
  return (bot.inventory?.slots ?? []).some((s) => s?.name === "shield");
}

/** The bot's: its armour slots and a shield in the off hand or carried. */
export function fullGearNow(bot: Bot): boolean {
  return fullGear(wornNow(bot), shieldNow(bot));
}

/** The gathering's rule now (mc.gatherFood's hunts, legs, digs and waits); 9b: `floor` as gatherDanger's. */
export function gatherUnsafe(bot: Bot, floor = SAFE_HEALTH): string | null {
  if (!bot.entity) return "not in the world";
  return gatherDanger(safetyOf(bot), armouredNow(bot), floor);
}
