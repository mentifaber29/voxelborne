// Plans that last: the plan file, going on after a restart, the journal, criteria and chests,
// with the scripted LLM and a fake body.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { FakeLlmClient, callTool, lastToolResult, type FakeTurn } from "./llm/fakeClient";
import type { LlmRequest, ToolResultItem, UserItem } from "./llm/types";
import { Brain, type BrainOptions } from "./loop";
import { MemoryStore } from "./memory/store";
import { SAVE_BEFORE_COMPACTION, SYSTEM_PROMPT } from "./prompt";
import { TaskStore, type SavedTask } from "./tasks/store";
import { fakeBody, type FakeBody, type ProgramBehaviour } from "./testing/fakeBody";

const LOGS = { type: "inventory", item: "*_log", min: 3 };
const WOODEN = { type: "inventory", item: "wooden_pickaxe", min: 1 };
const STONE = { type: "inventory", item: "stone_pickaxe", min: 1 };
const GOAL = "Obtain a stone pickaxe.";

const PLAN = {
  steps: [
    { title: "Get 3 logs", status: "in_progress", done_when: LOGS, note: null },
    { title: "Craft a wooden pickaxe", status: "pending", done_when: WOODEN, note: null },
    { title: "Craft a stone pickaxe", status: "pending", done_when: STONE, note: null }
  ],
  criterion: null
};

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "mc-resume-test-"));
}

/** A new process: memory and plan files read again from disk. */
function open(root: string, agent = "Bot"): { memory: MemoryStore; tasks: TaskStore } {
  return { memory: MemoryStore.open(root, "world"), tasks: TaskStore.open(root, "world", agent) };
}

function brainOn(root: string, script: FakeTurn[], body: FakeBody, options: Partial<BrainOptions> = {}): { brain: Brain; llm: FakeLlmClient; tasks: TaskStore; memory: MemoryStore } {
  const llm = new FakeLlmClient(script);
  const stores = open(root);
  const brain = new Brain({ llm, body, goal: GOAL, ...stores, checkIntervalMs: 10, ...options });
  return { brain, llm, ...stores };
}

const firstText = (request: LlmRequest): string => (request.items[0] as UserItem).text;
const outputs = (brain: Brain): string[] => brain.conversation.filter((i): i is ToolResultItem => i.type === "tool_result").map((i) => i.output);
const planOnDisk = (tasks: TaskStore): SavedTask => JSON.parse(fs.readFileSync(tasks.planFile as string, "utf8")) as SavedTask;

/** An LLM turn that never answers until the run is stopped (as Ctrl-C stops a waiting process). */
function hangUntilStopped(onAsked: () => void): FakeTurn {
  return (request) =>
    new Promise((_, reject) => {
      request.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      onAsked();
    });
}

