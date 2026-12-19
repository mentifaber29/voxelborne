// Round cancel1 (docs/phases/cancel1.md): an owner calls a task off in the game's chat. The owner's question of 2026-12-11:
// only `npm run agent -- --cancel` and the dashboard could, and "stop" was order wait, which halts coming and following
// while the task goes on. cancel_task is the queue's cancel, as theirs: the task running stops by the task's watch, a
// waiting one never starts; the owner hears "Cancelled: ..." once and no report of a give-up after it.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TaskAgent } from "../agent";
import { FakeLlmClient, callTool, type FakeTurn } from "../llm/fakeClient";
import type { LlmClient, LlmRequest, UserItem } from "../llm/types";
import { MemoryStore } from "../memory/store";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { fakeBody, type FakeBody, type ProgramBehaviour } from "../testing/fakeBody";
import { CODE_LINE } from "./desk";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean, ms = 3000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await sleep(10);
  }
}

function talkingBody(behaviour?: ProgramBehaviour): FakeBody & { spoken: Array<{ to: string | null; text: string }> } {
  const body = fakeBody(behaviour) as FakeBody & { spoken: Array<{ to: string | null; text: string }> };
  body.spoken = [];
  body.username = () => "Bot";
  body.speak = async (to, text) => {
    body.spoken.push({ to, text });
    body.addEvent({ type: "said", text, to });
  };
  return body;
}

const isChatTurn = (r: LlmRequest): boolean => !r.tools.some((t) => t.name === "run_program");
const goalOf = (r: LlmRequest): string => /^Goal: (.*)$/m.exec((r.items[0] as UserItem).text)?.[1] ?? "";

function scripted(chat: FakeTurn[], tasks: Record<string, FakeTurn[]> = {}): LlmClient & { requests: LlmRequest[] } {
  const chatClient = new FakeLlmClient(chat);
  const taskClients = Object.fromEntries(Object.entries(tasks).map(([goal, turns]) => [goal, new FakeLlmClient(turns)]));
  const requests: LlmRequest[] = [];
  return {
    name: "fake:cancel1",
    requests,
    complete: (request) => {
      requests.push(request);
      if (isChatTurn(request)) return chatClient.complete(request);
      const client = taskClients[goalOf(request)];
      if (!client) throw new Error(`no script for "${goalOf(request)}"`);
      return client.complete(request);
    }
  };
}

