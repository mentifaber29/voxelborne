// Settings, Maintenance (stage 7): the run statistics' store as `npm run stats -- where` and `list` say
// it (read here, in the supervisor's own process: the store's file and how many runs it holds), and its
// backfill of this checkout's runs/ as a program (programs.ts "stats-backfill": no path from a request; the
// tool's default folder, runs/, in the checkout it is started in).
import fs from "node:fs";
import path from "node:path";
import { readStore, statsFile } from "../stats/store";
import { errorLine } from "./config";
import type { Programs } from "./programs";
import type { MaintenanceView } from "./types";

/** The counts a backfill prints at its end (src/stats/cli.ts): "added a, updated u, unchanged s, without a run_start k, failed f; the store has t run(s)". */
export function backfillOutcome(lines: readonly string[]): MaintenanceView["outcome"] {
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = /^added (\d+), updated (\d+), unchanged (\d+), without a run_start (\d+), failed (\d+); the store has (\d+) run\(s\)$/.exec(lines[i]);
    if (m) return { added: Number(m[1]), updated: Number(m[2]), same: Number(m[3]), skipped: Number(m[4]), failed: Number(m[5]), total: Number(m[6]) };
  }
  return null;
}

export function maintenanceView(o: { programs: Programs; env: NodeJS.ProcessEnv; checkout: string; secrets: () => readonly string[]; now?: () => Date }): MaintenanceView {
  const file = statsFile(o.env);
  let runs = 0;
  let unread = 0;
  let exists = false;
  let problem: string | null = null;
  if (file) {
    try {
      exists = fs.statSync(file).isFile();
      if (exists) {
        const read = readStore(file);
        runs = read.records.length;
        unread = read.problems.length;
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") problem = `the store could not be read: ${errorLine(error instanceof Error ? error.message : String(error), o.secrets(), { lines: 1, max: 200 })}`;
    }
  }
  const backfill = o.programs.runView("stats-backfill");
  let outcome: MaintenanceView["outcome"] = null;
  if (backfill) {
    try {
      outcome = backfillOutcome(o.programs.output("stats-backfill", 50).lines);
    } catch {
      outcome = null;
    }
  }
  return { file, exists, runs, unread, runsDir: path.join(o.checkout, "runs"), backfill, outcome, problem, at: (o.now?.() ?? new Date()).toISOString() };
}
