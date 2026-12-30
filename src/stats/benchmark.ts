/**
 * bench1 (docs/phases/bench1.md): the published benchmarks. A series is a set of eval runs made under the same
 * conditions, one JSON file of guide/benchmarks/data/, written from the run statistics by `npm run stats -- export`
 * (benchmarkExport.ts) and shown by the guide's site (guide/.vitepress/). This file has the format, the check that
 * holds a file to it, and every figure the pages show, so that nobody writes a figure by hand. No Node module here,
 * as in aggregate.ts, whose figures it uses.
 */
import { tierCost } from "../control/price";
import type { ModelPrice } from "../control/types";
import { countBy, funnel, median, type Count, type FunnelRow } from "./aggregate";
import { DEATH_KINDS, MILESTONES, MILESTONE_LABELS, type DeathKind, type Milestone, type ModelUsage, type TokenCount } from "./types";

/**
 * How a run ended, and whether it counts in the rate of success. Every run that was played to its end counts, whatever
 * ended it; the ones that say nothing about the agent do not (the server never came up, the machine was taken away) and
 * are shown apart. `no_credit` is a run whose provider refused its calls because the account's credit was used up or its
 * spend limit reached (the owner's word of 2026-12-29: not a failure of the agent's). `culled` is a run its operator's
 * rule stopped (tools/cloud/watch_batch.py --cull) in a batch made to find a fast run: neither a success nor a failure (the owner's word of 2026-12-29). A series looks the better the more
 * slow runs are stopped, so the pages say their number beside each rate and what the rate is with them (`stopped`).
 */
export const BENCHMARK_OUTCOMES = {
  success: { label: "Success", counted: true },
  died: { label: "Died", counted: true },
  timeout: { label: "Out of time", counted: true },
  stage_cut: { label: "Behind the schedule", counted: true },
  culled: { label: "Stopped early on purpose", counted: false },
  budget_exceeded: { label: "Out of model calls", counted: true },
  gave_up: { label: "Gave up", counted: true },
  false_claim: { label: "Claimed success, not so", counted: true },
  agent_error: { label: "Agent failed", counted: true },
  no_credit: { label: "Model account out of money", counted: false },
  disconnected: { label: "Lost its connection", counted: true },
  interrupted: { label: "Interrupted from outside", counted: false },
  harness_error: { label: "Never started", counted: false }
} as const;
export type BenchmarkOutcome = keyof typeof BENCHMARK_OUTCOMES;

/**
 * bench3 (the owner's word of 2026-12-29): what a series was made for. The batches that looked for a fast run to record had
 * a short limit, and most had a rule that stopped the slow ones; among the others they read as if whole runs always failed.
 * The pages show the two kinds apart, and no comparison mixes them.
 */
export const AIMS = {
  finish: "To finish the game",
  fast: "Search for a fast run"
} as const;
export type Aim = keyof typeof AIMS;

/** Where a reader can check a run. */
export const EVIDENCE_KINDS = { video: "Video", recording: "Recording", trace: "Trace", world: "World", report: "Report" } as const;
export type EvidenceKind = keyof typeof EVIDENCE_KINDS;

export interface BenchmarkEvidence {
  kind: EvidenceKind;
  url: string;
}

/** A model's prices in dollars per million tokens; `long`: those of a request whose prompt is over LONG_PROMPT_TOKENS. */
export interface BenchmarkPrice extends ModelPrice {
  long?: ModelPrice;
}

export interface BenchmarkDeath {
  minute: number;
  kind: DeathKind;
  /** What deaths are grouped by: the mob, else the kind (DeathRecord.label). */
  label: string;
  dimension: string | null;
  phase: Milestone | "done";
}

