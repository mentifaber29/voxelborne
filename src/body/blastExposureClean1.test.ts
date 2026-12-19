// clean1 (docs/phases/clean1.md): blastExposure.ts's answers on seeded inputs, folded into one SHA-256 and held to the
// digest the module gave before it was written anew. Any answer that changes in any bit, or a call that throws where it
// did not (or with another message), changes the digest. blastDamage is asked 200,000 times; bodyExposure 12,000 times,
// since each of its calls checks dozens of segments against the blocks. The inputs come from a seeded generator of this
// file that uses integer arithmetic and exact float steps only, so they are the same on every machine. The digests were
// recorded with Node 24 and take JavaScript's Math functions as V8 computes them (the last bit of Math.hypot is V8's).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, type Hash } from "node:crypto";
import { CRYSTAL_POWER, PLAYER_HEIGHT, PLAYER_WIDTH, blastDamage, bodyExposure } from "./blastExposure";

const BLAST_DIGEST = "ba702b05b583cd9462af262153a8614cab88e883159e10d1915032cc767785b2";
const SEEN_DIGEST = "1fb75e3d6bad349caa07c3f02ee9df78594837034387d7be9be26abf669b416c";

/** A small seeded generator (xorshift32): the same numbers everywhere. */
class Seeded {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0 || 1;
  }
  u32(): number {
    let x = this.s;
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    this.s = x;
    return x;
  }
  /** In [0, 1), 53 random bits. */
  next(): number {
    return (this.u32() * 2 ** 21 + (this.u32() >>> 11)) / 2 ** 53;
  }
  int(lo: number, hi: number): number {
    return lo + (this.u32() % (hi - lo + 1));
  }
  range(lo: number, hi: number): number {
    return lo + (hi - lo) * this.next();
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  pick<T>(xs: readonly T[]): T {
    return xs[this.u32() % xs.length];
  }
}

/** Folds answers into a hash: numbers by their 64 bits (every NaN alike), objects with their keys in order, errors by class and message. */
class Fold {
  private readonly h: Hash = createHash("sha256");
  private parts: string[] = [];
  private readonly view = new DataView(new ArrayBuffer(8));
  count = 0;
  num(v: unknown): string {
    if (typeof v !== "number") return `?${typeof v}:${String(v)}`;
    if (Number.isNaN(v)) return "NaN";
    this.view.setFloat64(0, v);
    return this.view.getBigUint64(0).toString(16).padStart(16, "0");
  }
  call(f: () => unknown): void {
    let line: string;
    try {
      const r = f();
      if (typeof r === "number") line = this.num(r);
      else if (r !== null && typeof r === "object") {
        const o = r as Record<string, unknown>;
        line = Object.keys(o).map((k) => `${k}=${this.num(o[k])}`).join(",");
      } else line = `?${typeof r}`;
    } catch (err) {
      const e = err as Error;
      line = `E:${e?.constructor?.name}:${e?.message}`;
    }
    this.parts.push(line);
    this.count++;
    if (this.parts.length >= 4096) this.flush();
  }
  private flush(): void {
    this.h.update(this.parts.join("\n") + "\n");
    this.parts = [];
  }
  digest(): string {
    this.flush();
    return this.h.digest("hex");
  }
}

type V = { x: number; y: number; z: number };
const vec = (x: number, y: number, z: number): V => Object.freeze({ x, y, z });

// ---- blastDamage

const FRACTIONS = [0, 1, 18 / 45, 1 / 45, 44 / 45, 0.5, -0, 2, -0.5, NaN, 1e-300, 0.999999999999];
const DIFFICULTIES = [undefined, "peaceful", "easy", "normal", "hard", "other"] as const;
const ARMOR = [undefined, 0, 15, 20, 7, 25, 1e9, -5, -0, NaN, 3.5] as const;
const TOUGHNESS = [undefined, 0, 8, 12, 2, 20, -8, NaN, -0] as const;

