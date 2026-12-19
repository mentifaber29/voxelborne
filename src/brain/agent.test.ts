// The agent that stays: a queue worked one task at a time, urgent tasks, cancels, and the wait
// between tasks without model calls. Scripted LLM, fake body.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TaskAgent, type TaskAgentOptions } from "./agent";
import { FakeLlmClient, callTool, type FakeTurn } from "./llm/fakeClient";
import type { LlmClient, LlmRequest, UserItem } from "./llm/types";
import { LockBusyError } from "./memory/files";
import { MemoryStore } from "./memory/store";
import { SYSTEM_PROMPT } from "./prompt";
import { TaskQueue } from "./tasks/queue";
import { TaskStore } from "./tasks/store";
import { fakeBody, type FakeBody, type ProgramBehaviour } from "./testing/fakeBody";

const firstText = (request: LlmRequest): string => (request.items[0] as UserItem).text;
const goalOf = (request: LlmRequest): string => /^Goal: (.*)$/m.exec(firstText(request))?.[1] ?? "";

/** One scripted model per goal, as each task has a context of its own; every request is kept. */
function perGoal(scripts: Record<string, FakeTurn[]>): LlmClient & { requests: LlmRequest[] } {
  const clients = Object.fromEntries(Object.entries(scripts).map(([goal, turns]) => [goal, new FakeLlmClient(turns)]));
  const requests: LlmRequest[] = [];
  return {
    name: "fake:per-goal",
    requests,
    complete: (request) => {
      requests.push(request);
      const client = clients[goalOf(request)];
      if (!client) throw new Error(`no script for the goal "${goalOf(request)}"`);
      return client.complete(request);
    }
  };
}

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "mc-agent-test-"));
}

