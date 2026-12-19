// mc.obsidian on the server (5k): a lava pool 3 by 3 in the arena's floor, the floor round it the
// shore; the bot with a water bucket and a diamond pickaxe beside it.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, sleep } from "./testing/helpers";
import { makeObsidian, mineOverLava } from "./obsidian";
import { junkKeepKnobs } from "./junk";

// room1b (junk.ts junkKeepKnobs): this file pins the junk reflex's 128 plain blocks outside the End's gate, so room1b's 192 is at
// its line here; room1.test.ts measures it.
junkKeepKnobs.room1b = false;

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("ObsidianBot");
});

after(async () => {
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
  // The pool: 3 by 3 of lava in the floor at x 3..5, z -1..1, stone under it; the floor round it the shore.
  await h.fill(arena.at(3, -2, -1), arena.at(5, -2, 1), "stone");
  await h.fill(arena.at(3, -1, -1), arena.at(5, -1, 1), "lava");
  await h.give("diamond_pickaxe");
  await h.give("water_bucket");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 5 true");
  await sleep(800);
});

test("6 obsidian from the pool: poured, taken back each time, mined; the water bucket kept, no harm", async (t) => {
  const bot = arena.bot;
  const before = bot.health;
  let least = bot.health;
  let burning = 0;
  const watch = setInterval(() => {
    least = Math.min(least, bot.health);
    if ((bot.entity as unknown as { isInLava?: boolean }).isInLava) burning++;
  }, 100);
  const started = Date.now();
  const result = await makeObsidian(arena.body.context(), 6).finally(() => clearInterval(watch));
  t.diagnostic(`${JSON.stringify(result)} in ${Math.round((Date.now() - started) / 1000)} s; health ${before} to at least ${least}`);
  assert.ok(result.obsidian >= 6, JSON.stringify(result));
  assert.equal(result.waterKept, true);
  assert.equal(burning, 0, "never in the lava");
  assert.ok(least >= before - 0.5, `no harm: ${least}`);
});

test("n1's spot: the shore at a cliff's edge (5 down right behind the bot): poured from firm ground, the water taken back, not carried off", async (t) => {
  // n1's vanilla run after mc.obsidian came in: the bot a block and a half from the pour cell at a
  // hillside's edge; the water ran under it and carried it down the hill, the source out of reach.
  const bot = arena.bot;
  await h.fill(arena.at(3, -1, -1), arena.at(5, -1, 1), "stone");
  // A platform at y 3..4 from x 0 to 7, z -3 to 2: the bot on its west edge, the arena floor 5 under x -1.
  await h.fill(arena.at(0, 3, -3), arena.at(7, 4, 2), "stone");
  await h.fill(arena.at(3, 4, -1), arena.at(5, 4, 1), "lava");
  await arena.cmd(`tp {bot} ${arena.at(0, 5, 0).x + 0.5} ${arena.at(0, 5, 0).y} ${arena.at(0, 5, 0).z + 0.5}`);
  await sleep(1500);
  const top = arena.at(0, 5, 0).y;
  assert.ok(Math.abs(bot.entity.position.y - top) < 0.1, `on the platform: y ${bot.entity.position.y}`);
  let lowest = bot.entity.position.y;
  let westmost = bot.entity.position.x;
  let burning = 0;
  const watch = setInterval(() => {
    lowest = Math.min(lowest, bot.entity.position.y);
    westmost = Math.min(westmost, bot.entity.position.x);
    if ((bot.entity as unknown as { isInLava?: boolean }).isInLava) burning++;
  }, 50);
  const started = Date.now();
  const result = await makeObsidian(arena.body.context(), 6).finally(() => clearInterval(watch));
  t.diagnostic(`${JSON.stringify(result)} in ${Math.round((Date.now() - started) / 1000)} s; lowest feet ${(lowest - top).toFixed(2)} from the platform's top; westmost x ${(westmost - arena.at(0, 0, 0).x).toFixed(2)} (the edge at 0)`);
  assert.ok(result.obsidian >= 6, JSON.stringify(result));
  assert.equal(result.waterKept, true);
  // Down a block at most: into the pool's cells where the obsidian was mined (off the cliff is 5).
  assert.ok(lowest > top - 1.5, `never off the platform: lowest ${(lowest - top).toFixed(2)}`);
  assert.ok(westmost > arena.at(0, 0, 0).x - 0.05, `never pushed over the west edge: x ${(westmost - arena.at(0, 0, 0).x).toFixed(2)}`);
  assert.equal(burning, 0, "never in the lava");
});

