// Round 18k, the death of z18f-s7 (2026-12-03, 208.3 min, the line b04da667, "slain by Blaze" WITH 7 RODS at the blaze
// spawner (-1552, 63, 1902)). The cage had farmed its 7 rods and returned with the bot inside it, 2 off the spawner; a
// blaze spawned in at once (fight_close, 2 hits; the guard), and at 11 the break-off walled the bot in where it stood, in
// the cage's south-west corner at (-1553, 63, 1904), inside the spawner's spawn range. The model's next program was
// mc.wait(50000) in the walls. The cell's west wall at the head is the throne's nether brick fence, its arms south and west:
// the fence counts as a wall (its box is a block's), but its north-east corner is open, and a blaze in the diagonal cell
// (-1554, 63, 1903) saw the bot through it and struck it 9 times in melee, 1.9 each, 207.90 to 208.30, the shield down. No
// reflex answered: the tick's `sealed` (sealedIn: solid on the four sides at the feet and the head and over it) drops every
// hostile ("nothing reaches or sees the bot"), while the meal's cut (mealCut) read the same blaze "1.7 blocks away, in reach"
// and stopped 21 meals. Dead at 208.31.
//
// The owner's rules kept (blazeCage.ts, cagePlan.ts, reflexes.ts): the walls where the terrain leaves no way out, a mob at
// hand fought from where the bot stands. The owner's word of 2026-12-03 on it: "He simply must not see a near blaze as
// shielded off when it can still shoot at him." Fixed narrowly, behind `wallGapKnobs` (WALLGAP18K=off: the line):
//  - `reach`: sealed in for the tick only with no hostile the bot knows of in the sword's reach and in sight from its eyes
//    (the meal's own reading): one there strikes the bot through the gap and is struck back (the reflexes' answers to a mob
//    at hand as anywhere: defend, the low-health walls fight it from inside); and walls shut so with a mob in reach through a
//    gap are no program's stand (programStand: the defend beside the model's mc.wait; 5j's stand is open toward the spawner).
// The coordinator's item 4 (the walls not within a spawner's spawn range when a cell out of it is at hand) was built and
// measured (no blow into the walls on either arm at z18g-s8's throne, the walls 3 s later with it) and taken out on the owner's
// word of 2026-12-03: "He should be allowed to wall himself in within the spawner's range, generally be allowed to wall himself
// in anywhere, there should be no block on that, walling in is safer and more necessary than walking away" (docs/phases/18k.md).
export const wallGapKnobs = { reach: process.env.WALLGAP18K !== "off" };

/** 18k: sealed in for the tick (pure): sealedIn's blocks and no known hostile in reach (read only when sealedIn holds). */
export function sealedForTick(sealedIn: boolean, hostileInReach: () => boolean, knob = wallGapKnobs.reach): boolean {
  return sealedIn && !(knob && hostileInReach());
}

/**
 * 18k: the program's stand (pure), where a blaze at hand is the program's to fight (5j: helpers.blazeStand, walled in at the
 * head on 5 or more of the 8 sides, open toward the spawner): beside a program, so walled in, but not when the walls shut the
 * bot in all round and over the head and a mob reaches it through a gap (`struckThrough`: sealedIn's blocks and a known hostile
 * in reach). z18f-s7's program was mc.wait(50000) in its break-off's walls: no stand, nothing there fights.
 */
export function programStand(busy: boolean, walledIn: boolean, struckThrough: boolean, knob = wallGapKnobs.reach): boolean {
  return busy && walledIn && !(knob && struckThrough);
}
