// clean1: vanillaStep.ts was written anew from a description of its behaviour (docs/phases/clean1.md). This test holds
// it to the behaviour of the file it replaced, bit for bit, with no copy of its logic: per export a fixed seeded set of
// 100,000 or 200,000 inputs (positions at and about cell borders and the tolerances of 1e-7 and 1e-5, the velocity cut at
// 0.003, float32 rounding points, steps from 0 to past the step height, both ground flags, every walk input, odd values
// where numbers and flags are read, random worlds dense and sparse, odd answers and a callback that throws), and every
// output, every thrown error and every call of the world callback, in order, folded into one SHA-256 digest. The digests
// were printed by the replaced file (CLEAN1_PRINT=1 prints them) and are written in below. A changed digest is a changed
// behaviour: find the regression, or say in the round that makes it why the behaviour changes.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { boxAt, cellsIn, collideAxis, collideMove, HALF_WIDTH, HEIGHT, STEP, stepHeights, vanillaCollide, vanillaDrift, vanillaTick, type Box, type Solid, type V3, type VanillaState, type Walk } from "./vanillaStep";

/** Inputs per export: 200,000; 100,000 for the four that walk the world, whose every input asks the callback about 100 to
 *  200 cells. */
const COUNTS: Record<string, number> = {
  boxAt: 200_000,
  cellsIn: 100_000,
  collideAxis: 200_000,
  collideMove: 200_000,
  stepHeights: 200_000,
  vanillaCollide: 100_000,
  vanillaTick: 100_000,
  vanillaDrift: 100_000
};

/** The digests the old file gave. */
const DIGESTS: Record<string, string> = {
  boxAt: "6c8ae647e66eea26b58e1c5ba23b071848eacf36d98607b97533a17b2615840e",
  cellsIn: "dcf704c6b68bae7fffd965630e0d2563defe49ca77d002c37d08eb35bf3af4b8",
  collideAxis: "42b610274a766cf48e5bcfa5c36ae691d40a670ff1ce46d1cc77aa5eefbd8b45",
  collideMove: "8cc900c6cd692dd94889d7d5050aaa7e6195694b22273123f666082e3e1e260b",
  stepHeights: "1400132678cc515e836beade617ffd49da532de8194c84a500f707c98970a27d",
  vanillaCollide: "8a8ad30d3e54ddc5f1c8814b5481e302192f0114f9937d8a5785dba0369155d4",
  vanillaTick: "45841135eac539c50b4027e312186fbf49bcb3cbc232c578204d3394211d6aa4",
  vanillaDrift: "9c233fc8e06d38bbfad861def94ee5e6a2f11f70b477ae065c578d47b01d9a94"
};

// ---- a seeded generator (sfc32, seeded by splitmix32) ----------------------------------------------------------------------
class Rng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;
  constructor(seed: number) {
    let s = seed >>> 0;
    const next = (): number => {
      s = (s + 0x9e3779b9) >>> 0;
      let z = s;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
      return (z ^ (z >>> 16)) >>> 0;
    };
    this.a = next();
    this.b = next();
    this.c = next();
    this.d = next();
    for (let i = 0; i < 12; i++) this.u32();
  }
  u32(): number {
    const t = (((this.a + this.b) >>> 0) + this.d) >>> 0;
    this.d = (this.d + 1) >>> 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) >>> 0;
    this.c = ((this.c << 21) | (this.c >>> 11)) >>> 0;
    this.c = (this.c + t) >>> 0;
    return t;
  }
  /** Uniform in [0, 1) with 32 bits: for choices. */
  unit(): number {
    return this.u32() / 4294967296;
  }
  /** Uniform in [0, 1) with 53 bits: for values. */
  float(): number {
    return ((this.u32() >>> 5) * 67108864 + (this.u32() >>> 6)) / 9007199254740992;
  }
  int(lo: number, hi: number): number {
    return lo + Math.floor((this.u32() * (hi - lo + 1)) / 4294967296);
  }
  chance(p: number): boolean {
    return this.u32() < p * 4294967296;
  }
  pick<T>(xs: readonly T[]): T {
    return xs[Math.floor((this.u32() * xs.length) / 4294967296)];
  }
  sign(): number {
    return this.u32() & 1 ? 1 : -1;
  }
}

