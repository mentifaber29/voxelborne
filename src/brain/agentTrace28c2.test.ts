// Round 28c2 (docs/phases/28c2.md): `npm run agent`'s own traces are queued as an eval run's is (28c), so that a stall of
// the box's runs/ share no longer holds the owner's agent. A share that stalls is stood in for as in trace28c.test.ts: a
// sink whose appends wait until the stall is over, the synchronous one in the thread (the line), the queued one off it.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { agentTrace, flushTraces, traceKnobs, type TraceSink } from "../eval/trace";

const tempDir = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "trace28c2-"));
const sleepSync = (ms: number): void => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const lines = (file: string): Array<{ t: number; type: string; n?: number }> =>
  fs
    .readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { t: number; type: string; n?: number });
const TRACES = ["agent_Toby", "agent_Toby_s1", "processes"];

/** The share stalled from `from` to `to` (epoch ms): an append begun then lands at `to` (trace28c.test.ts). */
function stalledShare(from: number, to: number): TraceSink {
  const wait = (): number => {
    const now = Date.now();
    return now >= from && now < to ? to - now : 0;
  };
  return {
    appendSync(file, data) {
      sleepSync(wait());
      fs.appendFileSync(file, data);
    },
    append(file, data, done) {
      setTimeout(() => fs.appendFile(file, data, (error) => done(error ?? null)), wait());
    }
  };
}

/** The agent's three traces (agentTrace) written every 20 ms for 1.5 s through a 1 s stall, then the agent's end (flushTraces). */
async function agentThroughAStall(queued: boolean): Promise<{ maxGapMs: number; dir: string; writes: number; flushMs: number }> {
  const dir = tempDir();
  const t0 = Date.now();
  const share = stalledShare(t0 + 300, t0 + 1300);
  const before = traceKnobs.agentQueued;
  traceKnobs.agentQueued = queued;
  const traces = TRACES.map((name) => agentTrace(path.join(dir, `${name}.jsonl`), share));
  traceKnobs.agentQueued = before;
  let maxGapMs = 0;
  let last = Date.now();
  const tick = setInterval(() => {
    const now = Date.now();
    maxGapMs = Math.max(maxGapMs, now - last);
    last = now;
  }, 10);
  let writes = 0;
  while (Date.now() - t0 < 1500) {
    for (const trace of traces) trace.write("hotbar", { n: writes });
    writes += 1;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const f0 = Date.now();
  await flushTraces();
  const flushMs = Date.now() - f0;
  clearInterval(tick);
  return { maxGapMs, dir, writes, flushMs };
}

function assertWhole(dir: string, writes: number, what: string): void {
  for (const name of TRACES) {
    const got = lines(path.join(dir, `${name}.jsonl`));
    assert.deepEqual(
      got.map((r) => r.n),
      Array.from({ length: writes }, (_, i) => i),
      `${what}: ${name}'s records, every one once, in the order written`
    );
    assert.ok(
      got.every((r, i) => i === 0 || r.t >= got[i - 1].t),
      `${what}: ${name}'s t never goes back`
    );
  }
}

test("28c2: a share that stalls 1 s holds the line's agent (BRAIN_TRACE_QUEUED=off) that long; the queued agent's loop goes on, its three traces whole", async () => {
  const line = await agentThroughAStall(false);
  const fix = await agentThroughAStall(true);
  console.log(`28C2 ${JSON.stringify({ unit: "stall 1000 ms, three traces", line: { maxGapMs: line.maxGapMs, writes: line.writes }, fix: { maxGapMs: fix.maxGapMs, writes: fix.writes, flushMs: fix.flushMs } })}`);
  assert.ok(line.maxGapMs >= 900, `the line held the loop ${line.maxGapMs} ms`);
  assert.ok(fix.maxGapMs < 300, `the queued traces held the loop ${fix.maxGapMs} ms`);
  assert.ok(fix.writes > line.writes, "the queued agent wrote on through the stall");
  assertWhole(line.dir, line.writes, "line");
  assertWhole(fix.dir, fix.writes, "fix");
});

/** The child (testing/agentEnd28c2.ts) ends one of the agent's ways while records are queued in a stalled share. */
function endChild(how: string, records: number): Promise<{ how: string; code: number | null; stderr: string; dir: string; ms: number; queuedAtEnd: number }> {
  const dir = tempDir();
  const t0 = Date.now();
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["--import", "tsx", path.join(__dirname, "testing", "agentEnd28c2.ts"), how, dir, String(records)], { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    let stdout = "";
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString("utf8")));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString("utf8")));
    const timer = setTimeout(() => child.kill(), 90_000);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve({ how, code, stderr, dir, ms: Date.now() - t0, queuedAtEnd: Number(/QUEUED (\d+)/.exec(stdout)?.[1] ?? -1) });
    });
  });
}

