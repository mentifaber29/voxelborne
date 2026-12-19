// Round gap1 (docs/phases/gap1.md; tobycm1, 2026-12-13, runs 42, 11-r3, 24, 19 and 17). The owner's question: "a reflex is
// there to react to a situation, so when one has ended the next should become active right after it when the situation calls
// for it, at the latest after the first hit; or does the model's request block every action of the bot?" It does not: the
// model's call runs beside the body, and the reflexes' tick (every 250 ms) runs whatever the model does. The gaps were the
// reflexes' own:
//  - every reaction's end gave the tick a quiet half second (react's finally, since phase 1), a meal's end a quiet second, and
//    the next reaction waited for it; the hits of a mob still at the bot came in it: 42, piglins 13.8 to 11.3 and to 8.8 after
//    defend's "it still lives after 3 hits", flee_group 0.8 s after the end; 11-r3, a wither skeleton 15.7 to 13.2 after defend was
//    cut for the group's flight, the flight 0.8 s after; 24, an enderman 15.6 to 13.4 after the nook's end, defend 0.6 s after;
//    19, a hoglin 4.1 to 2.2 in a meal's quiet second at health 4, the flight 0.7 s after;
//  - the model's next program, waiting for the reflexes since the reaction began (body.ts settledFor), started the moment the
//    reaction ended, before any tick read the situation: mc.wait(20000), mc.wait(10000), mc.wait(25000), mc.wait(8000) with the
//    shield down, and the next reaction then waited for it to let go (reflexes.ts react's wait on the host's busy);
//  - a fight's end lowered the shield (shield.ts fightMeleeWithShield's finally) with the mob still at hand; a shield raised again
//    blocks only after its 5 ticks anew (1.21.11: a use under way is
//    not begun again by a second use; only a release does that).
// So: a reaction that ends with the threat still at the bot (threatAtBot) hands over at once: no quiet, the tick now, the next
// program held while the threat holds and no reaction has begun (Reflexes.handOverNext, at most HANDOVER_HOLD_MS); a mob's hit with no
// reaction under way ends any quiet and asks the tick one server tick on (its health read); the quiet does not hold while the
// threat is at the bot; defend's shield fight that ends by its own rule with the threat at the bot leaves the shield up for the
// defend after it (only that one takes it; any other start, or the program, gets it lowered first).
// Two narrow ones of run 17 beside: the group's flight's wait after it (afterFlight) ends when a skeleton sees the bot, as the
// shooters' flight's does (it stood its 15 s under two skeletons' arrows, 10 to 1.5); the critical walls from skeletons (8v's,
// shooterFight.ts) are not cut by the group read (they were cut twice within 0.3 s, begun again by the next tick each time).
// GAP1=off: the line (every part off), for the server test's measure against it on the same server.
// The owner's limit (2026-12-13, said of the lava round and passed on for this one): what the body does on purpose while it is
// hit or burns stays as it was. So every part above is for a reaction's end with the threat at the bot in the open, tobycm1's
// deaths; where the body is held by rules of its own they stand back (ownRulesOf) and nothing of this round acts there: the blaze
// cage's phase (cagePhase.ts: build when nothing is near, fend off near foes while building, farm inside without the shield),
// walls round the bot (walls, break_off, the hold beside: walled in it may burn and be shot at), and a fight of a skill's own
// (activity.fighting: mc.attack, the cage's, the cubes', the dragon's). Blazes are no threat here (OWN_RULES_KINDS: their fire is
// the cage's and the blaze rest's, 18j), and nor is fire (no mob's hit). GAP1_TRACE=1 prints a line where a part acts, for a
// measure that it does not act in those drills.

const on = (process.env.GAP1 ?? "on").trim().toLowerCase() !== "off";

/** gap1's parts, each a switch (the server test measures the line, all off, against the fix). */
export const gapKnobs = {
  /** A reaction that ends with the threat at the bot: no quiet, the tick now, the next program held for it. */
  handOver: on,
  /** A mob's hit with no reaction under way: the quiet over, the tick one server tick on. */
  hitTick: on,
  /** The quiet after a reaction or a meal does not hold while the threat is at the bot. */
  quietYields: on,
  /** Defend's shield fight ending with the threat at the bot leaves the shield up for the defend after it. */
  keepShield: on,
  /** The group's flight's wait after it ends when a skeleton sees the bot (run 17). */
  afterSkeletons: on,
  /** The critical walls from skeletons (8v) are not cut by the group read (run 17). */
  lowWalls: on
};

