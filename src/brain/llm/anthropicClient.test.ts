// llm1: the Anthropic Messages API behind the LlmClient seam, without a network: how a conversation
// becomes a request (the cache marks above all), how an answer comes back, and that every tool set
// of ours passes Anthropic's strict tool use.
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import Anthropic from "@anthropic-ai/sdk";
import type { ContentBlock, Message, MessageCreateParamsBase } from "@anthropic-ai/sdk/resources/messages/messages";
import { DIRECTOR_TOOLS } from "../director";
import { LOOK } from "../look";
import { CHOOSE } from "../navigator";
import { THROW_OUT } from "../roomAdvisor";
import { SUBMIT_PLAN } from "../spawn/planner";
import { SPAWN_AGENT, SPAWN_TOOLS } from "../spawn/tools";
import { SHARE_TASK, TALK_TOOLS } from "../talk/tools";
import { TOOLS } from "../tools";
import { buildToolDefinitions } from "../../build/agentTools";
import { blockDataFor } from "../../build/blockData";
import { StructureLibrary } from "../../build/library";
import { AnthropicClient, STRICT_TOOL_LIMIT, STRICT_UNION_LIMIT, fromContent, strictSchemaProblems, toMessages, toTools, unionParameters, type CreateMessage } from "./anthropicClient";
import { fromOutput } from "./openaiClient";
import { transientLlmError } from "./retry";
import type { ConversationItem, JsonSchema, LlmRequest, ToolDefinition } from "./types";
import { SET_MILESTONES } from "../director";
import { UPDATE_PLAN } from "../tools";

const KEY = "sk-ant-api03-test-0123456789abcdefghijklmnop";
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const thinking = { type: "thinking", thinking: "", signature: "EqQBCkgIBxABGAIiQ-opaque" } as const;
const summarised = { type: "thinking", thinking: "Look for trees first.", signature: "EqQBCkgIBxABGAIiQ-other" } as const;
const text = { type: "text", text: "Collecting logs first.", citations: null } as const;
const toolUse = { type: "tool_use", id: "toolu_01", name: "run_program", input: { code: "return 1", timeout_seconds: null } } as const;
const lookUse = { type: "tool_use", id: "toolu_02", name: "look", input: { direction: "north" } } as const;

const TEST_TOOLS: ToolDefinition[] = [
  { name: "run_program", description: "Runs a program.", parameters: { type: "object", properties: { code: { type: "string" } }, required: ["code"], additionalProperties: false } }
];

function message(content: unknown[], overrides: Partial<Message> = {}): Message {
  return {
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-haiku-5-5",
    content,
    stop_reason: "tool_use",
    stop_sequence: null,
    usage: { input_tokens: 1200, cache_creation_input_tokens: 3000, cache_read_input_tokens: 50_000, output_tokens: 410 },
    ...overrides
  } as unknown as Message;
}

function client(create: CreateMessage, extra: Partial<ConstructorParameters<typeof AnthropicClient>[0]> = {}): AnthropicClient {
  return new AnthropicClient({ apiKey: KEY, model: "claude-haiku-5-5", create, ...extra });
}

const ask = (llm: AnthropicClient, request: Partial<LlmRequest> = {}) => llm.complete({ system: "SYSTEM", tools: TEST_TOOLS, items: [{ type: "user", text: "hi" }], ...request });

test("answer blocks become our items, each keeping the block for replay; thinking with text gets a note", () => {
  const items = fromContent([thinking, summarised, text, toolUse, { type: "redacted_thinking", data: "xyz" }] as unknown as ContentBlock[]);
  const raw = (item: unknown) => ({ provider: "anthropic", item });
  assert.deepEqual(items, [
    { type: "opaque", raw: raw(thinking) },
    { type: "opaque", raw: raw(summarised), note: "Look for trees first." },
    { type: "assistant_text", text: "Collecting logs first.", raw: raw(text) },
    { type: "tool_call", callId: "toolu_01", name: "run_program", arguments: '{"code":"return 1","timeout_seconds":null}', raw: raw(toolUse) },
    { type: "opaque", raw: raw({ type: "redacted_thinking", data: "xyz" }), note: "redacted_thinking" }
  ]);
});

