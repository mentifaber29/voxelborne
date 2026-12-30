// Round golem1 (docs/phases/golem1.md): an iron golem built by the bot's own hands (golemBuild.ts) and mended with ingots, in
// survival mode, reflexes off. Commands set the ground and hand out the items, nothing else.
//  - carved: four iron blocks and a carved pumpkin; the golem stands where it was asked for, is the game's own "player created";
//  - ingots: 36 ingots and a crafting table, a pumpkin and shears: crafted, set, carved in place;
//  - grass:  short grass and snow layers on the ground, a second golem near that is not the bot's;
//  - cut:    a build stopped after two blocks, gone on with by the next call;
//  - drops:  items lying in every cell of the T and beside it (golem1c);
//  - errors: nothing carried, and ground with no room;
//  - heal:   an ingot gives 25 back and is used up; at full health it stays.
// Run: npm run test:file -- src/body/golemBuildGolem1.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { ActionError } from "./errors";
import { buildGolem, golemsNear, healGolem } from "./golemBuild";
import { isOwnGolem } from "./golemPhase";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const { run, give, fill, nameAt } = arenaHelpers(() => arena);
before(async () => {
  arena = await openArena("Golem1Build");
});
after(async () => {
  await arena?.close();
});
beforeEach(async () => {
  await arena.reset();
  assert.equal(arena.bot.game.gameMode, "survival");
});

const created = async (): Promise<string | undefined> => /: (\d)b/.exec(await run("data get entity @e[type=minecraft:iron_golem,limit=1,sort=nearest] PlayerCreated"))?.[1];
const health = async (): Promise<number> => Number(/: ([\d.]+)f/.exec(await run("data get entity @e[type=minecraft:iron_golem,limit=1] Health"))?.[1] ?? NaN);
const near = (a: Vec3Like, b: Vec3Like): boolean => Math.hypot(a.x - b.x - 0.5, a.z - b.z - 0.5) < 1.5;

test("golem1 build: four iron blocks and a carved pumpkin, the golem where it was asked for", async () => {
  await give("iron_block", 4);
  await give("carved_pumpkin", 1);
  const foot = arena.at(5, 0, 3);
  const golem = await buildGolem(arena.body.context(), { at: foot });
  console.log(`MEASURE golem1 build ${JSON.stringify({ case: "carved", ...golem })}`);
  assert.ok(near(golem.at, foot), JSON.stringify(golem));
  assert.equal(await created(), "1");
  assert.equal(isOwnGolem(arena.bot, golem.id), true);
  assert.equal(inventoryCount(arena.bot, "iron_block"), 0);
});

test("golem1 build: from 36 ingots, a pumpkin and shears", async () => {
  await give("iron_ingot", 36);
  await give("crafting_table", 1);
  await give("pumpkin", 1);
  await give("shears", 1);
  const golem = await buildGolem(arena.body.context());
  console.log(`MEASURE golem1 build ${JSON.stringify({ case: "ingots", ...golem })}`);
  assert.equal(golem.crafted, 4);
  assert.equal(await created(), "1");
  assert.equal(inventoryCount(arena.bot, "shears"), 1);
});

for (const rep of [1, 2]) test(`golem1 build: grass and snow dug away, another golem near not taken for it, rep ${rep}`, async () => {
  await fill(arena.at(-12, -1, -12), arena.at(12, -1, 12), "grass_block");
  await fill(arena.at(-12, 0, -12), arena.at(0, 0, 12), "short_grass");
  await fill(arena.at(1, 0, -12), arena.at(12, 0, 12), "snow[layers=1]");
  const o = arena.at(-4, 0, 0);
  await run(`summon minecraft:iron_golem ${o.x + 0.5} ${o.y} ${o.z + 0.5} {PlayerCreated:0b,NoAI:1b}`);
  await eventually(() => golemsNear(arena.bot).length === 1, "the other golem");
  const other = golemsNear(arena.bot)[0].id;
  // The fills reached the client 0.2 s after the build had begun: it planned on bare ground and set iron before grass.
  await eventually(() => nameAt(arena.at(-12, 0, 12)) === "short_grass" && nameAt(arena.at(-1, 0, -4)) === "short_grass" && nameAt(arena.at(12, 0, 12)) === "snow", "the plants in the client's view");
  await give("iron_block", 4);
  await give("jack_o_lantern", 1);
  const golem = await buildGolem(arena.body.context());
  console.log(`MEASURE golem1 build ${JSON.stringify({ case: "grass", ...golem })}`);
  assert.notEqual(golem.id, other);
  assert.equal(isOwnGolem(arena.bot, other), false);
  assert.equal(golemsNear(arena.bot).length, 2);
});

