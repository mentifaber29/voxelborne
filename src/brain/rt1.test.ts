// rt1 (docs/phases/rt1.md), the owner's word of 2026-12-13: no fixed word list decides about a task any more; the lists are
// the net under a model call that failed. The first two: whether a task is a run for the ender dragon (the switch about
// twenty of the body's rules read, src/body/bowLock.ts isEndRun) and what it asks for in the End beyond the kill
// (src/body/endExit.ts). Until now src/brain/endRun.ts read both off English words, so "complete minecraft" and "kill the
// ender dragon" said in German played without the End run's rules. Now the task router says both in its one call before the first turn.
// Fake body, scripted model.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TaskAgent, type TaskAgentOptions } from "./agent";
import { DIRECTOR_PROMPT } from "./director";
import { endRunGoal, endStayGoal } from "./endRun";
import { FakeLlmClient, callTool } from "./llm/fakeClient";
import type { LlmClient } from "./llm/types";
import { MemoryStore } from "./memory/store";
import { TaskRouter, describeRoute, parseRoute, routeByRules, routeTool, routerPrompt, type TaskRoute, type TaskRouting } from "./router";
import { partRouter } from "./spawn/hive";
import { TaskQueue } from "./tasks/queue";
import { TaskStore } from "./tasks/store";
import { fakeBody, type FakeBody } from "./testing/fakeBody";

const SPANISH = "Mata al dragón del End.";
const VAGUE = "complete minecraft";
const ENGLISH = "Kill the ender dragon. You start as a new player with an empty inventory.";

test("the words the lists know are English: the owner's two goals got no End run before", () => {
  assert.equal(endRunGoal(ENGLISH), true);
  assert.equal(endRunGoal(SPANISH), false);
  assert.equal(endRunGoal(VAGUE), false);
  assert.equal(endStayGoal("Kill the ender dragon, then get an elytra from an End city."), "end_city");
  assert.equal(endStayGoal("Mata al dragón del End y luego tráeme una elytra de una ciudad del End."), "elytra", "only because the item's name is the same word");
  assert.equal(endStayGoal("Mata al dragón del End y quédate luego en el End."), null);
});

test("the router's answer carries both: a dragon run, and what to stay for (only in a dragon run, kept short)", () => {
  const tool = routeTool();
  const schema = tool.parameters as { properties: Record<string, { type: unknown }>; required: string[] };
  assert.deepEqual(schema.required, ["reason", "groups", "agents", "dragon_run", "end_stay"]);
  assert.equal(schema.properties.dragon_run?.type, "boolean");
  assert.deepEqual(schema.properties.end_stay?.type, ["string", "null"]);

  assert.deepEqual(parseRoute({ reason: "the whole game", groups: [], agents: null, dragon_run: true, end_stay: null }), { groups: [], agents: null, endRun: true, endStay: null, why: "the whole game" });
  assert.deepEqual(parseRoute({ reason: "x", groups: [], agents: null, dragon_run: true, end_stay: "  an elytra\nfrom an End city " }), { groups: [], agents: null, endRun: true, endStay: "an elytra from an End city", why: "x" });
  assert.deepEqual(parseRoute({ reason: "x", groups: [], agents: null, dragon_run: true, end_stay: "" }), { groups: [], agents: null, endRun: true, endStay: null, why: "x" }, "empty is none");
  assert.deepEqual(parseRoute({ reason: "x", groups: [], agents: null, dragon_run: false, end_stay: "an End city" }), { groups: [], agents: null, endRun: false, endStay: null, why: "x" }, "no dragon run: nothing to stay for after a kill");
  const long = parseRoute({ reason: "x", groups: [], agents: null, dragon_run: true, end_stay: "y".repeat(500) });
  assert.equal(typeof long !== "string" && long.endStay?.length, 120);
  // An answer that does not say (a model without strict tools): the two flags are absent, not false.
  const silent = parseRoute({ reason: "x", groups: ["building"], agents: null });
  assert.ok(typeof silent !== "string" && !("endRun" in silent) && !("endStay" in silent));
  const odd = parseRoute({ reason: "x", groups: [], agents: null, dragon_run: "yes", end_stay: "the egg" });
  assert.ok(typeof odd !== "string" && !("endRun" in odd) && !("endStay" in odd), "not true or false: not said");

  // The instructions ask for it in any wording and language, and name what is no dragon run.
  const prompt = routerPrompt();
  assert.match(prompt, /You decide three things about it and answer by calling route_task\./);
  assert.match(prompt, /3\. Whether the task is a run for the ender dragon\./);
  for (const said of ["in whatever words and language", "complete Minecraft", "beat the game", "finding the stronghold", "For a part of a larger task, true only when the part itself is to fight the dragon."]) assert.ok(prompt.includes(said), said);
});

