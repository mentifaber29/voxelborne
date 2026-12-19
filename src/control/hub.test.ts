// The hub: what the dashboard sees of each agent, from its trace records and a look at its bot,
// plan and queue; sub-agents as the hive reports them; structures from the build records.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { AgentStatus } from "../brain/agent";
import { TaskQueue, type QueuedTask } from "../brain/tasks/queue";
import { TaskStore } from "../brain/tasks/store";
import { fakeBody } from "../brain/testing/fakeBody";
import { Budget } from "./budget";
import { ControlHub, HubError, MAX_TEXT, trimForView, type RootAgent } from "./hub";
import type { AgentView, ControlEvents, NavDecisionView, SettingsView } from "./types";

const tempRoot = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "mc-control-hub-"));

function makeHub(options: { keepPerAgent?: number } = {}) {
  const budget = new Budget({ root: tempRoot() });
  const settings = (): SettingsView => ({ file: "settings.json", exists: false, saved: budget.settings(), effective: null, bounds: { maxAgents: { min: 2, max: 16 }, maxDepth: { min: 1, max: 5 }, maxSpawnsPerTask: { min: 1, max: 20 }, buildPlaceRadius: { min: 8, max: 64 } }, readOnly: false });
  const hub = new ControlHub({ budget, settings, ...options });
  const events: Array<{ event: keyof ControlEvents; data: unknown }> = [];
  hub.subscribe((event, data) => events.push({ event, data }));
  return { hub, budget, events, agentEvents: () => events.filter((e) => e.event === "agent").map((e) => e.data as AgentView) };
}

/** A root agent as the hub sees it: a status and a queue to add to. */
function fakeAgent(queue: TaskQueue): RootAgent & { current: AgentStatus } {
  const current: AgentStatus = { state: "idle", idleSince: Date.now(), task: null, ended: [] };
  return {
    current,
    status: () => ({ ...current }),
    addTask: (input) => queue.add(input)
  };
}

test("long texts and lists are cut for the dashboard, the system prompt left out", () => {
  const data = trimForView("brain_start", { system: "x".repeat(40_000), firstMessage: "y".repeat(MAX_TEXT + 10), tools: Array.from({ length: 70 }, (_, i) => `t${i}`), nested: { a: { b: { c: { d: { e: { f: "deep" } } } } } } });
  assert.match(String(data.system), /left out here: 40,000 characters/);
  assert.match(String(data.firstMessage), /… \[10 more characters in the trace file\]$/);
  assert.equal((data.tools as unknown[]).length, 61);
  assert.equal(JSON.stringify(data.nested).includes("deep"), false, "past six levels: cut");
});

test("model calls are counted per agent with their model and price", () => {
  const { hub } = makeHub();
  hub.tap("Alex", "brain_start", { llm: "openai:gpt-6-luna", goal: "g" });
  hub.tap("Alex", "brain_llm", { turn: 1, usage: { inputTokens: 10_000, cachedInputTokens: 8_000, outputTokens: 400 } });
  hub.tap("Alex", "talk_turn", { usage: { inputTokens: 2_000, cachedInputTokens: 0, outputTokens: 100 } });
  hub.tap("Alex", "spawn_plan", { model: "openai:gpt-6.1-sol", usage: { inputTokens: 1_000, cachedInputTokens: 0, outputTokens: 300 } });
  hub.tap("Alex", "director_llm", { usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 } });
  const alex = hub.state().agents.find((a) => a.name === "Alex");
  assert.ok(alex);
  assert.equal(alex.usage.llmCalls, 4);
  assert.equal(alex.usage.inputTokens, 13_001);
  assert.equal(alex.usage.cachedInputTokens, 8_000);
  assert.equal(alex.model, "openai:gpt-6-luna");
  // luna: (2,000 * 0.10 + 8,000 * 0.01 + 400 * 0.50) + (2,000 * 0.10 + 100 * 0.50) + (1 * 0.10 + 1 * 0.50); sol: 1,000 * 2 + 300 * 10
  const expected = (200 + 80 + 200 + 200 + 50 + 0.6 + 2_000 + 3_000) / 1_000_000;
  assert.equal(alex.usage.dollars?.toFixed(8), expected.toFixed(8));
  assert.equal(alex.usage.unpricedTokens, 0);
});

