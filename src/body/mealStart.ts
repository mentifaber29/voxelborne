// Round meal1 (docs/phases/meal1.md): no meal of the body begins that its own cut would end at once.
//
// The owner's question of 2026-12-16, watching the recording of tobycm9's run 13 (the batch's run that killed the dragon): in
// the pearl hunt the bot stood right in front of an enderman and did not react. In the hunt's fights with an angry enderman at
// hand the body's meal (reflexes.ts, 6a) began again and again: hungry (health under 20, the bar at 16 to 17), no mob's hit
// within MEAL_AFTER_HIT_MS (the enderman's blows on the shield are no hits), the hand not locked. Of the hunt's 27 meals 14 were
// begun so, and none eaten: 11 ended by the meal's cut at the next tick (mealCut: a hostile the bot knows of in the sword's
// reach), "cut: enderman 0.6 blocks away, in reach", and 3 by the enderman's blow, which came through while the meal held the
// shield down ("cut: hit by enderman"): #15046 at 5053.79 and 5054.29, #15228 at 5274.65 and 5275.15, #18631 seven times from
// 6066.20 to 6071.97, and three at 6474.75 to 6475.76 (the trace's seconds). Each meal put the sweet berries in the hand and the
// fight put the sword back, and the game starts the attack's charge anew at a change of the held item: the blow after a swap
// did 1.2 of the iron sword's 6 (the recording's enderman health: #15046 12.0 to 10.8 at 5054.54, #15228 16.0 to 14.8 at
// 5275.84, #18631 38.0 to 36.8, 18.8 to 17.6 and 17.6 to 16.4 at 6067.49, 6071.14 and 6073.19): five weak blows in three
// fights, the berries in the hand in front of the enderman, and a blow more to kill each. In the 54 whole runs of tobycm8 and
// tobycm9 on this machine 130 meals were cut "in reach", 112 of them by an enderman (up to 27 in one run), and 7 more by a
// mob's blow within 1.5 s after such a cut, of 1216 meals begun.
//
// So, behind mealStartKnobs.reach: the body's meal does not begin while a hostile the bot knows of is in the sword's reach,
// read as the meal's cut reads it (reflexes.ts mealReachCut: the same mobs, the same ones let be, the same reach). Every other
// reading of the meal is as before, and so is the cut. Nothing begins in its place: the fight or the flight the reflexes have
// for that mob, or the program's fight, goes on with the sword in the hand and the shield as the fight holds it. MEAL1=off:
// the line (a meal begun, then cut).

/** meal1's switch: `reach` holds the meal back while a known hostile is in the sword's reach. */
export const mealStartKnobs = { reach: (process.env.MEAL1 ?? "on").trim().toLowerCase() !== "off" };

/**
 * meal1 (pure): why a meal of the body that is wanted now does not begin, or null when it may. `inReach` names the hostile in
 * the sword's reach that the meal's cut would end it for (asked only when the meal is wanted and the knob is on).
 */
export function mealStartHeld(r: { wanted: boolean; inReach: () => string | null }, knobs: { reach: boolean } = mealStartKnobs): string | null {
  if (!r.wanted || !knobs.reach) return null;
  const near = r.inReach();
  return near ? `${near} in reach: the meal would be cut at once` : null;
}
