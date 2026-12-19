// Round 20e3 (docs/phases/20e3.md), the owner's word on 20e2's question 4 (2026-12-04, "yes, adopt the recommendations"):
// with no weapon among cave spiders (or other melee mobs in a mineshaft corridor) and no sword to be made, the bot fights them
// with the pickaxe instead of a flight that runs into dead ends.
//
// The case: 20e2's drill at z20a-s1's place (webSpawner20e.itest.ts, the kit "nowood": full iron, the shield, the iron and stone
// pickaxes, no sword, no stick, planks or logs to make one). Out of the webs on foot (leave_web, 13.9 s), the bare flight ("no
// weapon and cave_spider 1.3 blocks away", reflexes.ts fleeFromUnarmed) ran to the corridor's far end (3752.7, -7, 16260.5), a
// dead end, and stood there 10 s, "hit 8 times standing still"; the low-health flight at 8 took it 14 blocks back into the webs;
// dead 44 s in (rep 4; reps 1 to 3 walled in at that dead end). The shears' run with 20e2's bareHand: a flight stood 13 s in a
// dead end, lowest 0.8. A cave spider is as fast as a player and climbs (loneFast.ts 7l: a flight on foot does not shake it),
// and a mineshaft's corridors end in rock. 16i's fightWeapon took the pickaxe only for a fight already under way whose sword
// broke ("only in the fight under way"); 7l's and 7r's stands (loneFast.ts, spiderPair.ts) take an iron sword or better.
//
// So (pickaxeFightKnobs.stand): no sword or axe carried, none to be made of what is carried (armUp.ts armingPlan), a pickaxe
// carried, and every hostile within PICKAXE_NEAR a cave spider, or of the melee kinds (MINESHAFT_MELEE) with the bot in a
// mineshaft corridor (mineshaftNear: a rail, a cobweb, a mineshaft's chain or support within MINESHAFT_NEAR), no creeper about
// and no shooter seeing the bot (readPickaxeFoes): 7r's stand (spiderPair.ts standAgainstPair) with the best pickaxe where the
// bot stands, the shield up facing the nearest until one is in reach, then the shield rule (no chase), in place of the bare
// flight (reflexes.ts fledFrom) and of the low-health branch's answers (the flight into the corridor), at any health; while
// none of them can hurt the bot yet (NONE_COMING), neither of those flights either. The group flight by the gear (5r's
// flee_group) and every other kind and place stay as they were: flee first in general.
// Beside it, as a bot that fights (the server drill's first runs: the stand cut for the walk to the spawner with a spider at hand,
// bitten on that walk; the walk out of a web under the bites, 20e2's bareHand, from 4.7 to dead in 10 s): the stand is not cut for
// putting a spawner out (reflexes.ts, 8g) while one of them is at hand (pickaxeFightKnobs.spawnerHold), and a box in a web waits
// for the mobs at hand as an armed bot's does (webCut.ts webHandHeld, pickaxeKindsOnly; pickaxeFightKnobs.webHold): the stand from
// where it hangs, the walk out once none is at hand.
// pickaxeFightKnobs.charge: the pickaxe's strike in the shield fight waits its full charge (PICKAXE_CHARGE_MS: a pickaxe's
// attack speed is 1.2, 833 ms; at the swords' 650 ms it hits for 69 %, a cave spider's 12 taking 5 strikes of the iron
// pickaxe's 4 instead of 3).
//
// Round 20e4 (docs/phases/20e4.md), the owner's word on 20e3's question 5 (2026-12-05, the coordinator's 94): in this
// fight a stone pickaxe is taken when one is carried, the iron or diamond one's uses kept (pickaxeFightKnobs.stone,
// standPickaxe). 20e3 took the best by damage (swordBreak.ts bestPickaxe): on z20a-s1's place the iron pickaxe lost 10 to 26 of
// its 250 uses a rep (2 a strike). A stone pickaxe that breaks in the fight: the next best into the hand at once (rearm.ts
// watchWeaponBreak, 16i's).
import { bestPickaxe } from "./swordBreak";
import type { EntityInfo } from "./observe";

const on = (name: string): boolean => (process.env[name] ?? "on") !== "off";

