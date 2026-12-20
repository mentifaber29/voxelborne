// mp1: a team over several processes, without a process and without a server: the channel, the
// rule that places a sub-agent, and a hive whose sub-agents run on a worker's side (workerSide.ts)
// joined to it in memory. The stores are files in a temporary directory, opened by each side on its
// own, as two processes open them. A scripted model, a scripted planner and fake bodies, as
// spawn.test.ts has them for the hive of one process.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";
import "../../core/testing/keepLoop";
import { keepClear, keepClearFrom, keptClearAt, keptSites, relayKeepClear } from "../../body/keepClear";
import type { StashResult } from "../../body/stash";
import { processLoadKnobs } from "../../core/processLoad";
import { FakeLlmClient, callTool, lastToolResult, type FakeTurn } from "../llm/fakeClient";
import type { LlmClient, LlmRequest, LlmResponse, UserItem } from "../llm/types";
import { MemoryStore } from "../memory/store";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { fakeBody, type FakeBody, type ProgramBehaviour } from "../testing/fakeBody";
import { combineHandlers, type ToolHandler } from "../toolHandler";
import { Channel, ChannelClosed, memoryPorts, type Port } from "./channel";
import { Hive, plainData, type JoinedBody } from "./hive";
import { DEFAULT_PER_PROCESS, loadProcessSettings, place, type ProcessSettings } from "./processes";
import { SPAWN_DEFAULTS, type SpawnSettings } from "./settings";
import { DEEPEST_TOOLS, SPAWN_TOOLS } from "./tools";
import { WorkerPool } from "./workers";
import { WorkerSide } from "./workerSide";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean, ms = 8000, what = "the condition"): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await sleep(10);
  }
}

type TestBody = FakeBody & { giveTo: string[] };

function testBody(name: string, behaviour?: ProgramBehaviour): TestBody {
  const body = fakeBody(behaviour) as TestBody;
  body.giveTo = [];
  body.username = () => name;
  body.speak = async () => undefined;
  body.allowGiveTo = (names) => {
    body.giveTo = [...(names ?? [])];
  };
  return body;
}

const goalOf = (r: LlmRequest): string => /^Goal: (.*)$/m.exec((r.items[0] as UserItem).text)?.[1] ?? "";
const userTexts = (r: LlmRequest): string[] => r.items.filter((i): i is UserItem => i.type === "user").map((i) => i.text);
const toolNames = (r: LlmRequest): string[] => r.tools.map((t) => t.name);

/** One model for every agent of a test, each context answered by the script of its goal. */
function scripted(scripts: Record<string, FakeTurn[]>): LlmClient & { requests: LlmRequest[]; of(goal: string): LlmRequest[] } {
  const clients = Object.fromEntries(Object.entries(scripts).map(([goal, turns]) => [goal, new FakeLlmClient(turns)]));
  const requests: LlmRequest[] = [];
  return {
    name: "fake:team",
    requests,
    of: (goal) => requests.filter((r) => goalOf(r) === goal),
    complete: (request) => {
      requests.push(request);
      if (process.env.TEAM_DEBUG) console.log(`--- ${goalOf(request).slice(0, 30)} #${requests.filter((r) => goalOf(r) === goalOf(request)).length}: ${lastToolResult(request).slice(0, 600)}`);
      const client = clients[goalOf(request)];
      if (!client) throw new Error(`no script for "${goalOf(request)}"`);
      return client.complete(request);
    }
  };
}

/**
 * The planning step, scripted: a task is split into the parent's part and one sub-agent per goal given
 * (for every task, or by the task's goal); a re-plan answers one agent.
 */
function fakePlanner(given: string[] | Record<string, string[]>): LlmClient & { requests: LlmRequest[] } {
  let n = 0;
  const requests: LlmRequest[] = [];
  const part = (goal: string, who: "sub_agent" | "parent") => ({ goal, who, expected_minutes: who === "parent" ? 12 : 20, needs_from_others: null, hands_over: null, steps: null });
  return {
    name: "fake:planner",
    requests,
    complete: async (request): Promise<LlmResponse> => {
      requests.push(request);
      const asked = (request.items[0] as UserItem).text;
      const again = /^Re-plan:/m.test(asked);
      const parts = Array.isArray(given) ? given : (given[/^Task: (.*)$/m.exec(asked)?.[1] ?? ""] ?? []);
      const args = again
        ? { decision: "one_agent", reason: "the parent takes it", expected_minutes_alone: 9, parts_count: 1, independent: false, parts: [], expected_minutes_split: null, fewer_agents_because: null }
        : { decision: "split", reason: "long parts in several places", expected_minutes_alone: 45 * parts.length, parts_count: parts.length + 1, independent: true, parts: [part("Make the 2 iron pickaxes and put them into the chest.", "parent"), ...parts.map((g) => part(g, "sub_agent"))], expected_minutes_split: 25, fewer_agents_because: null };
      return { items: [{ type: "tool_call", callId: `plan_${++n}`, name: "submit_plan", arguments: JSON.stringify(args) }], usage: { inputTokens: 2000, cachedInputTokens: 500, outputTokens: 300 } };
    }
  };
}

