import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { DIRECTOR_PROMPT, Director, type DirectorOptions } from "./director";
import { FakeLlmClient, callTool, lastToolResult, type FakeTurn } from "./llm/fakeClient";
import type { LlmClient, ToolResultItem, UserItem } from "./llm/types";
import { MemoryStore } from "./memory/store";
import { shippedPacks } from "./packs/library";
import { SYSTEM_PROMPT } from "./prompt";
import { TaskStore } from "./tasks/store";
import { fakeBody, type ProgramBehaviour } from "./testing/fakeBody";

const WOODEN = { type: "inventory", item: "wooden_pickaxe", min: 1 };
const STONE = { type: "inventory", item: "stone_pickaxe", min: 1 };

/** Director and workers share one LLM client in real runs; here each side has its own script. */
function routed(director: FakeTurn[], worker: FakeTurn[]): { llm: LlmClient; director: FakeLlmClient; worker: FakeLlmClient } {
  const d = new FakeLlmClient(director);
  const w = new FakeLlmClient(worker);
  return { director: d, worker: w, llm: { name: "fake:routed", complete: (request) => (request.system === DIRECTOR_PROMPT ? d.complete(request) : w.complete(request)) } };
}

function setup(directorScript: FakeTurn[], workerScript: FakeTurn[], behaviour?: ProgramBehaviour, options: Partial<DirectorOptions> = {}) {
  const { llm, director, worker } = routed(directorScript, workerScript);
  const body = fakeBody(behaviour);
  const memory = MemoryStore.inMemory();
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const run = new Director({ llm, body, memory, goal: "Obtain a stone pickaxe.", trace: (type, data) => traces.push({ type, data }), checkIntervalMs: 10, ...options });
  return { run, body, memory, director, worker, traces };
}

const directorOutputs = (d: Director): string[] => d.conversation.filter((i): i is ToolResultItem => i.type === "tool_result").map((i) => i.output);

test("the director splits the goal, each milestone runs in a fresh worker, code checks it, the director sees reports only", async () => {
  const crafts: Record<string, string> = { wooden: "wooden_pickaxe", stone: "stone_pickaxe" };
  const { run, body, director, worker, traces } = setup(
    [
      callTool("set_milestones", {
        milestones: [
          { title: "Get a wooden pickaxe", instruction: "Collect 4 logs of one kind, craft the pickaxe.", done_when: WOODEN },
          { title: "Get a stone pickaxe", instruction: "Mine 3 stone, craft the pickaxe.", done_when: STONE }
        ]
      }),
      (request) => {
        const report = lastToolResult(request);
        assert.match(report, /^Milestones stored:\n1\. \[pending\] Get a wooden pickaxe \(check: inventory wooden_pickaxe 0\/1\)/);
        assert.match(report, /\n\nReport on milestone 1 "Get a wooden pickaxe" \(worker run 1 of it\):\n- DONE: check held: inventory wooden_pickaxe 1\/1/);
        assert.match(report, /the worker called finish \(says reached\): made it/);
        assert.match(report, /- carrying: wooden_pickaxe 1/);
        assert.match(report, /2\. \[pending\] Get a stone pickaxe/);
        return callTool("run_next");
      },
      callTool("finish", { success: true, summary: "both pickaxes" })
    ],
    [
      (request) => {
        const first = (request.items[0] as UserItem).text;
        assert.equal(request.system, SYSTEM_PROMPT, "workers use the same cached system prompt as the single agent");
        assert.match(first, /^You are one worker in a longer run\./);
        assert.match(first, /Overall goal: Obtain a stone pickaxe\./);
        assert.match(first, /1\. \[now\] Get a wooden pickaxe \(check: inventory wooden_pickaxe 0\/1\)\n2\. \[pending\] Get a stone pickaxe/);
        assert.match(first, /Your milestone: 1\. Get a wooden pickaxe\nInstruction: Collect 4 logs of one kind, craft the pickaxe\.\nDone when \(checked by code\): inventory wooden_pickaxe 0\/1 now\./);
        assert.match(first, /\n\nMemory: empty so far/);
        return callTool("run_program", { code: "wooden", timeout_seconds: null });
      },
      callTool("finish", { success: true, summary: "made it" }),
      (request) => {
        assert.equal(request.items.length, 1, "a fresh context for the second milestone");
        assert.match((request.items[0] as UserItem).text, /1\. \[done\] Get a wooden pickaxe \(check held: inventory wooden_pickaxe 1\/1, 1 worker run\)\n2\. \[now\] Get a stone pickaxe/);
        return callTool("run_program", { code: "stone", timeout_seconds: null });
      },
      callTool("finish", { success: true, summary: "stone done" })
    ],
    (code, world) => {
      world.inventory[crafts[code]] = 1;
      return {};
    }
  );

  const result = await run.run();
  assert.equal(result.outcome, "finished");
  assert.equal(result.success, true);
  assert.equal(result.workers, 2);
  assert.deepEqual(result.milestones.map((m) => [m.status, m.attempts, m.verified]), [
    ["done", 1, true],
    ["done", 1, true]
  ]);
  assert.deepEqual(body.programs.map((p) => p.code), ["wooden", "stone"]);
  // Usage adds up the director and every worker: 3 + 4 calls of 1,000 input tokens each.
  assert.deepEqual(result.usage, { llmCalls: 7, inputTokens: 7000, cachedInputTokens: 0, outputTokens: 700 });
  assert.deepEqual(run.usage(), result.usage);
  // The director's context holds its own turns and the reports, never a worker's transcript.
  assert.equal(director.requests.at(-1)?.items.length, 5);
  assert.ok(director.requests.every((r) => r.items.every((i) => i.type !== "tool_result" || !i.output.includes("status: ok"))));
  assert.equal(worker.requests.length, 4);
  // Worker traces carry the worker and milestone number.
  assert.ok(traces.some((t) => t.type === "brain_tool" && t.data.worker === 2 && t.data.milestone === 2));
  assert.deepEqual(traces.filter((t) => t.type.startsWith("director_worker")).map((t) => [t.type, t.data.done ?? null]), [
    ["director_worker_start", null],
    ["director_worker_end", true],
    ["director_worker_start", null],
    ["director_worker_end", true]
  ]);
});

