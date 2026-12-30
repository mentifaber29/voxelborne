// bench1: the published benchmarks: what a trace says of its model, seed and tokens, the way from the statistics to a
// public series (every run once, one set of conditions, nothing private), and the figures reckoned from one.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { byNewest, comparisonGroups, fastestFinishes, isWholeRun, runCost, runsCsv, seriesProblems, seriesView, totalsByModel, totalsOf, wilson, type BenchmarkRun, type BenchmarkSeries } from "./benchmark";
import { buildSeries, collectRuns, publicId, seriesText, SeriesRefused, type Collected } from "./benchmarkExport";
import { readSeries, readSeriesFile, SERIES_DIR } from "./benchmarkFiles";
import { RunCollector, addLine } from "./record";
import { saveRecord } from "./store";
import type { RunRecord } from "./types";

const ROOT = path.resolve(__dirname, "..", "..");
const T0 = Date.parse("2026-12-10T21:30:00Z");
const tempDir = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "mc-bench-"));

const use = (inputTokens: number, cachedInputTokens = 0, cacheWriteTokens = 0, outputTokens = 0): Record<string, number> => ({ inputTokens, cachedInputTokens, cacheWriteTokens, outputTokens });

interface Made {
  n?: number;
  model?: string;
  scenario?: string;
  end?: Record<string, unknown> | null;
  lines?: Array<Record<string, unknown>>;
  start?: Record<string, unknown>;
}

/** The lines of a made run: two calls of the working model, one of them over 100,000 tokens, and one of a small model. */
function traceLines({ n = 0, model = "model-a", scenario = "z1-complete-minecraft", end = { outcome: "success" }, lines = [], start = {} }: Made = {}): string[] {
  return [
    { t: 0, type: "fresh_world", seed: `-77${n}` },
    { t: 0, type: "spawn_biomes" },
    { t: 1000, type: "run_start", scenario, goal: "Complete Minecraft", agent: "brain", run: 1, clock: { t0EpochMs: T0 + n * 60_000 }, budget: { maxSeconds: 18000, maxLlmCalls: 3000 }, perception: { profile: "vanilla" }, difficulty: "easy", success: { type: "advancement", id: "minecraft:end/kill_dragon" }, ...start },
    { t: 1000, type: "brain_config", provider: "maker", model, reasoningEffort: "high", personality: "on" },
    { t: 1100, type: "brain_start", llm: `maker:${model}` },
    { t: 2000, type: "brain_llm", usage: use(50_000, 40_000, 8_000, 1_000) },
    { t: 3000, type: "brain_llm", usage: use(150_000, 140_000, 9_000, 2_000) },
    ...lines,
    ...(end ? [{ t: 1000 + 90 * 60_000, type: "run_end", ...end }] : [])
  ].map((line) => JSON.stringify(line));
}

function record(made: Made = {}): RunRecord {
  const c = new RunCollector();
  for (const line of traceLines(made)) addLine(c, line);
  const r = c.finish({ tracePath: `runs/secret-label-s1/2026-12-10_21-30-0${made.n ?? 0}_z1-complete-minecraft_brain/run-01.jsonl`, bytes: 1, mtimeMs: T0, version: { commit: "abc1234", source: "git" }, now: T0 + 86_400_000 });
  assert.ok(r);
  return r;
}

const collected = (records: RunRecord[], more: Partial<Collected> = {}): Collected => ({ records, stopped: [], batches: new Map(), problems: [], ...more });
const OPTIONS = { id: "set-a", minecraft: "1.21.11" };
const PRICES = { "model-a": { input: 1, cachedInput: 0.1, cacheWrite: 1.25, output: 5, long: { input: 5, cachedInput: 0.5, cacheWrite: 6.25, output: 25 } } };
const build = (records: RunRecord[], before: BenchmarkSeries | null = null, options = {}): BenchmarkSeries => buildSeries(collected(records), {}, { ...OPTIONS, ...options }, before).series;

