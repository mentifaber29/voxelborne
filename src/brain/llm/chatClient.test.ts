// llm2: OpenAI-compatible Chat Completions behind the LlmClient seam (OpenRouter, local servers such
// as Ollama, LM Studio, vLLM, llama.cpp), without a network.
import assert from "node:assert/strict";
import { test } from "node:test";
import OpenAI from "openai";
import { ChatClient, fromChat, toChatMessages, type ChatBody, type ChatClientOptions, type CreateChat } from "./chatClient";
import { fromOutput } from "./openaiClient";
import { transientLlmError } from "./retry";
import type { ConversationItem, LlmRequest, ToolDefinition } from "./types";

const KEY = "sk-or-v1-0123456789abcdefghijklmnopqrstuvwxyz";
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const TOOLS: ToolDefinition[] = [
  { name: "run_program", description: "Runs a program.", parameters: { type: "object", properties: { code: { type: "string" } }, required: ["code"], additionalProperties: false } },
  { name: "look", description: "Looks around.", parameters: { type: "object", properties: {}, required: [], additionalProperties: false } }
];

const details = [{ type: "reasoning.text", text: "Trees first.", signature: "sha256:abc", format: "anthropic-claude-v1", index: 0 }];

/** A Chat Completions answer as the API sends it. */
function completion(message: Record<string, unknown>, extra: Record<string, unknown> = {}): unknown {
  return {
    id: "gen-1",
    object: "chat.completion",
    model: "m",
    choices: [{ index: 0, finish_reason: "tool_calls", message: { role: "assistant", content: null, ...message } }],
    usage: { prompt_tokens: 10_339, completion_tokens: 120, total_tokens: 10_459, prompt_tokens_details: { cached_tokens: 10_318, cache_write_tokens: 0 }, cost: 0.00123 },
    ...extra
  };
}

const callRun = { id: "call_1", type: "function", function: { name: "run_program", arguments: '{"code":"return 1"}' } };
const callLook = { id: "call_2", type: "function", function: { name: "look", arguments: "{}" } };

function client(create: CreateChat, extra: Partial<ChatClientOptions> = {}): ChatClient {
  return new ChatClient({ provider: "openrouter", baseURL: "https://openrouter.ai/api/v1", apiKey: KEY, model: "anthropic/claude-haiku-5-5", create, ...extra });
}

const ask = (llm: ChatClient, request: Partial<LlmRequest> = {}) => llm.complete({ system: "SYSTEM", tools: TOOLS, items: [{ type: "user", text: "hi" }], ...request });

test("an answer becomes our items: reasoning kept for replay (a note for the trace), text, calls", () => {
  const items = fromChat("openrouter", { role: "assistant", content: "Logs first.", reasoning: "  Trees first.  ", reasoning_details: details, tool_calls: [callRun] });
  assert.deepEqual(items, [
    { type: "opaque", raw: { provider: "openrouter", item: { reasoning_details: details } }, note: "Trees first." },
    { type: "assistant_text", text: "Logs first." },
    { type: "tool_call", callId: "call_1", name: "run_program", arguments: '{"code":"return 1"}' }
  ]);
  // A local server's reasoning (reasoning or reasoning_content) is a note only: nothing to send back.
  assert.deepEqual(fromChat("compatible", { role: "assistant", content: "", reasoning_content: "hmm", tool_calls: [callLook] }), [
    { type: "opaque", raw: { provider: "compatible", item: {} }, note: "hmm" },
    { type: "tool_call", callId: "call_2", name: "look", arguments: "{}" }
  ]);
  assert.deepEqual(fromChat("compatible", { role: "assistant", content: null, refusal: "no" }), [{ type: "assistant_text", text: "[refusal] no" }]);
});

test("the conversation goes back as chat messages: one assistant message a turn, its reasoning_details as they came", () => {
  const conversation: ConversationItem[] = [
    { type: "user", text: "Goal", images: [{ pngBase64: PNG, detail: "high" }] },
    ...fromChat("openrouter", { role: "assistant", content: "Logs first.", reasoning_details: details, tool_calls: [callRun, callLook] }),
    { type: "tool_result", callId: "call_1", output: "ok" },
    { type: "tool_result", callId: "call_2", output: "a view", images: [{ pngBase64: PNG }] },
    { type: "user", text: "A player said: hi" },
    ...fromChat("openrouter", { role: "assistant", content: "Done." })
  ];
  assert.deepEqual(toChatMessages("openrouter", conversation), [
    {
      role: "user",
      content: [
        { type: "text", text: "Goal" },
        { type: "image_url", image_url: { url: `data:image/png;base64,${PNG}`, detail: "high" } }
      ]
    },
    { role: "assistant", content: "Logs first.", tool_calls: [callRun, callLook], reasoning_details: details },
    { role: "tool", tool_call_id: "call_1", content: "ok" },
    { role: "tool", tool_call_id: "call_2", content: "a view" },
    // A tool message carries text only on most servers: its images follow the run of tool messages.
    {
      role: "user",
      content: [
        { type: "text", text: "The images of the result of call_2:" },
        { type: "image_url", image_url: { url: `data:image/png;base64,${PNG}`, detail: "low" } }
      ]
    },
    { role: "user", content: "A player said: hi" },
    { role: "assistant", content: "Done." }
  ]);
});

