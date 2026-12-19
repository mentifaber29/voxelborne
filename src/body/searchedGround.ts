// 9a: the ground a search has searched, kept for its whole stay in the Nether. The owner, 2026-11-23 (translated):
// "the agent should always remember where it has been, so that nothing is searched twice". Three z1 runs on 6f4ef81
// spent 145 to 190 minutes in the Nether and never got more than 168 to 455 blocks from where they came in: every
// `fresh: true` (5, 9 and 11 times) and every call 160 or more from the last one wiped the search's memory, and its legs
// turned right on every stall (none of 210 legs ran its length), so the expanding square came back over the same
// ground. This is the memory that survives those: cells of 16 by 16 columns, the columns the eyes saw in each (a bit
// each, from the search's own looks round) and whether the feet passed through it; and how much of the ground each way
// from a place was searched, which the legs' turns, the open areas offered and the default rule weigh (fortressSearch.ts,
// searchChoice.ts). Only what the eyes saw and the feet walked: nothing read from the chunks beyond that.
import type { Vec3Like } from "../core/worldState";

/** The cells' side in blocks. */
export const GROUND_CELL = 16;
/** A cell counts as searched in full once the eyes saw this many of its 256 columns (or the feet passed through it). */
export const SEEN_FULL = 32;
/** "Each way": the ground from this far to this far out, within this many degrees either side of the way (from 64: the ground in sight now, to 96 in the open, is a sixth of it at most). */
export const AHEAD_NEAR = 64;
export const AHEAD_FAR = 192;
export const AHEAD_HALF_CONE = 30;
/** "Beyond an area": the ground from 16 to 128 further out than it, within this many degrees of its bearing. */
export const BEYOND_NEAR = 16;
export const BEYOND_FAR = 128;
export const BEYOND_HALF_CONE = 35;
/** At a turn a way is taken before the rule's own (the right turn) only when that is searched this much more (0 to 1). */
export const SEARCHED_SLACK = 0.25;
/**
 * Searched "before": seen or walked this long ago or longer. What the eyes see now is no ground searched before (in
 * the second set of the reproduction the first decision already took another area than the line's: the open ground
 * seen beyond the best area at that moment counted against it).
 */
export const BEFORE_MS = 20_000;

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"] as const;
const key = (cx: number, cz: number): number => (cx + 100_000) * 200_003 + (cz + 100_000);

export class SearchedGround {
  /** Each cell's 256 columns, a bit each: seen by the eyes. */
  private readonly seen = new Map<number, Uint32Array>();
  private readonly counts = new Map<number, number>();
  private readonly walked = new Set<number>();
  /** When each cell was first seen or walked. */
  private readonly firstAt = new Map<number, number>();

  constructor(private readonly now: () => number = Date.now) {}

  private first(k: number): void {
    if (!this.firstAt.has(k)) this.firstAt.set(k, this.now());
  }

  /** The eyes saw the column (x, z). */
  addSeen(x: number, z: number): void {
    const bx = Math.floor(x);
    const bz = Math.floor(z);
    const cx = Math.floor(bx / GROUND_CELL);
    const cz = Math.floor(bz / GROUND_CELL);
    const k = key(cx, cz);
    let bits = this.seen.get(k);
    if (!bits) {
      this.seen.set(k, (bits = new Uint32Array(8)));
      this.first(k);
    }
    const i = (bx - cx * GROUND_CELL) * GROUND_CELL + (bz - cz * GROUND_CELL);
    const mask = 1 << (i & 31);
    if ((bits[i >> 5] & mask) !== 0) return;
    bits[i >> 5] |= mask;
    this.counts.set(k, (this.counts.get(k) ?? 0) + 1);
  }

  /** The feet passed through (x, z). */
  addWalked(x: number, z: number): void {
    const k = key(Math.floor(x / GROUND_CELL), Math.floor(z / GROUND_CELL));
    this.walked.add(k);
    this.first(k);
  }

