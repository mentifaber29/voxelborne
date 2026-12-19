import type { AgentUsage } from "./agents/agent";
import { BEHIND_STREAK, formatTicks, type TickDigest } from "./ticks";
import type { WorldTry } from "./spawnBiomes";

export type Outcome =
  /** The success condition held. */
  | "success"
  /** Time budget used up. */
  | "timeout"
  /** LLM call or token budget used up. */
  | "budget_exceeded"
  /** The agent said it was done, but the condition does not hold. */
  | "false_claim"
  /** The agent stopped and said it could not do it. */
  | "gave_up"
  /** The agent threw. */
  | "agent_error"
  /** The bot lost its connection mid-run. */
  | "disconnected"
  /**
   * The bot died in a scenario that ends at a death (stopOnDeath: the owner's whole runs, 2026-11-22); 19h4: not by a death
   * the owner allows (in the End with none of the means against the crystals, eval/allowedDeath.ts).
   */
  | "died"
  /** The run never started (server, setup or connection problem); not the agent's fault. */
  | "harness_error"
  /** 11u: a stage of the scenario did not hold when its time came (Scenario.stages); the error names it. */
  | "stage_cut";

export interface RunResult {
  scenario: string;
  agent: string;
  run: number;
  outcome: Outcome;
  seconds: number;
  deaths: number;
  /**
   * 19h4 (eval/allowedDeath.ts): of `deaths`, the ones the owner allows (in the End with none of the means against the
   * crystals), from which the run went on; absent with none.
   */
  allowedDeaths?: number;
  usage: AgentUsage;
  /** Last evaluation of the success condition, e.g. "inventory *_log 0/1". */
  detail: string;
  origin: { x: number; y: number; z: number } | null;
  tracePath: string;
  error?: string;
  /** The pool server the run used (MC_SERVER or --parallel), null for ports outside the pool. */
  server?: number | null;
  /** host:port of that server. */
  serverAddress?: string;
  /** From joining the server to the agent's start (the start spot, an End reset). */
  setupSeconds?: number;
  /** The server's tick times during the run, sampled with the state every 5 s. */
  ticks?: TickDigest;
  /** A scenario's restart: when it came, and what the agent had used up to then. */
  restart?: { atSeconds: number; usageBefore: AgentUsage; deathsBefore: number; supported: boolean };
  /** A scenario's later tasks: when each was given, and the model calls made before it. */
  tasksAdded?: Array<{ atSeconds: number; goal: string; urgent: boolean; llmCallsBefore: number; taken: boolean }>;
  /** 11u: the run this one went on with (--resume): its trace, its seconds (where this run's clock began), its statistics id. */
  resumedFrom?: { trace: string; seconds: number; id: string | null };
  /** 11u: the stage that ended the run (outcome stage_cut): its time, what it said is missing, the check's detail. */
  stage?: { atSeconds: number; why: string; detail: string };
  /**
   * biome2 (spawnBiomes.ts): this try's world was thrown away for its spawn's biomes before the agent started; the eval
   * makes a new one for the run. Such a result is no run: it is in no summary and no statistics.
   */
  worldRejected?: WorldTry;
  /** biome2: the worlds thrown away before the one played (their seeds and shares), when there were any. */
  worldsRejected?: WorldTry[];
}

export interface Summary {
  scenario: string;
  agent: string;
  /** Runs that actually started; harness errors are excluded from the rate. */
  runs: number;
  successes: number;
  successRate: number | null;
  /** Median over successful runs only. */
  medianSecondsToSuccess: number | null;
  totalSeconds: number;
  deaths: number;
  llmCalls: number;
  inputTokens: number;
  /** Part of inputTokens served from the prompt cache (0 for agents that do not report it). */
  cachedInputTokens: number;
  outputTokens: number;
  outcomes: Partial<Record<Outcome, number>>;
  /** Servers the runs used, in order of first use. */
  servers: Array<number | null>;
  /** Servers asked for with --parallel (1 without it). */
  parallel: number;
  /** From the first run's start to the last one's end; the runs' own seconds add up to totalSeconds. */
  wallSeconds: number | null;
  /** Runs whose server fell behind its tick rate for more than a moment. */
  fellBehindRuns: number[];
  /** Mean and worst of the runs' tick digests. */
  ticks: { meanAvgMs: number | null; maxAvgMs: number | null; maxP99Ms: number | null };
}

