// llm3: Google's Gemini API (generateContent) behind the LlmClient seam, without a network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError, type GenerateContentParameters, type GenerateContentResponse, type Part } from "@google/genai";
import { GeminiClient, fromParts, toContents, type CreateContent } from "./geminiClient";
import { fromOutput } from "./openaiClient";
import { transientLlmError } from "./retry";
import type { ConversationItem, LlmRequest, ToolDefinition } from "./types";

const KEY = "AIzaSyTEST-0123456789abcdefghijklmnopq";
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const TOOLS: ToolDefinition[] = [
  { name: "run_program", description: "Runs a program.", parameters: { type: "object", properties: { code: { type: "string" } }, required: ["code"], additionalProperties: false } }
];

const thought: Part = { text: "Trees first.", thought: true };
const text: Part = { text: "Logs first." };
const call: Part = { functionCall: { id: "fc_1", name: "run_program", args: { code: "return 1" } }, thoughtSignature: "CiQB-opaque" };
const second: Part = { functionCall: { id: "fc_2", name: "observe", args: {} } };
const signedEmpty: Part = { text: "", thoughtSignature: "CiQB-other" };

function answer(parts: Part[], extra: Partial<GenerateContentResponse> = {}): GenerateContentResponse {
  return {
    candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }],
    usageMetadata: { promptTokenCount: 12_000, cachedContentTokenCount: 9_000, candidatesTokenCount: 150, thoughtsTokenCount: 400, toolUsePromptTokenCount: 0, totalTokenCount: 12_550 },
    ...extra
  } as GenerateContentResponse;
}

function client(create: CreateContent, extra: Partial<ConstructorParameters<typeof GeminiClient>[0]> = {}): GeminiClient {
  return new GeminiClient({ apiKey: KEY, model: "gemini-3.8-flash", create, ...extra });
}

const ask = (llm: GeminiClient, request: Partial<LlmRequest> = {}) => llm.complete({ system: "SYSTEM", tools: TOOLS, items: [{ type: "user", text: "hi" }], ...request });

test("an answer's parts become our items, each part kept for replay (its thought signature with it)", () => {
  const items = fromParts([thought, text, call, second, signedEmpty]);
  const raw = (item: Part) => ({ provider: "gemini", item });
  assert.deepEqual(items, [
    { type: "opaque", raw: raw(thought), note: "Trees first." },
    { type: "assistant_text", text: "Logs first.", raw: raw(text) },
    { type: "tool_call", callId: "fc_1", name: "run_program", arguments: '{"code":"return 1"}', raw: raw(call) },
    { type: "tool_call", callId: "fc_2", name: "observe", arguments: "{}", raw: raw(second) },
    { type: "opaque", raw: raw(signedEmpty) }
  ]);
  // A call without an id (Gemini 2.5) gets one of ours.
  const [noId] = fromParts([{ functionCall: { name: "observe", args: {} } }]);
  assert.ok(noId.type === "tool_call" && /^gemini-call-\d+$/.test(noId.callId));
});

test("the conversation goes back as contents: Gemini's parts verbatim, results as function responses", () => {
  const conversation: ConversationItem[] = [
    { type: "user", text: "Goal", images: [{ pngBase64: PNG }] },
    ...fromParts([thought, text, call, second]),
    { type: "tool_result", callId: "fc_1", output: "ok" },
    { type: "tool_result", callId: "fc_2", output: "a view", images: [{ pngBase64: PNG }] },
    { type: "user", text: "A player said: hi" },
    ...fromParts([{ text: "Done." }])
  ];
  assert.deepEqual(toContents(conversation), [
    { role: "user", parts: [{ text: "Goal" }, { inlineData: { mimeType: "image/png", data: PNG } }] },
    { role: "model", parts: [thought, text, call, second] },
    {
      role: "user",
      parts: [
        // All responses of a turn together, then what else the turn says (Gemini wants FC1, FC2, FR1, FR2).
        { functionResponse: { id: "fc_1", name: "run_program", response: { output: "ok" } } },
        { functionResponse: { id: "fc_2", name: "observe", response: { output: "a view" } } },
        { text: "The images of the result of fc_2:" },
        { inlineData: { mimeType: "image/png", data: PNG } },
        { text: "A player said: hi" }
      ]
    },
    { role: "model", parts: [{ text: "Done." }] }
  ]);
});

test("a call without Gemini's id is answered without one; other providers' items are made plain", () => {
  const [noId] = fromParts([{ functionCall: { name: "observe", args: {} } }]);
  const conversation: ConversationItem[] = [
    { type: "user", text: "start" },
    noId,
    { type: "tool_result", callId: noId.type === "tool_call" ? noId.callId : "", output: "seen" },
    ...fromOutput([{ type: "reasoning", id: "rs_1", summary: [], encrypted_content: "gAAAA" }]),
    { type: "assistant_text", text: "plain" },
    { type: "tool_call", callId: "call_x", name: "run_program", arguments: '{"code":"x"}' },
    { type: "tool_result", callId: "call_x", output: "" }
  ];
  assert.deepEqual(toContents(conversation), [
    { role: "user", parts: [{ text: "start" }] },
    { role: "model", parts: [{ functionCall: { name: "observe", args: {} } }] },
    { role: "user", parts: [{ functionResponse: { name: "observe", response: { output: "seen" } } }] },
    {
      role: "model",
      parts: [
        { text: "plain" },
        // A call Gemini did not write has no signature: the documented stand-in lets it pass.
        { functionCall: { id: "call_x", name: "run_program", args: { code: "x" } }, thoughtSignature: "skip_thought_signature_validator" }
      ]
    },
    { role: "user", parts: [{ functionResponse: { id: "call_x", name: "run_program", response: { output: "" } } }] }
  ]);
});

