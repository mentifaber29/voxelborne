// Open space, as the eyes see it (5v). A player looking for a fortress keeps to the open caverns:
// from there they see far, and a fortress's bridges and halls stand in such caverns. 5p's reading of
// r1's runs found the bot's eyes in tunnels 70 and 96 % of the time, where nothing is seen. This file
// measures how open the bot's own place is (rays from the eyes: how far each gets), keeps a memory of
// what the eyes have seen in a search (the floors, the lava, the walls, the free space they looked
// through), and from that memory judges how open a floor seen far off is and which seen floors form
// an open area. Only what was in sight: the rays stop where the eyes' do (lava and full blocks hide
// what is behind them), and nothing comes from chunks the eyes have not looked into.
import type { Bot } from "mineflayer";
import type { Vec3Like } from "../core/worldState";
import { cellInfo, eyePosition, type SeenCell } from "./sight";

export type OpenClass = "open" | "between" | "tunnel";

export interface Openness {
  /** Shares of the rays that got 16 and 32 blocks before a block hid what was behind it. */
  share16: number;
  share32: number;
  /** The median ray's length, in blocks. */
  median: number;
  /** 5p's classes: "tunnel" fewer than 10 % of the rays reach 16, "open" 20 % or more reach 32. */
  cls: OpenClass;
}

/** 5p's thresholds (docs/phases/5p.md section 1), so the record compares with its reading of r1's runs. */
export function opennessClass(share16: number, share32: number): OpenClass {
  if (share16 < 0.1) return "tunnel";
  if (share32 >= 0.2) return "open";
  return "between";
}

/**
 * How open the bot's place is: `rays` rays from the eyes all round (a Fibonacci sphere), each to the
 * first block that hides what is behind it (a full block or lava; fences, plants, fire and glass let
 * the eyes through), at most `reach`. A cell the client has not loaded ends a ray where it is.
 */
export function eyeOpenness(bot: Bot, rays = 600, reach = 48): Openness {
  const eye = eyePosition(bot);
  const lengths = new Float32Array(rays);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < rays; i++) {
    const dy = 1 - (2 * (i + 0.5)) / rays;
    const r = Math.sqrt(1 - dy * dy);
    const theta = golden * i;
    lengths[i] = rayLength(bot, eye, Math.cos(theta) * r, dy, Math.sin(theta) * r, reach);
  }
  let n16 = 0;
  let n32 = 0;
  for (const l of lengths) {
    if (l >= 16) n16++;
    if (l >= 32) n32++;
  }
  const sorted = Array.from(lengths).sort((a, b) => a - b);
  const share16 = n16 / rays;
  const share32 = n32 / rays;
  return { share16, share32, median: sorted[Math.floor(rays / 2)] ?? 0, cls: opennessClass(share16, share32) };
}

/** How far one ray from `eye` gets before a block hides what is behind it (Amanatides and Woo). */
function rayLength(bot: Bot, eye: Vec3Like, dx: number, dy: number, dz: number, reach: number): number {
  let x = Math.floor(eye.x);
  let y = Math.floor(eye.y);
  let z = Math.floor(eye.z);
  const stepX = dx > 0 ? 1 : -1;
  const stepY = dy > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;
  const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
  let tMaxX = dx !== 0 ? (dx > 0 ? x + 1 - eye.x : eye.x - x) * tDeltaX : Infinity;
  let tMaxY = dy !== 0 ? (dy > 0 ? y + 1 - eye.y : eye.y - y) * tDeltaY : Infinity;
  let tMaxZ = dz !== 0 ? (dz > 0 ? z + 1 - eye.z : eye.z - z) * tDeltaZ : Infinity;
  let t = 0;
  while (t < reach) {
    const info = cellInfo(bot, x, y, z);
    if (!info || info.full) return t;
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX;
      t = tMaxX;
      tMaxX += tDeltaX;
    } else if (tMaxY < tMaxZ) {
      y += stepY;
      t = tMaxY;
      tMaxY += tDeltaY;
    } else {
      z += stepZ;
      t = tMaxZ;
      tMaxZ += tDeltaZ;
    }
  }
  return reach;
}

