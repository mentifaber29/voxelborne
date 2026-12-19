// 12e: the stronghold's corridors as a walk over what the eyes have seen (pure). The search's first explorer weighed
// each frontier by its straight-line distance (caves.ts's pickStand) and walked to the best; in a stronghold that sent
// it to stands across a wall (no path, or a long way round), never down or up its stairs to another level (a stand
// lower than 12 under the feet was not weighed at all, one higher paid 1.5 a block), and never into a flooded part
// (water was no frontier). The drill: in none of 8 arms the portal room within 15 to 18 minutes; one came within 5
// across of the room's spawner and 14 under it.
//
// Here the way itself: from the feet, over the seen free cells with a seen floor (the cells over a stair or a slab are
// such, the steps up one block and the drops down to three as a walk takes them), and through seen water (each cell
// dearer, the run under water bounded: no more than the air between two breaths, with no door to breathe at), the cost
// of the way to each cell. A frontier (unseen space beside the seen, caves.ts's frontierGroups, beside water too) is
// gone to by the cheapest cell beside it that the way reaches: a way the eyes have seen, so no walk tunnels round a
// wall to get there, whatever its height.
import type { Vec3Like } from "../core/worldState";
import { FREE, SOLID, WATER } from "./caves";

export type StateAt = (x: number, y: number, z: number) => number;
/** Whether a seen solid cell is a low one, its top at half height or under (a bottom slab: the spiral stair's steps). */
export type LowAt = (x: number, y: number, z: number) => boolean;

export interface WalkNode {
  x: number;
  y: number;
  z: number;
  /** The way's cost from the feet (about blocks walked; water and steps up dearer). */
  cost: number;
  /** The cells under water (the eyes in it) in a row up to here, and on the whole way. */
  under: number;
  wetCells: number;
  /** The node it came from (its key), for the way back. */
  from: number | null;
}

export interface WalkOptions {
  maxCost?: number;
  maxNodes?: number;
  /** The most cells in a row with the eyes under water (default 14: the air's 15 s at about 1.5 cells a second, less a margin). */
  maxUnder?: number;
  /** Whether a seen solid cell is a ladder (or a vine): climbed up and down (a library's floors). */
  climbAt?: LowAt;
}

const HALF = 2048;
/** A cell's key, as caves.ts's (x and z round an origin, y from -64). */
export function walkKey(x: number, y: number, z: number, ox: number, oz: number): number {
  return ((x - ox + HALF) * (2 * HALF) + (z - oz + HALF)) * 512 + (y + 64);
}

const passable = (s: number): boolean => s === FREE || s === WATER;

/**
 * A cell the body stands, wades or swims in: feet and head passable, and a floor under a dry one (a full one: over a
 * low block the feet are in the low block's own cell); or a low block's own cell with the two over it passable (the
 * feet at half height there, the head in the second).
 */
export function walkCell(stateAt: StateAt, x: number, y: number, z: number, lowAt?: LowAt, climbAt?: LowAt): "dry" | "wading" | "under" | null {
  const feet = stateAt(x, y, z);
  const head = stateAt(x, y + 1, z);
  // A ladder's cell: held on it, no floor needed; the head in the open or on the ladder over it.
  if (climbAt?.(x, y, z)) return passable(head) || climbAt(x, y + 1, z) ? "dry" : null;
  if (feet === SOLID) return lowAt?.(x, y, z) && passable(head) && passable(stateAt(x, y + 2, z)) ? "dry" : null;
  if (!passable(feet) || (!passable(head) && !climbAt?.(x, y + 1, z))) return null;
  if (head === WATER) return "under";
  if (feet === WATER) return "wading";
  return stateAt(x, y - 1, z) === SOLID && !lowAt?.(x, y - 1, z) ? "dry" : null;
}


const STEP = 2;
const UP = 3;
const WADE = 3;
const SWIM = 5;
const DOWN_PER = 1;

