// Round 27c (docs/phases/27c.md): a fence closes a wall's side only when its bars run across the whole cell (walls.ts
// fenceLeavesSideOpen, openFencesOf, fenceWallKnobs). z27c's walls at (259, 63, -259) beside the blaze spawner, read from the
// death world's region file: the east side at the head a nether brick fence joined only south, the south side at the head one
// joined east and west.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fenceBlock, fenceLeavesSideOpen, openFencesOf, planWalls, type CellLookup } from "./walls";

const FENCE = (props: string): string => `nether_brick_fence[${props}]`;
/** z27c's cells round the bot's cell at the death (y 62 to 65), the fires as they stood. */
const Z27C: Record<string, string> = {
  "259,62,-259": "nether_bricks", "258,62,-259": "nether_bricks", "260,62,-259": "nether_bricks", "259,62,-260": "nether_bricks", "259,62,-258": "air",
  "258,62,-260": "nether_bricks", "260,62,-260": "nether_bricks", "258,62,-258": "air", "260,62,-258": "air",
  "259,63,-259": "air", "259,63,-260": "cobbled_deepslate", "259,63,-258": "nether_bricks", "258,63,-259": "crafting_table", "260,63,-259": "nether_bricks",
  "258,63,-260": "air", "260,63,-260": "air", "258,63,-258": "nether_bricks", "260,63,-258": "nether_bricks", "261,63,-259": "fire",
  "259,64,-259": "air", "259,64,-260": "netherrack", "258,64,-259": "netherrack",
  "259,64,-258": FENCE("east=true,north=false,south=false,west=true"),
  "260,64,-259": FENCE("east=false,north=false,south=true,west=false"),
  "258,64,-258": FENCE("east=true,north=true,south=false,west=true"),
  "260,64,-258": FENCE("east=false,north=true,south=false,west=true"),
  "258,64,-260": "air", "260,64,-260": "air", "261,64,-259": "fire",
  "259,65,-259": "netherrack", "260,65,-259": "netherrack", "258,65,-259": "fire", "259,65,-260": "fire"
};
const props = (state: string): Record<string, unknown> => Object.fromEntries((state.match(/\[(.*)\]/)?.[1] ?? "").split(",").filter(Boolean).map((kv) => kv.split("=")).map(([k, v]) => [k, v === "true"]));
const read = (x: number, y: number, z: number): { name: string; props: Record<string, unknown> } | null => {
  const state = Z27C[`${x},${y},${z}`];
  return state ? { name: state.replace(/\[.*$/, ""), props: props(state) } : null;
};
const lookup: CellLookup = (x, y, z) => {
  const b = read(x, y, z);
  if (!b) return null;
  return { name: b.name, boundingBox: b.name === "air" || b.name === "fire" ? "empty" : "block" };
};
const FEET = { x: 259, y: 63, z: -259 };

test("fenceLeavesSideOpen (pure): a fence closes its side only when joined at both ends of the side's line (27c, the owner's word)", () => {
  // An east or west side: the line runs north to south.
  assert.equal(fenceLeavesSideOpen("nether_brick_fence", { north: false, south: true, east: false, west: false }, 1, 0), true, "z27c's east head fence, joined south only");
  assert.equal(fenceLeavesSideOpen("nether_brick_fence", { north: true, south: true }, 1, 0), false, "joined north and south: a wall");
  assert.equal(fenceLeavesSideOpen("oak_fence", { north: "true", south: "true" }, -1, 0), false, "the states as strings too");
  assert.equal(fenceLeavesSideOpen("oak_fence", { east: true, west: true }, -1, 0), true, "joined across the side's line only: open");
  assert.equal(fenceLeavesSideOpen("oak_fence", {}, 1, 0), true, "a post alone");
  // A north or south side: the line runs east to west.
  assert.equal(fenceLeavesSideOpen("nether_brick_fence", { east: true, west: true, north: false, south: false }, 0, 1), false, "z27c's south head fence: a wall");
  assert.equal(fenceLeavesSideOpen("nether_brick_fence", { east: true, west: false }, 0, -1), true);
  // Not a fence: nothing to say.
  assert.equal(fenceBlock("oak_fence_gate"), false);
  assert.equal(fenceLeavesSideOpen("oak_fence_gate", {}, 1, 0), false);
  assert.equal(fenceLeavesSideOpen("nether_bricks", {}, 1, 0), false);
  assert.equal(fenceLeavesSideOpen("nether_brick_fence", null, 1, 0), true, "no state read: open");
});

test("z27c's walls: the plan reads the east side closed (the line), the fence at (260, 64, -259) is the one cell that leaves its side open (27c)", () => {
  const plan = planWalls(lookup, FEET, [], (name) => name === "air" || name === "fire");
  const east = plan.sides.find((s) => s.name === "east")!;
  assert.equal(east.state, "closed", "the line: a fence's box is a block's");
  assert.equal(plan.canClose, true);
  assert.deepEqual(openFencesOf(read, FEET), [{ x: 260, y: 64, z: -259 }]);
});

test("openFencesOf: the feet and the head of all four sides, nothing over the head or in the corners (27c)", () => {
  const cells: Record<string, Record<string, unknown>> = {
    "1,0,0": { north: true, south: true },
    "-1,1,0": { north: true },
    "0,0,1": { east: true },
    "0,1,-1": { east: true, west: true },
    "0,2,0": {},
    "1,1,1": {}
  };
  const got = openFencesOf((x, y, z) => (cells[`${x},${y},${z}`] ? { name: "oak_fence", props: cells[`${x},${y},${z}`] } : { name: "stone" }), { x: 0, y: 0, z: 0 });
  assert.deepEqual(got, [{ x: -1, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }]);
});
