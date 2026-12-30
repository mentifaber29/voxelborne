// The owner's budget: counted over every model call and every agent process, a hard limit the
// loop ends a task at, changed in the settings file while the agents run.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Brain } from "../brain/loop";
import { FakeLlmClient, callTool } from "../brain/llm/fakeClient";
import { transientLlmError } from "../brain/llm/retry";
import type { LlmClient } from "../brain/llm/types";
import { fakeBody } from "../brain/testing/fakeBody";
import { Budget, BudgetSpentError, LEDGER_FILE_NAME, budgetedClient, costOf, modelName } from "./budget";
import { defaultSettings, saveSettings } from "./settings";

const tempRoot = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "mc-control-budget-"));

function withLimits(root: string, budget: { maxTokens: number | null; maxDollars: number | null }, prices?: Record<string, { input: number; cachedInput: number; output: number }>): void {
  saveSettings(root, { ...defaultSettings(), budget, ...(prices ? { prices } : {}) });
}

test("a call costs its uncached input, its cached input and its output at the model's price", () => {
  const price = { input: 2, cachedInput: 0.1, output: 10 };
  // 1,000,000 in of which 400,000 cached, 100,000 out: 0.6 * 2 + 0.4 * 0.1 + 0.1 * 10 = 2.24
  assert.equal(costOf(price, { inputTokens: 1_000_000, cachedInputTokens: 400_000, outputTokens: 100_000 })?.toFixed(6), "2.240000");
  assert.equal(costOf(null, { inputTokens: 10, cachedInputTokens: 0, outputTokens: 1 }), null);
  assert.equal(modelName("openai:gpt-6-luna"), "gpt-6-luna");
  assert.equal(modelName("gpt-6.1-sol"), "gpt-6.1-sol");
});

test("llm1: tokens written to the cache cost their own price; without one they cost as input, as before", () => {
  const usage = { inputTokens: 1_000_000, cachedInputTokens: 400_000, cacheWriteTokens: 500_000, outputTokens: 100_000 };
  // 0.1 * 2 + 0.4 * 0.1 + 0.5 * 2.5 + 0.1 * 10 = 2.49
  assert.equal(costOf({ input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 }, usage)?.toFixed(6), "2.490000");
  // No write price: the same dollars as a call that reported no write.
  assert.equal(costOf({ input: 2, cachedInput: 0.1, output: 10 }, usage)?.toFixed(6), "2.240000");
  // More writes reported than uncached input (never seen): no more than the uncached input is a write.
  assert.equal(costOf({ input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 0 }, { inputTokens: 1_000_000, cachedInputTokens: 900_000, cacheWriteTokens: 500_000, outputTokens: 0 })?.toFixed(6), "0.340000");
});

test("llm2: what the provider says a call cost counts, with or without a price", () => {
  const usage = { inputTokens: 10_000, cachedInputTokens: 9_000, outputTokens: 100 };
  assert.equal(costOf(null, { ...usage, costDollars: 0.0042 }), 0.0042, "OpenRouter's cost without a price in the table");
  assert.equal(costOf({ input: 2, cachedInput: 0.1, output: 10 }, { ...usage, costDollars: 0 }), 0, "a local server's 0 over a price");
  const root = tempRoot();
  const budget = new Budget({ root });
  budget.record("openrouter:anthropic/claude-haiku-5-5", { ...usage, costDollars: 0.0042 });
  budget.record("compatible:gemma4:26b", { ...usage, costDollars: 0 });
  const view = budget.view();
  assert.equal(view.spent.byModel["anthropic/claude-haiku-5-5"].dollars, 0.0042);
  assert.equal(view.spent.byModel["gemma4:26b"].dollars, 0);
  assert.equal(view.spent.unpricedTokens, 0);
});

