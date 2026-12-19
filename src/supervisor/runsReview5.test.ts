// ctl3's review on the runs (runs.ts), against a recorded Docker (fakeBox.ts): point 7, every running
// container asked whether it is on the server; point 8, a start past the gate counted among the two at
// once, its wait for a place bounded and the gate looked at again after it; point 3, an activity line for
// each step after a start's 202 and for a run's end; point 5, a start refused once the eval's code changed
// since the catalogue was read; point 4, a lock this supervisor's difficulty step left behind cleared from
// the page; point 9, no start after close().
import assert from "node:assert/strict";
import os from "node:os";
import { test } from "node:test";
import type { ActivityInput } from "./activity";
import { secretValues } from "./config";
import type { GateOptions, GateOutcome } from "./cpuGate";
import { evalCatalog } from "./evalCatalog";
import { FakeBox, boxContainer, composeCommand, dashboardContainer, othersRun, poolContainer } from "./fakeBox";
import { knownProviders } from "./runDescription";
import { MAX_STARTING, Runs, type RunsOptions } from "./runs";
import { Refusal } from "./supervisor";

const CTX = { providers: knownProviders({ OPENAI_API_KEY: "sk-openai-0123456789" }, null), maxPlayers: 8, baseUrlSet: false, providersFile: null };
const EVAL = (server: number, more: Record<string, unknown> = {}) => ({ kind: "eval", server, scenario: "t0-collect-log", evalAgent: "idle", buildImage: false, difficulty: "", gate: false, ...more });

function setup(box: FakeBox, more: Partial<RunsOptions> = {}) {
  let ids = 0;
  const lines: ActivityInput[] = [];
  const runs = new Runs({
    docker: box.run,
    checkout: "C:/checkout",
    composeFile: "C:/checkout/compose.agent.yaml",
    supervisorId: "5e0000000001",
    composeEnv: () => ({}),
    context: () => CTX,
    secrets: secretValues({ RCON_PASSWORD: "rcon-secret-4711" }, "a".repeat(64)),
    lock: () => ({ state: "free" }),
    server: async () => ({ up: true }),
    envFileExists: () => true,
    newId: () => (++ids).toString(16).padStart(12, "d"),
    codeVersion: () => evalCatalog().version,
    setDifficulty: async () => "The difficulty has been set to Easy",
    record: (l) => lines.push(l),
    placePollMs: 5,
    ...more
  });
  return { runs, lines };
}

const settle = (ms = 20): Promise<void> => new Promise((r) => setTimeout(r, ms));
const runCalls = (box: FakeBox): number => box.calls.filter((c) => c.args[0] === "compose" && composeCommand(c.args) === "run").length;

test("review 7: another's run of no known server listed first no longer hides a run on the server asked about", async () => {
  const box = new FakeBox([boxContainer(), dashboardContainer(), poolContainer(6), othersRun({ seed: "no-server" })]);
  const difficulty: string[] = [];
  const { runs } = setup(box, { setDifficulty: async (n, d) => (difficulty.push(`${n} ${d}`), "The difficulty has been set to Hard") });
  await runs.start({ server: 6, bots: ["Alex"], buildImage: false }, "browser-1");
  await runs.idle();
  await assert.rejects(runs.start(EVAL(6, { difficulty: "hard" }), "browser-1"), (e: unknown) => e instanceof Refusal && /a run of the box plays on server 6 already \(run d{11}1\)/.test(e.message));
  await runs.idle();
  assert.equal(runCalls(box), 1, "one container");
  assert.deepEqual(difficulty, [], "no RCON for a server with a run");
});

