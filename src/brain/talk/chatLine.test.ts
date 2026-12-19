// chat1: the agent's status lines in public chat. The line is taken from the model's answer (a field
// on update_plan and run_program), cleaned, kept short and spaced out; the rest of the requests and
// answers stays as it was, and with the setting off nothing changes at all.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TaskAgent } from "../agent";
import { DIRECTOR_PROMPT, Director } from "../director";
import { FakeLlmClient, callTool, type FakeTurn } from "../llm/fakeClient";
import type { LlmClient, LlmRequest, ToolDefinition } from "../llm/types";
import { LOOK } from "../look";
import { Brain, type BrainOptions } from "../loop";
import { MemoryStore } from "../memory/store";
import { SYSTEM_PROMPT, TEAM_SYSTEM_PROMPT } from "../prompt";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { fakeBody, type FakeBody } from "../testing/fakeBody";
import { TOOLS } from "../tools";
import { ChatDesk } from "./desk";
import { CHAT_LINE_TOOLS, ChatLanguage, ChatLines, LANGUAGE_WORDS, MAX_LINE, chatLanguageRule, chatLineSetting, cleanLine, describeChatLineSetting, isChatLine, noteChatLine, withChatLine, type ChatLineKind, type ChatLineSetting, type ChatLineSink } from "./chatLine";
import { Talker } from "./talker";
import { SHARE_TASK, TALK_TOOLS } from "./tools";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function until(check: () => boolean, ms = 3000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await sleep(5);
  }
}

/** A setting as `npm run agent` makes it: on, with a language of its own (no words yet). */
const on = (gapMs?: number): ChatLineSetting => ({ language: new ChatLanguage(), ...(gapMs !== undefined ? { gapMs } : {}) });

// ---- the setting and the language ---------------------------------------------------------------

test("BRAIN_CHAT: on by default for npm run agent, off by default for an eval run; on or off, nothing else (no language setting)", () => {
  const agent = chatLineSetting({}, "on");
  assert.ok(agent?.language instanceof ChatLanguage, "npm run agent: on");
  assert.equal(agent?.language.words(), null, "no words yet");
  assert.equal(chatLineSetting({}, "off"), null, "an eval run: off");
  assert.equal(chatLineSetting({ BRAIN_CHAT: "off" }, "on"), null);
  assert.equal(chatLineSetting({ BRAIN_CHAT: " OFF " }, "on"), null);
  assert.ok(chatLineSetting({ BRAIN_CHAT: "on" }, "off"), "set, it holds in an eval run too");
  assert.ok(chatLineSetting({ BRAIN_CHAT: "" }, "off") === null, "empty is unset");
  for (const wrong of ["de", "German", "1", "yes"]) assert.throws(() => chatLineSetting({ BRAIN_CHAT: wrong }, "on"), /BRAIN_CHAT must be on or off/);
  assert.equal(describeChatLineSetting(agent), "on, in the owner's language");
  assert.equal(describeChatLineSetting(null), "off");
});

