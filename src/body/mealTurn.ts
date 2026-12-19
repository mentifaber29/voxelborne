// Round 27d (docs/phases/27d.md): a needed meal goes before a turn toward a sound.
//
// z27c (snap-ea5cfa01, 242.0 min, "fireballed by Blaze", walled in beside the blaze spawner (258, 63, -261), 16 cooked porkchops
// carried). From the last shield's break at 241.706 to eat_burning at 241.866 the body turned 17 times toward blazes heard 2 to
// 10 off (12m's sound turn: their ambient sound, their steps on netherrack, nether bricks and the spawner), each turn 0.16 to 0.69
// s and each ending "nothing seen there", each begun in the tick after the last one ended. The turn stands before the meals in the
// reflexes' tick and holds the tick while it runs (soundTurnNow), so a meal had a tick only when a turn ended with no newer sound
// heard. From 241.760 (3 s after the blaze's last hit, MEAL_AFTER_HIT_MS) the body's meal was wanted at every tick (hurt at 9.6 and
// under with the bar at 17, burning until 241.78) and never began: the next turn took the tick each time. eat_burning (5x), behind
// the same turn, waited 0.8 s more after the fireball at 241.851 had set the body alight again at 6.7, and began at health 6 when
// a tick came with no new sound.
//
// The owner's word (2026-12-12): "Eating should never fail"; on this round, after the coordinator's account that a needed meal
// waited behind the sound turns: "yes, start 27d".
//
// So, behind mealTurnKnobs.first: when a meal of the body begins at this tick and is needed, the tick goes on to the meals in
// their order (eat_burning, 21b's hold to heal, the body's meal) as it does when nothing is heard, and a turn under way is ended
// (the meal holds the head: the tick ends a turn anyway once the head is not free, a tick later). Needed (mealBeforeTurn):
// eat_burning's own reading (5x: burning at FLEE_AT_HEALTH or under, the bar under 20, a program holding the hand, food, once in
// 10 s), or the body's meal's own reading (hungry, no mob's hit within MEAL_AFTER_HIT_MS, no shrieker's hold, food carried) with
// the body burning or hurt under EAT_WHEN_HURT_BELOW_HEALTH with the bar under 20. A meal that is only the bar (hungry at full
// health) waits for the turn as before, and so does every meal the reflexes hold (a mob's hit within 3 s: the fight or the flight
// first, 6a). The turn itself is as before (12m): what a player hears it turns to, once no needed meal is due.
// MEALTURN27D=off: the line.

/** 27d: the needed meal before a turn toward a sound. MEALTURN27D=off: the line (the turn first, the meals wait for its end). */
export const mealTurnKnobs = { first: (process.env.MEALTURN27D ?? "on").trim().toLowerCase() !== "off" };

/** What the decision reads at a tick: the meals' own readings (reflexes.ts) and the body. */
export interface MealTurnRead {
  /** eat_burning (5x) begins at this tick: burning at FLEE_AT_HEALTH or under, the bar under 20, a program, food, its 10 s past. */
  burnMeal: boolean;
  /** The body's meal begins at this tick: hungry, no mob's hit within MEAL_AFTER_HIT_MS, no shrieker's hold, food carried. */
  meal: boolean;
  burning: boolean;
  health: number;
  food: number;
  /** The meal's hurt mark (reflexes.ts EAT_WHEN_HURT_BELOW_HEALTH, 14). */
  hurtBelow: number;
}

/**
 * 27d (pure): whether a needed meal goes before a turn toward a sound at this tick: eat_burning's, or the body's meal with the body
 * burning or hurt under `hurtBelow` with the bar under 20. False with the knob off (the line).
 */
export function mealBeforeTurn(r: MealTurnRead, knobs: { first: boolean } = mealTurnKnobs): boolean {
  if (!knobs.first) return false;
  if (r.burnMeal) return true;
  return r.meal && (r.burning || (r.health < r.hurtBelow && r.food < 20));
}