/** 20e3's switches (off: the line, 20e2's). */
export const pickaxeFightKnobs = {
  /** The stand with the pickaxe instead of the bare flight and the low-health flight (above). PICKAXE_20E3_STAND=off: the line. */
  stand: on("PICKAXE_20E3_STAND"),
  /** The pickaxe's strike in the shield fight at its full charge (PICKAXE_CHARGE_MS), not the swords' 650 ms. PICKAXE_20E3_CHARGE=off: the line. */
  charge: on("PICKAXE_20E3_CHARGE"),
  /** With `stand`: a box in a web waits for the mobs at hand of the stand's kinds (webCut.ts webHandHeld). PICKAXE_20E3_WEB=off: 20e2's bareHand walk. */
  webHold: on("PICKAXE_20E3_WEB"),
  /** With `stand`: the stand not cut for a spawner to put out while one is at hand (reflexes.ts, 8g). PICKAXE_20E3_SPAWNER=off: cut as 8g's. */
  spawnerHold: on("PICKAXE_20E3_SPAWNER"),
  /** 20e4: the stand takes a stone pickaxe when one is carried (standPickaxe). PICKAXE_20E4_STONE=off: the line, the best by damage. */
  stone: on("PICKAXE_20E4_STONE")
};

/**
 * 20e4 (pickaxeFightKnobs.stone; pure): the pickaxe the stand fights with, of the `carried` names: a stone pickaxe when one is
 * carried (the owner's word: the iron or diamond one's uses kept for digging), else the best by damage (swordBreak.ts
 * bestPickaxe, 20e3's); null with none.
 */
export function standPickaxe(carried: readonly string[], stone = pickaxeFightKnobs.stone): string | null {
  if (stone && carried.includes("stone_pickaxe")) return "stone_pickaxe";
  return bestPickaxe(carried);
}

/** Fought with the pickaxe wherever they are: they come only of spawners (a mineshaft's, a trial chamber's). */
export const FOUGHT_ANYWHERE: ReadonlySet<string> = new Set(["cave_spider"]);
/** Fought with the pickaxe in a mineshaft corridor: the crowd's melee kinds (plainCrowd.ts CROWD_KINDS). */
export const MINESHAFT_MELEE: ReadonlySet<string> = new Set(["zombie", "husk", "zombie_villager", "drowned", "spider", "cave_spider", "endermite"]);
/** A mineshaft's own blocks: its rails, its webs, the chains its supports hang from (1.21.11's iron_chain). */
export const MINESHAFT_MARKS: ReadonlySet<string> = new Set(["rail", "powered_rail", "detector_rail", "cobweb", "iron_chain", "chain"]);
/** A mineshaft mark this near the feet across (and MINESHAFT_BELOW to MINESHAFT_ABOVE up): in a mineshaft corridor. */
export const MINESHAFT_NEAR = 4;
const MINESHAFT_BELOW = -2;
const MINESHAFT_ABOVE = 3;
/** The hostiles looked at this near (7r's PAIR_WITHIN), a shooter seeing the bot this near. */
export const PICKAXE_NEAR = 10;
const SHOOTER_SIGHT = 16;
/** The nearest that can hurt the bot this near at most (the low-health reflex looks within 8, as 7l's and 7r's stands). */
export const PICKAXE_STAND_FROM = 8;
/** The read's word when they are all of the kinds and none can hurt the bot yet: no flight, no stand, they come. */
export const NONE_COMING = "none of them coming within 8";
/** A pickaxe's full charge: attack speed 1.2, 20 / 1.2 ticks (833 ms), and a tick's margin. */
export const PICKAXE_CHARGE_MS = 850;
/** The swords' strike gap in the shield fight (shield.ts fightMeleeWithShield, the line's 650). */
export const SWORD_STRIKE_MS = 650;

export interface PickaxeRead {
  /** The hostiles within PICKAXE_NEAR, nearest first (all of the pickaxe's kinds). */
  foes: EntityInfo[];
  /** The pickaxe fought with. */
  pickaxe: string;
  /** Read in a mineshaft corridor (only asked with a kind other than FOUGHT_ANYWHERE's about). */
  mineshaft: boolean;
  /** In a few words, for the reaction's reason. */
  why: string;
}

/** Whether a block of this name is a mineshaft's (pure). */
export function mineshaftMark(name: string | null | undefined): boolean {
  if (!name) return false;
  return MINESHAFT_MARKS.has(name.replace(/^minecraft:/, ""));
}

/**
 * Whether the feet are in a mineshaft corridor (pure on `nameAt`, the block's name at a cell or null): a mineshaft mark within
 * MINESHAFT_NEAR across, from MINESHAFT_BELOW to MINESHAFT_ABOVE up.
 */
