// 6p, the owner's word (2026-11-21, translated): "It should no longer just wall itself in at night and
// stand about. It should simply keep going. If it still needs resources it should simply mine meanwhile;
// there it makes no difference whether it is day or night. And when it is up top it should simply be more
// careful: with armour less extra caution, without armour more."
//
// So the night changes nothing below ground (the caves are dark by day too, and their rules are the
// day's), and at the surface it adds care by what the bot wears and holds. The care is the reflexes'
// thresholds (reflexes.ts):
// - the health at which a hostile within 8 is run from instead of fought (fleeAt): higher;
// - how near a hostile comes before an unarmed bot runs, or arms up instead (UNARMED_FLEE_RANGE): further;
// - whether plain mobs (a zombie, a spider: no shield by the owner's rule, a few hits kill one) make a
//   group to run from (readDanger): by day and in full gear they never do, a crowd of them is fought one
//   by one; with little armour a crowd of zombies is a group like a crowd of wither skeletons;
// - an unarmed bot makes a sword from what it carries between programs, before any mob comes (arm_up).
// The owner's standing rules stay as they are: a dangerous group run from first (through them when that
// is the way), the drowned always got away from, a creeper run from (else the shield to it), one mob
// alone fought with the shield by its kind.
import type { Bot } from "mineflayer";
import { normalizeDimension } from "../core/worldState";
import { armourPoints } from "./endermen";
import { chooseWeapon } from "./combat";
import { STAND_SWORDS } from "./loneFast";
import { carriesShield } from "./shield";
import { withParched } from "./parched";

/** A shield carried counts as this many armour points: it stops a blow or an arrow at a time. */
export const SHIELD_POINTS = 5;
/** Below this protection (armour points, the shield's with them) the bot counts as having no armour to speak of: leather, a piece or two. */
export const PART_FROM = 8;
/** From this, full: iron all over and a shield (15 and 5), diamond all over (20). Iron without a shield (15) is part. */
export const FULL_FROM = 18;

/** Monsters walk in the open from dusk; the last ones burn a while after sunrise (ticks of the day, as idle.ts's shelter). */
export const NIGHT_FROM = 12500;
export const NIGHT_UNTIL = 500;

export type Armour = "none" | "part" | "full";

export interface Gear {
  /** The weapon the fights take (a sword, else an axe), or null. */
  weapon: string | null;
  /** The armour points worn. */
  armour: number;
  shield: boolean;
  /** 7s: the pieces worn but left out of `armour` as worn out (wornOut), when any. */
  wornOut?: number;
}

/** The protection a gear gives: the armour points worn, the shield's with them. */
export function protectionOf(gear: Gear): number {
  return gear.armour + (gear.shield ? SHIELD_POINTS : 0);
}

export function armourOf(gear: Gear): Armour {
  const p = protectionOf(gear);
  return p >= FULL_FROM ? "full" : p >= PART_FROM ? "part" : "none";
}

/**
 * 7r: well geared, in one place: an iron sword or better (loneFast.ts STAND_SWORDS), a shield carried, and the armour
 * read as full above (FULL_FROM with the shield's 5: 13 armour points or more, as an iron chestplate, leggings and one
 * more iron piece, or z1u-open-s7's golden helmet with the three iron ones, 15). What fights two spiders (spiderPair.ts).
 */
export function wellGeared(gear: Gear): boolean {
  return gear.weapon !== null && STAND_SWORDS.has(gear.weapon) && gear.shield && armourOf(gear) === "full";
}

export interface Caution {
  /** At night at the surface of the overworld: the care below applies; otherwise it is the day's. */
  night: boolean;
  armour: Armour;
  /** Added to the health at which the bot runs instead of fighting a hostile near (fleeAt), and that health's cap. */
  fleeAtBonus: number;
  fleeAtCap: number;
  /** An unarmed bot runs (or arms up) from a hostile this near. */
  unarmedFleeRange: number;
  /** Plain mobs count as mobs that strike in the group read, each with this weight. */
  plainStrikes: boolean;
  plainWeight: number;
  /**
   * 6x: a weapon and no armour to speak of, at any hour and below ground too (the gear's part of the care, not the
   * night's): a walking shooter in sight (a skeleton) leads a group in the group read, and it and the plain mobs with
   * it weigh BARE_WEIGHT each (readDanger).
   */
  bareShooters: boolean;
  /** The care in a few words, for the reactions' reasons: "night at the surface, no armour". */
  words: string;
}

