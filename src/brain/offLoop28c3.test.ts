// Round 28c3 (docs/phases/28c3.md): the agent's queue look, the dashboard's look and the seat's heartbeat off the event
// loop, so that a stall of the box's shares (the memory directory, the lock directory) does not hold the owner's agent.
// A share that stalls is stood in for as in trace28c.test.ts and agentTrace28c2.test.ts: every call into it begun in the
// stall waits until the stall is over, the synchronous ones on the event loop (the line), the looks' on their own thread
// (src/core/offLoop.ts), the traces' appends in a timer. A second process that writes during the stall is a worker thread
// of its own, outside the stall, as a command (`npm run agent -- --add`) or another agent process is.
import { test } from "node:test";
import "../core/testing/keepLoop";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { TaskAgent } from "./agent";
import { FakeLlmClient, callTool } from "./llm/fakeClient";
import { MemoryStore } from "./memory/store";
import { TaskQueue } from "./tasks/queue";
import { TaskStore } from "./tasks/store";
import { fakeBody } from "./testing/fakeBody";
import { Budget } from "../control/budget";
import { ControlHub, type RootAgent } from "../control/hub";
import type { AgentStatus } from "./agent";
import type { AgentView, SettingsView } from "../control/types";
import { AgentSeats } from "../server/agentSeats";
import { FileSlots, appendSlots, lookFiles, looksThreadForTests, looksWaiting, offLoopKnobs, type StalledShare } from "../core/offLoop";
import { TraceWriter, type TraceSink } from "../eval/trace";

const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "offloop28c3-"));
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const sleepSync = (ms: number): void => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
async function until(check: () => boolean, ms = 6000, what = "the condition"): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await sleep(5);
  }
}

const inShare = (stall: StalledShare, p: unknown): boolean => {
  if (typeof p !== "string") return false;
  const rel = path.relative(stall.dir, p);
  return !rel.startsWith("..") && !path.isAbsolute(rel);
};
const waitOf = (stall: StalledShare): number => {
  const now = Date.now();
  return now >= stall.from && now < stall.to ? stall.to - now : 0;
};

/** The event loop's synchronous file calls into the share wait out the stall (a stalled share holds the thread that calls). */
function stallEventLoop(stall: StalledShare): () => void {
  const names = ["readFileSync", "writeFileSync", "renameSync", "mkdirSync", "readdirSync", "statSync", "rmSync", "rmdirSync", "existsSync", "openSync", "appendFileSync"] as const;
  const target = fs as unknown as Record<string, (...args: unknown[]) => unknown>;
  const saved = names.map((name) => [name, target[name]] as const);
  for (const [name, original] of saved) {
    target[name] = (...args: unknown[]): unknown => {
      if (inShare(stall, args[0])) sleepSync(waitOf(stall));
      return original.apply(fs, args);
    };
  }
  return () => {
    for (const [name, original] of saved) target[name] = original;
  };
}

/** The traces' appends into the share (TraceSink): begun in the stall, they land at its end; counted while under way. */
function stalledSink(stall: StalledShare, count: { now: number; most: number }): TraceSink {
  return {
    appendSync(file, data) {
      sleepSync(waitOf(stall));
      fs.appendFileSync(file, data);
    },
    append(file, data, done) {
      count.now += 1;
      count.most = Math.max(count.most, count.now);
      setTimeout(
        () =>
          fs.appendFile(file, data, (error) => {
            count.now -= 1;
            done(error ?? null);
          }),
        waitOf(stall)
      );
    }
  };
}

/** The share's stall on the event loop and on the looks' thread, for one arm; `off` gives back both. */
async function stallShare(stall: StalledShare): Promise<() => Promise<void>> {
  const giveBack = stallEventLoop(stall);
  await looksThreadForTests(stall);
  return async () => {
    giveBack();
    await looksThreadForTests(null);
  };
}

/** The loop's longest gap between 10 ms ticks while `run` goes. */
function lagWatch(): { stop: () => number } {
  let most = 0;
  let last = Date.now();
  const tick = setInterval(() => {
    const now = Date.now();
    most = Math.max(most, now - last);
    last = now;
  }, 10);
  return {
    stop: () => {
      clearInterval(tick);
      return most;
    }
  };
}