test("review 8: past the gate every start holds a place; the rest wait for one, at most as long as the gate's wait, and look at the gate again", async () => {
  const box = new FakeBox([boxContainer(), dashboardContainer(), poolContainer(5), poolContainer(6), poolContainer(7), poolContainer(8)]);
  const opens: Array<() => void> = [];
  let asked = 0;
  const gate = (o: GateOptions): Promise<GateOutcome> => {
    asked++;
    return new Promise((resolve) => {
      opens.push(() => resolve({ open: true, waitedMs: 1 }));
      o.signal.addEventListener("abort", () => resolve({ open: false, why: "cancelled", waitedMs: 0 }), { once: true });
    });
  };
  const { runs } = setup(box, { gate, placeWaitMs: 60 });
  for (const s of [5, 6, 7, 8]) await runs.start(EVAL(s, { gate: true }), "browser-1");
  await settle();
  let release: () => void = () => undefined;
  box.hold = new Promise<void>((r) => (release = r));
  for (const open of opens.splice(0)) open();
  await settle(30);
  assert.equal(runCalls(box), MAX_STARTING, "two containers' starts at once, never more");
  const listed = await runs.list();
  assert.equal(listed.starting, MAX_STARTING);
  assert.ok(listed.runs.filter((r) => r.state === "starting" && /waiting until fewer than 2 runs are starting/.test(r.phase ?? "")).length === 2);
  // Past the place's longest wait, the two that wait look at the gate again.
  await settle(150);
  assert.ok(asked >= 6, `the gate asked again (${asked} times)`);
  release();
  for (let i = 0; i < 50 && opens.length < 2; i++) await settle(10);
  for (const open of opens.splice(0)) open();
  await runs.idle();
  assert.equal(runCalls(box), 4, "each in its turn");
});