test("the conversation goes back as messages: Anthropic's blocks verbatim and in order, one message per turn", () => {
  const conversation: ConversationItem[] = [
    { type: "user", text: "Goal: get a log", images: [{ pngBase64: PNG, detail: "high" }] },
    ...fromContent([thinking, text, toolUse] as unknown as ContentBlock[]),
    { type: "tool_result", callId: "toolu_01", output: "status: ok" },
    { type: "user", text: "A player said: hello" },
    ...fromContent([summarised, lookUse] as unknown as ContentBlock[]),
    { type: "tool_result", callId: "toolu_02", output: "a view north", images: [{ pngBase64: PNG }] },
    { type: "user", text: "" },
    ...fromContent([text] as unknown as ContentBlock[])
  ];
  assert.deepEqual(toMessages(conversation), [
    {
      role: "user",
      content: [
        { type: "text", text: "Goal: get a log" },
        { type: "image", source: { type: "base64", media_type: "image/png", data: PNG } }
      ]
    },
    { role: "assistant", content: [thinking, text, toolUse] },
    { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_01", content: "status: ok" }, { type: "text", text: "A player said: hello" }] },
    { role: "assistant", content: [summarised, lookUse] },
    {
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: "toolu_02",
          content: [
            { type: "text", text: "a view north" },
            { type: "image", source: { type: "base64", media_type: "image/png", data: PNG } }
          ]
        }
      ]
    },
    { role: "assistant", content: [text] }
  ]);
});

test("tool results come first in their message, an empty one has no content, other providers' items are made plain", () => {
  const openaiCall = fromOutput([{ type: "function_call", id: "fc_1", call_id: "call_abc", name: "run_program", arguments: '{"code":"x"}', status: "completed" }]);
  const conversation: ConversationItem[] = [
    { type: "user", text: "start" },
    { type: "opaque", raw: { provider: "openai", item: { type: "reasoning", encrypted_content: "gAAAA" } } },
    { type: "assistant_text", text: "plain" },
    ...openaiCall,
    { type: "tool_call", callId: "call_bad", name: "observe", arguments: "{not json" },
    { type: "user", text: "a note that came first" },
    { type: "tool_result", callId: "call_abc", output: "" },
    { type: "tool_result", callId: "call_bad", output: "error: the arguments are not valid JSON" }
  ];
  assert.deepEqual(toMessages(conversation), [
    { role: "user", content: [{ type: "text", text: "start" }] },
    {
      role: "assistant",
      content: [
        { type: "text", text: "plain" },
        { type: "tool_use", id: "call_abc", name: "run_program", input: { code: "x" } },
        { type: "tool_use", id: "call_bad", name: "observe", input: {} }
      ]
    },
    {
      role: "user",
      content: [
        { type: "tool_result", tool_use_id: "call_abc" },
        { type: "tool_result", tool_use_id: "call_bad", content: "error: the arguments are not valid JSON" },
        { type: "text", text: "a note that came first" }
      ]
    }
  ]);
});

test("a request caches tools and system at one mark and the growing conversation at the automatic one", async () => {
  const sent: MessageCreateParamsBase[] = [];
  const signals: Array<AbortSignal | undefined> = [];
  const llm = client(async (body, options) => {
    sent.push(body);
    signals.push(options.signal);
    return message([text, toolUse]);
  });
  const abort = new AbortController();
  const response = await ask(llm, { cacheKey: "mc-agent-1", signal: abort.signal });
  const body = sent[0];
  assert.equal(body.model, "claude-haiku-5-5");
  assert.equal(body.max_tokens, 32000);
  // Tools render before the system text: the mark on the system text caches both.
  assert.deepEqual(body.system, [{ type: "text", text: "SYSTEM", cache_control: { type: "ephemeral" } }]);
  assert.deepEqual(body.cache_control, { type: "ephemeral" });
  assert.deepEqual(body.tools, [{ name: "run_program", description: "Runs a program.", input_schema: TEST_TOOLS[0].parameters, strict: true }]);
  assert.deepEqual(body.tool_choice, { type: "auto", disable_parallel_tool_use: true });
  assert.deepEqual(body.thinking, { type: "adaptive" });
  assert.equal(body.output_config, undefined, "no effort configured: none sent");
  assert.deepEqual(body.messages, [{ role: "user", content: [{ type: "text", text: "hi" }] }]);
  assert.equal("metadata" in body, false, "the cache key has no Anthropic counterpart: the cache is the exact prefix");
  assert.equal(signals[0], abort.signal);

  // input_tokens is only the uncached rest: every input token counts, as OpenAI counts them.
  assert.deepEqual(response.usage, { inputTokens: 54_200, cachedInputTokens: 50_000, cacheWriteTokens: 3000, outputTokens: 410 });
  assert.equal(response.items.length, 2);
  assert.equal(response.incomplete, undefined);
  assert.equal(llm.name, "anthropic:claude-haiku-5-5");
});

