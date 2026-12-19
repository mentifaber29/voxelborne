// clean1: boatMotion.ts held to its answers. Fixed seeded inputs for each of its functions (worlds of floors, walls,
// water still and flowing, falls, blocks with odd fields, places not loaded; speeds at the thresholds, NaN, the
// infinities, -0; scans without end in worlds loaded everywhere, stopped by the world) are folded into one SHA-256
// digest each, which was taken when the module was written anew from a description of its behaviour and proved equal
// to the code it replaced (docs/phases/clean1.md). A changed digest means a changed answer somewhere: find it before
// changing the digest.
import { createHash, type Hash } from "node:crypto";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BOAT_FORWARD, BOAT_GRAVITY, BOAT_HEIGHT, BOAT_WIDTH, EPS, NO_INPUT, boatBox, boatMedium, boatTick, floorFriction, waterUnder, type BoatBlock, type BoatInput, type BoatState, type BoatWorld } from "./boatMotion";

const DIGESTS: Record<string, string> = {
  boatBox: "86b69131f4c9534ff1c6236fcf91a31649f37901880b5ffa9192ac5ecbf2098f",
  floorFriction: "0dee93a786d8566cdc99af7677bec7697ec5b8436fe709897356daa90e177140",
  waterUnder: "abf2b645ba3506193c311bdc1758ac5b0ce4cece0644042648c267238e475cc4",
  boatMedium: "b2438f527201d62bef78c5f70a7e9dde69d765538eea9e06fb8235f31a74ee65",
  boatTick: "814a261242ee031b4526738428c7d9b2486215e5a82a7c294ed2f4492f0d057b",
  rides: "e9ac15c987385efa719c60c95e5cada838e87f2cbe507ef37384806bee729984",
  endless: "c6cefdd77897c7d00facc37eefd0e2885287fced8aa0d18f3dffc30e145eaaa1"
};
const COUNT = 100000;

// ---- a seeded generator (mulberry32), numbers of 53 bits
function rng(seed: number): { u: () => number; f: () => number; int: (n: number) => number; pick: <T>(a: readonly T[]) => T; chance: (p: number) => boolean; range: (a: number, b: number) => number } {
  let s = seed >>> 0;
  const u = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const f = (): number => (Math.floor(u() * 2097152) * 4294967296 + Math.floor(u() * 4294967296)) / 9007199254740992;
  return { u, f, int: (n) => Math.floor(f() * n), pick: (a) => a[Math.floor(f() * a.length)], chance: (p) => f() < p, range: (a, b) => a + f() * (b - a) };
}
type R = ReturnType<typeof rng>;

// ---- the fold: every value with its type, numbers as their float64 bits (one NaN), keys in their order; the bytes
// gathered in a buffer and hashed a buffer at a time
class Sink {
  private readonly buf = Buffer.alloc(1 << 16);
  private n = 0;
  private readonly hash: Hash = createHash("sha256");
  private room(k: number): void {
    if (this.n + k > this.buf.length) {
      this.hash.update(this.buf.subarray(0, this.n));
      this.n = 0;
    }
  }
  tag(c: string): void {
    this.room(1);
    this.buf[this.n++] = c.charCodeAt(0);
  }
  num(v: number): void {
    this.room(9);
    this.buf[this.n++] = 110;
    this.buf.writeDoubleLE(Number.isNaN(v) ? NaN : v, this.n);
    this.n += 8;
  }
  str(c: string, s: string): void {
    this.room(5 + 2 * s.length);
    this.buf[this.n++] = c.charCodeAt(0);
    this.buf.writeUInt32LE(s.length, this.n);
    this.n += 4;
    for (let i = 0; i < s.length; i++) {
      this.buf.writeUInt16LE(s.charCodeAt(i), this.n);
      this.n += 2;
    }
  }
  digest(): string {
    this.hash.update(this.buf.subarray(0, this.n));
    this.n = 0;
    return this.hash.digest("hex");
  }
}
function fold(h: Sink, v: unknown): void {
  if (typeof v === "number") h.num(v);
  else if (typeof v === "boolean") h.tag(v ? "T" : "F");
  else if (v === null) h.tag("0");
  else if (v === undefined) h.tag("u");
  else if (typeof v === "string") h.str("s", v);
  else if (Array.isArray(v)) {
    h.str("a", String(v.length));
    for (const x of v) fold(h, x);
  } else if (typeof v === "object") {
    const keys = Object.keys(v as object);
    h.str("o", String(keys.length));
    for (const k of keys) {
      h.str("k", k);
      fold(h, (v as Record<string, unknown>)[k]);
    }
  } else h.str("?", typeof v);
}
function foldCall(h: Sink, f: () => unknown): unknown {
  try {
    const v = f();
    fold(h, v);
    return v;
  } catch (e) {
    h.str("E", `${(e as Error).constructor.name}:${(e as Error).message}`);
    return undefined;
  }
}

