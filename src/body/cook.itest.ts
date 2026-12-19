// Server tests of round 6j: the body cooks raw food itself (cook.ts), between programs, in the arena.
// Raw beef, chicken and cod with a furnace and coal: all cooked, the furnace dug back; with only the wood
// reserve's planks (or blaze rods) for fuel: nothing burnt; a furnace made of 8 cobblestone; a walk that
// leaves a load cut for it (packed up; 6l: packed first inside the walk); a zombie near: nothing until it is gone.
// Run with: MC_SERVER=<n> tsx --test src/body/cook.itest.ts
import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { mine } from "./blocks";
import { cookLoad, digBack, forgetCooking, noteDropped } from "./cook";
import { inventoryCount } from "./items";
import { observe } from "./observe";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const reflexEvents = (cursor: number): Array<{ name: string; detail: string }> =>
  arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [{ name: e.name, detail: e.detail }] : []));
const count = (name: string): number => inventoryCount(arena.bot, name);
const cookEvents = (cursor: number): string[] => reflexEvents(cursor).filter((e) => e.name === "cook").map((e) => e.detail);

/** 6l: the cooking's trace notes of each test's digs (dug, back, missedDrops, when the drop was seen, where it lies). */
const digs: Array<Record<string, unknown>> = [];

before(async () => {
  arena = await openArena("CookTestBot");
  arena.bot.on("cook_watch" as never, ((data: Record<string, unknown>) => {
    if ("dug" in data || "pickedUp" in data) digs.push({ t: Date.now(), ...data });
  }) as never);
});

afterEach(() => {
  // Printed whatever the outcome: the coordinator's runs on ef86661 lost the station's drop in 3 of 5 (6l).
  if (digs.length) console.log(`cook digs: ${JSON.stringify(digs)}`);
  digs.length = 0;
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  forgetCooking(arena.bot);
  delete process.env.COOK_WATCH;
  await arena.reset();
});

