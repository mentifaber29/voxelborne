// 7u's hardenings of mc.castPortal from z1v-s5 (line d6432ed), the pure parts: the pathfinder's own dig
// rules in reachableOnFoot (183.8 and 136.8 min, "could not get at (1,0,4)"), the aim's line for a stand
// dug out at the back, the free slot made from the run's own inventories (132.7, 183.5, 226.2 min), the
// memory's next steps and the last resort's word.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { cellsOnLine, reachableOnFoot, rockToDig, type SiteBlock } from "./castSite";
import { castRoomPlan, CAST_KEEP_BLOCKS, type SlotItem } from "./castKit";
import { heardLeftAt, lastResortWord, LAST_RESORT_AFTER, nextAfterSearch, noteWalked, walkedAt, type CastMemory } from "./castMemory";

const block = (name: string, level?: number): SiteBlock => ({
  name,
  boundingBox: name === "air" || name === "lava" || name === "water" ? "empty" : "block",
  ...(level !== undefined ? { getProperties: () => ({ level }) } : {})
});

/** `floor` up to y 0, air over it; `extra` on top ("x,y,z" to a block name, or name:level). */
function world(extra: Record<string, string> = {}, floor = "stone") {
  return (p: Vec3): SiteBlock => {
    const k = `${p.x},${p.y},${p.z}`;
    if (extra[k]) {
      const [name, level] = extra[k].split(":");
      return block(name, level === undefined ? undefined : Number(level));
    }
    return block(p.y <= 0 ? floor : "air");
  };
}

/** A wall of stone across x = 3 (stone at y 1 to 3, z -16..16, past the search's span; the floor bedrock: no way under it) between the bot at x 0 and the goal at x 6. */
function wall(over: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {};
  for (let z = -16; z <= 16; z++) for (const y of [1, 2, 3]) out[`3,${y},${z}`] = "stone";
  return { ...out, ...over };
}

test("rockToDig: the pathfinder digs no rock with water or lava over or beside it, nor with sand or gravel over it, nor in a caller's no-dig rule (mineflayer-pathfinder's safeToBreak)", () => {
  const at = new Vec3(0, 1, 0);
  assert.equal(rockToDig(world({ "0,1,0": "stone" }), at), true, "plain rock");
  assert.equal(rockToDig(world({ "0,1,0": "stone", "0,2,0": "sand" }), at), false, "sand over it");
  assert.equal(rockToDig(world({ "0,1,0": "stone", "0,2,0": "gravel" }), at), false, "gravel over it");
  assert.equal(rockToDig(world({ "0,1,0": "stone", "1,1,0": "water:3" }), at), false, "running water beside it (dontCreateFlow)");
  assert.equal(rockToDig(world({ "0,1,0": "stone", "0,1,1": "water:0" }), at), false, "still water beside it");
  assert.equal(rockToDig(world({ "0,1,0": "stone", "0,2,0": "lava:0" }), at), false, "lava over it");
  assert.equal(rockToDig(world({ "0,1,0": "stone", "-1,1,0": "lava:0" }), at), false, "lava beside it");
  assert.equal(rockToDig(world({ "0,1,0": "stone", "0,0,0": "water:0" }), at), true, "water under it does not rise");
  assert.equal(rockToDig(world({ "0,1,0": "obsidian" }), at), false, "obsidian (no pickaxe of the cast's)");
  assert.equal(rockToDig(world({ "0,1,0": "stone" }), at, (c) => c.y === 1), false, "a caller's rule");
  assert.equal(rockToDig(world(), at), false, "air is no rock");
});

test("reachableOnFoot (183.8 min): a way through rock under sand, or beside water, is no way, as the pathfinder has it; through plain rock it is", () => {
  const from = new Vec3(0, 1, 0);
  const to = new Vec3(6, 1, 0);
  assert.equal(reachableOnFoot(world(wall(), "bedrock"), from, to), true, "through the wall of stone, dug");
  // The wall's top row of sand: its y 2 cells have sand over them, and the way is two high.
  const sanded = wall(Object.fromEntries(Array.from({ length: 33 }, (_, i) => [`3,3,${i - 16}`, "sand"])));
  assert.equal(reachableOnFoot(world(sanded, "bedrock"), from, to), false, "the line's version took this as a way (no path in the run)");
  // Running water down the wall's far side at the feet and the head: each cell of the way through it has
  // water beside it (over the wall's top row no way: a step up of two).
  const wet = wall(Object.fromEntries(Array.from({ length: 33 }, (_, i) => [[`4,1,${i - 16}`, "water:2"], [`4,2,${i - 16}`, "water:2"]]).flat() as Array<[string, string]>));
  assert.equal(reachableOnFoot(world(wet, "bedrock"), from, to), false, "beside running water (136.8 min: the lake flooded round the bot)");
  // A no-dig rule over the wall's cells (the cast's boxes): no way through it either.
  assert.equal(reachableOnFoot(world(wall(), "bedrock"), from, to, 6000, (c) => c.x === 3), false, "the cast's no-dig box");
});

