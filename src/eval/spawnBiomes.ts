import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { cellBiome } from "../body/biome";
import type { Vec3Like } from "../core/worldState";

// Round biome2 (docs/phases/biome2.md): a whole run starts anew in another world when its spawn lies in a bad biome.
//
// The owner's word of 2026-12-15: a run whose spawn lies on ice, in snowy mountains, in a desert or in a jungle loses
// too much time and is to start anew right away in another world. After the bot has joined as a player (setup.ts
// joinAsPlayer) and before the agent's first model call, the harness reads the biomes of the ground the client has
// loaded round the spawn, by the client's own data (biome1, src/body/biome.ts): one column for each cell of 4 by 4
// within SPAWN_RULES.radius, the cell at the column's top block (land, a tree's crown, the water's top). When most of
// it is of the biomes avoided the world is thrown away and the eval makes a new server with a new seed
// (ownServers.ts), at most SPAWN_RULES.tries worlds; the last one is played whatever it is. No model call is spent on
// a world thrown away, and each try is a `spawn_biomes` record of the run's trace (seed, the shares, the verdict).
//
// Left out on purpose, for the owner to add: snowy_plains and grove (snowy but flat, with trees, animals and villages).
// Round biome3, the owner's word of 2026-12-15 after cm4jc-01 (an eroded badlands spawn: 1,150 blocks by boat for food and
// wood in 16 minutes, dead at its first night): the badlands are avoided too, all three of them (badlands, eroded and
// wooded badlands), their own group.

/** The biomes avoided at a whole run's spawn, each with its group as the owner named them. */
export const AVOIDED_BIOMES: ReadonlyMap<string, string> = new Map([
  ["frozen_ocean", "ice"],
  ["deep_frozen_ocean", "ice"],
  ["ice_spikes", "ice"],
  ["frozen_river", "ice"],
  ["snowy_slopes", "snowy_mountains"],
  ["frozen_peaks", "snowy_mountains"],
  ["jagged_peaks", "snowy_mountains"],
  ["desert", "desert"],
  ["jungle", "jungle"],
  ["sparse_jungle", "jungle"],
  ["bamboo_jungle", "jungle"],
  ["badlands", "badlands"],
  ["eroded_badlands", "badlands"],
  ["wooded_badlands", "badlands"]
]);

/**
 * radius: the ground looked at round the spawn (blocks, a circle). step: one column a cell of the game's biome grid.
 * avoidedMost: the share of the columns whose biome is known above which the world is thrown away: more than two in
 * three, so that a spawn at a desert's edge with a forest beside it is played (a straight edge through the spawn is one
 * half; two in three is the spawn some 14 blocks inside the avoided side). knownLeast: below this share of columns known
 * (not loaded, no block) nothing is judged and the world is played. tries: the worlds made at most, the last one played.
 */
export const SPAWN_RULES = { radius: 64, step: 4, avoidedMost: 2 / 3, knownLeast: 0.5, tries: 5 };

/**
 * The rules for a measurement (no setting, the code's knob): BIOME2_AVOIDED_MOST a share (-1 throws away every world
 * but the last, to watch the new worlds come) and BIOME2_TRIES the worlds at most. Unset: SPAWN_RULES.
 */
export function spawnRulesOf(env: Record<string, string | undefined>): typeof SPAWN_RULES {
  const most = Number(env.BIOME2_AVOIDED_MOST);
  const tries = Number(env.BIOME2_TRIES);
  return {
    ...SPAWN_RULES,
    ...(env.BIOME2_AVOIDED_MOST !== undefined && Number.isFinite(most) ? { avoidedMost: most } : {}),
    ...(env.BIOME2_TRIES !== undefined && Number.isInteger(tries) && tries >= 1 ? { tries } : {})
  };
}

/** The eval's switch (biome2): `on` judges a whole run's spawn and makes a new world for a bad one; `off` (default) plays every world. */
export const SPAWN_CHECK_ENV = "EVAL_SPAWN_CHECK";

/** Whether the spawn check is on; throws on a value that is neither `on` nor `off`. */
export function spawnCheckOn(env: Record<string, string | undefined>): boolean {
  const raw = (env[SPAWN_CHECK_ENV] ?? "").trim().toLowerCase();
  if (raw === "" || raw === "off") return false;
  if (raw === "on") return true;
  throw new Error(`${SPAWN_CHECK_ENV} must be "on" or "off", got "${env[SPAWN_CHECK_ENV]}"`);
}

/** What the harness read round a spawn. */
export interface SpawnSurvey {
  spawn: Vec3Like;
  radius: number;
  /** Columns looked at, and of them those whose biome is not known (not loaded, nothing but air). */
  columns: number;
  unknown: number;
  /** Each biome's share of the columns known, rounded to 0.001, largest first. */
  shares: Record<string, number>;
  /** The share of the avoided biomes, and of each group of them. */
  avoided: number;
  groups: Record<string, number>;
}

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

