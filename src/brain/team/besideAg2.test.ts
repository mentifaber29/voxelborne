// ag2 (the owner's word of 2026-12-11): agents that play on one server, each a process of its own, are teammates while
// they play there, whichever started first. In ag1's game Leo heard Emma's status line as an owner's line: with no owner
// named every player is one, and an agent of another process that nobody named was a player. The agent's teammates are
// now read anew while it runs (TaskAgentOptions.serverMates, from src/server/agentSeats.ts). Fake bodies, scripted models.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";
import { TaskAgent } from "../agent";
import { FakeLlmClient, callTool, type FakeTurn } from "../llm/fakeClient";
import type { LlmClient, LlmRequest, LlmResponse, UserItem } from "../llm/types";
import { MemoryStore } from "../memory/store";
import { Hive, type JoinedBody } from "../spawn/hive";
import { SPAWN_DEFAULTS } from "../spawn/settings";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { chatLineWords, chatLinesElsewhere } from "../talk/chatLine";
import { ChatDesk } from "../talk/desk";
import { fakeBody, type FakeBody, type ProgramBehaviour } from "../testing/fakeBody";
import { TeamBoard } from "./board";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean, ms = 6000, what = "the condition"): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await sleep(10);
  }
}
const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "mc-ag2-test-"));
const heard = (from: string, text: string, whisper = false) => ({ type: "heard" as const, t: Date.now(), from, text, whisper });

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c();
});

type TestBody = FakeBody & { giveTo: string[] | null; mates: string[][]; spoken: Array<{ to: string | null; text: string }> };
function testBody(name: string, behaviour?: ProgramBehaviour): TestBody {
  const body = fakeBody(behaviour) as TestBody;
  body.giveTo = [];
  body.mates = [];
  body.spoken = [];
  body.username = () => name;
  body.speak = async (to, text) => {
    body.spoken.push({ to, text });
    body.addEvent({ type: "said", text, to });
  };
  body.allowGiveTo = (names) => {
    body.giveTo = names ? [...names] : null;
  };
  body.setTeammates = (names) => void body.mates.push([...names]);
  return body;
}

test("the desk reads its teammates at each line: an agent that comes to the server later is a teammate, no owner", () => {
  const mates = { now: [] as string[] };
  const online = { now: ["Leo", "Emma"] };
  const desk = new ChatDesk(fakeBody(), { botName: "Leo", owners: [], everyone: true, listen: "auto", onlinePlayers: () => online.now, teammates: () => mates.now });
  let line = desk.take([heard("Emma", "need a few logs, back in a sec")])[0];
  assert.deepEqual([line.owner, line.teammate ?? false, line.listen], [true, false, true], "before ag2's seat: a player and the one person online, every line heard");
  mates.now = ["Emma"];
  line = desk.take([heard("Emma", "need a few logs, back in a sec")])[0];
  assert.deepEqual([line.owner, line.teammate ?? false, line.addressed, line.listen], [false, true, false, false], "a teammate's line to nobody");
  assert.deepEqual(desk.teammates, ["Emma"]);
  online.now = ["Leo", "Emma", "Ada"];
  assert.equal(desk.hearsAllOwnerLines(), true, "the teammate is no second person: Ada's lines are all heard");
  line = desk.take([heard("Emma", "Leo, do you have a spare pickaxe?")])[0];
  assert.deepEqual([line.teammate, line.addressed, line.listen], [true, true, true], "a teammate's question to it, at most every 15 s");
  mates.now = [];
  assert.equal(desk.take([heard("Emma", "bye")])[0].owner, true, "gone from the server's agents: a player again");
});

