// stuck1, stuck2 (src/core/stuck.ts, stuck.ts, stuckAdvice.ts): the model's part of the stuck check, without a server.
// The result texts are the kinds the traces of 2026-12-08 hold (the beach village's leader in the pit, the three runs
// that killed the dragon).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { MC_NAMES } from "../body/program";
import { setStuck, stuckBody, stuckModel, stuckSetting } from "../core/stuck";
import { MODE_SKILLS } from "./apiReference";
import { FakeLlmClient, callTool, type FakeTurn } from "./llm/fakeClient";
import type { ConversationItem, ToolResultItem } from "./llm/types";
import { Brain } from "./loop";
import { STUCK_RULES, StuckWatch, actionOf, failureOf, inventoryKey, type StuckRound, type StuckState } from "./stuck";
import { STUCK_SYSTEM, adviceNote, adviseTool, askStuckAdvice, parseAdvice, stuckMessage } from "./stuckAdvice";
import { fakeBody, type ProgramBehaviour } from "./testing/fakeBody";

afterEach(() => setStuck(null));

const NO_PATH = "status: error after 14.3 s\nerror: unreachable at line 2: goTo (151, 64, 41): no path from (151.7, 59.2, 41.3); and swimming: cannot swim there\nerror data: {\"doors\":7}\n\nNow:\nPosition (151.3, 57, 41.5) in overworld, in water.";

test("failureOf: a program's status, error code and failing action; an interrupted program is no round; a call that ended well is no failure", () => {
  assert.deepEqual(failureOf("run_program", NO_PATH), { kind: "program error unreachable goTo", words: "unreachable at line 2: goTo (151, 64, 41): no path from (151.7, 59.2, 41.3); and swimming: cannot swim there" });
  // Another target, another line: the same kind.
  assert.equal((failureOf("run_program", "status: error after 0.1 s\nerror: unreachable at line 1: goTo (-240, 608): no path from (-242.5, 68, 612.5)") as { kind: string }).kind, "program error unreachable goTo");
  // A walk that made no progress is another kind than a walk with no path.
  assert.equal((failureOf("run_program", "status: error after 12 s\nerror: stuck at line 1: goTo (140, 64, 32): no progress for 12 s at (153.6, 62, 41.6)") as { kind: string }).kind, "program error stuck goTo");
  assert.equal((failureOf("run_program", "status: timeout after 5.0 s\nerror: timeout: the program was stopped at its time limit of 5 s") as { kind: string }).kind, "program timeout timeout the");
  assert.equal(failureOf("run_program", "status: interrupted after 0.6 s\nerror: aborted: the program was interrupted: reflex show_to_dragon: the dragon is landing"), "skip");
  assert.equal(failureOf("run_program", "status: ok after 1.0 s\nreturned: {\"x\":1}"), null);
  // A program that was never run.
  assert.equal((failureOf("run_program", "error: run_program needs code, a non-empty string with the program.") as { kind: string }).kind, "run_program error: run_program needs code, a non-empty string with the program.");
  // Any other tool: a result that begins with "error", the numbers out; a wait that reports is no failure.
  assert.equal((failureOf("take_package", "error: take_package failed: package 12 is held by Leo") as { kind: string }).kind, "take_package error: take_package failed: package # is held by Leo");
  assert.equal(failureOf("wait_build", "pkg_69bc at (151, 61, 53): running for 972 s, pass 4, step 10 of 10; placed 497 of 646, still to do: place 149."), null);
  assert.equal(failureOf("finish", "Not ended: you give up with 251 min of this run's time left."), null);
});

test("inventoryKey and actionOf: the same items in any order are the same text; a program on one line, a tool without its chat line", () => {
  assert.equal(inventoryKey({ sand: 137, dirt: 17, stick: 0 }), inventoryKey({ dirt: 17, sand: 137 }));
  assert.notEqual(inventoryKey({ sand: 137 }), inventoryKey({ sand: 136 }));
  assert.equal(actionOf("run_program", { code: "await mc.breathe();\n  const r = await mc.goTo({x:1});", timeout_seconds: 90, chat: "out of here" }), "await mc.breathe(); const r = await mc.goTo({x:1});");
  assert.equal(actionOf("wait_build", { seconds: 120, chat: "waiting" }), 'wait_build {"seconds":120}');
});

const HERE: StuckState = { inventory: "sand 137", dimension: "overworld", position: { x: 151.3, y: 57, z: 41.5 } };
const round = (kind: string | null, state: StuckState = HERE, words = "unreachable at line 2: goTo (151, 64, 41): no path"): StuckRound => ({ tool: "run_program", action: "await mc.goTo({x:151,y:64,z:41})", kind, words, state });
const GOTO = "program error unreachable goTo";