test("llm5: a call whose prompt is over 100,000 tokens costs the model's prices for a long prompt, where it has them", () => {
  const haiku = defaultSettings().prices["claude-haiku-5-5"];
  assert.deepEqual(haiku.long, { input: 0.5, cachedInput: 0.05, cacheWrite: 0.625, output: 2.5 }, "five times each of the four");
  // The prompt is all the input tokens, the cached ones too: 100,001 of which 90,000 read from the cache and 6,000 written.
  const long = { inputTokens: 100_001, cachedInputTokens: 90_000, cacheWriteTokens: 6_000, outputTokens: 1_000 };
  // (4,001 * 0.5 + 90,000 * 0.05 + 6,000 * 0.625 + 1,000 * 2.5) per million
  assert.equal(costOf(haiku, long)?.toFixed(8), "0.01275050");
  // At 100,000 the short prompt's prices still: (4,000 * 0.1 + 90,000 * 0.01 + 6,000 * 0.125 + 1,000 * 0.5) per million.
  assert.equal(costOf(haiku, { ...long, inputTokens: 100_000 })?.toFixed(8), "0.00255000");
  // A model with no such prices is reckoned as before, however long the prompt.
  assert.equal(costOf({ input: 2, cachedInput: 0.1, output: 10 }, { inputTokens: 1_000_000, cachedInputTokens: 400_000, outputTokens: 100_000 })?.toFixed(6), "2.240000");
  // What the provider says a call cost still counts first (llm2).
  assert.equal(costOf(haiku, { ...long, costDollars: 0.5 }), 0.5);

  // The ledger: each call by its own prompt, so two calls of one model can be at two prices.
  const budget = new Budget({ root: tempRoot() });
  budget.record("anthropic:claude-haiku-5-5", long);
  budget.record("anthropic:claude-haiku-5-5", { ...long, inputTokens: 100_000 });
  assert.equal(budget.view().spent.byModel["claude-haiku-5-5"].dollars?.toFixed(8), "0.01530050");
});

test("llm5: the three newer Claude models have a price, so a dollar limit counts their calls", () => {
  const prices = defaultSettings().prices;
  assert.deepEqual(prices["claude-fable-5-2"], { input: 8, cachedInput: 0.2, cacheWrite: 10, output: 40 });
  assert.deepEqual(prices["claude-opus-5-6"], prices["claude-opus-5-5"]);
  assert.deepEqual(prices["claude-sonnet-5-6"], prices["claude-sonnet-5-5"]);
  const root = tempRoot();
  withLimits(root, { maxTokens: null, maxDollars: 1 });
  const budget = new Budget({ root });
  for (const model of ["claude-fable-5-2", "claude-opus-5-6", "claude-sonnet-5-6"]) budget.record(`anthropic:${model}`, { inputTokens: 1_000, cachedInputTokens: 0, outputTokens: 100 });
  assert.deepEqual(budget.unpricedModels(), []);
  assert.equal(budget.view().spent.unpricedTokens, 0);
});

test("llm1: the ledger keeps the written tokens by model, only once a call reported some", () => {
  const root = tempRoot();
  const budget = new Budget({ root });
  budget.record("openai:gpt-6-luna", { inputTokens: 10_000, cachedInputTokens: 9_000, outputTokens: 100 });
  budget.record("anthropic:claude-haiku-5-5", { inputTokens: 20_000, cachedInputTokens: 15_000, cacheWriteTokens: 4_000, outputTokens: 200 });
  budget.record("anthropic:claude-haiku-5-5", { inputTokens: 21_000, cachedInputTokens: 19_000, cacheWriteTokens: 1_500, outputTokens: 300 });
  const view = budget.view();
  assert.equal(view.spent.byModel["gpt-6-luna"].cacheWriteTokens, undefined, "a ledger row of before keeps its shape");
  assert.equal(view.spent.byModel["claude-haiku-5-5"].cacheWriteTokens, 5_500);
  // Haiku 5.5 at its default price: (1,000 + 500) * 0.1 + 34,000 * 0.01 + 5,500 * 0.125 + 500 * 0.5, per million
  assert.equal(view.spent.byModel["claude-haiku-5-5"].dollars?.toFixed(8), "0.00142750");
  const reread = JSON.parse(fs.readFileSync(path.join(root, LEDGER_FILE_NAME), "utf8")) as { byModel: Record<string, { cacheWriteTokens?: number }> };
  assert.equal(reread.byModel["claude-haiku-5-5"].cacheWriteTokens, 5_500);
});

test("usage is counted by model, a model without a price in tokens only", () => {
  const root = tempRoot();
  const budget = new Budget({ root });
  budget.record("openai:gpt-6-luna", { inputTokens: 100_000, cachedInputTokens: 90_000, outputTokens: 2_000 });
  budget.record("openai:gpt-6-luna", { inputTokens: 50_000, cachedInputTokens: 0, outputTokens: 1_000 });
  budget.record("openai:gpt-x", { inputTokens: 1_000, cachedInputTokens: 0, outputTokens: 10 });
  const view = budget.view();
  assert.equal(view.spent.tokens, 100_000 + 2_000 + 50_000 + 1_000 + 1_010);
  assert.equal(view.spent.byModel["gpt-6-luna"].calls, 2);
  // (10,000 * 0.10 + 90,000 * 0.01 + 2,000 * 0.50 + 50,000 * 0.10 + 1,000 * 0.50) / 1e6
  assert.equal(view.spent.dollars.toFixed(6), "0.008400");
  assert.equal(view.spent.unpricedTokens, 1_010);
  assert.equal(view.spent.byModel["gpt-x"].dollars, null);
  assert.deepEqual(view.process.byModel, view.spent.byModel, "this process is all there is");
  assert.equal(view.exhausted, null, "no limit set");
  assert.ok(fs.existsSync(path.join(root, LEDGER_FILE_NAME)));
});