/** The day's thresholds (reflexes.ts before 6p): the cap 12, the unarmed range 6, a plain mob half a mob that strikes and never the lead of a group. */
export const DAY_CAUTION: Omit<Caution, "armour" | "words" | "bareShooters"> = { night: false, fleeAtBonus: 0, fleeAtCap: 12, unarmedFleeRange: 6, plainStrikes: false, plainWeight: 0.5 };

// 6x, the death of z1m-s6 (2026-11-22, 15.5 min): in a cave at y 22, by day's rules (below ground), no armour and a
// stone sword, two skeletons and a zombie about. The group read needs a mob that strikes (a wither skeleton, a
// piglin: shield kind "melee"); a skeleton is a shooter and a zombie a plain mob, so below ground they never made a
// group, and the defend reflex walked back toward the skeletons from the model's own way out (a goTo up), the arrows
// taking the bot from 19 to 11 in 3 s. The owner's word for this round: caution by the gear, underground as at night,
// less with armour, more without. So with no armour to speak of the skeleton's kind leads a group wherever the bot
// is: two skeletons and a zombie in sight are run from at full health, a skeleton and a zombie (or two skeletons)
// once hurt below 14. A crowd of zombies alone below ground stays the day's (fought one by one): the night's care
// is unchanged.

/** 6x: a walking shooter's weight (and a plain mob's with it) in the group read when the bot is bare; up to BARE_SHOOTERS of them count. */
export const BARE_WEIGHT = 1;
export const BARE_SHOOTERS = 3;
/** 6x: the shooters that walk after the bot and shoot from the ground (not the hovering ones, whose rules are the blazes'). */
/** 17c (parched.ts): the parched too (parchedKnobs.shooter). */
export const WALKING_SHOOTERS: ReadonlySet<string> = withParched(["skeleton", "stray", "bogged", "pillager"]);

/**
 * The care for the gear and the hour (pure, for the tests). At night at the surface: no armour to speak
 * of runs from 4 more health (to 14 at most), from 10 off when unarmed, and a crowd of plain mobs is a
 * group (each weighs 1: three zombies at full health, two when hurt); part armour 2 more, from 8, each
 * 0.75 (four zombies at full health, three when hurt); full gear as by day. By day, below ground and in
 * the other dimensions: as by day.
 */
export function cautionFor(state: { night: boolean; gear: Gear }): Caution {
  const armour = armourOf(state.gear);
  const p = protectionOf(state.gear);
  const worn = state.gear.wornOut ? ` (${state.gear.wornOut} worn-out piece${state.gear.wornOut === 1 ? "" : "s"} not counted)` : "";
  const what = `${state.gear.weapon ? state.gear.weapon : "no weapon"}, armour ${state.gear.armour}${worn}${state.gear.shield ? " and a shield" : ""} (${p})`;
  // 6x: armed only; an unarmed bot runs from any hostile near, arms up or digs in (6p, 6t) as before.
  const bareShooters = armour === "none" && state.gear.weapon !== null;
  if (!state.night || armour === "full") {
    return { ...DAY_CAUTION, night: state.night, armour, bareShooters, words: state.night ? `night at the surface in full gear (${what}): as by day` : "day" };
  }
  if (armour === "part") {
    return { night: true, armour, fleeAtBonus: 2, fleeAtCap: 12, unarmedFleeRange: 8, plainStrikes: true, plainWeight: 0.75, bareShooters, words: `night at the surface, part armour (${what})` };
  }
  return { night: true, armour, fleeAtBonus: 4, fleeAtCap: 14, unarmedFleeRange: 10, plainStrikes: true, plainWeight: 1, bareShooters, words: `night at the surface, no armour to speak of (${what})` };
}

/** Night for the monsters in the open: the night's ticks, or a thunderstorm. */
export function nightHour(ticks: number, thunder = false): boolean {
  const t = ((ticks % 24000) + 24000) % 24000;
  return thunder || t >= NIGHT_FROM || t < NIGHT_UNTIL;
}

/** What the bot wears and holds now. */
export function gearOf(bot: Bot): Gear {
  const worn = [5, 6, 7, 8].map((slot) => bot.inventory.slots[slot]?.name ?? null);
  return { weapon: chooseWeapon(bot), armour: armourPoints(worn), shield: carriesShield(bot) };
}

