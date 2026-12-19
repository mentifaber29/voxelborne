// An eval run in the dashboard (w7b): a service of its own on a free port, in the registry while the
// run lasts, its trace tapped by bot, its environment left as the run had it.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { HiveOptions, JoinedBody } from "../brain/spawn/hive";
import { MemoryStore } from "../brain/memory/store";
import { TaskQueue } from "../brain/tasks/queue";
import { TaskStore } from "../brain/tasks/store";
import { fakeBody } from "../brain/testing/fakeBody";
import { EvalRunControl } from "./evalRun";
import { EvalLedger } from "./evalUsage";
import { Registry } from "./registry";
import { saveSettings } from "./settings";
import type { ControlState, ProcessSummary, UsageReport } from "./types";

const tempDir = (prefix: string): string => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

function getJson<T>(url: string): Promise<T> {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => (text += c));
      res.on("end", () => resolve(JSON.parse(text) as T));
    }).on("error", reject);
  });
}

const config = { mcHost: "127.0.0.1", mcPort: 25573, server: 9, botUsername: "EvalBot" };

test("a run is listed under its server while it lasts, on a free port, and leaves the settings file out of its run", async () => {
  const registry = tempDir("mc-control-registry-");
  const memory = tempDir("mc-control-memory-");
  // the owner's file says sub-agents on: an eval run does not take it
  saveSettings(memory, { agents: { multiagent: true } });
  const env: NodeJS.ProcessEnv = { CONTROL_REGISTRY_DIR: registry, BRAIN_MEMORY_DIR: memory, CONTROL_PORT: "8770" };
  const tracePath = path.join(tempDir("mc-control-trace-"), "run-02.jsonl");
  const run = await EvalRunControl.start({ scenario: "s1-wood", agent: "brain", run: 2, config, tracePath }, env);
  assert.ok(run?.url);
  try {
    assert.equal(env.BRAIN_MULTIAGENT, undefined);
    // any free port: 8770 is the owner's
    assert.notEqual(new URL(run.url).port, "8770");
    const [entry] = new Registry({ dir: registry }).list();
    assert.equal(entry.id, run.id);
    assert.equal(entry.kind, "eval");
    assert.equal(entry.label, "eval s1-wood/brain, run 2");
    assert.equal(entry.server?.label, "server 9 (127.0.0.1:25573)");
    assert.equal(String(entry.port), new URL(run.url).port);
    const state = await getJson<ControlState>(`${run.url}control/state`);
    assert.deepEqual(state.settings.effective?.find((s) => s.key === "multiagent"), { key: "multiagent", value: "off", from: "default", variable: "BRAIN_MULTIAGENT" });
    // before its agent starts, the run's bot is its root, joining
    assert.deepEqual(state.agents.map((a) => [a.name, a.role, a.state]), [["EvalBot", "root", "joining"]]);
  } finally {
    await run.stop();
  }
  assert.deepEqual(new Registry({ dir: registry }).list(), []);
  assert.equal(await EvalRunControl.start({ scenario: "s1-wood", agent: "brain", run: 3, config, tracePath }, { ...env, CONTROL_PORT: "off" }), null);
});

