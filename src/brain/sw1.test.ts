// sw1 (the owner's word of 2026-12-08): for `npm run agent` and `npm run up` the whole building part is off until it
// is switched on by hand (BRAIN_BUILD), because a design costs real money. Off, a building task is not worked at all:
// it ends before its first turn, and the agent says in the game's chat at once that building must be switched on.
// Everything else is worked as always; an eval run (no closed group, BRAIN_BUILD unset: auto) is as before.
// Fake body, scripted LLM.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { AGENT_BUILD_DEFAULT, BUILD_OFF_JOIN_LINE, BUILD_SWITCH_HOW, buildClosed, buildToolsSetting } from "../build/agentTools";
import { red } from "../core/red";
import { TaskAgent, type TaskAgentOptions } from "./agent";
import { FakeLlmClient, callTool } from "./llm/fakeClient";
import type { LlmClient, LlmRequest } from "./llm/types";
import { MemoryStore } from "./memory/store";
import type { TaskRoute } from "./router";
import { TaskQueue } from "./tasks/queue";
import { TaskStore } from "./tasks/store";
import { fakeBody, type FakeBody } from "./testing/fakeBody";

type TalkingBody = FakeBody & { spoken: Array<{ to: string | null; text: string }> };

function talkingBody(): TalkingBody {
  const body = fakeBody() as TalkingBody;
  body.spoken = [];
  body.username = () => "Bot";
  body.speak = async (to, text) => {
    body.spoken.push({ to, text });
    body.addEvent({ type: "said", text, to });
  };
  return body;
}

function agentWith(llm: LlmClient, body: FakeBody, options: Partial<TaskAgentOptions>) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-sw1-test-"));
  const s = { memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Bot"), queue: TaskQueue.open(root, "w", "Bot") };
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const agent = new TaskAgent({ llm, body, ...s, pollMs: 15, checkIntervalMs: 10, untilEmpty: true, trace: (type, data) => void traces.push({ type, data }), ...options });
  return { agent, queue: s.queue, traces };
}

const finish = callTool("finish", { success: true, summary: "done", criterion_observed: null });
const routeOf = (groups: string[]): TaskRoute => ({ groups, agents: null, by: "model", why: "the test's word" });

test("the switch: unset it is off for npm run agent and auto for an eval run; a value is the value; off closes the three building groups", () => {
  assert.equal(AGENT_BUILD_DEFAULT, "off");
  assert.equal(buildToolsSetting({}, AGENT_BUILD_DEFAULT), "off");
  assert.equal(buildToolsSetting({ BRAIN_BUILD: " " }, AGENT_BUILD_DEFAULT), "off");
  assert.equal(buildToolsSetting({}), "auto", "an eval run");
  for (const value of ["auto", "on", "off"] as const) assert.equal(buildToolsSetting({ BRAIN_BUILD: value }, AGENT_BUILD_DEFAULT), value);
  assert.throws(() => buildToolsSetting({ BRAIN_BUILD: "yes" }, AGENT_BUILD_DEFAULT), /BRAIN_BUILD must be on, off or auto/);
  assert.equal(buildClosed("auto"), null);
  assert.equal(buildClosed("on"), null);
  const closed = buildClosed("off");
  assert.deepEqual(closed?.groups, ["building", "settlement", "town"]);
  assert.ok(closed?.chat.includes(BUILD_SWITCH_HOW) && closed.summary.includes(BUILD_SWITCH_HOW));
  assert.ok((closed?.chat.length ?? 999) <= 200, "one chat line");
});

