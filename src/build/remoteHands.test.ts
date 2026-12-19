// Placing from afar (the owner, 2026-11-19): the setting and what a dig gives.
import assert from "node:assert/strict";
import { test } from "node:test";
import { blockDataFor } from "./blockData";
import { DEFAULT_PLACE_RADIUS, bodyInCell, droppedBy, placeSetting } from "./remoteHands";

test("BUILD_PLACE and BUILD_PLACE_RADIUS: vanilla by default, remote within 8 to 64", () => {
  assert.deepEqual(placeSetting({}), { mode: "vanilla", radius: DEFAULT_PLACE_RADIUS });
  assert.deepEqual(placeSetting({ BUILD_PLACE: "remote", BUILD_PLACE_RADIUS: "30" }), { mode: "remote", radius: 30 });
  assert.throws(() => placeSetting({ BUILD_PLACE: "creative" }), /vanilla or remote/);
  assert.throws(() => placeSetting({ BUILD_PLACE: "remote", BUILD_PLACE_RADIUS: "100" }), /8 to 64/);
  assert.throws(() => placeSetting({ BUILD_PLACE_RADIUS: "12.5" }), /whole number/);
});

test("a dig from afar gives what a player's dig with the kit gives", () => {
  const data = blockDataFor();
  assert.equal(droppedBy("stone", data), "cobblestone");
  assert.equal(droppedBy("grass_block", data), "dirt");
  assert.equal(droppedBy("oak_planks", data), "oak_planks");
  assert.equal(droppedBy("glass", data), null);
  assert.equal(droppedBy("short_grass", data), null);
  assert.equal(droppedBy("iron_ore", data), null, "no ore for nothing");
  assert.equal(droppedBy("oak_leaves", data), null);
});

test("w6: BUILD_SUPPLY is chests (the default) or given", async () => {
  const { supplySetting } = await import("./supply");
  assert.equal(supplySetting({}), "chests");
  assert.equal(supplySetting({ BUILD_SUPPLY: "Given" }), "given");
  assert.throws(() => supplySetting({ BUILD_SUPPLY: "creative" }), /chests or given/);
});

// ct15 (the owner, 2026-12-01: "e.g. they don't get connected when they stand next to each other"): a pane, bars,
// a fence and a wall named bare in the structure are the game's to join; set strict they stood as lone posts.
test("ct15: a pane or bars named bare is handed to the game without its sides; one whose sides the structure wrote is not", async () => {
  const { joinedByTheGame, parseBlockState } = await import("./blockState");
  const { setblockCommand } = await import("./stateSetter");
  const lone = parseBlockState("iron_bars[east=false,north=false,south=false,waterlogged=false,west=false]");
  // The modern town's window: `iron_bars` and `glass_pane`, no property written.
  const loose = joinedByTheGame(parseBlockState("iron_bars"), lone);
  assert.deepEqual(loose, { name: "iron_bars", properties: { waterlogged: "false" } });
  // Not strict: the game works the sides out and tells the neighbours.
  assert.equal(setblockCommand({ x: 1, y: 70, z: 2 }, loose!, "overworld", false), "execute in minecraft:overworld run setblock 1 70 2 minecraft:iron_bars[waterlogged=false] replace");
  assert.deepEqual(joinedByTheGame(parseBlockState("glass_pane"), parseBlockState("glass_pane[east=true,north=false,south=false,waterlogged=false,west=true]")), { name: "glass_pane", properties: { waterlogged: "false" } });
  assert.deepEqual(joinedByTheGame(parseBlockState("oak_fence"), parseBlockState("oak_fence[east=false,north=false,south=false,waterlogged=false,west=false]"))?.properties, { waterlogged: "false" });
  // A wall's post (up) is the game's as its sides are.
  assert.deepEqual(joinedByTheGame(parseBlockState("cobblestone_wall"), parseBlockState("cobblestone_wall[east=none,north=none,south=none,up=true,waterlogged=false,west=none]"))?.properties, { waterlogged: "false" });
  // The structure wrote the sides: they are the structure's (w2b), the exact pass sets them.
  assert.equal(joinedByTheGame(parseBlockState("glass_pane[east=true,west=true]"), lone), null);
  // No block that joins, and another block in the cell.
  assert.equal(joinedByTheGame(parseBlockState("oak_stairs"), parseBlockState("oak_stairs[facing=north,half=bottom,shape=straight,waterlogged=false]")), null);
  assert.equal(joinedByTheGame(parseBlockState("glass"), parseBlockState("glass")), null);
  assert.equal(joinedByTheGame(parseBlockState("iron_bars"), parseBlockState("glass_pane[east=false,north=false,south=false,waterlogged=false,west=false]")), null);
});

test("ct41: a block placed from afar never goes where a body stands (Anna, castle town of 2026-12-02)", () => {
  // Anna stood in the street smithy's wall at (383, 67, -1077) when its oak log was set there.
  const anna = { x: 383.5, y: 67, z: -1076.5 };
  assert.equal(bodyInCell(anna, { x: 383, y: 67, z: -1077 }), true, "the feet's cell");
  assert.equal(bodyInCell(anna, { x: 383, y: 68, z: -1077 }), true, "the head's cell");
  assert.equal(bodyInCell(anna, { x: 383, y: 66, z: -1077 }), false, "the floor under the feet");
  assert.equal(bodyInCell(anna, { x: 383, y: 69, z: -1077 }), false, "over the head");
  assert.equal(bodyInCell(anna, { x: 384, y: 67, z: -1077 }), false, "the next cell");
  // Standing on a cell's edge, the body is in both cells it straddles.
  const edge = { x: 384.1, y: 67, z: -1076.5 };
  assert.equal(bodyInCell(edge, { x: 383, y: 67, z: -1077 }), true);
  assert.equal(bodyInCell(edge, { x: 384, y: 67, z: -1077 }), true);
});
