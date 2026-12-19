// Round chk3b (docs/phases/chk3b.md): a blaze's own blow is no shot.
//
// blazeCrowd.itest's "gathering what a fight left (5l)" failed on every line it was run on (chk3's gatherChk3 drill: a blaze left
// alive in 5 of 8 reps on 7f651a3b, 4 of 8 on main): three blazes at hand, one at a time, each striking the bot once. Where a
// blaze's blow pushed the bot out of the defend reflex's 3.5 (or found it there, walked off to a rod after the kill before), the
// reflexes read the hit as a shot from afar: reflexes.ts reads every hit of a kind it does not chase (NOT_CHASED: the blaze, the
// ghast) as "shot at", whatever the damage's direct source was, and a blaze beyond the defend's reach is no target. So take_cover
// ("shot at by blaze from 4 blocks; found no cover nearby"), and nothing fought the blaze, 4 blocks off. The owner's word of
// 2026-12-10 (through the coordinator): a red test is wrong behaviour; a blaze that hits the bot at close range is fought as a
// survival player fights it (the defend reflex's blaze fight, 5x, by the owner's rules: the shield, healing before a fight, the
// walls among many, no fight at low health), not hidden from as if it had shot from afar.
//
// A blaze's blow lands only within 2 of it (the game's blaze strikes below a distance of 2), and the server names it as
// both the cause and the direct source of the hit (chaseStriker.ts blowOf; its fireball's hit names the fireball as the direct
// source). Its push carries the bot a block to three farther, a walk under way farther still. So: a blaze whose own blow landed
// within BLOW_REMEMBERED_MS, alive, within BLOW_FOUGHT_WITHIN of the bot now, is the defend reflex's target as any mob that
// struck is (the defend's ATTACKER_RANGE), and its hit no shot. A blaze's fireball is read as before (take_cover, shoot_back,
// the guard), and a blaze that struck nothing as before. Measured in the drill (gatherChk3.itest): with 5 blocks and the 3 s of
// a hit the reflexes answer, 5 of 12 reps still left a blaze: the bot 5.0 to 5.2 off half a second after the blow on its walk to
// a rod, or the blow come while the defend before it walked to its rod, a walk that ended 7 off and more than 3 s later.
import type { Blow } from "./chaseStriker";

/**
 * chk3b: blow (on) makes a blaze's own blow the defend's, not a shot; off, every blaze's hit is read as a shot (the line).
 * BLAZE_BLOW=off starts it off: whole test files measured line against fix on one server (docs/phases/chk3b.md, section 8).
 */
export const blazeBlowKnobs = { blow: process.env.BLAZE_BLOW !== "off" };

/** A blaze whose blow struck is fought within this: the defend's reach for any mob that struck (reflexes.ts ATTACKER_RANGE). */
export const BLOW_FOUGHT_WITHIN = 8;

/** A blaze's blow this recent still makes it the defend's: as long as the blows are kept (chaseStriker.ts), a reaction's length. */
export const BLOW_REMEMBERED_MS = 10_000;

/** The kinds whose own blow this reads (the ghast has none, the dragon is the program's). */
const BLOW_KINDS: ReadonlySet<string> = new Set(["blaze"]);

/** What the reading needs to know of a mob about the bot. */
export interface BlowCandidate {
  id: number;
  name: string;
  distance: number;
}

/**
 * The blaze whose own blow landed on the bot within BLOW_REMEMBERED_MS before `now` and is within BLOW_FOUGHT_WITHIN now (of
 * `about`, the known hostiles; the one that struck last first), or null; null with the knob off. Pure.
 */
export function blazeBlowFrom<T extends BlowCandidate>(blows: readonly Blow[], about: readonly T[], now: number): T | null {
  if (!blazeBlowKnobs.blow) return null;
  for (let i = blows.length - 1; i >= 0; i--) {
    const blow = blows[i];
    if (now - blow.t > BLOW_REMEMBERED_MS) break;
    const struck = about.find((e) => e.id === blow.id && BLOW_KINDS.has(e.name) && e.distance <= BLOW_FOUGHT_WITHIN);
    if (struck) return struck;
  }
  return null;
}

/** The same damage packet notes the hit (threats.ts lastAttacker) and the blow (chaseStriker.ts) within this. */
const SAME_HIT_MS = 100;

/**
 * Whether the bot's last hit (`hit`: lastAttacker's id and time) was that mob's own blow, not its fireball: a blow of the same
 * id noted with it. A blaze that struck with its blow and then shot is read by its shot (take_cover, the guard) as before. Pure.
 */
export function hitWasBlow(blows: readonly Blow[], hit: { id: number; t: number } | null): boolean {
  if (!hit) return false;
  return blows.some((b) => b.id === hit.id && Math.abs(b.t - hit.t) <= SAME_HIT_MS);
}