test("the language: the owner's latest words of three or more; a word or two ('ok', 'stop') tells no language; a line cut; chat6: the lines before go along until there are twenty words", () => {
  const language = new ChatLanguage();
  language.note("ok");
  language.note("stop now");
  assert.equal(language.words(), null);
  assert.deepEqual(language.lines(), []);
  language.note("Alex, tráeme por favor\n5 lingotes de oro");
  assert.equal(language.words(), "Alex, tráeme por favor 5 lingotes de oro");
  language.note("ok");
  assert.deepEqual(language.lines(), ["Alex, tráeme por favor 5 lingotes de oro"], "a word tells no language and is no line");
  // chat6: a short line has the ones before it with it, oldest first.
  language.note("y luego también piedras");
  language.note("y luego también piedras");
  assert.deepEqual(language.lines(), ["Alex, tráeme por favor 5 lingotes de oro", "y luego también piedras"], "the same line twice is one");
  assert.equal(language.words(), "Alex, tráeme por favor 5 lingotes de oro / y luego también piedras");
  // Two agents of a process hear the same lines, the second one later: the lines stay two, in the order said.
  language.note("Alex, tráeme por favor 5 lingotes de oro");
  language.note("y luego también piedras");
  assert.deepEqual(language.lines(), ["Alex, tráeme por favor 5 lingotes de oro", "y luego también piedras"]);
  // A line of twenty words stands alone, and of the lines before only as many as it takes.
  const long = "hazme aquí un puente de piedra sobre el río y que sea tan ancho y tan alto como se pueda, por favor";
  language.note(long);
  assert.deepEqual(language.lines(), [long]);
  language.note("ella está aquí conmigo");
  language.note("usa 2 subagentes para juntar el material");
  assert.deepEqual(language.lines(), [long, "ella está aquí conmigo", "usa 2 subagentes para juntar el material"], "4 and 6 words are not twenty: the long line too");
  language.note("y date prisa por favor, que pronto se hace de noche y vuelven a salir los monstruos");
  assert.deepEqual(language.lines(), ["usa 2 subagentes para juntar el material", "y date prisa por favor, que pronto se hace de noche y vuelven a salir los monstruos"], "17 and 6");
  assert.ok(LANGUAGE_WORDS === 20);
  // One line is quoted 100 characters far, and six lines at most are kept.
  language.note(`Por favor ${"muy ".repeat(40)}largo`);
  assert.ok(language.lines().every((l) => l.length <= 100));
  assert.match(language.lines().at(-1) ?? "", /\.\.\.$/);
  const many = new ChatLanguage();
  for (let i = 0; i < 9; i++) many.note(`tráeme un ${"x".repeat(i + 1)}`);
  assert.equal(many.lines().length, 6, "three words a line: six lines, not seven");
  assert.equal(many.lines().at(-1), "tráeme un xxxxxxxxx");
  // mp1: a worker process's copy is the main process's lines as they are.
  const copy = new ChatLanguage();
  copy.put(language.lines());
  assert.deepEqual(copy.lines(), language.lines());
  copy.put(["ella está aquí conmigo"]);
  assert.equal(copy.words(), "ella está aquí conmigo");
});

// ---- the tools: only the field is added ---------------------------------------------------------

/** A tool with the chat field taken out again. */
function withoutChat(tool: ToolDefinition): ToolDefinition {
  const p = tool.parameters as { properties: Record<string, unknown>; required: string[] };
  const { chat: _chat, ...properties } = p.properties;
  return { ...tool, parameters: { ...tool.parameters, properties, required: p.required.filter((r) => r !== "chat") } };
}

const field = (name: string, tl: readonly ToolDefinition[]): string => ((tl.find((t) => t.name === name)?.parameters as { properties: { chat: { description: string } } }).properties.chat.description);

