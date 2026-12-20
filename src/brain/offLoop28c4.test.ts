// Round 28c4 (docs/phases/28c4.md, the owner's word of 2026-12-13): the team's board off the event loop, as 28c3 took the
// queue's look and the seat's beat off it. With a teammate (`--bot` twice, or an agent process beside it on the server) the
// agent read board.json every 500 ms (its wait's claim check, a board task's watch), the dashboard every second, and the
// heartbeat read, changed and wrote it under its lock every 5 s, all on the event loop; a stall of the box's memory
// directory held the bot there. A share that stalls is stood in for as in offLoop28c3.test.ts: every call into it begun
// in the stall waits until the stall is over, the synchronous ones on the event loop (the line), the looks' on their own
// thread (the fix). Another process that writes during the stall is a worker thread of its own, outside the stall, and
// takes the board's lock as a process does.
import { test } from "node:test";
import "../core/testing/keepLoop";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { TaskAgent } from "./agent";
import { FakeLlmClient, callTool } from "./llm/fakeClient";
import type { LlmClient } from "./llm/types";
import { MemoryStore, worldDirName } from "./memory/store";
import { LOCK_STALE_MS, lockHost, lockWait, setLockWaitMs } from "./memory/files";
import { TaskQueue } from "./tasks/queue";
import { TaskStore } from "./tasks/store";
import { fakeBody, type FakeBody, type ProgramBehaviour } from "./testing/fakeBody";
import { BEAT_LOCK_WAIT_MS, CLAIM_STALE_MS, TeamBoard, type BoardTask } from "./team/board";
import { Budget } from "../control/budget";
import { ControlHub } from "../control/hub";
import type { BoardView, SettingsView } from "../control/types";
import { AgentSeats } from "../server/agentSeats";
import { lookFiles, looksThreadForTests, looksWaiting, offLoopKnobs, type StalledShare, type SwapAnswer } from "../core/offLoop";

const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "offloop28c4-"));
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

/** The share's stall on the event loop and on the looks' thread, for one arm; the function given back ends both. */
async function stallShare(stall: StalledShare): Promise<() => Promise<void>> {
  const giveBack = stallEventLoop(stall);
  await looksThreadForTests(stall);
  return async () => {
    giveBack();
    await looksThreadForTests(null);
  };
}

/** The loop's longest gap between 10 ms ticks. */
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

/**
 * Another process's change of the board (a worker thread, no stall of its own) at `at` (ms since the epoch): the board's
 * lock taken as withFileLock takes it (another machine's holder: never "gone" here), the file read, `change` applied to
 * `b`, the file written whole (a temporary file renamed) and the lock given back.
 */
function otherProcess(at: number, change: string, data: Record<string, unknown>): Promise<void> {
  const body = `
const { workerData } = require("node:worker_threads");
const fs = require("node:fs");
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
pause(Math.max(0, workerData.at - Date.now()));
const lock = workerData.file + ".lock";
for (let i = 0; ; i++) {
  try {
    fs.writeFileSync(lock, "1 elsewhere", { flag: "wx" });
    break;
  } catch (error) {
    if (i > 1000) throw error;
    pause(5);
  }
}
try {
  let b;
  try {
    b = JSON.parse(fs.readFileSync(workerData.file, "utf8"));
  } catch {
    b = { version: 1, rev: 0, next: 1, tasks: [], members: {} };
  }
  ${change}
  fs.writeFileSync(workerData.file + ".other.tmp", JSON.stringify(b, null, 2) + "\\n");
  fs.renameSync(workerData.file + ".other.tmp", workerData.file);
} finally {
  fs.rmSync(lock, { force: true });
}
`;
  return new Promise((resolve, reject) => {
    const worker = new Worker(body, { eval: true, execArgv: [], workerData: { ...data, at } });
    worker.on("error", reject);
    worker.on("exit", () => resolve());
  });
}

/** A task for the team, posted as `npm run agent -- --add --team` posts it. */
const POST = `b.tasks.push({ id: "b" + b.next, goal: workerData.goal, postedBy: "cli", for: "cli", postedAt: new Date().toISOString(), state: "open" }); b.next += 1; b.rev += 1;`;
/** A task taken off the board, as `--cancel b<n>` does. */
const CANCEL = `const t = b.tasks.find((x) => x.id === workerData.id); t.state = "cancelled"; t.outcome = "cancelled by cli"; t.endedAt = new Date().toISOString(); b.rev += 1;`;
/** Another agent process's heartbeat: what Sam says of itself. */
const SAM_SAYS = `b.members.Sam = { name: "Sam", seenAt: new Date().toISOString(), doing: "waiting for a task" };`;

/** A model that finishes every task at its first turn. */
function finisher(): LlmClient {
  return { name: "fake:finish", complete: (request) => new FakeLlmClient([callTool("finish", { success: true, summary: "Done.", criterion_observed: null })]).complete(request) };
}

function named(name: string, behaviour?: ProgramBehaviour): FakeBody {
  const body = fakeBody(behaviour);
  body.username = () => name;
  return body;
}

/** An agent of a team whose memory, plans and queue are in `quiet` and whose board is the one given. */
function teamAgent(quiet: string, name: string, board: TeamBoard, o: { llm?: LlmClient; body?: FakeBody; pollMs: number; heartbeatMs: number; mates?: string[] }) {
  const traced: Array<{ type: string; data: Record<string, unknown>; at: number }> = [];
  const queue = TaskQueue.open(quiet, "w", name);
  const agent = new TaskAgent({
    llm: o.llm ?? finisher(),
    body: o.body ?? named(name),
    memory: MemoryStore.open(quiet, "w", undefined, name),
    tasks: TaskStore.open(quiet, "w", name),
    queue,
    pollMs: o.pollMs,
    checkIntervalMs: 10,
    heartbeatMs: o.heartbeatMs,
    team: { board, mates: o.mates ?? ["Sam"] },
    trace: (type, data) => void traced.push({ type, data, at: Date.now() })
  });
  return { agent, traced, queue };
}

