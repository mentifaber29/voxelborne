// w11 (the village run of 2026-11-29, server 6): ground that is planned for a building or a road,
// kept clear of what an agent puts down for itself. A sub-agent that ended its part while it stood
// on the town hall's foundation put its leaving chest (stash.ts) beside itself, at (171, 62, 79):
// on the plot. After a restart the planner read that ground again, found "non-terrain block
// minecraft:chest occupies the ground" and failed the town hall. A player does not put his chest
// where the next wall goes.
//
// The registry is the process's, not a bot's: the agent that planned the settlement names its sites
// (src/build/packageTools.ts), and every agent of the process keeps to them, a gatherer without any
// build tool too. It holds columns (x, z), whatever the height. Only the leaving chest asks it
// today; the build's own blocks never do.
//
// site2 (the owner's word of 2026-12-10, after Dieter took the logs of the beach village's houses for a
// travel kit: "I thought buildings were locked"): the registry lived in the process alone, and a
// process started anew knew no building until a building task asked the planner again; a survival task
// never does. Now every change is also told to `store` (src/brain/memory/sitesFile.ts writes it into the
// world's sites.json), and a process that enters the world restores what was stored before its agents
// start (restoreKeepClear).
import type { Vec3Like } from "../core/worldState";

/** A planned site: the columns from min to max, both inclusive. */
export interface KeptSite {
  /** What is planned there, said in a refusal ("townhall"). */
  name: string;
  min: { x: number; z: number };
  max: { x: number; z: number };
  /**
   * w17: the building's own box, floor to roof: no walk digs or builds in it and no program mines
   * or places in it (guardedAt); a building is changed by its work packages and entered by its door.
   */
  guard?: { minY: number; maxY: number };
  /** w23: the guarded cells are a road's, not a building's (said so in a refusal). */
  road?: boolean;
  /** ct19: the guarded cells are a town wall's, from its foot to its top. */
  wall?: boolean;
  /**
   * site1: a building of its own (build_structure, no planner) that stands: nothing is gathered near it
   * (nearSite), and its ground is free again for a chest (keptClearAt does not hold it).
   */
  stands?: boolean;
  /**
   * site3 (the owner's word of 2026-12-10: "yes, lock own builds too"): the guarded box is an agent's own build
   * (build_structure), not a settlement's building: closed as one, from the build's start; said so in a refusal.
   */
  own?: boolean;
}

const sites = new Map<string, KeptSite[]>();

/**
 * mp1: a team may run in several processes (src/brain/spawn/workers.ts), and the registry is each
 * process's own. What an agent of this process names is therefore also told to `relay`, which the
 * team's processes set to pass it to each other; what another process named comes in through
 * keepClearFrom and is not passed on again.
 */
let relay: ((owner: string, list: KeptSite[]) => void) | null = null;

/** mp1: where this process's own changes are told besides; null ends it. */
export function relayKeepClear(to: ((owner: string, list: KeptSite[]) => void) | null): void {
  relay = to;
}

/**
 * site2: where every change is stored besides (the world's sites.json); null ends it. Set by the process that
 * entered the world (cli.ts), so the changes its workers relay to it are stored once, by it.
 */
let store: ((owner: string, list: KeptSite[]) => void) | null = null;

/** site2: the store of every change from now on; null: none (a test, an eval run). */
export function storeKeepClear(to: ((owner: string, list: KeptSite[]) => void) | null): void {
  store = to;
}

function put(owner: string, list: KeptSite[]): void {
  if (list.length === 0) sites.delete(owner);
  else sites.set(owner, list);
}

/** mp1: a change another process of the team made. */
export function keepClearFrom(owner: string, list: KeptSite[]): void {
  put(owner, list);
  try {
    store?.(owner, list);
  } catch {
    // the store tries again with the next change; the registry holds it meanwhile
  }
}

/** site2: what a process stored before, put back when it enters the world: neither stored again nor relayed. */
export function restoreKeepClear(entries: ReadonlyArray<{ owner: string; sites: KeptSite[] }>): void {
  for (const { owner, sites: list } of entries) put(owner, list);
}

/** site2: the sites one owner named, as they stand now (none: empty). */
export function keptBy(owner: string): KeptSite[] {
  return [...(sites.get(owner) ?? [])];
}

/** mp1: everything kept clear now, by owner: what a process that joins the team is told first. */
export function keptSites(): Array<{ owner: string; sites: KeptSite[] }> {
  return [...sites.entries()].map(([owner, list]) => ({ owner, sites: list }));
}

/** The sites of one owner (a plan's id), replacing those it named before; an empty list ends them. */
export function keepClear(owner: string, list: KeptSite[]): void {
  keepClearFrom(owner, list);
  try {
    relay?.(owner, list);
  } catch {
    // the other processes hear it with the next change
  }
}

