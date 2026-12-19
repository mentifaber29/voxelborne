// stats1: the run statistics' command line (npm run stats).
//   npm run stats -- backfill [<folder or trace>...]   every trace under them into the store (default: runs/)
//   npm run stats -- list [--scenario <id>]            the stored runs, one line each
//   npm run stats -- where                             the store's file
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { furthestMilestone, MILESTONES, MILESTONE_LABELS, type CodeVersion, type RunRecord } from "./types";
import { rereadDeaths } from "./record";
import { readStore, removeRecords, saveRecord, statsFile, RUN_STATS_ENV, type SaveChange } from "./store";
import { extractTraceFile, findTraceFiles } from "./traceFile";
import { commitInPath, describeCommit } from "./version";

const USAGE = `Usage: npm run stats -- backfill [<folder or trace file>...]   (default: runs/)
       npm run stats -- list [--scenario <id>]
       npm run stats -- where
       npm run stats -- remove <id or label> [...]

The store is ${RUN_STATS_ENV} (default ~/.cache/voxelborne/run-stats.jsonl). A backfill reads every
run-NN.jsonl under the folders and writes the runs the store has not got, or has otherwise (a run that went on
since); one it has as it is stays untouched, so it can run again at any time. Then every stored run whose deaths'
messages read otherwise now (its trace not among them, often gone) is written with them read anew. A check run
leaves no record (npm run eval -- --check, the agents smoke and idle); remove takes out one that got in, by the id
or the label that list shows.`;

/** The checkout's git root, to date the commits of "snap-<commit>" folders; null outside one. */
function gitRoot(): string | null {
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true }).trim() || null;
  } catch {
    return null;
  }
}

function describeRun(r: RunRecord): string {
  const furthest = furthestMilestone(r);
  const reached = furthest >= 0 ? `${MILESTONE_LABELS[MILESTONES[furthest]]} at ${r.milestones[MILESTONES[furthest]]} min` : "no milestone";
  const deaths = r.deaths.length > 0 ? `, died ${r.deaths.map((d) => `${d.minute} min (${d.cause ?? d.label})`).join("; ")}` : "";
  // 19h4: the deaths the owner allows, apart (the run went on from them).
  const allowed = r.allowedDeaths ? `, allowed death ${r.allowedDeaths.map((d) => `${d.minute} min (${d.cause ?? d.label})`).join("; ")}` : "";
  // 11u: a resumed run's record is kept apart from the tab's figures; the list says what it went on with.
  const resumed = r.resumedFrom ? `, resumes ${r.resumedFrom.id ?? r.resumedFrom.trace ?? "?"} from ${Math.round(r.resumedFrom.seconds / 60)} min (not in the figures)` : "";
  return `${(r.label ?? r.id).padEnd(16)} ${r.scenario.padEnd(24)} ${r.mode.padEnd(7)} ${String(r.version.commit ?? "?").padEnd(8)} ${r.outcome.padEnd(9)} ${String(r.minutes).padStart(6)} min  ${reached}${deaths}${allowed}${resumed}`;
}

async function backfill(roots: string[], file: string): Promise<number> {
  const traces = findTraceFiles(roots.length > 0 ? roots : ["runs"]);
  const repo = gitRoot();
  const described = new Map<string, Pick<CodeVersion, "committedAt" | "subject">>();
  const stored = new Map(readStore(file).records.map((r) => [r.id, r]));
  const counts: Record<SaveChange | "skipped" | "failed" | "reread", number> = { added: 0, updated: 0, same: 0, skipped: 0, failed: 0, reread: 0 };
  console.log(`${traces.length} trace(s) under ${roots.length > 0 ? roots.join(", ") : "runs/"}; the store is ${file}`);
  for (const trace of traces) {
    try {
      const commit = commitInPath(trace);
      let version: CodeVersion = { commit: null, source: null };
      if (commit) {
        if (!described.has(commit)) described.set(commit, repo ? describeCommit(commit, repo) : {});
        version = { commit: commit.slice(0, 7), source: "path", ...described.get(commit) };
      }
      const record = await extractTraceFile(trace, version);
      if (!record) {
        counts.skipped += 1;
        continue;
      }
      const saved = saveRecord(file, record, stored.get(record.id) ?? null);
      stored.set(record.id, saved.record);
      counts[saved.change] += 1;
      if (saved.change !== "same") console.log(`  ${saved.change.padEnd(7)} ${describeRun(saved.record)}`);
    } catch (error) {
      counts.failed += 1;
      console.error(`  failed  ${trace}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  // stats2 (docs/phases/stats2.md): the runs whose traces were not read (most are gone: the coordinator's snapshot
  // folders go) get their deaths' messages read as the extraction reads them now (record.ts rereadDeaths).
  for (const record of [...stored.values()]) {
    const reread = rereadDeaths(record);
    if (!reread) continue;
    const saved = saveRecord(file, reread, record);
    stored.set(reread.id, saved.record);
    if (saved.change === "same") continue;
    counts.reread += 1;
    const before = [...record.deaths, ...(record.allowedDeaths ?? [])];
    const read = [...reread.deaths, ...(reread.allowedDeaths ?? [])].flatMap((d, i) => (d.label !== before[i].label || d.killer !== before[i].killer ? [`"${d.cause}" ${before[i].label} -> ${d.label}`] : []));
    console.log(`  reread  ${describeRun(saved.record)}; ${read.join("; ")}`);
  }
  console.log(`added ${counts.added}, updated ${counts.updated}, unchanged ${counts.same}, without a run_start ${counts.skipped}, failed ${counts.failed}, deaths read anew ${counts.reread}; the store has ${stored.size} run(s)`);
  return counts.failed > 0 ? 1 : 0;
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { scenario: { type: "string" }, help: { type: "boolean", short: "h", default: false } } });
  const [command, ...rest] = positionals;
  if (values.help || !command) {
    console.log(USAGE);
    return command ? 0 : 2;
  }
  const file = statsFile();
  if (!file) {
    console.error(`${RUN_STATS_ENV} is off: no store to read or fill.`);
    return 2;
  }
  if (command === "where") {
    console.log(file);
    return 0;
  }
  if (command === "backfill") return backfill(rest, file);
  if (command === "list") {
    const { records, problems } = readStore(file);
    const shown = records.filter((r) => !values.scenario || r.scenario === values.scenario).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    for (const r of shown) console.log(describeRun(r));
    console.log(`${shown.length} run(s) in ${file}${problems.length > 0 ? `; ${problems.length} line(s) not read: ${problems.slice(0, 3).join("; ")}` : ""}`);
    return 0;
  }
  if (command === "remove") {
    if (rest.length === 0) {
      console.error(`remove: name the runs by id or label (npm run stats -- list).`);
      return 2;
    }
    const gone = removeRecords(file, rest);
    for (const r of gone) console.log(`removed  ${describeRun(r)}`);
    console.log(`${gone.length} run(s) removed from ${file}`);
    return gone.length > 0 ? 0 : 1;
  }
  console.error(`Unknown command "${command}".\n${USAGE}`);
  return 2;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error);
    process.exit(1);
  }
);