const MAIN = "Put 2 iron pickaxes and 8 cooked beef into the chest at (5, 64, 5).";
const FOOD = "Put 8 cooked beef into the chest at (5, 64, 5).";
const PLAN = callTool("plan_split", { reason: "the pickaxes and the food are two long parts in two places", expected_minutes: 45 });
const finish = (summary: string) => callTool("finish", { success: true, summary, criterion_observed: null });

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c();
});

interface Team {
  planner: LlmClient & { requests: LlmRequest[] };
  hive: Hive;
  pool: WorkerPool;
  dir: string;
  /** Where each sub-agent's bot joined: 0 the main process, else its worker's number. */
  joinedIn: Map<string, number>;
  left: string[];
  bodies: Map<string, TestBody>;
  /** A worker's own end of its pipe: closing it is that process dying. */
  workerEnds: Map<number, Port>;
  sides: Map<number, WorkerSide>;
  gone: Map<string, (reason: string) => void>;
  traces: Array<{ who: string; type: string; data: Record<string, unknown> }>;
  says: string[];
  busy: Map<number, number | null>;
}

interface TeamOptions {
  processes?: Partial<ProcessSettings>;
  settings?: Partial<SpawnSettings>;
  behaviours?: Record<string, ProgramBehaviour>;
  parts?: string[] | Record<string, string[]>;
  handOver?: boolean;
  onJoin?(name: string, body: TestBody): void;
}

/** A hive with a pool whose workers are WorkerSides of this process behind a pipe in memory. */
function makeTeam(llm: LlmClient, o: TeamOptions = {}): Team {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-team-test-"));
  const planner = fakePlanner(o.parts ?? [FOOD]);
  const t: Omit<Team, "hive" | "pool"> = { planner, dir, joinedIn: new Map(), left: [], bodies: new Map(), workerEnds: new Map(), sides: new Map(), gone: new Map(), traces: [], says: [], busy: new Map() };
  const handOver = o.handOver ?? false;
  const join = (process: number) => async (name: string): Promise<JoinedBody> => {
    t.joinedIn.set(name, process);
    const body = testBody(name, o.behaviours?.[name]);
    o.onJoin?.(name, body);
    t.bodies.set(name, body);
    return { body, leave: async () => void t.left.push(name), onGone: (listener) => void t.gone.set(name, listener) };
  };
  const stores = (name: string) => ({ memory: MemoryStore.open(dir, "w", undefined, name), tasks: TaskStore.open(dir, "w", name), queue: TaskQueue.open(dir, "w", name) });
  const pool = new WorkerPool({
    settings: { perProcess: 1, maxProcesses: 2, ...o.processes },
    load: () => ({ busy: t.busy.get(0) ?? null, lateness: null }),
    say: (line) => void t.says.push(line),
    trace: (type, data) => void t.traces.push({ who: "processes", type, data }),
    loadMs: 20,
    start: (id) => {
      const [mainEnd, workerEnd] = memoryPorts();
      t.workerEnds.set(id, workerEnd);
      const side = new WorkerSide(new Channel(workerEnd), { handOver, join: join(id), stores, llm: () => llm, tickMs: 10, loadMs: 15, load: () => ({ busy: t.busy.get(id) ?? null, lateness: { p50Ms: 1, p99Ms: 9, maxMs: 30 } }) });
      t.sides.set(id, side);
      cleanups.push(() => side.stopAll("the test ended", 500));
      return mainEnd;
    }
  });
  const hive = new Hive({
    settings: { ...SPAWN_DEFAULTS, on: true, ...o.settings },
    handOver,
    join: (name, near) => pool.join(name, near, () => join(0)(name)),
    room: () => pool.room(),
    stores,
    remoteStores: (name) => ({ memory: MemoryStore.open(dir, "w", undefined, name), queue: TaskQueue.open(dir, "w", name) }),
    afterStop: () => pool.stop(500),
    traceFor: (name) => (type, data) => void t.traces.push({ who: name, type, data }),
    planner,
    closeWaitMs: 4000,
    pollMs: 15
  });
  pool.attach(hive);
  cleanups.push(() => hive.stop("the test ended"));
  return { hive, pool, ...t };
}

/** The root agent Alex with one task from Ada, ending when its queue is empty. */
function root(team: Team, llm: LlmClient, goal: string) {
  const body = testBody("Alex");
  const stores = { memory: MemoryStore.open(team.dir, "w", undefined, "Alex"), tasks: TaskStore.open(team.dir, "w", "Alex"), queue: TaskQueue.open(team.dir, "w", "Alex") };
  stores.queue.add({ goal, by: "Ada" });
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const agent = team.hive.root({ llm, body, ...stores, owners: ["Ada"], pollMs: 15, checkIntervalMs: 10, untilEmpty: true, trace: (type, data) => void traces.push({ type, data }) });
  cleanups.push(() => agent.stop("the test ended"));
  return { agent, body, traces, ...stores };
}