test("several calls, text only, effort, the summary display, no tools: each as the API names it", async () => {
  const sent: MessageCreateParamsBase[] = [];
  const llm = client(async (body) => {
    sent.push(body);
    return message([text], { stop_reason: "end_turn", usage: { input_tokens: 10, cache_creation_input_tokens: null, cache_read_input_tokens: null, output_tokens: 5 } as Message["usage"] });
  }, { reasoningEffort: "high", thinkingDisplay: "summarized", maxOutputTokens: 9000 });
  const plain = await ask(llm, { parallelToolCalls: true });
  await ask(llm, { toolChoice: "none" });
  await ask(llm, { tools: [] });
  await ask(llm, { system: "" });
  assert.deepEqual(sent[0].tool_choice, { type: "auto" });
  assert.deepEqual(sent[1].tool_choice, { type: "none" });
  assert.equal("tools" in sent[2] || "tool_choice" in sent[2], false, "no tools: neither tools nor a choice");
  assert.equal("system" in sent[3], false, "an empty system text is left out (the API refuses empty text)");
  assert.deepEqual(sent[0].output_config, { effort: "high" });
  assert.deepEqual(sent[0].thinking, { type: "adaptive", display: "summarized" });
  assert.equal(sent[0].max_tokens, 9000);
  assert.deepEqual(plain.usage, { inputTokens: 10, cachedInputTokens: 0, outputTokens: 5 }, "no cache figures: none made up");
});

test("a request grows only at its end, so the previous one is a prefix of it (what the cache matches)", () => {
  const llm = client(async () => message([]));
  const conversation: ConversationItem[] = [{ type: "user", text: "Goal" }];
  const bodies: string[] = [];
  const turn = (blocks: unknown[], results: ConversationItem[]): void => {
    bodies.push(JSON.stringify(llm.buildRequest({ system: "SYSTEM", tools: TEST_TOOLS, items: conversation }).messages));
    conversation.push(...fromContent(blocks as ContentBlock[]), ...results);
  };
  turn([thinking, toolUse], [{ type: "tool_result", callId: "toolu_01", output: "ok" }]);
  turn([summarised, text], [{ type: "user", text: "Call a tool." }]);
  turn([lookUse], [{ type: "tool_result", callId: "toolu_02", output: "view", images: [{ pngBase64: PNG }] }, { type: "user", text: "A player said: hi" }]);
  turn([text], []);
  for (let i = 1; i < bodies.length; i++) {
    const before = bodies[i - 1];
    // The previous messages' JSON without its closing bracket starts the next one's.
    assert.ok(bodies[i].startsWith(before.slice(0, -1)), `request ${i + 1} does not start with request ${i}`);
  }
});

test("a cut-off or refused answer is flagged with the reason the loop knows", async () => {
  const cut = await ask(client(async () => message([thinking], { stop_reason: "max_tokens" })));
  assert.equal(cut.incomplete, "max_output_tokens");
  const refused = await ask(client(async () => message([], { stop_reason: "refusal" })));
  assert.equal(refused.incomplete, "refusal");
  const full = await ask(client(async () => message([text], { stop_reason: "end_turn" })));
  assert.equal(full.incomplete, undefined);
});

test("errors keep the key out and say what the retry needs to know", async () => {
  const leaky = client(async () => {
    throw new Error(`invalid x-api-key: ${KEY}`);
  });
  await assert.rejects(ask(leaky), (error: unknown) => error instanceof Error && !error.message.includes(KEY) && !error.message.includes("0123456789") && /^Anthropic request failed: Error: .*\[redacted\]/.test(error.message));

  const overloaded = client(async () => {
    throw Anthropic.APIError.generate(529, { type: "error", error: { type: "overloaded_error", message: "Overloaded" } }, undefined, new Headers());
  });
  await assert.rejects(ask(overloaded), (error: unknown) => error instanceof Error && /^Anthropic request failed: 529 /.test(error.message) && transientLlmError(error));
  const refused = client(async () => {
    throw Anthropic.APIError.generate(400, { type: "error", error: { type: "invalid_request_error", message: "messages: bad" } }, undefined, new Headers());
  });
  await assert.rejects(ask(refused), (error: unknown) => error instanceof Error && /^Anthropic request failed: 400 /.test(error.message) && !transientLlmError(error));
});

