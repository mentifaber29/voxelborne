// wdig2 (docs/phases/wdig2.md), the owner's word of 2026-12-13: mc.digDown refused at its start for water beside the stair walks
// to the nearest dry spot and digs there. Dry: firm ground, no water within 3 blocks of the stair's first step, 16 blocks or more
// from the spawn point (stone1's rule). Only ground the bot sees now is a spot; at most 32 blocks off, else refused as before
// with the nearest dry ground named.
// stone1b's run 3 (runs/stone1b/fix, 0.9 to 4.0 min): the model's goTo of 22 blocks ended in water, mc.digDown(52) was refused
// "every direction is blocked here: north: water at ...", and its walks to mc.nearestLand went from shore to shore (the nearest
// land is the shore); a second dig there was refused the same way (wdig1's water rule, no block carried to fill with). The model
// then took its stone with mc.collect at a shore and stood in water after, against the prompt's "Never stone seen at or in water".
// The pure half (drySpotFrom) looks at the columns nearest first: a column's ground as mc.nearestLand reads it (landScan.ts
// columnGround: a solid block with two open dry cells over it), firm (no sand or gravel, no leaves), its feet over the dig's
// target, no water or lava in the box 3 across each way from 4 under the ground to 2 over it, far enough from the spawn point,
// and the ground block in sight. Knob drySpotKnobs.on (WDIG2=off: the line, the refusal as before).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { holdsWater } from "./breathing";
import { columnGround, type LandCell } from "./landScan";
import { working } from "./lag";

/** wdig2: a stair refused at its start for water walks to dry ground first. */
export const drySpotKnobs = {
  on: (process.env.WDIG2 ?? "on").trim().toLowerCase() !== "off"
};

/** The walk to a dry spot this far at most (blocks across); the search names one up to SEARCH_MAX. */
export const WALK_MAX = 32;
export const SEARCH_MAX = 64;
/** No water this near (across, each way) of the stair's first step. */
export const WATER_CLEAR = 3;
/** stone1's rule: the stair this far from the spawn point at least. */
export const SPAWN_CLEAR = 16;
const SCAN_MS = 300;

const FALLING = new Set(["sand", "red_sand", "gravel", "suspicious_sand", "suspicious_gravel"]);

type Lookup = (p: Vec3) => LandCell | null;

export interface DrySpot {
  /** Where the bot stands to dig (the cell over the ground). */
  feet: Vec3Like;
  distance: number;
}

/** wdig2: the box round a spot's first step holds water or lava. Pure. */
export function wetNear(blockAt: Lookup, feet: Vec3Like, clear = WATER_CLEAR): boolean {
  for (let dx = -clear; dx <= clear; dx++) {
    for (let dz = -clear; dz <= clear; dz++) {
      for (let dy = -5; dy <= 1; dy++) {
        const b = blockAt(new Vec3(feet.x + dx, feet.y + dy, feet.z + dz));
        if (b && (b.name === "lava" || holdsWater(b as never))) return true;
      }
    }
  }
  return false;
}

/**
 * wdig2: the nearest dry spot to dig a stair from (pure over a block lookup and a sight test), or null. `targetY`: the stair's
 * target (a spot's feet over it); `spawn`: the world's spawn point (null: none known).
 */
export function drySpotFrom(
  blockAt: Lookup,
  from: Vec3Like,
  options: { targetY: number; spawn: Vec3Like | null; seen: (cell: Vec3Like) => boolean; maxDistance?: number; deadline?: number }
): DrySpot | null {
  const max = options.maxDistance ?? SEARCH_MAX;
  const deadline = options.deadline ?? Date.now() + SCAN_MS;
  const x0 = Math.floor(from.x);
  const z0 = Math.floor(from.z);
  const y0 = Math.floor(from.y);
  const columns: Array<{ x: number; z: number; d: number }> = [];
  for (let dx = -max; dx <= max; dx++) {
    for (let dz = -max; dz <= max; dz++) {
      const d = Math.hypot(dx, dz);
      if (d >= 1 && d <= max) columns.push({ x: x0 + dx, z: z0 + dz, d });
    }
  }
  columns.sort((a, b) => a.d - b.d);
  for (const c of columns) {
    if (Date.now() > deadline) break;
    const ground = columnGround(blockAt, c.x, c.z, y0 + 8, y0 - 12);
    if (ground === null || ground + 1 <= options.targetY + 1) continue;
    const g = blockAt(new Vec3(c.x, ground, c.z));
    if (!g || g.boundingBox !== "block" || FALLING.has(g.name) || /leaves$/.test(g.name)) continue;
    const feet = { x: c.x, y: ground + 1, z: c.z };
    if (options.spawn && Math.hypot(feet.x - options.spawn.x, feet.z - options.spawn.z) < SPAWN_CLEAR) continue;
    if (wetNear(blockAt, feet)) continue;
    if (!options.seen({ x: c.x, y: ground, z: c.z })) continue;
    return { feet, distance: Math.round(c.d) };
  }
  return null;
}

/** wdig2: the bot's own drySpotFrom: the loaded world, the spawn point it was told, the ground in sight now. */
export function drySpotOf(bot: Bot, targetY: number, seen: (cell: Vec3Like) => boolean): DrySpot | null {
  const spawn = (bot as unknown as { spawnPoint?: Vec3 }).spawnPoint ?? null;
  return working("drySpot", () => drySpotFrom((p) => bot.blockAt(p) as LandCell | null, bot.entity.position, { targetY, spawn, seen }));
}
