// Round old5 (docs/phases/old5.md): 8w's rule (ghastFire8w.itest.ts, z5b-s2 at 172.98 min: a meal held the bot 1 s in soul
// fire with no reflex, burned to a crisp) is "the meal cut and out of the fire at once". The eat reflex's meal is cut by the
// tick that sees the fire and out_of_fire starts in that same tick (reflexes.ts mealCut). Since 21b (healFirst.ts, the
// owner's word of 2026-12-06) the meal at low health is the heal_up hold's, a reaction: the fire cuts it (fireCuts,
// "standing in fire") and out_of_fire waited for the next tick, a quarter second more in the fire (the drill's two reps: out
// of it 0.40 s after the fire at the client, the eat reflex's meal about 0.15 s). A reaction cut by the fire at the feet with
// the bot still in a fire now hands straight to out_of_fire: the tick at once, as 10z does for a reaction cut in lava.
// The knob: `now` false is the line (the next tick).

export const fireNextKnobs = {
  /** A reaction cut "standing in fire" with the bot still in a fire: the next tick at once (old5); false: a quarter second on. */
  now: true
};

/** The reason fireCuts aborts a reaction with (reflexes.ts tick). */
export const FIRE_CUT_WHY = "standing in fire";

/** A reaction that ended cut by the fire at the feet, the bot still in a fire: tick at once. */
export function fireNextNow(cutWhy: unknown, stillInFire: boolean): boolean {
  return fireNextKnobs.now && cutWhy === FIRE_CUT_WHY && stillInFire;
}