test("a status line of an agent in another process is said to nobody, even when it names the bot (chat1 across processes)", () => {
  const elsewhere: Array<{ from: string; words: string }> = [];
  const at = Date.now();
  chatLinesElsewhere({ said: () => undefined, heard: (from, words) => (elsewhere.some((l) => l.from === from.toLowerCase() && l.words === words) ? at : null) });
  cleanups.push(() => chatLinesElsewhere(null));
  const desk = new ChatDesk(fakeBody(), { botName: "Leo", owners: [], everyone: true, listen: "auto", onlinePlayers: () => ["Leo", "Emma"], teammates: ["Emma"] });
  elsewhere.push({ from: "emma", words: chatLineWords("gonna ask Leo a quick question!") });
  let line = desk.take([heard("Emma", "gonna ask leo a quick question")])[0];
  assert.deepEqual([line.teammate, line.addressed, line.listen], [true, false, false], "her status line: no call");
  line = desk.take([heard("Emma", "hey leo, do you carry a crafting table?")])[0];
  assert.deepEqual([line.teammate, line.addressed, line.listen], [true, true, true], "her question: heard, the 15 s untouched by the status line");
  const other = new ChatDesk(fakeBody(), { botName: "Sam", owners: [], everyone: true, listen: "auto", onlinePlayers: () => ["Sam", "Leo", "Emma"], teammates: ["Emma", "Leo"], teammateEveryMs: 0 });
  elsewhere.push({ from: "emma", words: chatLineWords("hey leo, do you have a crafting table on you?") });
  assert.equal(desk.take([heard("Emma", "hey leo, do you have a crafting table on you?")])[0].addressed, false, "a question as her status line is said to nobody");
  assert.equal(other.take([heard("Emma", "hey leo, do you have a crafting table on you?")])[0].addressed, false, "for each agent that hears it once");
  line = desk.take([heard("Emma", "Hey Leo, do you have a crafting table on you?")])[0];
  assert.deepEqual([line.addressed, line.listen], [true, false], "her program asks it in the same words: that is her question (ag2's game); a call only after the 15 s since her last one");
});

function chatOnly(turns: FakeTurn[]): LlmClient & { requests: LlmRequest[] } {
  const chat = new FakeLlmClient(turns);
  const requests: LlmRequest[] = [];
  return {
    name: "fake:ag2",
    requests,
    complete: (r) => {
      requests.push(r);
      return r.tools.some((t) => t.name === "say") && !r.tools.some((t) => t.name === "run_program") ? chat.complete(r) : Promise.reject(new Error("no task turn in this test"));
    }
  };
}

test("an agent alone on its server has no team; one that joins becomes its teammate, with the board, and one that leaves is none", async () => {
  const root = tmp();
  const board = TeamBoard.open(root, "w");
  const mates = { now: [] as string[] };
  const body = testBody("Leo");
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const llm = chatOnly([
    (r) => {
      const text = (r.items[0] as UserItem).text;
      assert.match(text, /Emma \(a teammate: another agent like you, NOT an owner/);
      assert.match(text, /Teammates, other agents like you: Emma;/);
      return callTool("say", { player: "Emma", text: "Gathering wood, no spare pickaxe.", whisper: false });
    }
  ]);
  const stores = { memory: MemoryStore.open(root, "w", undefined, "Leo"), tasks: TaskStore.open(root, "w", "Leo"), queue: TaskQueue.open(root, "w", "Leo") };
  const agent = new TaskAgent({ llm, body, ...stores, owners: ["Ada"], pollMs: 15, checkIntervalMs: 10, heartbeatMs: 20, serverMates: { board, names: () => mates.now }, trace: (type, data) => void traces.push({ type, data }) });
  cleanups.push(() => agent.stop("the test ended"));
  const running = agent.run();
  await until(() => agent.status().state === "idle", 3000, "idle");
  await sleep(60);
  assert.equal(traces.find((t) => t.type === "agent_start")?.data.team, undefined, "alone: no team");
  assert.deepEqual(body.giveTo, ["Ada"]);
  assert.deepEqual(board.members(), [], "nothing on the board of an agent alone");
  mates.now = ["Emma"];
  await until(() => traces.some((t) => t.type === "agent_mates"), 3000, "the new teammate");
  assert.deepEqual(traces.find((t) => t.type === "agent_mates")?.data, { mates: ["Emma"], joined: ["Emma"], left: [] });
  assert.deepEqual(body.giveTo, ["Ada", "Emma"], "items to the teammate too");
  assert.deepEqual(body.mates.at(-1), ["Emma"], "no foreign player to the body's wood rule");
  await until(() => board.members().some((m) => m.name === "Leo"), 3000, "the heartbeat on the board");
  body.addEvent({ type: "heard", from: "Emma", text: "Leo, do you have a spare pickaxe?", whisper: true });
  await until(() => body.spoken.length === 1, 3000, "the answer");
  assert.equal(llm.requests.length, 1);
  assert.deepEqual(body.spoken[0], { to: "Emma", text: "Gathering wood, no spare pickaxe." }, "to a teammate in a whisper, though the model asked for public chat: a public line would be nobody's to her");
  mates.now = [];
  await until(() => traces.filter((t) => t.type === "agent_mates").length === 2, 3000, "the teammate gone");
  assert.deepEqual(traces.filter((t) => t.type === "agent_mates")[1].data, { mates: [], joined: [], left: ["Emma"] });
  assert.deepEqual(body.giveTo, ["Ada"]);
  agent.stop();
  await running;
});

// ---- beside a hive: the root's give list is its own and its family's ----

const MAIN = "Put 2 iron pickaxes and 8 cooked beef into the chest at (5, 64, 5).";
const FOOD = "Put 8 cooked beef into the chest at (5, 64, 5).";

function byGoal(scripts: Record<string, FakeTurn[]>): LlmClient {
  const clients = new Map(Object.entries(scripts).map(([goal, turns]) => [goal, new FakeLlmClient(turns)]));
  return {
    name: "fake:ag2",
    complete: (r) => {
      const goal = /^Goal: (.*)$/m.exec((r.items[0] as UserItem).text)?.[1] ?? "";
      return clients.get(goal)?.complete(r) ?? Promise.reject(new Error(`no script for "${goal}"`));
    }
  };
}

function planner(): LlmClient {
  const part = (goal: string, who: "parent" | "sub_agent") => ({ goal, who, expected_minutes: 20, needs_from_others: null, hands_over: null, steps: null });
  return {
    name: "fake:planner",
    complete: async (): Promise<LlmResponse> => {
      const args = { decision: "split", reason: "two long parts", expected_minutes_alone: 45, parts_count: 2, independent: true, parts: [part("Make the 2 iron pickaxes and put them into the chest.", "parent"), part(FOOD, "sub_agent")], expected_minutes_split: 25, fewer_agents_because: null };
      return { items: [{ type: "tool_call", callId: "plan_1", name: "submit_plan", arguments: JSON.stringify(args) }], usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 } };
    }
  };
}