test("cellsOnLine: the cells the bucket's aim passes from the eyes to a lava's top, both ends in, in order", () => {
  const line = cellsOnLine(new Vec3(0.5, 4.62, 0.5), new Vec3(1.5, 1.8, 0.5));
  assert.deepEqual(line[0].toArray(), [0, 4, 0], "the eyes' cell first");
  assert.deepEqual(line[line.length - 1].toArray(), [1, 1, 0], "the lava's cell last");
  // Down out of the eyes' column, then over: through (0,3,0) and (1,3,0) or (1,2,0), never skipping a cell.
  for (let i = 1; i < line.length; i++) assert.equal(line[i].distanceTo(line[i - 1]), 1, `a face-neighbour step at ${i}`);
  assert.ok(line.some((c) => c.x === 1 && c.y === 3), "the roof cell over the lake's air (the thin lake's window)");
  assert.deepEqual(cellsOnLine(new Vec3(0.5, 0.5, 0.5), new Vec3(0.6, 0.7, 0.5)).map((c) => c.toArray()), [[0, 0, 0]], "one cell");
});

/** An inventory as slots, from the run's lines ("name count"), stacks split as the game has them. */
function slots(spec: Array<[string, number, number?]>): SlotItem[] {
  const out: SlotItem[] = [];
  let slot = 9;
  for (const [name, count, size = 64] of spec) {
    let left = count;
    while (left > 0) {
      const n = Math.min(left, size);
      out.push({ slot: slot++, name, count: n, stackSize: size });
      left -= n;
    }
  }
  return out;
}

test("castRoomPlan, 226.2 min's inventory (0 free, nothing junk.ts counts as spoil): two slots from the terracotta and the sapling, never the kit", () => {
  const inv = slots([
    ["cobbled_deepslate", 64], ["cobblestone", 47], ["acacia_planks", 46], ["terracotta", 18], ["arrow", 15], ["string", 12], ["orange_terracotta", 11], ["cooked_porkchop", 9], ["feather", 6], ["raw_iron", 4],
    ["acacia_door", 3], ["bone", 3], ["cooked_beef", 3], ["raw_gold", 3], ["shield", 3, 1], ["torch", 3], ["brown_wool", 2], ["cooked_mutton", 2], ["light_gray_terracotta", 2], ["stick", 2], ["acacia_boat", 1, 1], ["acacia_sapling", 1],
    ["andesite", 1], ["bow", 1, 1], ["bucket", 1, 16], ["crafting_table", 1], ["ender_pearl", 1, 16], ["flint_and_steel", 1, 1], ["furnace", 1], ["iron_pickaxe", 1, 1], ["stone_pickaxe", 1, 1], ["stone_sword", 1, 1], ["water_bucket", 1, 1], ["white_terracotta", 1], ["yellow_terracotta", 1]
  ]);
  const plan = castRoomPlan(inv, 2);
  assert.equal(plan.merges.length + plan.throws.length, 2, JSON.stringify(plan));
  const kit = /bucket|flint|pickaxe|sword|shield|boat|cooked|planks|stick|door|pearl|bow|arrow|torch|wool|cobblestone|cobbled_deepslate|crafting_table|furnace|raw_|string|feather|bone/;
  assert.deepEqual(plan.throws.filter((t) => kit.test(t.name)), [], "no kit, food, tools, wood or the helpers");
  assert.ok(plan.throws.every((t) => /terracotta|sapling/.test(t.name)), plan.throws.map((t) => t.name).join(", "));
});