test("a root agent's view: where, health, inventory, task and plan step, its queue", () => {
  const { hub, agentEvents } = makeHub();
  const queue = TaskQueue.inMemory("Alex");
  const tasks = TaskStore.inMemory("Alex");
  const body = fakeBody();
  body.inventory.oak_log = 3;
  const agent = fakeAgent(queue);
  hub.addRoot({ name: "Alex", body, tasks, queue, agent, traceFile: "runs/x.jsonl" });
  let view = agentEvents().at(-1);
  assert.ok(view);
  assert.equal(view.state, "idle");
  assert.equal(view.online, true);
  assert.deepEqual(view.position, { x: 10.5, y: 64, z: -3.5 });
  assert.equal(view.inventory.oak_log, 3);
  assert.equal(view.task, null);
  assert.equal(view.traceFile, "runs/x.jsonl");

  // A task starts and gets a plan.
  const { task } = queue.add({ goal: "Craft a table.", by: "cli" });
  const saved = tasks.beginTask(task.id, task.goal).task;
  saved.steps = [
    { title: "Get logs", status: "done", verified: true, doneWhen: { type: "inventory", item: "*_log", min: 1 } as never },
    { title: "Craft the table", status: "in_progress", verified: false, lastCheck: "inventory crafting_table 0/1" }
  ];
  agent.current.state = "working";
  agent.current.task = { ...task, state: "running" } as QueuedTask;
  const before = agentEvents().length;
  hub.lookAll();
  view = agentEvents().at(-1);
  assert.equal(agentEvents().length, before + 1);
  assert.ok(view?.task && view.plan);
  assert.equal(view.task.goal, "Craft a table.");
  assert.equal(view.plan.current, 1);
  assert.equal(view.plan.steps[1].title, "Craft the table");
  assert.equal(view.plan.steps[1].lastCheck, "inventory crafting_table 0/1");
  assert.match(view.plan.steps[0].doneWhen ?? "", /"inventory"/);
  assert.equal(view.queue.length, 1);
  // Nothing changed: nothing is sent.
  hub.lookAll();
  assert.equal(agentEvents().length, before + 1);
  // The bot moved: one view.
  const where = body.snapshot.bind(body);
  body.snapshot = () => ({ ...where(), position: { x: 20, y: 70, z: 1 } });
  hub.lookAll();
  assert.equal(agentEvents().length, before + 2);
  assert.deepEqual(agentEvents().at(-1)?.position, { x: 20, y: 70, z: 1 });
});

test("a sub-agent: its parent from spawn_start, its bot from the join, ended as the hive says", () => {
  const { hub } = makeHub();
  const subs: Array<{ name: string; depth: number; parent: string; goal: string; state: string; outcome: string | null }> = [];
  hub.attachHive({ subAgents: () => subs });
  hub.tap("Alex", "spawn_start", { name: "Alex_s1", depth: 1, goal: "Mine 8 iron.", taskId: "t1" });
  let sub = hub.state().agents.find((a) => a.name === "Alex_s1");
  assert.ok(sub);
  assert.equal(sub.role, "sub");
  assert.equal(sub.parent, "Alex");
  assert.equal(sub.spawnGoal, "Mine 8 iron.");
  assert.equal(sub.state, "joining");
  assert.equal(sub.online, false);

  const queue = TaskQueue.inMemory("Alex_s1");
  hub.subStores("Alex_s1", { tasks: TaskStore.inMemory("Alex_s1"), queue });
  subs.push({ name: "Alex_s1", depth: 1, parent: "Alex", goal: "Mine 8 iron.", state: "working", outcome: null });
  const { task } = queue.add({ goal: "Mine 8 iron.", by: "Alex" });
  // What the sub-agent's own TaskAgent does when it takes the task.
  queue.update(task.id, (t) => (t.state = "running"));
  hub.subJoined("Alex_s1", fakeBody());
  hub.subTrace("Alex_s1", "runs/sub.jsonl");
  hub.lookAll();
  sub = hub.state().agents.find((a) => a.name === "Alex_s1");
  assert.equal(sub?.state, "working");
  assert.equal(sub?.online, true);
  assert.equal(sub?.task?.id, task.id);
  assert.equal(sub?.traceFile, "runs/sub.jsonl");

  subs[0].state = "ended";
  subs[0].outcome = "finished";
  hub.lookAll();
  sub = hub.state().agents.find((a) => a.name === "Alex_s1");
  assert.equal(sub?.state, "ended");
  assert.equal(sub?.online, false, "a sub-agent that ended has left the game");
  assert.deepEqual(sub?.position, { x: 10.5, y: 64, z: -3.5 }, "where it was last seen stays");
});