test("golem1 build: a build that was cut is gone on with", async () => {
  await give("iron_block", 4);
  await give("carved_pumpkin", 1);
  const stop = new AbortController();
  const foot = arena.at(5, 0, 0);
  const first = buildGolem(arena.body.context(stop.signal), { at: foot }).then(
    () => "built",
    (e: unknown) => (e instanceof ActionError ? e.code : String(e))
  );
  await eventually(() => inventoryCount(arena.bot, "iron_block") <= 2, "two blocks set", 15000);
  stop.abort();
  assert.equal(await first, "aborted");
  await sleep(500);
  const left = inventoryCount(arena.bot, "iron_block");
  assert.ok(left > 0, "it was cut with blocks still carried");
  const golem = await buildGolem(arena.body.context());
  assert.ok(near(golem.at, foot), "at the same place");
  assert.equal(inventoryCount(arena.bot, "iron_block"), 0);
});

test("golem1c build: items lying about on the ground are no creatures, the server sets blocks there", async () => {
  await give("iron_block", 4);
  await give("carved_pumpkin", 1);
  const foot = arena.at(5, 0, 3);
  // Never picked up: they lie there through the whole build.
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) await run(`summon minecraft:item ${foot.x + dx + 0.5} ${foot.y} ${foot.z + dz + 0.5} {Item:{id:"minecraft:cobblestone",count:1},PickupDelay:32767,Motion:[0d,0d,0d]}`);
  }
  const lying = (): number => Object.values(arena.bot.entities).filter((e) => e.name === "item").length;
  await eventually(() => lying() >= 40, "the items in the client's view");
  const golem = await buildGolem(arena.body.context(), { at: foot });
  console.log(`MEASURE golem1 build ${JSON.stringify({ case: "drops", lying: lying(), ...golem })}`);
  assert.ok(near(golem.at, foot), JSON.stringify(golem));
  assert.equal(await created(), "1");
});

test("golem1 build: what is missing and no room, by their codes", async () => {
  const code = async (options?: { at: Vec3Like }): Promise<ActionError> => {
    try {
      await buildGolem(arena.body.context(), options);
    } catch (error) {
      assert.ok(error instanceof ActionError, String(error));
      return error;
    }
    throw new Error("a golem was built");
  };
  await give("iron_block", 1);
  const missing = await code();
  assert.equal(missing.code, "missing_item");
  assert.deepEqual(missing.data.missing, { iron_ingot: 27, pumpkin: 1, shears: 1 });
  await give("iron_block", 3);
  await give("carved_pumpkin", 1);
  await fill(arena.at(4, 0, -1), arena.at(6, 0, 1), "stone_slab");
  await eventually(() => nameAt(arena.at(5, 0, 0)) === "stone_slab", "the slabs in the client's view");
  const noRoom = await code({ at: arena.at(5, 0, 0) });
  assert.equal(noRoom.code, "cannot_place");
  assert.equal(inventoryCount(arena.bot, "iron_block"), 4, "nothing set");
  assert.equal(nameAt(arena.at(5, 0, 0)), "stone_slab");
});

test("golem1 heal: an ingot gives 25 back and is used up; at full health it stays", async () => {
  const o = arena.at(3, 0, 0);
  await run(`summon minecraft:iron_golem ${o.x + 0.5} ${o.y} ${o.z + 0.5} {PlayerCreated:1b,Health:40f}`);
  await eventually(() => golemsNear(arena.bot).length === 1, "the golem");
  const id = golemsNear(arena.bot)[0].id;
  await give("iron_ingot", 5);
  const one = await healGolem(arena.body.context(), id);
  const after = await health();
  const rest = await healGolem(arena.body.context(), id, { ingots: 4 });
  console.log(`MEASURE golem1 heal ${JSON.stringify({ one, after, rest, end: await health(), left: inventoryCount(arena.bot, "iron_ingot") })}`);
  assert.deepEqual([one.used, one.whole, after], [1, false, 65]);
  assert.deepEqual([rest.used, rest.whole, await health()], [2, true, 100]);
  assert.equal(inventoryCount(arena.bot, "iron_ingot"), 2);
});
