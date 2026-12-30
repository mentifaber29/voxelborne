// bench1 (docs/phases/bench1.md): from the run statistics to a published series (benchmark.ts). The runs lie on several
// machines: each has its own store and its own traces, and a batch of the cloud a folder. An export takes any number of
// them at once or one after the other, knows a run by its id wherever it was read, and writes the fields the public
// format has and no other: no path, no label, no server, no name, no time of day.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_PRICES } from "../control/settings";
import { BENCHMARK_OUTCOMES, seriesProblems, type Aim, type BenchmarkConditions, type BenchmarkOutcome, type BenchmarkPrice, type BenchmarkRun, type BenchmarkSeries } from "./benchmark";
import { readStore } from "./store";
import { extractTraceFile, findTraceFiles } from "./traceFile";
import type { RunRecord } from "./types";

/** A run of the cloud that has no record of its own: its operator's rule or a machine taken away ended it, and its trace went with it. */
interface StoppedRun {
  batch: string;
  vm: string;
  /** The folder its status lies in, where a trace of it would be too. */
  dir: string;
  outcome: "culled" | "interrupted";
  scenario: string;
  day: string;
  seed: string | null;
  minutes: number;
}

export interface Collected {
  records: RunRecord[];
  stopped: StoppedRun[];
  /** The cloud's batch of a record, by the record's id, where the folder it was read from says one. */
  batches: Map<string, string>;
  problems: string[];
}

/** Every file of a name below a folder. */
function findNamed(dir: string, name: string, found: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name !== "node_modules" && entry.name !== ".git") findNamed(path.join(dir, entry.name), name, found);
    else if (entry.isFile() && entry.name === name) found.push(path.join(dir, entry.name));
  }
  return found;
}

interface Status {
  vm?: unknown;
  batch?: unknown;
  scenario?: unknown;
  outcome?: unknown;
  startedAt?: unknown;
  at?: unknown;
  seconds?: unknown;
  seed?: unknown;
}

/** The record that says more: read by the newer extraction, else the later one; the known version of the code is kept. */
function better(a: RunRecord, b: RunRecord): RunRecord {
  const best = b.extractor > a.extractor || (b.extractor === a.extractor && b.extractedAt >= a.extractedAt) ? b : a;
  const other = best === a ? b : a;
  return best.version.commit === null && other.version.commit !== null ? { ...best, version: other.version } : best;
}

/**
 * Reads run records out of store files (`run-stats.jsonl`), traces (`run-NN.jsonl`) and folders with either in them. A
 * run stopped by its operator's rule has a trace that only breaks off; what says so is the cloud's `status.json`, and for
 * runs of a PC a file `culled.txt` in one of the folders with their labels, one a line (`#` begins a remark).
 */
export async function collectRuns(sources: readonly string[]): Promise<Collected> {
  const byId = new Map<string, RunRecord>();
  const problems: string[] = [];
  const batches = new Map<string, string>();
  const statuses: Array<{ dir: string; status: Status }> = [];
  const culled = new Set<string>();
  const add = (record: RunRecord, file: string): void => {
    const before = byId.get(record.id);
    byId.set(record.id, before ? better(before, record) : record);
    const home = statuses.find((s) => !path.relative(s.dir, file).startsWith(".."));
    if (home && typeof home.status.batch === "string") batches.set(record.id, home.status.batch);
  };
  const store = (file: string): void => {
    const read = readStore(file);
    for (const problem of read.problems) problems.push(`${file}: ${problem}`);
    for (const record of read.records) add(record, file);
  };
  const withTrace = new Map<string, string>();
  const trace = async (file: string): Promise<void> => {
    const record = await extractTraceFile(file, { commit: null, source: null });
    if (!record) return;
    add(record, file);
    withTrace.set(file, record.id);
  };
  for (const source of sources) {
    if (!fs.existsSync(source)) {
      problems.push(`${source}: not there`);
      continue;
    }
    if (fs.statSync(source).isDirectory()) {
      for (const file of findNamed(source, "status.json")) {
        try {
          statuses.push({ dir: path.dirname(file), status: JSON.parse(fs.readFileSync(file, "utf8")) as Status });
        } catch {
          problems.push(`${file}: not JSON`);
        }
      }
      for (const file of findNamed(source, "culled.txt")) {
        for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) if (line.trim() !== "" && !line.startsWith("#")) culled.add(line.trim());
      }
      for (const file of findNamed(source, "run-stats.jsonl")) store(file);
      for (const file of findTraceFiles([source])) await trace(file);
    } else if (/^run-\d+\.jsonl$/.test(path.basename(source))) await trace(source);
    else store(source);
  }
  for (const [id, record] of byId) {
    if (record.label !== null && culled.has(record.label) && (record.outcome === "aborted" || record.outcome === "running")) byId.set(id, { ...record, outcome: "culled" });
  }
  const stopped: StoppedRun[] = [];
  for (const { dir, status } of statuses) {
    const outcome = status.outcome === "culled" ? "culled" : status.outcome === "lost" ? "interrupted" : null;
    if (outcome === null || typeof status.vm !== "string" || typeof status.batch !== "string") continue;
    const own = [...withTrace].find(([file]) => !path.relative(dir, file).startsWith(".."));
    if (own) {
      // The trace of a stopped run has no end and reads as cut off, or as running just after its copy; its status says by what.
      const record = byId.get(own[1]) as RunRecord;
      if (record.outcome === "aborted" || record.outcome === "running") byId.set(record.id, { ...record, outcome });
      continue;
    }
    const began = typeof status.startedAt === "string" && status.startedAt !== "" ? status.startedAt : String(status.at ?? "");
    stopped.push({
      batch: status.batch,
      vm: status.vm,
      dir,
      outcome,
      scenario: String(status.scenario ?? ""),
      day: began.slice(0, 10),
      seed: typeof status.seed === "string" && status.seed !== "" ? status.seed : null,
      minutes: typeof status.seconds === "number" ? Math.round(status.seconds / 6) / 10 : 0
    });
  }
  return { records: [...byId.values()], stopped, batches, problems };
}

