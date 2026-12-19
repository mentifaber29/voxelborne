// 8w: the way out of fire (fireWayOut.ts) on z5b-s2's place (the fixture 8w-z5b-fire, server 2's r.-3.-1.mca after the
// death at 172.98 min: soul fire on soul sand and soul soil, fire on gravel, a ghast's bursts') and on worlds built in
// memory. The line's choice (reflexes.ts escapeBurning before 8w, copied here) for comparison: the cell "one up" from a
// soul sand floor (a jump), with fire beside it.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { CLEAR_MARGIN, bodyBox, cellClearOfFire, feetIn, firesInBox, floorTop, floorUnder, wayOutOfFire, type FireLookup } from "./fireWayOut";
import { cliffEdgeStepCost } from "./nav";
import { readSite, siteLookup } from "./testing/siteFixture";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromString(state: string, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const cache = new Map<string, Block>();
function make(state: string): Block {
  let b = cache.get(state);
  if (!b) {
    b = BlockFor.fromString(state.includes(":") ? state : `minecraft:${state}`, 0);
    cache.set(state, b);
  }
  return b;
}
const key = (p: { x: number; y: number; z: number }): string => `${p.x},${p.y},${p.z}`;

/** The run's place, netherrack outside the box. */
function place(): FireLookup {
  const inner = siteLookup(readSite("8w-z5b-fire"));
  return (p) => (inner(p) as unknown as Block | null) ?? make("netherrack");
}

/** escapeBurning's edge rule for the fire: beside a deadly drop (cliffEdgeStepCost) or lava. */
function edgeOf(lookup: FireLookup): (cell: Vec3) => boolean {
  return (cell) => {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const dy of [-1, 0]) if (lookup(cell.offset(dx, dy, dz))?.name === "lava") return true;
    return cliffEdgeStepCost("the_nether", lookup as never, cell) > 0;
  };
}

/** The line's target (escapeBurning before 8w, the fire's branch): feet floored, the nearest ring's first footing beside no edge. */
function lineTarget(lookup: FireLookup, here: Vec3, edge: (cell: Vec3) => boolean): Vec3 | null {
  const feet = here.floored();
  let target: Vec3 | null = null;
  let fallback: Vec3 | null = null;
  let fallbackRing = 0;
  for (let radius = 1; radius <= 6 && !target; radius++) {
    if (fallback && radius > fallbackRing + 1) break;
    for (let dx = -radius; dx <= radius && !target; dx++) {
      for (let dz = -radius; dz <= radius && !target; dz++) {
        for (let dy = -1; dy <= 2 && !target; dy++) {
          const cell = feet.offset(dx, dy, dz);
          const at = lookup(cell);
          const above = lookup(cell.offset(0, 1, 0));
          const below = lookup(cell.offset(0, -1, 0));
          const burns = (name: string): boolean => name === "lava" || name === "fire" || name === "soul_fire";
          if (at && above && below && at.boundingBox === "empty" && !burns(at.name) && above.boundingBox === "empty" && !burns(above.name) && below.boundingBox === "block" && below.name !== "magma_block") {
            if (!edge(cell)) target = cell;
            else if (!fallback) {
              fallback = cell;
              fallbackRing = radius;
            }
          }
        }
      }
    }
  }
  return target ?? fallback;
}

/** The run's spots in the fires of the place (the server test's field drill), the feet on the fire's floor. */
const SPOTS: Array<{ name: string; at: Vec3 }> = [
  { name: "sand", at: new Vec3(-1047.5, 34.875, -242.5) },
  { name: "sand2", at: new Vec3(-1048.5, 34.875, -238.5) },
  { name: "soil", at: new Vec3(-1046.5, 35, -241.5) },
  { name: "soil2", at: new Vec3(-1044.5, 36, -243.5) },
  { name: "gravel", at: new Vec3(-1046.5, 34, -239.5) }
];

test("8w: a soul sand floor's top is 0.875, a full block's 1: the feet there, no step up", () => {
  const lookup = place();
  assert.equal(floorTop(lookup(new Vec3(-1048, 34, -243))), 0.875, String(lookup(new Vec3(-1048, 34, -243))?.name));
  assert.equal(feetIn(lookup, new Vec3(-1048, 35, -243)), 34.875);
  assert.equal(floorTop(make("netherrack")), 1);
  assert.equal(floorTop(null), 1);
});

