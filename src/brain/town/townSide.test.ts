// ct5: where a town's chests go and what goes into them (townSide.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PlanView } from "../../build/planner";
import { chestCells, slotsOf, takenCells } from "./townSide";

const plan: PlanView = {
  id: "plan_1",
  status: "running",
  plots: [
    { key: "hut", kind: "building", status: "pending", statusDetail: "", size: [7, 6, 7], origin: [20, 64, 20], prompt: "", placed: false },
    { key: "street", kind: "road", status: "pending", statusDetail: "", size: [0, 0, 0], origin: null, prompt: "", placed: false, roadCells: [[40, 20], [40, 21], [40, 22]] }
  ]
};

test("a chest stands off a building's plot and the ground worked round it, off a road, off a package's box and off another chest", () => {
  const taken = takenCells([plan], [[[60, 60, 60], [62, 66, 62]]], ["50,50"]);
  for (const [x, z] of [[20, 20], [18, 18], [28, 28], [40, 21], [38, 20], [42, 24], [59, 59], [63, 63], [50, 50]]) assert.ok(taken.has(`${x},${z}`), `${x},${z}`);
  for (const [x, z] of [[17, 17], [29, 29], [43, 20], [64, 64], [52, 50]]) assert.ok(!taken.has(`${x},${z}`), `${x},${z}`);
});

test("chest cells: inside the district, free, every second column, the nearest to the site first and none beyond the reach", () => {
  const rect = [0, 0, 64, 64];
  const taken = takenCells([plan], [], []);
  const cells = chestCells(rect, taken, [20, 20, 26, 26], 12, 6);
  assert.equal(cells.length, 6);
  for (const [x, z] of cells) {
    assert.ok(x % 2 === 0 && z % 2 === 0);
    assert.ok(!taken.has(`${x},${z}`));
    assert.ok(x >= 2 && z >= 2 && x <= 61 && z <= 61);
    assert.ok(Math.hypot(Math.max(20 - x, 0, x - 26), Math.max(20 - z, 0, z - 26)) <= 12);
  }
  // The first is as near as free ground is: just past the plot's margin.
  const [x, z] = cells[0]!;
  assert.ok(Math.max(Math.max(20 - x, x - 26), Math.max(20 - z, z - 26)) <= 4);
  // A site whose ground round it is all taken within the district has none.
  assert.deepEqual(chestCells([16, 16, 14, 14], taken, [20, 20, 26, 26], 12, 6), []);
});

test("a bill as slots: stack by stack, the most used first, a door one to a slot's stack size, the whole bill as far as six chests hold it", () => {
  const size = (item: string): number => (item === "oak_sign" ? 16 : 64);
  assert.deepEqual(slotsOf({ oak_planks: 130, oak_sign: 20, glass: 3 }, size), [["oak_planks", 64], ["oak_planks", 64], ["oak_planks", 2], ["oak_sign", 16], ["oak_sign", 4], ["glass", 3]]);
  // ct24: the church of the castle town, 817 stone bricks: all of them at its site (before: twelve stacks, 49 short).
  const church = slotsOf({ stone_bricks: 817, cobblestone: 300 }, size);
  assert.equal(church.filter(([item]) => item === "stone_bricks").reduce((n, [, count]) => n + count, 0), 817);
  assert.equal(slotsOf({ dirt: 64 * 400 }, size).length, 162, "six chests and no more");
});