test("a brain stopped half way leaves its plan on disk; a new one with the same goal goes on from it, told what was and what is", async () => {
  const root = tempRoot();
  // Programs: logs, then a wooden pickaxe from them, then a stone pickaxe that fails.
  const behaviour: ProgramBehaviour = (code, world) => {
    if (code === "logs") {
      world.inventory.oak_log = 3;
      world.inventoryChanged();
      return {};
    }
    if (code === "wooden") {
      delete world.inventory.oak_log;
      world.inventory.wooden_pickaxe = 1;
      world.inventoryChanged();
      return {};
    }
    return { status: "error", error: { code: "unreachable", message: "no stone in reach from here", line: 2 } };
  };
  const body = fakeBody(behaviour);
  let first!: Brain;
  const one = brainOn(
    root,
    [
      callTool("update_plan", PLAN),
      callTool("run_program", { code: "logs", timeout_seconds: null }),
      callTool("run_program", { code: "wooden", timeout_seconds: null }),
      callTool("update_plan", {
        steps: PLAN.steps.map((s, i) => (i === 2 ? { ...s, status: "in_progress", note: "the stone around here is under water" } : { ...s, status: "done" })),
        criterion: null
      }),
      callTool("run_program", { code: "stone", timeout_seconds: null }),
      hangUntilStopped(() => setTimeout(() => first.stop("stopped by the user"), 5))
    ],
    body
  );
  first = one.brain;
  const stopped = await first.run();
  assert.equal(stopped.outcome, "stopped");

  // On disk: the goal, the steps with their checks and when code saw them hold, what was tried, the note, the session.
  const saved = planOnDisk(one.tasks);
  assert.equal(saved.goal, GOAL);
  assert.equal(saved.status, "open");
  assert.deepEqual(saved.steps.map((s) => [s.status, s.verified]), [["done", true], ["done", true], ["in_progress", false]]);
  assert.ok(saved.steps[0].verifiedAt && saved.steps[1].verifiedAt);
  assert.deepEqual(saved.steps[0].doneWhen, LOGS);
  assert.equal(saved.steps[2].note, "the stone around here is under water");
  assert.equal(saved.steps[2].tries?.programs, 1);
  assert.equal(saved.steps[2].tries?.errors, 1);
  assert.match(saved.steps[2].tries?.failures[0].what ?? "", /^error unreachable at line 2: no stone in reach from here$/);
  assert.equal(saved.steps[0].tries?.ok, 1, "the logs program counts for the logs step");
  assert.deepEqual(saved.sessions.map((s) => s.how), ["stopped"]);
  assert.equal(saved.sessions[0].llmCalls, 5);
  assert.equal(one.tasks.journal[0].outcome, "stopped");

  // Between the processes the wooden pickaxe was lost (a death, say): done before, not there now.
  body.inventory = {};
  const two = brainOn(root, [callTool("finish", { success: false, summary: "No stone without water here.", criterion_observed: null })], body);
  const result = await two.brain.run();
  assert.equal(result.outcome, "finished");

  const text = firstText(two.llm.requests[0]);
  assert.match(text, /^Goal: Obtain a stone pickaxe\.\n\nYou are resuming this task, not starting it\. It was begun just now and worked on in 1 earlier session, \d+ s in all\. The last one ended just now: stopped\./);
  assert.match(text, /\n1\. \[done\] Get 3 logs\. Was: held just now\. Now: does NOT hold \(inventory \*_log 0\/3\)\./);
  assert.match(text, /\n2\. \[done\] Craft a wooden pickaxe\. Was: held just now\. Now: does NOT hold \(inventory wooden_pickaxe 0\/1\)\./);
  assert.match(text, /\n3\. \[in progress\] Craft a stone pickaxe\. Was: never held\. Now: does NOT hold \(inventory stone_pickaxe 0\/1\)\.\n {3}Tried: 1 program \(0 ok, 1 error\); latest failures: just now error unreachable at line 2: no stone in reach from here\.\n {3}Note: the stone around here is under water/);
  assert.match(text, /Next: step 3 "Craft a stone pickaxe"/);
  assert.match(text, /The situation now:\nPosition/);
  assert.match(text, /Go on from the saved plan\./);
  assert.doesNotMatch(text, /Journal of earlier tasks/, "the task at hand is not an earlier task");
  // The system prompt stays the cached prefix, the same for both processes.
  assert.equal(one.llm.requests[0].system, SYSTEM_PROMPT);
  assert.equal(two.llm.requests[0].system, SYSTEM_PROMPT);
  assert.deepEqual(two.brain.plan.current.map((s) => s.status), ["done", "done", "in_progress"], "the plan object goes on from the file");

  const entry = two.tasks.journal[0];
  assert.equal(two.tasks.journal.length, 1);
  assert.equal(entry.outcome, "gave_up");
  assert.equal(entry.claimedSuccess, false);
  assert.equal(entry.sessions, 2);
  assert.equal(entry.summary, "No stone without water here.");
  assert.deepEqual(entry.problems, [], "nothing that stays true went wrong");
  assert.match((entry.atEnd ?? []).join("\n"), /step 3 "Craft a stone pickaxe" not done after 1 program \(0 ok, 1 error\); latest failures: just now error unreachable/);
  assert.equal(two.tasks.current?.status, "gave_up");
});