interface Arm {
  holdMs: number;
  /** When the reader had the other process's change, after the stall's end (ms). */
  seenAfterStallMs: number;
}

const STALL_AT = 400;
const STALL_MS = 1000;
const OTHER_AT = 700;
const LOOK_MS = 50;
/** The board in its own share; everything else of the agent in a directory that does not stall. */
const dirs = (): { share: string; quiet: string; board: string } => {
  const share = tmp();
  return { share, quiet: tmp(), board: path.join(share, worldDirName("w"), "board.json") };
};

async function withKnob<T>(on: boolean, run: () => Promise<T>): Promise<T> {
  const before = offLoopKnobs.on;
  offLoopKnobs.on = on;
  try {
    return await run();
  } finally {
    offLoopKnobs.on = before;
  }
}

/** The agent waits for a task (its claim check every 50 ms) while the board's share stalls 1 s; a task is posted meanwhile. */
const idleClaimThroughAStall = (on: boolean): Promise<Arm> =>
  withKnob(on, async () => {
    const { share, quiet, board: file } = dirs();
    const board = TeamBoard.open(share, "w");
    board.post({ goal: "An old task.", by: "cli" });
    board.claim("Sam");
    board.end("b1", "Sam", { outcome: "finished" });
    const { agent, traced } = teamAgent(quiet, "Alex", board, { pollMs: LOOK_MS, heartbeatMs: 600_000 });
    const running = agent.run();
    await until(() => agent.status().state === "idle", 6000, "the agent waiting");
    await sleep(100);
    const t0 = Date.now();
    const stall = { dir: share, from: t0 + STALL_AT, to: t0 + STALL_AT + STALL_MS };
    const off = await stallShare(stall);
    const lag = lagWatch();
    try {
      await otherProcess(t0 + OTHER_AT, POST, { file, goal: "A task for the team." });
      await until(() => traced.some((r) => r.type === "agent_board_claim"), 8000, "the task claimed");
      // pub12: the watch's own tick after the stall first (the wait's timer can come before it, and the hold was then not counted).
      await sleep(100);
      const holdMs = lag.stop();
      const claimed = traced.find((r) => r.type === "agent_board_claim");
      assert.equal(claimed?.data.id, "b2");
      return { holdMs, seenAfterStallMs: (claimed?.at ?? Number.NaN) - stall.to };
    } finally {
      lag.stop();
      agent.stop();
      await running.catch(() => undefined);
      await off();
    }
  });

/** The agent works a board task (its watch every 50 ms) while the board's share stalls 1 s; the task is cancelled on the board meanwhile. */
const boardTaskWatchThroughAStall = (on: boolean): Promise<Arm> =>
  withKnob(on, async () => {
    const { share, quiet, board: file } = dirs();
    const board = TeamBoard.open(share, "w");
    board.post({ goal: "Smelt 8 iron.", by: "Ada" });
    board.claim("Alex");
    const body = named("Alex", async (_code, world) => {
      await world.sleep(30_000);
      return {};
    });
    const llm = new FakeLlmClient([callTool("run_program", { code: "smelt", timeout_seconds: null }), callTool("finish", { success: false, summary: "Stopped.", criterion_observed: null })]);
    const { agent, traced, queue } = teamAgent(quiet, "Alex", board, { llm, body, pollMs: LOOK_MS, heartbeatMs: 600_000 });
    queue.add({ goal: "Smelt 8 iron.", by: "Ada", board: "b1" });
    const running = agent.run();
    await until(() => body.programs.length === 1, 6000, "the board task's program running");
    await sleep(100);
    const t0 = Date.now();
    const stall = { dir: share, from: t0 + STALL_AT, to: t0 + STALL_AT + STALL_MS };
    const off = await stallShare(stall);
    const lag = lagWatch();
    try {
      await otherProcess(t0 + OTHER_AT, CANCEL, { file, id: "b1" });
      await until(() => traced.some((r) => r.type === "agent_task_interrupt"), 8000, "the task stopped");
      await sleep(100);
      const holdMs = lag.stop();
      const stopped = traced.find((r) => r.type === "agent_task_interrupt");
      assert.equal(stopped?.data.reason, "cancelled by cli");
      return { holdMs, seenAfterStallMs: (stopped?.at ?? Number.NaN) - stall.to };
    } finally {
      lag.stop();
      agent.stop();
      await running.catch(() => undefined);
      await off();
    }
  });

function hubWith(board: TeamBoard, pollMs: number): ControlHub {
  const budget = new Budget({ root: tmp() });
  const settings = (): SettingsView => ({ file: "settings.json", exists: false, saved: budget.settings(), effective: null, bounds: { maxAgents: { min: 2, max: 16 }, maxDepth: { min: 1, max: 5 }, maxSpawnsPerTask: { min: 1, max: 20 }, buildPlaceRadius: { min: 8, max: 64 } }, readOnly: false });
  const hub = new ControlHub({ budget, settings, pollMs });
  hub.attachBoard(board, ["Alex", "Sam"]);
  return hub;
}

