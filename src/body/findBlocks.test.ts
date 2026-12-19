// The block search (4o2, item 6; 6y): quick over sections of one kind (the sky, the sea), which mineflayer looks at
// block by block; and (6y) over the whole sphere of maxDistance, nearest first, which mineflayer's octahedron of
// sections is not: it missed a block 1.7 off across a chunk corner at ranges up to 8 (6u, the respawn anchor).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { Bot } from "mineflayer";
import { findBlocksFast, sectionMayHold, sectionsThatMayHold, useFastBlockSearch, type FindBlocksOptions } from "./findBlocks";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("prismarine-registry")("1.21.11");
const ChunkFor = require("prismarine-chunk")(registry);
const WorldFor = require("prismarine-world")(registry);
/* eslint-enable @typescript-eslint/no-require-imports */

const state = (name: string): number => registry.blocksByName[name].defaultState as number;
const idOf = (name: string): number => registry.blocksByName[name].id as number;
const key = (ps: Vec3[]): string[] => ps.map((p) => `${p.x},${p.y},${p.z}`);

// ---------------------------------------------------------------------------------------------------------------
// A fake world: columns of sections, each of one kind ({ data: { value } }), with a palette and a reader, with a
// reader and no palette (the global palette), or with a palette and no reader (the cells read through the world).

type Form = "palette" | "global" | "paletteOnly";

interface FakeSection {
  palette?: number[];
  data?: { value: number };
  get?: (p: { x: number; y: number; z: number }) => number;
  cells?: Uint16Array;
  form: Form | "single";
}

class FakeWorld {
  /** Cells read one by one: through a section's reader, and through the world. */
  sectionReads = 0;
  worldReads = 0;
  private readonly columns = new Map<string, { sections: FakeSection[] }>();

  constructor(
    readonly minY: number,
    readonly height: number,
    columns: Array<[number, number]>,
    base: (x: number, y: number, z: number) => number,
    form: (cx: number, iy: number, cz: number) => Form = () => "palette"
  ) {
    for (const [cx, cz] of columns) {
      const sections: FakeSection[] = [];
      for (let iy = 0; iy < height >> 4; iy++) {
        const cells = new Uint16Array(4096);
        for (let y = 0; y < 16; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) cells[(y << 8) | (z << 4) | x] = base(cx * 16 + x, minY + iy * 16 + y, cz * 16 + z);
        sections.push(this.sectionOf(cells, form(cx, iy, cz)));
      }
      this.columns.set(`${cx},${cz}`, { sections });
    }
  }

  private sectionOf(cells: Uint16Array, form: Form): FakeSection {
    const kinds = [...new Set(cells)];
    if (kinds.length === 1) return { data: { value: kinds[0] }, cells, form: "single" };
    const section: FakeSection = { cells, form };
    if (form !== "global") section.palette = kinds;
    if (form !== "paletteOnly") {
      section.get = (p) => {
        this.sectionReads++;
        return cells[(p.y << 8) | (p.z << 4) | p.x];
      };
    }
    return section;
  }

  getColumn(cx: number, cz: number): { sections: FakeSection[] } | null {
    return this.columns.get(`${cx},${cz}`) ?? null;
  }

  loaded(x: number, z: number): boolean {
    return this.columns.has(`${Math.floor(x / 16)},${Math.floor(z / 16)}`);
  }

  /** The state at a cell; a read outside the world's height is a fault of the search. */
  stateAt(p: { x: number; y: number; z: number }): number {
    const column = this.getColumn(Math.floor(p.x / 16), Math.floor(p.z / 16));
    if (!column) return 0;
    if (p.y < this.minY || p.y >= this.minY + this.height) throw new Error(`read outside the world's height: ${p.y}`);
    const section = column.sections[(p.y - this.minY) >> 4];
    return section.cells![(((p.y - this.minY) & 15) << 8) | ((((p.z % 16) + 16) % 16) << 4) | (((p.x % 16) + 16) % 16)];
  }

  getBlockStateId(p: Vec3): number {
    this.worldReads++;
    return this.stateAt(p);
  }

