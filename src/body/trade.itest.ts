// Server tests of phase 6h: the villager's robe as 1.21.11 sends it (the profession registry's ids), a
// fletcher's offers read off its screen, the trade itself (sticks for emeralds, emeralds for arrows), a
// fletcher made in a pen (a fletching table placed by an unemployed villager, taken, its offers tried
// again until they serve), what the trade says without a fletcher, the village watcher, and the bow lock
// (a dragon run: no shot under 64 arrows outside the End; at 64 and in the End it shoots).
// Run with: MC_SERVER=<n> tsx --test src/body/trade.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { setEndRun } from "./bowLock";
import { ActionError } from "./errors";
import { inventoryCount } from "./items";
import { shootTarget } from "./combat";
import { trade, trades } from "./trade";
import { villagerLook } from "./villagers";
import { forgetVillages } from "./villageWatch";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ctx = () => arena.body.context();

/** The villagers the client knows of in the arena. */
const villagers = () => Object.values(arena.bot.entities).filter((e) => e.name === "villager" && e.position && e.position.distanceTo(arena.bot.entity.position) < 40);

async function summonVillager(dx: number, dz: number, profession: string, extra = ""): Promise<number> {
  const before = new Set(villagers().map((e) => e.id));
  const p = arena.at(dx, 0, dz);
  await h.run(`summon minecraft:villager ${p.x + 0.5} ${p.y} ${p.z + 0.5} {VillagerData:{profession:"minecraft:${profession}",level:1,type:"minecraft:plains"},PersistenceRequired:1b${extra ? `,${extra}` : ""}}`);
  await eventually(() => villagers().some((e) => !before.has(e.id)), `a ${profession} villager`, 5000);
  const id = villagers().find((e) => !before.has(e.id))!.id;
  // Its metadata comes with its spawn or a moment after.
  await sleep(500);
  return id;
}

/** A NoAI fletcher with fixed novice offers (the stick and the arrow ones). */
const FIXED_OFFERS =
  'NoAI:1b,Offers:{Recipes:[{buy:{id:"minecraft:stick",count:32},sell:{id:"minecraft:emerald",count:1},maxUses:16,uses:0,xp:2,rewardExp:1b,priceMultiplier:0.05f,demand:0,specialPrice:0},{buy:{id:"minecraft:emerald",count:1},sell:{id:"minecraft:arrow",count:16},maxUses:12,uses:0,xp:1,rewardExp:1b,priceMultiplier:0.05f,demand:0,specialPrice:0}]}';

before(async () => {
  arena = await openArena("TradeTestBot");
});

after(async () => {
  setEndRun(arena.bot, false);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setEndRun(arena.bot, false);
  await arena.reset();
});