export interface RunChoice {
  scenario?: string;
  model?: string;
  effort?: string;
  /** The beginning of the label (`npm run stats -- list` shows it). */
  label?: string;
  /** Days in UTC, both included. */
  from?: string;
  to?: string;
}

export function chooseRuns(records: readonly RunRecord[], choice: RunChoice): RunRecord[] {
  return records.filter((r) => {
    const day = r.startedAt.slice(0, 10);
    return (
      (choice.scenario === undefined || r.scenario === choice.scenario) &&
      (choice.model === undefined || r.brain?.model === choice.model) &&
      (choice.effort === undefined || r.brain?.effort === choice.effort) &&
      (choice.label === undefined || (r.label ?? "").startsWith(choice.label)) &&
      (choice.from === undefined || day >= choice.from) &&
      (choice.to === undefined || day <= choice.to)
    );
  });
}

export interface SeriesOptions {
  id: string;
  title?: string;
  note?: string;
  selected?: boolean;
  /** What the runs were made for; "finish" when nobody says it. */
  aim?: Aim;
  code?: string;
  stopRules?: string[];
  /** For traces of before bench1, which do not say it. */
  difficulty?: string;
  minecraft: string;
}

export interface BuiltSeries {
  series: BenchmarkSeries;
  added: number;
  renewed: number;
  /** What the person who exports has to know or look at. */
  notes: string[];
}

/** The runs do not make one series; the message says why. */
export class SeriesRefused extends Error {}

/** The public id of a run: the statistics' id is its start to the millisecond, which nobody needs to know. */
export function publicId(id: string): string {
  return createHash("sha256").update(id).digest("hex").slice(0, 8);
}

/**
 * bench2: what a provider answers when the account has no money left or has reached the limit its owner set: OpenAI's two
 * texts as they stand in traces of whole runs, its text of a used-up quota, and Anthropic's. A rate limit (too many calls
 * in a minute) is none of them, nor is a prompt that was refused.
 */
const NO_CREDIT = /no credits remaining|reached its configured spend limit|exceeded your current quota|credit balance is too low/i;

function outcomeOf(r: Pick<RunRecord, "outcome" | "detail">): BenchmarkOutcome | null {
  if (r.outcome === "aborted") return "interrupted";
  if (r.outcome === "agent_error" && NO_CREDIT.test(r.detail ?? "")) return "no_credit";
  return r.outcome in BENCHMARK_OUTCOMES ? (r.outcome as BenchmarkOutcome) : null;
}

function publicRun(r: RunRecord, outcome: BenchmarkOutcome): BenchmarkRun {
  return {
    id: publicId(r.id),
    day: r.startedAt.slice(0, 10),
    seed: r.seed ?? null,
    outcome,
    minutes: r.minutes,
    milestones: r.milestones,
    ...(r.home !== undefined ? { home: r.home } : {}),
    deaths: r.deaths.map((d) => ({ minute: d.minute, kind: d.kind, label: d.label, dimension: d.dimension, phase: d.phase })),
    ...(r.allowedDeaths ? { allowedDeaths: r.allowedDeaths.length } : {}),
    models: r.models ?? null,
    evidence: []
  };
}

/** Counts of the different values, most first: "high (24), medium (3)". */
function tally(values: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([v, n]) => `${v} (${n})`).join(", ");
}

