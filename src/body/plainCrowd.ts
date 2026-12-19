// Round 7z, the death of z1y-s4 (2026-11-22, 97.5 min, the line d29cd2a, "slain by Zombie" at y 6 in a cave): by day
// below ground with a golden helmet, an iron chestplate and iron boots (10 armour points), a shield and a stone sword,
// the defend reflex fought four zombies at hand one at a time (a skeleton 4 off, another 8 off), 20 to 12 in 11 s; the
// low-health flight then went 6 blocks and 2 with six hostiles about, 11 to 1.3 in 4 s, dead. The group read never ran
// its flight: zombies are of the shield's "plain" kind, and plain mobs weighed in it only beside a mob that strikes
// (5r) or at night at the surface with little armour (6p, caution.ts), so with any armour on a crowd of zombies at hand
// was fought one by one. In this round's server test (zombieCrowd7z.itest.ts) the line, with 7s's shield rule against
// zombies, came through the same crowd alive but lost 8.5 to 14.4 of its 20 ("room"), and died in 1 of 3 where the way
// back was a drop, as z1y-s4's was ("drop": the low-health flight's way back towered at its foot under the blows).
//
// So plain mobs that walk up and strike count by their number once they are at hand: with no armour to speak of three
// of them within MELEE_AT_HAND (3), or two with a shooter in sight, are a group to run from (reflexes.ts readDanger,
// fleeGroup with them in it); with armour (caution.ts "part" or "full": 8 points or more with the shield's 5) one more of
// each, four, or three with a shooter (the owner's "with armour less care"). The server test, fought one by one on the
// line behind 7s's shield: three at hand cost 1.6 to 3.2 with z1y-s4's 10 points and 1.1 in full iron, two and a skeleton
// 0 to 2, 6p's three at night in full iron nothing; four in full iron 4.2 to 7.7; z1y-s4's four at hand with a skeleton and
// more coming 8.5 to 14.4, one death in three with its drop for a way back; three with no armour 10 of 20 in 12 s.
// Vanilla's numbers (crowdFightCost below): a zombie's blow is 3, on easy 2.5, through z1y-s4's 10
// points 1.6, through full iron (15) 1.1; a stone or iron sword kills a zombie (20 health) in 4 full strikes, 2.5 s at
// the full cooldown (0.625 s), and every other zombie at hand swings once a second meanwhile. A fight one at a time
// with n at hand costs about 2.5 n(n+1)/2 blows: two 7.5 (12 at 10 points, 8 in full iron, and 7s's shield rule took
// two thirds of that off in its drill), three 15 (24 at 10 points, 17 in full iron: a full bar, the shield's window
// seldom open with three swinging), four 25. A skeleton's arrow (on easy 3, 2 through 10 points) every 2 s adds 5 to
// the two's 5 s fight: 17 at 10 points. Only diamond with a diamond sword brings three under half a bar (7), and the
// flight costs nothing but the time: the zombies string out behind it and come one at a time (7s's shield rule).
// One zombie, or two (in full iron or not), stay fought; at low health two at hand are the low-health flight's (fleeAt).
// The rules beside it: 7r's pair of spiders (two spiders and at most one slow mob beside them, well geared: fought) is
// never a crowd (well geared is full gear, and three are one short of armour's four); 7l's lone fast striker is one alone; 6p's
// night weights are unchanged (they count every plain mob within 10, the crowd only those at hand); creepers, slimes
// and magma cubes are no part of a crowd (their own rules: the creeper's flight, 5x's cube fight).
import { afterArmour, scaledHit } from "./spiderPair";

/**
 * The plain mobs that walk up and strike in melee, counted by their number in a crowd at hand. 8o (z4f-s6): not the
 * silverfish (a blow of 1, two strikes kill one; the crowd's flight and walls do not keep them off: silverfish.ts); they
 * count by their own measure (silverfishCrowd).
 */
export const CROWD_KINDS: ReadonlySet<string> = new Set(["zombie", "husk", "zombie_villager", "drowned", "spider", "cave_spider", "endermite"]);
/** A mob of the crowd's kinds this near (centre to centre) is at hand: a step from its blow (reflexes.ts MELEE_AT_HAND). */
export const CROWD_AT_HAND = 3;
/** This many at hand are a group to run from with no armour to speak of. */
export const CROWD_PLAIN = 3;
/** With a shooter in sight within 16 (readDanger's shooters), this many. */
export const CROWD_WITH_SHOOTER = 2;
/** With armour (caution.ts armourOf "part" or "full"), this many more of each. */
export const CROWD_ARMOURED_MORE = 1;

/**
 * Whether the plain mobs at hand are a crowd to run from (pure): `atHand` their number, `shooters` the shooters in sight,
 * `armoured` the care's armour part or full.
 */
export function plainCrowd(atHand: number, shooters: number, armoured = false): boolean {
  const more = armoured ? CROWD_ARMOURED_MORE : 0;
  return atHand >= CROWD_PLAIN + more || (atHand >= CROWD_WITH_SHOOTER + more && shooters >= 1);
}

