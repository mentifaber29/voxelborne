// Round mode1 (docs/phases/mode1.md): a task mode in the brain (src/core/taskModes.ts). The router is offered every mode as a
// group for every task, with nothing to switch on first (mode13); a mode's pack is a task's only when the route names it, and
// the body is told. A task whose route names none has no line of any.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEEP_DARK, TASK_MODES, taskMode } from "../core/taskModes";
import { FakeLlmClient, callTool } from "./llm/fakeClient";
import type { LlmRequest, ToolResultItem, UserItem } from "./llm/types";
import { Brain } from "./loop";
import { packsDigest, recallText } from "./memory/digest";
import { MemoryStore } from "./memory/store";
import { packClosed, shippedPacks } from "./packs/library";
import { ROUTER_GROUPS, RulesRouter, TOOL_GROUPS, TaskRouter, modeGroup, routeByRules, routeTool, routerPrompt } from "./router";
import { taskRouterFor } from "./routerClient";
import { fakeBody } from "./testing/fakeBody";

const LIBRARY = shippedPacks();
const WARDEN = "Kill the warden and pick up the sculk catalyst it drops. You stand in the deep dark at the edge of an ancient city.";
const CITY = "Go into the ancient city and stand at its centre.";
const first = (request: LlmRequest): string => (request.items[0] as UserItem).text;

test("mode13: every mode is a group of the router for every task, with nothing set: its lines in the instructions, its id in the schema and in the route", async () => {
  assert.deepEqual(ROUTER_GROUPS.map((g) => g.id), [...TOOL_GROUPS.map((g) => g.id), ...TASK_MODES.map((m) => m.id)]);
  for (const mode of TASK_MODES) {
    assert.ok(routerPrompt().includes(`- "${mode.id}": adds ${mode.adds}`), mode.id);
    assert.ok(JSON.stringify(routeTool()).includes(`"${mode.id}"`), mode.id);
  }
  // A setting of before the round is read by nobody.
  for (const env of [{}, { BRAIN_MODES: "" }, { BRAIN_MODES: "iron_golem" }] as NodeJS.ProcessEnv[]) {
    const llm = new FakeLlmClient([callTool("route_task", { reason: "a warden to kill", groups: [DEEP_DARK], agents: null }), callTool("route_task", { reason: "ore", groups: [], agents: null })]);
    const router = taskRouterFor(env, "model", llm);
    assert.ok(router instanceof TaskRouter);
    const route = await router.route({ id: "t1", goal: WARDEN });
    assert.equal(llm.requests[0]?.system, routerPrompt());
    assert.deepEqual(llm.requests[0]?.tools, [routeTool()]);
    assert.deepEqual(route.groups, [DEEP_DARK]);
    assert.equal(route.by, "model");
    assert.deepEqual((await router.route({ id: "t2", goal: "Mine 3 diamonds." })).groups, [], "the model's word: another task has none");
  }
});

test("mode1: the net under a router that failed or is switched to the rules: the mode's words in what the task asks for", async () => {
  const byWords = (goal: string): string[] => routeByRules(goal).groups;
  assert.deepEqual(byWords(WARDEN), [DEEP_DARK]);
  assert.deepEqual(byWords(CITY), [DEEP_DARK]);
  assert.deepEqual(byWords("Bring me 3 echo shards."), [DEEP_DARK]);
  assert.deepEqual(byWords("Find the stronghold."), []);
  assert.deepEqual(byWords("Build a small house."), ["building"], "the tool groups' own rules as before");
  assert.equal(modeGroup(taskMode(DEEP_DARK)!).byWords?.("Obtain a diamond."), false);

  // The call failed: the rules, the modes' words among them.
  const broken = new FakeLlmClient([
    () => {
      throw new Error("no connection");
    }
  ]);
  const failed = await taskRouterFor({}, "model", broken).route({ id: "t1", goal: WARDEN });
  assert.deepEqual([failed.groups, failed.by], [[DEEP_DARK], "rules"]);

  // BRAIN_ROUTER=rules: the rules as a routing, and no model asked.
  const llm = new FakeLlmClient([]);
  const rules = taskRouterFor({ BRAIN_ROUTER: "rules" }, "model", llm);
  assert.ok(rules instanceof RulesRouter);
  assert.equal(rules.model, "rules");
  assert.deepEqual((await rules.route({ id: "t1", goal: WARDEN })).groups, [DEEP_DARK]);
  assert.deepEqual((await rules.route({ id: "t2", goal: "Kill the ender dragon." })).groups, []);
  assert.equal((await rules.route({ id: "t2", goal: "Kill the ender dragon." })).endRun, true, "the End run's words as the rules read them");
  assert.equal(llm.requests.length, 0);
});

