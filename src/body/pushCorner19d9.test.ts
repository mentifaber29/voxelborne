// Round 19d9 (docs/phases/19d9.md): 10z's and 16d's readings of a blow's push take a diagonal of the feet's cell with a block on
// both its sides toward it as closed, as 11p's fence does (fightEdge.ts pushCornerKnobs.closed, cornerClosed, pushRead, blowRead).
// Offline: on z11a's corner (the fixture 11p-z11a-rim), off_the_rim's fence of 2 at the corner's cell (2069, 97, 93) as 19d4's
// pair drill set it and rimFence11p's `fenced` case sets it, the two hoglins of that case; and the corner bare (no fence), where
// the readings must not change.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { blowCarriesOver, blowRead, blowsCarryOver, cornerClosed, pushCarriesOver, pushClearStandRead, pushCornerKnobs, pushCornerReads, pushRead, rimStepFast, type PushCornerRead } from "./fightEdge";
import { fencedLookup } from "./rimFence";
import { readSite, siteLookup } from "./testing/siteFixture";

type Cell = { name: string; boundingBox: string };
const Z11A = siteLookup(readSite("11p-z11a-rim")) as unknown as (p: Vec3) => Cell | null;
const COBBLE: Cell = { name: "cobblestone", boundingBox: "block" };

function withBlocks(blocks: ReadonlyArray<{ x: number; y: number; z: number }>): (p: Vec3) => Cell | null {
  const put = new Set(blocks.map((b) => `${b.x},${b.y},${b.z}`));
  return (p) => (put.has(`${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`) ? COBBLE : Z11A(p));
}

const WEST = { x: 2068, y: 97, z: 93 };
const NORTH = { x: 2069, y: 97, z: 92 };
const FENCED = withBlocks([WEST, NORTH]);
/** rimFence11p's fenced case: the feet in the corner's cell, the hoglins south and south-west on the plateau one up. */
const FEET = { x: 2069.6, y: 97, z: 93.45 };
const SOUTH = { x: 2069.6, y: 98, z: 95.6, name: "hoglin" };
const SOUTH_WEST = { x: 2067.5, y: 98, z: 95.5, name: "hoglin" };

/** A flat floor at y 63 over a drop, the cells `blocks` at the feet's level 64. */
function grid(blocks: ReadonlyArray<[number, number]>, floor: (x: number, z: number) => boolean = () => true): (p: Vec3) => Cell | null {
  const put = new Set(blocks.map(([x, z]) => `${x},${z}`));
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (y === 64 && put.has(`${x},${z}`)) return COBBLE;
    if (y === 63 && floor(x, z)) return { name: "stone", boundingBox: "block" };
    if (y < 63 && y > 10) return { name: "air", boundingBox: "empty" };
    if (y <= 10) return { name: "lava", boundingBox: "empty" };
    return { name: "air", boundingBox: "empty" };
  };
}

test("19d9 the knob: on by default (the owner's Q148)", () => {
  assert.equal(pushCornerKnobs.closed, true);
  assert.equal(pushCornerReads.seen, null, "the body never watches");
});

test("19d9 cornerClosed: a diagonal of the cell with a block on both its sides toward it, at that level; not with one, not a straight neighbour, not two off", () => {
  const both = grid([[1, 0], [0, 1]]);
  assert.equal(cornerClosed(both, { x: 0, z: 0 }, 1, 64, 1), true);
  assert.equal(cornerClosed(both, { x: 0, z: 0 }, 1, 65, 1), false, "the blocks at another level");
  assert.equal(cornerClosed(grid([[1, 0]]), { x: 0, z: 0 }, 1, 64, 1), false, "one side only: a body passes");
  assert.equal(cornerClosed(both, { x: 0, z: 0 }, 1, 64, 0), false, "a straight neighbour");
  assert.equal(cornerClosed(grid([[2, 1], [1, 2]]), { x: 0, z: 0 }, 2, 64, 2), false, "two off");
  assert.equal(cornerClosed(grid([[-1, 0], [0, -1]]), { x: 0, z: 0 }, -1, 64, -1), true, "any of the four");
});

test("19d9 pushRead: the line through the corner's point into a closed diagonal over a drop reads over, the fix stops at it; pushCarriesOver is the line's", () => {
  // The floor only under the feet's cell: every cell beyond is a drop down to the lava.
  const w = grid([[1, 0], [0, 1]], (x, z) => x === 0 && z === 0);
  const feet = { x: 0.5, y: 64, z: 0.5 };
  const way = { x: 1, z: 1 };
  const r = pushRead(w, feet, way, 20);
  assert.equal(r.line, true, "the plain world: the line goes from (0, 0) straight into (1, 1), the drop");
  assert.equal(r.fix, false);
  assert.deepEqual(r.corner && [r.corner.x, r.corner.y, r.corner.z], [1, 64, 1]);
  assert.equal(pushCarriesOver(w, feet, way, 20), true, "pushCarriesOver unchanged");
  // One side open: the same in both.
  const open = pushRead(grid([[1, 0]], (x, z) => x === 0 && z === 0), feet, way, 20);
  assert.deepEqual([open.line, open.fix, open.corner], [true, true, null]);
  // Along a straight way the corner is not met.
  const straight = pushRead(w, feet, { x: -1, z: 0 }, 20);
  assert.deepEqual([straight.line, straight.fix, straight.corner], [true, true, null]);
});

