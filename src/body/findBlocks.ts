// The block search (phase 4o2, item 6). Mineflayer's `findBlocks` skips a chunk section whose palette
// lacks the block, but a section of a single block kind (all air, all water, all stone: the sky,
// the sea, deep ground) has no palette array in prismarine-chunk's 1.18+ format. Mineflayer takes
// that for the global palette and looks at every one of its 4096 blocks, making a block object for
// each.
// - The plan's `blockNear` check (range 16, every 250 ms during a program and at every inventory
//   change) took about 250 ms at an ocean start: the holds of 200 to 2,420 ms in the 4o review's runs.
// - A `findBlocks("end_portal_frame", { maxDistance: 96 })` took seconds.
// The same search, with a single-kind section checked once by its one block.
//
// 6y: the walk over the sections. Mineflayer's (and this file's until 6y) went by an octahedron of
// `ceil((maxDistance + 8) / 16)` sections round the point's, a Manhattan distance in sections, while the sphere of
// maxDistance reaches sections up to three times as far along the diagonals: a block 1.7 from the feet across a chunk
// corner was not found at maxDistance 3, 4 or 8, a block 29 off on the diagonal not at 32 (6u, the respawn anchor).
// And it stopped after the octahedron layer in which `count` blocks were found, layers not being in distance order,
// so a nearer block in a later layer's section could be missed and a farther one returned. Now: every section whose
// nearest cell lies within maxDistance, visited nearest first, until the next section's nearest cell is farther than
// the `count`-th block found; in a section the cells nearest the point first, those beyond the `count`-th not looked
// at. The result: the `count` nearest matching cells within maxDistance, nearest first (ties by x, y, z).
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";

type Matching = number | number[] | ((block: Block) => boolean);

export interface FindBlocksOptions {
  matching: Matching;
  point?: Vec3;
  maxDistance?: number;
  count?: number;
  useExtraInfo?: boolean | ((block: Block) => boolean);
}

interface Section {
  palette?: number[];
  data?: { palette?: number[]; value?: number };
  /** prismarine-chunk's section: the state id at a cell of the section (0 to 15 on each axis). */
  get?: (pos: { x: number; y: number; z: number }) => number;
}

type Host = Pick<Bot, "blockAt" | "entity" | "game" | "world" | "registry">;

function matcherOf(matching: Matching): (block: Block | null) => boolean {
  if (typeof matching === "function") return (b) => b !== null && matching(b);
  const types = Array.isArray(matching) ? matching : [matching];
  return (b) => b !== null && types.includes(b.type);
}

/** Whether the section may hold a matching block: by its palette, or by its one block; true when not known (a global palette). */
export function sectionMayHold(section: Section | null | undefined, matches: (stateId: number) => boolean): boolean {
  if (!section) return false;
  const palette = section.palette ?? section.data?.palette;
  if (Array.isArray(palette)) return palette.some(matches);
  const one = section.data?.value;
  if (typeof one === "number") return matches(one);
  return true;
}

/**
 * 7g: the loaded sections near a point that may hold a matching state (by palette or one block, as `sectionMayHold`),
 * for a look round that only wants such cells (perception's far look, sight.ts `visibleSurfaceOf`). Sections are
 * counted from the world's bottom: `sx` = floor(x / 16), `iy` = floor((y - minY) / 16), `sz` = floor(z / 16).
 */
export interface SectionGrid {
  /** Whether any section within the radius may hold one. */
  readonly any: boolean;
  readonly minY: number;
  /** Whether the section may hold one; false outside the radius, unloaded, or outside the world's height. */
  has(sx: number, iy: number, sz: number): boolean;
}

/**
 * The sections whose nearest point lies within `radius` of `center` that may hold a state `matches` accepts; null when
 * the world gives no sections to look at (a test's world without columns: every section may then hold one).
 */