/**
 * bench2: the seeds of the worlds whose spawn was judged (biome2). A cloud run whose machine was taken away is started again
 * in the world its first attempt was given, and that world is not judged a second time: the second trace alone would say that
 * no hard spawn was refused.
 */
function judgedWorlds(records: readonly RunRecord[], before: BenchmarkSeries | null): Set<string> {
  const seeds = records.filter((r) => r.spawnCheck).map((r) => r.seed);
  if (before?.conditions.spawnCheck) seeds.push(...before.runs.map((r) => r.seed ?? undefined));
  return new Set(seeds.filter((seed) => seed !== undefined));
}

/** The conditions the runs share; refused when they do not share them, for a rate over a mixture says nothing. */
function conditionsOf(records: readonly RunRecord[], judged: ReadonlySet<string>, options: SeriesOptions, notes: string[]): BenchmarkConditions {
  const judgedBefore = (r: RunRecord): boolean => !r.spawnCheck && r.seed !== undefined && judged.has(r.seed);
  // A run cut off in its first seconds names its model and not yet the provider: not known is no difference.
  const providers = new Set(records.map((r) => r.brain?.provider ?? null).filter((p) => p !== null));
  const provider = providers.size === 1 ? [...providers][0] : null;
  const of = (r: RunRecord): BenchmarkConditions => ({
    scenario: r.scenario,
    goal: r.goal ?? "",
    agent: r.agent,
    model: r.brain?.model ?? "",
    provider: r.brain?.provider ?? provider,
    effort: r.brain?.effort ?? null,
    perception: r.perception ?? "unknown",
    personality: r.brain?.personality ?? false,
    difficulty: r.difficulty ?? options.difficulty ?? "easy",
    minecraft: options.minecraft,
    spawnCheck: r.spawnCheck === true || judgedBefore(r),
    limitMinutes: r.budgetMinutes,
    limitCalls: r.budgetCalls ?? null
  });
  const all = records.map(of);
  const mixed = (Object.keys(all[0]) as Array<keyof BenchmarkConditions>)
    .map((key) => ({ key, values: all.map((c) => String(c[key])) }))
    .filter(({ values }) => new Set(values).size > 1);
  if (mixed.length > 0) {
    throw new SeriesRefused(`These runs were not made under the same conditions, so they are no one series:\n${mixed.map((m) => `  ${m.key}: ${tally(m.values)}`).join("\n")}\nChoose among them with --scenario, --model, --effort, --label, --from and --to.`);
  }
  const again = records.filter(judgedBefore).length;
  if (again > 0) notes.push(`${again} run(s) played a world that another run's trace says was judged by its spawn (started again after a machine was taken away): taken as judged.`);
  const silent = records.filter((r) => r.difficulty === undefined).length;
  if (silent > 0) notes.push(`The difficulty is not in the traces of ${silent} run(s): written as "${all[0].difficulty}"${options.difficulty ? "" : ", an eval's default. If the runs had MC_DIFFICULTY set, name it with --difficulty"}.`);
  return all[0];
}