  set(x: number, y: number, z: number, stateId: number): void {
    const column = this.getColumn(Math.floor(x / 16), Math.floor(z / 16))!;
    const iy = (y - this.minY) >> 4;
    const old = column.sections[iy];
    const cells = old.cells!.slice();
    cells[(((y - this.minY) & 15) << 8) | ((((z % 16) + 16) % 16) << 4) | (((x % 16) + 16) % 16)] = stateId;
    column.sections[iy] = this.sectionOf(cells, old.form === "single" ? "palette" : old.form);
  }

  bot(at: Vec3): Bot {
    const blockAt = (p: Vec3): unknown => {
      if (!this.loaded(p.x, p.z) || p.y < this.minY || p.y >= this.minY + this.height) return null;
      const s = this.stateAt(p);
      const b = registry.blocksByStateId[s];
      return { type: b.id, name: b.name, stateId: s, position: p.clone() };
    };
    return { world: this, registry, game: { minY: this.minY, height: this.height }, entity: { position: at }, blockAt } as unknown as Bot;
  }
}

/** Every cell within maxDistance of the floored point, in loaded columns and the world's height, that matches; nearest first, ties by x, y, z. */
function bruteForce(world: FakeWorld, point: Vec3, maxDistance: number, count: number, matches: (stateId: number, p: Vec3) => boolean): string[] {
  const f = point.floored();
  const limit = Math.floor(maxDistance * maxDistance);
  const r = Math.floor(Math.sqrt(limit));
  const hits: Array<{ d2: number; p: Vec3 }> = [];
  for (let x = f.x - r; x <= f.x + r; x++) {
    for (let z = f.z - r; z <= f.z + r; z++) {
      if (!world.loaded(x, z)) continue;
      for (let y = Math.max(f.y - r, world.minY); y <= Math.min(f.y + r, world.minY + world.height - 1); y++) {
        const d2 = (x - f.x) ** 2 + (y - f.y) ** 2 + (z - f.z) ** 2;
        const p = new Vec3(x, y, z);
        if (d2 <= limit && matches(world.stateAt(p), p)) hits.push({ d2, p });
      }
    }
  }
  hits.sort((a, b) => a.d2 - b.d2 || a.p.x - b.p.x || a.p.y - b.p.y || a.p.z - b.p.z);
  return key(hits.slice(0, count).map((h) => h.p));
}

const grid = (lo: number, hi: number): Array<[number, number]> => {
  const out: Array<[number, number]> = [];
  for (let cx = lo; cx <= hi; cx++) for (let cz = lo; cz <= hi; cz++) out.push([cx, cz]);
  return out;
};

/** Stone up to y 98, air over it: 6u's world for the anchor. */
const stoneTo98 = (_x: number, y: number): number => (y <= 98 ? state("stone") : 0);

// ---------------------------------------------------------------------------------------------------------------

test("sections of one kind (all stone, all water, all air) are checked by their one block, mixed ones by their palette", () => {
  const frame = state("end_portal_frame");
  const water = state("water");
  assert.equal(sectionMayHold({ data: { value: water } }, (s) => s === frame), false);
  assert.equal(sectionMayHold({ data: { value: frame } }, (s) => s === frame), true);
  assert.equal(sectionMayHold({ palette: [0, water] }, (s) => s === frame), false);
  assert.equal(sectionMayHold({ palette: [0, frame] }, (s) => s === frame), true);
  assert.equal(sectionMayHold({}, () => false), true, "a global palette: looked at");
  assert.equal(sectionMayHold(null, () => true), false);
});

test("6y: a block 1.7 off across a chunk corner (6u's respawn anchor) is found at ranges 3, 4 and 8, in the fake world and in prismarine's", () => {
  const anchor = new Vec3(16, 100, -1); // the feet at (15, 99, 0) in chunk (0, 0); the anchor in chunk (1, -1)
  const feet = new Vec3(15.5, 99.9, 0.5);
  const fake = new FakeWorld(0, 256, grid(-2, 2), stoneTo98);
  fake.set(anchor.x, anchor.y, anchor.z, state("respawn_anchor"));
  const real = new WorldFor(null).sync;
  for (const [cx, cz] of grid(-2, 2)) {
    const c = new ChunkFor({ minY: 0, worldHeight: 256 });
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 0; y <= 98; y++) c.setBlockStateId(new Vec3(x, y, z), state("stone"));
    real.setColumn(cx, cz, c);
  }
  real.setBlockStateId(anchor, state("respawn_anchor"));
  const realBot = { world: real, registry, game: { minY: 0, height: 256 }, entity: { position: feet }, blockAt: (p: Vec3) => real.getBlock(p) } as unknown as Bot;
  for (const bot of [fake.bot(feet), realBot]) {
    for (const maxDistance of [2, 3, 4, 8, 16]) assert.deepEqual(key(findBlocksFast(bot, { matching: idOf("respawn_anchor"), maxDistance, count: 1 })), ["16,100,-1"], `maxDistance ${maxDistance}`);
    assert.deepEqual(findBlocksFast(bot, { matching: idOf("respawn_anchor"), maxDistance: 1.5 }), [], "1.73 off: beyond 1.5");
  }
});

