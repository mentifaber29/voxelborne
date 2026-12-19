// own2: a task's end is reported to a giver who is on the server, and to nobody else. own1 made every player an
// owner, and a name is all the desk has to go by: the command line's "cli" (the default of --by) and the dashboard's
// "dashboard" were owners too. Each task from there ended with its report put into the agent's voice (one model call)
// and whispered to a player who does not exist: talk_voice to "cli", then talk_report_error "cli is not online", in
// every trace of `npm run up -- -- --goal` since own1 (runs/2026-12-11_agent_Toby.jsonl). An owner who has
// left cost the same call before the same error. A teammate's report is as it was. The same for the other lines the
// agent's code says to an owner outside a model's answer (Talker.sayCodeLine): "Taken from the board" for a task put on
// a team's board from the command line, and an order's failure for a player who has left. Fake body, scripted LLM.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TaskAgent } from "../agent";
import { FakeLlmClient, callTool, type FakeTurn } from "../llm/fakeClient";
import type { LlmClient, LlmRequest, UserItem } from "../llm/types";
import { MemoryStore } from "../memory/store";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { TeamBoard } from "../team/board";
import { fakeBody, type FakeBody, type ProgramBehaviour } from "../testing/fakeBody";
import type { TalkConfig } from "./desk";
import { Talker } from "./talker";
import { SAY_LINE, Voice } from "./voice";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean, ms = 3000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await sleep(10);
  }
}

const PROFILE = "You are Bot, dry and brief. In chat you write like a player among friends.";

type Spoken = Array<{ to: string | null; text: string }>;
type TalkingBody = FakeBody & { spoken: Spoken; online: string[] };

/**
 * A body that speaks as the real one does (src/body/talk.ts): a whisper to a player who is not on the server throws.
 * `online`: who is there now, the bot included; null for a body that cannot tell (no isOnline), where every whisper goes out.
 */
function talkingBody(online: string[] | null, behaviour?: ProgramBehaviour): TalkingBody {
  const body = fakeBody(behaviour) as TalkingBody;
  body.spoken = [];
  body.online = online ?? [];
  const there = (name: string): boolean => body.online.some((p) => p.toLowerCase() === name.toLowerCase());
  body.username = () => "Bot";
  body.speak = async (to, text) => {
    if (online !== null && to !== null && !there(to)) throw new Error(`${to} is not online`);
    body.spoken.push({ to, text });
    body.addEvent({ type: "said", text, to });
  };
  body.allowGiveTo = () => undefined;
  if (online !== null) {
    body.isOnline = there;
    body.onlinePlayers = () => [...body.online];
  }
  return body;
}

const isVoice = (r: LlmRequest): boolean => r.tools.length === 1 && r.tools[0].name === SAY_LINE.name;
const isChatTurn = (r: LlmRequest): boolean => r.tools.every((t) => ["say", "take_task", "order", "cancel_task"].includes(t.name));
const goalOf = (r: LlmRequest): string => /^Goal: (.*)$/m.exec((r.items[0] as UserItem).text)?.[1] ?? "";
const textOf = (r: LlmRequest): string => (r.items[0] as UserItem).text;

/** Chat turns, voice calls and task contexts, each scripted on its own; the voice's requests are kept. */
function scripted(chat: FakeTurn[], voice: FakeTurn[], tasks: Record<string, FakeTurn[]> = {}): LlmClient & { voiceRequests: LlmRequest[] } {
  const chatClient = new FakeLlmClient(chat);
  const voiceClient = new FakeLlmClient(voice);
  const taskClients = Object.fromEntries(Object.entries(tasks).map(([goal, turns]) => [goal, new FakeLlmClient(turns)]));
  const voiceRequests: LlmRequest[] = [];
  return {
    name: "fake:own2",
    voiceRequests,
    complete: (request) => {
      if (isVoice(request)) {
        voiceRequests.push(request);
        return voiceClient.complete(request);
      }
      if (isChatTurn(request)) return chatClient.complete(request);
      const client = taskClients[goalOf(request)];
      if (!client) throw new Error(`no script for "${goalOf(request)}"`);
      return client.complete(request);
    }
  };
}

type Traces = Array<{ type: string; data: Record<string, unknown> }>;

/**
 * An agent "Bot" with a profile (so that its code's lines are put into its voice) and its own files. `mates`: it is in
 * a team with them and takes tasks from the team's board.
 */
