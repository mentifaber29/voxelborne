// Round 14k2 (witherClimb.ts, docs/phases/14k2.md): no climb from a wither skeleton coming at the bot within 6 (the flight, then
// the climb at its end where it has gained 6); one whose coming is not read yet looked at once more first; the knobs off are the
// line (5f's climb from any beyond 4). Round 14k3 (docs/phases/14k3.md): the flight's legs end at the first leg's end where that
// climb comes and there is room over the bot for it (z13a-s1's bridge); under a roof the pillar with the ceiling dug first (14o's corridor).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ClosingWatch, RIM_COMING_MS } from "./rimCharge";
import { WITHER_AFTER_FLIGHT_FAR, WITHER_CLIMB_CLEAR, WITHER_ROOF_CLEAR, witherClimbAfterFlight, witherClimbAtLeg, witherClimbKnobs, witherClimbRead, witherClimbUnderRoof } from "./witherClimb";

const knobsWere = { ...witherClimbKnobs };

afterEach(() => {
  Object.assign(witherClimbKnobs, knobsWere);
});

test("the climb from a wither skeleton: not from one coming within 6, from one that stands, a second look first (14k2)", () => {
  assert.equal(WITHER_CLIMB_CLEAR, 6, "the line's climbs at a coming one: up 4 from 6.2 in 10 of 10, below 6 in 4 of 35");
  assert.equal(witherClimbKnobs.coming, true, "on: the owner's questions 84 and 85");
  // The drill's line and bows1's armed reps: begun with it walking in nearer than 6, seldom up in time (4 of 35).
  assert.equal(witherClimbRead(4.5, 3, true), "none");
  assert.equal(witherClimbRead(5.8, 2, true), "none");
  assert.equal(witherClimbRead(5.95, 5, true), "none");
  // Begun with it still standing (the old drill's 6, and 4.5): up 4.
  assert.equal(witherClimbRead(6, 2, false), "climb");
  assert.equal(witherClimbRead(4.5, 4, false), "climb");
  // Its first look: one look more (a quarter second) before the climb.
  assert.equal(witherClimbRead(4.5, 1, false), "look_again");
  assert.equal(witherClimbRead(5.5, 0, false), "look_again");
  // At 6 or beyond: the climb, coming or not (the line's climbs from 6.2 to 7.9 at one coming were up every time).
  assert.equal(witherClimbRead(6, 1, true), "climb");
  assert.equal(witherClimbRead(7.9, 5, true), "climb");
  witherClimbKnobs.coming = false;
  assert.equal(witherClimbRead(4.5, 3, true), "climb", "the knob off: the line");
  assert.equal(witherClimbRead(4.5, 1, false), "climb", "the knob off: no second look");
});

test("the closing watch's looks: those within its window (14k2)", () => {
  const watch = new ClosingWatch();
  assert.equal(watch.looks(7, 1000), 0);
  watch.note([{ id: 7, distance: 6 }], 1000);
  assert.equal(watch.looks(7, 1000), 1);
  assert.equal(watch.coming(7, 1000), false);
  // A quarter second later, 0.9 nearer (walking in at about 3.6 a second): coming.
  watch.note([{ id: 7, distance: 5.1 }], 1250);
  assert.equal(watch.looks(7, 1250), 2);
  assert.equal(watch.coming(7, 1250), true);
  // One that stands: two looks, not coming.
  watch.note([{ id: 7, distance: 4.2 }, { id: 9, distance: 6 }], 1500);
  watch.note([{ id: 7, distance: 3.3 }, { id: 9, distance: 6 }], 1750);
  assert.equal(watch.looks(9, 1750), 2);
  assert.equal(watch.coming(9, 1750), false);
  // Past the window the old looks do not count.
  assert.equal(watch.looks(9, 1750 + RIM_COMING_MS + 1), 0);
});

