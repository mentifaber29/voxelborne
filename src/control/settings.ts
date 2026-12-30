import fs from "node:fs";
import path from "node:path";
import { PERCEPTION_ENV, describePerception, parsePerception } from "../body/perception";
import { writeAtomic } from "../brain/memory/files";
import { AGENT_SPAWN_DEFAULTS, type SpawnSettings } from "../brain/spawn/settings";
import { parseModelPrice } from "./price";
import type { BuildPreset, ControlSettings, EffectiveSetting, ModelPrice, SettingSource } from "./types";

/**
 * The settings the dashboard writes: one file beside the worlds in BRAIN_MEMORY_DIR
 * (`settings.json`), read by `npm run agent` at its start. Before w7 the same settings were only
 * environment variables, and they still are: a value in the environment (`.env`, or set for one
 * command) or a flag wins over the file, so nothing set the old way changes meaning. Without a
 * file the agent starts exactly as before.
 */

export const SETTINGS_FILE_NAME = "settings.json";

export function settingsFile(root: string): string {
  return path.join(root, SETTINGS_FILE_NAME);
}

/** The bounds of src/brain/spawn/settings.ts, which does not export them (a test keeps both the same). */
export const AGENT_BOUNDS = {
  maxAgents: { min: 2, max: 16 },
  maxDepth: { min: 1, max: 5 },
  maxSpawnsPerTask: { min: 1, max: 20 },
  buildPlaceRadius: { min: 8, max: 64 }
} as const;

/**
 * Dollars per million tokens: input, cached input, output. From OpenAI's pricing page as the
 * README records them (16 November 2026, phase 5h2); the bill was not checked. Editable in the
 * dashboard; a model without a price is counted in tokens only.
 *
 * llm1: the Claude models at Anthropic's list prices (as of 3 November 2026), `cacheWrite` the
 * 5-minute cache write (1.25x input) the Anthropic client uses.
 *
 * llm5 (docs/phases/llm5.md): Claude Haiku 5.5 costs five times as much in a call whose prompt is over 100K tokens, its
 * `long` prices here (the provider's page of 30 December 2026: of its models only this one has such a tier, and a call's
 * prompt is all its input tokens, the cached ones too). The loop compacts once a call's prompt reached 100K, so such
 * calls are made: in the published whole runs with that model 13 % of the input tokens, and with one price for every call
 * the budget counted about 70 % of their cost. The same round: the three newer Claude models at the prices of that page,
 * which the Benchmarks' series files had by hand.
 *
 * bench2: gpt-6-luna and claude-haiku-5-5 compared with their providers' pages on 29 December 2026. OpenAI's page has a price
 * for a cache write too (1.25x input), and the traces hold such writes: without it a run was reckoned about 5 % too cheap.
 */
export const DEFAULT_PRICES: Record<string, ModelPrice> = {
  "gpt-6-luna": { input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5 },
  "gpt-6.1-sol": { input: 2, cachedInput: 0.1, output: 10 },
  "claude-fable-5-2": { input: 8, cachedInput: 0.2, cacheWrite: 10, output: 40 },
  "claude-opus-5-6": { input: 4, cachedInput: 0.2, cacheWrite: 5, output: 20 },
  "claude-opus-5-5": { input: 4, cachedInput: 0.2, cacheWrite: 5, output: 20 },
  "claude-sonnet-5-6": { input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 },
  "claude-sonnet-5-5": { input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 },
  "claude-haiku-5-5": { input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5, long: { input: 0.5, cachedInput: 0.05, cacheWrite: 0.625, output: 2.5 } },
  // llm3: Gemini's paid tier as its pricing page had it on 24 November 2026 (implicit caching: no
  // write price). gemini-3.8-flash doubles on 1 January 2027 ($1.50 / $0.15 / $7.50).
  "gemini-3.8-flash": { input: 0.75, cachedInput: 0.075, output: 3.75 },
  "gemini-3.5-flash-lite": { input: 0.3, cachedInput: 0.03, output: 2.5 },
  "gemini-3.1-flash-lite": { input: 0.25, cachedInput: 0.025, output: 1.5 },
  "gemini-2.5-flash-lite": { input: 0.1, cachedInput: 0.01, output: 0.4 }
};