/**
 * The way's cost from `start` (the feet's cell) to every cell the walk reaches over the seen map, cheapest first
 * (Dijkstra by buckets: the costs are whole half-blocks). Across: the next cell level, one up (the head's room over the
 * feet first), or down to three (the column between open); in water also straight up or down.
 */
export function walkReach(stateAt: StateAt, start: Vec3Like, origin: { x: number; z: number }, options: WalkOptions = {}, lowAt?: LowAt): Map<number, WalkNode> {
  const maxCost = (options.maxCost ?? 400) * 2;
  const maxNodes = options.maxNodes ?? 60000;
  const maxUnder = options.maxUnder ?? 14;
  const key = (x: number, y: number, z: number): number => walkKey(x, y, z, origin.x, origin.z);
  const climbAt = options.climbAt;
  const cellOf = (x: number, y: number, z: number): "dry" | "wading" | "under" | null => walkCell(stateAt, x, y, z, lowAt, climbAt);
  const nodes = new Map<number, WalkNode>();
  const done = new Set<number>();
  const buckets: number[][] = [];
  const sx = Math.floor(start.x);
  const sy = Math.floor(start.y);
  const sz = Math.floor(start.z);
  const startKind = cellOf(sx, sy, sz);
  const first: WalkNode = { x: sx, y: sy, z: sz, cost: 0, under: startKind === "under" ? 1 : 0, wetCells: startKind && startKind !== "dry" ? 1 : 0, from: null };
  nodes.set(key(sx, sy, sz), first);
  buckets[0] = [key(sx, sy, sz)];
  const offer = (from: WalkNode, fromKey: number, x: number, y: number, z: number, kind: "dry" | "wading" | "under", step: number): void => {
    const k = key(x, y, z);
    if (done.has(k)) return;
    const under = kind === "under" ? from.under + 1 : 0;
    if (under > maxUnder) return;
    const unit = from.cost * 2 + step + (kind === "under" ? SWIM - STEP : kind === "wading" ? WADE - STEP : 0);
    if (unit > maxCost) return;
    const was = nodes.get(k);
    if (was && was.cost * 2 <= unit) return;
    if (!was && nodes.size >= maxNodes) return;
    nodes.set(k, { x, y, z, cost: unit / 2, under, wetCells: from.wetCells + (kind === "dry" ? 0 : 1), from: fromKey });
    (buckets[unit] ??= []).push(k);
  };
  for (let unit = 0; unit < buckets.length; unit++) {
    const bucket = buckets[unit];
    if (!bucket) continue;
    for (let i = 0; i < bucket.length; i++) {
      const k = bucket[i];
      if (done.has(k)) continue;
      const n = nodes.get(k);
      if (!n || n.cost * 2 !== unit) continue;
      done.add(k);
      const { x, y, z } = n;
      const here = cellOf(x, y, z);
      // A low cell's feet are at half height: the cells beside at its height are entered as from the cell over it.
      const lowHere = stateAt(x, y, z) === SOLID;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const nz = z + dz;
        const level = cellOf(nx, y, nz);
        if (level) {
          offer(n, k, nx, y, nz, level, STEP);
          continue;
        }
        // One up: the head's room over the feet first (a step up a stair or onto a block; over a low cell's feet the
        // second cell over it, open by its own rule).
        if (passable(stateAt(x, y + 2, z))) {
          const up = cellOf(nx, y + 1, nz);
          if (up) {
            offer(n, k, nx, y + 1, nz, up, UP);
            continue;
          }
        }
        // Down to three: the column beside open from the head's height down to the new feet (from a low cell, from
        // the cell over it).
        const top = lowHere ? y + 1 : y;
        if (!passable(stateAt(nx, top, nz)) || !passable(stateAt(nx, top + 1, nz))) continue;
        for (let d = 1; d <= 3; d++) {
          const ny = top - d;
          if (!passable(stateAt(nx, ny + 1, nz))) break;
          const down = cellOf(nx, ny, nz);
          if (down) {
            offer(n, k, nx, ny, nz, down, STEP + d * DOWN_PER);
            break;
          }
          if (!passable(stateAt(nx, ny, nz))) break;
        }
      }
      // On a ladder straight up or down (and off its top or foot as any cell).
      if (climbAt?.(x, y, z)) {
        const up = cellOf(x, y + 1, z);
        if (up) offer(n, k, x, y + 1, z, up, UP);
        const down = cellOf(x, y - 1, z);
        if (down) offer(n, k, x, y - 1, z, down, STEP);
      } else if (climbAt?.(x, y - 1, z)) {
        // Standing at a ladder's top: down onto it.
        const down = cellOf(x, y - 1, z);
        if (down) offer(n, k, x, y - 1, z, down, STEP);
      }
      // In water straight up or down (the swimmer rises with jump, sinks with shift).
      if (here === "under" || here === "wading") {
        const up = cellOf(x, y + 1, z);
        if (up && up !== "dry") offer(n, k, x, y + 1, z, up, STEP);
        else if (up === "dry" && here === "under") offer(n, k, x, y + 1, z, up, STEP);
        const down = cellOf(x, y - 1, z);
        if (down && down !== "dry" && stateAt(x, y - 1, z) === WATER) offer(n, k, x, y - 1, z, down, STEP);
      }
    }
    buckets[unit] = [];
  }
  return nodes;
}