test("a root with sub-agents: a teammate that comes to the server joins its give list beside its sub-agent, and no sub-agent gets it", async () => {
  const gate = { open: false };
  const wait: ProgramBehaviour = async (_code, world) => {
    for (let i = 0; !gate.open && i < 600; i++) await world.sleep(10);
    return {};
  };
  const bodies = new Map<string, TestBody>();
  const traces: Array<{ who: string; type: string; data: Record<string, unknown> }> = [];
  const hive = new Hive({
    settings: { ...SPAWN_DEFAULTS, on: true },
    handOver: false,
    join: async (name): Promise<JoinedBody> => {
      const body = testBody(name, wait);
      bodies.set(name, body);
      return { body, leave: async () => undefined, onGone: () => undefined };
    },
    stores: (name) => ({ memory: MemoryStore.inMemory(undefined, name), tasks: TaskStore.inMemory(name), queue: TaskQueue.inMemory(name) }),
    traceFor: (name) => (type, data) => void traces.push({ who: name, type, data }),
    planner: planner(),
    busy: () => null,
    closeWaitMs: 4000,
    pollMs: 15
  });
  cleanups.push(() => hive.stop("the test ended"));
  const llm = byGoal({
    [MAIN]: [
      callTool("plan_split", { reason: "two long parts in two places", expected_minutes: 45 }),
      callTool("run_program", { code: "pickaxes", timeout_seconds: null }),
      callTool("finish", { success: true, summary: "done", criterion_observed: null })
    ],
    [FOOD]: [callTool("run_program", { code: "cook", timeout_seconds: null }), callTool("finish", { success: true, summary: "cooked", criterion_observed: null })]
  });
  const mates = { now: [] as string[] };
  const body = testBody("Alex", wait);
  const stores = { memory: MemoryStore.inMemory(undefined, "Alex"), tasks: TaskStore.inMemory("Alex"), queue: TaskQueue.inMemory("Alex") };
  stores.queue.add({ goal: MAIN, by: "Ada" });
  const agent = hive.root({ llm, body, ...stores, owners: ["Ada"], pollMs: 15, checkIntervalMs: 10, heartbeatMs: 20, untilEmpty: true, serverMates: { board: TeamBoard.inMemory(), names: () => mates.now }, trace: (type, data) => void traces.push({ who: "Alex", type, data }) });
  cleanups.push(() => agent.stop("the test ended"));
  const running = agent.run();
  await until(() => body.giveTo?.includes("Alex_s1") === true, 8000, "the sub-agent in the give list");
  mates.now = ["Emma"];
  await until(() => body.giveTo?.includes("Emma") === true, 3000, "the teammate in the give list");
  assert.deepEqual([...(body.giveTo ?? [])].sort(), ["Ada", "Alex_s1", "Emma"], "the teammate beside the family: neither pushes the other out");
  assert.deepEqual(bodies.get("Alex_s1")?.giveTo, ["Ada", "Alex"], "the sub-agent's list has no teammate of its root");
  assert.equal(traces.some((t) => t.who === "Alex_s1" && t.type === "agent_mates"), false, "no server's mates for a sub-agent");
  gate.open = true;
  const status = await running;
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"]);
});