export interface SummaryOptions {
  parallel?: number;
  wallSeconds?: number;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function summarize(results: RunResult[], options: SummaryOptions = {}): Summary {
  const outcomes: Partial<Record<Outcome, number>> = {};
  for (const r of results) {
    outcomes[r.outcome] = (outcomes[r.outcome] ?? 0) + 1;
  }
  const counted = results.filter((r) => r.outcome !== "harness_error");
  const successes = counted.filter((r) => r.outcome === "success");
  const sum = (pick: (r: RunResult) => number): number => results.reduce((total, r) => total + pick(r), 0);

  return {
    scenario: results[0]?.scenario ?? "",
    agent: results[0]?.agent ?? "",
    runs: counted.length,
    successes: successes.length,
    successRate: counted.length > 0 ? successes.length / counted.length : null,
    medianSecondsToSuccess: median(successes.map((r) => r.seconds)),
    totalSeconds: sum((r) => r.seconds),
    deaths: sum((r) => r.deaths),
    llmCalls: sum((r) => r.usage.llmCalls),
    inputTokens: sum((r) => r.usage.inputTokens),
    cachedInputTokens: sum((r) => r.usage.cachedInputTokens ?? 0),
    outputTokens: sum((r) => r.usage.outputTokens),
    outcomes,
    servers: [...new Set(results.filter((r) => r.server !== undefined).map((r) => r.server ?? null))],
    parallel: options.parallel ?? 1,
    wallSeconds: options.wallSeconds ?? null,
    fellBehindRuns: results.filter((r) => r.ticks?.fellBehind).map((r) => r.run),
    ticks: tickTotals(results)
  };
}

function tickTotals(results: RunResult[]): Summary["ticks"] {
  const digests = results.map((r) => r.ticks).filter((d): d is TickDigest => d !== undefined && d.samples > 0);
  if (digests.length === 0) return { meanAvgMs: null, maxAvgMs: null, maxP99Ms: null };
  const samples = digests.reduce((n, d) => n + d.samples, 0);
  const weighted = digests.reduce((total, d) => total + (d.meanAvgMs ?? 0) * d.samples, 0);
  return {
    meanAvgMs: Math.round((weighted / samples) * 10) / 10,
    maxAvgMs: Math.max(...digests.map((d) => d.maxAvgMs ?? 0)),
    maxP99Ms: Math.max(...digests.map((d) => d.maxP99Ms ?? 0))
  };
}

export function formatSummary(summary: Summary, results: RunResult[]): string {
  const lines: string[] = [];
  lines.push(`Scenario ${summary.scenario} | agent ${summary.agent}`);
  for (const r of results) {
    const where = r.origin ? `@(${r.origin.x},${r.origin.y},${r.origin.z})` : "";
    const tail = r.error ? ` | ${r.error}` : "";
    const server = r.server !== undefined ? `  server ${r.server ?? r.serverAddress ?? "?"}` : "";
    const ticks = r.ticks ? `  ${formatTicks(r.ticks)}` : "";
    lines.push(
      `  run ${String(r.run).padStart(2)}  ${r.outcome.padEnd(15)} ${r.seconds.toFixed(1).padStart(7)}s  ` +
        `deaths ${r.deaths}${r.allowedDeaths ? ` (${r.allowedDeaths} allowed)` : ""}  llm ${r.usage.llmCalls}  ${r.detail} ${where}${server}${ticks}${tail}`
    );
  }
  if (summary.wallSeconds !== null && summary.parallel > 1) {
    const used = summary.servers.length;
    lines.push(`Wall time ${summary.wallSeconds.toFixed(0)}s for ${results.length} run(s) on ${used} server(s); the runs add up to ${summary.totalSeconds.toFixed(0)}s`);
  }
  if (summary.fellBehindRuns.length > 0) {
    lines.push(
      `SERVER FELL BEHIND in run(s) ${summary.fellBehindRuns.join(", ")}: the server's mean tick was over its 50 ms budget in ` +
        `${BEHIND_STREAK} or more samples in a row (5 s each), so it ran slower than 20 ticks a second and timing-dependent results (fights) are not comparable.`
    );
  }
  const rate = summary.successRate === null ? "n/a" : `${Math.round(summary.successRate * 100)}%`;
  const medianText = summary.medianSecondsToSuccess === null ? "n/a" : `${summary.medianSecondsToSuccess.toFixed(1)}s`;
  lines.push(
    `Success ${summary.successes}/${summary.runs} (${rate}) | median time to success ${medianText} | ` +
      `deaths ${summary.deaths} | LLM calls ${summary.llmCalls} | ` +
      `tokens in ${summary.inputTokens} (cached ${summary.cachedInputTokens}) out ${summary.outputTokens}`
  );
  const skipped = summary.outcomes.harness_error ?? 0;
  if (skipped > 0) {
    lines.push(`${skipped} run(s) did not start (harness_error) and are not counted in the rate.`);
  }
  return lines.join("\n");
}