export interface BenchmarkRun {
  /** Eight hex digits made from the statistics' id: the same run has the same one, wherever it is exported. */
  id: string;
  /** The day it began, in UTC. */
  day: string;
  seed: string | null;
  outcome: BenchmarkOutcome;
  minutes: number;
  /** Minutes to each milestone; null for a run whose trace is gone, of which only its end is known. */
  milestones: Partial<Record<Milestone, number>> | null;
  /** Minutes until the bot was home through the exit portal. */
  home?: number;
  deaths: BenchmarkDeath[];
  /** Deaths the scenario allows, from which a run goes on. */
  allowedDeaths?: number;
  /** The tokens by model; null when they are not known. */
  models: ModelUsage[] | null;
  evidence: BenchmarkEvidence[];
}

/** What every run of a series has in common. */
export interface BenchmarkConditions {
  scenario: string;
  /** The task as the agent was given it. */
  goal: string;
  agent: string;
  model: string;
  provider: string | null;
  effort: string | null;
  /** "vanilla": it perceives what a player does; "open": it finds blocks and mobs behind walls too. */
  perception: string;
  personality: boolean;
  difficulty: string;
  minecraft: string;
  /** Whether worlds with a hard spawn (ice, snowy mountains, desert, jungle, badlands) were thrown away before the run. */
  spawnCheck: boolean;
  limitMinutes: number | null;
  limitCalls: number | null;
}

export interface BenchmarkSeries {
  schema: 1;
  /** The file's name without its ending. */
  id: string;
  title: string;
  note: string | null;
  aim: Aim;
  /** "all": every run that was started is in it, so it has a rate. "selected": runs picked for what they show: none. */
  selection: "all" | "selected";
  conditions: BenchmarkConditions;
  /** The code that played, as a reader can find it: a commit of the public repository, or a release. */
  code: string | null;
  /** Rules by which the operator stopped runs early; a series with a `culled` run has to say one. */
  stopRules: string[];
  /** By the model's name; the cost is reckoned from these and the tokens. */
  prices: Record<string, BenchmarkPrice>;
  /** The day the prices were compared with the providers' pages; null until somebody did. */
  pricesAsOf: string | null;
  runs: BenchmarkRun[];
}

// --- the check ---

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const isDay = (v: unknown): boolean => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

type Check = (v: unknown) => boolean;
const orNull = (check: Check): Check => (v) => v === null || check(v);
const oneOf = (list: readonly string[]): Check => (v) => typeof v === "string" && list.includes(v);
const TOKENS: Record<string, Check> = { calls: isCount, inputTokens: isCount, cachedInputTokens: isCount, cacheWriteTokens: isCount, outputTokens: isCount };
const PRICE: Record<string, Check> = { input: isCount, cachedInput: isCount, output: isCount, "cacheWrite?": isCount };

/**
 * The fields of an object against what they have to be; "name?" may be absent. A field that is not listed is a
 * problem too: a series is public, so nothing gets into one that the format does not name.
 */
