// A pool server's settings (stage 3 of docs/plans/dashboard-control.md): type, ServerReplay, seed,
// difficulty. Today's values (.env and compose.yaml) are every server's defaults; the supervisor keeps
// a server's own in its file (`servers.json` in SUPERVISOR_DIR). Every value is one of a closed set or
// matches a strict pattern, and the variables compose gets are built here from these four alone: the
// mods from compose.yaml's own pinned list, never from text a request sent.
import fs from "node:fs";
import path from "node:path";
import { plainPoolNumber } from "../server/pool";
import type { Difficulty, RunningSettings, ServerSettings, ServerType } from "./types";

export const SERVER_TYPES: readonly ServerType[] = ["FABRIC", "VANILLA"];
export const DIFFICULTIES: readonly Difficulty[] = ["peaceful", "easy", "normal", "hard"];
/** A seed: 1 to 64 letters, digits and "-_.+" (a number, a negative one, a word). */
export const SEED_PATTERN = /^[A-Za-z0-9_.+-]{1,64}$/;

/**
 * 21h (docs/phases/21h.md, the owner's word of 2026-12-06: "new worlds should always have a new random world, outside the
 * pool servers too"): a server's seed setting is a named seed, or empty: no seed, a new world of a random one (compose.yaml's
 * `SEED: "${MC_SEED:-}"`), the default. The tests' seed is the test servers' alone (src/server/pool.ts TEST_SEED).
 */
export function isSeedSetting(value: string): boolean {
  return value === "" || SEED_PATTERN.test(value);
}

/** A seed setting in words: the seed, or that there is none. */
export function seedWords(seed: string): string {
  return seed === "" ? "none (a random world)" : seed;
}
/** The ServerReplay mod and the library only it needs (its mods are written in Kotlin). */
export const REPLAY_MODS: readonly string[] = ["server-replay", "fabric-language-kotlin"];
/** A mod of compose.yaml's list: "slug:version". */
const MOD_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}:[A-Za-z0-9][A-Za-z0-9.+_-]{0,63}$/;

export class SettingsError extends Error {}

const KEYS: ReadonlyArray<keyof ServerSettings> = ["type", "replay", "seed", "difficulty"];

/** A pool server's number in a path: "1" to MAX_SERVERS, nothing else (no sign, no space, no leading zero). */
export function serverNumber(raw: string): number | null {
  return plainPoolNumber(raw);
}

/**
 * A server's settings as a request sends them: an object with exactly the four keys, each checked.
 * ServerReplay is a Fabric mod: with VANILLA it must be off.
 */
export function checkSettings(raw: unknown): ServerSettings {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new SettingsError("the settings must be an object with type, replay, seed and difficulty");
  const body = raw as Record<string, unknown>;
  const extra = Object.keys(body).filter((key) => !(KEYS as readonly string[]).includes(key));
  // The keys are not repeated (ctl1: an answer with a secret hidden in it would say which guess was right).
  if (extra.length > 0) throw new SettingsError(`${extra.length} unknown setting${extra.length === 1 ? "" : "s"}: only type, replay, seed and difficulty are taken`);
  const { type, replay, seed, difficulty } = body;
  if (typeof type !== "string" || !(SERVER_TYPES as readonly string[]).includes(type)) throw new SettingsError(`type must be one of ${SERVER_TYPES.join(", ")}`);
  if (typeof replay !== "boolean") throw new SettingsError("replay must be true or false");
  if (typeof seed !== "string" || !isSeedSetting(seed)) throw new SettingsError('seed must be empty (a random world) or 1 to 64 letters, digits or "-_.+"');
  if (typeof difficulty !== "string" || !(DIFFICULTIES as readonly string[]).includes(difficulty)) throw new SettingsError(`difficulty must be one of ${DIFFICULTIES.join(", ")}`);
  if (type === "VANILLA" && replay) throw new SettingsError("ServerReplay is a Fabric mod: a VANILLA server cannot have it");
  return { type: type as ServerType, replay, seed, difficulty: difficulty as Difficulty };
}

/** The default compose.yaml gives a variable (`${NAME:-default}`), or null when it names none. */
export function composeDefault(composeText: string, variable: string): string | null {
  const match = new RegExp(`\\$\\{${variable}:-([^}]*)\\}`).exec(composeText);
  return match ? match[1] : null;
}

export interface ModList {
  /** Every Fabric server's mods. */
  base: string[];
  /** ServerReplay and its library, only when it is installed. */
  replay: string[];
}

/** compose.yaml's pinned mods (MC_MODRINTH_PROJECTS's default), split into the base and ServerReplay's. */
export function composeMods(composeText: string): ModList {
  const list = composeDefault(composeText, "MC_MODRINTH_PROJECTS");
  if (list === null) throw new Error("compose.yaml names no default for MC_MODRINTH_PROJECTS");
  const mods = list.split(",").map((m) => m.trim()).filter(Boolean);
  const bad = mods.filter((m) => !MOD_PATTERN.test(m));
  if (bad.length > 0) throw new Error(`compose.yaml's mods are not all "slug:version": ${bad.join(", ")}`);
  const slug = (mod: string): string => mod.split(":")[0];
  const replay = mods.filter((m) => REPLAY_MODS.includes(slug(m)));
  if (!replay.some((m) => slug(m) === "server-replay")) throw new Error("compose.yaml's mods do not name server-replay");
  return { base: mods.filter((m) => !REPLAY_MODS.includes(slug(m))), replay };
}