function stores(root: string): { memory: MemoryStore; tasks: TaskStore; queue: TaskQueue } {
  return { memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Bot"), queue: TaskQueue.open(root, "w", "Bot") };
}

function agentOn(root: string, llm: LlmClient, body: FakeBody, options: Partial<TaskAgentOptions> = {}) {
  const s = stores(root);
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const agent = new TaskAgent({ llm, body, ...s, pollMs: 15, checkIntervalMs: 10, trace: (type, data) => traces.push({ type, data }), ...options });
  return { agent, traces, ...s };
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function until(check: () => boolean, ms = 3000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await sleep(10);
  }
}

const LOGS = { type: "inventory", item: "*_log", min: 3 };
const PLANKS = { type: "inventory", item: "*_planks", min: 4 };
const BED = { type: "inventory", item: "*_bed", min: 1 };
const plan = (title: string, condition: unknown) => callTool("update_plan", { steps: [{ title, status: "in_progress", done_when: condition, note: null }], criterion: null });
const finish = (summary: string) => callTool("finish", { success: true, summary, criterion_observed: null });

test("two tasks in order, each in a context of its own; the second's context carries the first in the journal", async () => {
  const body = fakeBody((code, world) => {
    if (code === "logs") world.inventory.oak_log = 3;
    if (code === "planks") world.inventory.oak_planks = 4;
    world.inventoryChanged();
    return {};
  });
  const llm = perGoal({
    "Collect 3 logs.": [plan("Logs", LOGS), callTool("run_program", { code: "logs", timeout_seconds: null }), finish("Three logs.")],
    "Make 4 planks.": [
      (request) => {
        assert.equal(request.items.length, 1, "a fresh context");
        assert.match(firstText(request), /Journal of earlier tasks, newest first[^\n]*\n- just now: "Collect 3 logs\." finished, success claimed/);
        return plan("Planks", PLANKS);
      },
      callTool("run_program", { code: "planks", timeout_seconds: null }),
      finish("Four planks.")
    ]
  });
  const root = tempRoot();
  const { agent, queue, tasks } = agentOn(root, llm, body, { untilEmpty: true });
  queue.add({ goal: "Collect 3 logs.", by: "test" });
  queue.add({ goal: "Make 4 planks.", by: "test" });
  const status = await agent.run();
  assert.deepEqual(status.ended.map((e) => [e.goal, e.outcome]), [
    ["Collect 3 logs.", "finished"],
    ["Make 4 planks.", "finished"]
  ]);
  assert.deepEqual(queue.list().map((t) => t.state), ["done", "done"]);
  assert.deepEqual(tasks.journal.map((e) => e.outcome), ["finished", "finished"]);
  assert.ok(llm.requests.every((r) => r.system === SYSTEM_PROMPT), "one stable system prompt for every task");
  assert.deepEqual(agent.usage(), { llmCalls: 6, inputTokens: 6000, cachedInputTokens: 0, outputTokens: 600 });
});

test("an urgent task puts the running one aside; it goes on from its saved plan afterwards, one journal entry, put aside once", async () => {
  const root = tempRoot();
  const command = TaskQueue.open(root, "w", "Bot");
  const behaviour: ProgramBehaviour = async (code, world) => {
    if (code === "logs") {
      world.inventory.oak_log = 3;
      world.inventoryChanged();
      // The urgent task arrives from another process while this program runs.
      setTimeout(() => command.add({ goal: "Make a bed.", priority: "urgent", by: "Dev" }), 30);
      await world.sleep(5000);
      return {};
    }
    if (code === "bed") world.inventory.white_bed = 1;
    if (code === "planks") world.inventory.oak_planks = 4;
    world.inventoryChanged();
    return {};
  };
  const body = fakeBody(behaviour);
  const llm = perGoal({
    "Make 4 planks from 3 logs.": [
      callTool("update_plan", {
        steps: [
          { title: "Logs", status: "in_progress", done_when: LOGS, note: null },
          { title: "Planks", status: "pending", done_when: PLANKS, note: null }
        ],
        criterion: null
      }),
      callTool("run_program", { code: "logs", timeout_seconds: null }),
      (request) => {
        // The second context of this task: the plan as it was saved when it was put aside.
        assert.equal(request.items.length, 1);
        const text = firstText(request);
        assert.match(text, /You are resuming this task, not starting it\. .*The last one ended just now: set aside: set aside for the urgent task "Make a bed\."/);
        assert.match(text, /1\. \[done\] Logs\. Was: held just now\. Now: holds \(inventory \*_log 3\/3\)\./);
        assert.match(text, /Journal of earlier tasks[^\n]*\n- just now: "Make a bed\." finished/);
        return callTool("run_program", { code: "planks", timeout_seconds: null });
      },
      finish("Planks.")
    ],
    "Make a bed.": [plan("Bed", BED), callTool("run_program", { code: "bed", timeout_seconds: null }), finish("Bed made.")]
  });
  const { agent, queue, tasks, traces } = agentOn(root, llm, body, { untilEmpty: true });
  queue.add({ goal: "Make 4 planks from 3 logs.", by: "test" });
  const status = await agent.run();
  assert.deepEqual(status.ended.map((e) => [e.goal, e.outcome]), [
    ["Make 4 planks from 3 logs.", "set_aside"],
    ["Make a bed.", "finished"],
    ["Make 4 planks from 3 logs.", "finished"]
  ]);
  assert.deepEqual(body.programs.map((p) => p.code), ["logs", "bed", "planks"], "nothing done again");
  const first = queue.list()[0];
  assert.equal(first.state, "done");
  assert.equal(first.putAside, 1);
  const entry = tasks.journal.find((e) => e.goal === "Make 4 planks from 3 logs.");
  assert.equal(entry?.outcome, "finished");
  assert.equal(entry?.sessions, 2);
  assert.equal(entry?.putAside, 1);
  assert.equal(tasks.journal.length, 2, "one entry per task");
  assert.ok(traces.some((t) => t.type === "agent_task_interrupt" && t.data.kind === "set_aside"));
  // The end says why, as the plan file does (the console prints it), not "stopped from outside".
  assert.equal(status.ended[0].summary, 'set aside: set aside for the urgent task "Make a bed."');
});

test("with nothing to do the agent waits, connected and without a model call; a task from another process ends the wait at once", async () => {
  const root = tempRoot();
  const body = fakeBody((_code, world) => {
    world.inventory.oak_log = 3;
    world.inventoryChanged();
    return {};
  });
  const llm = perGoal({ "Collect 3 logs.": [plan("Logs", LOGS), callTool("run_program", { code: "logs", timeout_seconds: null }), finish("Logs.")] });
  const { agent, traces } = agentOn(root, llm, body);
  const running = agent.run();
  await until(() => agent.status().state === "idle");
  await sleep(300);
  assert.equal(llm.requests.length, 0, "no model call while idle");
  assert.equal(body.programs.length, 0);
  const command = TaskQueue.open(root, "w", "Bot");
  const addedAt = Date.now();
  command.add({ goal: "Collect 3 logs.", by: "cli" });
  await until(() => llm.requests.length > 0);
  assert.ok(Date.now() - addedAt < 500, "seen within a few polls");
  await until(() => agent.status().state === "idle" && agent.status().ended.length === 1);
  await sleep(200);
  assert.equal(llm.requests.length, 3, "and none after it");
  agent.stop();
  await running;
  const idleEnds = traces.filter((t) => t.type === "agent_idle_end");
  assert.ok(idleEnds.length >= 1);
  assert.ok(idleEnds.every((t) => t.data.llmCallsDuring === 0));
});

test("an idle routine runs while the agent waits and is stopped when a task comes", async () => {
  const root = tempRoot();
  const body = fakeBody();
  const llm = perGoal({ "Look around.": [finish("Looked.")] });
  let ran = 0;
  let aborted = 0;
  const { agent, queue } = agentOn(root, llm, body, {
    idle: async (signal) => {
      ran += 1;
      await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve()));
      aborted += 1;
    }
  });
  const running = agent.run();
  await until(() => ran === 1);
  queue.add({ goal: "Look around." });
  await until(() => agent.status().ended.length === 1);
  assert.equal(aborted, 1);
  agent.stop();
  await running;
});