test("warm1: a keep-alive is the request as sent with max_tokens 0, on the call that does not stream, and answers nothing", async () => {
  const sent: MessageCreateParamsBase[] = [];
  const warmed: MessageCreateParamsBase[] = [];
  const signals: Array<AbortSignal | undefined> = [];
  const llm = client(
    async (body) => {
      sent.push(body);
      return message([thinking, text, toolUse]);
    },
    {
      reasoningEffort: "high",
      warm: async (body, options) => {
        warmed.push(body);
        signals.push(options.signal);
        return message([], { stop_reason: "max_tokens", usage: { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 54_000, output_tokens: 0 } } as Partial<Message>);
      }
    }
  );
  assert.equal(llm.warms, true, "Anthropic's own API keeps a cache warm");
  const items: ConversationItem[] = [{ type: "user", text: "hi" }, ...fromContent([thinking, text, toolUse] as unknown as ContentBlock[]), { type: "tool_result", callId: "toolu_01", output: "status: ok" }];
  await ask(llm, { cacheKey: "mc-agent-1", items });
  const abort = new AbortController();
  const response = await ask(llm, { cacheKey: "mc-agent-1", items, warmOnly: true, signal: abort.signal });
  assert.equal(sent.length, 1, "the keep-alive went to the call that does not stream");
  // Byte for byte the request before but for max_tokens: it reads what that one wrote and writes nothing.
  assert.deepEqual(warmed[0], { ...sent[0], max_tokens: 0 });
  assert.deepEqual(warmed[0].thinking, { type: "adaptive" }, "the same thinking, which a changed one would cost the cache");
  assert.deepEqual(warmed[0].output_config, { effort: "high" }, "and the same effort");
  assert.equal(signals[0], abort.signal);
  assert.deepEqual(response, { items: [], usage: { inputTokens: 54_000, cachedInputTokens: 54_000, outputTokens: 0 } });
});

test("warm1: only Anthropic's own API keeps a cache warm, and a failed keep-alive keeps the key out", async () => {
  const elsewhere = new AnthropicClient({ apiKey: KEY, model: "claude-haiku-5-5", baseURL: "http://127.0.0.1:9", create: async () => message([text]) });
  assert.equal(elsewhere.warms, false, "what another server of this format does with max_tokens 0 nobody knows");
  await assert.rejects(ask(elsewhere, { warmOnly: true }), /keeps no cache warm/);

  const leaky = client(async () => message([text]), {
    warm: async () => {
      throw new Error(`invalid x-api-key: ${KEY}`);
    }
  });
  await assert.rejects(ask(leaky, { warmOnly: true }), (error: unknown) => error instanceof Error && !error.message.includes(KEY) && /^Anthropic keep-warm request failed: /.test(error.message));
});

test("a client needs a key, and Claude has no effort none", () => {
  assert.throws(() => new AnthropicClient({ apiKey: "", model: "claude-haiku-5-5" }), /needs an API key/);
  assert.throws(() => new AnthropicClient({ apiKey: KEY, model: "claude-haiku-5-5", reasoningEffort: "none" }), /effort none/);
});

const library = StructureLibrary.standard(blockDataFor(), path.join(os.tmpdir(), "no-structures-here"));

/** The tool lists our contexts send (the worker's biggest: its tools, look, sub-agents, the build tools). */
const TOOL_SETS: Record<string, ToolDefinition[]> = {
  worker: [...TOOLS, LOOK, SPAWN_AGENT, ...SPAWN_TOOLS, ...buildToolDefinitions(library, true, true)],
  director: DIRECTOR_TOOLS,
  talker: [...TALK_TOOLS, SHARE_TASK],
  planner: [SUBMIT_PLAN],
  navigator: [CHOOSE],
  room: [THROW_OUT]
};