test("the channel: a request gets its answer or its error, a note is heard, and a closed pipe fails what waits", async () => {
  const [a, b] = memoryPorts();
  const here = new Channel(a);
  const there = new Channel(b);
  there.handle<{ n: number }, number>("double", (d) => d.n * 2);
  there.handle<null, never>("fail", () => {
    throw new Error("no such thing");
  });
  let release: (() => void) | null = null;
  there.handle<null, string>("slow", () => new Promise<string>((resolve) => (release = () => resolve("late"))));
  const notes: string[] = [];
  there.on<{ text: string }>("say", (d) => void notes.push(d.text));
  assert.equal(await here.request<number>("double", { n: 21 }), 42);
  await assert.rejects(here.request("fail", null), /no such thing/);
  await assert.rejects(here.request("unknown", null), /no handler for "unknown"/);
  here.note("say", { text: "one" });
  here.note("say", { text: "two" });
  const slow = here.request<string>("slow", null);
  await until(() => release !== null && notes.length === 2);
  assert.deepEqual(notes, ["one", "two"], "in the order sent");
  (release as unknown as () => void)();
  assert.equal(await slow, "late", "a handler takes as long as it needs");
  const never = here.request("slow", null);
  const closed: string[] = [];
  here.onClose((why) => void closed.push(why));
  b.close();
  await assert.rejects(never, ChannelClosed);
  assert.equal(closed.length, 1);
  await assert.rejects(here.request("double", { n: 1 }), ChannelClosed, "nothing is asked of a pipe that is gone");
  here.note("say", { text: "three" });
  assert.equal(notes.length, 2);
});

test("the rule: this process fills first, then a worker each; at their count the one with the fewest; a process measured full takes none; refused only when all are full", () => {
  const s: ProcessSettings = { perProcess: 4, maxProcesses: 3 };
  const slot = (id: number, agents: number, busy: number | null = 0.3) => ({ id, agents, busy });
  assert.deepEqual(place([slot(0, 1)], s), { kind: "process", id: 0 }, "the main process has room");
  assert.deepEqual(place([slot(0, 3)], s), { kind: "process", id: 0 });
  assert.deepEqual(place([slot(0, 4)], s), { kind: "new" }, "four are in it: a worker starts");
  assert.deepEqual(place([slot(0, 4), slot(1, 3)], s), { kind: "process", id: 1 });
  assert.deepEqual(place([slot(0, 4), slot(1, 4)], s), { kind: "new" });
  assert.deepEqual(place([slot(0, 4), slot(1, 4), slot(2, 2)], s), { kind: "process", id: 2 });
  assert.deepEqual(place([slot(0, 5), slot(1, 4), slot(2, 4)], s), { kind: "process", id: 1 }, "all at their count: where the fewest are, the lower number first");
  assert.deepEqual(place([slot(0, 2, 0.85)], s), { kind: "new" }, "a full thread takes no further agent, whatever its count (w12, per process)");
  assert.deepEqual(place([slot(0, 2, 0.85), slot(1, 4), slot(2, 4, 0.9)], s), { kind: "process", id: 1 });
  assert.deepEqual(place([slot(2, 1), slot(0, 4), slot(1, 4)], s), { kind: "process", id: 2 }, "whatever order they are given in");
  const none = place([slot(0, 2, 0.85), slot(1, 4, 0.81), slot(2, 4, 0.9)], s);
  assert.deepEqual(none, { kind: "none", why: "each of its 3 processes is full (2 agents, 85 % busy; 4 agents, 81 % busy; 4 agents, 90 % busy)" });
  assert.deepEqual(place([slot(0, 9, 0.95)], { perProcess: 4, maxProcesses: 1 }), { kind: "none", why: "its one process is full (9 agents, 95 % busy)" });
  assert.deepEqual(place([slot(0, 9, null)], { perProcess: 4, maxProcesses: 1 }), { kind: "process", id: 0 }, "not measured yet: not full");
  processLoadKnobs.on = false;
  try {
    assert.deepEqual(place([slot(0, 4, 0.99), slot(1, 4, 0.99), slot(2, 4, 0.99)], s), { kind: "process", id: 0 }, "the load limit off: only the counts place");
  } finally {
    processLoadKnobs.on = true;
  }
});

test("the settings: four agents a process, as many processes as the team needs and the cores less one allow; a default team is one process", () => {
  assert.equal(DEFAULT_PER_PROCESS, 4);
  assert.deepEqual(loadProcessSettings({}, 4, 10), { perProcess: 4, maxProcesses: 1 }, "BRAIN_MAX_AGENTS's default: never a worker");
  assert.deepEqual(loadProcessSettings({}, 11, 10), { perProcess: 4, maxProcesses: 3 }, "the owner's village team: 4, 4 and 3");
  assert.deepEqual(loadProcessSettings({}, 16, 10), { perProcess: 4, maxProcesses: 4 });
  assert.deepEqual(loadProcessSettings({}, 16, 2), { perProcess: 4, maxProcesses: 1 }, "two cores: one for the agents");
  assert.deepEqual(loadProcessSettings({}, 16, 1), { perProcess: 4, maxProcesses: 1 });
  assert.deepEqual(loadProcessSettings({ BRAIN_AGENTS_PER_PROCESS: "6" }, 16, 10), { perProcess: 6, maxProcesses: 3 });
  assert.deepEqual(loadProcessSettings({ BRAIN_AGENTS_PER_PROCESS: " 2 ", BRAIN_MAX_PROCESSES: "5" }, 16, 4), { perProcess: 2, maxProcesses: 5 }, "the owner's word goes before the cores");
  assert.deepEqual(loadProcessSettings({ BRAIN_MAX_PROCESSES: "1" }, 16, 10), { perProcess: 4, maxProcesses: 1 }, "one process, as before mp1");
  assert.throws(() => loadProcessSettings({ BRAIN_AGENTS_PER_PROCESS: "0" }, 4, 10), /BRAIN_AGENTS_PER_PROCESS must be a whole number from 1 to 16, got "0"/);
  assert.throws(() => loadProcessSettings({ BRAIN_MAX_PROCESSES: "many" }, 4, 10), /BRAIN_MAX_PROCESSES must be a whole number from 1 to 16, got "many"/);
});