// ---- floats ----------------------------------------------------------------------------------------------------------
const F64 = new Float64Array(1);
const U32 = new Uint32Array(F64.buffer);
const LO = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1 ? 0 : 1;
const HI = 1 - LO;
/** x moved k float64 steps up (k > 0) or down (k < 0); finite x. */
function stepFloat(x: number, k: number): number {
  let v = x;
  for (let i = Math.abs(k); i > 0; i--) {
    if (v === 0) {
      v = k > 0 ? Number.MIN_VALUE : -Number.MIN_VALUE;
      continue;
    }
    F64[0] = v;
    if (v > 0 === k > 0) {
      U32[LO] = (U32[LO] + 1) >>> 0;
      if (U32[LO] === 0) U32[HI]++;
    } else {
      if (U32[LO] === 0) U32[HI]--;
      U32[LO] = (U32[LO] - 1) >>> 0;
    }
    v = F64[0];
  }
  return v;
}
const F32 = new Float32Array(1);
const W32 = new Uint32Array(F32.buffer);
/** The float32 next to a positive float32 x, above (k 1) or below (k -1). */
function near32(x: number, k: number): number {
  F32[0] = x;
  W32[0] += k;
  return F32[0];
}
const f32 = Math.fround;
const S = f32(0.6);
const S_UP = near32(S, 1);
const S_DOWN = near32(S, -1);
const MID_UP = (S + S_UP) / 2;
const MID_DOWN = (S_DOWN + S) / 2;
const G = -0.0784000015258789;
const SMALL = [0, ...[1e-7, 1e-5, 0.003].flatMap((l) => [l, stepFloat(l, 1), stepFloat(l, -1)]), 5e-8, 2e-7, 1e-8, 1e-12, 1e-16, 5e-6, 2e-5, 1e-5 + 1e-7, 0.001, 0.004, 1e-300, 5e-324, 1e-160, 1e-163, 1e-170];
const FRACS = [0, 0.3, 0.7, 0.5, 0.25, 0.92, 0.08, 0.2, 0.8, 0.6, 0.4, 0.1, 0.9, 0.31, 0.69, 0.999, 0.001, S, f32(0.4)];
const POWERS = [10, 20, 24, 30, 33, 40, 50];
const ODD = [NaN, Infinity, -Infinity, -0, 0];
const EXTREME = [1.7976931348623157e308, 5e-324, 2.2250738585072014e-308, 9007199254740992, 4503599627370496.5];
const SIZES = [0.3, 0.6, 1.8, 0.29999999999999993, 0.30000000000000004, 1.7999999999999998];
const SCALES = [1, 1, 10, 30];
const SHAPE_SIZES = [1, 0.5, 2];
const HAIRS = [0, 1e-7, 5e-8, 2e-7];
const HEIGHTS = [0, -0, S, S_UP, S_DOWN, stepFloat(S, 1), stepFloat(S, -1), MID_UP, stepFloat(MID_UP, 1), stepFloat(MID_UP, -1), MID_DOWN, stepFloat(MID_DOWN, -1), 0.6, 0.5, 1, 0.08, 1e-46, -1e-46, 7.1e-46, 0.1];
const TOPS = [1, 1, 1, 0.5, 2];
const STEPS = [0, -0, 0.6, S_UP, S_DOWN, 1, 0.5, 1.5, NaN, -1, Infinity];
const ODD_BASES = [NaN, -0, 1e6 + 0.5];
const PASSED_STEPS = [undefined, 0, -0, -1, NaN, 0.5, 1, 1.5, S, 0.6, S_UP];
const SCENE_STEPS = [1, 1.5, 2, 2.5, 3, 0.5, S];
const TALL_TOPS = [1, 1.5, 2, 2.5, 1.25, 2.75];
const RISE_HAIRS = [3e-8, 5e-8, 1e-7, 1.1e-7, 1e-11];
const FAR = [2 ** 20, 2 ** 24, 2 ** 26, 2 ** 27, 2 ** 28, 2 ** 29, 2 ** 30, 2 ** 31, 2 ** 33];
const SCENE_TOPS = [0, 0, 1e-7, -1e-7, 5e-8, 0.08, -G, 0.155, 0.3, 0.5, S, S_DOWN, S_UP, MID_UP, MID_DOWN, 0.6, 0.7, 1];
const SCENE_GAPS = [0, 0, 1e-7, 5e-8, 1e-5];
const SCENE_SPEEDS = [0, 1e-7, 1e-5, 0.003, 0.28, 0.215];
const SCENE_FALLS = [G, G, 0, -0.155, -0.3, -1e-7, -0.5, 0.2];
const SCENE_ACROSS = [0.5, 0.3, 0.7];
const SCENE_FLOORS = [60, 61, 62];
const SCENE_NOISE = [30, 100, 300];
const NOISE = [0, 0, 0, 30, 100, 250, 500, 800, 950];
const SPEEDS = [0.28, 0.2, 0.1, 0.098, 0.1274, 0.215, 0.3, 0.6];
const FALLS = [-0.155, -0.5, -0.2, -0.08, -1, 0.42, -0.15233600305318832];
const LIMITS = [0.003, stepFloat(0.003, 1), stepFloat(0.003, -1)];
const VERTICALS = [G, -0.15233600305318832, 0, -0.5, 0.42, -3.92];
const COMPS = [0.28, 0.2, -G, 0.155, 0.5, 0.6, 1, 0.3, 0.08];
const YAWS = [0, -0, Math.PI, -Math.PI, Math.PI / 2, -Math.PI / 2, 2 * Math.PI, 1e-300, 1e6, -1e6, 1e15];
const ODD_FLAGS = [1, 0, "", null];
const ODD_INPUTS = [1, 0, "", "go"];
const VEL_SCALES = [1, 1, 1.2, 0.8];

function small(r: Rng): number {
  return r.sign() * r.pick(SMALL);
}
function coord(r: Rng): number {
  const n = r.int(-3, 3);
  const k = r.unit();
  if (k < 0.3) return n + r.pick(FRACS) + (r.chance(0.5) ? small(r) : 0);
  if (k < 0.5) return n + r.float();
  if (k < 0.62) return n + small(r);
  if (k < 0.7) return stepFloat(n + r.pick(FRACS), r.int(-3, 3));
  if (k < 0.78) return r.sign() * 2 ** r.pick(POWERS) + n + r.pick(FRACS);
  if (k < 0.86) return stepFloat(n + r.sign() * 1e-7, r.int(-2, 2));
  return (r.float() * 2 - 1) * 6;
}
/** The powers of ten from 1e-8 to 1e8, written out: `10 ** n` is not the nearest double for every n on every version of
 *  Node (22 and 24 differ), and the inputs have to be the same everywhere for the digests to hold. */
