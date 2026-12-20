// rt7 (the owner, 2026-12-13: no fixed word list decides about a chat line any more): whether a chat answer only
// promised an action is one short call's word; the English words ("i'll", "on my way" ...) are the net. An agent
// that answers in its owner's language said "will do" in German and did nothing.
// Fake body, scripted LLM.
import assert from "node:assert/strict";
import { test } from "node:test";
import "../../core/testing/keepLoop";
import { FakeLlmClient, callTool } from "../llm/fakeClient";
import type { LlmClient, UserItem } from "../llm/types";
import { fakeBody } from "../testing/fakeBody";
import { JUDGE_ANSWER, PROMISE_SYSTEM, judgePromise, promiseMessage, promisedByWords, type PromiseAsk, type PromiseJudge, type PromiseRuling } from "./promise";
import { Talker } from "./talker";

const judged = (promised: boolean, why = "because") => callTool(JUDGE_ANSWER.name, { why, promised });
const ASK: PromiseAsk = { player: "Ada", lines: ["tráeme 3 de hierro, por favor"], said: ["Lo hago."] };

test("the judge's call: a strict tool, the player's lines and the answer, and the model's word over the words both ways", async () => {
  assert.deepEqual(JUDGE_ANSWER.parameters.required, ["why", "promised"]);
  assert.equal(JUDGE_ANSWER.parameters.additionalProperties, false);
  assert.equal(promiseMessage(ASK), ["The player Ada wrote to the agent:", '- "tráeme 3 de hierro, por favor"', "The agent answered:", '- "Lo hago."', "", "Call judge_answer."].join("\n"));
  assert.match(promiseMessage({ ...ASK, lines: [] }), /^The player Ada wrote nothing to the agent \(they hit it\)\.\n/);

  const llm = new FakeLlmClient([judged(true, "it says it will do it"), judged(false, "a refusal")]);
  const spanish = await judgePromise(llm, ASK);
  assert.deepEqual([spanish.promised, spanish.by, spanish.why], [true, "model", "it says it will do it"]);
  assert.equal(promisedByWords(ASK.said), false, "the words knew no Spanish");
  assert.equal(llm.requests[0].system, PROMISE_SYSTEM);
  assert.deepEqual(llm.requests[0].tools.map((t) => t.name), ["judge_answer"]);
  assert.equal((llm.requests[0].items[0] as UserItem).text, promiseMessage(ASK));
  const refusal = { player: "Ada", lines: ["come to me"], said: ["I will not leave the portal now, it is night."] };
  assert.deepEqual([(await judgePromise(llm, refusal)).promised, promisedByWords(refusal.said)], [false, true], "the words took a refusal for a promise");
});

test("the net: the words, and a question at the end is no promise; no model, a spent budget, a call that fails, is late or says nothing leave the answer to them", async () => {
  assert.equal(promisedByWords(["I'll get it."]), true);
  assert.equal(promisedByWords(["On my way"]), true);
  assert.equal(promisedByWords(["I'll bring it. Where are you?"]), false);
  assert.equal(promisedByWords(["I'm at (168, 52, 72)."]), false);
  assert.equal(promisedByWords([]), false);
  const english = { ...ASK, said: ["I'll get it."] };
  assert.deepEqual([(await judgePromise(null, english)).promised, (await judgePromise(null, ASK)).promised, (await judgePromise(null, ASK)).by], [true, false, "rule"]);
  const spent: LlmClient = { name: "fake:spent", limit: () => "the budget is spent", complete: async () => { throw new Error("not asked"); } };
  assert.deepEqual([(await judgePromise(spent, english)).promised, (await judgePromise(spent, english)).kept], [true, "the budget is spent"]);
  const failing: LlmClient = { name: "fake:failing", complete: async () => { throw new Error("503"); } };
  assert.deepEqual([(await judgePromise(failing, english)).promised, (await judgePromise(failing, ASK)).promised, (await judgePromise(failing, ASK)).kept], [true, false, "503"]);
  const late: LlmClient = { name: "fake:late", complete: () => new Promise(() => undefined) };
  const waited = await judgePromise(late, english, { timeoutMs: 30 });
  assert.deepEqual([waited.promised, waited.by], [true, "rule"]);
  assert.match(waited.kept ?? "", /no answer within 30 ms/);
  assert.equal((await judgePromise(new FakeLlmClient([{ text: "Yes." }]), ASK)).kept, "the answer was no judge_answer");
  assert.equal((await judgePromise(new FakeLlmClient([callTool(JUDGE_ANSWER.name, { why: "?" })]), english)).kept, "the answer says neither true nor false");
});

interface Turned {
  requests: number;
  tools: string[][];
  tasks: string[];
  spoken: string[];
  second: string | null;
  traces: Array<Record<string, unknown>>;
}