test("6y: at 32 a block 29.1 off down the diagonal (three axes across sections) is found; one 42 off is not", () => {
  const world = new FakeWorld(0, 256, grid(-4, 4), () => 0);
  const bot = world.bot(new Vec3(0.5, 64.5, 0.5));
  for (const [off, found] of [
    [[-18, -14, -18], true],
    [[-28, -14, -28], false],
    [[-2, -2, -2], true],
    [[-6, 0, -6], true]
  ] as const) {
    const p = new Vec3(off[0], 64 + off[1], off[2]);
    world.set(p.x, p.y, p.z, state("iron_ore"));
    assert.deepEqual(key(findBlocksFast(bot, { matching: idOf("iron_ore"), maxDistance: 32, count: 5 })), found ? key([p]) : [], String(p));
    world.set(p.x, p.y, p.z, 0);
  }
});

test("6y: the nearest first with a count: a nearer block in a section the octahedron took later wins over a farther one in an earlier layer", () => {
  // The point at a section's corner: (-1, 63, -1) lies in the section diagonal to it in three axes (the octahedron's
  // third layer), (20, 64, 0) in the one beside it (its first layer).
  const world = new FakeWorld(-64, 384, grid(-3, 3), (_x, y) => (y < 0 ? state("stone") : 0));
  world.set(-1, 63, -1, state("gold_block"));
  world.set(20, 64, 0, state("gold_block"));
  world.set(0, 64, 30, state("gold_block"));
  const bot = world.bot(new Vec3(0.5, 64.2, 0.5));
  const gold = idOf("gold_block");
  assert.deepEqual(key(findBlocksFast(bot, { matching: gold, maxDistance: 40, count: 1 })), ["-1,63,-1"]);
  assert.deepEqual(key(findBlocksFast(bot, { matching: gold, maxDistance: 40, count: 2 })), ["-1,63,-1", "20,64,0"]);
  assert.deepEqual(key(findBlocksFast(bot, { matching: gold, maxDistance: 40, count: 10 })), ["-1,63,-1", "20,64,0", "0,64,30"]);
  assert.deepEqual(key(findBlocksFast(bot, { matching: gold, maxDistance: 25, count: 10 })), ["-1,63,-1", "20,64,0"]);
});

test("6y: sections of one kind are never read cell by cell: the searched block's own nearest cells by distance alone, another kind skipped", () => {
  // Stone below y 0, water from 0 to 31, air over it: every section of one kind.
  const world = new FakeWorld(-64, 384, grid(-2, 2), (_x, y) => (y < 0 ? state("stone") : y < 32 ? state("water") : 0));
  const bot = world.bot(new Vec3(8.5, 40, 8.5));
  const water = findBlocksFast(bot, { matching: idOf("water"), maxDistance: 16, count: 5 });
  // (8, 31, 8) 9 down; then the four 9 down and one aside, by x, y, z.
  assert.deepEqual(key(water), ["8,31,8", "7,31,8", "8,31,7", "8,31,9", "9,31,8"]);
  assert.deepEqual(findBlocksFast(bot, { matching: idOf("iron_ore"), maxDistance: 64, count: 5 }), []);
  assert.deepEqual(findBlocksFast(bot, { matching: idOf("water"), maxDistance: 8.9 }), [], "the water 9 down: beyond 8.9");
  assert.equal(world.sectionReads + world.worldReads, 0, "no cell read");
  // The air round the bot: its own cell first.
  assert.deepEqual(key(findBlocksFast(bot, { matching: 0, maxDistance: 2, count: 1 })), ["8,40,8"]);
});