test("castRoomPlan, 132.7 min's inventory (347 cobbled deepslate, 57 cobblestone, 29 tuff): plain blocks thrown beyond a stack of 64, the partial stacks merged first", () => {
  const inv = slots([["cobbled_deepslate", 347], ["cobblestone", 57], ["tuff", 29], ["acacia_planks", 20], ["water_bucket", 1, 1], ["bucket", 1, 16]]);
  // The game's stacks are not always full: two partial stacks of cobbled deepslate.
  inv.push({ slot: 40, name: "cobbled_deepslate", count: 20, stackSize: 64 });
  const plan = castRoomPlan(inv, 3);
  assert.ok(plan.merges.some((m) => m.name === "cobbled_deepslate"), "the partial stacks merged");
  const plainLeft = inv.filter((i) => /cobble|tuff/.test(i.name)).reduce((n, i) => n + i.count, 0) - plan.throws.reduce((n, t) => n + t.count, 0);
  assert.ok(plainLeft >= CAST_KEEP_BLOCKS, `plain blocks kept: ${plainLeft}`);
  assert.equal(plan.merges.length + plan.throws.length, 3);
  assert.ok(plan.throws.every((t) => /tuff|cobbled_deepslate|cobblestone/.test(t.name)), plan.throws.map((t) => t.name).join(", "));
  // The goal's own items are never thrown.
  const keepTuff = castRoomPlan(slots([["tuff", 640]]), 2, (n) => n === "tuff");
  assert.deepEqual(keepTuff.throws, []);
});

function memory(): CastMemory {
  return { dimension: "overworld", fails: 0, walked: new Set(), legs: [], pockets: [], passed: [], badSites: [], caves: [], water: null };
}

test("the cast memory's next step after a search (7u): a cave met first, then the ways not tunnelled, then new ground; never the same call where all is tried", () => {
  const here = new Vec3(100, -54, 100);
  const m = memory();
  assert.match(nextAfterSearch(m, here, true), /64 blocks or more on/, "nothing tunnelled from here: on to new ground");
  m.legs.push({ from: here, way: [0, -1], blocks: 24, why: "24 blocks, no lake" }, { from: here.offset(0, 0, -24), way: [1, 0], blocks: 9, why: "gravel over the way" });
  const two = nextAfterSearch(m, here, true);
  assert.match(two, /again here goes on with the ways not tunnelled yet \(.*south.*west\)/, two);
  m.legs.push({ from: here, way: [0, 1], blocks: 24, why: "24 blocks, no lake" }, { from: here, way: [-1, 0], blocks: 24, why: "24 blocks, no lake" }, { from: here, way: [1, 0], blocks: 24, why: "24 blocks, no lake" });
  assert.match(nextAfterSearch(m, here, true), /64 blocks or more on to new ground/, "every way tunnelled");
  m.caves.push(here.offset(6, -1, 0));
  assert.match(nextAfterSearch(m, here, true), /a cave opens below the tunnel at \(106, -55, 100\).*mc\.exploreCave/);
  assert.match(nextAfterSearch(memory(), new Vec3(0, 63, 0), false), /mc\.digDown\(-54\)/, "high up: down first");
});

test("the cast memory: lava heard near a pocket noted is left; near a lake passed by too; the cells walked kept", () => {
  const m = memory();
  m.pockets.push(new Vec3(19222, -54, 10975));
  assert.match(heardLeftAt(m, new Vec3(19230, -54, 10975)) ?? "", /pocket/, "8 off");
  assert.equal(heardLeftAt(m, new Vec3(19260, -54, 10975)), null, "38 off");
  m.passed.push({ at: new Vec3(0, -55, 0), why: "6 still lava, no site", cells: new Set(["0,-55,0", "20,-55,0"]) });
  assert.match(heardLeftAt(m, new Vec3(30, -54, 0)) ?? "", /passed by/, "beside its far cell");
  noteWalked(m, new Vec3(1, 2, 3));
  assert.equal(walkedAt(m, new Vec3(1, 2, 3)), true);
  assert.equal(walkedAt(m, new Vec3(1, 2, 4)), false);
});

test(`the last resort's word after ${LAST_RESORT_AFTER} failed casts: the obsidian frame named (mc.obsidian, a diamond pickaxe, buildNetherPortal), not before`, () => {
  assert.equal(lastResortWord(LAST_RESORT_AFTER - 1), "");
  const word = lastResortWord(LAST_RESORT_AFTER);
  assert.match(word, /mc\.obsidian\(10\)/);
  assert.match(word, /water_bucket and a diamond_pickaxe/);
  assert.match(word, /buildNetherPortal/);
});