test("build records become structures, the latest of each field kept", () => {
  const { hub, events } = makeHub();
  hub.tap("Alex", "build_request", { id: "house-1", name: "small house", preset: "small house", at: { x: 1, y: 64, z: 2 }, prompt: "a small house" });
  hub.tap("Alex", "build_generated", { id: "house-1", jobId: "job_123", size: { x: 9, y: 8, z: 9 } });
  hub.tap("Alex", "build_start", { id: "house-1", bill: { oak_planks: 120, glass: 8 }, steps: 300, step: 0 });
  hub.tap("Alex", "build_progress", { id: "house-1", step: 150, steps: 300 });
  const [house] = hub.state().structures;
  assert.equal(house.status, "progress");
  assert.equal(house.name, "small house");
  assert.deepEqual(house.origin, { x: 1, y: 64, z: 2 });
  assert.deepEqual(house.size, { x: 9, y: 8, z: 9 });
  assert.equal(house.source, "job_123");
  assert.deepEqual(house.bill, { oak_planks: 120, glass: 8 });
  assert.deepEqual(house.progress, { done: 150, total: 300 });
  assert.equal(events.filter((e) => e.event === "structure").length, 4);
});

test("records are kept per agent up to a limit and replayed after a seq", () => {
  const { hub } = makeHub({ keepPerAgent: 3 });
  for (let i = 0; i < 5; i++) hub.tap("Alex", "brain_tool", { turn: i, tool: "observe" });
  hub.tap("Sam", "talk_said", { to: "Ada", text: "hi" });
  const all = hub.eventsSince(0);
  assert.deepEqual(all.map((e) => e.seq), [3, 4, 5, 6]);
  assert.deepEqual(hub.eventsSince(5).map((e) => e.agent), ["Sam"]);
  assert.equal(hub.state().lastSeq, 6);
});

test("the owner's tasks go to root agents only", () => {
  const { hub } = makeHub();
  const queue = TaskQueue.inMemory("Alex");
  hub.addRoot({ name: "Alex", body: fakeBody(), tasks: TaskStore.inMemory("Alex"), queue, agent: fakeAgent(queue) });
  const { task, added } = hub.addTask("Alex", "Craft 4 sticks.", true);
  assert.equal(added, true);
  assert.equal(task.priority, "urgent");
  assert.equal(task.addedBy, "dashboard");
  assert.equal(queue.list().length, 1);
  assert.equal(hub.cancelTask("Alex", task.id).state, "cancelled");
  assert.throws(() => hub.cancelTask("Alex", task.id), (e: unknown) => e instanceof HubError && e.status === 404);
  hub.tap("Alex", "spawn_start", { name: "Alex_s1", depth: 1, goal: "g" });
  assert.throws(() => hub.addTask("Alex_s1", "x", false), /sub-agent: its tasks come from its parent/);
  assert.throws(() => hub.addTask("Nobody", "x", false), /no agent Nobody/);
});

test("a body that cannot be read leaves the agent offline, not the hub broken", () => {
  const { hub } = makeHub();
  const queue = TaskQueue.inMemory("Alex");
  const body = fakeBody();
  hub.addRoot({ name: "Alex", body, tasks: TaskStore.inMemory("Alex"), queue, agent: fakeAgent(queue) });
  body.snapshot = () => {
    throw new Error("the bot has no entity");
  };
  hub.lookAll();
  const alex = hub.state().agents[0];
  assert.equal(alex.online, false);
  assert.deepEqual(alex.position, { x: 10.5, y: 64, z: -3.5 });
  // A record the hub cannot take is dropped, never thrown into the agent's run.
  assert.doesNotThrow(() => hub.tap("Alex", "brain_llm", { usage: { get inputTokens(): number { throw new Error("odd"); } } }));
});