/** What the eyes saw of one column (x, z): the highest floor, lava, a wall's side. */
export interface SeenColumn {
  /** The highest cell to stand in seen over a floor (the floor block's y + 1). */
  floor?: number;
  /** Lava's surface seen in this column (its block's y). */
  lava?: number;
  /** The highest block seen from the side only (a wall, a cliff). */
  wall?: number;
}

/** The free space's cells, 4 blocks a side. */
const VOXEL = 4;
const vkey = (x: number, y: number, z: number): number => ((Math.floor(x / VOXEL) + 16384) * 32768 + (Math.floor(z / VOXEL) + 16384)) * 128 + (Math.floor(y / VOXEL) + 32);
const ckey = (x: number, z: number): number => (x + 1_000_000) * 2_000_003 + (z + 1_000_000);

/**
 * A search's memory of what its eyes have seen: the columns' floors, lava and walls (for the sketch
 * and for what lies between two places), and the free space the eyes looked through (for how open a
 * place seen far off is). Fed by each look round of the search; bounded (the oldest columns go first).
 */
export class SeenSpace {
  readonly columns = new Map<number, SeenColumn & { x: number; z: number }>();
  /** Free-space cells looked through, with how often. */
  private readonly free = new Map<number, number>();
  /** Cells of 4 a side the eyes found something solid in. */
  private readonly solid = new Set<number>();
  private openCache = new Map<number, number>();
  /** 9a: the columns and the cells of 4 kept at most (the oldest go first): a search's memory now lasts its whole stay in the Nether. */
  constructor(
    private readonly maxColumns = 400_000,
    private readonly maxCells = 1_000_000
  ) {}

