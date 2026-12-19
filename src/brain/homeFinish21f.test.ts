// Round 21f (docs/phases/21f.md), the owner's word after z21a: a finish in the End after the dragon's death takes the bot into
// the exit portal first and waits for the way home (BrainBody.homeAtFinish, src/body/endExit.ts); a way home that failed holds
// the finish with its words, FINISH_HOME_HOLDS times at most; every other finish as before.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FinishHome } from "../body/endExit";
import { FakeLlmClient, callTool, lastToolResult, type FakeTurn } from "./llm/fakeClient";
import type { LlmRequest } from "./llm/types";
import { Brain, FINISH_HOME_HOLDS } from "./loop";
import { fakeBody } from "./testing/fakeBody";

const GOAL = "Kill the ender dragon. You start as a new player in a part of the world no one has been to, with an empty inventory: everything from the first log to the End is yours to do.";
const FINISH = callTool("finish", { success: true, summary: "Killed the ender dragon.", criterion_observed: null });

function run(turns: FakeTurn[], homeAtFinish?: () => Promise<FinishHome | null>) {
  const llm = new FakeLlmClient(turns);
  const body = fakeBody();
  const asked: number[] = [];
  if (homeAtFinish) {
    body.homeAtFinish = () => {
      asked.push(Date.now());
      return homeAtFinish();
    };
  }
  const traced: Array<{ type: string; data: Record<string, unknown> }> = [];
  const brain = new Brain({ llm, body, goal: GOAL, checkIntervalMs: 20, trace: (type, data) => traced.push({ type, data: data ?? {} }) });
  return { brain, llm, asked, traced };
}

test("21f a finish after the kill waits for the way home, then ends the run", async () => {
  let home = 0;
  const r = run([FINISH], () => new Promise((resolve) => setTimeout(() => ((home = Date.now()), resolve({ home: true, text: "went home through the exit portal: ..." })), 300)));
  const result = await r.brain.run();
  assert.equal(result.outcome, "finished");
  assert.equal(r.asked.length, 1);
  assert.ok(home > 0, "the way home ended before the run");
  assert.equal(r.llm.turnsUsed, 1, "one finish, taken");
  const traced = r.traced.find((t) => t.type === "brain_finish_home");
  assert.equal(traced?.data.home, true);
  assert.equal(traced?.data.held, false);
});

test("21f a way home that failed holds the finish with its words, no success said; after FINISH_HOME_HOLDS the next is taken", async () => {
  const outputs: string[] = [];
  const again = (request: LlmRequest) => {
    outputs.push(lastToolResult(request));
    return FINISH;
  };
  const r = run([FINISH, again, again], async () => ({ home: false, text: "the exit portal in the middle of the island did not light within 60 s (the dragon none)" }));
  const result = await r.brain.run();
  assert.equal(FINISH_HOME_HOLDS, 2);
  assert.equal(result.outcome, "finished", "the third finish is taken");
  assert.equal(r.llm.turnsUsed, 3);
  assert.equal(r.asked.length, 3, "each finish asks the body again");
  assert.equal(outputs.length, 2);
  for (const out of outputs) {
    assert.match(out, /^Not ended: the dragon is dead, and the run ends as a speedrun does, through the exit portal in the middle back to the overworld\. The body's way home failed: the exit portal in the middle of the island did not light within 60 s \(the dragon none\)\./);
    assert.match(out, /mc\.enterPortal\(\) within 16 of it/);
    assert.doesNotMatch(out, /The run ends here/);
  }
  assert.deepEqual(
    r.traced.filter((t) => t.type === "brain_finish_home").map((t) => t.data.held),
    [true, true, false]
  );
});

test("21f no way home due (the body's null) and a finish beside a program: the finish as before", async () => {
  const none = run([FINISH], async () => null);
  const t0 = Date.now();
  assert.equal((await none.brain.run()).outcome, "finished");
  assert.equal(none.asked.length, 1);
  assert.ok(Date.now() - t0 < 2000);
  assert.equal(none.traced.filter((t) => t.type === "brain_finish_home").length, 0);
  // A finish in the same answer as run_program is refused as before, with no way home asked for.
  const beside = run(
    [{ calls: [{ name: "run_program", args: { code: "return 1" } }, { name: "finish", args: { success: true, summary: "done", criterion_observed: null } }] }, FINISH],
    async () => null
  );
  await beside.brain.run();
  assert.equal(beside.asked.length, 1, "only the second finish, alone in its answer, asked");
});
