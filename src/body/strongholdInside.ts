// 15j (z15i-s11, line 20e3637f, 248.86 min: "cracked_stone_bricks in sight at (-13979, -8, -2510)", the start's roof seen
// through a hole in the floor of an open cave over and beside the stronghold; from then on its explorer counted as in it,
// walked the cave for nine minutes, "(-13990, -6, -2499) gone to 2 times with nothing new seen from it (7120 unseen
// cells)", down to y -54, fought its mobs and died there to a warden at 257.8 min, never once on the stronghold's floor;
// the portal room 48 east of the start). The owner, 2026-12-01 (translated): once it has found the
// stronghold it must enter it, "build/dig in so that he stands on bricks as the floor in there"; "When there are no bricks
// under his feet he is NOT in the stronghold. He must know that, and always go back to where he came upon the stronghold."
//
// The owner: "He has entered it when there are bricks under him and over him"; standing or building along its roof is
// not in it. Also: the rule a guide, not strict: short steps off its floor (a stair, a small cave's gap) are
// no matter (strongholdSearch.ts OFF_FLOOR_MS).
//
// Pure: whether a cell is in the stronghold. Its floor under the feet (one of its floor blocks, through water or a step of
// air down to FLOOR_DOWN), and its ceiling over the head: the first block over it within ROOF_UP one of its shell (a
// corridor's roof 3 over the feet, the portal room's 6, a tall library's 9, its balcony's planks and chandelier's fence).
// 14x3's `ownFrontier` took a cave that touches its blocks for its own; z15i-s11's cave lay on its roof: there bricks are
// under the feet and the cave's rock, or nothing, over the head: not in it.
import type { Vec3Like } from "../core/worldState";
import { STRONGHOLD_BLOCKS } from "./strongholdPlan";

/**
 * A stronghold's floors (the blocks of its pieces, read on z15i-s11's stronghold: 23,130 blocks of it on server 3, the
 * fixture's box): its bricks of every kind, the spiral's and stairs' slabs and steps (smooth_stone_slab, stone_brick_slab,
 * stone_brick_stairs, cobblestone_stairs), the frames, and the library's balcony (oak_planks, under its ceiling of bricks
 * only: a mineshaft's planks are not its). No cobblestone: none in its pieces there (the 443 in the box are a dungeon's
 * and caves'), and the bot's own scaffold is cobblestone (the drill's first rep stood on one in the spiral's middle).
 */
export const STRONGHOLD_FLOORS: ReadonlySet<string> = new Set([...[...STRONGHOLD_BLOCKS].filter((n) => !/bars|door/.test(n)), "cobblestone_stairs", "oak_planks"]);

/** Its ceiling over a cell: its blocks, the library's balcony (planks) and chandelier (fence), a ladder on its wall (not cobblestone: a pillar's). */
export const STRONGHOLD_SHELL: ReadonlySet<string> = new Set([...STRONGHOLD_BLOCKS, "cobblestone_stairs", "oak_planks", "oak_fence", "ladder"]);

/** The ceiling over the library's balcony: its bricks (planks over planks are a mineshaft's). */
const BRICK_SHELL: ReadonlySet<string> = new Set([...STRONGHOLD_BLOCKS, "cobblestone_stairs"]);
const shellOver = (floor: string): ReadonlySet<string> => (floor === "oak_planks" ? BRICK_SHELL : STRONGHOLD_SHELL);

/** A cell as the test reads it: its block's name and whether the body passes through it (air, water, a torch, a cobweb); null unknown (unseen). */
export type InsideCell = (x: number, y: number, z: number) => { name: string; open: boolean } | null;

/** How far under the feet its floor may be (a swimmer over a flooded corridor's floor, the top cell of a corridor). */
export const FLOOR_DOWN = 3;
/** How far over the feet its roof may be (a tall library's ceiling is 9 over its floor's feet). */
export const ROOF_UP = 10;

/**
 * The floor's block under a cell (its own block for a low one the feet stand in); false when air FLOOR_DOWN down, null
 * unknown (unseen, or deeper water: a swimmer over a flooded room's floor).
 */
export function floorOf(cellAt: InsideCell, x: number, y: number, z: number): string | false | null {
  const feet = cellAt(x, y, z);
  if (!feet) return null;
  if (!feet.open) return feet.name;
  let wet = /water/.test(feet.name);
  for (let d = 1; d <= FLOOR_DOWN; d++) {
    const c = cellAt(x, y - d, z);
    if (!c) return null;
    if (!c.open) return c.name;
    if (/water/.test(c.name)) wet = true;
  }
  return wet ? null : false;
}

