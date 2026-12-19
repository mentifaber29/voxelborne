// The server's own tick timing (`tick query` over RCON), sampled during every run: fights depend
// on timing, and a server that cannot keep 20 ticks a second would change a result unnoticed.

export interface TickSample {
  /** Mean time per tick over the last `sample` ticks, in ms. */
  avgMs: number;
  /** The tick's budget at the server's tick rate (50 ms at 20 per second). */
  targetMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  /** How many ticks the figures cover (100 on 1.21.11, five seconds at full speed). */
  sample: number;
  /** The server's own word: "running normally", "running, but can't keep up with the current tick rate", "frozen", ... */
  status: string;
}

/**
 * Parses 1.21.11's answer, which RCON hands over without line breaks between its parts:
 * "The game is running normallyTarget tick rate: 20.0 per second.\nAverage time per tick: 8.1ms
 * (Target: 50.0ms)Percentiles: P50: 7.9ms P95: 9.4ms P99: 12.0ms. Sample: 100". Colour codes
 * (ESC [0m) are dropped.
 */
export function parseTickQuery(output: string): TickSample | null {
  const text = output.replace(/\u001b\[[0-9;]*m/g, "");
  const num = (pattern: RegExp): number | null => {
    const match = pattern.exec(text);
    return match ? Number(match[1]) : null;
  };
  const avgMs = num(/Average time per tick:\s*([\d.]+)\s*ms/i);
  const targetMs = num(/\(Target:\s*([\d.]+)\s*ms\)/i);
  const p50Ms = num(/P50:\s*([\d.]+)\s*ms/i);
  const p95Ms = num(/P95:\s*([\d.]+)\s*ms/i);
  const p99Ms = num(/P99:\s*([\d.]+)\s*ms/i);
  const sample = num(/Sample:\s*(\d+)/i);
  if (avgMs === null || p50Ms === null || p95Ms === null || p99Ms === null) return null;
  // "running normally", "running, but can't keep up with the current tick rate", "frozen", "sprinting".
  const status = /The game is (.+?)\.?\s*(?=Target tick rate|Average time|$)/m.exec(text)?.[1]?.trim() ?? "";
  return { avgMs, targetMs: targetMs ?? 50, p50Ms, p95Ms, p99Ms, sample: sample ?? 0, status };
}

/**
 * A sample in which the server could not keep its tick rate: the mean tick took longer than its
 * budget, so those ticks came slower than 20 a second. A single slow tick does not do that: the
 * 614 ms tick seen while a start spot's chunks loaded raised a 100-tick mean by about 6 ms.
 */
export function sampleBehind(sample: TickSample): boolean {
  return sample.avgMs > sample.targetMs;
}

/** Behind for this many samples in a row (at the 5 s sample pace: 10 s and more) marks a run. */
export const BEHIND_STREAK = 2;

export interface TickDigest {
  samples: number;
  /** Mean of the samples' mean tick times. */
  meanAvgMs: number | null;
  maxAvgMs: number | null;
  maxP99Ms: number | null;
  /** Samples whose mean tick took longer than the budget. */
  behindSamples: number;
  /** Most behind samples in a row. */
  longestBehindStreak: number;
  /** The server fell behind for more than a moment during the run. */
  fellBehind: boolean;
  /** Samples that could not be read (RCON busy or an unexpected answer). */
  unread: number;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function digestTicks(samples: TickSample[], unread = 0): TickDigest {
  let streak = 0;
  let longest = 0;
  let behind = 0;
  for (const s of samples) {
    if (sampleBehind(s)) {
      behind += 1;
      streak += 1;
      longest = Math.max(longest, streak);
    } else {
      streak = 0;
    }
  }
  const avgs = samples.map((s) => s.avgMs);
  return {
    samples: samples.length,
    meanAvgMs: avgs.length > 0 ? round1(avgs.reduce((a, b) => a + b, 0) / avgs.length) : null,
    maxAvgMs: avgs.length > 0 ? round1(Math.max(...avgs)) : null,
    maxP99Ms: samples.length > 0 ? round1(Math.max(...samples.map((s) => s.p99Ms))) : null,
    behindSamples: behind,
    longestBehindStreak: longest,
    fellBehind: longest >= BEHIND_STREAK,
    unread
  };
}

/** "tick 7.2 ms (max 11.0, P99 614)", with a mark when the server fell behind. */
export function formatTicks(digest: TickDigest | undefined): string {
  if (!digest || digest.samples === 0) return "tick n/a";
  const base = `tick ${digest.meanAvgMs?.toFixed(1)} ms (max ${digest.maxAvgMs?.toFixed(1)}, P99 ${digest.maxP99Ms?.toFixed(0)})`;
  return digest.fellBehind ? `${base} SERVER FELL BEHIND (${digest.behindSamples} of ${digest.samples} samples over budget)` : base;
}