function fields(value: unknown, shape: Record<string, Check>, where: string, problems: string[]): value is Rec {
  if (!isRec(value)) {
    problems.push(`${where}: not an object`);
    return false;
  }
  const known = new Set<string>();
  for (const [name, check] of Object.entries(shape)) {
    const key = name.replace(/\?$/, "");
    known.add(key);
    if (value[key] === undefined ? key === name : !check(value[key])) problems.push(`${where}.${key}: ${value[key] === undefined ? "missing" : `not as the format has it (${JSON.stringify(value[key])?.slice(0, 60)})`}`);
  }
  for (const key of Object.keys(value)) if (!known.has(key)) problems.push(`${where}.${key}: no field of the format`);
  return true;
}

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** What is wrong with a series, in words; empty when it is one. */
export function seriesProblems(value: unknown): string[] {
  const problems: string[] = [];
  const top = fields(
    value,
    { schema: (v) => v === 1, id: (v) => typeof v === "string" && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v), title: isText, note: orNull(isText), aim: oneOf(Object.keys(AIMS)), selection: oneOf(["all", "selected"]), conditions: isRec, code: orNull(isText), stopRules: (v) => Array.isArray(v) && v.every(isText), prices: isRec, pricesAsOf: orNull(isDay), runs: Array.isArray },
    "series",
    problems
  );
  if (!top) return problems;
  fields(
    value.conditions,
    { scenario: isText, goal: isText, agent: isText, model: isText, provider: orNull(isText), effort: orNull(isText), perception: isText, personality: (v) => typeof v === "boolean", difficulty: isText, minecraft: isText, spawnCheck: (v) => typeof v === "boolean", limitMinutes: orNull(isCount), limitCalls: orNull(isCount) },
    "conditions",
    problems
  );
  for (const [model, price] of Object.entries(isRec(value.prices) ? value.prices : {})) {
    fields(price, { ...PRICE, "long?": isRec }, `prices.${model}`, problems);
    if (isRec(price) && price.long !== undefined) fields(price.long, PRICE, `prices.${model}.long`, problems);
  }
  const ids = new Set<unknown>();
  list(value.runs).forEach((run, i) => {
    const where = `runs[${i}]`;
    const ok = fields(
      run,
      { id: (v) => typeof v === "string" && /^[0-9a-f]{8}$/.test(v), day: isDay, seed: orNull((v) => typeof v === "string" && /^-?\d{1,20}$/.test(v)), outcome: oneOf(Object.keys(BENCHMARK_OUTCOMES)), minutes: isCount, milestones: orNull(isRec), "home?": isCount, deaths: Array.isArray, "allowedDeaths?": isCount, models: orNull(Array.isArray), evidence: Array.isArray },
      where,
      problems
    );
    if (!ok) return;
    if (ids.has(run.id)) problems.push(`${where}.id: ${String(run.id)} is in the series twice`);
    ids.add(run.id);
    if (isRec(run.milestones)) fields(run.milestones, Object.fromEntries(MILESTONES.map((m) => [`${m}?`, isCount])), `${where}.milestones`, problems);
    list(run.deaths).forEach((d, k) => fields(d, { minute: isCount, kind: oneOf(DEATH_KINDS), label: isText, dimension: orNull(isText), phase: oneOf([...MILESTONES, "done"]) }, `${where}.deaths[${k}]`, problems));
    list(run.models).forEach((m, k) => {
      fields(m, { model: isText, ...TOKENS, "long?": isRec, "costDollars?": isCount }, `${where}.models[${k}]`, problems);
      if (!isRec(m)) return;
      if (m.long !== undefined) fields(m.long, TOKENS, `${where}.models[${k}].long`, problems);
      // Cached and written tokens are a part of the input: more of them than input would make a cost below zero.
      if (Number(m.cachedInputTokens) + Number(m.cacheWriteTokens) > Number(m.inputTokens)) problems.push(`${where}.models[${k}]: more cached tokens than input tokens`);
    });
    list(run.evidence).forEach((e, k) => fields(e, { kind: oneOf(Object.keys(EVIDENCE_KINDS)), url: (v) => typeof v === "string" && /^https:\/\/\S+$/.test(v) }, `${where}.evidence[${k}]`, problems));
  });
  if (list(value.runs).length === 0) problems.push("series.runs: no run");
  if (list(value.stopRules).length === 0 && list(value.runs).some((r) => isRec(r) && r.outcome === "culled")) problems.push("series.stopRules: a run was stopped early by a rule, and no rule is said");
  return problems;
}

// --- the figures ---

/** What a run cost in dollars: null when its tokens or a model's price are not known. */
export function runCost(run: Pick<BenchmarkRun, "models">, prices: Readonly<Record<string, BenchmarkPrice>>): number | null {
  if (run.models === null) return null;
  let dollars = 0;
  for (const used of run.models) {
    const price = prices[used.model];
    const long = used.long ?? { calls: 0, inputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 0 };
    const short: TokenCount = {
      calls: used.calls - long.calls,
      inputTokens: used.inputTokens - long.inputTokens,
      cachedInputTokens: used.cachedInputTokens - long.cachedInputTokens,
      cacheWriteTokens: used.cacheWriteTokens - long.cacheWriteTokens,
      outputTokens: used.outputTokens - long.outputTokens
    };
    const cost = used.costDollars ?? (price ? tierCost(price, short) + tierCost(price.long ?? price, long) : null);
    if (cost === null) return null;
    dollars += cost;
  }
  return dollars;
}

