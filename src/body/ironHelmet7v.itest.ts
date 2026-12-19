// Round 7v on the server, the owner's word (2026-11-22): outside the Nether the bot makes itself an iron
// helmet as part of its gear and wears it; only in the Nether the golden one (piglins); in the overworld and the End
// an iron helmet. The quiet moment makes the iron helmet of 5 ingots over a golden one worn (ironBudget.ts,
// earlyGear.ts); mc.enterPortal and the body standing in a nether portal put the golden helmet carried on first
// (headGear.ts), so a golden helmet carried counts for the gate; on arrival in the overworld or the End the iron one
// goes back on at once (headGear.ts watchHead beside the reflexes).
// Run with: npx tsx tools/coordinator/lockrun.ts <n> 7v -- npx tsx --test --test-concurrency=1 src/body/ironHelmet7v.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test, type TestContext } from "node:test";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { inventoryCount } from "./items";
import { blockAt } from "./observe";
import { enterPortal } from "./portal";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { useOn } from "./use";
import { ironReserveKnobs } from "./ironReserve";

// 14s3: their kits carry no iron; they pin their rounds' cases, not the gate's reserve (netherGate14s3.itest.ts's).
ironReserveKnobs.gate = false;

let arena: Arena;
const h = arenaHelpers(() => arena);
const ctx = () => arena.body.context(new AbortController().signal);

before(async () => {
  arena = await openArena("IronHelmetBot");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

const dimension = (): string => normalizeDimension(arena.bot.game?.dimension);
const head = (): string | null => arena.bot.inventory.slots[5]?.name ?? null;
const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));

async function wear(pieces: Array<[slot: string, item: string]>): Promise<void> {
  for (const [slot, item] of pieces) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
}

/** The Nether's set but the head: iron worn there, the golden helmet carried (the owner's rule since 7v). */
async function kitIronHead(): Promise<void> {
  await wear([["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"]]);
  await h.give("golden_helmet");
  await h.give("stone_sword");
  await h.give("wooden_pickaxe");
  await h.give("shield");
  await h.give("bread", 32);
  await h.give("oak_boat");
  await eventually(() => head() === "iron_helmet" && arena.bot.inventory.slots[8]?.name === "iron_boots", "the armour worn");
}

/** An obsidian frame 4 wide and 5 high on the floor along x at z = 3 (nether.itest's), lit; the opening's bottom cell. */
async function litPortal(): Promise<Vec3Like> {
  await h.fill(arena.at(3, 0, 3), arena.at(6, 4, 3), "obsidian");
  await h.fill(arena.at(4, 1, 3), arena.at(5, 3, 3), "air");
  await eventually(() => h.nameAt(arena.at(6, 4, 3)) === "obsidian" && h.nameAt(arena.at(4, 2, 3)) === "air", "the frame");
  const opening = arena.at(4, 1, 3);
  await h.give("flint_and_steel");
  await useOn(ctx(), "flint_and_steel", opening);
  await eventually(() => h.nameAt(opening) === "nether_portal", "the portal lit");
  return opening;
}

