// Round w1: what placing a block takes in survival, and the bill of materials of a build.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { blockDataFor } from "./blockData";
import { parseBlockState } from "./blockState";
import { describeBill, materialBill, placementOf } from "./materials";
import { eachCell, readSchematic } from "./schematic";

const data = blockDataFor();
const place = (text: string) => placementOf(parseBlockState(text), data);
const cellsOf = (file: string) => [...eachCell(readSchematic(fs.readFileSync(path.join(__dirname, "fixtures", file))))].map((c) => c.state);

test("the agent's version comes from minecraft-data: 1.21.11, data version 4671", () => {
  assert.equal(data.version, "1.21.11");
  assert.equal(data.dataVersion, 4671);
  assert.equal(data.isSolid("stone"), true);
  assert.equal(data.isSolid("torch"), false);
  assert.equal(data.isSolid("water"), false);
});

test("most blocks are placed from their own item, one each", () => {
  assert.deepEqual(place("minecraft:cobblestone").items, { cobblestone: 1 });
  assert.deepEqual(place("minecraft:spruce_stairs[facing=east,half=bottom]").items, { spruce_stairs: 1 });
  assert.equal(place("minecraft:cobblestone").obtain, "normal");
});

test("a wall-mounted block is its standing item; wheat is its seeds; a wire is redstone", () => {
  assert.deepEqual(place("minecraft:wall_torch[facing=north]").items, { torch: 1 });
  assert.deepEqual(place("minecraft:soul_wall_torch[facing=east]").items, { soul_torch: 1 });
  assert.deepEqual(place("minecraft:oak_wall_sign[facing=south]").items, { oak_sign: 1 });
  assert.deepEqual(place("minecraft:oak_wall_hanging_sign[facing=south]").items, { oak_hanging_sign: 1 });
  assert.deepEqual(place("minecraft:skeleton_wall_skull[facing=west]").items, { skeleton_skull: 1 });
  assert.deepEqual(place("minecraft:white_wall_banner[facing=west]").items, { white_banner: 1 });
  assert.deepEqual(place("minecraft:wheat[age=7]").items, { wheat_seeds: 1 });
  assert.deepEqual(place("minecraft:redstone_wire[east=side,north=none,power=0,south=none,west=side]").items, { redstone: 1 });
  assert.deepEqual(place("minecraft:potted_cactus").items, { flower_pot: 1, cactus: 1 });
  assert.deepEqual(place("minecraft:white_candle_cake[lit=false]").items, { cake: 1, white_candle: 1 });
  assert.deepEqual(place("minecraft:farmland[moisture=7]"), { items: { dirt: 1 }, tools: ["hoe"], liquid: null, secondary: false, obtain: "normal", unknown: false });
});

test("counts in one cell: a double slab is two, three candles three, four layers of snow four, a lichen on two faces two", () => {
  assert.deepEqual(place("minecraft:quartz_slab[type=double,waterlogged=false]").items, { quartz_slab: 2 });
  assert.deepEqual(place("minecraft:quartz_slab[type=top,waterlogged=false]").items, { quartz_slab: 1 });
  assert.deepEqual(place("minecraft:candle[candles=3,lit=false,waterlogged=false]").items, { candle: 3 });
  assert.deepEqual(place("minecraft:snow[layers=4]").items, { snow: 4 });
  assert.deepEqual(place("minecraft:glow_lichen[down=false,east=true,north=true,south=false,up=false,waterlogged=false,west=false]").items, { glow_lichen: 2 });
});

test("the second half of a door, a bed or a tall flower takes nothing: it comes with the first", () => {
  assert.equal(place("minecraft:oak_door[facing=north,half=upper,hinge=left,open=false,powered=false]").secondary, true);
  assert.deepEqual(place("minecraft:oak_door[facing=north,half=lower,hinge=left,open=false,powered=false]").items, { oak_door: 1 });
  assert.equal(place("minecraft:red_bed[facing=east,occupied=false,part=head]").secondary, true);
  assert.deepEqual(place("minecraft:red_bed[facing=east,occupied=false,part=foot]").items, { red_bed: 1 });
  assert.equal(place("minecraft:sunflower[half=upper]").secondary, true);
  assert.equal(place("minecraft:oak_stairs[facing=east,half=top]").secondary, false, "a stair's top half is a stair");
});

