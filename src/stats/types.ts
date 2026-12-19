/**
 * stats1: one record per eval run, read from its trace (record.ts), kept in a store outside every checkout
 * (store.ts) and shown in the dashboard's "Runs" tab (pipeline/ui/src/agents/RunsApp.svelte, which imports
 * this file and aggregate.ts as they are). No Node module here: the page bundles it.
 */

/** The milestones of a whole run, in the order a run meets them. */
export const MILESTONES = ["gear", "nether", "fortress", "rods", "pearls", "end", "dragon"] as const;
export type Milestone = (typeof MILESTONES)[number];

/** The words for each milestone, in the tab and the tools. */
export const MILESTONE_LABELS: Readonly<Record<Milestone, string>> = {
  gear: "full iron gear",
  nether: "in the Nether",
  fortress: "fortress found",
  rods: "blaze rods",
  pearls: "ender pearls",
  end: "in the End",
  dragon: "dragon killed"
};

/** The rods a run needs (the packs' 7, pack "nether"), counted with what was made of them (powder, eyes). */
export const RODS_TARGET = 7;
/** The pearls a run needs: the pack "endermen"'s least (12; 14 is its target), eyes counted as their pearls. */
export const PEARLS_TARGET = 12;

/**
 * Bump when the extraction changes what a record says: the backfill then writes every record anew (those whose traces
 * it reads). 2: stats2 (docs/phases/stats2.md), a void death's message ("fell out of the world") read as the void,
 * not a fall.
 */
export const EXTRACTOR_VERSION = 2;

/** A run's end as the runner wrote it (summary.ts Outcome); "running" and "aborted" when its trace has no end. */
export type RunOutcome = "success" | "timeout" | "died" | "gave_up" | "agent_error" | "harness_error" | "budget_exceeded" | "disconnected" | "stage_cut" | "running" | "aborted" | string;

/** What a death came from, read from its death message (with the last hurt as the fallback). */
export const DEATH_KINDS = ["melee", "ranged", "explosion", "lava", "fire", "drowning", "fall", "suffocation", "starvation", "magic", "void", "other"] as const;
export type DeathKind = (typeof DEATH_KINDS)[number];

export interface CarriedGear {
  /** Worn armour pieces by slot order (head, chest, legs, feet), each its item name or null. */
  armour: Array<string | null>;
  /** Worn pieces of the kit: iron or better, or a golden helmet (leather, chain and other gold do not count). */
  pieces: number;
  shield: boolean;
  /** The best sword carried, or null. */
  sword: string | null;
  /** Meals carried (core/meals.ts countMeals: a meal is 5 food points). */
  meals: number;
}

export interface DeathRecord {
  /** Minutes since the run's start. */
  minute: number;
  /** The death message without the bot's name ("was slain by Zombie"), or null when none came. */
  cause: string | null;
  /** The mob or player named in it ("Zombie"), or the last hurt's cause. */
  killer: string | null;
  kind: DeathKind;
  /** One short word to group by: the killer when there is one, else the kind ("lava", "drowning"). */
  label: string;
  dimension: string | null;
  at: { x: number; y: number; z: number } | null;
  /** What the run was on its way to: the milestone after the furthest one reached before the death. */
  phase: Milestone | "done";
  /** Health and the food bar at the last state before it. */
  health: number | null;
  food: number | null;
  gear: CarriedGear | null;
  /**
   * 19h4: a death the owner allows (in the End with none of the means against the crystals; the trace's death record says
   * allowed and why): the run went on from it. Such a death is in RunRecord.allowedDeaths, never in RunRecord.deaths.
   */
  allowed?: { why: string };
}

export interface NetherEntry {
  minute: number;
  health: number | null;
  food: number | null;
  gear: CarriedGear | null;
}

export interface RunUsage {
  llmCalls: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
}