test("7g: the sections near a point that may hold a kind: by palette or one block, within the radius by their nearest point; a global palette may", () => {
  // Stone below y 0, water from 0 to 31, air over it; one gold ore at (5, -3, 5), in the section of x and z 0 to 15, y -16 to -1.
  const world = new FakeWorld(-64, 384, grid(-2, 2), (x, y, z) => (x === 5 && y === -3 && z === 5 ? state("gold_ore") : y < 0 ? state("stone") : y < 32 ? state("water") : 0));
  const bot = world.bot(new Vec3(8.5, 40, 8.5));
  const gold = (s: number): boolean => s === state("gold_ore");
  // The section (0, iy 3, 0) is y -16 to -1: its top (y 0) 40 below (8.5, 40, 8.5).
  assert.equal(sectionsThatMayHold(bot, gold, { x: 8.5, y: 40, z: 8.5 }, 39.9)!.any, false, "40 down: beyond 39.9");
  const near = sectionsThatMayHold(bot, gold, { x: 8.5, y: 40, z: 8.5 }, 40)!;
  assert.equal(near.any, true);
  assert.equal(near.minY, -64);
  assert.equal(near.has(0, 3, 0), true, "the ore's section");
  assert.equal(near.has(0, 2, 0), false, "stone alone below it");
  assert.equal(near.has(1, 3, 0), false, "stone alone beside it");
  assert.equal(near.has(9, 3, 9), false, "beyond the grid");
  // Sideways too: from (40, -8, 8) the section's side (x 16) is 24 off.
  assert.equal(sectionsThatMayHold(bot, gold, { x: 40, y: -8, z: 8 }, 23.9)!.any, false);
  assert.equal(sectionsThatMayHold(bot, gold, { x: 40, y: -8, z: 8 }, 24)!.has(0, 3, 0), true);
  assert.equal(sectionsThatMayHold(bot, (s) => s === state("end_portal_frame"), { x: 8.5, y: 40, z: 8.5 }, 128)!.any, false, "no frame anywhere");
  // A global palette (no palette, no one block): not known, so it may.
  const global = new FakeWorld(-64, 384, grid(0, 0), (x, y) => (y < 0 ? (x % 2 === 0 ? state("stone") : state("andesite")) : 0), () => "global");
  assert.equal(sectionsThatMayHold(global.bot(new Vec3(8.5, 4, 8.5)), (s) => s === state("end_portal_frame"), { x: 8.5, y: 4, z: 8.5 }, 8)!.has(0, 3, 0), true);
  assert.equal(global.sectionReads + global.worldReads + world.sectionReads + world.worldReads, 0, "no cell read");
  // A world without columns: not known at all.
  assert.equal(sectionsThatMayHold({ ...bot, world: {} } as unknown as Bot, gold, { x: 0, y: 0, z: 0 }, 16), null);
});

test("6y: below the world's lowest cell and above its highest: only cells inside the height, never a read outside it", () => {
  const world = new FakeWorld(-64, 128, grid(-1, 1), () => state("stone"));
  world.set(3, -64, 3, state("gold_block"));
  world.set(3, 63, 3, state("gold_block"));
  const gold = idOf("gold_block");
  // In the void under the world, 6 under its lowest cell.
  assert.deepEqual(key(findBlocksFast(world.bot(new Vec3(3.5, -70, 3.5)), { matching: gold, maxDistance: 8, count: 5 })), ["3,-64,3"]);
  assert.deepEqual(findBlocksFast(world.bot(new Vec3(3.5, -70, 3.5)), { matching: gold, maxDistance: 5.9, count: 5 }), []);
  // Above the top: the highest cell is y 63.
  assert.deepEqual(key(findBlocksFast(world.bot(new Vec3(3.5, 66, 3.5)), { matching: gold, maxDistance: 4, count: 5 })), ["3,63,3"]);
  // Stone from far below: the nearest at the bottom row.
  const stone = findBlocksFast(world.bot(new Vec3(0.5, -80, 0.5)), { matching: idOf("stone"), maxDistance: 20, count: 3 });
  assert.deepEqual(key(stone), ["0,-64,0", "-1,-64,0", "0,-64,-1"]);
  // At the very bottom and top, a search reaching past them.
  for (const y of [-64, -63, 62, 63]) {
    const at = new Vec3(0.5, y, 0.5);
    const ours = key(findBlocksFast(world.bot(at), { matching: [gold, idOf("stone")], maxDistance: 6, count: 40 }));
    assert.deepEqual(ours, bruteForce(world, at, 6, 40, (s) => s === state("gold_block") || s === state("stone")), `y ${y}`);
  }
});