/** The floor's block under a cell, or null when none or unknown within FLOOR_DOWN. */
export function floorUnder(cellAt: InsideCell, x: number, y: number, z: number): string | null {
  const f = floorOf(cellAt, x, y, z);
  return typeof f === "string" ? f : null;
}

/** Whether the first block over the head within ROOF_UP is of its shell; null when a cell on the way is unknown (unseen). */
export function roofOver(cellAt: InsideCell, x: number, y: number, z: number, shell: ReadonlySet<string> = STRONGHOLD_SHELL): boolean | null {
  for (let u = 1; u <= ROOF_UP; u++) {
    const c = cellAt(x, y + u, z);
    if (!c) return null;
    if (!c.open) return shell.has(c.name);
  }
  return false;
}

/** Whether the floor under a cell is one of its floors. */
export function onItsFloor(cellAt: InsideCell, x: number, y: number, z: number): boolean {
  const floor = floorUnder(cellAt, x, y, z);
  return floor !== null && STRONGHOLD_FLOORS.has(floor);
}

/**
 * Whether a cell (the feet's) is in the stronghold: its floor under the feet and its ceiling over the head. Over a cell the
 * eyes have not seen up to the ceiling (the map's far end of a corridor), a cell beside it at its height, open, under its
 * ceiling seen, stands for it. Pure.
 */
export function insideStand(cellAt: InsideCell, x: number, y: number, z: number): boolean {
  const floor = floorUnder(cellAt, x, y, z);
  if (!floor || !STRONGHOLD_FLOORS.has(floor)) return false;
  const shell = shellOver(floor);
  const roof = roofOver(cellAt, x, y, z, shell);
  if (roof !== null) return roof;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if ((dx || dz) && cellAt(x + dx, y, z + dz)?.open && roofOver(cellAt, x + dx, y, z + dz, shell) === true) return true;
    }
  }
  return false;
}

/**
 * The map's reading for the explorer (what the eyes have seen, not all): a cell is its own unless what was seen says
 * otherwise (a floor not of it, open FLOOR_DOWN down, the cave's rock or open space over the head), and one of the two
 * is seen to be its: its floor under, or its ceiling over (its own, or a cell's beside at its height). A flooded corridor's
 * floor under deep water, or the far end of a corridor whose ceiling the eyes have not reached, is its own so; a cave on its
 * roof (its rock seen over the head), or one beside it (its floor stone), is not. 14x's under drill with the owner's test
 * on the map's cells (both seen): 0 of its frontier groups left in z14d-s4's half-flooded stronghold near its portal room,
 * "nothing in sight leads on" after 844 s. The bot's own reading stays the owner's test (insideNear). Pure.
 */
export function ownCell(cellAt: InsideCell, x: number, y: number, z: number): boolean {
  const floor = floorOf(cellAt, x, y, z);
  if (floor === false || (typeof floor === "string" && !STRONGHOLD_FLOORS.has(floor))) return false;
  const shell = typeof floor === "string" ? shellOver(floor) : STRONGHOLD_SHELL;
  let roof = roofOver(cellAt, x, y, z, shell);
  if (roof === false) return false;
  if (roof === null) {
    for (let dx = -1; dx <= 1 && roof === null; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if ((dx || dz) && cellAt(x + dx, y, z + dz)?.open && roofOver(cellAt, x + dx, y, z + dz, shell) === true) {
          roof = true;
          break;
        }
      }
    }
  }
  return typeof floor === "string" || roof === true;
}

/** Where the bot stands as the owner's test reads it: in it (its floor and its ceiling), on its roof (its floor's blocks under the feet, no ceiling of it over the head), or neither. Pure. */
export function standKind(cellAt: InsideCell, x: number, y: number, z: number): "inside" | "roof" | "off" {
  const floor = floorUnder(cellAt, x, y, z);
  if (!floor || !STRONGHOLD_FLOORS.has(floor)) return "off";
  return roofOver(cellAt, x, y, z, shellOver(floor)) === true ? "inside" : "roof";
}

/**
 * The bot in it: its feet's cell, or one beside it at their height (a doorway's edge, its own scaffold in the spiral's
 * middle, the step off a hole it came in by); that cell, or null. Pure.
 */