/** The runs as a series: a new one, or the one that is there with these runs added to it. */
export function buildSeries(collected: Collected, choice: RunChoice, options: SeriesOptions, before: BenchmarkSeries | null): BuiltSeries {
  const notes: string[] = [];
  const chosen = chooseRuns(collected.records, choice);
  const leftOut = (what: string, records: readonly RunRecord[]): void => {
    if (records.length > 0) notes.push(`Left out, ${what}: ${records.length} (${records.slice(0, 5).map((r) => r.label ?? r.id).join(", ")}${records.length > 5 ? ", ..." : ""}).`);
  };
  leftOut("still running", chosen.filter((r) => r.outcome === "running"));
  leftOut("a run taken up again (--resume), which is no run from its start", chosen.filter((r) => r.outcome !== "running" && r.resumedFrom));
  const whole = chosen.filter((r) => r.outcome !== "running" && !r.resumedFrom);
  leftOut("its record does not say which model played (read its trace in again, or give the trace itself)", whole.filter((r) => !r.brain));
  // A choice by the model cannot see the ones that name none.
  if (choice.model !== undefined || choice.effort !== undefined) {
    const { model: _model, effort: _effort, ...rest } = choice;
    leftOut("not chosen because its record does not say which model played (read its trace in again)", chooseRuns(collected.records, rest).filter((r) => !r.brain && r.outcome !== "running" && !r.resumedFrom));
  }
  const named = whole.filter((r) => r.brain);
  leftOut("an end the format does not know", named.filter((r) => outcomeOf(r) === null));
  const records = named.filter((r) => outcomeOf(r) !== null);
  if (records.length === 0) throw new SeriesRefused(`No run to export among ${collected.records.length} read.${notes.length > 0 ? `\n${notes.join("\n")}` : ""}`);

  const conditions = conditionsOf(records, judgedWorlds(collected.records, before), options, notes);
  if (before && JSON.stringify(before.conditions) !== JSON.stringify(conditions)) {
    const differ = (Object.keys(conditions) as Array<keyof BenchmarkConditions>).filter((k) => before.conditions[k] !== conditions[k]);
    throw new SeriesRefused(`The series ${options.id} has other conditions than these runs:\n${differ.map((k) => `  ${k}: ${String(before.conditions[k])} there, ${String(conditions[k])} here`).join("\n")}\nGive them a series of their own (--set).`);
  }
  if (before && options.selected !== undefined && options.selected !== (before.selection === "selected")) throw new SeriesRefused(`The series ${options.id} is one of ${before.selection} runs: change "selection" in its file by hand if that was wrong.`);

  const runs = new Map((before?.runs ?? []).map((r) => [r.id, r]));
  let added = 0;
  let renewed = 0;
  const put = (run: BenchmarkRun): void => {
    const old = runs.get(run.id);
    runs.set(run.id, old ? { ...run, evidence: old.evidence } : run);
    if (old) renewed += 1;
    else added += 1;
  };
  for (const r of records) put(publicRun(r, outcomeOf(r) as BenchmarkOutcome));

  const batches = new Set(records.map((r) => collected.batches.get(r.id)).filter((b) => b !== undefined));
  const mine = collected.stopped.filter((s) => batches.has(s.batch) && s.scenario === conditions.scenario);
  for (const s of mine) put({ id: publicId(`${s.batch}/${s.vm}`), day: s.day, seed: s.seed, outcome: s.outcome, minutes: s.minutes, milestones: null, deaths: [], models: null, evidence: [] });
  if (mine.length > 0) notes.push(`${mine.length} run(s) of the same batches have no trace any more (${tally(mine.map((s) => s.outcome))}): they are in the series with their end alone.`);
  if (collected.stopped.length > mine.length) notes.push(`${collected.stopped.length - mine.length} stopped run(s) are of batches with no run in this series: not taken.`);

  const prices: Record<string, BenchmarkPrice> = { ...(before?.prices ?? {}) };
  for (const model of new Set([...runs.values()].flatMap((r) => (r.models ?? []).filter((m) => m.costDollars === undefined).map((m) => m.model)))) {
    if (prices[model]) continue;
    if (!DEFAULT_PRICES[model]) {
      notes.push(`No price is known for ${model}: its runs show no cost until "prices" in the file has one.`);
      continue;
    }
    // llm5: the list's own prices, those of a long prompt with them (the list had none before, and a table here held them).
    prices[model] = structuredClone(DEFAULT_PRICES[model]);
    notes.push(`The price of ${model} is the project's own table's. Compare it with the provider's page and write the day into "pricesAsOf".`);
  }
  const commits = records.map((r) => r.version.commit ?? "unknown");
  if (new Set(commits).size > 1) notes.push(`These runs were played by different versions of the code: ${tally(commits)}. A series of one version says more.`);

  const model = `${conditions.model}${conditions.effort && conditions.effort !== "model default" ? ` (${conditions.effort})` : ""}`;
  const series: BenchmarkSeries = {
    schema: 1,
    id: options.id,
    title: options.title ?? before?.title ?? model,
    note: options.note ?? before?.note ?? null,
    aim: options.aim ?? before?.aim ?? "finish",
    selection: before?.selection ?? (options.selected ? "selected" : "all"),
    conditions,
    code: options.code ?? before?.code ?? null,
    stopRules: options.stopRules ?? before?.stopRules ?? [],
    prices,
    pricesAsOf: before?.pricesAsOf ?? null,
    runs: [...runs.values()].sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id))
  };
  const problems = seriesProblems(series);
  if (problems.length > 0) throw new SeriesRefused(`The series is not as the format has it:\n${problems.map((p) => `  ${p}`).join("\n")}${problems.some((p) => p.startsWith("series.stopRules")) ? "\nSay the rule with --stop-rule \"...\"." : ""}`);
  return { series, added, renewed, notes };
}

/** A series as its file has it: a run is one line, so that a change of the file shows which runs changed. */
export function seriesText(series: BenchmarkSeries): string {
  const { runs, ...head } = series;
  const lines = runs.map((r) => `    ${JSON.stringify(r)}`).join(",\n");
  return `${JSON.stringify(head, null, 2).replace(/\n\}$/, "")},\n  "runs": [\n${lines}\n  ]\n}\n`;
}