export interface CodeVersion {
  /** The commit (short) or a name the coordinator gave (MC_CODE_VERSION); null when unknown. */
  commit: string | null;
  /** Where it was read: the environment, git, the archived file of a snapshot, a "snap-<commit>" folder. */
  source: "env" | "git" | "archive" | "path" | null;
  /** The commit's date (ISO) when known: versions are ordered by it, else by their first run. */
  committedAt?: string;
  subject?: string;
}

export interface RunRecord {
  schema: 1;
  extractor: number;
  /** Stable over re-extractions: the run's t = 0 in epoch ms and its number. */
  id: string;
  /** The run's folder name under the eval's --out (the coordinator's "z5d-s4"), or null. */
  label: string | null;
  scenario: string;
  agent: string;
  run: number;
  /** The perception profile (run_start.perception.profile): "vanilla" or "open", "open:radius=48,...". */
  perception: string | null;
  /** "vanilla" or "open", the profile's family, for the filter. */
  mode: "vanilla" | "open" | "unknown";
  version: CodeVersion;
  server: number | null;
  startedAt: string;
  endedAt: string | null;
  /** How long it ran, in minutes (to its end, or to its trace's last record). */
  minutes: number;
  /** The scenario's time budget in minutes. */
  budgetMinutes: number | null;
  outcome: RunOutcome;
  detail: string | null;
  /** The run's deaths, the ones the owner allows not among them (allowedDeaths): every figure of the tab counts these. */
  deaths: DeathRecord[];
  /**
   * 19h4 (eval/allowedDeath.ts): the deaths the owner allows (in the End with none of the means against the crystals), from
   * which the run went on; not counted as deaths in any figure. Absent with none.
   */
  allowedDeaths?: DeathRecord[];
  /** Each milestone's first minute; a milestone not reached is absent. */
  milestones: Partial<Record<Milestone, number>>;
  /**
   * 14m: the minute the bot was back in the overworld through the End's exit portal after the dragon (the trace's end_exit,
   * the run's end in the owner's word), absent when it never was. Not one of MILESTONES: the dashboard's figures (seven hues,
   * the phases up to "after the dragon") stay as they are.
   */
  home?: number;
  /** The first minute each key item was carried (diamond_pickaxe, iron_chestplate, blaze_rod, ender_eye, ...). */
  firsts: Record<string, number>;
  /** The most carried at once. */
  most: { blazeRods: number; pearls: number; eyes: number; diamonds: number; meals: number };
  netherEntry: NetherEntry | null;
  /** Minutes spent in each dimension (from the states). */
  dimensionMinutes: Record<string, number>;
  usage: RunUsage | null;
  /**
   * 11u: the run this one went on with (eval --resume): its record's id, its trace and its seconds, where this
   * run's clock began. Such a record's minutes, milestones and deaths are its own part's (from its own start):
   * it is kept apart, never counted as a run from zero (aggregate.ts filterRuns leaves it out).
   */
  resumedFrom?: { id: string | null; trace: string | null; seconds: number };
  trace: { path: string; bytes: number; records: number };
  extractedAt: string;
}

/** The milestone a run got furthest to (index in MILESTONES), -1 for none. */
export function furthestMilestone(record: Pick<RunRecord, "milestones">): number {
  let furthest = -1;
  MILESTONES.forEach((m, i) => {
    if (record.milestones[m] !== undefined) furthest = Math.max(furthest, i);
  });
  return furthest;
}

/** "vanilla" or "open" from a perception profile's description. */
export function modeOf(perception: string | null | undefined): RunRecord["mode"] {
  if (!perception) return "unknown";
  if (perception.startsWith("vanilla")) return "vanilla";
  if (perception.startsWith("open")) return "open";
  return "unknown";
}

/** GET /control/runs (src/control/server.ts): the store's records for the Runs tab. */
export interface RunStatsView {
  /** The store's file; null when RUN_STATS_FILE is off. */
  file: string | null;
  records: RunRecord[];
  /** Lines of the store that were not read. */
  problems: string[];
}
