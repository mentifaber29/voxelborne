// Round 14p, the death of z14f-s6 (2026-11-30, the line d64ef2a1, server 6, 160.7 min, "EvalBot tried to swim in lava to
// escape Hoglin" at (1044, 28, -153); docs/phases/14p.md). In the Nether looking for a fortress, an iron helmet, a golden
// chestplate, iron leggings and boots, a stone sword, a shield with 10 uses left, 12 ender pearls. The bot's own bridges one
// block wide at y 40 over the lava sea (its top at y 31): hoglins from the west came along them. The group's flight ran 44
// east along the bridge to its east end, a dead end, three following within 14. The run's model put the bot up a pillar there
// ("I'm climbing above the hoglins", mc.pillar(6)); the defend reflex cut it at 2 up (a hoglin 2.8 off), the group's read
// stopped the defend 0.5 s later, and the group's flight began on the pillar's top, out of their reach: its only cells 8 and
// more across lay west along the bridge, past the three, so its leg dropped the bot back onto the bridge and ran it into them
// with the shield down. Three blows; the third threw it 4.4 west and 2.2 south, off the bridge, 13.6 down into the lava. The
// pearl out of the lava came down 1.5 off its aim at a rim and the bot fell back in; dead 7.3 s after the flight began.
//
// A hoglin is 1.4 high and its reach ends at its own height (a mob's attack box grows sideways only, pillarUp.ts): a top 2 over
// its floor is out of it, and 7h's pillar holds there (pillarUp.ts pillarOutOfReach: the sword at their heads, a meal, the
// shield up between). 7h's own flight keeps a bot already up such a pillar where it is ("held where it stands": reflexes.ts,
// the closed place's flight); the group's flight did not. So (`group`): the group's flight, every one of the group of the kinds
// a pillar keeps off (PILLAR_PROOF) and the pillar's read out of their reach already where the bot stands (pillarPlanOf: ok,
// no block wanted; no other hostile within 8, no shooter in sight, not in water) and no mob's blow on it in the last 3 s, holds
// the bot there by 7h's hold, not the legs down among them. Not a wave's flight (10m: its own way back first). Off, or any of
// that not so: the flight as before.
import { pillarProof } from "./pillarUp";

/** 14p: the switch (the server test's line with it off). */
export const perchHoldKnobs: { group: boolean } = { group: true };

/**
 * 14p: a mob's blow on the bot within this: not out of their reach after all where it stands (7y's hold leaves its pillar at
 * the second blow up there, pillarUp.ts HITS_TO_LEAVE): the flight as before. z14f-s6's last blow was 14.6 s before.
 */
export const PERCH_STRUCK_MS = 3000;

/**
 * 14p: whether the group's flight holds the bot on its pillar instead (pure): the knob on, not a wave's flight, no mob's blow
 * on the bot within PERCH_STRUCK_MS (`struck`), a group of at least one, every one of it of the kinds a pillar keeps off, and
 * `plan` (pillarUp.ts pillarPlanOf where the bot stands) out of their reach already (ok, no block wanted).
 */
export function holdOnPerch(plan: { ok: boolean; blocks: number }, group: ReadonlyArray<{ name: string }>, opts: { wave?: boolean; struck?: boolean } = {}): boolean {
  if (!perchHoldKnobs.group || opts.wave || opts.struck || group.length === 0) return false;
  if (!group.every((e) => pillarProof(e.name))) return false;
  return plan.ok && plan.blocks === 0;
}
