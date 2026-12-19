// clean1: written anew from a description of its behaviour (docs/phases/clean1.md).
//
// The biome a block is in, exactly as the game itself places that block (biome1): the biome the game shows for it and
// tests it against. The library's own biome of a block is empty on 1.21.11, so the name is made here from what the bot
// was sent anyway, with no command: the biome ids of the loaded chunks (one id for each cell of 4 x 4 x 4 blocks), the
// biome registry of the login (id to name) and the world's hashed seed, the 64-bit number of the login packet
// (watched by src/core/worldSeen.ts).
//
// The game does not take the cell a block lies in. It takes one of the eight cells round the block's position, chosen
// by a pseudo-random jitter made from the hashed seed and the cells' coordinates, so a border between two biomes does
// not follow the cells of 4 blocks. The readers act on the name: the biome line of the observation the model reads,
// leaving a desert before gathering food, knowing a warped forest in the Nether during the pearl hunt, the fog colour
// of the view image, the eval's survey of the biomes round a world's spawn. Near a border any other choice would
// contradict what the game shows and tests there, so the choice is the game's to the last bit: each rounding, the order
// of the sum and the tie rule are kept as they are. Without a known hashed seed the block's own cell is taken.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { worldSeenOf } from "../core/worldSeen";
import type { Vec3Like } from "../core/worldState";

type BiomeRegistry = { biomes?: Record<number, { name?: string } | undefined> | Array<{ name?: string } | undefined> };
type BiomeBot = Pick<Bot, "world" | "registry">;

/** What is read of `bot.game`: the world's lowest block and its height (mineflayer's type names neither). */
type WorldLimits = { minY?: number | null; height?: number | null } | null;

type Cell = { x: number; y: number; z: number };

// The two constants of the 64-bit hash step.
const STEP_FACTOR = 6364136223846793005n;
const STEP_ADDEND = 1442695040888963407n;

/**
 * A biome id's name, without a leading "minecraft:"; "" for an id that is no non-negative integer, a registry, list,
 * record or name that is missing.
 */
export function biomeName(registry: BiomeRegistry | undefined, id: number | null | undefined): string {
  if (typeof id !== "number" || !Number.isInteger(id) || id < 0) return "";
  // A missing registry, list, record or name gives "". A name that is no string is answered by its own replace, and one
  // with none throws the engine's TypeError, whose text is part of the contract and names this very expression (an
  // optional chain on the left of ?? with ""): keep its shape.
  return (registry?.biomes?.[id]?.name ?? "").replace(/^minecraft:/, "");
}

/** One step of the 64-bit hash: exact BigInt arithmetic, each result folded into the signed 64-bit range. */
export function hashStep(state: bigint, value: bigint): bigint {
  const mixed = BigInt.asIntN(64, state * BigInt.asIntN(64, state * STEP_FACTOR + STEP_ADDEND));
  return BigInt.asIntN(64, mixed + value);
}

/** The jitter of a 64-bit state: its bits 24 to 33 as 0..1023, moved to -0.45..0.449 with one rounding only. */
function jitter(state: bigint): number {
  const bits = Number(BigInt.asUintN(10, state >> 24n));
  return (bits / 1024 - 0.5) * 0.9;
}

/**
 * How far a candidate cell's jittered point lies from the block's position, squared: the cell (cx, cy, cz) and the
 * block's offset (ox, oy, oz) from that cell, in cells. The values enter the hash in this order. The sum is z plus y
 * first and then x: another order changes the last bit now and then, and with it the cell of some blocks.
 */
function spread(seed: bigint, cx: number, cy: number, cz: number, ox: number, oy: number, oz: number): number {
  const x = BigInt(cx);
  const y = BigInt(cy);
  const z = BigInt(cz);
  let h = hashStep(seed, x);
  h = hashStep(h, y);
  h = hashStep(h, z);
  h = hashStep(h, x);
  h = hashStep(h, y);
  h = hashStep(h, z);
  const jx = jitter(h);
  h = hashStep(h, seed);
  const jy = jitter(h);
  h = hashStep(h, seed);
  const jz = jitter(h);
  const vx = ox + jx;
  const vy = oy + jy;
  const vz = oz + jz;
  return (vz * vz + vy * vy) + vx * vx;
}