test("19d9 at z11a's fenced corner cell (rimFence11p fenced): the line's 10z reading carries the bot over through the fence's diagonal, the fix's does not", () => {
  // 19d5's cause 2: the line toward the north-west passes (2068, 97, 92), between the two fence blocks.
  const line = blowsCarryOver(FENCED, FEET, [SOUTH, SOUTH_WEST], 20, undefined, false);
  const fix = blowsCarryOver(FENCED, FEET, [SOUTH, SOUTH_WEST], 20, undefined, true);
  assert.ok(line.length > 0, "the line: over");
  assert.equal(fix.length, 0, "the fix: no blow carries it over from the fenced cell");
  assert.equal(blowsCarryOver(FENCED, FEET, [SOUTH, SOUTH_WEST], 20).length, 0, "the default: the fix");
  // 16d's stand: the line's step out of the fenced cell (19d5: toward (2071, 98, 93) or a stand one up); the fix's reading is
  // never asked (no blow over), and where asked reads the same stands' pushes with their own corners.
  const stand = pushClearStandRead(FENCED, FEET, [SOUTH, SOUTH_WEST], 20, 2, true, true, false);
  assert.ok(stand && stand.cell.y === 98, `the line's stand one up: ${stand && `${stand.cell.x},${stand.cell.y},${stand.cell.z}`}`);
  // 11p's own reading of the same cell (fencedLookup) agrees with the fix: no blocked push over.
  const own = new Vec3(2069, 97, 93);
  assert.equal(blowCarriesOver(fencedLookup(FENCED, own, []), { x: 2069.5, y: 97, z: 93.5 }, SOUTH, 20, true), false);
});

test("19d9 every hoglin place at hand round the fenced cell: the fix reads no blow over (10z), the line most; every other reading unchanged", () => {
  let places = 0;
  let lineOver = 0;
  for (let dx = -3; dx <= 3; dx += 0.5) {
    for (let dz = -3; dz <= 3; dz += 0.5) {
      for (const y of [97, 98]) {
        const h = { x: FEET.x + dx, y, z: FEET.z + dz, name: "hoglin" };
        const d = Math.hypot(dx, dz);
        if (d < 1.2 || d > 3.2) continue;
        if (FENCED(new Vec3(Math.floor(h.x), y - 1, Math.floor(h.z)))?.boundingBox !== "block" || FENCED(new Vec3(Math.floor(h.x), y, Math.floor(h.z)))?.boundingBox !== "empty") continue;
        places += 1;
        if (blowsCarryOver(FENCED, FEET, [h], 20, undefined, false).length > 0) lineOver += 1;
        assert.equal(blowsCarryOver(FENCED, FEET, [h], 20, undefined, true).length, 0, `the fix over from (${h.x}, ${h.y}, ${h.z})`);
        // blowCarriesOver's other callers (13d, 11p, 19d2, the way back) read the plain world: the line's answer.
        const read = blowRead(FENCED, FEET, h, 20);
        assert.equal(blowCarriesOver(FENCED, FEET, h, 20), read.line);
      }
    }
  }
  assert.equal(places, 51);
  assert.ok(lineOver >= 30, `the line over from ${lineOver} of ${places}`);
  // 19d2's pace reading is not 10z's: unchanged (the line's).
  assert.equal(rimStepFast(FENCED, FEET, [SOUTH], 20, true), blowRead(FENCED, FEET, SOUTH, 20, true).line);
});

test("19d9 the corner bare (corner, pair, farpair: no fence): both arms read the same from the corner (the A/A)", () => {
  const bare = withBlocks([]);
  for (const feet of [FEET, { x: 2069.1, y: 97, z: 93.05 }, { x: 2069.3, y: 97, z: 93.45 }]) {
    for (let dx = -3; dx <= 3; dx += 0.5) {
      for (let dz = -3; dz <= 3; dz += 0.5) {
        for (const y of [97, 98]) {
          const h = { x: feet.x + dx, y, z: feet.z + dz, name: "hoglin" };
          const line = blowsCarryOver(bare, feet, [h], 20, undefined, false).length;
          const fix = blowsCarryOver(bare, feet, [h], 20, undefined, true).length;
          assert.equal(fix, line, `from (${h.x}, ${h.y}, ${h.z}) to (${feet.x}, ${feet.z})`);
        }
      }
    }
  }
});

test("19d9 pushCornerReads: a reading that met such a diagonal is shown with both answers, in either arm", () => {
  const seen: PushCornerRead[] = [];
  pushCornerReads.seen = (r) => void seen.push(r);
  try {
    blowsCarryOver(FENCED, FEET, [SOUTH, SOUTH_WEST], 20, undefined, false);
    blowsCarryOver(FENCED, FEET, [SOUTH, SOUTH_WEST], 20, undefined, true);
    pushClearStandRead(FENCED, FEET, [SOUTH, SOUTH_WEST], 20, 2, true, true, false);
  } finally {
    pushCornerReads.seen = null;
  }
  const blows = seen.filter((r) => r.reading === "blows");
  assert.equal(blows.length, 2);
  for (const r of blows) {
    assert.match(r.line, /^over \(\d\)$/);
    assert.equal(r.fix, "clear");
    assert.ok(r.corners.includes("2068,97,92"), r.corners.join(" "));
  }
  // A reading with no such diagonal on its ways is not shown.
  pushCornerReads.seen = (r) => void seen.push(r);
  const before = seen.length;
  try {
    blowsCarryOver(withBlocks([]), { x: 2072.5, y: 98, z: 95.5 }, [{ x: 2074.5, y: 98, z: 97.5, name: "hoglin" }], 20);
  } finally {
    pushCornerReads.seen = null;
  }
  assert.equal(seen.length, before);
});
