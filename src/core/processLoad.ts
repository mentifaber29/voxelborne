// w12 (the village run of 2026-11-30): how busy this process's one thread is, measured.
//
// Every bot of a process shares one thread: its physics 20 times a second, its reflexes, its path
// searches, its packets. Ten sub-agents in the owner's run filled it, and all of them stuttered.
// How many agents a process carries is a matter of the machine, so it is measured here rather than
// set as a number: the share of the last half minute the event loop was at work (Node's own
// figure, performance.eventLoopUtilization). Two things read it: the path searches' budget
// (src/body/pathBudget.ts: what the searches may take is what the bots' ticks leave), and the hive
// (src/brain/spawn/hive.ts: a process with no room takes no further agent).
//
// mp1: beside the busy share, how late the loop ran (Node's event-loop delay histogram): a bot's
// physics tick is due every 50 ms, and a loop that comes round 80 ms late has skipped one. The busy
// share says how full the thread is; the lateness says what a bot felt of it. Both are a process's
// own: a team over several processes (src/brain/spawn/workers.ts) measures each.
import { monitorEventLoopDelay, performance, type IntervalHistogram } from "node:perf_hooks";

export const processLoadKnobs = {
  /** Off: no process is ever judged full (the line before w12). */
  on: true,
  /** A process whose thread was this busy over the samples takes no further agent. */
  fullAt: 0.8,
  /** How often the thread's busy share is read. */
  sampleMs: 5_000,
  /** The samples a judgement is made over: half a minute. */
  samples: 6
};

type Listener = (busy: number, elapsedMs: number) => void;

/** How late the event loop came round: over one sample, or the worst of the samples kept. */
export interface Lateness {
  /** Half of the loop's turns came this late or less. */
  p50Ms: number;
  p99Ms: number;
  maxMs: number;
}

/** The timer the lateness is read from fires this often; what it fires later than that is the lateness. */
const DELAY_RESOLUTION_MS = 10;
let delay: IntervalHistogram | null = null;
const late: Lateness[] = [];

let timer: NodeJS.Timeout | null = null;
let last = performance.eventLoopUtilization();
let lastAt = performance.now();
const shares: number[] = [];
const listeners = new Set<Listener>();

function sample(): void {
  const now = performance.eventLoopUtilization();
  const at = performance.now();
  const busy = performance.eventLoopUtilization(now, last).utilization;
  const elapsed = at - lastAt;
  last = now;
  lastAt = at;
  if (delay) {
    // The histogram counts nanoseconds between two firings; what is over the resolution is lateness.
    const ms = (ns: number): number => Math.max(0, Math.round((ns / 1e6 - DELAY_RESOLUTION_MS) * 10) / 10);
    if (delay.count > 0) late.push({ p50Ms: ms(delay.percentile(50)), p99Ms: ms(delay.percentile(99)), maxMs: ms(delay.max) });
    delay.reset();
    while (late.length > processLoadKnobs.samples) late.shift();
  }
  if (!Number.isFinite(busy)) return;
  shares.push(busy);
  while (shares.length > processLoadKnobs.samples) shares.shift();
  for (const l of listeners) {
    try {
      l(busy, elapsed);
    } catch {
      // a reader's fault is not the meter's
    }
  }
}

/** Starts the meter (once; its timer keeps no process alive). */
export function watchProcessLoad(): void {
  if (timer) return;
  last = performance.eventLoopUtilization();
  lastAt = performance.now();
  timer = setInterval(sample, processLoadKnobs.sampleMs);
  timer.unref?.();
  delay = monitorEventLoopDelay({ resolution: DELAY_RESOLUTION_MS });
  delay.enable();
}

/** Called with every sample: the busy share of the stretch since the one before, and its length. */
export function onProcessLoad(listener: Listener): () => void {
  listeners.add(listener);
  watchProcessLoad();
  return () => void listeners.delete(listener);
}

/** The thread's busy share over the last half minute (0 to 1), or null before two samples are in. */
export function processBusy(): number | null {
  if (shares.length < 2) return null;
  return shares.reduce((sum, s) => sum + s, 0) / shares.length;
}

/**
 * How late the loop ran over the last half minute: the median of the samples' medians, the worst
 * 99th percentile and the worst turn; null before a sample is in.
 */
export function processLateness(): Lateness | null {
  if (late.length === 0) return null;
  const medians = late.map((l) => l.p50Ms).sort((a, b) => a - b);
  return { p50Ms: medians[Math.floor(medians.length / 2)], p99Ms: Math.max(...late.map((l) => l.p99Ms)), maxMs: Math.max(...late.map((l) => l.maxMs)) };
}

/** Whether a process this busy takes no further agent. */
export function processFull(busy: number | null): boolean {
  return processLoadKnobs.on && busy !== null && busy >= processLoadKnobs.fullAt;
}