/** Examples to start from: request templates for the build pipeline, read when the agent asks for a structure (w4). */
export const DEFAULT_PRESETS: BuildPreset[] = [
  {
    name: "small house",
    prompt: "A small cosy house for one player: walls of planks or stone, a door, glass windows, a pitched roof, a bed and a crafting table inside.",
    labels: ["house"],
    palette: [],
    size: { x: 9, y: 8, z: 9 }
  },
  {
    name: "watchtower",
    prompt: "A narrow stone watchtower with a ladder inside and a lookout platform with a railing on top.",
    labels: ["tower"],
    palette: [],
    size: { x: 7, y: 16, z: 7 }
  }
];

/**
 * The settings where the file says nothing. `spawn`: the sub-agents' defaults; the file is `npm run
 * agent`'s, so they are that command's (on, five agents) unless another process shows its own (an
 * eval run: SPAWN_DEFAULTS).
 */
export function defaultSettings(spawn: SpawnSettings = AGENT_SPAWN_DEFAULTS): ControlSettings {
  return {
    version: 1,
    agents: { multiagent: spawn.on, maxAgents: spawn.maxAgents, maxDepth: spawn.maxDepth, maxSpawnsPerTask: spawn.maxSpawnsPerTask, perception: "open", buildPlace: "vanilla", buildPlaceRadius: 40, buildSupply: "chests", join: "spawn" },
    budget: { maxTokens: null, maxDollars: null },
    prices: structuredClone(DEFAULT_PRICES),
    buildPresets: structuredClone(DEFAULT_PRESETS)
  };
}

/** What a file or the dashboard sent is not a valid settings file; the message names the field. */
export class SettingsError extends Error {}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function refuse(message: string): never {
  throw new SettingsError(message);
}

function wholeIn(v: unknown, where: string, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) throw new SettingsError(`${where} must be a whole number from ${min} to ${max}, got ${JSON.stringify(v)}`);
  return v;
}

function limitOrNull(v: unknown, where: string, whole: boolean): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || (whole && !Number.isInteger(v))) throw new SettingsError(`${where} must be ${whole ? "a whole number" : "a number"} above 0, or empty for no limit, got ${JSON.stringify(v)}`);
  return v;
}

function price(v: unknown, where: string): ModelPrice {
  return parseModelPrice(v, where, (message) => new SettingsError(message));
}

function textList(v: unknown, where: string): string[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.some((s) => typeof s !== "string")) throw new SettingsError(`${where} must be a list of texts`);
  return (v as string[]).map((s) => s.trim()).filter(Boolean);
}

function preset(v: unknown, i: number): BuildPreset {
  const where = `buildPresets[${i}]`;
  if (!isRecord(v)) throw new SettingsError(`${where} must be { name, prompt, labels, palette, size }`);
  const name = typeof v.name === "string" ? v.name.trim() : "";
  if (!name || name.length > 60) throw new SettingsError(`${where}.name must be a name of 1 to 60 characters`);
  const prompt = typeof v.prompt === "string" ? v.prompt.trim() : "";
  if (!prompt || prompt.length > 4000) throw new SettingsError(`${where}.prompt (${name}) must be a text of 1 to 4,000 characters`);
  const size = v.size;
  if (!isRecord(size)) throw new SettingsError(`${where}.size (${name}) must be { x, y, z } in blocks`);
  // The pipeline's own limit is 4 million blocks a volume; a draft region of a house is far below it.
  const axis = (key: "x" | "y" | "z"): number => wholeIn(size[key], `${where}.size.${key} (${name})`, 1, key === "y" ? 384 : 256);
  return { name, prompt, labels: textList(v.labels, `${where}.labels`), palette: textList(v.palette, `${where}.palette`), size: { x: axis("x"), y: axis("y"), z: axis("z") } };
}

