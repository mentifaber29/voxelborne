// stats1: a trace file streamed through the collector (record.ts), line by line.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { RunCollector, addLine } from "./record";
import type { CodeVersion, RunRecord } from "./types";

/** The run record of one trace file; null when it has no run_start or is a check run's (fw3: record.ts finish). */
export async function extractTraceFile(tracePath: string, version: CodeVersion, now = Date.now()): Promise<RunRecord | null> {
  const stat = fs.statSync(tracePath);
  const collector = new RunCollector();
  const lines = readline.createInterface({ input: fs.createReadStream(tracePath, { encoding: "utf8" }), crlfDelay: Infinity });
  for await (const line of lines) addLine(collector, line);
  return collector.finish({ tracePath, bytes: stat.size, mtimeMs: stat.mtimeMs, version, now });
}

/** Every trace file (run-NN.jsonl) under the given folders, recursively; node_modules skipped. */
export function findTraceFiles(roots: readonly string[]): string[] {
  const found: string[] = [];
  const walk = (dir: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        walk(full);
      } else if (entry.isFile() && /^run-\d+\.jsonl$/.test(entry.name)) {
        found.push(full);
      }
    }
  };
  for (const root of roots) {
    try {
      if (fs.statSync(root).isFile()) found.push(root);
      else walk(root);
    } catch {
      // A folder that is gone: nothing from it.
    }
  }
  return found.sort();
}
