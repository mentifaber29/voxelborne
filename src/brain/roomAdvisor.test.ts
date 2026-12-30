// 8j: the model decides what a full inventory throws out (roomAdvisor.ts): the request it gets (the goal, the plan and
// its step, what is being gathered, the inventory, the kit, the packs' kit lines), the answer read, counted and traced,
// a failure that makes no room, the task's cap on requests.
import assert from "node:assert/strict";
import { test } from "node:test";
import { kitLines, type RoomRequest } from "../body/roomChoice";
import { FakeLlmClient, callTool } from "./llm/fakeClient";
import { ModelRoomAdvisor, ROOM_CALLS_PER_TASK, ROOM_SYSTEM, packKitLines, parseRoomAnswer, roomAdvisorKnobs, roomText, type RoomContext } from "./roomAdvisor";

const request: RoomRequest = {
  asking: "mc.gatherFood (to 16 meals) > a mutton lying with no slot for it",
  wanted: ["beef", "porkchop", "mutton", "mutton"],
  free: 0,
  slotsWanted: 4,
  slots: [
    { name: "cobblestone", count: 64 },
    { name: "raw_copper", count: 12 },
    { name: "cocoa_beans", count: 64 },
    { name: "wooden_pickaxe", count: 1, uses: "29/59" }
  ],
  worn: { head: "golden_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots", offhand: "shield" },
  kit: kitLines(),
  dimension: "overworld"
};

const context: RoomContext = {
  goal: "Collect 128 cocoa beans and bring them to the owner",
  plan: "1. [done] Find a jungle\n2. [in progress] Collect cocoa beans from the jungle trees",
  step: "2. Collect cocoa beans from the jungle trees",
  packs: ["nether"]
};

