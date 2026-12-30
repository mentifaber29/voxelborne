// Round mode5 (docs/phases/mode5.md): the step down the quiet walks let the sneak key go for (deepDarkWalk.ts stepDownNext),
// on the numbers of the two bots that stood still before a warden in mode4's second wave. The way's points are the cells'
// middles (the plugin's); 16f's reckoning took them for corners.
import assert from "node:assert/strict";
import { test } from "node:test";
import { QUIET_CLEAR, QUIET_FROM, WARDEN_SMELLS, quietStartsWithin } from "./deepDark";
import { STEP_DOWN_WITHIN, diagonalOpen, stepDownNext, type CellSaid } from "./deepDarkWalk";

// ac1-warden at the first city: the body in the cell (-13667, -50, -2538), the way's next point a step down over the
// diagonal to the east and north of it: the middle (-13665.5, -51, -2538.5).
const STOOD = { x: -13666.46, y: -50, z: -2537.54 };
const NEXT = { x: -13665.5, y: -51, z: -2538.5 };

test("mode5: the step down the first city's bot stood before: 16f's reckoning held the key, the middle's lets it go", () => {
  assert.equal(stepDownNext(NEXT, STOOD, false), false);
  assert.equal(stepDownNext(NEXT, STOOD, true), true);
});

test("mode5: a step down from a cell's middle is let go for every way", () => {
  const p = { x: 10.5, y: 64, z: 20.5 };
  const ways: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const line = ways.filter(([dx, dz]) => stepDownNext({ x: p.x + dx, y: 63, z: p.z + dz }, p, false)).map((w) => w.join(","));
  const fix = ways.filter(([dx, dz]) => stepDownNext({ x: p.x + dx, y: 63, z: p.z + dz }, p, true)).map((w) => w.join(","));
  // 16f's: the west, the north and the diagonal between them only.
  assert.deepEqual(line, ["-1,0", "0,-1", "-1,-1"]);
  assert.equal(fix.length, 8);
  // From where a point counts as reached (0.35 short of the middle each way) a diagonal is still the next move.
  assert.equal(stepDownNext({ x: 11.5, y: 63, z: 21.5 }, { x: 10.15, y: 64, z: 20.15 }, true), true);
  assert.ok(Math.hypot(1.35, 1.35) < STEP_DOWN_WITHIN);
});

test("mode5: no step down: a level point, a step up, no point, a point further than the next move", () => {
  const p = { x: 10.5, y: 64, z: 20.5 };
  for (const fixed of [false, true]) {
    assert.equal(stepDownNext({ x: 9.5, y: 64, z: 20.5 }, p, fixed), false);
    assert.equal(stepDownNext({ x: 9.5, y: 65, z: 20.5 }, p, fixed), false);
    assert.equal(stepDownNext(undefined, p, fixed), false);
    assert.equal(stepDownNext({ x: 7.5, y: 63, z: 20.5 }, p, fixed), false);
  }
  // A body on a slab's top (half a block up) in the cell: the cell below its own is no step down.
  assert.equal(stepDownNext({ x: 9.5, y: 64, z: 20.5 }, { x: 10.5, y: 64.5, z: 20.5 }, true), false);
});

test("mode5: the quiet way starts inside the distance it ends at, and outside the warden's smell", () => {
  assert.equal(quietStartsWithin(true), QUIET_FROM);
  assert.equal(quietStartsWithin(false), QUIET_CLEAR, "the line: it started where it ends");
  assert.ok(QUIET_FROM > WARDEN_SMELLS && QUIET_CLEAR - QUIET_FROM >= 2, `${QUIET_FROM} ${QUIET_CLEAR}`);
});

// The fourth city's cell (-16542, -50, -3531), the way's first step the diagonal to the north-west: a block at the feet's
// height to the west, a step down to the north.
test("mode5: the diagonal the fourth city's bot stood before is no quiet step", () => {
  const cells: Record<string, CellSaid> = {
    "-1,0,0": { safe: false, physical: true },
    "-1,1,0": { safe: true, physical: false },
    "-1,-1,0": { safe: false, physical: true },
    "0,0,-1": { safe: true, physical: false },
    "0,1,-1": { safe: true, physical: false },
    "0,-1,-1": { safe: true, physical: false }
  };
  const at = (dx: number, dy: number, dz: number): CellSaid => cells[`${dx},${dy},${dz}`] ?? { safe: true, physical: false };
  assert.equal(diagonalOpen(at, { x: -1, z: -1 }), false);
});
