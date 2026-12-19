// Round w2: the game's side of a click as a model, and the clicks that give a wanted state.
import assert from "node:assert/strict";
import { test } from "node:test";
import { blockDataFor } from "./blockData";
import { parseBlockState } from "./blockState";
import { horizontalOf, nearestOf, rotationOf, yawOf } from "./faces";
import { moreClicks, placedBy, plainWays, setsByCommand, waysToPlace } from "./placing";

const data = blockDataFor();
const look = (horizontal: "north" | "south" | "east" | "west", extra: { nearest?: "up" | "down" | "north" | "south" | "east" | "west"; rotation?: number } = {}) => ({ horizontal, nearest: extra.nearest ?? horizontal, rotation: extra.rotation ?? 0 });
const ways = (text: string, item?: string) => waysToPlace(parseBlockState(text), item ?? parseBlockState(text).name, data);

test("a look's facing, nearest direction and a sign's rotation, as the game rounds them", () => {
  assert.equal(horizontalOf({ x: 3, y: -1, z: 0.5 }), "east");
  assert.equal(horizontalOf({ x: -0.2, y: 0, z: -2 }), "north");
  assert.equal(horizontalOf({ x: 1, y: 0, z: 1.05 }), null, "too near the diagonal to rely on");
  assert.equal(nearestOf({ x: 0.3, y: -2, z: 0.4 }), "down");
  assert.equal(yawOf({ x: 0, y: 0, z: 1 }), 0, "south");
  assert.equal(yawOf({ x: -1, y: 0, z: 0 }), 90, "west");
  assert.equal(yawOf({ x: 0, y: 0, z: -1 }), 180, "north");
  // A player looking south (yaw 0) sees a sign whose front faces north at it: rotation 8.
  assert.equal(rotationOf(0), 8);
  assert.equal(rotationOf(180), 0);
  assert.equal(rotationOf(11.25), null, "on the line between two");
});

test("a stair faces the way the player looks; its top half from the underside or the upper half of a side", () => {
  assert.deepEqual(placedBy("oak_stairs", { toward: "down", hitY: 0 }, look("east"), data)?.state.properties, { facing: "east", half: "bottom" });
  assert.deepEqual(placedBy("oak_stairs", { toward: "up", hitY: 1 }, look("west"), data)?.state.properties, { facing: "west", half: "top" });
  assert.deepEqual(placedBy("oak_stairs", { toward: "north", hitY: 0.75 }, look("south"), data)?.state.properties, { facing: "south", half: "top" });
  assert.deepEqual(placedBy("oak_stairs", { toward: "north", hitY: 0.25 }, look("south"), data)?.state.properties, { facing: "south", half: "bottom" });
  const top = ways("minecraft:spruce_stairs[facing=north,half=top,shape=straight,waterlogged=false]");
  assert.ok(top.length > 0 && top.every((w) => w.horizontal === "north"));
  assert.ok(top.every((w) => w.toward === "up" || w.hitY === 0.75), "never from the floor");
});

test("slabs by the half clicked; a double slab is a bottom one clicked again", () => {
  assert.equal(placedBy("oak_slab", { toward: "up", hitY: 1 }, look("north"), data)?.state.properties.type, "top");
  assert.equal(placedBy("oak_slab", { toward: "east", hitY: 0.25 }, look("north"), data)?.state.properties.type, "bottom");
  const double = ways("minecraft:quartz_slab[type=double,waterlogged=false]");
  assert.ok(double.length > 0 && double.every((w) => w.more === 1));
  assert.equal(moreClicks(parseBlockState("candle[candles=3]")), 2);
  assert.equal(moreClicks(parseBlockState("snow[layers=1]")), 0);
});

test("a log lies along the face clicked; a torch on a wall faces out of it; a lantern hangs from a ceiling it was placed against", () => {
  assert.deepEqual(ways("minecraft:oak_log[axis=x]").map((w) => [w.toward, w.hitY]), [["east", 0.5], ["west", 0.5]]);
  assert.deepEqual(ways("minecraft:oak_log[axis=y]").map((w) => w.toward), ["down", "up"]);
  assert.deepEqual(ways("minecraft:wall_torch[facing=south]", "torch").map((w) => w.toward), ["north"], "on the wall to its north");
  assert.deepEqual(ways("minecraft:torch", "torch").map((w) => w.toward), ["down"]);
  assert.deepEqual(ways("minecraft:lantern[hanging=true,waterlogged=false]").map((w) => w.toward), ["up"]);
  assert.deepEqual(ways("minecraft:lantern[hanging=false,waterlogged=false]").map((w) => w.toward), ["down"]);
  assert.deepEqual(ways("minecraft:ladder[facing=west,waterlogged=false]").map((w) => w.toward), ["east"]);
});