test("cancelling: a waiting task never runs; a running one is stopped and closed; a set aside one is closed by the agent", async () => {
  const root = tempRoot();
  const command = TaskQueue.open(root, "w", "Bot");
  const body = fakeBody(async (code, world) => {
    if (code === "long") {
      setTimeout(() => command.cancel(command.list().find((t) => t.goal === "Run long.")?.id ?? "", "Dev"), 30);
      await world.sleep(5000);
    }
    return {};
  });
  const llm = perGoal({ "Run long.": [plan("Long", BED), callTool("run_program", { code: "long", timeout_seconds: null })] });
  const { agent, queue, tasks } = agentOn(root, llm, body, { untilEmpty: true });
  const skipped = queue.add({ goal: "Never run." }).task;
  queue.add({ goal: "Run long." });
  queue.cancel(skipped.id, "Dev");
  const status = await agent.run();
  assert.deepEqual(status.ended.map((e) => [e.goal, e.outcome, e.summary]), [["Run long.", "cancelled", "cancelled: cancelled by Dev"]]);
  assert.deepEqual(queue.list().map((t) => [t.goal, t.state, t.outcome]), [
    ["Never run.", "cancelled", "cancelled by Dev"],
    ["Run long.", "cancelled", "cancelled by Dev"]
  ]);
  assert.equal(tasks.journal.find((e) => e.goal === "Run long.")?.outcome, "cancelled");
  assert.equal(tasks.journal.some((e) => e.goal === "Never run."), false, "a task that never ran has no journal entry");

  // A set aside task (its plan open) cancelled while no agent runs: the next agent closes it.
  const later = stores(tempRoot());
  const { task } = later.queue.add({ goal: "Light the mine." });
  later.tasks.beginTask(task.id, task.goal);
  later.tasks.startSession(false);
  later.tasks.endSession({ how: "set aside", outcome: "set_aside", llmCalls: 1, deaths: 0, problems: [] });
  later.queue.update(task.id, (t) => {
    t.state = "set_aside";
    t.startedAt = new Date().toISOString();
  });
  later.queue.cancel(task.id, "Dev");
  const agent2 = new TaskAgent({ llm: perGoal({}), body: fakeBody(), ...later, untilEmpty: true, pollMs: 15 });
  await agent2.run();
  assert.equal(later.tasks.get(task.id)?.status, "cancelled");
  assert.equal(later.tasks.journal[0].outcome, "cancelled");
  assert.equal(later.queue.get(task.id)?.closePending, false);
});