  /** How searched the cell holding (x, z) is, 0 to 1 (searched before: first seen or walked BEFORE_MS ago or longer). */
  shareAt(x: number, z: number): number {
    return this.cellShare(Math.floor(x / GROUND_CELL), Math.floor(z / GROUND_CELL));
  }

  private cellShare(cx: number, cz: number): number {
    const k = key(cx, cz);
    const at = this.firstAt.get(k);
    if (at === undefined || at > this.now() - BEFORE_MS) return 0;
    if (this.walked.has(k)) return 1;
    return Math.min(1, (this.counts.get(k) ?? 0) / SEEN_FULL);
  }

  /** The cells seen at all and walked: for the record. */
  size(): { seen: number; searched: number; walked: number } {
    let searched = 0;
    for (const [k, n] of this.counts) if (n >= SEEN_FULL || this.walked.has(k)) searched++;
    for (const k of this.walked) if (!this.counts.has(k)) searched++;
    return { seen: this.seen.size, searched, walked: this.walked.size };
  }

  /**
   * 10a: what another search saw and walked counts as searched here too (the bits joined, each cell's first time the
   * earlier of the two). The other ground is left as it is. The forest search takes the fortress search's this way: its
   * eyes looked over that ground, and the warped watcher's with them (a forest there was kept, and is walked to).
   */
  absorb(other: SearchedGround): void {
    for (const [k, bits] of other.seen) {
      let mine = this.seen.get(k);
      if (!mine) this.seen.set(k, (mine = new Uint32Array(8)));
      let n = 0;
      for (let i = 0; i < 8; i++) {
        mine[i] |= bits[i];
        let v = mine[i];
        while (v) {
          v &= v - 1;
          n++;
        }
      }
      this.counts.set(k, n);
    }
    for (const k of other.walked) this.walked.add(k);
    for (const [k, at] of other.firstAt) {
      const had = this.firstAt.get(k);
      if (had === undefined || at < had) this.firstAt.set(k, at);
    }
  }

  /**
   * 13k: the cells changed since `told` (by key: the columns seen, plus 1,000 once walked) as [cx, cz, columns seen,
   * walked 0 or 1], `told` brought up to date: what the trace keeps of the ground, for a resume (restore).
   */
  cellsChangedSince(told: Map<number, number>): number[][] {
    const out: number[][] = [];
    const keys = new Set<number>([...this.counts.keys(), ...this.walked]);
    for (const k of keys) {
      const n = this.counts.get(k) ?? 0;
      const w = this.walked.has(k) ? 1 : 0;
      const value = n + w * 1000;
      if (told.get(k) === value) continue;
      told.set(k, value);
      out.push([Math.floor(k / 200_003) - 100_000, (k % 200_003) - 100_000, n, w]);
    }
    return out;
  }

  /**
   * 13k (--resume): cells an earlier run's search saw and walked ([cx, cz, columns seen, walked]), kept as searched long
   * ago (the columns' count only, not which: the share is what the ways weigh). The number of cells taken.
   */
  restore(cells: ReadonlyArray<readonly number[]>): number {
    let n = 0;
    for (const c of cells) {
      const [cx, cz, seen, walked] = c;
      if (![cx, cz, seen].every((v) => Number.isFinite(v))) continue;
      const k = key(cx, cz);
      this.counts.set(k, Math.max(this.counts.get(k) ?? 0, Math.min(256, seen)));
      if (walked) this.walked.add(k);
      const had = this.firstAt.get(k);
      if (had === undefined || had > 0) this.firstAt.set(k, 0);
      n++;
    }
    return n;
  }

  /** Whether anything was kept yet. */
  get empty(): boolean {
    return this.seen.size === 0 && this.walked.size === 0;
  }

