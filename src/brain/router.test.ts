import assert from "node:assert/strict";
import { test } from "node:test";
import "../core/testing/keepLoop";
import { taskToolsOf } from "../build/agentTools";
import { isManagerGoal } from "../build/goals";
import { managerGoal } from "../build/townTools";
import { FakeLlmClient, callTool } from "./llm/fakeClient";
import type { LlmClient, LlmRequest } from "./llm/types";
import { shippedPacks } from "./packs/library";
import { TOOL_GROUPS, TaskRouter, askRouter, describeRoute, parseRoute, reasonLeaks, routeByRules, routeTool, routed, routerMessage, routerPrompt, routerSetting, withNeeds, type ToolGroup } from "./router";
import { partRouter } from "./spawn/hive";

const VILLAGE = "build at your current location a fishing village with 5 buildings including a townhall, a market and some fishing huts by the water. buildings should be connected with small paths. use 10 sub-agents for this task.";

test("the answer is held to the list and the bounds: unknown groups dropped, a settlement brings building, agents 1 to 16", () => {
  assert.deepEqual(parseRoute({ reason: "a village", groups: ["settlement"], agents: 11 }), { groups: ["building", "settlement"], agents: 11, why: "a village" });
  assert.deepEqual(parseRoute({ reason: "", groups: ["flying", "building", "building"], agents: null }), { groups: ["building"], agents: null, why: "" });
  assert.deepEqual(parseRoute({ reason: "x", groups: [], agents: 0 }), { groups: [], agents: null, why: "x" }, "no agents is no number");
  assert.deepEqual(parseRoute({ reason: "x", groups: [], agents: 99 }), { groups: [], agents: null, why: "x" }, "more than a process may have");
  assert.equal(typeof parseRoute({ reason: "x", groups: "building", agents: null }), "string");
  assert.equal(typeof parseRoute(null), "string");
  assert.deepEqual(withNeeds(["settlement"]), ["building", "settlement"], "in the list's order");
  // ct2: a town is planned in districts that are settlements: its group brings both.
  assert.deepEqual(withNeeds(["town"]), ["building", "settlement", "town"]);
  assert.deepEqual(parseRoute({ reason: "a town in districts", groups: ["town"], agents: null }), { groups: ["building", "settlement", "town"], agents: null, why: "a town in districts" });
});

test("the instructions, the answer's schema and the checks are made from the list of groups: a new group is one entry", () => {
  const farming: ToolGroup = { id: "farming", adds: "fields and animal pens kept by code", when: "the task is to run a farm over time", not: "getting a few seeds or one steak" };
  const groups = [...TOOL_GROUPS, farming];
  assert.match(routerPrompt(groups), /- "farming": adds fields and animal pens kept by code\.\n {2}Needed when the task is to run a farm over time\.\n {2}Not needed for getting a few seeds or one steak\./);
  const tool = routeTool(groups);
  const schema = tool.parameters as { properties: { groups: { items: { enum: string[] } } }; required: string[]; additionalProperties: boolean };
  assert.deepEqual(schema.properties.groups.items.enum, ["building", "settlement", "town", "farming"]);
  assert.deepEqual(schema.required, ["reason", "groups", "agents", "dragon_run", "end_stay"], "strict: every field required");
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(parseRoute({ reason: "", groups: ["farming"], agents: null }, groups), { groups: ["farming"], agents: null, why: "" });
  assert.deepEqual(parseRoute({ reason: "", groups: ["farming"], agents: null }), { groups: [], agents: null, why: "" }, "a group the list does not have is none");
  // Every group of the real list says all three things a model needs to choose it.
  for (const g of TOOL_GROUPS) assert.ok(g.adds.length > 20 && g.when.length > 20 && g.not.length > 20, g.id);
});

