// 11u, the owner's word (2026-11-27): a long run's checkpoints (Scenario.stages), each checked once when the
// run's clock (a resumed run's earlier part counted) reaches it. One that does not hold ends the run as
// "stage_cut" with its own error, apart from a plain timeout and a death.
// 12g, the owner's word (2026-11-27, z11f-s5r cut at 6 h over the stronghold: its 7 rods and 14 pearls of 3 h 13 min
// made into eyes, 4 eyes lost in the search): a stage whose condition held at any time of the run before its check
// passes. The runner marks a stage met the first time its condition holds (stage_met); a resumed run reads the marks
// back (resume.ts), an old trace without them from its state records.
import { evaluate } from "../core/conditions";
import type { WorldState } from "../core/worldState";
import type { ScenarioStage } from "./scenario";

/** "3 h", "90 min", "45 s": a stage's time as its error names it. */
export function stageName(atSeconds: number): string {
  if (atSeconds > 0 && atSeconds % 3600 === 0) return `${atSeconds / 3600} h`;
  if (atSeconds > 0 && atSeconds % 60 === 0) return `${atSeconds / 60} min`;
  return `${atSeconds} s`;
}

/** The run's error when the stage cuts it: "stage 3 h: never in the Nether and no lava lake seen". */
export function stageCutError(stage: Pick<ScenarioStage, "atSeconds" | "why">): string {
  return `stage ${stageName(stage.atSeconds)}: ${stage.why}`;
}

export interface StageCheck {
  stage: ScenarioStage;
  ok: boolean;
  detail: string;
  /** 12g: passed by its mark: the condition held then, not now. */
  met?: StageMet;
}

/**
 * 12g: the first time in a run a stage's condition held, as the trace keeps it (stage_met) and a resumed run reads it
 * back: which stage (its time), the run's clock then (a resumed run's earlier part counted), and what held.
 */
export interface StageMet {
  atSeconds: number;
  runSeconds: number;
  detail: string;
  /**
   * 12q: the stage's own words (its why), so a mark stays its stage's when the scenario moves the stage's time (z1's
   * 3 and 6 h became 4 and 8 h, the owner's word 2026-11-27): a resume across that change keeps what the run met.
   */
  why?: string;
}

/** A run's stages with whether each was checked, and (12g) its mark, null while its condition never held. */
export type StageList = Array<ScenarioStage & { checked: boolean; met: StageMet | null }>;

/** 12g: the marks of a run's parts (or of the ways they were read) as one list: each stage's earliest, in time order. */
export function mergeMet(...lists: Array<readonly StageMet[] | null | undefined>): StageMet[] {
  const first = new Map<string, StageMet>();
  for (const list of lists) for (const m of list ?? []) {
    const key = m.why ? `why:${m.why}` : `at:${m.atSeconds}`;
    const had = first.get(key);
    if (!had || m.runSeconds < had.runSeconds) first.set(key, m);
  }
  return [...first.values()].sort((a, b) => a.atSeconds - b.atSeconds);
}

/** The run's stages, none checked; with `met` (12g: a resumed run's earlier parts), those met there marked. */
export function stageList(stages: readonly ScenarioStage[] | undefined, met: readonly StageMet[] = []): StageList {
  const marks = mergeMet(met);
  // 12q: a mark is its stage's by the stage's words; one without them (an older trace) by the stage's time.
  return [...(stages ?? [])].sort((a, b) => a.atSeconds - b.atSeconds).map((s) => ({ ...s, checked: false, met: marks.find((m) => m.why !== undefined && m.why === s.why) ?? marks.find((m) => m.why === undefined && m.atSeconds === s.atSeconds) ?? null }));
}