  /**
   * Takes in one look round: the cells the eyes saw from `eye` (sight.ts visibleSurface), and the free
   * space the eyes look through, by `rays` rays of its own all round to `reach` (the rays that meet
   * nothing in the fog count too: a cavern's far side beyond the fog is open space).
   */
  add(bot: Bot, eye: Vec3Like, cells: Iterable<SeenCell>, reach = 80, rays = 3000): void {
    this.openCache = new Map();
    const states = bot.registry.blocksByStateId as Record<number, { name: string } | undefined>;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < rays; i++) {
      const dy = 1 - (2 * (i + 0.5)) / rays;
      const r = Math.sqrt(1 - dy * dy);
      this.lookThrough(bot, eye, Math.cos(golden * i) * r, dy, Math.sin(golden * i) * r, reach);
    }
    for (const cell of cells) {
      const name = states[cell.stateId]?.name;
      if (!name) continue;
      const info = cellInfo(bot, cell.x, cell.y, cell.z);
      // The column: lava, a floor whose top the eyes see (room for the body over it), or a wall's side.
      const key = ckey(cell.x, cell.z);
      let column = this.columns.get(key);
      if (!column) {
        if (this.columns.size >= this.maxColumns) {
          const oldest = this.columns.keys().next().value;
          if (oldest !== undefined) this.columns.delete(oldest);
        }
        column = { x: cell.x, z: cell.z };
        this.columns.set(key, column);
      }
      if (name === "lava") {
        column.lava = Math.max(column.lava ?? -Infinity, cell.y);
        continue;
      }
      if (!info?.full) continue;
      const above = cellInfo(bot, cell.x, cell.y + 1, cell.z);
      const head = cellInfo(bot, cell.x, cell.y + 2, cell.z);
      const topSeen = eye.y > cell.y + 1 && above !== null && !above.full && above.name !== "lava" && head !== null && !head.full;
      if (topSeen) column.floor = Math.max(column.floor ?? -Infinity, cell.y + 1);
      else column.wall = Math.max(column.wall ?? -Infinity, cell.y);
    }
  }

  /** Marks the free space along one ray from the eyes, in cells of 4, up to the first block that hides what is behind it. */
  private lookThrough(bot: Bot, eye: Vec3Like, dx: number, dy: number, dz: number, reach: number): void {
    let x = Math.floor(eye.x);
    let y = Math.floor(eye.y);
    let z = Math.floor(eye.z);
    const stepX = dx > 0 ? 1 : -1;
    const stepY = dy > 0 ? 1 : -1;
    const stepZ = dz > 0 ? 1 : -1;
    const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
    const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    let tMaxX = dx !== 0 ? (dx > 0 ? x + 1 - eye.x : eye.x - x) * tDeltaX : Infinity;
    let tMaxY = dy !== 0 ? (dy > 0 ? y + 1 - eye.y : eye.y - y) * tDeltaY : Infinity;
    let tMaxZ = dz !== 0 ? (dz > 0 ? z + 1 - eye.z : eye.z - z) * tDeltaZ : Infinity;
    let t = 0;
    let last = -1;
    let pending = -1;
    while (t < reach) {
      const info = cellInfo(bot, x, y, z);
      if (!info) return;
      const k = vkey(x, y, z);
      if (info.full) {
        // The cell of 4 that holds the block is not free (its free part stays as other rays found it).
        if (!this.solid.has(k)) {
          this.solid.add(k);
          if (this.solid.size > this.maxCells) this.solid.delete(this.solid.values().next().value as number);
        }
        return;
      }
      if (k !== last) {
        // A cell of 4 counts once it is left free (the ray passed through all of its part).
        if (pending >= 0) this.countFree(pending);
        pending = k;
        last = k;
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        t = tMaxX;
        tMaxX += tDeltaX;
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        t = tMaxY;
        tMaxY += tDeltaY;
      } else {
        z += stepZ;
        t = tMaxZ;
        tMaxZ += tDeltaZ;
      }
    }
    if (pending >= 0) this.countFree(pending);
  }

  private countFree(k: number): void {
    const n = this.free.get(k);
    if (n === undefined && this.free.size >= this.maxCells) this.free.delete(this.free.keys().next().value as number);
    this.free.set(k, (n ?? 0) + 1);
  }

  column(x: number, z: number): SeenColumn | undefined {
    return this.columns.get(ckey(Math.floor(x), Math.floor(z)));
  }

  /**
   * How open the space over a floor is, 0 to 1: the share of the cells of 4 round it (24 across,
   * from its feet to 12 above) that the eyes looked through and found nothing in. A ledge over a
   * cavern has the cavern's air beside it; a floor in a passage has rock round it, or nothing seen.
   */
  openness(cell: Vec3Like): number {
    const base = vkey(cell.x, cell.y, cell.z);
    const cached = this.openCache.get(base);
    if (cached !== undefined) return cached;
    let free = 0;
    let all = 0;
    for (let dx = -12; dx <= 12; dx += VOXEL) {
      for (let dz = -12; dz <= 12; dz += VOXEL) {
        for (let dy = 0; dy <= 12; dy += VOXEL) {
          const k = vkey(cell.x + dx, cell.y + dy, cell.z + dz);
          all++;
          if ((this.free.get(k) ?? 0) >= 1 && !this.solid.has(k)) free++;
        }
      }
    }
    const value = all > 0 ? free / all : 0;
    this.openCache.set(base, value);
    return value;
  }

  /**
   * The lava on the straight way between two places, by the columns seen: the blocks of it where no
   * floor was seen at or near the way's height (within 4 below). Columns not seen count for nothing.
   */
  lavaBetween(from: Vec3Like, to: Vec3Like): number {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const n = Math.ceil(Math.hypot(dx, dz));
    let lava = 0;
    let lastKey = -1;
    for (let i = 1; i < n; i++) {
      const x = Math.floor(from.x + (dx * i) / n);
      const z = Math.floor(from.z + (dz * i) / n);
      const key = ckey(x, z);
      if (key === lastKey) continue;
      lastKey = key;
      const c = this.columns.get(key);
      if (!c || c.lava === undefined) continue;
      const wayY = from.y + ((to.y - from.y) * i) / n;
      if (c.floor !== undefined && c.floor >= wayY - 4 && c.floor > c.lava) continue;
      lava++;
    }
    return lava;
  }
}

const spaces = new WeakMap<Bot, SeenSpace>();

/** The search's memory of what it has seen; a new one with `fresh`. */
export function seenSpaceOf(bot: Bot, fresh = false): SeenSpace {
  let space = spaces.get(bot);
  if (!space || fresh) {
    space = new SeenSpace();
    spaces.set(bot, space);
  }
  return space;
}

