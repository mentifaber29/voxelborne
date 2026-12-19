// The wood reserve through junk_out (6c, the owner's rule: wood always carried): the inventory down to
// 2 free slots with spoil (960 cobbled deepslate, 192 cobblestone, 128 tuff, 32 gravel) and wood in it;
// the reflex throws the spoil out and keeps every log, plank, stem and stick. Needs a running server
// (npm run server:up); servers in the pool by MC_SERVER.
// old2 (docs/phases/old2.md): the kit as a run carries it since the rules after 6c: a spare pickaxe (earlyGear.ts sparePickaxePlan,
// 7p's spare; with one pickaxe the quiet moment makes a stone one of 2 sticks) and doors for air under water (8a, earlyGear.ts doors:
// 3 made of 6 planks with none carried). On 6c's kit those crafts took 6 planks and 2 sticks of the wood the case counts; a stone
// pickaxe and 3 oak doors given, and two stacks less of cobbled deepslate (832), so that the inventory is still down to 2 free.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { inventoryCount } from "./items";
import { freeSlots, junkKeepKnobs } from "./junk";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { woodReserve } from "./woodReserve";

// room1b (junk.ts junkKeepKnobs): this file pins the junk reflex's 128 plain blocks outside the End's gate, so room1b's 192 is at
// its line here; room1.test.ts measures it.
junkKeepKnobs.room1b = false;

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("WoodBot");
});
after(async () => {
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});
beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

test("junk_out with the inventory down to 2 free slots: the spoil thrown out, the wood reserve kept whole", async (t) => {
  const bot = arena.bot;
  const wood: Record<string, number> = { oak_log: 8, birch_log: 3, oak_planks: 20, crimson_stem: 6, stick: 12 };
  for (const [item, n] of Object.entries(wood)) await h.give(item, n);
  // 13 slots of it: with the wood's 5, the rest and the kit's 10 the inventory is down to 2 free.
  await h.give("cobbled_deepslate", 832);
  await h.give("cobblestone", 192);
  await h.give("tuff", 128);
  await h.give("gravel", 32);
  for (const item of ["iron_sword", "iron_pickaxe", "shield", "crafting_table", "cooked_beef", "torch", "coal", "iron_ingot", "stone_pickaxe"]) await h.give(item, 1);
  await h.give("oak_door", 3);
  const before = freeSlots(bot);
  assert.ok(before <= 2, `free slots ${before}`);
  const reserveBefore = woodReserve(Object.fromEntries(bot.inventory.items().map((i) => [i.name, inventoryCount(bot, i.name)])));
  const cursor = arena.body.events.cursor();
  arena.body.reflexes.start();
  await eventually(() => arena.body.events.since(cursor).some((e) => e.type === "reflex" && e.name === "junk_out"), "the spoil thrown out", 10000);
  await sleep(4000);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  const count = (name: string): number => inventoryCount(bot, name);
  t.diagnostic(`free slots ${before} to ${freeSlots(bot)}; ${Object.keys(wood).map((n) => `${n} ${count(n)}`).join(", ")}; reserve ${reserveBefore.planks} planks' worth; ${lines.join(" | ")}`);
  for (const [item, n] of Object.entries(wood)) assert.equal(count(item), n, `${item} kept`);
  assert.equal(count("cobbled_deepslate"), 0, "the spoil thrown out");
  assert.equal(count("cobblestone"), 128);
  assert.ok(freeSlots(bot) > before, `free slots ${before} to ${freeSlots(bot)}`);
  assert.equal(reserveBefore.planks, 8 * 4 + 3 * 4 + 20 + 6 * 4);
});
