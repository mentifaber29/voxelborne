// sub3 (the owner's game of 2026-12-08): "get me a complete diamond armour set including tools, feel free to use 4
// sub-agents for it to get it done faster" (in German) became the task "Obtain and give you a complete set of diamond
// armor and diamond tools.": the chat model's sentence left the sub-agents out, the router read no number of agents out
// of it, the pattern did not know the German words for "feel free to use", and the planning step chose one agent. The
// owner's own words now go with the task and the router reads the number out of them. The pattern knows the line in
// English, as it stands here: its words are English alone since en1 (docs/phases/en1.md).
// Fake body, scripted LLM.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TaskAgent } from "../agent";
import { FakeLlmClient, callTool } from "../llm/fakeClient";
import type { LlmClient, LlmRequest, UserItem } from "../llm/types";
import { MemoryStore } from "../memory/store";
import { askRouter, routeByRules, routerMessage, TaskRouter, type RouteContext, type TaskRoute } from "../router";
import { agentsAsked, saidAgents } from "../spawn/planner";
import { SAID_CLIP, TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { fakeBody, type FakeBody } from "../testing/fakeBody";

const LINE = "get me a complete diamond armour set including tools, feel free to use 4 sub-agents for it to get it done faster";
const GOAL = "Obtain and give you a complete set of diamond armor and diamond tools.";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean, ms = 4000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await sleep(10);
  }
}

function talkingBody(): FakeBody {
  const body = fakeBody();
  body.username = () => "Bot";
  body.speak = async (to, text) => void body.addEvent({ type: "said", text, to });
  body.onlinePlayers = () => ["Bot", "Ada"];
  return body;
}

const isChatTurn = (r: LlmRequest): boolean => r.tools.some((t) => t.name === "take_task") && !r.tools.some((t) => t.name === "run_program");

test("sub3: the pattern knows the owner's line, and is no wider than a number of agents to use", () => {
  assert.equal(agentsAsked(LINE), 5, "four sub-agents and the agent itself");
  assert.equal(agentsAsked("using maybe 2 agents"), 2);
  assert.equal(agentsAsked("Use three Sub-Agents, please"), 4);
  assert.equal(agentsAsked("use up to 3 agents for it"), 3);
  assert.equal(agentsAsked("Get 12 ender pearls, use 3 agents."), 3, "as before");
  assert.equal(agentsAsked(GOAL), null);
  // sub4: "more" agents are the others, as sub-agents are.
  assert.equal(agentsAsked("use 4 more subagents to farm diamonds in parallel, which is faster"), 5);
  assert.equal(agentsAsked("use 2 more agents"), 3);
  assert.equal(agentsAsked("do it with 3 other bots too"), 4);
  // A number of something else, and agents named with no number to use.
  for (const line of ["use the 4 diamonds for a pickaxe", "use one of the 3 agents' chests", "with 12 pearls collected by 3 agents", "get 4 diamonds with the bot", "use the iron for 2 buckets"]) assert.equal(agentsAsked(line), null, line);
});

test("sub3: the queue keeps the owner's own words with the task, clipped, and takes newer ones for the same task", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-sub3-test-"));
  const queue = TaskQueue.open(root, "w", "Bot");
  const first = queue.add({ goal: GOAL, by: "Ada", said: `  ${LINE}  ` });
  assert.equal(first.task.said, LINE);
  assert.equal(TaskQueue.open(root, "w", "Bot").list()[0].said, LINE, "on disk");
  const again = queue.add({ goal: GOAL, by: "Ada", said: "and use 2 agents" });
  assert.deepEqual([again.added, again.task.said], [false, "and use 2 agents"]);
  assert.equal(queue.add({ goal: "Craft a stone sword.", by: "cli" }).task.said, undefined, "a task of the command line has none");
  assert.equal(queue.add({ goal: "Dig a hole.", by: "Ada", said: "x".repeat(SAID_CLIP + 50) }).task.said?.length, SAID_CLIP);
});

test("sub3: the rules and the router's message read the owner's own words beside the goal", () => {
  assert.equal(routeByRules(GOAL).agents, null, "the goal alone names none");
  assert.deepEqual(routeByRules(GOAL, "the goal's words", LINE), { groups: [], agents: 5, endRun: false, endStay: null, by: "rules", why: "the goal's words" });
  assert.equal(routeByRules("Get 12 ender pearls, use 3 agents.", "w", "use 2 agents").agents, 3, "the goal's own number first");
  assert.equal(saidAgents("use 2 agents\nwhere are you?\noh no, use 4 agents"), 4, "the latest line that names one");
  assert.equal(saidAgents("where are you?"), null);
  assert.equal(saidAgents(undefined), null);
  assert.equal(routerMessage(GOAL), `Task: ${JSON.stringify(GOAL)}`, "no words: as before");
  assert.equal(routerMessage(GOAL, { said: LINE }), `Task: ${JSON.stringify(GOAL)}\nThe owner's own words in chat that this task was made of:\n- ${JSON.stringify(LINE)}`);
  // sub4: what the owner wrote since, while the task is worked on.
  assert.equal(routerMessage(GOAL, { since: "use 4 more subagents" }), `Task: ${JSON.stringify(GOAL)}\nWhat the owner wrote in chat since, while the task is worked on:\n- "use 4 more subagents"`);
  assert.equal(
    routerMessage(GOAL, { said: LINE, since: "where are you?\nonly use 2 after all" }),
    `Task: ${JSON.stringify(GOAL)}\nThe owner's own words in chat that this task was made of:\n- ${JSON.stringify(LINE)}\nWhat the owner wrote in chat since, while the task is worked on (the latest last):\n- "where are you?"\n- "only use 2 after all"`
  );
  assert.equal(
    routerMessage("Build a house.", { said: "build me something with 3 agents\n\na house at the lake" }),
    `Task: "Build a house."\nThe owner's own words in chat that this task was made of (the latest last):\n- "build me something with 3 agents"\n- "a house at the lake"`
  );
});

