// Round mode11 (docs/phases/mode11.md): what hears a chest's lid, and the fewest blocks of wool that shut it off. The pure
// half of chestShield.ts; read that file's header for the case.
//
// The rules it plans with, each measured on a test server (chestShieldMode11.itest.ts; mode2's "chestWool" was the first):
//  - a sculk sensor hears a lid within 8 blocks of it (block to block), a calibrated one within 16;
//  - a sculk shrieker within 8 of a sensor that heard it shrieks (one that can call a warden: the world's own);
//  - a block of wool on the straight line between the middles of the two shuts either step off: the lid from the sensor, or
//    the sensor from the shrieker.
// So a chest is opened unheard when for every sensor that hears it one of the two holds: the line from each lid to the sensor
// is cut, or the line from the sensor to each shrieker in its reach is.
// A line is cut by a cell it passes clearly (not along an edge or through a corner): the game looks along lines a hair beside
// the middle one too.

export interface Cell {
  x: number;
  y: number;
  z: number;
}

/** How far a sculk sensor hears, and a shrieker a sensor: block to block. */
export const HEARS_BLOCKS = 8;
/** A calibrated sensor's reach. */
export const CALIBRATED_BLOCKS = 16;
/** A line passes a cell clearly when it runs through it this far inside its sides. */
const CLEAR = 0.02;

export interface Sensor extends Cell {
  /** How far it hears. */
  reach: number;
}

/** A sensor that hears a lid with a shrieker behind it: the lines still open on both sides of it. */
export interface Hears {
  sensor: Sensor;
  lids: Cell[];
  shriekers: Cell[];
}

export const keyOf = (c: Cell): string => `${c.x},${c.y},${c.z}`;
const within = (a: Cell, b: Cell, blocks: number): boolean => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2 <= blocks * blocks;

/** Whether the line between the middles of `from` and `to` passes `cell` clearly. Pure. */
export function passes(from: Cell, to: Cell, cell: Cell): boolean {
  let t0 = 0;
  let t1 = 1;
  for (const a of ["x", "y", "z"] as const) {
    const start = from[a] + 0.5;
    const d = to[a] - from[a];
    const lo = cell[a] + CLEAR;
    const hi = cell[a] + 1 - CLEAR;
    if (d === 0) {
      if (start < lo || start > hi) return false;
      continue;
    }
    const u = (lo - start) / d;
    const v = (hi - start) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t1 > t0;
}

/** The cells the line between two blocks passes clearly, the two themselves left out, from `from` on. Pure. */
export function lineCells(from: Cell, to: Cell): Cell[] {
  const out: Cell[] = [];
  const range = (a: number, b: number): number[] => Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => Math.min(a, b) + i);
  for (const x of range(from.x, to.x)) {
    for (const y of range(from.y, to.y)) {
      for (const z of range(from.z, to.z)) {
        const c = { x, y, z };
        if (keyOf(c) === keyOf(from) || keyOf(c) === keyOf(to)) continue;
        if (passes(from, to, c)) out.push(c);
      }
    }
  }
  const off = (c: Cell): number => (c.x - from.x) ** 2 + (c.y - from.y) ** 2 + (c.z - from.z) ** 2;
  return out.sort((a, b) => off(a) - off(b));
}

/** lineCells, each line reckoned once. */
function linesOnce(): (from: Cell, to: Cell) => Cell[] {
  const known = new Map<string, Cell[]>();
  return (from, to) => {
    const k = `${keyOf(from)}>${keyOf(to)}`;
    let got = known.get(k);
    if (!got) known.set(k, (got = lineCells(from, to)));
    return got;
  };
}

