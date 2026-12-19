// Round w1: NBT, block states and Sponge schematics, read from what the build pipeline writes.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { test } from "node:test";
import { UNSEEN, blockState, compareForBuild, formatBlockState, parseBlockState, placedProperties } from "./blockState";
import { NbtError, decodeNbt, encodeNbt, readGzipNbt, tag } from "./nbt";
import { SchematicError, eachCell, readSchematic, stateAt, structureFrom, writeSchematic } from "./schematic";

const fixture = (name: string): Buffer => fs.readFileSync(path.join(__dirname, "fixtures", name));
const LIMITS = { maxCompressedBytes: 1 << 20, maxUncompressedBytes: 1 << 22 };

test("NBT goes out and comes back tag for tag", () => {
  const value = {
    b: tag.byte(-3),
    s: tag.short(-2),
    i: tag.int(70000),
    l: tag.long(-(2n ** 40n)),
    str: tag.string("minecraft:oak_stairs[facing=east]"),
    ba: tag.byteArray(Uint8Array.from([0, 127, 128, 255])),
    ia: tag.intArray([1, -1, 2 ** 31 - 1]),
    list: tag.list("int", [tag.int(1), tag.int(2)]),
    empty: tag.list("end"),
    nested: tag.compound({ deeper: tag.compound({ x: tag.int(5) }) })
  };
  const back = decodeNbt(encodeNbt("Root", value));
  assert.equal(back.name, "Root");
  assert.deepEqual(back.value, value);
});

test("NBT that claims more than it holds is refused before anything is allocated", () => {
  const bytes = encodeNbt("", { a: tag.byteArray(Uint8Array.from([1, 2, 3])) });
  // The length of the byte array, after the root (1 + 2), the tag (1), its name (2 + 1): claim 2^30 bytes.
  bytes.writeInt32BE(2 ** 30, 7);
  assert.throws(() => decodeNbt(bytes), (e: unknown) => e instanceof NbtError && /needs 1073741824 bytes/.test(e.message));
  assert.throws(() => decodeNbt(bytes.subarray(0, 5)), NbtError);
});

test("a gzip that unpacks beyond the limit is refused while it unpacks", () => {
  const huge = zlib.gzipSync(Buffer.alloc(1 << 23));
  assert.ok(huge.length < LIMITS.maxCompressedBytes, "small as a file");
  assert.throws(() => readGzipNbt(huge, LIMITS), (e: unknown) => e instanceof NbtError && /unpacks to more than/.test(e.message));
  assert.throws(() => readGzipNbt(Buffer.from("not gzip"), LIMITS), (e: unknown) => e instanceof NbtError && /not gzip/.test(e.message));
});

test("block states parse and print as the game writes them, namespace off the name", () => {
  const stairs = parseBlockState("minecraft:dark_oak_stairs[half=bottom,facing=north,waterlogged=false,shape=straight]");
  assert.deepEqual(stairs, { name: "dark_oak_stairs", properties: { half: "bottom", facing: "north", waterlogged: "false", shape: "straight" } });
  assert.equal(formatBlockState(stairs), "minecraft:dark_oak_stairs[facing=north,half=bottom,shape=straight,waterlogged=false]");
  assert.equal(formatBlockState(stairs, { namespaced: false }), "dark_oak_stairs[facing=north,half=bottom,shape=straight,waterlogged=false]");
  assert.deepEqual(parseBlockState("oak_log"), { name: "oak_log", properties: {} });
  assert.deepEqual(parseBlockState("mcagent:unseen"), UNSEEN);
  assert.equal(formatBlockState(UNSEEN), "mcagent:unseen");
  for (const bad of ["", "Oak_Log", "oak_log[facing]", "oak_log[a=b,a=c]", "a:b:c", "oak_log[facing=North]"]) assert.throws(() => parseBlockState(bad), bad);
});

