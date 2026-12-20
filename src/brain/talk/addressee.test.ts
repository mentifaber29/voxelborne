// chat4 (the owner, 2026-12-08): for whom an owner's line is that names a sub-agent. One ruling of the small model
// for the whole team; only the agents it names get the line. "give leo your pickaxe" is the root's, "leo bring
// me a pickaxe" Leo's; before, both got both, and each line cut Leo's running program. The line after, with
// no name in it, is ruled on too: it goes on with the talk before, or it is the leader's.
// Fake body, scripted LLM.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import "../../core/testing/keepLoop";
import { TaskAgent } from "../agent";
import { FakeLlmClient, callTool } from "../llm/fakeClient";
import type { LlmClient, LlmRequest, UserItem } from "../llm/types";
import { MemoryStore } from "../memory/store";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { fakeBody, type FakeBody } from "../testing/fakeBody";
import { ADDRESSEE_SYSTEM, Addressees, FOLLOW_UP_MS, SAY_ADDRESSEE, addresseeMessage, askAddressee, candidates, leaderOf, namedIn, ruleByWords, type AddresseeAgent, type AddresseeRuler } from "./addressee";
import { noteChatLine } from "./chatLine";
import { ChatDesk, type TalkConfig } from "./desk";

const TEAM: AddresseeAgent[] = [
  { name: "Dieter", parent: null, doing: "Obtain one stack of food." },
  { name: "Leo", parent: "Dieter", doing: "Hunt and cook 64 food pieces into the chest." },
  { name: "Sara", parent: "Dieter", doing: "Gather 32 food items." }
];
const says = (names: string[], why = "because") => callTool(SAY_ADDRESSEE.name, { for: names, why });
const heard = (from: string, text: string, whisper = false) => ({ type: "heard" as const, t: Date.now(), from, text, whisper });
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean, ms = 5000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await sleep(10);
  }
}

test("who a line can be for: the agents it names and the leaders of the sub-agents among them", () => {
  assert.deepEqual(namedIn("give leo your pickaxe", ["Dieter", "Leo", "Sara"]), ["Leo"]);
  assert.deepEqual(namedIn("Leonie is coming soon", ["Leo"]), [], "a name inside another word is not the name");
  assert.deepEqual(namedIn("LEO, sara: come here", ["Dieter", "Leo", "Sara"]), ["Leo", "Sara"]);
  assert.equal(leaderOf("Leo", TEAM), "Dieter");
  assert.equal(leaderOf("Dieter", TEAM), "Dieter");
  const deep: AddresseeAgent[] = [...TEAM, { name: "Leo_s1", parent: "Leo", doing: null }];
  assert.equal(leaderOf("Leo_s1", deep), "Dieter", "a sub-agent's sub-agent has the same leader");
  assert.deepEqual(candidates("give leo your pickaxe", TEAM).map((a) => a.name), ["Dieter", "Leo"]);
  assert.deepEqual(candidates("leo and sara, come here", TEAM).map((a) => a.name), ["Dieter", "Leo", "Sara"]);
  // The line after, with no name: the agents of the line before and their leader.
  assert.deepEqual(candidates("ok come here", TEAM, { for: ["Leo"], text: "leo where are you" }).map((a) => a.name), ["Dieter", "Leo"]);
  assert.deepEqual(candidates("ok come here", TEAM).map((a) => a.name), []);
});

test("the rule without the model: a name the line begins or ends with is spoken to; a name inside it is the leader's; no name goes on with the talk", () => {
  const who = (text: string): string[] => ruleByWords(text, TEAM).for;
  assert.deepEqual(who("leo bring me a pickaxe"), ["Leo"]);
  assert.deepEqual(who("bring me a pickaxe, leo"), ["Leo"]);
  assert.deepEqual(who("hey Leo, where are you?"), ["Leo"]);
  assert.deepEqual(who("give leo your pickaxe"), ["Dieter"]);
  assert.deepEqual(who("dieter give leo your pickaxe"), ["Dieter"]);
  assert.deepEqual(who("tell sara she should come back"), ["Dieter"]);
  assert.equal(ruleByWords("give leo your pickaxe", TEAM).by, "rule");
  assert.deepEqual(ruleByWords("ok come here", TEAM, { for: ["Leo"], text: "leo where are you" }).for, ["Leo"], "as the ear had it before: a reply in the talk");
});

