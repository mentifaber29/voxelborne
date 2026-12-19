// Round 14k2 (docs/phases/14k2.md), the owner's questions 84 and 85 of 2026-12-05 (bows1's questions 1 and 2): the climb away from
// a wither skeleton (5f's climb_away, 5l's pillar, 14k's four up) against the armed one, begun nearer than about 6.
//
// bows1 (docs/phases/bows1.md section 4) gave survival.itest.ts's wither skeletons their spawn's stone sword: the two climb tests
// died in 7 of 20 armed against 0 of 20 bare-handed; the climb reached its top only begun with the wither skeleton about 6 off.
// Read here rep by rep (witherClimb14k2.itest.ts, a line every 100 ms): the climbs that failed all began with the wither skeleton
// walking in (about 3.6 blocks a second; in the old drill the reflexes knew it only by its steps once it came, its hit dropped by
// the server's half second). It was at the pillar 0.8 to 1.2 s later, the bot in its second or third jump, feet 1.8 to 2.3 over
// the floor and so in its reach (its box 2.4 high); the blow's push in the air carried the bot off the one-wide pillar, and the
// climb went on from the floor under the next blows (climb_away's CLIMB_MS, 3.5 s), then the flight with it on the bot. The
// line's drill, the climb begun at one coming: from 6.2 to 7.9 off up 4 in 10 of 10; from 4.1 to 5.7 up in 4 of 35 (5.3 to
// 5.7) and dead in 19. Begun with it standing (it comes a second or two later), from 6 and from 4.5: up 4 in 16 of 16 an arm.
// 14k's own rule for its dead end's pillar says the same (pillarUp.ts DEAD_END_PILLAR_CLEAR: the pillar only where it is up
// before they come; 10p's gate: begun with one 2 off, a blow 2 up put the bot off it).
//
// So with `coming` on: no climb from a wither skeleton nearer than WITHER_CLIMB_CLEAR that is coming at the bot (reflexes.ts's
// ClosingWatch of 11d: 0.5 nearer within 1.2 s); the line's answers to one there instead, none of them new: 12x's lone stand by
// the shield rule in its kit (witherPair.ts loneWitherStands: "a climb that works still comes first"), else the low-health
// flight (5f's "from a wither skeleton the flight"). The owner's order for wither skeletons (14u, 2026-11-30): the shield where it
// measures best, else 4 up where it can be done, else the flight. One whose coming is not read yet (seen for the first time this
// look, so one look only) is looked at once more (one tick, 250 ms) before the climb: a climb begun at it while it walks in is
// the death above, and one that stands is still there a quarter second later.
//
// `afterFlight`: the flight alone, measured with a run's healing (W14K2_SAT=little: a point every 4 s, not the arena's 2 a
// second), ended with the wither skeleton 6.9 to 7.4 off and coming again; the rest after it ("a hostile came close again" at
// 5) gave way to the fight at hand at health 4 to 5, and its blows and the wither left 1 to 1.5 (4 of 4 alive, all at the
// edge). So with it on, the low-health flight from one not climbed from (for its coming; or on the bot within the climb's
// CLIMB_ONLY_BEYOND 4, where the old drill's walking one is after the second look's quarter second) ends with the climb where
// the flight has put it WITHER_CLIMB_CLEAR off or more (nothing else of the flight changed: its legs, the cave lock, its dig-in):
// the line's climbs begun there at one coming were up 4 every time. The owner's order again: the flight first, then 4 up where it
// can be done (7h's flight, then the pillar, in a closed place: the same order).

// Round 14k3 (docs/phases/14k3.md), the owner's question 166 of 2026-12-05 (14k2's question 4: the measure on a fortress place):
// on z13a-s1's bridge (13u's place, witherClimb14k3.itest.ts) the low-health flight from one coming at the bot never ended: its
// first leg ended at the crossing with the wither skeleton 6.5 to 7.5 off, the next went on into the crossing's short stub (8.5
// to 9 off at its end, coming), the one after back past it, its blows on the way (the bot at 7 before them: dead in every rep,
// the line's and `afterFlight`'s alike; z13a-s1's own death, the flight round the crossing). The flight ends where none is
// within 14 (reflexes.ts SAFE_DISTANCE), and on a bridge it follows the bot the whole way: `afterFlight`'s climb at the
// flight's end never came. `atLeg`: the flight's legs (fleeToRefuge's to a refuge, the flight
// by direction's) end at the first leg's end where that climb comes (witherClimbAfterFlight: 6 to 16 off, the climb clear) and
// the cells over the bot are free for it (climbAway's own check; under a roof the flight goes on as before); the climb then as
// `afterFlight`'s. The owner's rule: the flight first, then 4 up once it has gained 6.
//
// `roof` (14k3): in 14o's corridor (z14e-s5's, three high under basalt) the flight ran 40 blocks and ended 14 to 15 off, and
// `afterFlight`'s climb was "no room above to climb" (climbAway climbs only into free cells, it digs nothing); the rest after it
// ended at "a hostile came close again" and the fight at hand at health 7 (the line dead, 14k2's fix down to 1). 7h's pillar
// out of reach (pillarUp.ts pillarOutOfReach, the flight then the pillar in a closed place) digs the ceiling over the head
// first, then goes up by the ring rule and 14k's 4 against a wither skeleton, and holds on top; so where the climb has no room
// above and the flight has put the wither skeleton WITHER_ROOF_CLEAR off or more, that pillar instead.

