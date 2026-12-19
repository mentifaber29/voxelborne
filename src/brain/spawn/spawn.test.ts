// Phase 5h: agents that spawn sub-agents. A scripted model, a scripted planner and fake bodies:
// the planning step's split (round 2) and its rules, spawn and report, messages both ways, waiting,
// closing, a sub-agent's death and its lost connection, the limits, depth 2, the parent's task
// ending, a re-plan after a failed part, "use N agents", a spawn record across processes, the
// settings, and the mode off leaving the agent as it was.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";
import { TaskAgent } from "../agent";
import { FakeLlmClient, callTool, lastToolResult, type FakeTurn } from "../llm/fakeClient";
import type { LlmClient, LlmRequest, LlmResponse, UserItem } from "../llm/types";
import type { AgentRunContext } from "../../eval/agents/agent";
import { loadBrainConfig } from "../config";
import { MemoryStore } from "../memory/store";
import { SYSTEM_PROMPT } from "../prompt";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { routeByRules, type RouteContext, type TaskRouting } from "../router";
import { fakeBody, type FakeBody, type ProgramBehaviour } from "../testing/fakeBody";
import { TOOLS } from "../tools";
import { ChatLanguage } from "../talk/chatLine";
import { CHEST_REACH, Hive, STASH_MS, STOP_STASH_MS, ownChests, nthSubAgentName, stashPlaceName, stashPlan, stashText, subAgentName, takeBackText, type HiveOptions, type JoinedBody } from "./hive";
import { cliHive } from "./cliHive";
import type { StashResult, TakeBackResult } from "../../body/stash";
import type { Place } from "../memory/store";
import { SpawnRecords } from "./records";
import { AGENT_SPAWN_DEFAULTS, DEFAULT_AGENT_NAMES, DEFAULT_BOT_NAME, SPAWN_DEFAULTS, loadSpawnSettings, type SpawnSettings } from "./settings";
import { shippedProfile } from "../memory/store";
import { CLOSE_AGENT, CLOSE_AGENT_NO_HAND_OVER, DEEPEST_TOOLS, SPAWN_TOOLS, spawnTools } from "./tools";
import { MIN_PART_MINUTES, MIN_TASK_MINUTES, PLANNER_PROMPT, PLANNER_PROMPT_NO_HAND_OVER, agentsAsked, agentsWished, checkPlan, parsePlan, plannerPrompt, type PlanPool } from "./planner";
import { evalHive, hiveAgent, joinBesideParent, takeRootPerception } from "../../eval/agents/hiveSession";
import type { ToolHandler } from "../toolHandler";
import { VANILLA, parsePerception, perceptionOf, setPerception } from "../../body/perception";
import type { Bot } from "mineflayer";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean, ms = 8000, what = "the condition"): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await sleep(10);
  }
}
const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "mc-spawn-test-"));

type TestBody = FakeBody & { giveTo: string[]; spoken: Array<{ to: string | null; text: string }> };

function testBody(name: string, behaviour?: ProgramBehaviour): TestBody {
  const body = fakeBody(behaviour) as TestBody;
  body.giveTo = [];
  body.spoken = [];
  body.username = () => name;
  body.speak = async (to, text) => {
    body.spoken.push({ to, text });
  };
  body.allowGiveTo = (names) => {
    body.giveTo = [...(names ?? [])];
  };
  return body;
}

const goalOf = (r: LlmRequest): string => /^Goal: (.*)$/m.exec((r.items[0] as UserItem).text)?.[1] ?? "";
const userTexts = (r: LlmRequest): string[] => r.items.filter((i): i is UserItem => i.type === "user").map((i) => i.text);
const toolNames = (r: LlmRequest): string[] => r.tools.map((t) => t.name);

/** One model for every agent of a test, each context answered by the script of its goal. */
function router(scripts: Record<string, FakeTurn[]>): LlmClient & { requests: LlmRequest[]; of(goal: string): LlmRequest[] } {
  const clients = Object.fromEntries(Object.entries(scripts).map(([goal, turns]) => [goal, new FakeLlmClient(turns)]));
  const requests: LlmRequest[] = [];
  return {
    name: "fake:hive",
    requests,
    of: (goal) => requests.filter((r) => goalOf(r) === goal),
    complete: (request) => {
      requests.push(request);
      const client = clients[goalOf(request)];
      if (!client) throw new Error(`no script for "${goalOf(request)}"`);
      return client.complete(request);
    }
  };
}

interface FakePart {
  goal: string;
  steps?: string | null;
  minutes?: number;
  who?: "sub_agent" | "parent";
}

/**
 * The planning step, scripted: a task in `splits` is split (a part for the parent and those parts for
 * sub-agents, 45 min alone, 25 min split), any other is one agent; a re-plan answers from `replans`.
 */
function fakePlanner(splits: Record<string, FakePart[]> = {}, replans: Record<string, FakePart[]> = {}): LlmClient & { requests: LlmRequest[] } {
  const requests: LlmRequest[] = [];
  const part = (p: FakePart) => ({ goal: p.goal, who: p.who ?? "sub_agent", expected_minutes: p.minutes ?? 20, needs_from_others: null, hands_over: null, steps: p.steps ?? null });
  return {
    name: "fake:planner",
    requests,
    complete: async (request): Promise<LlmResponse> => {
      requests.push(request);
      const message = (request.items[0] as UserItem).text;
      const goal = /^Task: (.*)$/m.exec(message)?.[1] ?? "";
      const again = /^Re-plan:/m.test(message);
      const parts = again ? replans[goal] : splits[goal];
      const args = parts
        ? { decision: "split", reason: again ? "the part goes to a new sub-agent" : "two long parts in two places", expected_minutes_alone: 45, parts_count: parts.length + 1, independent: true, parts: [...(again ? [] : [part({ goal: "Make the 2 iron pickaxes and put them into the chest.", who: "parent", minutes: 12 })]), ...parts.map(part)], expected_minutes_split: 25, fewer_agents_because: null }
        : { decision: "one_agent", reason: "a short task with one setup", expected_minutes_alone: 9, parts_count: 2, independent: false, parts: [], expected_minutes_split: null, fewer_agents_because: null };
      return { items: [{ type: "tool_call", callId: `plan_${requests.length}`, name: "submit_plan", arguments: JSON.stringify(args) }], usage: { inputTokens: 2000, cachedInputTokens: 500, outputTokens: 300 } };
    }
  };
}

/** Agents and hives made in a test: stopped after it whatever happened. */
const cleanups: Array<() => Promise<void> | void> = [];
/** 12d: what a test adds to each sub-agent's body when it joins (its stash and take-back stand-ins). */
let onJoin: ((name: string, body: TestBody) => void) | null = null;
/** w12: the busy share of the process a hive of the test reads (null: not measured). */
let busyNow: (() => number | null) | null = null;
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c();
});

interface Setup {
  hive: Hive;
  joined: string[];
  left: string[];
  gone: Map<string, (reason: string) => void>;
  traces: Array<{ who: string; type: string; data: Record<string, unknown> }>;
  bodies: Map<string, TestBody>;
  stores: Map<string, { memory: MemoryStore; tasks: TaskStore; queue: TaskQueue }>;
}

/** `handOver` (12d): on as `npm run agent` has it (the round's tests), off as an eval run has it. */
function makeHive(llm: LlmClient, settings: Partial<SpawnSettings> = {}, behaviours: Record<string, ProgramBehaviour> = {}, dir: string | null = null, records?: SpawnRecords, planner: LlmClient = fakePlanner(SPLITS), stuckMinutes?: number, idleHoldMinutes?: number, handOver = true): Setup {
  const s: Omit<Setup, "hive"> = { joined: [], left: [], gone: new Map(), traces: [], bodies: new Map(), stores: new Map() };
  const hive = new Hive({
    settings: { ...SPAWN_DEFAULTS, on: true, ...settings },
    handOver,
    join: async (name): Promise<JoinedBody> => {
      s.joined.push(name);
      const body = testBody(name, behaviours[name]);
      onJoin?.(name, body);
      s.bodies.set(name, body);
      return { body, leave: async () => void s.left.push(name), onGone: (listener) => void s.gone.set(name, listener) };
    },
    stores: (name) => {
      const made = dir
        ? { memory: MemoryStore.open(dir, "w", undefined, name), tasks: TaskStore.open(dir, "w", name), queue: TaskQueue.open(dir, "w", name) }
        : { memory: MemoryStore.inMemory(undefined, name), tasks: TaskStore.inMemory(name), queue: TaskQueue.inMemory(name) };
      s.stores.set(name, made);
      return made;
    },
    traceFor: (name) => (type, data) => void s.traces.push({ who: name, type, data }),
    ...(records ? { records } : {}),
    planner,
    busy: () => busyNow?.() ?? null,
    ...(stuckMinutes !== undefined ? { stuckMinutes } : {}),
    ...(idleHoldMinutes !== undefined ? { idleHoldMinutes } : {}),
    closeWaitMs: 4000,
    pollMs: 15
  });
  cleanups.push(() => hive.stop("the test ended"));
  return { hive, ...s };
}

/** The root agent Alex with one task from Ada, ending when its queue is empty. */
function root(setup: Setup, llm: LlmClient, goal: string, body: TestBody = testBody("Alex"), dir: string | null = null, taskTools?: () => ToolHandler) {
  const stores = dir
    ? { memory: MemoryStore.open(dir, "w", undefined, "Alex"), tasks: TaskStore.open(dir, "w", "Alex"), queue: TaskQueue.open(dir, "w", "Alex") }
    : { memory: MemoryStore.inMemory(undefined, "Alex"), tasks: TaskStore.inMemory("Alex"), queue: TaskQueue.inMemory("Alex") };
  if (!stores.queue.list().some((t) => t.goal === goal)) stores.queue.add({ goal, by: "Ada" });
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const agent = setup.hive.root({ llm, body, ...stores, owners: ["Ada"], pollMs: 15, checkIntervalMs: 10, untilEmpty: true, trace: (type, data) => void traces.push({ type, data }), ...(taskTools ? { taskTools } : {}) });
  cleanups.push(() => agent.stop("the test ended"));
  return { agent, body, traces, ...stores };
}

const MAIN = "Put 2 iron pickaxes and 8 cooked beef into the chest at (5, 64, 5).";
const FOOD = "Put 8 cooked beef into the chest at (5, 64, 5).";
const COAL = "Put 4 coal into the chest at (5, 64, 5).";
/** The scripted planner's splits: MAIN gives the food to a sub-agent, FOOD (at depth 1) the coal. */
const SPLITS: Record<string, FakePart[]> = { [MAIN]: [{ goal: FOOD, steps: "Find cows, kill 8, cook them, put them in the chest." }], [FOOD]: [{ goal: COAL, steps: "Mine coal near the spawn." }] };
/** The working model asks the planning step. */
const PLAN = callTool("plan_split", { reason: "the pickaxes and the food are two long parts in two places", expected_minutes: 45 });
const finish = (summary: string) => callTool("finish", { success: true, summary, criterion_observed: null });
/** A program that runs until it is stopped (at most 10 s). */
const long: ProgramBehaviour = async (code, world) => {
  if (code === "long") await world.sleep(10_000);
  return {};
};