/**
 * Checks a settings object (the file's, or what the dashboard sent) and gives it back complete:
 * a section left out takes the defaults, so a hand-written file may hold only what it changes.
 */
export function parseSettings(raw: unknown): ControlSettings {
  if (!isRecord(raw)) throw new SettingsError("the settings must be a JSON object");
  if (raw.version !== undefined && raw.version !== 1) throw new SettingsError(`version must be 1, got ${JSON.stringify(raw.version)}`);
  const base = defaultSettings();
  const agentsIn = raw.agents === undefined ? {} : raw.agents;
  if (!isRecord(agentsIn)) throw new SettingsError("agents must be an object");
  const a = { ...base.agents, ...agentsIn };
  if (typeof a.multiagent !== "boolean") throw new SettingsError(`agents.multiagent must be true or false, got ${JSON.stringify(a.multiagent)}`);
  let perception: string;
  try {
    if (typeof a.perception !== "string") throw new Error("a text");
    perception = describePerception(parsePerception(a.perception));
  } catch (error) {
    throw new SettingsError(`agents.perception must be open, vanilla or a profile such as vanilla:images=on (${error instanceof Error ? error.message : String(error)})`);
  }
  const agents: ControlSettings["agents"] = {
    multiagent: a.multiagent,
    maxAgents: wholeIn(a.maxAgents, "agents.maxAgents", AGENT_BOUNDS.maxAgents.min, AGENT_BOUNDS.maxAgents.max),
    maxDepth: wholeIn(a.maxDepth, "agents.maxDepth", AGENT_BOUNDS.maxDepth.min, AGENT_BOUNDS.maxDepth.max),
    maxSpawnsPerTask: wholeIn(a.maxSpawnsPerTask, "agents.maxSpawnsPerTask", AGENT_BOUNDS.maxSpawnsPerTask.min, AGENT_BOUNDS.maxSpawnsPerTask.max),
    buildPlace: a.buildPlace === "remote" ? "remote" : a.buildPlace === "vanilla" ? "vanilla" : refuse(`agents.buildPlace must be vanilla or remote, got ${JSON.stringify(a.buildPlace)}`),
    buildPlaceRadius: wholeIn(a.buildPlaceRadius, "agents.buildPlaceRadius", AGENT_BOUNDS.buildPlaceRadius.min, AGENT_BOUNDS.buildPlaceRadius.max),
    buildSupply: a.buildSupply === "given" ? "given" : a.buildSupply === "chests" ? "chests" : refuse(`agents.buildSupply must be chests or given, got ${JSON.stringify(a.buildSupply)}`),
    join: a.join === "parent" ? "parent" : a.join === "spawn" ? "spawn" : refuse(`agents.join must be spawn or parent, got ${JSON.stringify(a.join)}`),
    perception
  };
  const budgetIn = raw.budget === undefined ? {} : raw.budget;
  if (!isRecord(budgetIn)) throw new SettingsError("budget must be { maxTokens, maxDollars }");
  const budget = { maxTokens: limitOrNull(budgetIn.maxTokens, "budget.maxTokens", true), maxDollars: limitOrNull(budgetIn.maxDollars, "budget.maxDollars", false) };
  let prices = base.prices;
  if (raw.prices !== undefined) {
    if (!isRecord(raw.prices)) throw new SettingsError("prices must be an object of model name to { input, cachedInput, output }");
    prices = {};
    for (const [model, p] of Object.entries(raw.prices)) {
      const name = model.trim();
      if (!name || /[\s:]/.test(name)) throw new SettingsError(`prices: "${model}" is not a model name (no spaces, no provider prefix)`);
      prices[name] = price(p, `prices.${name}`);
      // llm5: a file of before the round has no price for a long prompt: the list's, for a model that has one there
      // (a model that is to count one price for every call gets `long` with the same prices).
      const listed = DEFAULT_PRICES[name]?.long;
      if (listed && prices[name].long === undefined) prices[name].long = { ...listed };
    }
  }
  let buildPresets = base.buildPresets;
  if (raw.buildPresets !== undefined) {
    if (!Array.isArray(raw.buildPresets)) throw new SettingsError("buildPresets must be a list");
    buildPresets = raw.buildPresets.map(preset);
    const names = new Set<string>();
    for (const p of buildPresets) {
      const key = p.name.toLowerCase();
      if (names.has(key)) throw new SettingsError(`buildPresets: "${p.name}" is there twice`);
      names.add(key);
    }
  }
  return { version: 1, agents, budget, prices, buildPresets };
}

