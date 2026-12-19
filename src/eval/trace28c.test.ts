// Round 28c (docs/phases/28c.md): z28b's 21.5 s hold was the eval trace's synchronous append into the box's runs/ share
// while the share stalled. A share that stalls is stood in for by a sink whose appends wait until the stall is over:
// the synchronous one in the thread (the line: the event loop with it), the queued one off it (fs.appendFile's thread).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { EXIT_WAIT_MS, TraceWriter, traceKnobs, type TraceSink } from "./trace";

const tempFile = (name: string): string => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "trace28c-")), name);
const sleepSync = (ms: number): void => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const lines = (file: string): Array<{ t: number; type: string; n?: number }> =>
  fs
    .readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { t: number; type: string; n?: number });

/** The share stalled from `from` to `to` (epoch ms): an append begun then lands at `to`, as z25's five runs' did together. */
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

/** Writes a record every 20 ms for `ms` while the share stalls, and measures the event loop's longest gap (10 ms ticks). */
async function writeThroughAStall(queued: boolean, ms = 1500, stallFrom = 300, stallMs = 1000): Promise<{ maxGapMs: number; file: string; writes: number; flushMs: number }> {
  const file = tempFile(`${queued ? "queued" : "line"}.jsonl`);
  const t0 = Date.now();
  const trace = new TraceWriter(file, { queued, sink: stalledShare(t0 + stallFrom, t0 + stallFrom + stallMs) });
  let maxGapMs = 0;
  let last = Date.now();
  const tick = setInterval(() => {
    const now = Date.now();
    maxGapMs = Math.max(maxGapMs, now - last);
    last = now;
  }, 10);
  let writes = 0;
  while (Date.now() - t0 < ms) {
    trace.write("hotbar", { n: writes++ });
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const f0 = Date.now();
  await trace.flush();
  const flushMs = Date.now() - f0;
  clearInterval(tick);
  return { maxGapMs, file, writes, flushMs };
}

test("28c: a share that stalls 1 s holds the line's event loop that long; the queued trace's loop goes on, every record in order", async () => {
  const line = await writeThroughAStall(false);
  const fix = await writeThroughAStall(true);
  console.log(`28C ${JSON.stringify({ unit: "stall 1000 ms", line: { maxGapMs: line.maxGapMs, writes: line.writes }, fix: { maxGapMs: fix.maxGapMs, writes: fix.writes, flushMs: fix.flushMs } })}`);
  assert.ok(line.maxGapMs >= 900, `the line held the loop ${line.maxGapMs} ms`);
  assert.ok(fix.maxGapMs < 300, `the queued trace held the loop ${fix.maxGapMs} ms`);
  for (const run of [line, fix]) {
    const got = lines(run.file);
    assert.deepEqual(
      got.map((r) => r.n),
      Array.from({ length: run.writes }, (_, i) => i),
      "every record once, in the order written"
    );
    assert.ok(got.every((r, i) => i === 0 || r.t >= got[i - 1].t), "t never goes back");
  }
});

test("28c: flush waits for the records written before it, not for later ones", async () => {
  const file = tempFile("flush.jsonl");
  const held: Array<() => void> = [];
  const sink: TraceSink = {
    appendSync: (f, data) => fs.appendFileSync(f, data),
    append: (f, data, done) => void held.push(() => {
      fs.appendFileSync(f, data);
      done(null);
    })
  };
  const trace = new TraceWriter(file, { queued: true, sink });
  trace.write("a");
  trace.write("b");
  trace.write("c");
  assert.equal(held.length, 1, "one append under way, the rest queued behind it");
  let flushed = false;
  const first = trace.flush().then(() => void (flushed = true));
  held.shift()!();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(flushed, false, "b and c are not in the file yet");
  trace.write("d");
  held.shift()!();
  await first;
  assert.deepEqual(lines(file).map((r) => r.type), ["a", "b", "c"]);
  const second = trace.flush();
  held.shift()!();
  await second;
  assert.deepEqual(lines(file).map((r) => r.type), ["a", "b", "c", "d"]);
  assert.equal(held.length, 0);
});

test("28c: at the process's exit what is queued is appended at once, and a batch under way that never lands is appended first", () => {
  const file = tempFile("exit.jsonl");
  // The batch under way never lands (its thread is stuck in the share): the exit waits EXIT_WAIT_MS for it, then writes it.
  const sink: TraceSink = { appendSync: (f, data) => fs.appendFileSync(f, data), append: () => undefined };
  const trace = new TraceWriter(file, { queued: true, sink });
  trace.write("a");
  trace.write("b");
  trace.write("c");
  assert.equal(fs.readFileSync(file, "utf8"), "", "nothing landed yet");
  const t0 = Date.now();
  trace.flushSync();
  assert.ok(Date.now() - t0 >= EXIT_WAIT_MS - 50, "waited for the batch under way");
  assert.deepEqual(lines(file).map((r) => r.type), ["a", "b", "c"]);
});

test("28c: a process that exits at once after its records leaves all of them in the file, once each, in order", () => {
  const file = tempFile("child.jsonl");
  const code = `const { TraceWriter } = require(${JSON.stringify(path.join(__dirname, "trace.ts"))});
const w = new TraceWriter(process.argv[1], { queued: true });
for (let n = 0; n < 300; n++) w.write("rec", { n, pad: "x".repeat(200) });
process.exit(0);`;
  const out = spawnSync(process.execPath, ["--import", "tsx", "-e", code, file], { encoding: "utf8", timeout: 60_000 });
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(
    lines(file).map((r) => r.n),
    Array.from({ length: 300 }, (_, i) => i)
  );
});

test("28c: an append that fails is tried again at once; the records stay in order", async () => {
  const file = tempFile("fail.jsonl");
  let failNext = true;
  const sink: TraceSink = {
    appendSync: (f, data) => fs.appendFileSync(f, data),
    append: (f, data, done) => {
      if (failNext) {
        failNext = false;
        setImmediate(() => done(new Error("EIO: the share went away")));
        return;
      }
      fs.appendFile(f, data, (error) => done(error ?? null));
    }
  };
  const trace = new TraceWriter(file, { queued: true, sink });
  for (let n = 0; n < 5; n++) trace.write("rec", { n });
  await trace.flush();
  trace.write("rec", { n: 5 });
  await trace.flush();
  assert.equal(trace.failures, 1);
  assert.deepEqual(lines(file).map((r) => r.n), [0, 1, 2, 3, 4, 5]);
});

test("28c: the knob: an eval run's trace is queued unless EVAL_TRACE_QUEUED=off; a writer not asked appends at once", () => {
  assert.equal(traceKnobs.queued, (process.env.EVAL_TRACE_QUEUED ?? "on").trim().toLowerCase() !== "off");
  const file = tempFile("sync.jsonl");
  const trace = new TraceWriter(file);
  trace.write("run_start", { scenario: "x" });
  assert.deepEqual(lines(file).map((r) => r.type), ["run_start"], "in the file before write returns");
  assert.equal(trace.counts.get("run_start"), 1);
});
