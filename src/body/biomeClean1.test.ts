// clean1: a lasting guard of src/body/biome.ts (docs/phases/clean1.md). It feeds every export a fixed, seeded set of
// inputs (200,000 each, all within the exports' declared types: the odd values a caller can produce, NaN and infinite
// coordinates, positions past 2^31 and 2^53, hashed seeds at the ends of the 64-bit range and beyond, missing and falsy
// columns, unknown ids, partial registries, null and undefined ids, worlds whose methods throw, and worlds that change
// the bot, the world or the argument while the module calls them) and folds what comes back into one SHA-256 per
// export: the results, what was thrown, every call the module made to the world's methods (their order, `this`,
// arguments and the argument's coordinates bit for bit) and the inputs as they are after the call. The digests were
// printed by the module as it was when the round began and are written below; any change of behaviour on these inputs
// changes a digest. A change on purpose prints the new digests: write them here in the same commit, with the round that
// changed the behaviour.
//
// Besides the seeded inputs it carries fixed ones that random inputs almost never reach: positions where two candidate
// cells tie at the smallest distance, and positions where the order in which the three squared distances are added
// decides the cell (found by searching, about one block in 34 million and one in 140 million). biome1.test.ts checks
// positions whose answers in the game are known.
import assert from "node:assert/strict";
import { createHash, type Hash } from "node:crypto";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { watchWorldSeen } from "../core/worldSeen";
import { biomeAt, biomeAtFeet, biomeName, cellBiome, hashStep, zoomedCell } from "./biome";

/** The digests of the module as it was when clean1 began (one per export). */
const DIGESTS: Record<string, string> = {
  hashStep: "df1a7522d64dfd11ce345a13363c086e71718887480e2312c2523301ef5512e8",
  zoomedCell: "d875cd75ae89c1297734380f11743012d5388883487c25ef489065e04249e260",
  biomeName: "708a95bb2ee157b3e1a0e6f3dd9c012a1e21ebec779cc3cdecdd41f7229574de",
  cellBiome: "b1eab54610c2fd10b0fe69cb79dcd9d77bb512b4147acf2f37f1b33b859a2453",
  biomeAt: "8f013fa985a1053edb86e8fc678536710024c567aec4a00201f430b671a69e34",
  biomeAtFeet: "a6f5d0ece81b8b47a829c10561cf50ab302ac8cb8d29523c4cedf1941be75d99"
};

const COUNT = 200_000;

// ---- a seeded generator (sfc32), and what it draws ---------------------------------------------------------------------

class Draw {
  private a: number;
  private b: number;
  private c: number;
  private d: number;
  constructor(text: string) {
    const h = createHash("sha256").update(text).digest();
    this.a = h.readUInt32LE(0);
    this.b = h.readUInt32LE(4);
    this.c = h.readUInt32LE(8);
    this.d = h.readUInt32LE(12);
    for (let i = 0; i < 12; i++) this.u32();
  }
  u32(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }
  /** [0, 1) with 53 random bits. */
  float(): number {
    return (this.u32() * 2 ** 21 + (this.u32() >>> 11)) / 2 ** 53;
  }
  /** An integer in [lo, hi]. */
  int(lo: number, hi: number): number {
    return lo + Math.floor(this.float() * (hi - lo + 1));
  }
  chance(p: number): boolean {
    return this.float() < p;
  }
  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.float() * items.length)];
  }
  /** A signed 64-bit BigInt with every bit random. */
  big64(): bigint {
    return BigInt.asIntN(64, (BigInt(this.u32()) << 32n) | BigInt(this.u32()));
  }
}

const T31 = 2 ** 31;
const T53 = 2 ** 53;

const SEEDS: bigint[] = [
  0n, 1n, -1n, 2n, (1n << 63n) - 1n, -(1n << 63n), (1n << 62n) + 1n, -(1n << 62n) - 1n,
  BigInt.asIntN(64, 0xffffffffffffff00n), BigInt.asIntN(64, 0xfffffffffffffffen), BigInt.asIntN(64, 0xff00ff00ff00ff00n), BigInt.asIntN(64, 0xfedcba9876543210n),
  BigInt.asIntN(64, 0x8000000000000001n), BigInt.asIntN(64, 0xd1455e7e2b7eafadn), BigInt.asIntN(64, 0xb5b04c3088a82c4bn), 0x00000000ff000000n
];