/** "3 h 13 min": the run's clock in a met stage's detail. */
function clockText(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/**
 * 12g: each stage not checked and not met yet whose condition holds in `state` marked met at `runSeconds`; returns
 * those marked now (for the trace's stage_met). The runner calls it on every state it takes, before dueStages.
 */
export function markMetStages(stages: StageList, runSeconds: number, state: WorldState): StageMet[] {
  const out: StageMet[] = [];
  for (const stage of stages) {
    if (stage.checked || stage.met) continue;
    const result = evaluate(stage.require, state);
    if (!result.ok) continue;
    stage.met = { atSeconds: stage.atSeconds, runSeconds: Math.round(runSeconds * 10) / 10, detail: result.detail, ...(stage.why ? { why: stage.why } : {}) };
    out.push(stage.met);
  }
  return out;
}

/**
 * The stages due at `runSeconds` not checked yet, each checked now against `state` (and marked), in time
 * order, up to and with the first that does not hold: that one ends the run, the later ones wait. 12g: a stage
 * met before (markMetStages, or a resumed run's earlier part) holds though its condition does not hold now.
 */
export function dueStages(stages: StageList, runSeconds: number, state: WorldState): StageCheck[] {
  const out: StageCheck[] = [];
  for (const stage of stages) {
    if (stage.checked || runSeconds < stage.atSeconds) continue;
    stage.checked = true;
    const { checked: _checked, met, ...plain } = stage;
    const result = evaluate(stage.require, state);
    if (!result.ok && met) {
      out.push({ stage: plain, ok: true, detail: `met at ${clockText(met.runSeconds)} (${met.detail}); now ${result.detail}`, met });
      continue;
    }
    out.push({ stage: plain, ok: result.ok, detail: result.detail });
    if (!result.ok) break;
  }
  return out;
}

/**
 * 12g: a trace's state record (x, y, z, dimension, health, food, inventory) as the stages' conditions read it, with
 * the run's record at that time: how a resume reads an old trace without stage_met back (resume.ts). No blocks and no
 * server facts: a condition on them does not hold here.
 */
export function stateOfRecord(record: Readonly<Record<string, unknown>>, run: { visited: string[]; traced: Record<string, number> }): WorldState {
  const n = (v: unknown, or: number): number => (typeof v === "number" && Number.isFinite(v) ? v : or);
  const inventory: Record<string, number> = {};
  const carried = record.inventory;
  if (carried && typeof carried === "object" && !Array.isArray(carried)) for (const [name, count] of Object.entries(carried)) if (typeof count === "number" && count > 0) inventory[name] = count;
  return {
    position: { x: n(record.x, 0), y: n(record.y, 0), z: n(record.z, 0) },
    dimension: typeof record.dimension === "string" ? record.dimension : "unknown",
    health: n(record.health, 0),
    food: n(record.food, 0),
    inventory,
    blockAt: () => null,
    game: { run }
  };
}

/** The run's own record for the conditions visited and traced: what it kept, with a resumed run's earlier part. */
export function runHistory(visited: ReadonlySet<string>, counts: ReadonlyMap<string, number>, before?: { visited: readonly string[]; traced: Readonly<Record<string, number>> }): { visited: string[]; traced: Record<string, number> } {
  const all = new Set<string>([...(before?.visited ?? []), ...visited]);
  const traced: Record<string, number> = { ...(before?.traced ?? {}) };
  for (const [type, n] of counts) traced[type] = (traced[type] ?? 0) + n;
  return { visited: [...all], traced };
}

/** 11u: the run's clock, the stages' and the budget's: this run's own seconds, a resumed run's old ones before them. */
export function runSecondsOf(ownSeconds: number, offset: number): number {
  return ownSeconds + offset;
}

/** When the run's time budget ends (epoch ms), for a run begun at `startedAt` with `offset` seconds of it behind it. */
export function deadlineOf(startedAt: number, maxSeconds: number, offset: number): number {
  return startedAt + (maxSeconds - offset) * 1000;
}

/** cloud1: a run's time limit that is tighter than its scenario's (`EVAL_MAX_SECONDS`): the owner's limit for runs of one kind, as for the cloud's (5 hours). */
export const MAX_SECONDS_ENV = "EVAL_MAX_SECONDS";

/**
 * The scenario's budget with its time cut to EVAL_MAX_SECONDS when that is less. The run then ends in
 * order at that time, as it does at its scenario's own (the outcome a timeout, the trace closed), not by a
 * kill from outside. Never more than the scenario allows. Throws on a value that is no number of seconds.
 */
export function cappedBudget<B extends { maxSeconds: number }>(budget: B, env: Record<string, string | undefined>): B {
  const raw = (env[MAX_SECONDS_ENV] ?? "").trim();
  if (raw === "") return budget;
  if (!/^[1-9]\d{0,6}$/.test(raw)) throw new Error(`${MAX_SECONDS_ENV} must be a number of seconds, got "${raw}"`);
  return Number(raw) < budget.maxSeconds ? { ...budget, maxSeconds: Number(raw) } : budget;
}

/**
 * rt8: a check run's goal in other words (`EVAL_GOAL`): the scenario's start, success condition and budget with
 * another wording of its task, to see how a goal's words are read (a German one, a vague one) where the routers
 * decide by a model and no word list. A knob of a measurement, so in the code alone.
 */
export const GOAL_ENV = "EVAL_GOAL";

/**
 * The goal EVAL_GOAL names, or null. Only for a check run (`--check`, a self-test agent): a run with another goal
 * than its scenario's is no run of that scenario for the statistics. Throws otherwise.
 */
export function goalInOtherWords(env: Record<string, string | undefined>, check: boolean): string | null {
  const raw = (env[GOAL_ENV] ?? "").trim();
  if (raw === "") return null;
  if (!check) throw new Error(`${GOAL_ENV} is for a check run only (--check): a run with another goal than its scenario's is none of the statistics`);
  return raw;
}