// ---- blocks
const FULL = [0, 0, 0, 1, 1, 1];
const blk = (name: string, shapes: number[][], friction = 0.6, speedScale = 1, more: Record<string, unknown> = {}): BoatBlock => Object.freeze({ name, shapes: shapes.map((s) => Object.freeze(s)), friction, speedScale, ...more }) as BoatBlock;
const AIR = blk("air", []);
const STONE = blk("stone", [FULL]);
const FLOORS = [
  STONE,
  blk("ice", [FULL], 0.98),
  blk("blue_ice", [FULL], 0.989),
  blk("slime_block", [FULL], 0.8),
  blk("soul_sand", [[0, 0, 0, 1, 0.875, 1]], 0.6, 0.4),
  blk("honey_block", [[0.0625, 0, 0.0625, 0.9375, 0.9375, 0.9375]], 0.6, 0.4),
  blk("stone_slab", [[0, 0, 0, 1, 0.5, 1]]),
  blk("stone_stairs", [[0, 0, 0, 1, 0.5, 1], [0, 0.5, 0.5, 1, 1, 1]]),
  blk("white_carpet", [[0, 0, 0, 1, 0.0625, 1]]),
  blk("oak_fence", [[0.375, 0, 0.375, 0.625, 1.5, 0.625], [0.625, 0, 0.375, 1, 1.5, 0.625]])
];
const SOURCE_TOP = blk("water", [], 0.6, 1, { water: 8 / 9, source: true });
const SOURCE_FULL = blk("water", [], 0.6, 1, { water: 1, source: true });
const FLOW_FULL = blk("water", [], 0.6, 1, { water: 1, source: false });
const FLOWING = [1, 2, 3, 4, 5, 6, 7, 8].map((k) => blk("water", [], 0.6, 1, { water: k / 9, source: false }));
const WET = [blk("stone_slab", [[0, 0, 0, 1, 0.5, 1]], 0.6, 1, { water: 8 / 9, source: true }), blk("bubble_column", [], 0.6, 1, { water: 1, source: true }), blk("soul_sand", [[0, 0, 0, 1, 0.875, 1]], 0.6, 0.4, { water: 1, source: true })];
const SPECIAL = [NaN, Infinity, -Infinity, -0];
function oddBlock(r: R): BoatBlock {
  const c = (): number => (r.chance(0.05) ? r.pick(SPECIAL) : r.chance(0.6) ? r.pick([0, 1, 0.5, 0.875, 0.0625, 0.375, 0.625, 1.5, -0.5]) : r.range(-0.5, 1.5));
  const shapes: number[][] = [];
  for (let i = r.int(3); i > 0; i--) {
    const k = r.int(10);
    if (k < 7) {
      const a = [c(), c(), c()];
      const b = [c(), c(), c()];
      shapes.push([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])]);
    } else if (k < 9) shapes.push([c(), c(), c(), c(), c(), c()]);
    else shapes.push([c(), c(), c(), c()].slice(0, r.int(5)));
  }
  const more: Record<string, unknown> = {};
  const w = r.int(12);
  if (w < 3) more.water = r.pick([1, 8 / 9, 1 / 9, 0.5]);
  else if (w < 6) more.water = r.pick([NaN, Infinity, -0.5, 0, -0, 1.5, null, undefined]);
  if (r.chance(0.5)) more.source = r.pick([true, false, 1, 0, "yes", "", undefined]);
  const o: Record<string, unknown> = { name: r.pick(["stone", "slime_block", "water", "glass"]), shapes, friction: r.pick([0.6, 0.98, 0, -0.3, NaN, 1.5, r.f()]) };
  if (r.chance(0.9)) o.speedScale = r.pick([1, 1, 0.4, 0, NaN, null, r.range(0, 2)]);
  return Object.freeze({ ...o, ...more }) as unknown as BoatBlock;
}

