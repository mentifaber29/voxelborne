import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { loadBrainConfig } from "../config";
import { plannerClient } from "../spawn/plannerClient";
import { AnthropicClient } from "./anthropicClient";
import { ChatClient } from "./chatClient";
import { GeminiClient } from "./geminiClient";
import { brainClient, llmClient } from "./clients";
import { OpenAiClient } from "./openaiClient";

test("llm1: BRAIN_PROVIDER's client for the working model; OpenAI's with the options of before", () => {
  const openai = brainClient(loadBrainConfig({ OPENAI_API_KEY: "sk-test-key", BRAIN_REASONING_EFFORT: "low" }));
  assert.ok(openai instanceof OpenAiClient);
  assert.equal(openai.name, "openai:gpt-6-luna");
  // The very request a client made as before (cli.ts and brainAgent.ts until llm1) builds.
  const before = new OpenAiClient({ apiKey: "sk-test-key", model: "gpt-6-luna", reasoningEffort: "low" });
  const request = { system: "S", tools: [], items: [{ type: "user" as const, text: "hi" }], cacheKey: "k" };
  assert.equal(JSON.stringify(openai.buildRequest(request)), JSON.stringify(before.buildRequest(request)));

  const claude = brainClient(loadBrainConfig({ BRAIN_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-test", BRAIN_MODEL: "claude-haiku-5-5", BRAIN_REASONING_EFFORT: "low" }));
  assert.ok(claude instanceof AnthropicClient);
  assert.equal(claude.name, "anthropic:claude-haiku-5-5");
  assert.deepEqual(claude.buildRequest(request).output_config, { effort: "low" });
  assert.equal(llmClient({ provider: "anthropic", apiKey: "sk-ant-test" }, "claude-sonnet-5-5").name, "anthropic:claude-sonnet-5-5");
});

test("llm2: openrouter and compatible get the Chat Completions client at their address", () => {
  const router = brainClient(loadBrainConfig({ BRAIN_PROVIDER: "openrouter", OPENROUTER_API_KEY: "sk-or-test", BRAIN_MODEL: "anthropic/claude-haiku-5-5" }));
  assert.ok(router instanceof ChatClient);
  assert.equal(router.name, "openrouter:anthropic/claude-haiku-5-5");
  assert.deepEqual(router.buildRequest({ system: "S", tools: [], items: [], cacheKey: "k" }).cache_control, { type: "ephemeral" });
  const local = brainClient(loadBrainConfig({ BRAIN_PROVIDER: "compatible", BRAIN_BASE_URL: "http://127.0.0.1:11434/v1", BRAIN_MODEL: "gemma4:26b" }));
  assert.ok(local instanceof ChatClient);
  assert.equal(local.name, "compatible:gemma4:26b");
  // llm4: OpenRouter's cost and a local server's 0 need no price; a server elsewhere does.
  assert.deepEqual([router.selfPriced, local.selfPriced], [true, true]);
  assert.equal(new ChatClient({ provider: "compatible", baseURL: "https://api.example.com/v1", apiKey: "k", model: "m" }).selfPriced, false);
});

test("llm1: the planning step's own model is on the same provider", () => {
  assert.equal(plannerClient({ BRAIN_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-test", BRAIN_MODEL: "claude-haiku-5-5", BRAIN_PLANNER_MODEL: "claude-opus-5-5" })?.name, "anthropic:claude-opus-5-5");
  assert.equal(plannerClient({ BRAIN_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-test" }), null, "the same model: the root's client");
  assert.equal(plannerClient({ OPENAI_API_KEY: "sk-test-key", BRAIN_PLANNER_MODEL: "gpt-6.1-sol" })?.name, "openai:gpt-6.1-sol");
});

test("llm3: gemini gets the Gemini client", () => {
  const gemini = brainClient(loadBrainConfig({ BRAIN_PROVIDER: "gemini", GEMINI_API_KEY: "AIza-test", BRAIN_REASONING_EFFORT: "high" }));
  assert.ok(gemini instanceof GeminiClient);
  assert.equal(gemini.name, "gemini:gemini-3.8-flash");
  assert.deepEqual(gemini.buildRequest({ system: "S", tools: [], items: [] }).config?.thinkingConfig, { thinkingLevel: "HIGH" });
});

test("llm4: an entry of the providers file gets its format's client, for the working model and the planning step", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-brain-clients-"));
  const file = path.join(dir, "llm-providers.json");
  fs.writeFileSync(file, JSON.stringify({ providers: { deepseek: { format: "anthropic", baseUrl: "https://api.deepseek.com/anthropic", keyVariable: "DEEPSEEK_API_KEY", model: "deepseek-chat" } } }));
  const env = { BRAIN_PROVIDERS_FILE: file, BRAIN_PROVIDER: "deepseek", DEEPSEEK_API_KEY: "sk-ds-test" };
  const client = brainClient(loadBrainConfig(env));
  assert.equal(client.name, "deepseek:deepseek-chat");
  assert.equal(client.selfPriced, undefined, "no price in the entry and not this machine: the settings price it");
  assert.equal(plannerClient({ ...env, BRAIN_PLANNER_MODEL: "deepseek-reasoner" })?.name, "deepseek:deepseek-reasoner");
  // The OpenAI built-in client is the very one of before (its requests are pinned in openaiRequests.test.ts).
  assert.ok(brainClient(loadBrainConfig({ BRAIN_PROVIDERS_FILE: file, OPENAI_API_KEY: "sk-test-key" })) instanceof OpenAiClient);
});