test("one ruling: the model is told the line and the agents it can be for; its names are held to them; else the rule decides", async () => {
  const llm = new FakeLlmClient([says(["Dieter"], "the leader is to give")]);
  const ruling = await askAddressee(llm, "Ada", "give leo your pickaxe", TEAM);
  assert.deepEqual([ruling.for, ruling.by, ruling.why], [["Dieter"], "model", "the leader is to give"]);
  const request = llm.requests[0];
  assert.equal(request.system, ADDRESSEE_SYSTEM);
  assert.deepEqual(request.tools, [SAY_ADDRESSEE]);
  assert.equal((request.items[0] as UserItem).text, addresseeMessage("Ada", "give leo your pickaxe", candidates("give leo your pickaxe", TEAM)));
  assert.match((request.items[0] as UserItem).text, /^The line, written by the player Ada: "give leo your pickaxe"\nThe agents it can be for:\n- Dieter: the leader; working on: "Obtain one stack of food\."\n- Leo: a sub-agent of Dieter; working on: /);
  assert.doesNotMatch((request.items[0] as UserItem).text, /Sara/, "an agent the line does not name and that leads nobody named is not asked about");
  // The line after: the model is told the line before and for whom it was.
  const after = new FakeLlmClient([says(["Leo"])]);
  assert.deepEqual((await askAddressee(after, "Ada", "ok come here", TEAM, { before: { for: ["Leo"], text: "leo where are you" } })).for, ["Leo"]);
  assert.match((after.requests[0].items[0] as UserItem).text, /^The line, written by the player Ada: "ok come here"\nThe line names no agent\. Ada's line before it, a moment ago, was for Leo: "leo where are you"\nThe agents it can be for:\n- Dieter: the leader;/);
  // Names in any case; a name that is no agent of the line is dropped; none left: the rule.
  assert.deepEqual((await askAddressee(new FakeLlmClient([says(["leo", "Sara"])]), "Ada", "leo come here", TEAM)).for, ["Leo"]);
  const none = await askAddressee(new FakeLlmClient([says(["Sara"])]), "Ada", "give leo your pickaxe", TEAM);
  assert.deepEqual([none.for, none.by], [["Dieter"], "rule"]);
  assert.match(none.kept ?? "", /none of its names is an agent the line can be for/);
  // No tool call, a failing call, a late one, a spent budget, no model at all: the rule, and something is always decided.
  const text: LlmClient = { name: "fake:text", complete: async () => ({ items: [{ type: "assistant_text", text: "Leo." }], usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 } }) };
  assert.equal((await askAddressee(text, "Ada", "leo come here", TEAM)).by, "rule");
  const failing: LlmClient = { name: "fake:fails", complete: () => Promise.reject(new Error("503")) };
  assert.deepEqual((await askAddressee(failing, "Ada", "leo come here", TEAM)).for, ["Leo"]);
  const late: LlmClient = { name: "fake:late", complete: () => new Promise(() => undefined) };
  const waited = await askAddressee(late, "Ada", "give leo your pickaxe", TEAM, { timeoutMs: 30 });
  assert.deepEqual([waited.for, waited.by], [["Dieter"], "rule"]);
  assert.match(waited.kept ?? "", /no answer within 30 ms/);
  const spent: LlmClient = { name: "fake:spent", complete: () => Promise.reject(new Error("never asked")), limit: () => "the budget is spent" };
  assert.equal((await askAddressee(spent, "Ada", "leo come here", TEAM)).kept, "the budget is spent");
  assert.equal((await askAddressee(null, "Ada", "leo come here", TEAM)).by, "rule");
});