/** Another process: a worker thread (no stall of its own) that runs `code` with `data` at `at` (ms since the epoch). */
function otherProcess(at: number, code: string, data: Record<string, unknown>): Promise<void> {
  const body = `
const { workerData } = require("node:worker_threads");
const fs = require("node:fs");
Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.max(0, workerData.at - Date.now()));
${code}
`;
  return new Promise((resolve, reject) => {
    const worker = new Worker(body, { eval: true, execArgv: [], workerData: { ...data, at } });
    worker.on("error", reject);
    worker.on("exit", () => resolve());
  });
}

/** A task added to a queue file as another process does (`--add`): read, change, write whole (a temporary file renamed). */
const ADD_TASK = `
const q = JSON.parse(fs.readFileSync(workerData.file, "utf8"));
q.tasks.push({ id: "t-other", goal: workerData.goal, priority: "normal", addedAt: new Date().toISOString(), addedBy: "cli", state: "waiting" });
q.rev += 1;
fs.writeFileSync(workerData.file + ".other.tmp", JSON.stringify(q, null, 2) + "\\n");
fs.renameSync(workerData.file + ".other.tmp", workerData.file);
`;

/** Another agent process's seat, written into the seats' directory. */
const WRITE_SEAT = `
fs.writeFileSync(workerData.file, JSON.stringify({ pid: 102, hostname: "box", machine: "m1", processStartedAt: Date.now(), seenAt: new Date().toISOString(), job: "npm run agent (Leo)", agents: ["Leo"], helpers: [], said: [], token: "leo-token" }));
`;

interface Arm {
  holdMs: number;
  /** When the reader had the other process's change, after the stall's end (ms). */
  seenAfterStallMs: number;
}

const STALL_AT = 400;
const STALL_MS = 1000;
const OTHER_AT = 700;
const LOOK_MS = 50;

/** The agent waits for a task (its look every 50 ms) while the memory directory stalls 1 s; a command adds a task meanwhile. */
async function agentThroughAStall(on: boolean): Promise<Arm> {
  const root = tmp();
  const memory = MemoryStore.open(root, "w");
  const tasks = TaskStore.open(root, "w", "Bot");
  const queue = TaskQueue.open(root, "w", "Bot");
  queue.add({ goal: "An old task.", by: "cli" });
  queue.update(queue.list()[0].id, (t) => {
    t.state = "done";
  });
  const before = offLoopKnobs.on;
  offLoopKnobs.on = on;
  const traced: Array<{ type: string; at: number }> = [];
  const agent = new TaskAgent({ llm: new FakeLlmClient([callTool("finish", { success: true, summary: "Done.", criterion_observed: null })]), body: fakeBody(), memory, tasks, queue, pollMs: LOOK_MS, checkIntervalMs: 10, trace: (type) => traced.push({ type, at: Date.now() }) });
  const running = agent.run();
  await until(() => agent.status().state === "idle", 6000, "the agent waiting");
  await sleep(100);
  const t0 = Date.now();
  const stall = { dir: root, from: t0 + STALL_AT, to: t0 + STALL_AT + STALL_MS };
  const off = await stallShare(stall);
  const lag = lagWatch();
  try {
    const other = otherProcess(t0 + OTHER_AT, ADD_TASK, { file: queue.file, goal: "A task from the command line." });
    await until(() => traced.some((r) => r.type === "agent_task_start"), 8000, "the task taken");
    await other;
    // pub12: the watch's own tick after the stall first (the wait's timer can come before it, and the hold was then not counted).
    await sleep(100);
    const holdMs = lag.stop();
    const seen = traced.find((r) => r.type === "agent_idle_end")?.at ?? Number.NaN;
    return { holdMs, seenAfterStallMs: seen - stall.to };
  } finally {
    lag.stop();
    agent.stop();
    await running.catch(() => undefined);
    await off();
    offLoopKnobs.on = before;
  }
}

