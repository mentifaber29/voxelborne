// clean1: the answers of lavaSpread.ts on a fixed seeded set of inputs, held by their SHA-256 digests
// (docs/phases/clean1.md). The digests were taken from the code of before the round; a change to any answer changes one.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { CellInfo, Lookup } from "./lavaFlow";
import { lavaComesInto, lavaLevel, lavaSpreadsTo } from "./lavaSpread";

const CALLS = 200_000;
const PER_WORLD = 25;

/** A seeded generator of 32-bit numbers (sfc32, its state from splitmix32), the same on every machine. */
class Draw {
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
  below(n: number): number {
    return this.u32() % n;
  }
  chance(p: number): boolean {
    return this.u32() / 4294967296 < p;
  }
  pick<T>(list: readonly T[]): T {
    return list[this.below(list.length)];
  }
}

/** Folds answers into a SHA-256 digest: numbers as their float64 bits (little-endian, every NaN alike), bytes, texts. */
class Fold {
  private readonly hash = createHash("sha256");
  private readonly buf = Buffer.alloc(1 << 16);
  private at = 0;
  private room(n: number): void {
    if (this.at + n <= this.buf.length) return;
    this.hash.update(this.buf.subarray(0, this.at));
    this.at = 0;
  }
  byte(v: number): void {
    this.room(1);
    this.buf[this.at++] = v;
  }
  num(v: number): void {
    this.room(8);
    if (Number.isNaN(v)) this.buf.writeUInt32LE(0, this.at), this.buf.writeUInt32LE(0x7ff80000, this.at + 4);
    else this.buf.writeDoubleLE(v, this.at);
    this.at += 8;
  }
  text(s: string): void {
    const b = Buffer.from(s, "utf8");
    this.num(b.length);
    this.room(b.length);
    b.copy(this.buf, this.at);
    this.at += b.length;
  }
  any(v: unknown): void {
    if (typeof v === "number") {
      this.byte(1);
      this.num(v);
    } else if (typeof v === "boolean") this.byte(v ? 3 : 2);
    else {
      this.byte(4);
      this.text(`${typeof v}:${String(v)}`);
    }
  }
  digest(): string {
    this.hash.update(this.buf.subarray(0, this.at));
    return this.hash.digest("hex");
  }
}

// ---- cells -----------------------------------------------------------------------------------------------------------

const plain = (name: string, boundingBox: string): CellInfo => ({ name, boundingBox, metadata: 0, getProperties: () => ({}) });
const EMPTY_KINDS = ["air", "cave_air", "fire", "short_grass"].map((n) => plain(n, "empty"));
const SOLID_KINDS = ["stone", "netherrack", "obsidian"].map((n) => plain(n, "block"));
const WET_KINDS = ["water", "bubble_column", "nether_portal", "end_portal"].map((n) => plain(n, "empty"));
const AIR = EMPTY_KINDS[0];
const STONE = SOLID_KINDS[0];

/** The block library's way: getProperties a method of the block's prototype that reads the block; the level a string. */
const LIBRARY = {
  getProperties(this: { metadata: number }): Record<string, unknown> {
    return { level: String(this.metadata) };
  }
};

function drawLevel(r: Draw): number {
  const k = r.below(100);
  if (k < 35) return 0;
  if (k < 75) return 1 + r.below(7);
  if (k < 95) return 8 + r.below(8);
  return r.pick([-0, -1, 0.5, 6.5, 7.5, 16, 1e9]);
}

function drawLava(r: Draw): CellInfo {
  const level = drawLevel(r);
  const k = r.below(100);
  if (k < 70) return { name: "lava", boundingBox: "empty", metadata: level, getProperties: () => ({ level }) };
  if (k < 80) return Object.assign(Object.create(LIBRARY) as CellInfo, { name: "lava", boundingBox: "empty", metadata: level });
  if (k < 85) return { name: "lava", boundingBox: "empty", metadata: level };
  if (k < 90) return { name: "lava", boundingBox: "empty", getProperties: () => ({ level }) };
  if (k < 94) return { name: "lava", boundingBox: "empty", metadata: level, getProperties: () => ({ level: null }) };
  if (k < 98) return { name: "lava", boundingBox: "block", metadata: level, getProperties: () => ({ level }) };
  return { name: "lava", boundingBox: "empty" };
}