/** Runs `body` with the reflexes on; they are stopped and settled after. */
async function withReflexes<T>(body: () => Promise<T>): Promise<T> {
  arena.body.reflexes.start();
  try {
    return await body();
  } finally {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
}

describe("the iron helmet outside the Nether (7v)", () => {
  test("5 iron ingots, the golden helmet and the other iron pieces worn, in the overworld, quiet: the iron helmet made and worn, the golden one carried", async (t: TestContext) => {
    await wear([["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]);
    for (const [item, n] of [["iron_ingot", 5], ["iron_pickaxe", 1], ["water_bucket", 1], ["stone_sword", 1], ["crafting_table", 1], ["cooked_beef", 8]] as Array<[string, number]>) await h.give(item, n);
    await eventually(() => head() === "golden_helmet" && arena.bot.inventory.slots[45]?.name === "shield", "the kit");
    const cursor = arena.body.events.cursor();
    const t0 = Date.now();
    await withReflexes(async () => {
      await eventually(() => head() === "iron_helmet", "the iron helmet on", 90000);
      await eventually(() => arena.body.reflexes.reacting === null, "the reaction over", 30000);
    });
    const lines = reflexLines(cursor).filter((l) => /^(early_gear|head)/.test(l));
    t.diagnostic(`after ${((Date.now() - t0) / 1000).toFixed(0)} s: head ${head()}; golden_helmet ${inventoryCount(arena.bot, "golden_helmet")}, iron_ingot ${inventoryCount(arena.bot, "iron_ingot")}\n  ${lines.join("\n  ")}`);
    assert.equal(head(), "iron_helmet");
    assert.equal(inventoryCount(arena.bot, "golden_helmet"), 1, "the golden one carried");
    assert.equal(inventoryCount(arena.bot, "iron_ingot"), 0);
    assert.ok(lines.some((l) => /^early_gear: .*made an iron_helmet of 5 iron ingots \(0 left\), worn/.test(l)), lines.join(" | "));
  });

  test("mc.enterPortal with the iron helmet worn and the golden one carried: the golden one put on, through, gold in the Nether; home with the reflexes on: the iron one on at once", async (t: TestContext) => {
    const opening = await litPortal();
    await kitIronHead();
    const there = await enterPortal(ctx());
    assert.equal(dimension(), "the_nether");
    assert.equal(there.to.dimension, "the_nether");
    assert.equal(head(), "golden_helmet", "gold in the Nether");
    assert.equal(inventoryCount(arena.bot, "iron_helmet"), 1, "the iron one carried");
    const cursor = arena.body.events.cursor();
    const back = await withReflexes(async () => {
      // A while in the Nether with the reflexes on: the head stays golden (the quiet moments and the watcher).
      await sleep(6000);
      const stayed = head();
      const home = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 60000 });
      await eventually(() => dimension() === "overworld" && head() === "iron_helmet", "the iron helmet on in the overworld", 20000).catch(() => undefined);
      return { stayed, home };
    });
    const lines = reflexLines(cursor).filter((l) => /^(early_gear|head)/.test(l));
    t.diagnostic(`portal at ${JSON.stringify(opening)}; in the Nether the head ${back.stayed}; home ${back.home.status}; head ${head()}\n  ${lines.join("\n  ")}`);
    assert.equal(back.stayed, "golden_helmet");
    assert.equal(back.home.status, "ok", JSON.stringify(back.home.error));
    assert.equal(dimension(), "overworld");
    assert.equal(head(), "iron_helmet", "iron in the overworld");
    assert.equal(inventoryCount(arena.bot, "golden_helmet"), 1, "the golden one carried");
    assert.ok(lines.some((l) => /^head: arrived in the overworld: the iron_helmet put on over the golden_helmet \(carried\)/.test(l)), lines.join(" | "));
  });

  test("walked into the portal (goTo, reflexes on) with the iron helmet worn and the golden one carried: the body puts the golden one on in the portal and goes through; home: iron again", async (t: TestContext) => {
    const opening = await litPortal();
    await kitIronHead();
    const cursor = arena.body.events.cursor();
    const out = await withReflexes(async () => {
      // Quiet in the overworld first: the iron helmet stays on (the golden one is not for here).
      await sleep(3000);
      const before = head();
      const walk = await arena.body.runProgram(`await mc.goTo(${JSON.stringify(opening)}, { range: 0 }); await mc.wait(7000); return mc.observe().dimension;`, { timeoutMs: 30000 });
      await eventually(() => dimension() === "the_nether", "in the Nether", 20000).catch(() => undefined);
      const inNether = { dimension: dimension(), head: head() };
      const home = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 60000 });
      await eventually(() => dimension() === "overworld" && head() === "iron_helmet", "the iron helmet on in the overworld", 20000).catch(() => undefined);
      return { before, walk, inNether, home };
    });
    const lines = reflexLines(cursor).filter((l) => /^(early_gear|head|out_of_portal)/.test(l));
    t.diagnostic(`before ${out.before}; walk ${out.walk.status} ${JSON.stringify(out.walk.value ?? out.walk.error)}; in the Nether ${JSON.stringify(out.inNether)}; home ${out.home.status}; head ${head()}\n  ${lines.join("\n  ")}`);
    assert.equal(out.before, "iron_helmet");
    assert.deepEqual(out.inNether, { dimension: "the_nether", head: "golden_helmet" });
    assert.ok(lines.some((l) => /^head: in a nether portal on the way into the Nether: the golden_helmet put on over the iron_helmet \(carried\)/.test(l)), lines.join(" | "));
    assert.ok(!lines.some((l) => l.startsWith("out_of_portal")), "the golden helmet carried counts: not stepped out");
    assert.equal(dimension(), "overworld");
    assert.equal(head(), "iron_helmet");
  });

  test("in the End with the golden helmet worn and an iron one carried (reflexes on): the iron one on", async (t: TestContext) => {
    // stronghold.itest's ring north of the bot, the last eye put in by the bot: the portal opens.
    const frames: Array<{ p: Vec3Like; facing: string }> = [];
    for (let dx = -1; dx <= 1; dx++) frames.push({ p: arena.at(dx, 0, -8), facing: "south" });
    for (let dz = -7; dz <= -5; dz++) frames.push({ p: arena.at(2, 0, dz), facing: "west" });
    for (let dx = 1; dx >= -1; dx--) frames.push({ p: arena.at(dx, 0, -4), facing: "north" });
    for (let dz = -5; dz >= -7; dz--) frames.push({ p: arena.at(-2, 0, dz), facing: "east" });
    await h.fill(arena.at(-1, -1, -7), arena.at(1, -1, -5), "lava");
    for (const [i, f] of frames.entries()) await h.setBlock(f.p, `end_portal_frame[facing=${f.facing},eye=${i < 11}]`);
    await eventually(() => blockAt(arena.bot, arena.at(0, -1, -6))?.name === "lava", "lava under the ring");
    await h.give("ender_eye", 1);
    await useOn(ctx(), "ender_eye", frames[11].p);
    const trip = await enterPortal(ctx());
    assert.equal(trip.to.dimension, "the_end");
    await wear([["armor.head", "golden_helmet"]]);
    await arena.cmd("give {bot} minecraft:iron_helmet 1");
    await arena.cmd("give {bot} minecraft:stone_sword 1");
    await eventually(() => head() === "golden_helmet" && inventoryCount(arena.bot, "iron_helmet") === 1, "gold on, iron carried");
    const cursor = arena.body.events.cursor();
    await withReflexes(async () => {
      await eventually(() => head() === "iron_helmet", "the iron helmet on in the End", 30000).catch(() => undefined);
      await eventually(() => arena.body.reflexes.reacting === null, "the reaction over", 20000).catch(() => undefined);
    });
    const lines = reflexLines(cursor).filter((l) => /^(early_gear|head)/.test(l));
    t.diagnostic(`in ${dimension()}: head ${head()}\n  ${lines.join("\n  ")}`);
    assert.equal(dimension(), "the_end");
    assert.equal(head(), "iron_helmet");
    assert.equal(inventoryCount(arena.bot, "golden_helmet"), 1);
  });
});
