// Round w3: the structures an agent builds by name.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { blockDataFor } from "./blockData";
import { blockState, formatBlockState, type BlockState } from "./blockState";
import { diffStructure } from "./diff";
import { BUILTIN, StructureLibrary, blocksOf, structureFromLayers } from "./library";
import { materialBill } from "./materials";
import { buildOrder } from "./order";
import { eachCell, stateAt, writeSchematic } from "./schematic";

const data = blockDataFor();

test("the built-in structures: their size, their blocks, a bill a survival player can carry", () => {
  const lib = StructureLibrary.standard(data, path.join(os.tmpdir(), "no-such-dir-for-structures"));
  assert.deepEqual(lib.names(), ["cottage", "hut", "tower", "wall"]);
  // w2d: the vanilla test house, of what a player gets early.
  const cottage = lib.get("cottage")!.structure;
  assert.deepEqual(cottage.size, { x: 5, y: 5, z: 7 });
  assert.deepEqual(materialBill([...eachCell(cottage)].map((c) => c.state), data).items, { oak_planks: 40, cobblestone: 25, oak_stairs: 20, oak_log: 8, oak_fence: 4, glass_pane: 2, oak_door: 1, oak_fence_gate: 1, torch: 1 });
  const hut = lib.get("Hut")!.structure;
  assert.deepEqual(hut.size, { x: 5, y: 4, z: 5 });
  assert.equal(formatBlockState(stateAt(hut, 2, 0, 4), { namespaced: false }), "oak_door[facing=north,half=lower,hinge=left,open=false,powered=false]");
  assert.equal(stateAt(hut, 2, 1, 1).name, "wall_torch");
  // Three rings of 16 (the door's two halves and the panes among them), the torch, a roof of 25.
  assert.equal(blocksOf(hut), 16 * 3 + 1 + 25);
  const bill = materialBill([...eachCell(hut)].map((c) => c.state), data);
  assert.deepEqual(bill.items, { cobblestone: 44, oak_door: 1, glass_pane: 2, torch: 1, oak_planks: 25 });
  assert.deepEqual(bill.special, []);
  for (const def of BUILTIN) {
    const s = structureFromLayers(def, data.dataVersion);
    const ground = (p: Vec3Like): BlockState | null => blockState(p.y < 0 ? "stone" : "air");
    assert.deepEqual(buildOrder(diffStructure(s, { x: 0, y: 0, z: 0 }, ground, data), ground, data).unsupported, [], `${def.name}: every block held`);
  }
  assert.match(lib.describe(), /^hut: 5 east by 5 south, 4 high, 74 blocks; a cobblestone hut/m);
});

test("a schematic in the directory is a structure of its name; a broken one is said", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "structures-"));
  const wall = structureFromLayers(BUILTIN.find((d) => d.name === "wall")!, data.dataVersion);
  fs.writeFileSync(path.join(dir, "Gate.schem"), writeSchematic(wall));
  fs.writeFileSync(path.join(dir, "broken.schem"), Buffer.from("not a schematic"));
  const lib = StructureLibrary.standard(data, dir);
  assert.deepEqual(lib.get("gate")!.structure.size, wall.size);
  assert.match(lib.get("broken")!.description, /^unreadable/);
  assert.equal(lib.get("castle"), null);
});
