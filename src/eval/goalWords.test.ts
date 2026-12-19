// rt8: EVAL_GOAL gives a check run its scenario's task in other words (stages.ts goalInOtherWords).
import assert from "node:assert/strict";
import { test } from "node:test";
import { goalInOtherWords } from "./stages";

test("rt8: EVAL_GOAL is a check run's goal, nothing without it, and refused for a run of the statistics", () => {
  assert.equal(goalInOtherWords({}, false), null);
  assert.equal(goalInOtherWords({ EVAL_GOAL: "  " }, false), null);
  assert.equal(goalInOtherWords({ EVAL_GOAL: " Defeat the ender dragon. " }, true), "Defeat the ender dragon.");
  assert.throws(() => goalInOtherWords({ EVAL_GOAL: "complete minecraft" }, false), /EVAL_GOAL is for a check run only \(--check\)/);
});
