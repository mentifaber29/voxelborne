// Round toss1 (docs/phases/toss1.md), cm4ib-01 (snap-7c3e72d6, 2026-12-15, 84 minutes into the run, in the Nether, "slain by
// Hoglin" at (138, 73, -245)): two hoglins at hand on a shelf of soul soil over a fortress's roof. The defend handed over (gap1,
// handOver.ts) to the group's flight; its four legs each failed in 0.1 s ("unreachable", 0 or 1 block run), the loop's own stop
// (back where the leg began with four refuges ruled out) ended it, and its words were the plain end's: "ran 0 blocks ... 2 still
// within 14". Nothing of the owner's chain came after it (since 22e and 22e2: flee first; where the flight goes no further, the
// walls where the bot stands and the hold in them; where they do not close, the fight with the shield up; at low health 21b's
// pillar or roofed walls): the tick began the flight again at once, 22 times in 6 s, each with a fresh list of refuges ruled out
// and the shield down (the flight lowers it), three blows (13.2 to 6.2), until the bot came off the shelf at health 6.2 and the walls
// there came too late. Only the first leg's "no refuge 8 across" (a pocket, the terrain shut) was a no-way end; legs that all fail
// after the first was a plain flight's end, "as far as it goes".
//
// The owner's word (2026-12-15): the existing chain must work and must not be bypassed through this gap. So (`tossKnobs.nowhere`):
// a group's flight whose every leg failed (no way there, stood still, struck at hand), that ended about where it began with the
// group still within the flight's 14, got nowhere: it has no way out, and it ends in the flight's own no-way end (reflexes.ts
// noWayEnd, as 22e's away rule's: the shielded fight first where a mob holds a cell of the walls or stands at them, the walls, the
// hold in them, the fight with the shield up where they do not close), its words beginning "no way out" so that the tick's quiet
// after a no-way end (10 s with no new group's flight) holds as it does after the terrain's (and the defend's cut for the group
// waits too, 5x). Nothing else of the flight changes: when it begins, the weights, the refuges, the legs.
//
// The owner asked too whether a short moment in the air from a blow broke such a leg off. It did not (docs/phases/toss1.md): legs
// begun in the air, up to 4 blocks over the shelf, planned and walked on the server, and cm4ib-01's legs failed as often begun on
// the ground (its onto_its_block records come only from a bot on the ground). Its legs failed because the walk found no way to
// refuges the flight's own search (reachableCells) had reached; what kept the walk off them there is not in the trace (no plan,
// the world not kept). Whatever it is, such a flight now ends in the chain. Each failed leg is a `flight_leg` record in the
// trace from now on (reflexes.ts): where to, where from, in the air or not, the walk's own error.

/**
 * toss1's switch (the server test's arms; TOSS1=off for any other drill's line, as rloop1's RLOOP1; on unless set): `nowhere`, a
 * flight that got nowhere ends in the no-way end.
 */
export const tossKnobs = {
  nowhere: process.env.TOSS1 !== "off"
};

/** toss1: a leg's outcome (fleeGroup's legLog words) that got the flight nowhere: no way there, stood still, a blow at hand. */
export const NOWHERE_OUTCOMES: ReadonlySet<string> = new Set(["unreachable", "stood still", "struck at hand"]);

/** toss1: at most this far from where the flight began (the flight's own "ran N blocks", rounded): about where it began. */
export const NOWHERE_MOVED = 2;

/** What the flight came to at its legs' end (fleeGroup's own counts). */
export interface FlightEndRead {
  /** Legs walked (or tried). */
  legs: number;
  /** Of them, the legs whose outcome was one of NOWHERE_OUTCOMES. */
  failed: number;
  /** Blocks from where the flight began (rounded, as its words say it). */
  moved: number;
  /** Of the group, how many are still within the flight's safe distance. */
  near: number;
  /** The flight ended another way already (dug in, a pillar, a dead end's walls, the no-way end): nothing to add. */
  ended: boolean;
}

/** toss1 (pure): the flight got nowhere: every leg failed, about where it began, the group still near, no other end. */
export function flightGotNowhere(r: FlightEndRead): boolean {
  return r.legs > 0 && r.failed === r.legs && r.moved <= NOWHERE_MOVED && r.near > 0 && !r.ended;
}

/** toss1 (pure): the no-way end's words for it ("no way out" first: the tick's quiet after a no-way end reads them). */
export const NOWHERE_WORDS = "no way out, the flight got nowhere";

/** toss1 (pure): what the flight came to, in the no-way end's brackets. */
export function nowhereWhy(legs: number, moved: number, legLog: ReadonlyArray<string>): string {
  return `${legs} leg${legs === 1 ? "" : "s"}, each without a way there: ${legLog.join(", ")}; ${moved} block${moved === 1 ? "" : "s"} from where it began`;
}
