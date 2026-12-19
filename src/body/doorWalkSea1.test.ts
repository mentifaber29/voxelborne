// sea1 (doorWalk.ts): a door with water over it is a door for air under water, which the walk's watcher does not click.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { doorUnderWater } from "./doorWalk";

const at = (cells: Record<string, string>) => (p: Vec3) => ({ name: cells[`${p.x},${p.y},${p.z}`] ?? "air", getProperties: () => ({}) });

test("sea1: a door on the sea bed (water over its upper half) is under water; a house door (air or a wall over it) is not", () => {
  assert.equal(doorUnderWater(at({ "0,50,0": "water" }), new Vec3(0, 48, 0)), true);
  assert.equal(doorUnderWater(at({ "0,50,0": "tall_seagrass" }), new Vec3(0, 48, 0)), true);
  assert.equal(doorUnderWater(at({}), new Vec3(0, 48, 0)), false);
  assert.equal(doorUnderWater(at({ "0,50,0": "oak_planks" }), new Vec3(0, 48, 0)), false);
});
