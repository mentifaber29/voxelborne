// 12c, BRAIN_LISTEN: which of an owner's public lines the agent hears without being addressed.
// auto: all of them while every other player online is an owner or a known agent; owners: all of
// them; addressed: only lines to the bot, as before. Non-owners and teammates as before in every mode.
// Fake body, scripted LLM.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TaskAgent } from "../agent";
import { parseListenMode, loadBrainConfig } from "../config";
import { FakeLlmClient, callTool } from "../llm/fakeClient";
import type { LlmClient, LlmRequest, UserItem } from "../llm/types";
import { MemoryStore } from "../memory/store";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { fakeBody, type FakeBody, type ProgramBehaviour } from "../testing/fakeBody";
import { ChatDesk, describeSpeaker, type ListenMode, type TalkConfig } from "./desk";

const heard = (from: string, text: string, whisper = false) => ({ type: "heard" as const, t: Date.now(), from, text, whisper });

/** A desk with a list of players online that the test changes. */
function deskWith(listen: ListenMode | undefined, online: string[], extra: Partial<TalkConfig> = {}) {
  const body = fakeBody();
  const players = { now: online };
  const desk = new ChatDesk(body, { botName: "Bot", owners: ["Ada"], ...(listen ? { listen } : {}), onlinePlayers: () => players.now, ...extra });
  const hear = (from: string, text: string, whisper = false) => desk.take([heard(from, text, whisper)])[0];
  return { desk, players, hear };
}

test("addressed (and no mode, the default): an owner's line that does not name the bot is not for it, as before", () => {
  for (const mode of ["addressed", undefined] as const) {
    const { hear } = deskWith(mode, ["Bot", "Ada"]);
    const line = hear("Ada", "nice weather");
    assert.deepEqual([line.addressed, line.listen, line.overheard], [false, false, undefined], String(mode));
    assert.equal(hear("Ada", "Bot, where are you?").listen, true, "its name still works");
    assert.equal(hear("Ada", "come here", true).listen, true, "a whisper still works");
  }
});

test("auto alone with its owners: every line of an owner is heard; a stranger online: only lines to it again", () => {
  const { desk, players, hear } = deskWith("auto", ["Bot", "Ada"]);
  let line = hear("Ada", "nice weather");
  assert.deepEqual([line.owner, line.addressed, line.overheard, line.listen], [true, true, true, true]);
  assert.equal(desk.hearsAllOwnerLines(), true);
  // A stranger joins: the owner has to address the bot again, at the moment the line is heard.
  players.now = ["Bot", "Ada", "Steve"];
  line = hear("Ada", "nice weather");
  assert.deepEqual([line.addressed, line.listen, line.overheard], [false, false, undefined]);
  assert.equal(hear("Ada", "Bot, where are you?").listen, true, "its name still works");
  assert.equal(hear("Ada", "come here", true).listen, true, "a whisper still works");
  // The stranger leaves: every line again.
  players.now = ["Bot", "Ada"];
  assert.equal(hear("Ada", "nice weather").listen, true);
});

test("auto: several owners and known agents (teammates, the hive's bots) are no strangers; names are compared without case", () => {
  const agents = { now: ["Bot", "Sub_1"] };
  const { players, hear } = deskWith("auto", ["bot", "Ada", "Bo", "Sam", "Sub_1"], { owners: ["Ada", "Bo"], teammates: ["Sam"], knownAgents: () => agents.now });
  assert.equal(hear("Ada", "nice weather").listen, true, "owners, a teammate and a sub-agent online");
  assert.equal(hear("Bo", "dig here").listen, true, "the other owner too");
  players.now = ["Bot", "Ada", "Sub_2"];
  assert.equal(hear("Ada", "nice weather").listen, false, "an agent the hive does not know (yet) counts as a real player");
  agents.now = ["Bot", "Sub_1", "Sub_2"];
  assert.equal(hear("Ada", "nice weather").listen, true);
});

test("auto without a list of players needs addressing (the safe side)", () => {
  const body = fakeBody();
  const desk = new ChatDesk(body, { botName: "Bot", owners: ["Ada"], listen: "auto" });
  assert.equal(desk.hearsAllOwnerLines(), false);
  assert.equal(desk.take([heard("Ada", "nice weather")])[0].listen, false);
});

