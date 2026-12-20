// rt2 (docs/phases/rt2.md), the owner's word of 2026-12-13: which knowledge packs fit is decided per plan step by a
// model (src/brain/stepRouter.ts), not once per task by the goal's words. One short call when the step worked on
// changes; its packs that are not in the conversation yet end the tool result that changed the step; after a
// compaction and in a context made anew the digest marks the step's packs. The goal's words (PackLibrary.fitting)
// are the net: a process without a router, a call that failed. Where the bot is stays code's mark.
// Fake body, scripted model.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import "../core/testing/keepLoop";
import { TaskAgent } from "./agent";
import { FakeLlmClient, callTool, lastToolResult, type FakeTurn } from "./llm/fakeClient";
import type { LlmClient, LlmRequest, ToolResultItem, UserItem } from "./llm/types";
import { Brain, type BrainOptions } from "./loop";
import { packsDigest } from "./memory/digest";
import { MemoryStore } from "./memory/store";
import { shippedPacks } from "./packs/library";
import { SAVE_BEFORE_COMPACTION, SUMMARY_INSTRUCTION } from "./prompt";
import { TaskRouter, announcing, type TaskRouting } from "./router";
import { partRouter } from "./spawn/hive";
import { STEP_TIMEOUT_MS, askStep, parseStep, routeStep, stepByRules, stepLine, stepMessage, stepPrompt, stepTool, type StepAsk, type StepPack, type StepRoute, type StepRouting } from "./stepRouter";
import { TaskQueue } from "./tasks/queue";
import { TaskStore, type SavedTask } from "./tasks/store";
import { fakeBody, type FakeBody, type ProgramBehaviour } from "./testing/fakeBody";

const LIBRARY = shippedPacks();
const PACKS: StepPack[] = LIBRARY.packs.filter((p) => p.when === undefined).map((p) => ({ id: p.id, title: p.title, for: p.for }));
const DRAGON = "Kill the ender dragon.";
const NETHER = "Get into the Nether.";
const BUCKET = "Get a water bucket";
const CAST = "Cast a Nether portal at the lava lake";

const ask = (over: Partial<StepAsk> = {}): StepAsk => ({
  goal: DRAGON,
  steps: [
    { title: "Get wood and stone tools", status: "done" },
    { title: CAST, status: "in_progress" },
    { title: "Find the fortress", status: "pending" }
  ],
  at: 1,
  dimension: "overworld",
  packs: PACKS,
  fallback: ["nether"],
  ...over
});

test("the step call: a strict tool made from the packs there are, the task and the plan with the step marked, the answer held to the packs", () => {
  const tool = stepTool(PACKS);
  const schema = tool.parameters as { properties: { packs: { items: { enum: string[] } } }; required: string[]; additionalProperties: boolean };
  assert.equal(tool.name, "mark_step");
  assert.deepEqual(schema.required, ["reason", "packs", "underground", "magma_cubes"], "strict: every field required (rt5: the two marks of the step's work)");
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.properties.packs.items.enum, PACKS.map((p) => p.id));
  assert.ok(!schema.properties.packs.items.enum.includes("building"), "a group's pack only for a task of that group");

  const prompt = stepPrompt(PACKS);
  for (const p of PACKS) assert.ok(prompt.includes(`- "${p.id}": ${p.title}. For ${p.for}.`), p.id);
  assert.match(prompt, /answer by calling mark_step\./);
  assert.match(prompt, /A title that says little by itself \("Preparations", "Next stage"\)/);
  assert.match(prompt, /An empty list is a good answer\./);
  // Every pack an example names is a pack there is.
  for (const id of ["nether", "obsidian", "stronghold", "end_fight", "diamonds", "endermen"]) assert.ok(LIBRARY.get(id), id);

  assert.equal(
    stepMessage(ask({ partOf: "Beat the game with two agents." })),
    `The task: "Kill the ender dragon."\nIt is a part of this larger task: "Beat the game with two agents."\n\nThe plan:\n1. [done] Get wood and stone tools\n2. [in progress] ${CAST}   <- the step that starts now\n3. [pending] Find the fortress\nThe agent is in overworld.\n\nThe step that starts now: 2. ${CAST}`
  );

  assert.deepEqual(parseStep({ reason: " lava and a bucket ", packs: ["obsidian", "flying", "nether", "nether"] }, PACKS), { packs: ["obsidian", "nether"].sort((a, b) => PACKS.findIndex((p) => p.id === a) - PACKS.findIndex((p) => p.id === b)), why: "lava and a bucket" });
  assert.deepEqual(parseStep({ reason: "wood", packs: [] }, PACKS), { packs: [], why: "wood" });
  assert.equal(typeof parseStep({ reason: "x", packs: "nether" }, PACKS), "string");
  assert.equal(typeof parseStep(null, PACKS), "string");
});