/** The way to a node, from the feet (each cell), by its `from` links. */
export function wayTo(nodes: Map<number, WalkNode>, target: number): WalkNode[] {
  const out: WalkNode[] = [];
  for (let k: number | null = target; k !== null; k = nodes.get(k)?.from ?? null) {
    const n = nodes.get(k);
    if (!n) break;
    out.push(n);
    if (out.length > 5000) break;
  }
  return out.reverse();
}

/**
 * For each frontier group (cells of it by key), the cheapest node the walk reaches with a cell of the group beside its
 * feet or head (the 3 by 4 by 3 round them). Groups no reached node touches are left out: no seen way goes there.
 */
export function reachedFrontiers<G extends { keys: number[] }>(nodes: Map<number, WalkNode>, groups: readonly G[], origin: { x: number; z: number }, stateAt?: StateAt, skip?: (n: WalkNode) => boolean): Array<{ group: G; node: WalkNode; nodeKey: number }> {
  const owner = new Map<number, number>();
  groups.forEach((g, i) => {
    for (const k of g.keys) owner.set(k, i);
  });
  const best = new Map<number, { node: WalkNode; nodeKey: number }>();
  for (const [nk, n] of nodes) {
    if (skip?.(n)) continue;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = stateAt ? -3 : -1; dy <= (stateAt ? 3 : 2); dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          // 12e: further down over an open edge beside the cell (a drop's floor unseen), further up under an open
          // column (a shaft): a look from the cell shows them (the drill's second site: such groups 2 to 4 off, none
          // reached, and walls broken instead).
          // (Over the edge: the cell beside open at the feet, the one under it not seen solid: unseen, as the top of a
          // stair down seen from afar; the drill's second site, its way to the portal room down such a stair.)
          if (dy <= -2 && stateAt && (!passable(stateAt(n.x + dx, n.y, n.z + dz)) || stateAt(n.x + dx, n.y - 1, n.z + dz) === SOLID)) continue;
          if (dy === 3 && stateAt && !passable(stateAt(n.x + dx, n.y + 2, n.z + dz))) continue;
          const g = owner.get(walkKey(n.x + dx, n.y + dy, n.z + dz, origin.x, origin.z));
          if (g === undefined) continue;
          const was = best.get(g);
          if (!was || n.cost < was.node.cost) best.set(g, { node: n, nodeKey: nk });
        }
      }
    }
  }
  return [...best.entries()].map(([i, b]) => ({ group: groups[i], ...b }));
}

