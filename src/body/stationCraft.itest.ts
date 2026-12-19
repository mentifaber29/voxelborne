// Server tests of round 6s (crafting.ts): with no crafting table or furnace near, mc.craft and mc.smelt get
// one where the bot is (the carried one set down, or one made of 4 planks / a log, a furnace of 8
// cobblestone), use it and take it back; a remembered table that is far (the surface over the cave) is
// not walked to; one a short walk away on open ground is used; one further off only when the body can
// make none. The owner's word (2026-11-21): "if it is in a cave and must craft something, it should not
// go up to the surface just to craft; if it has enough wood and no table is near, it can simply craft a
// new one".
// Run with: npx tsx tools/coordinator/lockrun.ts <n> 6s -- npx tsx --test --test-concurrency=1 src/body/stationCraft.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { nearbyPlacesLine } from "../brain/memory/digest";
import { MemoryStore } from "../brain/memory/store";
import { craft, smelt } from "./crafting";
import { placeNearby } from "./blocks";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ctx = () => arena.body.context();
const count = (name: string): number => inventoryCount(arena.bot, name);
const carried = (): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
};
const standing = (block: string, within = 10): Vec3Like[] =>
  arena.bot.findBlocks({ matching: arena.bot.registry.blocksByName[block].id, maxDistance: within, count: 8 }).map((p) => ({ x: p.x, y: p.y, z: p.z }));