test("8w: the body's fire cells as reflexes.ts inFire counts them: the box's cells, its far faces not counted", () => {
  const fires = new Set(["1,0,1"]);
  const isFire = (x: number, y: number, z: number): boolean => fires.has(`${x},${y},${z}`);
  // At (0.7, 0, 0.7) the body's box reaches 1.0 across: touching, not in.
  assert.deepEqual(firesInBox(isFire, bodyBox({ x: 0.7, y: 0, z: 0.7 })), []);
  assert.deepEqual(firesInBox(isFire, bodyBox({ x: 0.78, y: 0, z: 0.78 })), ["1,0,1"]);
  // Half a block wider round: the next cell's fire counts (clear of it).
  assert.deepEqual(firesInBox(isFire, bodyBox({ x: 0.5, y: 0, z: 0.5 }, CLEAR_MARGIN)), ["1,0,1"]);
  // A soul sand floor's feet (0.875 into the cell below) reach the fire a level down beside.
  const low = new Set(["1,-1,0"]);
  assert.deepEqual(firesInBox((x, y, z) => low.has(`${x},${y},${z}`), bodyBox({ x: 0.5, y: -0.125, z: 0.5 }, CLEAR_MARGIN)), ["1,-1,0"]);
  assert.deepEqual(firesInBox((x, y, z) => low.has(`${x},${y},${z}`), bodyBox({ x: 0.5, y: 0, z: 0.5 }, CLEAR_MARGIN)), []);
});

for (const spot of SPOTS) {
  test(`8w, z5b-s2's place, ${spot.name}: the way out is a cell clear of the fire (none in it or beside), on the floor's level`, () => {
    const lookup = place();
    const edge = edgeOf(lookup);
    const way = wayOutOfFire(lookup, spot.at, edge);
    assert.ok(way, "a way out");
    assert.ok(way.clear && cellClearOfFire(lookup, way.cell), `clear of the fire: ${way.cell}`);
    assert.ok(!way.edge, `beside no drop or lava: ${way.cell}`);
    assert.ok(way.ring <= 4, `within a short walk: ring ${way.ring}`);
    // The line's: beside a fire (or a level up off soul sand).
    const line = lineTarget(lookup, spot.at, edge);
    assert.ok(line, "the line had one");
    const lineClear = cellClearOfFire(lookup, line);
    assert.ok(!lineClear || line.y > Math.floor(spot.at.y + 0.2), `the line's ${line} was clear and level: no defect here`);
  });
}

test("8w, z5b-s2's place, sand: the line's cell is one up off the soul sand (its jump); the fix's on the floor's own level or a step", () => {
  const lookup = place();
  const at = SPOTS[0].at;
  const line = lineTarget(lookup, at, edgeOf(lookup));
  assert.ok(line);
  // The line floored 34.875 to 34, the soul sand's own cell: every footing on the sand was "one up", a jump.
  assert.equal(line.y, 35, String(line));
  assert.ok(line.y > Math.floor(at.y));
  // The fix's level from the feet (34.875 + 0.2 floored): 35, that cell's own; a step up only to a floor truly higher.
  assert.equal(Math.floor(at.y + 0.2), line.y);
  const way = wayOutOfFire(lookup, at, edgeOf(lookup));
  assert.ok(way);
  assert.ok(feetIn(lookup, way.cell) - at.y <= 1.01, `a step at most: ${way.cell}`);
});

/** A floor of netherrack at y 0 (feet 1) 21 across, fires at `fires` (feet level), lava where asked. */
function flat(fires: string[], lava: string[] = []): FireLookup {
  const f = new Set(fires);
  const l = new Set(lava);
  return (p) => {
    const k = key(p);
    if (f.has(k)) return make("fire");
    if (l.has(k)) return make("lava");
    if (p.y === 0 && Math.abs(p.x) <= 10 && Math.abs(p.z) <= 10) return make("netherrack");
    if (p.y < 0) return make("netherrack");
    return make("air");
  };
}

test("8w: in the middle of a 3 by 3 of fire, the way out is to a cell three out (none beside it), not the ring's first", () => {
  const fires: string[] = [];
  for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) fires.push(`${x},1,${z}`);
  const lookup = flat(fires);
  const way = wayOutOfFire(lookup, new Vec3(0.5, 1, 0.5), () => false);
  assert.ok(way);
  // Two out is beside the fire's edge (its box half a block wider round reaches it); three out is clear.
  assert.equal(Math.max(Math.abs(way.cell.x), Math.abs(way.cell.z)), 3, String(way.cell));
  assert.ok(way.clear, "clear: no fire beside it");
  assert.equal(way.cell.y, 1);
  // Every way out of the middle goes through a fire of the ring round it: the straight one, the shortest.
  assert.ok(way.crosses, String(way.cell));
  assert.ok(way.cell.x === 0 || way.cell.z === 0, `straight out: ${way.cell}`);
});