test("handlers of one process stay without prepare, so their loop awaits nothing; with one that has it, the pair has it", async () => {
  const plain = (): ToolHandler => ({ tools: [], execute: async () => "", pending: () => null });
  assert.equal("prepare" in (combineHandlers(plain(), plain()) as ToolHandler), false);
  const asked: string[] = [];
  const pair = combineHandlers(plain(), { ...plain(), prepare: async (what) => void asked.push(what) }) as ToolHandler;
  await pair.prepare?.("turn");
  assert.deepEqual(asked, ["turn"]);
});

test("what crosses to a worker of a root's options is its plain data: no client, no router, no function, no chat language", () => {
  const base = { llm: { name: "x", complete: async () => ({}) }, router: { route: async () => ({}) }, knownAgents: () => [], chat: { language: { words: () => null } }, owners: ["Ada"], pollMs: 15, limits: { maxTurns: 40 }, deadline: 123, idle: undefined, compactAtInputTokens: 90000 };
  assert.deepEqual(plainData(base), { owners: ["Ada"], pollMs: 15, limits: { maxTurns: 40 }, deadline: 123, compactAtInputTokens: 90000 });
});

test("the ground kept clear is told on: what this process names goes to the relay, what another named comes in without going out again", () => {
  const told: string[] = [];
  relayKeepClear((owner, sites) => void told.push(`${owner}:${sites.length}`));
  try {
    keepClear("plan-a", [{ name: "townhall", min: { x: 0, z: 0 }, max: { x: 4, z: 4 } }]);
    keepClearFrom("plan-b", [{ name: "market", min: { x: 10, z: 10 }, max: { x: 12, z: 12 } }]);
    assert.deepEqual(told, ["plan-a:1"]);
    assert.equal(keptClearAt(2, 2), "townhall");
    assert.equal(keptClearAt(11, 11), "market", "another process's plan is kept clear here too");
    assert.deepEqual(keptSites().map((k) => k.owner).sort(), ["plan-a", "plan-b"]);
    keepClear("plan-a", []);
    keepClearFrom("plan-b", []);
    assert.deepEqual(told, ["plan-a:1", "plan-a:0"]);
    assert.equal(keptClearAt(11, 11), null);
  } finally {
    relayKeepClear(null);
  }
});