test("tools go strict in their order within Anthropic's limits; a recursive schema never, and goes as it is", () => {
  for (const [name, set] of Object.entries(TOOL_SETS)) {
    const sent = toTools(set);
    const strict = sent.filter((tool) => tool.strict);
    assert.ok(strict.length <= STRICT_TOOL_LIMIT, name);
    assert.ok(strict.reduce((n, tool) => n + unionParameters(tool.input_schema), 0) <= STRICT_UNION_LIMIT, name);
    // What goes strict passes strict mode; what does not is the very schema of the OpenAI request.
    for (const tool of strict) assert.deepEqual(strictSchemaProblems(tool.input_schema as JsonSchema), [], `${name}: ${tool.name}`);
    sent.forEach((tool, i) => assert.equal(tool.input_schema, set[i].parameters, `${name}: ${tool.name} as it is`));
    assert.deepEqual(toTools(set), sent, `${name}: the same list, the same tools (the cached start)`);
  }
  // llm1's live check: the plan condition (all/any of conditions) is refused strict, even unrolled.
  assert.deepEqual(strictSchemaProblems(UPDATE_PLAN.parameters), ["the schema: $defs.condition is recursive"]);
  assert.deepEqual(strictSchemaProblems(SET_MILESTONES.parameters), ["the schema: $defs.condition is recursive"]);
  const worker = toTools(TOOL_SETS.worker);
  // site5: build_take_down's three after it.
  assert.deepEqual(worker.filter((tool) => !tool.strict).map((tool) => tool.name), ["update_plan", "build_stop", "build_take_down"], "the 17th union parameter is build_stop's");
  assert.deepEqual(toTools(TOOLS).filter((tool) => !tool.strict).map((tool) => tool.name), ["update_plan"]);
  assert.deepEqual(toTools(DIRECTOR_TOOLS).filter((tool) => !tool.strict).map((tool) => tool.name), ["set_milestones"]);
  // Anthropic counted 17 union parameters in the worker's tools without update_plan; so do we (20 since site5's build_take_down).
  assert.equal(TOOL_SETS.worker.filter((tool) => tool.name !== "update_plan").reduce((n, tool) => n + unionParameters(tool.parameters), 0), 20);
  // 21 tools without unions: the 21st is not strict.
  const many = Array.from({ length: 21 }, (_, i): ToolDefinition => ({ name: `t${i}`, description: "", parameters: { type: "object", properties: {}, required: [], additionalProperties: false } }));
  assert.equal(toTools(many).filter((tool) => tool.strict).length, 20);
});

test("a strict grammar Anthropic finds too large: half the strict tools, kept for that tool list", async () => {
  const grammar = (): Error => Anthropic.APIError.generate(400, { type: "error", error: { type: "invalid_request_error", message: "The compiled grammar is too large, which would cause performance issues." } }, undefined, new Headers());
  const sent: number[] = [];
  const llm = client(async (body) => {
    const strict = (body.tools ?? []).filter((tool) => (tool as { strict?: boolean }).strict).length;
    sent.push(strict);
    if (strict > 4) throw grammar();
    return message([text], { stop_reason: "end_turn" });
  });
  const worker = TOOL_SETS.worker;
  await ask(llm, { tools: worker });
  assert.deepEqual(sent, [19, 9, 4], "19 refused, 9 refused, 4 taken");
  assert.equal(llm.strictCap(worker), 4);
  await ask(llm, { tools: worker });
  assert.deepEqual(sent.slice(3), [4], "the next request of the list sends what passed, at once");
  await ask(llm, { tools: TALK_TOOLS });
  assert.deepEqual(sent.slice(4), [3], "another list keeps its own");
  // The strict tools kept are the list's first: run_program, observe, finish, save_place.
  assert.deepEqual(toTools(worker, 4).filter((tool) => tool.strict).map((tool) => tool.name), ["run_program", "observe", "finish", "save_place"]);

  const never = client(async () => {
    throw grammar();
  });
  await assert.rejects(ask(never, { tools: TALK_TOOLS }), /Anthropic request failed: 400 .*compiled grammar is too large/, "no strict tool left: the refusal is the answer");
  const other = client(async () => {
    throw Anthropic.APIError.generate(400, { type: "error", error: { type: "invalid_request_error", message: "messages: bad" } }, undefined, new Headers());
  });
  await assert.rejects(ask(other, { tools: worker }), /messages: bad/);
  assert.equal(other.strictCap(worker), undefined, "another 400 changes no tools");
});

test("what the strict check finds", () => {
  assert.deepEqual(
    strictSchemaProblems({ type: "object", properties: { n: { type: "integer", minimum: 1 }, o: { type: "object", properties: {} } }, required: ["n"], additionalProperties: false }),
    ["the schema: required misses o", "properties.n: minimum is not supported", "properties.o: an object needs additionalProperties: false", "properties.o: an object needs required"]
  );
});