export function sectionsThatMayHold(bot: Host, matches: (stateId: number) => boolean, center: { x: number; y: number; z: number }, radius: number): SectionGrid | null {
  const world = bot.world as unknown as { getColumn?: (x: number, z: number) => { sections?: Array<Section | null | undefined> } | null | undefined };
  if (typeof world.getColumn !== "function" || !(radius >= 0)) return null;
  const game = bot.game as unknown as { minY?: number; height?: number };
  const minY = game.minY ?? 0;
  const totalSections = (game.height ?? 256) >> 4;
  const r = Math.min(radius, MAX_REACH);
  // The lowest sections whose top face (the next one's bottom) is still within r.
  const sx0 = Math.ceil((center.x - r) / 16) - 1;
  const sz0 = Math.ceil((center.z - r) / 16) - 1;
  const iy0 = Math.max(0, Math.ceil((center.y - r - minY) / 16) - 1);
  const nx = Math.floor((center.x + r) / 16) - sx0 + 1;
  const nz = Math.floor((center.z + r) / 16) - sz0 + 1;
  const ny = Math.min(totalSections - 1, Math.floor((center.y + r - minY) / 16)) - iy0 + 1;
  if (ny <= 0) return { any: false, minY, has: () => false };
  const cells = new Uint8Array(nx * ny * nz);
  const r2 = r * r;
  let any = false;
  for (let i = 0; i < nx; i++) {
    const lo = (sx0 + i) * 16;
    const gx = gap(center.x, lo, lo + 16);
    for (let k = 0; k < nz; k++) {
      const loz = (sz0 + k) * 16;
      const gz = gap(center.z, loz, loz + 16);
      if (gx * gx + gz * gz > r2) continue;
      const column = world.getColumn(sx0 + i, sz0 + k);
      const sections = column?.sections;
      if (!Array.isArray(sections)) continue;
      for (let j = 0; j < ny; j++) {
        const loy = (iy0 + j) * 16 + minY;
        const gy = gap(center.y, loy, loy + 16);
        if (gx * gx + gy * gy + gz * gz > r2) continue;
        if (!sectionMayHold(sections[iy0 + j], matches)) continue;
        cells[(i * ny + j) * nz + k] = 1;
        any = true;
      }
    }
  }
  return {
    any,
    minY,
    has: (sx, iy, sz) => {
      const i = sx - sx0;
      const j = iy - iy0;
      const k = sz - sz0;
      return i >= 0 && i < nx && j >= 0 && j < ny && k >= 0 && k < nz && cells[(i * ny + j) * nz + k] === 1;
    }
  };
}

/** Whether every cell of the section matches: its one block does, or every state in its palette. */
function sectionAllMatch(section: Section, matches: (stateId: number) => boolean): boolean {
  const palette = section.palette ?? section.data?.palette;
  if (Array.isArray(palette)) return palette.length > 0 && palette.every(matches);
  const one = section.data?.value;
  return typeof one === "number" && matches(one);
}

/** The farthest a search looks: beyond any view distance (32 chunks), so a cap only on a range like Infinity. */
const MAX_REACH = 1024;

/** How far the cell nearest `p` in [lo, hi] lies from it on one axis. */
function gap(p: number, lo: number, hi: number): number {
  return p < lo ? lo - p : p > hi ? p - hi : 0;
}

/** A found cell: its squared distance from the point and where it is. */
interface Hit {
  d2: number;
  x: number;
  y: number;
  z: number;
}

/** Whether `a` comes after `b` in the result: farther, or as far and after it by x, y, z. */
function after(a: Hit, b: Hit): boolean {
  if (a.d2 !== b.d2) return a.d2 > b.d2;
  if (a.x !== b.x) return a.x > b.x;
  if (a.y !== b.y) return a.y > b.y;
  return a.z > b.z;
}

/**
 * The `want` first cells offered (by `after`): a heap with the last of them on top. `limit` is the squared distance a
 * cell must not exceed to be worth offering: the search's own until `want` are held, then the last one's.
 */
class Nearest {
  readonly heap: Hit[] = [];
  limit: number;
  constructor(
    private readonly want: number,
    maxSquared: number
  ) {
    this.limit = maxSquared;
  }

  offer(d2: number, x: number, y: number, z: number): void {
    const heap = this.heap;
    if (heap.length < this.want) {
      heap.push({ d2, x, y, z });
      let i = heap.length - 1;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (!after(heap[i], heap[parent])) break;
        [heap[i], heap[parent]] = [heap[parent], heap[i]];
        i = parent;
      }
      if (heap.length === this.want) this.limit = Math.min(this.limit, heap[0].d2);
      return;
    }
    const top = heap[0];
    if (d2 > top.d2 || (d2 === top.d2 && !after(top, { d2, x, y, z }))) return;
    top.d2 = d2;
    top.x = x;
    top.y = y;
    top.z = z;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let last = i;
      if (l < heap.length && after(heap[l], heap[last])) last = l;
      if (r < heap.length && after(heap[r], heap[last])) last = r;
      if (last === i) break;
      [heap[i], heap[last]] = [heap[last], heap[i]];
      i = last;
    }
    this.limit = heap[0].d2;
  }

  sorted(): Vec3[] {
    return this.heap
      .slice()
      .sort((a, b) => (after(a, b) ? 1 : after(b, a) ? -1 : 0))
      .map((h) => new Vec3(h.x, h.y, h.z));
  }
}

/**
 * Mineflayer's `findBlocks` (the same options, the same distance: from the floored point to a cell's corner), over the
 * whole sphere of maxDistance, nearest first; sections of a single block kind checked once.
 */