test("the model's word is the route's; the lists decide only where the call failed or the answer did not say", async () => {
  const llm = new FakeLlmClient([
    callTool("route_task", { reason: "the whole game", groups: [], agents: null, dragon_run: true, end_stay: null }),
    callTool("route_task", { reason: "the dragon, then the elytra", groups: [], agents: null, dragon_run: true, end_stay: "an elytra from an End city" }),
    callTool("route_task", { reason: "pearls only", groups: [], agents: null, dragon_run: false, end_stay: null }),
    // An answer of before rt1, or of a model that left the fields out.
    callTool("route_task", { reason: "the dragon", groups: [], agents: null })
  ]);
  const router = new TaskRouter({ llm });
  const vague = await router.route({ id: "a", goal: VAGUE });
  assert.deepEqual([vague.by, vague.endRun, vague.endStay], ["model", true, null]);
  const stay = await router.route({ id: "b", goal: "Mata al dragón del End y tráeme luego una elytra." });
  assert.deepEqual([stay.endRun, stay.endStay], [true, "an elytra from an End city"]);
  // The list would have said yes ("dragon" is in the ask): the model read that the task stops short of it.
  const pearls = await router.route({ id: "c", goal: "Obtain 12 ender pearls for the eyes the dragon run needs." });
  assert.equal(endRunGoal("Obtain 12 ender pearls for the eyes the dragon run needs."), true);
  assert.deepEqual([pearls.by, pearls.endRun], ["model", false]);
  const silent = await router.route({ id: "d", goal: ENGLISH });
  assert.deepEqual([silent.by, silent.endRun, silent.endStay], ["model", true, null], "not said: the goal's words");

  // A call that fails: the rules, with the lists.
  const broken: LlmClient = { name: "fake:broken", complete: async () => Promise.reject(new Error("503")) };
  const fell = await new TaskRouter({ llm: broken }).route({ id: "e", goal: ENGLISH });
  assert.deepEqual([fell.by, fell.endRun, fell.endStay], ["rules", true, null]);
  const lost = await new TaskRouter({ llm: broken }).route({ id: "f", goal: SPANISH });
  assert.deepEqual([lost.by, lost.endRun], ["rules", false], "the net is English: a failed call still misses the Spanish goal");
  assert.deepEqual(routeByRules("Kill the ender dragon, then loot an End city."), { groups: [], agents: null, endRun: true, endStay: "end_city", by: "rules", why: "the goal's words" });

  assert.equal(describeRoute(vague), "no extra tools, a run for the dragon (fake:scripted: the whole game)");
  assert.equal(describeRoute(stay), "no extra tools, a run for the dragon (then in the End: an elytra from an End city) (fake:scripted: the dragon, then the elytra)");
  assert.equal(describeRoute(pearls), "no extra tools (fake:scripted: pearls only)", "no dragon run reads as before");
});

test("a sub-agent's part keeps what the router said of the part, not of the task it is a part of", async () => {
  const llm = new FakeLlmClient([callTool("route_task", { reason: "rods for the eyes", groups: [], agents: null, dragon_run: false, end_stay: null })]);
  const part = await partRouter(new TaskRouter({ llm }), { goal: ENGLISH, groups: [] }).route({ id: "p", goal: "Collect 7 blaze rods and put them into the chest at the portal." });
  assert.deepEqual([part.endRun, part.endStay], [false, null]);
});

interface Told {
  endRun: boolean[];
  endStay: Array<string | null>;
}