function seedOf(r: Draw): bigint {
  const n = r.int(0, 99);
  if (n < 20) return r.pick(SEEDS);
  if (n < 26) return r.big64() + r.pick([1n << 64n, -(1n << 64n), 1n << 80n]); // beyond the 64-bit range
  if (n < 32) return BigInt(r.int(-1000, 1000));
  return r.big64();
}

const AXIS: number[] = [
  0, 1, 2, 3, 4, 5, -1, -2, -3, -4, -5, 15, 16, 17, -15, -16, -17, 63, 64, 65, -64, -65, 318, 319, 320, 321, -2048, 4096,
  -T31, T31 - 1, T31, T31 + 1, T31 + 2, T31 + 3, -T31 - 1, -T31 + 1, -T31 + 2, -T31 - 2, 2 ** 32, 2 ** 32 + 2, -(2 ** 32),
  30000000, -30000000, 29999999, -29999999, 30000001, -30000001, 29999984, -29999984,
  T53, T53 + 2, -T53, -T53 - 2, 2 * T53 + 4, 2 * T53 + 8, -2 * T53 - 4, 2 ** 60, 2 ** 64, 1e20, -1e20, 1e300, -1e300, Number.MAX_VALUE, -Number.MAX_VALUE,
  NaN, Infinity, -Infinity, -0, 0.5, -0.5, 3.999999, 4.000001, -0.000001, 0.999999, 1.999999, 2.000001, 15.999999, 16.000001, -15.999999,
  -16.000001, 63.999999, 64.000001, 319.999999, 5e-324, -5e-324, 2147483647.5, -2147483648.5, 29999999.999999
];

/** A block coordinate of any kind a caller may pass. */
function coordOf(r: Draw, y: boolean): number {
  const n = r.int(0, 99);
  if (n < 30) return y ? r.int(-80, 340) : r.int(-5000, 5000);
  if (n < 45) return (y ? r.int(-80, 340) : r.int(-5000, 5000)) + r.float();
  if (n < 58) return r.int(-2000, 2000) * r.pick([4, 16]) + r.pick([-1, 0, 1, -0.000001, 0.999999, 2, -2, 3, 0.5]);
  if (n < 70) return r.pick(AXIS);
  if (n < 76) return r.int(-30000000, 30000000) + (r.chance(0.5) ? r.float() : 0);
  if (n < 82) return r.pick([T31, -T31, T31 + 2, -T31 + 2, 2 ** 32]) + r.int(-8, 8) + (r.chance(0.2) ? r.float() : 0);
  if (n < 86) return r.pick([T53, -T53, 2 * T53, -2 * T53]) + r.int(-6, 6) * r.pick([1, 2, 4]);
  if (n < 89) return (r.chance(0.5) ? 1 : -1) * r.float() * 2 ** r.int(33, 1000);
  if (n < 94) return (r.float() * 2 - 1) * 1e6;
  return r.int(-T31, T31);
}

function positionOf(r: Draw): { x: number; y: number; z: number } {
  if (r.chance(0.5)) {
    const near = (): number => r.int(-90, 90) + (r.chance(0.5) ? r.pick([0, 0.5, 0.999999, 0.000001, r.float()]) : 0);
    return { x: near(), y: r.chance(0.8) ? r.int(-80, 340) : coordOf(r, true), z: near() };
  }
  const p = { x: coordOf(r, false), y: coordOf(r, true), z: coordOf(r, false) };
  return r.chance(0.1) ? new Vec3(p.x, p.y, p.z) : p;
}

// ---- registries, worlds and bots ----------------------------------------------------------------------------------------

const NAMES = ["plains", "desert", "warped_forest", "soul_sand_valley", "river", "badlands", "x", "a_b"];

function nameOf(r: Draw): string | undefined {
  const w = r.pick(NAMES);
  const n = r.int(0, 99);
  if (n < 50) return `minecraft:${w}`;
  if (n < 80) return w;
  if (n < 84) return "";
  if (n < 88) return "minecraft:";
  if (n < 91) return `minecraft:minecraft:${w}`;
  if (n < 94) return `Minecraft:${w}`;
  if (n < 96) return ` minecraft:${w}`;
  if (n < 98) return `${w} minecraft:${w}`;
  return undefined;
}

type Registry = { biomes?: Record<number, { name?: string } | undefined> | Array<{ name?: string } | undefined> };