test("6y: the same as a brute force over every cell in range, for random worlds, points, ranges and counts (all section kinds, unloaded columns)", () => {
  let seed = 11;
  const rnd = (): number => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
  const kinds = ["stone", "deepslate", "dirt", "water", "air", "iron_ore", "deepslate_iron_ore", "gold_ore"].map(state);
  const iron = [idOf("iron_ore"), idOf("deepslate_iron_ore")];
  let cases = 0;
  for (let w = 0; w < 14; w++) {
    const minY = pick([0, -16, -64]);
    // A section's kind: one block, rare ores in stone, or a mix.
    const plan = new Map<string, { kind: number; ore: number; mix: boolean }>();
    const planOf = (cx: number, iy: number, cz: number): { kind: number; ore: number; mix: boolean } => {
      const k = `${cx},${iy},${cz}`;
      if (!plan.has(k)) plan.set(k, { kind: pick(kinds), ore: rnd() < 0.5 ? 0 : 0.002 + rnd() * 0.01, mix: rnd() < 0.2 });
      return plan.get(k)!;
    };
    const columns = grid(-2, 1).filter(() => rnd() < 0.85);
    const world = new FakeWorld(
      minY,
      64,
      columns,
      (x, y, z) => {
        const s = planOf(Math.floor(x / 16), (y - minY) >> 4, Math.floor(z / 16));
        if (s.mix) return pick(kinds);
        return s.ore > 0 && rnd() < s.ore ? pick([state("iron_ore"), state("deepslate_iron_ore"), state("gold_ore")]) : s.kind;
      },
      () => pick(["palette", "palette", "global", "paletteOnly"] as const)
    );
    for (let q = 0; q < 10; q++) {
      const point = new Vec3(-40 + rnd() * 80, minY - 6 + rnd() * 76, -40 + rnd() * 80);
      const maxDistance = pick([1, 2.5, 3, 4, 7.9, 8, 12, 16, 21.3, 24]);
      const count = pick([1, 1, 2, 5, 20, 100, 100000]);
      const target = pick(["iron", "gold_ore", "water", "air", "stone", "fn"] as const);
      const options: FindBlocksOptions =
        target === "iron" ? { matching: iron, maxDistance, count, point } : target === "fn" ? { matching: (b) => b.name === "dirt" || b.name === "gold_ore", maxDistance, count, point } : { matching: idOf(target), maxDistance, count, point };
      const matches = (s: number): boolean => {
        const name = registry.blocksByStateId[s].name as string;
        return target === "iron" ? name === "iron_ore" || name === "deepslate_iron_ore" : target === "fn" ? name === "dirt" || name === "gold_ore" : name === target;
      };
      const ours = key(findBlocksFast(world.bot(new Vec3(0, 0, 0)), options));
      assert.deepEqual(ours, bruteForce(world, point, maxDistance, count, matches), JSON.stringify({ w, q, minY, point: String(point), maxDistance, count, target }));
      cases++;
    }
  }
  assert.equal(cases, 140);
});

