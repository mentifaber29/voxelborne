// cloud1: EVAL_MAX_SECONDS cuts a run's time to less than its scenario's (stages.ts cappedBudget).
import assert from "node:assert/strict";
import { test } from "node:test";
import { cappedBudget } from "./stages";

test("cloud1: EVAL_MAX_SECONDS ends a run sooner than its scenario, never later, and leaves the rest of the budget", () => {
  const budget = { maxSeconds: 36000, maxLlmCalls: 3000 };
  assert.equal(cappedBudget(budget, {}), budget);
  assert.equal(cappedBudget(budget, { EVAL_MAX_SECONDS: " " }), budget);
  assert.deepEqual(cappedBudget(budget, { EVAL_MAX_SECONDS: "18000" }), { maxSeconds: 18000, maxLlmCalls: 3000 });
  assert.equal(cappedBudget(budget, { EVAL_MAX_SECONDS: "72000" }), budget, "never more than the scenario allows");
  assert.deepEqual(budget, { maxSeconds: 36000, maxLlmCalls: 3000 }, "the scenario's own budget is not changed");
  for (const bad of ["5h", "0", "-1", "1.5"]) assert.throws(() => cappedBudget(budget, { EVAL_MAX_SECONDS: bad }), /EVAL_MAX_SECONDS must be/, bad);
});
