import assert from "node:assert/strict";
import { test } from "node:test";
import type { Response, ResponseCreateParamsNonStreaming, ResponseOutputItem } from "openai/resources/responses/responses";
import { TOOLS } from "../tools";
import { OpenAiClient, fromOutput, redactSecrets, toInput, type CreateResponse } from "./openaiClient";
import type { ConversationItem } from "./types";

const KEY = "sk-test-0123456789abcdefghijklmnop";

const reasoningItem: ResponseOutputItem = { type: "reasoning", id: "rs_1", summary: [{ type: "summary_text", text: "Look for trees." }], encrypted_content: "gAAAA-opaque" };
const messageItem: ResponseOutputItem = {
  type: "message",
  id: "msg_1",
  role: "assistant",
  status: "completed",
  phase: "commentary",
  content: [{ type: "output_text", text: "Collecting logs first.", annotations: [] }]
};
const callItem: ResponseOutputItem = { type: "function_call", id: "fc_1", call_id: "call_abc", name: "run_program", arguments: '{"code":"return 1","timeout_seconds":null}', status: "completed" };

function fakeResponse(overrides: Partial<Response> = {}): Response {
  return {
    id: "resp_1",
    object: "response",
    status: "completed",
    error: null,
    incomplete_details: null,
    output: [reasoningItem, messageItem, callItem],
    usage: {
      input_tokens: 5200,
      input_tokens_details: { cached_tokens: 4096, cache_write_tokens: 0 },
      output_tokens: 310,
      output_tokens_details: { reasoning_tokens: 200 },
      total_tokens: 5510
    },
    ...overrides
  } as Response;
}

function client(create: CreateResponse, extra: { reasoningEffort?: "low" } = {}): OpenAiClient {
  return new OpenAiClient({ apiKey: KEY, model: "gpt-6-luna", create, ...extra });
}

test("answer items keep the original for replay; reasoning summaries become notes", () => {
  const items = fromOutput([reasoningItem, messageItem, callItem]);
  assert.deepEqual(items, [
    { type: "opaque", raw: { provider: "openai", item: reasoningItem }, note: "Look for trees." },
    { type: "assistant_text", text: "Collecting logs first.", raw: { provider: "openai", item: messageItem } },
    { type: "tool_call", callId: "call_abc", name: "run_program", arguments: '{"code":"return 1","timeout_seconds":null}', raw: { provider: "openai", item: callItem } }
  ]);
});

test("the conversation goes back as input: OpenAI items verbatim, our own items in API shape", () => {
  const conversation: ConversationItem[] = [
    { type: "user", text: "Goal: get a log" },
    ...fromOutput([reasoningItem, messageItem, callItem]),
    { type: "tool_result", callId: "call_abc", output: "status: ok" },
    { type: "opaque", raw: { provider: "fake", item: { anything: true } } },
    { type: "tool_call", callId: "call_x", name: "observe", arguments: "{}" },
    { type: "assistant_text", text: "plain" }
  ];
  assert.deepEqual(toInput(conversation), [
    { type: "message", role: "user", content: "Goal: get a log" },
    reasoningItem,
    messageItem,
    callItem,
    { type: "function_call_output", call_id: "call_abc", output: "status: ok" },
    { type: "function_call", call_id: "call_x", name: "observe", arguments: "{}" },
    { type: "message", role: "assistant", content: "plain" }
  ]);
});