/**
 * w17 (the owner, 2026-11-30: single blocks missing in finished houses, glass dug out to get
 * somewhere): the building whose own box holds the cell, or null. Its work packages build it (the
 * build hands' own clicks, which do not ask here); everything else keeps its hands off: the walk's
 * plan (builtGuard below), a program's mc.mine, mc.collect and mc.place (api.ts).
 */
export function guardedAt(p: { x: number; y: number; z: number }): string | null {
  return guardedSite(p)?.name ?? null;
}

/**
 * w23 (the owner, 2026-11-30: "the roads are all gone again"): the guarded site that holds the cell, a building's
 * box or a road's cells. A road is gravel on the ground, and mc.collect("gravel") takes the nearest gravel in
 * sight: the agents paved the next road with the last one (three roads of the village, 69 of their 150 cells left).
 */
export function guardedSite(p: { x: number; y: number; z: number }): KeptSite | null {
  const [fx, fy, fz] = [Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)];
  for (const list of sites.values()) {
    for (const s of list) {
      if (s.guard && fx >= s.min.x && fx <= s.max.x && fz >= s.min.z && fz <= s.max.z && fy >= s.guard.minY && fy <= s.guard.maxY) return s;
    }
  }
  return null;
}

/** Whether any building is named at all: a run with no settlement asks nothing more. */
export function buildingsGuarded(): boolean {
  for (const list of sites.values()) if (list.some((s) => s.guard)) return true;
  return false;
}

/** As many blocks' worth of way as says "not at all" to the walk's plan (nav.ts FORBIDDEN). */
const NOT_AT_ALL = 1000;

/**
 * The walk's plan breaks no block of a building's box and sets none in it: on the movements given,
 * once for a bot. With no building named the rules cost nothing and change nothing.
 */
export function holdWalksOffBuildings(movements: { exclusionAreasBreak?: Array<(b: { position?: { x: number; y: number; z: number } }) => number>; exclusionAreasPlace?: Array<(b: { position?: { x: number; y: number; z: number } }) => number> }): void {
  const rule = (b: { position?: { x: number; y: number; z: number } }): number => (sites.size > 0 && b.position && guardedAt(b.position) ? NOT_AT_ALL : 0);
  movements.exclusionAreasBreak?.push(rule);
  movements.exclusionAreasPlace?.push(rule);
}

/** What is planned on the column of (x, z), or null when the ground is free. */
export function keptClearAt(x: number, z: number): string | null {
  const [fx, fz] = [Math.floor(x), Math.floor(z)];
  for (const list of sites.values()) {
    for (const s of list) if (!s.guard && !s.stands && fx >= s.min.x && fx <= s.max.x && fz >= s.min.z && fz <= s.max.z) return s.name;
  }
  return null;
}

/**
 * The nearest column to `feet` that no site holds and that has `margin` free columns towards the
 * sites round it, within `reach` blocks, or null. For a bot that stands on a site and has to put
 * something down: where it steps off first.
 */
export function nearestClear(feet: Vec3Like, reach = 16, margin = 2): { x: number; z: number } | null {
  const [fx, fz] = [Math.floor(feet.x), Math.floor(feet.z)];
  let best: { x: number; z: number; d: number } | null = null;
  const free = (x: number, z: number): boolean => {
    for (let dx = -margin; dx <= margin; dx++) for (let dz = -margin; dz <= margin; dz++) if (keptClearAt(x + dx, z + dz) !== null) return false;
    return true;
  };
  for (let dx = -reach; dx <= reach; dx++) {
    for (let dz = -reach; dz <= reach; dz++) {
      const d = Math.hypot(dx, dz);
      if (d > reach || (best !== null && d >= best.d)) continue;
      if (free(fx + dx, fz + dz)) best = { x: fx + dx, z: fz + dz, d };
    }
  }
  return best ? { x: best.x, z: best.z } : null;
}

/** site1: whether anything is planned or built at all: a process with no site asks nothing more. */
export function sitesKnown(): boolean {
  return sites.size > 0;
}

/**
 * site1 (the owner's rule, 2026-12-08: "no gathering of raw materials near the building site"): the site whose
 * ground the column (x, z) lies on or within `margin` columns of, whatever the height, or null. Every site counts: a
 * planned plot, a building's box, a road, a wall, a building that stands. The beach village's builders took their
 * sand and sandstone from between their own plots (siteRules.ts).
 */
export function nearSite(x: number, z: number, margin: number): KeptSite | null {
  const [fx, fz] = [Math.floor(x), Math.floor(z)];
  for (const list of sites.values()) {
    for (const s of list) if (fx >= s.min.x - margin && fx <= s.max.x + margin && fz >= s.min.z - margin && fz <= s.max.z + margin) return s;
  }
  return null;
}
