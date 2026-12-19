// Round 12r, the death of z11l-s5 (2026-11-27, the line 60a725e, server 5, 90.9 min, "slain by Piglin" at (-1805, 69, 589)
// in the Nether, docs/phases/12r.md): full iron with an iron helmet (no gold worn: 11s's golden helmet is made from the
// Nether's nuggets and none were found yet, so the piglins were hostile), an iron sword, 3 shields, 17 meals. off_the_rim
// held the shield toward a hoglin coming while a piglin at hand behind it struck three times (17.5 to 10; rimCharge.ts
// now answers such a blow first); the defend reflex at that piglin was cut at once: "a dangerous group near: 2 piglin
// (nearest 1.9); weight 2 of 2" (5r's readDanger: two that strike, the need 2 under health 14); the group's flight took two
// more blows with the shield down, dead 6 s later. No blow struck back. A piglin with a golden sword is the shield's
// "melee" kind (its blow every second or so, 2.5 through full iron); two of them follow a flight as fast as it runs.
//
// So, inside the owner's flee-first rule and as 10p's wither pair (witherPair.ts): in the full kit (plainCrowd.ts fullKit: 15
// armour points or more, an iron sword or better, a shield) a group of piglins with swords only (no crossbow piglin: that
// one is a shooter by its kind, and no other mob in the group), at most PIGLINS_MOST (3) of them within the read's 16, is no
// group to run from: the defend reflex fights them one at a time by the shield rule, the low-health fight at hand as ever.
// More, a shooter, a brute (its axe is always run from), less gear: the group's flight as before. The limit is the measure's
// (piglinPair12r.itest.ts: 1, 2 and 3 piglins in the full kit on a flat Nether floor, the fight against the flight).
//
// Round pig1, the death of tobycm1 run 42 (2026-12-13, 79.3 min, "slain by Piglin" 4 blocks from the portal,
// docs/phases/pig1.md): the same kit (an iron helmet, no gold), two piglins with golden swords and one with a crossbow. The
// crossbow made the three no 12r group: under health 14 they weighed 2.5 against the need of 2, and the group's flight began
// at 8.9; the piglins ran as fast as the bot, five blows in eight seconds, dead. The owner's word: fight such a group of up
// to three, the crossbow piglins too, by the skeletons' way (the shield up while bolts come, sprint in, the sword till it is
// dead; bows3's cycle, piglinBolts.ts) and the sword piglins by the shield rule (the defend reflex), one at a time. So with
// `crossbows` on a crossbow piglin in the group no longer makes it one to run from: still every member a piglin (no other
// mob, no other shooter: those keep their rules), at most PIGLINS_MOST of them within 16, the full kit. A brute stays
// out (its axe is always run from: ALWAYS_FLEE). The measure: pig1.itest.ts.

/** The kind the rule is for: piglins (the brutes' axes are always run from; zombified piglins are neutral till struck). */
export const PIGLIN_KINDS: ReadonlySet<string> = new Set(["piglin"]);
/**
 * Up to this many of them (within the group read's reach) are fought in the full kit. The measure (docs/phases/12r.md section 7):
 * two at health 10 fought 6 of 6 alive (the line's flight 5 of 6 dead); three at health 20 fought 3 of 3 alive, all killed,
 * the lowest 2.5 to 5 (the flight from them 3 of 6 dead); four not measured.
 */
export const PIGLINS_MOST = 3;

/**
 * The switches for measuring (the server test's arms): the rule, how many it fights (the limit measured with 3), and pig1's three:
 * crossbow piglins in the group (PIG1=off: the line before pig1, a crossbow piglin makes the group one to run from), the stand at
 * low health (PIG1_STAND=off) and the guard's giving way (PIG1_GUARD=off).
 */
export const piglinKnobs = { fight: true, most: PIGLINS_MOST, crossbows: process.env.PIG1 !== "off", standLow: process.env.PIG1_STAND !== "off", guardYields: process.env.PIG1_GUARD !== "off" };