/** The dashboard's board look (every 50 ms here) while the board's share stalls 1 s; a task is posted meanwhile. */
const dashboardBoardThroughAStall = (on: boolean): Promise<Arm> =>
  withKnob(on, async () => {
    const { share, board: file } = dirs();
    const board = TeamBoard.open(share, "w");
    board.post({ goal: "An old task.", by: "cli" });
    const hub = hubWith(board, LOOK_MS);
    let seenAt = Number.NaN;
    hub.subscribe((event, data) => {
      if (event === "board" && Number.isNaN(seenAt) && (data as BoardView).tasks.some((t) => t.goal === "A task for the team.")) seenAt = Date.now();
    });
    hub.start();
    await sleep(100);
    const t0 = Date.now();
    const stall = { dir: share, from: t0 + STALL_AT, to: t0 + STALL_AT + STALL_MS };
    const off = await stallShare(stall);
    const lag = lagWatch();
    try {
      await otherProcess(t0 + OTHER_AT, POST, { file, goal: "A task for the team." });
      await until(() => !Number.isNaN(seenAt), 8000, "the dashboard showing the task");
      await sleep(100);
      return { holdMs: lag.stop(), seenAfterStallMs: seenAt - stall.to };
    } finally {
      lag.stop();
      hub.stop();
      await off();
    }
  });

/** What the file says of a member, read here (after the stall: no wait). */
function memberOf(file: string, name: string): { seenAt: string } | undefined {
  try {
    return (JSON.parse(fs.readFileSync(file, "utf8")) as { members: Record<string, { seenAt: string }> }).members[name];
  } catch {
    return undefined;
  }
}

/**
 * The agent's heartbeat (every 50 ms here; its claim check out of the way) while the board's share stalls 1 s; another
 * agent process says what it does meanwhile. Seen: the first beat after the stall that has both.
 */
const heartbeatThroughAStall = (on: boolean): Promise<Arm & { skipped: number | null }> =>
  withKnob(on, async () => {
    const { share, quiet, board: file } = dirs();
    const board = TeamBoard.open(share, "w");
    board.post({ goal: "An old task.", by: "cli" });
    const { agent } = teamAgent(quiet, "Alex", board, { pollMs: 600_000, heartbeatMs: LOOK_MS });
    const running = agent.run();
    await until(() => agent.status().state === "idle", 6000, "the agent waiting");
    await sleep(100);
    const t0 = Date.now();
    const stall = { dir: share, from: t0 + STALL_AT, to: t0 + STALL_AT + STALL_MS };
    const off = await stallShare(stall);
    const lag = lagWatch();
    try {
      await otherProcess(t0 + OTHER_AT, SAM_SAYS, { file });
      await until(() => Date.now() > stall.to, 8000, "the stall's end");
      await until(
        () => {
          const alex = memberOf(file, "Alex");
          return !!alex && Date.parse(alex.seenAt) >= stall.to - 5 && !!memberOf(file, "Sam");
        },
        8000,
        "a beat after the stall that keeps Sam's word"
      );
      const seenAfterStallMs = Date.now() - stall.to;
      await sleep(100);
      return { holdMs: lag.stop(), seenAfterStallMs, skipped: on ? board.beats.skipped : null };
    } finally {
      lag.stop();
      agent.stop();
      await running.catch(() => undefined);
      await off();
    }
  });

test("28c4: a share that stalls 1 s holds the line's claim check, board task watch, dashboard look and heartbeat that long; off the loop each goes on and has the change within one look", async () => {
  const claimCheck = { line: await idleClaimThroughAStall(false), fix: await idleClaimThroughAStall(true) };
  const taskWatch = { line: await boardTaskWatchThroughAStall(false), fix: await boardTaskWatchThroughAStall(true) };
  const dashboard = { line: await dashboardBoardThroughAStall(false), fix: await dashboardBoardThroughAStall(true) };
  const heartbeat = { line: await heartbeatThroughAStall(false), fix: await heartbeatThroughAStall(true) };
  console.log(`28C4 ${JSON.stringify({ unit: `stall ${STALL_MS} ms, a look or beat every ${LOOK_MS} ms`, claimCheck, taskWatch, dashboard, heartbeat })}`);
  for (const [what, arms] of Object.entries({ claimCheck, taskWatch, dashboard, heartbeat })) {
    assert.ok(arms.line.holdMs >= 900, `${what}: the line held the loop ${arms.line.holdMs} ms`);
    assert.ok(arms.fix.holdMs < 300, `${what}: off the loop it held ${arms.fix.holdMs} ms`);
    // The read under way through the stall lands at its end; the next look has what it read.
    assert.ok(arms.fix.seenAfterStallMs >= -5 && arms.fix.seenAfterStallMs <= LOOK_MS + 150, `${what}: the change seen ${arms.fix.seenAfterStallMs} ms after the stall`);
    assert.ok(arms.line.seenAfterStallMs <= LOOK_MS + 150, `${what}: the line saw it ${arms.line.seenAfterStallMs} ms after the stall`);
  }
  assert.ok((heartbeat.fix.skipped ?? 0) >= 10, `beats skipped while one stood in the stall (${heartbeat.fix.skipped}), not piled up`);
});

/**
 * Two agents (two processes: a board object each on one file) wait with nothing to do; a task is posted on the board, round
 * after round; every third round the looks' thread stalls for 300 ms from the post, so both see it at the same moment.
 */
/**
 * The event loop's takes of the board's lock (withFileLock's `wx` writes of board.json.lock): how many, how many were
 * refused (the lock held), how many changes waited for it and the longest wait (ms).
 */
