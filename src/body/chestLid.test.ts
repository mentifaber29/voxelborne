// store1 (docs/phases/store1.md): a chest with a full block over it does not open (storage.ts chestKeptShut). The beach
// village of 2026-12-08: a buried treasure under four blocks of sand was "a chest near" to three builders.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { chestKeptShut, type LidBlock } from "./storage";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("prismarine-registry")("1.21.11");
const Block = require("prismarine-block")(registry);
/* eslint-enable @typescript-eslint/no-require-imports */

/** A world of named blocks, as the bot's library makes them (shapes, properties); `name[key=value,...]` for a state. */
function world(cells: Record<string, string>): (p: Vec3) => LidBlock | null {
  return (p) => {
    const spec = cells[`${p.x},${p.y},${p.z}`];
    if (!spec) return Block.fromStateId(registry.blocksByName.air.defaultState, 0) as LidBlock;
    const [name, rest] = spec.split("[");
    if (!rest) return Block.fromStateId(registry.blocksByName[name].defaultState, 0) as LidBlock;
    const props = Object.fromEntries(rest.replace("]", "").split(",").map((kv) => kv.split("=")));
    return Block.fromProperties(name, { waterlogged: false, ...props }, 0) as LidBlock;
  };
}

const AT = new Vec3(153, 59, 41);
const over = (name: string): ReturnType<typeof chestKeptShut> => chestKeptShut(world({ "153,59,41": "chest", "153,60,41": name }), AT);

test("store1 the beach village's buried treasure: sand over the chest keeps it shut", () => {
  const shut = chestKeptShut(world({ "153,59,41": "chest", "153,60,41": "sand", "153,61,41": "sand", "153,62,41": "sand", "153,63,41": "sand" }), AT);
  assert.deepEqual(shut && { name: shut.name, at: [shut.position.x, shut.position.y, shut.position.z] }, { name: "sand", at: [153, 60, 41] });
});

test("store1 what shuts a chest: a full solid cube; what does not: air, glass, leaves, a slab, a stair, a chest, a path, water", () => {
  for (const name of ["sand", "gravel", "dirt", "stone", "sandstone", "oak_planks", "barrel"]) assert.equal(over(name)?.name, name, name);
  for (const name of ["air", "glass", "oak_leaves", "oak_slab", "oak_stairs", "chest", "dirt_path", "water", "glowstone", "ice", "hopper", "torch", "oak_trapdoor"]) assert.equal(over(name), null, name);
  assert.equal(over("oak_slab[type=double]")?.name, "oak_slab", "a double slab is a full block");
});

test("store1 a barrel opens under anything, a trapped chest is a chest, and no chest there is none shut", () => {
  assert.equal(chestKeptShut(world({ "153,59,41": "barrel", "153,60,41": "sand" }), AT), null);
  assert.equal(chestKeptShut(world({ "153,59,41": "trapped_chest", "153,60,41": "sand" }), AT)?.name, "sand");
  assert.equal(chestKeptShut(world({ "153,60,41": "sand" }), AT), null);
  assert.equal(chestKeptShut(() => null, AT), null, "a cell the client does not have");
});

test("store1 a double chest: a block over its other half keeps both shut, a block beside it does not", () => {
  // Facing north, the left half's other half is east of it (the game's clockwise of the facing), the right half's west.
  const double = { "153,59,41": "chest[type=left,facing=north]", "154,59,41": "chest[type=right,facing=north]" };
  assert.equal(chestKeptShut(world({ ...double, "154,60,41": "sand" }), AT)?.position.x, 154, "over the other half");
  assert.equal(chestKeptShut(world({ ...double, "154,60,41": "sand" }), new Vec3(154, 59, 41))?.position.x, 154);
  assert.equal(chestKeptShut(world({ ...double, "152,60,41": "sand" }), AT), null, "west of the left half: not its other half");
  assert.equal(chestKeptShut(world({ ...double, "155,60,41": "sand" }), new Vec3(154, 59, 41)), null);
  // Facing east: the left half's other half is south of it.
  const east = { "153,59,41": "chest[type=left,facing=east]", "153,59,42": "chest[type=right,facing=east]" };
  assert.equal(chestKeptShut(world({ ...east, "153,60,42": "stone" }), AT)?.position.z, 42);
  assert.equal(chestKeptShut(world({ ...east, "153,60,40": "stone" }), AT), null);
  // Two single chests side by side are two chests.
  assert.equal(chestKeptShut(world({ "153,59,41": "chest", "154,59,41": "chest", "154,60,41": "sand" }), AT), null);
});