test("the watch: the third failure of a kind in the last eight calls with nothing changed is a finding, and the next one a window later", () => {
  const watch = new StuckWatch();
  assert.equal(watch.note(round(GOTO)), null);
  assert.equal(watch.note(round(null)), null);
  assert.equal(watch.note(round(GOTO)), null);
  const third = watch.note(round(GOTO, { ...HERE, position: { x: 150, y: 58, z: 44 } }));
  assert.equal(third?.kind, GOTO);
  assert.equal(third?.count, 3);
  assert.equal(third?.of, 4);
  assert.equal(third?.rounds.length, 4);
  assert.equal(third?.same.length, 3);
  // Nothing more for a window, however it goes on; then the next.
  for (let i = 0; i < STUCK_RULES.window - 1; i++) assert.equal(watch.note(round(GOTO)), null, `call ${i} after the finding`);
  const next = watch.note(round(GOTO));
  assert.equal(next?.count, 8);
  assert.equal(next?.of, 8);
});

test("the watch: no finding when something changed between the failures, or when they are of other kinds, or too far apart", () => {
  // One item more each time (slow work that gets somewhere: a dig by hand at its time limit).
  let watch = new StuckWatch();
  for (let i = 0; i < 6; i++) assert.equal(watch.note(round("program timeout timeout the", { ...HERE, inventory: `obsidian ${i}` })), null);
  // Another place each time (a search that fails on its way).
  watch = new StuckWatch();
  for (let i = 0; i < 6; i++) assert.equal(watch.note(round(GOTO, { ...HERE, position: { x: 151 + 10 * i, y: 57, z: 41 } })), null);
  // Another dimension.
  watch = new StuckWatch();
  watch.note(round(GOTO));
  watch.note(round(GOTO));
  assert.equal(watch.note(round(GOTO, { ...HERE, dimension: "the_nether" })), null);
  // Three kinds of failure, one after the other.
  watch = new StuckWatch();
  for (const kind of [GOTO, "program error cannot_place no", "program error not_found no", GOTO, "program error cannot_place no"]) assert.equal(watch.note(round(kind)), null);
  // Two failures, then more than a window of other calls, then one more.
  watch = new StuckWatch();
  watch.note(round(GOTO));
  watch.note(round(GOTO));
  for (let i = 0; i < STUCK_RULES.window; i++) watch.note(round(null));
  assert.equal(watch.note(round(GOTO)), null);
  // Calls that end well are never a finding, however often they come (a wait, a look).
  watch = new StuckWatch();
  for (let i = 0; i < 20; i++) assert.equal(watch.note(round(null)), null);
});

test('the watch: after a second look that said "go on", nothing about that kind for two windows', () => {
  const watch = new StuckWatch();
  let asked = null;
  for (let i = 0; i < 3; i++) asked = watch.note(round(GOTO));
  assert.ok(asked);
  watch.quiet(GOTO);
  for (let i = 0; i < 2 * STUCK_RULES.window - 1; i++) assert.equal(watch.note(round(GOTO)), null, `call ${i}`);
  assert.ok(watch.note(round(GOTO)));
});

