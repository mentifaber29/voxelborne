// w12: the process's measured load (processLoad.ts): when a process is judged full.
import assert from "node:assert/strict";
import { test } from "node:test";
import { processBusy, processFull, processLoadKnobs } from "./processLoad";

test("a process is full at 80 % of its thread, and never before it was measured or with the knob off", () => {
  assert.equal(processFull(null), false, "not measured yet: the first agents join");
  assert.equal(processFull(0.5), false);
  assert.equal(processFull(0.79), false);
  assert.equal(processFull(0.8), true);
  assert.equal(processFull(1), true);
  processLoadKnobs.on = false;
  try {
    assert.equal(processFull(1), false);
  } finally {
    processLoadKnobs.on = true;
  }
  assert.equal(processBusy(), null, "nothing sampled in a test");
});