function damageCase(r: Seeded): unknown[] {
  const center = r.chance(0.5)
    ? vec(r.int(-20, 20) + 0.5, r.int(0, 120), r.int(-20, 20) + 0.5)
    : r.chance(0.8)
      ? vec(r.range(-1000, 1000), r.range(-64, 320), r.range(-1000, 1000))
      : vec(r.pick([-29999990.5, 29999990.5, 1048576.5]), r.range(-64, 320), r.pick([-524288.5, 29999990.5, 7.25]));
  let off: V;
  const m = r.u32() % 10;
  if (m < 3) off = { x: Math.round(r.range(-14, 14) * 8) / 8, y: Math.round(r.range(-14, 14) * 8) / 8, z: Math.round(r.range(-14, 14) * 8) / 8 };
  else if (m < 6) off = { x: r.range(-13, 13), y: r.range(-13, 13), z: r.range(-13, 13) };
  else if (m < 8) {
    // about the reach on one axis: 12 and its neighbours
    const ax = r.pick(["x", "y", "z"] as const);
    const v = r.pick([12, 12.000000000000002, 11.999999999999998, 11.99, 12.01, 6, 0]) * (r.chance(0.5) ? 1 : -1);
    off = { x: 0, y: 0, z: 0 };
    off[ax] = v;
  } else if (m < 9) {
    const v = r.pick([6.928203230275509, 6.92820323027551, 6.9282032302755105, 4, 3]);
    off = { x: v, y: v * (r.chance(0.5) ? 1 : -1), z: v };
  } else off = { x: r.pick([NaN, Infinity, -Infinity, 0, -0]), y: r.range(-2, 2), z: r.pick([0, -0, 1]) };
  const feet = vec(center.x + off.x, center.y + off.y, center.z + off.z);
  const fraction = r.chance(0.7) ? r.pick(FRACTIONS) : r.chance(0.5) ? r.next() : r.int(0, 45) / 45;
  const om = r.u32() % 8;
  if (om === 0) return [feet, center, fraction];
  if (om === 1) return [feet, center, fraction, undefined];
  const o: { difficulty?: string; armor?: number; toughness?: number } = {};
  const d = r.pick(DIFFICULTIES);
  if (d !== undefined || r.chance(0.3)) o.difficulty = d;
  const a = r.chance(0.2) ? r.range(0, 30) : r.pick(ARMOR);
  if (a !== undefined || r.chance(0.3)) o.armor = a;
  const t = r.chance(0.2) ? r.range(0, 20) : r.pick(TOUGHNESS);
  if (t !== undefined || r.chance(0.3)) o.toughness = t;
  return [feet, center, fraction, Object.freeze(o)];
}

// ---- bodyExposure

type Boxes = number[][];
type World = (x: number, y: number, z: number) => Boxes | null;
const FULL: Boxes = [[0, 0, 0, 1, 1, 1]];
const SLAB: Boxes = [[0, 0, 0, 1, 0.5, 1]];
const TOP: Boxes = [[0, 0.5, 0, 1, 1, 1]];
const POST: Boxes = [[0.375, 0, 0.375, 0.625, 1.5, 0.625]];
const BARS: Boxes = [
  [0.4375, 0, 0.4375, 0.5625, 1, 0.5625],
  [0.4375, 0, 0, 0.5625, 1, 0.4375],
  [0.4375, 0, 0.5625, 0.5625, 1, 1],
  [0, 0, 0.4375, 0.4375, 1, 0.5625],
  [0.5625, 0, 0.4375, 1, 1, 0.5625]
];
const STAIR: Boxes = [
  [0, 0, 0, 1, 0.5, 1],
  [0, 0.5, 0.5, 1, 1, 1]
];
const CARPET: Boxes = [[0, 0, 0, 1, 0.0625, 1]];
const PANE: Boxes = [[0, 0, 0.4375, 1, 1, 0.5625]];
const KINDS: Boxes[] = [FULL, FULL, FULL, SLAB, TOP, POST, BARS, STAIR, CARPET, PANE, []];
const freezeAll = (b: Boxes): Boxes => Object.freeze(b.map((s) => Object.freeze(s.slice()))) as Boxes;
for (let i = 0; i < KINDS.length; i++) KINDS[i] = freezeAll(KINDS[i]);

