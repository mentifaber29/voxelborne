// w15: a trunk begun is felled whole (fellTree.ts). The pure parts: what a trunk is, which logs stand over one, where
// the bot stands under it, what the hand reaches. The felling itself needs a server (fellTree.itest.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { footOfColumn, inTrunkPlace, isTrunk, trunkColumn, withinReach } from "./fellTree";

const world = (cells: Record<string, string>) => (p: Vec3): string | null => cells[`${p.x},${p.y},${p.z}`] ?? "air";

test("a trunk is a log or a stem as it grows, not a stripped one, a plank or a leaf", () => {
  for (const name of ["birch_log", "oak_log", "dark_oak_log", "crimson_stem", "warped_stem", "cherry_log"]) assert.equal(isTrunk(name), true, name);
  for (const name of ["stripped_birch_log", "birch_planks", "birch_leaves", "birch_wood", "stone", "mushroom_stem_block"]) assert.equal(isTrunk(name), false, name);
});

test("a trunk's column: its logs under and over a log, across the cells the walk dug, to the leaf over the top", () => {
  // The tall birch at (177, 80) of the village run: logs from 63 to 75, the crown round the top.
  const cells: Record<string, string> = { "177,76,80": "birch_leaves", "177,62,80": "dirt" };
  for (let y = 63; y <= 75; y++) cells[`177,${y},80`] = "birch_log";
  const ys = (c: Record<string, string>, y: number): number[] => trunkColumn(world(c), new Vec3(177, y, 80), "birch_log").map((p) => p.y);
  assert.deepEqual(ys(cells, 63), [63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75]);
  assert.deepEqual(ys(cells, 70), [63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75], "from a log in the middle: the ones under it too");
  // mc.mine of the third log: it is gone, and the walk to it dug the one under and the one over it.
  const walked = { ...cells, "177,65,80": "air", "177,64,80": "air", "177,66,80": "air" };
  assert.deepEqual(ys(walked, 65), [63, 67, 68, 69, 70, 71, 72, 73, 74, 75], "three open cells do not end the trunk");
  // What an earlier cut left: the lower seven gone, the rest hanging over seven cells of air.
  const hanging = { ...cells };
  for (let y = 63; y <= 69; y++) hanging[`177,${y},80`] = "air";
  assert.deepEqual(ys(hanging, 70), [70, 71, 72, 73, 74, 75]);
  assert.deepEqual(ys(hanging, 65), [], "from more than three open cells under it nothing of it is found: another tree's place");
  assert.deepEqual(ys({ ...cells, "177,66,80": "oak_log" }, 63), [63, 64, 65], "another kind is another tree's");
  assert.equal(trunkColumn(world(cells), new Vec3(177, 63, 80), "birch_log", 4).length, 4);
});

test("the bot stands in the trunk's place over the ground the tree grew on", () => {
  const solid = (p: Vec3): boolean => p.y <= 62;
  assert.deepEqual(footOfColumn(solid, new Vec3(177, 70, 80)), new Vec3(177, 63, 80));
  assert.equal(footOfColumn(() => false, new Vec3(177, 70, 80)), null, "no ground under it within sixteen blocks");
});

test("the hand reaches a log six over the feet from right under it, and not the seventh", () => {
  const feet = { x: 177.5, y: 63, z: 80.5 };
  assert.equal(withinReach(feet, new Vec3(177, 69, 80)), true, "the seven logs a player cuts from the ground: 63 to 69");
  assert.equal(withinReach(feet, new Vec3(177, 70, 80)), false);
  assert.equal(withinReach({ ...feet, y: 64 }, new Vec3(177, 70, 80)), true, "one step up");
  assert.equal(withinReach({ ...feet, y: 69 }, new Vec3(177, 75, 80)), true, "six steps up for the thirteenth log");
  assert.equal(withinReach({ x: 174.5, y: 63, z: 80.5 }, new Vec3(177, 66, 80)), true, "from the side");
  assert.equal(withinReach({ x: 171.5, y: 63, z: 80.5 }, new Vec3(177, 66, 80)), false);
});

test("fell1: the trunk's place is its column at any height, and the cell beside it is not", () => {
  const trunk = new Vec3(135, 63, 57);
  assert.equal(inTrunkPlace({ x: 135.5, z: 57.5 }, trunk), true);
  assert.equal(inTrunkPlace({ x: 135.02, z: 57.98 }, trunk), true, "anywhere in the cell");
  assert.equal(inTrunkPlace({ x: 136.1, z: 57.5 }, trunk), false, "a walk to a drop took it one cell off");
  assert.equal(inTrunkPlace({ x: -0.5, z: 0.5 }, { x: -1, z: 0 }), true, "west of zero the cell is the floor");
  // Why it matters: from one cell off, the seventh log is out of the hand's reach, and a step there never brings it in.
  assert.equal(withinReach({ x: 135.5, y: 63, z: 57.5 }, new Vec3(135, 69, 57)), true);
  assert.equal(withinReach({ x: 136.9, y: 63, z: 57.5 }, new Vec3(135, 69, 57)), false);
});