describe("villagers", () => {
  test("the robe: the profession ids 1.21.11 sends in villager_data (none 0, farmer 5, fletcher 7, librarian 9, nitwit 11)", async (t) => {
    const seen: Record<string, unknown> = {};
    for (const [i, profession] of ["none", "farmer", "fletcher", "librarian", "nitwit"].entries()) {
      const id = await summonVillager(-8 + i * 4, 6, profession, "NoAI:1b");
      const e = arena.bot.entities[id];
      seen[profession] = { raw: (e.metadata as unknown[])[18], look: villagerLook(e) };
      assert.equal(villagerLook(e)?.profession, profession, JSON.stringify(seen[profession]));
    }
    t.diagnostic(JSON.stringify(seen));
  });

  // old2 (docs/phases/old2.md): the wood reserve is 32 planks' worth since 5a062593 (the owner's word of 2026-11-28, woodReserve.ts
  // WOOD_RESERVE_MIN; 6h wrote these cases on its 20): 3 logs more than 6h's 21, so that 16 logs still become the 128 sticks.
  test("a fletcher's offers off its screen; the trade: 128 sticks made from 24 logs, sold for 4 emeralds, 64 arrows bought, the reserve kept", async (t) => {
    const id = await summonVillager(4, 0, "fletcher", FIXED_OFFERS);
    await h.give("oak_log", 24);
    const read = await trades(ctx(), id);
    t.diagnostic(JSON.stringify(read));
    assert.deepEqual(read.text, ["32 stick -> 1 emerald (16 left)", "1 emerald -> 16 arrow (12 left)"]);
    const t0 = Date.now();
    const r = await trade(ctx(), "arrow", 64);
    const seconds = (Date.now() - t0) / 1000;
    t.diagnostic(JSON.stringify({ seconds, ...r }));
    assert.equal(inventoryCount(arena.bot, "arrow"), 64);
    assert.deepEqual(r.trades, [{ offer: "32 stick -> 1 emerald", times: 4 }, { offer: "1 emerald -> 16 arrow", times: 4 }]);
    // 24 logs: 16 made into planks and sticks, 8 kept (32 planks' worth, the reserve).
    assert.equal(inventoryCount(arena.bot, "oak_log"), 8);
    assert.equal(inventoryCount(arena.bot, "emerald"), 0);
    assert.equal(r.short, undefined);
  });

  for (const run of [1, 2, 3]) test(`a fletcher made in a pen (${run}): the table placed by an unemployed villager, taken, its offers tried again until they serve, then the trade`, async (t) => {
    const id = await summonVillager(5, 0, "none");
    await h.give("fletching_table", 1);
    // old2: 24 logs, as above (the reserve of 32 planks' worth).
    await h.give("oak_log", 24);
    const t0 = Date.now();
    const r = await trade(ctx(), "arrow", 64, { maxSeconds: 480 });
    const seconds = (Date.now() - t0) / 1000;
    t.diagnostic(JSON.stringify({ seconds, summoned: id, ...r }));
    assert.ok(r.made, "a fletcher was made");
    assert.equal(villagerLook(arena.bot.entities[r.villager.id])?.profession, "fletcher");
    assert.equal(inventoryCount(arena.bot, "arrow"), 64, JSON.stringify(r));
  });

  test("no fletcher: a nitwit says not_found with what was seen; an unemployed one without a table says missing_item", async () => {
    await summonVillager(5, 0, "nitwit", "NoAI:1b");
    await assert.rejects(trade(ctx(), "arrow", 16), (e: unknown) => e instanceof ActionError && e.code === "not_found" && /no fletcher in sight that sells arrow and no unemployed villager to make one \(seen: #\d+ nitwit\)/.test(e.message));
    const free = await summonVillager(-5, 0, "none", "NoAI:1b");
    await assert.rejects(trade(ctx(), "arrow", 16), (e: unknown) => e instanceof ActionError && e.code === "missing_item" && new RegExp(`villager #${free} \\(unemployed\\) becomes one at a fletching_table placed near it`).test(e.message));
    const listed = await trades(ctx(), free);
    assert.deepEqual(listed.offers, [], "an unemployed villager has no screen");
  });

  test("the village watcher: a villager and a bell in sight give one village event", async (t) => {
    forgetVillages(arena.bot);
    const cursor = arena.body.events.cursor();
    await h.setBlock(arena.at(-6, 0, -6), "bell");
    await summonVillager(-4, -6, "farmer", "NoAI:1b");
    await eventually(() => arena.body.events.since(cursor).some((e) => e.type === "village"), "a village event", 15000);
    await sleep(11000);
    const told = arena.body.events.since(cursor).filter((e) => e.type === "village");
    t.diagnostic(JSON.stringify(told));
    assert.equal(told.length, 1, "once");
  });
});

describe("the bow lock", () => {
  async function target(dx: number): Promise<number> {
    const p = arena.at(dx, 0, 0);
    await h.run(`summon minecraft:husk ${p.x + 0.5} ${p.y} ${p.z + 0.5} {NoAI:1b,PersistenceRequired:1b,Invulnerable:1b}`);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "husk"), "the husk", 5000);
    return Object.values(arena.bot.entities).find((e) => e.name === "husk")!.id;
  }

  test("a dragon run: under 64 arrows mc.shoot is refused and no arrow leaves; at 64 it shoots one, then stops under the stack", async (t) => {
    await h.give("bow");
    await h.give("arrow", 20);
    const id = await target(8);
    setEndRun(arena.bot, true);
    await assert.rejects(shootTarget(ctx(), id, { shots: 3 }), (e: unknown) => e instanceof ActionError && e.code === "missing_item" && /kept for the End/.test(e.message));
    assert.equal(inventoryCount(arena.bot, "arrow"), 20);
    await h.give("arrow", 44);
    const r = await shootTarget(ctx(), id, { shots: 3, timeoutMs: 20000 });
    t.diagnostic(JSON.stringify(r));
    assert.equal(r.shots, 1, "one arrow, then 63: under the stack");
    assert.match(r.bowLocked ?? "", /kept for the End/);
    setEndRun(arena.bot, false);
    const free = await shootTarget(ctx(), id, { shots: 2, timeoutMs: 20000 });
    assert.equal(free.shots, 2, "outside a dragon run nothing changes");
  });

  test("a dragon run in the End: the bow is free under 64", async (t) => {
    await h.give("bow");
    await h.give("arrow", 20);
    setEndRun(arena.bot, true);
    // The End's arrival platform (generated by the g runs on every pool server); a floating husk 6 off it.
    await arena.cmd("execute in minecraft:the_end run tp {bot} 100.5 49 0.5 90 0");
    // On the platform, not only in the End: onGround right after the switch is still the overworld's (6u).
    await eventually(() => String(arena.bot.game.dimension).includes("the_end") && arena.bot.entity.onGround && arena.bot.entity.position.distanceTo(new Vec3(100.5, 49, 0.5)) < 1.5, "the bot on the End's platform", 20000);
    // The island's end stone west of the platform hid the husk (the first run): the line cleared.
    await arena.cmd("execute in minecraft:the_end run fill 93 49 -1 99 52 1 minecraft:air replace minecraft:end_stone");
    await arena.cmd("execute in minecraft:the_end run summon minecraft:husk 94.5 49 0.5 {NoAI:1b,NoGravity:1b,PersistenceRequired:1b,Tags:[\"lock6h\"]}");
    try {
      // The husk at that spot, not any husk the client still lists (6u).
      const theHusk = () => Object.values(arena.bot.entities).find((e) => e.name === "husk" && e.position.distanceTo(new Vec3(94.5, 49, 0.5)) < 2);
      await eventually(() => !!theHusk(), "the husk", 5000);
      const id = theHusk()!.id;
      const r = await shootTarget(ctx(), id, { shots: 2, timeoutMs: 20000 });
      t.diagnostic(JSON.stringify(r));
      assert.ok(r.shots >= 1, JSON.stringify(r));
      assert.equal(r.bowLocked, undefined);
    } finally {
      await arena.cmd("execute in minecraft:the_end run kill @e[tag=lock6h]");
      await arena.cmd("execute in minecraft:the_end run kill @e[type=minecraft:item,x=90,y=40,z=-10,dx=20,dy=20,dz=20]");
      await arena.cmd("execute in minecraft:the_end run kill @e[type=minecraft:arrow,x=80,y=30,z=-20,dx=40,dy=40,dz=40]");
    }
  });
});