/**
 * Today's settings: .env's (in `env`, loaded), else compose.yaml's defaults. A value of .env that the
 * checks above refuse is left out with a problem named, and its default taken.
 */
export function defaultSettings(env: NodeJS.ProcessEnv, composeText: string): { settings: ServerSettings; problems: string[] } {
  const problems: string[] = [];
  const pick = <T extends string>(variable: string, allowed: (v: string) => boolean, fallback: T, normal: (v: string) => string = (v) => v): T => {
    const raw = (env[variable] ?? "").trim();
    const fromCompose = composeDefault(composeText, variable);
    const value = normal(raw || fromCompose || fallback);
    if (allowed(value)) return value as T;
    problems.push(`${variable} is not one the supervisor takes; ${fallback === "" ? "none (a random world)" : fallback} is used`);
    return fallback;
  };
  const type = pick<ServerType>("MC_SERVER_TYPE", (v) => (SERVER_TYPES as readonly string[]).includes(v), "FABRIC", (v) => v.toUpperCase());
  // 21h: a pool server's new world has .env's seed, and none (a random world) when it names none; never the tests' seed (fw1 took
  // that while MC_SEED was unset: the pool's worlds were all mcagent-eval).
  const seed = pick("MC_SEED", isSeedSetting, "");
  const difficulty = pick<Difficulty>("MC_DIFFICULTY", (v) => (DIFFICULTIES as readonly string[]).includes(v), "easy", (v) => v.toLowerCase());
  const projects = (env.MC_MODRINTH_PROJECTS ?? "").trim() || composeDefault(composeText, "MC_MODRINTH_PROJECTS") || "";
  const replay = type === "FABRIC" && projects.split(",").some((m) => m.trim().startsWith("server-replay:"));
  return { settings: { type, replay, seed, difficulty }, problems };
}

/**
 * The variables compose gets for a server's settings (compose.yaml reads them): this is all a
 * server's settings change. A VANILLA server keeps compose's own mod list, as MC_SERVER_TYPE=VANILLA
 * in .env always had it.
 */
export function settingsEnv(s: ServerSettings, mods: ModList): Record<string, string> {
  const installed = s.type === "FABRIC" && s.replay ? [...mods.base, ...mods.replay] : s.type === "FABRIC" ? mods.base : [...mods.base, ...mods.replay];
  return { MC_SERVER_TYPE: s.type, MC_MODRINTH_PROJECTS: installed.join(","), MC_SEED: s.seed, MC_DIFFICULTY: s.difficulty };
}

/** How a container runs, from its settings' variables (src/server/dockerPool.ts keeps no other). */
export function runningSettings(vars: Partial<Record<"TYPE" | "MODRINTH_PROJECTS" | "SEED" | "DIFFICULTY", string>>): RunningSettings {
  const type = (vars.TYPE ?? "").toUpperCase();
  const mods = type === "FABRIC" ? (vars.MODRINTH_PROJECTS ?? "").split(",").map((m) => m.trim()).filter(Boolean) : [];
  return { type, replay: mods.some((m) => m.startsWith("server-replay:")), seed: vars.SEED ?? "", difficulty: (vars.DIFFICULTY ?? "").toLowerCase(), mods };
}

/** What differs between how a container runs and what is wanted for it. */
export function pendingChanges(running: RunningSettings | null, wanted: ServerSettings): Array<keyof ServerSettings> {
  if (!running) return [];
  return KEYS.filter((key) => String(running[key]) !== String(wanted[key]));
}

export const SETTINGS_FILE_NAME = "servers.json";

interface SettingsFile {
  version: 1;
  servers: Record<string, ServerSettings>;
}

/** The servers' own settings in the file; a broken file or entry is named and left out. */
export function readServerSettings(file: string): { servers: Map<number, ServerSettings>; problems: string[] } {
  const servers = new Map<number, ServerSettings>();
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { servers, problems: [] };
    return { servers, problems: [`${file} cannot be read; every server has today's settings`] };
  }
  let parsed: SettingsFile;
  try {
    parsed = JSON.parse(text) as SettingsFile;
  } catch {
    return { servers, problems: [`${file} is not valid JSON; every server has today's settings until one is saved`] };
  }
  const problems: string[] = [];
  for (const [key, value] of Object.entries(parsed?.servers ?? {})) {
    const n = serverNumber(key);
    try {
      if (n === null) throw new SettingsError("not a pool server");
      servers.set(n, checkSettings(value));
    } catch (error) {
      problems.push(`server ${key.slice(0, 8)} in ${file}: ${error instanceof Error ? error.message : String(error)}; today's settings are used`);
    }
  }
  return { servers, problems };
}

/** Saves one server's settings (checked already); the others stay as they are. */
export function writeServerSettings(file: string, n: number, settings: ServerSettings): void {
  const { servers } = readServerSettings(file);
  servers.set(n, settings);
  const body: SettingsFile = { version: 1, servers: Object.fromEntries([...servers].sort((a, b) => a[0] - b[0]).map(([k, v]) => [String(k), v])) };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(body, null, 2)}\n`);
  fs.renameSync(temp, file);
}
