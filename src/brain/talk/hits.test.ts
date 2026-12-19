// pvp1 (the owner, 2026-12-08): a real player's hit on the brain's side: the body's "struck" event becomes that
// player's line in the agent's ear, answered where a spoken line is (a chat turn while it waits, a call beside the
// work while a tool runs), with regard_player to overrule the body's count. Off (an eval run): no line, no tool.
// Fake body, scripted LLM.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TaskAgent, type TaskAgentOptions } from "../agent";
import { FakeLlmClient, callTool, type FakeTurn } from "../llm/fakeClient";
import type { LlmClient, LlmRequest } from "../llm/types";
import { MemoryStore } from "../memory/store";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { FOE_RULES } from "../../body/playerFoe";
import { fakeBody, type FakeBody, type ProgramBehaviour } from "../testing/fakeBody";
import { ChatDesk, describeSpeaker } from "./desk";
import { HIT_CALL_EVERY_MS, HIT_GUIDE, HIT_MARK, hitLanguage, playerHitsSetting, struckLine } from "./hits";
import { REGARD_PLAYER, TALK_TOOLS, TALK_TOOL_NAMES } from "./tools";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean, ms = 5000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await sleep(10);
  }
}

type Watched = FakeBody & { spoken: Array<{ to: string | null; text: string }>; regarded: Array<{ player: string; as: string; minutes: number | null }>; watched: Array<(name: string) => boolean> };
/** A body that can speak; with `watch` it has the watch of players' hits (brainBody.ts watchPlayers, regardPlayer, playerFoes). */
function body(watch: boolean, behaviour?: ProgramBehaviour): Watched {
  const b = fakeBody(behaviour) as Watched;
  b.spoken = [];
  b.regarded = [];
  b.watched = [];
  b.username = () => "Bot";
  b.speak = async (to, text) => {
    b.spoken.push({ to, text });
    b.addEvent({ type: "said", text, to });
  };
  if (watch) {
    b.watchPlayers = (isAgent) => void b.watched.push(isAgent);
    b.regardPlayer = (player, as, minutes) => {
      b.regarded.push({ player, as, minutes });
      return `${player} is ${as === "foe" ? "a foe" : "no foe any more"}.`;
    };
    b.playerFoes = () => b.regarded.filter((r) => r.as === "foe").map((r) => ({ player: r.player, msLeft: 4 * 60_000 }));
  }
  return b;
}

const struck = (by: string, hits: number, foe = false, became = false) => ({ type: "struck" as const, by, hits, foe, became, minutes: foe ? 5 : 0, health: 20 - hits });
const lastUser = (r: LlmRequest): string => {
  const last = r.items[r.items.length - 1];
  return last.type === "user" ? last.text : "";
};

/** Every request kept, with the items as they were when asked. */
function recording(turns: FakeTurn[]): LlmClient & { requests: LlmRequest[] } {
  const client = new FakeLlmClient(turns);
  const requests: LlmRequest[] = [];
  return { name: "fake:hits", requests, complete: (request) => (requests.push({ ...request, items: [...request.items] }), client.complete(request)) };
}