function hubOver(sources: Array<{ name: string; queue: TaskQueue }>, pollMs: number): ControlHub {
  const budget = new Budget({ root: tmp() });
  const settings = (): SettingsView => ({ file: "settings.json", exists: false, saved: budget.settings(), effective: null, bounds: { maxAgents: { min: 2, max: 16 }, maxDepth: { min: 1, max: 5 }, maxSpawnsPerTask: { min: 1, max: 20 }, buildPlaceRadius: { min: 8, max: 64 } }, readOnly: false });
  const hub = new ControlHub({ budget, settings, pollMs });
  for (const { name, queue } of sources) {
    const current: AgentStatus = { state: "idle", idleSince: Date.now(), task: null, ended: [] };
    const agent: RootAgent = { status: () => ({ ...current }), addTask: (input) => queue.add(input) };
    hub.addRoot({ name, body: fakeBody(), tasks: TaskStore.inMemory(name), queue, agent });
  }
  return hub;
}

/** The dashboard's look (every 50 ms here) at an agent's queue while the memory directory stalls 1 s; a command adds a task. */
async function dashboardThroughAStall(on: boolean): Promise<Arm> {
  const root = tmp();
  const queue = TaskQueue.open(root, "w", "Toby");
  queue.add({ goal: "An old task.", by: "cli" });
  const before = offLoopKnobs.on;
  offLoopKnobs.on = on;
  const hub = hubOver([{ name: "Toby", queue }], LOOK_MS);
  let seenAt = Number.NaN;
  hub.subscribe((event, data) => {
    if (event === "agent" && Number.isNaN(seenAt) && (data as AgentView).queue.some((t) => t.goal === "A task from the command line.")) seenAt = Date.now();
  });
  hub.start();
  await sleep(100);
  const t0 = Date.now();
  const stall = { dir: root, from: t0 + STALL_AT, to: t0 + STALL_AT + STALL_MS };
  const off = await stallShare(stall);
  const lag = lagWatch();
  try {
    await otherProcess(t0 + OTHER_AT, ADD_TASK, { file: queue.file, goal: "A task from the command line." });
    await until(() => !Number.isNaN(seenAt), 8000, "the dashboard showing the task");
    await sleep(100);
    return { holdMs: lag.stop(), seenAfterStallMs: seenAt - stall.to };
  } finally {
    lag.stop();
    hub.stop();
    await off();
    offLoopKnobs.on = before;
  }
}

const target = { host: "127.0.0.1", port: 25567 };
const probe = { alive: (pid: number) => pid >= 100, startedAt: () => null, hostname: "box", machine: "m1" };

/** The seat's heartbeat (every 50 ms here) while the lock directory stalls 1 s; another agent process sits down meanwhile. */
async function seatThroughAStall(on: boolean): Promise<Arm & { skipped: number }> {
  const dir = tmp();
  const before = offLoopKnobs.on;
  offLoopKnobs.on = on;
  const me = AgentSeats.join(target, "npm run agent (Toby)", ["Toby"], { dir, probe, pid: 101, everyMs: LOOK_MS });
  let seenAt = Number.NaN;
  const watch = setInterval(() => {
    if (Number.isNaN(seenAt) && me.mates().includes("Leo")) seenAt = Date.now();
  }, 5);
  await sleep(100);
  const t0 = Date.now();
  const stall = { dir, from: t0 + STALL_AT, to: t0 + STALL_AT + STALL_MS };
  const off = await stallShare(stall);
  const lag = lagWatch();
  try {
    await otherProcess(t0 + OTHER_AT, WRITE_SEAT, { file: path.join(me.dir, "102-leo.json") });
    await until(() => !Number.isNaN(seenAt), 8000, "Leo among the mates");
    await sleep(100);
    return { holdMs: lag.stop(), seenAfterStallMs: seenAt - stall.to, skipped: me.skipped };
  } finally {
    lag.stop();
    clearInterval(watch);
    await me.leaveAfterBeat();
    await off();
    offLoopKnobs.on = before;
  }
}

