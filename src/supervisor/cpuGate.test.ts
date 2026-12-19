// The CPU gate (cpuGate.ts): gate.mjs's numbers held the same as its source; the wait on a clock of the
// test's own (no real time passes): three checks in a row open it, a failed one starts the count again,
// the longest wait closes it, and a cancel ends it at once, during a pause or a sample.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { GATE, passes, waitForGate, type GateCheck, type GateSample } from "./cpuGate";

test("the rule is gate.mjs's: 3 checks in a row, 20 s apart, 50 % idle over 2 s, 25 million steps in 200 ms", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "..", "tools", "coordinator", "gate.mjs"), "utf8");
  assert.match(source, new RegExp(`idle >= ${GATE.minIdle} && p >= ${GATE.minProbe} \\? ok \\+ 1 : 0`));
  assert.match(source, new RegExp(`if \\(ok >= ${GATE.checks}\\)`));
  assert.match(source, new RegExp(`setTimeout\\(r, ${GATE.pauseMs}\\)`));
  assert.match(source, new RegExp(`await idleOver\\(${GATE.sampleMs}\\)`));
  assert.match(source, new RegExp(`performance\\.now\\(\\) \\+ ${GATE.probeMs}`));
  assert.equal(passes({ idle: 50, probe: 25 }), true);
  assert.equal(passes({ idle: 49.9, probe: 99 }), false);
  assert.equal(passes({ idle: 99, probe: 24.9 }), false);
});

/** A clock of the test's own: a pause moves it on at once, a sample takes GATE.sampleMs. */
function clock(samples: GateSample[]) {
  let now = 0;
  const pauses: number[] = [];
  return {
    pauses,
    now: () => now,
    sleep: async (ms: number, signal: AbortSignal): Promise<void> => {
      if (signal.aborted) throw new Error("cancelled");
      pauses.push(ms);
      now += ms;
    },
    sample: async (signal: AbortSignal): Promise<GateSample> => {
      if (signal.aborted) throw new Error("cancelled");
      now += GATE.sampleMs;
      return samples.shift() ?? { idle: 10, probe: 10 };
    }
  };
}

const ok = { idle: 80, probe: 40 };
const busy = { idle: 20, probe: 40 };

test("it opens after three checks in a row; a failed one starts the count again", async () => {
  const c = clock([ok, ok, busy, ok, ok, ok]);
  const checks: GateCheck[] = [];
  const outcome = await waitForGate({ maxMs: 60 * 60_000, signal: new AbortController().signal, now: c.now, sleep: c.sleep, sample: c.sample, onCheck: (x) => checks.push(x) });
  assert.equal(outcome.open, true);
  assert.deepEqual(checks.map((x) => x.inRow), [1, 2, 0, 1, 2, 3]);
  assert.deepEqual(c.pauses, [20000, 20000, 20000, 20000, 20000], "a pause between checks, none after the last");
  assert.equal(outcome.waitedMs, 6 * 2000 + 5 * 20000);
});

test("the longest wait closes it: nothing is started, and it says how long it waited", async () => {
  const c = clock([]);
  const outcome = await waitForGate({ maxMs: 5 * 60_000, signal: new AbortController().signal, now: c.now, sleep: c.sleep, sample: c.sample });
  assert.deepEqual(outcome.open, false);
  assert.equal(!outcome.open && outcome.why, "timeout");
  assert.ok(outcome.waitedMs <= 5 * 60_000, "never past the longest wait");
  assert.ok(outcome.waitedMs + 22_000 > 5 * 60_000, "up to it");
});

test("a cancel ends the wait at once: during a pause, during a sample, and before it began", async () => {
  // During a pause: the pause never ends by itself.
  const abort = new AbortController();
  const pending = waitForGate({
    maxMs: 60 * 60_000,
    signal: abort.signal,
    sample: async () => busy,
    sleep: (_ms, signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("cancelled")), { once: true }))
  });
  setImmediate(() => abort.abort());
  const outcome = await pending;
  assert.equal(!outcome.open && outcome.why, "cancelled");
  // During a sample.
  const during = new AbortController();
  const sampling = waitForGate({ maxMs: 60 * 60_000, signal: during.signal, sample: (signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("cancelled")), { once: true })) });
  setImmediate(() => during.abort());
  const second = await sampling;
  assert.equal(!second.open && second.why, "cancelled");
  // Before it began: not one sample is taken.
  const before = new AbortController();
  before.abort();
  let sampled = 0;
  const third = await waitForGate({ maxMs: 60_000, signal: before.signal, sample: async () => (sampled++, ok) });
  assert.equal(!third.open && third.why, "cancelled");
  assert.equal(sampled, 0);
});

test("the system's own sample and pause work on this PC (one real check, about 2.2 s)", { timeout: 20_000 }, async () => {
  const checks: GateCheck[] = [];
  const abort = new AbortController();
  const outcome = await waitForGate({ maxMs: 1, signal: abort.signal, onCheck: (x) => checks.push(x) });
  assert.equal(checks.length, 1);
  assert.ok(checks[0].idle >= 0 && checks[0].idle <= 100, `idle ${checks[0].idle}`);
  assert.ok(checks[0].probe > 0, `probe ${checks[0].probe}`);
  assert.equal(outcome.open, false, "one check is never three");
});