test("the run's trace goes to its file whole and to the dashboard by bot, without the harness's samples", async () => {
  const env: NodeJS.ProcessEnv = { CONTROL_REGISTRY_DIR: tempDir("mc-control-registry-"), BRAIN_MEMORY_DIR: tempDir("mc-control-memory-") };
  const tracePath = path.join(tempDir("mc-control-trace-"), "run-01.jsonl");
  const run = await EvalRunControl.start({ scenario: "s5-team", agent: "brain", run: 1, config, tracePath }, env);
  assert.ok(run?.url);
  try {
    const trace = run.writer(tracePath);
    trace.write("run_start", { scenario: "s5-team", perception: { profile: "vanilla", from: "scenario" } });
    trace.write("tick", { mspt: 12 });
    trace.write("state", { x: 1 });
    trace.write("brain_start", { llm: "openai/gpt-6-luna" });
    trace.write("brain_llm", { usage: { inputTokens: 2000, cachedInputTokens: 500, outputTokens: 50 } });
    trace.write("brain_llm", { bot: "EvalBot-2", usage: { inputTokens: 300, cachedInputTokens: 0, outputTokens: 10 } });
    const lines = fs.readFileSync(tracePath, "utf8").trim().split("\n").map((l) => JSON.parse(l) as { type: string });
    assert.deepEqual(lines.map((l) => l.type), ["run_start", "tick", "state", "brain_start", "brain_llm", "brain_llm"]);
    const state = await getJson<ControlState>(`${run.url}control/state`);
    assert.equal(state.process.perception, "vanilla");
    assert.equal(state.process.model, "openai/gpt-6-luna");
    const summary = await getJson<ProcessSummary>(`${run.url}control/summary`);
    assert.deepEqual(summary.agents.map((a) => [a.name, a.usage.inputTokens]), [["EvalBot", 2000], ["EvalBot-2", 300]]);
    assert.equal(summary.usage.llmCalls, 2);
    assert.ok(summary.lastActivity);
  } finally {
    await run.stop();
  }
});

test("an agent of the run tells it its bot, plan and queue, and the hive its sub-agents' bots and stores", async () => {
  const env: NodeJS.ProcessEnv = { CONTROL_REGISTRY_DIR: tempDir("mc-control-registry-"), BRAIN_MEMORY_DIR: tempDir("mc-control-memory-") };
  const tracePath = path.join(tempDir("mc-control-trace-"), "run-01.jsonl");
  const run = await EvalRunControl.start({ scenario: "s1-wood", agent: "brain", run: 1, config, tracePath }, env);
  assert.ok(run?.url);
  try {
    const queue = TaskQueue.inMemory("EvalBot");
    queue.add({ goal: "Collect 3 oak logs.", by: "harness" });
    run.addRoot({ name: "EvalBot", body: fakeBody(), tasks: TaskStore.inMemory("EvalBot"), queue, agent: { status: () => ({ state: "idle", idleSince: 0, task: null, ended: [] }), addTask: (i) => queue.add(i) } });
    const memoryRoot = tempDir("mc-control-hive-");
    const joined: JoinedBody = { body: fakeBody(), leave: async () => undefined, onGone: () => undefined };
    const options = {
      join: async () => joined,
      stores: (name: string) => ({ memory: MemoryStore.open(memoryRoot, "eval", undefined, name), tasks: TaskStore.open(memoryRoot, "eval", name), queue: TaskQueue.open(memoryRoot, "eval", name) })
    } as unknown as HiveOptions;
    const watched = run.watchHive(options);
    watched.stores("EvalBot-2").queue.add({ goal: "Fetch the logs.", by: "EvalBot" });
    assert.equal(await watched.join("EvalBot-2"), joined);
    run.attachHive({ subAgents: () => [{ name: "EvalBot-2", depth: 1, parent: "EvalBot", goal: "Fetch the logs.", state: "working", outcome: null }] });
    const state = await getJson<ControlState>(`${run.url}control/state`);
    const root = state.agents.find((a) => a.name === "EvalBot");
    const sub = state.agents.find((a) => a.name === "EvalBot-2");
    assert.equal(root?.state, "idle");
    assert.equal(root?.online, true);
    assert.equal(root?.traceFile, tracePath);
    assert.deepEqual(root?.queue.map((t) => t.goal), ["Collect 3 oak logs."]);
    assert.equal(sub?.role, "sub");
    assert.equal(sub?.parent, "EvalBot");
    assert.equal(sub?.online, true);
    assert.equal(sub?.traceFile, tracePath);
    assert.deepEqual(sub?.queue.map((t) => t.goal), ["Fetch the logs."]);
  } finally {
    await run.stop();
  }
});