test("the team's rulings: only a line that names a sub-agent in the game is ruled on, and once for all who heard it", async () => {
  const llm = new FakeLlmClient([says(["Leo"]), says(["Dieter"])]);
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  let team = TEAM;
  const rulings = new Addressees({ llm: () => llm, agents: () => team, trace: (type, data) => traces.push({ type, data }) });
  const concerns = (text: string, from = "Ada"): boolean => rulings.concerns({ from, text });
  assert.equal(concerns("leo bring me a pickaxe"), true);
  assert.equal(concerns("dieter, how far along are you"), false, "the root's own name is as before");
  assert.equal(concerns("bring me a pickaxe"), false);
  assert.deepEqual([rulings.subAgent("leo"), rulings.subAgent("Dieter"), rulings.subAgent("Ada")], [true, false, false]);
  // Three agents heard the line: one call, one answer.
  const [a, b, c] = await Promise.all([rulings.rule({ from: "Ada", text: "leo bring me a pickaxe" }), rulings.rule({ from: "ada", text: "leo bring me a pickaxe" }), rulings.rule({ from: "Ada", text: "leo bring me a pickaxe" })]);
  assert.deepEqual([a, b, c], [["Leo"], ["Leo"], ["Leo"]]);
  assert.equal(llm.requests.length, 1);
  assert.deepEqual(await rulings.rule({ from: "Ada", text: "give leo your pickaxe" }), ["Dieter"]);
  assert.equal(llm.requests.length, 2, "another line, another ruling");
  assert.deepEqual(traces.map((t) => [t.type, t.data.for, t.data.by]), [["talk_addressee", ["Leo"], "model"], ["talk_addressee", ["Dieter"], "model"]]);
  assert.deepEqual(traces[0].data.could, ["Dieter", "Leo"]);
  // A sub-agent that left: its name is a word like any other again.
  team = TEAM.filter((a) => a.name !== "Leo");
  assert.equal(concerns("where is leo"), false);
});