test("a trace's record names the model, the seed, the task, and the tokens with the long calls apart", () => {
  const r = record();
  assert.deepEqual(r.brain, { model: "model-a", provider: "maker", effort: "high", personality: true });
  assert.equal(r.seed, "-770");
  assert.equal(r.goal, "Complete Minecraft");
  assert.equal(r.difficulty, "easy");
  assert.equal(r.budgetCalls, 3000);
  assert.equal(r.spawnCheck, true);
  assert.deepEqual(r.models, [{ model: "model-a", calls: 2, ...use(200_000, 180_000, 17_000, 3_000), long: { calls: 1, ...use(150_000, 140_000, 9_000, 2_000) } }]);
});

test("the cost of a run: each kind of token at its price, a long prompt at the long price, unknown when a price is", () => {
  const { models } = build([record()]).runs[0];
  // Short: 2,000 plain, 40,000 cached, 8,000 written, 1,000 out. Long: 1,000, 140,000, 9,000, 2,000.
  const short = (2_000 * 1 + 40_000 * 0.1 + 8_000 * 1.25 + 1_000 * 5) / 1e6;
  const long = (1_000 * 5 + 140_000 * 0.5 + 9_000 * 6.25 + 2_000 * 25) / 1e6;
  assert.ok(Math.abs((runCost({ models }, PRICES) as number) - (short + long)) < 1e-9);
  assert.equal(runCost({ models }, {}), null);
  assert.equal(runCost({ models: null }, PRICES), null);
});

test("nothing of a run gets out that the format does not name: no path, label, commit or time of day", () => {
  const r = record();
  const text = seriesText(build([r]));
  for (const secret of ["secret-label", "run-01", "abc1234", "21:30", "21-30", String(T0), r.id]) assert.ok(!text.includes(secret), secret);
  const run = build([r]).runs[0];
  assert.equal(run.day, "2026-12-10");
  assert.equal(run.id, publicId(r.id));
  assert.match(run.id, /^[0-9a-f]{8}$/);
  const extra = { ...build([r]), host: "a-pc" };
  assert.deepEqual(seriesProblems(extra), ["series.host: no field of the format"]);
});

test("runs of different conditions make no series, and one that is there takes no others", () => {
  assert.throws(() => build([record(), record({ n: 1, model: "model-b" })]), (e: Error) => e instanceof SeriesRefused && /model: model-a \(1\), model-b \(1\)/.test(e.message));
  const there = build([record()]);
  assert.throws(() => build([record({ n: 1, model: "model-b" })], there), (e: Error) => e instanceof SeriesRefused && /model: model-a there, model-b here/.test(e.message));
  // A choice makes one of them.
  const chosen = buildSeries(collected([record(), record({ n: 1, model: "model-b" })]), { model: "model-b" }, OPTIONS, null);
  assert.equal(chosen.series.runs.length, 1);
  assert.equal(chosen.series.conditions.model, "model-b");
});

