// stats1: the eval runner's one call at a run's end (runner.ts finishRun, after run_end): the run's record
// read from its finished trace into the store. A run never fails for it: whatever goes wrong is said on
// stderr and in the trace (run_stats_error), never thrown.
import { saveRecord, statsFile } from "./store";
import { extractTraceFile } from "./traceFile";
import { currentCodeVersion } from "./version";

export type TraceWrite = (type: string, data: Record<string, unknown>) => void;

/** fw3: set (to anything but 0, off or false) for a run that is a check and leaves no record (`npm run eval -- --check`). */
export const CHECK_RUN_ENV = "EVAL_CHECK";

/**
 * fw3 (the owner, 2026-12-04: "check runs shouldn't go into the statistics either"): why a run leaves no
 * record in the statistics, or null. The statistics are of the agent's runs; a run made to see whether the
 * harness or a change works is none: one started with --check, and every run of an agent that is a self-test
 * of the harness (smoke, idle).
 */
export function checkRun(env: Record<string, string | undefined>, agent: { name: string; selfTest?: boolean }): string | null {
  const flag = (env[CHECK_RUN_ENV] ?? "").trim().toLowerCase();
  if (flag !== "" && !["0", "off", "false", "no"].includes(flag)) return "a check run (--check): not a run of the statistics";
  if (agent.selfTest) return `the agent ${agent.name} is a self-test of the harness: not a run of the statistics`;
  return null;
}

export async function recordRunStats(tracePath: string, write: TraceWrite, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  let file: string | null = null;
  try {
    file = statsFile(env);
    if (!file) return;
    const record = await extractTraceFile(tracePath, currentCodeVersion({ env }));
    if (!record) {
      write("run_stats", { file, skipped: "the trace has no run_start" });
      return;
    }
    const saved = saveRecord(file, record);
    write("run_stats", { file, id: record.id, change: saved.change, outcome: record.outcome, milestones: record.milestones, deaths: record.deaths.length, ...(record.allowedDeaths ? { allowedDeaths: record.allowedDeaths.length } : {}), version: saved.record.version.commit });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`the run's statistics were not recorded (${file ?? "no store"}): ${message}`);
    try {
      write("run_stats_error", { file, error: message });
    } catch {
      // The trace itself cannot be written: stderr has said it.
    }
  }
}