function agentWith(llm: LlmClient, body: FakeBody, options: { owners?: string[]; everyone?: boolean; untilEmpty?: boolean; mates?: string[] }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-own2-test-"));
  const s = { memory: MemoryStore.forAgent(root, "w", "Bot", false), tasks: TaskStore.open(root, "w", "Bot"), queue: TaskQueue.open(root, "w", "Bot") };
  fs.writeFileSync(s.memory.files!.profile, `# Profile of Bot\n\n${PROFILE}\n`);
  const board = TeamBoard.open(root, "w");
  const traces: Traces = [];
  const agent = new TaskAgent({
    llm,
    body,
    ...s,
    owners: options.owners ?? [],
    ...(options.everyone ? { everyone: true } : {}),
    ...(options.untilEmpty ? { untilEmpty: true } : {}),
    ...(options.mates ? { team: { board, mates: options.mates }, heartbeatMs: 30 } : {}),
    pollMs: 15,
    checkIntervalMs: 10,
    trace: (type, data) => traces.push({ type, data })
  });
  return { agent, traces, board, ...s };
}

const STONE = { type: "inventory", item: "stone_pickaxe", min: 1 };
const GOAL = "Obtain a stone pickaxe.";
const stoneTask = (): Record<string, FakeTurn[]> => ({
  [GOAL]: [
    callTool("update_plan", { steps: [{ title: "Make a stone pickaxe", status: "in_progress", done_when: STONE, note: null }], criterion: null }),
    callTool("run_program", { code: "make", timeout_seconds: null }),
    callTool("finish", { success: true, summary: "Made one from cobblestone.", criterion_observed: null })
  ]
});
const makes: ProgramBehaviour = (code, world) => {
  if (code === "make") world.inventory.stone_pickaxe = 1;
  return {};
};

/** What the trace holds of a report: the voice's call, the line said, the error of one that failed. */
const reportRecords = (traces: Traces): string[] => traces.filter((t) => ["talk_voice", "talk_said", "talk_said_error", "talk_report_error"].includes(t.type)).map((t) => t.type);

/** A talker over `body` with a voice; `voiceLlm` answers its calls. */
function talkerWith(body: FakeBody, config: Omit<TalkConfig, "botName">, voiceLlm: LlmClient): Talker {
  const trace = (): void => undefined;
  return new Talker({
    llm: new FakeLlmClient([]),
    body,
    config: { botName: "Bot", ...config, ...(body.isOnline ? { isOnline: (name: string) => body.isOnline?.(name) ?? true } : {}) },
    trace,
    addTask: () => {
      throw new Error("no task here");
    },
    order: () => "",
    facts: () => "",
    profile: () => PROFILE,
    voice: new Voice({ llm: voiceLlm, profile: () => PROFILE, trace })
  });
}

const DONE = { goal: "Put 8 iron ingots into the chest.", outcome: "finished", summary: "They are in." };
/** The line of an agent that took a task from the team's board, for whoever put it there (TaskAgent.claimFromBoard). */
const TAKEN = "Taken from the board: Mine iron (b2). I do it.";

for (const by of ["cli", "dashboard"]) {
  test(`every player an owner: a task given by "${by}", no player on the server, ends with no voice call, no whisper and no error in the trace`, async () => {
    const body = talkingBody(["Bot", "Steve"], makes);
    const llm = scripted([], [], stoneTask());
    const { agent, traces, queue } = agentWith(llm, body, { everyone: true, untilEmpty: true });
    agent.addTask({ goal: GOAL, priority: "urgent", by });
    const status = await agent.run();
    assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"]);
    assert.equal(queue.list()[0].addedBy, by);
    assert.equal(llm.voiceRequests.length, 0, "no call for a line nobody can be told");
    assert.deepEqual(body.spoken, []);
    assert.deepEqual(reportRecords(traces), []);
    // The task's end is in the trace as ever: that is where a task from the command line is read.
    const end = traces.find((t) => t.type === "agent_task_end");
    assert.deepEqual([end?.data.outcome, end?.data.summary], ["finished", "Made one from cobblestone."]);
    // The task's three turns and nothing else: no voice call in the agent's use.
    assert.equal(agent.usage().llmCalls, 3);
  });
}

test("every player an owner: a player's task is acked and reported to them as before, in the agent's voice", async () => {
  const body = talkingBody(["Bot", "Steve"], makes);
  const llm = scripted(
    [callTool("take_task", { player: "Steve", goal: GOAL, urgent: false, team: false })],
    [
      (request) => {
        assert.match(textOf(request), /The line for Steve, as the program wrote it: "Got it: Obtain a stone pickaxe\."/);
        return callTool("say_line", { line: "alright, a stone pickaxe is coming" });
      },
      (request) => {
        assert.match(textOf(request), /The line for Steve, as the program wrote it: "Done: Obtain a stone pickaxe - Made one from cobblestone\."/);
        return callTool("say_line", { line: "the stone pickaxe is ready, made of cobblestone" });
      }
    ],
    stoneTask()
  );
  const { agent, traces } = agentWith(llm, body, { everyone: true });
  const running = agent.run();
  await until(() => agent.status().state === "idle");
  body.addEvent({ type: "heard", from: "Steve", text: "please get yourself a stone pickaxe", whisper: true });
  await until(() => agent.status().ended.length === 1 && body.spoken.length >= 2);
  agent.stop();
  await running;
  assert.deepEqual(body.spoken, [
    { to: "Steve", text: "alright, a stone pickaxe is coming" },
    { to: "Steve", text: "the stone pickaxe is ready, made of cobblestone" }
  ]);
  assert.equal(llm.voiceRequests.length, 2);
  assert.deepEqual(reportRecords(traces), ["talk_voice", "talk_said", "talk_voice", "talk_said"]);
  assert.deepEqual(traces.filter((t) => t.type === "talk_said").map((t) => [t.data.to, t.data.why]), [["Steve", "ack"], ["Steve", "report"]]);
});

