import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { loadBrainConfig } from "./config";

test("the brain needs an API key and says so without echoing anything", () => {
  assert.throws(() => loadBrainConfig({}), /^Error: brain agent needs OPENAI_API_KEY in \.env$/);
  assert.throws(() => loadBrainConfig({ OPENAI_API_KEY: "   " }), /needs OPENAI_API_KEY/);
});

test("llm1: BRAIN_PROVIDER picks the provider, its key and its default model; OpenAI unless set", () => {
  assert.equal(loadBrainConfig({ OPENAI_API_KEY: "sk-test-key" }).provider, "openai");
  assert.equal(loadBrainConfig({ OPENAI_API_KEY: "sk-test-key", BRAIN_PROVIDER: " OpenAI " }).provider, "openai");
  const claude = loadBrainConfig({ BRAIN_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-test", OPENAI_API_KEY: "sk-other" });
  assert.equal(claude.provider, "anthropic");
  assert.equal(claude.apiKey, "sk-ant-test", "the provider's own key, never another's");
  assert.equal(claude.model, "claude-opus-5-5");
  assert.equal(claude.plannerModel, "claude-opus-5-5");
  assert.equal(loadBrainConfig({ BRAIN_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-test", BRAIN_MODEL: "claude-haiku-5-5" }).model, "claude-haiku-5-5");
  assert.throws(() => loadBrainConfig({ BRAIN_PROVIDER: "anthropic", OPENAI_API_KEY: "sk-test-key" }), /^Error: brain agent needs ANTHROPIC_API_KEY in \.env \(BRAIN_PROVIDER=anthropic\)$/);
  const noFile = path.join(os.tmpdir(), "mc-no-such-dir", "llm-providers.json");
  assert.throws(() => loadBrainConfig({ BRAIN_PROVIDER: "mistral", OPENAI_API_KEY: "sk-test-key", BRAIN_PROVIDERS_FILE: noFile }), /BRAIN_PROVIDER must be one of openai, anthropic, gemini, openrouter, compatible, an entry of .*llm-providers\.json \(there is no such file\) or empty, got "mistral"/);
  // Claude always thinks: no effort none, for the working model nor the planning step.
  assert.throws(() => loadBrainConfig({ BRAIN_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-test", BRAIN_REASONING_EFFORT: "none" }), /BRAIN_REASONING_EFFORT none is not available with BRAIN_PROVIDER=anthropic/);
  assert.throws(() => loadBrainConfig({ BRAIN_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-test", BRAIN_PLANNER_REASONING_EFFORT: "none" }), /BRAIN_PLANNER_REASONING_EFFORT none/);
  assert.equal(loadBrainConfig({ BRAIN_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-test", BRAIN_REASONING_EFFORT: "xhigh" }).reasoningEffort, "xhigh");
  // A model left in .env for the other provider is named at start.
  assert.throws(() => loadBrainConfig({ BRAIN_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-test", BRAIN_MODEL: "gpt-6-luna" }), /^Error: BRAIN_MODEL "gpt-6-luna" is an OpenAI model, but BRAIN_PROVIDER is anthropic/);
  assert.throws(() => loadBrainConfig({ BRAIN_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-test", BRAIN_PLANNER_MODEL: "gpt-6.1-sol" }), /BRAIN_PLANNER_MODEL "gpt-6.1-sol" is an OpenAI model/);
  assert.throws(() => loadBrainConfig({ OPENAI_API_KEY: "sk-test-key", BRAIN_MODEL: "claude-haiku-5-5" }), /BRAIN_MODEL "claude-haiku-5-5" is a Claude model, but BRAIN_PROVIDER is openai/);
});

test("llm3: gemini takes GEMINI_API_KEY and defaults to gemini-3.8-flash; a model of another family is named at start", () => {
  const gemini = loadBrainConfig({ BRAIN_PROVIDER: "gemini", GEMINI_API_KEY: "AIza-test" });
  assert.deepEqual([gemini.provider, gemini.apiKey, gemini.model], ["gemini", "AIza-test", "gemini-3.8-flash"]);
  assert.equal(loadBrainConfig({ BRAIN_PROVIDER: "gemini", GEMINI_API_KEY: "k", BRAIN_REASONING_EFFORT: "none" }).reasoningEffort, "none", "none is Gemini's MINIMAL");
  assert.throws(() => loadBrainConfig({ BRAIN_PROVIDER: "gemini" }), /needs GEMINI_API_KEY in \.env \(BRAIN_PROVIDER=gemini\)/);
  assert.throws(() => loadBrainConfig({ BRAIN_PROVIDER: "gemini", GEMINI_API_KEY: "k", BRAIN_MODEL: "gpt-6-luna" }), /BRAIN_MODEL "gpt-6-luna" is an OpenAI model, but BRAIN_PROVIDER is gemini/);
  assert.throws(() => loadBrainConfig({ OPENAI_API_KEY: "k", BRAIN_MODEL: "gemini-3.8-flash" }), /is a Gemini model, but BRAIN_PROVIDER is openai/);
  assert.throws(() => loadBrainConfig({ BRAIN_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "k", BRAIN_MODEL: "gemini-3.8-flash" }), /is a Gemini model, but BRAIN_PROVIDER is anthropic/);
  assert.equal(loadBrainConfig({ BRAIN_PROVIDER: "openrouter", OPENROUTER_API_KEY: "k", BRAIN_MODEL: "gemini-3.8-flash" }).model, "gemini-3.8-flash", "OpenRouter takes any name");
});

test("llm2: openrouter needs its key and a model; compatible a base URL and a model, a key only if the server wants one", () => {
  const router = loadBrainConfig({ BRAIN_PROVIDER: "openrouter", OPENROUTER_API_KEY: "sk-or-test", BRAIN_MODEL: "anthropic/claude-haiku-5-5", OPENAI_API_KEY: "sk-other" });
  assert.deepEqual([router.provider, router.apiKey, router.model, router.plannerModel, router.baseUrl], ["openrouter", "sk-or-test", "anthropic/claude-haiku-5-5", "anthropic/claude-haiku-5-5", undefined]);
  assert.throws(() => loadBrainConfig({ BRAIN_PROVIDER: "openrouter", BRAIN_MODEL: "x/y" }), /needs OPENROUTER_API_KEY in \.env \(BRAIN_PROVIDER=openrouter\)/);
  assert.throws(() => loadBrainConfig({ BRAIN_PROVIDER: "openrouter", OPENROUTER_API_KEY: "sk-or-test" }), /BRAIN_PROVIDER=openrouter needs BRAIN_MODEL: an OpenRouter model id/);
  // Any model name goes there: OpenRouter's ids name OpenAI and Claude models too.
  assert.equal(loadBrainConfig({ BRAIN_PROVIDER: "openrouter", OPENROUTER_API_KEY: "k", BRAIN_MODEL: "openai/gpt-6-luna", BRAIN_REASONING_EFFORT: "none" }).reasoningEffort, "none");

  const local = loadBrainConfig({ BRAIN_PROVIDER: "compatible", BRAIN_BASE_URL: "http://127.0.0.1:11434/v1", BRAIN_MODEL: "gemma4:26b" });
  assert.deepEqual([local.provider, local.apiKey, local.baseUrl, local.model], ["compatible", "", "http://127.0.0.1:11434/v1", "gemma4:26b"]);
  assert.equal(loadBrainConfig({ BRAIN_PROVIDER: "compatible", BRAIN_BASE_URL: "https://api.example.com/v1", BRAIN_API_KEY: "sk-x", BRAIN_MODEL: "m" }).apiKey, "sk-x");
  assert.throws(() => loadBrainConfig({ BRAIN_PROVIDER: "compatible", BRAIN_MODEL: "m" }), /needs BRAIN_BASE_URL/);
  assert.throws(() => loadBrainConfig({ BRAIN_PROVIDER: "compatible", BRAIN_BASE_URL: "localhost:11434", BRAIN_MODEL: "m" }), /BRAIN_BASE_URL must be an http\(s\) address/);
  assert.throws(() => loadBrainConfig({ BRAIN_PROVIDER: "compatible", BRAIN_BASE_URL: "http://127.0.0.1:11434/v1" }), /needs BRAIN_MODEL: the server's model name/);
});

test("model and reasoning effort default to gpt-6-luna and the model's own default", () => {
  const config = loadBrainConfig({ OPENAI_API_KEY: "sk-test-key" });
  assert.equal(config.model, "gpt-6-luna");
  assert.equal(config.reasoningEffort, undefined);
  assert.equal("reasoningEffort" in config, false);
});

test("BRAIN_MODEL and BRAIN_REASONING_EFFORT are read and checked", () => {
  const config = loadBrainConfig({ OPENAI_API_KEY: "sk-test-key", BRAIN_MODEL: "gpt-6.1-sol", BRAIN_REASONING_EFFORT: "High" });
  assert.equal(config.model, "gpt-6.1-sol");
  assert.equal(config.reasoningEffort, "high");
  assert.throws(
    () => loadBrainConfig({ OPENAI_API_KEY: "sk-secret-value", BRAIN_REASONING_EFFORT: "minimal" }),
    (error: unknown) => error instanceof Error && /must be one of none, low, medium, high, xhigh, max/.test(error.message) && !error.message.includes("sk-secret-value")
  );
});

test("memory directory and compaction threshold have defaults and can be set", () => {
  const defaults = loadBrainConfig({ OPENAI_API_KEY: "sk-test-key" });
  assert.match(defaults.memoryDir, /[\\/]memory$/);
  assert.equal(defaults.compactAtInputTokens, 100000);
  const set = loadBrainConfig({ OPENAI_API_KEY: "sk-test-key", BRAIN_MEMORY_DIR: "/tmp/mc-mem", BRAIN_COMPACT_AT_TOKENS: "0" });
  // Resolved as the code does: on Windows "/tmp/mc-mem" is C:\tmp\mc-mem (w0).
  assert.equal(set.memoryDir, path.resolve("/tmp/mc-mem"));
  assert.equal(set.compactAtInputTokens, 0);
  assert.throws(() => loadBrainConfig({ OPENAI_API_KEY: "sk-test-key", BRAIN_COMPACT_AT_TOKENS: "lots" }), /BRAIN_COMPACT_AT_TOKENS must be a whole number/);
});

test("one Ctrl-C that arrives twice stops the agent once; a later one quits at once", async () => {
  const { onInterrupt } = await import("./cli");
  let t = 0;
  let stops = 0;
  let quits = 0;
  const handler = onInterrupt(() => (stops += 1), () => t, () => (quits += 1));
  handler();
  t = 33;
  handler();
  assert.deepEqual([stops, quits], [1, 0], "npm's and tsx's copies of the same Ctrl-C");
  t = 5000;
  handler();
  assert.deepEqual([stops, quits], [1, 1]);
});

test("the idle shelter is on unless BRAIN_IDLE_SHELTER=off", () => {
  assert.equal(loadBrainConfig({ OPENAI_API_KEY: "sk-test-key" }).idleShelter, true);
  assert.equal(loadBrainConfig({ OPENAI_API_KEY: "sk-test-key", BRAIN_IDLE_SHELTER: "on" }).idleShelter, true);
  assert.equal(loadBrainConfig({ OPENAI_API_KEY: "sk-test-key", BRAIN_IDLE_SHELTER: "OFF" }).idleShelter, false);
  assert.throws(() => loadBrainConfig({ OPENAI_API_KEY: "sk-test-key", BRAIN_IDLE_SHELTER: "maybe" }), /BRAIN_IDLE_SHELTER must be on or off/);
});

test("BRAIN_TEAM names the team's other agents as BRAIN_OWNERS names owners; default none", () => {
  assert.deepEqual(loadBrainConfig({ OPENAI_API_KEY: "sk-test-key" }).teammates, []);
  assert.deepEqual(loadBrainConfig({ OPENAI_API_KEY: "sk-test-key", BRAIN_TEAM: "Alex, Sam Sam" }).teammates, ["Alex", "Sam"]);
  assert.throws(() => loadBrainConfig({ OPENAI_API_KEY: "sk-test-key", BRAIN_TEAM: "not-a-name" }), /is not a player name/);
});

test("a bad name says where it came from: --bot, --teammate, --owner or BRAIN_TEAM, not always BRAIN_OWNERS", async () => {
  const { parseOwners } = await import("./config");
  assert.throws(() => parseOwners("Alex,not-a-name", "--bot"), /^Error: --bot: "not-a-name" is not a player name/);
  assert.throws(() => loadBrainConfig({ OPENAI_API_KEY: "sk-test-key", BRAIN_TEAM: "bad-name" }), /^Error: BRAIN_TEAM: "bad-name"/);
  assert.throws(() => loadBrainConfig({ OPENAI_API_KEY: "sk-test-key", BRAIN_OWNERS: "bad-name" }), /^Error: BRAIN_OWNERS: "bad-name"/);
});

test("--resume and --goal with several bots: every bot's queue is resumed, and a goal for a team goes on its board", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { resumeQueues, placeGoal } = await import("./cli");
  const { TaskQueue } = await import("./tasks/queue");
  const { TeamBoard } = await import("./team/board");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-cli-test-"));
  const alex = TaskQueue.open(root, "w", "Alex");
  const sam = TaskQueue.open(root, "w", "Sam");
  // Only Sam has a task a limit stopped: before, --resume looked at the first bot alone and said "Nothing to resume".
  const { task } = sam.add({ goal: "Smelt 8 iron.", by: "cli" });
  sam.update(task.id, (t) => {
    t.state = "stopped";
  });
  const board = TeamBoard.open(root, "w");
  assert.deepEqual(resumeQueues([alex, sam], board), { back: 1, open: true });
  assert.equal(sam.list()[0].state, "waiting");
  assert.deepEqual(resumeQueues([TaskQueue.open(root, "w", "Nobody")], null), { back: 0, open: false });
  // A goal for a team: on the board, for whichever is free; for one bot: first in its queue.
  assert.match(placeGoal("Put 2 stone pickaxes into the chest.", "cli", [alex, sam], board), /^Goal on the team's board: .* \(b1\); the first agent that is free takes it\.$/);
  assert.equal(alex.list().length, 0, "not in the first bot's queue");
  assert.match(placeGoal("Obtain a diamond.", "cli", [alex], null), /^Goal added first: Obtain a diamond\./);
  assert.equal(alex.list()[0].priority, "urgent");
});

test("llm4: BRAIN_PROVIDER names an entry of the providers file: its format, address, key variable and model; a built-in name never reads the file", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-brain-providers-"));
  const file = path.join(dir, "llm-providers.json");
  fs.writeFileSync(file, JSON.stringify({
    providers: {
      vllm: { format: "chat", baseUrl: "http://127.0.0.1:8000/v1", model: "qwen3-32b" },
      deepseek: { format: "anthropic", baseUrl: "https://api.deepseek.com/anthropic", keyVariable: "DEEPSEEK_API_KEY", model: "deepseek-chat" },
      proxy: { format: "responses", baseUrl: "https://proxy.example.com/v1", keyVariable: "PROXY_KEY" }
    }
  }));
  const at = { BRAIN_PROVIDERS_FILE: file };
  const vllm = loadBrainConfig({ ...at, BRAIN_PROVIDER: "vllm", OPENAI_API_KEY: "sk-other" });
  assert.deepEqual([vllm.provider, vllm.custom?.format, vllm.custom?.baseUrl, vllm.apiKey, vllm.model, vllm.plannerModel, vllm.baseUrl], ["vllm", "chat", "http://127.0.0.1:8000/v1", "", "qwen3-32b", "qwen3-32b", undefined]);
  // The entry's key variable, never another provider's key; the name as BRAIN_PROVIDER says it, in any case.
  assert.throws(() => loadBrainConfig({ ...at, BRAIN_PROVIDER: "DeepSeek", ANTHROPIC_API_KEY: "sk-ant-other" }), (e: unknown) => e instanceof Error && e.message === `brain agent needs DEEPSEEK_API_KEY in .env (BRAIN_PROVIDER=deepseek, from ${file})`);
  const deepseek = loadBrainConfig({ ...at, BRAIN_PROVIDER: "DeepSeek", DEEPSEEK_API_KEY: "sk-ds-test" });
  assert.deepEqual([deepseek.provider, deepseek.apiKey, deepseek.model], ["deepseek", "sk-ds-test", "deepseek-chat"]);
  // Any model name: the entry's server decides what it serves.
  assert.equal(loadBrainConfig({ ...at, BRAIN_PROVIDER: "deepseek", DEEPSEEK_API_KEY: "k", BRAIN_MODEL: "claude-haiku-5-5", BRAIN_PLANNER_MODEL: "gpt-6-luna" }).model, "claude-haiku-5-5");
  assert.throws(() => loadBrainConfig({ ...at, BRAIN_PROVIDER: "proxy", PROXY_KEY: "k" }), (e: unknown) => e instanceof Error && e.message === `BRAIN_PROVIDER=proxy needs BRAIN_MODEL or a "model" in its entry in ${file}`);
  assert.equal(loadBrainConfig({ ...at, BRAIN_PROVIDER: "proxy", PROXY_KEY: "k", BRAIN_MODEL: "gpt-6-luna", BRAIN_REASONING_EFFORT: "none" }).reasoningEffort, "none");
  // Anthropic's format always thinks.
  assert.throws(() => loadBrainConfig({ ...at, BRAIN_PROVIDER: "deepseek", DEEPSEEK_API_KEY: "k", BRAIN_REASONING_EFFORT: "none" }), /BRAIN_REASONING_EFFORT none is not available with BRAIN_PROVIDER=deepseek: Anthropic's format/);
  assert.throws(() => loadBrainConfig({ ...at, BRAIN_PROVIDER: "groq" }), (e: unknown) => e instanceof Error && e.message.includes(`one of ${file}'s entries (vllm, deepseek, proxy) or empty, got "groq"`));
  // A file with no entries, or a broken one, matters only to a name that is no built-in provider.
  const broken = path.join(dir, "broken.json");
  fs.writeFileSync(broken, "{ not json");
  assert.equal(loadBrainConfig({ BRAIN_PROVIDERS_FILE: broken, OPENAI_API_KEY: "sk-test-key" }).provider, "openai");
  assert.equal(loadBrainConfig({ BRAIN_PROVIDERS_FILE: broken, BRAIN_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "k" }).custom, undefined);
  assert.throws(() => loadBrainConfig({ BRAIN_PROVIDERS_FILE: broken, BRAIN_PROVIDER: "vllm" }), /broken\.json: not JSON/);
  const empty = path.join(dir, "empty.json");
  fs.writeFileSync(empty, JSON.stringify({ providers: {} }));
  assert.throws(() => loadBrainConfig({ BRAIN_PROVIDERS_FILE: empty, BRAIN_PROVIDER: "vllm" }), /an entry of .*empty\.json \(it has none\)/);
});
