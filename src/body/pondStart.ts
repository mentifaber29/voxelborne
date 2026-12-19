// Round old5b (docs/phases/old5b.md; old5's open point 1, taken with its recommendation by the owner's standing word; 12e's
// open points 2 and 4). stronghold12e.itest's surface part on the seed's real stronghold: the eyes' lines crossed at (3680,
// 11376) and the start's staircase column (3684, 11380) lies in the shallows of a lake's east shore (old5b's probe of the
// tests' world: its water's top at 62, 3 deep over the column, 10 and more 20 west of it, the dry ground 12 east between it
// and another water). The stair at the column stopped there again and again ("every direction is blocked here: north:
// water at (3684, 62, 11379); south: ..."; old5's sh1: 53 times, 1,535 s, not found), at each of the start's four 2 by 2
// spots, and the search ended there: the surface part was never green on this stronghold (12e: "a real way through water ...
// is not built"). A player does not dig a stair down through a lake's bed: he starts on the dry ground beside it and digs
// under the water to the column. Now (pondStartKnobs.on): the start's column (or a cell round it) with water over its bed at
// the surface, the way down begins on the dry ground nearest the column within POND_STAND_MAX (its shaft with no water beside
// it down to the tunnel's height), and goes down there and under the bed to the column, POND_UNDER_BED under the lowest bed on
// the way (swim.ts digTunnel, goTo's way "tunnel", as mon1's way down outside an ocean monument goes on below its sea bed).
// From the column the scan as ever. With no such dry ground (the column far out in a lake or the sea), the stair at the
// column as before. The knob off is the line.
// This file is the pure half (the plan); strongholdSearch.ts (downFromDry) acts.
import { Vec3 } from "vec3";
import { holdsWater } from "./breathing";

export const pondStartKnobs = { on: (process.env.STRONGHOLD_POND ?? "on").trim().toLowerCase() !== "off" };

/** The dry stand is looked for this far from the column (side to side). */
export const POND_STAND_MAX = 16;
/** The tunnel to the column this far under the lowest bed round it. */
export const POND_UNDER_BED = 4;
/** A shaft cell this near (side to side) to water is no shaft: the tunnel never digs next to water. */
const SHAFT_CLEAR = 1;
/** The ground looked for from this far over the given height down. */
const GROUND_OVER = 12;

type BlockAt = (p: Vec3) => { name: string; boundingBox: string; getProperties?: () => Record<string, unknown> } | null;
interface XZ {
  x: number;
  z: number;
}

export interface PondWay {
  /** The dry stand's feet cell: the way down begins here. */
  stand: Vec3;
  /** The tunnel's feet y at the column. */
  y: number;
  /** The lowest bed under water round the column. */
  bed: number;
}

/** The y of the bed under water in a column, looking down from `fromY` past air: null when there is no water over the ground. */
function bedUnderWater(blockAt: BlockAt, x: number, z: number, fromY: number): number | null {
  let wet = false;
  for (let y = Math.floor(fromY); y > fromY - 64; y--) {
    const b = blockAt(new Vec3(x, y, z));
    if (!b) return null;
    if (holdsWater(b as never)) {
      wet = true;
      continue;
    }
    if (b.boundingBox === "block") return wet ? y : null;
  }
  return null;
}

/** The lowest bed under water in the start's column and the cells round it (3 by 3), or null when none has water over it. Pure. */
export function pondBed(blockAt: BlockAt, column: XZ, fromY: number): number | null {
  let low: number | null = null;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const bed = bedUnderWater(blockAt, column.x + dx, column.z + dz, fromY);
      if (bed !== null && (low === null || bed < low)) low = bed;
    }
  }
  return low;
}

