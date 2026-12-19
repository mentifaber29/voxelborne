// chat5 (the owner, 2026-12-08): a player's line while a task's tool runs is answered at once, in a call of the
// task's own model beside the work, which goes on; the work is ended early only when the model has to act on
// the line. And a tool that waits can be woken. Before, the line cut a running program whatever it said, and
// waited behind every other tool (wait_build: up to ten minutes).
// Fake body, scripted LLM.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TaskAgent, type TaskAgentOptions } from "../agent";
import { Brain } from "../loop";
import { FakeLlmClient, callTool, lastToolResult, type FakeTurn } from "../llm/fakeClient";
import type { LlmClient, LlmRequest, ToolResultItem, UserItem } from "../llm/types";
import { MemoryStore } from "../memory/store";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { fakeBody, type FakeBody, type ProgramBehaviour } from "../testing/fakeBody";
import { Waker, combineHandlers, type ToolHandler } from "../toolHandler";
import { BESIDE_NOT_STARTED, CALL_OFF, besideActed, besideIntro, besideNote, besideRunning, type BesideOutcome } from "./beside";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean, ms = 5000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await sleep(10);
  }
}

type Talking = FakeBody & { spoken: Array<{ to: string | null; text: string }> };
function talkingBody(behaviour?: ProgramBehaviour): Talking {
  const body = fakeBody(behaviour) as Talking;
  body.spoken = [];
  body.username = () => "Bot";
  body.speak = async (to, text) => {
    body.spoken.push({ to, text });
    body.addEvent({ type: "said", text, to });
  };
  return body;
}

const lastUser = (r: LlmRequest): string => {
  const last = r.items[r.items.length - 1];
  return last.type === "user" ? last.text : "";
};
const isBeside = (r: LlmRequest): boolean => lastUser(r).startsWith("Players spoke while your work runs. This is a call beside it:");

/** The task's turns and the calls beside its work, each scripted on its own; every request kept. */
function scripted(task: FakeTurn[], beside: FakeTurn[]): LlmClient & { taskRequests: LlmRequest[]; besideRequests: LlmRequest[] } {
  const taskClient = new FakeLlmClient(task);
  const besideClient = new FakeLlmClient(beside);
  const taskRequests: LlmRequest[] = [];
  const besideRequests: LlmRequest[] = [];
  return {
    name: "fake:beside",
    taskRequests,
    besideRequests,
    complete: (request) => {
      // The items as they were when asked: the task's conversation grows on.
      const seen = { ...request, items: [...request.items] };
      if (isBeside(request)) {
        besideRequests.push(seen);
        return besideClient.complete(request);
      }
      taskRequests.push(seen);
      return taskClient.complete(request);
    }
  };
}