test("other providers' items are made plain; a turn with only reasoning still is a valid message", () => {
  const conversation: ConversationItem[] = [
    { type: "user", text: "start" },
    ...fromOutput([{ type: "reasoning", id: "rs_1", summary: [], encrypted_content: "gAAAA" }]),
    { type: "assistant_text", text: "plain" },
    { type: "tool_call", callId: "c1", name: "observe", arguments: "{}" },
    { type: "tool_result", callId: "c1", output: "" },
    ...fromChat("openrouter", { role: "assistant", content: null, reasoning_details: details })
  ];
  assert.deepEqual(toChatMessages("openrouter", conversation), [
    { role: "user", content: "start" },
    { role: "assistant", content: "plain", tool_calls: [{ id: "c1", type: "function", function: { name: "observe", arguments: "{}" } }] },
    { role: "tool", tool_call_id: "c1", content: "" },
    { role: "assistant", content: "", reasoning_details: details }
  ]);
  // Reasoning details of OpenRouter mean nothing to another server.
  assert.deepEqual(toChatMessages("compatible", conversation.slice(-1)), [], "OpenRouter's reasoning means nothing to another server: no empty turn either");
});

test("OpenRouter: Claude's cache marks, sticky routing by the cache key, one call per answer, the cost", async () => {
  const sent: ChatBody[] = [];
  const llm = client(async (body) => {
    sent.push(body);
    return completion({ tool_calls: [callRun] }) as never;
  }, { reasoningEffort: "low" });
  const response = await ask(llm, { cacheKey: "mc-agent-1" });
  const body = sent[0];
  assert.equal(body.model, "anthropic/claude-haiku-5-5");
  // Claude caches only where asked: the system text (tools and system) and the conversation (automatic).
  assert.deepEqual(body.messages[0], { role: "system", content: [{ type: "text", text: "SYSTEM", cache_control: { type: "ephemeral" } }] });
  assert.deepEqual(body.cache_control, { type: "ephemeral" });
  assert.equal(body.session_id, "mc-agent-1");
  assert.equal(body.prompt_cache_key, "mc-agent-1");
  assert.equal(body.parallel_tool_calls, false);
  assert.equal(body.tool_choice, "auto");
  assert.equal(body.max_completion_tokens, 32000);
  assert.deepEqual(body.reasoning, { effort: "low" });
  assert.equal(body.stream, false);
  // No strict for Claude (its limits: llm1); our handlers check the arguments.
  assert.deepEqual(body.tools, TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } })));
  assert.deepEqual(response.usage, { inputTokens: 10_339, cachedInputTokens: 10_318, outputTokens: 120, costDollars: 0.00123 });
  assert.equal(llm.name, "openrouter:anthropic/claude-haiku-5-5");
});

test("OpenRouter: an OpenAI model gets strict tools and no cache marks; a Gemini model no marks either", async () => {
  const sent: ChatBody[] = [];
  const create: CreateChat = async (body) => {
    sent.push(body);
    return completion({ content: "ok" }) as never;
  };
  await ask(client(create, { model: "openai/gpt-6-luna" }), { parallelToolCalls: true, toolChoice: "none" });
  await ask(client(create, { model: "google/gemini-4-flash" }));
  assert.deepEqual(sent[0].messages[0], { role: "system", content: "SYSTEM" });
  assert.equal("cache_control" in sent[0], false);
  assert.equal((sent[0].tools as Array<{ function: { strict?: boolean } }>)[0].function.strict, true);
  assert.equal(sent[0].parallel_tool_calls, true);
  assert.equal(sent[0].tool_choice, "none");
  assert.equal("reasoning" in sent[0], false, "no effort configured: none sent");
  assert.equal("cache_control" in sent[1], false);
  assert.equal("strict" in (sent[1].tools as Array<{ function: object }>)[0].function, false);
});