function registryOf(r: Draw, ids: number[]): Registry | undefined {
  const n = r.int(0, 99);
  if (n < 4) return undefined;
  if (n < 8) return {};
  if (n < 10) return { biomes: undefined };
  const entry = (): { name?: string } | undefined => (r.chance(0.06) ? undefined : r.chance(0.05) ? {} : { name: nameOf(r) });
  if (n < 55) {
    const biomes: Record<number, { name?: string } | undefined> = {};
    for (let i = r.int(0, 12); i > 0; i--) biomes[r.int(0, 70)] = entry();
    for (const id of ids) if (r.chance(0.85)) biomes[id] = entry();
    return { biomes };
  }
  const biomes: Array<{ name?: string } | undefined> = [];
  for (let i = r.int(0, 50); i > 0; i--) biomes.push(entry());
  for (let i = 0; i < biomes.length; i++) if (r.chance(0.15)) delete biomes[i]; // holes
  return { biomes };
}

function idOf(r: Draw): number | null | undefined {
  const n = r.int(0, 99);
  if (n < 60) return r.int(0, 70);
  if (n < 66) return -r.int(1, 1000);
  if (n < 69) return -0;
  if (n < 75) return r.int(0, 70) + r.pick([0.5, 1e-9, 0.999999, r.float()]);
  if (n < 79) return r.pick([NaN, Infinity, -Infinity]);
  if (n < 85) return r.pick([1e21, T53, T31, 2 ** 32 - 1, 2 ** 32, Number.MAX_SAFE_INTEGER, 4294967295]);
  return r.chance(0.5) ? null : undefined;
}

/** What the module did with the world: one line per call. `input` is the case's cell or position, which a world may change. */
interface Log {
  lines: string[];
  first: unknown;
  input?: unknown;
}

const BITS = new DataView(new ArrayBuffer(8));

/** A number's float64 bits as 16 hex digits (so -0, NaN and every last bit count); other values by type and text. */
function bitsOf(v: unknown): string {
  if (typeof v !== "number") return `${typeof v}:${String(v)}`;
  BITS.setFloat64(0, v);
  return BITS.getUint32(0).toString(16).padStart(8, "0") + BITS.getUint32(4).toString(16).padStart(8, "0");
}

function record(log: Log, world: object, name: string, self: unknown, args: unknown[]): void {
  const arg = args[0] as { x?: unknown; y?: unknown; z?: unknown } | undefined;
  if (log.first === undefined) log.first = arg;
  const keys = arg && typeof arg === "object" ? Object.keys(arg).join(",") : "-";
  log.lines.push(`${name}(${self === world ? "world" : "other"},${args.length},${arg instanceof Vec3 ? "Vec3" : "plain"},${arg === log.first ? "same" : "new"},${keys},${bitsOf(arg?.x)},${bitsOf(arg?.y)},${bitsOf(arg?.z)})`);
}

const THROWN = Symbol("the world's own error");

/** The registry a world may give the bot while the module asks it for a biome. */
const SWAPPED: Registry = { biomes: Object.fromEntries([...Array.from({ length: 23 }, (_, i) => i), 40, 70].map((i) => [i, { name: `minecraft:swapped_${i}` }])) };

/**
 * A world whose methods answer by a rule drawn here and record their calls. Some change things while they are called:
 * the world's getBiome replaced or deleted, the bot's game or registry replaced, the case's cell or position moved, or
 * the argument itself moved.
 */
function worldOf(r: Draw, log: Log, ids: number[], bot: Record<string, unknown>): unknown {
  const n = r.int(0, 99);
  if (n < 3) return undefined;
  if (n < 5) return null;
  if (n < 7) return {};
  const world: Record<string, unknown> = {};
  const column = r.int(0, 99);
  const biome = r.int(0, 99);
  const change = r.int(0, 99);
  const range = r.pick([64, 1024, 4096, Infinity]);
  if (n !== 7) {
    world.getColumnAt = function (this: unknown, ...args: unknown[]): unknown {
      record(log, world, "getColumnAt", this, args);
      const p = args[0] as { x: number; y: number; z: number };
      if (change < 3) {
        world.getBiome = function (this: unknown, ...more: unknown[]): unknown {
          record(log, world, "replaced getBiome", this, more);
          return 7;
        };
      } else if (change < 5) delete world.getBiome;
      else if (change < 8) bot.game = { minY: 0, height: 16 };
      else if (change < 11 && log.input && typeof log.input === "object") Object.assign(log.input, { x: 500, y: 500 });
      else if (change < 14 && p && typeof p === "object") p.y += 1000;
      if (column < 4) throw Object.assign(new RangeError("column"), { [THROWN]: true });
      if (column < 12) return null;
      if (column < 16) return undefined;
      if (column < 22) return r.pick([0, "", false, NaN, 0n]);
      if (column < 24) return r.pick([1, "column", true]);
      return p.x >= -range && p.x < range && p.z >= -range && p.z < range ? {} : null;
    };
  }
  if (n !== 8) {
    world.getBiome = function (this: unknown, ...args: unknown[]): unknown {
      record(log, world, "getBiome", this, args);
      const p = args[0] as { x: number; y: number; z: number };
      if (change >= 14 && change < 18) bot.registry = SWAPPED;
      if (biome < 5) throw new Error("biome");
      if (biome < 15) return idOf(r);
      if (biome < 25) return r.pick(ids);
      if (biome < 35) return p.y < 64 ? 3 : 40;
      return (((Math.floor(p.x) * 7 + Math.floor(p.y) * 3 + Math.floor(p.z) * 5) % 23) + 23) % 23;
    };
  }
  return world;
}