test("6y: extra info (a block function, or true) gets each block and agrees with the brute force", () => {
  const world = new FakeWorld(-64, 128, grid(-1, 1), (x, y, z) => ((x * 7 + y * 13 + z * 5) % 53 === 0 ? state("iron_ore") : y < 10 ? state("stone") : 0));
  const bot = world.bot(new Vec3(0.5, 9, 0.5));
  const iron = idOf("iron_ore");
  const evenX = (b: { position: Vec3 }): boolean => b.position.x % 2 === 0;
  const viaFunction = findBlocksFast(bot, { matching: iron, maxDistance: 10, count: 30, useExtraInfo: evenX as never });
  assert.deepEqual(key(viaFunction), bruteForce(world, bot.entity.position, 10, 30, (s, p) => s === state("iron_ore") && p.x % 2 === 0));
  const viaTrue = findBlocksFast(bot, { matching: iron, maxDistance: 10, count: 30, useExtraInfo: true });
  assert.deepEqual(key(viaTrue), bruteForce(world, bot.entity.position, 10, 30, (s) => s === state("iron_ore")));
  assert.deepEqual(findBlocksFast(bot, { matching: iron, maxDistance: 10, count: 0 }), [], "count 0: none");
  // A range without end: the whole loaded world, and the search ends.
  assert.deepEqual(key(findBlocksFast(bot, { matching: iron, maxDistance: Infinity, count: 100000 })), bruteForce(world, bot.entity.position, 100, 100000, (s) => s === state("iron_ore")));
  assert.deepEqual(findBlocksFast(bot, { matching: iron, maxDistance: Number.NaN }), [], "no range: none");
});

/** An ocean: stone to y 40, water 41 to 62, air over it, 13 by 13 columns; a frame or two in the stone. */
function ocean(frames: Vec3[]): Bot {
  const world = new WorldFor(null).sync;
  const stone = state("stone");
  const water = state("water");
  for (let cx = -6; cx <= 6; cx++) {
    for (let cz = -6; cz <= 6; cz++) {
      const c = new ChunkFor({ minY: -64, worldHeight: 384 });
      for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = -64; y <= 62; y++) c.setBlockStateId(new Vec3(x, y, z), y <= 40 ? stone : water);
      world.setColumn(cx, cz, c);
    }
  }
  for (const f of frames) world.setBlockStateId(f, state("end_portal_frame"));
  const blockAt = (p: Vec3): unknown => {
    const b = world.getBlock(p);
    if (b) b.position = p.clone();
    return b;
  };
  return { world, registry, game: { minY: -64, height: 384 }, entity: { position: new Vec3(8.5, 61, 8.5) }, blockAt } as unknown as Bot;
}

test("under an ocean: the frames 30 down found, the nearest first; a search of 96 in a few ms", () => {
  const bot = ocean([new Vec3(20, 20, 8), new Vec3(8, 30, 30)]);
  const id = idOf("end_portal_frame");
  const t0 = performance.now();
  const near = findBlocksFast(bot, { matching: id, maxDistance: 96, count: 5 });
  const ms = performance.now() - t0;
  // (8, 30, 30) is 38.0 off, (20, 20, 8) 42.7.
  assert.deepEqual(key(near), ["8,30,30", "20,20,8"]);
  assert.ok(ms < 150, `${ms.toFixed(0)} ms`);
  // Within 16: none (the frames are 37 and more off).
  assert.deepEqual(findBlocksFast(bot, { matching: id, maxDistance: 16 }), []);
  // Water: the bot's own cell first.
  const w = findBlocksFast(bot, { matching: idOf("water"), maxDistance: 4, count: 1 });
  assert.deepEqual(key(w), ["8,61,8"]);
});

/** A bot shell with mineflayer's own blocks plugin (its findBlocks, findBlock and blockAt) over a world of 3 by 3 columns. */
function mineflayerBot(fill: (p: Vec3) => string, at = new Vec3(8.5, 20, 8.5)): Bot {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { EventEmitter } = require("node:events");
  const blocksPlugin = require("mineflayer/lib/plugins/blocks.js");
  /* eslint-enable @typescript-eslint/no-require-imports */
  const bot = Object.assign(new EventEmitter(), {
    registry,
    game: { minY: -64, height: 384, dimension: "overworld" },
    entity: { position: at },
    _client: new EventEmitter(),
    supportFeature: () => false,
    version: "1.21.11"
  });
  blocksPlugin(bot, { version: "1.21.11" });
  const world = new WorldFor(null).sync;
  for (let cx = -1; cx <= 1; cx++) {
    for (let cz = -1; cz <= 1; cz++) {
      const c = new ChunkFor({ minY: -64, worldHeight: 384 });
      for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 0; y < 48; y++) {
        const name = fill(new Vec3(cx * 16 + x, y, cz * 16 + z));
        if (name !== "air") c.setBlockStateId(new Vec3(x, y, z), state(name));
      }
      world.setColumn(cx, cz, c);
    }
  }
  (bot as unknown as { world: unknown }).world = world;
  return bot as unknown as Bot;
}