test("28c3: a share that stalls 1 s holds the line's agent, dashboard and seat that long; off the loop each goes on and has the change within one look", async () => {
  const agent = { line: await agentThroughAStall(false), fix: await agentThroughAStall(true) };
  const dashboard = { line: await dashboardThroughAStall(false), fix: await dashboardThroughAStall(true) };
  const seat = { line: await seatThroughAStall(false), fix: await seatThroughAStall(true) };
  console.log(`28C3 ${JSON.stringify({ unit: `stall ${STALL_MS} ms, a look every ${LOOK_MS} ms`, agent, dashboard, seat })}`);
  for (const [what, arms] of Object.entries({ agent, dashboard, seat })) {
    assert.ok(arms.line.holdMs >= 900, `${what}: the line held the loop ${arms.line.holdMs} ms`);
    assert.ok(arms.fix.holdMs < 300, `${what}: off the loop it held ${arms.fix.holdMs} ms`);
    // The read under way through the stall lands at its end; the next look has what it read.
    assert.ok(arms.fix.seenAfterStallMs >= -5 && arms.fix.seenAfterStallMs <= LOOK_MS + 150, `${what}: the change seen ${arms.fix.seenAfterStallMs} ms after the stall`);
    assert.ok(arms.line.seenAfterStallMs <= LOOK_MS + 150, `${what}: the line saw it ${arms.line.seenAfterStallMs} ms after the stall`);
  }
  assert.ok(seat.fix.skipped >= 10, `beats skipped while one stood in the stall (${seat.fix.skipped}), not piled up`);
});

/**
 * Through a stall of 3 s: five agents' queues looked every 20 ms, the dashboard's look every 50 ms, a seat beating every
 * 30 ms (with `looks`), and three queued traces written every 10 ms, all into the share.
 */
async function boundedThroughAStall(on: boolean, looks: boolean) {
  const root = tmp();
  const before = offLoopKnobs.on;
  offLoopKnobs.on = on;
  const names = ["Toby", "Toby_s1", "Toby_s2", "Mia", "Leo"];
  const queues = looks
    ? names.map((name) => {
        const queue = TaskQueue.open(root, "w", name);
        queue.add({ goal: `${name}'s task.`, by: "cli" });
        return { name, queue };
      })
    : [];
  const hub = looks ? hubOver(queues, LOOK_MS) : null;
  const seats = looks ? AgentSeats.join(target, "npm run agent (Toby)", ["Toby"], { dir: path.join(root, "locks"), probe, pid: 101, everyMs: 30 }) : null;
  const appends = { now: 0, most: 0 };
  const turnsBefore = appendSlots.most;
  const t0 = Date.now();
  const stall = { dir: root, from: t0 + 300, to: t0 + 3300 };
  const sink = stalledSink(stall, appends);
  const traces = ["agent_Toby", "agent_Toby_s1", "processes"].map((name) => new TraceWriter(path.join(root, "runs", `${name}.jsonl`), { queued: true, sink }));
  const off = await stallShare(stall);
  const lag = lagWatch();
  hub?.start();
  const looking = setInterval(() => queues.forEach(({ queue }) => queue.looked()), 20);
  let n = 0;
  const writes = setInterval(() => {
    for (const trace of traces) trace.write("hotbar", { n });
    n += 1;
  }, 10);
  let waitingAtOnce = 0;
  const count = setInterval(() => (waitingAtOnce = Math.max(waitingAtOnce, looksWaiting().now)), 5);
  try {
    await sleep(4000);
    clearInterval(writes);
    await Promise.all(traces.map((trace) => trace.flush()));
    await seats?.settled();
    const holdMs = lag.stop();
    for (const trace of traces) {
      const got = fs.readFileSync(trace.filePath, "utf8").split("\n").filter(Boolean).map((l) => (JSON.parse(l) as { n: number }).n);
      assert.deepEqual(got, Array.from({ length: n }, (_, i) => i), `${path.basename(trace.filePath)}: every record once, in order`);
    }
    for (const { queue } of queues) assert.deepEqual(queue.looked(), queue.list(), "every look has the file again");
    return { holdMs, appendsAtOnce: appends.most, appendTurnsAtOnce: on && turnsBefore === 0 ? appendSlots.most : null, looksWaitingAtOnce: waitingAtOnce, records: n, skippedBeats: seats?.skipped ?? null };
  } finally {
    lag.stop();
    clearInterval(looking);
    clearInterval(writes);
    clearInterval(count);
    hub?.stop();
    await seats?.leaveAfterBeat();
    await off();
    offLoopKnobs.on = before;
  }
}