function lockTakes(): { stop: () => { takes: number; refused: number; waited: number; longestMs: number } } {
  const target = fs as unknown as Record<string, (...args: unknown[]) => unknown>;
  const write = target.writeFileSync;
  const counts = { takes: 0, refused: 0, waited: 0, longestMs: 0 };
  let since: number | null = null;
  target.writeFileSync = (...args: unknown[]): unknown => {
    const lock = typeof args[0] === "string" && args[0].endsWith("board.json.lock") && (args[2] as { flag?: string } | undefined)?.flag === "wx";
    if (!lock) return write.apply(fs, args);
    try {
      const out = write.apply(fs, args);
      counts.takes += 1;
      if (since !== null) {
        counts.waited += 1;
        counts.longestMs = Math.max(counts.longestMs, Date.now() - since);
        since = null;
      }
      return out;
    } catch (error) {
      counts.refused += 1;
      since ??= Date.now();
      throw error;
    }
  };
  return {
    stop: () => {
      target.writeFileSync = write;
      return counts;
    }
  };
}

/**
 * Two agents (two processes: a board object each on one file) wait with nothing to do; a task is posted on the board, round
 * after round; with the fix every third round the looks' thread stalls for 300 ms from the post, so both see it at once.
 */
async function twoAgentsOneBoard(on: boolean) {
  return withKnob(on, async () => {
    const { share, quiet } = dirs();
    const boards = { alex: TeamBoard.open(share, "w"), sam: TeamBoard.open(share, "w"), cli: TeamBoard.open(share, "w") };
    const alex = teamAgent(quiet, "Alex", boards.alex, { pollMs: 10, heartbeatMs: 30, mates: ["Sam"] });
    const sam = teamAgent(quiet, "Sam", boards.sam, { pollMs: 10, heartbeatMs: 30, mates: ["Alex"] });
    const takes = lockTakes();
    const runs = [alex.agent.run(), sam.agent.run()];
    const rounds = 24;
    const claims: Record<string, string[]> = {};
    let stalled = 0;
    let lock: ReturnType<ReturnType<typeof lockTakes>["stop"]>;
    try {
      await until(() => alex.agent.status().state === "idle" && sam.agent.status().state === "idle", 6000, "both waiting");
      for (let round = 0; round < rounds; round++) {
        const stall = on && round % 3 === 1;
        if (stall) {
          await looksThreadForTests({ dir: share, from: Date.now(), to: Date.now() + 300 });
          stalled += 1;
        }
        const { task } = boards.cli.post({ goal: `Round ${round}: put a log into the chest.`, by: "cli" });
        await until(() => boards.cli.get(task.id)?.state === "done", 8000, `${task.id} done`);
        if (stall) await looksThreadForTests(null);
        await until(() => alex.agent.status().state === "idle" && sam.agent.status().state === "idle", 6000, "both waiting again");
      }
    } finally {
      lock = takes.stop();
      alex.agent.stop();
      sam.agent.stop();
      await Promise.all(runs.map((r) => r.catch(() => undefined)));
      await looksThreadForTests(null);
    }
    for (const [who, traced] of [["Alex", alex.traced], ["Sam", sam.traced]] as const) {
      for (const r of traced.filter((t) => t.type === "agent_board_claim")) (claims[String(r.data.id)] ??= []).push(who);
      assert.equal(traced.filter((t) => t.type === "agent_board_lost").length, 0, `${who} lost no task it had begun`);
    }
    const twice = Object.entries(claims).filter(([, by]) => by.length !== 1);
    return {
      rounds,
      stalled,
      byAlex: Object.values(claims).filter((b) => b[0] === "Alex").length,
      bySam: Object.values(claims).filter((b) => b[0] === "Sam").length,
      claimed: Object.keys(claims).length,
      twice,
      tasks: boards.cli.list(),
      claims,
      worked: [...alex.agent.status().ended, ...sam.agent.status().ended].length,
      lock,
      beats: on ? { alex: boards.alex.beats, sam: boards.sam.beats } : null
    };
  });
}

test("28c4: two agents, one board: each task claimed once, whatever the looks said, with stalls and without; the event loop's waits for the lock counted", async () => {
  const line = await twoAgentsOneBoard(false);
  const fix = await twoAgentsOneBoard(true);
  const show = ({ tasks: _t, claims: _c, twice, ...arm }: Awaited<ReturnType<typeof twoAgentsOneBoard>>) => ({ ...arm, claimedTwice: twice.length });
  console.log(`28C4 ${JSON.stringify({ unit: "two agents, one board (a look every 10 ms, a beat every 30 ms); lock: the event loop's takes of the board's lock", line: show(line), fix: show(fix) })}`);
  for (const arm of [line, fix]) {
    assert.equal(arm.claimed, arm.rounds, "every task claimed");
    assert.deepEqual(arm.twice, [], "never one task claimed by both");
    for (const t of arm.tasks) assert.deepEqual([t.state, arm.claims[t.id]?.[0]], ["done", t.claimedBy], `${t.id} done by its one claimer`);
    assert.equal(arm.worked, arm.rounds, "every task worked once");
  }
});

/**
 * A board task's claim while the looks' thread stalls: the board's clock runs 20 times as fast (a claim not renewed for a
 * minute is 3 s here, a beat every 250 ms is every 5 s), and a teammate in another process (no stall) tries to take the
 * task every 50 ms, as its claim check would when the claim looked stale.
 */