// 5m2: the coordinator's r1 (R106) ran mc.obsidian(10) with no free slot; 6 obsidian it mined fell
// to the floor and lay there, and the program ran out its 240 s.
test("a full inventory of spoil: thrown out first (as junk_out does), then the obsidian taken up", async (t) => {
  const bot = arena.bot;
  // Every free slot filled with cobbled deepslate (spoil beyond the 128 plain blocks kept).
  const free = (): number => bot.inventory.slots.slice(bot.inventory.inventoryStart, bot.inventory.inventoryEnd).filter((x) => !x).length;
  await arena.cmd(`give {bot} minecraft:cobbled_deepslate ${64 * free()}`);
  await sleep(1000);
  assert.equal(free(), 0, "no free slot");
  const result = await makeObsidian(arena.body.context(), 3);
  t.diagnostic(`${JSON.stringify(result)}; free slots ${free()}`);
  assert.ok(result.obsidian >= 3, JSON.stringify(result));
  const lying = Object.values(bot.entities).filter((e) => e.name === "item" && (e as unknown as { getDroppedItem?: () => { name: string } | null }).getDroppedItem?.()?.name === "obsidian").length;
  assert.equal(lying, 0, "no obsidian left on the floor");
});

test("a full inventory with nothing to throw out: stopped before a dig, saying so, no obsidian on the floor", async (t) => {
  const bot = arena.bot;
  // Every free slot one kind of the goal's worth or a tool (not spoil).
  const kinds = ["iron_ingot", "gold_ingot", "diamond", "emerald", "redstone", "lapis_lazuli", "coal", "copper_ingot", "quartz", "amethyst_shard", "flint", "string", "bone", "arrow", "feather", "leather", "paper", "book", "stick", "oak_planks", "oak_log", "birch_log", "spruce_log", "bread", "apple", "cooked_beef", "cooked_porkchop", "torch", "ladder", "bucket", "glass", "white_wool", "clay_ball", "brick", "gunpowder", "slime_ball", "ender_pearl"];
  const free = (): number => bot.inventory.slots.slice(bot.inventory.inventoryStart, bot.inventory.inventoryEnd).filter((x) => !x).length;
  for (const k of kinds) {
    if (free() === 0) break;
    await arena.cmd(`give {bot} minecraft:${k} 1`);
    await sleep(120);
  }
  await sleep(800);
  assert.equal(free(), 0, "no free slot");
  const result = await makeObsidian(arena.body.context(), 3);
  t.diagnostic(JSON.stringify(result));
  assert.equal(result.mined, 0, JSON.stringify(result));
  assert.match(result.stopped ?? "", /inventory is full/);
});

test("no water bucket: missing_item, saying how to get one", async () => {
  await arena.cmd("clear {bot} minecraft:water_bucket");
  await sleep(300);
  await assert.rejects(makeObsidian(arena.body.context(), 2), /no water_bucket/);
});

// 5m: obsidian with lava under it, the user's two ways measured on the same pool: a platform 5 up,
// the pool two deep. "beside": the top layer already obsidian over the lava, the bot digs one at leg
// height from beside it. "water": both layers lava, the water poured and left running, the obsidian
// it touches dug. What counts: the obsidian kept of the blocks dug, and the bot never in the lava.
async function deepPool(top: "obsidian" | "lava"): Promise<number> {
  const bot = arena.bot;
  await h.fill(arena.at(3, -1, -1), arena.at(5, -1, 1), "stone");
  await h.fill(arena.at(-2, 2, -3), arena.at(8, 4, 3), "stone");
  await h.fill(arena.at(3, 3, -1), arena.at(5, 3, 1), "lava");
  await h.fill(arena.at(3, 4, -1), arena.at(5, 4, 1), top);
  await arena.cmd(`tp {bot} ${arena.at(0, 5, 0).x + 0.5} ${arena.at(0, 5, 0).y} ${arena.at(0, 5, 0).z + 0.5}`);
  await sleep(1500);
  await arena.cmd("effect give {bot} minecraft:fire_resistance 120 0 true");
  return bot.entity.position.y;
}

for (const method of ["beside", "water"] as const) {
  test(`obsidian over lava, ${method}: how many of the blocks dug are kept, never in the lava`, async (t) => {
    const bot = arena.bot;
    await deepPool(method === "beside" ? "obsidian" : "lava");
    let inLava = 0;
    const watch = setInterval(() => {
      if ((bot.entity as unknown as { isInLava?: boolean }).isInLava) inLava++;
    }, 50);
    const result = await mineOverLava(arena.body.context(), method, 3).finally(() => clearInterval(watch));
    t.diagnostic(`${JSON.stringify(result)}; in lava ${inLava} samples`);
    assert.ok(result.dug >= 1, JSON.stringify(result));
    assert.equal(inLava, 0, "never in the lava");
  });
}
