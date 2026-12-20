// chat2: the agent's personality in everything it says in chat, and the language it is spoken to in.
// The switch (BRAIN_PERSONALITY) and which profile an agent has; a chat turn's message with and
// without a profile; the status line's field; the lines the code writes, put into the voice by one
// short call, kept as written for another agent and when the call fails. Scripted LLM, fake body.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";
import "../../core/testing/keepLoop";
import { TaskAgent } from "../agent";
import { FakeLlmClient, callTool, type FakeTurn } from "../llm/fakeClient";
import type { LlmClient, LlmRequest, UserItem } from "../llm/types";
import { PROFILE_HEAD } from "../memory/digest";
import { MemoryStore, defaultProfile, shippedProfile } from "../memory/store";
import { PERSONALITY_ENV, personality, personalitySetting, setPersonality } from "../personality";
import { SYSTEM_PROMPT } from "../prompt";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { fakeBody, type FakeBody, type ProgramBehaviour } from "../testing/fakeBody";
import { TOOLS } from "../tools";
import { ChatLanguage, fieldDescription, withChatLine } from "./chatLine";
import { CODE_LINE } from "./desk";
import { Talker } from "./talker";
import { CANCEL_TASK, ORDER, ORDER_SEAT, TALK_TOOLS } from "./tools";
import { CALL_OFF } from "./beside";
import { SAY_LINE, VOICE_SYSTEM, Voice, talkVoice, taskVoice } from "./voice";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean, ms = 3000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await sleep(10);
  }
}

afterEach(() => setPersonality(null));

const PROFILE = "You are Bot, dry and brief. In chat you write like a player among friends.";

type Spoken = Array<{ to: string | null; text: string }>;
function talkingBody(behaviour?: ProgramBehaviour): FakeBody & { spoken: Spoken } {
  const body = fakeBody(behaviour) as FakeBody & { spoken: Spoken };
  body.spoken = [];
  body.username = () => "Bot";
  body.speak = async (to, text) => {
    body.spoken.push({ to, text });
    body.addEvent({ type: "said", text, to });
  };
  body.allowGiveTo = () => undefined;
  return body;
}

const isVoice = (r: LlmRequest): boolean => r.tools.length === 1 && r.tools[0].name === SAY_LINE.name;
const isChatTurn = (r: LlmRequest): boolean => r.tools.every((t) => ["say", "take_task", "order", "cancel_task"].includes(t.name));
const goalOf = (r: LlmRequest): string => /^Goal: (.*)$/m.exec((r.items[0] as UserItem).text)?.[1] ?? "";
const textOf = (r: LlmRequest): string => (r.items[0] as UserItem).text;

/** Chat turns, voice calls and task contexts, each scripted on its own; every request kept by kind. */
function scripted(chat: FakeTurn[], voice: FakeTurn[], tasks: Record<string, FakeTurn[]> = {}): LlmClient & { chatRequests: LlmRequest[]; voiceRequests: LlmRequest[]; taskRequests: LlmRequest[] } {
  const chatClient = new FakeLlmClient(chat);
  const voiceClient = new FakeLlmClient(voice);
  const taskClients = Object.fromEntries(Object.entries(tasks).map(([goal, turns]) => [goal, new FakeLlmClient(turns)]));
  const chatRequests: LlmRequest[] = [];
  const voiceRequests: LlmRequest[] = [];
  const taskRequests: LlmRequest[] = [];
  return {
    name: "fake:voice",
    chatRequests,
    voiceRequests,
    taskRequests,
    complete: (request) => {
      if (isVoice(request)) {
        voiceRequests.push(request);
        return voiceClient.complete(request);
      }
      if (isChatTurn(request)) {
        chatRequests.push(request);
        return chatClient.complete(request);
      }
      taskRequests.push(request);
      const client = taskClients[goalOf(request)];
      if (!client) throw new Error(`no script for "${goalOf(request)}"`);
      return client.complete(request);
    }
  };
}

/** An agent "Bot" with its own files; `profile` is written into its profile.md as its owner would. */
function agentWith(llm: LlmClient, body: FakeBody, owners: string[], profile: string | null, extra: Partial<ConstructorParameters<typeof TaskAgent>[0]> = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-voice-test-"));
  const s = { memory: MemoryStore.forAgent(root, "w", "Bot", false), tasks: TaskStore.open(root, "w", "Bot"), queue: TaskQueue.open(root, "w", "Bot") };
  if (profile !== null) fs.writeFileSync(s.memory.files!.profile, `# Profile of Bot\n\n${profile}\n`);
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const agent = new TaskAgent({ llm, body, ...s, owners, pollMs: 15, checkIntervalMs: 10, trace: (type, data) => traces.push({ type, data }), ...extra });
  return { agent, traces, ...s };
}

