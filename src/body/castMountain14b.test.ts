// Round 14b (docs/phases/14b.md): the pure half of the walk to a lake seen before high above the bot (z13e-s5 at 132.6 min):
// the stages a way over the ground with no lava bridge is walked in (lavaBridge.ts landWayStages), and the knobs. The walk
// itself: castMountain14b.itest.ts on the run's place.
import assert from "node:assert/strict";
import { test } from "node:test";
import { tripKnobs, UP_TRIP } from "./castFind";
import { LAND_WAY_STAGE, landWayKnobs, landWayStages } from "./lavaBridge";

test("14b: the knobs are on; a lake 8 or more above is walked to over the ground first", () => {
  assert.equal(landWayKnobs.walk, true);
  assert.equal(tripKnobs.groundFirst, true);
  assert.equal(UP_TRIP, 8);
});

test("14b: a way of 101 moves (z13e-s5's) is walked to every 8th move, the last stage the goal's", () => {
  const stages = landWayStages(101);
  assert.equal(LAND_WAY_STAGE, 8);
  assert.deepEqual(stages, [7, 15, 23, 31, 39, 47, 55, 63, 71, 79, 87, 95]);
  // No stage in the last half stage: the goal from there.
  assert.ok(stages.every((i) => i < 101 - LAND_WAY_STAGE / 2));
  assert.deepEqual(landWayStages(0), []);
  assert.deepEqual(landWayStages(11), []);
  assert.deepEqual(landWayStages(12), [7]);
});
