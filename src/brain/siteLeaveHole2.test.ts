// hole2 (docs/phases/hole2.md), the owner's word of 2026-12-15: the building site's rule (w16: the body takes its helper
// blocks down again between programs) ends with the task that builds. Until this round it was set when a task began and
// stayed until the next one did: Toby, half an hour after a building task was cancelled and with no task since, was walked
// out of his night hole by the clean-up again and again (runs/2026-12-15_agent_Toby.jsonl from 2088 s).
// At the task's end the helper blocks are taken down once by code (BrainBody.tidyHelpers, ct35), within SITE_LEAVE_MS, then
// the rule is off, whatever became of the tidying. Scripted LLM, fake body.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { SITE_LEAVE_MS, TaskAgent, type TaskAgentOptions } from "./agent";
import { FakeLlmClient, callTool, type FakeTurn } from "./llm/fakeClient";
import type { LlmClient, LlmRequest, UserItem } from "./llm/types";
import { MemoryStore } from "./memory/store";
import type { TaskRoute } from "./router";
import { TaskQueue } from "./tasks/queue";
import { TaskStore } from "./tasks/store";
import { fakeBody, type FakeBody, type ProgramBehaviour } from "./testing/fakeBody";

type Tidy = (options: { timeoutMs: number; signal?: AbortSignal }) => Promise<string>;
type SiteBody = FakeBody & { calls: string[] };

const DUG = "dug back 2 of the blocks it placed to stand on and walk over";

/** A body that notes the site's rule and the tidying, in the order they are asked for. */
function siteBody(behaviour: ProgramBehaviour = () => ({}), tidy: Tidy = async () => DUG): SiteBody {
  const body = fakeBody(behaviour) as SiteBody;
  body.calls = [];
  body.siteTidy = (on) => void body.calls.push(on ? "rule on" : "rule off");
  body.tidyHelpers = async (options) => {
    body.calls.push(`tidy ${options.timeoutMs}`);
    return tidy(options);
  };
  return body;
}

const goalOf = (request: LlmRequest): string => /^Goal: (.*)$/m.exec((request.items[0] as UserItem).text)?.[1] ?? "";

/** One scripted model per goal, as each task has a context of its own. */
function perGoal(scripts: Record<string, FakeTurn[]>): LlmClient {
  const clients = Object.fromEntries(Object.entries(scripts).map(([goal, turns]) => [goal, new FakeLlmClient(turns)]));
  return {
    name: "fake:per-goal",
    complete: (request) => {
      const client = clients[goalOf(request)];
      if (!client) throw new Error(`no script for the goal "${goalOf(request)}"`);
      return client.complete(request);
    }
  };
}

const routeOf = (groups: string[], partOf?: string[]): TaskRoute => ({ groups, agents: null, by: "model", why: "the test's word", ...(partOf ? { partOf } : {}) });
/** The router of these tests: a goal that begins with "Build" builds. */
const router = { route: async (entry: { goal: string }) => routeOf(entry.goal.startsWith("Build") ? ["building"] : []) };