/**
 * 14x2 (the coordinator's review of 14x on z14d-s4's stronghold, the owner's word "the fortress search should not take
 * so long, or fail"): frontier the eyes see that no seen way reaches (the bot under its floor beside it after the column's
 * climb, a hole it fell into: "nothing in sight leads on (2 frontier groups, 0 of them by a way seen, 6 cells the way
 * reaches)"). Where to go by the pathfinder's way (rock dug, blocks placed to climb, as a player gets there): a seen open
 * cell beside a cell of such a group, the nearest, a bigger group a little before a smaller (4 blocks for each doubling),
 * one where the body stands dry (walkCell: its floor seen too) before one seen only through a hole (3 blocks: the review's
 * crossing was seen through the holes the digs made, its floor not); with a lead (the pie chart's way, a unit vector
 * across), one that way up to LEAD_BLOCKS before (the final drill's second under rep went after a flooded part south for
 * 17 minutes, the room west); none within 1.5 of the feet, none `skip` says. Null when there is none. Pure.
 */
export function standBesideFrontier<G extends { keys: number[]; size: number }>(groups: readonly G[], decode: (k: number) => Vec3Like, stateAt: StateAt, here: Vec3Like, skip: (stand: Vec3Like) => boolean, lowAt?: LowAt, maxKeys = 400, lead?: { x: number; z: number } | null): { stand: Vec3Like; group: G; dry: boolean } | null {
  let best: { stand: Vec3Like; group: G; dry: boolean; score: number } | null = null;
  const seen = new Set<string>();
  for (const g of groups) {
    for (const k of g.keys.slice(0, maxKeys)) {
      const c = decode(k);
      for (const [dx, dy, dz] of BESIDE) {
        const s = { x: c.x + dx, y: c.y + dy, z: c.z + dz };
        const id = `${s.x},${s.y},${s.z}`;
        if (seen.has(id)) continue;
        seen.add(id);
        if (stateAt(s.x, s.y, s.z) !== FREE) continue;
        const dry = walkCell(stateAt, s.x, s.y, s.z, lowAt) === "dry";
        const d = Math.hypot(s.x + 0.5 - here.x, s.y - here.y, s.z + 0.5 - here.z);
        if (d < 1.5 || skip(s)) continue;
        const across = Math.hypot(s.x + 0.5 - here.x, s.z + 0.5 - here.z) || 1;
        const toLead = lead ? ((s.x + 0.5 - here.x) * lead.x + (s.z + 0.5 - here.z) * lead.z) / across : 0;
        const score = d - 4 * Math.log2(1 + g.size) + (dry ? 0 : HOLE_SEEN) - LEAD_BLOCKS * toLead;
        if (!best || score < best.score) best = { stand: s, group: g, dry, score };
      }
    }
  }
  return best ? { stand: best.stand, group: best.group, dry: best.dry } : null;
}

/** What a cell seen open but not stood in (its floor unseen) weighs more, in blocks; and the lead's way, at most. */
const HOLE_SEEN = 3;
export const LEAD_BLOCKS = 12;

/** The cells a frontier's cell is beside a stand by: beside its feet or head across, or over or under it. */
const BESIDE: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1],
  [1, -1, 0], [-1, -1, 0], [0, -1, 1], [0, -1, -1],
  [0, -2, 0], [0, 1, 0]
];

/**
 * 14x3 (the coordinator's review of 14x2: a miss ran the time cap after frontier off the stronghold, the sea over
 * z14d-s4's copy; a cave at y 16 beside 12e's): whether a frontier group is the stronghold's own: a block of it the eyes
 * have seen (`ownSolid`: the map's solid cell, a stronghold block) within 2 of one of its cells (a corridor's middle is 2
 * from its walls, floor and roof), `sample` of its cells looked at, spread over it. Pure.
 */
export function ownFrontier(keys: readonly number[], decode: (k: number) => Vec3Like, ownSolid: (x: number, y: number, z: number) => boolean, sample = 16): boolean {
  const step = Math.max(1, Math.floor(keys.length / sample));
  for (let i = 0; i < keys.length; i += step) {
    const c = decode(keys[i]);
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) if (ownSolid(c.x + dx, c.y + dy, c.z + dz)) return true;
  }
  return false;
}
