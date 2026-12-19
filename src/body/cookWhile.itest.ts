// Server tests of round 6l: the body cooks while the bot does its other work (cook.ts): in a program's mc.wait,
// beside the model's mc.smelt, between programs where it stays, and packs up before a program's call takes the
// bot away (inside the call: the program is not interrupted). A smoker made of 8 cobblestone and 4 logs beyond
// the wood reserve; in a hole for the night the station in a niche dug in the wall.
// Run with: MC_SERVER=<n> tsx --test src/body/cookWhile.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { cookLoad, forgetCooking, sealedIn } from "./cook";
import { inventoryCount } from "./items";
import { nearbyEntities, observe } from "./observe";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const count = (name: string): number => inventoryCount(arena.bot, name);
const RAW = ["beef", "chicken", "cod", "porkchop", "mutton", "salmon", "rabbit"];
const COOKED = ["cooked_beef", "cooked_chicken", "cooked_cod", "cooked_porkchop", "cooked_mutton", "cooked_salmon", "cooked_rabbit"];
const raw = (): number => RAW.reduce((n, r) => n + count(r), 0);
const cooked = (): number => COOKED.reduce((n, r) => n + count(r), 0);
/** The cook events of a program's result and of the reflexes since `cursor`. */
const cookEvents = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" && e.name === "cook" ? [e.detail] : []));
/** Stations standing in the arena (none should be left). */
function stationsStanding(): Vec3[] {
  const ids = ["furnace", "smoker"].map((n) => arena.bot.registry.blocksByName[n].id);
  return arena.bot.findBlocks({ matching: ids, maxDistance: 32, count: 8 });
}
const run = async (code: string, timeoutMs = 120000): Promise<{ status: string; seconds: number; error?: unknown }> => {
  const t0 = Date.now();
  const r = await arena.body.runProgram(code, { timeoutMs });
  return { status: r.status, seconds: Math.round((Date.now() - t0) / 100) / 10, ...(r.error ? { error: r.error } : {}) };
};