/**
 * The 95 % interval of a rate (Wilson's score interval, which holds for few runs and for rates near 0 and 1): where the
 * agent's own rate may well lie, given that only `runs` were made.
 */
export function wilson(successes: number, runs: number): { low: number; high: number } | null {
  if (runs === 0) return null;
  const z = 1.959964;
  const p = successes / runs;
  const scale = 1 + (z * z) / runs;
  const middle = (p + (z * z) / (2 * runs)) / scale;
  const half = (z * Math.sqrt((p * (1 - p)) / runs + (z * z) / (4 * runs * runs))) / scale;
  return { low: Math.max(0, middle - half), high: Math.min(1, middle + half) };
}

export interface RunView extends BenchmarkRun {
  outcomeLabel: string;
  counted: boolean;
  /** The furthest milestone's words, null for none. */
  reached: string | null;
  calls: number | null;
  tokens: number | null;
  cost: number | null;
}

export interface SeriesView extends Omit<BenchmarkSeries, "runs"> {
  runs: RunView[];
  firstDay: string;
  lastDay: string;
  /** The runs that count; the others are in `outcomes` with counted false. */
  counted: number;
  /** The runs its operator's rule stopped: in no rate, and said beside it. */
  stopped: number;
  successes: number;
  /** The runs that killed the dragon, whether or not the bot came home after it. */
  kills: number;
  /** The success that took the least time. */
  fastest: { id: string; minutes: number } | null;
  /** Null for a series of selected runs. */
  rate: { share: number; low: number; high: number } | null;
  outcomes: Array<{ outcome: BenchmarkOutcome; label: string; counted: boolean; runs: number }>;
  /** Over the counted runs with a trace: a run of which only the end is known has no milestones to count. */
  funnel: FunnelRow[];
  funnelRuns: number;
  deaths: Count[];
  /** Minutes of the successful runs. */
  medianMinutes: number | null;
  /** Over the counted runs whose figure is known. */
  medianCalls: number | null;
  medianTokens: number | null;
  medianCost: number | null;
  /** The cost of all counted and all stopped runs over the successes: only when the cost of every one is known. */
  costPerSuccess: number | null;
}

const known = (values: ReadonlyArray<number | null | undefined>): number[] => values.filter((v): v is number => v !== null && v !== undefined);