test("ov1: each agent's overlay state from its records; the frequent ones streamed but not kept", () => {
  const { hub, events } = makeHub();
  hub.tap("Alex", "agent_task_start", { goal: "Mine 8 iron", addedBy: "owner" });
  hub.tap("Alex", "hotbar", { slots: [{ name: "stone_pickaxe", count: 1 }] });
  hub.tap("Alex", "held", { slot: 0 });
  hub.tap("Alex", "mc_call", { name: "mine", phase: "start" });
  hub.tap("Alex_s1", "held", { slot: 5 });
  hub.tap("Alex", "reaction_start", { name: "flee", why: "creeper", limitMs: 10_000 });
  const alex = hub.state().agents.find((a) => a.name === "Alex");
  assert.ok(alex);
  assert.equal(alex.overlay.goal?.text, "Mine 8 iron");
  assert.deepEqual(alex.overlay.hotbar?.[0], { name: "stone_pickaxe", count: 1 });
  assert.equal(alex.overlay.held, 0);
  assert.deepEqual(alex.overlay.calls.map((c) => c.name), ["mine"]);
  assert.deepEqual(alex.overlay.reflexes.map((x) => x.name), ["flee"]);
  assert.equal(alex.overlay.seq, 6, "the seq of the last record it read");
  assert.equal(hub.state().agents.find((a) => a.name === "Alex_s1")?.overlay.held, 5);
  // Kept: the task and the reflex; streamed as well: the hotbar, the held slot and the mc call.
  assert.deepEqual(hub.eventsSince(0).filter((e) => e.agent === "Alex").map((e) => e.type), ["agent_task_start", "reaction_start"]);
  assert.deepEqual(events.filter((e) => e.event === "trace").map((e) => (e.data as { type: string }).type), ["agent_task_start", "hotbar", "held", "mc_call", "held", "reaction_start"]);
});

test("nav1: the navigator's decisions from the records, streamed and in the state; the images held, not in the records", () => {
  const { hub, events } = makeHub();
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(9000, 7)]);
  const b64 = png.toString("base64");
  hub.tap("Alex", "brain_navigate", {
    turn: 142,
    why: "start",
    n: 1,
    ms: 8906,
    usage: { inputTokens: 2169, cachedInputTokens: 0, outputTokens: 295 },
    images: [{ what: "the view north", renderMs: 388, bytes: png.length }, { what: "the sketch (north up, 160 blocks across)", renderMs: 15, bytes: png.length }],
    options: [],
    defaultChoice: "north",
    state: "Decision: start. The bot stands at -2151,32,325 (its feet's y 32) in the Nether.",
    answer: { choice: "north", how: "walk", reason: "The north view shows a walkable shoreline." }
  });
  hub.tap("Alex", "brain_navigate_images", { turn: 142, n: 1, images: [{ what: "the view north", pngBase64: b64 }, { what: "the sketch (north up, 160 blocks across)", pngBase64: b64 }] });
  hub.tap("Alex", "fortress_search", { line: "decision (start) at -2151,32,325: no options, 2 images (403 ms to render); the model: north (walk): The north view shows a walkable shoreline.; 8906 ms, 2169 tokens in, 295 out" });

  const streamed = events.filter((e) => e.event === "decision").map((e) => e.data as NavDecisionView);
  assert.deepEqual(streamed.map((d) => [d.id, d.images.every((im) => im.kept), d.searchLine !== null]), [[1, false, false], [1, true, false], [1, true, true]], "new, its images came, the search's line on it");
  const [decision] = hub.state().decisions ?? [];
  assert.equal(decision.agent, "Alex");
  assert.deepEqual(decision.answer, { choice: "north", how: "walk", reason: "The north view shows a walkable shoreline." });
  assert.deepEqual(decision.position, { x: -2151, y: 32, z: 325 });
  assert.deepEqual(hub.decisionsOf("Alex").map((d) => d.id), [1]);
  assert.deepEqual(hub.decisionsOf("Sam"), []);
  assert.deepEqual(hub.decisionImage("Alex", 1, 1), png);
  assert.equal(hub.decisionImage("Alex", 1, 2), null);
  // The records keep the images' names, not their bytes (nor 3,000 characters of them each).
  const record = hub.eventsSince(0).find((e) => e.type === "brain_navigate_images");
  assert.ok(record);
  const images = record.data.images as Array<{ what: string; pngBase64: string }>;
  assert.equal(images[0].what, "the view north");
  assert.match(images[0].pngBase64, /^\[a PNG of 12,012 base64 characters/);
  assert.ok(JSON.stringify(record).length < 1000);
  // Usage: the navigator's calls are counted by its loop (brain_navigate is no usage record here).
  assert.equal(hub.state().agents.find((a) => a.name === "Alex")?.usage.llmCalls, 0);
});