export interface FloorLike {
  x: number;
  y: number;
  z: number;
}

/** An open area seen: floors in sight that hang together, with how far, which way, how big and how open. */
export interface OpenArea {
  /** Where to walk to: the floor of the area nearest its middle. */
  target: FloorLike;
  /** The ground it covers, in blocks (its columns of 4 by 4 holding a floor seen, 16 each): not the floors seen, which crowd near the eyes. */
  cells: number;
  /** Its middle and mean height. */
  middle: { x: number; y: number; z: number };
  distance: number;
  /** Degrees clockwise from north. */
  bearing: number;
  /** 0 to 1, SeenSpace.openness at its target. */
  openness: number;
  /** Lava on the straight way to it (blocks), by what was seen. */
  lava: number;
}

/**
 * The seen floors grouped into areas: columns of 4 by 4 holding a floor, joined to their neighbours
 * (8 round, within 4 up or down); an area of `minCells` blocks or more (3 columns of 4), its middle
 * `minDistance` or more off. The middle and the size by the columns, not by the floors seen: the
 * eyes' rays crowd the ground near the bot (a cavern's middle by its floors seen lay by the bot).
 * Pure but for the openness and the lava, which read the memory.
 */
export function openAreas(floors: readonly FloorLike[], here: Vec3Like, space: SeenSpace | null, minCells = 48, minDistance = 12): OpenArea[] {
  type Bucket = { key: string; cx: number; cz: number; y: number; cells: FloorLike[] };
  const buckets = new Map<string, Bucket>();
  for (const f of floors) {
    const cx = Math.floor(f.x / 4);
    const cz = Math.floor(f.z / 4);
    const cy = Math.floor(f.y / 4);
    const key = `${cx},${cy},${cz}`;
    let b = buckets.get(key);
    if (!b) {
      b = { key, cx, cz, y: cy, cells: [] };
      buckets.set(key, b);
    }
    b.cells.push(f);
  }
  const seen = new Set<string>();
  const areas: OpenArea[] = [];
  for (const start of buckets.values()) {
    if (seen.has(start.key)) continue;
    seen.add(start.key);
    const group: Bucket[] = [start];
    for (let i = 0; i < group.length; i++) {
      const b = group[i];
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          for (let dy = -1; dy <= 1; dy++) {
            const k = `${b.cx + dx},${b.y + dy},${b.cz + dz}`;
            const n = buckets.get(k);
            if (!n || seen.has(k)) continue;
            seen.add(k);
            group.push(n);
          }
        }
      }
    }
    const cells = group.flatMap((g) => g.cells);
    const size = group.length * 16;
    if (size < minCells) continue;
    const middle = {
      x: group.reduce((s, g) => s + g.cx * 4 + 2, 0) / group.length,
      y: cells.reduce((s, c) => s + c.y, 0) / cells.length,
      z: group.reduce((s, g) => s + g.cz * 4 + 2, 0) / group.length
    };
    let target = cells[0];
    let best = Infinity;
    for (const c of cells) {
      const d = Math.hypot(c.x - middle.x, (c.y - middle.y) * 2, c.z - middle.z);
      if (d < best) {
        best = d;
        target = c;
      }
    }
    const distance = Math.hypot(target.x + 0.5 - here.x, target.z + 0.5 - here.z);
    if (distance < minDistance) continue;
    const bearing = (((Math.atan2(target.x + 0.5 - here.x, -(target.z + 0.5 - here.z)) * 180) / Math.PI) + 360) % 360;
    areas.push({
      target,
      cells: size,
      middle,
      distance,
      bearing,
      openness: space ? space.openness(target) : 0,
      lava: space ? space.lavaBetween({ x: here.x, y: here.y, z: here.z }, { x: target.x + 0.5, y: target.y, z: target.z + 0.5 }) : 0
    });
  }
  return areas;
}

/** The compass index (0 north, clockwise by 45) of a bearing in degrees. */
export function compassOf(bearing: number): number {
  return ((Math.round(bearing / 45) % 8) + 8) % 8;
}
