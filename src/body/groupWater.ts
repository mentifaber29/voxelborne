// Round old3 (docs/phases/old3.md): walls7d.itest's pillar case (z1n-s5's kind, 7d: the bot on its own 1-wide pillar in a pool,
// four zombies at hand from the trench beside it, health 12, bare) red on main 1fd351c3 (alive 2 of 3). 7d made the pool the way
// out (walls.ts wayOutCells; reflexes.ts wetWayOut, leaveByWater) for the flight the tick starts for the health; since 7z four plain
// mobs at hand without armour are a crowd, and the crowd's flight (flee_group, fleeGroup) comes first in the tick and knows no way
// through the water. The probe (3 reps): flee_group at 0.26 s ("a crowd: 4 plain mobs at hand"), its plan a pocket of 4 dry cells
// with no refuge, the walls ("1 to place, 1 held, can close; east a zombie in it", the other three sides over the pool), the bot
// knocked out of its cell and stepped back onto the pillar again and again, dead in 6 s twice; alive once, knocked into the pool,
// the air's surface and the flight "the way out through the water" after.
//
// `on` (GROUPWATER_OLD3=off for the line): where the crowd's flight would start (a crowd at hand, not a wave) and only the water
// leads away from them (wetWayOut: no refuge on dry land, one through the water), 7d's flight that way instead (as the health's
// flight takes it). Every other group flight as before.

/** old3: 7d's way out through the water for the crowd's flight too; off: the line's (the crowd's flight, its dead end's walls). */
export const groupWaterKnobs = { on: (process.env.GROUPWATER_OLD3 ?? "on").trim().toLowerCase() !== "off" };

/** old3 (pure): whether the group read's flight looks for 7d's way through the water first: a crowd at hand, not a wave. */
export function groupWaterWanted(read: { flee: boolean; crowd?: number; wave?: number }, on = groupWaterKnobs.on): boolean {
  return on && read.flee && read.crowd !== undefined && read.wave === undefined;
}