// 7s (z1o-open-s7, 294.4 min): at night at the surface the care read the armour as "full" (a golden helmet and iron with
// a shield: 20) with the helmet at 23 %, the chestplate 26 %, the leggings 21 % and the boots 9 % of their durability;
// the boots and the helmet broke in the fight with three zombies and the bot died at the third's blows. A piece that
// near its end breaks within a few blows: the care's read (and so the group read's, readDanger) counts it for nothing.

/** A worn piece with less than this of its durability left counts for no armour in the care's read (7s). */
export const WORN_OUT_BELOW = 0.15;

/** Whether a worn piece is worn out (pure): under WORN_OUT_BELOW of its durability left; one with no durability never. */
export function wornOut(item: { maxDurability?: number; durabilityUsed?: number } | null | undefined): boolean {
  const max = item?.maxDurability ?? 0;
  if (!item || !(max > 0)) return false;
  return (max - (item.durabilityUsed ?? 0)) / max < WORN_OUT_BELOW;
}

/**
 * 13u (z13a-s1, witherPair.ts loneWitherStands): the lone wither stand's read: as careGearOf, a worn-out piece counted while it
 * has `usesLeft` uses or more (the stand's blows land on the shield; 7s's pieces broke in a fight with three zombies). The golden
 * helmet's 15 % is 11 of its 77 uses: at 11 the bot's 15 points read 13 and the stand went to the flight.
 */
export function standGearOf(bot: Bot, usesLeft: number): Gear {
  const pieces = [5, 6, 7, 8].map((slot) => bot.inventory.slots[slot] as unknown as ({ name: string; maxDurability?: number; durabilityUsed?: number } | null | undefined));
  const counts = (i: { name: string; maxDurability?: number; durabilityUsed?: number } | null | undefined): boolean => !!i && (!wornOut(i) || (i.maxDurability ?? 0) - (i.durabilityUsed ?? 0) >= usesLeft);
  return { weapon: chooseWeapon(bot), armour: armourPoints(pieces.map((i) => (counts(i) ? i!.name : null))), shield: carriesShield(bot) };
}

/** What the bot wears and holds now for the care's read (7s): the worn-out pieces left out of the armour. */
export function careGearOf(bot: Bot): Gear {
  const pieces = [5, 6, 7, 8].map((slot) => bot.inventory.slots[slot] as unknown as ({ name: string; maxDurability?: number; durabilityUsed?: number } | null | undefined));
  const out = pieces.filter((i) => i && wornOut(i)).length;
  const worn = pieces.map((i) => (i && !wornOut(i) ? i.name : null));
  return { weapon: chooseWeapon(bot), armour: armourPoints(worn), shield: carriesShield(bot), ...(out > 0 ? { wornOut: out } : {}) };
}

/** The sky over the head: no solid block within 24 above it (leaves and barriers do not count), as reflexes.ts's underRoof. */
export function underOpenSky(bot: Pick<Bot, "entity" | "blockAt">): boolean {
  const head = bot.entity.position.offset(0, 1.62, 0).floored();
  for (let dy = 1; dy <= 24; dy++) {
    const block = bot.blockAt(head.offset(0, dy, 0));
    if (!block) return true;
    if (block.boundingBox === "block" && !block.name.endsWith("_leaves") && block.name !== "barrier") return false;
  }
  return true;
}

/** Night at the surface of the overworld: where the care applies. */
export function nightAtSurface(bot: Bot): boolean {
  if (!bot.entity || normalizeDimension(bot.game?.dimension) !== "overworld") return false;
  return nightHour(bot.time?.timeOfDay ?? 6000, thundering(bot)) && underOpenSky(bot);
}

/** A thunderstorm as the game counts one (raining, the thunder level over 0.9). */
export function thundering(bot: Bot): boolean {
  const b = bot as Bot & { thunderState?: number; isRaining?: boolean };
  return !!b.isRaining && (b.thunderState ?? 0) > 0.9;
}

/** Read again at most this often: the tick asks for it several times. */
const CACHE_MS = 200;
const cache = new WeakMap<Bot, { at: number; caution: Caution }>();

/** The care now, for the bot's gear and where it is. */
export function cautionOf(bot: Bot, now = Date.now()): Caution {
  const hit = cache.get(bot);
  if (hit && now - hit.at < CACHE_MS) return hit.caution;
  const caution = cautionFor({ night: nightAtSurface(bot), gear: careGearOf(bot) });
  cache.set(bot, { at: now, caution });
  return caution;
}

/** Forgets the cached care (a test that dresses the bot, a respawn). */
export function forgetCaution(bot: Bot): void {
  cache.delete(bot);
}