function gameOf(r: Draw): { minY: number; height: number } | undefined {
  const n = r.int(0, 99);
  if (n < 10) return undefined;
  if (n < 50) return { minY: -64, height: 384 };
  if (n < 65) return { minY: 0, height: 256 };
  if (n < 70) return { minY: 0, height: 128 };
  if (n < 74) return { minY: -2032, height: 4064 };
  if (n < 88) return { minY: r.int(-300, 300), height: r.int(-20, 600) };
  return r.pick([
    { minY: NaN, height: NaN }, { minY: -64.5, height: 383.9 }, { minY: T31, height: 16 }, { minY: -T31, height: 2 ** 32 + 16 },
    { minY: Infinity, height: -Infinity }, { minY: -63, height: 384 }, { minY: 3, height: 16 }, { minY: 0, height: 3 }, { minY: 0, height: 0 }
  ]);
}

const LOGINS = new WeakMap<object, (packet: Record<string, unknown>) => void>();

/** Lets worldSeen watch the bot as it watches a real one, and gives it a login packet with the hashed seed. */
function login(bot: Record<string, unknown>, seed: bigint): void {
  let handler: ((packet: Record<string, unknown>) => void) | undefined;
  bot._client = { on: (event: string, f: (packet: Record<string, unknown>) => void) => (event === "login" ? (handler = f) : undefined) };
  watchWorldSeen(bot);
  assert.ok(handler, "worldSeen listens for the login packet");
  handler({ worldState: { hashedSeed: seed } });
  LOGINS.set(bot, handler);
}

const FEW = [3, 40];
const MANY = Array.from({ length: 23 }, (_, i) => i);
interface Pool {
  few: Array<Registry | undefined>;
  many: Array<Registry | undefined>;
  seeded: Array<Record<string, unknown>>;
}
let pool: Pool | null = null;

/**
 * Drawn once per run, since building them for every case would be most of the run's time: 64 registries for each set of
 * ids, and 256 bots that worldSeen saw logging in, each with a hashed seed (a case takes one and gives it its world,
 * game and registry; the module only reads them).
 */
function poolOf(r: Draw): Pool {
  const few = Array.from({ length: 64 }, () => registryOf(r, FEW));
  const many = Array.from({ length: 64 }, () => registryOf(r, MANY));
  const seeded = Array.from({ length: 256 }, () => {
    const bot: Record<string, unknown> = {};
    login(bot, seedOf(r));
    return bot;
  });
  pool = { few, many, seeded };
  return pool;
}

/** A bot that the module reads: its world, game and registry, and maybe a hashed seed seen at its login. */
function botOf(r: Draw, log: Log, seeded: number): Record<string, unknown> {
  const p = pool ?? poolOf(r);
  const bot: Record<string, unknown> = r.chance(seeded) ? r.pick(p.seeded) : {};
  const few = r.chance(0.5);
  bot.world = worldOf(r, log, few ? FEW : MANY, bot);
  bot.game = gameOf(r);
  bot.registry = r.chance(0.05) ? undefined : r.pick(p[few ? "few" : "many"]);
  bot.entity = undefined;
  return bot;
}

// ---- running and folding ------------------------------------------------------------------------------------------------

/** An object's keys and its x, y and z bit for bit: what a call may have changed. */
function stateOf(v: unknown): string {
  if (!v || typeof v !== "object") return typeof v;
  const o = v as Record<string, unknown>;
  return `${Object.keys(o).join(",")} ${bitsOf(o.x)},${bitsOf(o.y)},${bitsOf(o.z)}`;
}