function agentWith(llm: LlmClient, body: FakeBody, options: Partial<TaskAgentOptions> = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-hole2-test-"));
  const s = { memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Bot"), queue: TaskQueue.open(root, "w", "Bot") };
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const agent = new TaskAgent({ llm, body, ...s, pollMs: 15, checkIntervalMs: 10, untilEmpty: true, router, trace: (type, data) => void traces.push({ type, data }), ...options });
  return { agent, queue: s.queue, traces, root };
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function until(check: () => boolean, ms = 3000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await sleep(10);
  }
}

const BED = { type: "inventory", item: "*_bed", min: 1 };
const plan = callTool("update_plan", { steps: [{ title: "Work", status: "in_progress", done_when: BED, note: null }], criterion: null });
const finish = (success = true) => callTool("finish", { success, summary: success ? "done" : "it cannot be done", criterion_observed: null });
const BUILD = "Build a hut by the shore.";
const WOOD = "Collect 3 logs.";

test("hole2: the limit of the tidying at a building task's end is the one a builder that leaves has (ct35)", () => {
  assert.equal(SITE_LEAVE_MS, 45_000);
});

for (const [how, success, outcome] of [["finished", true, "finished"], ["given up", false, "gave_up"]] as const) {
  test(`hole2: a building task ${how}: its helper blocks taken down once by code, then the site's rule is off`, async () => {
    const body = siteBody();
    const { agent, queue, traces } = agentWith(new FakeLlmClient([finish(success)]), body);
    queue.add({ goal: BUILD, by: "cli" });
    const status = await agent.run();
    assert.deepEqual(status.ended.map((e) => e.outcome), [outcome]);
    assert.deepEqual(body.calls, ["rule on", `tidy ${SITE_LEAVE_MS}`, "rule off"]);
    const types = traces.map((t) => t.type);
    assert.ok(types.indexOf("agent_site_left") > types.indexOf("agent_task_end"), "after the task's end is told");
    assert.equal(traces.find((t) => t.type === "agent_site_left")?.data.did, DUG);
  });
}

test("hole2: a building task cancelled: the bot tidies before it waits, and the rule is off", async () => {
  const body = siteBody(async (code, world) => {
    if (code === "long") {
      setTimeout(() => command.cancel(command.list().find((t) => t.goal === BUILD)?.id ?? "", "dashboard"), 30);
      await world.sleep(5000);
    }
    return {};
  });
  const { agent, queue, root } = agentWith(new FakeLlmClient([plan, callTool("run_program", { code: "long", timeout_seconds: null })]), body);
  const command = TaskQueue.open(root, "w", "Bot");
  queue.add({ goal: BUILD, by: "cli" });
  const status = await agent.run();
  assert.deepEqual(status.ended.map((e) => [e.outcome, e.summary]), [["cancelled", "cancelled: cancelled by dashboard"]]);
  assert.deepEqual(body.calls, ["rule on", `tidy ${SITE_LEAVE_MS}`, "rule off"]);
});

test("hole2: a part of a building task (a sub-agent's) is a building task here too", async () => {
  const body = siteBody();
  const { agent, queue } = agentWith(new FakeLlmClient([finish()]), body, { router: { route: async () => routeOf([], ["building"]) } });
  queue.add({ goal: "Fetch 64 sand for the hut.", by: "Alex" });
  await agent.run();
  assert.deepEqual(body.calls, ["rule on", `tidy ${SITE_LEAVE_MS}`, "rule off"]);
});

test("hole2: a task that builds nothing: no tidying at its end (the rule was never on)", async () => {
  const body = siteBody();
  const { agent, queue, traces } = agentWith(new FakeLlmClient([finish()]), body);
  queue.add({ goal: WOOD, by: "cli" });
  await agent.run();
  assert.deepEqual(body.calls, ["rule off"], "set at the task's start, as before");
  assert.ok(!traces.some((t) => t.type === "agent_site_left"));
});

test("hole2: nothing to take down, or a body that cannot: the rule is off all the same, and nothing is traced", async () => {
  const nothing = siteBody(() => ({}), async () => "");
  const first = agentWith(new FakeLlmClient([finish()]), nothing);
  first.queue.add({ goal: BUILD, by: "cli" });
  await first.agent.run();
  assert.deepEqual(nothing.calls, ["rule on", `tidy ${SITE_LEAVE_MS}`, "rule off"]);
  assert.ok(!first.traces.some((t) => t.type === "agent_site_left"));

  const bare = siteBody();
  delete (bare as { tidyHelpers?: unknown }).tidyHelpers;
  const second = agentWith(new FakeLlmClient([finish()]), bare);
  second.queue.add({ goal: BUILD, by: "cli" });
  await second.agent.run();
  assert.deepEqual(bare.calls, ["rule on", "rule off"]);
});

test("hole2: the tidying fails: said in the trace, and the rule is off", async () => {
  const body = siteBody(() => ({}), async () => {
    throw new Error("not done within 50 s");
  });
  const { agent, queue, traces } = agentWith(new FakeLlmClient([finish()]), body);
  queue.add({ goal: BUILD, by: "cli" });
  const status = await agent.run();
  assert.deepEqual(status.ended.map((e) => e.outcome), ["finished"], "the task's own end stands");
  assert.deepEqual(body.calls, ["rule on", `tidy ${SITE_LEAVE_MS}`, "rule off"]);
  assert.equal(traces.find((t) => t.type === "agent_site_left")?.data.error, "not done within 50 s");
});

test("hole2: a task that comes while it tidies cuts the tidying; what is left stays, the rule is off, the task is worked", async () => {
  let cutBy: string | null = null;
  let tidying = false;
  const body = siteBody(() => ({}), (options) =>
    new Promise<string>((resolve) => {
      tidying = true;
      options.signal?.addEventListener("abort", () => {
        cutBy = String(options.signal?.reason);
        resolve("dug back 1 of the blocks it placed to stand on and walk over");
      });
    })
  );
  const llm = perGoal({ [BUILD]: [finish()], [WOOD]: [finish()] });
  const { agent, queue, traces } = agentWith(llm, body);
  queue.add({ goal: BUILD, by: "cli" });
  const running = agent.run();
  await until(() => tidying);
  // A write that brings no task to work on does not cut it: a task added and cancelled at once.
  queue.cancel(queue.add({ goal: "Never run." }).task.id, "Dev");
  await sleep(80);
  assert.equal(cutBy, null, "a cancel of a waiting task is no task that came");
  queue.add({ goal: WOOD, by: "cli" });
  const status = await running;
  assert.equal(cutBy, "a task came");
  assert.deepEqual(status.ended.map((e) => [e.goal, e.outcome]), [[BUILD, "finished"], [WOOD, "finished"]]);
  assert.deepEqual(body.calls, ["rule on", `tidy ${SITE_LEAVE_MS}`, "rule off", "rule off"], "off at the building task's end, and as ever at the next task's start");
  assert.equal(traces.find((t) => t.type === "agent_site_left")?.data.cut, "a task came");
});

test("hole2: an owner's order that comes while it tidies cuts the tidying, and is carried out", async () => {
  let cutBy: string | null = null;
  let tidying = false;
  const body = siteBody(() => ({}), (options) =>
    new Promise<string>((resolve) => {
      tidying = true;
      options.signal?.addEventListener("abort", () => {
        cutBy = String(options.signal?.reason);
        resolve("");
      });
    })
  );
  const { agent, queue, traces } = agentWith(new FakeLlmClient([finish()]), body);
  queue.add({ goal: BUILD, by: "cli" });
  const running = agent.run();
  await until(() => tidying);
  assert.equal(agent.requestOrder({ player: "Ada", kind: "come" }), "On it: come to Ada.");
  await running;
  assert.equal(cutBy, "an order came");
  assert.deepEqual(body.calls, ["rule on", `tidy ${SITE_LEAVE_MS}`, "rule off"]);
  const types = traces.map((t) => t.type);
  assert.ok(types.indexOf("agent_order_start") > types.indexOf("agent_site_left"), "the order after the rule is off");
  assert.equal(traces.find((t) => t.type === "agent_order_end")?.data.status, "ok");
});

test("hole2: the agent stops while its building task runs: no tidying and the rule stays (a sub-agent that is closed tidies as it leaves, ct35)", async () => {
  const body = siteBody(async (code, world) => {
    if (code === "long") await world.sleep(5000);
    return {};
  });
  const { agent, queue } = agentWith(new FakeLlmClient([plan, callTool("run_program", { code: "long", timeout_seconds: null })]), body);
  queue.add({ goal: BUILD, by: "cli" });
  const running = agent.run();
  await until(() => body.programs.length === 1);
  agent.stop();
  await running;
  assert.deepEqual(body.calls, ["rule on"]);
});

test("hole2: the agent stops while it tidies: the tidying is cut and the rule stays, for the tidying as it leaves", async () => {
  let cutBy: string | null = null;
  let tidying = false;
  const body = siteBody(() => ({}), (options) =>
    new Promise<string>((resolve) => {
      tidying = true;
      options.signal?.addEventListener("abort", () => {
        cutBy = String(options.signal?.reason);
        resolve("dug back 1 of the blocks it placed to stand on and walk over");
      });
    })
  );
  const { agent, queue, traces } = agentWith(new FakeLlmClient([finish()]), body);
  queue.add({ goal: BUILD, by: "cli" });
  const running = agent.run();
  await until(() => tidying);
  agent.stop();
  await running;
  assert.equal(cutBy, "the agent stops");
  assert.deepEqual(body.calls, ["rule on", `tidy ${SITE_LEAVE_MS}`], "the rule is not turned off");
  assert.equal(traces.find((t) => t.type === "agent_site_left")?.data.cut, "the agent stops");
});

test("hole2: a building task set aside for an urgent one: the urgent one does not wait for a tidying; the rule is on again when the task goes on, and off at its end", async () => {
  const body = siteBody(async (code, world) => {
    if (code === "long") {
      queue.add({ goal: WOOD, priority: "urgent", by: "test" });
      await world.sleep(5000);
    }
    return {};
  });
  const llm = perGoal({
    [BUILD]: [plan, callTool("run_program", { code: "long", timeout_seconds: null }), finish()],
    [WOOD]: [finish()]
  });
  const { agent, queue } = agentWith(llm, body);
  queue.add({ goal: BUILD, by: "cli" });
  const status = await agent.run();
  assert.deepEqual(status.ended.map((e) => [e.goal, e.outcome]), [[BUILD, "set_aside"], [WOOD, "finished"], [BUILD, "finished"]]);
  assert.deepEqual(body.calls, ["rule on", "rule off", "rule on", `tidy ${SITE_LEAVE_MS}`, "rule off"]);
});