// ---- worlds: a grid round an offset, null (not loaded) or air outside it, holes not loaded
interface Scene {
  world: BoatWorld;
  ox: number;
  oy: number;
  oz: number;
  heights: number[];
  exact: number[];
  faces: number[];
  bounded: boolean;
}
// A bottom whose box top plus 0.001 lands exactly on a water surface (the border of the check for water over the top),
// found by stepping a float64 at a time
const F64 = new Float64Array(1);
const I64 = new BigInt64Array(F64.buffer);
function coverBorder(surface: number): number {
  let y = surface - 0.5635;
  for (let i = 0; i < 64; i++) {
    const t = y + 0.5625 + 0.001;
    if (t === surface) return y;
    F64[0] = y;
    I64[0] += (y > 0) === t < surface ? 1n : -1n;
    y = F64[0];
  }
  return y;
}
function scene(r: R): Scene {
  const N = 9;
  const ox = r.pick([0, 0, -1000, 29999984, -7]);
  const oy = r.pick([0, 0, 63, -64, 200]);
  const oz = r.pick([0, 0, -333, -29999984, 5]);
  const kind = r.int(7);
  const odd = kind === 6;
  // odd blocks (infinite water, friction or speed factors over 1) can send the boat off without end: their scenes are
  // bounded, so every scan meets a place not loaded and ends
  const bounded = odd || r.chance(0.6);
  const SIDE = 2 * N + 1;
  const YS = 19;
  const cells: Array<BoatBlock | null> = new Array(SIDE * YS * SIDE).fill(AIR);
  const set = (x: number, y: number, z: number, b: BoatBlock | null): void => {
    cells[((x + N) * YS + (y + 6)) * SIDE + (z + N)] = b;
  };
  const heights: number[] = [];
  const faces: number[] = [];
  for (let x = -N; x <= N; x++) {
    for (let z = -N; z <= N; z++) {
      for (let y = -6; y <= 12; y++) set(x, y, z, y < -1 ? STONE : AIR);
      if (kind <= 1) set(x, -1, z, odd || r.chance(0.3) ? r.pick(FLOORS) : FLOORS[0]);
      else if (kind === 2) {
        // a pool: water `depth` deep, its top cell at y 0 a source or flowing
        for (let y = -3; y <= 0; y++) set(x, y, z, y === 0 ? (r.chance(0.8) ? SOURCE_TOP : r.pick(FLOWING)) : SOURCE_FULL);
      } else if (kind === 3) {
        for (let y = -5; y <= 4; y++) set(x, y, z, y === 4 ? r.pick([SOURCE_TOP, ...FLOWING]) : r.chance(0.85) ? r.pick([SOURCE_FULL, FLOW_FULL]) : r.pick(WET));
      } else if (kind === 4) {
        // a cliff: x <= 0 up to y 7 (top at 8), stone or water below
        set(x, -1, z, r.chance(0.5) ? SOURCE_TOP : FLOORS[0]);
        if (x <= 0) for (let y = 0; y <= 7; y++) set(x, y, z, STONE);
      } else if (kind === 5) {
        set(x, -1, z, FLOORS[0]);
        if ((x === 3 || x === -3 || z === 3 || z === -3) && r.chance(0.3)) set(x, 0, z, r.pick([STONE, FLOORS[9], FLOORS[7]]));
      } else {
        set(x, -1, z, r.chance(0.3) ? oddBlock(r) : r.pick(FLOORS));
        if (r.chance(0.1)) set(x, r.int(4), z, oddBlock(r));
      }
    }
  }
  if (kind <= 1 || kind >= 4) heights.push(0, -0.125, -0.5, -0.0625, 1, 8);
  if (kind === 2 || kind === 3) heights.push(8 / 9 - 0.3656, 0.52, 8 / 9, 1, 0, 3, 4.5, 4 + 8 / 9 - 0.3656);
  if (kind === 5) faces.push(3 - 0.6875, -3 + 0.6875, 2.3125, -2.3125);
  const exact: number[] = [];
  const tops = [8 / 9, ...FLOWING.map((b) => b.water as number)];
  if (kind === 2) for (const t of [...tops, 0, -1, -2]) exact.push(coverBorder(oy + t));
  if (kind === 3) for (const t of [...tops.map((h) => 4 + h), 4, 1, 0, -2]) exact.push(coverBorder(oy + t));
  for (let i = r.int(4); i > 0; i--) set(r.int(2 * N) - N, r.int(8) - 3, r.int(2 * N) - N, null);
  const outside = bounded ? null : AIR;
  const world: BoatWorld = (x, y, z) => {
    const i = x - ox + N;
    const j = y - oy + 6;
    const k = z - oz + N;
    return i >= 0 && i < SIDE && j >= 0 && j < YS && k >= 0 && k < SIDE && Number.isInteger(i + j + k) ? cells[(i * YS + j) * SIDE + k] : outside;
  };
  return { world, ox, oy, oz, heights: heights.map((h) => h + oy), exact, faces, bounded };
}
const TINY = [0, 1e-9, 5e-8, 9.99999e-8, 1e-7, 1.0000001e-7, 2e-7, 1e-15];
function place(r: R, sc: Scene): [number, number, number] {
  const along = (o: number): number => (r.chance(0.3) && sc.faces.length ? o + r.pick(sc.faces) + r.pick(TINY) * r.pick([1, -1]) : o + r.pick([r.range(-4, 4), Math.floor(r.range(-4, 4)) + r.pick([0.5, 0.3125, 0.6875, 0])]));
  let y = sc.exact.length && r.chance(0.15) ? r.pick(sc.exact) : r.pick(sc.heights) + (r.chance(0.5) ? r.pick(TINY) * r.pick([1, -1]) : r.chance(0.5) ? r.range(-0.6, 0.6) : r.pick([0.001, -0.001, 0.2, 0.5]));
  let x = along(sc.ox);
  let z = along(sc.oz);
  if (sc.bounded && r.chance(0.01)) {
    const v = r.pick([NaN, Infinity, -Infinity, 1e300, -1e300]);
    const k = r.int(3);
    if (k === 0) x = v;
    else if (k === 1) y = v;
    else z = v;
  }
  if (r.chance(0.003)) x = r.chance(0.5) ? -0 : NaN;
  return [x, y, z];
}
const STATUSES = ["on_land", "in_air", "in_water", "under_water", "under_flowing_water"] as const;
const SPEEDS = [0, -0, 1e-7, -1e-7, 9.999999999999999e-8, 5e-8, -5e-8, 0.04, -0.04, 0.0007, 0.5, -0.5, 2, -2];
function state(r: R, sc: Scene): BoatState {
  const [x, y, z] = place(r, sc);
  const sp = (): number => (r.chance(0.25) ? r.pick(SPEEDS) : r.chance(0.02) ? r.pick([NaN, Infinity, -Infinity]) : r.range(-1, 1) * r.pick([1, 0.1, 0.01]));
  const s: BoatState = { x, y, z, vx: sp(), vy: sp(), vz: sp(), yaw: r.chance(0.2) ? r.pick([0, 90, 180, 270, -90, 360, 1e7]) : r.range(-360, 360), turnRate: r.chance(0.3) ? r.pick([0, 1, -1]) : r.range(-5, 5), onGround: r.chance(0.5), status: r.pick(STATUSES) };
  if (!sc.bounded && !Number.isFinite(s.vx + s.vy + s.vz)) s.vx = s.vy = s.vz = 0.1;
  // At most one of the place and speeds NaN, infinite or huge: two of them (an infinite range round an empty one) make
  // a scan that never ends
  let odd = 0;
  for (const k of ["x", "y", "z", "vx", "vy", "vz"] as const) {
    if (!Number.isFinite(s[k]) || Math.abs(s[k]) >= 1e15) {
      if (odd++ > 0) s[k] = k === "x" || k === "z" ? 0.5 : 0;
    }
  }
  if (r.chance(0.3)) s.waterLine = y + r.range(-0.5, 0.5);
  if (r.chance(0.02)) s.unknown = r.chance(0.5);
  return s;
}
const input = (m: number): BoatInput => ({ forward: (m & 1) !== 0, back: (m & 2) !== 0, left: (m & 4) !== 0, right: (m & 8) !== 0 });