test("requests are stateless, cacheable and strict", async () => {
  const sent: ResponseCreateParamsNonStreaming[] = [];
  const signals: Array<AbortSignal | undefined> = [];
  const llm = client(async (body, options) => {
    sent.push(body);
    signals.push(options.signal);
    return fakeResponse();
  });
  const abort = new AbortController();
  const response = await llm.complete({ system: "SYSTEM", tools: TOOLS, items: [{ type: "user", text: "hi" }], cacheKey: "run-1", signal: abort.signal });

  const body = sent[0];
  assert.equal(body.model, "gpt-6-luna");
  assert.equal(body.instructions, "SYSTEM");
  assert.equal(body.store, false);
  assert.deepEqual(body.include, ["reasoning.encrypted_content"]);
  assert.equal(body.prompt_cache_key, "run-1");
  assert.equal(body.parallel_tool_calls, false);
  assert.equal(body.tool_choice, "auto");
  assert.equal(body.stream, false);
  assert.equal(body.max_output_tokens, 32000);
  assert.equal(body.reasoning, undefined, "no effort configured: none sent");
  assert.equal(body.previous_response_id, undefined);
  assert.deepEqual(body.input, [{ type: "message", role: "user", content: "hi" }]);
  assert.deepEqual(
    body.tools?.map((t) => ({ type: t.type, name: (t as { name: string }).name, strict: (t as { strict: boolean }).strict })),
    TOOLS.map((t) => ({ type: "function", name: t.name, strict: true }))
  );
  assert.equal(signals[0], abort.signal);

  assert.deepEqual(response.usage, { inputTokens: 5200, cachedInputTokens: 4096, outputTokens: 310 });
  assert.equal(response.items.length, 3);
  assert.equal(response.incomplete, undefined);
  assert.equal(llm.name, "openai:gpt-6-luna");
});

test("llm1: a cache write OpenAI reports is in the usage, none is left out", async () => {
  const usage = (writes: number): Response["usage"] => ({
    input_tokens: 5200,
    input_tokens_details: { cached_tokens: 4096, cache_write_tokens: writes },
    output_tokens: 310,
    output_tokens_details: { reasoning_tokens: 200 },
    total_tokens: 5510
  });
  const written = await client(async () => fakeResponse({ usage: usage(1024) })).complete({ system: "S", tools: [], items: [] });
  assert.deepEqual(written.usage, { inputTokens: 5200, cachedInputTokens: 4096, cacheWriteTokens: 1024, outputTokens: 310 });
  const none = await client(async () => fakeResponse({ usage: usage(0) })).complete({ system: "S", tools: [], items: [] });
  assert.deepEqual(none.usage, { inputTokens: 5200, cachedInputTokens: 4096, outputTokens: 310 });
});

test("reasoning effort is sent only when configured", async () => {
  const sent: ResponseCreateParamsNonStreaming[] = [];
  const llm = client(async (body) => {
    sent.push(body);
    return fakeResponse();
  }, { reasoningEffort: "low" });
  await llm.complete({ system: "S", tools: [], items: [] });
  assert.deepEqual(sent[0].reasoning, { effort: "low" });
  assert.equal(sent[0].prompt_cache_key, undefined);
});

test("an incomplete answer is flagged, a failed one throws", async () => {
  const incomplete = await client(async () => fakeResponse({ status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [reasoningItem] })).complete({
    system: "S",
    tools: [],
    items: []
  });
  assert.equal(incomplete.incomplete, "max_output_tokens");
  await assert.rejects(
    client(async () => fakeResponse({ status: "failed", error: { code: "server_error", message: "oops" } as Response["error"] })).complete({ system: "S", tools: [], items: [] }),
    /OpenAI response failed: server_error: oops/
  );
});

test("the API key never shows up in an error", async () => {
  const llm = client(async () => {
    throw new Error(`401 Incorrect API key provided: ${KEY}. You can find your API key at ...`);
  });
  await assert.rejects(
    llm.complete({ system: "S", tools: [], items: [] }),
    (error: unknown) => error instanceof Error && !error.message.includes(KEY) && !error.message.includes("0123456789") && /OpenAI request failed: .*\[redacted\]/.test(error.message)
  );
  assert.equal(redactSecrets("key sk-proj-****abcd here", "unrelated-key"), "key sk-[redacted] here");
});

test("a client needs a key", () => {
  assert.throws(() => new OpenAiClient({ apiKey: "", model: "gpt-6-luna" }), /needs an API key/);
});
