// Round corner1 (docs/phases/corner1.md, underwater.ts doorCornerKnobs, cornerShut): no door for air diagonally behind a shut
// corner. The place is the shaft one wide that a whole run's bot had dug down through an iceberg and drowned in on its way up
// (the fixture corner1-shaft, read from the run's recording at 18306 s, 5 s before the first hurt): its column is (2071, 246),
// the air begins at y 63, and at y 60 a pocket of water lies in the ice at (2070, 60..61, 247), diagonally beside the column.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { readSite, siteLookup } from "./testing/siteFixture";
import { cornerShut, doorCornerKnobs, doorReachLast, doorSpot } from "./underwater";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const registry = require("prismarine-registry")("1.21.11");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const BlockOf = require("prismarine-block")(registry) as { fromString(state: string, biome: number): Block };
const real = (state: string): Block => BlockOf.fromString(`minecraft:${state}`, 0);

type Lookup = (p: Vec3) => Block | null;
const shaft = siteLookup(readSite("corner1-shaft")) as unknown as Lookup;
/** Where the bot hung from 6 s on, as the trace has it at every hurt; and where it turned to the pocket. */
const HUNG = { x: 2071.3, y: 60.2, z: 246.7 };
const OPENING = "(2072, 61, 246)";
const TURNED = { x: 2071.51, y: 59.2, z: 246.6 };

function withKnob<T>(corner: boolean, f: () => T): T {
  const before = doorCornerKnobs.corner;
  doorCornerKnobs.corner = corner;
  try {
    return f();
  } finally {
    doorCornerKnobs.corner = before;
  }
}
const at = (s: { cell: Vec3; own: boolean } | null): string => (s ? `(${s.cell.x}, ${s.cell.y}, ${s.cell.z})${s.own ? " own" : ""}` : "none");
const line = (w: Lookup, feet: { x: number; y: number; z: number }, down?: number, acrossDown?: number): string => withKnob(false, () => at(doorSpot(w, feet, down, acrossDown)));
const fix = (w: Lookup, feet: { x: number; y: number; z: number }, down?: number, acrossDown?: number): string => withKnob(true, () => at(doorSpot(w, feet, down, acrossDown)));
/** The world with some cells other blocks (null: not loaded). */
const but = (w: Lookup, cells: Record<string, string | null>): Lookup => {
  const own = new Map(Object.entries(cells).map(([k, s]) => [k, s === null ? null : real(s)]));
  return (p) => {
    const k = `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`;
    return own.has(k) ? own.get(k)! : w(p);
  };
};

test("the place: a column of falling water one wide up to the air at 63, a pocket diagonally beside it at 60, ice in both columns between", () => {
  const name = (x: number, y: number, z: number): string | undefined => shaft(new Vec3(x, y, z))?.name;
  for (let y = 52; y <= 62; y++) assert.equal(name(2071, y, 246), "water", `the shaft at ${y}`);
  assert.equal(name(2071, 63, 246), "air");
  assert.deepEqual([name(2070, 59, 247), name(2070, 60, 247), name(2070, 61, 247), name(2070, 62, 247)], ["packed_ice", "water", "water", "packed_ice"]);
  assert.deepEqual([name(2071, 60, 247), name(2071, 61, 247), name(2071, 62, 247)], ["packed_ice", "packed_ice", "packed_ice"]);
  // One cell of water under ice on the other side: no room for a body, 1.8 high.
  assert.deepEqual([name(2070, 59, 246), name(2070, 60, 246), name(2070, 61, 246), name(2070, 62, 246)], ["packed_ice", "water", "packed_ice", "packed_ice"]);
});