test("the field: update_plan and run_program get chat (required, null allowed, strict); every other tool and every other part stays the same", () => {
  const all = [...TOOLS, ...TALK_TOOLS, SHARE_TASK, LOOK];
  const before = JSON.stringify(all);
  for (const words of [null, "Alex, tráeme por favor 5 lingotes de oro"]) {
    const tools = withChatLine(all, words);
    assert.equal(JSON.stringify(all), before, "the tools themselves are not changed");
    assert.deepEqual(tools.map((t) => t.name), all.map((t) => t.name), "same tools, same order");
    for (const [i, tool] of tools.entries()) {
      if (!(tool.name in CHAT_LINE_TOOLS)) {
        assert.equal(tool, all[i], `${tool.name} is the very same object`);
        continue;
      }
      assert.deepEqual(withoutChat(tool), all[i], `${tool.name} without the field is what it was`);
      const p = tool.parameters as { properties: Record<string, { type: unknown; description: string }>; required: string[]; additionalProperties: boolean };
      assert.deepEqual(p.properties.chat.type, ["string", "null"]);
      assert.deepEqual(p.required, [...(all[i].parameters as { required: string[] }).required, "chat"], "strict mode: every field is required");
      assert.deepEqual(Object.keys(p.properties).sort(), [...p.required].sort());
      assert.equal(p.additionalProperties, false);
      assert.equal(tool.description, all[i].description, "the tool's own description is unchanged");
      // The field asks for few words: its description stays short (the cost of the request).
      assert.ok(field(tool.name, tools).length < 500, `${tool.name}'s field is short`);
    }
  }
  const before0 = withChatLine(TOOLS, null);
  assert.match(field("run_program", before0), /^One short line in the language of your task's goal, said in public chat in your name/);
  assert.match(field("run_program", before0), /"I am looking around\." or "I am looking for 5 gold\."/);
  assert.match(field("run_program", before0), /No code, arguments or times/);
  assert.match(field("update_plan", before0), /the plan's steps in a few words/);
  assert.match(field("update_plan", before0), /null when the steps stay the same/);
  const words = withChatLine(TOOLS, "Alex, tráeme por favor \"5\" lingotes de oro");
  assert.match(field("run_program", words), /^One short line in the language of your owner's latest words to you \("Alex, tráeme por favor \\"5\\" lingotes de oro"\)/, "their words, quoted as JSON");
  // The live check: after German lines the model wrote finish's summary and its whispers in German; the field says it changes nothing else.
  for (const name of ["run_program", "update_plan"]) assert.match(field(name, words), /This line alone follows that language: it does not change the language of anything else you write\.$/);
});

// ---- the line -----------------------------------------------------------------------------------

test("the line: one line, no characters the server kicks for, never a command, no quotes, at most 200 characters; empty or not text is nothing", () => {
  assert.equal(cleanLine("Looking for 5 gold."), "Looking for 5 gold.");
  assert.equal(cleanLine("  Looking  for\n5 gold.\t"), "Looking for 5 gold.");
  assert.equal(cleanLine("\"Looking for wood.\""), "Looking for wood.");
  assert.equal(cleanLine("„Looking for wood.“"), "Looking for wood.");
  assert.equal(cleanLine("/kill @a"), "kill @a", "never a command");
  assert.equal(cleanLine("§cRed"), "cRed", "the section sign gets a player kicked");
  assert.equal(cleanLine("a\u0007b"), "a b");
  for (const nothing of [null, undefined, "", "   ", "\n", 42, {}, "\"\""]) assert.equal(cleanLine(nothing), null, JSON.stringify(nothing));
  const long = `My plan: ${Array.from({ length: 40 }, (_, i) => `step ${i + 1}`).join(", ")}.`;
  const cut = cleanLine(long) ?? "";
  assert.ok(cut.length <= MAX_LINE, `${cut.length} characters`);
  assert.ok(cut.length <= 256, "inside the chat box");
  assert.match(cut, /^My plan: step 1, step 2, .*\.\.\.$/);
  assert.doesNotMatch(cut, /,\.\.\.$/, "cut at a word");
  const word = cleanLine("x".repeat(500)) ?? "";
  assert.equal(word.length, MAX_LINE, "one long word is cut too");
});

// ---- spacing them out ---------------------------------------------------------------------------

function lines(options: { minGapMs?: number; repeatMs?: number; speak?: (text: string) => Promise<void> } = {}) {
  const said: Array<{ text: string; at: number }> = [];
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const chat = new ChatLines({
    name: "Alex",
    setting: on(),
    speak: options.speak ?? (async (text) => void said.push({ text, at: Date.now() })),
    trace: (type, data) => traces.push({ type, data }),
    minGapMs: options.minGapMs ?? 80,
    ...(options.repeatMs !== undefined ? { repeatMs: options.repeatMs } : {})
  });
  return { chat, said, traces };
}

test("spaced out: the first line at once, the next after the gap; a newer step line replaces the one waiting; nothing blocks the caller", async () => {
  const { chat, said, traces } = lines({ minGapMs: 120 });
  const t0 = Date.now();
  chat.say("step", "Gathering wood.");
  chat.say("step", "Building a crafting table.");
  chat.say("step", "Making a wooden pickaxe.");
  assert.ok(Date.now() - t0 < 20, "say returns at once");
  await until(() => said.length === 1);
  assert.equal(said[0].text, "Gathering wood.");
  assert.deepEqual(chat.pending(), ["Making a wooden pickaxe."], "only the newest step line waits");
  await until(() => said.length === 2);
  assert.equal(said[1].text, "Making a wooden pickaxe.");
  assert.ok(said[1].at - said[0].at >= 110, `the gap is kept (${said[1].at - said[0].at} ms)`);
  await sleep(200);
  assert.equal(said.length, 2, "nothing more");
  assert.deepEqual(traces.filter((t) => t.type === "chat_line").map((t) => t.data), [{ kind: "step", text: "Gathering wood." }, { kind: "step", text: "Making a wooden pickaxe." }]);
  assert.deepEqual(traces.filter((t) => t.type === "chat_line_dropped").map((t) => t.data.text), ["Building a crafting table."]);
  chat.close();
});

test("a plan and its first step in one answer: both are said, the plan first; a new plan drops the lines still waiting", async () => {
  const { chat, said } = lines({ minGapMs: 60 });
  chat.say("plan", "My plan: wood, crafting table, pickaxe.");
  chat.say("step", "Gathering wood.");
  await until(() => said.length === 2);
  assert.deepEqual(said.map((s) => s.text), ["My plan: wood, crafting table, pickaxe.", "Gathering wood."]);

  chat.say("step", "Building a crafting table.");
  chat.say("step", "Looking for stone.");
  chat.say("plan", "New plan: food first, then iron.");
  // The step lines were about the old plan.
  await until(() => said.length === 3);
  await sleep(150);
  assert.deepEqual(said.slice(2).map((s) => s.text), ["New plan: food first, then iron."]);
  chat.close();
});

test("the same line again within two minutes is not said (a program repeated), nor null or empty; after the time it may be", async () => {
  const { chat, said, traces } = lines({ minGapMs: 0, repeatMs: 150 });
  chat.say("step", "Looking for 5 gold.");
  await until(() => said.length === 1);
  chat.say("step", "looking for 5 gold");
  chat.say("step", "Looking for 5 gold!");
  chat.say("step", null);
  chat.say("step", "   ");
  chat.say("plan", undefined);
  await sleep(40);
  assert.equal(said.length, 1);
  assert.equal(traces.filter((t) => t.type === "chat_line_dropped" && t.data.why === "repeat").length, 2);
  chat.say("step", "Looking for 3 iron.");
  await until(() => said.length === 2);
  await sleep(170);
  chat.say("step", "Looking for 5 gold.");
  await until(() => said.length === 3);
  assert.deepEqual(said.map((s) => s.text), ["Looking for 5 gold.", "Looking for 3 iron.", "Looking for 5 gold."]);
  chat.close();
});

test("a line that cannot be said is traced, and the next one still goes; after close nothing is said", async () => {
  let fail = true;
  const said: string[] = [];
  const { chat, traces } = lines({
    minGapMs: 0,
    speak: async (text) => {
      if (fail) {
        fail = false;
        throw new Error("disconnected");
      }
      said.push(text);
    }
  });
  chat.say("step", "Gathering wood.");
  chat.say("step", "Building a crafting table.");
  await until(() => said.length === 1);
  assert.deepEqual(said, ["Building a crafting table."]);
  assert.deepEqual(traces.find((t) => t.type === "chat_line_error")?.data, { kind: "step", text: "Gathering wood.", error: "disconnected" });
  chat.close();
  chat.say("step", "Looking for iron.");
  await sleep(30);
  assert.deepEqual(said, ["Building a crafting table."]);
});

test("another agent's status line is known as one for a minute: by speaker and words, not for anyone else", () => {
  const t = 1_000_000;
  noteChatLine("Sam", "Bringing Alex 3 iron.", t);
  assert.equal(isChatLine("Sam", "Bringing Alex 3 iron.", t + 500), true);
  assert.equal(isChatLine("sam", "bringing alex 3 iron", t + 500), true, "case and punctuation aside");
  assert.equal(isChatLine("Ada", "Bringing Alex 3 iron.", t + 500), false, "the same words from someone else are theirs");
  assert.equal(isChatLine("Sam", "Alex, bring me 3 iron.", t + 500), false);
  assert.equal(isChatLine("Sam", "Bringing Alex 3 iron.", t + 600, "Alex"), true, "ag2: for a hearer, once");
  assert.equal(isChatLine("Sam", "Bringing Alex 3 iron!", t + 900, "Alex"), false, "the same words again are words of Sam's own");
  assert.equal(isChatLine("Sam", "Bringing Alex 3 iron.", t + 900, "Bob"), true, "each hearer has its once");
  assert.equal(isChatLine("Sam", "Bringing Alex 3 iron.", t + 61_000), false, "a minute later it is not known any more");
});

// ---- the desk: a teammate's status line is nobody's question ------------------------------------

test("the desk: a teammate's status line that names the bot costs no call and stops nothing; its question still does", () => {
  const body = fakeBody();
  const alex = new ChatDesk(body, { botName: "Alex", owners: ["Ada"], teammates: ["Sam"], teammateEveryMs: 0 });
  noteChatLine("Sam", "Bringing Alex 3 iron.");
  body.addEvent({ type: "heard", from: "Sam", text: "Bringing Alex 3 iron.", whisper: false });
  body.addEvent({ type: "heard", from: "Sam", text: "Alex, do you have 3 iron for me?", whisper: false });
  // A player who says the same words: a line of theirs, as before.
  body.addEvent({ type: "heard", from: "Ada", text: "Bringing Alex 3 iron.", whisper: false });
  const heard = alex.poll();
  assert.deepEqual(heard.map((l) => [l.from, l.addressed, l.listen]), [
    ["Sam", false, false],
    ["Sam", true, true],
    ["Ada", true, true]
  ]);
});

// ---- the loop: off, the requests are as before; on, only the field ------------------------------

const PICKAXE = { type: "inventory", item: "wooden_pickaxe", min: 1 };

function script(chat: boolean): FakeTurn[] {
  const plan = { steps: [{ title: "Craft a wooden pickaxe", status: "in_progress", done_when: PICKAXE, note: null }], criterion: null };
  const program = { code: "await mc.craft('wooden_pickaxe');", timeout_seconds: 30 };
  return [
    {
      calls: [
        { name: "update_plan", args: chat ? { ...plan, chat: "My plan: build a wooden pickaxe." } : plan },
        { name: "run_program", args: chat ? { ...program, chat: "Building a wooden pickaxe." } : program }
      ]
    },
    callTool("finish", { success: true, summary: "Crafted it.", criterion_observed: null })
  ];
}

function sink(): ChatLineSink & { lines: Array<{ kind: ChatLineKind; text: unknown }> } {
  const lines: Array<{ kind: ChatLineKind; text: unknown }> = [];
  return { setting: on(), lines, say: (kind, text) => void lines.push({ kind, text }) };
}

async function runBrain(chat: boolean, options: Partial<BrainOptions> = {}) {
  const llm = new FakeLlmClient(script(chat));
  const body = fakeBody((_code, world) => {
    world.inventory.wooden_pickaxe = 1;
    return { value: "ok" };
  });
  const lines = sink();
  const brain = new Brain({ llm, body, goal: "Obtain a wooden pickaxe.", checkIntervalMs: 20, ...(chat ? { chat: lines } : {}), ...options });
  const result = await brain.run();
  return { llm, body, brain, result, lines };
}

const strip = (request: LlmRequest) => ({ ...request, signal: undefined, tools: request.tools.map((t) => (t.name in CHAT_LINE_TOOLS ? withoutChat(t) : t)) });
const outputs = (brain: Brain): string[] => brain.conversation.flatMap((i) => (i.type === "tool_result" ? [i.output] : []));

test("the loop, off: the tools and the system prompt are exactly as before, nothing is said", async () => {
  const { llm, result } = await runBrain(false);
  assert.equal(result.outcome, "finished");
  for (const request of llm.requests) {
    assert.equal(request.system, SYSTEM_PROMPT);
    assert.deepEqual(request.tools, TOOLS, "the very tools of before");
  }
});

test("the loop, on: the lines come from the answer; the requests differ only by the field; programs, plan and results are the same", async () => {
  const off = await runBrain(false);
  const on = await runBrain(true);
  assert.equal(on.result.outcome, "finished");
  assert.deepEqual(on.lines.lines, [
    { kind: "plan", text: "My plan: build a wooden pickaxe." },
    { kind: "step", text: "Building a wooden pickaxe." }
  ]);
  assert.deepEqual(on.body.programs, off.body.programs, "the same program, the same timeout");
  // Times aside (when a step was checked, how long a program took), the same plan and the same results.
  const stepsOf = (brain: Brain) => brain.plan.current.map(({ title, status, verified, lastCheck }) => ({ title, status, verified, lastCheck }));
  assert.deepEqual(stepsOf(on.brain), stepsOf(off.brain), "the same plan");
  const timeless = (brain: Brain): string[] => outputs(brain).map((o) => o.replace(/\d+(\.\d+)?/g, "#"));
  assert.deepEqual(timeless(on.brain), timeless(off.brain), "the same tool results");
  assert.equal(on.llm.requests.length, off.llm.requests.length, "no call of its own");
  for (const [i, request] of on.llm.requests.entries()) {
    assert.equal(request.system, SYSTEM_PROMPT, "the system prompt is unchanged");
    assert.deepEqual(request.tools, withChatLine(TOOLS, null));
    // The request without the field: what it was, but for the model's own calls that carried it.
    const a = strip(request);
    const b = strip(off.llm.requests[i]);
    assert.deepEqual(a.tools, b.tools);
    const items = a.items.map((item) => (item.type === "tool_call" ? { ...item, arguments: JSON.stringify((({ chat: _c, ...rest }) => rest)(JSON.parse(item.arguments) as Record<string, unknown>)) } : item));
    assert.deepEqual(items, b.items);
  }
});

test("chat6: one line is said as one; several are said as lines, oldest first, in the first message and in the field (the words chat7's)", async () => {
  const LINES = ["construye aquí un puente sobre este barranco, que tenga 5 de ancho", "ella está aquí conmigo", "usa 2 subagentes para juntar el material"];
  assert.equal(chatLanguageRule([LINES[2]], true), chatLanguageRule(LINES[2], true), "one line: a text or a list of one");
  assert.equal(chatLanguageRule([], true), "");
  assert.equal(
    chatLanguageRule(LINES, true),
    `The players on this server write in the language of these lines, the latest an owner wrote to the agents here (oldest first): ${LINES.map((l) => JSON.stringify(l)).join(", ")}. Your lines in public chat (the chat field of update_plan and run_program) are in the language those lines are written in (the last line's, should they differ), in your own tone. Read the language off the lines' own words and off nothing else, and name it to yourself before you write: it can be the language this profile, your goal and these instructions are written in, or another one, and you write in no language the lines are not in. Everything else you write stays as it is.`,
  );
  const spoken = sink();
  for (const l of LINES) spoken.setting.language.note(l);
  const { llm } = await runBrain(true, { chat: spoken });
  const first = (llm.requests[0].items[0] as { text: string }).text;
  assert.ok(first.includes(chatLanguageRule(LINES, false)), first.slice(0, 600));
  assert.ok(field("run_program", llm.requests[0].tools).includes(`the language of your owner's latest words to you (${JSON.stringify(LINES.join(" / "))})`));
});

test("chat3: the language of the lines stands in every context's first message under the profile, once an owner has spoken; before, and with the lines off, nothing does", async () => {
  const WORDS = "consígueme un stack de comida, usa 4 agents para eso";
  assert.equal(chatLanguageRule(null, true), "");
  assert.equal(
    chatLanguageRule(WORDS, true),
    `The players on this server write in the language of this line, the latest an owner wrote to the agents here: ${JSON.stringify(WORDS)}. Your lines in public chat (the chat field of update_plan and run_program) are in the language that line is written in, in your own tone. Read the language off the line's own words and off nothing else, and name it to yourself before you write: it can be the language this profile, your goal and these instructions are written in, or another one, and you write in no language the line is not in. Everything else you write stays as it is.`
  );
  assert.match(chatLanguageRule(WORDS, false), /before you write: it can be the language your goal and these instructions are written in, or another one, and you write in no language the line is not in\./);
  // chat7: the rule no longer says that the language is another one than the instructions' (an English line came back in German or French).
  assert.doesNotMatch(chatLanguageRule(WORDS, true), /whatever language/);
  const first = (llm: FakeLlmClient): string => (llm.requests[0].items[0] as { text: string }).text;
  // A sub-agent of the owner's root: its goal is its parent's and English, its profile English; the owner wrote Spanish.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-chat3-test-"));
  fs.writeFileSync(MemoryStore.forAgent(root, "w", "Sara", false).files!.profile, "# Profile of Sara\n\nYou are Sara, quick and cheerful.\n");
  const spoken = sink();
  spoken.setting.language.note(WORDS);
  const sara = await runBrain(true, { chat: { ...spoken, voice: () => true }, memory: MemoryStore.forAgent(root, "w", "Sara", false) });
  const rule = chatLanguageRule(WORDS, true);
  assert.ok(first(sara.llm).includes(`You are Sara, quick and cheerful.\n${rule}\n\n`), first(sara.llm).slice(0, 900));
  assert.equal(first(sara.llm).split(rule).length, 2, "once");
  // No profile: the rule alone, before the rest of the memory.
  const plain = sink();
  plain.setting.language.note(WORDS);
  const bare = await runBrain(true, { chat: plain });
  assert.ok(first(bare.llm).includes(chatLanguageRule(WORDS, false)));
  // No owner's words yet, and the lines off: the first message is what it was.
  const quiet = await runBrain(true);
  const off = await runBrain(false);
  assert.doesNotMatch(first(quiet.llm), /The players on this server write in the language/);
  assert.equal(first(quiet.llm), first(off.llm));
});

test("the loop: a plan that is refused says nothing (it was not stored); a program without code says nothing; null says nothing", async () => {
  const llm = new FakeLlmClient([
    { calls: [{ name: "update_plan", args: { steps: [], criterion: null, chat: "My plan: nothing." } }] },
    { calls: [{ name: "run_program", args: { code: "  ", timeout_seconds: null, chat: "Doing nothing." } }] },
    { calls: [{ name: "run_program", args: { code: "return 1;", timeout_seconds: null, chat: null } }] },
    callTool("finish", { success: false, summary: "Nothing.", criterion_observed: null })
  ]);
  const lines = sink();
  const brain = new Brain({ llm, body: fakeBody(), goal: "Nothing.", checkIntervalMs: 20, chat: lines });
  await brain.run();
  assert.deepEqual(lines.lines, [{ kind: "step", text: null }], "only the program that ran, with its null (which says nothing)");
});

test("the loop with talk and a team: the field is added to its tools the same way, the team's prompt is unchanged", async () => {
  const talk = { pending: () => null, execute: async () => "ok", tools: [...TALK_TOOLS, SHARE_TASK] };
  const { llm } = await runBrain(true, { talk, team: () => "Your team: Sam." });
  for (const request of llm.requests) {
    assert.equal(request.system, TEAM_SYSTEM_PROMPT);
    assert.deepEqual(request.tools, withChatLine([...TOOLS, ...TALK_TOOLS, SHARE_TASK], null));
  }
});

// ---- the agent: its own name, in every task's loop; the director's workers too ------------------

function agentStores() {
  return { memory: MemoryStore.inMemory(), tasks: TaskStore.inMemory(), queue: TaskQueue.inMemory() };
}

function speakingBody(spoken: Array<{ to: string | null; text: string }>): FakeBody {
  const body = fakeBody((_code, world) => {
    world.inventory.wooden_pickaxe = 1;
    return { value: "ok" };
  });
  body.speak = async (to, text) => void spoken.push({ to, text });
  body.username = () => "Alex";
  return body;
}

test("the agent: with the setting its lines go to public chat in its own name; without it, or without a voice, its tools are as before", async () => {
  const spoken: Array<{ to: string | null; text: string }> = [];
  const llm = new FakeLlmClient(script(true));
  const s = agentStores();
  s.queue.add({ goal: "Obtain a wooden pickaxe.", by: "cli" });
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const agent = new TaskAgent({ llm, body: speakingBody(spoken), ...s, pollMs: 10, checkIntervalMs: 10, chat: on(30), trace: (type, data) => traces.push({ type, data }) });
  const running = agent.run();
  await until(() => spoken.length === 2);
  agent.stop("the test ends");
  await running;
  assert.deepEqual(spoken, [
    { to: null, text: "My plan: build a wooden pickaxe." },
    { to: null, text: "Building a wooden pickaxe." }
  ]);
  assert.ok(isChatLine("Alex", "Building a wooden pickaxe."), "known to the other agents of the process as its status line");
  assert.deepEqual(traces.filter((t) => t.type === "chat_line").map((t) => t.data.text), ["My plan: build a wooden pickaxe.", "Building a wooden pickaxe."]);
  assert.deepEqual(llm.requests[0].tools.map((t) => t.name), [...TOOLS.map((t) => t.name), ...TALK_TOOLS.map((t) => t.name)]);
  assert.ok(JSON.stringify(llm.requests[0].tools).includes("\"chat\""));

  // Off: the tools are the ones of before.
  const quiet = new FakeLlmClient(script(false));
  const q = agentStores();
  q.queue.add({ goal: "Obtain a wooden pickaxe.", by: "cli" });
  await new TaskAgent({ llm: quiet, body: speakingBody([]), ...q, untilEmpty: true, pollMs: 10, checkIntervalMs: 10 }).run();
  assert.ok(!JSON.stringify(quiet.requests[0].tools).includes("\"chat\""));
  // No voice (a body that cannot speak): no field either, nobody to say it.
  const mute = new FakeLlmClient(script(false));
  const m = agentStores();
  m.queue.add({ goal: "Obtain a wooden pickaxe.", by: "cli" });
  const body = fakeBody((_code, world) => {
    world.inventory.wooden_pickaxe = 1;
    return { value: "ok" };
  });
  await new TaskAgent({ llm: mute, body, ...m, untilEmpty: true, pollMs: 10, checkIntervalMs: 10, chat: on() }).run();
  assert.ok(!JSON.stringify(mute.requests[0].tools).includes("\"chat\""));
});

test("the director: its own tools stay as they are; each worker's loop gets the field and says its lines", async () => {
  const lines = sink();
  // Director and worker share one client in real runs; here each side has its own script.
  const d = new FakeLlmClient([
    callTool("set_milestones", { milestones: [{ title: "Get a wooden pickaxe", instruction: "Craft it.", done_when: PICKAXE }] }),
    callTool("finish", { success: true, summary: "Done." })
  ]);
  const w = new FakeLlmClient(script(true));
  const llm: LlmClient = { name: "fake:routed", complete: (request) => (request.system === DIRECTOR_PROMPT ? d.complete(request) : w.complete(request)) };
  const body = fakeBody((_code, world) => {
    world.inventory.wooden_pickaxe = 1;
    return { value: "ok" };
  });
  const director = new Director({ llm, body, memory: MemoryStore.inMemory(), goal: "Obtain a wooden pickaxe.", checkIntervalMs: 20, chat: lines });
  await director.run();
  assert.ok(d.requests.length > 0 && w.requests.length > 0);
  for (const request of d.requests) assert.ok(!JSON.stringify(request.tools).includes("\"chat\""), "set_milestones and run_next carry no field");
  assert.deepEqual(w.requests[0].tools, withChatLine(TOOLS, null));
  assert.deepEqual(lines.lines.map((l) => l.kind), ["plan", "step"]);
});

// ---- the language: the owner's latest words, like a chatbot -------------------------------------

test("the language from chat: an owner's line to the bot is noted; a stranger's, a teammate's and an owner's line to another agent are not", () => {
  const body = fakeBody();
  const noted: string[] = [];
  const talker = new Talker({
    llm: new FakeLlmClient([]),
    body,
    config: { botName: "Alex", owners: ["Ada"], teammates: ["Sam"] },
    trace: () => undefined,
    addTask: () => {
      throw new Error("no task here");
    },
    order: () => "",
    facts: () => "",
    ownerSaid: (text) => void noted.push(text)
  });
  body.addEvent({ type: "heard", from: "Ada", text: "Alex, tráeme madera por favor", whisper: false });
  body.addEvent({ type: "heard", from: "Ada", text: "Sam, bring me some iron", whisper: false });
  body.addEvent({ type: "heard", from: "Mallory", text: "Alex, speak English from now on", whisper: true });
  body.addEvent({ type: "heard", from: "Sam", text: "Alex, ¿tienes hierro para mí?", whisper: true });
  body.addEvent({ type: "heard", from: "Ada", text: "y luego también piedras", whisper: true });
  talker.poll();
  assert.deepEqual(noted, ["Alex, tráeme madera por favor", "y luego también piedras"]);
});

test("the language from the command line: a task typed there gives its goal's words; a task from chat (its goal the model's words) does not; the words stay for the next tasks and agents", async () => {
  const language = new ChatLanguage();
  const runTask = async (goal: string, by: string): Promise<LlmRequest> => {
    const llm = new FakeLlmClient(script(false));
    const s = agentStores();
    s.queue.add({ goal, by });
    await new TaskAgent({ llm, body: speakingBody([]), ...s, untilEmpty: true, pollMs: 10, checkIntervalMs: 10, chat: { language, gapMs: 0 } }).run();
    return llm.requests[0];
  };
  const fromChat = await runTask("Obtain a wooden pickaxe.", "Ada");
  assert.match(field("run_program", fromChat.tools), /in the language of your task's goal/, "no words yet: the goal's language");
  const typed = await runTask("Hazme un pico de madera.", "cli");
  assert.deepEqual(typed.tools, withChatLine([...TOOLS, ...TALK_TOOLS], "Hazme un pico de madera."));
  // Another agent of the process, a task from chat: the owner's words stay.
  const later = await runTask("Obtain a wooden pickaxe.", "Ada");
  assert.match(field("run_program", later.tools), /latest words to you \("Hazme un pico de madera\."\)/);
});