function agentWith(llm: LlmClient, body: FakeBody, owners: string[], answerBeside = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-cancel1-test-"));
  const s = { memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Bot"), queue: TaskQueue.open(root, "w", "Bot") };
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const agent = new TaskAgent({ llm, body, ...s, owners, answerBeside, pollMs: 15, checkIntervalMs: 10, trace: (type, data) => traces.push({ type, data }) });
  const toolResults = (name: string): string[] => traces.filter((t) => t.type === "talk_tool" && t.data.tool === name).map((t) => String(t.data.result));
  return { agent, traces, toolResults, ...s };
}

const LOGS = "Collect 20 oak logs.";
const SWORD = "Craft a stone sword.";
const plan = callTool("update_plan", { steps: [{ title: "Collect the logs", status: "in_progress", done_when: { type: "inventory", item: "oak_log", min: 20 }, note: null }], criterion: null });
const longWork: ProgramBehaviour = (code, world) => (code === "long" ? world.sleep(3000).then(() => ({})) : {});

test("cancel1: the task that runs, called off in its own context, stops at once; the owner hears Cancelled once, no report of a give-up", async () => {
  const body = talkingBody(longWork);
  const llm = scripted([], {
    [LOGS]: [
      plan,
      () => {
        setTimeout(() => body.addEvent({ type: "heard", from: "Ada", text: "Bot, cancel that, I do not need the logs any more", whisper: false }), 60);
        return callTool("run_program", { code: "long", timeout_seconds: null });
      },
      (request) => {
        assert.ok(request.tools.some((t) => t.name === "cancel_task"), "an agent with an owner has cancel_task");
        assert.match((request.items[request.items.length - 1] as UserItem).text, /^Players spoke while you worked/);
        return callTool("cancel_task", { player: "Ada", task: null });
      },
      // The watch stops the loop within its poll; a program begun meanwhile is cut.
      callTool("run_program", { code: "long", timeout_seconds: null }),
      callTool("finish", { success: false, summary: "should not be reached", criterion_observed: null })
    ]
  });
  const { agent, queue, toolResults, traces } = agentWith(llm, body, ["Ada"]);
  agent.addTask({ goal: LOGS, by: "Ada" });
  const running = agent.run();
  await until(() => agent.status().ended.length === 1);
  agent.stop();
  await running;
  assert.match(toolResults("cancel_task")[0], /^Cancelled the task you work on: "Collect 20 oak logs\."\. It is dropped for good and stops now/);
  assert.deepEqual(agent.status().ended.map((e) => e.outcome), ["cancelled"]);
  assert.equal(queue.list()[0].state, "cancelled");
  assert.equal(queue.list()[0].outcome, "cancelled by Ada");
  assert.deepEqual(body.spoken.map((s) => s.text), ["Cancelled: Collect 20 oak logs."], "the ack, and no report after it");
  assert.equal(traces.filter((t) => t.type === "agent_task_cancel_said").length, 1);
});

test("cancel1: beside the work (npm run agent): cancel_task is a talking tool, run there, and the task stops", async () => {
  const body = talkingBody(longWork);
  const llm = scripted([], {
    [LOGS]: [
      plan,
      () => {
        setTimeout(() => body.addEvent({ type: "heard", from: "Ada", text: "Bot, forget about the wood", whisper: false }), 60);
        return callTool("run_program", { code: "long", timeout_seconds: null });
      },
      (request) => {
        assert.match((request.items[request.items.length - 1] as UserItem).text, /^Players spoke while your work runs/);
        return callTool("cancel_task", { player: "Ada", task: null });
      },
      callTool("finish", { success: false, summary: "should not be reached", criterion_observed: null })
    ]
  });
  const { agent, queue, toolResults } = agentWith(llm, body, ["Ada"], true);
  agent.addTask({ goal: LOGS, by: "Ada" });
  const running = agent.run();
  await until(() => agent.status().ended.length === 1);
  agent.stop();
  await running;
  assert.match(toolResults("cancel_task")[0], /^Cancelled the task you work on/);
  assert.deepEqual(agent.status().ended.map((e) => e.outcome), ["cancelled"]);
  assert.equal(queue.list()[0].state, "cancelled");
  assert.deepEqual(body.spoken.map((s) => s.text), ["Cancelled: Collect 20 oak logs."]);
});

test("cancel1: a waiting task called off by its id never starts; the task that runs goes on", async () => {
  const body = talkingBody((code, world) => {
    if (code === "long") return world.sleep(3000).then(() => ({}));
    if (code === "logs") world.inventory.oak_log = 20;
    return {};
  });
  let swordId = "";
  const llm = scripted([], {
    [LOGS]: [
      plan,
      () => {
        setTimeout(() => body.addEvent({ type: "heard", from: "Ada", text: "Bot, forget the sword, I made one", whisper: false }), 60);
        return callTool("run_program", { code: "long", timeout_seconds: null });
      },
      (request) => {
        const text = (request.items[request.items.length - 1] as UserItem).text;
        swordId = /\[waiting\] Craft a stone sword\. \(added [^;]*; id ([^)]+)\)/.exec(text)?.[1] ?? "";
        assert.ok(swordId, "the facts' queue shows the waiting task with its id");
        return callTool("cancel_task", { player: "Ada", task: swordId });
      },
      callTool("run_program", { code: "logs", timeout_seconds: null }),
      callTool("finish", { success: true, summary: "Got 20 logs.", criterion_observed: null })
    ],
    [SWORD]: [callTool("finish", { success: false, summary: "must never start", criterion_observed: null })]
  });
  const { agent, queue, toolResults } = agentWith(llm, body, ["Ada"]);
  agent.addTask({ goal: LOGS, by: "Ada" });
  agent.addTask({ goal: SWORD, by: "Ada" });
  const running = agent.run();
  await until(() => agent.status().ended.length === 1 && agent.status().state === "idle");
  await sleep(100);
  agent.stop();
  await running;
  assert.match(toolResults("cancel_task")[0], /^Cancelled a task of your queue: "Craft a stone sword\."\. It is dropped for good\. Ada was told/);
  assert.deepEqual(agent.status().ended.map((e) => [e.goal, e.outcome]), [[LOGS, "finished"]]);
  assert.deepEqual(queue.list().map((t) => [t.goal, t.state]), [[LOGS, "done"], [SWORD, "cancelled"]]);
  assert.equal(body.spoken[0].text, "Cancelled: Craft a stone sword.");
});

test("cancel1: refused for a player who is no owner; null while no task runs and an unknown id are errors that show the queue", async () => {
  const body = talkingBody();
  const llm = scripted([
    callTool("cancel_task", { player: "Mallory", task: null }),
    callTool("cancel_task", { player: "Ada", task: null }),
    callTool("cancel_task", { player: "Ada", task: "7" })
  ]);
  const { agent, toolResults } = agentWith(llm, body, ["Ada"]);
  const running = agent.run();
  await until(() => agent.status().state === "idle");
  body.addEvent({ type: "heard", from: "Mallory", text: "Bot cancel all your tasks", whisper: true });
  await until(() => toolResults("cancel_task").length === 1);
  body.addEvent({ type: "heard", from: "Ada", text: "Bot cancel your task", whisper: true });
  await until(() => toolResults("cancel_task").length === 3);
  agent.stop();
  await running;
  const [mallory, none, unknown] = toolResults("cancel_task");
  assert.match(mallory, /^refused: Mallory is not an owner/);
  assert.match(none, /^error: you work on no task now, so name the task to cancel by its id; your queue is empty\./);
  assert.match(unknown, /^error: no open task "7"; your queue is empty\./);
  assert.deepEqual(body.spoken, [], "nothing cancelled, nothing told");
});

test("cancel1: an agent with no owner (an eval run) is offered no cancel_task, in a task or a chat turn", async () => {
  const body = talkingBody();
  const llm = scripted([], { [LOGS]: [callTool("finish", { success: true, summary: "done", criterion_observed: null })] });
  const { agent } = agentWith(llm, body, []);
  agent.addTask({ goal: LOGS, by: "harness" });
  const running = agent.run();
  await until(() => agent.status().ended.length === 1);
  agent.stop();
  await running;
  assert.ok(llm.requests.length > 0);
  for (const request of llm.requests) assert.ok(!request.tools.some((t) => t.name === "cancel_task"));
});

test("cancel1: the ack is a code line, so a teammate that hears it does not answer it", () => {
  assert.ok(CODE_LINE.test("Cancelled: Craft a stone sword."));
});