test("spawn and report: the parent starts a sub-agent for the food, goes on with its own part, and waits; the sub-agent's end comes back as a report, and it leaves the game", async () => {
  let parentWaits = false;
  const llm = router({
    [MAIN]: [
      (r) => {
        assert.deepEqual(toolNames(r).slice(-5), SPAWN_TOOLS.map((t) => t.name));
        assert.equal(r.system, SYSTEM_PROMPT, "the system prompt is the one every run has");
        assert.match(userTexts(r)[0], /Sub-agents: for a large task \(20 minutes or more alone, with parts that each take many minutes and need nothing of each other\) ask the planning step first \(plan_split\): it decides one agent or a split, and starts the sub-agents\. Agents in the game now: 1 of at most 4; sub-agents down to depth 2 \(you are at 0\); spawns of this task so far: 0 of 4\./);
        return PLAN;
      },
      (r) => {
        assert.match(lastToolResult(r), /^The planning step \(fake:planner\): a split, about 45 min alone and 25 min this way\. Its reason: two long parts in two places\nYour part:\n- "Make the 2 iron pickaxes and put them into the chest\." \(about 12 min\)\nSub-agents started now \(each joins as a new player, with nothing, and comes to its work\):\n- Alex_s1 for "Put 8 cooked beef into the chest at \(5, 64, 5\)\." \(about 20 min\): joined at \(10, 64, -4\) in overworld, where you are, health 20, carrying nothing\.\nHand each what its part needs/);
        return callTool("run_program", { code: "pickaxes", timeout_seconds: null });
      },
      () => {
        parentWaits = true;
        return callTool("wait_agents", { agents: null, timeout_seconds: 30 });
      },
      (r) => {
        const result = lastToolResult(r);
        assert.match(result, /^After \d+ s:\nFrom the agents of this task \(through the process, not the game's chat\):\n- Alex_s1 ended its task "Put 8 cooked beef into the chest at \(5, 64, 5\)\.": it finished, and says it succeeded after \d+ s, 2 model calls\. Its summary: "8 cooked beef in the chest\."\. It is at \(10, 64, -4\) in overworld, where you are, health 20, carrying cooked_beef 8\.\n/);
        return finish("All in the chest.");
      }
    ],
    [FOOD]: [
      (r) => {
        const first = userTexts(r)[0];
        assert.match(first, /^Goal: Put 8 cooked beef into the chest at \(5, 64, 5\)\./);
        assert.match(first, /You are a sub-agent \(depth 1\): Alex spawned you for this task, a part of its own task "Put 2 iron pickaxes and 8 cooked beef into the chest at \(5, 64, 5\)\."\. Alex's plan for you: Find cows, kill 8, cook them, put them in the chest\. Expected: about 20 min\. You joined the game as a new player does, at the world spawn with nothing\. Alex is at \(10, 64, -4\), where you are\./);
        assert.match(first, /- Your finish summary is your report to Alex/);
        assert.match(first, /spawns of this task so far: 0 of 4/, "depth 1 of 2: it may spawn too");
        assert.deepEqual(toolNames(r).slice(-5), SPAWN_TOOLS.map((t) => t.name));
        return callTool("run_program", { code: "cook", timeout_seconds: null });
      },
      finish("8 cooked beef in the chest.")
    ]
  });
  const planner = fakePlanner(SPLITS);
  const setup = makeHive(llm, {}, {
    Alex_s1: async (code, world) => {
      for (let i = 0; code === "cook" && !parentWaits && i < 500; i++) await world.sleep(10);
      if (code === "cook") world.inventory.cooked_beef = 8;
      return {};
    }
  }, null, undefined, planner);
  const alex = root(setup, llm, MAIN);
  assert.deepEqual(alex.body.giveTo, ["Ada"]);
  const running = alex.agent.run();
  await until(() => setup.joined.length === 1, 8000, "the join");
  await until(() => alex.body.giveTo.includes("Alex_s1"), 8000, "the give list");
  assert.deepEqual(setup.bodies.get("Alex_s1")?.giveTo, ["Ada", "Alex"], "parent and sub-agent may hand each other items");
  const status = await running;
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], status.ended.map((e) => e.summary).join(" | "));
  await until(() => setup.left.includes("Alex_s1"), 8000, "the sub-agent to leave");
  const child = setup.stores.get("Alex_s1");
  assert.equal(child?.queue.list()[0].state, "done");
  assert.equal(child?.queue.list()[0].addedBy, "Alex");
  assert.equal(child?.tasks.journal[0].outcome, "finished");
  assert.deepEqual(setup.hive.subAgents().map((s) => [s.name, s.depth, s.parent, s.state, s.outcome]), [["Alex_s1", 1, "Alex", "ended", "finished"]]);
  assert.equal(setup.hive.usage().llmCalls, 3, "the sub-agent's model use is counted, and the planner's");
  assert.deepEqual(setup.hive.plannerUsage(), { llmCalls: 1, inputTokens: 2000, cachedInputTokens: 500, outputTokens: 300, plans: 1 }, "the planner's use apart");
  // The planner is asked with its own prompt and its one tool; the working model never gets submit_plan.
  assert.equal(planner.requests[0].system, PLANNER_PROMPT);
  assert.deepEqual(toolNames(planner.requests[0]), ["submit_plan"]);
  const asked = (planner.requests[0].items[0] as UserItem).text;
  assert.match(asked, /^Task: Put 2 iron pickaxes and 8 cooked beef into the chest at \(5, 64, 5\)\.\nGiven by: Ada\nThe parent asks because: the pickaxes and the food are two long parts in two places \(its own estimate: 45 minutes alone\)/);
  assert.match(asked, /The pool: 1 of at most 4 agents are in the game; this task may start up to 3 sub-agents now \(spawns left for it: 4; depth 0 of 2\)\./);
  assert.ok(!llm.requests.some((r) => r.tools.some((t) => t.name === "submit_plan" || t.name === "spawn_agent")));
  assert.deepEqual(alex.body.giveTo, ["Ada"], "gone from the give list once it left");
});

test("a plan's parts with the same words are each a sub-agent: builders on one shared queue (the village asked of ten agents, built by two)", async () => {
  // The planning step of the run of 2026-11-29 gave nine parts the same goal, "build ready packages until the
  // planner has none left": nine builders on the planner's one queue. The rule against a second sub-agent for a
  // goal at work refused the second to the ninth, and their parts fell back to the parent.
  const llm = router({
    [MAIN]: [
      PLAN,
      (r) => {
        const result = lastToolResult(r);
        assert.match(result, /- Alex_s1 for "Put 8 cooked beef/);
        assert.match(result, /- Alex_s2 for "Put 8 cooked beef/);
        assert.doesNotMatch(result, /works on that already/);
        return callTool("wait_agents", { agents: null, timeout_seconds: 30 });
      },
      (r) => (/Still working/.test(lastToolResult(r)) ? callTool("wait_agents", { agents: null, timeout_seconds: 30 }) : finish("Both builders are done.")),
      finish("Both builders are done.")
    ],
    [FOOD]: [finish("first builder done"), finish("second builder done")]
  });
  const setup = makeHive(llm, {}, {}, null, undefined, fakePlanner({ [MAIN]: [{ goal: FOOD }, { goal: FOOD }] }));
  const alex = root(setup, llm, MAIN);
  const status = await alex.agent.run();
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], status.ended.map((e) => e.summary).join(" | "));
  assert.deepEqual([...setup.joined].sort(), ["Alex_s1", "Alex_s2"], "two parts, two sub-agents");
  const split = alex.traces.find((t) => t.type === "spawn_plan_result")?.data.parts as Array<{ who: string; child: string | null }>;
  assert.deepEqual(split.filter((p) => p.child !== null).map((p) => [p.who, p.child]), [["sub_agent", "Alex_s1"], ["sub_agent", "Alex_s2"]]);
  assert.equal(split.filter((p) => p.who === "sub_agent" && p.child === null).length, 0, "none fell back to the parent");
});

test("messages both ways: a sub-agent asks, the parent's wait returns with the question, the answer (now: true) stops the sub-agent's program and reaches it at once", async () => {
  let parentWaits = false;
  const llm = router({
    [MAIN]: [
      PLAN,
      () => {
        parentWaits = true;
        return callTool("wait_agents", { agents: ["Alex_s1"], timeout_seconds: 30 });
      },
      (r) => {
        assert.match(lastToolResult(r), /^After \d+ s:\nFrom the agents of this task[^\n]*\n- Alex_s1 \(your sub-agent, on "Put 8 cooked beef into the chest at \(5, 64, 5\)\."\) wrote: "Which chest\? There are two\."\nAnswer with message_agent when one asks something; then go on\.\nStill working:\n- Alex_s1 \(depth 1, on "Put 8 cooked beef[^"]*"\): working \d+ s, no plan yet; at \(10, 64, -4\)/);
        return callTool("message_agent", { agent: "Alex_s1", text: "The one at (5, 64, 5), by the furnace.", now: true });
      },
      (r) => {
        assert.equal(lastToolResult(r), "Sent to Alex_s1; it reads it now (the program it ran is stopped).");
        return callTool("wait_agents", { agents: null, timeout_seconds: 30 });
      },
      (r) => {
        assert.match(lastToolResult(r), /Alex_s1 ended its task/);
        return finish("Done.");
      }
    ],
    [FOOD]: [
      async () => {
        await until(() => parentWaits, 8000, "the parent's wait");
        return callTool("message_agent", { agent: "parent", text: "Which chest? There are two.", now: null });
      },
      (r) => {
        assert.equal(lastToolResult(r), "Sent to Alex, your parent; it reads it at its next turn (or at once if it waits).");
        return callTool("run_program", { code: "long", timeout_seconds: null });
      },
      (r) => {
        assert.match(lastToolResult(r), /interrupted/);
        const news = userTexts(r).at(-1) ?? "";
        assert.match(news, /^From your parent \(through the process, not the game's chat\):\n- Alex \(your parent\) wrote: "The one at \(5, 64, 5\), by the furnace\."/);
        return finish("In the chest by the furnace.");
      }
    ]
  });
  const setup = makeHive(llm, {}, { Alex_s1: long });
  const alex = root(setup, llm, MAIN);
  const status = await alex.agent.run();
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], status.ended.map((e) => e.summary).join(" | "));
  assert.match(setup.bodies.get("Alex_s1")?.interrupts[0] ?? "", /^Alex wrote: "The one at/);
  assert.ok(!alex.body.interrupts.some((i) => /wrote/.test(i)), "a sub-agent's message stops none of its parent's programs");
  assert.ok(setup.traces.some((t) => t.who === "Alex_s1" && t.type === "spawn_message" && t.data.from === "Alex"), "the parent's message is traced where it is read");
  assert.ok(alex.traces.some((t) => t.type === "spawn_message" && t.data.from === "Alex_s1"));
  const spoken = [...alex.body.spoken, ...(setup.bodies.get("Alex_s1")?.spoken ?? [])];
  assert.ok(!spoken.some((l) => l.to === "Alex" || l.to === "Alex_s1" || /chest/.test(l.text) && l.to !== "Ada"), "nothing between them went through the game's chat");
  assert.deepEqual(spoken.map((l) => l.to), ["Ada"], "only the root's report of its own task to the owner who gave it");
});

test("close: the parent closes a sub-agent; its task is cancelled in its queue and journal, it leaves, and no report comes after the close's own answer", async () => {
  const llm = router({
    [MAIN]: [
      PLAN,
      async (r) => {
        assert.match(lastToolResult(r), /\n- Alex_s1 for "Put 8 cooked beef/);
        await sleep(100);
        return callTool("close_agent", { agent: "Alex_s1", reason: "a cow herd is by me, I cook it myself" });
      },
      (r) => {
        assert.match(lastToolResult(r), /^Closed Alex_s1: its task "Put 8 cooked beef into the chest at \(5, 64, 5\)\." was cancelled\. It was at \(10, 64, -4\) in overworld, where you are, health 20, carrying nothing\. It has left the game\.$/);
        return callTool("list_agents", {});
      },
      async (r) => {
        assert.match(lastToolResult(r), /^Agents in the game: 1 of at most 4 \(Alex\)[^\n]*spawns of this task: 1 of 4\.\nYour sub-agents for this task \(and theirs\):\n- Alex_s1 \(depth 1\) on "Put 8 cooked beef[^"]*": ended, cancelled; not in the game now$/);
        await sleep(100);
        return callTool("observe", {});
      },
      (r) => {
        assert.ok(!userTexts(r).some((t) => /ended its task/.test(t)), "no report after the close");
        return finish("Did it myself.");
      }
    ],
    [FOOD]: [callTool("run_program", { code: "long", timeout_seconds: null })]
  });
  const setup = makeHive(llm, {}, { Alex_s1: long });
  const alex = root(setup, llm, MAIN);
  const status = await alex.agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  const child = setup.stores.get("Alex_s1");
  assert.equal(child?.queue.list()[0].state, "cancelled");
  assert.equal(child?.tasks.journal[0].outcome, "cancelled");
  assert.ok(setup.left.includes("Alex_s1"));
  assert.ok(setup.traces.some((t) => t.type === "spawn_report" && t.data.closed), "the report is traced, not delivered");
});

test("the parent's task ends while a sub-agent works: the first finish is held back once with its name, the second ends the task and closes it", async () => {
  const llm = router({
    [MAIN]: [
      PLAN,
      finish("Pickaxes in; the food comes."),
      (r) => {
        assert.match(lastToolResult(r), /^Not ended yet: sub-agents of this task still work: Alex_s1 on "Put 8 cooked beef into the chest at \(5, 64, 5\)\."\.\nTheir work is part of your task: wait for them \(wait_agents\) or close them \(close_agent\) first\./);
        return finish("Pickaxes in; ending anyway.");
      }
    ],
    [FOOD]: [callTool("run_program", { code: "long", timeout_seconds: null })]
  });
  const setup = makeHive(llm, {}, { Alex_s1: long });
  const alex = root(setup, llm, MAIN);
  const status = await alex.agent.run();
  assert.equal(status.ended[0].outcome, "finished");
  await until(() => setup.left.includes("Alex_s1"), 8000, "the sub-agent to leave");
  const child = setup.stores.get("Alex_s1");
  assert.equal(child?.queue.list()[0].state, "cancelled");
  assert.equal(child?.queue.list()[0].outcome, "cancelled by Alex (its task ended: finished)");
  assert.equal(child?.tasks.journal[0].outcome, "cancelled");
});

test("a sub-agent's death reaches its parent and ends its wait; a sub-agent whose connection ends is reported as gone, its task left open in its queue", async () => {
  const llm = router({
    [MAIN]: [
      PLAN,
      callTool("wait_agents", { agents: null, timeout_seconds: 30 }),
      (r) => {
        assert.match(lastToolResult(r), /- Alex_s1 died at \(1, 64, 2\) in overworld, carrying beef 3; it respawns \(its bed, else the world spawn\) and goes on with its task\./);
        return callTool("wait_agents", { agents: null, timeout_seconds: 30 });
      },
      (r) => {
        assert.match(lastToolResult(r), /- Alex_s1 left the game \(kicked: flying\) before its task "Put 8 cooked beef[^"]*" ended; the task stays open in its queue \(a re-plan decides what becomes of the part\)\./);
        return finish("Food not done.");
      }
    ],
    [FOOD]: [callTool("run_program", { code: "die", timeout_seconds: null })]
  });
  const setup = makeHive(llm, {}, {
    Alex_s1: async (code, world) => {
      world.addEvent({ type: "death", position: { x: 1.4, y: 64, z: 2.6 }, dimension: "overworld", carried: { beef: 3 } });
      await world.sleep(10_000);
      return {};
    }
  });
  const alex = root(setup, llm, MAIN);
  const running = alex.agent.run();
  await until(() => llm.of(MAIN).length === 3, 8000, "the parent's second wait");
  await sleep(50);
  setup.gone.get("Alex_s1")?.("kicked: flying");
  const status = await running;
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  await until(() => setup.left.includes("Alex_s1"), 8000, "the sub-agent to leave");
  assert.equal(setup.stores.get("Alex_s1")?.queue.list()[0].state, "running", "stopped as Ctrl-C stops a task: open, to go on");
});

test("the limits: the plan gets no more sub-agents than the pool (agents in the game, spawns, depth); a second plan while they work, or a third ask, is refused", async () => {
  const OTHER = "Put 4 coal into the chest at (5, 64, 5).";
  const llm = router({
    [MAIN]: [
      PLAN,
      (r) => {
        const result = lastToolResult(r);
        assert.match(result, /Code changed the plan: "Put 4 coal into the chest at \(5, 64, 5\)\.": the pool allows 1 sub-agent now: the parent does it\./, "2 agents at most: one sub-agent");
        assert.match(result, /Your part:\n- "Make the 2 iron pickaxes and put them into the chest\." \(about 12 min\)\n- "Put 4 coal into the chest at \(5, 64, 5\)\." \(about 20 min\)/);
        assert.equal(result.match(/\n- Alex_s\d for/g)?.length, 1);
        return PLAN;
      },
      (r) => {
        assert.match(lastToolResult(r), /^error: sub-agents of this task are at work already/);
        return callTool("close_agent", { agent: "Alex_s1", reason: "I do it myself" });
      },
      PLAN,
      (r) => {
        assert.match(lastToolResult(r), /^The planning step \(fake:planner\): one agent\. Do the task yourself; no sub-agent is started\. Its reason: two long parts in two places \[code: the pool has no sub-agent to give \(agents in the game, spawns or depth\)\]/, "the one spawn of this task is used");
        return PLAN;
      },
      (r) => {
        assert.equal(lastToolResult(r), "error: this task asked the planning step 2 times already; go on with the plan you have.");
        return finish("Did the rest myself.");
      }
    ],
    [FOOD]: [
      (r) => {
        assert.deepEqual(toolNames(r).slice(-2), DEEPEST_TOOLS.map((t) => t.name), "at the deepest level: only talking with its parent");
        assert.ok(!toolNames(r).includes("plan_split"));
        assert.doesNotMatch(userTexts(r)[0], /Sub-agents: for a large task/);
        return callTool("run_program", { code: "long", timeout_seconds: null });
      }
    ]
  });
  const planner = fakePlanner({ [MAIN]: [{ goal: FOOD }, { goal: OTHER }] });
  const setup = makeHive(llm, { maxAgents: 2, maxDepth: 1, maxSpawnsPerTask: 1 }, { Alex_s1: long }, null, undefined, planner);
  const alex = root(setup, llm, MAIN);
  const status = await alex.agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  assert.deepEqual(setup.joined, ["Alex_s1"]);
  assert.equal(planner.requests.length, 2, "the third ask never reached the planner");
});

test("depth 2: a sub-agent's own plan starts one of its own; the deepest has only the talking tools; reports go up one level at a time", async () => {
  const llm = router({
    [MAIN]: [
      PLAN,
      callTool("wait_agents", { agents: null, timeout_seconds: 30 }),
      (r) => {
        // The report comes in the wait's answer, or before the turn when it came first.
        const seen = [...userTexts(r).slice(1), lastToolResult(r)].join("\n");
        assert.match(seen, /- Alex_s1 ended its task "Put 8 cooked beef[^"]*": it finished/);
        assert.doesNotMatch(seen, /Alex_s2 ended/, "the grandchild reports to its own parent");
        return finish("All in.");
      }
    ],
    [FOOD]: [
      PLAN,
      (r) => {
        assert.match(lastToolResult(r), /\n- Alex_s2 for "Put 4 coal into the chest at \(5, 64, 5\)\." \(about 20 min\): joined/);
        return callTool("list_agents", {});
      },
      (r) => {
        const list = lastToolResult(r);
        assert.match(list, /^Agents in the game: 3 of at most 4 \(Alex, Alex_s1, Alex_s2\); sub-agents down to depth 2 \(you are at 1\); spawns of this task: 1 of 4\./);
        assert.match(list, /\nYour parent: Alex, on "Put 2 iron pickaxes/);
        assert.match(list, /\n- Alex_s2 \(depth 2, on "Put 4 coal into the chest at \(5, 64, 5\)\."\): working/);
        return callTool("wait_agents", { agents: ["Alex_s2"], timeout_seconds: 30 });
      },
      (r) => {
        const seen = [...userTexts(r).slice(1), lastToolResult(r)].join("\n");
        assert.match(seen, /- Alex_s2 ended its task "Put 4 coal[^"]*": it finished, and says it succeeded/);
        return finish("8 cooked beef in.");
      }
    ],
    [COAL]: [
      (r) => {
        assert.deepEqual(toolNames(r).slice(-2), ["message_agent", "wait_agents"]);
        assert.ok(!toolNames(r).includes("plan_split"));
        assert.match(userTexts(r)[0], /You are a sub-agent \(depth 2\): Alex_s1 spawned you for this task, a part of its own task "Put 8 cooked beef/);
        assert.match(userTexts(r)[0], /Alex_s1's plan for you: Mine coal near the spawn\./);
        return finish("4 coal in.");
      }
    ]
  });
  const setup = makeHive(llm);
  const alex = root(setup, llm, MAIN);
  const status = await alex.agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  await until(() => setup.left.length === 2, 8000, "both to leave");
  assert.deepEqual(setup.hive.subAgents().map((s) => [s.name, s.depth, s.parent, s.outcome]), [
    ["Alex_s1", 1, "Alex", "finished"],
    ["Alex_s2", 2, "Alex_s1", "finished"]
  ]);
});

test("across processes: a resumed parent is told of its sub-agent from before, and spawning the same goal again brings the same one back to go on from its plan", async () => {
  const dir = tmp();
  const records = SpawnRecords.open(dir, "w");
  const plan = callTool("update_plan", { steps: [{ title: "Cook 8 beef", status: "in_progress", done_when: { type: "inventory", item: "cooked_beef", min: 8 }, note: null }], criterion: null });
  // The first process: the parent spawns, the sub-agent plans and works; then the process stops.
  const first = router({
    [MAIN]: [PLAN, callTool("run_program", { code: "long", timeout_seconds: null })],
    [FOOD]: [plan, callTool("run_program", { code: "long", timeout_seconds: null })]
  });
  const one = makeHive(first, {}, { Alex_s1: long }, dir, records);
  const a1 = root(one, first, MAIN, testBody("Alex", long), dir);
  const run1 = a1.agent.run();
  await until(() => first.of(FOOD).length === 2 && first.of(MAIN).length === 2, 8000, "both at work");
  await sleep(100);
  a1.agent.stop("stopped by the user");
  await run1;
  await one.hive.stop("the process ends");
  assert.equal(TaskQueue.open(dir, "w", "Alex_s1").list()[0].state, "running");
  // The second process.
  const second = router({
    [MAIN]: [
      (r) => {
        assert.match(userTexts(r)[0], /You are resuming this task/);
        assert.match(userTexts(r)[0], /Sub-agents this task had before \(in an earlier process; not in the game now\): Alex_s1 for "Put 8 cooked beef into the chest at \(5, 64, 5\)\." \(stopped: the process ends\)\. A plan that gives the same part again \(plan_split\) brings the same one back/);
        return PLAN;
      },
      (r) => {
        assert.match(lastToolResult(r), /\n- Alex_s1 for "Put 8 cooked beef into the chest at \(5, 64, 5\)\." \(about 20 min\): joined at [^\n]* It goes on from its plan of before \(its task was still open in its queue\)\./);
        return callTool("wait_agents", { agents: null, timeout_seconds: 30 });
      },
      finish("All in.")
    ],
    [FOOD]: [
      (r) => {
        assert.match(userTexts(r)[0], /You are resuming this task/);
        assert.match(userTexts(r)[0], /Cook 8 beef/);
        return finish("8 cooked beef in.");
      }
    ]
  });
  const two = makeHive(second, {}, {}, dir, records);
  const a2 = root(two, second, MAIN, testBody("Alex"), dir);
  const status = await a2.agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  await until(() => two.left.includes("Alex_s1"), 8000, "the sub-agent to leave");
  const queue = TaskQueue.open(dir, "w", "Alex_s1").list();
  assert.equal(queue.length, 1, "the same task went on, none added");
  assert.equal(queue[0].state, "done");
  assert.deepEqual(records.list().map((r) => [r.name, r.outcome]), [["Alex_s1", "stopped: the process ends"], ["Alex_s1", "finished"]]);
});

test("the mode off: no spawn tool, the same system prompt and first message as before; on, the system prompt stays the same", async () => {
  assert.deepEqual(loadSpawnSettings({}), SPAWN_DEFAULTS);
  assert.equal(SPAWN_DEFAULTS.on, false);
  const goal = "Craft 4 sticks.";
  const off = new FakeLlmClient([finish("Done.")]);
  const queue = TaskQueue.inMemory("Alex");
  queue.add({ goal, by: "cli" });
  const traces: string[] = [];
  // As the CLI and the eval make it with the mode off: no hive, no taskTools.
  const agent = new TaskAgent({ llm: off, body: testBody("Alex"), memory: MemoryStore.inMemory(), tasks: TaskStore.inMemory("Alex"), queue, untilEmpty: true, talk: false, pollMs: 15, trace: (type) => void traces.push(type) });
  await agent.run();
  const r = off.requests[0];
  assert.deepEqual(toolNames(r), TOOLS.map((t) => t.name));
  assert.equal(r.system, SYSTEM_PROMPT);
  assert.doesNotMatch(userTexts(r)[0], /sub-agent|Sub-agents|spawn/i);
  assert.ok(!traces.some((t) => t.startsWith("spawn_") || t === "brain_news"));
  // On: the same system prompt, the base tools first, the five after.
  const on = new FakeLlmClient([finish("Done.")]);
  const setup = makeHive(on);
  const q2 = TaskQueue.inMemory("Alex");
  q2.add({ goal, by: "cli" });
  const rooted = setup.hive.root({ llm: on, body: testBody("Alex"), memory: MemoryStore.inMemory(), tasks: TaskStore.inMemory("Alex"), queue: q2, untilEmpty: true, talk: false, pollMs: 15 });
  await rooted.run();
  assert.equal(on.requests[0].system, SYSTEM_PROMPT);
  assert.deepEqual(toolNames(on.requests[0]), [...TOOLS, ...SPAWN_TOOLS].map((t) => t.name));
  // The first messages differ only by the sub-agents' paragraph.
  assert.equal(userTexts(on.requests[0])[0].replace(/\n\nSub-agents: [^\n]*/, ""), userTexts(r)[0]);
});

test("npm run agent's defaults: sub-agents on, five agents at once, names with a profile; off, a number and the names are the owner's to set; an eval run's stay off", () => {
  // Everything that names no base (an eval run): as before.
  assert.deepEqual(loadSpawnSettings({}), SPAWN_DEFAULTS);
  assert.deepEqual(loadSpawnSettings({}, {}, AGENT_SPAWN_DEFAULTS), { on: true, maxAgents: 5, maxDepth: 2, maxSpawnsPerTask: 4, names: [...DEFAULT_AGENT_NAMES] });
  assert.equal(loadSpawnSettings({ BRAIN_MULTIAGENT: "off" }, {}, AGENT_SPAWN_DEFAULTS).on, false, "off is the owner's word");
  assert.equal(loadSpawnSettings({ BRAIN_MULTIAGENT: "off" }, { multiagent: true }, AGENT_SPAWN_DEFAULTS).on, true, "the flag goes before the environment");
  assert.equal(loadSpawnSettings({ BRAIN_MAX_AGENTS: "8" }, {}, AGENT_SPAWN_DEFAULTS).maxAgents, 8);
  assert.deepEqual(loadSpawnSettings({ BRAIN_AGENT_NAMES: "Kim, Ole" }, {}, AGENT_SPAWN_DEFAULTS).names, ["Kim", "Ole"], "the owner's names instead of the default ones");
  assert.equal("names" in loadSpawnSettings({ BRAIN_AGENT_NAMES: "" }, {}, AGENT_SPAWN_DEFAULTS), false, "set and empty: none, the root's own (<root>_s<n>)");
  // The defaults are not shared: a caller that changes its list changes no one else's.
  loadSpawnSettings({}, {}, AGENT_SPAWN_DEFAULTS).names?.pop();
  assert.equal(AGENT_SPAWN_DEFAULTS.names?.length, DEFAULT_AGENT_NAMES.length);
  // Every default name is someone: a profile of its own in profiles/, and a player's name.
  assert.equal(new Set(DEFAULT_AGENT_NAMES.map((n) => n.toLowerCase())).size, DEFAULT_AGENT_NAMES.length);
  for (const name of DEFAULT_AGENT_NAMES) assert.match(shippedProfile(name, {}), new RegExp(`^You are ${name}\\b`), name);
  // toby1: the agent that nobody named is someone too, and is no sub-agent's name (two players of one name cannot
  // be in the game). Dieter, that agent before, is a sub-agent's name now: the last, so the ten before him are dealt
  // out as they were.
  assert.equal(DEFAULT_BOT_NAME, "Toby");
  assert.match(shippedProfile(DEFAULT_BOT_NAME, {}), new RegExp(`^You are ${DEFAULT_BOT_NAME}, a laid-back German of about thirty\\b`));
  assert.ok(!DEFAULT_AGENT_NAMES.some((n) => n.toLowerCase() === DEFAULT_BOT_NAME.toLowerCase()), "the default agent is no sub-agent's name");
  assert.deepEqual(DEFAULT_AGENT_NAMES.slice(0, 10), ["Sara", "Emma", "Leo", "Anna", "Jack", "Kate", "Laura", "Marie", "Peter", "Simon"]);
  assert.equal(DEFAULT_AGENT_NAMES[DEFAULT_AGENT_NAMES.length - 1], "Dieter");
  assert.match(shippedProfile("Dieter", {}), /^You are Dieter, a laid-back German\b/, "Dieter stays who he was");
  // Every profile in profiles/ is someone's: a default sub-agent's, the default agent's, or the crew's leader's
  // (MrBob); and each is whole, none cut at the bound of a profile.
  const shipped = fs
    .readdirSync(path.resolve(__dirname, "..", "..", "..", "profiles"))
    .filter((f) => f.endsWith(".md") && f !== "README.md" && !f.startsWith("_"))
    .map((f) => f.slice(0, -3));
  assert.deepEqual([...shipped].sort(), [...DEFAULT_AGENT_NAMES, DEFAULT_BOT_NAME, "MrBob"].sort());
  for (const name of shipped) assert.doesNotMatch(shippedProfile(name, {}), /\(cut at \d+ characters\)$/, name);
});

test("a sub-agent's name: one of the list that a player on the server has who is no agent of this process is passed over", async () => {
  const llm = router({ [MAIN]: [PLAN, callTool("wait_agents", { agents: null, timeout_seconds: 30 }), finish("All in the chest.")], [FOOD]: [finish("8 cooked beef in the chest.")] });
  const setup = makeHive(llm, { names: ["Sara", "Emma", "Leo"] });
  const body = testBody("Alex");
  // Another process's agent, or a person, is in the game as Sara.
  body.onlinePlayers = () => ["Alex", "Ada", "Sara"];
  const alex = root(setup, llm, MAIN, body);
  const status = await alex.agent.run();
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], status.ended.map((e) => e.summary).join(" | "));
  assert.deepEqual(setup.joined, ["Emma"], "not Sara: two players of one name cannot be in the game");
});

test("the settings: on or off, the limits from the environment or the flags, wrong values refused", () => {
  assert.deepEqual(loadSpawnSettings({ BRAIN_MULTIAGENT: "on" }), { ...SPAWN_DEFAULTS, on: true });
  assert.deepEqual(loadSpawnSettings({ BRAIN_MULTIAGENT: "OFF", BRAIN_MAX_AGENTS: "6", BRAIN_MAX_DEPTH: "1", BRAIN_MAX_SPAWNS_PER_TASK: "2" }), { on: false, maxAgents: 6, maxDepth: 1, maxSpawnsPerTask: 2 });
  assert.deepEqual(loadSpawnSettings({ BRAIN_MAX_AGENTS: "6" }, { multiagent: true, maxAgents: "3" }), { ...SPAWN_DEFAULTS, on: true, maxAgents: 3 }, "a flag goes before the environment");
  assert.throws(() => loadSpawnSettings({ BRAIN_MULTIAGENT: "yes" }), /BRAIN_MULTIAGENT must be on or off, got "yes"/);
  assert.throws(() => loadSpawnSettings({ BRAIN_MAX_AGENTS: "1" }), /BRAIN_MAX_AGENTS must be a whole number from 2 to 16, got "1"/);
  assert.throws(() => loadSpawnSettings({}, { maxDepth: "0" }), /--max-depth must be a whole number from 1 to 5/);
  assert.throws(() => loadSpawnSettings({ BRAIN_MAX_SPAWNS_PER_TASK: "2.5" }), /BRAIN_MAX_SPAWNS_PER_TASK must be a whole number/);
  assert.equal(subAgentName("Alex", 1), "Alex_s1");
  // The owner's names for sub-agents (2026-11-29): read, checked, and none set when none are given.
  assert.deepEqual(loadSpawnSettings({ BRAIN_AGENT_NAMES: " Sara, Emma ,Leo " }).names, ["Sara", "Emma", "Leo"]);
  assert.equal("names" in loadSpawnSettings({}), false);
  assert.throws(() => loadSpawnSettings({ BRAIN_AGENT_NAMES: "Sara, Al" }), /"Al" is no player name/);
  assert.throws(() => loadSpawnSettings({ BRAIN_AGENT_NAMES: "Sara, sara" }), /names "sara" twice/);
  assert.equal(loadSpawnSettings({ BRAIN_MAX_AGENTS: "11" }).maxAgents, 11, "a root with ten sub-agents");
  assert.deepEqual([1, 2, 3, 4].map((n) => nthSubAgentName("Bob", ["Sara", "Emma"], n)), ["Sara", "Emma", "Bob_s1", "Bob_s2"], "the owner's names first, then the root's own");
  assert.equal(nthSubAgentName("Bob", [], 1), "Bob_s1", "without names, as before");
  assert.equal(subAgentName("AgentBot_123456", 12), "AgentBot_123_s12", "a player name: at most 16 characters");
});

test("a message is only for one's own parent or sub-agent; a wait with nothing to wait for is an error, not a wait", async () => {
  const llm = router({
    [MAIN]: [
      callTool("wait_agents", { agents: null, timeout_seconds: 30 }),
      (r) => {
        assert.match(lastToolResult(r), /^error: no sub-agent of this task is working, so nothing would come\. Go on with your task\.$/);
        return callTool("message_agent", { agent: "Sam", text: "Bring coal.", now: null });
      },
      (r) => {
        assert.equal(lastToolResult(r), "error: Sam is not a sub-agent of this task of yours. You have no sub-agents for this task.");
        return finish("Alone.");
      }
    ]
  });
  const setup = makeHive(llm);
  const alex = root(setup, llm, MAIN);
  const status = await alex.agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
});

test("the eval's agent: without a hive (the mode off, or no join) a plain TaskAgent; with one, the root whose usage counts its sub-agents and whose end makes them leave", async () => {
  const ctx = { bot: null as never, goal: "", trace: () => undefined, join: async () => null as never };
  const saved = process.env.BRAIN_MULTIAGENT;
  delete process.env.BRAIN_MULTIAGENT;
  try {
    assert.equal(evalHive(ctx, tmp(), "eval", 0), null, "the mode off: no hive");
    process.env.BRAIN_MULTIAGENT = "on";
    assert.equal(evalHive({ ...ctx, join: undefined }, tmp(), "eval", 0), null, "a harness that lets no bot join: no hive");
    assert.ok(evalHive(ctx, tmp(), "eval", 0) instanceof Hive);
  } finally {
    if (saved === undefined) delete process.env.BRAIN_MULTIAGENT;
    else process.env.BRAIN_MULTIAGENT = saved;
  }
  const plain = hiveAgent(null, { llm: new FakeLlmClient([]), body: testBody("Alex"), memory: MemoryStore.inMemory(), tasks: TaskStore.inMemory("Alex"), queue: TaskQueue.inMemory("Alex") });
  assert.ok(plain instanceof TaskAgent);
  const llm = router({
    [MAIN]: [PLAN, callTool("run_program", { code: "long", timeout_seconds: null })],
    [FOOD]: [callTool("run_program", { code: "long", timeout_seconds: null })]
  });
  const setup = makeHive(llm, {}, { Alex_s1: long });
  const queue = TaskQueue.inMemory("Alex");
  queue.add({ goal: MAIN, by: "harness" });
  const agent = hiveAgent(setup.hive, { llm, body: testBody("Alex", long), memory: MemoryStore.inMemory(), tasks: TaskStore.inMemory("Alex"), queue, talk: false, pollMs: 15, checkIntervalMs: 10 });
  const running = agent.run();
  await until(() => llm.of(FOOD).length === 1 && llm.of(MAIN).length === 2, 8000, "both at work");
  assert.equal(agent.usage().llmCalls, 4, "the root's two calls, the sub-agent's one and the planner's");
  agent.stop("the run ended");
  await running;
  assert.deepEqual(setup.left, ["Alex_s1"], "the run's end makes the sub-agent leave");
});

const POOL: PlanPool = { subAgents: 3, asked: null, agentsInGame: 1, maxAgents: 4, depth: 0, maxDepth: 2, spawnsLeft: 4 };
const planOf = (over: Record<string, unknown>) => {
  const plan = parsePlan({ decision: "split", reason: "r", expected_minutes_alone: 45, parts_count: 3, independent: true, parts: [], expected_minutes_split: 25, fewer_agents_because: null, ...over });
  assert.ok(typeof plan !== "string", String(plan));
  return plan;
};
const P = (goal: string, who: "parent" | "sub_agent", expected_minutes: number) => ({ goal, who, expected_minutes, needs_from_others: null, hands_over: null, steps: null });

test("the planning step's rules, in code: a split below the thresholds, not faster, or beyond the pool is cut back; an owner's number relaxes the part size; 'use N agents' is read", () => {
  assert.equal(MIN_TASK_MINUTES, 20);
  assert.equal(MIN_PART_MINUTES, 8);
  const rods = P("Get 7 blaze rods and hand them to Alex.", "sub_agent", 25);
  const pearls = P("Get 12 ender pearls and hand them to Alex.", "sub_agent", 30);
  const mine = P("Hand out the gear and wait at the portal.", "parent", 5);
  // A good split stays as it is.
  const good = checkPlan(planOf({ parts: [mine, rods, pearls] }), POOL);
  assert.deepEqual(good.changed, []);
  assert.deepEqual(good.plan.parts.map((p) => p.who), ["parent", "sub_agent", "sub_agent"]);
  // Too short a task by the plan's own numbers, or not faster: one agent.
  assert.equal(checkPlan(planOf({ expected_minutes_alone: 9, parts: [mine, rods] }), POOL).plan.decision, "one_agent");
  assert.match(checkPlan(planOf({ expected_minutes_alone: 9, parts: [mine, rods] }), POOL).changed[0], /the task takes 9 min alone by the plan's own estimate, under the 20 a split needs/);
  assert.match(checkPlan(planOf({ expected_minutes_split: 50, parts: [mine, rods] }), POOL).changed[0], /the split \(50 min\) is not faster than one agent \(45 min\)/);
  assert.match(checkPlan(planOf({ parts: [mine, P("Bring 8 beef.", "sub_agent", 5)] }), POOL).changed[0], /every sub-agent part is under 8 min \(5\)/);
  // A short part among long ones goes to the parent; parts beyond the pool too.
  const cut = checkPlan(planOf({ parts: [mine, rods, pearls, P("Bring 8 beef.", "sub_agent", 5)] }), { ...POOL, subAgents: 1 });
  assert.deepEqual(cut.plan.parts.map((p) => p.who), ["parent", "sub_agent", "parent", "parent"]);
  assert.deepEqual(cut.changed, ['"Bring 8 beef." is under 8 min: the parent does it', '"Get 12 ender pearls and hand them to Alex.": the pool allows 1 sub-agent now: the parent does it']);
  assert.match(checkPlan(planOf({ parts: [mine, rods] }), { ...POOL, subAgents: 0 }).changed[0], /the pool has no sub-agent to give/);
  // sub2: the plan asked for on the owner's word is not held to the speed check; a part's minutes and the pool still hold.
  const slow = planOf({ expected_minutes_alone: 20, expected_minutes_split: 25, parts: [mine, rods, pearls] });
  assert.equal(checkPlan(slow, { ...POOL, asked: 3 }).plan.decision, "one_agent");
  assert.deepEqual(checkPlan(slow, { ...POOL, asked: 3 }, { ownersWord: true }).plan.parts.map((p) => p.who), ["parent", "sub_agent", "sub_agent"]);
  assert.match(checkPlan(planOf({ expected_minutes_split: 25, parts: [mine, P("Bring 8 beef.", "sub_agent", 3)] }), { ...POOL, asked: 3 }, { ownersWord: true }).changed[0], /every sub-agent part is under 4 min \(3\)/);
  // With an owner's "use 3 agents": no task threshold, parts of 4 minutes or more.
  const asked = checkPlan(planOf({ expected_minutes_alone: 12, expected_minutes_split: 8, parts: [mine, P("Bring 8 beef.", "sub_agent", 5), P("Bring 16 torches.", "sub_agent", 4)] }), { ...POOL, asked: 3, subAgents: 2 });
  assert.deepEqual(asked.changed, []);
  assert.equal(asked.plan.parts.filter((p) => p.who === "sub_agent").length, 2);
  // Not faster is one agent, the owner's number or not.
  assert.match(checkPlan(planOf({ expected_minutes_alone: 15, expected_minutes_split: 15, parts: [mine, P("Bring 8 beef.", "sub_agent", 8)] }), { ...POOL, asked: 3, subAgents: 2 }).changed[0], /not faster/);
  // One agent stays one agent.
  assert.equal(checkPlan(planOf({ decision: "one_agent", parts: [rods] }), POOL).plan.parts.length, 0);
  assert.match(String(parsePlan({ decision: "maybe" })), /decision must be one_agent or split/);
  // The owner's words.
  assert.equal(agentsAsked("Get 12 ender pearls, use 3 agents."), 3);
  assert.equal(agentsAsked("do it with ten bots"), 10);
  assert.equal(agentsAsked("Get 12 pearls, start 4 agents"), 4);
  assert.equal(agentsAsked("Ramène 12 perles, prends 4 agents"), null, "en1: the words know English alone; the router's model reads the rest");
  assert.equal(agentsAsked("Use three helpers for it"), 3);
  assert.equal(agentsAsked("Get 3 agents of change"), null);
  assert.equal(agentsAsked("Put 2 iron pickaxes into the chest."), null);
  // The owner's own word for them (2026-11-29): sub-agents are the others, so the agent itself comes on top.
  assert.equal(agentsAsked("Build a village, use 10 sub-agents for this task."), 11);
  assert.equal(agentsAsked("build it with 10 subagents"), 11);
  assert.equal(agentsAsked("use ten sub agents"), 11);
  assert.equal(agentsAsked("Build a village with 4 Sub-Agents"), 5);
  assert.equal(agentsAsked("spawn 3 agents and build a hut"), 3);
});

test("a small task: the planner says one agent, or code says it for the planner's own numbers; nothing joins", async () => {
  const SMALL = "Put 2 iron pickaxes, a furnace and 8 cooked beef into the chest at (5, 64, 5).";
  const llm = router({
    [SMALL]: [
      callTool("plan_split", { reason: "iron and food", expected_minutes: 10 }),
      (r) => {
        assert.equal(lastToolResult(r), "The planning step (fake:planner): one agent. Do the task yourself; no sub-agent is started. Its reason: a short task with one setup (about 9 min alone).");
        assert.match(userTexts(r).join("\n") + "\n" + lastToolResult(r), /one agent/);
        return finish("Alone.");
      }
    ]
  });
  const setup = makeHive(llm);
  const alex = root(setup, llm, SMALL);
  const status = await alex.agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  assert.deepEqual(setup.joined, []);
  // The planner splits a 9-minute task: code makes it one agent.
  const llm2 = router({
    [SMALL]: [
      callTool("plan_split", { reason: "iron and food", expected_minutes: 10 }),
      (r) => {
        assert.equal(lastToolResult(r), "The planning step (fake:eager-planner): one agent. Do the task yourself; no sub-agent is started. Its reason: food apart [code: the task takes 9 min alone by the plan's own estimate, under the 20 a split needs] (about 9 min alone).");
        return finish("Alone.");
      }
    ]
  });
  const eager: LlmClient = {
    name: "fake:eager-planner",
    complete: async () => ({
      items: [{ type: "tool_call", callId: "p1", name: "submit_plan", arguments: JSON.stringify({ decision: "split", reason: "food apart", expected_minutes_alone: 9, parts_count: 2, independent: true, parts: [P("The pickaxes.", "parent", 6), P(FOOD, "sub_agent", 4)], expected_minutes_split: 7, fewer_agents_because: null }) }],
      usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 }
    })
  };
  const setup2 = makeHive(llm2, {}, {}, null, undefined, eager);
  const status2 = await root(setup2, llm2, SMALL).agent.run();
  assert.equal(status2.ended[0].outcome, "finished", status2.ended.map((e) => e.summary).join(" | "));
  assert.deepEqual(setup2.joined, []);
});

test("'use 3 agents': from the task's words or an owner's line in chat (a stranger's does not count), up to the settings' maximum; the context asks for a plan", async () => {
  const GOAL = "Put 8 cooked beef into the chest at (5, 64, 5), use 3 agents.";
  const llm = router({
    [GOAL]: [
      (r) => {
        assert.match(userTexts(r)[0], /The owner asked for 3 agents for this task \(you included\): call plan_split before you start\./);
        return callTool("plan_split", { reason: "the owner asked for 3 agents", expected_minutes: 10 });
      },
      (r) => {
        assert.match(lastToolResult(r), /^The planning step \(fake:planner\): one agent\./);
        return finish("Done.");
      }
    ]
  });
  const planner = fakePlanner();
  const setup = makeHive(llm, {}, {}, null, undefined, planner);
  const body = testBody("Alex");
  // A stranger's "use 9 agents" is no instruction; the owner's later "use 2 agents" is.
  body.addEvent({ type: "heard", from: "Mallory", text: "use 9 agents", whisper: true });
  const alex = root(setup, llm, GOAL, body);
  await alex.agent.run();
  const asked = (planner.requests[0].items[0] as UserItem).text;
  assert.match(asked, /this task may start up to 2 sub-agents now \(spawns left for it: 4; depth 0 of 2\)\. The owner asked for 3 agents for this task \(the parent included\)\./);
  // The owner's line in chat, and a number over the settings' maximum.
  const GOAL2 = "Put 8 cooked beef into the chest at (5, 64, 5).";
  const llm2 = router({
    [GOAL2]: [
      callTool("plan_split", { reason: "the owner asked", expected_minutes: 10 }),
      (r) => {
        assert.match(lastToolResult(r), /The owner asked for 9 agents; the settings allow at most 4 in the game \(BRAIN_MAX_AGENTS\)\./);
        return finish("Done.");
      }
    ]
  });
  const planner2 = fakePlanner();
  const setup2 = makeHive(llm2, {}, {}, null, undefined, planner2);
  const body2 = testBody("Alex");
  body2.addEvent({ type: "heard", from: "Mallory", text: "use 2 agents", whisper: true });
  body2.addEvent({ type: "heard", from: "Ada", text: "Alex, use 9 agents for it", whisper: true });
  await root(setup2, llm2, GOAL2, body2).agent.run();
  assert.match((planner2.requests[0].items[0] as UserItem).text, /may start up to 3 sub-agents now[^\n]*The owner asked for 9 agents/);
});

test("sub3: the owner's own words that a task was made of count where its goal names no number of agents", async () => {
  // The owner's game of 2026-12-08: the chat model's goal left the line's "feel free to use 4 sub-agents for it" out.
  const GOAL = "Obtain and give you a complete set of diamond armor and diamond tools.";
  const SAID = "get me a complete diamond armour set including tools, feel free to use 4 sub-agents for it to get it done faster";
  const llm = router({
    [GOAL]: [
      (r) => {
        assert.match(userTexts(r)[0], /The owner asked for 5 agents for this task \(you included\): call plan_split before you start\./);
        return callTool("plan_split", { reason: "the owner asked for 4 sub-agents", expected_minutes: 60 });
      },
      () => finish("Done.")
    ]
  });
  const planner = fakePlanner();
  const setup = makeHive(llm, {}, {}, null, undefined, planner);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-sub3-hive-"));
  // No line in the body's events: the words are the task's own, from the queue (a start later than ten minutes too).
  TaskQueue.open(dir, "w", "Alex").add({ goal: GOAL, by: "Ada", said: SAID });
  await root(setup, llm, GOAL, testBody("Alex"), dir).agent.run();
  assert.match((planner.requests[0].items[0] as UserItem).text, /may start up to 3 sub-agents now[^\n]*The owner asked for 5 agents for this task \(the parent included\)\./);
  // Without the words: no number, as before.
  const llm2 = router({ [GOAL]: [(r) => (assert.doesNotMatch(userTexts(r)[0], /The owner asked for/), finish("Done."))] });
  await root(makeHive(llm2, {}, {}, null, undefined, fakePlanner()), llm2, GOAL).agent.run();
});

test("sub4: the owner's lines in chat while a task is worked on are read by the router's model before a planning step; without a router the pattern reads them", async () => {
  // The owner's game of 2026-12-08, after sub3: the line to the running task (in English here), which the pattern did not know.
  const GOAL = "Obtain and give you a complete set of diamond armor and diamond tools.";
  const LINE = "use 4 more subagents to farm diamonds in parallel, which is faster";
  const ODD = "feel free to put a few more people on it, four of them";
  // `read`: the task's first context has the number already (rt4: the router's model reads the owner's lines before a
  // context too; in sub4 the pattern read them there, did not know this line, and the context had no number).
  const script = (read = false): ReturnType<typeof router> =>
    router({
      [GOAL]: [(r) => (read && assert.match(userTexts(r)[0], /The owner asked for 5 agents for this task \(you included\): call plan_split before you start\./), callTool("plan_split", { reason: "the owner asked for four more", expected_minutes: 30 })), () => finish("Done.")]
    });
  // With a router: its model reads the line, whatever its words; the pattern is not asked about it.
  const asked: Array<{ id: string; context: RouteContext | undefined }> = [];
  const routing: TaskRouting = {
    route: async (task, context) => {
      asked.push({ id: task.id, context });
      return { groups: [], agents: context?.since ? 5 : null, by: "model", why: "the test's word" };
    }
  };
  const llm = script(true);
  const planner = fakePlanner();
  const setup = makeHive(llm, {}, {}, null, undefined, planner);
  const body = testBody("Alex");
  const queue = TaskQueue.inMemory("Alex");
  queue.add({ goal: GOAL, by: "Ada" });
  const agent = setup.hive.root({ llm, body, memory: MemoryStore.inMemory(undefined, "Alex"), tasks: TaskStore.inMemory("Alex"), queue, owners: ["Ada"], router: routing, pollMs: 15, checkIntervalMs: 10, untilEmpty: true });
  cleanups.push(() => agent.stop("the test ended"));
  // Heard after the task's start would be the game's order; the events are read at plan_split, so before is the same here.
  body.addEvent({ type: "heard", from: "Mallory", text: "use 9 agents", whisper: true });
  body.addEvent({ type: "heard", from: "Ada", text: ODD, whisper: false });
  await agent.run();
  assert.match((planner.requests[0].items[0] as UserItem).text, /may start up to 3 sub-agents now[^\n]*The owner asked for 5 agents for this task \(the parent included\)\./);
  const since = asked.filter((a) => a.context?.since);
  assert.deepEqual(since.map((a) => a.context?.since), [ODD], "one call (before the context; the planning step has nothing new to ask), with the owner's line and not the stranger's");
  assert.match(since[0].id, /#since@\d+$/);
  // The router's model finds no number in the lines: none, though the pattern would read one.
  const none: TaskRouting = { route: async () => ({ groups: [], agents: null, by: "model", why: "no number of agents to use" }) };
  const llm2 = script();
  const planner2 = fakePlanner();
  const setup2 = makeHive(llm2, {}, {}, null, undefined, planner2);
  const body2 = testBody("Alex");
  const queue2 = TaskQueue.inMemory("Alex");
  queue2.add({ goal: GOAL, by: "Ada" });
  const agent2 = setup2.hive.root({ llm: llm2, body: body2, memory: MemoryStore.inMemory(undefined, "Alex"), tasks: TaskStore.inMemory("Alex"), queue: queue2, owners: ["Ada"], router: none, pollMs: 15, checkIntervalMs: 10, untilEmpty: true });
  cleanups.push(() => agent2.stop("the test ended"));
  body2.addEvent({ type: "heard", from: "Ada", text: "sara said she would use 3 agents for her farm", whisper: false });
  await agent2.run();
  assert.doesNotMatch((planner2.requests[0].items[0] as UserItem).text, /The owner asked for/);
  // Without a router (an eval run on the rules): the pattern, which knows the line's English words now.
  const llm3 = script();
  const planner3 = fakePlanner();
  const body3 = testBody("Alex");
  body3.addEvent({ type: "heard", from: "Ada", text: LINE, whisper: false });
  await root(makeHive(llm3, {}, {}, null, undefined, planner3), llm3, GOAL, body3).agent.run();
  assert.match((planner3.requests[0].items[0] as UserItem).text, /The owner asked for 5 agents for this task \(the parent included\)\./);
});

test("rt4: where a router's model reads the owner's lines the pattern reads none; the lines a call failed on are the pattern's", async () => {
  const GOAL = "Obtain and give you a complete set of diamond armor and diamond tools.";
  // A line the pattern takes for "use 3 agents" and a reader does not.
  const SARA = "sara said she would use 3 agents for her farm";
  const LINE = "use 4 more subagents to farm diamonds in parallel, which is faster";
  const run = async (routing: TaskRouting, lines: string[], first: (text: string) => void, said?: string): Promise<{ planner: ReturnType<typeof fakePlanner>; traces: Setup["traces"]; own: Array<{ type: string; data: Record<string, unknown> }> }> => {
    const llm = router({ [GOAL]: [(r) => (first(userTexts(r)[0]), callTool("plan_split", { reason: "a long task", expected_minutes: 30 })), () => finish("Done.")] });
    const planner = fakePlanner();
    const setup = makeHive(llm, {}, {}, null, undefined, planner);
    const body = testBody("Alex");
    const queue = TaskQueue.inMemory("Alex");
    queue.add({ goal: GOAL, by: "Ada", ...(said ? { said } : {}) });
    const own: Array<{ type: string; data: Record<string, unknown> }> = [];
    const agent = setup.hive.root({ llm, body, memory: MemoryStore.inMemory(undefined, "Alex"), tasks: TaskStore.inMemory("Alex"), queue, owners: ["Ada"], router: routing, pollMs: 15, checkIntervalMs: 10, untilEmpty: true, trace: (type, data) => void own.push({ type, data }) });
    cleanups.push(() => agent.stop("the test ended"));
    for (const text of lines) body.addEvent({ type: "heard", from: "Ada", text, whisper: false });
    await agent.run();
    return { planner, traces: setup.traces, own };
  };
  const plannerText = (p: ReturnType<typeof fakePlanner>): string => (p.requests[0].items[0] as UserItem).text;

  // The model finds no number in the line: none in the context's note and none for the planning step. Until rt4 the
  // pattern read the line for the note (the model was asked only before a planning step).
  const asked: Array<RouteContext | undefined> = [];
  const none: TaskRouting = { route: async (_task, context) => (asked.push(context), { groups: [], agents: null, by: "model", why: "no number of agents to use" }) };
  const a = await run(none, [SARA], (text) => assert.doesNotMatch(text, /The owner asked for/));
  assert.doesNotMatch(plannerText(a.planner), /The owner asked for/);
  assert.deepEqual(asked.filter((c) => c?.since).map((c) => c?.since), [SARA], "asked once, before the context");

  // The task's own lines (sub3) were read by the model with the task: the pattern does not read them again where the body heard them.
  const b = await run(none, [SARA], (text) => assert.doesNotMatch(text, /The owner asked for/), SARA);
  assert.doesNotMatch(plannerText(b.planner), /The owner asked for/);

  // The call for the lines fails (the route of the rules comes back): those lines are the pattern's, which knows this one.
  const down: TaskRouting = { route: async (_task, context) => (context?.since ? { groups: [], agents: null, by: "rules", why: "the router did not answer" } : { groups: [], agents: null, by: "model", why: "a plain task" }) };
  const c = await run(down, [LINE], (text) => assert.match(text, /The owner asked for 5 agents for this task \(you included\)/));
  assert.match(plannerText(c.planner), /The owner asked for 5 agents for this task \(the parent included\)\./);
  // And a call that throws: the same.
  const broken: TaskRouting = { route: async (_task, context) => (context?.since ? Promise.reject(new Error("no answer")) : { groups: [], agents: null, by: "model", why: "a plain task" }) };
  const d = await run(broken, [LINE], (text) => assert.match(text, /The owner asked for 5 agents/));
  assert.match(plannerText(d.planner), /The owner asked for 5 agents for this task \(the parent included\)\./);
  assert.ok(d.own.some((t) => t.type === "spawn_asked" && typeof t.data.error === "string"), "the failed call is in the trace");
});

test("a re-plan: a sub-agent's part fails, the planning step gives it to a new sub-agent, and the parent is told", async () => {
  const llm = router({
    [MAIN]: [
      PLAN,
      callTool("wait_agents", { agents: null, timeout_seconds: 30 }),
      async (r) => {
        const seen = [...userTexts(r).slice(1), lastToolResult(r)].join("\n");
        assert.match(seen, /Alex_s1 ended its task "Put 8 cooked beef[^"]*": it gave up/);
        await until(() => setup.joined.length === 2, 8000, "the second sub-agent");
        return callTool("wait_agents", { agents: null, timeout_seconds: 30 });
      },
      (r) => {
        const seen = [...userTexts(r).slice(1), lastToolResult(r)].join("\n");
        assert.match(seen, /Re-plan after Alex_s1's part failed \(fake:planner\): the part goes to a new sub-agent\n- Alex_s\d started for "Cook 8 beef from the cows north of the chest and put them into it\." \(about 20 min\)/);
        return finish("Done.");
      }
    ],
    [FOOD]: [callTool("finish", { success: false, summary: "No cows here.", criterion_observed: null })],
    ["Cook 8 beef from the cows north of the chest and put them into it."]: [finish("8 in.")]
  });
  const planner = fakePlanner(SPLITS, { [MAIN]: [{ goal: "Cook 8 beef from the cows north of the chest and put them into it." }] });
  const setup = makeHive(llm, {}, {}, null, undefined, planner);
  const status = await root(setup, llm, MAIN).agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  assert.equal(planner.requests.length, 2, "the plan and one re-plan");
  assert.match((planner.requests[1].items[0] as UserItem).text, /Re-plan: the plan so far split this task; the part "Put 8 cooked beef into the chest at \(5, 64, 5\)\." ended without success:\nAlex_s1 ended its task/);
});

test("the planner's settings: BRAIN_PLANNER_MODEL defaults to the working model, its effort to the working one's for the same model", () => {
  const base = { OPENAI_API_KEY: "sk-test-key" };
  assert.equal(loadBrainConfig(base).plannerModel, "gpt-6-luna");
  assert.equal(loadBrainConfig({ ...base, BRAIN_REASONING_EFFORT: "low" }).plannerReasoningEffort, "low");
  const other = loadBrainConfig({ ...base, BRAIN_REASONING_EFFORT: "low", BRAIN_PLANNER_MODEL: "gpt-6-sol" });
  assert.equal(other.plannerModel, "gpt-6-sol");
  assert.equal(other.plannerReasoningEffort, undefined, "another model: its own default");
  assert.equal(loadBrainConfig({ ...base, BRAIN_PLANNER_MODEL: "gpt-6-sol", BRAIN_PLANNER_REASONING_EFFORT: "high" }).plannerReasoningEffort, "high");
  assert.throws(() => loadBrainConfig({ ...base, BRAIN_PLANNER_REASONING_EFFORT: "hard" }), /BRAIN_PLANNER_REASONING_EFFORT must be one of/);
});

test("a stuck sub-agent: its parent's wait shows it on one step with its programs failing, and says to act instead of waiting", async () => {
  const step = callTool("update_plan", { steps: [{ title: "Gather 128 logs", status: "in_progress", done_when: { type: "inventory", item: "*_log", min: 128 }, note: null }], criterion: null });
  const fail = callTool("run_program", { code: "fail", timeout_seconds: null });
  const llm = router({
    [MAIN]: [
      PLAN,
      async () => {
        await until(() => (setup.stores.get("Alex_s1")?.tasks.get(setup.stores.get("Alex_s1")?.queue.list()[0].id ?? "")?.steps[0]?.tries?.programs ?? 0) >= 5, 8000, "five failed programs");
        return callTool("wait_agents", { agents: null, timeout_seconds: 5 });
      },
      (r) => {
        const result = lastToolResult(r);
        assert.match(result, /plan step 1 of 1: Gather 128 logs \(on this step for 0 min, [5-9] programs, [5-9] of them failed, the latest: error stuck/);
        assert.match(result, /\nAlex_s1 seems stuck \(long on one step, most programs failed or nothing gained\)\. Waiting more will not help: hand it what it lacks, tell it what to do instead, or close it \(close_agent\) and do the part yourself\./);
        return callTool("close_agent", { agent: "Alex_s1", reason: "stuck" });
      },
      finish("Did it myself.")
    ],
    [FOOD]: [step, fail, fail, fail, fail, fail, fail, fail, fail, callTool("run_program", { code: "long", timeout_seconds: null })]
  });
  const setup = makeHive(llm, {}, {
    Alex_s1: async (code, world) => {
      if (code === "long") await world.sleep(10_000);
      return code === "fail" ? { status: "error", error: { code: "stuck", message: "no progress for 12 s" } } : {};
    }
  }, null, undefined, fakePlanner(SPLITS), 0);
  const alex = root(setup, llm, MAIN);
  const status = await alex.agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  assert.ok(alex.traces.some((t) => t.type === "spawn_stuck"), "traced");
});

test("a re-plan that answers one agent gives the failed part to the parent, and says so", async () => {
  const llm = router({
    [MAIN]: [
      PLAN,
      callTool("wait_agents", { agents: null, timeout_seconds: 30 }),
      async (r) => {
        await until(() => planner.requests.length === 2, 8000, "the re-plan");
        await sleep(50);
        return callTool("observe", {});
      },
      (r) => {
        const seen = [...userTexts(r).slice(1), lastToolResult(r)].join("\n");
        assert.match(seen, /Re-plan after Alex_s1's part failed \(fake:planner\): a short task with one setup\n- no new sub-agent: what is left of "Put 8 cooked beef into the chest at \(5, 64, 5\)\." is yours now/);
        assert.ok(alex.traces.some((t) => t.type === "spawn_replan_note"));
        return finish("Did the food myself.");
      }
    ],
    [FOOD]: [callTool("finish", { success: false, summary: "No cows.", criterion_observed: null })]
  });
  const planner = fakePlanner(SPLITS);
  const setup = makeHive(llm, {}, {}, null, undefined, planner);
  const alex = root(setup, llm, MAIN);
  const status = await alex.agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
});

test("a sub-agent perceives as its root (5h3): the root's profile, vanilla or open with its settings, goes to the bot that joins", () => {
  // Bots as the profile store sees them: keys, and something to listen on (vanilla follows placed blocks).
  const fakeBot = (): Bot => ({ on: () => undefined }) as unknown as Bot;
  const root = fakeBot();
  const child = fakeBot();
  assert.equal(perceptionOf(child).mode, "open", "a bot nobody set is open");
  setPerception(root, VANILLA);
  assert.deepEqual(takeRootPerception(root, child), { mode: "vanilla" });
  assert.deepEqual(perceptionOf(child), { mode: "vanilla" });
  const root2 = fakeBot();
  const child2 = fakeBot();
  setPerception(root2, parsePerception("open:radius=48,walls=off"));
  takeRootPerception(root2, child2);
  assert.deepEqual(perceptionOf(child2), { mode: "open", radius: 48, throughWalls: false });
  // A root nobody set (open) leaves the child open.
  const child3 = fakeBot();
  takeRootPerception(fakeBot(), child3);
  assert.deepEqual(perceptionOf(child3), { mode: "open" });
});

test("an idle parent (5h3): a wait for a working sub-agent after a while without a program is held back once with the open part; called again it waits; after a program it waits", async () => {
  const llm = router({
    [MAIN]: [
      PLAN,
      async (r) => {
        assert.match(lastToolResult(r), /\nHand each what its part needs from you when it comes \(mc\.give\)\. Their messages and reports reach you before your next turn or in wait_agents\. When your part is done and theirs are not, work on an open part yourself \(the same thing, in an area of your own away from the sub-agent's\) and look at their news between your programs; wait_agents only when there is nothing you can do\.$/);
        await sleep(400);
        return callTool("wait_agents", { agents: null, timeout_seconds: 5 });
      },
      (r) => {
        const result = lastToolResult(r);
        assert.match(result, /^Not waited yet: you have run no program for \d+ s while Alex_s1 works on its part, and waiting does not make a part go faster\. If your own part is done, take up work on an open part yourself: the same thing it gathers or makes, in an area of your own away from it \(so that you do not take what it works on\), delivered where the part delivers;/);
        assert.match(result, /Call wait_agents again only when there is nothing you can do: then it waits\.\nStill working:\n- Alex_s1 \(depth 1, on "Put 8 cooked beef into the chest at \(5, 64, 5\)\."\): working /);
        return callTool("wait_agents", { agents: null, timeout_seconds: 5 });
      },
      (r) => {
        assert.match(lastToolResult(r), /^No news within 5 s\./, "called again, it waits");
        return callTool("run_program", { code: "short", timeout_seconds: null });
      },
      callTool("wait_agents", { agents: null, timeout_seconds: 5 }),
      (r) => {
        assert.doesNotMatch(lastToolResult(r), /^Not waited/, "after a program, it waits");
        return callTool("close_agent", { agent: "Alex_s1", reason: "the test is done" });
      },
      finish("Done.")
    ],
    [FOOD]: [callTool("run_program", { code: "long", timeout_seconds: null }), callTool("run_program", { code: "long", timeout_seconds: null }), finish("8 cooked beef in the chest.")]
  });
  const setup = makeHive(llm, {}, { Alex_s1: long }, null, undefined, fakePlanner(SPLITS), undefined, 0.005);
  const alex = root(setup, llm, MAIN);
  const status = await alex.agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  assert.equal(alex.traces.filter((t) => t.type === "spawn_idle_held").length, 1, "held back once");
});

test("a sub-agent stuck twice in a row (5h3): the second notice says to act now, a wait without a program since is refused, and after a program it waits again", async () => {
  const step = callTool("update_plan", { steps: [{ title: "Gather 128 logs", status: "in_progress", done_when: { type: "inventory", item: "*_log", min: 128 }, note: null }], criterion: null });
  const fail = callTool("run_program", { code: "fail", timeout_seconds: null });
  const longRun = callTool("run_program", { code: "long", timeout_seconds: null });
  const llm = router({
    [MAIN]: [
      PLAN,
      async () => {
        await until(() => (setup.stores.get("Alex_s1")?.tasks.get(setup.stores.get("Alex_s1")?.queue.list()[0].id ?? "")?.steps[0]?.tries?.programs ?? 0) >= 5, 8000, "five failed programs");
        return callTool("wait_agents", { agents: null, timeout_seconds: 5 });
      },
      (r) => {
        assert.match(lastToolResult(r), /\nAlex_s1 seems stuck \(long on one step, most programs failed or nothing gained\)\. Waiting more will not help: hand it what it lacks, tell it what to do instead, or close it \(close_agent\) and do the part yourself\.$/);
        return callTool("message_agent", { agent: "Alex_s1", text: "Keep at it, you will find logs.", now: null });
      },
      callTool("wait_agents", { agents: null, timeout_seconds: 5 }),
      (r) => {
        assert.match(lastToolResult(r), /\nAlex_s1 is still stuck \(shown stuck 2 times in a row, the first \d+ s ago; on this step for 0 min, \d+ programs, \d+ of them failed[^\n]*\)\. Messages and waiting have not helped\. Act now, with a program: take its part over \(have it deliver what it carries first, close it with close_agent, and do the rest yourself\), hand it what it lacks \(mc\.give\), or work on its part yourself beside it\. wait_agents does not wait for Alex_s1 again until you have run a program\.$/);
        return callTool("wait_agents", { agents: null, timeout_seconds: 5 });
      },
      (r) => {
        assert.match(lastToolResult(r), /^Not waited: Alex_s1 was shown stuck 2 times or more in a row, and you have run no program since\. Act first, with a program: [^\n]*\nStill working:\n- Alex_s1 \([^\n]*; shown stuck 2 times in a row; /);
        return callTool("run_program", { code: "short", timeout_seconds: null });
      },
      callTool("wait_agents", { agents: null, timeout_seconds: 5 }),
      (r) => {
        assert.match(lastToolResult(r), /^No news within 5 s\.[\s\S]*\nAlex_s1 is still stuck \(shown stuck 3 times in a row/, "after a program it waits");
        return callTool("close_agent", { agent: "Alex_s1", reason: "stuck" });
      },
      finish("Did it myself.")
    ],
    [FOOD]: [step, fail, fail, fail, fail, fail, fail, fail, fail, longRun, longRun, longRun, longRun]
  });
  const setup = makeHive(llm, {}, {
    Alex_s1: async (code, world) => {
      if (code === "long") await world.sleep(10_000);
      return code === "fail" ? { status: "error", error: { code: "stuck", message: "no progress for 12 s" } } : {};
    }
  }, null, undefined, fakePlanner(SPLITS), 0);
  const alex = root(setup, llm, MAIN);
  const status = await alex.agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  assert.equal(alex.traces.filter((t) => t.type === "spawn_wait_refused").length, 1, "refused once");
  assert.deepEqual(alex.traces.filter((t) => t.type === "spawn_stuck").map((t) => (t.data.stuck as Array<{ notices: number }>)[0].notices), [1, 2, 3]);
});

test("w6: every agent has its own tools beside the spawn tools (the root's from its options, a sub-agent's from its join), each call to its own; with joinBesideParent a sub-agent joins where its parent stands", async () => {
  const own = (who: string): ToolHandler => ({
    tools: [{ name: "own_tool", description: "A tool of the agent's own (the build tools in a real run).", parameters: { type: "object", properties: {}, required: [], additionalProperties: false } }],
    execute: async (name) => `own:${who}:${name}`,
    pending: () => null,
    context: () => `${who}'s own context.`,
    splitHint: () => `${who}'s builds: packages in parallel.`
  });
  const llm = router({
    [MAIN]: [
      (r) => {
        assert.ok(toolNames(r).includes("own_tool") && toolNames(r).includes("plan_split"), toolNames(r).join(", "));
        assert.match(userTexts(r)[0], /Alex's own context\./);
        assert.match(userTexts(r)[0], /Sub-agents: /, "the hive's context too");
        return callTool("own_tool", {});
      },
      (r) => {
        assert.equal(lastToolResult(r), "own:Alex:own_tool");
        return PLAN;
      },
      (r) => {
        assert.match(lastToolResult(r), /Sub-agents started now/);
        return callTool("wait_agents", { agents: null, timeout_seconds: 30 });
      },
      finish("All in the chest.")
    ],
    [FOOD]: [
      (r) => {
        assert.ok(toolNames(r).includes("own_tool"), toolNames(r).join(", "));
        assert.match(userTexts(r)[0], /You joined the game as a new player does, with nothing, beside your parent\./);
        return callTool("own_tool", {});
      },
      (r) => {
        assert.equal(lastToolResult(r), "own:Alex_s1:own_tool");
        return finish("8 cooked beef in the chest.");
      }
    ]
  });
  const nears: Array<unknown> = [];
  const planner = fakePlanner(SPLITS);
  const hive = new Hive({
    settings: { ...SPAWN_DEFAULTS, on: true },
    joinBesideParent: true,
    join: async (name, near): Promise<JoinedBody> => {
      nears.push(near);
      return { body: testBody(name), leave: async () => undefined, onGone: () => undefined, taskTools: () => own(name) };
    },
    stores: (name) => ({ memory: MemoryStore.inMemory(undefined, name), tasks: TaskStore.inMemory(name), queue: TaskQueue.inMemory(name) }),
    traceFor: () => () => undefined,
    planner,
    closeWaitMs: 4000,
    pollMs: 15
  });
  cleanups.push(() => hive.stop("the test ended"));
  const stores = { memory: MemoryStore.inMemory(undefined, "Alex"), tasks: TaskStore.inMemory("Alex"), queue: TaskQueue.inMemory("Alex") };
  stores.queue.add({ goal: MAIN, by: "Ada" });
  const agent = hive.root({ llm, body: testBody("Alex"), ...stores, owners: ["Ada"], pollMs: 15, checkIntervalMs: 10, untilEmpty: true, taskTools: () => own("Alex") });
  cleanups.push(() => agent.stop("the test ended"));
  const status = await agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  assert.deepEqual(nears, [{ position: { x: 10.5, y: 64, z: -3.5 }, dimension: "overworld" }], "joined where the parent stood");
  assert.equal(llm.of(FOOD).length, 2);
  // The planning step heard what the agents' own tools allow (w6).
  assert.match((planner.requests[0].items[0] as UserItem).text, /\nThe agents' own tools \(every sub-agent has them too\):\nAlex's builds: packages in parallel\.\n/);
});

test("w6: BRAIN_JOIN is spawn (the default) or parent", () => {
  assert.equal(joinBesideParent({}), false);
  assert.equal(joinBesideParent({ BRAIN_JOIN: "spawn" }), false);
  assert.equal(joinBesideParent({ BRAIN_JOIN: " Parent " }), true);
  assert.throws(() => joinBesideParent({ BRAIN_JOIN: "near" }), /BRAIN_JOIN is spawn or parent/);
});

test("w6: with the owner's \"use 3 agents\", a second plan_split while one sub-agent works starts the agents still missing; the planning step hears who works already", async () => {
  const GOAL = "Put 2 iron pickaxes, 8 cooked beef and 4 coal into the chest at (5, 64, 5). Use 3 agents.";
  const splits: Record<string, FakePart[]> = { [GOAL]: [{ goal: FOOD }] };
  const planner = fakePlanner(splits);
  let secondDone = false;
  const llm = router({
    [GOAL]: [
      PLAN,
      (r) => {
        assert.match(lastToolResult(r), /Alex_s1 for "Put 8 cooked beef/);
        splits[GOAL] = [{ goal: COAL }];
        return PLAN;
      },
      (r) => {
        assert.match(lastToolResult(r), /Alex_s2 for "Put 4 coal/, lastToolResult(r));
        secondDone = true;
        return callTool("wait_agents", { agents: null, timeout_seconds: 30 });
      },
      callTool("wait_agents", { agents: null, timeout_seconds: 30 }),
      callTool("wait_agents", { agents: null, timeout_seconds: 30 }),
      finish("All in the chest."),
      finish("All in the chest.")
    ],
    [FOOD]: [
      async () => {
        await until(() => secondDone, 8000, "the parent's second plan");
        return finish("8 cooked beef in the chest.");
      }
    ],
    [COAL]: [finish("4 coal in the chest.")]
  });
  const setup = makeHive(llm, {}, {}, null, undefined, planner);
  const alex = root(setup, llm, GOAL);
  const status = await alex.agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  assert.deepEqual(setup.joined, ["Alex_s1", "Alex_s2"]);
  // ct32: the first plan started one sub-agent of the two the owner's number leaves room for, so the
  // planning step was asked once more; it kept its plan, which was then carried out as it was.
  assert.match((planner.requests[1].items[0] as UserItem).text, /^Plan again: the owner asked for 3 agents for this task \(the parent included\) and the pool allows 2 sub-agents now; your plan starts 1\./m);
  assert.match((planner.requests[2].items[0] as UserItem).text, /sub-agents of this task at work already \(plan only the parts for the agents still to start\): Alex_s1 on "Put 8 cooked beef/);
  assert.equal(planner.requests.length, 3, "the second plan starts the one agent still missing: nothing to ask again");
});

test("ct32: a split that starts fewer sub-agents than the owner asked for is asked about once more, and the plan with more sub-agents is carried out", async () => {
  const GOAL = "Put 2 iron pickaxes, 8 cooked beef and 4 coal into the chest at (5, 64, 5). Use 3 agents.";
  const splits: Record<string, FakePart[]> = { [GOAL]: [{ goal: FOOD }] };
  const inner = fakePlanner(splits);
  const planner: LlmClient & { requests: LlmRequest[] } = {
    ...inner,
    complete: async (request) => {
      // Told the owner's number plainly, it gives the work to both sub-agents.
      if (/^Plan again:/m.test((request.items[0] as UserItem).text)) splits[GOAL] = [{ goal: FOOD }, { goal: COAL }];
      return inner.complete(request);
    }
  };
  const llm = router({
    [GOAL]: [
      PLAN,
      (r) => {
        assert.match(lastToolResult(r), /Alex_s1 for "Put 8 cooked beef/);
        assert.match(lastToolResult(r), /Alex_s2 for "Put 4 coal/);
        return callTool("wait_agents", { agents: null, timeout_seconds: 30 });
      },
      callTool("wait_agents", { agents: null, timeout_seconds: 30 }),
      finish("All in the chest."),
      finish("All in the chest.")
    ],
    [FOOD]: [finish("8 cooked beef in the chest.")],
    [COAL]: [finish("4 coal in the chest.")]
  });
  const setup = makeHive(llm, {}, {}, null, undefined, planner);
  const alex = root(setup, llm, GOAL);
  const status = await alex.agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  assert.deepEqual(setup.joined, ["Alex_s1", "Alex_s2"]);
  assert.equal(inner.requests.length, 2);
  const again = (inner.requests[1].items[0] as UserItem).text;
  assert.match(again, /^Plan again: the owner asked for 3 agents for this task \(the parent included\) and the pool allows 2 sub-agents now; your plan starts 1\. How many agents work on a task is its owner's to say\./m);
  assert.deepEqual(alex.traces.filter((t) => t.type === "spawn_plan").map((t) => t.data.purpose), ["plan", "asked"]);
  // No owner's number: a split with fewer sub-agents than the pool has is the planning step's own, and stands.
  const quiet = fakePlanner({ [MAIN]: [{ goal: FOOD }] });
  const llm2 = router({ [MAIN]: [PLAN, callTool("wait_agents", { agents: null, timeout_seconds: 30 }), finish("Done."), finish("Done.")], [FOOD]: [finish("8 cooked beef in the chest.")] });
  const setup2 = makeHive(llm2, {}, {}, null, undefined, quiet);
  await root(setup2, llm2, MAIN).agent.run();
  assert.equal(quiet.requests.length, 1);
});

test("sub2: one agent alone where the owner asked for more is asked about once more too, and the split is carried out", async () => {
  const GOAL = "Put 2 iron pickaxes, 8 cooked beef and 4 coal into the chest at (5, 64, 5). Use 3 agents.";
  // No split for the goal: the fake planning step says one agent, as the real one did for "a stack of food, use 4 agents".
  const splits: Record<string, FakePart[]> = {};
  const inner = fakePlanner(splits);
  const planner: LlmClient & { requests: LlmRequest[] } = {
    ...inner,
    complete: async (request) => {
      if (/^Plan again:/m.test((request.items[0] as UserItem).text)) splits[GOAL] = [{ goal: FOOD }, { goal: COAL }];
      return inner.complete(request);
    }
  };
  const llm = router({
    [GOAL]: [
      PLAN,
      (r) => {
        assert.match(lastToolResult(r), /Alex_s1 for "Put 8 cooked beef/);
        assert.match(lastToolResult(r), /Alex_s2 for "Put 4 coal/);
        return callTool("wait_agents", { agents: null, timeout_seconds: 30 });
      },
      callTool("wait_agents", { agents: null, timeout_seconds: 30 }),
      finish("All in the chest."),
      finish("All in the chest.")
    ],
    [FOOD]: [finish("8 cooked beef in the chest.")],
    [COAL]: [finish("4 coal in the chest.")]
  });
  const setup = makeHive(llm, {}, {}, null, undefined, planner);
  const alex = root(setup, llm, GOAL);
  const status = await alex.agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  assert.deepEqual(setup.joined, ["Alex_s1", "Alex_s2"]);
  assert.equal(inner.requests.length, 2);
  const again = (inner.requests[1].items[0] as UserItem).text;
  assert.match(again, /^Plan again: the owner asked for 3 agents for this task \(the parent included\) and the pool allows 2 sub-agents now; your plan is one agent alone \("a short task with one setup"\)\. How many agents work on a task is its owner's to say, and whether that many pay is the owner's too/m);
  assert.deepEqual(alex.traces.filter((t) => t.type === "spawn_plan").map((t) => t.data.purpose), ["plan", "asked"]);
  // A planning step that stays at one agent is heard: the parent does the task alone, after two asks and no third.
  const stays = fakePlanner({});
  const llm2 = router({ [GOAL]: [PLAN, (r) => (assert.match(lastToolResult(r), /one agent\. Do the task yourself/), finish("Done.")), finish("Done.")] });
  const setup2 = makeHive(llm2, {}, {}, null, undefined, stays);
  await root(setup2, llm2, GOAL).agent.run();
  assert.equal(stays.requests.length, 2);
  assert.deepEqual(setup2.joined, []);
  // No owner's number: one agent is the planning step's own word, and nothing is asked again.
  const quiet = fakePlanner({});
  const llm3 = router({ [MAIN]: [PLAN, finish("Done."), finish("Done.")] });
  const setup3 = makeHive(llm3, {}, {}, null, undefined, quiet);
  await root(setup3, llm3, MAIN).agent.run();
  assert.equal(quiet.requests.length, 1);
});

test("sub5: sub-agents asked for with no number are one: a planning step that says one agent is asked once more, and one sub-agent starts, never two", async () => {
  // The owner's game of 2026-12-14: "use sub-agents to gather the materials", and the planning step said one agent.
  assert.equal(agentsWished("build a lookout tower of stone and wood here, use subagents to gather the materials"), 2);
  assert.equal(agentsWished("Build a lookout tower here, using subagents to gather materials if available."), 2);
  assert.equal(agentsWished("Mine 64 iron ore, use sub-agents for it."), 2);
  assert.equal(agentsWished("get me an iron armor, feel free to take helpers along"), 2);
  assert.equal(agentsWished("use a sub-agent for the coal"), 2);
  // No wish: a site manager's own team (2 would hold it to one builder), an agent only spoken of, no word of them.
  for (const line of ["plan a district of it with plan_district and build it with your sub-agents, district after district", "ask the sub-agent leo if he has coal", "Obtain a diamond.", "", null, undefined]) assert.equal(agentsWished(line), null, String(line));
  // A number named in the task or in the owner's own words comes first; the wish is read where neither names one.
  assert.equal(routeByRules("Mine 64 iron ore, use sub-agents for it.").agents, 2);
  assert.equal(routeByRules("Mine 64 iron ore.", "the goal's words", "mine 64 iron ore, use subagents for it").agents, 2);
  assert.equal(routeByRules("Mine 64 iron ore, use sub-agents for it.", "the goal's words", "use 4 agents").agents, 4);
  assert.equal(routeByRules("Mine 64 iron ore with 3 agents, use sub-agents.").agents, 3);
  assert.equal(routeByRules("Mine 64 iron ore.").agents, null);

  const GOAL = "Put 8 cooked beef and 4 coal into the chest at (5, 64, 5), use sub-agents for it.";
  const splits: Record<string, FakePart[]> = {};
  const inner = fakePlanner(splits);
  const planner: LlmClient & { requests: LlmRequest[] } = {
    ...inner,
    complete: async (request) => {
      // Asked again, it gives both parts to sub-agents: the pool holds one, and the parent does the other.
      if (/^Plan again:/m.test((request.items[0] as UserItem).text)) splits[GOAL] = [{ goal: FOOD }, { goal: COAL }];
      return inner.complete(request);
    }
  };
  const llm = router({
    [GOAL]: [
      PLAN,
      (r) => {
        assert.match(lastToolResult(r), /Alex_s1 for "Put 8 cooked beef/);
        assert.doesNotMatch(lastToolResult(r), /Alex_s2/);
        return callTool("wait_agents", { agents: null, timeout_seconds: 30 });
      },
      callTool("wait_agents", { agents: null, timeout_seconds: 30 }),
      finish("All in the chest."),
      finish("All in the chest.")
    ],
    [FOOD]: [finish("8 cooked beef in the chest.")]
  });
  const setup = makeHive(llm, {}, {}, null, undefined, planner);
  const alex = root(setup, llm, GOAL);
  const status = await alex.agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  assert.deepEqual(setup.joined, ["Alex_s1"]);
  assert.match((inner.requests[0].items[0] as UserItem).text, /this task may start up to 1 sub-agent now .* The owner asked for 2 agents for this task \(the parent included\)\./);
  assert.match((inner.requests[1].items[0] as UserItem).text, /^Plan again: the owner asked for 2 agents for this task \(the parent included\) and the pool allows 1 sub-agent now; your plan is one agent alone/m);
  assert.deepEqual(alex.traces.filter((t) => t.type === "spawn_plan").map((t) => t.data.purpose), ["plan", "asked"]);
});

test("ct32: the owner's number as the task's own tools know it (a town's builders for every site manager) is the hive's, over the task's words", async () => {
  const own = (): ToolHandler => ({ tools: [], execute: async () => "", pending: () => null, askedAgents: () => 3 });
  const planner = fakePlanner({ [MAIN]: [{ goal: FOOD }, { goal: COAL }] });
  const llm = router({
    [MAIN]: [PLAN, callTool("wait_agents", { agents: null, timeout_seconds: 30 }), callTool("wait_agents", { agents: null, timeout_seconds: 30 }), finish("Done."), finish("Done.")],
    [FOOD]: [finish("8 cooked beef in the chest.")],
    [COAL]: [finish("4 coal in the chest.")]
  });
  const setup = makeHive(llm, {}, {}, null, undefined, planner);
  const alex = root(setup, llm, MAIN, testBody("Alex"), null, () => own());
  const status = await alex.agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  assert.match((planner.requests[0].items[0] as UserItem).text, /this task may start up to 2 sub-agents now \(.*\)\. The owner asked for 3 agents for this task \(the parent included\)\./);
  assert.deepEqual(setup.joined, ["Alex_s1", "Alex_s2"]);
});

test("chat1: with the chat lines on, the parent and its sub-agent each say their own lines in public chat, in their own names, in the owner's language; the messages between them stay in the process", async () => {
  let parentWaits = false;
  // The owner spoke to the root: the sub-agent, which never heard them, speaks their language too.
  const language = new ChatLanguage();
  language.note("Mets les pioches et la nourriture dans le coffre, merci");
  const inOwnersLanguage = (r: LlmRequest): boolean => JSON.stringify(r.tools.find((t) => t.name === "run_program")).includes("Mets les pioches et la nourriture dans le coffre, merci");
  const llm = router({
    [MAIN]: [
      PLAN,
      (r) => {
        assert.ok(JSON.stringify(r.tools.find((t) => t.name === "run_program")).includes("\"chat\""), "the parent's run_program has the field");
        assert.ok(inOwnersLanguage(r), "in the owner's language");
        assert.ok(!JSON.stringify(r.tools.filter((t) => SPAWN_TOOLS.some((s) => s.name === t.name))).includes("\"chat\""), "the spawn tools carry none");
        return callTool("run_program", { code: "pickaxes", timeout_seconds: null, chat: "Je fabrique 2 pioches en fer." });
      },
      () => {
        parentWaits = true;
        return callTool("wait_agents", { agents: null, timeout_seconds: 30 });
      },
      finish("All in the chest.")
    ],
    [FOOD]: [
      (r) => {
        assert.ok(JSON.stringify(r.tools.find((t) => t.name === "run_program")).includes("\"chat\""), "the sub-agent's run_program has it too");
        assert.ok(inOwnersLanguage(r), "in the owner's language, which it never heard itself");
        return callTool("run_program", { code: "cook", timeout_seconds: null, chat: "Je fais cuire 8 morceaux de bœuf." });
      },
      finish("8 cooked beef in the chest.")
    ]
  });
  const setup = makeHive(llm, {}, {
    Alex_s1: async (code, world) => {
      for (let i = 0; code === "cook" && !parentWaits && i < 500; i++) await world.sleep(10);
      if (code === "cook") world.inventory.cooked_beef = 8;
      return {};
    }
  });
  const body = testBody("Alex");
  const stores = { memory: MemoryStore.inMemory(undefined, "Alex"), tasks: TaskStore.inMemory("Alex"), queue: TaskQueue.inMemory("Alex") };
  stores.queue.add({ goal: MAIN, by: "Ada" });
  const agent = setup.hive.root({ llm, body, ...stores, owners: ["Ada"], pollMs: 15, checkIntervalMs: 10, untilEmpty: true, chat: { language, gapMs: 10 } });
  cleanups.push(() => agent.stop("the test ended"));
  const status = await agent.run();
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"]);
  await until(() => setup.left.includes("Alex_s1"), 8000, "the sub-agent to leave");
  const publicLines = (b: TestBody | undefined): string[] => (b?.spoken ?? []).filter((s) => s.to === null).map((s) => s.text);
  assert.deepEqual(publicLines(body), ["Je fabrique 2 pioches en fer."], "the parent's line, from its own bot");
  assert.deepEqual(publicLines(setup.bodies.get("Alex_s1")), ["Je fais cuire 8 morceaux de bœuf."], "the sub-agent's line, from its own bot");
  assert.ok(!publicLines(body).some((l) => /cooked beef/.test(l)), "the report between them is not said in the game");
});

// ---- 12d: a leaving sub-agent puts the rest it carries into a chest beside itself, and takes its kit back when it joins again ----

const CHEST_AT = { x: 11, y: 64, z: -4 };
const stashed = (items: Record<string, number>, extra: Partial<StashResult> = {}): StashResult => ({ dimension: "overworld", chests: [{ position: CHEST_AT, items }], left: {}, ...extra });
const place = (name: string, position = CHEST_AT, dimension = "overworld"): Place => ({ name, kind: "chest", position, dimension, time: "2026-11-27T10:00:00.000Z", auto: true });

test("12d: the stash's decision: in a chest within 90 s when the task ends or it is closed, 20 s when the process stops, none after a death or a lost connection or without the body's stash", () => {
  assert.deepEqual(stashPlan({ gone: null, canStash: true }, false), { timeoutMs: STASH_MS });
  assert.equal(STASH_MS, 90_000);
  assert.deepEqual(stashPlan({ gone: null, canStash: true }, true), { timeoutMs: STOP_STASH_MS }, "the owner's Ctrl-C: capped short");
  assert.equal(STOP_STASH_MS, 20_000);
  assert.equal(stashPlan({ gone: "left the game: kicked", canStash: true }, false), null, "a lost connection hands nothing over");
  assert.equal(stashPlan({ gone: null, canStash: false }, false), null);
});

test("12d: the hand-back says what became of what it carried: one chest or two with where and what, nothing carried, what stayed with it and why", () => {
  assert.equal(stashText(stashed({ iron_pickaxe: 1, bread: 5 })), " It put what it still carried into a chest beside it at (11, 64, -4) in overworld (bread 5, iron_pickaxe 1), to take back when it joins again.");
  const two = stashed({ cobblestone: 1600 }, { chests: [{ position: CHEST_AT, items: { cobblestone: 1600 } }, { position: { x: 12, y: 64, z: -4 }, items: { iron_helmet: 1 } }] });
  assert.equal(stashText(two), " It put what it still carried into two chests beside it at (11, 64, -4) and (12, 64, -4) in overworld (cobblestone 1600, iron_helmet 1), to take back when it joins again.");
  assert.equal(stashText({ dimension: "overworld", chests: [], left: {} }), " It carried nothing more.");
  assert.equal(
    stashText({ dimension: "the_nether", chests: [], left: { netherrack: 12 }, why: "no chest, 0 planks and no log to make one" }),
    " It could not put what it carries into a chest (no chest, 0 planks and no log to make one): netherrack 12 stays with it."
  );
  assert.equal(stashText(stashed({ dirt: 64 }, { left: { iron_boots: 1 }, why: "not everything went in" })), " It put what it still carried into a chest beside it at (11, 64, -4) in overworld (dirt 64), to take back when it joins again. Not in it (not everything went in): iron_boots 1; that stays with it.");
  assert.equal(stashText(null, "not done within 95 s"), " It could not put what it carries into a chest (not done within 95 s); that stays with it.");
  assert.equal(stashText(null), "", "nothing tried: nothing said");
});

test("12d: its own chests: by its name, in its dimension, within reach; the take-back's line for its context", () => {
  const places = [place(stashPlaceName("Alex_s1", 0)), place(stashPlaceName("Alex_s1", 1), { x: 12, y: 64, z: -4 }), place("Alex_s2 chest"), place("Alex_s1 chest", CHEST_AT, "the_nether"), place("base")];
  assert.equal(stashPlaceName("Alex_s1", 0), "Alex_s1 chest");
  assert.equal(stashPlaceName("Alex_s1", 1), "Alex_s1 chest 2");
  assert.deepEqual(ownChests(places, "alex_s1", { position: { x: 10.5, y: 64, z: -3.5 }, dimension: "overworld" }), [CHEST_AT, { x: 12, y: 64, z: -4 }]);
  assert.deepEqual(ownChests(places, "Alex_s1", { position: { x: 10 + CHEST_REACH + 5, y: 64, z: -4 }, dimension: "overworld" }), [], "beyond reach (a join beside the parent far off): not gone for");
  assert.deepEqual(ownChests(places, "Alex_s3", { position: CHEST_AT, dimension: "overworld" }), []);
  const back: TakeBackResult = { took: { iron_pickaxe: 1, bread: 5, iron_helmet: 1 }, chests: [CHEST_AT], wore: ["iron_helmet"] };
  assert.equal(takeBackText(back), "You took your things back from your chest at (11, 64, -4): bread 5, iron_pickaxe 1, iron_helmet 1; you wear iron_helmet. The rest stays in it.");
  assert.equal(takeBackText({ took: {}, chests: [CHEST_AT], wore: [] }), null);
});

test("ct35: a sub-agent that leaves takes its helper blocks down first, by code; not one that died or lost its connection", async () => {
  const order: string[] = [];
  onJoin = (name, body) => {
    body.tidyHelpers = async (options) => {
      order.push(`tidy ${name} ${options.timeoutMs}`);
      return "dug back 3 of the blocks it placed to stand on and walk over";
    };
    body.stashAll = async () => {
      order.push(`stash ${name}`);
      return stashed({ bread: 5 });
    };
  };
  const planner = fakePlanner(SPLITS);
  const llm = router({
    [MAIN]: [PLAN, callTool("wait_agents", { agents: null, timeout_seconds: 30 }), finish("Done."), finish("Done.")],
    [FOOD]: [finish("8 cooked beef in the chest.")]
  });
  const setup = makeHive(llm, {}, {}, null, undefined, planner);
  const alex = root(setup, llm, MAIN);
  const status = await alex.agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  assert.deepEqual(order, ["tidy Alex_s1 45000", "stash Alex_s1"], "before its things go into the chest, and once");
  assert.ok(setup.traces.some((t) => t.who === "Alex_s1" && t.type === "spawn_tidied" && /dug back 3/.test(String(t.data.did))));
  assert.deepEqual(setup.left, ["Alex_s1"]);
});

test("12d: a sub-agent whose task ends puts the rest into a chest beside itself by code (never to its parent); the report, sent after, says where; the chest is in the world's places", async () => {
  const dir = tmp();
  const calls: Array<{ name: string; timeoutMs: number }> = [];
  onJoin = (name, body) => {
    body.stashAll = async (options) => {
      calls.push({ name, timeoutMs: options.timeoutMs });
      await sleep(30);
      return stashed({ iron_pickaxe: 1, bread: 5 });
    };
  };
  cleanups.push(() => void (onJoin = null));
  const llm = router({
    [MAIN]: [
      PLAN,
      callTool("wait_agents", { agents: null, timeout_seconds: 30 }),
      (r) => {
        const seen = [...userTexts(r).slice(1), lastToolResult(r)].join("\n");
        assert.match(seen, /- Alex_s1 ended its task "Put 8 cooked beef[^"]*": it finished, and says it succeeded[^\n]*carrying cooked_beef 8\. It put what it still carried into a chest beside it at \(11, 64, -4\) in overworld \(bread 5, iron_pickaxe 1\), to take back when it joins again\./);
        return finish("All in.");
      }
    ],
    [FOOD]: [
      (r) => {
        assert.match(userTexts(r)[0], /When your task ends you leave the game, and the rest you carry goes by itself into a chest beside you \(yours when you join again\), not to Alex\./);
        return callTool("run_program", { code: "cook", timeout_seconds: null });
      },
      finish("8 cooked beef in the chest.")
    ]
  });
  const setup = makeHive(llm, {}, { Alex_s1: async (code, world) => (code === "cook" && (world.inventory.cooked_beef = 8), {}) }, dir);
  const alex = root(setup, llm, MAIN, testBody("Alex"), dir);
  const status = await alex.agent.run();
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], status.ended.map((e) => e.summary).join(" | "));
  await until(() => setup.left.includes("Alex_s1"), 8000, "the sub-agent to leave");
  assert.deepEqual(calls, [{ name: "Alex_s1", timeoutMs: STASH_MS }]);
  assert.deepEqual(setup.bodies.get("Alex_s1")?.programs.map((p) => p.code), ["cook"], "no program of the model's for it: no give to the parent");
  const saved = MemoryStore.open(dir, "w", undefined, "Alex").places.find((p) => p.name === "Alex_s1 chest");
  assert.deepEqual(saved && { kind: saved.kind, position: saved.position, dimension: saved.dimension, by: saved.by }, { kind: "chest", position: CHEST_AT, dimension: "overworld", by: "Alex_s1" });
  assert.match(saved?.note ?? "", /^Alex_s1's things, put there when it left \(bread 5, iron_pickaxe 1\)/);
});

test("12d: closed by its parent, the sub-agent puts what it carries into a chest before it leaves, and the close's answer says where", async () => {
  onJoin = (_name, body) => {
    body.stashAll = async () => stashed({ wheat_seeds: 3 });
  };
  cleanups.push(() => void (onJoin = null));
  const llm = router({
    [MAIN]: [
      PLAN,
      async () => {
        await sleep(100);
        return callTool("close_agent", { agent: "Alex_s1", reason: "I do it myself" });
      },
      (r) => {
        assert.match(lastToolResult(r), /It has left the game\. It put what it still carried into a chest beside it at \(11, 64, -4\) in overworld \(wheat_seeds 3\), to take back when it joins again\.$/);
        return finish("Did it myself.");
      }
    ],
    [FOOD]: [callTool("run_program", { code: "long", timeout_seconds: null })]
  });
  const setup = makeHive(llm, {}, { Alex_s1: long });
  const alex = root(setup, llm, MAIN);
  const status = await alex.agent.run();
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
});

test("12d: the process stopping caps the stash at 20 s; a lost connection puts nothing away", async () => {
  const calls: Array<{ name: string; timeoutMs: number }> = [];
  onJoin = (name, body) => {
    body.stashAll = async (options) => {
      calls.push({ name, timeoutMs: options.timeoutMs });
      return stashed({ dirt: 1 });
    };
  };
  cleanups.push(() => void (onJoin = null));
  const llm = router({
    [MAIN]: [PLAN, callTool("run_program", { code: "long", timeout_seconds: null })],
    [FOOD]: [callTool("run_program", { code: "long", timeout_seconds: null })]
  });
  const setup = makeHive(llm, {}, { Alex_s1: long });
  const alex = root(setup, llm, MAIN, testBody("Alex", long));
  const running = alex.agent.run();
  await until(() => (setup.bodies.get("Alex_s1")?.programs.length ?? 0) > 0, 8000, "the sub-agent at work");
  await setup.hive.stop("ctrl-c");
  assert.deepEqual(calls, [{ name: "Alex_s1", timeoutMs: STOP_STASH_MS }]);
  alex.agent.stop("the test ended");
  await running;

  // A second hive: the sub-agent's connection is lost; it hands nothing over.
  calls.length = 0;
  const llm2 = router({
    [MAIN]: [PLAN, callTool("run_program", { code: "long", timeout_seconds: null })],
    [FOOD]: [callTool("run_program", { code: "long", timeout_seconds: null })]
  });
  const setup2 = makeHive(llm2, {}, { Alex_s1: long });
  const alex2 = root(setup2, llm2, MAIN, testBody("Alex", long));
  const running2 = alex2.agent.run();
  await until(() => (setup2.bodies.get("Alex_s1")?.programs.length ?? 0) > 0, 8000, "the sub-agent at work");
  setup2.gone.get("Alex_s1")?.("kicked");
  await until(() => setup2.left.includes("Alex_s1") || setup2.hive.subAgents()[0]?.state === "ended", 8000, "it to be out");
  assert.deepEqual(calls, [], "no stash after a lost connection");
  alex2.agent.stop("the test ended");
  await running2;
});

test("12d: a new sub-agent takes a free name that left its things in a chest, joins beside it, takes its kit back first and is told so", async () => {
  const dir = tmp();
  MemoryStore.open(dir, "w", undefined, "Alex_s2").savePlace({ name: "Alex_s2 chest", kind: "chest", position: CHEST_AT, dimension: "overworld", auto: true });
  const asked: Array<{ name: string; chests: unknown }> = [];
  onJoin = (name, body) => {
    body.takeBack = async (chests) => {
      asked.push({ name, chests });
      return { took: { iron_pickaxe: 1, bread: 5, iron_helmet: 1 }, chests, wore: ["iron_helmet"] };
    };
  };
  cleanups.push(() => void (onJoin = null));
  const llm = router({
    [MAIN]: [PLAN, callTool("wait_agents", { agents: null, timeout_seconds: 30 }), finish("All in.")],
    [FOOD]: [
      (r) => {
        assert.match(userTexts(r)[0], /You joined the game as a new player does, at the world spawn with nothing\. You took your things back from your chest at \(11, 64, -4\): bread 5, iron_pickaxe 1, iron_helmet 1; you wear iron_helmet\. The rest stays in it\./);
        return finish("8 cooked beef in the chest.");
      }
    ]
  });
  const setup = makeHive(llm, {}, {}, dir);
  const alex = root(setup, llm, MAIN, testBody("Alex"), dir);
  const status = await alex.agent.run();
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], status.ended.map((e) => e.summary).join(" | "));
  assert.deepEqual(setup.joined, ["Alex_s2"], "Alex_s1 is free too, but Alex_s2 has its chest");
  assert.deepEqual(asked, [{ name: "Alex_s2", chests: [CHEST_AT] }]);
});

// ---- 12d's gate, the owner's word: eval runs stay as they were (no name by a chest, no stash, no take-back,
// no chest place, the words as before); `npm run agent` keeps the hand-over ----

for (const handOver of [false, true]) {
  test(`12d gate ${handOver ? "on (npm run agent): as the round built it" : "off (an eval run): as before 12d"}: the name, the take-back, the stash, the chest place, the sub-agent's words, the report, the planner's prompt and close_agent`, async () => {
    const dir = tmp();
    MemoryStore.open(dir, "w", undefined, "Alex_s2").savePlace({ name: "Alex_s2 chest", kind: "chest", position: CHEST_AT, dimension: "overworld", auto: true });
    const gear: string[] = [];
    onJoin = (name, body) => {
      body.stashAll = async () => {
        gear.push(`stash ${name}`);
        return stashed({ bread: 5 });
      };
      body.takeBack = async (chests) => {
        gear.push(`take back ${name}`);
        return { took: { bread: 5 }, chests, wore: [] };
      };
    };
    cleanups.push(() => void (onJoin = null));
    const closeAgent = (r: LlmRequest): string | undefined => r.tools.find((t) => t.name === "close_agent")?.description;
    const llm = router({
      [MAIN]: [
        (r) => {
          assert.equal(closeAgent(r), (handOver ? CLOSE_AGENT : CLOSE_AGENT_NO_HAND_OVER).description);
          return PLAN;
        },
        callTool("wait_agents", { agents: null, timeout_seconds: 30 }),
        (r) => {
          const seen = [...userTexts(r).slice(1), lastToolResult(r)].join("\n");
          assert.match(
            seen,
            handOver
              ? /- Alex_s2 ended its task "Put 8 cooked beef[^"]*": it finished, and says it succeeded[^\n]*carrying cooked_beef 8\. It put what it still carried into a chest beside it at \(11, 64, -4\) in overworld \(bread 5\), to take back when it joins again\./
              : /- Alex_s1 ended its task "Put 8 cooked beef[^"]*": it finished, and says it succeeded[^\n]*carrying cooked_beef 8\. It leaves the game now, with what it carries\.(\n|$)/
          );
          if (!handOver) assert.doesNotMatch(seen, /chest beside/);
          return finish("All in.");
        }
      ],
      [FOOD]: [
        (r) => {
          const first = userTexts(r)[0];
          assert.equal(closeAgent(r), (handOver ? CLOSE_AGENT : CLOSE_AGENT_NO_HAND_OVER).description);
          if (handOver) {
            assert.match(first, /at the world spawn with nothing\. You took your things back from your chest at \(11, 64, -4\): bread 5\. The rest stays in it\./);
            assert.match(first, /When your task ends you leave the game, and the rest you carry goes by itself into a chest beside you \(yours when you join again\), not to Alex\. Deliver a large amount/);
          } else {
            assert.match(first, /You joined the game as a new player does, at the world spawn with nothing\. Alex is at/);
            assert.match(first, /When your task ends you leave the game, and what you carry leaves with you\. Deliver a large amount/);
            assert.doesNotMatch(first, /chest beside you|You took your things back/);
          }
          return callTool("run_program", { code: "cook", timeout_seconds: null });
        },
        finish("8 cooked beef in the chest.")
      ]
    });
    const cook: ProgramBehaviour = async (code, world) => (code === "cook" && (world.inventory.cooked_beef = 8), {});
    const planner = fakePlanner(SPLITS);
    const setup = makeHive(llm, {}, { Alex_s1: cook, Alex_s2: cook }, dir, undefined, planner, undefined, undefined, handOver);
    assert.equal(setup.hive.handOver, handOver);
    const alex = root(setup, llm, MAIN, testBody("Alex"), dir);
    const status = await alex.agent.run();
    assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], status.ended.map((e) => e.summary).join(" | "));
    const name = handOver ? "Alex_s2" : "Alex_s1";
    await until(() => setup.left.includes(name), 8000, "the sub-agent to leave");
    assert.deepEqual(setup.joined, [name], handOver ? "the free name with a chest" : "the lowest free name, as before: Alex_s2's chest does not count");
    assert.deepEqual(gear, handOver ? ["take back Alex_s2", "stash Alex_s2"] : [], handOver ? "its kit back when it joined, the rest into a chest when it left" : "nothing taken back, nothing put into a chest");
    const chests = MemoryStore.open(dir, "w", undefined, "Alex").places.filter((p) => / chest/.test(p.name));
    assert.deepEqual(chests.map((p) => p.name), ["Alex_s2 chest"], "no chest place of Alex_s1");
    if (handOver) assert.match(chests[0].note ?? "", /^Alex_s2's things, put there when it left \(bread 5\)/);
    else assert.equal(chests[0].note, undefined, "the recorded chest as it was");
    assert.equal(planner.requests[0].system, handOver ? PLANNER_PROMPT : PLANNER_PROMPT_NO_HAND_OVER);
    assert.equal(setup.traces.some((t) => /^spawn_(stash|stashed|took_back)$/.test(t.type)), handOver);
  });

  test(`12d gate ${handOver ? "on: the parent's finish hold and close_agent's answer name the chest" : "off: the parent's finish hold and close_agent's answer as before 12d, and a closed sub-agent puts nothing into a chest"}`, async () => {
    const gear: string[] = [];
    onJoin = (name, body) => {
      body.stashAll = async () => {
        gear.push(`stash ${name}`);
        return stashed({ wheat_seeds: 3 });
      };
    };
    cleanups.push(() => void (onJoin = null));
    const llm = router({
      [MAIN]: [
        PLAN,
        finish("Pickaxes in; the food comes."),
        async (r) => {
          assert.match(
            lastToolResult(r),
            handOver
              ? /If you finish now they are closed, and what they carry goes into a chest beside each, not to you\. Call finish again to end anyway\./
              : /If you finish now they are closed, and what they carry leaves the game with them\. Call finish again to end anyway\./
          );
          await sleep(100);
          return callTool("close_agent", { agent: "Alex_s1", reason: "I do it myself" });
        },
        (r) => {
          assert.match(
            lastToolResult(r),
            handOver
              ? /^Closed Alex_s1: its task "Put 8 cooked beef into the chest at \(5, 64, 5\)\." was cancelled\. It was at [^\n]*\. It has left the game\. It put what it still carried into a chest beside it at \(11, 64, -4\) in overworld \(wheat_seeds 3\), to take back when it joins again\.$/
              : /^Closed Alex_s1: its task "Put 8 cooked beef into the chest at \(5, 64, 5\)\." was cancelled\. It was at \(10, 64, -4\) in overworld, where you are, health 20, carrying nothing\. It has left the game\.$/
          );
          return finish("Did it myself.");
        }
      ],
      [FOOD]: [callTool("run_program", { code: "long", timeout_seconds: null })]
    });
    const setup = makeHive(llm, {}, { Alex_s1: long }, null, undefined, fakePlanner(SPLITS), undefined, undefined, handOver);
    const alex = root(setup, llm, MAIN);
    const status = await alex.agent.run();
    assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
    assert.ok(setup.left.includes("Alex_s1"));
    assert.deepEqual(gear, handOver ? ["stash Alex_s1"] : []);
  });

  test(`12d gate ${handOver ? "on" : "off"}: a parent told of its sub-agent from an earlier process hears it comes back ${handOver ? "beside its chest" : "with what it carried, as before 12d"}`, async () => {
    const dir = tmp();
    const records = SpawnRecords.inMemory();
    const { task } = TaskQueue.open(dir, "w", "Alex").add({ goal: MAIN, by: "Ada" });
    records.add({ name: "Alex_s1", parent: "Alex", parentTask: task.id, goal: FOOD, depth: 1, taskId: "t-before", startedAt: "2026-11-27T09:00:00.000Z" });
    const llm = router({
      [MAIN]: [
        (r) => {
          assert.match(
            userTexts(r)[0],
            handOver
              ? /\(plan_split\) brings the same one back where it left, beside the chest it put its things in, to go on from its plan\./
              : /\(plan_split\) brings the same one back where it left, with what it carried, to go on from its plan\./
          );
          return finish("Did it alone.");
        }
      ]
    });
    const setup = makeHive(llm, {}, {}, dir, records, fakePlanner(SPLITS), undefined, undefined, handOver);
    const alex = root(setup, llm, MAIN, testBody("Alex"), dir);
    const status = await alex.agent.run();
    assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  });
}

test("12d gate: the planner's prompt and the spawn tools without the hand-over differ from those with it only in what becomes of what a sub-agent carries", () => {
  assert.equal(plannerPrompt(true), PLANNER_PROMPT);
  assert.equal(plannerPrompt(false), PLANNER_PROMPT_NO_HAND_OVER);
  assert.match(PLANNER_PROMPT_NO_HAND_OVER, /leaves the game when its part ends; what it carries leaves with it, so its part must deliver/);
  assert.equal(
    PLANNER_PROMPT_NO_HAND_OVER.split("; what it carries leaves with it, so its part must deliver").join("; the rest it carries then goes into a chest beside it (its own, for its next join), so its part must deliver"),
    PLANNER_PROMPT
  );
  assert.equal(spawnTools(true), SPAWN_TOOLS);
  assert.deepEqual(spawnTools(false).map((t) => t.name), SPAWN_TOOLS.map((t) => t.name));
  assert.deepEqual(
    spawnTools(false).map((t) => (t.name === "close_agent" ? { ...t, description: CLOSE_AGENT.description } : t)),
    SPAWN_TOOLS,
    "only close_agent's description differs"
  );
  assert.match(CLOSE_AGENT_NO_HAND_OVER.description, /it leaves the game, with what it carries \(have it deliver first\)/);
});

test("12d gate: the eval's hive (evalHive) is built with the hand-over off, through the dashboard's watch too; npm run agent's (cliHive) with it on; a hive told nothing has it off", () => {
  const saved = { multi: process.env.BRAIN_MULTIAGENT, join: process.env.BRAIN_JOIN };
  process.env.BRAIN_MULTIAGENT = "on";
  delete process.env.BRAIN_JOIN;
  try {
    const ctx = { bot: null as never, goal: "", trace: () => undefined, join: async () => null as never } as unknown as AgentRunContext;
    assert.equal(evalHive(ctx, tmp(), "eval", 0)?.handOver, false);
    const watched: HiveOptions[] = [];
    const control = { watchHive: (options: HiveOptions) => (watched.push(options), { ...options }), attachHive: () => undefined };
    const viaControl = evalHive({ ...ctx, control } as unknown as AgentRunContext, tmp(), "eval", 0);
    assert.equal(watched.length, 1);
    assert.equal(watched[0].handOver, false, "the eval says it itself: off");
    assert.equal(viaControl?.handOver, false);
  } finally {
    if (saved.multi === undefined) delete process.env.BRAIN_MULTIAGENT;
    else process.env.BRAIN_MULTIAGENT = saved.multi;
    if (saved.join !== undefined) process.env.BRAIN_JOIN = saved.join;
  }
  const cli = cliHive({ settings: { ...SPAWN_DEFAULTS, on: true }, config: {} as never, memoryDir: tmp(), world: "w", out: tmp(), stamp: "t", say: () => undefined });
  assert.equal(cli.handOver, true, "npm run agent keeps the hand-over");
  const plain = new Hive({ settings: { ...SPAWN_DEFAULTS, on: true }, join: async () => null as never, stores: () => null as never, traceFor: () => () => undefined });
  assert.equal(plain.handOver, false, "off unless a hive is told so");
});

test("w12: a process whose thread is full takes no further agent: the planning step is given none, and the plan is one agent", async () => {
  // The village run of 2026-11-30: ten sub-agents in one process filled its one thread, and all of them stuttered.
  const llm = router({
    [MAIN]: [
      PLAN,
      (r) => {
        assert.match(lastToolResult(r), /^The planning step \(fake:planner\): one agent\. Do the task yourself; no sub-agent is started\. Its reason: two long parts in two places \[code: the pool has no sub-agent to give/);
        return finish("Did it myself.");
      }
    ]
  });
  busyNow = () => 0.92;
  try {
    const setup = makeHive(llm, { maxAgents: 8 });
    const alex = root(setup, llm, MAIN);
    const status = await alex.agent.run();
    assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], status.ended.map((e) => e.summary).join(" | "));
    assert.deepEqual(setup.joined, [], "nobody joined");
    const pool = alex.traces.find((t) => t.type === "spawn_plan")?.data.message as string;
    assert.match(pool, /this task may start up to 0 sub-agents now/);
  } finally {
    busyNow = null;
  }
});

test("w12: a process with room starts its sub-agents as ever (79 % busy, and not measured yet)", async () => {
  for (const busy of [0.79, null]) {
    const llm = router({
      [MAIN]: [PLAN, () => callTool("wait_agents", { agents: null, timeout_seconds: 30 }), finish("Both parts are done.")],
      [FOOD]: [finish("food done")]
    });
    busyNow = () => busy;
    try {
      const setup = makeHive(llm);
      const alex = root(setup, llm, MAIN);
      await alex.agent.run();
      assert.deepEqual(setup.joined, ["Alex_s1"], `busy ${busy}`);
    } finally {
      busyNow = null;
    }
  }
});