test("a milestone that fails twice must be rewritten; the worker's own claim does not count", async () => {
  const { run } = setup(
    [
      callTool("set_milestones", { milestones: [{ title: "Get a stone pickaxe", instruction: "Do it.", done_when: STONE }] }),
      (request) => {
        assert.match(lastToolResult(request), /- NOT DONE: check does not hold: inventory stone_pickaxe 0\/1\n- the worker called finish \(says reached\): sure/);
        return callTool("run_next");
      },
      callTool("run_next"),
      callTool("set_milestones", { milestones: [{ title: "Get a stone pickaxe", instruction: "Do it.", done_when: STONE }] }),
      callTool("set_milestones", { milestones: [{ title: "Get a stone pickaxe", instruction: "Mine stone with a wooden pickaxe first.", done_when: STONE }] }),
      callTool("finish", { success: true, summary: "rewritten one worked" })
    ],
    [callTool("finish", { success: true, summary: "sure" }), callTool("finish", { success: false, summary: "no stone" }), callTool("run_program", { code: "stone", timeout_seconds: null }), callTool("finish", { success: true, summary: "ok" })],
    (_code, world) => {
      world.inventory.stone_pickaxe = 1;
      return {};
    }
  );
  const result = await run.run();
  const outputs = directorOutputs(run);
  assert.match(outputs[2], /^error: "Get a stone pickaxe" failed 2 times as written\. Rewrite it/);
  assert.match(outputs[3], /^error: "Get a stone pickaxe" failed 2 times as written\..*Nothing was stored\./);
  assert.match(outputs[4], /^Milestones stored:\n1\. \[pending\] Get a stone pickaxe/);
  assert.match(outputs[4], /- DONE: check held: inventory stone_pickaxe 1\/1/);
  assert.equal(result.outcome, "finished");
  assert.equal(result.workers, 3);
});

test("a milestone that holds already needs no worker", async () => {
  const { run, worker, body } = setup(
    [
      callTool("set_milestones", {
        milestones: [
          { title: "Get a wooden pickaxe", instruction: "x", done_when: WOODEN },
          { title: "Get a stone pickaxe", instruction: "y", done_when: STONE }
        ]
      }),
      callTool("finish", { success: true, summary: "x" })
    ],
    [callTool("run_program", { code: "stone", timeout_seconds: null }), callTool("finish", { success: true, summary: "x" })],
    (_code, world) => {
      world.inventory.stone_pickaxe = 1;
      return {};
    }
  );
  body.inventory.wooden_pickaxe = 1;
  const result = await run.run();
  assert.match(directorOutputs(run)[0], /Milestone 1 "Get a wooden pickaxe" holds already \(inventory wooden_pickaxe 1\/1\); no worker needed\.\nReport on milestone 2/);
  assert.equal(result.workers, 1);
  assert.equal(worker.requests.length, 2);
});