export function seriesView(series: BenchmarkSeries): SeriesView {
  const runs = [...series.runs]
    .sort((a, b) => b.day.localeCompare(a.day) || a.id.localeCompare(b.id))
    .map((run): RunView => {
      const last = MILESTONES.filter((m) => run.milestones?.[m] !== undefined).pop();
      const sum = (pick: (m: ModelUsage) => number): number | null => (run.models === null ? null : run.models.reduce((n, m) => n + pick(m), 0));
      return {
        ...run,
        outcomeLabel: BENCHMARK_OUTCOMES[run.outcome].label,
        counted: BENCHMARK_OUTCOMES[run.outcome].counted,
        reached: last ? MILESTONE_LABELS[last] : null,
        calls: sum((m) => m.calls),
        tokens: sum((m) => m.inputTokens + m.outputTokens),
        cost: runCost(run, series.prices)
      };
    });
  const counted = runs.filter((r) => r.counted);
  const stopped = runs.filter((r) => r.outcome === "culled");
  const won = counted.filter((r) => r.outcome === "success");
  const interval = wilson(won.length, counted.length);
  const traced = counted.filter((r) => r.milestones !== null).map((r) => ({ milestones: r.milestones ?? {}, deaths: r.deaths }));
  const costs = known(counted.map((r) => r.cost));
  // A stopped run's tokens were paid for as well.
  const paid = known([...counted, ...stopped].map((r) => r.cost));
  // pub18: sorted here, whatever the order of the runs: since bench5 they stand newest first, and the first day was the newest.
  const days = runs.map((r) => r.day).sort();
  return {
    ...series,
    runs,
    firstDay: days[0],
    lastDay: days[days.length - 1],
    counted: counted.length,
    stopped: stopped.length,
    successes: won.length,
    kills: runs.filter((r) => r.milestones?.dragon !== undefined).length,
    fastest: fastestOf(won),
    rate: series.selection === "all" && interval ? { share: won.length / counted.length, ...interval } : null,
    outcomes: (Object.keys(BENCHMARK_OUTCOMES) as BenchmarkOutcome[])
      .map((outcome) => ({ outcome, ...BENCHMARK_OUTCOMES[outcome], runs: runs.filter((r) => r.outcome === outcome).length }))
      .filter((o) => o.runs > 0),
    funnel: funnel(traced),
    funnelRuns: traced.length,
    deaths: countBy(counted.flatMap((r) => r.deaths), (d) => d.label),
    medianMinutes: median(won.map((r) => r.minutes)),
    medianCalls: median(known(counted.map((r) => r.calls))),
    medianTokens: median(known(counted.map((r) => r.tokens))),
    medianCost: exactMedian(costs),
    costPerSuccess: won.length > 0 && paid.length === counted.length + stopped.length ? paid.reduce((n, c) => n + c, 0) / won.length : null
  };
}

function fastestOf(won: ReadonlyArray<{ id: string; minutes: number }>): { id: string; minutes: number } | null {
  const [first] = [...won].sort((a, b) => a.minutes - b.minutes);
  return first ? { id: first.id, minutes: first.minutes } : null;
}