test("28c2: every way the agent ends leaves its traces whole: its own end, Ctrl-C, SIGTERM, SIGHUP, a second Ctrl-C, an uncaught error, an unhandled rejection", async () => {
  const records = 40;
  const expected: Record<string, number> = { end: 0, SIGINT: 1, SIGTERM: 1, SIGHUP: 1, twice: 130, throw: 1, reject: 1 };
  const ends = await Promise.all(Object.keys(expected).map((how) => endChild(how, records)));
  console.log(`28C2 ${JSON.stringify(ends.map((e) => ({ how: e.how, code: e.code, ms: e.ms, queuedAtEnd: e.queuedAtEnd })))}`);
  for (const e of ends) {
    assert.ok(e.queuedAtEnd > 0, `${e.how}: records still queued as the end began (${e.queuedAtEnd})`);
    assert.equal(e.code, expected[e.how], `${e.how}: exit code (${e.stderr.slice(-500)})`);
    assertWhole(e.dir, records, e.how);
  }
});

test("28c2: every TraceWriter npm run agent makes is the agent's queued one, and its end awaits the queues", () => {
  const brain = path.join(__dirname);
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const at = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(at);
      else if (/\.ts$/.test(entry.name) && !/\.(test|itest|series)\.ts$/.test(entry.name) && !at.includes(`${path.sep}testing${path.sep}`)) files.push(at);
    }
  };
  walk(brain);
  const made = files.filter((f) => /new TraceWriter\(/.test(fs.readFileSync(f, "utf8")));
  assert.deepEqual(made, [], "no writer of its own beside agentTrace");
  const cli = fs.readFileSync(path.join(brain, "cli.ts"), "utf8");
  const hive = fs.readFileSync(path.join(brain, "spawn", "cliHive.ts"), "utf8");
  assert.equal((cli.match(/agentTrace\(/g) ?? []).length, 1, "the agent's trace (cli.ts)");
  assert.equal((hive.match(/agentTrace\(/g) ?? []).length, 2, "a sub-agent's trace and the processes record (cliHive.ts)");
  assert.match(cli, /await control\.stop\(\);\n(?:\s*\/\/.*\n)*\s*await flushTraces\(\);/, "runAgents' end awaits the queues after the dashboard has stopped");
});

test("28c2: the knob: the agent's traces are queued unless BRAIN_TRACE_QUEUED=off; off, a record is in the file before write returns", () => {
  assert.equal(traceKnobs.agentQueued, (process.env.BRAIN_TRACE_QUEUED ?? "on").trim().toLowerCase() !== "off");
  const before = traceKnobs.agentQueued;
  try {
    traceKnobs.agentQueued = false;
    const file = path.join(tempDir(), "line.jsonl");
    const trace = agentTrace(file);
    trace.write("memory_world", { world: "w" });
    assert.deepEqual(lines(file).map((r) => r.type), ["memory_world"], "the line: in the file at once");
    traceKnobs.agentQueued = true;
    const queuedFile = path.join(tempDir(), "queued.jsonl");
    const queued = agentTrace(queuedFile);
    queued.write("memory_world", { world: "w" });
    assert.equal(queued.counts.get("memory_world"), 1, "counted at once");
    assert.equal(fs.readFileSync(queuedFile, "utf8"), "", "queued: not in the file before write returns");
    return flushTraces().then(() => assert.deepEqual(lines(queuedFile).map((r) => r.type), ["memory_world"]));
  } finally {
    traceKnobs.agentQueued = before;
  }
});