const STONE = { type: "inventory", item: "stone_pickaxe", min: 1 };
const planStone = callTool("update_plan", { steps: [{ title: "Make a stone pickaxe", status: "in_progress", done_when: STONE, note: null }], criterion: null });
const stoneTask = { "Obtain a stone pickaxe.": [planStone, callTool("run_program", { code: "make", timeout_seconds: null }), callTool("finish", { success: true, summary: "Made one from cobblestone.", criterion_observed: null })] };
const makes: ProgramBehaviour = (code, world) => {
  if (code === "make") world.inventory.stone_pickaxe = 1;
  return {};
};

test("BRAIN_PERSONALITY: on or off, the caller's fallback when unset, nothing else; the process's setting is what was said last", () => {
  assert.equal(personalitySetting({}, "on"), "on");
  assert.equal(personalitySetting({}, "off"), "off");
  assert.equal(personalitySetting({ [PERSONALITY_ENV]: "off" }, "on"), "off");
  assert.equal(personalitySetting({ [PERSONALITY_ENV]: " ON " }, "off"), "on");
  assert.throws(() => personalitySetting({ [PERSONALITY_ENV]: "german" }, "on"), /BRAIN_PERSONALITY must be on or off/);
  assert.equal(personality(), null, "nothing said: as before chat2");
  setPersonality("off");
  assert.equal(personality(), "off");
});

test("which profile: the owner's own, else the name's, else with the setting on the default one; off, none at all; unset, as before chat2", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-voice-test-"));
  const named = MemoryStore.forAgent(root, "w", "Dieter", false);
  const nameless = MemoryStore.forAgent(root, "w", "Zed_s1", false);
  const owned = MemoryStore.forAgent(root, "w", "Ada", false);
  fs.writeFileSync(owned.files!.profile, "# Profile of Ada\n\nYou are Ada, the team's miner.\n");

  // Unset (a unit test, a tool): as before chat2.
  assert.match(named.profile(), /^You are Dieter/);
  assert.equal(nameless.profile(), "");
  assert.equal(owned.profile(), "You are Ada, the team's miner.");

  setPersonality("on");
  assert.match(named.profile(), /^You are Dieter/, "the name's file before the default");
  assert.match(nameless.profile(), /^You are Zed_s1, /, "the default profile, with the agent's name");
  assert.doesNotMatch(nameless.profile(), /\{name\}/);
  assert.equal(owned.profile(), "You are Ada, the team's miner.", "the owner's words win");

  setPersonality("off");
  for (const store of [named, nameless, owned]) assert.equal(store.profile(), "", "an eval run: no profile, whatever the name or the file");
});

test("the shipped profiles: none sets a language (the language is the one the agent is spoken to in); the default is no agent's name", () => {
  const dir = path.resolve(__dirname, "..", "..", "..", "profiles");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".md") && f !== "README.md");
  assert.ok(files.includes("_default.md"));
  for (const file of files) assert.doesNotMatch(fs.readFileSync(path.join(dir, file), "utf8"), /write English|Always write/i, file);
  assert.equal(shippedProfile("_default"), "", "not a profile by name");
  assert.match(defaultProfile("Alex"), /^You are Alex, /);
  // BRAIN_PROFILES_DIR without a default of its own: the repository's.
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "mc-voice-profiles-"));
  assert.match(defaultProfile("Alex", { BRAIN_PROFILES_DIR: empty }), /^You are Alex, /);
  fs.writeFileSync(path.join(empty, "_default.md"), "# Default\n\nYou are {name}, a pirate.\n");
  assert.equal(defaultProfile("Alex", { BRAIN_PROFILES_DIR: empty }), "You are Alex, a pirate.");
});