test("a sub-agent in a worker process: it is told who spawned it, works there, and its end comes back to its parent as a report with where it is and what it carries", async () => {
  let parentWaits = false;
  const llm = scripted({
    [MAIN]: [
      PLAN,
      (r) => {
        assert.match(lastToolResult(r), /Sub-agents started now[^\n]*\n- Alex_s1 for "Put 8 cooked beef into the chest at \(5, 64, 5\)\." \(about 20 min\): joined at \(10, 64, -4\) in overworld, where you are, health 20, carrying nothing\./);
        return callTool("run_program", { code: "pickaxes", timeout_seconds: null });
      },
      () => {
        parentWaits = true;
        return callTool("wait_agents", { agents: null, timeout_seconds: 30 });
      },
      (r) => {
        assert.match(lastToolResult(r), /^After \d+ s:\nFrom the agents of this task \(through the process, not the game's chat\):\n- Alex_s1 ended its task "Put 8 cooked beef into the chest at \(5, 64, 5\)\.": it finished, and says it succeeded after \d+ s, 2 model calls\. Its summary: "8 cooked beef in the chest\."\. It is at \(10, 64, -4\) in overworld, where you are, health 20, carrying cooked_beef 8\. It leaves the game now, with what it carries\.\n/);
        return finish("All in the chest.");
      }
    ],
    [FOOD]: [
      (r) => {
        const first = userTexts(r)[0];
        assert.match(first, /You are a sub-agent \(depth 1\): Alex spawned you for this task, a part of its own task "Put 2 iron pickaxes and 8 cooked beef into the chest at \(5, 64, 5\)\."\. Alex's plan for you: Expected: about 20 min\. You joined the game as a new player does, at the world spawn with nothing\. Alex is at \(10, 64, -4\), where you are\./);
        assert.match(first, /spawns of this task so far: 0 of 4/, "depth 1 of 2: it may spawn too");
        assert.deepEqual(toolNames(r).slice(-5), SPAWN_TOOLS.map((t) => t.name), "the same tools as in its parent's process");
        return callTool("run_program", { code: "cook", timeout_seconds: null });
      },
      finish("8 cooked beef in the chest.")
    ]
  });
  const team = makeTeam(llm, {
    behaviours: {
      Alex_s1: async (code, world) => {
        for (let i = 0; code === "cook" && !parentWaits && i < 500; i++) await world.sleep(10);
        if (code === "cook") world.inventory.cooked_beef = 8;
        return {};
      }
    }
  });
  const alex = root(team, llm, MAIN);
  const running = alex.agent.run();
  await until(() => team.joinedIn.has("Alex_s1"), 8000, "the join");
  assert.equal(team.joinedIn.get("Alex_s1"), 1, "the main process holds its one agent: the sub-agent is in worker 1");
  await until(() => team.bodies.get("Alex_s1")?.giveTo.includes("Alex") === true, 8000, "the give list over the pipe");
  assert.deepEqual(team.bodies.get("Alex_s1")?.giveTo, ["Ada", "Alex"]);
  const status = await running;
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], status.ended.map((e) => e.summary).join(" | "));
  await until(() => team.left.includes("Alex_s1"), 8000, "the sub-agent to leave");
  assert.deepEqual(team.hive.subAgents().map((s) => [s.name, s.depth, s.parent, s.state, s.outcome]), [["Alex_s1", 1, "Alex", "ended", "finished"]]);
  assert.equal(team.hive.usage().llmCalls, 3, "its model use is told here: two calls and the planner's one");
  // Its records are written in the main process, as a sub-agent's of that process are.
  const own = team.traces.filter((t) => t.who === "Alex_s1").map((t) => t.type);
  for (const type of ["agent_start", "brain_start", "agent_task_end", "spawn_left"]) assert.ok(own.includes(type), `${type} in its trace here: ${own.join(", ")}`);
  assert.ok(team.says.some((l) => /^starting worker process 1/.test(l)) && team.says.some((l) => /^Alex_s1 joined from worker process 1/.test(l)), team.says.join(" | "));
  // Its queue and journal are the files both sides opened.
  const queue = TaskQueue.open(team.dir, "w", "Alex_s1");
  assert.equal(queue.list()[0].state, "done");
  assert.equal(queue.list()[0].addedBy, "Alex");
});

test("messages both ways across the pipe: the sub-agent asks, the parent's wait returns with it, and the answer (now: true) stops the sub-agent's program and reaches it at once", async () => {
  const llm = scripted({
    [MAIN]: [
      PLAN,
      callTool("wait_agents", { agents: null, timeout_seconds: 30 }),
      async (r) => {
        assert.match(lastToolResult(r), /- Alex_s1 \(your sub-agent, on "Put 8 cooked beef[^"]*"\) wrote: "Raw or cooked\?"/);
        // The answer comes while its program runs (it got the tool's answer over the pipe and went on).
        await until(() => team.bodies.get("Alex_s1")?.programs.length === 1, 8000, "the sub-agent's program");
        await sleep(30);
        return callTool("message_agent", { agent: "Alex_s1", text: "Cooked.", now: true });
      },
      callTool("wait_agents", { agents: null, timeout_seconds: 30 }),
      finish("Done.")
    ],
    [FOOD]: [
      callTool("message_agent", { agent: "parent", text: "Raw or cooked?", now: false }),
      (r) => {
        assert.match(lastToolResult(r), /^Sent to Alex, your parent/);
        return callTool("run_program", { code: "long", timeout_seconds: null });
      },
      (r) => {
        assert.match(lastToolResult(r), /interrupted/i, "its program was stopped by the parent's word");
        assert.match(userTexts(r).at(-1) ?? "", /From your parent \(through the process, not the game's chat\):\n- Alex \(your parent\) wrote: "Cooked\."/);
        return finish("8 cooked beef in the chest.");
      }
    ]
  });
  const team: Team = makeTeam(llm, {
    behaviours: {
      Alex_s1: async (code, world) => {
        if (code === "long") await world.sleep(10_000);
        return {};
      }
    }
  });
  const alex = root(team, llm, MAIN);
  const status = await alex.agent.run();
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], status.ended.map((e) => e.summary).join(" | "));
  assert.equal(team.joinedIn.get("Alex_s1"), 1);
  assert.ok(team.bodies.get("Alex_s1")?.interrupts.some((i) => /Alex wrote: "Cooked\."/.test(i)), "the interrupt reached its body in the worker");
});

test("close and the finish hold across the pipe: a first finish is held back while a remote sub-agent works; close_agent cancels its task in its queue and it leaves", async () => {
  const llm = scripted({
    [MAIN]: [
      PLAN,
      finish("Too early."),
      (r) => {
        assert.match(lastToolResult(r), /^Not ended yet: sub-agents of this task still work: Alex_s1 on "Put 8 cooked beef/);
        return callTool("close_agent", { agent: "Alex_s1", reason: "enough" });
      },
      (r) => {
        assert.match(lastToolResult(r), /^Closed Alex_s1: its task "Put 8 cooked beef[^"]*" was cancelled\. It was at \(10, 64, -4\) in overworld, where you are, health 20, carrying nothing\. It has left the game\./);
        return finish("Closed it.");
      }
    ],
    [FOOD]: [callTool("run_program", { code: "long", timeout_seconds: null }), finish("never")]
  });
  const team = makeTeam(llm, {
    behaviours: {
      Alex_s1: async (code, world) => {
        if (code === "long") await world.sleep(10_000);
        return {};
      }
    }
  });
  const alex = root(team, llm, MAIN);
  const status = await alex.agent.run();
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], status.ended.map((e) => e.summary).join(" | "));
  await until(() => team.left.includes("Alex_s1"), 8000, "the sub-agent to leave");
  const queue = TaskQueue.open(team.dir, "w", "Alex_s1");
  assert.equal(queue.list()[0].state, "cancelled");
  assert.deepEqual(team.hive.subAgents().map((s) => [s.name, s.state]), [["Alex_s1", "ended"]]);
});

test("a remote sub-agent's death reaches its parent; a worker process that dies is told as its sub-agents gone, their tasks left open", async () => {
  const llm = scripted({
    [MAIN]: [
      PLAN,
      callTool("wait_agents", { agents: null, timeout_seconds: 30 }),
      (r) => {
        assert.match(lastToolResult(r), /- Alex_s1 died at \(1, 64, 2\) in overworld, carrying beef 3; it respawns \(its bed, else the world spawn\) and goes on with its task\./);
        return callTool("wait_agents", { agents: null, timeout_seconds: 30 });
      },
      (r) => {
        assert.match(lastToolResult(r), /- Alex_s1 left the game \(its worker process is gone \(the other end closed\)\) before its task "Put 8 cooked beef[^"]*" ended; the task stays open in its queue/);
        return finish("Food not done.");
      }
    ],
    [FOOD]: [callTool("run_program", { code: "die", timeout_seconds: null })]
  });
  const team = makeTeam(llm, {
    behaviours: {
      Alex_s1: async (code, world) => {
        world.addEvent({ type: "death", position: { x: 1.4, y: 64, z: 2.6 }, dimension: "overworld", carried: { beef: 3 } });
        await world.sleep(10_000);
        return {};
      }
    }
  });
  const alex = root(team, llm, MAIN);
  const running = alex.agent.run();
  await until(() => llm.of(MAIN).length === 3, 8000, "the parent's second wait");
  await sleep(50);
  team.workerEnds.get(1)?.close();
  const status = await running;
  assert.equal(status.ended[0].outcome, "finished", status.ended.map((e) => e.summary).join(" | "));
  assert.ok(team.says.some((l) => /^worker process 1 is gone \(the other end closed\), and with it Alex_s1$/.test(l)), team.says.join(" | "));
  assert.deepEqual(team.traces.filter((t) => t.type === "process_end").map((t) => t.data.lost), [["Alex_s1"]]);
  assert.equal(TaskQueue.open(team.dir, "w", "Alex_s1").list()[0].state, "running", "as a lost connection leaves it: open, to go on");
});

test("the team is spread by the rule: with two agents a process, a root and four sub-agents are three processes; each worker tells its load, and the record has every process", async () => {
  const parts = [1, 2, 3, 4].map((n) => `Put ${n} cooked beef into the chest at (5, 64, 5).`);
  let release = false;
  const llm = scripted({
    // A wait returns with each report: as many waits as it takes.
    [MAIN]: [PLAN, callTool("wait_agents", { agents: null, timeout_seconds: 30 }), ...Array.from({ length: 8 }, () => (r: LlmRequest) => (/Still working/.test(lastToolResult(r)) ? callTool("wait_agents", { agents: null, timeout_seconds: 30 }) : finish("All done.")))],
    ...Object.fromEntries(parts.map((goal) => [goal, [callTool("run_program", { code: "work", timeout_seconds: null }), finish("done")]]))
  });
  const work: ProgramBehaviour = async (_code, world) => {
    for (let i = 0; !release && i < 800; i++) await world.sleep(10);
    return {};
  };
  const team = makeTeam(llm, { processes: { perProcess: 2, maxProcesses: 3 }, settings: { maxAgents: 6 }, parts, behaviours: { Alex_s1: work, Alex_s2: work, Alex_s3: work, Alex_s4: work } });
  team.busy.set(1, 0.4);
  const alex = root(team, llm, MAIN);
  const running = alex.agent.run();
  await until(() => team.joinedIn.size === 4, 8000, "the four joins");
  assert.deepEqual([...team.joinedIn.entries()], [["Alex_s1", 0], ["Alex_s2", 1], ["Alex_s3", 1], ["Alex_s4", 2]], "the root's process takes one more, then a worker each fills");
  await until(() => team.pool.processes().every((p) => p.id === 0 || p.pid !== null) && team.pool.processes()[1].busy === 0.4, 8000, "the workers' loads");
  assert.deepEqual(team.pool.processes().map((p) => [p.id, p.agents]), [[0, 2], [1, 2], [2, 1]]);
  assert.deepEqual(team.pool.processes()[1].lateness, { p50Ms: 1, p99Ms: 9, maxMs: 30 }, "each process's own lateness");
  await until(() => team.traces.some((t) => t.type === "process_load"), 8000, "the load record");
  const record = team.traces.find((t) => t.type === "process_load")?.data.processes as Array<{ id: number }>;
  assert.deepEqual(record.map((p) => p.id), [0, 1, 2]);
  release = true;
  const status = await running;
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], status.ended.map((e) => e.summary).join(" | "));
});