function listeningBody(): FakeBody & { told: Told } {
  const body = fakeBody() as FakeBody & { told: Told };
  body.told = { endRun: [], endStay: [] };
  body.setEndRun = (on) => void body.told.endRun.push(on);
  body.setEndStay = (why) => void body.told.endStay.push(why);
  return body;
}

function agentWith(llm: LlmClient, body: FakeBody, options: Partial<TaskAgentOptions>) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-rt1-test-"));
  const s = { memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Bot"), queue: TaskQueue.open(root, "w", "Bot") };
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const agent = new TaskAgent({ llm, body, ...s, pollMs: 15, checkIntervalMs: 10, untilEmpty: true, trace: (type, data) => void traces.push({ type, data }), ...options });
  return { agent, queue: s.queue, traces };
}

const finish = callTool("finish", { success: true, summary: "done", criterion_observed: null });
const routing = (route: Partial<TaskRoute>): TaskRouting => ({ route: async () => ({ groups: [], agents: null, by: "model", why: "the test's word", ...route }) });

test("the body is told the End run's mode from the route at the task's start; with no route the goal's words decide, as before", async () => {
  // The Spanish goal with the router: on, and what to stay for.
  const routed = listeningBody();
  const a = agentWith(new FakeLlmClient([finish]), routed, { router: routing({ endRun: true, endStay: "an elytra from an End city" }) });
  a.queue.add({ goal: SPANISH, by: "cli" });
  await a.agent.run();
  assert.deepEqual(routed.told, { endRun: [true], endStay: ["an elytra from an End city"] });
  const route = a.traces.find((t) => t.type === "agent_task_route")?.data;
  assert.deepEqual([route?.endRun, route?.endStay], [true, "an elytra from an End city"]);
  assert.deepEqual(a.traces.find((t) => t.type === "brain_start")?.data.endRun, { on: true, stay: "an elytra from an End city", by: "route" });

  // The router says no where the list would say yes.
  const no = listeningBody();
  const b = agentWith(new FakeLlmClient([finish]), no, { router: routing({ endRun: false, endStay: null }) });
  b.queue.add({ goal: ENGLISH, by: "cli" });
  await b.agent.run();
  assert.deepEqual(no.told, { endRun: [false], endStay: [null] });

  // No router (BRAIN_ROUTER=rules): the words, for the English goal as it always was, and the Spanish one missed.
  for (const [goal, on] of [[ENGLISH, true], [SPANISH, false]] as const) {
    const body = listeningBody();
    const c = agentWith(new FakeLlmClient([finish]), body, {});
    c.queue.add({ goal, by: "cli" });
    await c.agent.run();
    assert.deepEqual(body.told, { endRun: [on], endStay: [null] }, goal);
    assert.deepEqual(c.traces.find((t) => t.type === "brain_start")?.data.endRun, { on, stay: null, by: "words" });
  }

  // A route that does not say (a stand-in of before rt1): the words too.
  const silent = listeningBody();
  const d = agentWith(new FakeLlmClient([finish]), silent, { router: routing({}) });
  d.queue.add({ goal: ENGLISH, by: "cli" });
  await d.agent.run();
  assert.deepEqual(silent.told, { endRun: [true], endStay: [null] });
});

test("with a director the task's word holds for every milestone's worker, whatever its title names", async () => {
  const body = listeningBody();
  const director = new FakeLlmClient([
    callTool("set_milestones", { milestones: [{ title: "Get wood and a pickaxe", instruction: "Collect logs.", done_when: null }, { title: "Reach the Nether", instruction: "Cast a portal.", done_when: null }] }),
    callTool("run_next"),
    callTool("finish", { success: true, summary: "both" })
  ]);
  const worker = new FakeLlmClient([finish, finish]);
  const llm: LlmClient = { name: "fake:routed", complete: (request) => (request.system === DIRECTOR_PROMPT ? director.complete(request) : worker.complete(request)) };
  const a = agentWith(llm, body, { director: true, router: routing({ endRun: true, endStay: null }) });
  a.queue.add({ goal: VAGUE, by: "cli" });
  await a.agent.run();
  assert.deepEqual(body.told.endRun, [true, true], "each worker's loop told the body: on, though no title names the dragon");
});