/** 14k2's switches (the server test's arm: both off is the line, 5f's climb from any wither skeleton beyond 4); 14k3's `atLeg` and `roof`. */
export const witherClimbKnobs = { coming: true, afterFlight: true, atLeg: true, roof: true };

/**
 * 14k2: a wither skeleton coming at the bot nearer than this is not climbed away from (14k's rule, pillarUp.ts
 * DEAD_END_PILLAR_CLEAR: the pillar only where it is up before they come). Measured on the line (witherClimb14k2.itest.ts, the
 * walk cases): begun at one coming from 6.2 to 7.9 off up 4 in 10 of 10; from 5.0 to 5.7 in 4 of 9 (4 dead), from 4.1 to 4.8 in
 * none of 26 (15 dead).
 */
export const WITHER_CLIMB_CLEAR = 6;

/** 14k2: what the climb from a wither skeleton does at this look: climb, look once more first, or none (the line's other answers). */
export type WitherClimbRead = "climb" | "look_again" | "none";

/**
 * 14k2 (pure): the climb from a wither skeleton `distance` off, the line's conditions for it met (reflexes.ts: beyond
 * CLIMB_ONLY_BEYOND, blocks carried, no shooter seeing the bot). `looks`: the looks at it within the closing watch's window
 * (ClosingWatch.looks); `coming`: it got nearer by the watch's gain in that window (ClosingWatch.coming).
 */
export function witherClimbRead(distance: number, looks: number, coming: boolean): WitherClimbRead {
  if (!witherClimbKnobs.coming || distance >= WITHER_CLIMB_CLEAR) return "climb";
  if (looks < 2) return "look_again";
  return coming ? "none" : "climb";
}

/** 14k2: beyond this the wither skeleton fled from is no longer on the bot at the flight's end (reflexes.ts FLEE_DISTANCE). */
export const WITHER_AFTER_FLIGHT_FAR = 16;

/**
 * 14k2 (pure, `afterFlight`): at the end of the low-health flight from a wither skeleton that was not climbed from (witherClimbRead
 * "none" for its coming, or within reflexes.ts CLIMB_ONLY_BEYOND), the climb now? `distance`: the wither skeleton's then (null: not known any more); `clear`: climb
 * blocks carried, no shooter seeing the bot, no other hostile within the climb's CLIMB_ONLY_BEYOND (reflexes.ts).
 */
export function witherClimbAfterFlight(distance: number | null, clear: boolean): boolean {
  if (!witherClimbKnobs.coming || !witherClimbKnobs.afterFlight || !clear || distance === null) return false;
  return distance >= WITHER_CLIMB_CLEAR && distance <= WITHER_AFTER_FLIGHT_FAR;
}

/**
 * 14k3 (pure, `atLeg`): at the end of a leg of that low-health flight, the flight ends here for `afterFlight`'s climb?
 * witherClimbAfterFlight's own read (`distance`, `clear`) and `room`: the cells over the bot free for the climb (reflexes.ts
 * climbRoomAbove, climbAway's check: under a roof no stop, the flight goes on).
 */
export function witherClimbAtLeg(distance: number | null, clear: boolean, room: boolean): boolean {
  if (!witherClimbKnobs.atLeg || !room) return false;
  return witherClimbAfterFlight(distance, clear);
}

/**
 * 14k3 (`roof`): the wither skeleton at least this far off at the flight's end for the pillar under a roof (the ceiling dug
 * first). The flight ends where none is within 14, and the read comes a moment later with it closing (the corridor's 14.2 to
 * 15.3: 14 would miss some). Measured in 14o's corridor (witherClimb14k3.itest.ts, three of basalt over the head, the iron
 * pickaxe): the plan with it 14.5 to 15.3 off, the ceiling dug in 1.2 s, 3 up (out of its reach under the roof: it cannot
 * jump past the ceiling) at 2.6 s and 4 up at 3.0 s, it 2.7 to 2.9 off then; 7 of 7 up, no blow. From 12 at its 4.1 blocks a
 * second it is about 2 off at the 3 up, still out of its reach; nearer, the dig is not done before it comes.
 */
export const WITHER_ROOF_CLEAR = 12;

/**
 * 14k3 (pure, `roof`): at the end of that flight, `afterFlight`'s climb had no room above (a roof): 7h's pillar with the ceiling
 * dug first instead? witherClimbAfterFlight's own read (`distance`, `clear`) and the wither skeleton WITHER_ROOF_CLEAR off or more.
 */
export function witherClimbUnderRoof(distance: number | null, clear: boolean): boolean {
  if (!witherClimbKnobs.roof || distance === null || distance < WITHER_ROOF_CLEAR) return false;
  return witherClimbAfterFlight(distance, clear);
}
