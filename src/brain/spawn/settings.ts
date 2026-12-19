/**
 * The settings of phase 5h's sub-agents: whether an agent may spawn them at all, and the limits.
 * Two sets of defaults (the owner, 2026-12-07): `npm run agent` has them on, with five agents in the
 * game at once and names that have a profile (AGENT_SPAWN_DEFAULTS); whether a task is split is the
 * planning step's decision, task by task. Everything else, an eval run above all, has them off
 * unless set (SPAWN_DEFAULTS): then one agent does everything alone, and a measured run stays as it was.
 */
export interface SpawnSettings {
  /** BRAIN_MULTIAGENT=on: every task context gets the spawn tools. */
  on: boolean;
  /** Agents in the game at once in this process: the roots and every sub-agent. */
  maxAgents: number;
  /** How deep spawns go: a root is depth 0, its sub-agents 1, theirs 2. */
  maxDepth: number;
  /** Spawns one task may make in all, the ended ones included. */
  maxSpawnsPerTask: number;
  /**
   * BRAIN_AGENT_NAMES: the names sub-agents get, in order ("Sara, Emma, Leo"), before the
   * `<root>_s<n>` ones (the owner, 2026-11-29: players' names for a recording). Absent: none.
   * A name is also a skin on an offline server: the game picks one of its default skins from it.
   */
  names?: string[];
}

export const SPAWN_DEFAULTS: SpawnSettings = { on: false, maxAgents: 4, maxDepth: 2, maxSpawnsPerTask: 4 };

/**
 * toby1 (docs/phases/toby1.md; the owner's word of 2026-12-10: "Toby should become the default"): the agent of
 * `npm run agent` when neither `--bot` nor MC_USERNAME names one. It was Dieter before. Dieter stays a
 * profile, and is a sub-agent's name since: the last of the list below.
 */
export const DEFAULT_BOT_NAME = "Toby";

/**
 * The names `npm run agent`'s sub-agents get when BRAIN_AGENT_NAMES is not set: the names that have a
 * profile in profiles/ (spawn.test keeps the two the same), without the ones that are roots there
 * (MrBob, Toby), so that every sub-agent is someone from its first task on. Past the list, and for a
 * name a player or another agent has, `<root>_s<n>` as before. Dieter is the last (toby1): the ten
 * before him are dealt out as they were, and where an owner's own .env still names him as the root he
 * is passed over, as every root's name is.
 */
export const DEFAULT_AGENT_NAMES: readonly string[] = ["Sara", "Emma", "Leo", "Anna", "Jack", "Kate", "Laura", "Marie", "Peter", "Simon", "Dieter"];

/** `npm run agent`'s defaults: on, the root and four sub-agents at once, each under a name with a profile. */
export const AGENT_SPAWN_DEFAULTS: SpawnSettings = { on: true, maxAgents: 5, maxDepth: 2, maxSpawnsPerTask: 4, names: [...DEFAULT_AGENT_NAMES] };

const BOUNDS = {
  // 16 since 2026-11-29 (10 before): a root with ten sub-agents is eleven. The server has to take
  // them too (compose.yaml's MC_MAX_PLAYERS).
  maxAgents: { name: "BRAIN_MAX_AGENTS", flag: "--max-agents", min: 2, max: 16 },
  maxDepth: { name: "BRAIN_MAX_DEPTH", flag: "--max-depth", min: 1, max: 5 },
  maxSpawnsPerTask: { name: "BRAIN_MAX_SPAWNS_PER_TASK", flag: "--max-spawns", min: 1, max: 20 }
} as const;

type Limit = keyof typeof BOUNDS;

/** Flags of `npm run agent`, which go before the environment: undefined where not given. */
export interface SpawnFlags {
  multiagent?: boolean;
  maxAgents?: string;
  maxDepth?: string;
  maxSpawnsPerTask?: string;
}

function whole(raw: string, limit: Limit, source: string): number {
  const { min, max } = BOUNDS[limit];
  const n = Number(raw.trim());
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${source} must be a whole number from ${min} to ${max}, got "${raw.trim()}"`);
  return n;
}

/**
 * BRAIN_MULTIAGENT (on or off), BRAIN_MAX_AGENTS, BRAIN_MAX_DEPTH and BRAIN_MAX_SPAWNS_PER_TASK,
 * with the CLI's flags before them. Throws with what to set when a value is wrong. `base`: what
 * holds where neither says anything (SPAWN_DEFAULTS; `npm run agent` gives AGENT_SPAWN_DEFAULTS).
 * BRAIN_AGENT_NAMES set, empty too, is the owner's word on the names: empty is none.
 */
export function loadSpawnSettings(env: NodeJS.ProcessEnv = process.env, flags: SpawnFlags = {}, base: SpawnSettings = SPAWN_DEFAULTS): SpawnSettings {
  const mode = (env.BRAIN_MULTIAGENT ?? "").trim().toLowerCase();
  if (mode && !["on", "off"].includes(mode)) throw new Error(`BRAIN_MULTIAGENT must be on or off, got "${mode}"`);
  const { names: baseNames, ...limits } = base;
  const settings: SpawnSettings = { ...limits, on: flags.multiagent === true || (mode ? mode === "on" : base.on) };
  for (const limit of Object.keys(BOUNDS) as Limit[]) {
    const flag = flags[limit];
    const raw = env[BOUNDS[limit].name];
    if (flag !== undefined) settings[limit] = whole(flag, limit, BOUNDS[limit].flag);
    else if (raw !== undefined && raw.trim() !== "") settings[limit] = whole(raw, limit, BOUNDS[limit].name);
  }
  const names = env.BRAIN_AGENT_NAMES === undefined ? [...(baseNames ?? [])] : parseAgentNames(env.BRAIN_AGENT_NAMES);
  if (names.length > 0) settings.names = names;
  return settings;
}

/** A player's name as the server takes it. */
const PLAYER_NAME = /^[A-Za-z0-9_]{3,16}$/;

/** BRAIN_AGENT_NAMES read: names separated by commas, each a player's name, none twice (whatever the case). */
export function parseAgentNames(raw: string | undefined): string[] {
  const names = (raw ?? "").split(",").map((n) => n.trim()).filter(Boolean);
  const seen = new Set<string>();
  for (const name of names) {
    if (!PLAYER_NAME.test(name)) throw new Error(`BRAIN_AGENT_NAMES: "${name}" is no player name (3 to 16 letters, digits or _)`);
    if (seen.has(name.toLowerCase())) throw new Error(`BRAIN_AGENT_NAMES names "${name}" twice`);
    seen.add(name.toLowerCase());
  }
  return names;
}

/** The settings in one line, for the console and the trace. */
export function describeSpawnSettings(s: SpawnSettings): string {
  return s.on
    ? `Sub-agents on: at most ${s.maxAgents} agents in the game at once, spawns down to depth ${s.maxDepth}, ${s.maxSpawnsPerTask} spawns per task.${s.names?.length ? ` Their names: ${s.names.join(", ")}.` : ""}`
    : "Sub-agents off (BRAIN_MULTIAGENT=off; on or --multiagent turns them on).";
}