test("after the flight from one not climbed from: the climb where the flight put it 6 off or more (14k2)", () => {
  assert.equal(witherClimbKnobs.afterFlight, true, "on: the flight's end at a run's healing (W14K2_SAT=little)");
  // The flight's ends measured: 6.9 to 7.4 off, coming again.
  assert.equal(witherClimbAfterFlight(7.2, true), true);
  assert.equal(witherClimbAfterFlight(6, true), true);
  // Nearer than the climb's clearance: the rest as before (the next look's answers).
  assert.equal(witherClimbAfterFlight(5.4, true), false);
  // Gone, out of mind, or no longer on the bot: the rest.
  assert.equal(witherClimbAfterFlight(null, true), false);
  assert.equal(witherClimbAfterFlight(WITHER_AFTER_FLIGHT_FAR + 0.5, true), false);
  // No blocks, a shooter seeing the bot, another at hand: the rest.
  assert.equal(witherClimbAfterFlight(7.2, false), false);
  witherClimbKnobs.afterFlight = false;
  assert.equal(witherClimbAfterFlight(7.2, true), false, "the knob off: the flight's rest (the first arm)");
  witherClimbKnobs.afterFlight = true;
  witherClimbKnobs.coming = false;
  assert.equal(witherClimbAfterFlight(7.2, true), false, "the line: no such flight at all");
});

test("at a leg's end of the flight from one not climbed from: the flight ends there for the climb, not under a roof (14k3)", () => {
  assert.equal(witherClimbKnobs.atLeg, true, "on: z13a-s1's bridge, the first leg's end 6.5 to 7.5 off it, then the legs back past it");
  // The first leg's end on the bridge (the crossing): 6.5 to 7.5 off, room above (the Nether's air over the deck).
  assert.equal(witherClimbAtLeg(7.2, true, true), true);
  assert.equal(witherClimbAtLeg(8.7, true, true), true);
  assert.equal(witherClimbAtLeg(WITHER_CLIMB_CLEAR, true, true), true);
  // Under the corridor's roof (14o's basalt three over the floor): no stop, the flight goes on as before.
  assert.equal(witherClimbAtLeg(8.7, true, false), false);
  // Nearer than 6, beyond 16, out of mind, or not clear (no blocks, a shooter, another at hand): the flight goes on.
  assert.equal(witherClimbAtLeg(5.4, true, true), false);
  assert.equal(witherClimbAtLeg(WITHER_AFTER_FLIGHT_FAR + 0.5, true, true), false);
  assert.equal(witherClimbAtLeg(null, true, true), false);
  assert.equal(witherClimbAtLeg(8.7, false, true), false);
  witherClimbKnobs.atLeg = false;
  assert.equal(witherClimbAtLeg(8.7, true, true), false, "the knob off: 14k2's flight, the climb only at its end");
  witherClimbKnobs.atLeg = true;
  witherClimbKnobs.afterFlight = false;
  assert.equal(witherClimbAtLeg(8.7, true, true), false, "no climb after the flight: no stop for one");
  witherClimbKnobs.afterFlight = true;
  witherClimbKnobs.coming = false;
  assert.equal(witherClimbAtLeg(8.7, true, true), false, "the line: no such flight at all");
});

test("under a roof at the flight's end: the pillar with the ceiling dug first where it gained WITHER_ROOF_CLEAR (14k3)", () => {
  assert.equal(witherClimbKnobs.roof, true, "on: 14o's corridor, the climb's 'no room above' and the fight at hand after it");
  // The corridor's flights ended 14 to 15 off.
  assert.equal(witherClimbUnderRoof(14.2, true), true);
  assert.equal(witherClimbUnderRoof(WITHER_ROOF_CLEAR, true), true);
  // Nearer: the dig and the climb are not up before it comes; the rest as before.
  assert.equal(witherClimbUnderRoof(WITHER_ROOF_CLEAR - 0.1, true), false);
  assert.equal(witherClimbUnderRoof(8, true), false);
  // The climb's own conditions: no further than 16, known, clear.
  assert.equal(witherClimbUnderRoof(WITHER_AFTER_FLIGHT_FAR + 0.5, true), false);
  assert.equal(witherClimbUnderRoof(null, true), false);
  assert.equal(witherClimbUnderRoof(14.2, false), false);
  witherClimbKnobs.roof = false;
  assert.equal(witherClimbUnderRoof(14.2, true), false, "the knob off: 'no room above', the rest");
  witherClimbKnobs.roof = true;
  witherClimbKnobs.afterFlight = false;
  assert.equal(witherClimbUnderRoof(14.2, true), false, "no climb after the flight: no pillar for it either");
});