test("a run started again in a world its first attempt had judged is under the same conditions; one in a world nobody judged is not", () => {
  const cut = record({ n: 1, end: null });
  // The second attempt: the same seed, no judgement of its own.
  const { spawnCheck: _judged, ...second } = { ...record({ n: 2 }), seed: cut.seed };
  const { series, notes } = buildSeries(collected([record(), cut, second as RunRecord]), {}, OPTIONS, null);
  assert.equal(series.conditions.spawnCheck, true);
  assert.deepEqual(series.runs.map((r) => r.outcome).sort(), ["interrupted", "success", "success"]);
  assert.match(notes.join("\n"), /1 run\(s\) played a world that another run's trace says was judged/);
  // Added later, the series that is there says that its worlds were judged.
  const there = build([record(), cut]);
  assert.equal(buildSeries(collected([second as RunRecord]), {}, OPTIONS, there).series.runs.length, 3);
  const { spawnCheck: _none, ...elsewhere } = record({ n: 3 });
  assert.throws(() => build([record(), elsewhere as RunRecord]), (e: Error) => e instanceof SeriesRefused && /spawnCheck: true \(1\), false \(1\)/.test(e.message));
  // Where no world was judged, nothing changes.
  assert.equal(build([elsewhere as RunRecord]).conditions.spawnCheck, false);
});

test("a run whose provider's account had no money left does not count; one refused for another reason failed", () => {
  const failed = (n: number, error: string): RunRecord => record({ n, end: { outcome: "agent_error", error } });
  const { series } = buildSeries(
    collected([
      record(),
      failed(1, "OpenAI request failed: 429 429 You have no credits remaining. Add credits to continue using the API."),
      failed(2, "the model could not be reached for 241 s (7 tries): OpenAI request failed: 429 429 Your API key has reached its configured spend limit."),
      failed(3, "OpenAI request failed: 400 400 Invalid prompt: your prompt was flagged as potentially violating our usage policy."),
      failed(4, "OpenAI request failed: 429 429 Rate limit reached for model-a.")
    ]),
    {},
    OPTIONS,
    null
  );
  assert.deepEqual(series.runs.map((r) => r.outcome).sort(), ["agent_error", "agent_error", "no_credit", "no_credit", "success"]);
  const view = seriesView(series);
  assert.deepEqual([view.counted, view.successes], [3, 1]);
  // What the provider answered names the account: it stays out of the file.
  assert.ok(!seriesText(series).includes("429"));
});

test("a run cut off before it named its provider is of the same conditions as the others", () => {
  const cut = record({ n: 1, end: null });
  const series = build([record(), { ...cut, brain: { ...(cut.brain as NonNullable<RunRecord["brain"]>), provider: null } }]);
  assert.equal(series.conditions.provider, "maker");
  assert.equal(series.runs.length, 2);
});

test("a second export adds what is new and keeps what was written by hand", () => {
  const first = build([record()], null, { title: "Model A", code: "v1" });
  first.runs[0].evidence.push({ kind: "video", url: "https://example.org/v" });
  first.pricesAsOf = "2026-12-20";
  first.prices = PRICES;
  const { series, added, renewed } = buildSeries(collected([record(), record({ n: 1, end: { outcome: "died" } })]), {}, OPTIONS, first);
  assert.deepEqual([added, renewed, series.runs.length], [1, 1, 2]);
  assert.equal(series.title, "Model A");
  assert.equal(series.code, "v1");
  assert.equal(series.pricesAsOf, "2026-12-20");
  assert.deepEqual(series.prices, PRICES);
  assert.deepEqual(series.runs.find((r) => r.outcome === "success")?.evidence, [{ kind: "video", url: "https://example.org/v" }]);
});

test("runs that are no run from start to end are left out and said", () => {
  const running = { ...record({ n: 1 }), outcome: "running" } as RunRecord;
  const resumed = { ...record({ n: 2 }), resumedFrom: { trace: "x" } } as unknown as RunRecord;
  const { brain: _brain, ...old } = record({ n: 3 });
  const { series, notes } = buildSeries(collected([record(), running, resumed, old as RunRecord]), {}, OPTIONS, null);
  assert.equal(series.runs.length, 1);
  assert.match(notes.join("\n"), /still running: 1/);
  assert.match(notes.join("\n"), /--resume\), which is no run from its start: 1/);
  assert.match(notes.join("\n"), /does not say which model played.*: 1/);
  assert.throws(() => build([running]), SeriesRefused);
});