test("the run's door spot: the line's is the pocket behind the corner, where the bot turned to it and where it hung; the fix's none, or the sea's edge straight beside", () => {
  for (const feet of [TURNED, { x: 2071.5, y: 59.9, z: 246.5 }]) {
    assert.equal(line(shaft, feet), "(2070, 60, 247)", `line at y ${feet.y}`);
    assert.equal(fix(shaft, feet), "none", `fix at y ${feet.y}`);
  }
  // A block higher the opening the sea runs in by is in reach: straight beside the column, one up, on ice.
  assert.equal(line(shaft, HUNG), "(2070, 60, 247)");
  assert.equal(fix(shaft, HUNG), OPENING);
  // With the air reaction's reach for the air and health left, down and beside (airFromDoor, deep): the same.
  for (const [oxygen, health] of [[6, 20], [0, 18], [0, 4]]) {
    const reach = doorReachLast(oxygen, health);
    assert.equal(line(shaft, HUNG, reach, reach), "(2070, 60, 247)");
    assert.equal(fix(shaft, HUNG, reach, reach), OPENING, `air ${oxygen}, health ${health}: reach ${reach}`);
  }
  // Lower down the shaft neither has one (the swim up went on to 59 in the run).
  for (const y of [47, 50, 53, 56, 58.9]) assert.deepEqual([line(shaft, { ...HUNG, y }), fix(shaft, { ...HUNG, y })], ["none", "none"], `at y ${y}`);
});

test("one of the two columns with room for a body: the spot as before, on either side, at the bot's height or a block over it", () => {
  const open: Array<Record<string, string>> = [
    { "2070,61,246": "water[level=0]" },
    { "2071,60,247": "water[level=0]", "2071,61,247": "water[level=0]" },
    { "2071,61,247": "air", "2071,62,247": "air" }
  ];
  for (const cells of open) {
    const w = but(shaft, cells);
    for (const feet of [TURNED, HUNG]) {
      assert.notEqual(line(w, feet), "none");
      assert.equal(fix(w, feet), line(w, feet), `${JSON.stringify(cells)} at y ${feet.y}`);
    }
  }
  // The pocket itself with the south column open (it has no floor for a door of its own).
  assert.equal(fix(but(shaft, open[1]), HUNG), "(2070, 60, 247)");
});

test("what is no whole block shuts nothing: a plant, a slab, a door, a fence, a cell not loaded leave the spot as before", () => {
  for (const s of ["seagrass", "kelp_plant", "oak_slab[type=bottom,waterlogged=true]", "oak_door[half=upper,open=true]", "oak_fence", "white_carpet", null]) {
    const w = but(shaft, { "2070,61,246": s });
    assert.equal(fix(w, HUNG), line(w, HUNG), `${s}`);
    assert.equal(fix(w, HUNG), "(2070, 60, 247)", `${s}`);
  }
  for (const s of ["glass", "dirt", "blue_ice", "oak_planks", "magma_block"]) assert.equal(fix(but(shaft, { "2070,60,246": s, "2070,61,246": s }), TURNED), "none", s);
});

test("no spot two out behind the same corner either, straight ones as before", () => {
  // A room of water in stone, one deep under the bot's own column: the bot in a column of its own at (0, 0), walls at the four sides.
  const stone = real("stone");
  const water = real("water[level=0]");
  /** Water in the named columns from y 1 to 4 (floor at 0), stone elsewhere; the own column has no floor within reach. */
  const room = (...columns: string[]): Lookup => (p) => {
    const k = `${p.x},${p.z}`;
    if (p.x === 0 && p.z === 0) return p.y >= -9 ? water : stone;
    return columns.includes(k) && p.y >= 1 && p.y <= 4 ? water : stone;
  };
  const feet = { x: 0.5, y: 2, z: 0.5 };
  // (1, 1) and the cells behind it, both corner columns stone: the line takes the nearest, the fix none of them.
  for (const cells of [["1,1"], ["1,1", "2,1"], ["1,1", "2,2"], ["1,1", "1,2"]]) {
    assert.notEqual(line(room(...cells), feet), "none", `line ${cells}`);
    assert.equal(fix(room(...cells), feet), "none", `fix ${cells}`);
  }
  // A spot beside, or past a corner with one column open, is taken instead.
  assert.equal(fix(room("1,1", "-1,0"), feet), "(-1, 1, 0)");
  assert.equal(fix(room("1,1", "-1,-1", "-1,0"), { x: 0.4, y: 2, z: 0.4 }), "(-1, 1, 0)");
  for (const cells of [["1,0"], ["0,-1"], ["1,0", "2,0"], ["1,0", "1,1"], ["0,1", "1,1", "2,1"]]) assert.equal(fix(room(...cells), feet), line(room(...cells), feet), `${cells}`);
});