test("the request's text: the goal, the step and the plan, what asks and what is gathered, the slots with the uses, the worn, the kit, the packs' kit lines", () => {
  const text = roomText(request, context, (id) => (id === "nether" ? "- Go in with a sword, 3 shields, carried food.\n- Fortresses stand at y 48 to 80.\nplain text with kit" : undefined));
  assert.match(text, /^Goal of the task: Collect 128 cocoa beans and bring them to the owner$/m);
  assert.match(text, /^The step it is on: 2\. Collect cocoa beans from the jungle trees$/m);
  assert.match(text, /2\. \[in progress\] Collect cocoa beans/);
  assert.match(text, /^Asking for room: mc\.gatherFood \(to 16 meals\) > a mutton lying with no slot for it; it is gathering beef, porkchop, mutton, mutton\.$/m);
  assert.match(text, /^Free slots: 0 of 36; wanted free: 4\. Dimension: overworld\.$/m);
  assert.match(text, /cocoa_beans 64; wooden_pickaxe 1 \(uses 29\/59\)/);
  assert.match(text, /^Worn: head golden_helmet, chest iron_chestplate, legs iron_leggings, feet iron_boots, offhand shield\.$/m);
  // 18j (woodReserve.ts WOOD_START): the first gathering and a restock 26 logs (104; wood1, 24 before it), 16 (64) on the line.
  assert.match(text, /^- Wood always carried: 104 planks' worth \(26 logs/m);
  assert.match(text, /^- Go in with a sword, 3 shields, carried food\. \(pack nether\)$/m);
  assert.doesNotMatch(text, /Fortresses stand/, "a pack's lines on other things are not sent");
  assert.ok(text.length < 4000, `${text.length} characters`);
});

test("packKitLines: the bullets on carrying or a kit, clipped", () => {
  const long = `- Carry ${"x".repeat(400)}`;
  const lines = packKitLines(`intro kit\n- A kit line.\n- Nothing here.\n${long}`);
  assert.equal(lines.length, 2);
  assert.equal(lines[0], "- A kit line.");
  assert.ok(lines[1].length <= 260 && lines[1].endsWith("..."));
});

test("parseRoomAnswer: the items and counts, names without minecraft:, bad entries left out; not JSON or no list: null", () => {
  assert.deepEqual(parseRoomAnswer(JSON.stringify({ items: [{ item: "minecraft:raw_copper", count: 12 }, { item: "x", count: 0 }, { item: "", count: 3 }, { item: "gravel", count: "6" }], reason: " junk " })), { items: [{ item: "raw_copper", count: 12 }, { item: "gravel", count: 6 }], reason: "junk" });
  assert.deepEqual(parseRoomAnswer(JSON.stringify({ items: [], reason: "all needed" })), { items: [], reason: "all needed" });
  assert.equal(parseRoomAnswer("{"), null);
  assert.equal(parseRoomAnswer(JSON.stringify({ reason: "r" })), null);
});

test("a request: one user message under the role, the tool's answer read, counted and traced", async () => {
  const llm = new FakeLlmClient([callTool("throw_out", { items: [{ item: "raw_copper", count: 12 }], reason: "copper serves no step" }, { usage: { inputTokens: 1700, outputTokens: 50 } })]);
  const counted: number[] = [];
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const advisor = new ModelRoomAdvisor({ llm, signal: new AbortController().signal, context: () => context, count: (u) => counted.push(u.inputTokens), trace: (type, data) => traces.push({ type, data }) });
  const outcome = await advisor.advise(request, new AbortController().signal);
  assert.deepEqual(outcome.answer, { items: [{ item: "raw_copper", count: 12 }], reason: "copper serves no step" });
  assert.equal(outcome.inputTokens, 1700);
  assert.deepEqual(counted, [1700]);
  assert.equal(traces[0].type, "brain_room");
  assert.equal(traces[0].data.step, context.step);
  const sent = llm.requests[0];
  assert.equal(sent.system, ROOM_SYSTEM);
  assert.deepEqual(sent.tools.map((t) => t.name), ["throw_out"]);
  assert.equal(sent.items.length, 1);
  assert.match(sent.items[0].type === "user" ? sent.items[0].text : "", /Goal of the task: Collect 128 cocoa beans/);
  assert.equal(advisor.used(), 1);
});

test("no tool call, a failure, the run stopped, the cap: no answer, nothing to throw", async () => {
  const quiet = new ModelRoomAdvisor({ llm: new FakeLlmClient([{ text: "I would keep it all." }]), signal: new AbortController().signal, context: () => context, count: () => undefined, trace: () => undefined });
  const none = await quiet.advise(request, new AbortController().signal);
  assert.equal(none.answer, null);
  assert.equal(none.error, "no throw_out call");
  const failing = new ModelRoomAdvisor({
    llm: { name: "fake:down", complete: async () => Promise.reject(new Error("503 from the provider")) },
    signal: new AbortController().signal,
    context: () => context,
    count: () => undefined,
    trace: () => undefined
  });
  const failed = await failing.advise(request, new AbortController().signal);
  assert.equal(failed.answer, null);
  assert.match(failed.error ?? "", /503/);
  const stop = new AbortController();
  stop.abort();
  const stopped = new ModelRoomAdvisor({ llm: new FakeLlmClient([]), signal: stop.signal, context: () => context, count: () => undefined, trace: () => undefined });
  assert.equal((await stopped.advise(request, new AbortController().signal)).answer, null);
  // 20f2 (roomAdvisorKnobs.uncapped): the cap is the line's (ROOM_UNCAPPED=off); with it gone the 41st request goes out.
  roomAdvisorKnobs.uncapped = false;
  try {
    const capped = new ModelRoomAdvisor({ llm: new FakeLlmClient([]), signal: new AbortController().signal, context: () => context, count: () => undefined, trace: () => undefined });
    (capped as unknown as { calls: number }).calls = ROOM_CALLS_PER_TASK;
    assert.match((await capped.advise(request, new AbortController().signal)).error ?? "", /used up/);
  } finally {
    roomAdvisorKnobs.uncapped = true;
  }
  const uncapped = new ModelRoomAdvisor({ llm: new FakeLlmClient([callTool("throw_out", { items: [{ item: "raw_copper", count: 12 }], reason: "unused" })]), signal: new AbortController().signal, context: () => context, count: () => undefined, trace: () => undefined });
  (uncapped as unknown as { calls: number }).calls = ROOM_CALLS_PER_TASK;
  const past = await uncapped.advise(request, new AbortController().signal);
  assert.deepEqual(past.answer?.items, [{ item: "raw_copper", count: 12 }], "20f2: the 41st asked and answered");
  assert.equal(uncapped.used(), ROOM_CALLS_PER_TASK + 1);
});

test("8t: the stamp an answer asked ahead holds for: the goal and the step, not the plan's other lines", () => {
  let now: RoomContext = context;
  const advisor = new ModelRoomAdvisor({ llm: new FakeLlmClient([]), signal: new AbortController().signal, context: () => now, count: () => undefined, trace: () => undefined });
  const first = advisor.stamp();
  now = { ...context, plan: `${context.plan}\n3. [pending] Bring them to the owner`, packs: ["food"] };
  assert.equal(advisor.stamp(), first, "the plan's other steps and the packs: the same");
  now = { ...context, step: "3. Bring them to the owner" };
  assert.notEqual(advisor.stamp(), first, "the step moved on");
  now = { ...context, step: null };
  assert.match(advisor.stamp(), /no step$/);
  assert.equal(advisor.used(), 0, "no call for it");
});