/** Every cell of a prismarine world within range, as the brute force over the fake world does. */
function bruteForceReal(bot: Bot, options: { matching: unknown; maxDistance: number; count: number; point?: Vec3 }): string[] {
  const f = (options.point ?? bot.entity.position).floored();
  const limit = Math.floor(options.maxDistance ** 2);
  const r = Math.floor(Math.sqrt(limit));
  const ids = typeof options.matching === "function" ? null : ([] as number[]).concat(options.matching as number | number[]);
  const hits: Array<{ d2: number; p: Vec3 }> = [];
  for (let x = f.x - r; x <= f.x + r; x++) for (let y = f.y - r; y <= f.y + r; y++) for (let z = f.z - r; z <= f.z + r; z++) {
    const p = new Vec3(x, y, z);
    const d2 = p.distanceSquared(f);
    if (d2 > limit || y < -64 || y >= 320) continue;
    const b = bot.blockAt(p);
    if (b && (ids ? ids.includes(b.type) : (options.matching as (b: unknown) => boolean)(b))) hits.push({ d2, p });
  }
  hits.sort((a, b) => a.d2 - b.d2 || a.p.x - b.p.x || a.p.y - b.p.y || a.p.z - b.p.z);
  return key(hits.slice(0, options.count).map((h) => h.p));
}

test("against mineflayer's own search: never a farther block at any rank, every block it finds found too, and what its octahedron misses", () => {
  let seed = 7;
  const rnd = (): number => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const mixed = new Map<string, string>();
  const names = ["stone", "dirt", "gravel", "water", "andesite"];
  // y 0 to 15 mixed (with gold ore here and there), y 16 to 31 all water, y 32 to 47 all stone, air over it.
  const fill = (p: Vec3): string => {
    if (p.y < 16) {
      const k = `${p.x},${p.y},${p.z}`;
      if (!mixed.has(k)) mixed.set(k, rnd() < 0.01 ? "gold_ore" : names[Math.floor(rnd() * names.length)]);
      return mixed.get(k)!;
    }
    return p.y < 32 ? "water" : "stone";
  };
  const bot = mineflayerBot(fill);
  const own = (bot as unknown as { findBlocks: (o: object) => Vec3[] }).findBlocks;
  const cases: Array<{ matching: unknown; maxDistance: number; count: number; point?: Vec3 }> = [
    { matching: idOf("gold_ore"), maxDistance: 20, count: 12 },
    { matching: idOf("gold_ore"), maxDistance: 9, count: 3, point: new Vec3(4, 8, 4) },
    { matching: idOf("water"), maxDistance: 5, count: 40 },
    { matching: idOf("water"), maxDistance: 3, count: 1, point: new Vec3(8, 24, 8) },
    { matching: idOf("stone"), maxDistance: 4, count: 25, point: new Vec3(0, 40, 0) },
    { matching: [idOf("gravel"), idOf("gold_ore")], maxDistance: 6, count: 30, point: new Vec3(2, 6, 2) },
    { matching: (b: { name: string }) => b.name === "andesite", maxDistance: 5, count: 10, point: new Vec3(10, 4, 10) },
    { matching: idOf("diamond_ore"), maxDistance: 12, count: 5 }
  ];
  const f = (o: { point?: Vec3 }): Vec3 => (o.point ?? bot.entity.position).floored();
  for (const c of cases) {
    const label = JSON.stringify({ ...c, point: String(c.point), matching: typeof c.matching === "function" ? "fn" : c.matching });
    const theirs = own(c);
    const ours = findBlocksFast(bot, c as never);
    assert.deepEqual(key(ours), bruteForceReal(bot, c), label);
    assert.ok(ours.length >= theirs.length, label);
    for (let i = 0; i < theirs.length; i++) assert.ok(ours[i].distanceTo(f(c)) <= theirs[i].distanceTo(f(c)), `${label} rank ${i}`);
    const all = new Set(key(findBlocksFast(bot, { ...(c as object), count: 100000 } as never)));
    for (const k of key(theirs)) assert.ok(all.has(k), `${label}: ${k}`);
  }
  // Its misses: from a section's corner (0, 40, 0) the stone within 4 lies in four sections (x and z either side of
  // 0); the octahedron's first layer has three of them, not (-1, 2, -1), diagonal to the point's.
  const corner = { matching: idOf("stone"), maxDistance: 4, count: 25, point: new Vec3(0, 40, 0) };
  const theirs = key(own(corner));
  const ours = key(findBlocksFast(bot, corner as never));
  assert.ok(ours.includes("-1,40,-1") && !theirs.includes("-1,40,-1"), "the cell across the corner, 1.4 off");
  // The swap through bot.findBlock, which mineflayer's own uses.
  useFastBlockSearch(bot);
  const findBlock = (o: object): { position: Vec3 } | null => (bot as unknown as { findBlock: (o: object) => { position: Vec3 } | null }).findBlock(o);
  const found = findBlock({ matching: idOf("gold_ore"), maxDistance: 20 });
  assert.deepEqual(found && key([found.position]), [bruteForceReal(bot, { matching: idOf("gold_ore"), maxDistance: 20, count: 1 })[0]]);
  const across = findBlock({ matching: idOf("stone"), maxDistance: 1.5, point: new Vec3(0, 40, 0), count: 1 });
  assert.deepEqual(across && key([across.position]), ["0,40,0"]);
});