test("the line after: with no name in it, it is ruled on while the player's line before was a sub-agent's; a line for the leader ends that", async () => {
  const llm = new FakeLlmClient([says(["Leo"]), says(["Leo"]), says(["Dieter"])]);
  const rulings = new Addressees({ llm: () => llm, agents: () => TEAM, trace: () => undefined });
  const ada = (text: string) => ({ from: "Ada", text });
  assert.equal(rulings.concerns(ada("ok come here")), false, "no talk yet: the root's, as before");
  assert.deepEqual(await rulings.rule(ada("leo where are you")), ["Leo"]);
  assert.deepEqual(rulings.talking(), ["ada"]);
  assert.equal(rulings.concerns(ada("ok come here")), true);
  assert.equal(rulings.concerns({ from: "Steve", text: "ok come here" }), false, "another player's line is not that talk's");
  assert.equal(rulings.concerns(ada("dieter come here")), false, "a line that names the root is the root's");
  assert.equal(rulings.concerns(ada("ok come here"), Date.now() + FOLLOW_UP_MS + 1000), false, "two minutes on, the talk is over");
  assert.deepEqual(await rulings.rule(ada("ok come here")), ["Leo"]);
  assert.match((llm.requests[1].items[0] as UserItem).text, /Ada's line before it, a moment ago, was for Leo: "leo where are you"/);
  assert.equal(rulings.concerns(ada("and bring food along")), true, "the talk goes on");
  // Something else: the leader's, and the lines after it are as before again.
  assert.deepEqual(await rulings.rule(ada("build me a house after that")), ["Dieter"]);
  assert.deepEqual(rulings.talking(), []);
  assert.equal(rulings.concerns(ada("of wood")), false);
});

function deskWith(extra: Partial<TalkConfig> = {}, talking = false) {
  const ruler: AddresseeRuler = {
    concerns: (line) => namedIn(line.text, ["Leo", "Sara"]).length > 0 || (talking && namedIn(line.text, ["Dieter", "Leo", "Sara"]).length === 0),
    subAgent: (name) => ["leo", "sara"].includes(name.toLowerCase()),
    rule: async () => []
  };
  const desk = new ChatDesk(fakeBody(), { botName: "Dieter", owners: [], everyone: true, listen: "auto", onlinePlayers: () => ["Dieter", "Leo", "Sara", "Ada"], knownAgents: () => ["Dieter", "Leo", "Sara"], addressees: ruler, ...extra });
  const hear = (from: string, text: string, whisper = false) => desk.take([heard(from, text, whisper)])[0];
  return { desk, hear };
}

test("the ear: an owner's public line that names a sub-agent is nobody's until its ruling; every other line is as before", () => {
  const root = deskWith().hear;
  let line = root("Ada", "give leo your pickaxe");
  assert.deepEqual([line.owner, line.addressed, line.listen, line.awaitsRuling, line.overheard], [true, false, false, true, undefined], "not overheard by the root");
  const leo = deskWith({ botName: "Leo", listen: "addressed" }).hear;
  line = leo("Ada", "give leo your pickaxe");
  assert.deepEqual([line.addressed, line.listen, line.awaitsRuling], [false, false, true], "not Leo's by its name alone");
  // As before: a line that names no sub-agent, a whisper, an agent's own line, a status line, and a desk with no rulings.
  line = root("Ada", "bring me a pickaxe");
  assert.deepEqual([line.addressed, line.overheard, line.listen, line.awaitsRuling], [true, true, true, undefined]);
  line = leo("Ada", "leo come here", true);
  assert.deepEqual([line.addressed, line.listen, line.awaitsRuling], [true, true, undefined], "a whisper is the one's it was whispered to");
  line = leo("Sara", "leo, where are you");
  assert.deepEqual([line.owner, line.awaitsRuling], [false, undefined], "an agent's line is no owner's and is not ruled on");
  noteChatLine("Dieter", "I am bringing leo the food");
  assert.equal(leo("Dieter", "I am bringing leo the food").awaitsRuling, undefined);
  line = deskWith({ botName: "Leo", listen: "addressed", addressees: undefined }).hear("Ada", "give leo your pickaxe");
  assert.deepEqual([line.addressed, line.listen, line.awaitsRuling], [true, true, undefined], "no rulings (an eval run, an agent alone): by the name");
});

test("the ear after a talk: a sub-agent takes an owner's line with no name only by a ruling; the root, and an agent with no rulings, as a reply as before", () => {
  // Leo answered Ada a moment ago. Her next line names nobody, and no talk of the team's is on (its last line was the leader's).
  const leo = deskWith({ botName: "Leo", listen: "addressed" });
  leo.desk.noteSpoke("Ada", "I'm at the chest", false);
  let line = leo.hear("Ada", "how far along is the food");
  assert.deepEqual([line.addressed, line.listen, line.awaitsRuling], [false, false, undefined], "the leader's, who hears it anyway");
  line = leo.hear("Ada", "dieter come here");
  assert.deepEqual([line.addressed, line.listen], [false, false], "a line that names another agent is no reply to this one");
  // With the talk on, the line waits for its ruling.
  const talking = deskWith({ botName: "Leo", listen: "addressed" }, true);
  talking.desk.noteSpoke("Ada", "I'm at the chest", false);
  assert.equal(talking.hear("Ada", "ok come here").awaitsRuling, true);
  // The root in a talk of its own: a reply, as before.
  const root = deskWith({ listen: "addressed" });
  root.desk.noteSpoke("Ada", "be right there", false);
  line = root.hear("Ada", "ok hurry up");
  assert.deepEqual([line.addressed, line.listen], [true, true]);
  // No rulings at all: as before chat4.
  const alone = deskWith({ botName: "Leo", listen: "addressed", addressees: undefined });
  alone.desk.noteSpoke("Ada", "I'm at the chest", false);
  assert.equal(alone.hear("Ada", "ok come here").listen, true);
});

// ---- through two agents of one team ----

type Talking = FakeBody & { spoken: Array<{ to: string | null; text: string }> };
function talkingBody(name: string, online: string[]): Talking {
  const body = fakeBody() as Talking;
  body.spoken = [];
  body.username = () => name;
  body.speak = async (to, text) => {
    body.spoken.push({ to, text });
    body.addEvent({ type: "said", text, to });
  };
  body.onlinePlayers = () => online;
  return body;
}

const isChatTurn = (r: LlmRequest): boolean => r.tools.every((t) => ["say", "take_task", "order", "cancel_task"].includes(t.name));
const isRuling = (r: LlmRequest): boolean => r.system === ADDRESSEE_SYSTEM;

test("two agents hear the owner's lines: the one each ruling names answers, the other never has the line; a ruling that fails is the rule's", async () => {
  const online = ["Dieter", "Leo", "Ada"];
  const bodies = { Dieter: talkingBody("Dieter", online), Leo: talkingBody("Leo", online) };
  const turns: Array<{ who: string; text: string }> = [];
  const rulings: string[] = [];
  let verdict: string[] | Error = ["Dieter"];
  const llmFor = (who: "Dieter" | "Leo"): LlmClient => ({
    name: "fake:chat4",
    complete: async (r) => {
      if (isRuling(r)) {
        rulings.push((r.items[0] as UserItem).text);
        if (verdict instanceof Error) throw verdict;
        return new FakeLlmClient([says(verdict)]).complete(r);
      }
      if (!isChatTurn(r)) throw new Error("no task turn in this test");
      turns.push({ who, text: (r.items[0] as UserItem).text });
      return new FakeLlmClient([callTool("say", { player: "Ada", text: `${who} here.`, whisper: false })]).complete(r);
    }
  });
  const team: AddresseeAgent[] = [
    { name: "Dieter", parent: null, doing: null },
    { name: "Leo", parent: "Dieter", doing: null }
  ];
  const traces: Array<{ who: string; type: string; data: Record<string, unknown> }> = [];
  const addressees = new Addressees({ llm: () => llmFor("Dieter"), agents: () => team, trace: (type, data) => traces.push({ who: "team", type, data }) });
  const make = (who: "Dieter" | "Leo"): TaskAgent => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-chat4-test-"));
    const s = { memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", who), queue: TaskQueue.open(root, "w", who) };
    return new TaskAgent({ llm: llmFor(who), body: bodies[who], ...s, owners: [], everyone: true, listen: who === "Dieter" ? "auto" : "addressed", knownAgents: () => ["Dieter", "Leo"], addressees, pollMs: 15, checkIntervalMs: 10, trace: (type, data) => traces.push({ who, type, data }) });
  };
  const agents = [make("Dieter"), make("Leo")];
  const running = agents.map((a) => a.run());
  const say = (text: string): void => {
    for (const body of Object.values(bodies)) body.addEvent({ type: "heard", from: "Ada", text, whisper: false });
  };
  /** The line said, and who had a turn for it once every agent had time to (a second answer would show). */
  const answered = async (text: string): Promise<string[]> => {
    const from = turns.length;
    say(text);
    await until(() => turns.length > from);
    await sleep(150);
    return turns.slice(from).map((t) => t.who);
  };
  // Whatever fails below, the agents end: a test that leaves them running never ends itself.
  try {
    await until(() => agents.every((a) => a.status().state === "idle"));

    assert.deepEqual(await answered("give leo your pickaxe"), ["Dieter"], "the root alone");
    assert.match(turns[0].text, /Ada \(an owner\) said in public chat: "give leo your pickaxe"/);
    assert.equal(rulings.length, 1, "one ruling for both");
    assert.deepEqual(bodies.Leo.spoken, []);

    verdict = ["Leo"];
    assert.deepEqual(await answered("leo bring me a pickaxe"), ["Leo"], "Leo alone, though the root hears every line of the owner");
    assert.equal(rulings.length, 2);

    // The line after, with no name: ruled on with the line before; Leo's talk goes on, and the root stays out of it.
    assert.deepEqual(await answered("ok and where are you right now"), ["Leo"]);
    assert.equal(rulings.length, 3);
    assert.match(rulings[2], /Ada's line before it, a moment ago, was for Leo: "leo bring me a pickaxe"/);

    // The model is away: the rule. The name inside the line: the root's, and Leo's talk is over.
    verdict = new Error("503");
    assert.deepEqual(await answered("take the food from leo and keep it"), ["Dieter"]);

    // A line that names nobody now: no ruling; the root's, and not Leo's as a reply in his talk of before.
    assert.deepEqual(await answered("how far along are you with the food"), ["Dieter"]);
    assert.equal(rulings.length, 4);
  } finally {
    for (const a of agents) a.stop();
    await Promise.all(running);
  }
  const ruled = traces.filter((t) => t.type === "talk_ruled" && t.data.text === "give leo your pickaxe").map((t) => [t.who, t.data.mine]);
  assert.deepEqual(ruled.sort(), [["Dieter", true], ["Leo", false]]);
  assert.deepEqual(traces.filter((t) => t.type === "talk_addressee").map((t) => [t.data.for, t.data.by]), [[["Dieter"], "model"], [["Leo"], "model"], [["Leo"], "model"], [["Dieter"], "rule"]]);
});