/** The file's settings, or the defaults when there is none. Throws SettingsError on a file that is not valid. */
export function readSettings(root: string): { settings: ControlSettings; exists: boolean; file: string } {
  const file = settingsFile(root);
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { settings: defaultSettings(), exists: false, file };
    throw error;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new SettingsError(`${file} is not valid JSON (${error instanceof Error ? error.message : String(error)})`);
  }
  try {
    return { settings: parseSettings(raw), exists: true, file };
  } catch (error) {
    throw new SettingsError(`${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** Checks and writes the settings (a whole new file at once, so a reader never sees half of it). */
export function saveSettings(root: string, raw: unknown): ControlSettings {
  const settings = parseSettings(raw);
  fs.mkdirSync(root, { recursive: true });
  writeAtomic(settingsFile(root), settings);
  return settings;
}

/** The variable each agent setting has had since 5g and 5h. */
export const SETTING_VARIABLES: Record<keyof ControlSettings["agents"], string> = {
  multiagent: "BRAIN_MULTIAGENT",
  maxAgents: "BRAIN_MAX_AGENTS",
  maxDepth: "BRAIN_MAX_DEPTH",
  maxSpawnsPerTask: "BRAIN_MAX_SPAWNS_PER_TASK",
  perception: PERCEPTION_ENV,
  buildPlace: "BUILD_PLACE",
  buildPlaceRadius: "BUILD_PLACE_RADIUS",
  buildSupply: "BUILD_SUPPLY",
  join: "BRAIN_JOIN"
};

/** `npm run agent`'s flags for the same settings; undefined where not given. */
export interface SettingFlags {
  multiagent?: boolean;
  maxAgents?: string;
  maxDepth?: string;
  maxSpawnsPerTask?: string;
  perception?: string;
  buildPlace?: string;
  buildPlaceRadius?: string;
  buildSupply?: string;
  join?: string;
}

const asEnv = (key: keyof ControlSettings["agents"], s: ControlSettings): string => {
  const v = s.agents[key];
  return typeof v === "boolean" ? (v ? "on" : "off") : String(v);
};

/**
 * Puts the file's agent settings into `env` where the environment has none (unset or blank), so
 * that everything that reads them as before (loadSpawnSettings, resolvePerception) reads the file's
 * values; a flag or a variable already set keeps winning. Returns each setting with where its value
 * came from, for the dashboard. With no file (`settings` null) the environment is left as it is.
 * `defaults`: what the process runs with where nothing is set (shown as "default").
 */
export function applySettingsToEnv(env: NodeJS.ProcessEnv, settings: ControlSettings | null, flags: SettingFlags = {}, defaults: ControlSettings = defaultSettings()): EffectiveSetting[] {
  return (Object.keys(SETTING_VARIABLES) as Array<keyof ControlSettings["agents"]>).map((key) => {
    const variable = SETTING_VARIABLES[key];
    const flag = flags[key];
    const given = env[variable];
    let from: SettingSource;
    let value: string;
    if (key === "multiagent" ? flag === true : typeof flag === "string" && flag.trim() !== "") {
      from = "flag";
      value = key === "multiagent" ? "on" : String(flag).trim();
    } else if (given !== undefined && given.trim() !== "") {
      from = "env";
      value = given.trim();
    } else if (settings) {
      from = "file";
      value = asEnv(key, settings);
      env[variable] = value;
    } else {
      from = "default";
      value = asEnv(key, defaults);
    }
    return { key, value, from, variable };
  });
}
