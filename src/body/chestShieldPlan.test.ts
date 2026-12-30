// Round mode11 (docs/phases/mode11.md): the pure half of a chest's wool shield.
import assert from "node:assert/strict";
import { test } from "node:test";
import { keyOf, lineCells, passes, shieldPlan, shutsLadder, whoHears, type Cell, type Sensor } from "./chestShieldPlan";

const c = (x: number, y: number, z: number): Cell => ({ x, y, z });
const sensor = (x: number, y: number, z: number, reach = 8): Sensor => ({ x, y, z, reach });
const none = (): boolean => false;
const any = (): boolean => true;

test("mode11: a line's cells are the ones it passes clearly, no corner and no end", () => {
  assert.deepEqual(lineCells(c(0, 0, 0), c(3, 0, 0)), [c(1, 0, 0), c(2, 0, 0)]);
  assert.deepEqual(lineCells(c(0, 0, 0), c(-2, 0, 0)), [c(-1, 0, 0)], "backwards too, from the first block on");
  assert.deepEqual(lineCells(c(0, 0, 0), c(2, 0, 2)), [c(1, 0, 1)], "a diagonal: the cells beside it are only touched at their corners");
  assert.deepEqual(lineCells(c(0, 0, 0), c(1, 0, 0)), [], "side by side: nothing between them");
  assert.deepEqual(lineCells(c(0, 0, 0), c(2, 0, 1)).map(keyOf), ["1,0,0", "1,0,1"]);
  assert.equal(passes(c(0, 0, 0), c(4, 1, 0), c(1, 0, 0)), true);
  assert.equal(passes(c(0, 0, 0), c(4, 1, 0), c(1, 1, 0)), false);
});

test("mode11: a sensor counts when it hears a lid and a shrieker hears it", () => {
  const lid = [c(0, 0, 0)];
  assert.equal(whoHears(lid, [sensor(5, 0, 0)], [c(9, 0, 0)], none).length, 1);
  assert.equal(whoHears(lid, [sensor(9, 0, 0)], [c(10, 0, 0)], none).length, 0, "9 off: out of its hearing");
  assert.equal(whoHears(lid, [sensor(9, 0, 0, 16)], [c(12, 0, 0)], none).length, 1, "a calibrated one hears it");
  assert.equal(whoHears(lid, [sensor(5, 0, 0)], [c(14, 0, 0)], none).length, 0, "no shrieker within 8 of the sensor: it only clicks");
  assert.equal(whoHears(lid, [sensor(5, 0, 0)], [c(9, 0, 0)], (x) => keyOf(x) === "3,0,0").length, 0, "wool between the lid and the sensor");
  assert.equal(whoHears(lid, [sensor(5, 0, 0)], [c(9, 0, 0)], (x) => keyOf(x) === "7,0,0").length, 0, "wool between the sensor and the shrieker");
});

test("mode11: the plan takes the one block that silences the most, and nothing it does not need", () => {
  // Three sensors in a row behind one another: the cell beside the chest cuts all three lines.
  const lid = [c(0, 0, 0)];
  const row = [sensor(3, 0, 0), sensor(5, 0, 0), sensor(7, 0, 0)];
  const one = shieldPlan(lid, row, [c(4, 0, 3), c(8, 0, 3)], none, any, c(-2, 0, 0));
  assert.equal(one.left.length, 0);
  assert.deepEqual(one.wool.map(keyOf), ["1,0,0"]);
  // Nothing hears it: no wool.
  assert.deepEqual(shieldPlan(lid, [], [c(4, 0, 3)], none, any, c(0, 0, 0)), { wool: [], left: [] });
});

test("mode11: a sensor side by side with the chest is shut off from its shrieker instead", () => {
  const plan = shieldPlan([c(0, 0, 0)], [sensor(1, 0, 0)], [c(5, 0, 0)], none, any, c(0, 0, 2));
  assert.equal(plan.left.length, 0);
  assert.equal(plan.wool.length, 1);
  assert.ok(plan.wool[0]!.x > 1 && plan.wool[0]!.x < 5, "between the sensor and the shrieker");
});

test("mode11: both lids of a double chest count", () => {
  const lids = [c(0, 0, 0), c(0, 0, 1)];
  const plan = shieldPlan(lids, [sensor(4, 0, 0)], [c(4, 0, 6)], none, (x) => x.x < 4, c(-1, 0, 0));
  assert.equal(plan.left.length, 0);
  const wool = new Set(plan.wool.map(keyOf));
  assert.equal(whoHears(lids, [sensor(4, 0, 0)], [c(4, 0, 6)], (x) => wool.has(keyOf(x))).length, 0);
});

test("mode11: with no cell wool can be set in the sensor is named as left", () => {
  const plan = shieldPlan([c(0, 0, 0)], [sensor(4, 0, 0)], [c(8, 0, 0)], none, none, c(0, 0, 0));
  assert.deepEqual(plan.wool, []);
  assert.deepEqual(plan.left.map((h) => keyOf(h.sensor)), ["4,0,0"]);
});

test("mode11: no wool in the two cells over a ladder: the way over its top is two high", () => {
  const ladder = (c: Cell): boolean => c.x === 0 && c.z === 0 && c.y <= 10;
  assert.equal(shutsLadder({ x: 0, y: 11, z: 0 }, ladder), true, "the feet's cell on its top");
  assert.equal(shutsLadder({ x: 0, y: 12, z: 0 }, ladder), true, "the head's: city B's");
  assert.equal(shutsLadder({ x: 0, y: 13, z: 0 }, ladder), false);
  assert.equal(shutsLadder({ x: 1, y: 12, z: 0 }, ladder), false, "beside it");
});