test("never in the way: an answer without the call is asked once more; a failed, slow or refused call is the title's words, and says so", async () => {
  const llm = new FakeLlmClient([callTool("mark_step", { reason: "the cast needs both", packs: ["obsidian", "nether"] }, { usage: { inputTokens: 700, cachedInputTokens: 600, outputTokens: 20 } })]);
  const route = await routeStep(llm, ask(), { cacheKey: "k" });
  assert.deepEqual([route.by, [...route.packs].sort(), route.why, route.model], ["model", ["nether", "obsidian"], "the cast needs both", "fake:scripted"]);
  assert.deepEqual(route.usage, { inputTokens: 700, cachedInputTokens: 600, outputTokens: 20 });
  assert.equal(llm.requests[0]?.system, stepPrompt(PACKS));
  assert.deepEqual(llm.requests[0]?.tools.map((t) => t.name), ["mark_step"]);
  assert.equal(llm.requests[0]?.cacheKey, "k");

  const twice = new FakeLlmClient([{ text: "The nether pack." }, callTool("mark_step", { reason: "x", packs: ["nether"] })]);
  const second = await askStep(twice, ask());
  assert.deepEqual([second.route?.packs, second.calls], [["nether"], 2]);
  assert.equal((twice.requests[1]?.items.at(-1) as UserItem).text, "Answer by calling mark_step.");

  const never = await routeStep(new FakeLlmClient([{ text: "no" }, { text: "no" }]), ask());
  assert.deepEqual([never.by, never.packs], ["rules", ["nether"]]);
  assert.match(never.why, /the step router's answer was none \(the step router answered without calling mark_step\): the step's words decided/);

  const broken: LlmClient = { name: "fake:broken", complete: async () => Promise.reject(new Error("503 from the provider")) };
  const thrown = await routeStep(broken, ask({ fallback: [] }));
  assert.deepEqual([thrown.by, thrown.packs], ["rules", []]);
  assert.match(thrown.why, /could not be asked \(503 from the provider\)/);

  const slow: LlmClient = { name: "fake:slow", complete: (request: LlmRequest) => new Promise((_resolve, reject) => request.signal?.addEventListener("abort", () => reject(new Error("aborted")))) };
  const cut = await routeStep(slow, ask(), { timeoutMs: 20 });
  assert.deepEqual([cut.by, cut.packs], ["rules", ["nether"]]);
  assert.ok(STEP_TIMEOUT_MS <= 10_000, "the working model waits for this result");

  let asked = 0;
  const spent: LlmClient = { name: "fake:spent", limit: () => "the budget of $5 is spent", complete: async () => { asked += 1; throw new Error("not reached"); } };
  const refused = await routeStep(spent, ask());
  assert.equal(asked, 0);
  assert.match(refused.why, /the step router was not asked \(the budget of \$5 is spent\)/);
  assert.deepEqual(stepByRules(ask()), { packs: ["nether"], by: "rules", why: "the step's words" });
});

test("the line for the model: the step's packs that are not in the conversation yet, none when there is none to read", () => {
  assert.equal(stepLine(CAST, []), null);
  assert.equal(stepLine(CAST, ["nether"]), `For the step you are on now ("${CAST}") the knowledge pack "nether" has the facts: read it with recall and its name (recall("nether")) before you work on the step.`);
  assert.equal(stepLine(CAST, ["nether", "obsidian"]), `For the step you are on now ("${CAST}") the knowledge packs "nether", "obsidian" have the facts: read each with recall and its name (recall("nether")) before you work on the step.`);
  assert.ok((stepLine(`${"long ".repeat(40)}title`, ["food"]) ?? "").length < 260, "a long title is cut");
});