const TENS = [1e-8, 1e-7, 1e-6, 1e-5, 1e-4, 1e-3, 1e-2, 1e-1, 1, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8];
function anyNum(r: Rng): number {
  const k = r.unit();
  if (k < 0.04) return NaN;
  if (k < 0.06) return r.sign() * Infinity;
  if (k < 0.1) return r.chance(0.5) ? 0 : -0;
  if (k < 0.15) return r.sign() * r.pick(EXTREME);
  if (k < 0.25) return r.sign() * r.pick(SIZES);
  if (k < 0.45) return small(r);
  if (k < 0.8) return coord(r) * r.pick(SCALES);
  return (r.float() * 2 - 1) * TENS[r.int(-8, 8) + 8];
}
function mkBox(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): Box {
  return { minX, minY, minZ, maxX, maxY, maxZ };
}
function playerBox(x: number, y: number, z: number): Box {
  return mkBox(x - 0.3, y, z - 0.3, x + 0.3, y + 1.8, z + 0.3);
}
function lowFace(r: Rng): number {
  return r.int(-3, 3) + (r.chance(0.6) ? small(r) : r.pick(FRACS));
}
function highFace(r: Rng, lo: number): number {
  return Math.max(lo, Math.floor(lo) + r.int(0, 3) + (r.chance(0.6) ? small(r) : r.pick(FRACS)));
}
function someBox(r: Rng): Box {
  const k = r.unit();
  if (k < 0.4) return playerBox(coord(r), coord(r), coord(r));
  if (k < 0.7) {
    const x = lowFace(r);
    const y = lowFace(r);
    const z = lowFace(r);
    return mkBox(x, y, z, highFace(r, x), highFace(r, y), highFace(r, z));
  }
  if (k < 0.95) {
    const x = coord(r);
    const y = coord(r);
    const z = coord(r);
    return mkBox(x, y, z, x + r.float() * 3, y + r.float() * 3, z + r.float() * 3);
  }
  // odd boxes near the origin: inverted, a NaN or a signed zero
  const x = r.int(-3, 3) + r.float();
  const y = r.int(-3, 3) + r.float();
  const z = r.int(-3, 3) + r.float();
  const b = mkBox(x, y, z, x + r.float() * 3 - 1.5, y + r.float() * 3 - 1.5, z + r.float() * 3 - 1.5);
  if (r.chance(0.4)) b[r.pick(FACE_NAMES)] = r.pick(ODD);
  return b;
}
const FACE_NAMES = ["minX", "minY", "minZ", "maxX", "maxY", "maxZ"] as const;
function span(lo: number, hi: number): number {
  const a = Math.floor(lo - 1e-7) - 1;
  const z = Math.floor(hi + 1e-7) + 1;
  return a === a && z === z ? Math.max(0, z - a + 1) : 0;
}
function scanCells(b: Box): number {
  return span(b.minX, b.maxX) * span(b.minY, b.maxY) * span(b.minZ, b.maxZ);
}