async function claimThroughAStall(stallMs: number) {
  const SCALE = 20;
  const { share, quiet } = dirs();
  const t0 = Date.now();
  const base = Date.parse("2026-12-13T10:00:00Z");
  const clock = (): Date => new Date(base + (Date.now() - t0) * SCALE);
  const alexBoard = TeamBoard.open(share, "w", clock);
  const samBoard = TeamBoard.open(share, "w", clock);
  alexBoard.post({ goal: "Smelt 8 iron.", by: "Ada" });
  alexBoard.claim("Alex");
  const body = named("Alex", async (_code, world) => {
    await world.sleep(30_000);
    return {};
  });
  const llm = new FakeLlmClient([callTool("run_program", { code: "smelt", timeout_seconds: null }), callTool("finish", { success: false, summary: "Stopped.", criterion_observed: null })]);
  const { agent, traced, queue } = teamAgent(quiet, "Alex", alexBoard, { llm, body, pollMs: 50, heartbeatMs: 250 });
  queue.add({ goal: "Smelt 8 iron.", by: "Ada", board: "b1" });
  const running = agent.run();
  let takenAt: number | null = null;
  try {
    await until(() => body.programs.length === 1, 6000, "the board task's program running");
    await sleep(600);
    const from = Date.now();
    const stall = { dir: share, from, to: from + stallMs };
    await looksThreadForTests(stall);
    const skippedBefore = alexBoard.beats.skipped;
    const renewedBefore = Date.parse(samBoard.get("b1")?.renewedAt ?? "");
    const tries = setInterval(() => {
      try {
        if (takenAt === null && samBoard.claim("Sam", "b1")) takenAt = Date.now();
      } catch {
        // the lock held a moment: the next try
      }
    }, 50);
    await until(() => Date.now() > stall.to + 1000, stallMs + 4000, "a second after the stall");
    clearInterval(tries);
    const after = samBoard.get("b1");
    return {
      stallMs,
      boardSeconds: (stallMs * SCALE) / 1000,
      takenBySam: takenAt !== null,
      // On the board's clock: how long after the claim's last renewal before the stall the teammate took it.
      takenAfterRenewalBoardSeconds: takenAt === null ? null : (base + (takenAt - t0) * SCALE - renewedBefore) / 1000,
      skipped: alexBoard.beats.skipped - skippedBefore,
      renewedAfterStall: after?.claimedBy === "Alex" ? Date.parse(after.renewedAt ?? "") > renewedBefore + stallMs * SCALE : false,
      claimedBy: after?.claimedBy ?? null,
      stoppedAsTakenOver: traced.some((r) => r.type === "agent_task_interrupt" && /taken over by Sam/.test(String(r.data.reason)))
    };
  } finally {
    agent.stop();
    await running.catch(() => undefined);
    await looksThreadForTests(null);
  }
}

test("28c4: a claim is kept across a stall of a few seconds (beats skipped, then renewed, never taken over); a stall past a minute loses it, as a process that stood still that long", async () => {
  const short = await claimThroughAStall(600);
  const long = await claimThroughAStall(2000);
  const tooLong = await claimThroughAStall(3500);
  console.log(`28C4 ${JSON.stringify({ unit: `claims through a stall of the looks' thread (the board's clock x20; CLAIM_STALE_MS ${CLAIM_STALE_MS} ms)`, short, long, tooLong })}`);
  for (const arm of [short, long]) {
    assert.equal(arm.takenBySam, false, `a stall of ${arm.boardSeconds} s on the board's clock: never taken over`);
    assert.equal(arm.claimedBy, "Alex");
    assert.ok(arm.skipped >= 1, `beats skipped in the stall (${arm.skipped})`);
    assert.equal(arm.renewedAfterStall, true, "renewed after the stall");
    assert.equal(arm.stoppedAsTakenOver, false);
  }
  assert.equal(tooLong.takenBySam, true, "70 s on the board's clock without a beat: free for the teammate");
  assert.ok((tooLong.takenAfterRenewalBoardSeconds ?? 0) >= CLAIM_STALE_MS / 1000 - 0.1, `taken ${tooLong.takenAfterRenewalBoardSeconds} s after its last renewal, not before a minute`);
  assert.equal(tooLong.stoppedAsTakenOver, true, "the agent's watch stops the task it lost");
});

/** A task let go that no other member about may take, given up by a beat (the teammate quiet for over a minute). */
async function givenUpByABeat(on: boolean) {
  return withKnob(on, async () => {
    const { share, quiet } = dirs();
    let offset = 0;
    const clock = (): Date => new Date(Date.now() + offset);
    const board = TeamBoard.open(share, "w", clock);
    board.heartbeat("Sam");
    board.post({ goal: "Smelt 8 iron.", by: "Ada" });
    board.claim("Alex");
    assert.equal(board.end("b1", "Alex", { outcome: "stopped" })?.state, "open", "Sam is about: open for Sam");
    const { agent, traced } = teamAgent(quiet, "Alex", board, { pollMs: 50, heartbeatMs: 50 });
    const running = agent.run();
    try {
      await until(() => agent.status().state === "idle", 6000, "the agent waiting");
      await sleep(150);
      assert.equal(traced.some((t) => t.type === "agent_board_given_up"), false, "not while Sam is about");
      offset = CLAIM_STALE_MS + 1000;
      await until(() => traced.some((t) => t.type === "agent_board_given_up"), 4000, "the task given up by a beat");
      const r = traced.find((t) => t.type === "agent_board_given_up");
      return { data: r?.data, state: board.get("b1")?.state, landed: board.beats.landed };
    } finally {
      agent.stop();
      await running.catch(() => undefined);
    }
  });
}

test("28c4: a task given up by a beat off the loop reaches the agent's trace as before", async () => {
  const line = await givenUpByABeat(false);
  const fix = await givenUpByABeat(true);
  assert.deepEqual(fix.data, line.data);
  assert.deepEqual(fix.data, { id: "b1", goal: "Smelt 8 iron.", for: "Ada", tried: ["Alex"] });
  assert.equal(fix.state, "given_up");
  assert.ok(fix.landed >= 1, "by a beat off the loop");
  assert.equal(line.landed, 0, "the line's beats at once");
});

