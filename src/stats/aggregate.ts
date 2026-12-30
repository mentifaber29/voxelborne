/**
 * stats1: the figures the dashboard's Runs tab shows, from the stored run records: filtered, the milestones'
 * funnel and times, deaths by cause, phase and dimension, progress over runs and versions, and the Nether
 * entry against a death there. Pure functions, no Node module: the page bundles this file as it is.
 */
import { MILESTONES, MILESTONE_LABELS, furthestMilestone, type DeathRecord, type Milestone, type RunRecord } from "./types";

export interface RunFilter {
  mode: "all" | "vanilla" | "open";
  /** A scenario's id, or "all". */
  scenario: string;
  /** A version's commit, or "all". */
  version: string;
  /** Local dates "YYYY-MM-DD", both included; null for no bound. */
  from: string | null;
  to: string | null;
  /** Leave out runs still going and runs whose trace has no end (stopped from outside). */
  finishedOnly: boolean;
}

export const DEFAULT_SCENARIO = "z1-dragon-from-nothing";

export function defaultFilter(runs: readonly RunRecord[]): RunFilter {
  return { mode: "all", scenario: runs.some((r) => r.scenario === DEFAULT_SCENARIO) ? DEFAULT_SCENARIO : "all", version: "all", from: null, to: null, finishedOnly: false };
}

/** A run counts as finished when its runner wrote its end (any outcome but "running" and "aborted"). */
export function finished(run: RunRecord): boolean {
  return run.outcome !== "running" && run.outcome !== "aborted";
}