// ---- worlds ----------------------------------------------------------------------------------------------------------
interface World {
  /** Cuboids of solid cells, six numbers each (x0, y0, z0, x1, y1, z1, bounds included), and cuboids cut out of them. */
  fill: number[];
  clear: number[];
  seed: number;
  /** Solid in that many of a thousand other cells, by a hash of the cell. */
  permille: number;
  /** The answer's kind: 0 true/false, 1 1/0, 2 "s"/"", 3 {}/null. */
  answer: number;
  /** The call that throws, 0 for none. */
  throwAt: number;
}
function noise(seed: number, x: number, y: number, z: number): number {
  let h = (seed ^ 0x2545f491) >>> 0;
  h = Math.imul(h ^ (x | 0), 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h ^ (y | 0), 0x85ebca77);
  h ^= h >>> 13;
  h = Math.imul(h ^ (z | 0), 0xc2b2ae3d);
  h ^= h >>> 16;
  return (h >>> 0) % 1000;
}
function solidAt(w: World, x: number, y: number, z: number): boolean {
  const c = w.clear;
  for (let i = 0; i < c.length; i += 6) if (x >= c[i] && y >= c[i + 1] && z >= c[i + 2] && x <= c[i + 3] && y <= c[i + 4] && z <= c[i + 5]) return false;
  const f = w.fill;
  for (let i = 0; i < f.length; i += 6) if (x >= f[i] && y >= f[i + 1] && z >= f[i + 2] && x <= f[i + 3] && y <= f[i + 4] && z <= f[i + 5]) return true;
  return w.permille > 0 && noise(w.seed, x, y, z) < w.permille;
}
function worldAbout(r: Rng, b: Box): World {
  const fx = Number.isFinite(b.minX) ? Math.floor(b.minX) : 0;
  const fy = Number.isFinite(b.minY) ? Math.floor(b.minY) : 0;
  const fz = Number.isFinite(b.minZ) ? Math.floor(b.minZ) : 0;
  const w: World = { fill: [], clear: [], seed: r.u32(), permille: r.pick(NOISE), answer: r.chance(0.04) ? r.int(1, 3) : 0, throwAt: r.chance(0.01) ? r.int(1, 120) : 0 };
  if (r.chance(0.6)) {
    const top = fy - (r.chance(0.8) ? 1 : r.int(0, 2));
    w.fill.push(fx - 4, top - 2, fz - 4, fx + 4, top, fz + 4);
    if (r.chance(0.4)) {
      const at = r.int(-2, 2);
      const wide = r.int(1, 2);
      const low = top - r.int(0, 2);
      if (r.chance(0.5)) w.clear.push(fx - 4, low, fz + at, fx + 4, top, fz + at + wide - 1);
      else w.clear.push(fx + at, low, fz - 4, fx + at + wide - 1, top, fz + 4);
    }
  }
  for (let i = r.int(0, 3); i > 0; i--) {
    const x = fx + r.int(-2, 2);
    const z = fz + r.int(-2, 2);
    const y = fy + r.int(-1, 2);
    w.fill.push(x, y, z, x + r.int(0, 2), y + r.int(0, 2), z + r.int(0, 2));
  }
  if (r.chance(0.15)) w.fill.push(fx - 3, fy + 2, fz - 3, fx + 3, fy + 2 + r.int(0, 1), fz + 3);
  return w;
}
interface Scene {
  pos: V3;
  m: V3;
  world: World;
  ground: boolean;
  step: number | undefined;
}
/** A wall ahead whose top is a little over the feet, the box's front at or near its face, a move that reaches it. */
function stepScene(r: Rng): Scene {
  const alongX = r.chance(0.5);
  const s = r.sign();
  const step = r.chance(0.2) ? (r.chance(0.85) ? r.pick(SCENE_STEPS) : r.float() * 3) : undefined;
  // with a step of 1 or more, now and then a wall that high: float32's rounding of a height there passes 1e-7
  const tall = step !== undefined && step >= 1 && r.chance(0.5);
  const top = tall ? (r.chance(0.5) ? r.pick(TALL_TOPS) : r.float() * step) : r.chance(0.8) ? r.pick(SCENE_TOPS) : r.float() * (r.chance(0.5) ? 0.7 : 1.6);
  const feet = 64 - top;
  const wallCell = s > 0 ? r.int(1, 3) : -r.int(1, 3);
  const face = s > 0 ? wallCell : wallCell + 1;
  const gap = r.chance(0.7) ? r.pick(SCENE_GAPS) : r.float() * (r.chance(0.5) ? 0.1 : 0.35);
  const centre = face - s * (0.3 + gap);
  const across = r.int(-1, 1) + (r.chance(0.75) ? r.pick(SCENE_ACROSS) : r.float());
  const pos = alongX ? { x: centre, y: feet, z: across } : { x: across, y: feet, z: centre };
  const speed = gap + (r.chance(0.85) ? r.pick(SCENE_SPEEDS) : r.float() * 0.3);
  const side = r.chance(0.3) ? r.sign() * r.float() * 0.3 : 0;
  let fall = r.chance(0.9) ? r.pick(SCENE_FALLS) : r.float() * -0.6;
  if (r.chance(0.15)) {
    // rising to the wall's top, about the height whose float32 is a candidate
    const d = 64 - feet;
    const h = f32(d);
    const k = r.int(0, 5);
    fall = k === 0 ? d : k === 1 ? h : k === 2 ? stepFloat(h, r.int(-3, 3)) : k === 3 ? h + r.sign() * r.pick(RISE_HAIRS) : k === 4 ? d - r.pick(RISE_HAIRS) : (h + near32(h, r.sign())) / 2;
  }
  const m = alongX ? { x: s * speed, y: fall, z: side } : { x: side, y: fall, z: s * speed };
  const high = Math.max(r.int(1, 3), tall ? Math.ceil(top) + 1 : 0);
  const w: World = { fill: [], clear: [], seed: r.u32(), permille: r.chance(0.2) ? r.pick(SCENE_NOISE) : 0, answer: 0, throwAt: 0 };
  if (alongX) w.fill.push(wallCell, 64 - high, -4, wallCell, 63, 4);
  else w.fill.push(-4, 64 - high, wallCell, 4, 63, wallCell);
  if (r.chance(0.4)) {
    const up = 64 + r.int(0, 1);
    if (alongX) w.fill.push(wallCell, 64, -4, wallCell, up, 4);
    else w.fill.push(-4, 64, wallCell, 4, up, wallCell);
  }
  const floorTop = r.chance(0.75) ? r.pick(SCENE_FLOORS) : 63 - Math.ceil(top);
  if (r.chance(0.7) && floorTop < feet - 0.01) w.fill.push(-5, floorTop - 1, -5, 5, floorTop, 5);
  if (r.chance(0.15)) w.fill.push(-4, 66, -4, 4, 67, 4);
  const ground = r.chance(0.85);
  if (r.chance(0.05)) {
    // the scene far out, where float64's spacing is near or over the tolerances
    const big = r.sign() * r.pick(FAR);
    const which = r.int(0, 3);
    const ox = which === 0 || which === 3 ? big : 0;
    const oy = which === 1 || which === 3 ? big : 0;
    const oz = which === 2 || which === 3 ? big : 0;
    pos.x += ox;
    pos.y += oy;
    pos.z += oz;
    for (let i = 0; i < w.fill.length; i += 3) {
      w.fill[i] += ox;
      w.fill[i + 1] += oy;
      w.fill[i + 2] += oz;
    }
  }
  return { pos, m, world: w, ground, step };
}

// ---- the digest ------------------------------------------------------------------------------------------------------
/** Key lists met so far (an object's own keys in order), each with a number made from its characters. */
const keyLists: string[][] = [];
const keyListIds: number[] = [];
function keyListId(keys: string[]): number {
  search: for (let i = 0; i < keyLists.length; i++) {
    const known = keyLists[i];
    if (known.length !== keys.length) continue;
    for (let j = 0; j < keys.length; j++) if (known[j] !== keys[j]) continue search;
    return keyListIds[i];
  }
  const text = keys.join(",");
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  keyLists.push(keys);
  keyListIds.push(h >>> 0);
  return h >>> 0;
}
/** What goes into the digest: every number of a result as its float64 (one NaN for all), and after each call two words and a
 *  count. One word folds the rest of the result in order (kinds, an object's keys and whether it is a plain object, lengths,
 *  booleans, characters, where a NaN stood), one the world's calls (every coordinate, in order). */