function outOf(f: () => unknown): string {
  try {
    const v = f();
    if (typeof v === "bigint") return `bigint ${v}`;
    if (typeof v === "string") return `string ${JSON.stringify(v)}`;
    if (v && typeof v === "object") return `object ${Object.keys(v).join(",")} ${Object.values(v).map(bitsOf).join(",")}`;
    return `${typeof v} ${bitsOf(v)}`;
  } catch (e) {
    if (e && typeof e === "object" && (e as Record<symbol, unknown>)[THROWN]) return `threw the world's own ${(e as Error).message}`;
    return `threw ${(e as Error)?.constructor?.name}: ${(e as Error)?.message}`;
  }
}

function fold(hash: Hash, i: number, out: string, log?: Log): void {
  hash.update(`${i} ${out}${log && log.lines.length ? ` | ${log.lines.join(" ")}` : ""}\n`);
}

function digestOf(name: string, run: (r: Draw, hash: Hash) => void): string {
  const hash = createHash("sha256");
  const r = new Draw(`clean1:${name}`);
  poolOf(r);
  run(r, hash);
  return hash.digest("hex");
}

/** Ties at the smallest distance, and blocks whose cell depends on the order of the sum: [hashed seed, x, y, z]. */
const FIXED_BLOCKS: Array<[string, number, number, number]> = [
  // ties at the smallest distance, then blocks whose cell depends on the order of the sum
  ["8598800206360460165", -29131662, 96, 15191630], ["4171981289323460474", -24269440, 34, -10265162], ["-4664976422386007050", 27527108, 260, -14972442],
  ["2102672051894744877", 28824302, 176, 25305344], ["2102672051894744877", 28824304, 176, 25305344], ["-2404326926140946758", -25700680, 35, 16033384],
  ["-6600673065409392411", -21380606, 182, -20638960], ["-615839200111724130", 17315000, -18, -18240874], ["-2926439781203834504", 25747064, 22, -25813314],
  ["-6556028576808041193", 5399210, 28, -21584262], ["-6556028576808041193", 5399207, 28, -21584262], ["-4335884263419397911", -22612100, 118, 17753642],
  ["-5354262484862637045", 820066, 220, -19232836], ["6915324284525407706", -5301264, 84, 4519224], ["5095128945809181326", 16002465, -35, 18361145],
  ["7679556243857618768", 3760606, 164, 28549618], ["-4335884263419397911", 1500684, 101, 27525943], ["-2142204096310393151", -6517810, 186, 13985476],
  ["931171446015441272", -1906349, 80, 13613193], ["-9051826256694009681", 28504840, 51, 25927093], ["7466049515872646984", -7675145, 196, -10740269],
  ["-2523366577796937405", 19456699, 8, -15442721], ["-5582012557045844738", 23530874, 224, -22412179], ["4323238061970515040", -1197608, 155, 17850500],
  ["-1334594550585551545", 17270176, 120, 27015890], ["5387788571697799936", 23270772, 66, 14885816], ["-7701503983201312135", -2796260, 160, -1570819],
  ["-3737581872533205417", 8663195, 104, 9039053], ["4534326853356965705", -26451026, 6, 17002172], ["-9133861799784737011", -18651477, 268, -11912358],
  ["-1194713542999264371", 11183972, 228, 11959058], ["9106158751342451161", 21299854, 236, 21034240], ["12136098701110275", -3616047, 72, -13528142],
  ["5056629387164501141", -14284731, 154, 18933464]
];