test("sub3: the router is asked with the words, and falls back to them when it cannot be asked", async () => {
  const texts: string[] = [];
  const llm = new FakeLlmClient([
    (request) => {
      texts.push((request.items[request.items.length - 1] as UserItem).text);
      return callTool("route_task", { groups: [], agents: 5, reason: "the owner's own words name four sub-agents" });
    }
  ]);
  const answer = await askRouter(llm, GOAL, { said: LINE });
  assert.equal(answer.route?.agents, 5);
  assert.ok(texts[0].endsWith(`made of:\n- ${JSON.stringify(LINE)}`), texts[0]);
  const down: LlmClient = { name: "fake:down", complete: async () => Promise.reject(new Error("no answer")) };
  const route = await new TaskRouter({ llm: down }).route({ id: "a", goal: GOAL }, { said: LINE });
  assert.deepEqual([route.by, route.agents], ["rules", 5]);
  const spent: LlmClient = { name: "fake:spent", limit: () => "the budget is spent", complete: async () => Promise.reject(new Error("not reached")) };
  assert.equal((await new TaskRouter({ llm: spent }).route({ id: "b", goal: GOAL }, { said: LINE })).agents, 5);
});

test("sub3: a task taken in chat carries the owner's lines since their last task to the queue and to the router", async () => {
  const body = talkingBody();
  const chat = new FakeLlmClient([
    () => callTool("take_task", { player: "Ada", goal: GOAL, urgent: false, team: false }),
    // The second line: two tasks out of one turn.
    () => ({
      calls: [
        { name: "take_task", args: { player: "Ada", goal: "Craft a bed.", urgent: false, team: false } },
        { name: "take_task", args: { player: "Ada", goal: "Bring Ada a bed.", urgent: false, team: false } }
      ]
    }),
    // A question back, then the task out of both lines.
    () => callTool("say", { player: "Ada", text: "What should I build?", whisper: false }),
    () => callTool("take_task", { player: "Ada", goal: "Build a small house at the lake.", urgent: false, team: false })
  ]);
  const routed: Array<{ goal: string; context: RouteContext | undefined }> = [];
  const router = {
    route: async (task: { id: string; goal: string }, context?: RouteContext): Promise<TaskRoute> => {
      routed.push({ goal: task.goal, context });
      return routeByRules(task.goal, "the test's rules", context?.said);
    }
  };
  // The tasks themselves are not worked here: their first turn fails, and the agent is idle again.
  const llm: LlmClient = { name: "fake:sub3", complete: (r) => (isChatTurn(r) ? chat.complete(r) : Promise.reject(new Error("no task turn in this test"))) };
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-sub3-test-"));
  const queue = TaskQueue.open(root, "w", "Bot");
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const agent = new TaskAgent({ llm, body, memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Bot"), queue, owners: ["Ada"], listen: "auto", router, pollMs: 15, checkIntervalMs: 10, trace: (type, data) => void traces.push({ type, data }) });
  const running = agent.run();
  const settled = async (tasks: number): Promise<void> => {
    await until(() => routed.length >= tasks);
    await until(() => agent.status().state === "idle");
  };
  try {
    await until(() => agent.status().state === "idle");
    body.addEvent({ type: "heard", from: "Ada", text: LINE, whisper: false });
    await settled(1);
    body.addEvent({ type: "heard", from: "Ada", text: "and after that make a bed and bring it to me", whisper: false });
    await settled(3);
    body.addEvent({ type: "heard", from: "Ada", text: "build me something, use 3 agents", whisper: false });
    await until(() => chat.turnsUsed >= 3);
    await sleep(60);
    body.addEvent({ type: "heard", from: "Ada", text: "a small house at the lake", whisper: false });
    await settled(4);
  } finally {
    agent.stop();
    await running;
  }
  const said = (goal: string): string | undefined => queue.list().find((t) => t.goal === goal)?.said;
  assert.equal(said(GOAL), LINE);
  assert.equal(said("Craft a bed."), "and after that make a bed and bring it to me", "the lines since the last task only: the sub-agents were the first task's");
  assert.equal(said("Bring Ada a bed."), "and after that make a bed and bring it to me", "a second task out of the same turn has the same lines");
  assert.equal(said("Build a small house at the lake."), "build me something, use 3 agents\na small house at the lake", "a question back between them: both lines");
  // The router got them, and the number came out of them.
  assert.deepEqual(
    routed.map((r) => [r.goal, r.context?.said ?? null]),
    [
      [GOAL, LINE],
      ["Craft a bed.", "and after that make a bed and bring it to me"],
      ["Bring Ada a bed.", "and after that make a bed and bring it to me"],
      ["Build a small house at the lake.", "build me something, use 3 agents\na small house at the lake"]
    ]
  );
  const routes = traces.filter((t) => t.type === "agent_task_route").map((t) => [t.data.goal, t.data.agents]);
  assert.deepEqual(routes, [[GOAL, 5], ["Craft a bed.", null], ["Bring Ada a bed.", null], ["Build a small house at the lake.", 3]]);
});