test("the second look: its message, its tool with and without an owner to ask, its answer read, and the note the working model reads", async () => {
  const watch = new StuckWatch();
  watch.note(round(null, HERE, "status: ok after 1.0 s"));
  let finding = null;
  for (let i = 0; i < 3; i++) finding = watch.note(round(GOTO));
  assert.ok(finding);
  const ask = { goal: "Build a tower.", step: "Fetch the sand (its check now: inventory sand 137/200)", finding, situation: "Position (151.3, 57, 41.5) in overworld, in water.", canAsk: true };
  const message = stuckMessage(ask);
  assert.match(message, /^Goal: Build a tower\.\nStep: Fetch the sand \(its check now: inventory sand 137\/200\)\nThe agent has an owner in the game it can ask in chat\./);
  assert.match(message, /Its last 4 calls, oldest first \(3 of them failed the same way with nothing changed\):/);
  assert.match(message, /1\. await mc\.goTo\(\{x:151,y:64,z:41\}\)\n {3}-> status: ok after 1\.0 s\n2\. await mc\.goTo.*\n {3}-> unreachable at line 2: goTo \(151, 64, 41\): no path {3}\[this kind of failure, nothing changed\]/);
  assert.match(message, /The bot now:\nPosition \(151\.3, 57, 41\.5\)/);
  assert.match(stuckMessage({ ...ask, canAsk: false }), /The agent has nobody it can ask\./);

  const verdicts = (canAsk: boolean): unknown => (adviseTool(canAsk).parameters as { properties: { verdict: { enum: string[] } } }).properties.verdict.enum;
  assert.deepEqual(verdicts(true), ["go_on", "other_way", "ask_owner", "leave_step"]);
  assert.deepEqual(verdicts(false), ["go_on", "other_way", "leave_step"]);

  assert.deepEqual(parseAdvice('{"verdict":"other_way","why":"no path out of the water","advice":"Mine the block over your head."}', true), { verdict: "other_way", why: "no path out of the water", advice: "Mine the block over your head." });
  assert.deepEqual(parseAdvice('{"verdict":"go_on","why":"the dig goes on","advice":""}', true), { verdict: "go_on", why: "the dig goes on", advice: "" });
  // Nobody to ask: the advice stands as another way. No advice, an unknown verdict, no JSON: nothing.
  assert.equal(parseAdvice('{"verdict":"ask_owner","why":"w","advice":"Ask where the sand is."}', false)?.verdict, "other_way");
  assert.equal(parseAdvice('{"verdict":"other_way","why":"w","advice":""}', true), null);
  assert.equal(parseAdvice('{"verdict":"stop","why":"w","advice":"a"}', true), null);
  assert.equal(parseAdvice("not json", true), null);

  assert.equal(adviceNote(finding, { verdict: "go_on", why: "w", advice: "" }), null);
  assert.match(adviceNote(finding, { verdict: "other_way", why: "w", advice: "Mine the block over your head." })!, /^A second look, asked for by code \(one separate call of the model, shown only your last 4 calls; not your owner\): 3 of them ended the same way .* Its advice, another way: Mine the block over your head\.$/);
  assert.match(adviceNote(finding, { verdict: "ask_owner", why: "w", advice: "Where is the sand?" })!, /ask your owner before you go on \(say\): Where is the sand\?$/);
  assert.match(adviceNote(finding, { verdict: "leave_step", why: "w", advice: "The chest is under water." })!, /leave this step for now: The chest is under water\. Write into the plan \(update_plan\) why the step waits/);

  const llm = new FakeLlmClient([callTool("advise", { verdict: "other_way", why: "no path", advice: "Dig up." }), { text: "I think it should dig." }, () => Promise.reject(new Error("503"))]);
  const answered = await askStuckAdvice(llm, ask, new AbortController().signal);
  assert.deepEqual(answered.advice, { verdict: "other_way", why: "no path", advice: "Dig up." });
  assert.equal(llm.requests[0].system, STUCK_SYSTEM);
  assert.deepEqual(llm.requests[0].tools.map((t) => t.name), ["advise"]);
  assert.deepEqual(llm.requests[0].items, [{ type: "user", text: message }]);
  // No tool call, a failed request: no advice, and no throw.
  assert.equal((await askStuckAdvice(llm, ask, new AbortController().signal)).advice, null);
  const failed = await askStuckAdvice(llm, ask, new AbortController().signal);
  assert.equal(failed.advice, null);
  assert.equal(failed.error, "503");
});