function agentWith(llm: LlmClient, b: FakeBody, extra: Partial<TaskAgentOptions> = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-hits-test-"));
  const s = { memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Bot"), queue: TaskQueue.open(root, "w", "Bot") };
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const agent = new TaskAgent({ llm, body: b, ...s, owners: ["Ada"], answerBeside: true, playerHits: true, pollMs: 15, checkIntervalMs: 10, trace: (type, data) => traces.push({ type, data }), ...extra });
  return { agent, traces, ...s };
}

test("the setting: on or off, the caller's fallback when unset, a wrong value refused", () => {
  assert.equal(playerHitsSetting({}, true), true);
  assert.equal(playerHitsSetting({}, false), false);
  assert.equal(playerHitsSetting({ BRAIN_PLAYER_HITS: "off" }, true), false);
  assert.equal(playerHitsSetting({ BRAIN_PLAYER_HITS: " ON " }, false), true);
  assert.throws(() => playerHitsSetting({ BRAIN_PLAYER_HITS: "maybe" }, true), /BRAIN_PLAYER_HITS must be on or off/);
});

test("the ear: a hit is that player's line, worth a call at the first hit and at the one that makes a foe; never an agent's; nothing with the setting off", () => {
  const b = fakeBody();
  const off = new ChatDesk(b, { botName: "Bot", owners: ["Ada"] });
  assert.deepEqual(off.take([{ t: 1, ...struck("Ada", 1) }], 1_000), [], "off: no line");

  const desk = new ChatDesk(b, { botName: "Bot", owners: ["Ada"], knownAgents: () => ["Leo"], playerHits: true });
  const t0 = 100_000;
  const [first] = desk.take([{ t: t0, ...struck("Ada", 1) }], t0);
  assert.deepEqual({ from: first.from, owner: first.owner, addressed: first.addressed, listen: first.listen, hit: first.hit, whisper: first.whisper }, { from: "Ada", owner: true, addressed: true, listen: true, hit: { hits: 1, foe: false }, whisper: false });
  assert.equal(first.text, struckLine(struck("Ada", 1)));
  assert.match(first.text, /^the player Ada hit you \(its first hit in the last half minute\), health 19\/20; no foe: your body strikes back once when it can, and goes on$/);
  assert.equal(describeSpeaker(first), "Ada (an owner) said nothing and hit you; your body's account");
  // The next two within 20 s: told, not worth a call.
  const [second] = desk.take([{ t: t0 + 2_000, ...struck("Ada", 2) }], t0 + 2_000);
  assert.equal(second.listen, false);
  // The one that makes a foe: worth a call whenever it comes.
  const [fourth] = desk.take([{ t: t0 + 4_000, ...struck("Ada", 4, true, true) }], t0 + 4_000);
  assert.equal(fourth.listen, true);
  assert.match(fourth.text, /4 hits in the last half minute.*your body treats Ada as a foe for the next 5 minutes from now on/);
  // A foe's further hits are the body's fight: no call, however long after.
  const [fifth] = desk.take([{ t: t0 + 60_000, ...struck("Ada", 1, true, false) }], t0 + 60_000);
  assert.equal(fifth.listen, false);
  // No foe any more, 20 s after the last call: a call again.
  const [later] = desk.take([{ t: t0 + 4_000 + HIT_CALL_EVERY_MS, ...struck("Ada", 1) }], t0 + 4_000 + HIT_CALL_EVERY_MS);
  assert.equal(later.listen, true);
  // A stranger's hit is a line too (not an owner); an agent's is none.
  const [stranger] = desk.take([{ t: t0, ...struck("Mallory", 1) }], t0);
  assert.deepEqual([stranger.owner, stranger.listen], [false, true]);
  assert.equal(describeSpeaker(stranger), "Mallory (NOT an owner) said nothing and hit you; your body's account");
  assert.deepEqual(desk.take([{ t: t0, ...struck("Leo", 3) }], t0), []);
  assert.deepEqual(desk.take([{ t: t0, ...struck("Bot", 1) }], t0), []);
  // In the conversation kept: the calls' hits as a mark, no words.
  assert.deepEqual(desk.conversation("Ada").map((l) => [l.text, l.hit]), [[HIT_MARK, true], [HIT_MARK, true], [HIT_MARK, true]]);
});

test("the tools: regard_player only for an agent whose body watches hits; a task's context and a chat turn without it are as before", async () => {
  assert.equal(TALK_TOOL_NAMES.has("regard_player"), true);
  // What the model is told of the body's count is the body's count (src/body/playerFoe.ts FOE_RULES).
  assert.deepEqual(FOE_RULES, { hits: 4, withinMs: 30_000, foeMs: 5 * 60_000 });
  for (const text of [HIT_GUIDE, REGARD_PLAYER.description]) assert.match(text, /whose hits come thick \(4 within half a minute\) (is|as) a foe (to it )?for five minutes/);
  assert.equal(TALK_TOOLS.includes(REGARD_PLAYER), false, "not among the talking tools every context has");
  // Off: the body is not asked to watch, a struck event is no line, no model call.
  const quiet = body(true);
  const llmOff = recording([]);
  const off = agentWith(llmOff, quiet, { playerHits: false });
  const runningOff = off.agent.run();
  quiet.addEvent(struck("Ada", 1));
  await sleep(120);
  off.agent.stop();
  await runningOff;
  assert.equal(quiet.watched.length, 0);
  assert.equal(llmOff.requests.length, 0);
  // On, but a body that cannot watch (an eval's fake, a mirror): the same.
  const plain = body(false);
  const llmPlain = recording([]);
  const noWatch = agentWith(llmPlain, plain);
  const runningPlain = noWatch.agent.run();
  plain.addEvent(struck("Ada", 1));
  await sleep(120);
  noWatch.agent.stop();
  await runningPlain;
  assert.equal(llmPlain.requests.length, 0);
});

test("while it waits: a hit gets a chat turn with what the body made of it; the model says a line and may call regard_player", async () => {
  const b = body(true);
  const llm = recording([{ calls: [{ name: "say", args: { player: "Ada", text: "¡Eh, para ya!", whisper: false } }, { name: "regard_player", args: { player: "Ada", as: "friend", minutes: null } }] }]);
  const { agent, traces } = agentWith(llm, b, { knownAgents: () => ["Leo"], chat: { language: { note: () => undefined, words: () => "constrúyeme una casa, por favor", lines: () => ["constrúyeme una casa, por favor"] } } as never });
  // The body was told who is an agent.
  assert.equal(b.watched.length, 1);
  assert.deepEqual(["Bot", "Leo", "Ada"].map((n) => b.watched[0](n)), [true, true, false]);
  const running = agent.run();
  try {
    await sleep(40);
    b.addEvent(struck("Ada", 1));
    await until(() => b.regarded.length === 1);
  } finally {
    agent.stop();
    await running;
  }
  assert.equal(llm.requests.length, 1, "one call: words and an action, no second");
  const message = lastUser(llm.requests[0]);
  assert.match(message, /^You have no task now and wait for one\. A player hit you\./);
  assert.ok(message.includes(`- Ada (an owner) said nothing and hit you; your body's account: ${JSON.stringify(struckLine(struck("Ada", 1)))}`));
  // What a hit is; and, Ada having written nothing, the language of the owners' latest words.
  assert.ok(message.includes(`${HIT_GUIDE}\n${hitLanguage("Ada", "constrúyeme una casa, por favor")}\n`));
  assert.equal(hitLanguage("Ada", "constrúyeme una casa, por favor"), 'Ada wrote nothing to you. Say your line in the language of the latest words a player wrote to you and your team: "constrúyeme una casa, por favor".');
  assert.deepEqual(llm.requests[0].tools.map((t) => t.name), ["say", "take_task", "order", "cancel_task", "regard_player"]);
  assert.deepEqual(b.spoken, [{ to: null, text: "¡Eh, para ya!" }]);
  assert.deepEqual(b.regarded, [{ player: "Ada", as: "friend", minutes: null }]);
  const tools = traces.filter((t) => t.type === "talk_tool").map((t) => [t.data.tool, t.data.result]);
  assert.deepEqual(tools[1], ["regard_player", "Ada is no foe any more."]);
});

test("regard_player: refused for an agent and for a wrong word; the foes stand in the facts", async () => {
  const b = body(true);
  const llm = recording([
    { calls: [{ name: "regard_player", args: { player: "Leo", as: "foe", minutes: null } }, { name: "regard_player", args: { player: "Ada", as: "enemy", minutes: null } }, { name: "regard_player", args: { player: "Ada", as: "foe", minutes: 10 } }] },
    // The second call of that turn (a tool returned an error): nothing more.
    { calls: [] },
    // The turn for the hit that makes a foe.
    { calls: [] }
  ]);
  const { agent, traces } = agentWith(llm, b, { knownAgents: () => ["Leo"], chat: { language: { note: () => undefined, words: () => "constrúyeme una casa, por favor", lines: () => ["constrúyeme una casa, por favor"] } } as never });
  const running = agent.run();
  try {
    await sleep(40);
    // Ada wrote to it before (a line it does not answer: not addressed, with a second player online).
    b.addEvent({ type: "heard", from: "Ada", text: "hola tú", whisper: false });
    await sleep(40);
    b.addEvent(struck("Ada", 1));
    await until(() => b.regarded.length === 1);
    await until(() => llm.requests.length === 2);
    await sleep(40);
    // The hit that makes a foe is a turn of its own; its facts name the foe.
    b.addEvent(struck("Ada", 4, true, true));
    await until(() => llm.requests.length >= 3);
  } finally {
    agent.stop();
    await running;
  }
  assert.ok(lastUser(llm.requests[0]).includes(HIT_GUIDE));
  assert.doesNotMatch(lastUser(llm.requests[0]), /wrote nothing to you/, "its own words tell the language");
  const results = traces.filter((t) => t.type === "talk_tool").map((t) => String(t.data.result));
  assert.match(results[0], /^error: Leo is an agent like you, never a foe\.$/);
  assert.match(results[1], /^error: as must be foe or friend\.$/);
  assert.equal(results[2], "Ada is a foe.");
  assert.deepEqual(b.regarded, [{ player: "Ada", as: "foe", minutes: 10 }]);
  assert.match(lastUser(llm.requests[llm.requests.length - 1]), /- players your body treats as foes now \(they hit you; it fights them when at hand, by itself\): Ada \(4 more minutes\)/);
});

const STONE = { type: "inventory", item: "stone_pickaxe", min: 1 };
const planStone = callTool("update_plan", { steps: [{ title: "Make a stone pickaxe", status: "in_progress", done_when: STONE, note: null }], criterion: null });
const programs = (ms: number): ProgramBehaviour => (code, world) => {
  if (code === "long") return world.sleep(ms).then(() => ({}));
  if (code === "make") world.inventory.stone_pickaxe = 1;
  return {};
};

test("while a program runs: the hit is answered in a call beside it, the program is not cut, and the task's next turn gets a note; the owner's language is not taken from it", async () => {
  const b = body(true, programs(500));
  const noted: string[] = [];
  const besideClient = new FakeLlmClient([callTool("say", { player: "Ada", text: "Ouch! Stop that.", whisper: false })]);
  const taskClient = recording([planStone, callTool("run_program", { code: "long", timeout_seconds: null }), callTool("run_program", { code: "make", timeout_seconds: null }), callTool("finish", { success: true, summary: "Made it.", criterion_observed: null })]);
  const besideRequests: LlmRequest[] = [];
  const llm: LlmClient = {
    name: "fake:hits",
    complete: (request) => {
      if (!lastUser(request).startsWith("A player hit you while your work runs.")) return taskClient.complete(request);
      besideRequests.push({ ...request, items: [...request.items] });
      return besideClient.complete(request);
    }
  };
  const { agent, traces } = agentWith(llm, b, { chat: { language: { note: (text: string) => void noted.push(text), words: () => null, lines: () => [] } } as never });
  agent.addTask({ goal: "Obtain a stone pickaxe.", by: "harness" });
  const running = agent.run();
  setTimeout(() => b.addEvent(struck("Ada", 1)), 120);
  try {
    await until(() => agent.status().ended.length === 1);
  } finally {
    agent.stop();
    await running;
  }
  const [beside] = besideRequests;
  assert.ok(beside, "a call beside the program");
  assert.match(lastUser(beside), /^A player hit you while your work runs\. This is a call beside it: run_program is still running/);
  assert.ok(lastUser(beside).includes(HIT_GUIDE));
  assert.ok(lastUser(beside).includes("take_task, order and cancel_task (and regard_player) work here as ever"));
  assert.ok(beside.tools.some((t) => t.name === "regard_player"), "the task's tools have it");
  assert.deepEqual(b.spoken.map((s) => s.text), ["Ouch! Stop that."]);
  assert.deepEqual(b.interrupts.filter((i) => /hit you|spoke/.test(i)), [], "the program went on");
  assert.equal(traces.find((t) => t.type === "talk_beside")?.data.end, "answered");
  const next = taskClient.requests[2];
  assert.match(next.items.map((i) => (i.type === "user" ? i.text : "")).join("\n"), /While run_program ran, players spoke to you, and you answered in a call beside your work/);
  assert.deepEqual(noted, [], "a hit's account is no word of the owner's");
});