test("6y: mineflayer's walk returns a farther block when a nearer lies diagonal to the point's section; ours the nearer", () => {
  // The point at (0, 40, 0), a section's corner; gold at (-1, 39, -1) (diagonal in three axes, 1.7 off) and at
  // (20, 40, 0) (the next section in x, 20 off).
  const bot = mineflayerBot((p) => ((p.x === -1 && p.y === 39 && p.z === -1) || (p.x === 20 && p.y === 40 && p.z === 0) ? "gold_block" : "air"), new Vec3(0.5, 40, 0.5));
  const own = (bot as unknown as { findBlocks: (o: object) => Vec3[] }).findBlocks;
  const options = { matching: idOf("gold_block"), maxDistance: 32, count: 1 };
  assert.deepEqual(key(own(options)), ["20,40,0"], "mineflayer's: the farther one");
  assert.deepEqual(key(findBlocksFast(bot, options)), ["-1,39,-1"]);
});

test("6t: a search by ids reads each cell's state, never makes a block per cell; a matcher function still gets the blocks", () => {
  const stone = state("stone");
  const iron = state("iron_ore");
  const ore = (x: number, y: number, z: number): boolean => (x * 7 + y * 13 + z * 5) % 97 === 0;
  // One section column at the origin, a mixed palette (stone and iron), no single-kind shortcut, no reader of its own.
  const section = { palette: [stone, iron] };
  const column = { sections: Array.from({ length: 24 }, () => section) };
  let made = 0;
  const bot = {
    entity: { position: new Vec3(8, 8, 8) },
    game: { minY: -64, height: 384 },
    registry,
    world: {
      getColumn: (x: number, z: number) => (x === 0 && z === 0 ? column : null),
      getBlockStateId: (p: Vec3) => (p.x < 0 || p.x > 15 || p.z < 0 || p.z > 15 ? null : ore(p.x, p.y, p.z) ? iron : stone)
    },
    blockAt: (p: Vec3) => {
      made++;
      const id = ore(p.x, p.y, p.z) ? idOf("iron_ore") : idOf("stone");
      return { type: id, name: id === idOf("iron_ore") ? "iron_ore" : "stone", position: p };
    }
  } as never;
  const byIds = findBlocksFast(bot, { matching: [idOf("iron_ore")], maxDistance: 12, count: 50 });
  assert.equal(made, 0, "no block made per cell");
  assert.ok(byIds.length > 0 && byIds.every((p) => ore(p.x, p.y, p.z)), JSON.stringify(byIds.slice(0, 3)));
  const byFunction = findBlocksFast(bot, { matching: (b) => b.name === "iron_ore", maxDistance: 12, count: 50 });
  assert.ok(made > 0, "a matcher function gets each block");
  assert.deepEqual(key(byFunction), key(byIds), "the same blocks in the same order");
});