export function findBlocksFast(bot: Host, options: FindBlocksOptions): Vec3[] {
  const matcher = matcherOf(options.matching);
  const point = (options.point ?? bot.entity.position).floored();
  const maxDistance = options.maxDistance ?? 16;
  const want = Math.floor(options.count ?? 1);
  const extra = options.useExtraInfo ?? false;
  if (!(want >= 1) || !(maxDistance >= 0)) return [];
  const slowMatcher = typeof extra === "function" ? (p: Vec3) => { const b = bot.blockAt(p, true); return matcher(b) && extra(b!); } : (p: Vec3) => matcher(bot.blockAt(p, extra));
  // A state's block, made once per state id the search meets. The answers in a map; once cells are read one by one,
  // in an array by state id as well (quicker to look up, but its making costs more than a palette check or two).
  const BlockFor = (bot as unknown as { registry: Bot["registry"] }).registry ? blockClass(bot) : null;
  const byStateMap = new Map<number, boolean>();
  let byState: Uint8Array | null = null; // 0 not yet known, 1 no, 2 yes
  const matchesState = (stateId: number): boolean => {
    if (byState && stateId >= 0 && stateId < byState.length) {
      const m = byState[stateId];
      if (m !== 0) return m === 2;
      const yes = matcher(BlockFor!.fromStateId(stateId, 0));
      byState[stateId] = yes ? 2 : 1;
      return yes;
    }
    let m = byStateMap.get(stateId);
    if (m === undefined) {
      m = BlockFor ? matcher(BlockFor.fromStateId(stateId, 0)) : true;
      byStateMap.set(stateId, m);
    }
    return m;
  };
  const stateArray = (): void => {
    if (byState || !BlockFor) return;
    byState = new Uint8Array(stateCount(bot));
    for (const [id, yes] of byStateMap) if (id >= 0 && id < byState.length) byState[id] = yes ? 2 : 1;
  };
  // 6t: a search by block ids looks at each cell's state id (one block made per state, above), not a block
  // object per cell: in cv1's before-arm (6q) mc.findBlocks("*iron_ore", 128) took about 1 s at y 30 (iron in
  // most sections round, every cell of those made into a block), 30 of them in a program's loop. A matcher
  // function or extra info still gets each block itself (it may look at more than the state).
  const world = bot.world as unknown as {
    getBlockStateId?: (p: Vec3) => number | null | undefined;
    getColumn(x: number, z: number): { sections: Array<Section | null | undefined> } | null | undefined;
  };
  const byIds = typeof options.matching !== "function" && extra === false && typeof world.getBlockStateId === "function" && BlockFor !== null;

  const px = point.x;
  const py = point.y;
  const pz = point.z;
  // Cells are whole numbers, so a cell is within maxDistance when its squared distance is at most this. The client
  // holds no chunk farther than the view distance (32 chunks at most), so a range beyond MAX_REACH finds nothing more.
  const maxSquared = Math.floor(Math.min(maxDistance, MAX_REACH) ** 2);
  const reach = Math.floor(Math.sqrt(maxSquared));
  const game = bot.game as unknown as { minY?: number; height?: number };
  const minY = game.minY ?? 0;
  const totalSections = (game.height ?? 256) >> 4;

  // The sections in range: loaded, inside the world's height, the nearest cell within maxDistance, and (by palette or
  // their one block) able to hold the block.
  const sections: Section[] = [];
  const corners: number[] = []; // x, y, z of each section's lowest cell
  const near2: number[] = []; // the squared distance of each section's nearest cell
  const allMatch: boolean[] = [];
  const iy0 = Math.max(0, (py - reach - minY) >> 4);
  const iy1 = Math.min(totalSections - 1, (py + reach - minY) >> 4);
  const sx1 = Math.floor((px + reach) / 16);
  const sz1 = Math.floor((pz + reach) / 16);
  for (let sx = Math.floor((px - reach) / 16); sx <= sx1; sx++) {
    const gx = gap(px, sx * 16, sx * 16 + 15);
    for (let sz = Math.floor((pz - reach) / 16); sz <= sz1; sz++) {
      const gz = gap(pz, sz * 16, sz * 16 + 15);
      if (gx * gx + gz * gz > maxSquared) continue;
      const column = world.getColumn(sx, sz);
      if (!column) continue;
      for (let iy = iy0; iy <= iy1; iy++) {
        const by = iy * 16 + minY;
        const gy = gap(py, by, by + 15);
        const d2 = gx * gx + gy * gy + gz * gz;
        if (d2 > maxSquared) continue;
        const section = column.sections[iy];
        if (extra !== true && !sectionMayHold(section, matchesState)) continue;
        sections.push(section ?? {});
        corners.push(sx * 16, by, sz * 16);
        near2.push(d2);
        allMatch.push(byIds && !!section && sectionAllMatch(section, matchesState));
      }
    }
  }
  const order = orderByNearest(near2);

  const found = new Nearest(want, maxSquared);
  const cursor = new Vec3(0, 0, 0);
  const local = { x: 0, y: 0, z: 0 };
  for (const k of order) {
    if (near2[k] > found.limit) break;
    const section = sections[k];
    const bx = corners[3 * k];
    const by = corners[3 * k + 1];
    const bz = corners[3 * k + 2];
    const every = allMatch[k];
    const read = byIds && typeof section.get === "function" ? section : null;
    if (byIds && !every) stateArray();
    const matchAt = (x: number, y: number, z: number): boolean => {
      if (every) return true;
      if (read) {
        local.x = x - bx;
        local.y = y - by;
        local.z = z - bz;
        return matchesState(read.get!(local));
      }
      cursor.set(x, y, z);
      if (byIds) {
        const id = world.getBlockStateId!(cursor);
        return id !== undefined && id !== null && matchesState(id);
      }
      return slowMatcher(cursor);
    };
    // Each axis from the cell nearest the point outwards, both ways: a row stops at the first cell beyond the limit.
    const cx = Math.min(Math.max(px, bx), bx + 15);
    const cy = Math.min(Math.max(py, by), by + 15);
    const cz = Math.min(Math.max(pz, bz), bz + 15);
    for (let xs = -1; xs <= 1; xs += 2) {
      for (let x = xs < 0 ? cx : cx + 1; x >= bx && x <= bx + 15; x += xs) {
        const dx2 = (x - px) * (x - px);
        if (dx2 > found.limit) break;
        for (let ys = -1; ys <= 1; ys += 2) {
          for (let y = ys < 0 ? cy : cy + 1; y >= by && y <= by + 15; y += ys) {
            const dxy2 = dx2 + (y - py) * (y - py);
            if (dxy2 > found.limit) break;
            for (let zs = -1; zs <= 1; zs += 2) {
              for (let z = zs < 0 ? cz : cz + 1; z >= bz && z <= bz + 15; z += zs) {
                const d2 = dxy2 + (z - pz) * (z - pz);
                if (d2 > found.limit) break;
                if (matchAt(x, y, z)) found.offer(d2, x, y, z);
              }
            }
          }
        }
      }
    }
  }
  return found.sorted();
}