/** aggregate.ts's median rounds to a tenth, which is a minute's part and most of a small cost. */
function exactMedian(values: readonly number[]): number | null {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return null;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** A whole run from an empty inventory to the dragon: the scenarios of the family z1 but the one that ends after 100 minutes. */
export function isWholeRun(scenario: string): boolean {
  return scenario.startsWith("z1-") && scenario !== "z1-first-100";
}

/** What several series come to together. Counts alone: a rate over several versions of the code would be nobody's. */
export interface Totals {
  series: number;
  runs: number;
  counted: number;
  successes: number;
  kills: number;
  stopped: number;
  /** The counted runs by their end, and `other` for the ends that are neither a success, a death nor the time limit. */
  died: number;
  timeout: number;
  other: number;
  fastest: { id: string; minutes: number; series: string } | null;
}

export function totalsOf(views: readonly SeriesView[]): Totals {
  const sum = (pick: (v: SeriesView) => number): number => views.reduce((n, v) => n + pick(v), 0);
  const ended = (outcome: BenchmarkOutcome): number => sum((v) => v.outcomes.find((o) => o.outcome === outcome)?.runs ?? 0);
  const [counted, successes, died, timeout] = [sum((v) => v.counted), sum((v) => v.successes), ended("died"), ended("timeout")];
  const [fastest] = views.flatMap((v) => (v.fastest ? [{ ...v.fastest, series: v.id }] : [])).sort((a, b) => a.minutes - b.minutes);
  return { series: views.length, runs: sum((v) => v.runs.length), counted, successes, kills: sum((v) => v.kills), stopped: sum((v) => v.stopped), died, timeout, other: counted - successes - died - timeout, fastest: fastest ?? null };
}

/** The fastest successes of all series, each with the series it is of (bench6); of two equally fast ones the newer first. */
export function fastestFinishes<S extends SeriesView>(views: readonly S[], count: number): Array<{ run: RunView; series: S }> {
  return views
    .flatMap((series) => series.runs.filter((run) => run.outcome === "success").map((run) => ({ run, series })))
    .sort((a, b) => a.run.minutes - b.run.minutes || b.run.day.localeCompare(a.run.day) || a.run.id.localeCompare(b.run.id))
    .slice(0, count);
}

/** The series of each model with its effort, together: the model with the most counted runs first. */
export function totalsByModel(views: readonly SeriesView[]): Array<Totals & { model: string; effort: string | null }> {
  const models = new Map<string, SeriesView[]>();
  for (const view of views) {
    const key = JSON.stringify([view.conditions.model, view.conditions.effort]);
    models.set(key, [...(models.get(key) ?? []), view]);
  }
  return [...models.values()].map((of) => ({ model: of[0].conditions.model, effort: of[0].conditions.effort, ...totalsOf(of) })).sort((a, b) => b.counted - a.counted);
}

export interface ComparisonGroup {
  aim: Aim;
  /** What the group's series share: everything of the conditions but the model. */
  conditions: Omit<BenchmarkConditions, "model" | "provider" | "effort">;
  stopRules: string[];
  series: SeriesView[];
}

/**
 * The order of series on every page (bench5, the owner's word: the newest runs on top, the older ones below): the newest day
 * first, of one day the one with more counted runs. Picked runs stand after the complete series, however new.
 */
export const byNewest = (a: SeriesView, b: SeriesView): number =>
  Number(a.selection === "selected") - Number(b.selection === "selected") || b.lastDay.localeCompare(a.lastDay) || b.firstDay.localeCompare(a.firstDay) || b.counted - a.counted || b.id.localeCompare(a.id);

/**
 * The series that may stand side by side: complete ones with the same task under the same conditions, so that the model
 * (and the code's version, which the table shows) is what differs. The group with the newest series first, in a group the
 * highest rate.
 */
export function comparisonGroups(views: readonly SeriesView[]): ComparisonGroup[] {
  const groups = new Map<string, ComparisonGroup>();
  for (const view of views) {
    if (view.selection !== "all") continue;
    const { model: _model, provider: _provider, effort: _effort, ...conditions } = view.conditions;
    const key = JSON.stringify([view.aim, Object.entries(conditions).sort(([a], [b]) => a.localeCompare(b)), [...view.stopRules].sort()]);
    const group = groups.get(key) ?? { aim: view.aim, conditions, stopRules: view.stopRules, series: [] };
    group.series.push(view);
    groups.set(key, group);
  }
  const newest = (g: ComparisonGroup): string => g.series.reduce((day, v) => (v.lastDay > day ? v.lastDay : day), "");
  return [...groups.values()].sort((a, b) => newest(b).localeCompare(newest(a))).map((g) => ({ ...g, series: [...g.series].sort((a, b) => (b.rate?.share ?? 0) - (a.rate?.share ?? 0) || b.counted - a.counted) }));
}

const CSV_COLUMNS = ["series", "aim", "selection", "scenario", "model", "effort", "run", "day", "seed", "outcome", "counted", "minutes", ...MILESTONES.map((m) => `${m}_minute`), "home_minute", "deaths", "death_cause", "model_calls", "input_tokens", "cached_input_tokens", "output_tokens", "cost_dollars"] as const;

/** Every run of every series as one table (RFC 4180), for a spreadsheet. */
export function runsCsv(views: readonly SeriesView[]): string {
  const cell = (v: unknown): string => {
    const text = v === null || v === undefined ? "" : String(v);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const rows = views.flatMap((s) =>
    s.runs.map((r) => {
      const sum = (key: "inputTokens" | "cachedInputTokens" | "outputTokens"): number | null => (r.models === null ? null : r.models.reduce((n, m) => n + m[key], 0));
      return [s.id, s.aim, s.selection, s.conditions.scenario, s.conditions.model, s.conditions.effort, r.id, r.day, r.seed, r.outcome, r.counted, r.minutes, ...MILESTONES.map((m) => r.milestones?.[m]), r.home, r.deaths.length, r.deaths[0]?.label, r.calls, sum("inputTokens"), sum("cachedInputTokens"), sum("outputTokens"), r.cost === null ? null : r.cost.toFixed(4)];
    })
  );
  return [CSV_COLUMNS, ...rows].map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
