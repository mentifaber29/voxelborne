// warm1: the loop keeps its conversation's cache alive while a program runs (src/brain/cacheWarm.ts),
// with a client that can, and with no other: the request kept warm is the last one as it was sent, the
// keep-alives take no turn of the script, their tokens count and their call not, and none comes after
// the task's end or a stop.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cacheWarmKnobs } from "./cacheWarm";
import { FakeLlmClient, callTool } from "./llm/fakeClient";
import { Brain } from "./loop";
import { fakeBody } from "./testing/fakeBody";

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The knobs at test speed: 40 ms instead of 270 s. */
async function withKnobs<T>(run: () => Promise<T>): Promise<T> {
  const before = { ...cacheWarmKnobs };
  cacheWarmKnobs.afterMs = 40;
  try {
    return await run();
  } finally {
    Object.assign(cacheWarmKnobs, before);
  }
}

function setup(warms: boolean, programMs: number) {
  const llm = new FakeLlmClient(
    [
      callTool("run_program", { code: "await mc.wait(9)", timeout_seconds: 60 }, { usage: { inputTokens: 5000, cachedInputTokens: 4000, outputTokens: 200 } }),
      callTool("finish", { success: true, summary: "Waited." }, { usage: { inputTokens: 5600, cachedInputTokens: 5000, outputTokens: 50 } })
    ],
    { warms }
  );
  const body = fakeBody(async (_code, world) => {
    await world.sleep(programMs);
    return { value: null };
  });
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const brain = new Brain({ llm, body, goal: "Wait a little.", trace: (type, data) => traces.push({ type, data }), checkIntervalMs: 20 });
  return { llm, brain, traces };
}

test("warm1: a long program: the request before it is kept warm, as sent, three in a row; counted, traced, and nothing after the end", async () => {
  await withKnobs(async () => {
    const { llm, brain, traces } = setup(true, 400);
    const result = await brain.run();
    assert.equal(result.outcome, "finished");
    assert.equal(llm.turnsUsed, 2, "the keep-alives took no turn of the script");
    assert.equal(llm.warmRequests.length, 3, "40, 80, 120 ms into a program of 400: three, then the cache is left to go");
    const asked = llm.requests[0];
    for (const warm of llm.warmRequests) {
      assert.equal(warm.warmOnly, true);
      assert.equal(warm.system, asked.system);
      assert.deepEqual(warm.tools, asked.tools);
      assert.deepEqual(warm.items, asked.items, "the request kept warm is the one sent, without the answer that came to it");
    }
    assert.deepEqual(
      traces.filter((t) => t.type === "brain_warm").map((t) => t.data.n),
      [1, 2, 3]
    );
    // Two turns of the model; the three reads count in the tokens (1000 each in the fake).
    assert.deepEqual(result.usage, { llmCalls: 2, inputTokens: 10_600 + 3000, cachedInputTokens: 9000 + 3000, outputTokens: 250 });
    await pause(200);
    assert.equal(llm.warmRequests.length, 3, "none after the task's end");
  });
});

test("warm1: a client that keeps no cache warm gets no keep-alive, and a program shorter than the time none either", async () => {
  await withKnobs(async () => {
    const cold = setup(false, 200);
    assert.equal((await cold.brain.run()).outcome, "finished", "a warmOnly request to this fake would have thrown");
    assert.equal(cold.traces.filter((t) => t.type.startsWith("brain_warm")).length, 0);

    const short = setup(true, 10);
    await short.brain.run();
    assert.equal(short.llm.warmRequests.length, 0);
  });
});

test("warm1: a stop ends the keep-alives", async () => {
  await withKnobs(async () => {
    const { llm, brain } = setup(true, 2000);
    const running = brain.run();
    await pause(60);
    assert.equal(llm.warmRequests.length, 1, "one by 60 ms");
    brain.stop("the owner stopped it");
    assert.equal((await running).outcome, "stopped");
    await pause(200);
    assert.equal(llm.warmRequests.length, 1, "none after the stop");
  });
});