test("8w: a cell clear of the fire beside lava is not taken while one beside none is near (the edge rule first)", () => {
  // Fire at the feet; lava two east; the cells beside the lava are edges.
  const lookup = flat(["0,1,0"], ["3,0,0", "3,0,1", "3,0,-1"]);
  const edge = (cell: Vec3): boolean => {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const dy of [-1, 0]) if (lookup(cell.offset(dx, dy, dz))?.name === "lava") return true;
    return false;
  };
  const way = wayOutOfFire(lookup, new Vec3(0.5, 1, 0.5), edge);
  assert.ok(way);
  assert.ok(!way.edge, String(way.cell));
  assert.ok(way.cell.x < 2, `away from the lava: ${way.cell}`);
});

test("8w: no footing about: null (the old blind step)", () => {
  const lookup: FireLookup = (p) => (p.y === 0 && p.x === 0 && p.z === 0 ? make("netherrack") : p.x === 0 && p.z === 0 && p.y === 1 ? make("fire") : make("air"));
  assert.equal(wayOutOfFire(lookup, new Vec3(0.5, 1, 0.5), () => false), null);
});

test("8w: in fire at a shelf's edge with a wall a cell inland (cliff.itest's), not the cell straight behind the wall: one along the shelf", () => {
  // The shelf x -7..0 (feet 1), the drop east of x 0; a wall at x -1, z -2..2, two high; fire at (0, 1, 0).
  const lookup: FireLookup = (p) => {
    if (p.x === 0 && p.y === 1 && p.z === 0) return make("fire");
    if (p.x === -1 && (p.y === 1 || p.y === 2) && Math.abs(p.z) <= 2) return make("netherrack");
    if (p.y <= 0 && p.x >= -7 && p.x <= 0 && Math.abs(p.z) <= 8) return make("netherrack");
    return make("air");
  };
  const edge = (cell: Vec3): boolean => cliffEdgeStepCost("the_nether", lookup as never, cell) > 0;
  const way = wayOutOfFire(lookup, new Vec3(0.5, 1, 0.5), edge);
  assert.ok(way);
  // Every cell inland is behind the wall (no room for the straight walk): the next one along the edge, as the line's.
  assert.ok(way.cell.x === 0 && Math.abs(way.cell.z) === 1 && way.cell.y === 1, `one along the shelf: ${way.cell}`);
});

test("8w (the trial merge's walk 1): from the air over the floor, the level is the floor's: no cell two up, out of a jump's reach", () => {
  // Netherrack to y 34 (feet 35); x 1..4 a step two up (blocks at 35 and 36, feet 37); fire at the bot's cell (0, 35, 0).
  const lookup: FireLookup = (p) => {
    if (p.x === 0 && p.y === 35 && p.z === 0) return make("soul_fire");
    if (Math.abs(p.x) > 10 || Math.abs(p.z) > 10) return make("air");
    if (p.y <= 34) return make("soul_soil");
    if (p.x >= 1 && p.x <= 4 && p.y <= 36) return make("netherrack");
    return make("air");
  };
  // In the air of a bounce, 0.88 over the floor (the run's y 35.88 over 35.0).
  const here = new Vec3(0.7, 35.88, 0.5);
  assert.deepEqual(floorUnder(lookup, here), { top: 35, level: 35 });
  const way = wayOutOfFire(lookup, here, () => false);
  assert.ok(way);
  assert.ok(feetIn(lookup, way.cell) - 35 <= 1.2, `within a jump of the floor at 35: ${way.cell}`);
  assert.equal(way.cell.y, 35, String(way.cell));
  // Standing on the floor it is the same.
  assert.equal(wayOutOfFire(lookup, new Vec3(0.7, 35, 0.5), () => false)?.cell.y, 35);
});

test("8w: floorUnder finds a soul sand floor's top, not a block beside whose top is over the feet", () => {
  const lookup: FireLookup = (p) => (p.y === 34 && p.x === 0 && p.z === 0 ? make("soul_sand") : p.y === 34 && p.x === 1 && p.z === 0 ? make("netherrack") : p.y === 35 && p.x === 1 && p.z === 0 ? make("netherrack") : make("air"));
  assert.deepEqual(floorUnder(lookup, new Vec3(0.5, 34.875, 0.5)), { top: 34.875, level: 35 });
  // The body at x 0.75 over the soul sand reaches into column 1, whose block's top (35) is over the feet: not its floor.
  assert.deepEqual(floorUnder(lookup, new Vec3(0.75, 34.875, 0.5)), { top: 34.875, level: 35 });
});
