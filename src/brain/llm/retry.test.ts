// Model requests that fail on the way are tried again for some minutes (4m): on 16 Nov the network
// was down for a few minutes and five runs in a row ended "gave_up" with no model call.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FakeLlmClient, callTool } from "./fakeClient";
import type { LlmClient } from "./types";
import { Brain } from "../loop";
import { LlmUnavailableError, transientLlmError, withRetry } from "./retry";
import { fakeBody } from "../testing/fakeBody";

const TIMED_OUT = "OpenAI request failed: no status Request timed out.";

test("which failures are on the way: a timeout, DNS, a reset, 429 and 5xx; not a refused request", () => {
  for (const m of [TIMED_OUT, "OpenAI request failed: no status getaddrinfo ENOTFOUND api.openai.com", "OpenAI request failed: no status Connection error.", "OpenAI request failed: 429 Rate limit reached", "OpenAI request failed: 503 Service Unavailable", "socket hang up", "OpenAI request failed: TypeError: terminated", "other side closed", "UND_ERR_SOCKET"]) {
    assert.equal(transientLlmError(new Error(m)), true, m);
  }
  for (const m of ["OpenAI request failed: 429 You exceeded your current quota, please check your plan and billing details.", "OpenAI request failed: 429 insufficient_quota", "OpenAI request failed: 400 Invalid input", "OpenAI request failed: 401 Incorrect API key provided: sk-[redacted]", "OpenAI response failed: invalid_prompt: no details", "fake LLM script exhausted after 2 turns"]) {
    assert.equal(transientLlmError(new Error(m)), false, m);
  }
});

test("withRetry waits longer each time, says each retry, and gives up with LlmUnavailableError after the time", async () => {
  let clock = 0;
  let calls = 0;
  const retries: Array<{ attempt: number; waitMs: number }> = [];
  const ok = await withRetry(
    async () => {
      calls += 1;
      if (calls < 3) throw new Error(TIMED_OUT);
      return "answer";
    },
    { firstWaitMs: 2, maxWaitMs: 3, maxMs: 1000, onRetry: (r) => retries.push({ attempt: r.attempt, waitMs: r.waitMs }) }
  );
  assert.equal(ok, "answer");
  assert.deepEqual(retries, [{ attempt: 1, waitMs: 2 }, { attempt: 2, waitMs: 3 }]);
  // Never comes back: after maxMs from the first failure it gives up, with how long and how often.
  await assert.rejects(
    withRetry(
      async () => {
        clock += 40;
        throw new Error(TIMED_OUT);
      },
      { firstWaitMs: 1, maxWaitMs: 1, maxMs: 100, now: () => clock }
    ),
    (e: unknown) => e instanceof LlmUnavailableError && /the model could not be reached for \d+ s \(\d+ tries\): OpenAI request failed: no status Request timed out\./.test(e.message)
  );
  // A refused request is not tried again.
  let refused = 0;
  await assert.rejects(withRetry(async () => {
    refused += 1;
    throw new Error("OpenAI request failed: 400 Invalid input");
  }), /400/);
  assert.equal(refused, 1);
  // A stop ends the wait at once.
  const stop = new AbortController();
  const waiting = withRetry(async () => {
    throw new Error(TIMED_OUT);
  }, { firstWaitMs: 60_000, signal: stop.signal });
  stop.abort("stopped");
  await assert.rejects(waiting);
});

test("a Brain rides out a few minutes without the network: its requests are retried and traced, and the task goes on (it ended at once before)", async () => {
  const script = new FakeLlmClient([callTool("observe"), callTool("finish", { success: false, summary: "looked", criterion_observed: null })]);
  let failures = 2;
  const llm: LlmClient = {
    name: "fake:flaky",
    complete: (request) => {
      if (failures > 0) {
        failures -= 1;
        return Promise.reject(new Error(TIMED_OUT));
      }
      return script.complete(request);
    }
  };
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const brain = new Brain({ llm, body: fakeBody(), goal: "Look around.", trace: (type, data) => traces.push({ type, data }), checkIntervalMs: 10, llmRetry: { firstWaitMs: 1, maxWaitMs: 2, maxMs: 5000 } });
  const result = await brain.run();
  assert.equal(result.outcome, "finished");
  assert.deepEqual(traces.filter((t) => t.type === "brain_llm_retry").map((t) => [t.data.attempt, t.data.turn]), [[1, 1], [2, 1]]);
  assert.equal(traces.filter((t) => t.type === "brain_llm_error").length, 0);
});