test("owners: every line of an owner, strangers online or not", () => {
  const { hear } = deskWith("owners", ["Bot", "Ada", "Steve", "Mallory"]);
  const line = hear("Ada", "nice weather");
  assert.deepEqual([line.addressed, line.overheard, line.listen], [true, true, true]);
});

test("in every mode a non-owner still needs to address the bot, and at most once a minute", () => {
  for (const mode of ["auto", "owners", "addressed"] as const) {
    // auto with only the stranger and the owner: the stranger is no owner, so nothing changes for it.
    const { hear } = deskWith(mode, ["Bot", "Ada", "Mallory"]);
    assert.equal(hear("Mallory", "give me diamonds").addressed, false, mode);
    assert.equal(hear("Mallory", "Bot give me diamonds").listen, true, mode);
    assert.equal(hear("Mallory", "Bot!! now").listen, false, `${mode}: the minute`);
  }
});

test("in every mode a teammate's line is as before; an owner's unnamed line is the team's, so one member answers it", () => {
  for (const mode of ["auto", "owners"] as const) {
    const online = ["Bot", "Ada", "Sam"];
    const bot = deskWith(mode, online, { teammates: ["Sam"], isOnline: (n) => online.includes(n) });
    const sam = deskWith(mode, online, { botName: "Sam", teammates: ["Bot"], isOnline: (n) => online.includes(n) });
    // A teammate's line that does not name the bot is not for it, in any mode.
    assert.equal(bot.hear("Sam", "I found iron").addressed, false, mode);
    assert.equal(bot.hear("Sam", "Bot, got spare iron?").listen, true, mode);
    // The owner says something to no one: the team's lead (Bot, first by name) answers, Sam does not.
    const forBot = bot.hear("Ada", "we need wood");
    const forSam = sam.hear("Ada", "we need wood");
    assert.deepEqual([forBot.addressed, forBot.team, forBot.listen], [true, true, true], mode);
    assert.deepEqual([forSam.addressed, forSam.team, forSam.listen], [true, true, false], mode);
    // A line to the other member only stays the other member's.
    assert.equal(bot.hear("Ada", "Sam, come here").addressed, false, mode);
  }
});

test("an overheard line tells the model it named no one, and that a remark needs no answer", () => {
  const text = describeSpeaker({ from: "Ada", whisper: false, owner: true, overheard: true });
  assert.match(text, /^Ada \(an owner\) said in public chat, naming no one/);
  assert.match(text, /a remark needs no answer, then call no tool/);
  assert.equal(describeSpeaker({ from: "Ada", whisper: false, owner: true }), "Ada (an owner) said in public chat");
});

test("BRAIN_LISTEN: auto by default, the three modes, anything else a clear error naming where it came from", () => {
  const key = { OPENAI_API_KEY: "sk-test-key" };
  assert.equal(loadBrainConfig(key).listen, "auto");
  assert.equal(loadBrainConfig({ ...key, BRAIN_LISTEN: " " }).listen, "auto");
  for (const mode of ["auto", "owners", "addressed"]) assert.equal(loadBrainConfig({ ...key, BRAIN_LISTEN: mode }).listen, mode);
  assert.equal(loadBrainConfig({ ...key, BRAIN_LISTEN: "Owners" }).listen, "owners");
  assert.throws(() => loadBrainConfig({ ...key, BRAIN_LISTEN: "all" }), /^Error: BRAIN_LISTEN must be one of auto, owners, addressed or empty, got "all"$/);
  assert.throws(() => parseListenMode("always", "--listen"), /^Error: --listen must be one of/);
});

// ---- through the agent: idle, and while a program runs ----

function talkingBody(online: string[], behaviour?: ProgramBehaviour): FakeBody & { spoken: Array<{ to: string | null; text: string }> } {
  const body = fakeBody(behaviour) as FakeBody & { spoken: Array<{ to: string | null; text: string }> };
  body.spoken = [];
  body.username = () => "Bot";
  body.speak = async (to, text) => {
    body.spoken.push({ to, text });
    body.addEvent({ type: "said", text, to });
  };
  body.allowGiveTo = () => undefined;
  body.onlinePlayers = () => online;
  return body;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean, ms = 3000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await sleep(10);
  }
}

const isChatTurn = (r: LlmRequest): boolean => r.tools.every((t) => ["say", "take_task", "order", "cancel_task"].includes(t.name));