test("6v: the run's service shows the owner's ledger, into which the run records its calls as an eval run's", async () => {
  const memory = tempDir("mc-control-memory-");
  const env: NodeJS.ProcessEnv = { CONTROL_REGISTRY_DIR: tempDir("mc-control-registry-"), BRAIN_MEMORY_DIR: memory };
  const ledger = new EvalLedger({ scenario: "s1-wood", agent: "brain", run: 4, server: "server 9" }, { env });
  const run = await EvalRunControl.start({ scenario: "s1-wood", agent: "brain", run: 4, config, tracePath: path.join(tempDir("mc-control-trace-"), "run-04.jsonl") }, env, ledger);
  assert.ok(run?.url);
  try {
    const client = ledger.client({ name: "openai:gpt-6-luna", complete: async () => ({ items: [], usage: { inputTokens: 3000, cachedInputTokens: 1000, outputTokens: 100 } }) }, "EvalBot");
    await client.complete({ system: "", tools: [], items: [] });
    const usage = await getJson<UsageReport>(`${run.url}control/usage`);
    assert.equal(usage.ledgerFile, path.join(memory, "budget.json"));
    assert.deepEqual([usage.eval.calls, usage.limited.calls, usage.total.tokens], [1, 0, 3100]);
    assert.deepEqual(usage.bySource.map((r) => [r.kind, r.label]), [["eval", `${ledger.run}: EvalBot`]]);
    const state = await getJson<ControlState>(`${run.url}control/state`);
    assert.deepEqual([state.budget.eval.tokens, state.budget.spent.tokens], [3100, 0]);
    assert.equal(state.settings.file, path.join(memory, "settings.json"));
  } finally {
    await run.stop();
  }
});

test("five eval runs at once (the pool's five servers): five free ports beside a taken 8770 to 8779, all listed; a registry that cannot be written stops none", async () => {
  const registry = tempDir("mc-control-registry-");
  const memory = tempDir("mc-control-memory-");
  // The owner's dashboards hold 8770 to 8779 (or try to): an eval run never needs one of them.
  const held: http.Server[] = [];
  for (let port = 8770; port < 8780; port++) {
    const s = http.createServer();
    await new Promise<void>((resolve) => s.once("error", () => resolve()).listen(port, "127.0.0.1", () => resolve()));
    held.push(s);
  }
  const runs: Array<EvalRunControl | null> = [];
  try {
    const env: NodeJS.ProcessEnv = { CONTROL_REGISTRY_DIR: registry, BRAIN_MEMORY_DIR: memory, CONTROL_PORT: "8770" };
    for (let n = 1; n <= 5; n++) {
      runs.push(await EvalRunControl.start({ scenario: "s1-wood", agent: "brain", run: 1, config: { ...config, mcPort: 25564 + n, server: n }, tracePath: path.join(tempDir("mc-control-trace-"), "run.jsonl") }, env));
    }
    const ports = runs.map((r) => (r?.url ? Number(new URL(r.url).port) : null));
    assert.equal(new Set(ports).size, 5, `five ports: ${ports.join(", ")}`);
    for (const p of ports) assert.ok(p !== null && (p < 8770 || p > 8779), `${p} is none of the owner's`);
    assert.deepEqual(new Registry({ dir: registry }).list().map((e) => e.server?.pool).sort(), [1, 2, 3, 4, 5]);
    // A registry directory that is a file: the run goes on, with or without its service.
    const file = path.join(tempDir("mc-control-registry-"), "not-a-dir");
    fs.writeFileSync(file, "x");
    const odd = await EvalRunControl.start({ scenario: "s1-wood", agent: "brain", run: 9, config, tracePath: path.join(tempDir("mc-control-trace-"), "run.jsonl") }, { ...env, CONTROL_REGISTRY_DIR: file });
    await odd?.stop();
  } finally {
    for (const r of runs) await r?.stop();
    for (const s of held) s.close();
  }
  assert.deepEqual(new Registry({ dir: registry }).list(), []);
});