test("the marks: with a step the goal's words mark nothing, the step's packs are marked, where the bot is stays code's", () => {
  const ids = (found: Array<{ pack: { id: string } }>): string[] => found.map((f) => f.pack.id).sort();
  // Before, and still without a step router: the words of "Kill the ender dragon." from the first minute.
  assert.deepEqual(ids(LIBRARY.fitting(DRAGON, "overworld")), ["end_fight", "stronghold"]);
  assert.deepEqual(ids(LIBRARY.fitting("Mata al dragón del End.", "overworld")), [], "the lists are English");
  // A step router decides and there is no step yet: none.
  assert.deepEqual(ids(LIBRARY.fitting(DRAGON, "overworld", [], null)), []);
  const cast = LIBRARY.fitting(DRAGON, "overworld", [], { title: CAST, packs: ["nether", "obsidian"] });
  assert.deepEqual(ids(cast), ["nether", "obsidian"]);
  assert.deepEqual(cast[0]?.why, [`your plan's step "${CAST}"`]);
  // The place: marked by code with a step or without, and beside a step's own mark.
  assert.deepEqual(LIBRARY.fitting(DRAGON, "the_end", [], null).map((f) => [f.pack.id, f.why]), [["end_fight", ["you are in the_end"]]]);
  const there = LIBRARY.fitting(DRAGON, "the_nether", [], { title: "Find the fortress", packs: ["nether"] });
  assert.deepEqual(there.map((f) => [f.pack.id, f.why]), [["nether", [`your plan's step "Find the fortress"`, "you are in the_nether"]]]);
  // A group's pack is its group's, as with a route.
  assert.deepEqual(ids(LIBRARY.fitting("Put up something to live in.", "overworld", ["building"], null)), ["building"]);

  const memory = MemoryStore.inMemory().withPacks(LIBRARY);
  const here = { position: { x: 0, y: 64, z: 0 }, dimension: "overworld" };
  const byWords = packsDigest(memory, here, { goal: DRAGON });
  assert.match(byWords, /- end_fight: .*\[fits this task: (ender dragon|dragon)/);
  const none = packsDigest(memory, here, { goal: DRAGON, step: null });
  assert.ok(!none.includes("[fits this task"), "no step yet: nothing marked");
  assert.match(none, /^Knowledge packs: /, "the packs are listed all the same");
  assert.match(none, /\n- end_fight: /);
  const marked = packsDigest(memory, here, { goal: DRAGON, read: ["obsidian"], step: { title: CAST, packs: ["nether", "obsidian"] } });
  assert.match(marked, new RegExp(`- nether: .*\\[fits this task: your plan's step "${CAST}"\\]`));
  assert.match(marked, new RegExp(`- obsidian: .*\\[fits this task: your plan's step "${CAST}"; read for this task in an earlier context, not in this one\\]`));
  assert.ok(!/- end_fight: .*\[fits/.test(marked));
});

interface Asked {
  asks: StepAsk[];
}

/** A step router that answers by the step's title. */
function steps(byTitle: Record<string, string[]>): StepRouting & Asked {
  const asks: StepAsk[] = [];
  return { asks, step: async (a) => (asks.push(a), { packs: byTitle[a.steps[a.at]?.title ?? ""] ?? [], by: "model", why: "the test's word", model: "fake:steps", usage: { inputTokens: 700, cachedInputTokens: 600, outputTokens: 20 }, ms: 5 }) };
}

const HAS = (item: string) => ({ type: "inventory", item, min: 1 });
const PLAN = (second: "pending" | "in_progress" = "pending") => ({
  steps: [
    { title: BUCKET, status: second === "pending" ? "in_progress" : "done", done_when: HAS("water_bucket"), note: null },
    { title: CAST, status: second, done_when: HAS("flint_and_steel"), note: null }
  ],
  criterion: null
});
const bucket: ProgramBehaviour = (_code, world) => {
  world.inventory.water_bucket = 1;
  world.inventoryChanged();
  return {};
};
const first = (request: LlmRequest): string => (request.items[0] as UserItem).text;
const outputs = (brain: Brain): string[] => brain.conversation.filter((i): i is ToolResultItem => i.type === "tool_result").map((i) => i.output);

function brainWith(script: FakeTurn[], options: Partial<BrainOptions> = {}, behaviour: ProgramBehaviour = bucket) {
  const llm = new FakeLlmClient(script);
  const body = fakeBody(behaviour);
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const brain = new Brain({ llm, body, goal: NETHER, memory: MemoryStore.inMemory().withPacks(LIBRARY), trace: (type, data) => traces.push({ type, data }), checkIntervalMs: 10, ...options });
  return { llm, body, brain, traces };
}

test("one call when the step worked on changes; its unread packs end the tool result that changed it; the same step is not asked again", async () => {
  const router = steps({ [BUCKET]: [], [CAST]: ["nether", "obsidian"] });
  let stored = "";
  const { brain, llm, traces } = brainWith(
    [
      callTool("update_plan", PLAN()),
      (request) => {
        stored = lastToolResult(request);
        return callTool("recall", { query: "obsidian" });
      },
      callTool("run_program", { code: "bucket", timeout_seconds: null }),
      callTool("update_plan", PLAN("in_progress")),
      callTool("observe"),
      callTool("finish", { success: false, summary: "enough", criterion_observed: null })
    ],
    { steps: router }
  );
  await brain.run();
  const out = outputs(brain);

  // The first context: the goal's words mark nothing (they marked nether, food and obsidian from the first minute before).
  assert.ok(!first(llm.requests[0]!).includes("[fits this task"));
  assert.match(first(llm.requests[0]!), /\n- nether: /, "the packs are listed");

  // The plan stored: step 1 is the step; it needs no pack, so the result is the plan's own, to the byte.
  assert.equal(router.asks.length, 2);
  assert.deepEqual([router.asks[0]?.goal, router.asks[0]?.at, router.asks[0]?.dimension], [NETHER, 0, "overworld"]);
  assert.deepEqual(router.asks[0]?.steps, [{ title: BUCKET, status: "in_progress" }, { title: CAST, status: "pending" }]);
  assert.deepEqual(router.asks[0]?.packs.map((p) => p.id), PACKS.map((p) => p.id), "no building pack for a task without the group");
  assert.match(stored, /Next: step 1 "Get a water bucket" \(check: inventory water_bucket 0\/1\)$/);
  assert.equal(out[0], stored);

  // The program's check finished step 1: step 2 is the step now. Its packs end that result; the one read already is not named.
  assert.deepEqual([router.asks[1]?.at, router.asks[1]?.steps.map((s) => s.status)], [1, ["done", "pending"]]);
  assert.deepEqual([...(router.asks[1]?.fallback ?? [])].sort(), ["food", "nether", "obsidian"], "the net, had the call failed: the title's words against the packs' own, and before: nether");
  assert.deepEqual(router.asks[0]?.fallback, [], "a title with none of the lists' words");
  assert.match(out[2] ?? "", /Plan: step 1 "Get a water bucket" is now done/);
  assert.ok((out[2] ?? "").endsWith(`\nFor the step you are on now ("${CAST}") the knowledge pack "nether" has the facts: read it with recall and its name (recall("nether")) before you work on the step.`));

  // The same step again (marked in progress by the model, an observe): nothing asked, nothing said.
  assert.ok(!(out[3] ?? "").includes("For the step you are on now"));
  assert.ok(!(out[4] ?? "").includes("For the step you are on now"));

  const marks = traces.filter((t) => t.type === "brain_step_packs").map((t) => t.data);
  assert.deepEqual(marks.map((m) => [m.step, m.index, m.packs, m.unread, m.by, m.asked]), [
    [BUCKET, 1, [], [], "model", true],
    [CAST, 2, ["nether", "obsidian"].sort((a, b) => PACKS.findIndex((p) => p.id === a) - PACKS.findIndex((p) => p.id === b)), ["nether"], "model", true]
  ]);
  assert.equal(marks[0]?.said, null);
  assert.deepEqual(marks[1]?.usage, { inputTokens: 700, cachedInputTokens: 600, outputTokens: 20 });
});

test("without a step router everything is as before: the goal's words mark the packs at the context's start, no line, no call", async () => {
  const { brain, llm, traces } = brainWith([callTool("update_plan", PLAN()), callTool("run_program", { code: "bucket", timeout_seconds: null }), callTool("finish", { success: false, summary: "enough", criterion_observed: null })]);
  await brain.run();
  assert.match(first(llm.requests[0]!), /- nether: .*\[fits this task: nether/);
  assert.match(first(llm.requests[0]!), /- obsidian: .*\[fits this task: before nether\]/);
  assert.ok(outputs(brain).every((o) => !o.includes("For the step you are on now")));
  assert.equal(traces.filter((t) => t.type === "brain_step_packs").length, 0);
});

test("a step router that fails never holds a result: no line, the run goes on, the trace says why", async () => {
  const failing: StepRouting = { step: async () => Promise.reject(new Error("the channel is gone")) };
  const { brain, traces } = brainWith([callTool("update_plan", PLAN()), callTool("finish", { success: false, summary: "enough", criterion_observed: null })], { steps: failing });
  const result = await brain.run();
  assert.equal(result.outcome, "finished");
  assert.match(outputs(brain)[0] ?? "", /Next: step 1 "Get a water bucket" \(check: inventory water_bucket 0\/1\)$/);
  assert.equal(traces.find((t) => t.type === "brain_step_packs")?.data.error, "the channel is gone");
});

test("after a compaction the digest marks the step's packs, and says which of them the old conversation held", async () => {
  const router = steps({ [BUCKET]: [], [CAST]: ["nether", "obsidian"] });
  const big = { usage: { inputTokens: 60000, cachedInputTokens: 50000, outputTokens: 100 } };
  const lastUser = (request: LlmRequest): string => (request.items.filter((i) => i.type === "user").at(-1) as UserItem).text;
  let fresh = "";
  const { brain } = brainWith(
    [
      callTool("update_plan", PLAN()),
      callTool("recall", { query: "obsidian" }),
      callTool("run_program", { code: "bucket", timeout_seconds: null }, big),
      (request) => (assert.equal(lastUser(request), SAVE_BEFORE_COMPACTION), { calls: [] }),
      (request) => (assert.equal(lastUser(request), SUMMARY_INSTRUCTION), { text: "Done: the bucket. Next: the cast." }),
      (request) => {
        fresh = first(request);
        return callTool("observe");
      },
      callTool("finish", { success: false, summary: "enough", criterion_observed: null })
    ],
    { steps: router, compactAtInputTokens: 50000 }
  );
  const result = await brain.run();
  assert.equal(result.compactions, 1);
  assert.match(fresh, new RegExp(`- nether: .*\\[fits this task: your plan's step "${CAST}"\\]`));
  assert.match(fresh, new RegExp(`- obsidian: .*\\[fits this task: your plan's step "${CAST}"; read for this task in an earlier context, not in this one\\]`));
  assert.ok(!/- food: .*\[fits/.test(fresh), "what the goal's words marked is not marked");
  // The digest said them: the first result of the new context does not say them again, and nothing is asked again.
  assert.ok(!outputs(brain).at(-2)?.includes("For the step you are on now"));
  assert.equal(router.asks.length, 2);
});

test("a task taken up again marks its step's packs from the plan file, with no call; a step it was not asked about comes with the first result", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-rt2-test-"));
  const open = () => ({ memory: MemoryStore.open(root, "world"), tasks: TaskStore.open(root, "world", "Bot") });
  const router = steps({ [BUCKET]: ["food"], [CAST]: ["nether", "obsidian"] });
  const body = fakeBody(bucket);
  let one!: Brain;
  const hang: FakeTurn = (request) =>
    new Promise((_, reject) => {
      request.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      setTimeout(() => one.stop("stopped by the user"), 5);
    });
  const stores = open();
  one = new Brain({ llm: new FakeLlmClient([callTool("update_plan", PLAN()), hang]), body, goal: NETHER, ...stores, steps: router, checkIntervalMs: 10 });
  assert.equal((await one.run()).outcome, "stopped");
  const saved = JSON.parse(fs.readFileSync(stores.tasks.planFile as string, "utf8")) as SavedTask;
  assert.deepEqual(saved.stepPacks, { title: BUCKET, packs: ["food"], by: "model" });
  assert.equal(router.asks.length, 1);

  // A new process, the same step: marked in the digest from the file; the first result says nothing, nothing is asked.
  const llm = new FakeLlmClient([callTool("observe"), callTool("run_program", { code: "bucket", timeout_seconds: null }), callTool("finish", { success: false, summary: "enough", criterion_observed: null })]);
  const two = new Brain({ llm, body, goal: NETHER, ...open(), steps: router, checkIntervalMs: 10 });
  await two.run();
  assert.match(first(llm.requests[0]!), new RegExp(`- food: .*\\[fits this task: your plan's step "${BUCKET}"\\]`));
  const out = outputs(two);
  assert.ok(!(out[0] ?? "").includes("For the step you are on now"));
  // The program finished the step: the next one is asked about, and its packs end that result.
  assert.equal(router.asks.length, 2);
  assert.match(out[1] ?? "", new RegExp(`For the step you are on now \\("${CAST}"\\) the knowledge packs "nether", "obsidian" have the facts`));
});

test("the task's router marks the steps of its agent's plan; a sub-agent's part is told the task it is a part of", async () => {
  const asks: StepAsk[] = [];
  const answer: StepRoute = { packs: ["nether"], by: "model", why: "the test's word" };
  const router: TaskRouting = { route: async () => ({ groups: [], agents: null, by: "model", why: "the test's word" }), step: async (a) => (asks.push(a), answer) };
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-rt2-agent-"));
  const stores = { memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Bot"), queue: TaskQueue.open(root, "w", "Bot") };
  const body: FakeBody = fakeBody(bucket);
  const llm = new FakeLlmClient([callTool("update_plan", PLAN()), (request) => (assert.match(lastToolResult(request), /the knowledge pack "nether" has the facts/), callTool("finish", { success: false, summary: "enough", criterion_observed: null }))]);
  const agent = new TaskAgent({ llm, body, ...stores, pollMs: 15, checkIntervalMs: 10, untilEmpty: true, router: partRouter(router, { goal: DRAGON, groups: [] }) });
  stores.queue.add({ goal: NETHER, by: "cli" });
  await agent.run();
  assert.deepEqual(asks.map((a) => [a.goal, a.partOf, a.steps[a.at]?.title]), [[NETHER, DRAGON, BUCKET]]);

  // The real router: the step is asked of its model with a cache key of its own, and a failure is the words'.
  const real = new TaskRouter({ llm: new FakeLlmClient([callTool("mark_step", { reason: "the cast", packs: ["obsidian"] })]), cacheKey: "mc-task-router" });
  assert.deepEqual((await real.step(ask())).packs, ["obsidian"]);
  const down = new TaskRouter({ llm: { name: "fake:down", complete: async () => Promise.reject(new Error("down")) } });
  assert.deepEqual([(await down.step(ask())).by, (await down.step(ask())).packs], ["rules", ["nether"]]);

  // npm run agent says each task's route on its console: that wrapper passes the step's call on (it had none at first).
  const said: string[] = [];
  const told = announcing(router, (task, route) => void said.push(`${task.goal}: ${route.groups.length}`));
  await told.route({ id: "t", goal: NETHER });
  assert.deepEqual(said, [`${NETHER}: 0`]);
  assert.deepEqual((await told.step?.(ask({ goal: "x" })))?.packs, ["nether"]);
  assert.equal(announcing({ route: router.route }, () => undefined).step, undefined, "a routing without the step's call has none");
});