class Fold {
  private readonly nums = new Float64Array(8192);
  private n = 0;
  private readonly hash = createHash("sha256");
  private shape = 0x243f6a88;
  private count = 0;
  private push(v: number): void {
    this.nums[this.n++] = v;
    if (this.n === 8192) {
      this.hash.update(new Uint8Array(this.nums.buffer));
      this.n = 0;
    }
  }
  private mark(k: number): void {
    const h = Math.imul(this.shape ^ k, 0x9e3779b1);
    this.shape = h ^ (h >>> 15);
  }
  private num(v: number): void {
    if (v === v) this.push(v);
    else {
      this.mark(0x7ff80000 + this.count);
      this.push(0);
    }
    this.count++;
  }
  value(v: unknown): void {
    if (typeof v === "number") this.num(v);
    else if (typeof v === "boolean") this.mark(v ? 3 : 2);
    else if (Array.isArray(v)) {
      this.mark(5);
      this.mark(v.length);
      for (let i = 0; i < v.length; i++) this.value(v[i]);
    } else if (v !== null && typeof v === "object") {
      const keys = Object.keys(v);
      this.mark(Object.getPrototypeOf(v) === Object.prototype ? 6 : 7);
      this.mark(keyListId(keys));
      for (let i = 0; i < keys.length; i++) this.value((v as Record<string, unknown>)[keys[i]]);
    } else if (typeof v === "string") {
      this.mark(8);
      this.mark(v.length);
      for (let i = 0; i < v.length; i++) this.mark(v.charCodeAt(i));
    } else this.mark(v === undefined ? 9 : v === null ? 10 : 11);
  }
  /** One call of an export: its result or its throw, the world's calls, and now and then the arguments as the call left them.
   *  (No closure is made per input: under tsx every function made gets its name set, which costs more than most calls.) */
  record(run: Run, callArgs: unknown[], args: readonly unknown[], withArgs: boolean): void {
    callCount = 0;
    callLane = 0x6a09e667;
    this.count = 0;
    try {
      this.value((run as unknown as (...a: unknown[]) => unknown)(...callArgs));
    } catch (e) {
      this.mark(12);
      this.value(`${(e as Error).constructor.name}: ${(e as Error).message}`);
    }
    if (withArgs) {
      this.mark(13);
      this.value(args);
    }
    this.push(this.shape);
    this.push(callCount);
    this.push(callLane);
  }
  digest(): string {
    this.hash.update(new Uint8Array(this.nums.buffer, 0, this.n * 8));
    this.n = 0;
    return this.hash.digest("hex");
  }
}
function answerOf(kind: number, s: boolean): unknown {
  return kind === 0 ? s : kind === 1 ? (s ? 1 : 0) : kind === 2 ? (s ? "s" : "") : s ? {} : null;
}
/** The world as the callback: every call into the digest, the answer as the world says, the throw where it says. */
type Run = (...args: never[]) => unknown;
let world: World = { fill: [], clear: [], seed: 0, permille: 0, answer: 0, throwAt: 0 };
/** The world's calls of the export call being run (both start anew at each call): how many, and every coordinate folded in
 *  order into one word. */
let callCount = 0;
let callLane = 0x6a09e667;
/** A coordinate that is not an int32, or is -0: by its float64 bits. */
function wideCall(lane: number, x: number, y: number, z: number): number {
  let h = Math.imul(lane ^ 0x7ff00000, 0x27d4eb2f);
  F64[0] = x;
  h = Math.imul(h ^ (h >>> 15) ^ U32[0], 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 13) ^ U32[1], 0x85ebca77);
  F64[0] = y;
  h = Math.imul(h ^ (h >>> 15) ^ U32[0], 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 13) ^ U32[1], 0x85ebca77);
  F64[0] = z;
  h = Math.imul(h ^ (h >>> 15) ^ U32[0], 0x9e3779b1);
  return Math.imul(h ^ (h >>> 13) ^ U32[1], 0x85ebca77);
}
/** The world of the input being run, as the callback: every call into the digest, the answer as the world says, the throw where
 *  it says. */
const SOLID = ((x: number, y: number, z: number): unknown => {
  let h = callLane;
  if ((x | 0) === x && (y | 0) === y && (z | 0) === z && (x !== 0 || 1 / x > 0) && (y !== 0 || 1 / y > 0) && (z !== 0 || 1 / z > 0)) {
    h = Math.imul(h ^ x, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15) ^ y, 0x85ebca77);
    h = Math.imul(h ^ (h >>> 13) ^ z, 0xc2b2ae3d);
  } else h = wideCall(h, x, y, z);
  callLane = h ^ (h >>> 16);
  const n = ++callCount;
  const w = world;
  if (n === w.throwAt) throw new Error(`stop at call ${n}`);
  return w.answer === 0 ? solidAt(w, x, y, z) : answerOf(w.answer, solidAt(w, x, y, z));
}) as Solid;
/** Now and then a vector that is not a plain {x, y, z}: another key order, an extra key, a class instance. */
class P3 {
  constructor(
    public x: number,
    public y: number,
    public z: number
  ) {}
  length(): number {
    return Math.hypot(this.x, this.y, this.z);
  }
}
function vec(r: Rng, x: number, y: number, z: number): V3 {
  if (!r.chance(0.03)) return { x, y, z };
  const k = r.int(0, 2);
  return k === 0 ? { z, x, y } : k === 1 ? ({ x, y, z, w: 5 } as V3) : new P3(x, y, z);
}
/** An odd value where a flag is read, now and then (flags are read for their truth). */
function flag(r: Rng, p: number, odd: readonly unknown[]): boolean {
  return (r.chance(0.02) ? r.pick(odd) : r.chance(p)) as boolean;
}