test("28c4: the beat and changes at once of another process lose nothing: every task posted is there, every beat that landed renewed", async () => {
  const { share } = dirs();
  const beating = TeamBoard.open(share, "w");
  const other = TeamBoard.open(share, "w");
  beating.heartbeat("Alex");
  other.post({ goal: "Task 0.", by: "cli" });
  other.claim("Alex");
  let beats = 0;
  const statusOf = (n: number) => ({ doing: `beat ${n}` });
  const beater = setInterval(() => beating.beat("Alex", statusOf(++beats), () => undefined), 2);
  // The other process's changes, on the event loop, as fast as it can between the beats' swaps on the looks' thread.
  for (let i = 1; i <= 200; i++) {
    other.post({ goal: `Task ${i}.`, by: "cli" });
    if (i % 20 === 0) await sleep(1);
  }
  clearInterval(beater);
  await beating.beatSettled("Alex");
  const last = beats;
  beating.beat("Alex", statusOf(last + 1), () => undefined);
  await beating.beatSettled("Alex");
  const tasks = other.list();
  console.log(`28C4 ${JSON.stringify({ unit: "200 posts at once beside a beat every 2 ms", beatsAsked: last + 1, beats: beating.beats })}`);
  assert.deepEqual(tasks.map((t) => t.goal), Array.from({ length: 201 }, (_, i) => `Task ${i}.`), "no post lost to a beat");
  assert.equal(other.members().find((m) => m.name === "Alex")?.doing, `beat ${last + 1}`, "the last beat's word");
  // At least the last one: under load the beats during the posts may all meet a change or the lock held (the suite saw 1).
  assert.ok(beating.beats.landed >= 1, `beats landed (${beating.beats.landed})`);
});

test("28c4: the lock: a beat holds it no longer than the line's change; a holder alive elsewhere skips the beat, one gone or a lock gone stale is removed, as withFileLock does", async () => {
  const { share, board: file } = dirs();
  const board = TeamBoard.open(share, "w");
  for (let i = 0; i < 12; i++) board.post({ goal: `Task ${i}.`, by: "cli" });
  board.claim("Alex", "b1");
  // The line's hold: from the lock file made to its removal, on the event loop.
  const held: number[] = [];
  const target = fs as unknown as Record<string, (...args: unknown[]) => unknown>;
  const write = target.writeFileSync;
  const rm = target.rmSync;
  let took = 0;
  target.writeFileSync = (...args: unknown[]): unknown => {
    const out = write.apply(fs, args);
    if (args[0] === `${file}.lock`) took = performance.now();
    return out;
  };
  target.rmSync = (...args: unknown[]): unknown => {
    const out = rm.apply(fs, args);
    if (args[0] === `${file}.lock` && took > 0) {
      held.push(performance.now() - took);
      took = 0;
    }
    return out;
  };
  try {
    for (let i = 0; i < 40; i++) board.heartbeat("Alex", { doing: `line ${i}` });
  } finally {
    target.writeFileSync = write;
    target.rmSync = rm;
  }
  const swaps: SwapAnswer[] = [];
  const swap = lookFiles.swapLocked;
  lookFiles.swapLocked = async (...args) => {
    const answer = await swap(...args);
    swaps.push(answer);
    return answer;
  };
  try {
    for (let i = 0; i < 40; i++) {
      board.beat("Alex", { doing: `fix ${i}` }, () => undefined);
      await board.beatSettled("Alex");
    }
  } finally {
    lookFiles.swapLocked = swap;
  }
  const fixHeld = swaps.filter((s) => s.done).map((s) => s.heldMs);
  const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const lock = `${file}.lock`;
  const outcome = async (holder: string, ageMs: number) => {
    fs.writeFileSync(lock, holder);
    if (ageMs > 0) fs.utimesSync(lock, new Date(Date.now() - ageMs), new Date(Date.now() - ageMs));
    const before = { ...board.beats };
    const started = Date.now();
    const lag = lagWatch();
    let why = "";
    board.beat("Alex", { doing: "after the lock" }, () => undefined, (w) => (why = w));
    await board.beatSettled("Alex");
    const hold = lag.stop();
    fs.rmSync(lock, { force: true });
    return { landed: board.beats.landed - before.landed, busy: board.beats.busy - before.busy, ms: Date.now() - started, loopHeldMs: hold, why };
  };
  const alive = await outcome("1 another-machine", 0);
  const gone = await outcome(`999999 ${lockHost()}`, 0);
  const stale = await outcome("1 another-machine", LOCK_STALE_MS + 1000);
  // withFileLock with the same three locks, for the same answers.
  const atOnce = (holder: string, ageMs: number): string => {
    fs.writeFileSync(lock, holder);
    if (ageMs > 0) fs.utimesSync(lock, new Date(Date.now() - ageMs), new Date(Date.now() - ageMs));
    const wait = lockWait();
    setLockWaitMs(BEAT_LOCK_WAIT_MS);
    try {
      board.heartbeat("Alex", { doing: "at once" });
      return "written";
    } catch (error) {
      return (error as Error).constructor.name;
    } finally {
      setLockWaitMs(wait);
      fs.rmSync(lock, { force: true });
    }
  };
  const line = { alive: atOnce("1 another-machine", 0), gone: atOnce(`999999 ${lockHost()}`, 0), stale: atOnce("1 another-machine", LOCK_STALE_MS + 1000) };
  console.log(`28C4 ${JSON.stringify({ unit: "the board's lock held (ms), 40 heartbeats each; a lock found", lineHeld: { median: median(held), most: Math.max(...held) }, fixHeld: { median: median(fixHeld), most: Math.max(...fixHeld) }, alive, gone, stale, line })}`);
  assert.equal(held.length, 40);
  assert.equal(fixHeld.length, 40, "every beat landed");
  assert.ok(median(fixHeld) <= median(held) + 2, `the beat holds the lock ${median(fixHeld)} ms (median), the line's change ${median(held)} ms`);
  assert.deepEqual([alive.landed, alive.busy], [0, 1], "a holder alive on another machine: the beat skipped");
  assert.ok(alive.ms >= BEAT_LOCK_WAIT_MS - 10 && alive.ms < BEAT_LOCK_WAIT_MS + 400, `waited ${alive.ms} ms on the looks' thread`);
  assert.ok(alive.loopHeldMs < 60, `the event loop held ${alive.loopHeldMs} ms meanwhile`);
  assert.match(alive.why, /stayed locked for 100 ms/);
  assert.deepEqual([gone.landed, stale.landed], [1, 1], "a holder of this machine that is gone, and a lock older than LOCK_STALE_MS: removed, the beat written");
  assert.deepEqual(line, { alive: "LockBusyError", gone: "written", stale: "written" }, "withFileLock's answers to the same locks");
});

