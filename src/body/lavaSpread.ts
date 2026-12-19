// clean1: written anew from a description of its behaviour (docs/phases/clean1.md).
//
// Which cells lava takes in its coming flow. A program that walks the body past lava asks, through a callback that
// names the block in any cell, which cells beside a cell of lava that lava takes next, and whether lava comes into a
// given cell. Lava goes sideways only while it stands on something it cannot fall into and has strength left; there
// it heads for the nearest place where it could fall further (up to two blocks beyond a neighbour, four in the
// Nether), and where no such place is that near it takes every free side. The callers were made and measured with the
// answers of the module this one replaces, so every answer is kept as it was, the odd ones too: a level given as a
// string, coordinates that float64 additions round, NaN and infinities.

import { Vec3 } from "vec3";
import { isLava, SIDES, type CellInfo, type Lookup } from "./lavaFlow";

type Cell = CellInfo | null | undefined;

/** Cells with an empty box that lava does not run into all the same. */
const NOT_FREE: ReadonlySet<string> = new Set(["water", "bubble_column", "nether_portal", "end_portal", "lava"]);

/** A step of SIDES, its index there and the index of the step straight back. */
interface Step {
  dir: Vec3;
  index: number;
  back: number;
}

const STEPS: readonly Step[] = SIDES.map((dir, index) => ({
  dir,
  index,
  back: SIDES.findIndex((e) => e.x === -dir.x && e.y === -dir.y && e.z === -dir.z),
}));

/** The level number of a cell: from its properties, else from its data; 0 when that reads as no finite number. */
export function lavaLevel(cell: CellInfo): number {
  let raw: unknown = cell.getProperties?.().level;
  if (raw == null) raw = cell.metadata;
  if (raw == null) raw = 0;
  const level = Number(raw);
  return Number.isFinite(level) ? level : 0;
}

/** Lava may take the cell: an empty box that holds no fluid, bubble column or portal. */
function isFree(c: Cell): boolean {
  return c != null && c.boundingBox === "empty" && !NOT_FREE.has(c.name);
}

/** A walk toward a fall may pass the cell: a free one, or lava that is no source. */
function isCrossable(c: Cell): boolean {
  return isFree(c) || (c != null && isLava(c) && lavaLevel(c) !== 0);
}

/** The cell at a position. */
type CellAt = (x: number, y: number, z: number) => Cell;

/** The lookup, asked once per position within one call: the walks cross the same cells again and again. */
function cellsOf(lookup: Lookup): CellAt {
  const known = new Map<number, Map<number, Map<number, Cell>>>();
  return (x, y, z) => {
    // A Map holds -0 and 0 as one key, but the lookup is given each coordinate as it was computed. Only the asked
    // cell itself can have a -0 (adding an offset, zero too, makes it 0), so that one goes to the lookup directly.
    if (Object.is(x, -0) || Object.is(y, -0) || Object.is(z, -0)) return lookup(new Vec3(x, y, z));
    let byY = known.get(x);
    if (byY === undefined) known.set(x, (byY = new Map()));
    let byZ = byY.get(y);
    if (byZ === undefined) byY.set(y, (byZ = new Map()));
    if (byZ.has(z)) return byZ.get(z);
    const c = lookup(new Vec3(x, y, z));
    byZ.set(z, c);
    return c;
  };
}

/** Lava at the position could fall further: the cell below is free or lava. */
function fallsFrom(cellAt: CellAt, x: number, y: number, z: number): boolean {
  // Every offset is added, zeros too, so a coordinate -0 is asked as 0.
  const below = cellAt(x + 0, y - 1, z + 0);
  return isFree(below) || isLava(below);
}

/** A neighbour lava may run into, and the ends of the walks from it of the length searched so far. */
interface Side {
  at: Vec3;
  free: boolean;
  ends: WalkEnd[];
}

/** Where a walk stands, and the index of the step it must not take next: back over its last one. */
interface WalkEnd {
  x: number;
  y: number;
  z: number;
  back: number;
}

/**
 * Lengthens the walks of a side by one step, never straight back, through crossable cells only. True when one of
 * them ends where lava could fall; otherwise the side keeps the new ends when `keep`.
 */
