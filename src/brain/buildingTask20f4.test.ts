// Round 20f4 (docs/phases/20f4.md), the owner's word of 2026-12-05 on 20f3's question 124: the body's "some wood" rule
// (src/body/legLogs.ts) holds in no building task. The brain tells the body at each task's start, as it tells the End run's
// mode: the router's building group when the task was routed (w10), else the goal's words (src/build/goals.ts isBuildingGoal),
// the same test the build tools and the packs read.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FakeLlmClient, callTool } from "./llm/fakeClient";
import { Brain } from "./loop";
import { fakeBody } from "./testing/fakeBody";

async function told(goal: string, groups?: readonly string[]): Promise<Array<[string, unknown]>> {
  const llm = new FakeLlmClient([callTool("finish", { success: true, summary: "Done.", criterion_observed: null })]);
  const body = fakeBody();
  const calls: Array<[string, unknown]> = [];
  body.setEndRun = (on) => calls.push(["endRun", on]);
  body.setBuildingTask = (on) => calls.push(["building", on]);
  const brain = new Brain({ llm, body, goal, checkIntervalMs: 20, ...(groups ? { groups } : {}) });
  await brain.run();
  return calls;
}

test("20f4 (124) a task's start tells the body whether it is a building task: the router's group, else the goal's words", async () => {
  assert.deepEqual(await told("Build a small house next to the portal."), [["endRun", false], ["building", true]], "the words: a house built");
  assert.deepEqual(await told("Obtain a wooden pickaxe."), [["endRun", false], ["building", false]]);
  assert.deepEqual(await told("Build and light a Nether portal."), [["endRun", false], ["building", false]], "a portal is no building (goals.ts)");
  assert.deepEqual(await told("Kill the ender dragon."), [["endRun", true], ["building", false]]);
  // Routed: the router's word decides, not the words.
  assert.deepEqual(await told("Put up the fish market's package.", ["building", "settlement"]), [["endRun", false], ["building", true]]);
  assert.deepEqual(await told("Build a small house next to the portal.", []), [["endRun", false], ["building", false]], "the router gave no building group");
});
