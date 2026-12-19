import type { Vec3Like } from "../core/worldState";
import type { WriteEvent } from "./adminWorld";
import { formatBlockState, sameGround, type BlockState } from "./blockState";
import { stateAt } from "./schematic";
import type { Box, WorldReader } from "./worldApi";

/**
 * Round w8's check by code of what the planner placed in admin mode: every write the backend let
 * in (src/build/adminWorld.ts `onWrite`), in its order, and the world compared with it cell for
 * cell. `now()` is what the world should show (each write's schematic over the earlier ones, keeps
 * left out); `original()` is the world before the first write that touched a cell, which an undo of
 * everything has to bring back.
 */
export class WriteRecord {
  readonly writes: WriteEvent[] = [];

  add(write: WriteEvent): void {
    this.writes.push(write);
  }

  /** Every cell any write's box covers, with the state the world is to show now. */
  now(): Map<string, BlockState> {
    const want = new Map<string, BlockState>();
    for (const w of this.writes) {
      eachBoxCell(w.box, (p, x, y, z) => {
        if (w.keeps.some((k) => inside(k, p))) return;
        want.set(key(p), stateAt(w.target, x, y, z));
      });
    }
    return want;
  }

  /** Every cell any write's box covers, as it was before the first of them. */
  original(): Map<string, BlockState> {
    const was = new Map<string, BlockState>();
    for (const w of this.writes) {
      eachBoxCell(w.box, (p, x, y, z) => {
        if (!was.has(key(p))) was.set(key(p), stateAt(w.before, x, y, z));
      });
    }
    return was;
  }

  /** The cells whose state the writes changed, against the world before them. */
  changed(): string[] {
    const was = this.original();
    const out: string[] = [];
    for (const [k, s] of this.now()) if (formatBlockState(s) !== formatBlockState(was.get(k)!)) out.push(k);
    return out;
  }
}

export interface Comparison {
  cells: number;
  exact: number;
  /** Grass and dirt taken for each other: the game turns them by itself (a random tick), after the write. */
  ground: string[];
  /** Every other difference: what the check is for. */
  wrong: string[];
  /** Cells the reader has not loaded. */
  unknown: number;
}

/** The world (the reader) against what it is to show, every state whole. */
export function compareWorld(reader: WorldReader, want: Map<string, BlockState>): Comparison {
  const out: Comparison = { cells: want.size, exact: 0, ground: [], wrong: [], unknown: 0 };
  for (const [k, state] of want) {
    const [x, y, z] = k.split(",").map(Number) as [number, number, number];
    const have = reader.blockAt(x, y, z);
    if (!have) {
      out.unknown++;
      continue;
    }
    if (formatBlockState(have) === formatBlockState(state)) out.exact++;
    else if (have.name !== state.name && sameGround(have.name, state.name)) out.ground.push(`(${k}) want ${formatBlockState(state)}, have ${formatBlockState(have)}`);
    else out.wrong.push(`(${k}) want ${formatBlockState(state)}, have ${formatBlockState(have)}`);
  }
  return out;
}

export function describeComparison(c: Comparison): string {
  return `${c.exact} of ${c.cells} cells exact, ${c.ground.length} grass/dirt turned by the game, ${c.wrong.length} wrong, ${c.unknown} not loaded`;
}

const key = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;
const inside = (b: Box, p: Vec3Like): boolean => p.x >= b.min.x && p.x <= b.max.x && p.y >= b.min.y && p.y <= b.max.y && p.z >= b.min.z && p.z <= b.max.z;

function eachBoxCell(b: Box, fn: (p: Vec3Like, x: number, y: number, z: number) => void): void {
  for (let y = b.min.y; y <= b.max.y; y++) for (let z = b.min.z; z <= b.max.z; z++) for (let x = b.min.x; x <= b.max.x; x++) fn({ x, y, z }, x - b.min.x, y - b.min.y, z - b.min.z);
}
