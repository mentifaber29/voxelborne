// Server tests of round 6h's crafting fix (crafting.ts): crafts in a row in the inventory's 2x2 grid lost
// step on server 1 (craft("stick", 128) from 64 planks failed every time, four of 32 made 28 sticks, a
// craft after a closed villager screen failed even 2 s later); one bot.craft per craft with the inventory
// synced between. The cases measured, and arrows at a crafting table (16 crafts). 19g (tableKit.ts): the kit's crafting table
// carried in the stick cases: with none carried the last 4 planks would be kept for one (the crafts in a row are 6h's point).
// Run with: MC_SERVER=<n> tsx --test src/body/craftSync.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { craft } from "./crafting";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ctx = () => arena.body.context();
const carried = (): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
};

before(async () => {
  arena = await openArena("CraftTestBot");
});

after(async () => {
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
});

describe("crafts in a row (6h)", () => {
  test('craft("stick", 128) from 64 planks: 128 sticks, every plank used, nothing else made', async (t) => {
    await h.give("oak_planks", 64);
    await h.give("crafting_table", 1);
    const t0 = Date.now();
    const r = await craft(ctx(), "stick", 128);
    t.diagnostic(JSON.stringify({ seconds: (Date.now() - t0) / 1000, r, carried: carried() }));
    assert.deepEqual(carried(), { stick: 128, crafting_table: 1 });
    assert.deepEqual(r.crafted, { name: "stick", count: 128 });
  });

  test('four craft("stick", 32) in a row: 128 sticks', async (t) => {
    await h.give("oak_planks", 64);
    await h.give("crafting_table", 1);
    const t0 = Date.now();
    for (let i = 0; i < 4; i++) await craft(ctx(), "stick", 32);
    t.diagnostic(JSON.stringify({ seconds: (Date.now() - t0) / 1000, carried: carried() }));
    assert.deepEqual(carried(), { stick: 128, crafting_table: 1 });
  });

  test("a craft right after a closed villager screen: 64 planks from 21 logs, then 128 sticks", async (t) => {
    await h.give("oak_log", 21);
    await h.give("crafting_table", 1);
    const p = arena.at(2, 0, 0);
    await h.run(`summon minecraft:villager ${p.x + 0.5} ${p.y} ${p.z + 0.5} {VillagerData:{profession:"minecraft:fletcher",level:1,type:"minecraft:plains"},PersistenceRequired:1b,NoAI:1b}`);
    await sleep(800);
    const villager = Object.values(arena.bot.entities).find((e) => e.name === "villager");
    assert.ok(villager, "the fletcher");
    await arena.bot.lookAt(villager.position.offset(0, 1.6, 0), true);
    const screen = await (arena.bot as unknown as { openVillager: (e: unknown) => Promise<{ close(): void }> }).openVillager(villager);
    screen.close();
    const t0 = Date.now();
    await craft(ctx(), "oak_planks", 64);
    await craft(ctx(), "stick", 128);
    t.diagnostic(JSON.stringify({ seconds: (Date.now() - t0) / 1000, carried: carried() }));
    assert.deepEqual(carried(), { oak_log: 5, stick: 128, crafting_table: 1 });
  });

  test('craft("arrow", 64) at a crafting table: 16 crafts of flint, stick and feather', async (t) => {
    await h.setBlock(arena.at(2, 0, 0), "crafting_table");
    await h.give("flint", 16);
    await h.give("stick", 16);
    await h.give("feather", 16);
    const t0 = Date.now();
    const r = await craft(ctx(), "arrow", 64);
    t.diagnostic(JSON.stringify({ seconds: (Date.now() - t0) / 1000, r, carried: carried() }));
    assert.equal(r.usedTable, true);
    assert.deepEqual(carried(), { arrow: 64 });
    assert.equal(inventoryCount(arena.bot, "flint"), 0);
  });
});