// 8o, the owner's word (2026-11-23): silverfish are fought, a group of a few too, within what the measurements show the
// bot survives well. Measured (silverfishGroups8o.itest.ts, 3 reps each, health and food 20, docs/phases/8o.md): groups
// of 1 to 12 at hand, down a one-wide passage and on an open floor, every rep alive in every gear; the damage taken (the
// hurts summed) about 1.6 a silverfish at hand and 2 to 2.3 in the passage with no armour (a stone or an iron sword
// alike: two strikes a silverfish), 0.66 to 0.8 in full iron. The crowd's flight from them on the open floor (the line's
// at three or more, and a budget's at eight and twelve) took as much or more (14 to 22) in two to three times as long,
// with silverfish still about at its end: they run as fast as the bot. So silverfish at hand are a group to run from only
// past the 12 measured.

/** 8o: the most silverfish measured at once; more at hand are a group to run from (the crowd's flight), whatever the gear. */
export const SILVERFISH_MOST = 12;

/** 8o: whether `n` silverfish at hand are a group to run from (pure): more than the measured most. */
export function silverfishCrowd(n: number): boolean {
  return n > SILVERFISH_MOST;
}

/**
 * A mob of the crowd at hand (pure): its kind plain (the shield's), its name one of CROWD_KINDS, within CROWD_AT_HAND.
 * 10m3 (docs/phases/10m3.md): `atHand`, the reach counted (the group read at a cut: hurtStanding.ts cutCrowdAt).
 */
export function inCrowd(e: { name: string; distance: number }, kind: string, atHand = CROWD_AT_HAND): boolean {
  return kind === "plain" && CROWD_KINDS.has(e.name) && e.distance <= atHand;
}

// ---- 8p, the owner's word (2026-11-23, translated): "Yes, a group of zombies can be fought when fully equipped; up
// to 5 should be doable. Put that in a test." Round 8p's measure (docs/phases/8p.md section 7: 2 to 5 zombies at hand,
// full iron and an iron sword, fought one at a time against 7z's flight, in the open and in a cave pocket) is what
// "fully equipped" rests on. So a crowd at hand of zombies only, no shooter in sight, at most KIT_FIGHTS_UP_TO zombies
// within the group read's 16, is no crowd to run from for a bot in the full kit (fullKit): the defend fights them one at
// a time, the low-health flight as ever. More zombies, any other kind in the crowd (a spider, a husk, a drowned: not
// measured), a shooter, silverfish at hand (8o's own measure, readDanger), or less gear: 7z's rule as before.

/** The kinds the owner's fight is for: zombies (husks since husk1, kitKind; drowned not measured). */
export const KIT_KINDS: ReadonlySet<string> = new Set(["zombie"]);

// ---- husk1, the owner's word (2026-12-04, translated): "yes, take husks into the fight in the full kit". A husk is the
// desert's zombie: by vanilla's numbers the same 20 health, the same blow of 3 and the same pace; it does not burn by day
// and its blow adds a few seconds of the Hunger effect. Until now one husk in a crowd of zombies (or a crowd of husks)
// was 7z's crowd to run from in the full kit as well, "not measured". So the full kit's fight (kitFights) counts husks
// as zombies: in the crowd at hand and among the up to KIT_FIGHTS_UP_TO near (reflexes.ts readDanger). The rest is
// 8p's as it was: no shooter, nothing else in the crowd, the defend one at a time by 7s's shield rule (husks were in
// shield.ts SHIELDED_PLAIN already), the low-health flight as ever. docs/phases/husk1.md; the server test
// zombieDungeon8p.itest.ts "husk1" measures the line (knob off) against the fix on 8p's open hall.
//
// ---- 22e (z22b, main 69573e66, 2026-12-07, 137.4 min, "slain by Zombie" at (773,-46,-200)): full iron, an iron sword and a
// shield, in a deepslate cave at night, the defend one at a time had killed five zombies and a skeleton; at 15.1 a zombie
// villager came with four zombies and the defend was cut, "a dangerous group near: 4 zombie (nearest 1.1), 1 zombie_villager
// (nearest 1.7); weight 0 of 2; a crowd: 4 plain mobs at hand": the zombie villager was no kind of the kit's fight, so the
// crowd was 7z's to run from. The group's flight from 11.7 (no rock to dig into within 3 steps) walked 20 blocks in 14 s with
// the shield down and ten blows, dead. A zombie villager is a zombie by vanilla's numbers (20 health, a blow of 3, 2 armour,
// the same pace; it burns by day as one): 22e's brief (2026-12-07) counts it as husk1 counted the husk.
// `villager` (KITVILLAGER22E=off for the line): a zombie villager counts as a zombie for the full kit's fight, in the crowd
// at hand and among the up to KIT_FIGHTS_UP_TO near. The rest as 8p's and husk1's. docs/phases/22e.md; the server test
// zombieCrowd22b22e.itest.ts measures the line against the fix at z22b's place.
export const kitKindKnobs = {
  /** husk1: a husk counts as a zombie for the full kit's fight. Off: the line's (zombies only). */
  husk: true,
  /** 22e (z22b): a zombie villager counts as a zombie for the full kit's fight. Off: the line's. */
  villager: (process.env.KITVILLAGER22E ?? "on").trim().toLowerCase() !== "off",
};

