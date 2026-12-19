import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { blockDataFor } from "./blockData";
import { parseBlockState } from "./blockState";
import { buildManifest } from "./inference";
import { requestGeometry } from "./geometry";
import { SURVIVAL_LISTS, materialsLevel, placementOf } from "./materials";

// The survival level of a design is decided twice: the drafter (Python, the pipeline's
// draft/block_policy.py) refuses a design that names such a block, and the builder (materials.ts)
// says what it cannot carry. Two lists in two languages drift; this test reads the drafter's and
// fails when they do. Change both files together.
const POLICY = path.resolve(__dirname, "..", "..", "pipeline", "src", "building_inference", "draft", "block_policy.py");

/** The string literals of one Python tuple `NAME = ( ... )` in the policy file. */
function pythonTuple(source: string, name: string): string[] {
  const match = new RegExp(`^${name} = \\(([^)]*)\\)`, "m").exec(source);
  assert.ok(match, `${name} is a tuple in ${POLICY}`);
  return [...match[1]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
}

test("the drafter's survival lists are the builder's", () => {
  const source = fs.readFileSync(POLICY, "utf8");
  assert.deepEqual(pythonTuple(source, "SURVIVAL_UNOBTAINABLE"), [...SURVIVAL_LISTS.unobtainable]);
  assert.deepEqual(pythonTuple(source, "SURVIVAL_SILK_TOUCH"), [...SURVIVAL_LISTS.silkTouch]);
  assert.deepEqual(pythonTuple(source, "SURVIVAL_PLACED_FROM_OTHER"), [...SURVIVAL_LISTS.placedFromOther]);
});

test("what the builder cannot come by is what the lists say: the cases of the settlement run of 2026-11-29", () => {
  const data = blockDataFor();
  const obtain = (block: string): string => placementOf(parseBlockState(block), data).obtain;
  // Coral and ice, in a fishing village: each drops as itself only to silk touch.
  assert.equal(obtain("minecraft:tube_coral_block"), "silk_touch");
  assert.equal(obtain("minecraft:ice"), "silk_touch");
  assert.equal(obtain("minecraft:packed_ice"), "silk_touch");
  // Grass is silk touch as an item and still fine in a design: it is placed as dirt.
  assert.equal(obtain("minecraft:grass_block"), "normal");
  assert.deepEqual([...SURVIVAL_LISTS.placedFromOther].sort(), ["grass_block", "mycelium"]);
  // What a player makes or shears stays in.
  assert.equal(obtain("minecraft:glass"), "normal");
  assert.equal(obtain("minecraft:oak_leaves"), "shears");
});

test("BUILD_MATERIALS: the agent's own designs are survival unless the switch says any", () => {
  assert.equal(materialsLevel({}), "survival");
  // Whatever else the build is given: the default does not move with another setting.
  assert.equal(materialsLevel({ BUILD_SUPPLY: "given", MC_VANILLA: "build-assist" }), "survival");
  assert.equal(materialsLevel({ BUILD_MATERIALS: " Survival " }), "survival");
  assert.equal(materialsLevel({ BUILD_MATERIALS: "any" }), "any");
  assert.throws(() => materialsLevel({ BUILD_MATERIALS: "rare" }), /any or survival/);
});

test("the manifest carries the level only when it restricts something", () => {
  const geometry = requestGeometry({ origin: { x: 0, y: 64, z: 0 }, size: { x: 6, y: 5, z: 6 } }, { blend: 1, halo: 2 });
  const base = { requestId: "00000000-0000-4000-8000-000000000000", prompt: "a hut", geometry, context: new Uint8Array([1]), paletteSpec: { id: "p", version: "1" }, minecraft: { version: "1.21.11", dataVersion: 1 } };
  const generation = (extra: object): Record<string, unknown> => buildManifest({ ...base, ...extra }).generation as Record<string, unknown>;
  assert.equal(generation({ materials: "survival" }).materials, "survival");
  // "any" is what a service does without the field, and an older one refuses a manifest that has it.
  assert.equal("materials" in generation({ materials: "any" }), false);
  assert.equal("materials" in generation({}), false);
});
