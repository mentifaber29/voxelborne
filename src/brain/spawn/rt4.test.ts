// rt4 (docs/phases/rt4.md), the owner's word of 2026-12-13 (no fixed word list decides any more): how many agents
// an owner asks for is the router's model's answer wherever a model can be asked, for a sub-agent's part too. Until
// this round the pattern `agentsAsked` read a part's words in place of the model's answer (hive.ts partRouter), and
// the owner's lines in chat after the model's last read. The hive's half is in spawn.test.ts ("rt4: ...").
import assert from "node:assert/strict";
import { test } from "node:test";
import { FakeLlmClient, callTool } from "../llm/fakeClient";
import { TaskRouter, routerMessage, routerPrompt, type TaskRouting } from "../router";
import { partRouter } from "./hive";
import { agentsAsked } from "./planner";

const LARGER = "Put 32 iron ingots, 128 logs and 48 coal into the chest. Use 3 agents.";
const answer = (agents: number | null) => callTool("route_task", { reason: "the test's word", groups: [], agents, dragon_run: false, end_stay: null });

test("a part's number of agents is the model's answer; the pattern reads the part's words only under a route of the rules", async () => {
  // The part names two agents in words the pattern does not know: the model's 3 counts.
  const WORDS = "Build the work packages of the north side; take two helpers along for it.";
  assert.equal(agentsAsked(WORDS), null, "the pattern does not read this");
  const llm = new FakeLlmClient([answer(3), answer(null)]);
  const part = partRouter(new TaskRouter({ llm }), { goal: LARGER, groups: [] });
  const a = await part.route({ id: "p1", goal: WORDS });
  assert.deepEqual([a.by, a.agents, a.partOf], ["model", 3, []]);
  // The model was told the larger task and that its number is not the part's.
  assert.match((llm.requests[0].items[0] as { text: string }).text, /It is a part of this larger task, handed on by the agent that does it \(it was given: no group\): "Put 32 iron ingots, 128 logs and 48 coal into the chest\. Use 3 agents\."/);
  assert.match(routerPrompt(), /A number of agents named in the larger task is not the part's: for a part, give one only when the part's own words name it\./);
  assert.match(routerPrompt(), /part of "Put 32 iron ingots, 128 logs and 48 coal into the chest\. Use 3 agents\.": "Chop 128 logs and put them into the chest at \(108, 64, 105\)\." -> \[\], null/);

  // The model says none where the pattern would read one out of the part's words: none.
  const MENTION = "Tell Sam that Ada will use 2 agents for the farm, then chop 64 logs.";
  assert.equal(agentsAsked(MENTION), 2, "the pattern takes the mention for the owner's number");
  const b = await part.route({ id: "p2", goal: MENTION });
  assert.deepEqual([b.by, b.agents], ["model", null]);

  // The router does not answer: the rules' route, whose number is the pattern's on the part's own words (never the larger task's).
  const down = partRouter(new TaskRouter({ llm: { name: "fake:down", complete: async () => Promise.reject(new Error("down")) } }), { goal: LARGER, groups: [] });
  const c = await down.route({ id: "p3", goal: "Chop 128 logs and put them into the chest." });
  assert.deepEqual([c.by, c.agents], ["rules", null]);
  const d = await down.route({ id: "p4", goal: "Get the logs and the coal into the chest, use 2 agents." });
  assert.deepEqual([d.by, d.agents], ["rules", 2]);
  // A stand-in routing's answer is passed on as it is.
  const fixed: TaskRouting = { route: async () => ({ groups: [], agents: 4, by: "model", why: "fixed" }) };
  assert.equal((await partRouter(fixed, { goal: LARGER, groups: ["building"] }).route({ id: "p5", goal: "x" })).agents, 4);
  assert.match(routerMessage("x", { partOf: { goal: LARGER } }), /^Task: "x"\nIt is a part of this larger task/);
});