const RUNS: Record<string, (r: Draw, hash: Hash) => void> = {
  hashStep(r, hash) {
    const ends = [0n, 1n, -1n, (1n << 63n) - 1n, -(1n << 63n), 1n << 63n, -(1n << 63n) - 1n, 1n << 64n, -(1n << 64n), (1n << 64n) - 1n, (1n << 65n) + 3n, -(1n << 200n)];
    const big = (): bigint => (r.chance(0.15) ? r.pick(ends) + BigInt(r.int(-2, 2)) : r.chance(0.1) ? BigInt(r.int(-1000, 1000)) : r.chance(0.1) ? r.big64() << BigInt(r.int(1, 70)) : r.big64());
    for (let i = 0; i < COUNT; i++) {
      const state = big();
      const value = big();
      fold(hash, i, outOf(() => hashStep(state, value)));
    }
  },
  zoomedCell(r, hash) {
    let i = 0;
    for (const [seed, x, y, z] of FIXED_BLOCKS) fold(hash, i++, outOf(() => zoomedCell(BigInt(seed), { x, y, z })));
    for (; i < COUNT; i++) {
      const seed = seedOf(r);
      const at = positionOf(r);
      fold(hash, i, `${outOf(() => zoomedCell(seed, at))} / ${stateOf(at)}`);
    }
  },
  biomeName(r, hash) {
    for (let i = 0; i < COUNT; i++) {
      const ids = r.chance(0.5) ? [3, 40] : [r.int(0, 70), r.int(0, 70)];
      const registry = registryOf(r, ids);
      const id = r.chance(0.5) ? r.pick(ids) : idOf(r);
      fold(hash, i, outOf(() => biomeName(registry, id)));
    }
  },
  cellBiome(r, hash) {
    for (let i = 0; i < COUNT; i++) {
      const log: Log = { lines: [], first: undefined };
      const bot = botOf(r, log, 0.2);
      const q = (): number => (r.chance(0.8) ? r.int(-40, 120) : r.pick([NaN, Infinity, -Infinity, -0, 0.5, -0.25, 2 ** 29, -(2 ** 29), T31, -T31, 1e300, -1e300, Number.MAX_VALUE, 79, 80, -16, -17]));
      const cell = { x: q(), y: q(), z: q() };
      log.input = cell;
      fold(hash, i, `${outOf(() => cellBiome(bot as never, cell))} / ${stateOf(cell)} / ${Object.keys(bot).join(",")}`, log);
    }
  },
  biomeAt(r, hash) {
    let i = 0;
    for (const [seed, x, y, z] of FIXED_BLOCKS) {
      // Every cell of the world a biome of its own (23 of them), so that the name tells the cell.
      const log: Log = { lines: [], first: undefined };
      const bot: Record<string, unknown> = {};
      login(bot, BigInt(seed));
      const world: Record<string, unknown> = {};
      world.getColumnAt = function (this: unknown, ...args: unknown[]): unknown {
        record(log, world, "getColumnAt", this, args);
        return {};
      };
      world.getBiome = function (this: unknown, ...args: unknown[]): unknown {
        record(log, world, "getBiome", this, args);
        const p = args[0] as { x: number; y: number; z: number };
        return (((p.x * 7 + p.y * 3 + p.z * 5) % 23) + 23) % 23;
      };
      bot.world = world;
      bot.game = { minY: -64, height: 384 };
      bot.registry = { biomes: Array.from({ length: 23 }, (_, k) => ({ name: `minecraft:b${k}` })) };
      fold(hash, i++, outOf(() => biomeAt(bot as never, { x, y, z })), log);
    }
    for (; i < COUNT; i++) {
      const log: Log = { lines: [], first: undefined };
      const bot = botOf(r, log, 0.7);
      const at = positionOf(r);
      log.input = at;
      let out = outOf(() => biomeAt(bot as never, at));
      const login = LOGINS.get(bot);
      if (login && r.chance(0.02)) {
        // A new login between two calls: the next call takes the new hashed seed.
        login({ worldState: { hashedSeed: seedOf(r) } });
        log.lines.push("(new login)");
        log.first = undefined;
        out += ` then ${outOf(() => biomeAt(bot as never, at))}`;
      }
      fold(hash, i, `${out} / ${stateOf(at)} / ${Object.keys(bot).join(",")}`, log);
    }
  },
  biomeAtFeet(r, hash) {
    for (let i = 0; i < COUNT; i++) {
      const log: Log = { lines: [], first: undefined };
      const bot = botOf(r, log, 0.7);
      const n = r.int(0, 99);
      if (n >= 8) bot.entity = n < 12 ? r.pick([null, undefined]) : { position: positionOf(r), yaw: 0, height: 1.8 };
      const position = (bot.entity as { position?: unknown } | null | undefined)?.position;
      log.input = position;
      fold(hash, i, `${outOf(() => biomeAtFeet(bot as never))} / ${stateOf(position)} / ${Object.keys(bot).join(",")}`, log);
    }
  }
};

for (const [name, run] of Object.entries(RUNS)) {
  test(`clean1: ${name} gives what it gave when the round began, on ${COUNT} fixed inputs`, () => {
    const got = digestOf(name, run);
    if (got !== DIGESTS[name]) console.log(`clean1 digest of ${name}: ${got}`);
    assert.equal(got, DIGESTS[name]);
  });
}