test("the status line's field: without a profile word for word as before; with one, the profile's way of writing and no example of a report", () => {
  assert.equal(
    fieldDescription("step", null),
    'One short line in the language of your task\'s goal, said in public chat in your name for the other players on the server: what this program does, in plain words, e.g. "I am looking around." or "I am looking for 5 gold." No code, arguments or times; at most 120 characters. null when it would repeat your last line. This line alone follows that language: it does not change the language of anything else you write.'
  );
  assert.equal(fieldDescription("plan", "sigue, por favor"), fieldDescription("plan", "sigue, por favor", false));
  for (const kind of ["plan", "step"] as const) {
    const voiced = fieldDescription(kind, "tráeme madera, por favor", true);
    assert.match(voiced, /the language of your owner's latest words to you \("tráeme madera, por favor"\)/, "the language still follows the owner");
    assert.match(voiced, /the way your profile has you write in chat/);
    assert.doesNotMatch(voiced, /I am looking|My plan:/);
    assert.match(voiced, /This line alone follows that language/);
  }
  const plain = withChatLine([...TOOLS, ...TALK_TOOLS], null);
  const voiced = withChatLine([...TOOLS, ...TALK_TOOLS], null, true);
  const chatOf = (tools: typeof plain, name: string): string => ((tools.find((t) => t.name === name)!.parameters as { properties: Record<string, { description: string }> }).properties.chat.description);
  assert.deepEqual(withChatLine([...TOOLS, ...TALK_TOOLS], null, false), plain);
  assert.notEqual(chatOf(voiced, "run_program"), chatOf(plain, "run_program"));
  // Nothing but the field's description differs.
  const strip = (tools: typeof plain): unknown => JSON.parse(JSON.stringify(tools, (key, value: unknown) => (key === "chat" ? undefined : value)));
  assert.deepEqual(strip(voiced), strip(plain));
});

test("the texts: nothing without a profile; with one, who the agent is and the player's language", () => {
  assert.equal(talkVoice("", "Ada"), "");
  assert.equal(taskVoice(""), "");
  const text = talkVoice(PROFILE, "Ada");
  assert.ok(text.startsWith(`${PROFILE_HEAD}\n${PROFILE}\n`));
  assert.match(text, /in the language Ada wrote to you in/);
  assert.match(taskVoice(PROFILE), /in the language they wrote to you in/);
});

test("no profile: a chat turn, the ack and the report are exactly as before, and no voice call is made", async () => {
  const body = talkingBody(makes);
  const llm = scripted([callTool("take_task", { player: "Ada", goal: "Obtain a stone pickaxe.", urgent: false })], [], stoneTask);
  const { agent } = agentWith(llm, body, ["Ada"], null);
  const running = agent.run();
  await until(() => agent.status().state === "idle");
  body.addEvent({ type: "heard", from: "Ada", text: "hazte un pico de piedra, por favor", whisper: true });
  await until(() => agent.status().ended.length === 1 && body.spoken.length >= 2);
  agent.stop();
  await running;
  assert.equal(llm.voiceRequests.length, 0);
  assert.doesNotMatch(textOf(llm.chatRequests[0]), /profile|language/i);
  assert.deepEqual(body.spoken, [
    { to: "Ada", text: "Got it: Obtain a stone pickaxe." },
    { to: "Ada", text: "Done: Obtain a stone pickaxe - Made one from cobblestone." }
  ]);
  assert.ok(body.spoken.every((s) => CODE_LINE.test(s.text)));
});

test("with a profile: the chat turn is told who the agent is and whose language to answer in; the system prompt and the tools stay", async () => {
  const body = talkingBody();
  const llm = scripted([callTool("say", { player: "Ada", text: "estoy en 0 64 0, sin nada que hacer", whisper: true })], []);
  const { agent } = agentWith(llm, body, ["Ada"], PROFILE);
  const running = agent.run();
  await until(() => agent.status().state === "idle");
  body.addEvent({ type: "heard", from: "Ada", text: "¿dónde estás ahora?", whisper: true });
  await until(() => body.spoken.length === 1);
  agent.stop();
  await running;
  const request = llm.chatRequests[0];
  assert.equal(request.system, SYSTEM_PROMPT, "the one stable system prompt");
  assert.deepEqual(request.tools, [...TALK_TOOLS.map((t) => (t === ORDER ? ORDER_SEAT : t)), CANCEL_TASK], "the talking tools as they are (cancel1: cancel_task with an owner; mount1: the order with the seat's kinds)");
  const text = textOf(request);
  assert.ok(text.includes(talkVoice(PROFILE, "Ada")));
  assert.ok(text.indexOf(PROFILE_HEAD) > text.indexOf("New:") && text.indexOf(PROFILE_HEAD) < text.indexOf("Facts ("), "after the lines, before the facts");
  assert.equal(llm.voiceRequests.length, 0, "the model's own answer needs no second call");
  assert.deepEqual(body.spoken, [{ to: "Ada", text: "estoy en 0 64 0, sin nada que hacer" }]);
});

test("with a profile: the ack and the report the code writes are said in the agent's voice, in the owner's language, one short call each", async () => {
  const body = talkingBody(makes);
  const llm = scripted(
    [callTool("take_task", { player: "Ada", goal: "Obtain a stone pickaxe.", urgent: false })],
    [
      (request) => {
        assert.equal(request.system, VOICE_SYSTEM);
        const text = textOf(request);
        assert.ok(text.includes(`${PROFILE_HEAD}\n${PROFILE}`));
        assert.match(text, /The line for Ada, as the program wrote it: "Got it: Obtain a stone pickaxe\."/);
        assert.match(text, /What Ada last wrote to the player, oldest first:\n- "hazte un pico de piedra, por favor"/);
        return callTool("say_line", { line: "vale, ahí va el pico de piedra" });
      },
      (request) => {
        assert.match(textOf(request), /"Done: Obtain a stone pickaxe - Made one from cobblestone\."/);
        return callTool("say_line", { line: "pico de piedra listo, hecho de roca" });
      }
    ],
    stoneTask
  );
  const { agent, traces } = agentWith(llm, body, ["Ada"], PROFILE);
  const running = agent.run();
  await until(() => agent.status().state === "idle");
  body.addEvent({ type: "heard", from: "Ada", text: "hazte un pico de piedra, por favor", whisper: true });
  await until(() => agent.status().ended.length === 1 && body.spoken.length >= 2);
  agent.stop();
  await running;
  assert.deepEqual(body.spoken, [
    { to: "Ada", text: "vale, ahí va el pico de piedra" },
    { to: "Ada", text: "pico de piedra listo, hecho de roca" }
  ]);
  // The model that took the task reads the code's line, as before: the tool's text is no chat.
  const result = llm.chatRequests.length === 1 ? traces.find((t) => t.type === "talk_tool" && t.data.tool === "take_task") : undefined;
  assert.match(String(result?.data.result), /Ada was told: "Got it: Obtain a stone pickaxe\."/);
  assert.equal(traces.filter((t) => t.type === "talk_voice" && typeof t.data.said === "string").length, 2);
  // The two short calls count in the agent's use: 1 chat turn, 3 task turns, 2 voice calls.
  assert.equal(agent.usage().llmCalls, 6);
});

test("with a profile: a task's context is told to answer in the speaker's language; the profile itself stands in the context already", async () => {
  const body = talkingBody((code, world) => {
    if (code === "long") return world.sleep(3000).then(() => ({}));
    if (code === "make") world.inventory.stone_pickaxe = 1;
    return {};
  });
  let heard = "";
  const llm = scripted([], [], {
    "Obtain a stone pickaxe.": [
      planStone,
      () => {
        setTimeout(() => body.addEvent({ type: "heard", from: "Ada", text: "¿cuánto te falta?", whisper: true }), 60);
        return callTool("run_program", { code: "long", timeout_seconds: null });
      },
      (request) => {
        heard = (request.items[request.items.length - 1] as UserItem).text;
        return callTool("say", { player: "Ada", text: "casi listo", whisper: true });
      },
      callTool("run_program", { code: "make", timeout_seconds: null }),
      callTool("finish", { success: true, summary: "Made one.", criterion_observed: null })
    ]
  });
  const { agent } = agentWith(llm, body, ["Ada"], PROFILE);
  agent.addTask({ goal: "Obtain a stone pickaxe.", by: "harness" });
  const running = agent.run();
  await until(() => agent.status().ended.length === 1);
  agent.stop();
  await running;
  assert.ok(heard.startsWith(`Players spoke while you worked. Answer with say when they asked or told you something;${CALL_OFF}; then go on with your task.\n`), "cancel1: with cancel_task named for an agent with an owner");
  assert.ok(heard.includes(`\n${taskVoice(PROFILE)}\n`), heard);
  assert.ok(textOf(llm.taskRequests[0]).includes(`${PROFILE_HEAD}\n${PROFILE}`), "the profile in the task's first message (the memory digest)");
  assert.deepEqual(body.spoken, [{ to: "Ada", text: "casi listo" }], "the model's own answer goes out as it wrote it");
});

test("a failing or late voice call says the code's own line: something is always said", async () => {
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const trace = (type: string, data: Record<string, unknown>): void => void traces.push({ type, data });
  const failing: LlmClient = { name: "fake:down", complete: async () => Promise.reject(new Error("503")) };
  assert.equal(await new Voice({ llm: failing, profile: () => PROFILE, trace }).phrase("On my way to you.", "Ada", ["come here please"]), "On my way to you.");
  assert.equal(traces[0].data.kept, "503");
  const never: LlmClient = { name: "fake:slow", complete: () => new Promise(() => undefined) };
  assert.equal(await new Voice({ llm: never, profile: () => PROFILE, trace, timeoutMs: 20 }).phrase("On my way to you.", "Ada"), "On my way to you.");
  assert.match(String(traces[1].data.kept), /no answer within 20 ms/);
  // An answer that is no line, and a spent budget: the same.
  const empty = new FakeLlmClient([callTool("say_line", { line: "  " })]);
  assert.equal(await new Voice({ llm: empty, profile: () => PROFILE, trace }).phrase("Stopping here.", "Ada"), "Stopping here.");
  const spent: LlmClient = { name: "fake:spent", limit: () => "the budget is spent", complete: async () => Promise.reject(new Error("must not be asked")) };
  assert.equal(await new Voice({ llm: spent, profile: () => PROFILE, trace }).phrase("Stopping here.", "Ada"), "Stopping here.");
  // Text instead of the tool is taken as the line; a command or control characters never get out.
  const texted = new FakeLlmClient([{ text: '"/be right there§c"' }]);
  assert.equal(await new Voice({ llm: texted, profile: () => PROFILE, trace }).phrase("On my way to you.", "Ada"), "be right there c");
  // Without a profile nothing is asked.
  const unasked = new FakeLlmClient([]);
  const plain = new Voice({ llm: unasked, profile: () => "", trace });
  assert.equal(plain.on, false);
  assert.equal(await plain.phrase("On my way to you.", "Ada"), "On my way to you.");
  assert.equal(unasked.requests.length, 0);
});

test("a code line for another agent stays as written: a teammate knows it by its fixed words (CODE_LINE), and no call is made", async () => {
  const body = talkingBody();
  const voiceLlm = new FakeLlmClient([callTool("say_line", { line: "listo, está en el cofre" })]);
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const trace = (type: string, data: Record<string, unknown>): void => void traces.push({ type, data });
  const language = new ChatLanguage();
  language.note("pon ocho de hierro en el cofre, por favor");
  const talker = new Talker({
    llm: new FakeLlmClient([]),
    body,
    config: { botName: "Bot", owners: ["Ada"], teammates: ["Sam"], knownAgents: () => ["Bot_s1"] },
    trace,
    addTask: () => {
      throw new Error("no task here");
    },
    order: () => "",
    facts: () => "",
    profile: () => PROFILE,
    voice: new Voice({ llm: voiceLlm, profile: () => PROFILE, trace }),
    ownerWords: () => language.words()
  });
  await talker.report({ goal: "Put 8 iron ingots into the chest.", outcome: "finished", summary: "They are in.", by: "Sam" });
  await talker.sayCodeLine("Bot_s1", "Taken from the board: Mine iron (b2). I do it.");
  assert.equal(voiceLlm.requests.length, 0, "no call for an agent");
  assert.deepEqual(body.spoken.map((s) => s.text), ["Done: Put 8 iron ingots into the chest - They are in.", "Taken from the board: Mine iron (b2). I do it."]);
  assert.ok(body.spoken.every((s) => CODE_LINE.test(s.text)));
  // The owner, who wrote nothing to this agent: the owners' latest words to the process tell the language.
  await talker.report({ goal: "Put 8 iron ingots into the chest.", outcome: "finished", summary: "They are in.", by: "Ada" });
  assert.equal(voiceLlm.requests.length, 1);
  assert.match(textOf(voiceLlm.requests[0]), /What Ada last wrote to the player, oldest first:\n- "pon ocho de hierro en el cofre, por favor"/);
  assert.deepEqual(body.spoken[2], { to: "Ada", text: "listo, está en el cofre" });
});

test("the agent's status lines: with a profile the field asks for its voice; the voice's client is the one given (a small model)", async () => {
  const body = talkingBody(makes);
  const small = new FakeLlmClient([callTool("say_line", { line: "finished" })]);
  const llm = scripted([], [], stoneTask);
  const language = new ChatLanguage();
  const { agent, queue } = agentWith(llm, body, ["Ada"], PROFILE, { chat: { language, gapMs: 0 }, voiceLlm: small });
  queue.add({ goal: "Obtain a stone pickaxe.", by: "Ada" });
  const running = agent.run();
  await until(() => agent.status().ended.length === 1 && small.requests.length === 1);
  agent.stop();
  await running;
  const chat = (llm.taskRequests[0].tools.find((t) => t.name === "run_program")!.parameters as { properties: Record<string, { description: string }> }).properties.chat.description;
  assert.equal(chat, fieldDescription("step", null, true));
  assert.equal(llm.voiceRequests.length, 0, "the working model is not asked for the voice");
  assert.match(textOf(small.requests[0]), /"Done: Obtain a stone pickaxe - Made one from cobblestone\."/);
});