test("a local server: only what such servers know; free when it is this machine", async () => {
  const sent: ChatBody[] = [];
  const llm = new ChatClient({
    provider: "compatible",
    baseURL: "http://127.0.0.1:11434/v1",
    apiKey: "",
    model: "gemma4:26b",
    reasoningEffort: "medium",
    create: async (body) => {
      sent.push(body);
      return completion({ content: "ok" }, { usage: { prompt_tokens: 900, completion_tokens: 12, total_tokens: 912 } }) as never;
    }
  });
  const response = await ask(llm, { cacheKey: "k" });
  const body = sent[0];
  assert.deepEqual(Object.keys(body).sort(), ["messages", "model", "reasoning_effort", "stream", "tool_choice", "tools"]);
  assert.equal(body.reasoning_effort, "medium");
  assert.deepEqual(response.usage, { inputTokens: 900, cachedInputTokens: 0, outputTokens: 12, costDollars: 0 });
  assert.equal(llm.name, "compatible:gemma4:26b");
  // Another machine: its price is the settings' (none reported).
  const remote = new ChatClient({ provider: "compatible", baseURL: "https://api.example.com/v1", apiKey: "k", model: "m", maxOutputTokens: 4000, create: async () => completion({ content: "ok" }) as never });
  const usage = (await ask(remote)).usage;
  assert.equal(usage.costDollars, undefined);
  assert.equal(usage.cachedInputTokens, 10_318, "a cache the server reports is counted");
});

test("a request grows only at its end, so the one before is a prefix of it (what every cache matches)", () => {
  for (const provider of ["openrouter", "compatible"] as const) {
    const llm = client(async () => completion({}) as never, { provider, ...(provider === "compatible" ? { baseURL: "http://localhost:1234/v1" } : {}) });
    const conversation: ConversationItem[] = [{ type: "user", text: "Goal" }];
    const bodies: string[] = [];
    const turn = (message: Record<string, unknown>, results: ConversationItem[]): void => {
      bodies.push(JSON.stringify(llm.buildRequest({ system: "SYSTEM", tools: TOOLS, items: conversation }).messages));
      conversation.push(...fromChat(provider, { role: "assistant", content: null, ...message }), ...results);
    };
    turn({ reasoning_details: details, tool_calls: [callRun] }, [{ type: "tool_result", callId: "call_1", output: "ok" }]);
    turn({ content: "text only" }, [{ type: "user", text: "Call a tool." }]);
    turn({ tool_calls: [callLook] }, [{ type: "tool_result", callId: "call_2", output: "view", images: [{ pngBase64: PNG }] }, { type: "user", text: "hi" }]);
    turn({ content: "done" }, []);
    for (let i = 1; i < bodies.length; i++) assert.ok(bodies[i].startsWith(bodies[i - 1].slice(0, -1)), `${provider}: request ${i + 1} does not start with request ${i}`);
  }
});

test("a cut-off answer is flagged; an error in a 200 body and a failed request say what the retry needs", async () => {
  const cut = await ask(client(async () => ({ ...(completion({ content: "par" }) as object), choices: [{ index: 0, finish_reason: "length", message: { role: "assistant", content: "par" } }] }) as never));
  assert.equal(cut.incomplete, "max_output_tokens");
  await assert.rejects(ask(client(async () => ({ error: { code: 502, message: "upstream down" } }) as never)), (e: unknown) => e instanceof Error && /OpenRouter request failed: 502 upstream down/.test(e.message) && transientLlmError(e));
  await assert.rejects(ask(client(async () => ({ id: "x", choices: [] }) as never)), /OpenRouter response failed: no answer/);
  await assert.rejects(
    ask(client(async () => {
      throw OpenAI.APIError.generate(429, { error: { message: `rate limited for ${KEY}` } }, undefined, new Headers());
    })),
    (e: unknown) => e instanceof Error && /OpenRouter request failed: 429/.test(e.message) && !e.message.includes(KEY) && transientLlmError(e)
  );
  const local = new ChatClient({ provider: "compatible", baseURL: "http://127.0.0.1:11434/v1", apiKey: "", model: "m", create: async () => { throw new Error("fetch failed"); } });
  await assert.rejects(ask(local), (e: unknown) => e instanceof Error && /^Chat API request failed: Error: fetch failed/.test(e.message) && transientLlmError(e));
});

test("a client needs its base URL; OpenRouter its key", () => {
  assert.throws(() => new ChatClient({ provider: "compatible", baseURL: "", apiKey: "", model: "m" }), /needs a base URL/);
  assert.throws(() => new ChatClient({ provider: "openrouter", baseURL: "https://openrouter.ai/api/v1", apiKey: "", model: "m" }), /needs an API key/);
});