test("28c3: through a stall of 3 s the file calls stay bounded: the looks wait on their own thread, one per reader, and the traces append one at a time", async () => {
  // The line's looks hold the loop for the whole stall (the test above); here its traces alone: one append under way each.
  const line = await boundedThroughAStall(false, false);
  const fix = await boundedThroughAStall(true, true);
  console.log(`28C3 ${JSON.stringify({ unit: "stall 3000 ms: five queues looked every 20 ms, the dashboard every 50 ms, a seat every 30 ms, three traces every 10 ms (the line: the traces alone)", line, fix })}`);
  assert.equal(line.appendsAtOnce, 3, "the line: an append under way for each trace in the stall");
  assert.equal(fix.appendsAtOnce, 1, "off the loop: one append of the process under way at a time");
  assert.equal(fix.appendTurnsAtOnce, 1);
  // Five queues with one look under way each, and the seat's one call: what may wait for the looks' thread at once.
  assert.ok(fix.looksWaitingAtOnce >= 2 && fix.looksWaitingAtOnce <= 6, `the looks' calls waiting at once: ${fix.looksWaitingAtOnce}`);
  assert.ok(fix.holdMs < 300, `off the loop the loop was held ${fix.holdMs} ms`);
  assert.ok((fix.skippedBeats ?? 0) > 0, "beats skipped in the stall");
});

test("28c3: the queue's look: the last answer at once, a change of another process one look later, its own change at once; off: list()", async () => {
  const root = tmp();
  const queue = TaskQueue.open(root, "w", "Bot");
  const other = TaskQueue.open(root, "w", "Bot");
  queue.add({ goal: "First.", by: "cli" });
  assert.deepEqual(queue.looked().map((t) => t.goal), ["First."], "its own write at once");
  other.add({ goal: "Second.", by: "cli" });
  assert.deepEqual(queue.looked().map((t) => t.goal), ["First."], "another's write: the last answer while the read is under way");
  await until(() => queue.looked().length === 2, 2000, "the read landed");
  assert.equal(queue.lookedRevision(), other.revision());
  const looked = queue.looked();
  looked[0].goal = "changed by a caller";
  assert.equal(queue.looked()[0].goal, "First.", "a caller's copy");
  fs.rmSync(queue.file!);
  await until(() => queue.looked().length === 0, 2000, "a file that is gone: an empty queue");
  const before = offLoopKnobs.on;
  offLoopKnobs.on = false;
  try {
    other.add({ goal: "Third.", by: "cli" });
    assert.deepEqual(queue.looked().map((t) => t.goal), ["Third."], "off: read at once");
  } finally {
    offLoopKnobs.on = before;
  }
  const memory = TaskQueue.inMemory("Bot");
  memory.add({ goal: "In memory." });
  assert.deepEqual(memory.looked().map((t) => t.goal), ["In memory."]);
});

test("28c3: a write at once while a look is under way: the older look's answer does not come after it", async () => {
  const root = tmp();
  const queue = TaskQueue.open(root, "w", "Bot");
  queue.add({ goal: "First.", by: "cli" });
  // A read that answers the file as it was when it began, 200 ms later (a share that answers late with what it had).
  const real = lookFiles.readFile;
  lookFiles.readFile = async (file) => {
    const text = fs.readFileSync(file, "utf8");
    await sleep(200);
    return text;
  };
  try {
    queue.looked();
    const other = TaskQueue.open(root, "w", "Bot");
    other.add({ goal: "Second.", by: "cli" });
    queue.add({ goal: "Third.", by: "cli" });
    assert.deepEqual(queue.looked().map((t) => t.goal), ["First.", "Second.", "Third."], "its own write at once");
    await sleep(300);
    assert.deepEqual(queue.looked().map((t) => t.goal), ["First.", "Second.", "Third."], "the look begun before the write is not taken");
    await sleep(300);
    assert.deepEqual(queue.looked().map((t) => t.goal), ["First.", "Second.", "Third."]);
  } finally {
    lookFiles.readFile = real;
  }
});