const localDay = (iso: string): string => {
  const d = new Date(iso);
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** 11u: the runs from zero: a resumed run's record (eval --resume) is kept apart, never counted as a run of its own. */
export function freshRuns(runs: readonly RunRecord[]): RunRecord[] {
  return runs.filter((r) => !r.resumedFrom);
}

export function filterRuns(runs: readonly RunRecord[], f: RunFilter): RunRecord[] {
  return freshRuns(runs)
    .filter((r) => (f.mode === "all" || r.mode === f.mode) && (f.scenario === "all" || r.scenario === f.scenario) && (f.version === "all" || (r.version.commit ?? "unknown") === f.version))
    .filter((r) => (f.from === null || localDay(r.startedAt) >= f.from) && (f.to === null || localDay(r.startedAt) <= f.to))
    .filter((r) => !f.finishedOnly || finished(r))
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

export interface VersionInfo {
  commit: string;
  committedAt: string | null;
  subject: string | null;
  firstRun: string;
  runs: number;
}

/** The versions among the runs, oldest first (by the commit's date when known, else by their first run). */
export function versionsOf(runs: readonly RunRecord[]): VersionInfo[] {
  const byCommit = new Map<string, VersionInfo>();
  for (const r of runs) {
    const commit = r.version.commit ?? "unknown";
    const known = byCommit.get(commit);
    if (known) {
      known.runs += 1;
      if (r.startedAt < known.firstRun) known.firstRun = r.startedAt;
      known.committedAt ??= r.version.committedAt ?? null;
      known.subject ??= r.version.subject ?? null;
    } else {
      byCommit.set(commit, { commit, committedAt: r.version.committedAt ?? null, subject: r.version.subject ?? null, firstRun: r.startedAt, runs: 1 });
    }
  }
  const when = (v: VersionInfo): string => (v.committedAt ? new Date(v.committedAt).toISOString() : v.firstRun);
  return [...byCommit.values()].sort((a, b) => when(a).localeCompare(when(b)));
}

/** The scenarios among the runs, most runs first. */
export function scenariosOf(runs: readonly RunRecord[]): Array<{ scenario: string; runs: number }> {
  const counts = new Map<string, number>();
  for (const r of runs) counts.set(r.scenario, (counts.get(r.scenario) ?? 0) + 1);
  return [...counts.entries()].map(([scenario, n]) => ({ scenario, runs: n })).sort((a, b) => b.runs - a.runs || a.scenario.localeCompare(b.scenario));
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 10) / 10;
}

export interface FunnelRow {
  milestone: Milestone;
  label: string;
  reached: number;
  /** Of all runs shown. */
  share: number;
  /** Minutes to it, over the runs that reached it. */
  median: number | null;
  fastest: number | null;
}

export function funnel(runs: ReadonlyArray<Pick<RunRecord, "milestones">>): FunnelRow[] {
  return MILESTONES.map((milestone) => {
    const minutes = runs.map((r) => r.milestones[milestone]).filter((m): m is number => m !== undefined);
    return {
      milestone,
      label: MILESTONE_LABELS[milestone],
      reached: minutes.length,
      share: runs.length > 0 ? minutes.length / runs.length : 0,
      median: median(minutes),
      fastest: minutes.length > 0 ? Math.min(...minutes) : null
    };
  });
}

export interface Summary {
  runs: number;
  finished: number;
  successes: number;
  /** 11u: runs a stage of their scenario ended (outcome stage_cut), apart from timeouts and deaths. */
  stageCuts: number;
  deaths: number;
  runsWithDeath: number;
  /** Median minutes a run lasted. */
  medianMinutes: number | null;
  /** The run that got furthest (the earliest to it when several did). */
  best: { id: string; label: string | null; milestone: Milestone; minute: number } | null;
  llmCalls: number;
  tokens: number;
}

export function summarize(runs: readonly RunRecord[]): Summary {
  let best: Summary["best"] = null;
  let bestIndex = -1;
  for (const r of runs) {
    const i = furthestMilestone(r);
    if (i < 0) continue;
    const minute = r.milestones[MILESTONES[i]] as number;
    if (i > bestIndex || (i === bestIndex && best !== null && minute < best.minute)) {
      bestIndex = i;
      best = { id: r.id, label: r.label, milestone: MILESTONES[i], minute };
    }
  }
  return {
    runs: runs.length,
    finished: runs.filter(finished).length,
    successes: runs.filter((r) => r.outcome === "success").length,
    stageCuts: runs.filter((r) => r.outcome === "stage_cut").length,
    deaths: runs.reduce((n, r) => n + r.deaths.length, 0),
    runsWithDeath: runs.filter((r) => r.deaths.length > 0).length,
    medianMinutes: median(runs.map((r) => r.minutes)),
    best,
    llmCalls: runs.reduce((n, r) => n + (r.usage?.llmCalls ?? 0), 0),
    tokens: runs.reduce((n, r) => n + (r.usage ? r.usage.inputTokens + r.usage.outputTokens : 0), 0)
  };
}

export interface DeathRow extends DeathRecord {
  runId: string;
  runLabel: string | null;
  startedAt: string;
  mode: RunRecord["mode"];
  version: string | null;
}

export function deathRows(runs: readonly RunRecord[]): DeathRow[] {
  return runs.flatMap((r) => r.deaths.map((d) => ({ ...d, runId: r.id, runLabel: r.label, startedAt: r.startedAt, mode: r.mode, version: r.version.commit })));
}

export interface Count {
  key: string;
  count: number;
}

/** Counts by a key, most first (ties by key). */
export function countBy<T>(items: readonly T[], key: (item: T) => string | null): Count[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const k = key(item) ?? "unknown";
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()].map(([k, count]) => ({ key: k, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

export interface PhaseRisk {
  phase: Milestone | "done";
  /** "on the way to <milestone>". */
  label: string;
  /** Runs that got this far: reached the milestone before it (every run for the first). */
  entered: number;
  /** Runs that died at least once on the way to it. */
  died: number;
  deaths: number;
  /** died / entered. */
  rate: number | null;
}

/** Deaths by the phase a run was in, against the runs that got into that phase: where runs end. */
export function phaseRisk(runs: readonly RunRecord[]): PhaseRisk[] {
  const phases: Array<Milestone | "done"> = [...MILESTONES, "done"];
  return phases.map((phase, i) => {
    const entered = runs.filter((r) => i === 0 || furthestMilestone(r) >= i - 1).length;
    const dying = runs.filter((r) => r.deaths.some((d) => d.phase === phase));
    const deaths = runs.reduce((n, r) => n + r.deaths.filter((d) => d.phase === phase).length, 0);
    return { phase, label: phase === "done" ? "after the dragon" : `on the way to: ${MILESTONE_LABELS[phase]}`, entered, died: dying.length, deaths, rate: entered > 0 ? dying.length / entered : null };
  });
}

export interface TrendPoint {
  id: string;
  label: string | null;
  index: number;
  startedAt: string;
  version: string | null;
  /** Index in MILESTONES of the furthest milestone, -1 for none. */
  furthest: number;
  /** The mean of `furthest` over this run and the ones before it in the window. */
  rolling: number;
  outcome: string;
  died: boolean;
  minutes: number;
  milestones: Partial<Record<Milestone, number>>;
}

/** Each run in start order with how far it got, and a rolling mean over `window` runs. */
export function trend(runs: readonly RunRecord[], window = 8): TrendPoint[] {
  const ordered = [...runs].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const furthest = ordered.map((r) => furthestMilestone(r));
  return ordered.map((r, i) => {
    const slice = furthest.slice(Math.max(0, i - window + 1), i + 1);
    return {
      id: r.id,
      label: r.label,
      index: i,
      startedAt: r.startedAt,
      version: r.version.commit,
      furthest: furthest[i],
      rolling: Math.round((slice.reduce((n, v) => n + v, 0) / slice.length) * 100) / 100,
      outcome: r.outcome,
      died: r.deaths.length > 0,
      minutes: r.minutes,
      milestones: r.milestones
    };
  });
}

export interface VersionRow extends VersionInfo {
  /** Share of the version's runs that reached each milestone. */
  reached: Record<Milestone, number>;
  medianNether: number | null;
  deathsPerRun: number;
  medianMinutes: number | null;
}

/** Per version (oldest first): how far its runs got, how fast to the Nether, how often they died. */
export function byVersion(runs: readonly RunRecord[]): VersionRow[] {
  return versionsOf(runs).map((v) => {
    const mine = runs.filter((r) => (r.version.commit ?? "unknown") === v.commit);
    const reached = Object.fromEntries(MILESTONES.map((m) => [m, mine.filter((r) => r.milestones[m] !== undefined).length / mine.length])) as Record<Milestone, number>;
    return {
      ...v,
      runs: mine.length,
      reached,
      medianNether: median(mine.map((r) => r.milestones.nether).filter((m): m is number => m !== undefined)),
      deathsPerRun: Math.round((mine.reduce((n, r) => n + r.deaths.length, 0) / mine.length) * 100) / 100,
      medianMinutes: median(mine.map((r) => r.minutes))
    };
  });
}

export interface NetherPoint {
  id: string;
  label: string | null;
  entry: number;
  meals: number | null;
  food: number | null;
  health: number | null;
  pieces: number | null;
  /** Died in the Nether after entering it. */
  diedInNether: boolean;
  /** Its first death in the Nether, minutes after the entry. */
  minutesToDeath: number | null;
  outcome: string;
}

export interface Bucket {
  label: string;
  runs: number;
  diedInNether: number;
  rate: number | null;
}

/** The entry minutes the buckets split at, and the meals (the gate's 16, the reserve's 24 a whole run wants). */
export const ENTRY_BUCKETS = [90, 150, 210];
export const MEAL_BUCKETS = [16, 24];

function bucketize(points: readonly NetherPoint[], value: (p: NetherPoint) => number | null, bounds: readonly number[], unit: string): Bucket[] {
  const edges = [-Infinity, ...bounds, Infinity];
  const out: Bucket[] = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const lo = edges[i];
    const hi = edges[i + 1];
    const inside = points.filter((p) => {
      const v = value(p);
      return v !== null && v >= lo && v < hi;
    });
    const label = lo === -Infinity ? `under ${hi} ${unit}` : hi === Infinity ? `${lo} ${unit} or more` : `${lo} to ${hi} ${unit}`;
    const died = inside.filter((p) => p.diedInNether).length;
    out.push({ label, runs: inside.length, diedInNether: died, rate: inside.length > 0 ? died / inside.length : null });
  }
  return out;
}

/** The runs that entered the Nether: when, with what, and whether they died there; bucketed by entry time and by meals. */
export function netherCorrelation(runs: readonly RunRecord[]): { points: NetherPoint[]; byEntry: Bucket[]; byMeals: Bucket[] } {
  const points: NetherPoint[] = runs
    .filter((r) => r.netherEntry !== null)
    .map((r) => {
      const entry = r.netherEntry as NonNullable<RunRecord["netherEntry"]>;
      const death = r.deaths.find((d) => d.minute >= entry.minute && (d.dimension ?? "").includes("nether")) ?? null;
      return {
        id: r.id,
        label: r.label,
        entry: entry.minute,
        meals: entry.gear?.meals ?? null,
        food: entry.food,
        health: entry.health,
        pieces: entry.gear?.pieces ?? null,
        diedInNether: death !== null,
        minutesToDeath: death ? Math.round((death.minute - entry.minute) * 10) / 10 : null,
        outcome: r.outcome
      };
    });
  return { points, byEntry: bucketize(points, (p) => p.entry, ENTRY_BUCKETS, "min"), byMeals: bucketize(points, (p) => p.meals, MEAL_BUCKETS, "meals") };
}