/**
 * The cell (block coordinates divided by 4) that gives the block its biome: of the eight cells round the block,
 * shifted by 2 blocks, the one whose jittered point is nearest; on a tie the first of them.
 */
export function zoomedCell(hashedSeed: bigint, at: Vec3Like): { x: number; y: number; z: number } {
  // Each coordinate read and floored once, x then y then z, all before the seed is used. The shift by 2 blocks is
  // subtracted in float64 first and then folded to 32 bits.
  const ix = (Math.floor(at.x) - 2) | 0;
  const iy = (Math.floor(at.y) - 2) | 0;
  const iz = (Math.floor(at.z) - 2) | 0;
  const qx = ix >> 2;
  const qy = iy >> 2;
  const qz = iz >> 2;
  const rx = (ix & 3) / 4;
  const ry = (iy & 3) / 4;
  const rz = (iz & 3) / 4;
  let best = 0;
  let bestSpread = Infinity;
  for (let t = 0; t < 8; t++) {
    const a = t >> 2;
    const b = (t >> 1) & 1;
    const c = t & 1;
    const d = spread(hashedSeed, qx + a, qy + b, qz + c, rx - a, ry - b, rz - c);
    // Strictly smaller only: on equal distances the earlier candidate stays.
    if (d < bestSpread) {
      best = t;
      bestSpread = d;
    }
  }
  return { x: qx + (best >> 2), y: qy + ((best >> 1) & 1), z: qz + (best & 1) };
}

/** The cell a block lies in, with no shift and no jitter (no hashed seed known). */
function blockCell(at: Vec3Like): Cell {
  const x = Math.floor(at.x) >> 2;
  const y = Math.floor(at.y) >> 2;
  const z = Math.floor(at.z) >> 2;
  return { x, y, z };
}

/** The hashed seed worldSeen holds for the bot, as a signed 64-bit number; null when none came. */
function seedOf(bot: object): bigint | null {
  const hex = worldSeenOf(bot).hashedSeed;
  return hex ? BigInt.asIntN(64, BigInt(`0x${hex}`)) : null;
}

/**
 * The biome name of one cell of the loaded world (cell coordinates, the y kept inside the world's height); "" when the
 * world, its column or the biome's name is missing.
 */
export function cellBiome(bot: BiomeBot, cell: { x: number; y: number; z: number }): string {
  const world = bot.world;
  if (!world) return "";
  if (typeof world.getBiome !== "function") return "";
  if (typeof world.getColumnAt !== "function") return "";
  const game = (bot as BiomeBot & { game?: WorldLimits }).game;
  const low = (game?.minY ?? 0) >> 2;
  const high = low + ((game?.height ?? 256) >> 2) - 1;
  const y = Math.max(low, Math.min(high, cell.y));
  const pos = new Vec3(cell.x * 4, y * 4, cell.z * 4);
  // A column not loaded: the world would answer 0, which is also a valid biome id, so it is not asked.
  if (!world.getColumnAt(pos)) return "";
  let id: number;
  try {
    id = world.getBiome(pos);
  } catch {
    return "";
  }
  return biomeName(bot.registry, id);
}

/** The biome at a block, by the game's choice of cell when the hashed seed is known, else by the block's own cell. */
export function biomeAt(bot: BiomeBot, at: Vec3Like): string {
  const seed = seedOf(bot);
  const cell = seed === null ? blockCell(at) : zoomedCell(seed, at);
  return cellBiome(bot, cell);
}

/** The biome at the bot's feet; "" before it has an entity. */
export function biomeAtFeet(bot: BiomeBot & Pick<Bot, "entity">): string {
  if (!bot.entity) return "";
  return biomeAt(bot, bot.entity.position);
}