// ---- the inputs ------------------------------------------------------------------------------------------------------
const AXES = ["x", "y", "z"] as const;
const LOW_FACE = { x: "minX", y: "minY", z: "minZ" } as const;
const HIGH_FACE = { x: "maxX", y: "maxY", z: "maxZ" } as const;
function fin(v: number): number {
  return Number.isFinite(v) ? v : 0;
}
/** A shape's two faces on one axis about the box's faces lo and hi: across both, at a face give or take the tolerance and a
 *  float step, just past a face, inside, or a hair from it. Into FACE_LO and FACE_HI. */
let FACE_LO = 0;
let FACE_HI = 0;
function facesNear(r: Rng, lo: number, hi: number): void {
  const size = r.chance(0.75) ? r.pick(SHAPE_SIZES) : r.float();
  switch (r.int(0, 6)) {
    case 0:
      FACE_LO = lo - r.float();
      FACE_HI = hi + r.float();
      return;
    case 1:
      FACE_HI = stepFloat(lo + 1e-7, r.int(-2, 2));
      FACE_LO = FACE_HI - size;
      return;
    case 2:
      FACE_LO = stepFloat(hi - 1e-7, r.int(-2, 2));
      FACE_HI = FACE_LO + size;
      return;
    case 3:
      FACE_LO = stepFloat(hi + (r.chance(0.5) ? small(r) : r.float() * 1.5), r.int(-2, 2));
      FACE_HI = FACE_LO + size;
      return;
    case 4:
      FACE_HI = stepFloat(lo - (r.chance(0.5) ? small(r) : r.float() * 1.5), r.int(-2, 2));
      FACE_LO = FACE_HI - size;
      return;
    case 5:
      FACE_LO = lo + r.float() * (hi - lo);
      FACE_HI = FACE_LO + size;
      return;
    default:
      FACE_HI = lo + r.sign() * r.pick(HAIRS);
      FACE_LO = FACE_HI - size;
  }
}
/** A shape about the box: a cell near it, faces at its faces give or take the tolerance and a float step, or any box. */
function shapeNear(r: Rng, b: Box): Box {
  const k = r.unit();
  if (k < 0.45) {
    const x = Math.floor(fin(b.minX)) + r.int(-1, 2);
    const y = Math.floor(fin(b.minY)) + r.int(-1, 2);
    const z = Math.floor(fin(b.minZ)) + r.int(-1, 2);
    return mkBox(x, y, z, x + 1, y + 1, z + 1);
  }
  if (k >= 0.85) return someBox(r);
  facesNear(r, fin(b.minX), fin(b.maxX));
  const minX = FACE_LO;
  const maxX = FACE_HI;
  facesNear(r, fin(b.minY), fin(b.maxY));
  const minY = FACE_LO;
  const maxY = FACE_HI;
  facesNear(r, fin(b.minZ), fin(b.maxZ));
  return mkBox(minX, minY, FACE_LO, maxX, maxY, FACE_HI);
}
function shapesNear(r: Rng, b: Box, max: number): Box[] {
  const out: Box[] = [];
  for (let i = r.chance(0.08) ? 0 : r.int(1, max); i > 0; i--) out.push(shapeNear(r, b));
  return out;
}
/** A move along an axis: any, tiny, the exact gap to a shape give or take a float step, odd, or about a step's length. */
function moveFor(r: Rng, b: Box, shapes: readonly Box[], axis: "x" | "y" | "z"): number {
  const k = r.unit();
  if (k < 0.3) return (r.float() * 2 - 1) * 1.5;
  if (k < 0.52) return small(r);
  if (k < 0.75 && shapes.length > 0) {
    const s = r.pick(shapes);
    const gap = r.chance(0.5) ? s[LOW_FACE[axis]] - b[HIGH_FACE[axis]] : s[HIGH_FACE[axis]] - b[LOW_FACE[axis]];
    return (Number.isFinite(gap) ? stepFloat(gap, r.int(-2, 2)) : gap) + (r.chance(0.3) ? small(r) : 0);
  }
  if (k < 0.8) return r.pick(ODD);
  return r.sign() * (r.float() * 0.6 + r.pick(HAIRS));
}
function comp(r: Rng): number {
  const k = r.unit();
  if (k < 0.15) return 0;
  if (k < 0.2) return -0;
  if (k < 0.42) return small(r);
  if (k < 0.47) return r.pick(ODD);
  if (k < 0.8) return (r.float() * 2 - 1) * 0.8;
  return r.sign() * r.pick(COMPS);
}
/** A height over the box's floor: at and about the step and the float32 rounding points, or any. */
function height(r: Rng): number {
  const k = r.unit();
  if (k < 0.35) return r.pick(HEIGHTS);
  if (k < 0.55) {
    const v = f32(r.float() * 0.7);
    return stepFloat((v + near32(v, 1)) / 2, r.int(-1, 1));
  }
  if (k < 0.75) return r.float() * 2 - 0.5;
  if (k < 0.85) return small(r);
  if (k < 0.9) return r.pick(ODD);
  return f32(r.float() * 0.7);
}
function across(r: Rng): number {
  const n = r.int(-2, 2);
  const k = r.unit();
  if (k < 0.45) return n + (r.chance(0.5) ? 0.3 : 0.7) + (r.chance(0.6) ? small(r) : 0);
  if (k < 0.6) return n + 0.5;
  if (k < 0.7) return stepFloat(n + (r.chance(0.5) ? 0.3 : 0.7), r.int(-3, 3));
  return n + r.float();
}
const FEET_FRACS = [0.92, 0.08, 0.4, 0.6, S];
const FEET_HAIRS = [1e-5, 1e-5 + 1e-7, 9.9e-6, 2e-5];
function playerPos(r: Rng): V3 {
  const n = r.int(62, 65);
  const k = r.unit();
  const y = k < 0.4 ? n : k < 0.55 ? n + small(r) : k < 0.65 ? n + r.pick(FEET_FRACS) : k < 0.75 ? stepFloat(n, r.int(-3, 3)) : k < 0.82 ? n + r.sign() * r.pick(FEET_HAIRS) : n + r.float();
  return { x: across(r), y, z: across(r) };
}
function hMove(r: Rng): number {
  const k = r.unit();
  if (k < 0.2) return 0;
  if (k < 0.5) return r.sign() * r.float() * 0.35;
  if (k < 0.65) return r.sign() * r.pick(SPEEDS);
  if (k < 0.85) return small(r);
  if (k < 0.87) return -0;
  if (k < 0.88) return NaN;
  return r.sign() * r.float() * 1.2;
}
function vMove(r: Rng): number {
  const k = r.unit();
  if (k < 0.3) return G;
  if (k < 0.4) return 0;
  if (k < 0.5) return r.pick(FALLS);
  if (k < 0.65) return small(r);
  if (k < 0.66) return r.chance(0.5) ? NaN : -0;
  return r.float() * 1.6 - 1.1;
}
function velComp(r: Rng, up: boolean): number {
  const k = r.unit();
  if (k < 0.15) return r.sign() * r.pick(LIMITS);
  if (k < 0.25) return r.chance(0.5) ? 0 : -0;
  if (k < 0.35) return small(r);
  if (up && k < 0.6) return r.pick(VERTICALS);
  if (k < 0.99) return r.sign() * r.float() * (up ? 1 : 0.45);
  return NaN;
}
function tickInput(r: Rng): { s: VanillaState; world: World } {
  if (r.chance(0.3)) {
    const sc = stepScene(r);
    return { s: { pos: sc.pos, vel: vec(r, sc.m.x * r.pick(VEL_SCALES), sc.m.y, sc.m.z * r.pick(VEL_SCALES)), onGround: sc.ground }, world: sc.world };
  }
  const pos = playerPos(r);
  const onGround = flag(r, 0.5, ODD_FLAGS);
  return { s: { pos, vel: vec(r, velComp(r, false), velComp(r, true), velComp(r, false)), onGround }, world: worldAbout(r, playerBox(pos.x, pos.y, pos.z)) };
}

