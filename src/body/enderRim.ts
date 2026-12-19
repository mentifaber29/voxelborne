// Round 16q (docs/phases/16q.md): z16g-s8 (ad423e5a, server 8, 107.8 min, "doomed to fall by Enderman" in the Nether).
//
// A ghast's bursts threw the bot off the warped forest's rim onto a warped fungus's cap that hangs 21 over the floor below
// (health 20 to 12). An enderman on the cap struck; the defend fought it (endermanFight.ts) and was cut at 11 (the cut at 12); a
// blow in the hand-over pushed the bot north to the cap's rim, 0.3 from the drop; fight_close took over there ("within reach,
// fought rather than hidden from") and fought it where it stood: 10z's step out of a blow's push (edge.ts stepOutOfThePush) takes
// no step while an enderman is at hand (10l, the owner's word for narrow bridges: "not move on narrow bridges while one is aggro
// on it"). Its next blow with the shield down (the sword's window) pushed the bot over the rim: 21.6 down, dead. The blow's push
// alone did it: no key was held (the fall's ticks), the bot's one jump in the fight (the sword's sweep jump) came 3 s before.
//
// The owner's rule for this round (the coordinator's brief, 2026-12-02): the fight with an enderman goes on (never a flight from
// one, 15c), but not at a deadly rim. So an enderman at hand is read by 10z's step as every other mob that strikes is (its blow's
// push, PUSH_KEEP along its way from where it stands through the bot): where it carries the bot over a deadly edge, the step to the
// nearest stand where it does not, within the step's reach (two cells, by the keys facing it with the shield up: a blocked blow
// pushes nothing), never a walk (the pathfinder's, the shield down). Where no such stand is within the step's reach (10l's bridge
// one block wide: every stand on it has the drop beside, the push sideways) no move, as 10l had it. Endermen still coming (11d's
// rimCharge) are not looked at (they teleport). The fights themselves are as they were.

/** 16q: the switch for measuring. `step` on (the fix): an enderman at hand is read by 10z's step; off (the line): no step with one at hand (10l). */
export const enderRimKnobs = { step: true };

/**
 * 16q: the reach of 10z's step for the mobs at hand (`names`) and the reach asked (`reach`, 11d's for a mob still coming), or null
 * for no step at all: with an enderman at hand and the knob off, null (10l); with one at hand, the step's own reach (`stepReach`,
 * no walk); else the reach asked. Pure.
 */
export function pushStepReach(names: readonly string[], reach: number, stepReach: number, on = enderRimKnobs.step): number | null {
  const ender = names.includes("enderman");
  if (!ender) return reach;
  return on ? stepReach : null;
}