type Slot = CellInfo | null | undefined;

function drawCell(r: Draw, floor: boolean): Slot {
  const k = r.below(100);
  if (floor) {
    if (k < 58) return r.pick(SOLID_KINDS);
    if (k < 74) return r.pick(EMPTY_KINDS);
    if (k < 87) return drawLava(r);
    if (k < 96) return r.pick(WET_KINDS);
    return k < 98 ? null : undefined;
  }
  if (k < 38) return AIR;
  if (k < 46) return r.pick(EMPTY_KINDS);
  if (k < 74) return drawLava(r);
  if (k < 86) return r.pick(SOLID_KINDS);
  if (k < 96) return r.pick(WET_KINDS);
  return k < 98 ? null : undefined;
}

// ---- worlds ----------------------------------------------------------------------------------------------------------

const SX = 9;
const SY = 3;
const SZ = 9;

interface World {
  lookup: Lookup;
  origin: [number, number, number];
  lava: Array<[number, number, number]>;
}

function drawOrigin(r: Draw): [number, number, number] {
  const k = r.below(100);
  if (k < 70) return [0, 0, 0];
  if (k < 84) return [r.below(60_000_001) - 30_000_000, r.below(360) - 64, r.below(60_000_001) - 30_000_000];
  if (k < 90) return [r.pick([2 ** 52, 2 ** 53 - 4, -(2 ** 53) + 3, 2 ** 53]), r.pick([0, 2 ** 53 - 2]), r.pick([2 ** 52, -(2 ** 53) + 1, 0])];
  return [r.pick([0.5, 0.25, 0.1, -0.5]), r.pick([0, 0.5]), r.pick([0.75, 0.2, 0])];
}

function drawWorld(r: Draw): World {
  const cells: Slot[] = [];
  const lava: Array<[number, number, number]> = [];
  for (let y = 0; y < SY; y++)
    for (let z = 0; z < SZ; z++)
      for (let x = 0; x < SX; x++) {
        const c = drawCell(r, y === 0);
        cells.push(c);
        if (c?.name === "lava") lava.push([x, y, z]);
      }
  const origin = drawOrigin(r);
  const [ox, oy, oz] = origin;
  const outside = r.below(4); // 0 stone at the floor and below, air above; 1 air; 2 stone; 3 nothing (null)
  const floors = r.chance(0.3);
  const lookup: Lookup = (p: Vec3) => {
    const x = floors ? Math.floor(p.x) - Math.floor(ox) : p.x - ox;
    const y = floors ? Math.floor(p.y) - Math.floor(oy) : p.y - oy;
    const z = floors ? Math.floor(p.z) - Math.floor(oz) : p.z - oz;
    if (Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(z) && x >= 0 && x < SX && y >= 0 && y < SY && z >= 0 && z < SZ)
      return cells[(y * SZ + z) * SX + x];
    if (outside === 0) return y < 1 ? STONE : AIR;
    if (outside === 1) return AIR;
    if (outside === 2) return STONE;
    return null;
  };
  return { lookup, origin, lava };
}

const DIMENSIONS = ["the_nether", "overworld", "minecraft:the_nether", "minecraft:overworld", "the_end", "Nether", "netherite", ""];

/** A cell to ask about: near the world's lava mostly, sometimes anywhere, with odd coordinates now and then. */
function drawCellAt(r: Draw, w: World, nearLava: number): Vec3 {
  const [ox, oy, oz] = w.origin;
  let at: [number, number, number];
  if (w.lava.length > 0 && r.chance(nearLava)) {
    const [x, y, z] = r.pick(w.lava);
    const step = r.pick([[0, 0, 0], [0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0], [0, 1, 0], [2, 0, 0], [0, 0, -2]]);
    at = [x + step[0], y + step[1], z + step[2]];
  } else at = [r.below(SX + 2) - 1, r.below(SY + 1), r.below(SZ + 2) - 1];
  let cx = ox + at[0];
  let cy = oy + at[1];
  let cz = oz + at[2];
  const k = r.below(100);
  if (k < 5) {
    cx += r.pick([0.5, -0.5, 0.25, 1e-9]);
    cz += r.pick([0, 0.5, -0.25]);
  } else if (k < 9) {
    cx = cx === 0 ? -0 : cx;
    cy = cy === 0 ? -0 : cy;
    cz = cz === 0 ? -0 : cz;
  } else if (k < 10) cx = r.pick([NaN, Infinity, -Infinity]);
  return new Vec3(cx, cy, cz);
}