test("the sources: a store, a trace and a batch of the cloud, a run that is in several of them once", async () => {
  const dir = tempDir();
  try {
    const write = (rel: string, text: string): string => {
      const file = path.join(dir, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
      return file;
    };
    const status = (vm: string, more: Record<string, unknown>): string => JSON.stringify({ vm, batch: "b1", scenario: "z1-complete-minecraft", phase: "done", startedAt: "2026-12-10T21:30:00Z", seconds: 7200, seed: "12", ...more });
    const trace = traceLines({ n: 0 }).join("\n");
    // Two runs of one batch with their traces, one whose trace was deleted by the rule, one lost, one still going.
    write("cloud/b1/vm-1/run-01.jsonl", trace);
    write("cloud/b1/vm-1/status.json", status("vm-1", { outcome: "success" }));
    write("cloud/b1/vm-2/run-01.jsonl", traceLines({ n: 1, end: null }).join("\n"));
    write("cloud/b1/vm-2/status.json", status("vm-2", { outcome: "culled" }));
    write("cloud/b1/vm-3/status.json", status("vm-3", { outcome: "culled" }));
    write("cloud/b1/vm-4/status.json", status("vm-4", { outcome: "lost" }));
    write("cloud/b1/vm-5/status.json", status("vm-5", { phase: "running" }));
    write("cloud/b2/vm-1/status.json", status("vm-1", { batch: "b2", outcome: "culled" }));
    for (const file of fs.readdirSync(dir, { recursive: true }) as string[]) if (file.endsWith(".jsonl") && !file.includes("vm-2")) fs.utimesSync(path.join(dir, file), new Date(T0), new Date(T0));
    const store = path.join(dir, "other-pc", "run-stats.jsonl");
    fs.mkdirSync(path.dirname(store));
    saveRecord(store, record({ n: 0 }));
    saveRecord(store, record({ n: 2, end: { outcome: "died" } }));

    const got = await collectRuns([path.join(dir, "cloud"), store, path.join(dir, "nowhere")]);
    assert.equal(got.problems.length, 1);
    assert.match(got.problems[0], /nowhere: not there/);
    assert.equal(got.records.length, 3);
    assert.throws(() => buildSeries(got, {}, OPTIONS, null), /no rule is said[\s\S]*--stop-rule/);
    const { series, notes } = buildSeries(got, {}, { ...OPTIONS, stopRules: ["No rods after two hours"] }, null);
    const outcomes = series.runs.map((r) => r.outcome).sort();
    assert.deepEqual(outcomes, ["culled", "culled", "died", "interrupted", "success"]);
    assert.match(notes.join("\n"), /2 run\(s\) of the same batches have no trace any more/);
    assert.match(notes.join("\n"), /1 stopped run\(s\) are of batches with no run in this series/);
    const view = seriesView(series);
    assert.deepEqual([view.counted, view.stopped, view.successes, view.funnelRuns], [2, 2, 1, 2]);
    // One stopped run's tokens went with its trace: what a success cost is not known then.
    assert.equal(view.costPerSuccess, null);
    // Read again from the same places, nothing is new.
    assert.equal(buildSeries(await collectRuns([dir]), {}, OPTIONS, series).added, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/** Runs of the ends named, without going over the statistics. */
function made(id: string, model: string, outcomes: BenchmarkRun["outcome"][], more: Partial<BenchmarkSeries> = {}): BenchmarkSeries {
  const base = build([record()]);
  return {
    ...base,
    id,
    title: model,
    prices: { [model]: PRICES["model-a"] },
    conditions: { ...base.conditions, model },
    runs: outcomes.map((outcome, i) => ({ ...base.runs[0], id: publicId(`${id}-${i}`), outcome, minutes: 100 + i, models: (base.runs[0].models ?? []).map((m) => ({ ...m, model })) })),
    ...more
  };
}

test("a PC's runs named in culled.txt are stopped on purpose, but for one that came to an end of its own", async () => {
  const dir = tempDir();
  try {
    const file = path.join(dir, "batch", "run-stats.jsonl");
    fs.mkdirSync(path.dirname(file));
    const runs = [record({ n: 0 }), record({ n: 1, end: { outcome: "died" } }), record({ n: 2 }), record({ n: 3 })];
    const label = (r: RunRecord, name: string, outcome?: RunRecord["outcome"]): RunRecord => ({ ...r, label: name, ...(outcome ? { outcome } : {}) });
    for (const r of [label(runs[0], "a-1"), label(runs[1], "a-2"), label(runs[2], "a-3", "aborted"), label(runs[3], "a-4", "aborted")]) saveRecord(file, r);
    fs.writeFileSync(path.join(dir, "culled.txt"), "# stopped after two hours\r\na-2\r\na-3\r\n");
    const got = await collectRuns([dir]);
    assert.deepEqual(Object.fromEntries(got.records.map((r) => [r.label, r.outcome])), { "a-1": "success", "a-2": "died", "a-3": "culled", "a-4": "aborted" });
    const { series } = buildSeries(got, {}, { ...OPTIONS, stopRules: ["Far behind after two hours"] }, null);
    const view = seriesView(series);
    assert.deepEqual([view.counted, view.stopped, view.successes, view.rate?.share], [2, 1, 1, 0.5]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a run stopped on purpose is in no rate, and what it cost is in the cost of a success", () => {
  const view = seriesView(made("a", "model-a", ["success", "died", "culled", "culled", "interrupted"], { stopRules: ["Far behind after two hours"] }));
  assert.deepEqual([view.counted, view.stopped, view.rate?.share], [2, 2, 0.5]);
  const cost = runCost(view.runs[0], view.prices) as number;
  assert.ok(Math.abs((view.costPerSuccess as number) - 4 * cost) < 1e-9, "two played and two stopped runs paid for one success");
  const none = seriesView(made("b", "model-a", ["culled"], { stopRules: ["Far behind after two hours"] }));
  assert.deepEqual([none.counted, none.rate, none.costPerSuccess], [0, null, null]);
});

test("the rate counts every run that was played to its end, and a series of picked runs has none", () => {
  const view = seriesView(made("a", "model-a", ["success", "died", "timeout", "success", "interrupted", "harness_error"]));
  assert.equal(view.counted, 4);
  assert.equal(view.rate?.share, 0.5);
  assert.deepEqual(view.outcomes.filter((o) => !o.counted).map((o) => o.outcome).sort(), ["harness_error", "interrupted"]);
  assert.equal(view.medianMinutes, 101.5);
  const cost = runCost(view.runs[0], view.prices) as number;
  assert.ok(Math.abs((view.costPerSuccess as number) - 2 * cost) < 1e-9, "four runs paid for two successes");
  assert.equal(seriesView(made("b", "model-a", ["success"], { selection: "selected" })).rate, null);
});

test("Wilson's interval, against known values", () => {
  const at = (s: number, n: number): string => {
    const w = wilson(s, n);
    return w ? `${w.low.toFixed(4)} ${w.high.toFixed(4)}` : "none";
  };
  assert.equal(at(0, 10), "0.0000 0.2775");
  assert.equal(at(5, 10), "0.2366 0.7634");
  assert.equal(at(10, 10), "0.7225 1.0000");
  assert.equal(at(0, 0), "none");
});

test("models are compared only under the same conditions, never with picked runs, the best rate first", () => {
  const other = made("d", "model-d", ["success"]);
  other.conditions = { ...other.conditions, difficulty: "hard" };
  const views = [made("a", "model-a", ["died", "success"]), made("b", "model-b", ["success"]), made("c", "model-c", ["success"], { selection: "selected" }), other].map(seriesView);
  const groups = comparisonGroups(views);
  assert.deepEqual(groups.map((g) => g.series.map((s) => s.id)), [["b", "a"], ["d"]]);
});

test("bench5: the newest stands on top: series, a series' runs and comparisons; picked runs after the complete series", () => {
  const on = (id: string, days: string[], more: Partial<BenchmarkSeries> = {}): BenchmarkSeries => {
    const series = made(id, "model-a", days.map(() => "died" as const), more);
    return { ...series, runs: series.runs.map((r, i) => ({ ...r, day: days[i] })) };
  };
  const views = [
    on("many-old", ["2026-12-08", "2026-12-08", "2026-12-08"]),
    on("picked", ["2026-12-31"], { selection: "selected" }),
    on("few-new", ["2026-12-30"]),
    on("more-new", ["2026-12-30", "2026-12-30"]),
    on("over-midnight", ["2026-12-29", "2026-12-30", "2026-12-29"])
  ].map(seriesView);
  assert.deepEqual([...views].sort(byNewest).map((s) => s.id), ["more-new", "few-new", "over-midnight", "many-old", "picked"]);
  assert.deepEqual(views[4].runs.map((r) => r.day), ["2026-12-30", "2026-12-29", "2026-12-29"]);
  const hard = on("hard", ["2026-12-31"]);
  hard.conditions = { ...hard.conditions, difficulty: "hard" };
  assert.deepEqual(comparisonGroups([...views, seriesView(hard)]).map((g) => g.series[0].id)[0], "hard", "the comparison with the newest series first");
});

test("pub18: a series' first day is its oldest run's and its last day its newest's, whatever the order of its runs", () => {
  const series = made("a", "model-a", ["died", "died", "died"]);
  const days = ["2026-12-29", "2026-12-30", "2026-12-28"];
  const view = seriesView({ ...series, runs: series.runs.map((r, i) => ({ ...r, day: days[i] })) });
  assert.deepEqual([view.firstDay, view.lastDay], ["2026-12-28", "2026-12-30"]);
  assert.deepEqual(view.runs.map((r) => r.day), ["2026-12-30", "2026-12-29", "2026-12-28"], "the runs stay newest first");
});

test("bench6: the fastest finishes of all series: successes only, the newer of two equally fast ones first", () => {
  const at = (id: string, runs: Array<[BenchmarkRun["outcome"], number, string]>, more: Partial<BenchmarkSeries> = {}): BenchmarkSeries => {
    const series = made(id, "model-a", runs.map(([outcome]) => outcome), more);
    return { ...series, runs: series.runs.map((r, i) => ({ ...r, minutes: runs[i][1], day: runs[i][2] })) };
  };
  const views = [
    at("old", [["success", 170, "2026-12-08"], ["died", 20, "2026-12-08"], ["success", 300, "2026-12-08"]]),
    at("new", [["success", 170, "2026-12-30"]]),
    at("fast", [["success", 160, "2026-12-15"], ["culled", 120, "2026-12-15"]], { aim: "fast", stopRules: ["Far behind after two hours"] })
  ].map(seriesView);
  const said = (count: number): Array<[string, number]> => fastestFinishes(views, count).map((f) => [f.series.id, f.run.minutes]);
  assert.deepEqual(said(3), [["fast", 160], ["new", 170], ["old", 170]]);
  assert.equal(said(10).length, 4);
});

test("bench3: a series says what it was made for, and a search for a fast run stands beside no other", () => {
  assert.equal(build([record()]).aim, "finish", "when nobody says it");
  const fast = build([record()], null, { aim: "fast" });
  assert.equal(fast.aim, "fast");
  assert.equal(build([record({ n: 1 })], fast).aim, "fast", "more runs into it leave it");
  const { aim: _aim, ...without } = fast;
  assert.deepEqual(seriesProblems(without), ["series.aim: missing"]);
  const groups = comparisonGroups([made("a", "model-a", ["success"]), made("b", "model-b", ["died"], { aim: "fast" })].map(seriesView));
  assert.deepEqual(groups.map((g) => [g.aim, g.series.map((s) => s.id)]), [["finish", ["a"]], ["fast", ["b"]]]);
});

test("bench3: several series together are counted, by their ends and by their models", () => {
  const views = [made("a", "model-a", ["died", "success", "timeout", "gave_up"]), made("b", "model-b", ["culled", "interrupted", "died"], { stopRules: ["a rule"] }), made("c", "model-a", ["success"])].map(seriesView);
  const all = totalsOf(views);
  assert.deepEqual([all.series, all.runs, all.counted, all.successes, all.stopped, all.died, all.timeout, all.other], [3, 8, 6, 2, 1, 2, 1, 1]);
  assert.deepEqual(all.fastest, { id: views[2].runs[0].id, minutes: Math.min(...views.flatMap((v) => v.runs).filter((r) => r.outcome === "success").map((r) => r.minutes)), series: all.fastest?.series });
  assert.deepEqual(totalsByModel(views).map((t) => [t.model, t.series, t.counted, t.successes]), [["model-a", 2, 5, 2], ["model-b", 1, 1, 0]]);
  assert.deepEqual([totalsOf([]).runs, totalsOf([]).fastest], [0, null]);
  // A dragon killed by a run that never came home is a kill and no success.
  const kill = made("d", "model-a", ["died"]);
  kill.runs[0].milestones = { ...kill.runs[0].milestones, dragon: 200 };
  assert.deepEqual([totalsOf([seriesView(kill)]).kills, totalsOf([seriesView(kill)]).successes], [1, 0]);
});

test("the table of all runs has a line for each, quoted where a field needs it", () => {
  const csv = runsCsv([seriesView(made("a", "model, a", ["success", "died"]))]).trimEnd().split("\n");
  assert.equal(csv.length, 3);
  assert.ok(csv[1].includes('"model, a"'));
  assert.ok(csv[0].startsWith("series,aim,selection,scenario,model,effort,run,day,seed,outcome"));
});

test("whole runs are the ones to the dragon, not the first hundred minutes", () => {
  assert.deepEqual(["z1-dragon-from-nothing", "z1-complete-minecraft", "z1-first-100", "t1-wooden-pickaxe"].map(isWholeRun), [true, true, false, false]);
});

test("a file is written with a run a line, read back the same, and refused when it is not in the format", () => {
  const dir = tempDir();
  try {
    const series = made("set-a", "model-a", ["success", "died"]);
    const text = seriesText(series);
    assert.equal(text.split("\n").filter((line) => line.startsWith('    {"id"')).length, 2);
    fs.writeFileSync(path.join(dir, "set-a.json"), text);
    assert.deepEqual(readSeries(dir), [series]);
    fs.writeFileSync(path.join(dir, "set-b.json"), text);
    assert.throws(() => readSeriesFile(path.join(dir, "set-b.json")), /is not the file's name/);
    const twice = { ...series, runs: [series.runs[0], series.runs[0]] };
    assert.match(seriesProblems(twice).join(), /twice/);
    const many = { ...series, runs: [{ ...series.runs[0], models: [{ model: "model-a", calls: 1, ...use(10, 20) }] }] };
    assert.match(seriesProblems(many).join(), /more cached tokens than input/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const published = path.join(ROOT, SERIES_DIR);
test("the published series are in the format", { skip: fs.existsSync(path.join(ROOT, "guide")) ? false : "no guide/ in this copy of the code" }, () => {
  for (const series of readSeries(published)) assert.ok(seriesView(series).runs.length > 0, series.id);
});

// The workflow that publishes the site installs the guide's own packages and none of the root's.
test("what the site's build takes from src needs no package", () => {
  const seen = new Set<string>();
  const outside: string[] = [];
  const walk = (file: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const m of fs.readFileSync(file, "utf8").matchAll(/^(?:import|export) (?!type )[^;]*?from "([^"]+)";/gm)) {
      if (m[1].startsWith(".")) walk(path.resolve(path.dirname(file), `${m[1]}.ts`));
      else if (!m[1].startsWith("node:")) outside.push(`${path.relative(ROOT, file)}: ${m[1]}`);
    }
  };
  walk(path.join(__dirname, "benchmarkFiles.ts"));
  assert.ok(seen.size > 3, "the imports were followed");
  assert.deepEqual(outside, []);
});
