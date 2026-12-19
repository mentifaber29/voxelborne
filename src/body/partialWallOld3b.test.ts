// Round old3b (docs/phases/old3b.md, walls.ts partialWallKnobs): a stair in a wall's cell is no wall. On bruteFlight14g's floor
// (14g's fixture of z13o-s4, the flight's start at (-387.1, 74, -1020.5)) the walls took the bottom stair in the south head cell
// for a wall, and a piglin brute one up south of the bunker saw the bot's eyes through the stair's open upper quarter and
// struck. With `digFirst` the stair's cell is one to fill (dug out first); without it the plan is the line's.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { partialWall, partialWallKnobs, planWalls } from "./walls";
import { readSite, siteLookup } from "./testing/siteFixture";

const Z13O = siteLookup(readSite("14g-z13o-s4-bastion"));
const lookup = (x: number, y: number, z: number) => Z13O(new Vec3(x, y, z));
const FEET = { x: -388, y: 74, z: -1021 };
const replaceable = (n: string): boolean => ["air", "cave_air", "void_air"].includes(n);

test("old3b: stairs are the partial walls (not slabs, whose halves the lookup does not read, nor full blocks); the knob is on", () => {
  assert.equal(partialWall("polished_blackstone_brick_stairs"), true);
  assert.equal(partialWall("oak_stairs"), true);
  assert.equal(partialWall("polished_blackstone_bricks"), false);
  assert.equal(partialWall("stone_slab"), false);
  assert.equal(partialWallKnobs.dig, true);
});

test("old3b z13o-s4: the south head cell's stair is a wall on the line, a cell to dig and fill with digFirst", () => {
  assert.equal(lookup(-388, 75, -1020)?.name, "polished_blackstone_brick_stairs");
  const line = planWalls(lookup, FEET, [], replaceable);
  const south = line.sides.find((s) => s.name === "south");
  assert.equal(south?.state, "closed", "the line: the stair stands for the wall");
  assert.equal(line.canClose, true);
  const fix = planWalls(lookup, FEET, [], replaceable, () => false, (name) => partialWall(name));
  const southFix = fix.sides.find((s) => s.name === "south");
  assert.equal(southFix?.state, "fill");
  assert.equal(southFix?.why, "1 to place");
  const head = southFix?.cells.find((c) => c.level === 1);
  assert.deepEqual({ state: head?.state, dig: head?.dig, supported: head?.supported }, { state: "fill", dig: "polished_blackstone_brick_stairs", supported: true });
  assert.equal(fix.canClose, true);
  assert.equal(fix.toFill, line.toFill + 1);
});

test("old3b: a stair with nothing to place against once dug stays a wall, as on the line", () => {
  // A lone stair over air beside the feet, the feet cell's floor only: dug, nothing would hold the block.
  const cells = new Map<string, { name: string; boundingBox: string }>([
    ["0,-1,0", { name: "stone", boundingBox: "block" }],
    ["1,1,0", { name: "oak_stairs", boundingBox: "block" }]
  ]);
  const world = (x: number, y: number, z: number) => cells.get(`${x},${y},${z}`) ?? { name: "air", boundingBox: "empty" };
  const plan = planWalls(world, { x: 0, y: 0, z: 0 }, [], replaceable, () => false, (name) => partialWall(name));
  const east = plan.sides.find((s) => s.name === "east");
  const head = east?.cells.find((c) => c.level === 1);
  assert.equal(head?.state, "wall");
  assert.equal(head?.dig, undefined);
});