/**
 * Another process holds the board's lock for 1.5 s (its share stalled under it): the agent's heartbeat every 50 ms waits
 * for it on the line, each beat up to the agent's lock wait (250 ms) on the event loop; off the loop it waits on the looks'
 * thread and skips. A post of this agent's at once (an owner's line to the team) still waits on the loop, as on the line.
 */
async function lockHeldElsewhere(on: boolean) {
  return withKnob(on, async () => {
    const { share, quiet, board: file } = dirs();
    const board = TeamBoard.open(share, "w");
    board.post({ goal: "An old task.", by: "cli" });
    const { agent, traced } = teamAgent(quiet, "Alex", board, { pollMs: 600_000, heartbeatMs: 50 });
    const running = agent.run();
    try {
      await until(() => agent.status().state === "idle", 6000, "the agent waiting");
      await sleep(100);
      const before = traced.filter((t) => t.type === "agent_heartbeat_error").length;
      const lag = lagWatch();
      fs.writeFileSync(`${file}.lock`, "1 another-machine");
      await sleep(700);
      // The beats alone so far; then the post at once, timed on its own.
      const beatsHeldMs = lag.stop();
      const after = lagWatch();
      let post = "";
      const postStarted = Date.now();
      try {
        agent.postTeamTask({ goal: "Gather 8 logs.", by: "Ada" });
        post = "posted";
      } catch (error) {
        post = (error as Error).constructor.name;
      }
      const postMs = Date.now() - postStarted;
      await sleep(800);
      fs.rmSync(`${file}.lock`, { force: true });
      await sleep(200);
      const allHeldMs = after.stop();
      const errors = traced.filter((t) => t.type === "agent_heartbeat_error").length - before;
      return { beatsHeldMs, allHeldMs, beatsNotWritten: errors, busyOnThread: on ? board.beats.busy : null, post, postMs };
    } finally {
      agent.stop();
      await running.catch(() => undefined);
    }
  });
}

test("28c4: a lock held 1.5 s by another process: the line's beats wait for it on the event loop, the fix's on the looks' thread; a change at once waits as before", async () => {
  const line = await lockHeldElsewhere(false);
  const fix = await lockHeldElsewhere(true);
  console.log(`28C4 ${JSON.stringify({ unit: "another process holds the board's lock 1.5 s; a beat every 50 ms; a post at once at 0.7 s", line, fix })}`);
  assert.ok(line.beatsHeldMs >= 240, `the line's beat waited ${line.beatsHeldMs} ms on the loop`);
  assert.ok(fix.beatsHeldMs < 100, `the fix's beats held the loop ${fix.beatsHeldMs} ms`);
  assert.ok(line.beatsNotWritten >= 3, `the line's beats not written: ${line.beatsNotWritten}`);
  assert.ok(fix.beatsNotWritten >= 3 && (fix.busyOnThread ?? 0) >= 3, `the fix's beats skipped: ${fix.beatsNotWritten}`);
  // The post at once waits up to the agent's lock wait on the loop in both: the brief keeps it.
  assert.deepEqual([line.post, fix.post], ["LockBusyError", "LockBusyError"]);
  assert.ok(fix.postMs >= 240, `the post at once waited ${fix.postMs} ms`);
});

/**
 * The bound: two agents of one process on one board (a `--bot` twice team), their queues, the dashboard over both and the
 * board, and the seat, everything in a share that stalls 2 s. What waits for the looks' thread at once.
 */
async function teamThroughAStall(on: boolean) {
  return withKnob(on, async () => {
    const share = tmp();
    const board = TeamBoard.open(share, "w");
    board.post({ goal: "An old task.", by: "cli" });
    const alex = teamAgent(share, "Alex", board, { pollMs: 20, heartbeatMs: 30, mates: ["Sam"] });
    const sam = teamAgent(share, "Sam", board, { pollMs: 20, heartbeatMs: 30, mates: ["Alex"] });
    const hub = hubWith(board, 50);
    for (const [name, a] of [["Alex", alex], ["Sam", sam]] as const) hub.addRoot({ name, body: named(name), tasks: TaskStore.inMemory(name), queue: a.queue, agent: a.agent });
    const seats = AgentSeats.join({ host: "127.0.0.1", port: 25567 }, "npm run agent (Alex, Sam)", ["Alex", "Sam"], { dir: path.join(share, "locks"), probe: { alive: (pid: number) => pid >= 100, startedAt: () => null, hostname: "box", machine: "m1" }, pid: 101, everyMs: 30 });
    const runs = [alex.agent.run(), sam.agent.run()];
    let waitingAtOnce = 0;
    const count = setInterval(() => (waitingAtOnce = Math.max(waitingAtOnce, looksWaiting().now)), 5);
    try {
      await until(() => alex.agent.status().state === "idle" && sam.agent.status().state === "idle", 6000, "both waiting");
      hub.start();
      await sleep(200);
      const t0 = Date.now();
      const stall = { dir: share, from: t0 + 300, to: t0 + 2300 };
      const off = await stallShare(stall);
      waitingAtOnce = 0;
      const lag = lagWatch();
      try {
        await sleep(2800);
        const holdMs = lag.stop();
        return { holdMs, looksWaitingAtOnce: waitingAtOnce, skippedBeats: on ? board.beats.skipped : null };
      } finally {
        lag.stop();
        await off();
      }
    } finally {
      clearInterval(count);
      hub.stop();
      alex.agent.stop();
      sam.agent.stop();
      await Promise.all(runs.map((r) => r.catch(() => undefined)));
      await seats.leaveAfterBeat();
    }
  });
}

