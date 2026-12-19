// Where the arena summons its pressure (5u): the fortress's floor cells as a player meets them, read
// from the fixture once, in the fortress's own coordinates (the ground's offset is added when used).
// A spot is a cell to stand in on nether bricks with three cells of air (a wither skeleton is 2.4
// high), no lava or fire beside it; its kind is "spawner" within 9 of a spawner, "corridor" under a
// roof of nether bricks 3 to 6 above, else "bridge" (open above, on the walkways and bridges). The
// blocks the reset scrubs (the runs' cobblestone and the rest, NETHER_FOREIGN_BLOCKS) count as air.
import type { Vec3Like } from "../../core/worldState";
import { fortressGrid, type FortressGrid } from "../../body/testing/fortressFixture";
import { SPAWNERS } from "./knobs";

export type SpotKind = "corridor" | "bridge" | "spawner";

export interface Spot extends Vec3Like {
  kind: SpotKind;
}

/** What the reset takes out (setup.ts's NETHER_FOREIGN_BLOCKS, by name): air on the arena's ground. */
const SCRUBBED = /^(cobblestone|cobbled_deepslate|dirt|coarse_dirt|rooted_dirt|grass_block|podzol|mycelium|mud|moss_block|.*_planks|torch|wall_torch|crafting_table|respawn_anchor)$/;
const FLOOR = new Set(["nether_bricks", "nether_brick_stairs", "nether_brick_slab", "cracked_nether_bricks", "chiseled_nether_bricks"]);
const FORTRESS = /nether_brick/;
const BURNING = new Set(["lava", "fire", "soul_fire", "magma_block"]);

/** The fixture's block at a cell as the arena's ground has it after a reset. */
export function groundAt(grid: FortressGrid, x: number, y: number, z: number): string | undefined {
  const name = grid.at(x, y, z);
  return name !== undefined && SCRUBBED.test(name) ? "air" : name;
}

export function isAir(name: string | undefined): boolean {
  return name === "air" || name === "cave_air" || name === "void_air";
}

/** Something to stand on: not air, nor a fluid, fire, a plant or a fence top (which a mob cannot be summoned on). */
export function isFloor(name: string | undefined): boolean {
  return name !== undefined && !isAir(name) && !BURNING.has(name) && name !== "water" && !/mushroom|wart|fire|vine|roots|fungus/.test(name);
}

let cached: Spot[] | null = null;

/** Every spot of the fortress, computed once from the fixture. */
export function fortressSpots(grid: FortressGrid = fortressGrid()): Spot[] {
  if (cached) return cached;
  const K = grid.kept;
  const at = (x: number, y: number, z: number): string | undefined => groundAt(grid, x, y, z);
  const out: Spot[] = [];
  for (let y = K.y0 + 1; y <= K.y1 - 3; y++) {
    for (let z = K.z0 + 1; z < K.z1; z++) {
      for (let x = K.x0 + 1; x < K.x1; x++) {
        if (!FLOOR.has(at(x, y - 1, z) ?? "")) continue;
        if (!isAir(at(x, y, z)) || !isAir(at(x, y + 1, z)) || !isAir(at(x, y + 2, z))) continue;
        let burning = false;
        for (let dx = -1; dx <= 1 && !burning; dx++) for (let dz = -1; dz <= 1 && !burning; dz++) for (let dy = -1; dy <= 1; dy++) if (BURNING.has(at(x + dx, y + dy, z + dz) ?? "")) burning = true;
        if (burning) continue;
        const nearSpawner = SPAWNERS.some((s) => Math.hypot(s.x - x, s.z - z) <= 9 && Math.abs(s.y - y) <= 5);
        let roofed = false;
        for (let dy = 3; dy <= 6; dy++) if (FORTRESS.test(at(x, y + dy, z) ?? "")) roofed = true;
        out.push({ x, y, z, kind: nearSpawner ? "spawner" : roofed ? "corridor" : "bridge" });
      }
    }
  }
  cached = out;
  return out;
}

/** The cells a player can walk through from `from` (feet cells: air at the feet and the head), within `box`, with `solid` cells added (a drill's seals). */
export function walkable(grid: FortressGrid, from: Vec3Like, box: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }, solid: Set<string> = new Set()): Set<string> {
  const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
  const air = (x: number, y: number, z: number): boolean => !solid.has(key(x, y, z)) && isAir(groundAt(grid, x, y, z));
  const stand = (x: number, y: number, z: number): boolean => air(x, y, z) && air(x, y + 1, z) && !air(x, y - 1, z) && isFloor(groundAt(grid, x, y - 1, z));
  const seen = new Set<string>([key(from.x, from.y, from.z)]);
  const queue: Vec3Like[] = [from];
  while (queue.length > 0) {
    const c = queue.pop()!;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (const dy of [0, 1, -1]) {
        const x = c.x + dx;
        const y = c.y + dy;
        const z = c.z + dz;
        if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1 || z < box.z0 || z > box.z1) continue;
        // A step up needs the head room over the cell it leaves; a step down the room over the one it enters.
        if (dy === 1 && !air(c.x, c.y + 2, c.z)) continue;
        if (dy === -1 && !air(x, y + 2, z)) continue;
        if (!stand(x, y, z) || seen.has(key(x, y, z))) continue;
        seen.add(key(x, y, z));
        queue.push({ x, y, z });
      }
    }
  }
  return seen;
}