/** Yaws at which a forward input from rest pushes along x by exactly 1e-5 (or one float step more or less), each with the
 *  ground flag and the sprint of its rate: [yaw, onGround, sprint]. A negative yaw pushes toward +x. */
const EXACT_YAWS: ReadonlyArray<readonly [number, boolean, boolean]> = [
  [-0.00010204081299709046, true, false],
  [0.00010204081299709046, true, false],
  [-0.00007849293706780991, true, true],
  [0.00007849293706780991, true, true],
  [-0.0005102041052416874, false, false],
  [0.0005102041052416874, false, false],
  [-0.0003924647006344218, false, true],
  [0.0003924647006344218, false, true],
  [-0.00010204081299709047, true, false],
  [-0.00010204081299709044, true, false],
  [0.00010204081299709047, true, false],
  [0.00010204081299709044, true, false]
];
/** At rest on a floor, the box's side touching a wall (or not), a forward input with one of the yaws above. */
function touchingInput(r: Rng): { s: VanillaState; w: Walk; world: World } {
  const [yaw, onGround, sprint] = r.pick(EXACT_YAWS);
  const plus = yaw < 0;
  const z = r.int(-1, 1) + r.pick(SCENE_ACROSS);
  const fill = [-3, 60, -3, 3, 63, 3];
  if (r.chance(0.8)) fill.push(plus ? 1 : -1, 64, -3, plus ? 1 : -1, 65, 3);
  return {
    s: { pos: { x: plus ? 0.7 : 0.3, y: 64, z }, vel: { x: r.chance(0.8) ? 0 : r.sign() * r.pick(SMALL), y: onGround ? G : -0.1, z: 0 }, onGround },
    w: { forward: true, sprint, yaw },
    world: { fill, clear: [], seed: 0, permille: 0, answer: 0, throwAt: 0 }
  };
}