/** The shares of a list of column biomes ("" for one not known). Pure. */
export function surveyShares(names: readonly string[]): Pick<SpawnSurvey, "columns" | "unknown" | "shares" | "avoided" | "groups"> {
  const counts = new Map<string, number>();
  let unknown = 0;
  for (const name of names) {
    if (!name) unknown++;
    else counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const known = names.length - unknown;
  const shares: Record<string, number> = {};
  const groups: Record<string, number> = {};
  let avoided = 0;
  for (const [name, n] of [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    shares[name] = round3(n / known);
    const group = AVOIDED_BIOMES.get(name);
    if (group) {
      avoided += n;
      groups[group] = (groups[group] ?? 0) + n;
    }
  }
  for (const g of Object.keys(groups)) groups[g] = round3(groups[g] / known);
  return { columns: names.length, unknown, shares, avoided: known > 0 ? round3(avoided / known) : 0, groups };
}

export type SpawnVerdict = "play" | "new_world" | "play_last";

/** Whether this try's world is played: a world mostly of avoided biomes is not, unless it is the last try. Pure. */
export function spawnVerdict(survey: Pick<SpawnSurvey, "columns" | "unknown" | "avoided">, tryNumber: number, tries: number, rules = SPAWN_RULES): SpawnVerdict {
  const known = survey.columns - survey.unknown;
  if (survey.columns === 0 || known / survey.columns < rules.knownLeast) return "play";
  if (survey.avoided <= rules.avoidedMost) return "play";
  return tryNumber >= tries ? "play_last" : "new_world";
}

/** The columns of a survey: the middle of each cell of the biome grid within the radius of the spawn. Pure. */
export function surveyColumns(spawn: Vec3Like, radius: number, step = SPAWN_RULES.step): Array<{ x: number; z: number }> {
  const out: Array<{ x: number; z: number }> = [];
  const half = step / 2;
  const x0 = Math.floor((spawn.x - radius) / step) * step;
  const z0 = Math.floor((spawn.z - radius) / step) * step;
  for (let x = x0; x <= spawn.x + radius; x += step) {
    for (let z = z0; z <= spawn.z + radius; z += step) {
      const cx = x + half;
      const cz = z + half;
      if (Math.hypot(cx - spawn.x, cz - spawn.z) <= radius) out.push({ x: Math.floor(cx), z: Math.floor(cz) });
    }
  }
  return out;
}

type SurveyWorld = { getColumnAt?(p: Vec3): unknown; getBlockStateId?(p: Vec3): number };

/** A column of the survey: its top block's height (null: not loaded, or nothing but air) and that cell's biome ("" not known). */
export interface SurveyColumn {
  x: number;
  z: number;
  y: number | null;
  biome: string;
}

/** The top block of a column and its cell's biome as the client knows them. */
function columnAt(bot: Bot, air: ReadonlySet<number>, x: number, z: number, top: number, bottom: number, probe: Vec3): SurveyColumn {
  const world = bot.world as unknown as SurveyWorld;
  probe.set(x, top, z);
  if (!world.getColumnAt?.(probe) || typeof world.getBlockStateId !== "function") return { x, z, y: null, biome: "" };
  for (let y = top; y >= bottom; y--) {
    probe.set(x, y, z);
    const id = world.getBlockStateId(probe);
    if (air.has(id)) continue;
    return { x, z, y, biome: cellBiome(bot, { x: x >> 2, y: y >> 2, z: z >> 2 }) };
  }
  return { x, z, y: null, biome: "" };
}

/** The survey's columns round the spawn as the client knows them: one a cell of 4 by 4 within `radius`, the cell at its top block. */
export function surveyGround(bot: Bot, spawn: Vec3Like, radius = SPAWN_RULES.radius): SurveyColumn[] {
  const air = new Set<number>();
  for (const name of ["air", "cave_air", "void_air"]) {
    const block = bot.registry.blocksByName[name];
    if (!block) continue;
    for (let id = block.minStateId ?? block.id; id <= (block.maxStateId ?? block.minStateId ?? block.id); id++) air.add(id);
  }
  const game = bot.game as unknown as { minY?: number; height?: number };
  const bottom = game.minY ?? -64;
  const top = bottom + (game.height ?? 384) - 1;
  const probe = new Vec3(0, 0, 0);
  return surveyColumns(spawn, radius).map((c) => columnAt(bot, air, c.x, c.z, top, bottom, probe));
}

/** The chunks of the survey's columns the client has not loaded yet (their corner blocks). */
export function chunksMissing(bot: Bot, spawn: Vec3Like, radius = SPAWN_RULES.radius): Array<{ x: number; z: number }> {
  const world = bot.world as unknown as SurveyWorld;
  const chunks = new Map<string, { x: number; z: number }>();
  for (const c of surveyColumns(spawn, radius)) chunks.set(`${c.x >> 4},${c.z >> 4}`, { x: (c.x >> 4) << 4, z: (c.z >> 4) << 4 });
  const probe = new Vec3(0, 0, 0);
  return [...chunks.values()].filter((c) => !world.getColumnAt?.(probe.set(c.x, 0, c.z)));
}

/**
 * Waits until the client has every chunk of the survey's ground, `timeoutMs` at most (biome2). joinAsPlayer waits for
 * mineflayer's 5 by 5 chunks only (32 to 47 blocks each way); the server sends the rest in its view distance (10 chunks
 * on the project's servers). Returns how many chunks are still missing (none, as a rule).
 */
export async function waitForSurveyGround(bot: Bot, spawn: Vec3Like, radius = SPAWN_RULES.radius, timeoutMs = 20_000): Promise<number> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const missing = chunksMissing(bot, spawn, radius).length;
    if (missing === 0 || Date.now() >= until) return missing;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/** The biomes of the ground the client has loaded round the spawn (biome2), as shares. */
export function surveySpawn(bot: Bot, spawn: Vec3Like, radius = SPAWN_RULES.radius): SpawnSurvey {
  const names = surveyGround(bot, spawn, radius).map((c) => c.biome);
  return { spawn: { x: Math.floor(spawn.x), y: Math.floor(spawn.y), z: Math.floor(spawn.z) }, radius, ...surveyShares(names) };
}

/** A try of a whole run's world (biome2), as the eval passes it to the run and the run writes it into its trace. */
export interface WorldTry extends SpawnSurvey {
  try: number;
  of: number;
  seed: string;
  verdict: SpawnVerdict;
}