test("no room is a matter of every process: with each measured full the planning step is given no sub-agent; with one worker's thread free the next goes there", async () => {
  const llm = scripted({
    [MAIN]: [
      PLAN,
      (r) => {
        assert.match(lastToolResult(r), /^The planning step \(fake:planner\): one agent\./, lastToolResult(r));
        return finish("Alone.");
      }
    ]
  });
  const team = makeTeam(llm, { processes: { perProcess: 4, maxProcesses: 1 } });
  team.busy.set(0, 0.9);
  assert.equal(team.pool.room(), "its one process is full (0 agents, 90 % busy)");
  const alex = root(team, llm, MAIN);
  const status = await alex.agent.run();
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], status.ended.map((e) => e.summary).join(" | "));
  assert.equal(team.joinedIn.size, 0);
  // The same with a second process allowed: the full main process is passed over, a worker starts.
  const other = makeTeam(scripted({}), { processes: { perProcess: 4, maxProcesses: 2 } });
  other.busy.set(0, 0.9);
  assert.equal(other.pool.room(), null);
});

test("the hand-over chest across the pipe: a remote sub-agent whose task ends puts its things away by code there, and the report here says where", async () => {
  const stashed: StashResult = { dimension: "overworld", chests: [{ position: { x: 11, y: 64, z: -4 }, items: { cobblestone: 20 } }], left: {} };
  const llm = scripted({
    [MAIN]: [
      PLAN,
      callTool("wait_agents", { agents: null, timeout_seconds: 30 }),
      (r) => {
        assert.match(lastToolResult(r), /- Alex_s1 ended its task[^\n]*It put what it still carried into a chest beside it at \(11, 64, -4\) in overworld \(cobblestone 20\), to take back when it joins again\./);
        return finish("Done.");
      }
    ],
    [FOOD]: [finish("8 cooked beef in the chest.")]
  });
  const asked: Array<{ timeoutMs: number }> = [];
  const team = makeTeam(llm, {
    handOver: true,
    onJoin: (_name, body) => {
      body.stashAll = async (options) => {
        asked.push({ timeoutMs: options.timeoutMs });
        return stashed;
      };
    }
  });
  const alex = root(team, llm, MAIN);
  const status = await alex.agent.run();
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], status.ended.map((e) => e.summary).join(" | "));
  assert.equal(team.joinedIn.get("Alex_s1"), 1);
  assert.deepEqual(asked, [{ timeoutMs: 90_000 }], "asked of its body in the worker, once");
  assert.ok(alex.memory.places.some((p) => p.name === "Alex_s1 chest"), "its chest is in the world's places, written here");
});