/** A kind the full kit's fight is for (pure, by the knobs): a zombie, with kitKindKnobs.husk a husk, with `villager` a zombie villager. */
export function kitKind(name: string): boolean {
  return KIT_KINDS.has(name) || (kitKindKnobs.husk && name === "husk") || (kitKindKnobs.villager && name === "zombie_villager");
}
/** Up to this many of them within the group read's reach are fought in the full kit. */
export const KIT_FIGHTS_UP_TO = 5;
/** Full iron armour or better: an iron helmet (or a golden one), chestplate, leggings and boots are 15 points. */
export const KIT_ARMOUR = 15;
/** The swords of the full kit: iron or better. */
export const KIT_SWORDS: ReadonlySet<string> = new Set(["iron_sword", "diamond_sword", "netherite_sword"]);
/**
 * A shield carried too. The measure (unarmed zombies, 2 reps a cell): fought with the shield, four cost 2.1 to 2.2 and
 * five 7.1 to 8.3 in the open and in a cave pocket, no death; without it four 3.8 to 9.7 and five 5.6 to 10.2 and one
 * death in the pocket. With it the full kit is caution.ts's "full" (18 with the shield's 5), so 6p's night care (part
 * armour: four zombies a group at night at the surface) is not touched: full iron without a shield keeps the line's rules.
 */
export const KIT_SHIELD = true;

/** The full kit (pure): KIT_ARMOUR points or more worn (worn-out pieces not counted: caution.ts careGearOf), an iron sword or better, a shield. */
export function fullKit(gear: { weapon: string | null; armour: number; shield: boolean }): boolean {
  return gear.weapon !== null && KIT_SWORDS.has(gear.weapon) && gear.armour >= KIT_ARMOUR && (!KIT_SHIELD || gear.shield);
}

/**
 * Whether the full kit fights this crowd at hand instead of running (pure): every one of it a zombie (`crowdNames`, those
 * at hand; husk1: a husk too, kitKind), no shooter in sight, at most KIT_FIGHTS_UP_TO zombies near (`zombiesNear`, within
 * the group read's 16, husks counted with them).
 */
export function kitFights(crowdNames: readonly string[], zombiesNear: number, shooters: number): boolean {
  return shooters === 0 && crowdNames.length > 0 && crowdNames.every((n) => kitKind(n)) && zombiesNear <= KIT_FIGHTS_UP_TO;
}

// ---- vanilla's numbers behind the thresholds (for the tests and the record; the read itself counts) ----------

/** A sword's hit (1.21): wooden and golden 4, stone 5, iron 6, diamond 7, netherite 8; no sword, a fist's 1. */
export const SWORD_DAMAGE: Readonly<Record<string, number>> = { wooden_sword: 4, golden_sword: 4, stone_sword: 5, iron_sword: 6, diamond_sword: 7, netherite_sword: 8 };
/** A sword's full cooldown (attack speed 1.6: 12.5 ticks). */
export const STRIKE_S = 0.625;
/** A zombie's blows come this far apart while it is in reach (the game's melee attack: 20 ticks). */
export const BLOW_S = 1;
/** A zombie's health and its blow (the attribute, before the difficulty). */
export const ZOMBIE_HEALTH = 20;
export const ZOMBIE_ATTACK = 3;
/** A skeleton's arrow at full draw (2 a block of speed at 1.6: 3.2, rounded up) and its bow's interval on easy and normal (40 ticks). */
export const ARROW_DAMAGE = 4;
export const BOW_S = 2;

/**
 * What a fight with `n` zombies at hand costs (pure, by vanilla's numbers): killed one at a time, each in
 * ceil(20 / the sword's hit) full strikes, every one still alive swinging once a second meanwhile, through `armour` at
 * `difficulty`; `shooters` skeletons shooting through the whole fight besides. No shield, no regeneration, no knockback.
 */
export function crowdFightCost(n: number, opts: { weapon: string | null; armour: number; difficulty: string; shooters?: number }): number {
  const hit = opts.weapon ? (SWORD_DAMAGE[opts.weapon] ?? 1) : 1;
  const strikes = Math.ceil(ZOMBIE_HEALTH / hit);
  const blow = afterArmour(scaledHit(ZOMBIE_ATTACK, opts.difficulty), opts.armour);
  let blows = 0;
  for (let alive = n; alive >= 1; alive--) blows += alive * strikes * (STRIKE_S / BLOW_S);
  const fight = n * strikes * STRIKE_S;
  const arrows = (opts.shooters ?? 0) * (fight / BOW_S) * afterArmour(scaledHit(ARROW_DAMAGE, opts.difficulty), opts.armour);
  return Math.round((blows * blow + arrows) * 10) / 10;
}