test("a build compares what placing decides, not what the game derives", () => {
  const fence = (north: string) => blockState("birch_fence", { east: "false", north, south: "false", west: "false", waterlogged: "false" });
  assert.equal(compareForBuild(fence("false"), fence("true")), "same", "a fence connects by itself");
  const stairs = (facing: string, shape: string) => blockState("oak_stairs", { facing, half: "bottom", shape, waterlogged: "false" });
  assert.equal(compareForBuild(stairs("east", "straight"), stairs("east", "outer_left")), "same", "a stair's shape follows its neighbours");
  assert.equal(compareForBuild(stairs("east", "straight"), stairs("west", "straight")), "different", "facing is the player's");
  const door = (open: string) => blockState("oak_door", { facing: "north", half: "lower", hinge: "left", open, powered: "false" });
  assert.equal(compareForBuild(door("true"), door("false")), "soft", "a door to open is not a door to dig");
  assert.equal(compareForBuild(parseBlockState("grass_block[snowy=false]"), blockState("dirt")), "same", "grass dies to dirt under a block, and spreads back");
  assert.equal(compareForBuild(blockState("dirt"), parseBlockState("mycelium[snowy=false]")), "same");
  assert.equal(compareForBuild(parseBlockState("grass_block[snowy=false]"), parseBlockState("mycelium[snowy=false]")), "different", "one does not turn into the other");
  assert.equal(compareForBuild(blockState("dirt"), blockState("coarse_dirt")), "different");
  assert.equal(compareForBuild(blockState("oak_leaves", { persistent: "false", distance: "7" }), blockState("oak_leaves", { persistent: "true", distance: "1" })), "same");
  assert.equal(compareForBuild(blockState("air"), blockState("cave_air")), "same");
  assert.equal(compareForBuild(blockState("water", { level: "0" }), blockState("water", { level: "3" })), "different", "a source is not flowing water");
  assert.equal(compareForBuild(blockState("candle", { candles: "1", lit: "true" }), blockState("candle", { candles: "1", lit: "false" })), "different", "a candle is lit by hand");
  assert.deepEqual(placedProperties(blockState("furnace", { facing: "east", lit: "true" })), { facing: "east" });
  assert.equal(compareForBuild(blockState("oak_log"), blockState("oak_log", { axis: "x" })), "same", "a property one side leaves out is not a difference");
});

test("the pipeline's drafts and results read: sizes, palettes, cells", () => {
  const house = readSchematic(fixture("house-draft.schem"));
  assert.deepEqual(house.size, { x: 32, y: 32, z: 32 });
  assert.equal(house.dataVersion, 3465);
  assert.deepEqual(house.palette.map((p) => p.name), ["air", "dirt", "grass_block", "cobblestone", "white_terracotta", "glass_pane", "spruce_stairs", "dark_oak_log"]);
  const counts = new Map<string, number>();
  for (const c of eachCell(house)) counts.set(c.state.name, (counts.get(c.state.name) ?? 0) + 1);
  assert.equal([...counts.values()].reduce((a, b) => a + b, 0), 32 * 32 * 32);
  assert.ok((counts.get("cobblestone") ?? 0) > 50, "a house of cobblestone");

  const result = readSchematic(fixture("composed-result.schem"));
  assert.deepEqual(result.size, { x: 18, y: 15, z: 24 });
  assert.equal(result.palette.length, 36);
  assert.ok(result.palette.some((p) => p.name === "quartz_slab" && p.properties.type === "double"));
  // The capture of the same box, written by the Fabric mod: no root name, another field order.
  const snapshot = readSchematic(fixture("world-snapshot.schem"));
  assert.deepEqual(snapshot.size, result.size);
  assert.ok(snapshot.palette.some((p) => p.name === "grass_block" && p.properties.snowy === "false"));
});