test("28c4: the bound: a team of two in one process through a stall of 2 s waits on the looks' thread with at most six calls (two queues, the seat, the board's look, two beats) and holds no part of the loop", async () => {
  const line = await teamThroughAStall(false);
  const fix = await teamThroughAStall(true);
  console.log(`28C4 ${JSON.stringify({ unit: "stall 2000 ms: two agents (looks every 20 ms, beats every 30 ms), the dashboard every 50 ms, the seat every 30 ms", line, fix })}`);
  assert.ok(line.holdMs >= 1500, `the line held the loop ${line.holdMs} ms`);
  assert.ok(fix.holdMs < 300, `off the loop it held ${fix.holdMs} ms`);
  assert.ok(fix.looksWaitingAtOnce >= 3 && fix.looksWaitingAtOnce <= 6, `the looks' calls waiting at once: ${fix.looksWaitingAtOnce}`);
  assert.ok((fix.skippedBeats ?? 0) > 0, "beats skipped in the stall");
});

test("28c4: the board's looks: the last answer at once, another's write one look later, its own change at once, a look begun before a change at once not taken; off: read at once", async () => {
  const { share } = dirs();
  const board = TeamBoard.open(share, "w");
  const other = TeamBoard.open(share, "w");
  board.post({ goal: "First.", by: "cli" });
  assert.deepEqual(board.snapshot().tasks.map((t) => t.goal), ["First."], "its own write at once");
  other.post({ goal: "Second.", by: "cli" });
  assert.equal(board.claimable("Alex", { looked: true }).length, 1, "another's write: the last answer while the read is under way");
  assert.equal(board.claimable("Alex").length, 2, "at once: the file");
  other.claim("Sam", "b2");
  assert.equal(board.get("b2", { looked: true })?.state, "open", "the read at once above is what it knows");
  await until(() => board.get("b2", { looked: true })?.state === "claimed", 2000, "the read landed");
  const looked = board.snapshot();
  looked.tasks[0].goal = "changed by a caller";
  assert.equal(board.snapshot().tasks[0].goal, "First.", "a caller's copy");
  // A look that answers the file as it was when it began, 200 ms later; a change at once meanwhile.
  const real = lookFiles.readFile;
  lookFiles.readFile = async (file) => {
    const text = fs.readFileSync(file, "utf8");
    await sleep(200);
    return text;
  };
  try {
    other.post({ goal: "Third.", by: "cli" });
    board.snapshot();
    board.post({ goal: "Fourth.", by: "cli" });
    await sleep(300);
    assert.deepEqual(board.snapshot().tasks.map((t) => t.goal), ["First.", "Second.", "Third.", "Fourth."], "the look begun before the change is not taken");
  } finally {
    lookFiles.readFile = real;
  }
  fs.rmSync(board.file!);
  await until(() => board.snapshot().tasks.length === 0, 2000, "a file that is gone: an empty board");
  const before = offLoopKnobs.on;
  offLoopKnobs.on = false;
  try {
    other.post({ goal: "Fifth.", by: "cli" });
    assert.deepEqual(board.snapshot().tasks.map((t) => t.goal), ["Fifth."], "off: read at once");
    let heard: BoardTask[] | null = null;
    board.beat("Alex", { doing: "off" }, (g) => (heard = g));
    assert.deepEqual(heard, [], "off: the beat is the heartbeat at once");
    assert.equal(other.members().find((m) => m.name === "Alex")?.doing, "off");
  } finally {
    offLoopKnobs.on = before;
  }
  const memory = TeamBoard.inMemory();
  memory.post({ goal: "In memory.", by: "cli" });
  memory.beat("Alex", { doing: "here" }, () => undefined);
  assert.deepEqual([memory.snapshot().tasks.map((t) => t.goal), memory.members().map((m) => m.doing)], [["In memory."], ["here"]]);
});

test("28c4: a heartbeat at once after a beat began (the agent's last) is newer: the beat is dropped, not written over it", async () => {
  const { share } = dirs();
  const board = TeamBoard.open(share, "w");
  board.heartbeat("Alex", { doing: "first" });
  const real = lookFiles.readFile;
  lookFiles.readFile = async (file) => {
    const text = fs.readFileSync(file, "utf8");
    await sleep(150);
    return text;
  };
  try {
    board.beat("Alex", { doing: "working" }, () => undefined);
    board.beat("Alex", { doing: "working again" }, () => undefined);
    assert.equal(board.beats.skipped, 1, "a beat while the last is under way: skipped, not queued");
    board.heartbeat("Alex", { doing: "stopped" });
    await board.beatSettled("Alex");
  } finally {
    lookFiles.readFile = real;
  }
  assert.equal(board.members()[0].doing, "stopped");
  assert.deepEqual([board.beats.dropped, board.beats.landed], [1, 0]);
});