function agentWith(llm: LlmClient, body: FakeBody, extra: Partial<TaskAgentOptions> = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-beside-test-"));
  const s = { memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Bot"), queue: TaskQueue.open(root, "w", "Bot") };
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const agent = new TaskAgent({ llm, body, ...s, owners: ["Ada"], answerBeside: true, pollMs: 15, checkIntervalMs: 10, trace: (type, data) => traces.push({ type, data }), ...extra });
  return { agent, traces, ...s };
}

const STONE = { type: "inventory", item: "stone_pickaxe", min: 1 };
const planStone = callTool("update_plan", { steps: [{ title: "Make a stone pickaxe", status: "in_progress", done_when: STONE, note: null }], criterion: null });
const GOAL = "Obtain a stone pickaxe.";
const programs = (ms: number): ProgramBehaviour => (code, world) => {
  if (code === "long") return world.sleep(ms).then(() => ({}));
  if (code === "make") world.inventory.stone_pickaxe = 1;
  return {};
};
const hears = (body: FakeBody, text: string, afterMs = 60): void => void setTimeout(() => body.addEvent({ type: "heard", from: "Ada", text, whisper: true }), afterMs);
const finishIt = callTool("finish", { success: true, summary: "Made it.", criterion_observed: null });

async function runTask(agent: TaskAgent): Promise<void> {
  agent.addTask({ goal: GOAL, by: "harness" });
  const running = agent.run();
  try {
    await until(() => agent.status().ended.length === 1);
  } finally {
    agent.stop();
    await running;
  }
}

test("a wait that can be woken: the reason when woken, null when its time or what it waited for is over; two handlers wake as one", async () => {
  const waker = new Waker();
  assert.equal(waker.wake("nobody waits"), false);
  assert.equal(await waker.wait(20), null, "its time is over");
  assert.equal(await waker.wait(5000, sleep(20)), null, "what it waited for ended");
  assert.equal(await waker.wait(5000, Promise.reject(new Error("failed"))), null, "or failed");
  const waiting = waker.wait(5000);
  assert.equal(waker.wake("Ada spoke"), true);
  assert.equal(await waiting, "Ada spoke");
  assert.equal(waker.wake("again"), false, "a wake is for the wait that runs, not for the next one");
  assert.equal(await waker.wait(20), null);
  const plain: ToolHandler = { tools: [], execute: async () => "", pending: () => null };
  const waits: ToolHandler = { ...plain, wake: (reason) => waker.wake(reason) };
  assert.equal(combineHandlers(plain, plain)?.wake, undefined, "none has a tool that waits");
  const both = combineHandlers(plain, waits)!;
  const again = waker.wait(5000);
  assert.equal(both.wake?.("a stop"), true);
  assert.equal(await again, "a stop");
});

test("an owner's line while a program runs is answered beside it by the task's model: the program runs to its end, and the task's next turn is told", async () => {
  const body = talkingBody(programs(400));
  const llm = scripted(
    [
      planStone,
      () => (hears(body, "where are you?"), callTool("run_program", { code: "long", timeout_seconds: null })),
      (request) => {
        assert.doesNotMatch(lastToolResult(request), /interrupted/, "the program ran to its end");
        const note = lastUser(request);
        assert.match(note, /^While run_program ran, players spoke to you, and you answered in a call beside your work, which went on\. Nothing to answer again:\n- Ada \(an owner\) whispered to you: "where are you\?"\nWhat you did there:\n- say \{"player":"Ada","text":"At \(10, 64, -4\), making a stone pickaxe\.","whisper":true\}: /);
        return callTool("run_program", { code: "make", timeout_seconds: null });
      },
      finishIt
    ],
    [callTool("say", { player: "Ada", text: "At (10, 64, -4), making a stone pickaxe.", whisper: true })]
  );
  const { agent, traces } = agentWith(llm, body);
  await runTask(agent);
  assert.deepEqual(body.interrupts.filter((i) => /spoke/.test(i)), [], "nothing was cut");
  assert.deepEqual(body.spoken, [{ to: "Ada", text: "At (10, 64, -4), making a stone pickaxe." }]);
  assert.deepEqual(agent.status().ended.map((e) => e.outcome), ["finished"]);

  // The call beside the work: the task's own request (system, tools, the conversation so far), the running call answered, then the lines.
  assert.equal(llm.besideRequests.length, 1);
  const beside = llm.besideRequests[0];
  const asked = llm.taskRequests[1];
  assert.equal(beside.system, asked.system);
  assert.deepEqual(beside.tools, asked.tools);
  assert.deepEqual(beside.items.slice(0, asked.items.length), asked.items, "the task's conversation is its prefix");
  const [call, running, message] = beside.items.slice(asked.items.length);
  assert.deepEqual([call.type, running.type, message.type], ["tool_call", "tool_result", "user"]);
  assert.equal((running as ToolResultItem).output, besideRunning(0));
  const text = (message as UserItem).text;
  assert.ok(text.startsWith(besideIntro("run_program", false, true)), "cancel1: an agent with an owner is told of cancel_task too");
  assert.match(text, /- Ada \(an owner\) whispered to you: "where are you\?"\nFacts for your answers:\n- you are at \(10, 64, -4\) in overworld/);
  // The task's own conversation never holds it: its next request goes on from the program's real result.
  const next = llm.taskRequests[2];
  assert.equal(next.items.some((i) => i.type === "tool_result" && i.output.startsWith("Still running")), false);
  assert.equal(next.items.filter((i) => i.type === "user" && i.text.startsWith("Players spoke")).length, 0);
  assert.deepEqual(traces.filter((t) => t.type === "talk_beside").map((t) => [t.data.during, t.data.end, t.data.calls]), [["run_program", "answered", ["say"]]]);
  assert.equal(traces.filter((t) => t.type === "brain_beside").length, 1);
  assert.equal(traces.some((t) => t.type === "agent_program_interrupted"), false);
  // Its tokens are the task's.
  assert.equal(agent.usage().llmCalls, 5, "four turns and the call beside them");
});

test("a line the model has to act on: the tool it calls beside the work is not run; the program is cut and the task's next turn has the lines and what was said", async () => {
  const body = talkingBody(programs(5000));
  const llm = scripted(
    [
      planStone,
      () => (hears(body, "stop that, make it of stone first"), callTool("run_program", { code: "long", timeout_seconds: null })),
      (request) => {
        assert.match(lastToolResult(request), /interrupted/);
        const text = lastUser(request);
        assert.ok(text.startsWith(`Players spoke while you worked. Answer with say when they asked or told you something;${CALL_OFF}; then go on with your task.`), "cancel1: with cancel_task named for an agent with an owner");
        assert.match(text, /- Ada \(an owner\) whispered to you: "stop that, make it of stone first"/);
        assert.match(text, /\nIn a call beside run_program you did this for these lines already \(do not say it twice\):\n- say \{"player":"Ada","text":"On it\.","whisper":true\}: [^\n]*\nYou then called run_program there, which did not run: run_program was ended early for it\. Do now what these lines need\.$/);
        return callTool("run_program", { code: "make", timeout_seconds: null });
      },
      finishIt
    ],
    [{ calls: [{ name: "say", args: { player: "Ada", text: "On it.", whisper: true } }, { name: "run_program", args: { code: "other", timeout_seconds: null } }, { name: "say", args: { player: "Ada", text: "Done.", whisper: true } }] }]
  );
  const { agent, traces } = agentWith(llm, body);
  const startedAt = Date.now();
  await runTask(agent);
  assert.ok(Date.now() - startedAt < 3000, "the program did not run its five seconds");
  assert.match(body.interrupts.find((i) => /spoke/.test(i)) ?? "", /^Ada spoke: "stop that, make it of stone first"/);
  assert.deepEqual(body.programs.map((p) => p.code), ["long", "make"], "the program called beside the work never ran");
  assert.deepEqual(body.spoken, [{ to: "Ada", text: "On it." }], "what it said before it acted, and nothing after");
  assert.equal(llm.besideRequests.length, 1, "the lines are not tried beside the work again");
  assert.deepEqual(traces.filter((t) => t.type === "talk_beside").map((t) => [t.data.end, t.data.act]), [["act", "run_program"]]);
});

test("a call beside the work that calls no tool (a remark needs no answer): nothing is cut, and the task's next turn is told that nothing was said", async () => {
  const body = talkingBody(programs(300));
  const llm = scripted(
    [
      planStone,
      () => (hears(body, "looks good so far"), callTool("run_program", { code: "long", timeout_seconds: null })),
      (request) => {
        assert.doesNotMatch(lastToolResult(request), /interrupted/);
        assert.equal(lastUser(request), 'While run_program ran, players spoke, and in a call beside your work, which went on, you called no tool: nothing was said to them. Say it now if a line needs an answer:\n- Ada (an owner) whispered to you: "looks good so far"');
        return callTool("run_program", { code: "make", timeout_seconds: null });
      },
      finishIt
    ],
    [{ text: "Thanks." }]
  );
  const { agent, traces } = agentWith(llm, body);
  await runTask(agent);
  assert.deepEqual(body.interrupts.filter((i) => /spoke/.test(i)), []);
  assert.deepEqual(body.spoken, [], "plain text is said to nobody");
  assert.deepEqual(traces.filter((t) => t.type === "talk_beside").map((t) => t.data.end), ["silent"]);
});

test("a call beside the work that fails: the line cuts the program and the task's turn answers, as before", async () => {
  for (const beside of [() => Promise.reject(new Error("503"))] as FakeTurn[]) {
    const body = talkingBody(programs(5000));
    const llm = scripted(
      [
        planStone,
        () => (hears(body, "where are you?"), callTool("run_program", { code: "long", timeout_seconds: null })),
        (request) => {
          assert.match(lastToolResult(request), /interrupted/);
          assert.match(lastUser(request), /^Players spoke while you worked\./);
          assert.doesNotMatch(lastUser(request), /call beside/);
          return callTool("say", { player: "Ada", text: "At the beach.", whisper: true });
        },
        callTool("run_program", { code: "make", timeout_seconds: null }),
        finishIt
      ],
      [beside]
    );
    const { agent, traces } = agentWith(llm, body);
    await runTask(agent);
    assert.match(body.interrupts.find((i) => /spoke/.test(i)) ?? "", /^Ada spoke: "where are you\?"/);
    assert.deepEqual(body.spoken, [{ to: "Ada", text: "At the beach." }]);
    assert.equal(llm.besideRequests.length, 1);
    assert.deepEqual(traces.filter((t) => t.type === "talk_beside").map((t) => t.data.end), ["failed"]);
  }
});

/** A tool that waits as wait_build does: until its time is over, or woken. */
function waitingTools(ms: number): ToolHandler & { waits: string[] } {
  const waker = new Waker();
  const waits: string[] = [];
  return {
    waits,
    tools: [{ name: "wait_thing", description: "Waits.", parameters: { type: "object", properties: {}, required: [], additionalProperties: false } }],
    execute: async () => {
      const woken = await waker.wait(ms);
      waits.push(woken ?? "its time was over");
      return woken ? `The wait ended early: ${woken}.` : "Nothing came.";
    },
    pending: () => null,
    wake: (reason) => waker.wake(reason)
  };
}

test("a tool that waits: a line is answered beside it and the wait goes on; a line the model has to act on wakes it; so does a stop", async () => {
  // Answered beside the wait: it runs its time.
  let tools = waitingTools(300);
  let body = talkingBody(programs(0));
  let llm = scripted(
    [
      planStone,
      () => (hears(body, "how is it going?"), callTool("wait_thing")),
      (request) => {
        assert.equal(lastToolResult(request), "Nothing came.");
        assert.match(lastUser(request), /^While wait_thing ran, players spoke to you/);
        return callTool("run_program", { code: "make", timeout_seconds: null });
      },
      finishIt
    ],
    [callTool("say", { player: "Ada", text: "Waiting for the build.", whisper: true })]
  );
  let made = agentWith(llm, body, { taskTools: () => tools });
  await runTask(made.agent);
  assert.deepEqual(tools.waits, ["its time was over"]);
  assert.deepEqual(body.spoken, [{ to: "Ada", text: "Waiting for the build." }]);
  assert.ok((llm.besideRequests[0].items.at(-1) as UserItem).text.startsWith(besideIntro("wait_thing", false, true)));

  // The model has to act: the wait is woken, with the line as its reason.
  tools = waitingTools(20_000);
  body = talkingBody(programs(0));
  llm = scripted(
    [
      planStone,
      () => (hears(body, "make the pickaxe now"), callTool("wait_thing")),
      (request) => {
        assert.equal(lastToolResult(request), 'The wait ended early: Ada spoke: "make the pickaxe now".');
        assert.match(lastUser(request), /^Players spoke while you worked\./);
        assert.match(lastUser(request), /\nIn a call beside wait_thing you called run_program there, which did not run: wait_thing was ended early for it\. Do now what these lines need\.$/);
        return callTool("run_program", { code: "make", timeout_seconds: null });
      },
      finishIt
    ],
    [callTool("run_program", { code: "make", timeout_seconds: null })]
  );
  made = agentWith(llm, body, { taskTools: () => tools });
  let startedAt = Date.now();
  await runTask(made.agent);
  assert.ok(Date.now() - startedAt < 5000);
  assert.deepEqual(tools.waits, ['Ada spoke: "make the pickaxe now"']);
  assert.deepEqual(made.traces.filter((t) => t.type === "agent_program_interrupted").map((t) => [t.data.by, t.data.wait]), [["Ada", true]]);

  // A stop from outside: the wait returns and the loop ends (before, a stop waited the wait out).
  tools = waitingTools(20_000);
  body = talkingBody(programs(0));
  llm = scripted([planStone, callTool("wait_thing")], []);
  made = agentWith(llm, body, { taskTools: () => tools });
  made.agent.addTask({ goal: GOAL, by: "harness" });
  const running = made.agent.run();
  await until(() => llm.taskRequests.length === 2);
  await sleep(50);
  startedAt = Date.now();
  made.agent.stop();
  await running;
  assert.ok(Date.now() - startedAt < 3000, "the stop did not wait the twenty seconds out");
  assert.equal(tools.waits.length, 1);
  assert.notEqual(tools.waits[0], "its time was over");
});

test("with the setting off (an eval run): the line cuts the program and no call is made beside it", async () => {
  const body = talkingBody(programs(5000));
  const llm = scripted(
    [
      planStone,
      () => (hears(body, "where are you?"), callTool("run_program", { code: "long", timeout_seconds: null })),
      (request) => {
        assert.match(lastUser(request), /^Players spoke while you worked\./);
        return callTool("say", { player: "Ada", text: "At the beach.", whisper: true });
      },
      callTool("run_program", { code: "make", timeout_seconds: null }),
      finishIt
    ],
    []
  );
  const { agent, traces } = agentWith(llm, body, { answerBeside: false });
  await runTask(agent);
  assert.match(body.interrupts.find((i) => /spoke/.test(i)) ?? "", /^Ada spoke: "where are you\?"/);
  assert.equal(llm.besideRequests.length, 0);
  assert.equal(traces.some((t) => t.type === "talk_beside" || t.type === "brain_beside"), false);
});

test("the loop's call beside its work: nothing while no tool runs; the calls of the same answer that have not started are answered too", async () => {
  const body = talkingBody(programs(300));
  const said: string[] = [];
  const talk = { pending: () => null, execute: async (name: string, args: unknown) => (said.push(`${name} ${JSON.stringify(args)}`), "said") };
  let besideRequest: LlmRequest | null = null;
  let outcome: BesideOutcome | null = null;
  const brainRef: { brain: Brain | null } = { brain: null };
  const llm: LlmClient = {
    name: "fake:loop",
    complete: async (request) => {
      if (isBeside(request)) {
        besideRequest = { ...request, items: [...request.items] };
        return new FakeLlmClient([callTool("say", { player: "Ada", text: "Hi.", whisper: true })]).complete(request);
      }
      const turn = request.items.filter((i) => i.type === "tool_result").length;
      if (turn === 0) {
        setTimeout(() => void brainRef.brain!.beside(`${besideIntro("run_program")}\n- Ada: "hi"`).then((o) => (outcome = o)), 60);
        return new FakeLlmClient([{ calls: [{ name: "run_program", args: { code: "long", timeout_seconds: null } }, { name: "save_note", args: { text: "a note", tags: [] } }] }]).complete(request);
      }
      return new FakeLlmClient([callTool("finish", { success: false, summary: "enough", criterion_observed: null })]).complete(request);
    }
  };
  const brain = new Brain({ llm, body, goal: GOAL, talk });
  brainRef.brain = brain;
  assert.equal(await brain.beside("x"), null, "no tool runs before the loop does");
  assert.equal(brain.inTool(), null);
  await brain.run();
  await until(() => outcome !== null);
  assert.deepEqual([outcome!.during, outcome!.act, outcome!.calls.map((c) => [c.tool, c.result])], ["run_program", null, [["say", "said"]]]);
  assert.deepEqual(said, ['say {"player":"Ada","text":"Hi.","whisper":true}']);
  const tail = besideRequest!.items.slice(-3);
  assert.deepEqual(tail.map((i) => i.type), ["tool_result", "tool_result", "user"]);
  assert.equal((tail[0] as ToolResultItem).output, besideRunning(0));
  assert.equal((tail[1] as ToolResultItem).output, BESIDE_NOT_STARTED);
  assert.equal(brain.conversation.some((i) => i.type === "tool_result" && (i.output === BESIDE_NOT_STARTED || i.output.startsWith("Still running"))), false, "the loop's own conversation is as it was");
  assert.equal(brain.usage().llmCalls, 3);
});

test("the notes for the task's next turn", () => {
  const outcome: BesideOutcome = { during: "wait_build", calls: [{ tool: "say", arguments: { player: "Ada", text: "Hi." }, result: "said" }], act: null, text: "", ms: 900 };
  assert.equal(
    besideNote("wait_build", ['- Ada (an owner) said in public chat: "hi"'], outcome),
    'While wait_build ran, players spoke to you, and you answered in a call beside your work, which went on. Nothing to answer again:\n- Ada (an owner) said in public chat: "hi"\nWhat you did there:\n- say {"player":"Ada","text":"Hi."}: said'
  );
  assert.equal(
    besideActed("wait_build", { ...outcome, act: "build_stop" }),
    'In a call beside wait_build you did this for these lines already (do not say it twice):\n- say {"player":"Ada","text":"Hi."}: said\nYou then called build_stop there, which did not run: wait_build was ended early for it. Do now what these lines need.'
  );
  assert.equal(besideActed("wait_build", { ...outcome, calls: [], act: "build_stop" }), "In a call beside wait_build you called build_stop there, which did not run: wait_build was ended early for it. Do now what these lines need.");
});