/** One chat turn of Toby for a line of Ada's (an owner unless `owners` says otherwise), the model's answers scripted. */
async function turn(line: string, answers: ReturnType<typeof callTool>[], judge: PromiseJudge | null, owners: string[] = ["Ada"]): Promise<Turned> {
  const body = fakeBody();
  const spoken: string[] = [];
  body.speak = async (to, text) => {
    spoken.push(text);
    body.addEvent({ type: "said", text, to });
  };
  const llm = new FakeLlmClient(answers);
  const tasks: string[] = [];
  const traces: Array<Record<string, unknown>> = [];
  const talker = new Talker({
    llm,
    body,
    config: { botName: "Toby", owners },
    trace: (type, data) => {
      if (type === "talk_promise") traces.push(data as Record<string, unknown>);
    },
    addTask: (input) => {
      tasks.push(input.goal);
      return { task: { id: "t1", goal: input.goal } as never, added: true };
    },
    order: () => "started",
    facts: () => "At (0, 64, 0). Waiting for a task.",
    ...(judge ? { promiseJudge: judge } : {})
  });
  body.addEvent({ type: "heard", from: "Ada", text: line, whisper: true });
  await talker.answer(talker.poll(), "You are waiting for a task");
  const second = llm.requests[1] ? ((llm.requests[1].items[llm.requests[1].items.length - 1] as UserItem).text ?? null) : null;
  return { requests: llm.requests.length, tools: llm.requests.map((r) => r.tools.map((t) => t.name)), tasks, spoken, second, traces };
}

const say = (text: string) => callTool("say", { player: "Ada", text, whisper: true });
const takeTask = (goal: string) => callTool("take_task", { player: "Ada", goal, urgent: false, team: false });
const ruling = (promised: boolean): PromiseRuling => ({ promised, by: "model", why: "read", ms: 2 });

test("a chat turn with a judge: an answer it calls a promise gets the second call, for the action alone; one it does not is left at its words", async () => {
  const asks: PromiseAsk[] = [];
  const yes: PromiseJudge = async (ask) => {
    asks.push(ask);
    return ruling(true);
  };
  const spanish = await turn("tráeme 3 de hierro, por favor", [say("Lo hago."), takeTask("Bring Ada 3 iron ingots.")], yes);
  assert.equal(spanish.requests, 2);
  assert.deepEqual(asks, [{ player: "Ada", lines: ["tráeme 3 de hierro, por favor"], said: ["Lo hago."] }]);
  assert.match(spanish.second ?? "", /^If Ada asked you to do something, a task or come, follow, wait or give, call take_task or order now: saying you will do it does not do it\./);
  assert.equal(spanish.tools[1].includes("say"), false, "the second call is for an action only");
  assert.deepEqual(spanish.tasks, ["Bring Ada 3 iron ingots."]);
  assert.deepEqual([spanish.traces[0].promised, spanish.traces[0].by, spanish.traces[0].said], [true, "model", ["Lo hago."]]);

  const no: PromiseJudge = async () => ruling(false);
  const refusal = await turn("come to me", [say("I will not leave the portal now, it is night.")], no);
  assert.equal(refusal.requests, 1, "the words would have asked again");
  assert.deepEqual(refusal.traces.map((t) => t.promised), [false]);
});

test("a chat turn with a judge: it is not asked where the answer acted, said nothing, or was not an owner's", async () => {
  const never: PromiseJudge = async () => {
    throw new Error("not asked");
  };
  const acted = await turn("tráeme 3 de hierro, por favor", [{ calls: [{ name: "say", args: { player: "Ada", text: "Lo hago.", whisper: true } }, { name: "take_task", args: { player: "Ada", goal: "Bring Ada 3 iron ingots.", urgent: false, team: false } }] }], never);
  assert.deepEqual([acted.requests, acted.traces.length], [1, 0]);
  const silent = await turn("nice sunset", [{ text: "" }], never);
  assert.deepEqual([silent.requests, silent.traces.length], [1, 0]);
  const stranger = await turn("tráeme 3 de hierro, por favor", [say("I'll think about it.")], never, ["Bob"]);
  assert.deepEqual([stranger.requests, stranger.traces.length], [1, 0]);
});

test("a chat turn: a judge that fails leaves the words; without a judge (BRAIN_ROUTER=rules) the words, as before", async () => {
  const broken: PromiseJudge = async () => {
    throw new Error("the judge is gone");
  };
  const english = await turn("get me 3 iron", [say("I'll get it."), takeTask("Bring Ada 3 iron ingots.")], broken);
  assert.equal(english.requests, 2);
  assert.deepEqual([english.traces[0].promised, english.traces[0].by, english.traces[0].kept], [true, "rule", "the judge is gone"]);
  assert.equal((await turn("tráeme 3 de hierro, por favor", [say("Lo hago.")], broken)).requests, 1);

  const before = await turn("get me 3 iron", [say("I'll get it."), takeTask("Bring Ada 3 iron ingots.")], null);
  assert.deepEqual([before.requests, before.tasks.length, before.traces.length], [2, 1, 0]);
  assert.equal((await turn("where are you?", [say("I'm at (168, 52, 72).")], null)).requests, 1);
  assert.equal((await turn("get me 3 iron", [say("I'll bring it. Where are you?")], null)).requests, 1);
  assert.equal((await turn("tráeme 3 de hierro, por favor", [say("Lo hago.")], null)).requests, 1, "the words knew no Spanish");
});
