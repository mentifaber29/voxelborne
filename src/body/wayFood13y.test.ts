// 13y (z13d-s4): the End's food on the walk to the stronghold (wayFood.ts): the pure rule and the prey a leg takes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PREY_STOP, preyOrder, type PreySeen } from "./gatherFood";
import { END_MEALS, WAY_SIGHT, wayFoodHold, type WayFoodState } from "./wayFood";

/** z13d-s4 at 228.3 min: a run for the dragon, the overworld, 5 meals, night, full iron and a shield, nothing within the rule's reach. */
const run: WayFoodState = { endRun: true, dimension: "overworld", meals: 5, raw: 0, day: false, fullGear: true, underground: false, room: true, unsafe: null };

test("13y, z13d-s4: on the walk to the stronghold with 5 meals, by night in full gear and nothing near, the leg takes the prey in sight", () => {
  assert.equal(wayFoodHold(run), null);
  // At 224.2 (6 meals, the same kit) and by day the same.
  assert.equal(wayFoodHold({ ...run, meals: 6 }), null);
  assert.equal(wayFoodHold({ ...run, day: true }), null);
  // The raw the body cooks counts toward the End's 24, as the meals by points (8z) do.
  assert.equal(wayFoodHold({ ...run, meals: 20.4, raw: 3 }), null);
  assert.equal(END_MEALS, 24);
});

test("13y: the End's 24 carried (the raw counted), no hunt; under them, a hunt", () => {
  assert.match(wayFoodHold({ ...run, meals: 24 }) ?? "", /the End's 24 meals carried/);
  assert.match(wayFoodHold({ ...run, meals: 20, raw: 4 }) ?? "", /the End's 24/);
  assert.equal(wayFoodHold({ ...run, meals: 23.8 }), null);
});

test("13y: only in a run for the dragon, only in the overworld; the knob off is the line", () => {
  assert.equal(wayFoodHold({ ...run, endRun: false }), "not a run for the dragon");
  assert.equal(wayFoodHold({ ...run, dimension: "the_nether" }), "not in the overworld");
  assert.equal(wayFoodHold({ ...run, dimension: "minecraft:overworld" }), null);
  assert.equal(wayFoodHold(run, { hunt: false }), "off");
});

test("13y: gatherFood's own rules hold: no hunt at night out of full gear, none below ground, none without room for the meat, none while its safety rule holds", () => {
  assert.equal(wayFoodHold({ ...run, fullGear: false }), "night, not in full gear");
  assert.equal(wayFoodHold({ ...run, fullGear: false, day: true }), null);
  assert.equal(wayFoodHold({ ...run, room: false }), "no room for the meat");
  // Below ground (go_below's covered shaft at night too) gatherFood climbs first; a leg takes nothing from there.
  assert.equal(wayFoodHold({ ...run, underground: true }), "below ground");
  assert.equal(wayFoodHold({ ...run, unsafe: "creeper 9 blocks away" }), "creeper 9 blocks away");
  assert.equal(wayFoodHold({ ...run, unsafe: "health 13/20" }), "health 13/20");
});

test("13y: the prey a leg takes is gatherFood's choice within the distance a gatherFood leg stops for (28), not its hunt's 48", () => {
  assert.equal(WAY_SIGHT, PREY_STOP);
  // z13d-s4 at 228.3: pigs 10 and 11.5 off, cows 10.8 and 14.6, a cow 30 off, a calf 6 off.
  const seen: PreySeen[] = [
    { id: 34939, name: "pig", distance: 10, dy: 0, baby: false },
    { id: 34912, name: "cow", distance: 10.8, dy: 0, baby: false },
    { id: 34936, name: "pig", distance: 11.5, dy: 1, baby: false },
    { id: 34914, name: "cow", distance: 14.6, dy: 0, baby: false },
    { id: 1, name: "cow", distance: 30, dy: 0, baby: false },
    { id: 2, name: "cow", distance: 6, dy: 0, baby: true }
  ];
  const order = preyOrder(seen, WAY_SIGHT);
  assert.deepEqual(order.map((p) => p.id), [34939, 34912, 34936, 34914]);
});