test("one call per task: the model's route, its usage and time; a part is told the task it is a part of", async () => {
  const llm = new FakeLlmClient([callTool("route_task", { reason: "a village with a team", groups: ["building", "settlement"], agents: 11 }, { usage: { inputTokens: 900, cachedInputTokens: 800, outputTokens: 30 } }), callTool("route_task", { reason: "carrying", groups: [], agents: null })]);
  const router = new TaskRouter({ llm, cacheKey: "k" });
  const route = await router.route({ id: "t1", goal: VILLAGE });
  assert.deepEqual(route.groups, ["building", "settlement"]);
  assert.equal(route.agents, 11);
  assert.equal(route.by, "model");
  assert.equal(route.model, "fake:scripted");
  assert.deepEqual(route.usage, { inputTokens: 900, cachedInputTokens: 800, outputTokens: 30 });
  assert.equal(llm.requests[0]?.system, routerPrompt());
  assert.deepEqual(llm.requests[0]?.tools.map((t) => t.name), ["route_task"]);
  assert.equal(llm.requests[0]?.cacheKey, "k");
  // Asked again for the same task (set aside and taken up, a new context): no second call, the same list.
  assert.equal(await router.route({ id: "t1", goal: VILLAGE }), route);
  assert.equal(llm.turnsUsed, 1);

  // A sub-agent's part goes with its parent's task and what that was given.
  const part = await partRouter(router, { goal: VILLAGE, groups: route.groups }).route({ id: "t2", goal: "Bring 64 cobblestone to the chest at (247, 64, -20)." });
  assert.deepEqual(part.groups, []);
  assert.equal(part.agents, null, "the larger task's number of agents is not the part's");
  const message = (llm.requests[1]?.items[0] as { text: string }).text;
  assert.equal(message, routerMessage("Bring 64 cobblestone to the chest at (247, 64, -20).", { partOf: { goal: VILLAGE, groups: ["building", "settlement"] } }));
  assert.match(message, /It is a part of this larger task, handed on by the agent that does it \(it was given: building, settlement\): "build at your current location/);
  assert.match(describeRoute(route), /^building, settlement, 11 agents asked \(fake:scripted: a village with a team\)$/);
  assert.match(describeRoute(part), /^no extra tools \(fake:scripted: carrying\)$/);
});

test("rt11: an answer whose reason holds a piece of the call itself is no route: asked once more, then the rules", async () => {
  const leaked = { reason: "The task is to loot an ancient city, so it needs the group; no number of agents is named.</reason>\n<parameter name=\"groups\">[\"building\"]", groups: [], agents: null, dragon_run: false, end_stay: null };
  assert.equal(reasonLeaks(leaked), true);
  assert.equal(reasonLeaks({ reason: "a house: building is needed; groups: building", groups: ["building"] }), false, "the word alone is no leak");
  assert.equal(reasonLeaks({ reason: "a tag <b>bold</b> in a goal's words", groups: [] }), false);
  assert.equal(reasonLeaks(null), false);
  assert.equal(reasonLeaks({ groups: [] }), false);

  // Once: the same request again, and the second answer is the route.
  const once = new FakeLlmClient([callTool("route_task", leaked), callTool("route_task", { reason: "a house", groups: ["building"], agents: null })]);
  const answer = await askRouter(once, "Build a house.");
  assert.deepEqual(answer.route?.groups, ["building"]);
  assert.equal(answer.calls, 2);
  assert.deepEqual(once.requests[1]?.items, once.requests[0]?.items, "the same request, nothing of the faulty answer in it");

  // Twice: no route, and the router falls back to the rules with the reason said.
  const twice = await askRouter(new FakeLlmClient([callTool("route_task", leaked), callTool("route_task", leaked)]), "Build a house.");
  assert.equal(twice.route, null);
  assert.match(twice.error ?? "", /holds a part of the call itself/);
  const fell = await new TaskRouter({ llm: new FakeLlmClient([callTool("route_task", leaked), callTool("route_task", leaked)]) }).route({ id: "leak", goal: "Build a house." });
  assert.equal(fell.by, "rules");
  assert.deepEqual(fell.groups, ["building"]);

  // A clean answer is one call, as before.
  const clean = await askRouter(new FakeLlmClient([callTool("route_task", { reason: "carrying", groups: [], agents: null })]), "Bring me a stone.");
  assert.equal(clean.calls, 1);
});

test("never in the way: an answer without the call is asked once more; a failed, slow or refused call is the rules, and says so", async () => {
  // Text first, then the call.
  const twice = new FakeLlmClient([{ text: "It needs building." }, callTool("route_task", { reason: "a house", groups: ["building"], agents: null })]);
  const answer = await askRouter(twice, "Build a house.");
  assert.deepEqual(answer.route?.groups, ["building"]);
  assert.equal(answer.calls, 2);
  assert.equal((twice.requests[1]?.items.at(-1) as { text: string }).text, "Answer by calling route_task.");

  // Never the call: the goal's words decide (the rules know a house).
  const never = new TaskRouter({ llm: new FakeLlmClient([{ text: "no" }, { text: "no" }]) });
  const fell = await never.route({ id: "a", goal: "Build a house." });
  assert.equal(fell.by, "rules");
  assert.deepEqual(fell.groups, ["building"]);
  assert.match(fell.why, /the router's answer was no route \(the router answered without calling route_task\)/);

  // A call that throws.
  const broken: LlmClient = { name: "fake:broken", complete: async () => Promise.reject(new Error("503 from the provider")) };
  const thrown = await new TaskRouter({ llm: broken }).route({ id: "b", goal: "Kill the ender dragon. Use 3 agents." });
  assert.deepEqual([thrown.by, thrown.groups, thrown.agents], ["rules", [], 3]);
  assert.match(thrown.why, /could not be asked \(503 from the provider\)/);

  // A call that never answers is cut.
  const slow: LlmClient = { name: "fake:slow", complete: (request: LlmRequest) => new Promise((_resolve, reject) => request.signal?.addEventListener("abort", () => reject(new Error("aborted")))) };
  const cut = await new TaskRouter({ llm: slow, timeoutMs: 20 }).route({ id: "c", goal: "Build a village with five houses and a road." });
  assert.deepEqual([cut.by, cut.groups], ["rules", ["building", "settlement"]]);

  // The owner's budget is spent: no call at all.
  let asked = 0;
  const spent: LlmClient = { name: "fake:spent", limit: () => "the budget of $5 is spent", complete: async () => { asked += 1; throw new Error("not reached"); } };
  const refused = await new TaskRouter({ llm: spent }).route({ id: "d", goal: "Build a house." });
  assert.equal(asked, 0);
  assert.match(refused.why, /the router was not asked \(the budget of \$5 is spent\)/);
});

test("the rules of before, for a process without a router: the goal's words and the pattern", () => {
  assert.deepEqual(routeByRules("Build a village with five houses and a road, use 4 agents."), { groups: ["building", "settlement"], agents: 4, endRun: false, endStay: null, by: "rules", why: "the goal's words" });
  assert.deepEqual(routeByRules("Build and light a Nether portal."), { groups: [], agents: null, endRun: false, endStay: null, by: "rules", why: "the goal's words" });
  assert.equal(routerSetting({}, "model"), "model");
  assert.equal(routerSetting({ BRAIN_ROUTER: " Rules " }, "model"), "rules");
  assert.equal(routerSetting({}, "rules"), "rules");
  assert.throws(() => routerSetting({ BRAIN_ROUTER: "llm" }, "rules"), /BRAIN_ROUTER must be model or rules/);
});

test("the build tools follow the route when there is one, the goal's words when there is none", () => {
  const portal = { goal: "Build and light a Nether portal." };
  const odd = { goal: "Put up something to live in beside the lake." };
  const set = (): { running: boolean } => ({ running: false });
  const auto = taskToolsOf("auto", false, set);
  const yes = { groups: ["building"], agents: null, by: "model" as const, why: "" };
  const no = { groups: [], agents: null, by: "model" as const, why: "" };
  // The words know neither; the router's word decides both ways.
  assert.equal(auto(odd), null);
  assert.ok(auto(odd, yes), "a building in words the list never had");
  assert.ok(auto({ goal: "Build a house." }), "no route: the words, as before");
  assert.equal(auto({ goal: "Build a house." }, no), null, "the router said none: none, whatever the words");
  assert.equal(auto(portal, no), null);
  // A settlement's route gives the build tools too.
  assert.ok(auto(odd, { groups: ["building", "settlement"], agents: 11, by: "model", why: "" }));
  // The switch stays above both.
  assert.equal(taskToolsOf("off", false, set)(odd, yes), null);
  assert.ok(taskToolsOf("on", false, set)(portal, no));
  assert.equal(routed(null, "building", () => true), true);
  assert.equal(routed(no, "building", () => true), false);
});

test("a pack that stands for a group is marked by the route, not by the goal's words", () => {
  const library = shippedPacks();
  const ids = (goal: string, groups?: string[]): string[] => library.fitting(goal, null, groups).map((f) => f.pack.id).filter((id) => id === "building" || id === "settlement").sort();
  if (!library.packs.some((p) => p.when === "building")) return;
  const odd = "Put up something to live in beside the lake.";
  assert.deepEqual(ids(odd), [], "the words do not know it");
  assert.deepEqual(ids(odd, ["building"]), ["building"]);
  assert.deepEqual(ids("Build a village with five houses and a road.", []), [], "the router said none");
  assert.deepEqual(ids("Build a village with five houses and a road."), ["building", "settlement"], "no route: the words, as before");
});

test("sub5: a site manager's own sentence is no wish for sub-agents: the model's 2 for it is none, a number its words name stays", async () => {
  const MANAGER = managerGoal({ id: "town_4f2a91c0", name: "MrBob's town" });
  assert.equal(isManagerGoal(MANAGER), true, "the sentence code writes is the one code knows");
  const answer = (agents: number | null): LlmClient => new FakeLlmClient([callTool("route_task", { reason: "x", groups: ["town"], agents, dragon_run: false, end_stay: null })]);
  assert.equal((await askRouter(answer(2), MANAGER)).route?.agents, null, "with your sub-agents: its own team, the town's number");
  assert.equal((await askRouter(answer(4), MANAGER)).route?.agents, 4, "a number is not the wish's");
  assert.equal((await askRouter(answer(2), `${MANAGER} Use 2 agents.`)).route?.agents, 2, "named in its words");
  assert.equal((await askRouter(answer(2), MANAGER, { said: "work as a site manager, use 2 agents" })).route?.agents, 2, "named in the owner's own words");
  // Any other task: the wish's 2 is the route's.
  assert.equal((await askRouter(answer(2), "Build a lookout tower here, using sub-agents to gather the materials.")).route?.agents, 2);
  assert.match(routerPrompt(), /says not how many \("use sub-agents to gather the materials", "get some sub-agents to help", "several agents can do that, no problem"\): give 2, the agent and one sub-agent\./);
});