test("a token or a dollar limit stops further calls; it holds over processes and is changed live", () => {
  const root = tempRoot();
  withLimits(root, { maxTokens: 10_000, maxDollars: null });
  const a = new Budget({ root });
  const b = new Budget({ root });
  a.record("openai:gpt-6-luna", { inputTokens: 6_000, cachedInputTokens: 0, outputTokens: 0 });
  assert.equal(b.exhausted(), null);
  b.record("openai:gpt-6-luna", { inputTokens: 4_000, cachedInputTokens: 0, outputTokens: 500 });
  // Another process's spending counts: the ledger is one file.
  const reason = a.exhausted();
  assert.match(reason ?? "", /the owner's budget is spent: 10,500 of 10,000 tokens since/);
  assert.equal(transientLlmError(new BudgetSpentError(reason ?? "")), false, "a spent budget is not a failure on the way: it is not tried again");
  assert.equal(a.view().process.tokens, 6_000);
  assert.equal(a.view().spent.tokens, 10_500);

  // Raised in the dashboard: both see it at once.
  withLimits(root, { maxTokens: 50_000, maxDollars: null });
  assert.equal(a.exhausted(), null);
  assert.equal(b.exhausted(), null);

  // Dollars: 10,000 input tokens of gpt-6-luna uncached and 500 out cost $0.00125; a limit of $0.001 is spent.
  withLimits(root, { maxTokens: null, maxDollars: 0.001 });
  assert.match(a.exhausted() ?? "", /the owner's budget is spent: \$0\.001\d of \$0\.00 since/);

  // A reset starts the count again for everyone.
  a.reset();
  assert.equal(b.exhausted(), null);
  assert.equal(b.view().spent.tokens, 0);
});

test("models in use without a price are named while a dollar limit is set", () => {
  const root = tempRoot();
  const budget = new Budget({ root });
  budget.use("openai:gpt-6-luna");
  budget.use("gpt-6-astra");
  assert.deepEqual(budget.unpricedModels(), [], "no dollar limit, nothing to count");
  withLimits(root, { maxTokens: null, maxDollars: 5 });
  assert.deepEqual(budget.unpricedModels(), ["gpt-6-astra"]);
});

test("llm4: a model whose client says what each call cost needs no price, also under a dollar limit", async () => {
  const root = tempRoot();
  const budget = new Budget({ root });
  withLimits(root, { maxTokens: null, maxDollars: 5 });
  const inner: LlmClient = { name: "vllm:qwen3:32b", selfPriced: true, complete: async () => ({ items: [], usage: { inputTokens: 1000, cachedInputTokens: 0, outputTokens: 0, costDollars: 0.25 } }) };
  const client = budgetedClient(inner, budget);
  budget.use("openai:gpt-6-astra");
  // wire.start names it again without the flag (cli.ts passes it with its provider: the name stays whole).
  budget.use("vllm:qwen3:32b");
  assert.deepEqual(budget.unpricedModels(), ["gpt-6-astra"]);
  assert.equal(client.selfPriced, true);
  await client.complete({ system: "", tools: [], items: [] });
  assert.equal(budget.view().spent.dollars, 0.25);
});

test("a ledger that cannot be read counts as spent, and a reset mends it", () => {
  const root = tempRoot();
  withLimits(root, { maxTokens: 1_000_000, maxDollars: null });
  fs.writeFileSync(path.join(root, LEDGER_FILE_NAME), "{ broken");
  const budget = new Budget({ root });
  assert.match(budget.exhausted() ?? "", /cannot be counted: its ledger .* cannot be read/);
  budget.reset();
  assert.equal(budget.exhausted(), null);
});

test("the budgeted client counts every call and refuses one once the budget is spent", async () => {
  const root = tempRoot();
  withLimits(root, { maxTokens: 1_500, maxDollars: null });
  const budget = new Budget({ root });
  const inner = new FakeLlmClient([{ text: "one", usage: { inputTokens: 1_000, outputTokens: 600 } }, { text: "two" }]);
  const client: LlmClient = budgetedClient(inner, budget);
  assert.equal(client.name, "fake:scripted");
  assert.equal(client.limit?.(), null);
  await client.complete({ system: "s", tools: [], items: [{ type: "user", text: "hi" }] });
  assert.equal(budget.view().spent.tokens, 1_600);
  assert.match(client.limit?.() ?? "", /budget is spent/);
  await assert.rejects(client.complete({ system: "s", tools: [], items: [{ type: "user", text: "again" }] }), BudgetSpentError);
  assert.equal(inner.turnsUsed, 1, "the refused call never reached the model");
});

test("the loop ends a task as a limit when the budget is spent, before its next model call", async () => {
  const root = tempRoot();
  withLimits(root, { maxTokens: 5_000, maxDollars: null });
  const budget = new Budget({ root });
  const inner = new FakeLlmClient([
    callTool("observe", {}, { usage: { inputTokens: 4_000, outputTokens: 1_200 } }),
    callTool("finish", { success: true, summary: "never reached" })
  ]);
  const body = fakeBody();
  const brain = new Brain({ llm: budgetedClient(inner, budget), body, goal: "Look around." });
  const result = await brain.run();
  assert.equal(result.outcome, "limit");
  assert.match(result.summary, /the owner's budget is spent: 5,200 of 5,000 tokens/);
  assert.equal(inner.turnsUsed, 1);
});

test("w9: every call is counted by who made it, by building and by minute; a ledger of before still reads", () => {
  const root = tempRoot();
  let now = new Date("2026-11-20T10:00:30Z");
  const budget = new Budget({ root, now: () => now });
  const inner = new FakeLlmClient([]);
  const alex = budgetedClient({ name: "openai:gpt-6-luna", complete: async () => ({ items: [], usage: { inputTokens: 1000, cachedInputTokens: 800, outputTokens: 50 } }) }, budget, { kind: "agent", who: "Alex" });
  void inner;
  return (async () => {
    await alex.complete({ system: "", items: [], tools: [] } as never);
    // A sub-agent on its root's client: counted as itself.
    await alex.as({ kind: "agent", who: "Alex_s1" }).complete({ system: "", items: [], tools: [] } as never);
    now = new Date("2026-11-20T10:02:10Z");
    // The pipeline's draft of a building, told by the planner.
    budget.record("gpt-6-luna", { inputTokens: 5000, cachedInputTokens: 4000, outputTokens: 900 }, { kind: "drafter", who: "cottage-one", building: "plan_1/cottage-one", label: "cottage-one (building)" });
    budget.record("gpt-6-luna", { inputTokens: 3000, cachedInputTokens: 0, outputTokens: 400 }, { kind: "composer", who: "Alex's settlement" });
    const r = budget.report();
    assert.equal(r.total.calls, 4);
    assert.equal(r.total.tokens, 1050 + 1050 + 5900 + 3400);
    assert.deepEqual(r.bySource.map((s) => [s.key, s.total.calls]), [["drafter:cottage-one", 1], ["composer:Alex's settlement", 1], ["agent:Alex", 1], ["agent:Alex_s1", 1]]);
    assert.deepEqual(r.byBuilding.map((b) => [b.key, b.label, b.total.inputTokens]), [["plan_1/cottage-one", "cottage-one (building)", 5000]]);
    assert.deepEqual(r.timeline.map((m) => [m.minute, m.calls, m.tokens]), [["2026-11-20T10:00", 2, 2100], ["2026-11-20T10:02", 2, 9300]]);
    // In the file for the next process.
    const again = new Budget({ root, now: () => now });
    assert.equal(again.report().bySource.length, 4);
    // A ledger of w7 (no parts) reads, and gets them from now on.
    fs.writeFileSync(path.join(root, LEDGER_FILE_NAME), JSON.stringify({ version: 1, since: "2026-11-19T00:00:00.000Z", dollars: 0, unpricedTokens: 0, byModel: { "gpt-6-luna": { calls: 3, inputTokens: 30, cachedInputTokens: 0, outputTokens: 3, dollars: 0 } } }));
    const old = new Budget({ root, now: () => now });
    assert.equal(old.report().total.calls, 3);
    assert.deepEqual(old.report().bySource, []);
    old.record("gpt-6-luna", { inputTokens: 10, cachedInputTokens: 0, outputTokens: 1 }, { kind: "design", who: "Alex", building: "design/design-1", label: "design-1: a hut" });
    assert.equal(old.report().total.calls, 4);
    assert.equal(old.report().byBuilding[0].key, "design/design-1");
  })();
});
