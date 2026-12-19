// 12d: a leaving sub-agent's chest beside itself (stash.ts): where the chest may stand, which planks a log
// makes, and what it takes back from its chest when it joins again. The walk, craft, place and deposit
// themselves need a server (spawn.itest.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { chestSpots, depositOrder, gearToTake, planksFor } from "./stash";

type Cell = { name: string; boundingBox: string };
const AIR: Cell = { name: "air", boundingBox: "empty" };
const STONE: Cell = { name: "stone", boundingBox: "block" };
const key = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;

/** Flat ground at y 63, open air above, with some cells set. */
function world(cells: Record<string, Cell> = {}): (p: Vec3Like) => Cell {
  return (p) => cells[key(p)] ?? (p.y <= 63 ? STONE : AIR);
}

test("12d: a chest stands in an open cell on solid ground with no full block over it, never where the bot stands; the nearest first", () => {
  const spots = chestSpots({ x: 0.5, y: 64, z: 0.5 }, world());
  assert.ok(spots.length > 0);
  assert.ok(!spots.some((p) => p.x === 0 && p.z === 0 && (p.y === 64 || p.y === 65)), "not the bot's own cells");
  assert.deepEqual(spots.slice(0, 4).map(key).sort(), ["-1,64,0", "0,64,-1", "0,64,1", "1,64,0"]);
  assert.ok(spots.every((p) => p.y === 64), "flat ground: on it, not in it or in the air");
});

test("12d: a cell with a block over it (a chest there does not open), or over air, or taken, is no spot", () => {
  const spots = chestSpots({ x: 0.5, y: 64, z: 0.5 }, world({ "1,65,0": STONE, "-1,63,0": AIR, "0,64,1": { name: "oak_log", boundingBox: "block" } }));
  const keys = spots.map(key);
  assert.ok(!keys.includes("1,64,0"), "a block over it");
  assert.ok(!keys.includes("0,64,1"), "taken");
  assert.ok(!keys.includes("-1,64,0"), "over air");
  assert.ok(keys.includes("-1,63,0"), "the hole is a spot: on stone, open over it");
  assert.equal(keys[0], "0,64,-1");
});

test("12d: the second chest goes beside the first (a double chest), not onto it", () => {
  const first = { x: 1, y: 64, z: 0 };
  const spots = chestSpots({ x: 0.5, y: 64, z: 0.5 }, world({ "1,64,0": { name: "chest", boundingBox: "block" } }), first);
  assert.ok(!spots.some((p) => key(p) === "1,64,0"));
  const next = spots[0];
  assert.equal(Math.abs(next.x - first.x) + Math.abs(next.z - first.z), 1, `next to the first: ${key(next)}`);
  assert.equal(next.y, 64);
});

test("12d: no spot in a closed tunnel cell with no room around", () => {
  const solid = (): Cell => STONE;
  assert.deepEqual(chestSpots({ x: 0.5, y: 64, z: 0.5 }, solid), []);
});

test("12d: planks from a log or stem, stripped or not; nothing else", () => {
  assert.equal(planksFor("oak_log"), "oak_planks");
  assert.equal(planksFor("stripped_spruce_log"), "spruce_planks");
  assert.equal(planksFor("dark_oak_wood"), "dark_oak_planks");
  assert.equal(planksFor("crimson_stem"), "crimson_planks");
  assert.equal(planksFor("warped_hyphae"), "warped_planks");
  assert.equal(planksFor("oak_planks"), null);
  assert.equal(planksFor("cobblestone"), null);
});

test("12d: taken back on joining: armour, tools and weapons first, then food, then wood; the rest stays; only as many stacks as there is room for", () => {
  const isFood = (i: string): boolean => ["bread", "cooked_beef"].includes(i);
  const chest = { iron_pickaxe: 1, iron_helmet: 1, shield: 1, bread: 20, cooked_beef: 40, oak_log: 30, cobblestone: 512, diamond: 3, dirt: 64 };
  assert.deepEqual(gearToTake(chest, isFood, 36, (i) => (/pickaxe|helmet|shield/.test(i) ? 1 : 64)), { iron_pickaxe: 1, iron_helmet: 1, shield: 1, cooked_beef: 40, bread: 20, oak_log: 30 });
  assert.deepEqual(gearToTake(chest, isFood, 4, (i) => (/pickaxe|helmet|shield/.test(i) ? 1 : 64)), { iron_pickaxe: 1, iron_helmet: 1, shield: 1, cooked_beef: 40 }, "little room: the kit first");
  assert.deepEqual(gearToTake(chest, isFood, 0), {});
  assert.deepEqual(gearToTake({ cobblestone: 64 }, isFood, 36), {}, "nothing of its kit: nothing taken");
});

test("12d: the deposit puts the makings of a next chest last (wood, a table, a chest at the very end), so a chest that fills keeps them for the second", () => {
  const order = Object.keys(depositOrder({ chest: 1, oak_log: 3, cobblestone: 64, oak_planks: 4, crafting_table: 1, bread: 5, crimson_stem: 2, stone: 128 }));
  assert.deepEqual(order, ["cobblestone", "bread", "stone", "oak_log", "oak_planks", "crafting_table", "crimson_stem", "chest"]);
  assert.deepEqual(depositOrder({ dirt: 3, chest: 2 }), { dirt: 3, chest: 2 }, "the counts unchanged");
  assert.deepEqual(depositOrder({}), {});
});

test("no chest spot on a column that is planned for a building (w11: the town hall's plot failed on a leaving chest)", () => {
  // Columns x >= 0 are a site: the spots left are those west of it.
  const spots = chestSpots({ x: 0.5, y: 64, z: 0.5 }, world(), null, (x) => (x >= 0 ? "townhall" : null));
  assert.ok(spots.length > 0);
  assert.ok(spots.every((p) => p.x < 0), JSON.stringify(spots));
  assert.deepEqual(chestSpots({ x: 0.5, y: 64, z: 0.5 }, world(), null, () => "townhall"), []);
});