test("liquids are poured, a waterlogged block is its item and water", () => {
  assert.deepEqual(place("minecraft:water[level=0]"), { items: {}, tools: [], liquid: "water", secondary: false, obtain: "normal", unknown: false });
  assert.deepEqual(place("minecraft:water[level=3]").items, {}, "flowing water comes by itself");
  assert.equal(place("minecraft:water[level=3]").liquid, null);
  const slab = place("minecraft:oak_slab[type=bottom,waterlogged=true]");
  assert.deepEqual([slab.items, slab.liquid], [{ oak_slab: 1 }, "water"]);
  assert.deepEqual(place("minecraft:water_cauldron[level=3]").items, { cauldron: 1 });
});

test("how an item is come by: silk touch, shears, not at all; unseen and unknown cells take nothing", () => {
  // Grass and mycelium are placed as dirt and grow on it by themselves; podzol takes silk touch.
  assert.deepEqual([place("minecraft:grass_block[snowy=false]").items, place("minecraft:grass_block[snowy=false]").obtain], [{ dirt: 1 }, "normal"]);
  assert.equal(place("minecraft:podzol[snowy=false]").obtain, "silk_touch");
  assert.equal(place("minecraft:oak_leaves[distance=7,persistent=false,waterlogged=false]").obtain, "shears");
  assert.equal(place("minecraft:tube_coral_wall_fan[facing=north,waterlogged=true]").obtain, "silk_touch");
  assert.equal(place("minecraft:dead_tube_coral_block").obtain, "normal");
  assert.equal(place("minecraft:bedrock").obtain, "unobtainable");
  assert.equal(place("minecraft:infested_stone").obtain, "unobtainable");
  assert.deepEqual(place("mcagent:unseen").items, {});
  assert.equal(place("mcagent:unseen").unknown, false);
  assert.equal(place("minecraft:no_such_block").unknown, true);
  assert.equal(place("othermod:pipe").unknown, true);
});

test("an old name is read as the block's current one and said so, never replaced by a look-alike", () => {
  const grass = place("minecraft:grass");
  assert.deepEqual([grass.items, grass.renamedFrom, grass.obtain], [{ short_grass: 1 }, "grass", "shears"]);
  assert.deepEqual(place("minecraft:chain[axis=y,waterlogged=false]").items, { iron_chain: 1 });
  assert.deepEqual(place("minecraft:grass_path").items, { dirt: 1 });
});

test("the bill of the pipeline's small house: its blocks, the grass as dirt", () => {
  const bill = materialBill(cellsOf("house-draft.schem"), data);
  assert.deepEqual(Object.keys(bill.items).sort(), ["cobblestone", "dark_oak_log", "dirt", "glass_pane", "spruce_stairs", "white_terracotta"]);
  assert.equal(bill.cells, Object.values(bill.items).reduce((a, b) => a + b, 0));
  assert.deepEqual(bill.special, []);
  assert.deepEqual(bill.unknown, {});
  assert.deepEqual(bill.tools, []);
});

test("the castle's moat is poured: water cells and a bucket", () => {
  const bill = materialBill(cellsOf("castle-draft.schem"), data);
  assert.ok((bill.liquids.water ?? 0) > 0);
  assert.ok(bill.tools.includes("bucket"));
  assert.equal(bill.items.water, undefined, "water is no item");
});

test("a composed result: 1.20.1's grass read as short_grass, the double slab counted twice, cobweb for shears", () => {
  const states = cellsOf("composed-result.schem");
  const bill = materialBill(states, data);
  assert.deepEqual(bill.renamed, { grass: "short_grass" });
  const doubles = states.filter((s) => s.name === "quartz_slab" && s.properties.type === "double").length;
  assert.equal(bill.items.quartz_slab, 2 * doubles);
  assert.ok(bill.special.some((s) => s.item === "cobweb" && s.obtain === "shears"));
  const text = describeBill(bill);
  assert.match(text, /^Materials for \d+ blocks: /);
  assert.match(text, /Read by their current names: grass as short_grass\./);
  assert.match(text, /Need silk touch or shears: .*cobweb \d+ \(shears\)/);
});
