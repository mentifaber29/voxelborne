// ct9: the drafter's table of block states is the builder's block data. Two descriptions of one
// version drift; this test reads the checked-in Python module and fails when it is not what
// minecraft-data says. Regenerate with `npx tsx src/build/blockStatesExport.ts`.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { blockDataFor } from "./blockData";
import { TABLE_PATH, blockStateTableSource } from "./blockStatesExport";

test("the drafter's block state table is what minecraft-data says of the agent's version", () => {
  assert.equal(fs.readFileSync(TABLE_PATH, "utf8"), blockStateTableSource(), "run: npx tsx src/build/blockStatesExport.ts");
});

test("the table holds the run's cases: planks have no half, a stair's half is top or bottom", () => {
  const source = blockStateTableSource();
  const data = blockDataFor();
  assert.match(source, new RegExp(`DATA_VERSION = ${data.dataVersion}\\n`));
  const shapeOf = (name: string): string => {
    const at = Number(new RegExp(`^    "${name}": (\\d+),$`, "m").exec(source)![1]);
    return source.split("SHAPES")[1]!.split("\n")[1 + at]!.trim();
  };
  assert.equal(shapeOf("oak_planks"), "{},");
  assert.match(shapeOf("oak_stairs"), /"half": \("top", "bottom",\)/);
  assert.match(shapeOf("oak_door"), /"half": \("upper", "lower",\)/);
  assert.match(shapeOf("oak_slab"), /"type": \("top", "bottom", "double",\)/);
  assert.match(shapeOf("oak_leaves"), /"persistent": \("true", "false",\)/);
});

test("the table says what a player walks through: a torch and air, not a door or a plank (ct27)", () => {
  const source = blockStateTableSource();
  const through = source.split("NO_COLLISION")[1]!;
  for (const name of ["air", "torch", "wall_torch", "oak_sign", "poppy", "water"]) assert.match(through, new RegExp(`^    "${name}",$`, "m"), name);
  for (const name of ["oak_door", "oak_planks", "ladder", "white_carpet", "glass_pane"]) assert.doesNotMatch(through, new RegExp(`^    "${name}",$`, "m"), name);
});