test("every player an owner: the player who gave the task has left when it ends: nothing is put into the voice for them, and nothing fails", async () => {
  const body = talkingBody(["Bot", "Steve"], (code, world) => {
    // Steve leaves while the task's program runs.
    if (code === "make") {
      world.inventory.stone_pickaxe = 1;
      body.online = ["Bot"];
    }
    return {};
  });
  const llm = scripted([callTool("take_task", { player: "Steve", goal: GOAL, urgent: false, team: false })], [callTool("say_line", { line: "alright, a stone pickaxe is coming" })], stoneTask());
  const { agent, traces } = agentWith(llm, body, { everyone: true });
  const running = agent.run();
  await until(() => agent.status().state === "idle");
  body.addEvent({ type: "heard", from: "Steve", text: "please get yourself a stone pickaxe", whisper: true });
  await until(() => agent.status().ended.length === 1 && agent.status().state === "idle");
  agent.stop();
  await running;
  assert.deepEqual(body.spoken, [{ to: "Steve", text: "alright, a stone pickaxe is coming" }], "the ack while they were there, no report after");
  assert.equal(llm.voiceRequests.length, 1, "the ack's call only");
  assert.deepEqual(reportRecords(traces), ["talk_voice", "talk_said"]);
});

test("a named owner who is not on the server hears nothing and costs no call; on the server, the report as before", async () => {
  const body = talkingBody(["Bot"]);
  const voiceLlm = new FakeLlmClient([callTool("say_line", { line: "finished, it's in the chest" })]);
  const talker = talkerWith(body, { owners: ["Ada"] }, voiceLlm);
  await talker.report({ ...DONE, by: "Ada" });
  assert.equal(voiceLlm.requests.length, 0);
  assert.deepEqual(body.spoken, []);
  body.online = ["Bot", "ada"];
  await talker.report({ ...DONE, by: "Ada" });
  assert.equal(voiceLlm.requests.length, 1);
  assert.deepEqual(body.spoken, [{ to: "Ada", text: "finished, it's in the chest" }], "the name as the task has it; the server's own spelling is the body's to find");
  // With owners named, the command line was never one: no report, as before own1 and since.
  await talker.report({ ...DONE, by: "cli" });
  assert.equal(voiceLlm.requests.length, 1);
  assert.equal(body.spoken.length, 1);
});

test("a teammate's report is as it was: the code's own line and no call; to one who is gone the whisper fails as it did", async () => {
  const body = talkingBody(["Bot", "Sam"]);
  const voiceLlm = new FakeLlmClient([]);
  for (const config of [{ owners: ["Ada"], teammates: ["Sam"] }, { owners: [], everyone: true, teammates: ["Sam"] }]) {
    body.online = ["Bot", "Sam"];
    body.spoken = [];
    const talker = talkerWith(body, config, voiceLlm);
    await talker.report({ ...DONE, by: "Sam" });
    assert.deepEqual(body.spoken, [{ to: "Sam", text: "Done: Put 8 iron ingots into the chest - They are in." }]);
    body.online = ["Bot"];
    await assert.rejects(talker.report({ ...DONE, by: "Sam" }), /Sam is not online/, "the agent traces it as talk_report_error, as before");
  }
  assert.equal(voiceLlm.requests.length, 0, "no call for an agent");
});

test("a body that cannot say who is on the server (a test's): the report and a code line are tried for every owner, as before own2", async () => {
  const body = talkingBody(null);
  const voiceLlm = new FakeLlmClient([callTool("say_line", { line: "finished" }), callTool("say_line", { line: "taking it" })]);
  const talker = talkerWith(body, { owners: [], everyone: true }, voiceLlm);
  await talker.report({ ...DONE, by: "cli" });
  assert.equal(voiceLlm.requests.length, 1);
  assert.deepEqual(body.spoken, [{ to: "cli", text: "finished" }]);
  await talker.sayCodeLine("cli", TAKEN);
  assert.equal(voiceLlm.requests.length, 2);
  assert.deepEqual(body.spoken[1], { to: "cli", text: "taking it" });
});