before(async () => {
  arena = await openArena("CookWhileBot");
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

describe("the body cooks while the bot does its other work", () => {
  test("the brief's run: raw beef, chicken and cod with a furnace carried, programs that mine, wait and walk for some minutes: all cooked, the furnace back, no load left, no program interrupted", { timeout: 600000 }, async (t) => {
    const o = arena.origin;
    // Stone to mine at both ends of the arena, three blocks from where the bot stands there.
    for (const x of [-9, 9]) for (const dz of [-3, -2, 2, 3]) await h.setBlock(arena.at(x, 0, dz), "stone");
    for (const [item, n] of [["furnace", 1], ["coal", 3], ["beef", 4], ["chicken", 3], ["cod", 2], ["stone_pickaxe", 1]] as const) await h.give(item, n);
    await h.run(`tp {bot} ${o.x - 8.5} ${o.y} ${o.z + 0.5}`);
    await eventually(() => arena.bot.entity.position.x < o.x - 7, "the bot at the west end");
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    const t0 = Date.now();
    const mineAt = (x: number, dzs: number[]): string => dzs.map((dz) => `await mc.mine({ x: ${o.x + x}, y: ${o.y}, z: ${o.z + dz} });`).join("\n");
    const goTo = (x: number): string => `return await mc.goTo({ x: ${o.x + x}, y: ${o.y}, z: ${o.z} });`;
    const programs = [
      mineAt(-9, [-3, -2]),
      "await mc.wait(30000);",
      mineAt(-9, [2, 3]),
      goTo(8),
      mineAt(9, [-3, -2]),
      "await mc.wait(30000);",
      mineAt(9, [2, 3]),
      "await mc.wait(30000);",
      goTo(-8),
      "await mc.wait(30000);"
    ];
    const results: Array<{ code: string; status: string; seconds: number; raw: number; cooked: number; load: string | null }> = [];
    const step = async (code: string): Promise<void> => {
      const r = await run(code);
      results.push({ code: code.split("\n")[0].slice(0, 40), status: r.status, seconds: r.seconds, raw: raw(), cooked: cooked(), load: cookLoad(arena.bot) ? `${cookLoad(arena.bot)?.input} in the ${cookLoad(arena.bot)?.kind}` : null });
      // The model's turn between programs.
      await sleep(4000);
    };
    try {
      for (const code of programs) await step(code);
      // More waits until everything is cooked (a player would stand a minute more), at most four.
      for (let i = 0; i < 4 && (raw() > 0 || cookLoad(arena.bot)); i++) await step("await mc.wait(30000);");
      await arena.body.reflexes.settled();
    } finally {
      t.diagnostic(JSON.stringify({ seconds: Math.round((Date.now() - t0) / 1000), results }));
      t.diagnostic(JSON.stringify(cookEvents(cursor)));
    }
    assert.equal(raw(), 0, "all cooked");
    assert.equal(cooked(), 9);
    assert.equal(count("furnace"), 1, "the furnace back in the inventory");
    assert.equal(cookLoad(arena.bot), null, "no load left");
    assert.deepEqual(stationsStanding(), [], "no station left standing");
    assert.deepEqual(results.filter((r) => r.status !== "ok"), [], "no program interrupted");
    assert.ok(count("coal") >= 1, `coal burnt: ${3 - count("coal")}`);
  });

  test("a wait of 60 s: the load set up in it, some cooked by its end, the wait not much longer; the next walk away packs it first, not interrupted", { timeout: 240000 }, async (t) => {
    const o = arena.origin;
    for (const [item, n] of [["furnace", 1], ["coal", 2], ["beef", 4], ["chicken", 3], ["cod", 2], ["stone_pickaxe", 1]] as const) await h.give(item, n);
    await h.run(`tp {bot} ${o.x - 8.5} ${o.y} ${o.z + 0.5}`);
    await eventually(() => arena.bot.entity.position.x < o.x - 7, "the bot at the west end");
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    const wait = await run("await mc.wait(60000);");
    const inWait = { cooked: cooked(), raw: raw(), load: cookLoad(arena.bot) };
    await sleep(4000);
    const walk = await run(`return await mc.goTo({ x: ${o.x + 9}, y: ${o.y}, z: ${o.z} });`);
    await arena.body.reflexes.settled();
    t.diagnostic(JSON.stringify({ wait, inWait, walk, after: { cooked: cooked(), raw: raw(), furnace: count("furnace") }, events: cookEvents(cursor) }));
    assert.equal(wait.status, "ok");
    assert.ok(wait.seconds >= 59.5 && wait.seconds <= 63, `the wait took ${wait.seconds} s`);
    assert.ok(inWait.cooked >= 4, `${inWait.cooked} cooked in the wait`);
    assert.equal(walk.status, "ok", "the walk not interrupted");
    assert.ok(cookEvents(cursor).some((e) => /the program's goTo goes from the furnace .*: packed up first/.test(e)), JSON.stringify(cookEvents(cursor)));
    assert.equal(count("furnace"), 1, "packed before the walk");
    assert.equal(cooked() + raw(), 9, "nothing left in it");
    assert.deepEqual(stationsStanding(), []);
  });

  test("a smoker made of 8 cobblestone and 4 logs beyond the reserve: 6 beef cooked in a 45 s wait, the smoker packed in it", { timeout: 180000 }, async (t) => {
    for (const [item, n] of [["cobblestone", 8], ["oak_log", 12], ["coal", 1], ["crafting_table", 1], ["beef", 6], ["stone_pickaxe", 1]] as const) await h.give(item, n);
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    const wait = await run("await mc.wait(45000);");
    await arena.body.reflexes.settled();
    t.diagnostic(JSON.stringify({ wait, cooked: count("cooked_beef"), smoker: count("smoker"), logs: count("oak_log"), events: cookEvents(cursor) }));
    assert.equal(wait.status, "ok");
    assert.ok(wait.seconds <= 48, `the wait took ${wait.seconds} s`);
    assert.equal(count("cooked_beef"), 6, "all six in the smoker's 5 s an item");
    assert.equal(count("smoker"), 1, "the smoker carried after");
    assert.equal(count("crafting_table"), 1, "the table taken back");
    assert.equal(count("oak_log"), 8, "4 logs in the smoker, the reserve kept");
    assert.deepEqual(stationsStanding(), []);
  });

  test("the model's smelt of 4 raw iron: 6 beef cooked beside it in the carried smoker, never in the smelt's furnace", { timeout: 180000 }, async (t) => {
    await h.setBlock(arena.at(2, 0, 0), "furnace");
    for (const [item, n] of [["smoker", 1], ["coal", 3], ["raw_iron", 4], ["beef", 6], ["stone_pickaxe", 1]] as const) await h.give(item, n);
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    const smelt = await run(`return await mc.smelt("raw_iron", 4);`);
    const inSmelt = { iron: count("iron_ingot"), cooked: count("cooked_beef"), load: cookLoad(arena.bot) };
    await sleep(4000);
    const o = arena.origin;
    const walk = await run(`return await mc.goTo({ x: ${o.x - 10}, y: ${o.y}, z: ${o.z} });`);
    await arena.body.reflexes.settled();
    t.diagnostic(JSON.stringify({ smelt, inSmelt, walk, after: { cooked: count("cooked_beef"), raw: count("beef"), smoker: count("smoker") }, events: cookEvents(cursor) }));
    assert.equal(smelt.status, "ok", JSON.stringify(smelt.error));
    assert.equal(count("iron_ingot"), 4);
    assert.ok(inSmelt.cooked + (inSmelt.load ? 1 : 0) >= 1, "the beef in the smoker during the smelt");
    assert.equal(walk.status, "ok");
    assert.equal(count("cooked_beef"), 6, "all six cooked: 30 s in the smoker beside a 40 s smelt");
    assert.equal(count("smoker"), 1, "the smoker carried after");
    assert.equal(h.nameAt(arena.at(2, 0, 0)), "furnace", "the model's furnace left standing");
  });

  test("the model's own smelt of the porkchop the body has just put into the furnace near: the load taken back, the smelt ok, all cooked (n0 R078 at 42.7 min)", { timeout: 120000 }, async (t) => {
    await h.setBlock(arena.at(2, 0, 0), "furnace");
    for (const [item, n] of [["coal", 2], ["porkchop", 3]] as const) await h.give(item, n);
    // 10g: a load the body starts between programs is waited for to its end now (no smelt of the model's comes between):
    // the load here is put in during the model's wait (6l), the one a smelt can still meet.
    const waited = await arena.body.runProgram("await mc.wait(9000);", { timeoutMs: 20000 });
    assert.equal(waited.status, "ok");
    assert.ok(cookLoad(arena.bot) !== null, "the body's load in the furnace near");
    const cursor = arena.body.events.cursor();
    const r = await arena.body.runProgram(`return await mc.smelt("porkchop", 3);`, { timeoutMs: 90000 });
    await arena.body.reflexes.settled();
    t.diagnostic(JSON.stringify({ status: r.status, error: r.error, value: (r as unknown as { value?: unknown }).value, cooked: count("cooked_porkchop"), raw: count("porkchop"), events: cookEvents(cursor) }));
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.equal(count("cooked_porkchop"), 3);
    assert.equal(count("porkchop"), 0);
    assert.deepEqual((r as unknown as { value?: { smelted?: unknown } }).value?.smelted, { cooked_porkchop: 3 }, "the body's part counted as the smelt's");
    assert.equal(h.nameAt(arena.at(2, 0, 0)), "furnace", "not ours: left standing");
  });

  test("a hole for the night: no spot beside the bot, the furnace in a niche dug in the wall, a zombie 7 blocks off not stopping it, the hole sealed after", { timeout: 240000 }, async (t) => {
    const o = arena.origin;
    // A mound of stone 4 high in the arena's south-west, the bot in a 1x1 hole in it three deep with a block over its head.
    const lo = { x: o.x - 10, y: o.y, z: o.z - 10 };
    await h.fill(lo, { x: o.x - 4, y: o.y + 3, z: o.z - 4 }, "stone");
    const hole = { x: o.x - 7, y: o.y + 1, z: o.z - 7 };
    await h.fill(hole, { x: hole.x, y: hole.y + 1, z: hole.z }, "air");
    await h.run(`tp {bot} ${hole.x + 0.5} ${hole.y} ${hole.z + 0.5}`);
    await eventually(() => Math.abs(arena.bot.entity.position.x - (hole.x + 0.5)) < 0.3 && Math.abs(arena.bot.entity.position.z - (hole.z + 0.5)) < 0.3 && arena.bot.entity.onGround, "the bot in the hole");
    await eventually(() => arena.bot.blockAt(new Vec3(hole.x, hole.y + 2, hole.z))?.name === "stone" && arena.bot.blockAt(new Vec3(hole.x + 1, hole.y, hole.z))?.name === "stone", "the hole at the client");
    assert.equal(sealedIn(arena.bot), true, "sealed in");
    // A zombie 7 blocks off on the floor beside the mound (no AI: it stays): within the cooking's 10-block rule,
    // beyond the line's flight and fights (an unarmed bot runs from one within 6, through the wall too: the first run).
    await h.run(`summon minecraft:zombie ${hole.x + 7.5} ${o.y} ${hole.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
    await h.run("time set night");
    for (const [item, n] of [["furnace", 1], ["coal", 1], ["beef", 4], ["stone_pickaxe", 1], ["stone_sword", 1]] as const) await h.give(item, n);
    await eventually(() => nearbyEntities(arena.bot, { kind: "hostile", maxDistance: 10 }).some((e) => e.name === "zombie"), "the zombie within 10 at the client");
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    const wait = await run("await mc.wait(70000);");
    await arena.body.reflexes.settled();
    const p = arena.bot.entity.position;
    t.diagnostic(JSON.stringify({ wait, cooked: count("cooked_beef"), furnace: count("furnace"), at: { x: p.x, y: p.y, z: p.z }, events: cookEvents(cursor), line: observe(arena.bot).cooking ?? "" }));
    await h.run(`kill @e[type=minecraft:zombie,x=${hole.x + 7},y=${o.y},z=${hole.z},distance=..4]`);
    await h.run("time set day");
    assert.equal(wait.status, "ok");
    assert.equal(count("cooked_beef"), 4, "cooked in the hole");
    assert.equal(count("furnace"), 1, "the furnace back");
    assert.ok(Math.abs(p.x - (hole.x + 0.5)) < 0.5 && Math.abs(p.z - (hole.z + 0.5)) < 0.5 && Math.abs(p.y - hole.y) < 0.5, "still in the hole");
    assert.equal(arena.bot.blockAt(new Vec3(hole.x, hole.y + 2, hole.z))?.name, "stone", "the roof whole");
    assert.equal(sealedIn(arena.bot), true, "the hole sealed after");
  });
});