export function insideNear(cellAt: InsideCell, feet: Vec3Like): Vec3Like | null {
  if (insideStand(cellAt, feet.x, feet.y, feet.z)) return { x: feet.x, y: feet.y, z: feet.z };
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if ((dx || dz) && cellAt(feet.x + dx, feet.y, feet.z + dz)?.open && insideStand(cellAt, feet.x + dx, feet.y, feet.z + dz)) return { x: feet.x + dx, y: feet.y, z: feet.z + dz };
    }
  }
  return null;
}

/** Whether the bot is in it (insideNear). Pure. */
export function botInside(cellAt: InsideCell, feet: Vec3Like): boolean {
  return insideNear(cellAt, feet) !== null;
}

const N6: ReadonlyArray<readonly [number, number, number]> = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/**
 * The frontier cells (by key) that are the stronghold's own, inside: an open cell beside one (seen) is in it. A cave's
 * frontier that touches its blocks is not (14x3's ownFrontier). `inside` is asked once per cell. Pure.
 */
export function insideFrontier(keys: readonly number[], decode: (k: number) => Vec3Like, openAt: (x: number, y: number, z: number) => boolean, inside: (x: number, y: number, z: number) => boolean): number[] {
  const out: number[] = [];
  for (const k of keys) {
    const c = decode(k);
    if (N6.some(([dx, dy, dz]) => openAt(c.x + dx, c.y + dy, c.z + dz) && inside(c.x + dx, c.y + dy, c.z + dz))) out.push(k);
  }
  return out;
}

/**
 * 16e (14x's under drill on z14d-s4's stronghold, 15j's open point 1: the way in from under the five-way crossing's floor
 * broke 23 to 31 of its floor's, wall's and ledge's bricks before a stand in it came in sight, 33 to 37 s; the owner,
 * 2026-12-01, asked whether to climb up through its first hole instead: "Yes, through the first hole"; docs/phases/16e.md): the
 * hole the way in from below has opened onto its inside, to climb up through as climbIn climbs through its floor over the
 * head. A cell the way in dug (`dug`, with what it was) that was one of its floors (its bricks, slabs, steps), open now,
 * over the feet (from the head's height up to HOLE_UP over the feet, within HOLE_SIDE across), with its own room over it:
 * the cell over it air and not dug by the way in (its wall's bricks dug in a column are no room of it), and over that its
 * ceiling, or what the eyes have not seen yet (never the cave's rock or open space: roofOver false). The nearest to the
 * feet's column first, then the lowest; `left` skips holes given up. `stand` is where the feet go to climb: in the hole's
 * column with the hole over the head or at the head's height, the feet no lower than now. Pure; null when there is none.
 */
export function holeInto(cellAt: InsideCell, dug: ReadonlyArray<Vec3Like & { name: string }>, feet: Vec3Like, left: (hole: Vec3Like) => boolean = () => false): { hole: Vec3Like; name: string; stand: Vec3Like } | null {
  const isDug = (x: number, y: number, z: number): boolean => dug.some((d) => d.x === x && d.y === y && d.z === z);
  let best: { hole: Vec3Like; name: string; stand: Vec3Like; score: number } | null = null;
  for (const d of dug) {
    if (!STRONGHOLD_FLOORS.has(d.name)) continue;
    if (d.y < feet.y + 1 || d.y > feet.y + HOLE_UP || Math.abs(d.x - feet.x) > HOLE_SIDE || Math.abs(d.z - feet.z) > HOLE_SIDE) continue;
    if (left(d)) continue;
    if (!cellAt(d.x, d.y, d.z)?.open) continue;
    const over = cellAt(d.x, d.y + 1, d.z);
    if (!over?.open || !/^(cave_)?air$/.test(over.name) || isDug(d.x, d.y + 1, d.z)) continue;
    if (roofOver(cellAt, d.x, d.y, d.z) === false) continue;
    const score = Math.hypot(d.x - feet.x, d.z - feet.z) + (d.y - feet.y) * 0.1;
    if (!best || score < best.score) best = { hole: { x: d.x, y: d.y, z: d.z }, name: d.name, stand: { x: d.x, y: Math.max(feet.y, d.y - 2), z: d.z }, score };
  }
  return best ? { hole: best.hole, name: best.name, stand: best.stand } : null;
}

/** 16e: how far over the feet a hole the way in dug may be to climb up through (the way in digs up to 3 over them), and across. */
export const HOLE_UP = 3;
export const HOLE_SIDE = 4;
