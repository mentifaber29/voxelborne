// Round 22e12 (docs/phases/22e12.md; 22e11's open points 1 and 2, taken with 22e11's recommendations): bunker's two narrow
// decisions in walls.ts, pure. Part 1: clickWithoutWait, no wait for a shot before a walls' click at critical health among several
// drawers near (22e11's c9 rep 5, 22e10's review `group` rep 4). Part 2: withinKnockOff, 8v5's centred gate with the floats' slack
// (a body pressed against the cave's east rock stood 0.2000000000007276 off its cell's middle in 22e11's skelcell drill).
import assert from "node:assert/strict";
import { test } from "node:test";
import { KNOCK_OFF, KNOCK_SLACK, NO_WAIT_DRAWERS, NO_WAIT_WITHIN, clickWithoutWait, knockSlackKnobs, knockStepOf, shotWaitKnobs, withinKnockOff } from "./walls";

const off = (v: string | undefined): boolean => (v ?? "on").trim().toLowerCase() === "off";

test("22e12: both knobs on by default (SHOTWAIT22E12=off and KNOCKSLACK22E12=off are the line); the thresholds", () => {
  assert.equal(shotWaitKnobs.drawers, !off(process.env.SHOTWAIT22E12));
  assert.equal(knockSlackKnobs.on, !off(process.env.KNOCKSLACK22E12));
  assert.equal(NO_WAIT_DRAWERS, 2);
  assert.equal(NO_WAIT_WITHIN, 8);
  assert.equal(KNOCK_SLACK, 1e-6);
  assert.equal(KNOCK_OFF, 0.2);
});

test("22e12 part 1: at critical health (8v's wallsAt 6) with two drawers within 8 no wait; the knob off waits as before", () => {
  // 22e11's c9: health 4.1, skeletons at 1.9 and 3.6.
  assert.equal(clickWithoutWait({ health: 4.1, criticalAt: 6, drawers: [1.9, 3.6] }, true), true);
  assert.equal(clickWithoutWait({ health: 6, criticalAt: 6, drawers: [2, 8] }, true), true);
  assert.equal(clickWithoutWait({ health: 2, criticalAt: 6, drawers: [1, 2, 3] }, true), true);
  assert.equal(clickWithoutWait({ health: 4.1, criticalAt: 6, drawers: [1.9, 3.6] }, false), false);
});

test("22e12 part 1: one drawer, the second beyond 8, or health over the critical line: the wait for the shot as before", () => {
  assert.equal(clickWithoutWait({ health: 4.1, criticalAt: 6, drawers: [1.9] }, true), false);
  assert.equal(clickWithoutWait({ health: 4.1, criticalAt: 6, drawers: [1.9, 8.5] }, true), false);
  assert.equal(clickWithoutWait({ health: 4.1, criticalAt: 6, drawers: [] }, true), false);
  assert.equal(clickWithoutWait({ health: 6.1, criticalAt: 6, drawers: [1.9, 3.6] }, true), false);
  assert.equal(clickWithoutWait({ health: 14, criticalAt: 6, drawers: [1, 2, 3] }, true), false);
});

test("22e12 part 2: a body pressed against a block beside its cell is within KNOCK_OFF with the slack, not without it", () => {
  // The cave's east rock at x -8589: the body's middle at -8589.3, its cell -8590 (middle -8589.5).
  const pressed = Math.abs(-8589.3 - (-8590 + 0.5));
  assert.ok(pressed > KNOCK_OFF, `the floats put ${pressed} over 0.2`);
  assert.equal(withinKnockOff(pressed, true), true);
  assert.equal(withinKnockOff(pressed, false), false);
  assert.equal(withinKnockOff(0.2, false), true);
  assert.equal(withinKnockOff(0.2 + 2e-6, true), false);
  assert.equal(withinKnockOff(0.35, true), false);
});

test("22e12 part 2: knockStepOf takes the pressed body as centred (no step), and a real knock over the edge as before", () => {
  const feet = { x: -8590, y: 31, z: -19200 };
  const pressed = { x: -8589.3, y: 31, z: -19199.5 };
  if (knockSlackKnobs.on) assert.equal(knockStepOf(feet, pressed, "back"), null);
  // Pressed against a wall on the west too (x -8589.7), and the north (z -19199.7).
  if (knockSlackKnobs.on) assert.equal(knockStepOf(feet, { x: -8589.7, y: 31, z: -19199.7 }, "anew"), null);
  // 0.35 off to the east, still in its own cell: the step to its middle, as 8v5.
  assert.deepEqual(knockStepOf(feet, { x: -8589.15, y: 31, z: -19199.5 }, "back"), { feet, anew: false, from: feet });
});