test("deaths during a milestone are in the report; a milestone without a check counts the worker's word", async () => {
  const { run } = setup(
    [
      callTool("set_milestones", { milestones: [{ title: "Explore the cave", instruction: "Look around.", done_when: null }] }),
      (request) => {
        const report = lastToolResult(request);
        assert.match(report, /- DONE: no check; the worker's claim decides/);
        assert.match(report, /deaths: at \(5, 20, 5\)/);
        return callTool("finish", { success: false, summary: "x" });
      }
    ],
    [callTool("run_program", { code: "explore", timeout_seconds: null }), callTool("finish", { success: true, summary: "explored" })],
    (_code, world) => {
      world.addEvent({ type: "death", position: { x: 5, y: 20, z: 5 }, dimension: "overworld", carried: { torch: 3 } });
      return {};
    }
  );
  const result = await run.run();
  assert.equal(result.milestones[0].status, "done");
});

test("bad milestone lists come back as errors, and the worker limit ends the run", async () => {
  const { run } = setup(
    [
      callTool("set_milestones", { milestones: [{ title: "", instruction: "x", done_when: null }] }),
      callTool("set_milestones", { milestones: [{ title: "a", instruction: "x", done_when: { type: "inventory", item: "x" } }] }),
      callTool("set_milestones", { milestones: [{ title: "Get a stone pickaxe", instruction: "x", done_when: STONE }] }),
      callTool("run_next")
    ],
    [callTool("finish", { success: false, summary: "no" })],
    undefined,
    { limits: { maxWorkers: 1 } }
  );
  const result = await run.run();
  const outputs = directorOutputs(run);
  assert.match(outputs[0], /^error: milestones\[0\]\.title must be a non-empty string\. Nothing was stored\./);
  assert.match(outputs[1], /^error: milestones\[0\]\.done_when\.min must be a number/);
  assert.equal(result.outcome, "limit");
  assert.match(result.summary, /worker limit of 1 reached/);
});

test("stop() reaches the running worker", async () => {
  const { run, body } = setup(
    [callTool("set_milestones", { milestones: [{ title: "Wait", instruction: "x", done_when: STONE }] })],
    [callTool("run_program", { code: "long", timeout_seconds: 600 })],
    async (_code, world) => {
      await world.sleep(60000);
      return {};
    }
  );
  const running = run.run();
  await new Promise((resolve) => setTimeout(resolve, 50));
  run.stop("the run ended");
  const result = await running;
  assert.equal(result.outcome, "stopped");
  assert.ok(body.interrupts.includes("the run ended"));
});

test("the director's milestones and its worker's steps are saved; a new director on the same files goes on with the next milestone", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-director-resume-"));
  const stores = (): { memory: MemoryStore; tasks: TaskStore } => ({ memory: MemoryStore.open(root, "world"), tasks: TaskStore.open(root, "world", "Bot") });
  const body = fakeBody((code, world) => {
    if (code === "wooden") world.inventory.wooden_pickaxe = 1;
    if (code === "stone") return { status: "error", error: { code: "not_found", message: "no stone within 32" } };
    if (code === "stone again") world.inventory.stone_pickaxe = 1;
    return {};
  });
  const milestones = [
    { title: "Get a wooden pickaxe", instruction: "Logs, planks, pickaxe.", done_when: WOODEN },
    { title: "Get a stone pickaxe", instruction: "Stone, then the pickaxe.", done_when: STONE }
  ];
  let firstRun!: Director;
  const one = routed(
    [callTool("set_milestones", { milestones }), callTool("run_next")],
    [
      callTool("run_program", { code: "wooden", timeout_seconds: null }),
      callTool("finish", { success: true, summary: "wooden", criterion_observed: null }),
      callTool("update_plan", { steps: [{ title: "Mine 3 stone", status: "in_progress", done_when: { type: "inventory", item: "cobblestone", min: 3 }, note: null }, { title: "Craft it", status: "pending", done_when: STONE, note: null }], criterion: null }),
      callTool("run_program", { code: "stone", timeout_seconds: null }),
      (request) =>
        new Promise((_, reject) => {
          request.signal?.addEventListener("abort", () => reject(new Error("aborted")));
          setTimeout(() => firstRun.stop("stopped by the user"), 5);
        })
    ]
  );
  firstRun = new Director({ llm: one.llm, body, goal: "Obtain a stone pickaxe.", checkIntervalMs: 10, ...stores() });
  const stopped = await firstRun.run();
  assert.equal(stopped.outcome, "stopped");
  const saved = JSON.parse(fs.readFileSync(firstRun.tasks.planFile as string, "utf8"));
  assert.deepEqual(saved.milestones.map((m: { status: string; attempts: number; failures: number }) => [m.status, m.attempts, m.failures]), [["done", 1, 0], ["pending", 1, 0]], "a stopped worker is no failure");
  assert.equal(saved.stepsFor, "Get a stone pickaxe");
  assert.equal(saved.steps[0].tries.errors, 1);

  const two = routed(
    [
      (request) => {
        const first = (request.items[0] as UserItem).text;
        assert.match(first, /You are resuming this task, not starting it\. It was begun just now and worked on in 1 earlier session/);
        assert.match(first, /\n1\. \[done\] Get a wooden pickaxe\. Was: held just now\. Now: holds \(inventory wooden_pickaxe 1\/1\)\. 1 worker run\./);
        assert.match(first, /\n2\. \[pending\] Get a stone pickaxe\. Was: never held\. Now: does NOT hold \(inventory stone_pickaxe 0\/1\)\. 1 worker run\./);
        assert.match(first, /Go on: run_next for the next milestone that is not done/);
        return callTool("run_next");
      },
      callTool("finish", { success: true, summary: "both" })
    ],
    [
      (request) => {
        const first = (request.items[0] as UserItem).text;
        assert.match(first, /^You are one worker in a longer run\./);
        assert.match(first, /You are resuming this task, not starting it\. An earlier worker on this milestone left the steps below\./);
        assert.match(first, /1\. \[in progress\] Mine 3 stone\. Was: never held\. Now: does NOT hold \(inventory cobblestone 0\/3\)\.\n {3}Tried: 1 program \(0 ok, 1 error\); latest failures: just now error not_found: no stone within 32\./);
        return callTool("run_program", { code: "stone again", timeout_seconds: null });
      },
      callTool("finish", { success: true, summary: "stone", criterion_observed: null })
    ]
  );
  const secondRun = new Director({ llm: two.llm, body, goal: "Obtain a stone pickaxe.", checkIntervalMs: 10, ...stores() });
  const result = await secondRun.run();
  assert.equal(result.outcome, "finished");
  assert.deepEqual(result.milestones.map((m) => m.status), ["done", "done"]);
  assert.equal(result.workers, 1, "only the open milestone ran");
  const entry = secondRun.tasks.journal[0];
  assert.equal(entry.outcome, "finished");
  assert.equal(entry.sessions, 2);
});