/**
 * pig1 (`standLow`; pig1.itest's c1 at health 14, run 42's group: two piglins with golden swords at hand, a crossbow piglin 5 off).
 * At 14 the flee mark (fleeAt: 12 with two near) cut the defend after the first blow, and the low-health branch fought the piglin at
 * hand (fight_close) and killed it, at 7 or so. The second one then stood 2.8 to 3.4 off: beyond 21b's WALLS_BEYOND, so the roofed
 * walls were begun (rep 3: three blows in the 2.7 s they did not close, 7 to 0), or beyond the sword's reach, so the low-health
 * flight from it ran (rep 6: it and the crossbow piglin's bolts kept on it 27 s, 7 to 0); 2 of 6 dead, where the line's flight
 * of the group died 1 of 6. The reps where the second came within reach and was fought (fight_close) lived, 3 of 3. A piglin keeps
 * pace with the bot's sprint (the line's flights: "within 2.1 of them on the way") and is at it before walls close, as 21b's
 * enderman (NO_WALLS_FROM). So in the group the full kit fights, at low health a piglin with a sword within PIG_STAND_FROM is stood
 * against with the shield (loneFast.ts standAgainst: facing it with the shield up, the shield rule once in reach), not walled
 * from and not run from. PIG1_STAND=off: the line.
 */
export const PIG_STAND_FROM = 8;

/**
 * The piglin to stand against now (pure), or null: `kit` the full kit; `near` the hostiles about that can hurt the bot (within 16,
 * nearest first) with their shield kind; the group read as piglinGroupFights has it (every one a piglin, PIGLINS_MOST at most).
 */
export function piglinToStand<T extends { name: string; distance: number; kind: string }>(s: { kit: boolean; near: readonly T[] }): T | null {
  if (!piglinKnobs.standLow) return null;
  const shooters = s.near.filter((e) => e.kind === "projectile").length;
  if (!piglinGroupFights(s.near.map((e) => e.name), s.near.length, shooters, s.kit)) return null;
  return s.near.find((e) => e.kind === "melee" && e.distance <= PIG_STAND_FROM) ?? null;
}

/**
 * pig1 (`guardYields`; pig1.itest c1 at health 20): the guard (its shield up toward a crossbow piglin's draw, up to 6 s) does not
 * start with a mob at hand, and while it ran the two piglins with swords came to the bot and struck it on the side the shield did
 * not face: 20 to 10 by 6.5 s in most reps, the fight at hand then began at 10 (the fix's arm: 1 of 6 dead, walled in at 8 with a
 * piglin 2.7 off; lowest 3.9 in another). So a guard under way gives way to a hostile piglin with a sword at hand (within `reach`,
 * the defend's 3.5, in sight): the defend's at the next tick. With it, 6 of 6 lived, lowest 9.7 to 13.9, all three killed in 9.5
 * to 15 s. Pure: `near`, the hostiles about with their shield kind; the one it gives way to, or null.
 */
export function guardGivesWayTo<T extends { name: string; distance: number; kind: string; seen: boolean }>(near: readonly T[], reach: number): T | null {
  if (!piglinKnobs.guardYields) return null;
  return near.find((e) => PIGLIN_KINDS.has(e.name) && e.kind === "melee" && e.distance <= reach && e.seen) ?? null;
}

/**
 * Whether the full kit fights this group instead of running (pure): `members` the group read's names (readDanger: the
 * mobs that strike within 10 that can reach the bot, the plain ones with them, the shooters in sight within 16),
 * `piglinsNear` the piglins in the read's whole list (within 16), `shooters` the shooters in sight (a crossbow piglin among
 * them). Every member a piglin, at most PIGLINS_MOST near, the full kit; before pig1 (`crossbows` off) no shooter either.
 * With every member a piglin the shooters in sight are crossbow piglins: any other shooter would be a member by its own name.
 */
export function piglinGroupFights(members: readonly string[], piglinsNear: number, shooters: number, fullKit: boolean): boolean {
  return piglinKnobs.fight && fullKit && (shooters === 0 || piglinKnobs.crossbows) && members.length > 0 && members.every((n) => PIGLIN_KINDS.has(n)) && piglinsNear <= piglinKnobs.most;
}