test("stopped as Ctrl-C stops it, the task stays running and the next agent goes on with it first", async () => {
  const root = tempRoot();
  let one!: TaskAgent;
  const body = fakeBody(async (code, world) => {
    if (code === "logs") {
      world.inventory.oak_log = 3;
      world.inventoryChanged();
      setTimeout(() => one.stop(), 20);
      await world.sleep(5000);
    }
    if (code === "planks") {
      world.inventory.oak_planks = 4;
      world.inventoryChanged();
    }
    return {};
  });
  const llm = perGoal({
    "Make planks.": [
      callTool("update_plan", { steps: [{ title: "Logs", status: "in_progress", done_when: LOGS, note: null }, { title: "Planks", status: "pending", done_when: PLANKS, note: null }], criterion: null }),
      callTool("run_program", { code: "logs", timeout_seconds: null }),
      (request) => {
        assert.match(firstText(request), /The last one ended just now: stopped\./);
        return callTool("run_program", { code: "planks", timeout_seconds: null });
      },
      finish("Planks.")
    ],
    "Something else.": [finish("Else.")]
  });
  const first = agentOn(root, llm, body, { untilEmpty: true });
  one = first.agent;
  first.queue.add({ goal: "Something else." });
  // Added after, but it is the one that was running when the process ended.
  const planks = first.queue.add({ goal: "Make planks.", priority: "urgent" }).task;
  await one.run();
  assert.equal(first.queue.get(planks.id)?.state, "running");
  const second = agentOn(root, llm, body, { untilEmpty: true });
  const status = await second.agent.run();
  assert.deepEqual(status.ended.map((e) => [e.goal, e.outcome]), [
    ["Make planks.", "finished"],
    ["Something else.", "finished"]
  ]);
});

test("a task's end is written however long the queue's lock is busy: the task is not started again (5e part 0)", async () => {
  const body = fakeBody((code, world) => {
    world.inventory.oak_log = 3;
    world.inventoryChanged();
    return {};
  });
  let busyEnds = 0;
  const llm = perGoal({
    "Collect 3 logs.": [
      plan("Logs", LOGS),
      callTool("run_program", { code: "logs", timeout_seconds: null }),
      () => {
        // From the finish on, the queue file is held by someone else for 60 tries.
        busyEnds = 60;
        return finish("Three logs.");
      }
    ]
  });
  const root = tempRoot();
  const { agent, queue, traces } = agentOn(root, llm, body, { untilEmpty: true, lockRetryMs: 1 });
  const update = queue.update.bind(queue);
  queue.update = ((id, fn) => {
    if (busyEnds > 0) {
      busyEnds -= 1;
      throw new LockBusyError("the queue file is locked by another process");
    }
    return update(id, fn);
  }) as typeof queue.update;
  queue.add({ goal: "Collect 3 logs.", by: "test" });
  const status = await agent.run();
  assert.deepEqual(status.ended.map((e) => [e.goal, e.outcome]), [["Collect 3 logs.", "finished"]], "one end, not a second start");
  assert.deepEqual(queue.list().map((t) => t.state), ["done"]);
  assert.equal(busyEnds, 0);
  assert.ok(traces.some((t) => t.type === "agent_lock_busy" && t.data.where === "task end"));
  assert.equal(llm.requests.length, 3, "the task's context ran once");
});
