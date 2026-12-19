// Round 22e3 (docs/phases/22e3.md; 22e2's open question 12): at z19c-s3's junction (caveDigIn19c.itest.ts `held`, the fixture
// 19c-z19c-s3-cave) 22e2 saw the plain flight read 20a's dead end (the side passage south-east, 22 to 24 cells) only where the
// defends had left the bot off its cell's middle, and asked to make deadEndBehind's read the cell's. The round's first job (4 reps,
// the bot's spot and the zombies within 4 logged at each flight's start) and this file read it otherwise: the read is the same
// from every spot in the bot's cell; what decides it is where the zombies stand. The one way from the junction's cell into the
// passage is through the cell south of it, and in each rep with no read (2, 3 and 4) a zombie stood 0.5 to 0.8 off the bot at
// that cell's edge: the cells the bot reaches before them are its own cell only (held by 10m4's 2.5), and the walk to the
// passage would be a walk past that zombie's body (the owner's word of 2026-12-07: a flight never toward the mobs nor through the
// group). Rep 1, the zombie 1.8 off to the north-west, read the passage from 0.2 off the middle, and reads it from every spot.
// No change to deadEndBehind; this pins the reading.
import assert from "node:assert/strict";
import { test } from "node:test";
import { REPLACEABLE } from "./blocks";
import { deadEndBehind } from "./deadEnd";
import { reachableCells } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";
import { WALL_PLANTS, planWalls, type CellLookup } from "./walls";

const look = siteLookup(readSite("19c-z19c-s3-cave"));
const lookup: CellLookup = (x, y, z) => look({ x, y, z } as never);
const wallsClose = (c: { x: number; y: number; z: number }): boolean =>
  planWalls(lookup, c, [], (n) => REPLACEABLE.has(n), (n) => WALL_PLANTS.has(n)).canClose;
/** The junction's cell, where the drill's held case stands the bot. */
const FEET = { x: -8585, y: 30, z: -19187 };
/** The drill's skeleton, up the open cave to the north-west (in every rep's group). */
const SKELETON = { x: -8596.5, y: 31, z: -19196.5 };
/** The zombies within 4 at each flight's start of the round's first job, dx and dz from the middle of the junction's cell. */
const REPS: Record<string, Array<[number, number]>> = {
  rep1: [[-1.05, -1.31]],
  rep2: [[-0.33, 0.5], [-0.49, -0.11]],
  rep3: [[0.26, 0.81], [-0.55, 0.54]],
  rep4: [[0.04, 0.76], [-0.57, 0.04]]
};
const group = (rep: string) => [...REPS[rep].map(([dx, dz]) => ({ x: FEET.x + 0.5 + dx, y: FEET.y, z: FEET.z + 0.5 + dz })), SKELETON];
/** deadEndOfFlight's read (reflexes.ts) from the bot at `dx`, `dz` off the middle of the junction's cell. */
const readFrom = (rep: string, dx: number, dz: number) =>
  deadEndBehind(lookup, { x: FEET.x + 0.5 + dx, y: FEET.y, z: FEET.z + 0.5 + dz }, FEET, group(rep), reachableCells, wallsClose);
/** The spots in the cell: 0.4 either way of the middle by tenths. */
const SPOTS: Array<[number, number]> = [];
for (let i = -4; i <= 4; i++) for (let k = -4; k <= 4; k++) SPOTS.push([i / 10, k / 10]);
/** A far end in the side passage (south-east of the junction). */
const inPassage = (end: { x: number; z: number }): boolean => end.x >= FEET.x + 1 && end.z >= FEET.z + 1;

test("22e3: the one way from the junction's cell into the side passage is through the cell south of it", () => {
  const cells = reachableCells(lookup, FEET, 350);
  assert.equal(cells.find((c) => c.x === FEET.x + 1 && c.y === FEET.y && c.z === FEET.z + 1)?.steps, 2, "the passage's first cell two steps off");
  assert.equal(cells.find((c) => c.x === FEET.x + 1 && c.z === FEET.z), undefined, "not straight east (no room for the head)");
  assert.ok(cells.some((c) => c.x === FEET.x && c.y === FEET.y && c.z === FEET.z + 1 && c.steps === 1), "the cell south, one step");
});

test("22e3: a zombie off to the north-west (rep 1): the passage's dead end is read from every spot in the cell, the same far end", () => {
  for (const [dx, dz] of SPOTS) {
    const end = readFrom("rep1", dx, dz);
    assert.ok(end, `read from (${dx}, ${dz})`);
    assert.deepEqual({ x: end.end.x, y: end.end.y, z: end.end.z }, { x: -8582, y: 31, z: -19181 }, `the far end from (${dx}, ${dz})`);
    assert.ok(end.cells >= 22 && end.cells <= 24, `22 to 24 cells from (${dx}, ${dz}): ${end.cells}`);
  }
});

test("22e3: a zombie at the edge of the cell south (reps 2, 3, 4): the passage is read from no spot in the cell; from the middle the bot's side is its own cell", () => {
  for (const rep of ["rep2", "rep3", "rep4"]) {
    for (const [dx, dz] of SPOTS) {
      const end = readFrom(rep, dx, dz);
      assert.ok(!end || !inPassage(end.end), `${rep}: no far end in the passage from (${dx}, ${dz})`);
    }
    const middle = readFrom(rep, 0, 0);
    assert.equal(middle?.cells, 1, `${rep}: its own cell only from the middle`);
    assert.ok((middle?.end.clear ?? 9) < 1, `${rep}: the far end under 1 from them (10m4 holds it under 2.5)`);
  }
});
