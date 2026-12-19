// Round 18i (docs/phases/18i.md): the bucket-cast's helpers (0,2,2) and (0,3,2) are full blocks or not there (z18b-s2's step 7 took
// the leaf litter in (0,2,2) for its helper), and the last resort's cells for the water beside a frame cell, outside the frame.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { castHelperKnobs, cellOf, helpersGone, lastResortSpots, WATER_HELPERS } from "./castPortal";
import { FRAME_CELLS } from "./lavaLakes";

/** z18b-s2's frame: origin (1260, 70, 4717), lake +z, along +x. */
const F = { origin: new Vec3(1260, 70, 4717), lake: new Vec3(0, 0, 1), along: new Vec3(1, 0, 0) };
const BOX: Record<string, string> = { leaf_litter: "empty", short_grass: "empty", fire: "empty", water: "empty", air: "empty", cave_air: "empty", cobblestone: "block", dirt: "block", stone: "block" };
const world = (cells: Record<string, string>) => (p: Vec3) => {
  const name = cells[`${p.x},${p.y},${p.z}`] ?? "air";
  return { name, boundingBox: BOX[name] ?? "block" };
};
const at = (x: number, z: number, y: number): string => {
  const c = cellOf(F, x, z, y);
  return `${c.x},${c.y},${c.z}`;
};

test("18i: a helper is a full block: leaf litter, grass, fire, the cast's water and air are none (z18b-s2's (0,2,2))", () => {
  assert.deepEqual(WATER_HELPERS, [[0, 2, 2], [0, 3, 2]]);
  // The run: leaf litter in (0,2,2) at step 7, the helper at (0,3,2) placed.
  assert.deepEqual(helpersGone(world({ [at(0, 2, 2)]: "leaf_litter", [at(0, 3, 2)]: "cobblestone" }), F), [[0, 2, 2]]);
  // After the water of step 9: water in its cell.
  assert.deepEqual(helpersGone(world({ [at(0, 2, 2)]: "water", [at(0, 3, 2)]: "cobblestone" }), F), [[0, 2, 2]]);
  for (const name of ["short_grass", "fire", "air", "cave_air"]) assert.deepEqual(helpersGone(world({ [at(0, 2, 2)]: "cobblestone", [at(0, 3, 2)]: name }), F), [[0, 3, 2]], name);
  // Any full block holds the water: the helper or the site's own rock.
  assert.deepEqual(helpersGone(world({ [at(0, 2, 2)]: "cobblestone", [at(0, 3, 2)]: "stone" }), F), []);
  assert.deepEqual(helpersGone(world({}), F), [[0, 2, 2], [0, 3, 2]], "nothing placed yet");
});

test("18i: the last resort's water goes beside the cell outside the frame and its opening, the shore's side first, the lake's last", () => {
  // z18b-s2's (1,3,3): (0,3,3) over the helper first, then (1,4,3) beyond the frame's end, the corner (1,3,4) over it, the lake's (2,3,3).
  assert.deepEqual(lastResortSpots([1, 3, 3]), [[0, 3, 3], [1, 4, 3], [1, 3, 4], [2, 3, 3]]);
  // (1,2,4): never (1,1,4) beside it (the frame), nor the opening's (1,2,3) under it.
  assert.deepEqual(lastResortSpots([1, 2, 4]), [[0, 2, 4], [1, 3, 4], [1, 2, 5], [2, 2, 4]]);
  // (1,0,2): never the tower's (0,0,2), nor (1,0,1) and (1,0,3) of the frame, nor the opening's (1,1,2).
  assert.deepEqual(lastResortSpots([1, 0, 2]), [[1, -1, 2], [2, 0, 2]]);
  const inside = [...FRAME_CELLS, [1, 1, 1], [1, 2, 1], [1, 1, 2], [1, 2, 2], [1, 1, 3], [1, 2, 3]].map((c) => c.join(","));
  for (const c of [[1, 0, 2], [1, 0, 3], [1, 1, 4], [1, 2, 4], [1, 3, 2], [1, 3, 3]] as Array<[number, number, number]>) {
    for (const q of lastResortSpots(c)) {
      assert.ok(!inside.includes(q.join(",")), `(${q.join(",")}) beside (${c.join(",")}) is no cell of the frame or its opening`);
      assert.equal(Math.abs(q[0] - c[0]) + Math.abs(q[1] - c[1]) + Math.abs(q[2] - c[2]), 1, "beside it");
    }
  }
});

test("18i: the knobs are on as shipped", () => {
  assert.deepEqual({ ...castHelperKnobs }, { recheck: true, lastResort: true, callBack: true });
});