/** Who hears a lid of `lids` opened, with a shrieker that answers it: `wool` says which cells hold wool. Pure. */
export function whoHears(lids: readonly Cell[], sensors: readonly Sensor[], shriekers: readonly Cell[], wool: (c: Cell) => boolean, lines: (from: Cell, to: Cell) => Cell[] = lineCells): Hears[] {
  const open = (from: Cell, to: Cell): boolean => !lines(from, to).some(wool);
  const out: Hears[] = [];
  for (const sensor of sensors) {
    const heard = lids.filter((l) => within(l, sensor, sensor.reach) && open(l, sensor));
    if (heard.length === 0) continue;
    const answer = shriekers.filter((k) => within(k, sensor, HEARS_BLOCKS) && open(sensor, k));
    if (answer.length > 0) out.push({ sensor, lids: heard, shriekers: answer });
  }
  return out;
}

/**
 * Whether a block in `cell` shuts the way over a ladder: in one of the two cells over a climb cell. A body that crosses a
 * ladder's column from the side goes over the ladder's top, two high. At a city's chest the shield's own wool stood there,
 * and the walk to the next chest hopped against it until "no progress for 12 s". Pure.
 */
export function shutsLadder(cell: Cell, climbs: (c: Cell) => boolean): boolean {
  return climbs({ ...cell, y: cell.y - 1 }) || climbs({ ...cell, y: cell.y - 2 });
}

export interface Shield {
  /** The cells to set wool in, in the order found. */
  wool: Cell[];
  /** The sensors no wool the plan may set shuts off. */
  left: Hears[];
}

/**
 * The wool that shuts every sensor off (pure): again and again the cell that silences the most sensors by itself, then the
 * one that cuts the most of what is left on one side of a sensor, the nearest to `near` of equals; then every block that is
 * not needed after all is taken out again. `free` says whether wool can be set in a cell; it is asked from the best cell
 * down, so of few cells (it looks for a stand and a face in sight, which costs).
 */
export function shieldPlan(lids: readonly Cell[], sensors: readonly Sensor[], shriekers: readonly Cell[], isWool: (c: Cell) => boolean, free: (c: Cell) => boolean, near: Cell): Shield {
  let set: Cell[] = [];
  const lines = linesOnce();
  const wool = (more: readonly Cell[]) => {
    const keys = new Set(more.map(keyOf));
    return (c: Cell): boolean => keys.has(keyOf(c)) || isWool(c);
  };
  const off = (c: Cell): number => Math.hypot(c.x - near.x, c.y - near.y, c.z - near.z);
  let left = whoHears(lids, sensors, shriekers, wool(set), lines);
  while (left.length > 0) {
    // What each cell cuts: per sensor the share of its lids' lines and of its shriekers' lines.
    const cuts = new Map<string, { cell: Cell; score: number }>();
    for (const h of left) {
      const mine = new Map<string, { cell: Cell; lids: number; shriekers: number }>();
      const add = (from: Cell, to: Cell, side: "lids" | "shriekers"): void => {
        for (const cell of lines(from, to)) {
          const k = keyOf(cell);
          const m = mine.get(k) ?? { cell, lids: 0, shriekers: 0 };
          m[side] += 1;
          mine.set(k, m);
        }
      };
      for (const l of h.lids) add(l, h.sensor, "lids");
      for (const s of h.shriekers) add(h.sensor, s, "shriekers");
      for (const [k, m] of mine) {
        const share = Math.max(m.lids / h.lids.length, m.shriekers / h.shriekers.length);
        const c = cuts.get(k) ?? { cell: m.cell, score: 0 };
        // A sensor silenced outright counts more than any shares of others.
        c.score += share >= 1 ? 1 : share * 0.3;
        cuts.set(k, c);
      }
    }
    const best = [...cuts.values()].sort((a, b) => (Math.abs(a.score - b.score) > 1e-9 ? b.score - a.score : off(a.cell) - off(b.cell))).find((c) => free(c.cell));
    if (!best) break;
    set.push(best.cell);
    left = whoHears(lids, sensors, shriekers, wool(set), lines);
  }
  const heard = left.length;
  for (const c of [...set]) {
    const less = set.filter((s) => s !== c);
    if (whoHears(lids, sensors, shriekers, wool(less), lines).length <= heard) set = less;
  }
  return { wool: set, left };
}
