// The CPU gate before an eval's run (stage 5), as the owner's script waits for it before a long run:
// the rule of tools/coordinator/gate.mjs, which is a script with its work at its top level and so cannot
// be imported. Its numbers are written here once more, and cpuGate.test.ts reads them out of gate.mjs's
// source and holds both the same: three checks in a row, 20 s apart, each finding the CPU 50 % idle or
// more over 2 s and one core at 25 million steps or more in 200 ms (cpuprobe.mjs's loop).
//
// What gate.mjs does not have and a start from the page needs: a longest wait (then the start fails and
// nothing runs) and a cancel (the start's, which aborts the wait at once). The clock, the pause and the
// sample are given, so that a test runs the gate on a clock of its own.
import os from "node:os";

export const GATE = {
  /** Checks in a row that must pass. */
  checks: 3,
  /** The pause between two checks. */
  pauseMs: 20_000,
  /** How long the CPU's idle share is measured. */
  sampleMs: 2000,
  /** The share of idle time a check needs, in percent. */
  minIdle: 50,
  /** How long the single-thread probe runs. */
  probeMs: 200,
  /** Millions of steps the probe needs in that time. */
  minProbe: 25
} as const;

export interface GateSample {
  /** The CPU's idle share over the sample, in percent. */
  idle: number;
  /** Millions of steps of the probe. */
  probe: number;
}

export interface GateCheck extends GateSample {
  /** Checks in a row that passed, this one included (0 when it failed). */
  inRow: number;
  /** Milliseconds since the gate was first looked at. */
  waitedMs: number;
}

export interface GateOptions {
  /** The gate's longest wait; past it the gate is closed for this start. */
  maxMs: number;
  signal: AbortSignal;
  /** One check's sample; default the system's (systemSample). */
  sample?: (signal: AbortSignal) => Promise<GateSample>;
  /** A pause that the signal ends early (rejecting); default a timer. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  now?: () => number;
  /** Each check as it is made, for the run's line on the page. */
  onCheck?: (check: GateCheck) => void;
}

export type GateOutcome = { open: true; waitedMs: number } | { open: false; why: "cancelled" | "timeout"; waitedMs: number };

/** A pause the signal ends at once. */
export function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Error("cancelled"));
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new Error("cancelled"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

const cpuTimes = (): { idle: number; all: number } =>
  os.cpus().reduce((t, c) => ({ idle: t.idle + c.times.idle, all: t.all + Object.values(c.times).reduce((a, b) => a + b, 0) }), { idle: 0, all: 0 });

/** cpuprobe.mjs's loop: millions of steps of a linear congruential generator in `ms`. It holds this thread for that long. */
export function probe(ms: number = GATE.probeMs): number {
  const stop = performance.now() + ms;
  let n = 0;
  let x = 1;
  while (performance.now() < stop) {
    for (let i = 0; i < 20000; i++) x = (x * 1664525 + 1013904223) >>> 0;
    n += 20000;
  }
  return n / 1e6;
}

/** gate.mjs's check: the idle share over GATE.sampleMs, then the probe. */
export async function systemSample(signal: AbortSignal): Promise<GateSample> {
  const a = cpuTimes();
  await abortableSleep(GATE.sampleMs, signal);
  const b = cpuTimes();
  const idle = (100 * (b.idle - a.idle)) / Math.max(1, b.all - a.all);
  return { idle, probe: probe() };
}

/** Whether one check passes, by gate.mjs's rule. */
export const passes = (s: GateSample): boolean => s.idle >= GATE.minIdle && s.probe >= GATE.minProbe;

/**
 * Waits for the gate: checks until GATE.checks in a row pass, pausing GATE.pauseMs between checks, as
 * gate.mjs does; ends early when the signal is aborted (cancelled) or when the next pause would end past
 * `maxMs` (timeout). Nothing is started by it.
 */
export async function waitForGate(o: GateOptions): Promise<GateOutcome> {
  const now = o.now ?? Date.now;
  const sleep = o.sleep ?? abortableSleep;
  const sample = o.sample ?? systemSample;
  const start = now();
  let inRow = 0;
  for (;;) {
    if (o.signal.aborted) return { open: false, why: "cancelled", waitedMs: now() - start };
    let s: GateSample;
    try {
      s = await sample(o.signal);
    } catch (error) {
      if (o.signal.aborted) return { open: false, why: "cancelled", waitedMs: now() - start };
      throw error;
    }
    inRow = passes(s) ? inRow + 1 : 0;
    o.onCheck?.({ ...s, inRow, waitedMs: now() - start });
    if (inRow >= GATE.checks) return { open: true, waitedMs: now() - start };
    if (now() - start + GATE.pauseMs > o.maxMs) return { open: false, why: "timeout", waitedMs: now() - start };
    try {
      await sleep(GATE.pauseMs, o.signal);
    } catch {
      return { open: false, why: "cancelled", waitedMs: now() - start };
    }
  }
}