// ---- the other lines the agent's code says to an owner outside a model's answer (Talker.sayCodeLine) ----

test('every player an owner: a task put on the team\'s board from the command line is taken with no line for "cli": no voice call, nothing said, nothing failed', async () => {
  const body = talkingBody(["Bot", "Sam", "Steve"], makes);
  const llm = scripted([], [], stoneTask());
  const { agent, traces, board } = agentWith(llm, body, { everyone: true, untilEmpty: true, mates: ["Sam"] });
  // As `npm run agent -- --add "<task>" --team` puts it there.
  board.post({ goal: GOAL, by: "cli" });
  const status = await agent.run();
  // The claim's line is said beside the work and not waited for: the time it would take.
  await sleep(150);
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"]);
  assert.deepEqual(traces.filter((t) => t.type === "agent_board_claim").map((t) => t.data.for), ["cli"]);
  assert.equal(llm.voiceRequests.length, 0, "neither for the claim nor for the end");
  assert.deepEqual(body.spoken, []);
  assert.deepEqual(reportRecords(traces), []);
  assert.deepEqual(traces.filter((t) => t.type === "talk_tool").map((t) => t.data.result), [], "no say that fails");
});

test('every player an owner: a board task of a player who is there: "Taken from the board" and the report are whispered to them in the agent\'s voice, as before', async () => {
  const body = talkingBody(["Bot", "Sam", "Steve"], makes);
  const llm = scripted(
    [],
    [
      (request) => {
        assert.match(textOf(request), /The line for Steve, as the program wrote it: "Taken from the board: Obtain a stone pickaxe \(b1\)\. I do it\."/);
        return callTool("say_line", { line: "took it from the board, on it" });
      },
      (request) => {
        assert.match(textOf(request), /The line for Steve, as the program wrote it: "Done: Obtain a stone pickaxe - Made one from cobblestone\."/);
        return callTool("say_line", { line: "the stone pickaxe is ready, made of cobblestone" });
      }
    ],
    stoneTask()
  );
  const { agent, traces, board } = agentWith(llm, body, { everyone: true, untilEmpty: true, mates: ["Sam"] });
  // As `--add "<task>" --team --by Steve`, or Steve's "one of you ..." in chat, puts it there.
  board.post({ goal: GOAL, by: "Steve" });
  await agent.run();
  await until(() => body.spoken.length >= 2);
  assert.deepEqual(body.spoken, [
    { to: "Steve", text: "took it from the board, on it" },
    { to: "Steve", text: "the stone pickaxe is ready, made of cobblestone" }
  ]);
  assert.equal(llm.voiceRequests.length, 2);
  assert.deepEqual(traces.filter((t) => t.type === "talk_tool").map((t) => [t.data.tool, String(t.data.result).startsWith("said to Steve (whisper): ")]), [["say", true]]);
});

test('a code line for a teammate is as it was: "Taken from the board" as written and no call; to one who is gone the say fails as it did', async () => {
  const body = talkingBody(["Bot", "Sam"]);
  const voiceLlm = new FakeLlmClient([]);
  const talker = talkerWith(body, { owners: [], everyone: true, teammates: ["Sam"] }, voiceLlm);
  assert.equal(await talker.sayCodeLine("Sam", TAKEN), `said to Sam (whisper): ${JSON.stringify(TAKEN)}`);
  body.online = ["Bot"];
  assert.equal(await talker.sayCodeLine("Sam", TAKEN), "error: could not say it: Sam is not online");
  assert.equal(voiceLlm.requests.length, 0, "no call for an agent");
  assert.deepEqual(body.spoken, [{ to: "Sam", text: TAKEN }]);
});

test("an order's failure for a player who has left: no call and nothing said; for one who is there, in the agent's voice as before", async () => {
  const line = "I could not get to you: unreachable: no path";
  for (const config of [{ owners: ["Steve"] }, { owners: [], everyone: true }]) {
    const body = talkingBody(["Bot"]);
    const voiceLlm = new FakeLlmClient([callTool("say_line", { line: "cannot get through to you, no way there" })]);
    const talker = talkerWith(body, config, voiceLlm);
    assert.equal(await talker.sayCodeLine("Steve", line), "not said: Steve is not on the server");
    assert.equal(voiceLlm.requests.length, 0);
    assert.deepEqual(body.spoken, []);
    body.online = ["Bot", "Steve"];
    assert.equal(await talker.sayCodeLine("Steve", line), 'said to Steve (whisper): "cannot get through to you, no way there"');
    assert.equal(voiceLlm.requests.length, 1);
    assert.deepEqual(body.spoken, [{ to: "Steve", text: "cannot get through to you, no way there" }]);
  }
});
