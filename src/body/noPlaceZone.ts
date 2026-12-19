// A zone where no block is placed (5m, the user's rule for the bucket-cast portal): during the build
// the bot places nothing at or round the construct but the scheme's own blocks. In the first server
// test the bot got out of the water by placing a block at the side (the pathfinder's scaffolding), and
// that broke the lava lake. The zone (the construct's box and a margin of 2) is checked where every
// placement passes: the player-reach hook under bot.placeBlock (vanilla.ts), so the pathfinder's
// towers and bridges, pillar, the cover and seal reflexes and place itself all meet it; and the
// pathfinder plans no placement in it (a placement rule above its cut-off). The scheme's own blocks
// are allowed by their cells while the scheme places them. Buckets are not placements: the lava and
// water of the steps are poured as before.
import type { Bot } from "mineflayer";
import type { Vec3Like } from "../core/worldState";

export interface NoPlaceZone {
  min: Vec3Like;
  max: Vec3Like;
  /** What it is for, said in a refusal. */
  why: string;
}

interface ZoneState {
  zone: NoPlaceZone;
  /** Cells the zone's owner places into itself, "x,y,z". */
  allowed: Set<string>;
}

const zones = new WeakMap<object, ZoneState>();
const key = (p: Vec3Like): string => `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`;

/** The box round `cells` with `margin` on every side. */
export function zoneAround(cells: Vec3Like[], margin: number, why: string): NoPlaceZone {
  const xs = cells.map((c) => c.x);
  const ys = cells.map((c) => c.y);
  const zs = cells.map((c) => c.z);
  return {
    min: { x: Math.min(...xs) - margin, y: Math.min(...ys) - margin, z: Math.min(...zs) - margin },
    max: { x: Math.max(...xs) + margin, y: Math.max(...ys) + margin, z: Math.max(...zs) + margin },
    why
  };
}

export function inZone(zone: NoPlaceZone, p: Vec3Like): boolean {
  const x = Math.floor(p.x);
  const y = Math.floor(p.y);
  const z = Math.floor(p.z);
  return x >= zone.min.x && x <= zone.max.x && y >= zone.min.y && y <= zone.max.y && z >= zone.min.z && z <= zone.max.z;
}

/** Sets (or clears, with null) the bot's zone. */
export function setNoPlaceZone(bot: Bot | object, zone: NoPlaceZone | null): void {
  if (zone) zones.set(bot, { zone, allowed: new Set() });
  else zones.delete(bot);
}

export function noPlaceZone(bot: Bot | object): NoPlaceZone | null {
  return zones.get(bot)?.zone ?? null;
}

/** Why a block may not go into `cell` now, or null. */
export function placeRefusal(bot: Bot | object, cell: Vec3Like): string | null {
  const state = zones.get(bot);
  if (!state || !inZone(state.zone, cell) || state.allowed.has(key(cell))) return null;
  return `no block is placed at (${Math.floor(cell.x)}, ${Math.floor(cell.y)}, ${Math.floor(cell.z)}) during ${state.zone.why}: only the scheme's own blocks go there`;
}

/** Runs `fn` with `cells` allowed in the zone (the scheme placing its own blocks). */
export async function placingOwn<T>(bot: Bot | object, cells: Vec3Like[], fn: () => Promise<T>): Promise<T> {
  const state = zones.get(bot);
  if (!state) return fn();
  const keys = cells.map(key);
  for (const k of keys) state.allowed.add(k);
  try {
    return await fn();
  } finally {
    for (const k of keys) state.allowed.delete(k);
  }
}

/** The pathfinder's placement rule: above its cut-off in the zone, so it plans no tower or bridge there. */
export function zonePlaceCost(bot: Bot | object): (block: { position?: Vec3Like }) => number {
  return (block) => (block.position && placeRefusal(bot, block.position) ? 1000 : 0);
}