test("28c3: the seat's beat reads and writes as refresh does; a beat under way when the agent leaves leaves no entry behind", async () => {
  const dir = tmp();
  const leo = AgentSeats.join(target, "npm run agent (Leo)", ["Leo"], { dir, probe, pid: 101, everyMs: 60_000 });
  const emma = AgentSeats.join(target, "npm run agent (Emma)", ["Emma"], { dir, probe, pid: 102, everyMs: 60_000 });
  const subs = ["Mia"];
  leo.helpersFrom(() => subs);
  leo.beat();
  await leo.settled();
  assert.deepEqual(leo.mates(), ["Emma"], "the beat's reading");
  emma.beat();
  await emma.settled();
  assert.deepEqual([emma.mates(), emma.helpers()], [["Leo"], ["Mia"]], "the beat's writing");
  const file = fs.readdirSync(leo.dir).find((f) => f.startsWith("101-") && f.endsWith(".json"));
  assert.ok(file);
  const entry = JSON.parse(fs.readFileSync(path.join(leo.dir, file), "utf8")) as Record<string, unknown>;
  assert.deepEqual([entry.agents, entry.helpers, entry.job], [["Leo"], ["Mia"], "npm run agent (Leo)"]);
  // A beat in a stall when the agent leaves: its writing lands after the entry was taken out, and is taken out again.
  const t0 = Date.now();
  await looksThreadForTests({ dir, from: t0, to: t0 + 300 });
  try {
    emma.beat();
    emma.beat();
    assert.equal(emma.skipped, 1, "a beat while one is under way is skipped");
    emma.leave();
    await emma.settled();
    leo.beat();
    await leo.settled();
    assert.deepEqual(fs.readdirSync(leo.dir).filter((f) => f.startsWith("102-")), [], "no entry of Emma's left");
    assert.deepEqual(leo.mates(), []);
  } finally {
    await looksThreadForTests(null);
  }
  // The beat's rename lands after the agent left (leave's removals came first): the beat takes its entry out again.
  const sam = AgentSeats.join(target, "npm run agent (Sam)", ["Sam"], { dir, probe, pid: 103, everyMs: 60_000 });
  const real = lookFiles.rename;
  lookFiles.rename = async (from, to) => {
    const text = fs.readFileSync(from);
    sam.leave();
    fs.writeFileSync(to, text);
  };
  try {
    sam.beat();
    await sam.settled();
  } finally {
    lookFiles.rename = real;
  }
  assert.deepEqual(fs.readdirSync(leo.dir).filter((f) => f.startsWith("103-")), [], "no entry of Sam's left");
  await leo.leaveAfterBeat();
});

test("28c3: the process's slots: a fixed number at once, the rest in turn, each given back once", () => {
  const slots = new FileSlots(1);
  const order: string[] = [];
  const gives: Array<() => void> = [];
  for (const name of ["a", "b", "c"]) slots.take((give) => {
    order.push(name);
    gives.push(give);
  });
  assert.deepEqual([order, slots.inUse, slots.queued], [["a"], 1, 2]);
  gives[0]();
  gives[0]();
  assert.deepEqual([order, slots.inUse, slots.queued], [["a", "b"], 1, 1], "a second give does nothing");
  gives[1]();
  gives[2]();
  assert.deepEqual([order, slots.inUse, slots.queued, slots.most], [["a", "b", "c"], 0, 0, 1]);
});

test("28c3: the knob: on unless BRAIN_FILES_OFF_LOOP=off", () => {
  assert.equal(offLoopKnobs.on, (process.env.BRAIN_FILES_OFF_LOOP ?? "on").trim().toLowerCase() !== "off");
});
