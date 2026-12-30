// Round wither1 (docs/phases/wither1.md): the wither fight's phase, read by the reflexes, as the sand trap's is (trapPhase.ts).
// While mc.fightWither (witherFight.ts) has a wither out, the body's own answers would undo the skill: the flight from a wither
// (threats.ts HOSTILE_BY_NAME) takes the bot from the golem it keeps alive, a fight sends its sword at a mob that flies, a meal
// or a chore takes the hand the ingots are given with. So the reflex tick ends after what saves the bot's life whatever it does
// (lava, fire, air, its head in a wall, a fall); how much health the bot risks is the skill's own rule, and it goes when it is
// under that. Set by the skill at the last skull and cleared at its end, whatever ended it: a wither met in any other way, or
// left alive by a call that is over, is answered as ever.
// Knob witherPhaseKnobs.standBack (WITHER1_PHASE=off: the reflexes as ever, the line).
export const witherPhaseKnobs = { standBack: (process.env.WITHER1_PHASE ?? "on").trim().toLowerCase() !== "off" };

const fighting = new WeakSet<object>();

export function setWitherPhase(bot: object, on: boolean): void {
  if (on) fighting.add(bot);
  else fighting.delete(bot);
}

/** Whether the reflexes stand back for a running mc.fightWither. */
export function witherPhase(bot: object): boolean {
  return witherPhaseKnobs.standBack && fighting.has(bot);
}