/** Per export: one seeded input, run and folded. */
const RUNS: Record<string, (r: Rng, f: Fold, args: boolean) => void> = {
  boxAt: (r, f, args) => {
    const p = vec(r, anyNum(r), anyNum(r), anyNum(r));
    f.record(boxAt, [p], [p], args);
  },
  cellsIn: (r, f, args) => {
    let b = someBox(r);
    while (scanCells(b) > 216) b = someBox(r);
    world = worldAbout(r, b);
    f.record(cellsIn, [SOLID, b], [b], args);
  },
  collideAxis: (r, f, args) => {
    const axis = r.pick(AXES);
    const b = someBox(r);
    const shapes = shapesNear(r, b, 7);
    const d = moveFor(r, b, shapes, axis);
    f.record(collideAxis, [axis, b, shapes, d], [b, shapes], args);
  },
  collideMove: (r, f, args) => {
    if (r.chance(0.015)) {
      // a box whose top (bottom) is -0 under (over) a cube whose bottom (top) is -0, a move up (down) into it
      const up = r.chance(0.5);
      const x0 = r.int(-2, 1) + r.pick(FRACS);
      const z0 = r.int(-2, 1) + r.pick(FRACS);
      const b0 = up ? mkBox(x0, -1.8, z0, x0 + 0.6, -0, z0 + 0.6) : mkBox(x0, -0, z0, x0 + 0.6, 1.8, z0 + 0.6);
      const cx = Math.floor(x0);
      const cz = Math.floor(z0);
      const zeroShapes = [up ? mkBox(cx, -0, cz, cx + 1, 1, cz + 1) : mkBox(cx, -1, cz, cx + 1, -0, cz + 1)];
      if (r.chance(0.3)) zeroShapes.push(shapeNear(r, b0));
      const m0 = vec(r, r.chance(0.5) ? 0 : comp(r), (up ? 1 : -1) * (r.chance(0.5) ? r.float() : r.pick(SMALL)), r.chance(0.5) ? 0 : comp(r));
      f.record(collideMove, [m0, b0, zeroShapes], [m0, b0, zeroShapes], args);
      return;
    }
    const b = someBox(r);
    let x = comp(r);
    const y = comp(r);
    let z = comp(r);
    if (r.chance(0.1)) z = r.sign() * Math.abs(x);
    if (r.chance(0.05)) x = r.sign() * Math.abs(z);
    const shapes = shapesNear(r, b, 10);
    const m = vec(r, x, y, z);
    f.record(collideMove, [m, b, shapes], [m, b, shapes], args);
  },
  stepHeights: (r, f, args) => {
    const k = r.unit();
    const base = k < 0.3 ? 0 : k < 0.55 ? r.int(-5, 70) : k < 0.9 ? coord(r) : r.pick(ODD_BASES);
    const b = someBox(r);
    b.minY = base;
    const shapes: Box[] = [];
    for (let i = r.chance(0.08) ? 0 : r.int(1, 8); i > 0; i--) {
      const s = shapeNear(r, b);
      if (r.chance(0.75)) {
        const bottom = height(r);
        s.minY = base + bottom;
        s.maxY = base + (r.chance(0.12) ? height(r) : bottom + (r.chance(0.85) ? r.pick(TOPS) : r.float()));
      }
      shapes.push(s);
    }
    const step = r.chance(0.7) ? S : r.chance(0.9) ? r.pick(STEPS) : r.float();
    const mk = r.unit();
    const moved = mk < 0.3 && shapes.length > 0 ? f32((r.chance(0.5) ? r.pick(shapes).minY : r.pick(shapes).maxY) - b.minY) : mk < 0.5 ? 0 : mk < 0.55 ? -0 : mk < 0.6 ? NaN : mk < 0.8 ? f32(r.float() * 1.2 - 0.6) : r.float() * 1.2 - 0.6;
    f.record(stepHeights, [b, shapes, step, moved], [b, shapes], args);
  },
  vanillaCollide: (r, f, args) => {
    if (r.chance(0.3)) {
      const sc = stepScene(r);
      const b = playerBox(sc.pos.x, sc.pos.y, sc.pos.z);
      world = sc.world;
      f.record(vanillaCollide, sc.step === undefined ? [SOLID, b, sc.m, sc.ground] : [SOLID, b, sc.m, sc.ground, sc.step], [b, sc.m], args);
      return;
    }
    let b: Box;
    if (r.chance(0.8)) {
      const p = playerPos(r);
      b = playerBox(p.x, p.y, p.z);
    } else b = someBox(r);
    if (!Number.isFinite(b.minX + b.minY + b.minZ + b.maxX + b.maxY + b.maxZ) || scanCells(b) > 2000) b = playerBox(0.3, 64, 0.3);
    const m = vec(r, hMove(r), vMove(r), hMove(r));
    const ground = flag(r, 0.5, ODD_FLAGS);
    const passStep = r.chance(0.15);
    const step = r.chance(0.9) ? r.pick(PASSED_STEPS) : r.float() * 2;
    world = worldAbout(r, b);
    f.record(vanillaCollide, passStep ? [SOLID, b, m, ground, step] : [SOLID, b, m, ground], [b, m], args);
  },
  vanillaTick: (r, f, args) => {
    if (r.chance(0.02)) {
      const t = touchingInput(r);
      world = t.world;
      f.record(vanillaTick, [SOLID, t.s, t.w], [t.s, t.w], args);
      return;
    }
    const t = tickInput(r);
    const k = r.unit();
    const yaw = k < 0.3 ? r.pick(YAWS) : k < 0.97 ? r.float() * 14 - 7 : r.pick(ODD);
    const w: Walk = { forward: flag(r, 0.7, ODD_INPUTS), sprint: flag(r, 0.5, ODD_INPUTS), yaw };
    world = t.world;
    f.record(vanillaTick, [SOLID, t.s, w], [t.s, w], args);
  },
  vanillaDrift: (r, f, args) => {
    const t = tickInput(r);
    world = t.world;
    f.record(vanillaDrift, [SOLID, t.s], [t.s], args);
  }
};

test("clean1: the constants", () => {
  assert.ok(Object.is(HALF_WIDTH, 0.3));
  assert.ok(Object.is(HEIGHT, 1.8));
  assert.ok(Object.is(STEP, Math.fround(0.6)));
});

for (const [name, run] of Object.entries(RUNS)) {
  test(`clean1: ${name} over ${COUNTS[name]} seeded inputs, its outputs and the world's calls in one digest`, () => {
    const r = new Rng(0x5eed0000 + Object.keys(RUNS).indexOf(name));
    const f = new Fold();
    for (let i = 0, n = COUNTS[name]; i < n; i++) run(r, f, (i & 7) === 0);
    const digest = f.digest();
    if (process.env.CLEAN1_PRINT) console.log(`  ${name}: "${digest}",`);
    assert.equal(digest, DIGESTS[name], `${name}: its digest`);
  });
}
