// ct6: a draft's state the game does not have (diff.ts holdable). The town's run of 2026-12-01: the
// harvest hall's one cell of `oak_planks[half=lower]`, refused by the server every time.
import assert from "node:assert/strict";
import { test } from "node:test";
import { blockDataFor } from "./blockData";
import { blockState, parseBlockState } from "./blockState";
import { diffStructure, holdable } from "./diff";
import { structureFrom } from "./schematic";
import { setblockCommand } from "./stateSetter";

const data = blockDataFor();

test("a property the block does not have is dropped, one it has stays, a value it does not take is dropped", () => {
  assert.deepEqual(holdable(parseBlockState("oak_planks[half=lower]"), data), { name: "oak_planks", properties: {} });
  assert.deepEqual(holdable(parseBlockState("oak_slab[type=bottom,waterlogged=false]"), data).properties, { type: "bottom", waterlogged: "false" });
  assert.deepEqual(holdable(parseBlockState("oak_stairs[facing=north,half=lower]"), data).properties, { facing: "north" });
  assert.deepEqual(holdable(parseBlockState("oak_log[axis=y,half=top]"), data).properties, { axis: "y" });
  // A number's range and a block this version does not know are left as written.
  assert.deepEqual(holdable(parseBlockState("wheat[age=7]"), data).properties, { age: "7" });
  assert.deepEqual(holdable(parseBlockState("no_such_block[half=lower]"), data).properties, { half: "lower" });
  // Nothing dropped: the same object, no copy.
  const stairs = parseBlockState("spruce_stairs[facing=east,half=bottom,shape=straight,waterlogged=false]");
  assert.equal(holdable(stairs, data), stairs);
});

test("the harvest hall's cell: the diff's target is plain planks, and the command for it is one the server takes", () => {
  const one = structureFrom({ x: 1, y: 1, z: 1 }, data.dataVersion, () => parseBlockState("oak_planks[half=lower]"));
  const air = diffStructure(one, { x: 407, y: 64, z: -1008 }, () => blockState("air"), data);
  assert.equal(air.cells.length, 1);
  assert.equal(air.cells[0]!.action, "place");
  assert.deepEqual(air.cells[0]!.target, { name: "oak_planks", properties: {} });
  assert.equal(setblockCommand(air.cells[0]!.pos, air.cells[0]!.target, "overworld", true), setblockCommand({ x: 407, y: 64, z: -1008 }, blockState("oak_planks"), "overworld", true));
  // With the plank standing the cell is as wanted.
  const built = diffStructure(one, { x: 407, y: 64, z: -1008 }, () => blockState("oak_planks"), data);
  assert.equal(built.cells.length, 0);
  assert.equal(built.matching, 1);
});