function walkOn(cellAt: CellAt, side: Side, keep: boolean): boolean {
  const next: WalkEnd[] = [];
  for (const end of side.ends) {
    for (const step of STEPS) {
      if (step.index === end.back) continue;
      // One float64 addition per coordinate and step, so rounding builds up as the walk goes.
      const x = end.x + step.dir.x;
      const y = end.y + step.dir.y;
      const z = end.z + step.dir.z;
      if (!isCrossable(cellAt(x, y, z))) continue;
      if (fallsFrom(cellAt, x, y, z)) return true;
      if (keep) next.push({ x, y, z, back: step.back });
    }
  }
  side.ends = next;
  return false;
}

/** The cells beside (x, y, z) that lava there takes in its coming flow, in the order of SIDES. */
function flowSides(cellAt: CellAt, x: number, y: number, z: number, dimension: string): Vec3[] {
  const here = cellAt(x, y, z);
  if (here == null || !isLava(here)) return [];
  const below = cellAt(x + 0, y - 1, z + 0);
  if (isFree(below)) return []; // it falls
  const level = lavaLevel(here);
  if (isLava(below) && level !== 0) return []; // running lava on lava; a source on lava runs
  const nether = dimension.includes("nether");
  const loss = nether ? 1 : 2; // strength lost per block
  const reach = nether ? 4 : 2; // blocks beyond a neighbour searched for a fall
  // The strength left after one block; lava of level 8 or more keeps 7, the loss not taken from it.
  const left = level >= 8 ? 7 : (level === 0 ? 8 : 8 - level) - loss;
  if (left <= 0) return [];

  const sides: Side[] = [];
  for (const step of STEPS) {
    const at = new Vec3(x + step.dir.x, y + step.dir.y, z + step.dir.z);
    const c = cellAt(at.x, at.y, at.z);
    if (!isCrossable(c)) continue;
    sides.push({ at, free: isFree(c), ends: [{ x: at.x, y: at.y, z: at.z, back: step.back }] });
  }
  if (sides.length === 0) return [];

  // All walks lengthen together, one step a round: the first round in which any side reaches a fall gives the
  // least count, and the sides that reach one in it are the sides of that count. Lava sides take part but are
  // never answered. With no fall within reach every side counts alike and the free ones are the answer.
  for (let round = 0; round <= reach; round++) {
    const nearest: Side[] = [];
    for (const side of sides) {
      const falls =
        round === 0 ? fallsFrom(cellAt, side.at.x, side.at.y, side.at.z) : walkOn(cellAt, side, round < reach);
      if (falls) nearest.push(side);
    }
    if (nearest.length > 0) return nearest.filter((s) => s.free).map((s) => s.at);
  }
  return sides.filter((s) => s.free).map((s) => s.at);
}

/**
 * The cells beside `cell` (east, west, south, north, at its height) that lava in `cell` takes in its coming flow,
 * in that order; a new array of new positions on every call.
 */
export function lavaSpreadsTo(lookup: Lookup, cell: Vec3, dimension: string): Vec3[] {
  return flowSides(cellsOf(lookup), cell.x, cell.y, cell.z, dimension);
}

/** Whether lava is in `cell`, over it, or comes into it from a cell beside it in its coming flow. */
export function lavaComesInto(lookup: Lookup, cell: Vec3, dimension: string): boolean {
  const cellAt = cellsOf(lookup);
  const { x, y, z } = cell;
  if (isLava(cellAt(x, y, z))) return true;
  if (isLava(cellAt(x + 0, y + 1, z + 0))) return true;
  for (const step of STEPS) {
    // The answer's cells are (cell + dir) + dir', two additions, so a rounded coordinate can miss `cell`.
    for (const q of flowSides(cellAt, x + step.dir.x, y + step.dir.y, z + step.dir.z, dimension)) {
      if (Math.abs(q.x - x) <= 0 && Math.abs(q.y - y) <= 0 && Math.abs(q.z - z) <= 0) return true;
    }
  }
  return false;
}