test("stuck3: the second look is told every function of mc and that the agent can do nothing else", () => {
  // mode2: but for a task mode's skills, which no task's reference names either (apiReference.ts MODE_SKILLS): the second
  // look's instructions are what they were before the first of them.
  const modes = Object.keys(MODE_SKILLS);
  for (const name of MC_NAMES) assert.equal(STUCK_SYSTEM.includes(`mc.${name}`), !modes.includes(name), name);
  assert.equal([...STUCK_SYSTEM.matchAll(/\bmc\.(\w+)/g)].filter((m) => !(MC_NAMES as readonly string[]).includes(m[1])).length, 0);
  assert.match(STUCK_SYSTEM, /nothing that none of the library's functions does/);
  assert.match(STUCK_SYSTEM, /cannot drop an item/);
});

test("BRAIN_STUCK: on, body, watch or off, the caller's fallback when unset, a wrong value refused; what each part does", () => {
  assert.equal(stuckSetting({}, "on"), "on");
  assert.equal(stuckSetting({}, "watch"), "watch");
  assert.equal(stuckSetting({ BRAIN_STUCK: " Watch " }, "on"), "watch");
  assert.equal(stuckSetting({ BRAIN_STUCK: "off" }, "on"), "off");
  assert.equal(stuckSetting({}, "body"), "body");
  assert.equal(stuckSetting({ BRAIN_STUCK: "on" }, "body"), "on");
  assert.throws(() => stuckSetting({ BRAIN_STUCK: "yes" }, "on"), /BRAIN_STUCK must be on, body, watch or off/);
  // stuck4: with `body` the body's part acts and the model's part only watches.
  const parts = (value: "on" | "body" | "watch" | "off" | null): string => {
    setStuck(value);
    return `${stuckModel()} ${stuckBody()}`;
  };
  assert.equal(parts("on"), "on on");
  assert.equal(parts("body"), "watch on");
  assert.equal(parts("watch"), "watch watch");
  assert.equal(parts("off"), "off off");
  assert.equal(parts(null), "off off");
});

// ---- in the loop -------------------------------------------------------------------------------------------------

const results = (items: readonly ConversationItem[]): ToolResultItem[] => items.filter((i): i is ToolResultItem => i.type === "tool_result");
const walk = (n: number): FakeTurn => callTool("run_program", { code: `await mc.goTo({x:${150 + n},y:64,z:41});`, timeout_seconds: 30 });
const noPath: ProgramBehaviour = (code) => (code.includes("goTo") ? { status: "error", error: { code: "unreachable", message: "goTo (151, 64, 41): no path from (10.5, 64, -3.5)" } } : {});

function setup(script: FakeTurn[], behaviour: ProgramBehaviour = noPath) {
  const llm = new FakeLlmClient(script);
  const body = fakeBody(behaviour);
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const brain = new Brain({ llm, body, goal: "Fetch the sand.", trace: (type, data) => traces.push({ type, data }), checkIntervalMs: 20 });
  return { llm, body, brain, traces };
}

test("in the loop, on: the third walk that fails the same way asks for the second look, one call beside the task with those calls alone, and its advice ends that result", async () => {
  setStuck("on");
  const { llm, brain, traces } = setup([
    walk(1),
    walk(2),
    walk(3),
    // The second look's answer: the call the loop makes beside the task.
    callTool("advise", { verdict: "other_way", why: "three walks, no path", advice: "Mine the sand over your head and climb out." }, { usage: { inputTokens: 900, cachedInputTokens: 0, outputTokens: 40 } }),
    callTool("run_program", { code: "return mc.inventory();" }),
    callTool("finish", { success: false, summary: "no way" })
  ]);
  const result = await brain.run();
  const second = llm.requests.find((r) => r.system === STUCK_SYSTEM);
  assert.ok(second, "the second look was asked");
  assert.equal(second.items.length, 1);
  assert.match((second.items[0] as { text: string }).text, /^Goal: Fetch the sand\.\nStep: none named\nThe agent has nobody it can ask\./);
  assert.match((second.items[0] as { text: string }).text, /Its last 3 calls, oldest first \(3 of them failed the same way with nothing changed\)/);
  const outputs = results(llm.requests[llm.requests.length - 1].items).map((r) => r.output);
  assert.equal(outputs.length, 4);
  // The first two and a call that ends well read nothing; code says nothing of its own anywhere (stuck2).
  assert.doesNotMatch(outputs[0], /second look/);
  assert.doesNotMatch(outputs[1], /second look/);
  assert.match(outputs[2], /^status: error[\s\S]*\n\nA second look, asked for by code \(one separate call of the model, shown only your last 3 calls; not your owner\): 3 of them ended the same way \(unreachable: goTo \(151, 64, 41\): no path from \(10\.5, 64, -3\.5\)\) with nothing changed\..* Its advice, another way: Mine the sand over your head and climb out\.$/);
  assert.doesNotMatch(outputs[3], /second look/);
  assert.ok(outputs.every((o) => !/Noticed by code/.test(o)));
  // The task's own conversation never holds the second look's request; its call is counted in the run's usage.
  assert.ok(llm.requests[llm.requests.length - 1].items.every((i) => i.type !== "tool_call" || i.name !== "advise"));
  assert.equal(result.usage.llmCalls, 6);
  const seen = traces.filter((t) => t.type === "brain_stuck");
  assert.equal(seen.length, 1);
  assert.equal(seen[0].data.kind, "program error unreachable goTo");
  assert.equal(seen[0].data.count, 3);
  assert.equal(seen[0].data.verdict, "other_way");
  // The trace's result is what the model read.
  const traced = traces.filter((t) => t.type === "brain_tool").map((t) => String(t.data.result));
  assert.match(traced[2], /A second look, asked for by code/);
});

test("in the loop, on: an item more between the failures, or programs cut from outside, and nothing is said", async () => {
  setStuck("on");
  // Each failing walk picks something up on its way.
  const gains = setup([walk(1), walk(2), walk(3), walk(4), callTool("finish", { success: false, summary: "no way" })], (_code, world) => {
    world.inventory.sand = (world.inventory.sand ?? 0) + 1;
    return { status: "error", error: { code: "unreachable", message: "goTo (151, 64, 41): no path" } };
  });
  await gains.brain.run();
  assert.equal(gains.traces.filter((t) => t.type === "brain_stuck").length, 0);
  // The same program cut by a reflex five times (the dragon's landing, a ghast's fireball): run again each time, rightly.
  const cut = setup([walk(1), walk(1), walk(1), walk(1), walk(1), callTool("finish", { success: true, summary: "done" })], () => ({ status: "interrupted", error: { code: "aborted", message: "the program was interrupted: reflex show_to_dragon: the dragon is landing" } }));
  await cut.brain.run();
  assert.equal(cut.traces.filter((t) => t.type === "brain_stuck").length, 0);
  assert.ok(results(cut.llm.requests[cut.llm.requests.length - 1].items).every((r) => !/second look/.test(r.output)));
});

test('in the loop, on: a second look that says "go on", one that gives no answer, and a budget that is spent: nothing is said', async () => {
  setStuck("on");
  const goOn = setup([walk(1), walk(2), walk(3), callTool("advise", { verdict: "go_on", why: "it gets nearer", advice: "" }), walk(4), walk(5), callTool("finish", { success: false, summary: "no way" })]);
  await goOn.brain.run();
  const outputs = results(goOn.llm.requests[goOn.llm.requests.length - 1].items).map((r) => r.output);
  assert.equal(outputs.length, 5);
  assert.ok(outputs.every((o) => !/second look|Noticed by code/.test(o)));
  assert.deepEqual(goOn.traces.filter((t) => t.type === "brain_stuck").map((t) => t.data.verdict), ["go_on"]);
  assert.equal(goOn.llm.requests.filter((r) => r.system === STUCK_SYSTEM).length, 1);

  // An answer with no call of `advise`: stuck1 said its own paragraph then, stuck2 says nothing.
  const mute = setup([walk(1), walk(2), walk(3), { text: "It should try something else." }, callTool("finish", { success: false, summary: "no way" })]);
  await mute.brain.run();
  assert.ok(results(mute.llm.requests[mute.llm.requests.length - 1].items).every((r) => !/second look|Noticed by code/.test(r.output)));
  const missed = mute.traces.filter((t) => t.type === "brain_stuck");
  assert.equal(missed.length, 1);
  assert.equal(missed[0].data.said, null);
  assert.equal(missed[0].data.error, "no advise call that can be read");

  // The owner's budget ran out during the third walk: no call beside the task either.
  let walks = 0;
  const spent = setup([walk(1), walk(2), walk(3), callTool("finish", { success: false, summary: "no way" })], (code, world) => {
    walks += 1;
    return noPath(code, world);
  });
  (spent.llm as { limit?: () => string | null }).limit = () => (walks >= 3 ? "the budget of this month is spent" : null);
  await spent.brain.run();
  assert.ok(spent.llm.requests.every((r) => r.system !== STUCK_SYSTEM));
  const held = spent.traces.filter((t) => t.type === "brain_stuck");
  assert.equal(held.length, 1);
  assert.match(String(held[0].data.error), /budget/);
});

test("in the loop, body, watch and off: the model reads nothing and no call is made; body (the default of npm run agent, stuck4) and watch write what was seen to the trace", async () => {
  for (const mode of ["body", "watch", "off"] as const) {
    setStuck(mode);
    const { llm, brain, traces } = setup([walk(1), walk(2), walk(3), walk(4), walk(5), callTool("finish", { success: false, summary: "no way" })]);
    const result = await brain.run();
    assert.equal(result.usage.llmCalls, 6, mode);
    assert.ok(results(llm.requests[llm.requests.length - 1].items).every((r) => !/second look/.test(r.output)), mode);
    assert.ok(llm.requests.every((r) => r.system !== STUCK_SYSTEM), mode);
    const seen = traces.filter((t) => t.type === "brain_stuck").map((t) => `${t.data.mode} ${t.data.count}`);
    assert.deepEqual(seen, mode === "off" ? [] : ["watch 3"], mode);
  }
  // A process that never read the setting is off.
  setStuck(null);
  const { brain, traces } = setup([walk(1), walk(2), walk(3), callTool("finish", { success: false, summary: "no way" })]);
  await brain.run();
  assert.equal(traces.filter((t) => t.type === "brain_stuck").length, 0);
});
