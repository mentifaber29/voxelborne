import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TaskQueue, nextTask, type QueuedTask } from "./queue";

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "mc-queue-test-"));
}

function clock(start = "2026-11-15T10:00:00Z"): { now: () => Date; advance: (seconds: number) => void } {
  let t = Date.parse(start);
  return { now: () => new Date(t), advance: (seconds) => (t += seconds * 1000) };
}

test("the queue file lies beside the plan files, one per agent, and every process sees every change", () => {
  const root = tempRoot();
  const c = clock();
  const agent = TaskQueue.open(root, "127.0.0.1:25569", "Agent Bot/1", c.now);
  // Another process: the command that adds a task while the agent runs.
  const command = TaskQueue.open(root, "127.0.0.1:25569", "Agent Bot/1", c.now);
  assert.equal(agent.file, path.join(root, "127.0.0.1_25569", "queue.Agent_Bot_1.json"));
  assert.equal(agent.next(), null);
  const before = agent.revision();
  const { task, added } = command.add({ goal: " Make a bed. ", by: "cli" });
  assert.equal(added, true);
  assert.equal(task.goal, "Make a bed.");
  assert.equal(task.state, "waiting");
  assert.equal(task.priority, "normal");
  assert.equal(task.addedBy, "cli");
  assert.notEqual(agent.revision(), before, "the agent notices by the revision");
  assert.equal(agent.next()?.id, task.id);
  const saved = JSON.parse(fs.readFileSync(agent.file as string, "utf8"));
  assert.equal(saved.tasks[0].goal, "Make a bed.");
  assert.ok(!fs.existsSync(`${agent.file}.lock`), "no lock left behind");
});

test("the same goal is not queued twice: an urgent add makes it urgent, a stopped one waits again", () => {
  const queue = TaskQueue.inMemory("bot", clock().now);
  const first = queue.add({ goal: "Make a bed." }).task;
  const again = queue.add({ goal: "make a  BED.", priority: "urgent" });
  assert.equal(again.added, false);
  assert.equal(again.task.id, first.id);
  assert.equal(queue.get(first.id)?.priority, "urgent");
  queue.update(first.id, (t) => {
    t.state = "stopped";
    t.outcome = "limit: turn limit of 300 reached";
  });
  assert.equal(queue.next(), null, "a stopped task is not taken by itself");
  assert.equal(queue.add({ goal: "Make a bed." }).task.state, "waiting");
  queue.update(first.id, (t) => {
    t.state = "done";
  });
  assert.equal(queue.add({ goal: "Make a bed." }).added, true, "a done task's goal is a new task");
});

test("the order: a task left running, then urgent ones, then the one put aside, then normal ones, oldest first", () => {
  const t = (id: string, state: QueuedTask["state"], priority: QueuedTask["priority"], addedAt: string): QueuedTask => ({ id, goal: id, state, priority, addedAt, addedBy: "x" });
  const tasks = [t("n1", "waiting", "normal", "1"), t("n2", "waiting", "normal", "0"), t("a", "set_aside", "normal", "-1"), t("u2", "waiting", "urgent", "5"), t("u1", "waiting", "urgent", "4")];
  assert.equal(nextTask(tasks)?.id, "u1");
  assert.equal(nextTask(tasks.filter((x) => !x.id.startsWith("u")))?.id, "a");
  assert.equal(nextTask(tasks.filter((x) => x.id.startsWith("n")))?.id, "n2");
  assert.equal(nextTask([...tasks, t("r", "running", "normal", "9")])?.id, "r");
  assert.equal(nextTask([t("d", "done", "normal", "0"), t("s", "stopped", "normal", "0"), t("c", "cancelled", "urgent", "0")]), null);
});

test("cancelling: by number or id; a task that never ran just goes, one with a plan is left for the agent to close", () => {
  const queue = TaskQueue.inMemory("bot", clock().now);
  const a = queue.add({ goal: "A" }).task;
  const b = queue.add({ goal: "B" }).task;
  assert.equal(queue.cancel("1", "Dev")?.outcome, "cancelled by Dev");
  assert.equal(queue.get(a.id)?.closePending, undefined);
  queue.update(b.id, (t) => {
    t.state = "set_aside";
    t.startedAt = "2026-11-15T10:00:00.000Z";
  });
  const cancelled = queue.cancel(b.id, "Dev");
  assert.equal(cancelled?.state, "cancelled");
  assert.equal(cancelled?.closePending, true);
  assert.equal(queue.cancel(b.id), null, "only an open task");
  assert.equal(queue.cancel("9"), null);
});

test("a stale lock of a process that died is taken over; ended tasks beyond 30 drop out", () => {
  const root = tempRoot();
  const queue = TaskQueue.open(root, "w", "bot");
  fs.writeFileSync(`${queue.file}.lock`, "99999");
  const old = new Date(Date.now() - 60000);
  fs.utimesSync(`${queue.file}.lock`, old, old);
  assert.equal(queue.add({ goal: "A" }).added, true);
  for (let i = 0; i < 40; i++) {
    const { task } = queue.add({ goal: `task ${i}` });
    queue.update(task.id, (t) => {
      t.state = "done";
    });
  }
  const list = queue.list();
  assert.equal(list.filter((t) => t.state === "done").length, 30);
  assert.equal(list.filter((t) => t.state === "waiting").length, 1);
});

test("a task taken from the team's board keeps the board's id; adding it again keeps it too", () => {
  const queue = TaskQueue.inMemory("Alex");
  const { task } = queue.add({ goal: "Put a stone pickaxe into the chest.", by: "Ada", board: "b1" });
  assert.equal(task.board, "b1");
  assert.equal(queue.add({ goal: "put a stone pickaxe into the chest.", by: "Ada", board: "b1" }).added, false);
  assert.equal(queue.list()[0].board, "b1");
  assert.equal(queue.add({ goal: "Something else.", by: "cli" }).task.board, undefined);
});

test("task ids are unique: one already taken is drawn again, and 300 tasks added within one second all get their own (5f)", async () => {
  const { newTaskId } = await import("./store");
  const asked: string[] = [];
  const id = newTaskId(new Date("2026-11-16T08:00:00Z"), (candidate) => {
    asked.push(candidate);
    return asked.length < 3;
  });
  assert.equal(asked.length, 3, "drawn again while taken");
  assert.equal(id, asked[2]);
  assert.match(id, /^20261116T080000-[0-9a-f]{6}$/);
  const queue = TaskQueue.inMemory("bot");
  const ids = new Set<string>();
  for (let i = 0; i < 300; i++) ids.add(queue.add({ goal: `task ${i}` }).task.id);
  assert.equal(ids.size, 300);
});