test("a request: system, tools as JSON Schema, the choice, thinking level, output limit; usage summed", async () => {
  const sent: GenerateContentParameters[] = [];
  const llm = client(async (params) => {
    sent.push(params);
    return answer([call]);
  }, { reasoningEffort: "low" });
  const abort = new AbortController();
  const response = await ask(llm, { cacheKey: "k", signal: abort.signal });
  const { model, contents, config } = sent[0];
  assert.equal(model, "gemini-3.8-flash");
  assert.deepEqual(contents, [{ role: "user", parts: [{ text: "hi" }] }]);
  assert.equal(config?.systemInstruction, "SYSTEM");
  assert.deepEqual(config?.tools, [{ functionDeclarations: [{ name: "run_program", description: "Runs a program.", parametersJsonSchema: TOOLS[0].parameters }] }]);
  assert.deepEqual(config?.toolConfig, { functionCallingConfig: { mode: "AUTO" } });
  assert.deepEqual(config?.thinkingConfig, { thinkingLevel: "LOW" });
  assert.equal(config?.maxOutputTokens, 32000);
  assert.equal(config?.abortSignal, abort.signal);
  // Gemini caches by itself (implicit caching): nothing to send, the cache key goes nowhere.
  assert.equal(JSON.stringify(sent[0]).includes('"k"'), false);
  // Thinking is billed as output; the prompt count includes the cached part.
  assert.deepEqual(response.usage, { inputTokens: 12_000, cachedInputTokens: 9_000, outputTokens: 550 });
  assert.equal(llm.name, "gemini:gemini-3.8-flash");

  await ask(llm, { toolChoice: "none" });
  assert.deepEqual(sent[1].config?.toolConfig, { functionCallingConfig: { mode: "NONE" } });
  await ask(llm, { tools: [], system: "" });
  assert.equal(sent[2].config?.tools, undefined);
  assert.equal(sent[2].config?.toolConfig, undefined);
  assert.equal(sent[2].config?.systemInstruction, undefined);
  const none = client(async (params) => {
    sent.push(params);
    return answer([text]);
  });
  await ask(none);
  assert.equal(sent[3].config?.thinkingConfig, undefined, "no effort configured: none sent");
});

test("a request grows only at its end, so the one before is a prefix of it (what the implicit cache matches)", () => {
  const llm = client(async () => answer([]));
  const conversation: ConversationItem[] = [{ type: "user", text: "Goal" }];
  const bodies: string[] = [];
  const turn = (parts: Part[], results: ConversationItem[]): void => {
    bodies.push(JSON.stringify(llm.buildRequest({ system: "SYSTEM", tools: TOOLS, items: conversation }).contents));
    conversation.push(...fromParts(parts), ...results);
  };
  turn([thought, call], [{ type: "tool_result", callId: "fc_1", output: "ok" }]);
  turn([text], [{ type: "user", text: "Call a tool." }]);
  turn([second], [{ type: "tool_result", callId: "fc_2", output: "view", images: [{ pngBase64: PNG }] }, { type: "user", text: "hi" }]);
  turn([text], []);
  for (let i = 1; i < bodies.length; i++) assert.ok(bodies[i].startsWith(bodies[i - 1].slice(0, -1)), `request ${i + 1} does not start with request ${i}`);
});

test("cut-off, blocked and refused answers are flagged; errors say what the retry needs, never the key", async () => {
  const cut = await ask(client(async () => answer([text], { candidates: [{ content: { role: "model", parts: [text] }, finishReason: "MAX_TOKENS" as never }] })));
  assert.equal(cut.incomplete, "max_output_tokens");
  const odd = await ask(client(async () => answer([], { candidates: [{ content: { role: "model", parts: [] }, finishReason: "MALFORMED_FUNCTION_CALL" as never }] })));
  assert.equal(odd.incomplete, "malformed_function_call");
  const blocked = await ask(client(async () => ({ promptFeedback: { blockReason: "SAFETY" } }) as GenerateContentResponse));
  assert.deepEqual([blocked.items, blocked.incomplete], [[], "blocked: SAFETY"]);
  await assert.rejects(ask(client(async () => ({}) as GenerateContentResponse)), /Gemini response failed: no answer/);
  await assert.rejects(
    ask(client(async () => {
      throw new ApiError({ status: 503, message: `UNAVAILABLE for key=${KEY}` });
    })),
    (e: unknown) => e instanceof Error && /Gemini request failed: 503 /.test(e.message) && !e.message.includes(KEY) && transientLlmError(e)
  );
  await assert.rejects(
    ask(client(async () => {
      throw new ApiError({ status: 400, message: "Function call is missing a thought_signature" });
    })),
    (e: unknown) => e instanceof Error && /Gemini request failed: 400 /.test(e.message) && !transientLlmError(e)
  );
});

test("a client needs a key; every effort has its thinking level", () => {
  assert.throws(() => new GeminiClient({ apiKey: "", model: "gemini-3.8-flash" }), /needs an API key/);
  const level = (reasoningEffort: "none" | "low" | "medium" | "high" | "xhigh" | "max") =>
    client(async () => answer([]), { reasoningEffort }).buildRequest({ system: "S", tools: [], items: [] }).config?.thinkingConfig?.thinkingLevel;
  assert.deepEqual((["none", "low", "medium", "high", "xhigh", "max"] as const).map(level), ["MINIMAL", "LOW", "MEDIUM", "HIGH", "XHIGH", "XHIGH"]);
});
