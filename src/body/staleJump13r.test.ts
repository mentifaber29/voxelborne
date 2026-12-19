// 13r: the jump a tower step leaves held when the plugin's plan is gone (nav.ts staleJump, releaseStaleJump).
import assert from "node:assert/strict";
import { test } from "node:test";
import { staleJump, staleJumpKnobs } from "./nav";

test("staleJump: after a reset that keeps the keys, a plan with no move and the jump down: let go; not in water, not with a plan", () => {
  assert.equal(staleJumpKnobs.release, true);
  // 13k's drill at the pier's end: its own placement reset the path ("block_updated", the keys kept), the plan after it
  // had no move, the tower step's jump still down.
  assert.equal(staleJump(true, 0, true, false), true);
  // A plan with moves steers its own keys.
  assert.equal(staleJump(true, 3, true, false), false);
  // A reset that clears the keys itself (goal_updated, stuck, place_error): nothing left to let go.
  assert.equal(staleJump(false, 0, true, false), false);
  // No jump down: nothing to do.
  assert.equal(staleJump(true, 0, false, false), false);
  // In water the jump is a swim's.
  assert.equal(staleJump(true, 0, true, true), false);
});