test("another goal closes the open task as abandoned; the next contexts carry the journal, and recall searches it", async () => {
  const root = tempRoot();
  const body = fakeBody();
  let first!: Brain;
  const one = brainOn(root, [callTool("update_plan", PLAN), hangUntilStopped(() => setTimeout(() => first.stop("stopped by the user"), 5))], body);
  first = one.brain;
  await first.run();

  const two = brainOn(
    root,
    [
      (request) => {
        assert.match(firstText(request), /^Goal: Make a bed\.\n/);
        assert.match(firstText(request), /Journal of earlier tasks, newest first \(recall searches all of it\):\n- just now: "Obtain a stone pickaxe\." abandoned \(set aside unfinished\).*0 of 3 steps done\. Went wrong: set aside unfinished for a new task: Make a bed\./);
        assert.match(firstText(request), /Begin with update_plan\.$/);
        return callTool("recall", { query: "stone pickaxe" });
      },
      (request) => {
        assert.match(lastToolResult(request), /^task just now: "Obtain a stone pickaxe\." abandoned/);
        return callTool("finish", { success: true, summary: "Bed made.", criterion_observed: null });
      }
    ],
    body,
    { goal: "Make a bed." }
  );
  await two.brain.run();
  assert.deepEqual(two.tasks.journal.map((e) => [e.goal, e.outcome]), [
    ["Obtain a stone pickaxe.", "abandoned"],
    ["Make a bed.", "finished"]
  ]);
  assert.equal(two.brain.plan.current.length, 0, "the new task's plan starts empty");
});