test("the deepest sub-agent in a worker has only the talking tools, and a team no larger than one process starts no worker", async () => {
  const llm = scripted({
    [MAIN]: [PLAN, callTool("wait_agents", { agents: null, timeout_seconds: 30 }), finish("Done.")],
    [FOOD]: [
      (r) => {
        assert.deepEqual(toolNames(r).slice(-2), DEEPEST_TOOLS.map((t) => t.name));
        assert.ok(!toolNames(r).includes("plan_split"));
        return finish("8 cooked beef in the chest.");
      }
    ]
  });
  const team = makeTeam(llm, { settings: { maxDepth: 1 } });
  const status = await root(team, llm, MAIN).agent.run();
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"]);
  assert.equal(team.joinedIn.get("Alex_s1"), 1);
  // One process allowed for four agents: everything as before mp1, in this process.
  const llm2 = scripted({ [MAIN]: [PLAN, callTool("wait_agents", { agents: null, timeout_seconds: 30 }), finish("Done.")], [FOOD]: [finish("8 cooked beef in the chest.")] });
  const small = makeTeam(llm2, { processes: { perProcess: 4, maxProcesses: 3 } });
  const status2 = await root(small, llm2, MAIN).agent.run();
  assert.deepEqual(status2.ended.map((e) => e.outcome), ["finished"]);
  assert.equal(small.joinedIn.get("Alex_s1"), 0);
  assert.equal(small.sides.size, 0, "no worker was started");
});

