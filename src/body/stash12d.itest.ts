// Server test of round 12d: a leaving sub-agent puts everything it carries (worn armour too) into a chest
// it crafts and places beside itself, a second beside the first when one is not enough; joining again
// it takes its kit (armour, tools, food, wood) back and wears the armour. The body by code, no model.
// Run under the server's lock: tsx lockrun.ts <n> <label> -- npx tsx --test src/body/stash12d.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { countInventory } from "../core/worldState";
import { inventoryCount } from "./items";
import { blockAt } from "./observe";
import { chestContents } from "./storage";
import { stashAll, takeBack } from "./stash";
import { openArena, type Arena } from "./testing/arena";

let arena: Arena;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function give(item: string, count = 1): Promise<void> {
  const had = inventoryCount(arena.bot, item);
  await arena.cmd(`give {bot} minecraft:${item} ${count}`);
  for (const end = Date.now() + 4000; inventoryCount(arena.bot, item) < had + count && Date.now() < end; ) await sleep(50);
}

before(async () => {
  arena = await openArena("StashTestBot");
});
after(async () => {
  await arena?.close();
});
beforeEach(async () => {
  await arena.reset();
});

test("12d: everything carried, worn armour too, goes into a chest crafted from a log and placed beside the bot; joining again it takes its kit back and wears it", { timeout: 120_000 }, async () => {
  await give("oak_log", 4);
  await give("iron_pickaxe");
  await give("bread", 10);
  await give("cobblestone", 40);
  await give("iron_helmet");
  await arena.cmd("item replace entity {bot} armor.head with minecraft:iron_helmet");
  await sleep(500);
  const out = await stashAll(arena.body.context());
  assert.equal(out.why, undefined, JSON.stringify(out));
  assert.equal(out.chests.length, 1);
  const at = out.chests[0].position;
  assert.equal(blockAt(arena.bot, at)?.name, "chest");
  assert.ok(Math.hypot(at.x - arena.origin.x, at.z - arena.origin.z) <= 3, "beside the bot");
  assert.deepEqual(out.left, {}, "nothing carried any more");
  const inside = (await chestContents(arena.body.context(), at)).items;
  for (const item of ["iron_pickaxe", "bread", "cobblestone", "iron_helmet"]) assert.ok((inside[item] ?? 0) > 0, `${item} in the chest: ${JSON.stringify(inside)}`);
  assert.deepEqual(out.chests[0].items, inside, "what the result says went in is what the chest holds");

  const back = await takeBack(arena.body.context(), [at]);
  assert.equal(back.why, undefined, JSON.stringify(back));
  for (const item of ["bread", "iron_helmet", "iron_pickaxe"]) assert.ok((back.took[item] ?? 0) > 0, `${item} taken back: ${JSON.stringify(back.took)}`);
  assert.equal(back.took.cobblestone, undefined, "not its kit");
  assert.ok(back.wore.includes("iron_helmet"));
  assert.equal((await chestContents(arena.body.context(), at)).items.cobblestone, 40, "the rest stays in the chest");
});

test("12d: a full inventory goes into two chests, the second beside the first", { timeout: 120_000 }, async () => {
  await give("chest", 2);
  for (const item of ["stone", "dirt", "cobblestone", "andesite", "granite", "diorite", "gravel", "sand"]) await give(item, 64 * 4);
  const { chest: _chests, ...carried } = countInventory(arena.bot.inventory.slots);
  const out = await stashAll(arena.body.context());
  assert.equal(out.chests.length, 2, JSON.stringify(out));
  const [a, b] = out.chests.map((c) => c.position);
  assert.equal(Math.abs(a.x - b.x) + Math.abs(a.z - b.z), 1, "side by side");
  assert.deepEqual(out.left, {});
  const total: Record<string, number> = {};
  for (const c of out.chests) for (const [item, n] of Object.entries(c.items)) total[item] = (total[item] ?? 0) + n;
  assert.deepEqual(total, carried, `what each chest got, counted once (the first filled one too): ${JSON.stringify(out.chests)}`);
});
