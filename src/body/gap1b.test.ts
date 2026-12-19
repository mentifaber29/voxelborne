// gap1b (clutchDrop.ts flightDropCatch; tobycm1 run 02, the owner's word of 2026-12-13): a flight's drop of 4 the lava guard would
// hold for 17e is the clutch's where the clutch catches it with a block; anything else is held as before.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CLUTCH_MIN_HEALTH, FLIGHT_OFF_COLUMN, flightDropCatch } from "./clutchDrop";

const run02 = { on: true, fall: 4, block: "terracotta", cell: "free" as const, floor: true, lava: false, health: 9, offColumn: 0.27 };

test("gap1b: run 02's drop (a fall of 4 at the column, terracotta carried, a floor of grass under it) is the clutch's", () => {
  assert.equal(flightDropCatch(run02), null);
  assert.equal(flightDropCatch({ ...run02, fall: 3.5 }), null, "a fall from a slab's rim: 2.5 with the block");
});

test("gap1b: held as before (17e) where the clutch cannot catch it", () => {
  assert.equal(flightDropCatch({ ...run02, on: false }), "off", "the line");
  assert.match(flightDropCatch({ ...run02, fall: 4.3 }) ?? "", /more than a block takes/, "a jump's height on top: 3.3 with the block, 1 damage");
  assert.match(flightDropCatch({ ...run02, fall: 6 }) ?? "", /more than a block takes/);
  assert.equal(flightDropCatch({ ...run02, block: null }), "no block to place");
  assert.equal(flightDropCatch({ ...run02, cell: "mob" }), "a mob in the landing's cell", "the server refuses a block into a mob");
  assert.equal(flightDropCatch({ ...run02, cell: "liquid" }), "a liquid in the landing's cell");
  assert.equal(flightDropCatch({ ...run02, cell: "taken" }), "the landing's cell takes no block");
  assert.equal(flightDropCatch({ ...run02, floor: false }), "no floor to set the block on", "a slab, a fence, a carpet");
  assert.equal(flightDropCatch({ ...run02, lava: true }), "lava at the landing");
  assert.match(flightDropCatch({ ...run02, health: CLUTCH_MIN_HEALTH }) ?? "", /a missed block's fall/);
  assert.equal(flightDropCatch({ ...run02, offColumn: FLIGHT_OFF_COLUMN + 0.1 }), "not at the drop's column yet");
});
