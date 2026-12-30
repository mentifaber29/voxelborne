// stats1: the run statistics' command line (npm run stats).
//   npm run stats -- backfill [<folder or trace>...]   every trace under them into the store (default: runs/)
//   npm run stats -- list [--scenario <id>]            the stored runs, one line each
//   npm run stats -- where                             the store's file
//   npm run stats -- export --set <id> [<source>...]   runs as a published benchmark series (bench1)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { furthestMilestone, MILESTONES, MILESTONE_LABELS, type CodeVersion, type RunRecord } from "./types";
import { AIMS, seriesView, type Aim } from "./benchmark";
import { buildSeries, collectRuns, seriesText, SeriesRefused } from "./benchmarkExport";
import { readSeriesFile, SERIES_DIR } from "./benchmarkFiles";
import { rereadDeaths } from "./record";
import { readStore, removeRecords, saveRecord, statsFile, RUN_STATS_ENV, type SaveChange } from "./store";
import { extractTraceFile, findTraceFiles } from "./traceFile";
import { commitInPath, describeCommit } from "./version";

const USAGE = `Usage: npm run stats -- backfill [<folder or trace file>...]   (default: runs/)
       npm run stats -- list [--scenario <id>]
       npm run stats -- where
       npm run stats -- remove <id or label> [...]
       npm run stats -- export --set <id> [<source>...] [options]

The store is ${RUN_STATS_ENV} (default ~/.cache/voxelborne/run-stats.jsonl). A backfill reads every
run-NN.jsonl under the folders and writes the runs the store has not got, or has otherwise (a run that went on
since); one it has as it is stays untouched, so it can run again at any time. Then every stored run whose deaths'
messages read otherwise now (its trace not among them, often gone) is written with them read anew. A check run
leaves no record (npm run eval -- --check, the agents smoke and idle); remove takes out one that got in, by the id
or the label that list shows.

export writes runs into a series of the site's Benchmarks pages (${SERIES_DIR.split(path.sep).join("/")}/<id>.json): a new
one, or more runs into one that is there. Nothing is published by it. A source is another machine's store
(run-stats.jsonl), a trace, or a folder with such files in it (a batch of runs/cloud too); without one the store here
is read. A run is known by its id: read twice, it is in the series once.
  --scenario, --model, --effort <name>, --label <beginning>, --from, --to <YYYY-MM-DD>   which of the runs
  --title, --note <text>      the series' name and a remark
  --code <text>               the published version that played (a commit, a release)
  --stop-rule <text>          a rule that stopped runs early on purpose (again for each); such runs are neither
                              successes nor failures. A culled.txt in a source names a PC's: labels, one a line
  --difficulty <name>         for traces that do not say it (default: easy, an eval's own)
  --aim <finish|fast>         what the runs were made for: to finish the game (the default), or to find a fast run; the
                              pages show the two apart
  --selected                  picked runs, not every one that was started: the pages then show no rate of success
  --dry                       only say what would be written`;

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

const OPTIONS = {
  scenario: { type: "string" },
  help: { type: "boolean", short: "h", default: false },
  set: { type: "string" },
  title: { type: "string" },
  note: { type: "string" },
  model: { type: "string" },
  effort: { type: "string" },
  label: { type: "string" },
  from: { type: "string" },
  to: { type: "string" },
  code: { type: "string" },
  "stop-rule": { type: "string", multiple: true },
  difficulty: { type: "string" },
  selected: { type: "boolean" },
  aim: { type: "string" },
  dry: { type: "boolean", default: false }
} as const;

/** The Minecraft version of the project's servers (compose.yaml, src/eval/config.ts): the one every eval runs on. */
const MINECRAFT_VERSION = "1.21.11";

type Values = ReturnType<typeof parseArgs<{ allowPositionals: true; options: typeof OPTIONS }>>["values"];

/** bench1: runs into a series of the site's Benchmarks pages. */
async function exportSeries(sources: string[], values: Values, store: string | null): Promise<number> {
  const id = values.set;
  if (!id) {
    console.error("export: name the series with --set <id> (small letters, digits and hyphens).");
    return 2;
  }
  if (sources.length === 0 && store === null) {
    console.error(`export: ${RUN_STATS_ENV} is off, so name a source.`);
    return 2;
  }
  const aim = values.aim as Aim | undefined;
  if (aim !== undefined && !Object.keys(AIMS).includes(aim)) {
    console.error(`export: --aim is ${Object.keys(AIMS).join(" or ")}, not "${aim}".`);
    return 2;
  }
  const collected = await collectRuns(sources.length > 0 ? sources : [store as string]);
  for (const problem of collected.problems) console.error(`  ${problem}`);
  const file = path.join(gitRoot() ?? process.cwd(), SERIES_DIR, `${id}.json`);
  try {
    const { scenario, model, effort, label, from, to } = values;
    const { series, added, renewed, notes } = buildSeries(
      collected,
      { scenario, model, effort, label, from, to },
      { id, title: values.title, note: values.note, selected: values.selected, aim, code: values.code, stopRules: values["stop-rule"], difficulty: values.difficulty, minecraft: MINECRAFT_VERSION },
      fs.existsSync(file) ? readSeriesFile(file) : null
    );
    const view = seriesView(series);
    console.log(`${series.title}: ${series.runs.length} run(s), ${added} new, ${renewed} read again`);
    console.log(`  ${view.outcomes.map((o) => `${o.label}: ${o.runs}${o.counted ? "" : " (does not count)"}`).join(", ")}`);
    if (view.rate) console.log(`  success ${view.successes} of ${view.counted} (95 % interval ${Math.round(view.rate.low * 100)} to ${Math.round(view.rate.high * 100)} %)`);
    if (view.stopped > 0) console.log(`  ${view.stopped} more stopped early on purpose: neither a success nor a failure, and the pages say so beside the rate`);
    if (view.medianCost !== null) console.log(`  median cost of a run: $${view.medianCost.toFixed(2)}`);
    for (const note of notes) console.log(`  ! ${note}`);
    if (values.dry) {
      console.log(`Nothing written (--dry). It would go to ${file}`);
      return 0;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, seriesText(series));
    console.log(`Written: ${file}\nLook at it on the site: cd guide && npm run dev`);
    return 0;
  } catch (error) {
    if (!(error instanceof SeriesRefused)) throw error;
    console.error(`Nothing written. ${error.message}`);
    return 1;
  }
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: OPTIONS });
  const [command, ...rest] = positionals;
  if (values.help || !command) {
    console.log(USAGE);
    return command ? 0 : 2;
  }
  const file = statsFile();
  if (command === "export") return exportSeries(rest, values, file);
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
