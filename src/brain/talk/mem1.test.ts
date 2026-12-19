// mem1 (the owner's game of 2026-12-08): the agent's body killed its owner as a foe, the server wrote "... was slain by
// Dieter", and half a minute later the agent said "No, I didn't kill you": a chat message held the talk and
// the facts, nothing of what happened. Now the facts tell the last minutes (the body's reactions, the server's lines,
// deaths) and what the tasks that ended came to; after a start the journal's entries stand in.
// Fake body, scripted LLM.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TaskAgent } from "../agent";
import { FakeLlmClient, callTool, type FakeTurn } from "../llm/fakeClient";
import type { LlmClient, LlmRequest } from "../llm/types";
import { MemoryStore } from "../memory/store";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import type { BodyEvent } from "../../body/events";
import { fakeBody, type FakeBody } from "../testing/fakeBody";
import { LATELY, Lately, ago, latelyHead, latelyLine } from "./lately";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean, ms = 5000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await sleep(10);
  }
}

function talking(): FakeBody {
  const body = fakeBody((code, world) => {
    if (code === "make") world.inventory.stone_pickaxe = 1;
    return {};
  });
  body.username = () => "Bot";
  body.speak = async (to, text) => void body.addEvent({ type: "said", text, to });
  return body;
}

function agentOn(root: string, body: FakeBody, turns: FakeTurn[]) {
  const client = new FakeLlmClient(turns);
  const requests: LlmRequest[] = [];
  const llm: LlmClient = { name: "fake:mem1", complete: (request) => (requests.push({ ...request, items: [...request.items] }), client.complete(request)) };
  const agent = new TaskAgent({ llm, body, memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Bot"), queue: TaskQueue.open(root, "w", "Bot"), owners: ["Ada"], pollMs: 15, checkIntervalMs: 10 });
  return { agent, requests };
}
const lastUser = (r: LlmRequest): string => {
  const last = r.items[r.items.length - 1];
  return last.type === "user" ? last.text : "";
};

test("mem1: what an event is to the memory of the last minutes", () => {
  const at = { t: 0 };
  assert.equal(latelyLine({ ...at, type: "reflex", name: "defend", detail: "attacked by player from 1.5 blocks; killed player" }), "your body, by itself: defend: attacked by player from 1.5 blocks; killed player");
  assert.equal(latelyLine({ ...at, type: "chat", message: "Ada was slain by Bot", source: "system" }), 'the server wrote: "Ada was slain by Bot"');
  // Players' lines are the talk's, not this memory's; a hurt is none of it.
  assert.equal(latelyLine({ ...at, type: "chat", message: "<Ada> hi", source: "chat" }), null);
  assert.equal(latelyLine({ ...at, type: "heard", from: "Ada", text: "hi", whisper: false }), null);
  assert.equal(latelyLine({ ...at, type: "damage", amount: 2, health: 18 }), null);
  assert.equal(latelyLine({ ...at, type: "death", position: { x: 1.5, y: 64, z: -3.2 }, dimension: "overworld", carried: {} }), "you died at (1, 64, -4) in overworld");
  assert.equal(latelyLine({ ...at, type: "struck", by: "Ada", hits: 1, foe: false, became: false, minutes: 0, health: 19 }), "Ada hit you");
  assert.equal(latelyLine({ ...at, type: "struck", by: "Ada", hits: 3, foe: false, became: false, minutes: 0, health: 17 }), null);
  assert.match(latelyLine({ ...at, type: "struck", by: "Ada", hits: 4, foe: true, became: true, minutes: 5, health: 16 }) ?? "", /^Ada hit you 4 times within half a minute: a foe to your body from then on/);
  assert.deepEqual([ago(40_000), ago(89_000), ago(3 * 60_000), ago(2 * 3600_000)], ["40 s ago", "89 s ago", "3 min ago", "2 h ago"]);
});

test("mem1: the last minutes kept: oldest first with their age, a line that repeats told once, the old ones and the overflow dropped", () => {
  const events: BodyEvent[] = [];
  const body = { eventCursor: () => events.length, eventsSince: (cursor: number) => events.slice(cursor) };
  const now = 10_000_000;
  const lately = new Lately(body);
  assert.deepEqual(lately.lines(now), []);
  events.push({ t: now - 20 * 60_000, type: "reflex", name: "flee", detail: "long ago" });
  events.push({ t: now - 100_000, type: "reflex", name: "eat", detail: "ate bread" });
  events.push({ t: now - 80_000, type: "reflex", name: "eat", detail: "ate bread" });
  events.push({ t: now - 40_000, type: "reflex", name: "defend", detail: `attacked by player from 1.5 blocks; killed player${"!".repeat(400)}` });
  events.push({ t: now - 38_000, type: "chat", message: "Ada was slain by Bot", source: "system" });
  const [head, ...lines] = lately.lines(now);
  assert.equal(head, latelyHead(true));
  assert.match(head, /^- what happened in your last 15 minutes, oldest first: .* tell of it as "I", never as "my body"\) and the server's own messages\. A fight, a kill or a death that is not among these did not happen in that time:$/);
  assert.equal(lines.length, 3, "the reaction of 20 minutes ago is out, the meal told once");
  assert.equal(lines[0], "  - 80 s ago: your body, by itself: eat: ate bread");
  assert.ok(lines[1].startsWith("  - 40 s ago: your body, by itself: defend: attacked by player from 1.5 blocks; killed player!") && lines[1].endsWith("...") && lines[1].length < LATELY.clip + 30);
  assert.equal(lines[2], '  - 38 s ago: the server wrote: "Ada was slain by Bot"');
  // Nothing new: the same again, the ages later.
  assert.equal(lately.lines(now + 30_000)[3], '  - 68 s ago: the server wrote: "Ada was slain by Bot"');
  for (let i = 0; i < 40; i++) events.push({ t: now + i, type: "chat", message: `line ${i}`, source: "system" });
  const many = lately.lines(now + 100);
  // More than a message tells: the newest, and the head does not say that this is all.
  assert.equal(many.length, LATELY.lines + 1);
  assert.equal(many[0], latelyHead(false));
  assert.ok(!many[0].includes("did not happen"));
  assert.match(many[many.length - 1], /line 39/);
});

test("mem1: a chat message tells what happened while the agent waited, and what its ended task came to; after a start the journal's entry", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-mem1-test-"));
  const body = talking();
  const { agent, requests } = agentOn(root, body, [
    // The task: a plan, a program, the finish.
    callTool("update_plan", { steps: [{ title: "Make a stone pickaxe", done_when: { type: "inventory", item: "stone_pickaxe", count: 1 } }] }),
    callTool("run_program", { code: "make", timeout_seconds: null }),
    callTool("finish", { success: true, summary: "Made the pickaxe from three cobblestone.", criterion_observed: null }),
    // The chat turns: no tool.
    { calls: [] },
    { calls: [] },
    { calls: [] }
  ]);
  agent.addTask({ goal: "Obtain a stone pickaxe.", by: "Ada" });
  const running = agent.run();
  let message = "";
  try {
    await until(() => agent.status().ended.length === 1);
    await sleep(60);
    const before = requests.length;
    // While it waits: its body fights by itself, the server says who died.
    body.addEvent({ type: "reflex", name: "defend", detail: "attacked by player from 1.5 blocks; killed player" });
    body.addEvent({ type: "chat", message: "Ada was slain by Bot", source: "system" });
    await sleep(60);
    body.addEvent({ type: "heard", from: "Ada", text: "you killed me", whisper: true });
    await until(() => requests.length > before);
    message = lastUser(requests[requests.length - 1]);
  } finally {
    agent.stop();
    await running;
  }
  assert.match(message, /- tasks ended lately: "Obtain a stone pickaxe\." finished \d+ s ago: Made the pickaxe from three cobblestone\.\n/);
  const head = message.indexOf(latelyHead(true));
  assert.ok(head > 0, message);
  const told = message.slice(head).split("\n").slice(1, 3);
  assert.match(told[0], /^ {2}- \d+ s ago: your body, by itself: defend: attacked by player from 1\.5 blocks; killed player$/);
  assert.match(told[1], /^ {2}- \d+ s ago: the server wrote: "Ada was slain by Bot"$/);

  // A new start on the same memory: nothing happened to this process, and the task of before is told from the journal.
  const again = talking();
  const second = agentOn(root, again, [{ calls: [] }]);
  const run2 = second.agent.run();
  try {
    await sleep(40);
    again.addEvent({ type: "heard", from: "Ada", text: "what did you do last?", whisper: true });
    await until(() => second.requests.length > 0);
  } finally {
    second.agent.stop();
    await run2;
  }
  const later = lastUser(second.requests[0]);
  assert.match(later, /- tasks ended lately: "Obtain a stone pickaxe\." finished \d+ s ago: Made the pickaxe from three cobblestone\.\n/);
  assert.ok(!later.includes("what happened in your last"), "nothing happened to it yet: no head");
});