test("depth 2 from a worker: a remote sub-agent's own plan_split is answered by the hive with where it stands and what its tools mean, starts one of its own, and reports go up one level at a time", async () => {
  const COAL = "Put 4 coal into the chest at (5, 64, 5).";
  const llm = scripted({
    [MAIN]: [PLAN, callTool("wait_agents", { agents: null, timeout_seconds: 30 }), (r) => (/Alex_s1 ended its task/.test(lastToolResult(r)) ? finish("Done.") : callTool("wait_agents", { agents: null, timeout_seconds: 30 })), finish("Done.")],
    [FOOD]: [
      callTool("plan_split", { reason: "the coal is a long part of its own", expected_minutes: 45 }),
      (r) => {
        assert.match(lastToolResult(r), /Sub-agents started now[^\n]*\n- Alex_s2 for "Put 4 coal into the chest at \(5, 64, 5\)\."/);
        return callTool("wait_agents", { agents: null, timeout_seconds: 30 });
      },
      (r) => {
        assert.match(lastToolResult(r), /- Alex_s2 ended its task "Put 4 coal[^"]*": it finished, and says it succeeded/);
        return finish("8 cooked beef in the chest.");
      }
    ],
    [COAL]: [
      (r) => {
        assert.match(userTexts(r)[0], /You are a sub-agent \(depth 2\): Alex_s1 spawned you for this task, a part of its own task "Put 8 cooked beef/);
        assert.deepEqual(toolNames(r).slice(-2), DEEPEST_TOOLS.map((t) => t.name), "the deepest has only the talking tools");
        return finish("4 coal in the chest.");
      }
    ]
  });
  const team = makeTeam(llm, {
    processes: { perProcess: 1, maxProcesses: 3 },
    parts: { [MAIN]: [FOOD], [FOOD]: [COAL] },
    onJoin: (name, body) => {
      if (name === "Alex_s1") body.inventory = { cobblestone: 12 };
    }
  });
  const status = await root(team, llm, MAIN).agent.run();
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], status.ended.map((e) => e.summary).join(" | "));
  assert.deepEqual([...team.joinedIn.entries()], [["Alex_s1", 1], ["Alex_s2", 2]], "each in a worker of its own (one agent a process)");
  // The planning step was told where the remote parent stands and what it carries: its own process read that.
  const asked = (team.planner.requests[1].items[0] as UserItem).text;
  assert.match(asked, /^Task: Put 8 cooked beef into the chest at \(5, 64, 5\)\./);
  assert.match(asked, /- at \(10, 64, -4\) in overworld, health 20, food 20, day\n- carrying: cobblestone 12\n- blocks near: grass_block 1 m, oak_log 4\.5 m/);
  assert.deepEqual(team.hive.subAgents().map((s) => [s.name, s.depth, s.parent, s.outcome]), [["Alex_s1", 1, "Alex", "finished"], ["Alex_s2", 2, "Alex_s1", "finished"]]);
});

test("the take-back across the pipe: a remote sub-agent that joins beside its own chest takes its kit back there first, and is told so", async () => {
  const llm = scripted({
    [MAIN]: [PLAN, callTool("wait_agents", { agents: null, timeout_seconds: 30 }), finish("Done.")],
    [FOOD]: [
      (r) => {
        assert.match(userTexts(r)[0], /You took your things back from your chest at \(12, 64, -4\): iron_pickaxe 1; you wear iron_helmet\. The rest stays in it\./);
        return finish("8 cooked beef in the chest.");
      }
    ]
  });
  const asked: Array<{ chests: unknown; timeoutMs: number }> = [];
  const team = makeTeam(llm, {
    handOver: true,
    onJoin: (_name, body) => {
      body.stashAll = async () => ({ dimension: "overworld", chests: [], left: {} });
      body.takeBack = async (chests, options) => {
        asked.push({ chests, timeoutMs: options.timeoutMs });
        return { took: { iron_pickaxe: 1 }, chests, wore: ["iron_helmet"] };
      };
    }
  });
  const alex = root(team, llm, MAIN);
  alex.memory.savePlace({ name: "Alex_s1 chest", kind: "chest", position: { x: 12, y: 64, z: -4 }, dimension: "overworld", note: "its things", auto: true });
  const status = await alex.agent.run();
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], status.ended.map((e) => e.summary).join(" | "));
  assert.equal(team.joinedIn.get("Alex_s1"), 1);
  assert.deepEqual(asked, [{ chests: [{ x: 12, y: 64, z: -4 }], timeoutMs: 60_000 }]);
});

test("own1 across the pipe: with no owner named every player is an owner, and the sub-agent in a worker knows the team's agents by name, so that none of them is one", async () => {
  const llm = scripted({
    [MAIN]: [PLAN, callTool("wait_agents", { agents: null, timeout_seconds: 30 }), finish("All in the chest.")],
    [FOOD]: [finish("8 cooked beef in the chest.")]
  });
  const team = makeTeam(llm);
  const body = testBody("Alex");
  const stores = { memory: MemoryStore.open(team.dir, "w", undefined, "Alex"), tasks: TaskStore.open(team.dir, "w", "Alex"), queue: TaskQueue.open(team.dir, "w", "Alex") };
  stores.queue.add({ goal: MAIN, by: "Ada" });
  const agent = team.hive.root({ llm, body, ...stores, everyone: true, knownAgents: () => ["Emma"], pollMs: 15, checkIntervalMs: 10, untilEmpty: true, trace: () => undefined });
  cleanups.push(() => agent.stop("the test ended"));
  const status = await agent.run();
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], status.ended.map((e) => e.summary).join(" | "));
  assert.equal(team.joinedIn.get("Alex_s1"), 1, "the sub-agent is in worker 1");
  assert.deepEqual(team.hive.agentNames(), ["Emma", "Alex", "Alex_s1"]);
  // What the worker's agents are given as the known agents: told before the agent started there.
  assert.deepEqual((team.sides.get(1) as unknown as { agentNames: string[] }).agentNames, ["Emma", "Alex", "Alex_s1"]);
});
