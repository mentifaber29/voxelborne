import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import type { ResponseOutputItem } from "openai/resources/responses/responses";
import { OpenAiClient, fromOutput, type OpenAiClientOptions } from "./openaiClient";
import type { ConversationItem, LlmRequest, ToolDefinition } from "./types";

/**
 * llm1: the OpenAI requests pinned byte for byte. Eval runs are compared across rounds, and the
 * prompt cache matches on bytes, so a change to how the OpenAI client builds a request must be
 * meant. The file beside this test was written from the client as it was before other providers
 * came (7b40eb1). Only when a change is intended: SNAPSHOT_UPDATE=1 rewrites it, and the record says why.
 */

const SNAPSHOT = path.join(__dirname, "openaiRequests.snapshot.json");

const TOOLS: ToolDefinition[] = [
  {
    name: "run_program",
    description: "Runs a program.",
    parameters: {
      type: "object",
      properties: { code: { type: "string" }, timeout_seconds: { type: ["number", "null"] } },
      required: ["code", "timeout_seconds"],
      additionalProperties: false
    }
  },
  {
    name: "look",
    description: "Looks around.",
    parameters: { type: "object", properties: { direction: { type: "string", enum: ["north", "east", "south", "west"] } }, required: ["direction"], additionalProperties: false }
  }
];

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
const lookItem: ResponseOutputItem = { type: "function_call", id: "fc_2", call_id: "call_look", name: "look", arguments: '{"direction":"north"}', status: "completed" };

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const conversation: ConversationItem[] = [
  { type: "user", text: "Goal: get a log", images: [{ pngBase64: PNG }, { pngBase64: PNG, detail: "high" }] },
  ...fromOutput([reasoningItem, messageItem, callItem]),
  { type: "tool_result", callId: "call_abc", output: "status: ok" },
  ...fromOutput([lookItem]),
  { type: "tool_result", callId: "call_look", output: "a view north", images: [{ pngBase64: PNG }] },
  { type: "opaque", raw: { provider: "fake", item: { anything: true } } },
  { type: "tool_call", callId: "call_x", name: "observe", arguments: "{}" },
  { type: "tool_result", callId: "call_x", output: "" },
  { type: "assistant_text", text: "plain" },
  { type: "user", text: "Summarise." }
];

interface Case {
  name: string;
  options: Partial<OpenAiClientOptions>;
  request: LlmRequest;
}

const CASES: Case[] = [
  { name: "first turn, no effort", options: {}, request: { system: "SYSTEM", tools: TOOLS, items: [{ type: "user", text: "hi" }], cacheKey: "mc-agent-1" } },
  { name: "whole conversation, text only", options: { reasoningEffort: "medium" }, request: { system: "SYSTEM", tools: TOOLS, items: conversation, cacheKey: "mc-agent-1-2", toolChoice: "none" } },
  { name: "save step, several calls", options: { reasoningEffort: "high", reasoningSummary: "auto", maxOutputTokens: 9000 }, request: { system: "SYSTEM", tools: TOOLS, items: conversation, parallelToolCalls: true } },
  { name: "no tools, no key", options: { reasoningEffort: "none" }, request: { system: "PLANNER", tools: [], items: [{ type: "user", text: "plan" }] } }
];

function requests(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of CASES) {
    const llm = new OpenAiClient({ apiKey: "sk-test-0123456789abcdef", model: "gpt-6-luna", create: async () => { throw new Error("not sent"); }, ...c.options });
    // The exact text of the body, key order included: what goes over the wire.
    out[c.name] = JSON.stringify(llm.buildRequest(c.request));
  }
  return out;
}

test("OpenAI requests stay byte for byte as they were before other providers", () => {
  const now = requests();
  if (process.env.SNAPSHOT_UPDATE === "1") fs.writeFileSync(SNAPSHOT, `${JSON.stringify(now, null, 2)}\n`);
  const pinned = JSON.parse(fs.readFileSync(SNAPSHOT, "utf8")) as Record<string, string>;
  assert.deepEqual(Object.keys(now), Object.keys(pinned));
  for (const name of Object.keys(pinned)) assert.equal(now[name], pinned[name], `the request "${name}" changed`);
});