test("cornerShut: room for a body counts from the spot's floor up to a block over the bot, not below or above", () => {
  const stone = real("stone");
  const water = real("water[level=0]");
  const gap = (from: number): Lookup => (p) => (p.x === 1 && p.z === 0 && (p.y === from || p.y === from + 1) ? water : stone);
  const base = { x: 0, y: 5, z: 0 };
  assert.deepEqual([3, 4, 5, 6, 7].map((y) => cornerShut(gap(y), base, 1, 1, 4, 6)), [true, false, false, false, true]);
  // One cell alone is no room.
  assert.equal(cornerShut((p) => (p.x === 1 && p.z === 0 && p.y === 5 ? water : stone), base, 1, 1, 4, 6), true);
  // The other corner of the same column has its own two columns.
  assert.equal(cornerShut(gap(5), base, -1, 1, 4, 6), true);
});

/**
 * Whether the body (0.6 wide, 1.8 high) can leave the column of `feet` for the spot on the straight way swimInto steers, at any
 * height from the spot's floor to a block over the bot: reckoned with the body's box against whole blocks, not with the rule.
 */
function straightWayOpen(w: Lookup, feet: { x: number; y: number; z: number }, cell: Vec3): boolean {
  const to = { x: cell.x + 0.5, z: cell.z + 0.5 };
  const whole = (x: number, y: number, z: number): boolean => {
    const b = w(new Vec3(x, y, z));
    const s = (b as unknown as { shapes?: number[][] } | null)?.shapes;
    return !!b && b.boundingBox === "block" && !!s && s.some((q) => q[0] <= 0 && q[1] <= 0 && q[2] <= 0 && q[3] >= 1 && q[4] >= 1 && q[5] >= 1);
  };
  const lowest = Math.min(cell.y, Math.floor(feet.y));
  for (let y = lowest; y <= Math.max(cell.y, Math.floor(feet.y)) + 1; y++) {
    let free = true;
    for (let t = 0; t <= 1 && free; t += 0.02) {
      const x = feet.x + (to.x - feet.x) * t;
      const z = feet.z + (to.z - feet.z) * t;
      for (let bx = Math.floor(x - 0.29); bx <= Math.floor(x + 0.29) && free; bx++) {
        for (let bz = Math.floor(z - 0.29); bz <= Math.floor(z + 0.29) && free; bz++) free = !whole(bx, y, bz) && !whole(bx, y + 1, bz);
      }
    }
    if (free) return true;
  }
  return false;
}

test("over every water cell of four recorded places the fix differs from the line only where the line's spot has no straight way at any height", () => {
  const counts: Record<string, { asked: number; spots: number; differ: number }> = {};
  for (const name of ["corner1-shaft", "21e2-z21d-doors", "10s-z10l-ice", "14t-z14h-s5-cave"]) {
    const site = readSite(name);
    const w = siteLookup(site) as unknown as Lookup;
    const K = site.kept;
    const c = (counts[name] = { asked: 0, spots: 0, differ: 0 });
    for (let x = K.x0 + 3; x <= K.x1 - 3; x++) {
      for (let z = K.z0 + 3; z <= K.z1 - 3; z++) {
        for (let y = K.y0 + 3; y <= K.y1 - 3; y++) {
          if (w(new Vec3(x, y, z))?.name !== "water" || w(new Vec3(x, y + 1, z))?.name !== "water") continue;
          const feet = { x: x + 0.5, y: y + 0.2, z: z + 0.5 };
          // The swim's and the plans' reach (2.5 down, 2 beside), and the air reaction's at its farthest (8 down, beside too).
          for (const reach of [[2.5, 2], [8, 8]]) {
            const l = withKnob(false, () => doorSpot(w, feet, reach[0], reach[1]));
            const f = withKnob(true, () => doorSpot(w, feet, reach[0], reach[1]));
            c.asked++;
            if (l) c.spots++;
            if (at(l) === at(f)) continue;
            c.differ++;
            assert.ok(l && !l.own, `${name} at ${JSON.stringify(feet)}: ${at(l)} to ${at(f)}`);
            assert.equal(straightWayOpen(w, feet, l.cell), false, `${name} at ${JSON.stringify(feet)}: the line's ${at(l)} could be swum to`);
          }
        }
      }
    }
    assert.ok(c.asked > 100, `${name}: ${c.asked} cells asked`);
  }
  console.log(`corner1 sweep ${JSON.stringify(counts)}`);
});