/** The indices of `d2`, by their value ascending. */
function orderByNearest(d2: number[]): number[] {
  const n = d2.length;
  // A typed array sorts numbers without a comparator; the index rides in the low bits.
  if (n < 1 << 20) {
    const keys = new Float64Array(n);
    for (let i = 0; i < n; i++) keys[i] = d2[i] * (1 << 20) + i;
    keys.sort();
    const out = new Array<number>(n);
    for (let i = 0; i < n; i++) out[i] = keys[i] % (1 << 20);
    return out;
  }
  return Array.from({ length: n }, (_, i) => i).sort((a, b) => d2[a] - d2[b]);
}

const classes = new WeakMap<object, { fromStateId(id: number, biome: number): Block }>();
function blockClass(bot: Host): { fromStateId(id: number, biome: number): Block } {
  const registry = bot.registry as unknown as object;
  let c = classes.get(registry);
  if (!c) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    c = require("prismarine-block")(registry) as { fromStateId(id: number, biome: number): Block };
    classes.set(registry, c);
  }
  return c;
}

const stateCounts = new WeakMap<object, number>();
/** One more than the registry's highest block state id (0 when it has no table of them). */
function stateCount(bot: Host): number {
  const registry = bot.registry as unknown as { blocksByStateId?: Record<string, unknown> };
  let n = stateCounts.get(registry);
  if (n === undefined) {
    n = 0;
    for (const k of Object.keys(registry.blocksByStateId ?? {})) n = Math.max(n, Number(k) + 1);
    if (!Number.isFinite(n) || n > 1 << 20) n = 0;
    stateCounts.set(registry, n);
  }
  return n;
}

/** Puts the quicker search in place of mineflayer's (its `findBlock` calls `bot.findBlocks`). */
export function useFastBlockSearch(bot: Bot): void {
  const host = bot as unknown as { findBlocks: (o: FindBlocksOptions) => Vec3[]; mineflayerFindBlocks?: (o: FindBlocksOptions) => Vec3[] };
  // Mineflayer's own kept beside it, for measuring the two against each other.
  host.mineflayerFindBlocks ??= host.findBlocks.bind(bot);
  host.findBlocks = (options) => findBlocksFast(bot, options);
}