/** Blocks at random in a box of cells from (0, 0, 0) to (n - 1, n - 1, n - 1), moved by a whole vector. */
function gridWorld(r: Seeded, n: number, density: number, dx: number, dy: number, dz: number): World {
  const cells: Array<Boxes | null> = [];
  for (let i = 0; i < n * n * n; i++) cells.push(r.chance(density) ? r.pick(KINDS) : null);
  return (x, y, z) => {
    const i = x - dx, j = y - dy, k = z - dz;
    if (i < 0 || j < 0 || k < 0 || i >= n || j >= n || k >= n) return null;
    return cells[(i * n + j) * n + k];
  };
}
/** Ground, a round pillar 20 high and one block on top, with the cells of `extra` set to their boxes; moved by (dx, dy, dz). */
function pillarWorld(radius2: number, extra: Array<[number, number, number, Boxes]>, dx: number, dy: number, dz: number): World {
  return (x0, y0, z0) => {
    const x = x0 - dx, y = y0 - dy, z = z0 - dz;
    for (const [ex, ey, ez, b] of extra) if (x === ex && y === ey && z === ez) return b;
    if ((y === 58 || y === 59) && x >= -14 && x <= 14 && z >= -14 && z <= 14) return FULL;
    if (y >= 60 && y <= 79 && x * x + z * z <= radius2) return FULL;
    if (x === 0 && y === 80 && z === 0) return FULL;
    return null;
  };
}
const EMPTY: World = () => null;
const RISE = [0, 0.42, 0.7532, 1.0013, 1.1661, 1.2491];
const SIZES_H = [1.8, 1.8, 1.8, 1.5, 1.5, 0, 0.5, 1, 2, 0.25];
const SIZES_W = [0.6, 0.6, 0.6, 1, 0, 0.5, 0.3, 1.5, 0.98];

function seenCase(r: Seeded, grids: World[]): unknown[] {
  const m = r.u32() % 20;
  let world: World;
  let center: V;
  let feet: V;
  let height: number | undefined = r.chance(0.75) ? r.pick(SIZES_H) : r.chance(0.5) ? r.range(0, 2.5) : undefined;
  let width: number | undefined = r.chance(0.75) ? r.pick(SIZES_W) : r.chance(0.5) ? r.range(0, 1.6) : undefined;
  if (m < 9) {
    // a small world of mixed blocks, the centre and the feet among them
    world = r.pick(grids);
    center = r.chance(0.5) ? vec(r.int(0, 7) + 0.5, r.int(0, 7) + r.pick([0, 0.5, 1]), r.int(0, 7) + 0.5) : vec(r.range(0, 8), r.range(0, 8), r.range(0, 8));
    const R = r.pick([1, 1.5, 2, 2.5, 3]);
    feet = r.chance(0.5)
      ? vec(center.x + Math.round(r.range(-R, R) * 8) / 8, center.y + Math.round(r.range(-R, R) * 8) / 8, center.z + Math.round(r.range(-R, R) * 8) / 8)
      : vec(center.x + r.range(-R, R), center.y + r.range(-R, R), center.z + r.range(-R, R));
  } else if (m < 15) {
    // the pillar's top: standing on it, beside it, under its top, in a jump's rise, with cover beside the bedrock
    const extra: Array<[number, number, number, Boxes]> = [];
    const covers = r.int(0, 2);
    for (let i = 0; i < covers; i++) extra.push([r.pick([2, -2, 1, 0]), r.pick([80, 81]), r.pick([0, 1, -1, 2]), r.pick(KINDS)]);
    const d: [number, number, number] = r.chance(0.8) ? [0, 0, 0] : r.pick([[1000, 0, -1000], [-7, 3, 11], [0, -17, 0], [1048576, -64, -524288]] as Array<[number, number, number]>);
    world = pillarWorld(r.pick([4, 9, 10, 16]), extra, d[0], d[1], d[2]);
    center = vec(0.5 + d[0], 81 + d[1], 0.5 + d[2]);
    feet = vec(r.int(-4, 4) + r.pick([0.5, 0.5, 0.3, 0.7, 0.1]) + d[0], r.pick([78, 79, 80, 80, 80, 81]) + r.pick(RISE) + d[1], r.int(-4, 4) + r.pick([0.5, 0.5, 0.3, 0.9]) + d[2]);
  } else if (m < 18) {
    // a box 1.5 high (or 1 wide) whose top (or side) lies just past a power of two: its extent may round under the size
    world = EMPTY;
    const p = 2 ** r.int(1, 8);
    feet = vec(r.chance(0.4) ? 2 ** r.int(1, 6) - 0.5 * r.next() : r.range(-3, 3), p - 1.5 * r.next(), r.chance(0.3) ? 2 ** r.int(1, 6) - 0.5 * r.next() : r.range(-3, 3));
    center = vec(feet.x + r.range(-1, 1), feet.y + r.range(0, 3), feet.z + r.range(-1, 1));
    height = r.chance(0.8) ? 1.5 : 1.8;
    width = r.chance(0.5) ? 1 : 0.6;
    if (r.chance(0.5)) {
      // the same box beside a few blocks
      world = gridWorld(r, 4, 0.3, Math.floor(feet.x) - 1, Math.floor(feet.y) - 1, Math.floor(feet.z) - 1);
    }
  } else {
    // odd places and sizes that still return: NaN, -0, sizes in [-0.5, 0], the centre on the box. A size of -0.5 only
    // where the box's sides are exact (else its extent may round under -0.5, and the call would not return).
    world = r.pick(grids);
    center = vec(r.int(1, 6) + 0.5, r.int(1, 6) + r.pick([0, 0.5]), r.int(1, 6) + 0.5);
    feet = r.pick([
      vec(NaN, center.y, center.z),
      vec(center.x, NaN, center.z),
      vec(-0, -0, -0),
      vec(center.x, center.y - 1, center.z),
      vec(center.x + 0.25, center.y - 1, center.z - 0.25),
      vec(center.x, center.y, center.z),
      vec(center.x + 1, center.y - 0.5, center.z)
    ]);
    height = r.pick([1.8, -0.25, -0.5, 0, NaN, 1.5, undefined]);
    width = r.pick([0.6, -0.25, -0.5, 0, NaN, 1, undefined]);
  }
  const argc = width !== undefined ? 5 : height !== undefined ? 4 : r.chance(0.3) ? 5 : 3;
  if (argc === 3) return [world, center, feet];
  if (argc === 4) return [world, center, feet, height];
  return [world, center, feet, height, width];
}