test("review 8: a place not found within the gate's longest wait fails the start, nothing made", async () => {
  const box = new FakeBox([boxContainer(), dashboardContainer(), poolContainer(5), poolContainer(6), poolContainer(7)]);
  let release: () => void = () => undefined;
  box.hold = new Promise<void>((r) => (release = r));
  const { runs } = setup(box, { gate: async () => ({ open: true, waitedMs: 0 }), placeWaitMs: 10 });
  await runs.start(EVAL(5), "browser-1");
  await runs.start(EVAL(6), "browser-1");
  // A longest wait of 5 minutes, ended at once: a clock of this test's own is the gate's deadline.
  const realNow = Date.now;
  const late = await runs.start(EVAL(7, { gate: true, gateMinutes: 5 }), "browser-1");
  await settle(30);
  Date.now = () => realNow() + 6 * 60_000;
  try {
    await settle(40);
  } finally {
    Date.now = realNow;
  }
  release();
  await runs.idle();
  const view = (await runs.list()).runs.find((r) => r.id === late.id);
  assert.equal(view?.state, "failed");
  assert.match(view?.ended ?? "", /no place among the starts at once within the gate's 5 minutes|the CPU gate did not open within 5 minutes/);
  assert.equal(runCalls(box), 2);
});

test("review 3: each step after a start's 202 is an activity line (the gate, the build, the difficulty, the container), and a run's end", async () => {
  const box = new FakeBox([boxContainer(), dashboardContainer(), poolContainer(6)]);
  const { runs, lines } = setup(box, { gate: async () => ({ open: true, waitedMs: 0 }) });
  const a = await runs.start(EVAL(6, { gate: true, buildImage: true, difficulty: "easy" }), "browser-2");
  await runs.idle();
  assert.deepEqual(lines.map((l) => [l.action, l.outcome, l.by, l.run, l.server, l.kind]), [
    ["run-gate", "ok", "browser-2", a.id, 6, "eval"],
    ["run-build", "ok", "browser-2", a.id, 6, "eval"],
    ["run-difficulty", "ok", "browser-2", a.id, 6, "eval"],
    ["run-container", "ok", "browser-2", a.id, 6, "eval"]
  ]);
  await runs.stop(a.id, false);
  await runs.idle();
  await runs.list();
  await runs.list();
  const ended = lines.filter((l) => l.action === "run-ended");
  assert.equal(ended.length, 1, "once");
  assert.deepEqual([ended[0].run, ended[0].outcome, ended[0].exit], [a.id, "failed", 1]);
  // A difficulty refused, a gate run out, a cancel: each said, and no container line after it.
  const two = setup(new FakeBox([boxContainer(), dashboardContainer(), poolContainer(6)]), {
    gate: async () => ({ open: true, waitedMs: 0 }),
    setDifficulty: async () => {
      throw new Refusal(409, "server 6 is in use by x: its difficulty was not set, and the run does not start");
    }
  });
  await two.runs.start(EVAL(6, { gate: true, difficulty: "hard" }), "browser-1");
  await two.runs.idle();
  assert.deepEqual(two.lines.map((l) => [l.action, l.outcome, l.status]), [["run-gate", "ok", 200], ["run-difficulty", "refused", 409]]);
  const three = setup(new FakeBox([boxContainer(), dashboardContainer(), poolContainer(6)]), { gate: async () => ({ open: false, why: "timeout", waitedMs: 1 }) });
  await three.runs.start(EVAL(6, { gate: true }), "browser-1");
  await three.runs.idle();
  assert.deepEqual(three.lines.map((l) => [l.action, l.outcome]), [["run-gate", "refused"]]);
  const four = setup(new FakeBox([boxContainer(), dashboardContainer(), poolContainer(6)]), { gate: (o) => new Promise((r) => o.signal.addEventListener("abort", () => r({ open: false, why: "cancelled", waitedMs: 0 }), { once: true })) });
  const c = await four.runs.start(EVAL(6, { gate: true }), "browser-1");
  four.runs.cancel(c.id);
  await four.runs.idle();
  assert.deepEqual(four.lines.map((l) => [l.action, l.outcome]), [["run-gate", "cancelled"]]);
});

test("review 5: a start is refused once the eval's code changed since the catalogue was read, also after its gate", async () => {
  let version = evalCatalog().version;
  const box = new FakeBox([boxContainer(), dashboardContainer(), poolContainer(6)]);
  let open: () => void = () => undefined;
  const { runs } = setup(box, { codeVersion: () => version, gate: () => new Promise((r) => (open = () => r({ open: true, waitedMs: 0 }))) });
  const a = await runs.start(EVAL(6, { gate: true }), "browser-1");
  await settle();
  version = "0000000000000000";
  open();
  await runs.idle();
  assert.match((await runs.list()).runs.find((r) => r.id === a.id)?.ended ?? "", /the eval's code in this checkout changed since the supervisor read its scenarios: restart the supervisor/);
  assert.equal(runCalls(box), 0);
  await assert.rejects(runs.start(EVAL(6), "browser-1"), /restart the supervisor/);
  // An agent's run does not read the eval's code.
  await runs.start({ server: 6, bots: ["Alex"], buildImage: false }, "browser-1");
  await runs.idle();
  assert.equal(runCalls(box), 1);
});

test("review 4: a lock this supervisor's difficulty step left behind is said on Running and can be cleared; it refuses starts until then", async () => {
  const box = new FakeBox([boxContainer(), dashboardContainer(), poolContainer(4)]);
  const left = { pid: process.pid, hostname: os.hostname(), processStartedAt: 0, lockedAt: "2026-11-26T02:00:00.000Z", job: "supervisor: difficulty easy before run 0123456789ab", cwd: "C:/checkout", server: 4, address: "127.0.0.1:25568", token: "left" };
  let held = true;
  const cleared: string[] = [];
  const { runs } = setup(box, { lock: (n) => (held && n === 4 ? { state: "held", holder: left } : { state: "free" }), clearLock: (n, h) => (cleared.push(`${n} ${h.token}`), (held = false), true) });
  await assert.rejects(runs.start(EVAL(4), "browser-1"), /held by this supervisor's difficulty step, which could not give it back .* clear it on Running/);
  // ctl7: no start clears this one itself (the supervisor tries again in the background).
  assert.deepEqual((await runs.list()).boxLocks.map((l) => [l.server, l.startClears]), [[4, false]]);
  await runs.clearBoxLock(4);
  assert.deepEqual(cleared, ["4 left"]);
  // Another job's lock of this PC (not the step's, or another process) is never one to clear.
  held = true;
  const { runs: other } = setup(box, { lock: (n) => (n === 4 ? { state: "held", holder: { ...left, pid: process.pid + 1 } } : { state: "free" }) });
  assert.deepEqual((await other.list()).boxLocks, []);
  const { runs: job } = setup(box, { lock: (n) => (n === 4 ? { state: "held", holder: { ...left, job: "coordinator: rev10p" } } : { state: "free" }) });
  assert.deepEqual((await job.list()).boxLocks, []);
  await assert.rejects(job.clearBoxLock(4), /not one a process of the box left behind/);
});

test("review 9: after close() no start is taken", async () => {
  const box = new FakeBox([boxContainer(), dashboardContainer(), poolContainer(6)]);
  const { runs } = setup(box);
  await runs.close();
  await assert.rejects(runs.start(EVAL(6), "browser-1"), (e: unknown) => e instanceof Refusal && e.status === 503 && /the supervisor is ending/.test(e.message));
  assert.equal(runCalls(box), 0);
});
