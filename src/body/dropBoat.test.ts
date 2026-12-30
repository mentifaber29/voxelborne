// Round down1 (docs/phases/down1.md): the boat crafted for goTo's way down, the judge (pure).
import assert from "node:assert/strict";
import { test } from "node:test";
import { BOAT_MIN_DROP } from "./boatDrop";
import { boatPlan } from "./boatCraft";
import { judgeDropBoat, type DropBoatWatch } from "./dropBoat";

/** mode6's ledge at city E: the goal 35 below, 8 oak logs and a table carried, no boat, an edge beside the bot. */
const LEDGE: DropBoatWatch = { on: true, dimension: "overworld", boatCarried: false, below: 35, mayRide: true, now: 1000, quietUntil: 0, refused: false, edges: () => 3 };

test("down1: at mode6's ledge over city E a boat is crafted, and the kit's wood makes one", () => {
  assert.equal(judgeDropBoat(LEDGE), true);
  const plan = boatPlan({ oak_log: 8, crafting_table: 1 });
  assert.deepEqual(plan && { boat: plan.boat, split: plan.split, table: plan.table }, { boat: "oak_boat", split: 8, table: "carried" }, "two logs split, the table carried");
});

test("down1: no boat crafted where goTo would not ride one, or one is carried, or the knob is off", () => {
  assert.equal(judgeDropBoat({ ...LEDGE, on: false }), false, "DOWN1=off: the line");
  assert.equal(judgeDropBoat({ ...LEDGE, boatCarried: true }), false, "a boat carried: goTo's boat as before");
  assert.equal(judgeDropBoat({ ...LEDGE, mayRide: false }), false, "a fight, a reflex steering, a hostile at hand, boat: false");
  assert.equal(judgeDropBoat({ ...LEDGE, dimension: "the_nether" }), false, "the Nether's kit carries its boats");
  assert.equal(judgeDropBoat({ ...LEDGE, dimension: "the_end" }), false);
  assert.equal(judgeDropBoat({ ...LEDGE, below: BOAT_MIN_DROP - 1 }), false, "a goal under 4 below: the walk's own drop");
  assert.equal(judgeDropBoat({ ...LEDGE, below: BOAT_MIN_DROP }), true);
});

test("down1: no boat crafted with no edge to ride off, after a refusal here, or in the quiet after a try", () => {
  let read = 0;
  assert.equal(judgeDropBoat({ ...LEDGE, edges: () => (read++, 0) }), false, "nothing to ride off near");
  assert.equal(read, 1);
  const counted = (s: Partial<DropBoatWatch>): number => {
    let n = 0;
    judgeDropBoat({ ...LEDGE, ...s, edges: () => (n++, 3) });
    return n;
  };
  assert.equal(judgeDropBoat({ ...LEDGE, refused: true }), false, "boatDown refused here a moment ago");
  assert.equal(judgeDropBoat({ ...LEDGE, quietUntil: 2000 }), false, "a try that made none, within the minute");
  assert.equal(judgeDropBoat({ ...LEDGE, quietUntil: 1000 }), true);
  assert.deepEqual([counted({ boatCarried: true }), counted({ dimension: "the_nether" }), counted({ below: 2 }), counted({ refused: true })], [0, 0, 0, 0], "the edges are read last");
});

test("down1: too little wood is no boat (5 planks of one overworld kind and a table)", () => {
  assert.equal(boatPlan({ oak_log: 1, crafting_table: 1 }), null, "4 planks");
  assert.equal(boatPlan({ crimson_stem: 8, crafting_table: 1 }), null, "no crimson boat");
  assert.notEqual(boatPlan({ oak_log: 3 }), null, "the table made of what is left");
});
