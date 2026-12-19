import assert from "node:assert/strict";
import { test } from "node:test";
import { fallingOver, shaftColumns } from "./climbOut";
import { stageCentre } from "./gatherFood";

/** Named cells; else stone below y 70 and air above. */
function world(cells: Record<string, string>, ground = 70): (p: { x: number; y: number; z: number }) => { name: string; boundingBox: string } {
  return (p) => {
    const name = cells[`${p.x},${p.y},${p.z}`] ?? (p.y < ground ? "stone" : "air");
    return { name, boundingBox: /^(air|water|lava)$/.test(name) ? "empty" : "block" };
  };
}

/** A desert's cave: the bot in a cell at y 60 (feet 60, head 61), sand from 62 to 65 over everything, stone under. */
function desert(): Record<string, string> {
  const cells: Record<string, string> = {};
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) for (let y = 62; y <= 65; y++) cells[`${x},${y},${z}`] = "sand";
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) for (let y = 66; y <= 69; y++) cells[`${x},${y},${z}`] = "air";
  cells["0,60,0"] = "air";
  cells["0,61,0"] = "air";
  return cells;
}

test("6t: sand over the head is the pathfinder's limit: seen within 6 over the bot's column or one beside", () => {
  const lookup = world(desert());
  assert.equal(fallingOver(lookup, { x: 0, y: 60, z: 0 }), true, "sand just over the head");
  assert.equal(fallingOver(lookup, { x: 0, y: 50, z: 0 }), false, "12 under it: stone first");
  const gravelBeside = world({ "1,63,0": "gravel" });
  assert.equal(fallingOver(gravelBeside, { x: 0, y: 60, z: 0 }), true, "gravel over the column beside");
  assert.equal(fallingOver(world({}), { x: 0, y: 60, z: 0 }), false, "no sand at all");
});

test("6t: the column beside to drain: toward the climb's goal first, never one by water or with nothing falling in it", () => {
  const cells = desert();
  const feet = { x: 0, y: 60, z: 0 };
  const east = shaftColumns(world(cells), feet, { x: 10, y: 70, z: 0 });
  assert.deepEqual(east[0], { x: 1, y: 60, z: 0 }, "east, toward the goal");
  assert.equal(east.length, 4, "all four sides have sand over them");
  const west = shaftColumns(world(cells), feet, { x: -10, y: 70, z: 0 });
  assert.deepEqual(west[0], { x: -1, y: 60, z: 0 });
  // Water beside the east column's cells: not that one.
  const wet = { ...cells, "2,61,0": "water" };
  assert.ok(!shaftColumns(world(wet), feet, { x: 10, y: 70, z: 0 }).some((c) => c.x === 1 && c.z === 0), "the east one is by water");
  // Stone over everything: nothing falls, nothing to drain.
  assert.deepEqual(shaftColumns(world({ "0,60,0": "air", "0,61,0": "air" }), feet, null), []);
});

test("6t: a stage of the climb heads for the dry column, 4 along at a time", () => {
  assert.deepEqual(stageCentre({ x: 0, y: 40, z: 0 }, { x: 0, y: 60, z: 0 }), { x: 0, z: 0 }, "over the bot");
  assert.deepEqual(stageCentre({ x: 0, y: 40, z: 0 }, { x: 3, y: 60, z: 0 }), { x: 3, z: 0 }, "within 4: the column itself");
  assert.deepEqual(stageCentre({ x: 0, y: 40, z: 0 }, { x: 10, y: 60, z: 0 }), { x: 4, z: 0 }, "10 east: 4 toward it");
  assert.deepEqual(stageCentre({ x: 0, y: 40, z: 0 }, { x: -6, y: 60, z: 8 }), { x: -2, z: 3 });
});