/** A mob's hit this recent: the threat is at the bot (a zombie strikes every 20 ticks, a hoglin every 40). */
export const HANDOVER_HIT_MS = 1500;
/**
 * The next program waits at most this long after a hand-over while the threat holds and no reaction has begun (the tick comes at
 * once; a striker a step or two beyond the defend's 3.5 is fought within a tick or two once it closes in).
 */
export const HANDOVER_HOLD_MS = 1000;
/**
 * A known hostile that strikes this close is at the bot: the defend's 3.5 (reflexes.ts DEFEND_RANGE) and the step its blow's
 * knockback put between them (the server test's first fix rep: defend "went out of reach after 10 hits", the piglin 3.2 to 4 off,
 * back in 0.4 s with a hit, the shield down, the quiet half second holding the tick).
 */
export const HANDOVER_NEAR = 5;
/** Hand-overs at once no closer than this (one tick's time): reactions that end at once again and again go at the tick's pace. */
export const HANDOVER_AGAIN_MS = 250;
/** The tick after a mob's hit this long after it: one server tick, its health packet read (the low-health rules read it). */
export const HIT_TICK_MS = 50;

/** What the threat read takes (reflexes.ts Reflexes.threatNow). */
/** gap1: kinds whose fights are left to rules of their own (blazeCage.ts, blazeRest.ts): no threat of this round. */
export const OWN_RULES_KINDS: ReadonlySet<string> = new Set(["blaze"]);

/**
 * gap1 (pure; the owner's limit above): what holds the body by rules of its own now, in words, or null. While one does, no part
 * of this round acts (no hand-over, no hit's tick, no quiet given up, no shield kept).
 */
export function ownRulesOf(o: { cage: boolean; walled: boolean; fighting: boolean }): string | null {
  if (o.cage) return "the blaze cage";
  if (o.walled) return "walled in";
  if (o.fighting) return "a fight of its own";
  return null;
}

const traced = (process.env.GAP1_TRACE ?? "").trim() === "1";

/** gap1: a part that acts, said on the console with GAP1_TRACE=1 (a measure's; nothing else reads it). */
export function gapTrace(what: string): void {
  if (traced) console.log(`GAP1 ${what}`);
}

export interface ThreatRead {
  /** Known hostiles that strike within HANDOVER_NEAR (flightStall.ts mobsAtHand, mobKnown.ts knownOnly), nearest first: their names. */
  atHand: readonly string[];
  /** The last mob's hit (threats.ts recentHits, a mob's), ms ago; null for none within HANDOVER_HIT_MS. */
  sinceHit: number | null;
  /** The name of the mob of that hit. */
  hitBy?: string;
  /** At the flight's health (reflexes.ts fleeAt) with a known hostile that strikes within the low-health flight's 8: its name. */
  lowNear: string | null;
}

/** gap1 (pure): the words of the threat at the bot (for the trace), or null when there is none. */
export function threatAtBot(r: ThreatRead): string | null {
  if (r.atHand.length > 0) return `${r.atHand[0]} near${r.atHand.length > 1 ? ` (${r.atHand.length} in all)` : ""}`;
  if (r.sinceHit !== null && r.sinceHit <= HANDOVER_HIT_MS) return `a hit by ${r.hitBy ?? "a mob"} ${(r.sinceHit / 1000).toFixed(1)} s ago`;
  if (r.lowNear) return `the flight's health with ${r.lowNear} near`;
  return null;
}

/** gap1 (gapKnobs.keepShield): the bots whose shield a defend's fight left up for the reaction after it. */
const kept = new WeakSet<object>();

/** gap1: `bot`'s shield left up by a fight for the next defend (shield.ts fightMeleeWithShield's keepUp). */
export function keepShield(bot: object): void {
  kept.add(bot);
}

/** gap1: whether a shield left up waits for the next defend. */
export function shieldKeptFor(bot: object): boolean {
  return kept.has(bot);
}

/** gap1: the shield left up taken (by the next fight, or to be lowered): whether there was one. */
export function takeKeptShield(bot: object): boolean {
  return kept.delete(bot);
}

/** gap1 (pure): whether a hand-over at `now` goes at once (the last one at `last`, 0 for none). */
export function handOverAtOnce(now: number, last: number): boolean {
  return now - last >= HANDOVER_AGAIN_MS;
}