function digests(): Record<string, string> {
  const out: Record<string, string> = {};
  {
    const r = rng(1);
    const h = new Sink();
    const num = (): number => (r.chance(0.05) ? r.pick([NaN, Infinity, -Infinity, -0, 0, 1e300, 5e-324, 2 ** 53]) : r.chance(0.5) ? r.range(-100, 100) : Math.floor(r.range(-3e7, 3e7)) + r.pick([0, 0.5, 0.6875, 0.3125]));
    for (let i = 0; i < COUNT; i++) {
      const a = num();
      const b = num();
      const c = num();
      foldCall(h, () => boatBox(a, b, c));
    }
    out.boatBox = h.digest();
  }
  const fns: Array<[string, (w: BoatWorld, x: number, y: number, z: number) => unknown, number]> = [
    ["floorFriction", floorFriction, 2],
    ["waterUnder", waterUnder, 3],
    ["boatMedium", boatMedium, 4]
  ];
  for (const [name, fn, seed] of fns) {
    const r = rng(seed);
    const h = new Sink();
    let sc = scene(r);
    for (let i = 0; i < COUNT; i++) {
      if (i % 500 === 0) sc = scene(r);
      const [x, y, z] = place(r, sc);
      foldCall(h, () => fn(sc.world, x, y, z));
    }
    out[name] = h.digest();
  }
  {
    const r = rng(5);
    const h = new Sink();
    let sc = scene(r);
    for (let i = 0; i < COUNT; i++) {
      if (i % 500 === 0) sc = scene(r);
      const s = state(r, sc);
      const k = input(r.int(16));
      foldCall(h, () => boatTick(s, k, sc.world));
      fold(h, s);
      fold(h, k);
    }
    out.boatTick = h.digest();
  }
  {
    // rides: each state fed its own answer, 200 ticks, the keys changing now and then
    const r = rng(6);
    const h = new Sink();
    for (let j = 0; j < 400; j++) {
      const sc = scene(r);
      let s: BoatState = state(r, sc);
      let m = r.int(16);
      for (let t = 0; t < 200; t++) {
        if (r.chance(0.1)) m = r.int(16);
        const next = foldCall(h, () => boatTick(s, m === 0 ? NO_INPUT : input(m), sc.world)) as BoatState | undefined;
        if (!next || next.unknown) break;
        s = next;
      }
    }
    out.rides = h.digest();
  }
  {
    // endless scans: an infinite or huge place or speed in a world loaded everywhere makes a scan ask cells without end;
    // the world throws after its budget, and the calls made and the last cell asked are folded with the outcome
    const h = new Sink();
    const BUDGET = 100000;
    const run = (w: BoatWorld, f: (cw: BoatWorld) => unknown): void => {
      let calls = 0;
      let last = [NaN, NaN, NaN];
      const counted: BoatWorld = (x, y, z) => {
        if (++calls > BUDGET) throw new Error("world call budget exceeded");
        last = [x, y, z];
        return w(x, y, z);
      };
      foldCall(h, () => f(counted));
      fold(h, calls);
      fold(h, last);
    };
    const air: BoatWorld = () => AIR;
    const base = (): BoatState => ({ x: 0.5, y: 0, z: 0.5, vx: 0.1, vy: -0.04, vz: 0.05, yaw: 10, turnRate: 0, onGround: true, status: "on_land" });
    for (const v of [Infinity, -Infinity, 2 ** 53, -(2 ** 53), 1e300]) {
      for (const k of ["x", "y", "z"] as const) {
        const s: BoatState = { ...base(), [k]: v };
        run(air, (w) => floorFriction(w, s.x, s.y, s.z));
        run(air, (w) => boatMedium(w, s.x, s.y, s.z));
        run(air, (w) => boatTick(s, input(1), w));
      }
      for (const k of ["vx", "vy", "vz"] as const) run(air, (w) => boatTick({ ...base(), [k]: v }, NO_INPUT, w));
    }
    for (const vy of [-Infinity, -1e300]) {
      for (const block of [SOURCE_FULL, FLOW_FULL]) run(() => block, (w) => boatTick({ ...base(), vy, status: "in_air" }, input(1), w));
    }
    out.endless = h.digest();
  }
  return out;
}

test("clean1: the constants, NO_INPUT and EPS", () => {
  assert.ok(Object.is(BOAT_WIDTH, 1.375) && Object.is(BOAT_HEIGHT, 0.5625) && Object.is(BOAT_GRAVITY, 0.04) && Object.is(BOAT_FORWARD, 0.04) && Object.is(EPS, 1e-7));
  assert.deepEqual(Object.entries(NO_INPUT), [["forward", false], ["back", false], ["left", false], ["right", false]]);
});

test("clean1: boatMotion.ts gives the answers it gave when it was proved equal", () => {
  const got = digests();
  if (process.env.CLEAN1_PRINT) console.log(JSON.stringify(got, null, 2));
  assert.deepEqual(got, DIGESTS);
});