test("mode1: the mode's pack is a task's only when its route names the mode: not listed, not marked, not given by recall otherwise", () => {
  const pack = LIBRARY.packs.find((p) => p.id === DEEP_DARK);
  assert.ok(pack, "packs/deep_dark.md");
  assert.equal(pack.when, DEEP_DARK);
  assert.equal(packClosed(pack, [DEEP_DARK]), false);
  assert.equal(packClosed(pack, []), true);
  assert.equal(packClosed(pack, ["building", "settlement"]), true);
  assert.equal(packClosed(pack, undefined), true, "no route at all");
  // golem1: but for the packs of the other task modes, closed the same way.
  for (const other of LIBRARY.packs.filter((p) => !TASK_MODES.some((m) => m.id === p.when))) assert.equal(packClosed(other, []), false, `${other.id}: every pack of before is open as before`);

  const fits = (goal: string, groups?: string[]): boolean => LIBRARY.fitting(goal, "overworld", groups).some((f) => f.pack.id === DEEP_DARK);
  assert.equal(fits(WARDEN, [DEEP_DARK]), true);
  assert.equal(fits(WARDEN, []), false, "the router said no");
  assert.equal(fits(WARDEN), false, "no route: the words never open a mode's pack");

  const memory = MemoryStore.inMemory().withPacks(LIBRARY);
  const listed = (groups?: string[]): boolean => packsDigest(memory, null, { goal: WARDEN, ...(groups ? { groups } : {}) }).includes(`- ${DEEP_DARK}: `);
  assert.equal(listed([DEEP_DARK]), true);
  assert.equal(listed([]), false);
  assert.equal(listed(), false);
  assert.match(packsDigest(memory, null, { goal: WARDEN, groups: [DEEP_DARK] }), new RegExp(`- ${DEEP_DARK}: .*\\[fits this task`));

  const closed = (groups: string[]) => (p: { when?: string }) => packClosed(p, groups);
  const now = new Date();
  assert.match(recallText(memory, DEEP_DARK, null, now, [], undefined, undefined, closed([DEEP_DARK])), /A sculk sensor hears within 8 blocks/);
  assert.match(recallText(memory, "warden", null, now, [], undefined, undefined, closed([DEEP_DARK])), /A sculk sensor hears within 8 blocks/, "by one of its names");
  assert.equal(recallText(memory, DEEP_DARK, null, now, [], undefined, undefined, closed([])), `Nothing in memory matches "${DEEP_DARK}".`);
  assert.equal(recallText(memory, "warden", null, now, [], undefined, undefined, closed([])), 'Nothing in memory matches "warden".');
  assert.match(recallText(memory, "caves", null, now, [], undefined, undefined, closed([])), /mc\.exploreCave/, "the other packs as before");
});

async function run(groups: readonly string[] | undefined, recall: string): Promise<{ told: string[][]; first: string; recalled: string; start: Record<string, unknown> | undefined }> {
  const llm = new FakeLlmClient([callTool("recall", { query: recall }), callTool("finish", { success: false, summary: "enough", criterion_observed: null })]);
  const body = fakeBody();
  const told: string[][] = [];
  body.setTaskModes = (ids) => void told.push([...ids]);
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const brain = new Brain({ llm, body, goal: WARDEN, memory: MemoryStore.inMemory().withPacks(LIBRARY), trace: (type, data) => traces.push({ type, data: data ?? {} }), checkIntervalMs: 10, ...(groups ? { groups } : {}) });
  await brain.run();
  const recalled = brain.conversation.filter((i): i is ToolResultItem => i.type === "tool_result").map((i) => i.output)[0] ?? "";
  return { told, first: first(llm.requests[0]!), recalled, start: traces.find((t) => t.type === "brain_start")?.data };
}

test("mode1: a task's loop tells the body its modes, shows the mode's pack and gives it by recall; a task without the mode has no line of it", async () => {
  const inMode = await run([DEEP_DARK], DEEP_DARK);
  // mode14: told at the start and taken back at the end.
  assert.deepEqual(inMode.told, [[DEEP_DARK], []]);
  assert.deepEqual(inMode.start?.modes, [DEEP_DARK]);
  assert.match(inMode.first, new RegExp(`\\n- ${DEEP_DARK}: `));
  assert.match(inMode.recalled, /A sculk sensor hears within 8 blocks/);

  for (const groups of [[], ["building"], undefined] as Array<string[] | undefined>) {
    const plain = await run(groups, DEEP_DARK);
    assert.deepEqual(plain.told, [[], []], "told none at the start and none at the end");
    assert.ok(!("modes" in (plain.start ?? {})), "the trace's record as before");
    assert.ok(!plain.first.includes(DEEP_DARK), "the first message names no such pack");
    assert.ok(!plain.recalled.includes("sculk sensor"), "recall gives none of it");
  }
});

test("mode14: a task's modes are taken back from the body when its run ends, also one that ends in an error", async () => {
  const told: string[][] = [];
  const body = fakeBody();
  body.setTaskModes = (ids) => void told.push([...ids]);
  // A model that fails with what no retry mends: the run throws, and the body is left with no mode all the same.
  const llm = { name: "fake:broken", complete: async () => Promise.reject(new Error("the model is gone")) };
  const brain = new Brain({ llm, body, goal: WARDEN, memory: MemoryStore.inMemory().withPacks(LIBRARY), checkIntervalMs: 10, groups: [DEEP_DARK] });
  await assert.rejects(() => brain.run(), /the model is gone/);
  assert.deepEqual(told, [[DEEP_DARK], []]);
});
