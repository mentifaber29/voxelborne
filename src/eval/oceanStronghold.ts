// A stronghold under the ocean (phase 4o, part D: r3's variant). The server's own `locate`: the
// nearest stronghold from a random origin, then whether an ocean biome lies at its start (the
// nearest ocean within OCEAN_WITHIN of it), and how far the nearest land biome is (`shore`: near,
// within NEAR_SHORE; far, FAR_SHORE or more, as the 5f review's one 14,000 out under open ocean).
// Tries origins until one fits.
import { parseLocate, randomOrigin } from "./setup";

/** The ocean at the stronghold's start: its nearest ocean biome no further off than this. */
const OCEAN_WITHIN = 24;
const TRIES = 40;
export const NEAR_SHORE = 100;
export const FAR_SHORE = 150;

/** Land biomes for the shore's distance: a beach first (most shores), then what land is made of. */
const LAND = [
  "#minecraft:is_beach",
  "minecraft:stony_shore",
  "minecraft:plains",
  "#minecraft:is_forest",
  "#minecraft:is_taiga",
  "minecraft:desert",
  "#minecraft:is_savanna",
  "#minecraft:is_jungle",
  "minecraft:swamp",
  "minecraft:mangrove_swamp",
  "minecraft:snowy_plains",
  "minecraft:mushroom_fields",
  "#minecraft:is_mountain",
  "#minecraft:is_hill",
  "#minecraft:is_badlands",
  "minecraft:meadow"
];

/** The nearest land biome to the point, by the server's locate (to `upTo`; null: none so near). */
export async function landDistance(cmd: (command: string) => Promise<string>, x: number, z: number, upTo = 400): Promise<{ distance: number; at: { x: number; z: number }; biome: string } | null> {
  let best: { distance: number; at: { x: number; z: number }; biome: string } | null = null;
  for (const biome of LAND) {
    const out = await cmd(`execute in minecraft:overworld positioned ${x} 64 ${z} run locate biome ${biome}`);
    const at = parseLocate(out);
    if (!at) continue;
    const d = Math.round(Math.hypot(at.x - x, at.z - z));
    if (d <= upTo && (!best || d < best.distance)) best = { distance: d, at, biome: /\((minecraft:[a-z_]+)\)/.exec(out)?.[1] ?? biome };
    // A beach this near is the shore: no need to look further.
    if (best && best.distance < 40) break;
  }
  return best;
}

export async function findOceanStronghold(
  cmd: (command: string) => Promise<string>,
  trace: (type: string, data?: Record<string, unknown>) => void,
  options: { shore?: "near" | "far" | "any"; tries?: number } = {}
): Promise<{ x: number; z: number; ocean: string; land: number | null; startNear?: { x: number; z: number } }> {
  const seen = new Set<string>();
  const shore = options.shore ?? "any";
  const tries = options.tries ?? TRIES;
  // A run again on the same stronghold of a world (4o2: the ocean monument's): OCEAN_STRONGHOLD_AT=x,z.
  const fixed = /^(-?\d+),(-?\d+)$/.exec(process.env.OCEAN_STRONGHOLD_AT ?? "");
  if (fixed) {
    const at = { x: Number(fixed[1]), z: Number(fixed[2]) };
    const out = await cmd(`execute in minecraft:overworld positioned ${at.x} 64 ${at.z} run locate biome #minecraft:is_ocean`);
    const land = shore === "any" ? null : await landDistance(cmd, at.x, at.z);
    const name = /\((minecraft:[a-z_]+)\)/.exec(out)?.[1] ?? "ocean";
    trace("ocean_stronghold", { ...at, ocean: name, shore, land: land ?? "not looked for", fixed: true });
    return { ...at, ocean: name, land: land?.distance ?? null, ...(shore === "far" && land ? { startNear: land.at } : {}) };
  }
  for (let i = 0; i < tries; i++) {
    const o = randomOrigin();
    const found = parseLocate(await cmd(`execute in minecraft:overworld positioned ${o.x} 64 ${o.z} run locate structure minecraft:stronghold`));
    if (!found || seen.has(`${found.x},${found.z}`)) continue;
    seen.add(`${found.x},${found.z}`);
    const out = await cmd(`execute in minecraft:overworld positioned ${found.x} 64 ${found.z} run locate biome #minecraft:is_ocean`);
    const ocean = parseLocate(out);
    const name = /\((minecraft:[a-z_]+)\)/.exec(out)?.[1] ?? "ocean";
    if (!ocean || Math.hypot(ocean.x - found.x, ocean.z - found.z) > OCEAN_WITHIN) continue;
    const land = shore === "any" ? null : await landDistance(cmd, found.x, found.z);
    const landAt = land?.distance ?? null;
    if (shore === "near" && (landAt === null || landAt > NEAR_SHORE)) continue;
    if (shore === "far" && (landAt === null || landAt < FAR_SHORE)) continue;
    trace("ocean_stronghold", { ...found, ocean: name, shore, land: land ?? `none within 400`, tries: i + 1, strongholdsSeen: seen.size });
    // Far out: the start is that nearest land (the swim out is the task's).
    return { ...found, ocean: name, land: landAt, ...(shore === "far" && land ? { startNear: land.at } : {}) };
  }
  throw new Error(`no stronghold under an ocean${shore === "any" ? "" : ` with the shore ${shore}`} among ${seen.size} found from ${tries} origins`);
}