describe("the body cooks", () => {
  // 10g: one hold between programs cooks the kinds one after the other to the end (90 s at most), then packs: given time.
  test("beef, chicken and cod with a furnace and coal carried: all cooked, the furnace dug back", { timeout: 420000 }, async (t) => {
    for (const [item, n] of [["furnace", 1], ["coal", 3], ["beef", 4], ["chicken", 3], ["cod", 2], ["stone_pickaxe", 1]] as const) await h.give(item, n);
    const cursor = arena.body.events.cursor();
    const t0 = Date.now();
    arena.body.reflexes.start();
    await eventually(() => cookLoad(arena.bot) !== null, "a load under way", 45000);
    const line = observe(arena.bot).cooking ?? "";
    t.diagnostic(line);
    assert.match(line, /^COOKING: \d+ cooked meals? carried \(the Nether kit's 16\); \d+ beef in the furnace at \(-?\d+, \d+, -?\d+\), \d blocks away: \d+ done/);
    await eventually(() => count("cooked_beef") === 4 && count("cooked_chicken") === 3 && count("cooked_cod") === 2, "all cooked", 330000);
    await eventually(() => count("furnace") === 1, "the furnace back in the inventory", 30000);
    await arena.body.reflexes.settled();
    const said = { seconds: (Date.now() - t0) / 1000, coalLeft: count("coal"), raw: count("beef") + count("chicken") + count("cod"), events: cookEvents(cursor) };
    t.diagnostic(JSON.stringify(said));
    assert.equal(said.raw, 0);
    // 9 items: 2 coal at most (8 a coal, the lit one counted).
    assert.ok(said.coalLeft >= 1, `coal burnt: ${3 - said.coalLeft}`);
    assert.equal(arena.bot.findBlock({ matching: arena.bot.registry.blocksByName.furnace.id, maxDistance: 8 }), null, "no furnace left standing");
  });

  // old2 (docs/phases/old2.md): the reserve is 32 planks' worth since 5a062593 (the owner's word of 2026-11-28, woodReserve.ts
  // WOOD_RESERVE_MIN; cook.ts reserveHolds keeps it). 6j wrote these two cases on its 20, and 5a062593 moved the unit tests'
  // amounts by its 12 planks, not these: 32 here, 36 for the table's case.
  test("only the wood reserve's planks for fuel: nothing burnt; four planks beyond it cook four beef", { timeout: 120000 }, async (t) => {
    for (const [item, n] of [["furnace", 1], ["oak_planks", 32], ["beef", 4], ["stone_pickaxe", 1]] as const) await h.give(item, n);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await sleep(15000);
    assert.equal(count("oak_planks"), 32, "the reserve kept");
    assert.equal(count("beef"), 4);
    assert.equal(count("furnace"), 1, "not placed");
    const line = observe(arena.bot).cooking ?? "";
    t.diagnostic(line);
    assert.match(line, /4 beef carried raw, not cooked: no fuel/);
    // Four planks more: 3 of them burn (4.5 items' worth for the 4 beef), the reserve's 32 stay.
    await h.give("oak_planks", 4);
    try {
      await eventually(() => count("cooked_beef") === 4, "4 beef cooked on the spare planks", 90000);
      await eventually(() => count("furnace") === 1, "the furnace back", 30000);
    } finally {
      t.diagnostic(JSON.stringify({ planks: count("oak_planks"), events: cookEvents(cursor) }));
    }
    assert.ok(count("oak_planks") >= 32, "the reserve kept");
  });

  test("blaze rods are never burnt", { timeout: 60000 }, async () => {
    for (const [item, n] of [["furnace", 1], ["blaze_rod", 4], ["beef", 4], ["stone_pickaxe", 1]] as const) await h.give(item, n);
    arena.body.reflexes.start();
    await sleep(12000);
    assert.equal(count("blaze_rod"), 4);
    assert.equal(count("beef"), 4);
    assert.match(observe(arena.bot).cooking ?? "", /no fuel/);
  });

  test("a furnace made of 8 cobblestone at a table placed for it (of planks beyond the reserve), the table taken back", { timeout: 120000 }, async (t) => {
    for (const [item, n] of [["cobblestone", 8], ["oak_planks", 36], ["coal", 1], ["beef", 3], ["stone_pickaxe", 1]] as const) await h.give(item, n);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    try {
      await eventually(() => count("cooked_beef") === 3, "3 beef cooked", 90000);
      await eventually(() => count("furnace") === 1 && count("crafting_table") === 1, "the furnace and the table carried", 30000);
    } finally {
      const standing = ["furnace", "crafting_table"].map((n) => ({ n, at: arena.bot.findBlocks({ matching: arena.bot.registry.blocksByName[n].id, maxDistance: 16, count: 4 }) }));
      t.diagnostic(JSON.stringify({ events: cookEvents(cursor), furnace: count("furnace"), table: count("crafting_table"), standing, load: cookLoad(arena.bot) }));
    }
    assert.equal(count("oak_planks"), 32, "4 planks for the table, the reserve's 32 kept");
    assert.equal(count("cobblestone"), 0);
  });

  test("a furnace standing near is used for a single beef", { timeout: 60000 }, async () => {
    await h.setBlock(arena.at(3, 0, 0), "furnace");
    for (const [item, n] of [["coal", 1], ["beef", 1]] as const) await h.give(item, n);
    arena.body.reflexes.start();
    await eventually(() => count("cooked_beef") === 1, "the beef cooked", 40000);
    assert.equal(h.nameAt(arena.at(3, 0, 0)), "furnace", "not ours: left standing");
  });

  // 6l: the walk packed the load up first inside the call (cook.ts packFirst); before, the reflexes cut it 16 blocks off.
  // 10g, the owner's word (z10a-s5): a load the body starts between programs is waited for to its end (9 in a furnace,
  // holdCap), everything taken out and the furnace packed, the walk the model sent meanwhile held until then (the pack
  // before leaving stays for the loads put in during a wait: cookWhile.itest).
  test("a walk sent right after the body put a load in: the load waited for to its end, everything taken out, the furnace packed, then the walk, not interrupted", { timeout: 240000 }, async (t) => {
    for (const [item, n] of [["furnace", 1], ["coal", 2], ["beef", 10], ["stone_pickaxe", 1]] as const) await h.give(item, n);
    await h.run(`tp {bot} ${arena.origin.x - 9.5} ${arena.origin.y} ${arena.origin.z + 0.5}`);
    await eventually(() => arena.bot.entity.position.x < arena.origin.x - 8, "the bot at the west end");
    arena.body.reflexes.start();
    await eventually(() => cookLoad(arena.bot) !== null, "a load under way", 45000);
    const cursor = arena.body.events.cursor();
    const end = arena.at(11, 0, 0);
    const result = await arena.body.runProgram(`return await mc.goTo({ x: ${end.x}, y: ${end.y}, z: ${end.z} });`, { timeoutMs: 60000 });
    t.diagnostic(JSON.stringify({ status: result.status, error: result.error }));
    await arena.body.reflexes.settled();
    const events = reflexEvents(cursor).filter((e) => e.name === "cook" || e.name === "settle_limit");
    t.diagnostic(JSON.stringify(events));
    assert.equal(result.status, "ok", "the walk not cut");
    assert.ok(events.some((e) => e.name === "cook" && /took out 9 cooked_beef from the furnace at \(-?\d+, \d+, -?\d+\); the furnace dug back/.test(e.detail)), JSON.stringify(events));
    assert.ok(!events.some((e) => e.name === "settle_limit"), "the cooking not stopped for the walk");
    assert.equal(count("furnace"), 1, "packed up");
    assert.equal(count("beef") + count("cooked_beef"), 10, "nothing left in it");
    assert.equal(count("cooked_beef"), 9, "the whole load cooked before the walk");
  });

  test("in a tunnel one block wide: no furnace placed in it (it would wall the way)", { timeout: 60000 }, async (t) => {
    const o = arena.origin;
    await h.fill({ x: o.x - 6, y: o.y, z: o.z - 1 }, { x: o.x + 6, y: o.y + 2, z: o.z + 1 }, "stone");
    await h.fill({ x: o.x - 6, y: o.y, z: o.z }, { x: o.x + 6, y: o.y + 1, z: o.z }, "air");
    await h.run(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5}`);
    const walls = [new Vec3(o.x, o.y + 2, o.z), new Vec3(o.x, o.y, o.z - 1), new Vec3(o.x, o.y + 1, o.z + 1), new Vec3(o.x + 3, o.y, o.z - 1), new Vec3(o.x - 3, o.y + 1, o.z + 1)];
    await eventually(() => walls.every((w) => arena.bot.blockAt(w)?.name === "stone") && Math.abs(arena.bot.entity.position.z - (o.z + 0.5)) < 0.2, "the tunnel at the client, the bot in it", 8000);
    for (const [item, n] of [["furnace", 1], ["coal", 1], ["beef", 4], ["stone_pickaxe", 1]] as const) await h.give(item, n);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await sleep(30000);
    t.diagnostic(JSON.stringify(cookEvents(cursor)));
    assert.equal(count("furnace"), 1, "not placed");
    assert.equal(arena.bot.findBlock({ matching: arena.bot.registry.blocksByName.furnace.id, maxDistance: 8 }), null);
  });

  test("the program's mc.smelt takes over the furnace the body cooks in (the only one near)", { timeout: 90000 }, async (t) => {
    await h.setBlock(arena.at(3, 0, 0), "furnace");
    for (const [item, n] of [["coal", 3], ["beef", 4], ["raw_iron", 2]] as const) await h.give(item, n);
    arena.body.reflexes.start();
    await eventually(() => cookLoad(arena.bot) !== null, "the body's load in the furnace", 20000);
    await arena.body.reflexes.settled();
    const result = await arena.body.runProgram(`return await mc.smelt("raw_iron", 2);`, { timeoutMs: 60000 });
    t.diagnostic(JSON.stringify({ status: result.status, error: result.error, value: (result as unknown as { value?: unknown }).value }));
    assert.equal(result.status, "ok", JSON.stringify(result.error));
    assert.equal(count("iron_ingot"), 2);
    assert.equal(count("beef") + count("cooked_beef"), 4, "the body's beef back, raw or cooked");
  });

  test("a zombie near: nothing cooked until it is gone", { timeout: 90000 }, async () => {
    for (const [item, n] of [["furnace", 1], ["coal", 1], ["beef", 3], ["stone_pickaxe", 1]] as const) await h.give(item, n);
    const z = arena.at(-7, 0, 0);
    await h.run(`summon minecraft:zombie ${z.x + 0.5} ${z.y} ${z.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
    arena.body.reflexes.start();
    await sleep(8000);
    assert.equal(cookLoad(arena.bot), null);
    assert.equal(count("furnace"), 1);
    await h.run(`kill @e[type=minecraft:zombie,x=${z.x},y=${z.y},z=${z.z},distance=..3]`);
    await eventually(() => count("cooked_beef") === 3, "cooked once it is gone", 70000);
    void Vec3;
  });
});

// 6l: the station's drop. The coordinator's cook.itest runs on ef86661 failed one test in 3 of 5, each a different one,
// each time the furnace (or the table) not back in the inventory though the words said "dug back". Server lag
// reproduced with the server's own /tick rate: what mine() alone does with a furnace's drop, then digBack.
describe("the station's drop (6l)", () => {
  const near = (): Array<{ item: string | null; at: string; d: number }> =>
    Object.values(arena.bot.entities)
      .filter((e) => e.name === "item" && e.position.distanceTo(arena.bot.entity.position) <= 8)
      .map((e) => ({ item: (e as unknown as { getDroppedItem?: () => { name: string } | null }).getDroppedItem?.()?.name ?? null, at: `${e.position.x.toFixed(1)},${e.position.y.toFixed(1)},${e.position.z.toFixed(1)}`, d: Math.round(e.position.distanceTo(arena.bot.entity.position) * 10) / 10 }));

  test("under lag (the server at 10 and 6 ticks a second): mine() alone, then digBack: the furnace in the inventory before it says so", { timeout: 360000 }, async (t) => {
    const at = arena.at(1, 0, 0);
    const pos = new Vec3(at.x, at.y, at.z);
    await h.give("stone_pickaxe", 1);
    const plain: Array<Record<string, unknown>> = [];
    const backs: Array<Record<string, unknown>> = [];
    try {
      for (const rate of [10, 6]) {
        await h.run(`tick rate ${rate}`);
        for (let rep = 0; rep < 2; rep++) {
          await h.setBlock(at, "furnace");
          const had = count("furnace");
          const row: Record<string, unknown> = { rate, rep };
          try {
            const r = await mine(arena.body.context(), pos, { allowNoDrop: false });
            row.missedDrops = r.missedDrops ?? 0;
          } catch (error) {
            row.error = error instanceof Error ? error.message.slice(0, 120) : String(error);
          }
          row.carriedAtOnce = count("furnace") > had;
          row.itemsAtOnce = near();
          await sleep(3000);
          row.carriedAfter3s = count("furnace") > had;
          row.itemsAfter3s = near();
          plain.push(row);
          await eventually(() => near().length === 0 && h.nameAt(at) !== "furnace", "the drop gone", 20000).catch(() => undefined);
        }
        for (let rep = 0; rep < 2; rep++) {
          await h.setBlock(at, "furnace");
          const had = count("furnace");
          const t0 = Date.now();
          const row: Record<string, unknown> = { rate, rep };
          try {
            const r = await digBack(arena.body.context(), pos, "furnace");
            Object.assign(row, { ok: r.ok, words: r.words });
          } catch (error) {
            row.error = error instanceof Error ? error.message.slice(0, 120) : String(error);
          }
          Object.assign(row, { carried: count("furnace") > had, ms: Date.now() - t0 });
          backs.push(row);
          await eventually(() => near().length === 0, "the drop gone", 20000).catch(() => undefined);
        }
      }
    } finally {
      await h.run("tick rate 20");
      t.diagnostic(JSON.stringify({ plain, backs }));
    }
    for (const b of backs) if (b.ok !== undefined) assert.equal(b.carried, b.ok, `the words agree with the inventory: ${JSON.stringify(b)}`);
    for (const b of backs.filter((x) => x.rate === 10)) assert.equal(b.ok, true, JSON.stringify(b));
  });

  test("a drop of the body's own left lying: named in the COOKING line, taken up between programs when near and safe", { timeout: 90000 }, async (t) => {
    const p = arena.at(6, 0, 2);
    await h.run(`summon minecraft:item ${p.x + 0.5} ${p.y} ${p.z + 0.5} {Item:{id:"minecraft:furnace",count:1},PickupDelay:0s}`);
    await eventually(() => near().some((d) => d.item === "furnace"), "the furnace's drop at the client", 10000);
    noteDropped(arena.bot, "furnace", p);
    const line = observe(arena.bot).cooking ?? "";
    t.diagnostic(line);
    assert.match(line, /the furnace the body dug back lies at \(-?\d+, \d+, -?\d+\), not picked up yet; the body takes it up when near and safe/);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => count("furnace") === 1, "the furnace picked up", 40000);
    await arena.body.reflexes.settled();
    t.diagnostic(JSON.stringify(cookEvents(cursor)));
    assert.ok(cookEvents(cursor).some((e) => /picked up the furnace the body had dug back/.test(e)), JSON.stringify(cookEvents(cursor)));
    assert.doesNotMatch(observe(arena.bot).cooking ?? "", /lies at/);
  });
});