test("building off: a building task from the command line is not worked: no model call, given up with why, and a public chat line at once", async () => {
  const body = talkingBody();
  const requests: LlmRequest[] = [];
  const llm: LlmClient = { name: "fake:sw1", complete: (r) => (requests.push(r), Promise.reject(new Error("no model call for a refused task"))) };
  const closed = buildClosed("off")!;
  const { agent, queue, traces } = agentWith(llm, body, { closedGroups: closed, router: { route: async () => routeOf(["building"]) } });
  queue.add({ goal: "Build a beach house at the shore.", by: "cli" });
  const status = await agent.run();
  assert.equal(requests.length, 0);
  assert.deepEqual(status.ended.map((e) => [e.outcome, e.summary]), [["gave_up", closed.summary]]);
  assert.deepEqual([queue.list()[0].state, queue.list()[0].outcome], ["done", "gave_up"]);
  assert.deepEqual(body.spoken, [{ to: null, text: closed.chat }], "in public chat, as the code wrote it (no profile here)");
  const refused = traces.find((t) => t.type === "agent_task_refused");
  assert.deepEqual([refused?.data.group, refused?.data.goal], ["building", "Build a beach house at the shore."]);
  assert.ok(!traces.some((t) => t.type === "agent_task_start"), "it never started");
});

test("building off without a router: the goal's words decide, and a settlement is closed as a house is; a task that is not about building is worked", async () => {
  const body = talkingBody();
  const llm = new FakeLlmClient([finish]);
  const { agent, queue } = agentWith(llm, body, { closedGroups: buildClosed("off")! });
  queue.add({ goal: "Build a village of six houses by the river.", by: "Ada" });
  queue.add({ goal: "Craft a stone pickaxe.", by: "Ada" });
  const status = await agent.run();
  assert.deepEqual(status.ended.map((e) => e.outcome).sort(), ["finished", "gave_up"]);
  assert.equal(status.ended.find((e) => e.outcome === "gave_up")?.goal, "Build a village of six houses by the river.");
  assert.equal(body.spoken.filter((s) => /switched off/.test(s.text)).length, 1);
});

test("building off: a part another agent gave (a parent, a teammate) ends the same way and nothing is said in chat: that agent reads the task's end", async () => {
  const body = talkingBody();
  const llm: LlmClient = { name: "fake:sw1", complete: () => Promise.reject(new Error("no model call")) };
  const { agent, queue } = agentWith(llm, body, { closedGroups: buildClosed("off")!, knownAgents: () => ["Alex"], router: { route: async () => routeOf(["building", "settlement"]) } });
  queue.add({ goal: "Build the foundation of plot 3.", by: "Alex" });
  const status = await agent.run();
  assert.deepEqual(status.ended.map((e) => e.outcome), ["gave_up"]);
  assert.deepEqual(body.spoken, []);
});

test("no closed group (an eval run, or building switched on): the same building task is worked", async () => {
  const body = talkingBody();
  const llm = new FakeLlmClient([finish]);
  const { agent, queue } = agentWith(llm, body, { router: { route: async () => routeOf(["building"]) } });
  queue.add({ goal: "Build a beach house at the shore.", by: "cli" });
  const status = await agent.run();
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"]);
  assert.deepEqual(body.spoken.filter((s) => /switched off/.test(s.text)), []);
});

test("sw1b: the starter's line at the join goes into public chat once, as written without a profile, and names the switch", async () => {
  const body = talkingBody();
  const llm: LlmClient = { name: "fake:sw1", complete: () => Promise.reject(new Error("no model call")) };
  const { agent, traces } = agentWith(llm, body, { closedGroups: buildClosed("off")! });
  await agent.announce(BUILD_OFF_JOIN_LINE);
  assert.deepEqual(body.spoken, [{ to: null, text: BUILD_OFF_JOIN_LINE }]);
  assert.ok(BUILD_OFF_JOIN_LINE.includes("BRAIN_BUILD=auto") && BUILD_OFF_JOIN_LINE.length <= 200, "one chat line");
  assert.ok(traces.some((t) => t.type === "talk_said" && t.data.why === "announce" && t.data.whisper === false));
  // A body that cannot speak: nothing, and no error.
  const mute = fakeBody();
  await agentWith(llm, mute, {}).agent.announce(BUILD_OFF_JOIN_LINE);
});

test("a red line is red unless NO_COLOR is set, line by line", () => {
  assert.equal(red("off", {}), "\x1b[1;31moff\x1b[0m");
  assert.equal(red("a\n\nb", {}), "\x1b[1;31ma\x1b[0m\n\n\x1b[1;31mb\x1b[0m");
  assert.equal(red("off", { NO_COLOR: "1" }), "off");
});