test("the director's context lists no knowledge packs (it has no recall to read them); its workers' contexts do (5e part 0)", async () => {
  const { run, director, worker } = setup(
    [callTool("set_milestones", { milestones: [{ title: "Get a wooden pickaxe", instruction: "Logs, then the pickaxe.", done_when: WOODEN }] }), callTool("finish", { success: true, summary: "done" })],
    [callTool("run_program", { code: "wooden", timeout_seconds: null }), callTool("finish", { success: true, summary: "made it" })],
    (_code, world) => {
      world.inventory.wooden_pickaxe = 1;
      return {};
    },
    { memory: MemoryStore.inMemory().withPacks(shippedPacks()) }
  );
  await run.run();
  const first = (director.requests[0].items[0] as UserItem).text;
  assert.doesNotMatch(first, /Knowledge packs/);
  assert.ok(director.requests[0].tools.every((t) => t.name !== "recall"), "the director has no recall");
  assert.match((worker.requests[0].items[0] as UserItem).text, /Knowledge packs: facts for some kinds of task/);
});

test("over milestones: a death in one worker's milestone is in the next worker's first observation, with its clock (5f, long tasks)", async () => {
  const { DeathWatch } = await import("./deathWatch");
  const body = fakeBody((code, world) => {
    if (code === "die") world.addEvent({ type: "death", position: { x: 5, y: 20, z: 5 }, dimension: "overworld", carried: { iron_sword: 1 } });
    return {};
  });
  const seen: string[] = [];
  const { llm } = routed(
    [
      callTool("set_milestones", {
        milestones: [
          { title: "Explore the cave", instruction: "Look around.", done_when: null },
          { title: "Fetch the sword", instruction: "Get it back.", done_when: null }
        ]
      }),
      callTool("run_next"),
      callTool("finish", { success: true, summary: "both" })
    ],
    [
      callTool("run_program", { code: "die", timeout_seconds: null }),
      callTool("finish", { success: true, summary: "explored" }),
      (request) => {
        seen.push((request.items[0] as UserItem).text);
        return callTool("finish", { success: true, summary: "fetched" });
      }
    ]
  );
  const run = new Director({ llm, body, memory: MemoryStore.inMemory(), goal: "Explore and fetch.", checkIntervalMs: 10, deaths: new DeathWatch(body), deadline: Date.now() + 3600_000 });
  await run.run();
  assert.equal(seen.length, 1);
  assert.match(seen[0], /Your things from the death \d+ s ago at \(5, 20, 5\)[^:]*: iron_sword 1\. They lie there for about/);
});