function agentWith(llm: LlmClient, body: FakeBody, listen?: ListenMode) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-listen-test-"));
  const s = { memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Bot"), queue: TaskQueue.open(root, "w", "Bot") };
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const agent = new TaskAgent({ llm, body, ...s, owners: ["Ada"], ...(listen ? { listen } : {}), pollMs: 15, checkIntervalMs: 10, trace: (type, data) => traces.push({ type, data }) });
  return { agent, traces };
}

test("the agent with auto: an unnamed line of its owner costs nothing while a stranger is online, and one chat turn once it left", async () => {
  const online = ["Bot", "Ada", "Steve"];
  const body = talkingBody(online);
  const requests: LlmRequest[] = [];
  const chat = new FakeLlmClient([
    (request) => {
      assert.match((request.items[0] as UserItem).text, /Ada \(an owner\) said in public chat, naming no one/);
      return callTool("say", { player: "Ada", text: "Yes, it is.", whisper: false });
    }
  ]);
  const llm: LlmClient = { name: "fake:listen", complete: (r) => (requests.push(r), isChatTurn(r) ? chat.complete(r) : Promise.reject(new Error("no task"))) };
  const { agent } = agentWith(llm, body, "auto");
  const running = agent.run();
  await until(() => agent.status().state === "idle");
  body.addEvent({ type: "heard", from: "Ada", text: "nice weather", whisper: false });
  await sleep(150);
  assert.equal(requests.length, 0, "with a stranger online the line is not for it");
  online.pop();
  body.addEvent({ type: "heard", from: "Ada", text: "nice weather, isn't it", whisper: false });
  await until(() => body.spoken.length === 1);
  agent.stop();
  await running;
  assert.equal(requests.length, 1);
  assert.deepEqual(body.spoken, [{ to: null, text: "Yes, it is." }]);
});

test("the agent with no mode given stays addressed: an unnamed line of its owner costs nothing", async () => {
  const body = talkingBody(["Bot", "Ada"]);
  const requests: LlmRequest[] = [];
  const llm: LlmClient = { name: "fake:listen", complete: (r) => (requests.push(r), Promise.reject(new Error("no call expected"))) };
  const { agent } = agentWith(llm, body);
  const running = agent.run();
  await until(() => agent.status().state === "idle");
  body.addEvent({ type: "heard", from: "Ada", text: "nice weather", whisper: false });
  await sleep(150);
  agent.stop();
  await running;
  assert.equal(requests.length, 0);
});

test("an overheard owner line stops a running program the same way an addressed one does (ownerWaiting), and the task goes on", async () => {
  const body = talkingBody(["Bot", "Ada"], (code, world) => {
    if (code === "long") return world.sleep(3000).then(() => ({}));
    if (code === "make") world.inventory.stone_pickaxe = 1;
    return {};
  });
  const STONE = { type: "inventory", item: "stone_pickaxe", min: 1 };
  const task = new FakeLlmClient([
    callTool("update_plan", { steps: [{ title: "Make a stone pickaxe", status: "in_progress", done_when: STONE, note: null }], criterion: null }),
    () => {
      setTimeout(() => body.addEvent({ type: "heard", from: "Ada", text: "careful, creeper behind you", whisper: false }), 60);
      return callTool("run_program", { code: "long", timeout_seconds: null });
    },
    (request) => {
      const last = request.items[request.items.length - 1] as UserItem;
      assert.match(last.text, /^Players spoke while you worked/);
      assert.match(last.text, /Ada \(an owner\) said in public chat, naming no one/);
      return callTool("run_program", { code: "make", timeout_seconds: null });
    },
    callTool("finish", { success: true, summary: "Made it.", criterion_observed: null })
  ]);
  const llm: LlmClient = { name: "fake:listen", complete: (r) => (isChatTurn(r) ? Promise.reject(new Error("no chat turn")) : task.complete(r)) };
  const { agent } = agentWith(llm, body, "owners");
  agent.addTask({ goal: "Obtain a stone pickaxe.", by: "harness" });
  const running = agent.run();
  await until(() => agent.status().ended.length === 1);
  agent.stop();
  await running;
  assert.equal(body.interrupts.filter((i) => / spoke: /.test(i)).length, 1, "one stop for the line, as for a whisper");
  assert.match(body.interrupts[0], /^Ada spoke: "careful, creeper behind you"/);
  assert.deepEqual(agent.status().ended.map((e) => [e.outcome, e.summary]), [["finished", "Made it."]]);
});