test("clean1: the constants of the explosion and the player's box", () => {
  assert.equal(CRYSTAL_POWER, 6);
  assert.equal(PLAYER_WIDTH, 0.6);
  assert.equal(PLAYER_HEIGHT, 1.8);
});

test("clean1: blastDamage's answers on 200,000 seeded inputs hold the recorded digest", () => {
  const r = new Seeded(20261219);
  const fold = new Fold();
  const call = blastDamage as (...args: unknown[]) => unknown;
  for (let i = 0; i < 200_000; i++) {
    const args = damageCase(r);
    fold.call(() => call(...args));
  }
  // out of the types: the options null within reach and beyond it, the feet null
  fold.call(() => call(vec(1, 0, 0), vec(0, 0, 0), 1, null));
  fold.call(() => call(vec(20, 0, 0), vec(0, 0, 0), 1, null));
  fold.call(() => call(null, vec(0, 0, 0), 1));
  assert.equal(fold.count, 200_003);
  assert.equal(fold.digest(), BLAST_DIGEST);
});

test("clean1: bodyExposure's answers on 12,000 seeded inputs hold the recorded digest", () => {
  const r = new Seeded(20261220);
  const grids: World[] = [];
  for (let i = 0; i < 24; i++) grids.push(gridWorld(r, 8, r.pick([0.1, 0.25, 0.4, 0.6]), 0, 0, 0));
  const fold = new Fold();
  const call = bodyExposure as (...args: unknown[]) => unknown;
  for (let i = 0; i < 12_000; i++) {
    const args = seenCase(r, grids);
    fold.call(() => call(...args));
  }
  // out of the types: null sizes (no default), the feet null, the centre null
  fold.call(() => call(EMPTY, vec(0, 0, 0), vec(1, 0, 0), null, null));
  fold.call(() => call(EMPTY, vec(0, 0, 0), null));
  fold.call(() => call(EMPTY, null, vec(0, 0, 0)));
  assert.equal(fold.count, 12_003);
  assert.equal(fold.digest(), SEEN_DIGEST);
});