// ---- lavaLevel's cells -----------------------------------------------------------------------------------------------

const ODD_VALUES: unknown[] = [0, -0, 3, 8, 15, -1, 0.5, 1e308, NaN, Infinity, -Infinity, "3", "", " 2 ", "0x10", "1e3", "x", true, false, 7n, 0n, null, undefined, [5], [], [1, 2], {}];

function drawLevelCell(r: Draw): CellInfo {
  const k = r.below(100);
  if (k < 40) return drawLava(r);
  const v = r.pick(ODD_VALUES);
  const meta = r.pick(ODD_VALUES) as number;
  const name = r.pick(["lava", "lava", "stone", "water", "air"]);
  const box = name === "stone" ? "block" : "empty";
  if (k < 55) return { name, boundingBox: box, metadata: meta, getProperties: () => ({ level: v }) };
  if (k < 65) return { name, boundingBox: box, metadata: meta };
  if (k < 72) return { name, boundingBox: box, getProperties: () => ({ level: v }) };
  if (k < 79) return { name, boundingBox: box, metadata: meta, getProperties: () => ({}) };
  if (k < 84) return { name, boundingBox: box, metadata: meta, getProperties: undefined };
  if (k < 87) return Object.assign({ name, boundingBox: box, metadata: meta }, { getProperties: null }) as unknown as CellInfo;
  if (k < 94) return { name, boundingBox: box, metadata: meta, getProperties: () => ({ level: v, other: 1 }) };
  return Object.assign(Object.create(LIBRARY) as CellInfo, { name, boundingBox: box, metadata: meta });
}

// ---- the digests -----------------------------------------------------------------------------------------------------

function spreadDigest(): string {
  const r = new Draw(0x1a7a5a1d);
  const fold = new Fold();
  let w = drawWorld(r);
  for (let i = 0; i < CALLS; i++) {
    if (i % PER_WORLD === 0) w = drawWorld(r);
    const cell = drawCellAt(r, w, 0.8);
    const out = lavaSpreadsTo(w.lookup, cell, r.pick(DIMENSIONS));
    fold.byte(Array.isArray(out) ? 1 : 0);
    fold.num(out.length);
    for (const p of out) {
      fold.byte(p instanceof Vec3 ? 1 : 0);
      fold.num(p.x);
      fold.num(p.y);
      fold.num(p.z);
    }
  }
  return fold.digest();
}

function comesDigest(): string {
  const r = new Draw(0x2c0e5170);
  const fold = new Fold();
  let w = drawWorld(r);
  for (let i = 0; i < CALLS; i++) {
    if (i % PER_WORLD === 0) w = drawWorld(r);
    const cell = drawCellAt(r, w, 0.7);
    fold.any(lavaComesInto(w.lookup, cell, r.pick(DIMENSIONS)));
  }
  return fold.digest();
}

function levelDigest(): string {
  const r = new Draw(0x3e7e1000);
  const fold = new Fold();
  for (let i = 0; i < CALLS; i++) fold.any(lavaLevel(drawLevelCell(r)));
  return fold.digest();
}

test("clean1: lavaSpreadsTo gives the pinned answers on 200,000 seeded cells", () => {
  assert.equal(spreadDigest(), "b70fa6a6140bb2156301ff4dcb4f983d417f6a96b21ead3562ed67c479207692");
});

test("clean1: lavaComesInto gives the pinned answers on 200,000 seeded cells", () => {
  assert.equal(comesDigest(), "f2c31f6dd4e80282547095cbf5d12cbbe531bb886e2166a6bd437c9495bb5085");
});

test("clean1: lavaLevel gives the pinned answers on 200,000 seeded cells", () => {
  assert.equal(levelDigest(), "55036a7289237ce0c98bb68743e5a4187a0824f48e1f729255a033713bbaab2d");
});