/** The feet cell on the ground in a column (the first block down from `fromY` with air for the body over it), or null. */
function groundFeet(blockAt: BlockAt, x: number, z: number, fromY: number, lowY: number): Vec3 | null {
  for (let y = Math.floor(fromY); y > lowY; y--) {
    const b = blockAt(new Vec3(x, y, z));
    if (!b) return null;
    if (holdsWater(b as never)) return null;
    if (b.boundingBox !== "block") continue;
    // A tree's crown or trunk is no ground to dig down from.
    if (/(_leaves|_log|_wood|_stem)$/.test(b.name)) return null;
    const feet = blockAt(new Vec3(x, y + 1, z));
    const head = blockAt(new Vec3(x, y + 2, z));
    if (!feet || !head || feet.boundingBox === "block" || head.boundingBox === "block" || holdsWater(feet as never) || holdsWater(head as never)) return null;
    return new Vec3(x, y + 1, z);
  }
  return null;
}

/** Whether the shaft from the feet down to `toY` has no water within SHAFT_CLEAR side to side (nor over the head). */
function shaftDry(blockAt: BlockAt, feet: Vec3, toY: number): boolean {
  for (let dx = -SHAFT_CLEAR; dx <= SHAFT_CLEAR; dx++) {
    for (let dz = -SHAFT_CLEAR; dz <= SHAFT_CLEAR; dz++) {
      for (let y = feet.y + 1; y >= toY - 1; y--) {
        const b = blockAt(new Vec3(feet.x + dx, y, feet.z + dz));
        if (!b || holdsWater(b as never)) return false;
      }
    }
  }
  return true;
}

/** The lowest bed under water along the way from the stand to the column (the cells within 1 of the line), or null. */
function lineBed(blockAt: BlockAt, stand: XZ, column: XZ, fromY: number): number | null {
  const n = Math.ceil(Math.hypot(column.x - stand.x, column.z - stand.z) * 2);
  let low: number | null = null;
  const seen = new Set<string>();
  for (let i = 0; i <= n; i++) {
    const cx = stand.x + ((column.x - stand.x) * i) / Math.max(n, 1);
    const cz = stand.z + ((column.z - stand.z) * i) / Math.max(n, 1);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const x = Math.round(cx) + dx;
        const z = Math.round(cz) + dz;
        const k = `${x},${z}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const bed = bedUnderWater(blockAt, x, z, fromY);
        if (bed !== null && (low === null || bed < low)) low = bed;
      }
    }
  }
  return low;
}

/**
 * The way down for a start's column under water (pure): the dry stand nearest the column within POND_STAND_MAX (ties: the
 * nearer `from`), its shaft dry down to the tunnel's height, and that height (POND_UNDER_BED under the lowest bed on the way
 * from the stand to the column, never under `lowest`). Null when the column has no water over it, when `from` is not over
 * its bed (below the ground already: the walk at its own level, as ever), or when no such stand is there.
 */
export function pondWay(blockAt: BlockAt, column: XZ, from: XZ & { y: number }, lowest = -56): PondWay | null {
  const fromY = Math.max(Math.floor(from.y), 62) + 2;
  const bed = pondBed(blockAt, column, fromY);
  if (bed === null || from.y < bed + 1) return null;
  const cells: Array<{ x: number; z: number; d: number; f: number }> = [];
  for (let dx = -POND_STAND_MAX; dx <= POND_STAND_MAX; dx++) {
    for (let dz = -POND_STAND_MAX; dz <= POND_STAND_MAX; dz++) {
      const d = Math.hypot(dx, dz);
      if (d < 2 || d > POND_STAND_MAX) continue;
      const x = column.x + dx;
      const z = column.z + dz;
      cells.push({ x, z, d, f: Math.hypot(x + 0.5 - from.x, z + 0.5 - from.z) });
    }
  }
  cells.sort((a, b) => a.d - b.d || a.f - b.f);
  for (const c of cells) {
    const feet = groundFeet(blockAt, c.x, c.z, fromY + GROUND_OVER, bed - POND_UNDER_BED);
    if (!feet) continue;
    const y = Math.max(lowest, (lineBed(blockAt, c, column, fromY) ?? bed) - POND_UNDER_BED);
    if (feet.y <= y + 1) continue;
    if (shaftDry(blockAt, feet, y)) return { stand: feet, y, bed };
  }
  return null;
}