test("a schematic written here reads back cell for cell, and the same state twice is one palette entry", () => {
  const original = readSchematic(fixture("composed-result.schem"));
  const back = readSchematic(writeSchematic(original));
  assert.deepEqual(back.size, original.size);
  assert.equal(back.dataVersion, original.dataVersion);
  for (const c of eachCell(original)) assert.equal(formatBlockState(stateAt(back, c.x, c.y, c.z)), formatBlockState(c.state));

  const two = structureFrom({ x: 2, y: 1, z: 1 }, 4671, (x) => (x === 0 ? parseBlockState("oak_stairs[facing=east,half=top]") : parseBlockState("oak_stairs[half=top,facing=east]")));
  assert.equal(two.palette.length, 1);
  const raw = { ...two, palette: [two.palette[0], { ...two.palette[0] }], cells: Uint32Array.from([0, 1]) };
  assert.equal(readSchematic(writeSchematic(raw)).palette.length, 1, "merged when written");
});

test("a palette above 127 entries round-trips through two-byte varints", () => {
  const colours = ["white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray", "light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black"];
  const kinds = ["wool", "carpet", "concrete", "concrete_powder", "terracotta", "stained_glass", "stained_glass_pane", "glazed_terracotta", "candle", "banner"];
  const names = colours.flatMap((c) => kinds.map((k) => `${c}_${k}`));
  assert.ok(names.length > 128);
  const s = structureFrom({ x: names.length, y: 1, z: 1 }, 4671, (x) => blockState(names[x]));
  const back = readSchematic(writeSchematic(s));
  assert.deepEqual(back.palette.map((p) => p.name), names);
  assert.equal(stateAt(back, names.length - 1, 0, 0).name, names.at(-1));
});

test("a broken or oversized schematic is refused with the reason", () => {
  const good = writeSchematic(structureFrom({ x: 2, y: 2, z: 2 }, 4671, () => blockState("stone")));
  assert.throws(() => readSchematic(good, { maxCompressedBytes: 1 << 20, maxUncompressedBytes: 1 << 20, maxVolume: 7 }), (e: unknown) => e instanceof SchematicError && /8 cells, more than the 7/.test(e.message));
  const root = (fields: Record<string, ReturnType<typeof tag.int>>) => zlib.gzipSync(encodeNbt("Schematic", fields));
  assert.throws(() => readSchematic(root({ Version: tag.int(1) })), /version 1 is not supported/);
  const shortData = zlib.gzipSync(
    encodeNbt("Schematic", { Version: tag.int(2), Width: tag.short(2), Height: tag.short(1), Length: tag.short(1), Palette: tag.compound({ "minecraft:stone": tag.int(0) }), BlockData: tag.byteArray(Uint8Array.from([0])) })
  );
  assert.throws(() => readSchematic(shortData), /holds 1 cells, expected 2/);
  const outside = zlib.gzipSync(
    encodeNbt("Schematic", { Version: tag.int(2), Width: tag.short(1), Height: tag.short(1), Length: tag.short(1), Palette: tag.compound({ "minecraft:stone": tag.int(0) }), BlockData: tag.byteArray(Uint8Array.from([3])) })
  );
  assert.throws(() => readSchematic(outside), /index 3 is outside the palette/);
  assert.throws(() => readSchematic(Buffer.from("plain text")), (e: unknown) => e instanceof SchematicError && /not gzip/.test(e.message));
});

test("a Sponge v3 schematic (WorldEdit 7.3) reads as well", () => {
  const v3 = zlib.gzipSync(
    encodeNbt("", {
      Schematic: tag.compound({
        Version: tag.int(3),
        DataVersion: tag.int(4671),
        Width: tag.short(2),
        Height: tag.short(1),
        Length: tag.short(1),
        Offset: tag.intArray([-1, 0, 0]),
        Blocks: tag.compound({ Palette: tag.compound({ "minecraft:stone": tag.int(0), "minecraft:oak_log[axis=x]": tag.int(1) }), Data: tag.byteArray(Uint8Array.from([1, 0])), BlockEntities: tag.list("end") })
      })
    })
  );
  const s = readSchematic(v3);
  assert.equal(s.dataVersion, 4671);
  assert.deepEqual(s.offset, { x: -1, y: 0, z: 0 });
  assert.deepEqual(stateAt(s, 0, 0, 0), { name: "oak_log", properties: { axis: "x" } });
  assert.equal(stateAt(s, 1, 0, 0).name, "stone");
});