test("furnaces and chests face the player; doors, beds and gates the look; a sign's rotation follows the yaw", () => {
  assert.deepEqual(ways("minecraft:furnace[facing=east,lit=false]").map((w) => w.horizontal), Array(ways("minecraft:furnace[facing=east,lit=false]").length).fill("west"), "a player looking west sees its east front");
  assert.ok(ways("minecraft:oak_door[facing=south,half=lower,hinge=left,open=false,powered=false]").every((w) => w.horizontal === "south"));
  assert.ok(ways("minecraft:red_bed[facing=east,occupied=false,part=foot]").every((w) => w.horizontal === "east"));
  const sign = ways("minecraft:oak_sign[rotation=4,waterlogged=false]");
  assert.deepEqual([...new Set(sign.map((w) => w.toward))], ["down"]);
  assert.ok(sign.every((w) => w.rotation === 4));
  assert.deepEqual(ways("minecraft:oak_wall_sign[facing=north,waterlogged=false]", "oak_sign").map((w) => w.toward), ["south"]);
});

test("buttons and levers by the face; a piston points back at the player, a trapdoor by face or look", () => {
  assert.deepEqual(placedBy("stone_button", { toward: "west", hitY: 0.5 }, look("east"), data)?.state.properties, { face: "wall", facing: "east" });
  assert.deepEqual(placedBy("lever", { toward: "down", hitY: 0 }, look("north"), data)?.state.properties, { face: "floor", facing: "north" });
  assert.ok(ways("minecraft:piston[extended=false,facing=up]").every((w) => w.nearest === "down"), "placed looking down, it faces up");
  assert.deepEqual(placedBy("oak_trapdoor", { toward: "south", hitY: 0.75 }, look("east"), data)?.state.properties, { facing: "north", half: "top", open: "false" });
  assert.deepEqual(placedBy("oak_trapdoor", { toward: "down", hitY: 0 }, look("east"), data)?.state.properties, { facing: "west", half: "bottom", open: "false" });
});

test("a plain block can go any way; a block the model cannot place has no way", () => {
  assert.deepEqual(ways("minecraft:cobblestone").map((w) => [w.toward, w.hitY]), [["down", 0], ["north", 0.5], ["east", 0.5], ["south", 0.5], ["west", 0.5], ["up", 1]]);
  assert.equal(ways("minecraft:torch", "torch").some((w) => w.toward === "up"), false, "no torch on a ceiling");
  assert.deepEqual(ways("minecraft:vine[east=false,north=true,south=false,up=false,west=false]").map((w) => w.toward), ["north"]);
});

test("grass is placed as dirt: every way a dirt block goes, the grass is to come on it", () => {
  const grass = ways("grass_block[snowy=false]", "dirt");
  assert.equal(grass.length, ways("dirt").length);
  assert.ok(grass.some((w) => w.toward === "down"), "on the block under it");
  assert.equal(ways("podzol[snowy=false]", "dirt").length, 0, "podzol does not grow on dirt");
});

test("plain clicks: every face that places the item, no look needed; beds and per-face blocks not by command", () => {
  const plain = (text: string, item?: string) => plainWays(parseBlockState(text), item ?? parseBlockState(text).name, data);
  const stairs = plain("oak_stairs[facing=east,half=bottom,shape=straight]");
  assert.deepEqual(stairs.map((w) => `${w.toward}@${w.hitY}`), ["down@0", "north@0.25", "north@0.75", "east@0.25", "east@0.75", "south@0.25", "south@0.75", "west@0.25", "west@0.75", "up@1"]);
  assert.ok(stairs.every((w) => w.horizontal === undefined && w.nearest === undefined && w.rotation === undefined && w.more === 0), "no look");
  // A wall torch from a torch: on the floor or against a side, never under a ceiling.
  assert.deepEqual([...new Set(plain("wall_torch[facing=west]", "torch").map((w) => w.toward))], ["down", "north", "east", "south", "west"]);
  // A double slab: one click, then one more on the slab itself.
  assert.ok(plain("oak_slab[type=double,waterlogged=false]").every((w) => w.more === 1));
  assert.equal(setsByCommand(parseBlockState("oak_door[facing=south,half=lower,hinge=left,open=false,powered=false]")), true);
  assert.equal(setsByCommand(parseBlockState("red_bed[facing=north,part=foot,occupied=false]")), false, "the other half goes where the look points");
  assert.equal(setsByCommand(parseBlockState("vine[north=true,east=true]")), false, "an item per face");
});

test("w20: no way is a click with the back to it", () => {
  // The town hall's lectern: a stair upside down that faces north is set looking north, so against the block north
  // of it, beside it or over it; the block south of it is at the player's back.
  const lectern = ways("birch_stairs[facing=north,half=top,shape=straight,waterlogged=false]");
  assert.deepEqual(lectern.map((w) => `${w.toward}@${w.hitY}:${w.horizontal}`), ["north@0.75:north", "east@0.75:north", "west@0.75:north", "up@1:north"]);
  // The same the right way up: on the block under it too.
  assert.deepEqual(ways("birch_stairs[facing=east,half=bottom,shape=straight,waterlogged=false]").map((w) => w.toward), ["down", "north", "east", "south"]);
  // A furnace faces the player: its front to the north is set looking south, never against the block north of it.
  const furnace = ways("furnace[facing=north,lit=false]");
  assert.ok(furnace.length > 0 && furnace.every((w) => w.horizontal === "south" && w.toward !== "north"));
  // A block without a look keeps every side.
  assert.deepEqual(ways("cobblestone").map((w) => w.toward), ["down", "north", "east", "south", "west", "up"]);
});