export function mineshaftNear(nameAt: (x: number, y: number, z: number) => string | null | undefined, feet: { x: number; y: number; z: number }, near = MINESHAFT_NEAR): boolean {
  for (let dy = MINESHAFT_BELOW; dy <= MINESHAFT_ABOVE; dy++)
    for (let dx = -near; dx <= near; dx++)
      for (let dz = -near; dz <= near; dz++) if (mineshaftMark(nameAt(feet.x + dx, feet.y + dy, feet.z + dz))) return true;
  return false;
}

/**
 * Whether the hostiles about are fought with the pickaxe where the bot stands (pure, for the tests): `hostiles` nearest first;
 * `weapon` chooseWeapon's (a sword or an axe), `pickaxe` the best carried (swordBreak.ts bestPickaxe); `swordPossible` and
 * `mineshaft` asked only when needed (armUp.ts armingPlan reads the tables round; mineshaftNear 486 cells); `canHurt` one in
 * sight or in reach; `shooter` a shooter seeing the bot. Refused (a string, why): a weapon carried; no pickaxe; none within
 * PICKAXE_NEAR; a creeper there, or a shooter seeing the bot within SHOOTER_SIGHT; one of another kind there (a melee kind out
 * of a mineshaft corridor among them); a sword to be made; NONE_COMING when all are of the kinds and none can hurt the bot
 * within PICKAXE_STAND_FROM.
 */
export function readPickaxeFoes(
  hostiles: ReadonlyArray<EntityInfo>,
  s: { weapon: string | null; pickaxe: string | null; swordPossible: () => boolean; mineshaft: () => boolean },
  canHurt: (e: EntityInfo) => boolean,
  shooter: (e: EntityInfo) => boolean
): PickaxeRead | string {
  if (s.weapon) return "a weapon carried";
  if (!s.pickaxe) return "no pickaxe carried";
  const near = hostiles.filter((e) => e.name !== "ender_dragon" && (e.distance <= PICKAXE_NEAR || (shooter(e) && e.distance <= SHOOTER_SIGHT)));
  if (near.length === 0) return `none within ${PICKAXE_NEAR}`;
  const danger = near.find((e) => e.name === "creeper" || shooter(e));
  if (danger) return `${danger.name} ${danger.distance} blocks away`;
  let shaft: boolean | null = null;
  const fought = (name: string): boolean => FOUGHT_ANYWHERE.has(name) || (MINESHAFT_MELEE.has(name) && (shaft ??= s.mineshaft()));
  const other = near.find((e) => !fought(e.name));
  if (other) return `${other.name} ${other.distance} blocks away${MINESHAFT_MELEE.has(other.name) ? ", not in a mineshaft corridor" : ""}`;
  if (s.swordPossible()) return "a sword to be made of what is carried";
  const coming = near.filter((e) => canHurt(e));
  if (coming.length === 0 || coming[0].distance > PICKAXE_STAND_FROM) return NONE_COMING;
  const what = near.map((e) => `${e.name} ${e.distance}`).join(" and ");
  return {
    foes: near,
    pickaxe: s.pickaxe,
    mineshaft: shaft === true,
    why: `${what} blocks away, no weapon and none to be made of what is carried: fought with the ${s.pickaxe} where the bot stands, not run from (a flight on foot does not shake ${near.length === 1 ? "it" : "them"}${shaft ? " and the mineshaft's corridors end in rock" : ""})`
  };
}

/**
 * Whether the pickaxe fights every one of these kinds (pure): a cave spider anywhere, the melee kinds in a mineshaft corridor
 * (`mineshaft` asked only for one of those). For the walk out of a web (webCut.ts webHandHeld): a bot that fights the mobs at hand
 * with the pickaxe is one that fights (20e2's bareHand counts it so), the walk waits for them as an armed bot's does.
 */
export function pickaxeKindsOnly(names: ReadonlyArray<string>, mineshaft: () => boolean): boolean {
  let shaft: boolean | null = null;
  return names.length > 0 && names.every((n) => FOUGHT_ANYWHERE.has(n) || (MINESHAFT_MELEE.has(n) && (shaft ??= mineshaft())));
}

/** The strike's gap in the shield fight (pure): a pickaxe's full charge with `charge` on, else the swords' 650 ms. */
export function strikeGapMs(weapon: string | null | undefined, charge = pickaxeFightKnobs.charge): number {
  return charge && !!weapon && weapon.endsWith("_pickaxe") ? PICKAXE_CHARGE_MS : SWORD_STRIKE_MS;
}
