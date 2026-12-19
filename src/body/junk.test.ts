import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { junkKeepKnobs, junkSurplus, KEEP_BLOCKS, throwYaw } from "./junk";
import { isWoodItem } from "./woodReserve";

// room1b (junk.ts junkKeepKnobs): this file pins the junk reflex's 128 outside the End's gate, so room1b's 192 is at its line here;
// room1.test.ts measures it.
junkKeepKnobs.room1b = false;

test("junkSurplus (5s): 128 plain blocks kept, cobblestone first; the spoil kinds out, the least wanted first", () => {
  // 5m's review r1 R060 at 2,760 s, with no free slot.
  const counts = { cobbled_deepslate: 576, cobblestone: 158, tuff: 121, gravel: 27, dripstone_block: 20, andesite: 3, pointed_dripstone: 5, obsidian: 8, arrow: 64, cooked_beef: 32, oak_planks: 29 };
  const out = junkSurplus(counts);
  const by = Object.fromEntries(out.map((s) => [s.name, s.count]));
  assert.equal(by.cobblestone, 158 - KEEP_BLOCKS);
  assert.equal(by.cobbled_deepslate, 576);
  assert.equal(by.tuff, 121);
  assert.equal(by.andesite, 3);
  assert.equal(by.dripstone_block, 20);
  assert.equal(by.gravel, 27 - 16);
  assert.equal(by.pointed_dripstone, 5);
  assert.equal(by.obsidian, undefined);
  assert.equal(by.oak_planks, undefined);
  assert.equal(by.arrow, undefined);
  // The spoil kinds first, cobblestone last.
  assert.ok(["pointed_dripstone", "gravel"].includes(out[0].name), out.map((s) => s.name).join(", "));
  assert.equal(out[out.length - 1].name, "cobblestone");
});

test("junkSurplus (5s): fewer than 128 plain blocks in all keeps them all; the goal's own kind is never thrown out", () => {
  assert.deepEqual(junkSurplus({ cobblestone: 60, cobbled_deepslate: 60 }), []);
  // The goal wants cobblestone: all 300 stay, and the 200 netherrack count alone against the 128.
  assert.deepEqual(junkSurplus({ cobblestone: 300, netherrack: 200 }, (name) => name === "cobblestone"), [{ name: "netherrack", count: 200 - KEEP_BLOCKS }]);
});

test("throwYaw (5s): no direction in a 1-wide tunnel 2 long each way; along it when 3 or more are open; any in the open", () => {
  // Stone everywhere but the cells given (the bot's feet at (0.5, 0, 0.5), its eyes at 1.62).
  const world = (open: (x: number, z: number) => boolean) => ({
    entity: { position: new Vec3(0.5, 0, 0.5) },
    blockAt: (p: Vec3) => ({ boundingBox: (p.y === 0 || p.y === 1) && open(p.x, p.z) ? "empty" : "block" })
  }) as never;
  assert.equal(throwYaw(world((x, z) => z === 0 && Math.abs(x) <= 2)), null, "a tunnel along x, 2 each way");
  const along = throwYaw(world((x, z) => z === 0 && x >= -1 && x <= 5));
  assert.ok(along !== null, "a tunnel 5 long to the east");
  // East is +x: the yaw facing it is -pi/2 (here 6 pi/4).
  assert.ok(Math.abs(-Math.sin(along!) - 1) < 1e-9 && Math.abs(Math.cos(along!)) < 1e-9, `yaw ${along}`);
  assert.ok(throwYaw(world(() => true)) !== null, "in the open");
});

test("junkSurplus (6c): wood is never spoil, the reserve for emergency crafts", () => {
  // A full inventory deep down: the spoil goes, every log, plank, stem and stick stays.
  const counts = { cobblestone: 300, gravel: 40, oak_log: 8, birch_log: 3, oak_planks: 20, crimson_stem: 6, stripped_spruce_log: 2, stick: 12, bamboo_block: 2 };
  const out = junkSurplus(counts);
  const names = out.map((s) => s.name);
  assert.deepEqual(names.sort(), ["cobblestone", "gravel"]);
  for (const wood of ["oak_log", "birch_log", "oak_planks", "crimson_stem", "stripped_spruce_log", "stick", "bamboo_block"]) assert.ok(!names.includes(wood), wood);
  assert.ok(isWoodItem("oak_planks") && isWoodItem("warped_hyphae") && isWoodItem("stick") && !isWoodItem("mushroom_stem") && !isWoodItem("cobblestone"));
});