  /**
   * The mean share searched of the cells whose middle lies `near` to `far` from `from`, within `halfCone` degrees of
   * `bearing` (degrees clockwise from north). 0 where no cell lies there (none can).
   */
  shareInSector(from: Vec3Like, bearing: number, near: number, far: number, halfCone: number): number {
    const c0x = Math.floor((from.x - far) / GROUND_CELL);
    const c1x = Math.floor((from.x + far) / GROUND_CELL);
    const c0z = Math.floor((from.z - far) / GROUND_CELL);
    const c1z = Math.floor((from.z + far) / GROUND_CELL);
    let sum = 0;
    let n = 0;
    for (let cx = c0x; cx <= c1x; cx++) {
      for (let cz = c0z; cz <= c1z; cz++) {
        const mx = cx * GROUND_CELL + GROUND_CELL / 2 - from.x;
        const mz = cz * GROUND_CELL + GROUND_CELL / 2 - from.z;
        const d = Math.hypot(mx, mz);
        if (d < near || d > far) continue;
        const b = (((Math.atan2(mx, -mz) * 180) / Math.PI) + 360) % 360;
        const gap = Math.abs(((b - bearing + 540) % 360) - 180);
        if (gap > halfCone) continue;
        sum += this.cellShare(cx, cz);
        n++;
      }
    }
    return n > 0 ? sum / n : 0;
  }

  /** The share searched of the ground each compass way (index 0 north, clockwise by 45), AHEAD_NEAR to AHEAD_FAR out. */
  wayShares(from: Vec3Like): number[] {
    return COMPASS.map((_, i) => this.shareInSector(from, i * 45, AHEAD_NEAR, AHEAD_FAR, AHEAD_HALF_CONE));
  }

  /** The share searched of the ground beyond a place seen from `from` (BEYOND_NEAR to BEYOND_FAR further out, round its bearing). */
  beyond(from: Vec3Like, place: Vec3Like): number {
    const dx = place.x + 0.5 - from.x;
    const dz = place.z + 0.5 - from.z;
    const d = Math.hypot(dx, dz);
    const bearing = (((Math.atan2(dx, -dz) * 180) / Math.PI) + 360) % 360;
    return this.shareInSector(from, bearing, d + BEYOND_NEAR, d + BEYOND_FAR, BEYOND_HALF_CONE);
  }
}

/**
 * The way to take at a turn: the first of `order` (the rule's own first: the right turn) whose ground is not searched
 * more than SEARCHED_SLACK beyond the least searched way of `order`. Pure.
 */
export function freshestWay(shares: readonly number[], order: readonly number[], slack = SEARCHED_SLACK): number {
  if (order.length === 0) return 0;
  const least = Math.min(...order.map((i) => shares[((i % 8) + 8) % 8]));
  const pick = order.find((i) => shares[((i % 8) + 8) % 8] <= least + slack) ?? order[0];
  return ((pick % 8) + 8) % 8;
}

/**
 * The turn's order of ways from heading `h`: right, left, the diagonals ahead, those behind, straight on (unless it just
 * failed), back; with `open` (the ways open in sight) only those, and with none of them open the right turn alone (the
 * square's: in a body of rock every way is unseen, and rock is no ground to search; the second set's first fix run
 * tunnelled 20 minutes at y 48 so, away from the open ground it came from).
 */
export function turnOrder(h: number, straightFailed: boolean, open?: ReadonlySet<number>): number[] {
  const order = [h + 2, h + 6, h + 1, h + 7, h + 3, h + 5, ...(straightFailed ? [] : [h]), h + 4].map((i) => ((i % 8) + 8) % 8);
  if (!open) return order;
  const kept = order.filter((i) => open.has(i));
  return kept.length > 0 ? kept : [order[0]];
}

/** For the model's reading: the share searched each way, the least searched first ("east 5 %, ..."). Pure. */
export function waysText(shares: readonly number[]): string {
  return shares
    .map((s, i) => ({ s, i }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map(({ s, i }) => `${COMPASS[i]} ${Math.round(s * 100)} %`)
    .join(", ");
}

/** The ways searched least (within SEARCHED_SLACK of the least), the least first. Pure. */
export function leastSearchedWays(shares: readonly number[], slack = SEARCHED_SLACK): string[] {
  const least = Math.min(...shares);
  return shares
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s <= least + slack)
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map(({ i }) => COMPASS[i]);
}