test("a plan without an end is refused; with a criterion it is stored, and finish then has to say what was observed", async () => {
  const root = tempRoot();
  const body = fakeBody();
  const { brain, tasks } = brainOn(
    root,
    [
      callTool("update_plan", { steps: [{ title: "Craft torches", status: "in_progress", done_when: { type: "inventory", item: "torch", min: 16 }, note: null }, { title: "Light the tunnel", status: "pending", done_when: null, note: null }], criterion: null }),
      (request) => {
        assert.match(lastToolResult(request), /^error: the last step has no done_when, so the plan needs a criterion: what you will observe that shows the goal is reached\..*Nothing was stored/);
        return callTool("update_plan", {
          steps: [{ title: "Craft torches", status: "in_progress", done_when: { type: "inventory", item: "torch", min: 16 }, note: null }, { title: "Light the tunnel", status: "pending", done_when: null, note: null }],
          criterion: "a torch at most 8 blocks from every spot of the tunnel floor"
        });
      },
      (request) => {
        assert.match(lastToolResult(request), /Criterion for the end: a torch at most 8 blocks from every spot of the tunnel floor/);
        return callTool("finish", { success: true, summary: "Lit.", criterion_observed: null });
      },
      (request) => {
        assert.match(lastToolResult(request), /^error: the plan's end is a criterion that code cannot check: "a torch at most 8 blocks/);
        return callTool("finish", { success: true, summary: "Lit the tunnel.", criterion_observed: "torches at x 13, 21, 29, 37, 45 along the tunnel, the floor between them lit" });
      }
    ],
    body,
    { goal: "I need light down in the mine." }
  );
  const result = await brain.run();
  assert.equal(result.outcome, "finished");
  assert.equal(planOnDisk(tasks).criterion, "a torch at most 8 blocks from every spot of the tunnel floor");
  const entry = tasks.journal[0];
  assert.equal(entry.criterion, "a torch at most 8 blocks from every spot of the tunnel floor");
  assert.match(entry.observed ?? "", /^torches at x 13, 21/);
  assert.equal(entry.outcome, "finished");
});

test("deaths go into the journal with the server's message; a claimed success whose last check never held is noted", async () => {
  const root = tempRoot();
  const body = fakeBody((_code, world) => {
    // In the order the game gives (k4 run 1: "EvalBot drowned" at t 283019, the death at 283020).
    world.addEvent({ type: "chat", message: "Bot has made the advancement [Stone Age]", source: "system" });
    world.addEvent({ type: "chat", message: "Bot was slain by Zombie", source: "system" });
    world.addEvent({ type: "death", position: { x: 4, y: 12, z: -7 }, dimension: "overworld", carried: { stone_pickaxe: 1 } });
    world.addEvent({ type: "respawn", position: { x: 0, y: 70, z: 0 }, dimension: "overworld" });
    return { status: "interrupted", error: { code: "aborted", message: "the program was interrupted: the bot died" } };
  });
  body.username = () => "Bot";
  const { brain, tasks } = brainOn(
    root,
    [callTool("update_plan", PLAN), callTool("run_program", { code: "go", timeout_seconds: null }), callTool("finish", { success: true, summary: "Done, I think.", criterion_observed: null })],
    body
  );
  await brain.run();
  const entry = tasks.journal[0];
  assert.equal(entry.deaths, 1);
  assert.equal(entry.claimedSuccess, true);
  assert.deepEqual(entry.problems, ["died at (4, 12, -7) in overworld: Bot was slain by Zombie"]);
  assert.deepEqual(entry.atEnd, ["finish said success, but the last step's check never held (inventory stone_pickaxe 0/1)"]);
  const step = planOnDisk(tasks).steps[0];
  assert.equal(step.tries?.deaths, 1);
  assert.match(step.tries?.failures[0].what ?? "", /^died; interrupted aborted/);
});

test("a chest step is done by what the bot saw in the chest; the check says how old that look is", async () => {
  const root = tempRoot();
  const chest = { x: 18, y: 64, z: 2 };
  const body = fakeBody((_code, world) => {
    world.addEvent({ type: "container", block: "chest", position: chest, dimension: "overworld", items: { iron_ingot: 8, coal: 2 } });
    return {};
  });
  const { brain, memory, llm } = brainOn(
    root,
    [
      callTool("update_plan", { steps: [{ title: "Put 8 iron in the chest", status: "in_progress", done_when: { type: "chest", pos: chest, item: "iron_ingot", min: 8 }, note: null }], criterion: null }),
      (request) => {
        assert.match(lastToolResult(request), /check: chest at \(18,64,2\) not looked into yet \(mc\.chestContents shows it\), want iron_ingot 8/);
        return callTool("run_program", { code: "deposit", timeout_seconds: null });
      },
      (request) => {
        const out = lastToolResult(request);
        assert.match(out, /chest at \(18, 64, 2\) holds iron_ingot 8, coal 2 \(remembered\)/);
        assert.match(out, /step 1 "Put 8 iron in the chest" is now done \(chest at \(18,64,2\) held iron_ingot 8\/8 when last looked into, just now\)/);
        return callTool("observe");
      },
      callTool("finish", { success: true, summary: "In the chest.", criterion_observed: null })
    ],
    body
  );
  await brain.run();
  assert.deepEqual(memory.containerAt(chest, "overworld")?.items, { iron_ingot: 8, coal: 2 });
  assert.ok(memory.places.some((p) => p.kind === "chest" && p.position.x === 18), "a chest looked into becomes a place");
  // A later context sees what the chest held in the memory digest.
  assert.equal(llm.requests.length, 4);
  const llm2 = new FakeLlmClient([callTool("finish", { success: false, summary: "x", criterion_observed: null })]);
  await new Brain({ llm: llm2, body, goal: "Look around.", ...open(root) }).run();
  assert.match(firstText(llm2.requests[0]), /chest at 18,64,2 \[chest\] \(18, 64, 2\) [^\n]*; held iron_ingot 8, coal 2 when looked into just now/);
});

test("compaction keeps the model's summary in the plan file, and a resume after it carries the summary", async () => {
  const root = tempRoot();
  const body = fakeBody();
  const big = { usage: { inputTokens: 120000, cachedInputTokens: 0, outputTokens: 10 } };
  let first!: Brain;
  const one = brainOn(
    root,
    [
      callTool("update_plan", PLAN, big),
      (request) => {
        assert.equal((request.items.at(-1) as UserItem).text, SAVE_BEFORE_COMPACTION);
        return { calls: [] };
      },
      { text: "Done: nothing yet. State: at spawn. Learned: trees are north. Next: logs." },
      hangUntilStopped(() => setTimeout(() => first.stop("stopped by the user"), 5))
    ],
    body,
    { compactAtInputTokens: 100000 }
  );
  first = one.brain;
  await first.run();
  assert.equal(planOnDisk(one.tasks).summary?.text, "Done: nothing yet. State: at spawn. Learned: trees are north. Next: logs.");

  const two = brainOn(root, [callTool("finish", { success: false, summary: "x", criterion_observed: null })], body);
  await two.brain.run();
  assert.match(firstText(two.llm.requests[0]), /Your last summary \(written at compaction 1, just now\):\nDone: nothing yet\. State: at spawn\. Learned: trees are north\. Next: logs\./);
});

test("an LLM failure ends the session with its reason and leaves the task open", async () => {
  const root = tempRoot();
  const { brain, tasks } = brainOn(
    root,
    [
      callTool("update_plan", PLAN),
      () => {
        throw new Error("OpenAI request failed: 400 boom");
      }
    ],
    fakeBody()
  );
  await assert.rejects(brain.run(), /400 boom/);
  const saved = planOnDisk(tasks);
  assert.equal(saved.status, "open");
  assert.equal(saved.sessions[0].how, "error: OpenAI request failed: 400 boom");
  assert.deepEqual(tasks.journal[0].problems, ["the run failed: OpenAI request failed: 400 boom"]);
});

test("a task stopped with a step open and finished on resume keeps its death in the journal, not the step it had left open", async () => {
  const root = tempRoot();
  let first!: Brain;
  const body = fakeBody((code, world) => {
    if (code === "first") {
      world.addEvent({ type: "chat", message: "Bot drowned", source: "system" });
      world.addEvent({ type: "death", position: { x: 4, y: 40, z: -7 }, dimension: "overworld", carried: {} });
      world.addEvent({ type: "respawn", position: { x: 0, y: 70, z: 0 }, dimension: "overworld" });
      return { status: "interrupted", error: { code: "aborted", message: "the program was interrupted: the bot died" } };
    }
    world.inventory.oak_log = 3;
    world.inventory.wooden_pickaxe = 1;
    world.inventory.stone_pickaxe = 1;
    world.inventoryChanged();
    return {};
  });
  body.username = () => "Bot";
  const one = brainOn(
    root,
    [callTool("update_plan", PLAN), callTool("run_program", { code: "first", timeout_seconds: null }), hangUntilStopped(() => setTimeout(() => first.stop("stopped by the user"), 5))],
    body
  );
  first = one.brain;
  await first.run();
  const stopped = one.tasks.journal[0];
  assert.equal(stopped.outcome, "stopped");
  assert.deepEqual(stopped.problems, ["died at (4, 40, -7) in overworld: Bot drowned"]);
  assert.match((stopped.atEnd ?? [])[0] ?? "", /^step 1 "Get 3 logs" not done after 1 program \(0 ok, 1 interrupted, 1 death\)/);

  const two = brainOn(root, [callTool("run_program", { code: "all", timeout_seconds: null }), callTool("finish", { success: true, summary: "All three.", criterion_observed: null })], body);
  await two.brain.run();
  const entry = two.tasks.journal[0];
  assert.equal(two.tasks.journal.length, 1);
  assert.equal(entry.outcome, "finished");
  assert.equal(entry.sessions, 2);
  assert.deepEqual(entry.problems, ["died at (4, 40, -7) in overworld: Bot drowned"], "a death stays true");
  assert.equal(entry.atEnd, undefined, "what the stopped session left open is not the finished task's");
  const llm = new FakeLlmClient([callTool("finish", { success: false, summary: "x", criterion_observed: null })]);
  await new Brain({ llm, body, goal: "Make a bed.", ...open(root) }).run();
  const digest = firstText(llm.requests[0]);
  assert.match(digest, /"Obtain a stone pickaxe\." finished, success claimed, .* Went wrong: died at \(4, 40, -7\) in overworld: Bot drowned\. Your summary: All three\./);
  assert.doesNotMatch(digest, /not done after/);
});
