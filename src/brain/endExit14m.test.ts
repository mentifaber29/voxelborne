// Round 14m (docs/phases/14m.md): the brain's two parts of the way home through the End's exit portal (src/body/endExit.ts):
// at a task's start the body hears what the ask names to do in the End beyond the dragon (setEndStay: null for the
// default, home), and a finish while the way home is under way waits for it (the run's own end, not cut off by it).
import assert from "node:assert/strict";
import { test } from "node:test";
import { FakeLlmClient, callTool } from "./llm/fakeClient";
import { Brain } from "./loop";
import { fakeBody } from "./testing/fakeBody";

function run(goal: string, homeBound?: () => Promise<void> | null) {
  const llm = new FakeLlmClient([callTool("finish", { success: true, summary: "The dragon is dead.", criterion_observed: null })]);
  const body = fakeBody();
  const calls: Array<[string, unknown]> = [];
  body.setEndRun = (on) => calls.push(["endRun", on]);
  body.setEndStay = (why) => calls.push(["endStay", why]);
  if (homeBound) body.homeBound = homeBound;
  const brain = new Brain({ llm, body, goal, checkIntervalMs: 20 });
  return { brain, calls };
}

test("14m a task's start: the End run and what the ask names to do in the End beyond the dragon (null: home)", async () => {
  const home = run("Kill the ender dragon. You start as a new player in a part of the world no one has been to.");
  await home.brain.run();
  assert.deepEqual(home.calls, [["endRun", true], ["endStay", null]]);
  const city = run("Kill the ender dragon, then go to an End city.");
  await city.brain.run();
  assert.deepEqual(city.calls, [["endRun", true], ["endStay", "end_city"]]);
  const other = run("Obtain a wooden pickaxe.");
  await other.brain.run();
  assert.deepEqual(other.calls, [["endRun", false], ["endStay", null]]);
});

test("14m a finish while the way home is under way waits for it; none under way, no wait", async () => {
  let done = 0;
  const bound = run("Kill the ender dragon.", () => new Promise<void>((resolve) => setTimeout(() => ((done = Date.now()), resolve()), 300)));
  const result = await bound.brain.run();
  const ended = Date.now();
  assert.equal(result.outcome, "finished");
  assert.ok(done > 0 && done <= ended, "the finish came after the way home");
  const none = run("Kill the ender dragon.", () => null);
  const t0 = Date.now();
  assert.equal((await none.brain.run()).outcome, "finished");
  assert.ok(Date.now() - t0 < 2000);
});
