// Round 12r, the death of z11n-s5 (2026-11-28, the line 8330628, server 5, 199.4 min, "withered away while fighting Wither
// Skeleton" by a fortress in the Nether, docs/phases/12r.md): a golden helmet, iron chestplate, leggings and boots, 2
// shields, a wooden sword. The defend at a blaze was cut for "a dangerous group near: 1 wither_skeleton (nearest 1.8), 3
// blaze (nearest 3.7); weight 2 of 2"; the group's flight ran west along the fortress's corridor, and wither skeletons at
// hand struck six times in 9 s (2.5 each, the wither renewed with each), every blow with the shield down: four of them, one
// after another, the flight running past them as they came. 18.9 to 0 in 14 s, no blow struck back.
//
// A wither skeleton walks as fast as the bot runs a corridor; a flight past one hands it the back. So, the coordinator's
// word for 12r (the owner's shield rule, as 10p's stall shield): in the group's flight, a mob of the shield's "melee" kind
// whose own blow landed on the bot within STRUCK_WITHIN_MS (12h's chaseStriker.ts) and that is in the sword's reach now
// cuts the leg; it is met by the shield rule before the next leg (fightMeleeWithShield: the shield up facing it until its
// blow lands on the shield, then the sword; FLIGHT_STRIKER_MS at most, the rim guard after its swings), then the flight
// goes on to where the leg went. Not an enderman (10l's own fight: its look by the feet, its teleports), not a mob with an
// axe (it disables the shield), with a shield in the off hand only; at most FLIGHT_STRIKES_MET meetings in one flight. The
// blazes' shield stop (5x: a fireball coming) is as before.

/** The shield's meeting with one that struck in the flight lasts at most this (its blow on the shield and one strike: 10p's 1.6 s and a second). */
export const FLIGHT_STRIKER_MS = 2500;
/** At most this many such meetings in one flight (the flight is the answer to the group; each meeting a moment of it). */
export const FLIGHT_STRIKES_MET = 6;
/** The kinds the meeting is for: the shield's "melee" kind but the enderman (10l). */
const NOT_MET = new Set(["enderman"]);

/**
 * The switch (the server test's arm). OFF by default on the measure (docs/phases/12r.md section 7): on a flat Nether floor by a
 * fortress wall, one wither skeleton and three blazes, z11n-s5's kit, the meetings at the flight's first legs (2.5 s each) held
 * the bot in the blazes' fire: 2 of 9 dead (burned, fireballed) where the line's flight outran the one wither skeleton, 0 of 9
 * dead. The death's own corridor, its four wither skeletons one after another, was not built; for the coordinator to decide.
 */
export const flightStrikerKnobs = { meet: false };

/**
 * The one to meet now (pure): `striker` the mob whose blow landed lately and is in reach (chaseStriker.ts strikerAtHand),
 * with its shield kind; `shieldOn` a shield in the off hand; `met` the meetings so far in this flight. Null: none to meet.
 */
export function strikerToMeet<T extends { id: number; name?: string }>(striker: (T & { kind: string }) | null, shieldOn: boolean, met: number): T | null {
  if (!flightStrikerKnobs.meet || !striker || !shieldOn || met >= FLIGHT_STRIKES_MET) return null;
  if (striker.kind !== "melee" || NOT_MET.has(striker.name ?? "")) return null;
  return striker;
}
