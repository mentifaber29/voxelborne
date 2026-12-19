// 6v: an eval run's model calls in the owner's ledger, in the statistics only: recorded as kind
// "eval" under the run and the bot, never limited, in the one ledger of the main checkout.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Brain } from "../brain/loop";
import { FakeLlmClient, callTool } from "../brain/llm/fakeClient";
import type { LlmClient, LlmUsage } from "../brain/llm/types";
import { fakeBody } from "../brain/testing/fakeBody";
import { clientFor, designUsageOf } from "../eval/agents/brainAgent";
import { Budget, LEDGER_FILE_NAME, attributedTo, budgetedClient } from "./budget";
import { EvalLedger, LEDGER_DIR_VARIABLE, evalRunLabel, ledgerRoot, mainCheckoutOf } from "./evalUsage";
import { defaultSettings, saveSettings } from "./settings";

const tempDir = (prefix = "mc-control-eval-usage-"): string => fs.mkdtempSync(path.join(os.tmpdir(), prefix));
const real = (p: string): string => fs.realpathSync.native(p);

/** A model client of a priced model (gpt-6-luna: $0.10 in, $0.01 cached, $0.50 out per million), each answer `usage`. */
const luna = (usage: LlmUsage): LlmClient & { calls: number } => {
  const client = {
    name: "openai:gpt-6-luna",
    calls: 0,
    async complete() {
      client.calls += 1;
      return { items: [], usage };
    }
  };
  return client;
};
const ask = (client: LlmClient) => client.complete({ system: "", tools: [], items: [] });

const RUN = { scenario: "t2-stone-pickaxe", agent: "brain", run: 1, server: "server 5", startedAt: new Date(2026, 10, 22, 3, 41) };

test("an eval run's call is recorded as kind eval, under the run and its bot, by model, by minute and in dollars", async () => {
  const root = tempDir();
  const now = new Date("2026-11-22T02:41:30Z");
  const ledger = new EvalLedger(RUN, { env: { [LEDGER_DIR_VARIABLE]: root }, now: () => now });
  assert.equal(ledger.file, path.join(root, LEDGER_FILE_NAME));
  assert.equal(ledger.run, "t2-stone-pickaxe/brain run 1, server 5, 11-22 03:41");
  const inner = luna({ inputTokens: 100_000, cachedInputTokens: 80_000, outputTokens: 2_000 });
  const bot = clientFor({ ledger }, inner, "EvalBot");
  assert.equal(bot.name, "openai:gpt-6-luna");
  await ask(bot);
  // A sub-agent on its root's client, and the planning step, as the hive names them (countedAs).
  await ask(attributedTo(bot, { kind: "agent", who: "EvalBot_s1" }));
  await ask(attributedTo(bot, { kind: "planning", who: "planning step" }));
  // A design through /v1 by the build tools.
  const designs = designUsageOf({ ledger }).usage;
  assert.ok(designs);
  assert.equal(designs.spent(), null);
  designs.record("gpt-6-luna", { inputTokens: 5_000, cachedInputTokens: 0, outputTokens: 1_000 }, { kind: "design", who: "EvalBot", building: "design/design-1", label: "design-1: a hut" });

  // In the file, for the dashboard of another process.
  const report = new Budget({ root, now: () => now }).report();
  const run = "t2-stone-pickaxe/brain run 1, server 5, 11-22 03:41";
  assert.deepEqual(
    report.bySource.map((r) => [r.kind, r.label, r.total.calls]),
    [
      ["eval", `${run}: EvalBot`, 2],
      ["eval", `${run}: EvalBot_s1`, 1],
      ["eval", `${run}: planning step`, 1]
    ]
  );
  assert.deepEqual(report.byBuilding.map((r) => [r.kind, r.key, r.label]), [["eval", `eval/${run}/design-1`, `${run}: design-1: a hut`]]);
  assert.equal(report.eval.calls, 4);
  assert.equal(report.eval.tokens, 3 * 102_000 + 6_000);
  // Three calls of (20,000 * 0.10 + 80,000 * 0.01 + 2,000 * 0.50) / 1e6 = $0.0038 each, the design (5,000 * 0.10 + 1,000 * 0.50) / 1e6.
  assert.equal(report.eval.dollars.toFixed(6), (3 * 0.0038 + 0.001).toFixed(6));
  assert.equal(report.evalByModel["gpt-6-luna"].calls, 4);
  assert.deepEqual(report.timeline.map((m) => [m.minute, m.calls, m.eval.calls, m.eval.tokens]), [["2026-11-22T02:41", 4, 4, 312_000]]);
  assert.equal(inner.calls, 3);
});