const stationEvents = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" && e.name === "station" ? [e.detail] : []));
const placedEvents = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "placed" ? [e.block] : []));
const feet = (): Vec3Like => {
  const p = arena.bot.entity.position;
  return { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
};

/**
 * The arena filled with stone but a cave room of 7 by 7, 3 high, round the bot; over it 3 blocks of rock
 * and a pocket of air with a crafting table in it: the surface table, 6 up and in no sight from the cave.
 */
async function cave(): Promise<Vec3Like> {
  const o = arena.origin;
  await h.fill(arena.at(-12, 0, -12), arena.at(12, 7, 12), "stone");
  await h.fill(arena.at(-3, 0, -3), arena.at(3, 2, 3), "air");
  await h.fill(arena.at(-1, 6, -1), arena.at(1, 7, 1), "air");
  const table = arena.at(0, 6, 0);
  await h.setBlock(table, "crafting_table");
  await h.run(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5}`);
  await eventually(() => arena.bot.blockAt(arena.bot.entity.position.offset(0, 3, 0))?.name === "stone" && Math.abs(arena.bot.entity.position.x - (o.x + 0.5)) < 0.2, "the cave at the client, the bot in it", 8000);
  await sleep(300);
  return table;
}

const inCave = (p: Vec3Like): boolean => Math.abs(p.x - arena.origin.x) <= 3 && Math.abs(p.z - arena.origin.z) <= 3 && p.y === arena.origin.y;

before(async () => {
  arena = await openArena("StationTestBot");
});

after(async () => {
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
});

describe("a table or furnace where the bot is (6s)", () => {
  test('in a cave with logs, no table near and the remembered one 6 up through the rock: craft("stone_pickaxe") makes one there, and the table is back in the inventory', { timeout: 90000 }, async (t) => {
    const surface = await cave();
    // What memory would say of that table from the cave: far.
    const memory = MemoryStore.inMemory();
    memory.savePlace({ name: `crafting_table at ${surface.x},${surface.y},${surface.z}`, kind: "crafting_table", position: surface, dimension: "overworld", auto: true });
    const line = nearbyPlacesLine(memory, { position: arena.bot.entity.position, dimension: "overworld" });
    assert.match(line, /\[crafting_table\] 6 up, far\.$/, line);
    for (const [item, n] of [["spruce_log", 3], ["cobblestone", 3], ["stick", 2]] as const) await h.give(item, n);
    const cursor = arena.body.events.cursor();
    const t0 = Date.now();
    const r = await craft(ctx(), "stone_pickaxe");
    t.diagnostic(JSON.stringify({ seconds: (Date.now() - t0) / 1000, r, carried: carried(), feet: feet(), events: stationEvents(cursor) }));
    assert.deepEqual(r.crafted, { name: "stone_pickaxe", count: 1 });
    assert.match(r.table ?? "", /^no crafting table near: made one of 1 spruce_log and set it down at \(.+\), crafted 1 stone_pickaxe at it, and took it back$/);
    assert.deepEqual(carried(), { stone_pickaxe: 1, crafting_table: 1, spruce_log: 2 }, "one log for the table, the table back");
    assert.ok(inCave(feet()), `the bot stayed in the cave: ${JSON.stringify(feet())}`);
    assert.equal(h.nameAt(arena.at(0, 3, 0)), "stone", "no way dug up to the surface table");
    assert.equal(h.nameAt(surface), "crafting_table", "the far table is where it was");
    assert.deepEqual(standing("crafting_table").filter((p) => p.y < surface.y), [], "none left standing in the cave");
    assert.equal(stationEvents(cursor).length, 1, "the program's events say what the body did");
    assert.deepEqual(placedEvents(cursor), [], "memory does not keep a table that was taken back");
  });

  test("in the cave the carried table is set down, used and taken back: no planks spent", { timeout: 60000 }, async () => {
    await cave();
    for (const [item, n] of [["crafting_table", 1], ["iron_ingot", 3], ["stick", 2]] as const) await h.give(item, n);
    const r = await craft(ctx(), "iron_pickaxe");
    assert.match(r.table ?? "", /^no crafting table near: set down the one carried at .+, and took it back$/);
    assert.deepEqual(carried(), { iron_pickaxe: 1, crafting_table: 1 });
    assert.ok(inCave(feet()));
  });

  test('in the cave smelt("raw_iron", 2) with 8 cobblestone and a log: a furnace made at a table made for it, both taken back', { timeout: 120000 }, async (t) => {
    await cave();
    for (const [item, n] of [["raw_iron", 2], ["coal", 1], ["cobblestone", 8], ["oak_log", 2], ["stone_pickaxe", 1]] as const) await h.give(item, n);
    const cursor = arena.body.events.cursor();
    const t0 = Date.now();
    const r = await smelt(ctx(), "raw_iron", 2);
    t.diagnostic(JSON.stringify({ seconds: (Date.now() - t0) / 1000, r, carried: carried(), feet: feet(), events: stationEvents(cursor) }));
    assert.deepEqual(r.smelted, { iron_ingot: 2 });
    assert.deepEqual(r.fuelUsed, { name: "coal", count: 1 });
    assert.match(r.furnace ?? "", /^no furnace near: made one of 8 cobblestone \(for it: no crafting table near: made one of 1 oak_log .*took it back\) and set it down at .+, smelted 2 iron_ingot in it, and took it back$/);
    assert.deepEqual(carried(), { iron_ingot: 2, furnace: 1, crafting_table: 1, oak_log: 1, stone_pickaxe: 1 });
    assert.ok(inCave(feet()));
    assert.deepEqual(standing("furnace"), []);
    assert.equal(stationEvents(cursor).length, 1, "one line for the smelt, its table's words in it");
    assert.deepEqual(placedEvents(cursor), []);
  });

  test("a carried furnace without a pickaxe: smelted in it, left standing (a furnace dug by hand drops nothing), and memory hears of it", { timeout: 60000 }, async () => {
    for (const [item, n] of [["furnace", 1], ["raw_iron", 1], ["coal", 1]] as const) await h.give(item, n);
    const cursor = arena.body.events.cursor();
    const r = await smelt(ctx(), "raw_iron", 1);
    assert.deepEqual(r.smelted, { iron_ingot: 1 });
    assert.match(r.furnace ?? "", /^no furnace near: set down the one carried at .+, smelted 1 iron_ingot in it, and left it standing \(no pickaxe to take a furnace back; remembered\)$/);
    assert.equal(standing("furnace").length, 1);
    assert.deepEqual(placedEvents(cursor), ["furnace"], "a placed event: memory records the furnace left standing");
  });

  test("a table a short walk away on open ground is walked to and used: no table made of the logs carried", { timeout: 60000 }, async () => {
    await h.setBlock(arena.at(9, 0, 0), "crafting_table");
    for (const [item, n] of [["oak_log", 2], ["cobblestone", 3], ["stick", 2]] as const) await h.give(item, n);
    const r = await craft(ctx(), "stone_pickaxe");
    assert.equal(r.usedTable, true);
    assert.equal(r.table, undefined);
    assert.deepEqual(carried(), { stone_pickaxe: 1, oak_log: 2 });
  });

  test("a table 14 off and nothing to make one of: walked to, as before", { timeout: 60000 }, async () => {
    await h.setBlock(arena.at(-10, 0, -10), "crafting_table");
    for (const [item, n] of [["cobblestone", 3], ["stick", 2]] as const) await h.give(item, n);
    const r = await craft(ctx(), "stone_pickaxe");
    assert.equal(r.usedTable, true);
    assert.equal(r.table, undefined);
    assert.equal(count("stone_pickaxe"), 1);
    const p = arena.bot.entity.position;
    assert.ok(Math.hypot(p.x - (arena.at(-10, 0, -10).x + 0.5), p.z - (arena.at(-10, 0, -10).z + 0.5)) <= 5, "the bot went to it");
  });

  test("in a tunnel one block wide the table goes into a niche dug beside the bot, not into the way, and comes back", { timeout: 90000 }, async (t) => {
    const o = arena.origin;
    await h.fill(arena.at(-12, 0, -12), arena.at(12, 7, 12), "stone");
    await h.fill({ x: o.x - 6, y: o.y, z: o.z }, { x: o.x + 6, y: o.y + 1, z: o.z }, "air");
    await h.run(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5}`);
    await eventually(() => arena.bot.blockAt(arena.bot.entity.position.offset(0, 0, 1))?.name === "stone" && Math.abs(arena.bot.entity.position.z - (o.z + 0.5)) < 0.2, "the tunnel at the client, the bot in it", 8000);
    await sleep(300);
    for (const [item, n] of [["oak_log", 1], ["cobblestone", 3], ["stick", 2], ["wooden_pickaxe", 1]] as const) await h.give(item, n);
    const r = await craft(ctx(), "stone_pickaxe");
    t.diagnostic(JSON.stringify({ r, carried: carried() }));
    assert.equal(count("stone_pickaxe"), 1);
    assert.equal(count("crafting_table"), 1);
    for (let dx = -6; dx <= 6; dx++) for (const dy of [0, 1]) assert.equal(h.nameAt({ x: o.x + dx, y: o.y + dy, z: o.z }), "air", `the way at ${dx},${dy} open`);
  });

  test("mc.placeNearby in a tunnel one block wide digs a niche beside the bot and sets the block there, the way left open (the owner: solved in the body)", { timeout: 90000 }, async (t) => {
    const o = arena.origin;
    await h.fill(arena.at(-12, 0, -12), arena.at(12, 7, 12), "stone");
    await h.fill({ x: o.x - 6, y: o.y, z: o.z }, { x: o.x + 6, y: o.y + 1, z: o.z }, "air");
    await h.run(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5}`);
    await eventually(() => arena.bot.blockAt(arena.bot.entity.position.offset(0, 0, 1))?.name === "stone" && Math.abs(arena.bot.entity.position.z - (o.z + 0.5)) < 0.2, "the tunnel at the client, the bot in it", 8000);
    await sleep(300);
    for (const [item, n] of [["crafting_table", 1], ["wooden_pickaxe", 1]] as const) await h.give(item, n);
    const r = await placeNearby(ctx(), "crafting_table");
    t.diagnostic(JSON.stringify({ r }));
    assert.equal(h.nameAt(r.placed.position), "crafting_table");
    assert.notEqual(r.placed.position.z, o.z, "the table is beside the way, not in it");
    for (let dx = -6; dx <= 6; dx++) for (const dy of [0, 1]) assert.equal(h.nameAt({ x: o.x + dx, y: o.y + dy, z: o.z }), "air", `the way at ${dx},${dy} open`);
  });
});