test("an eval run is never stopped by the owner's budget, and its spending never counts toward the limit", async () => {
  const root = tempDir();
  saveSettings(root, { ...defaultSettings(), budget: { maxTokens: 10_000, maxDollars: 0.001 } });
  const ledger = new EvalLedger(RUN, { env: { BRAIN_MEMORY_DIR: root } });
  const evalClient = ledger.client(luna({ inputTokens: 50_000, cachedInputTokens: 0, outputTokens: 5_000 }), "EvalBot");
  assert.equal(evalClient.limit, undefined, "no limit for the loop to ask");
  await ask(evalClient);
  await ask(evalClient);
  const budget = new Budget({ root });
  assert.equal(budget.exhausted(), null, "110,000 tokens and $0.015 of eval runs: the limit of 10,000 tokens and $0.001 is not touched");
  assert.equal(budget.view().spent.tokens, 0);
  assert.equal(budget.view().eval.tokens, 110_000);

  // The agents spend the limit: they stop, the eval run goes on.
  const agent = budgetedClient(luna({ inputTokens: 9_000, cachedInputTokens: 0, outputTokens: 2_000 }), budget, { kind: "agent", who: "Alex" });
  await ask(agent);
  assert.match(budget.exhausted() ?? "", /the owner's budget is spent: 11,000 of 10,000 tokens/);
  await assert.rejects(ask(agent), /budget is spent/);
  await ask(evalClient);
  assert.equal(new Budget({ root }).view().eval.calls, 3);

  // A whole task of an eval run's loop under the spent limit: it finishes, no limit ends it.
  const scripted = new FakeLlmClient([callTool("observe", {}, { usage: { inputTokens: 40_000, outputTokens: 1_000 } }), callTool("finish", { success: true, summary: "looked" })]);
  const brain = new Brain({ llm: ledger.client(scripted, "EvalBot"), body: fakeBody(), goal: "Look around." });
  const result = await brain.run();
  assert.equal(result.outcome, "finished");
  assert.equal(scripted.turnsUsed, 2);
  assert.equal(new Budget({ root }).view().eval.calls, 5);
});

test("a ledger that cannot be written never stops the run: it is told once", async () => {
  const root = tempDir();
  // The ledger's directory is a file: nothing can be written there.
  const blocked = path.join(root, "not-a-dir");
  fs.writeFileSync(blocked, "x");
  const ledger = new EvalLedger(RUN, { env: { [LEDGER_DIR_VARIABLE]: blocked } });
  const told: string[] = [];
  ledger.onProblem((m) => told.push(m));
  const client = ledger.client(luna({ inputTokens: 10, cachedInputTokens: 0, outputTokens: 1 }), "EvalBot");
  const answer = await ask(client);
  await ask(client);
  assert.deepEqual(answer.items, []);
  assert.equal(told.length, 1);
  assert.match(told[0], /could not be recorded in/);
});

test("the report and the budget's view split the limit's spending from the eval runs'", async () => {
  const root = tempDir();
  let now = new Date("2026-11-22T03:00:10Z");
  const budget = new Budget({ root, now: () => now });
  budget.record("openai:gpt-6-luna", { inputTokens: 10_000, cachedInputTokens: 0, outputTokens: 1_000 }, { kind: "agent", who: "Alex" });
  budget.record("gpt-6-luna", { inputTokens: 4_000, cachedInputTokens: 0, outputTokens: 500 }, { kind: "drafter", who: "cottage-one", building: "plan_1/cottage-one", label: "cottage-one (building)" });
  now = new Date("2026-11-22T03:01:20Z");
  // Another process, an eval run, on the same file.
  const ledger = new EvalLedger(RUN, { env: { BRAIN_MEMORY_DIR: root }, now: () => now });
  await ask(ledger.client(luna({ inputTokens: 20_000, cachedInputTokens: 10_000, outputTokens: 2_000 }), "EvalBot"));
  const r = budget.report();
  assert.deepEqual([r.limited.calls, r.limited.tokens], [2, 15_500]);
  assert.deepEqual([r.eval.calls, r.eval.tokens], [1, 22_000]);
  assert.deepEqual([r.total.calls, r.total.tokens], [3, 37_500]);
  // (10,000 * 0.10 + 1,000 * 0.50 + 4,000 * 0.10 + 500 * 0.50) / 1e6 and (10,000 * 0.10 + 10,000 * 0.01 + 2,000 * 0.50) / 1e6
  assert.equal(r.limited.dollars.toFixed(6), "0.002150");
  assert.equal(r.eval.dollars.toFixed(6), "0.002100");
  assert.equal(r.total.dollars.toFixed(6), "0.004250");
  assert.equal(r.byModel["gpt-6-luna"].calls, 3, "by model: every call");
  assert.equal(r.evalByModel["gpt-6-luna"].calls, 1, "of them the eval runs'");
  assert.deepEqual(r.timeline.map((m) => [m.minute, m.calls, m.tokens, m.eval.calls, m.eval.tokens]), [
    ["2026-11-22T03:00", 2, 15_500, 0, 0],
    ["2026-11-22T03:01", 1, 22_000, 1, 22_000]
  ]);
  assert.deepEqual(r.bySource.map((s) => s.kind), ["eval", "agent", "drafter"]);
  const view = budget.view();
  assert.deepEqual([view.spent.tokens, view.spent.dollars.toFixed(6)], [15_500, "0.002150"], "the limit's figure: agents and pipeline");
  assert.deepEqual([view.eval.calls, view.eval.tokens, view.eval.dollars.toFixed(6)], [1, 22_000, "0.002100"]);
  // The agent process records on: the eval runs' part stays in the file it rewrites.
  budget.record("gpt-6-luna", { inputTokens: 100, cachedInputTokens: 0, outputTokens: 10 }, { kind: "agent", who: "Alex" });
  const file = JSON.parse(fs.readFileSync(path.join(root, LEDGER_FILE_NAME), "utf8")) as { byModel: Record<string, { calls: number }>; eval: { byModel: Record<string, { calls: number }> } };
  assert.equal(file.byModel["gpt-6-luna"].calls, 3);
  assert.equal(file.eval.byModel["gpt-6-luna"].calls, 1);
  // A reset clears both.
  budget.reset();
  assert.deepEqual([budget.report().total.calls, budget.report().eval.calls], [0, 0]);
});

test("a ledger of before 6v reads with no eval runs in it", () => {
  const root = tempDir();
  fs.writeFileSync(path.join(root, LEDGER_FILE_NAME), JSON.stringify({ version: 1, since: "2026-11-21T00:00:00.000Z", dollars: 0.5, unpricedTokens: 0, byModel: { "gpt-6-luna": { calls: 2, inputTokens: 20, cachedInputTokens: 0, outputTokens: 2, dollars: 0.5 } }, byMinute: { "2026-11-21T10:00": { calls: 2, tokens: 22, cachedInputTokens: 0, dollars: 0.5 } } }));
  const r = new Budget({ root }).report();
  assert.deepEqual([r.total.calls, r.limited.calls, r.eval.calls, r.eval.dollars], [2, 2, 0, 0]);
  assert.deepEqual(r.evalByModel, {});
  assert.deepEqual(r.timeline[0].eval, { calls: 0, tokens: 0, cachedInputTokens: 0, dollars: 0 });
});

test("EVAL_LEDGER_DIR wins, then BRAIN_MEMORY_DIR, then the main checkout's memory/", () => {
  const own = tempDir();
  const memory = tempDir();
  assert.deepEqual(ledgerRoot({ [LEDGER_DIR_VARIABLE]: ` ${own} `, BRAIN_MEMORY_DIR: memory }), { dir: own, from: LEDGER_DIR_VARIABLE });
  assert.deepEqual(ledgerRoot({ [LEDGER_DIR_VARIABLE]: "", BRAIN_MEMORY_DIR: memory }), { dir: memory, from: "BRAIN_MEMORY_DIR" });
  // A copy of the code that is in no repository (a snapshot without .git): its own memory/, as before.
  const snapshot = tempDir("mc-snapshot-");
  assert.deepEqual(ledgerRoot({}, snapshot), { dir: path.join(snapshot, "memory"), from: "this checkout" });
  assert.equal(new EvalLedger(RUN, { env: { [LEDGER_DIR_VARIABLE]: own }, repoRoot: snapshot }).file, path.join(own, LEDGER_FILE_NAME));
});

const hasGit = ((): boolean => {
  try {
    execFileSync("git", ["--version"], { stdio: "ignore", windowsHide: true });
    return true;
  } catch {
    return false;
  }
})();

test("from a worktree the ledger is the main checkout's memory/, where its dashboard reads it", { skip: hasGit ? false : "no git here" }, () => {
  const base = tempDir("mc-checkout-");
  const main = path.join(base, "main");
  fs.mkdirSync(main);
  const git = (cwd: string, ...args: string[]): void => {
    execFileSync("git", args, { cwd, stdio: "ignore", windowsHide: true });
  };
  git(main, "init", "-q");
  // A worktree as a round's under .worktrees/ (on a branch of its own, no commit needed: git 2.42+).
  const worktree = path.join(main, ".worktrees", "round");
  git(main, "worktree", "add", "-q", "--orphan", "-b", "round", worktree);
  assert.equal(real(mainCheckoutOf(worktree) ?? ""), real(main));
  assert.equal(real(mainCheckoutOf(main) ?? ""), real(main));
  const fromWorktree = ledgerRoot({}, worktree);
  assert.equal(fromWorktree.from, "main checkout");
  assert.equal(path.basename(fromWorktree.dir), "memory");
  assert.equal(real(path.dirname(fromWorktree.dir)), real(main));
  assert.equal(real(path.dirname(ledgerRoot({}, main).dir)), real(main), "in the main checkout: its own memory/, as npm run agent keeps it");
  // A run there records into the main checkout's ledger.
  const ledger = new EvalLedger(RUN, { env: {}, repoRoot: worktree });
  ledger.record("gpt-6-luna", { inputTokens: 10, cachedInputTokens: 0, outputTokens: 1 }, ledger.source("EvalBot"));
  assert.ok(fs.existsSync(path.join(main, "memory", LEDGER_FILE_NAME)));
  assert.ok(!fs.existsSync(path.join(worktree, "memory")));
});

test("the run's name in the ledger: scenario, agent, run, server, and when it started", () => {
  assert.equal(evalRunLabel({ scenario: "s1-wood", agent: "director", run: 12, server: "127.0.0.1:25565", startedAt: new Date(2026, 0, 2, 9, 5) }), "s1-wood/director run 12, 127.0.0.1:25565, 01-02 09:05");
});
