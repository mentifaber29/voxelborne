// Round 7x on the server (docs/phases/7x.md): a furnace load left behind is fetched back once it is safe. The owner
// (2026-11-22): "Does a bot remember when it is smelting something and that is interrupted because it flees
// from a creeper or the like? ... Unless it is absolutely critical for its life, it should not just leave it behind but
// go and get it." z1y-s7 (line 0f61e3d, 35.65 min): the model's mc.smelt("raw_iron", 19, {fuel: "birch_planks"}) in the
// carried furnace, set down and loaded; a creeper at 5.8, the flight, the program cut; "smelted nothing in it, and left
// it standing (stopped; remembered)"; the bot never went back (3 ingots at 40.7 min).
//
// The site: a stone field 97 by 21 in the sky (x -12..84, z -10..10 of S), barrier walls, by day, natural spawning and
// mob griefing off (a blast takes no block). The bot in z1y-s7's kit: an iron chestplate, a shield, a stone sword, an
// iron pickaxe, the furnace carried, 19 raw iron and 23 birch planks, health 20 and food 20. Cases (SMELTBACK7X names
// them, a comma list; all by default):
//  1. "z1y": the model's smelt, a creeper summoned 6 off mid-smelt, the flight, the creeper gone (killed 2 s after the
//     cut): since 7x the bot goes back between programs, takes the ingots, the raw iron left and the fuel, and digs its
//     furnace back; on the line the furnace stays with the load in it.
//  2. "stays": the same, and 3 skeletons (no AI, in glass) put by the furnace before the creeper is gone: the bot does
//     not go back while they stand there and the load stays named; once they are gone it goes.
//  3. "near": the smelt cut by the program's time limit (no reflexes), the bot 10 blocks off, a program walking 30
//     further: the walk takes the load first (cook.ts packFirst) and goes on; on the line it walks off without it.
//  4. "far": the same 30 blocks off: the walk going away is cut and the load fetched back first.
//  5. "death": the bot killed mid-smelt: the load is the death's (the COOKING line says so), not fetched from the respawn.
// SMELTBACK7X_EXPECT=line asserts the line's behaviour instead (the furnace left with its load), for the A/B on a snapshot
// of the line (this file imports nothing of round 7x, so the same file runs there).
// Run with: npx tsx tools/coordinator/lockrun.ts 2 7x -- npx tsx --test --test-concurrency=1 src/body/smeltBack7x.itest.ts
import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { forgetCooking } from "./cook";
import { inventoryCount } from "./items";
import { observe } from "./observe";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.SMELTBACK7X ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const LINE = (process.env.SMELTBACK7X_EXPECT ?? "").trim() === "line";

let arena: Arena;
const h = arenaHelpers(() => arena);

/** The site's origin; the floor's top at S.y - 1. */
const S = { x: 6912, y: 140, z: 7424 };
const BOX = { x0: -12, x1: 84, z0: -10, z1: 10, h: 6 };
const at = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: S.x + x, y: S.y + y, z: S.z + z });

before(async () => {
  arena = await openArena("SmeltBackBot");
  await arena.cmd("gamerule spawn_mobs false");
  const griefing = await arena.cmd("gamerule mob_griefing false");
  if (!/set to|now/i.test(griefing)) await arena.cmd("gamerule mobGriefing false");
  await site();
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  const griefing = await arena?.cmd("gamerule mob_griefing true").catch(() => "");
  if (!/set to|now/i.test(griefing ?? "")) await arena?.cmd("gamerule mobGriefing true").catch(() => undefined);
  await clearSite().catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

afterEach(async () => {
  await stopAll();
});

beforeEach(async () => {
  await stopAll();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await arena.reset();
  forgetCooking(arena.bot);
  await killInSite();
  await fillRel([BOX.x0, 0, BOX.z0], [BOX.x1, BOX.h - 1, BOX.z1], "air");
  await fillRel([BOX.x0, -1, BOX.z0], [BOX.x1, -1, BOX.z1], "stone");
});

async function fillSite(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}
const fillRel = (lo: [number, number, number], hi: [number, number, number], block: string): Promise<void> => fillSite(at(...lo), at(...hi), `minecraft:${block}`);

async function site(): Promise<void> {
  const a = at(BOX.x0 - 1, 0, BOX.z0 - 1);
  const b = at(BOX.x1 + 1, 0, BOX.z1 + 1);
  await h.run(`forceload add ${a.x} ${a.z} ${b.x} ${b.z}`);
  await fillRel([BOX.x0 - 1, -2, BOX.z0 - 1], [BOX.x1 + 1, BOX.h, BOX.z1 + 1], "barrier outline");
  await fillRel([BOX.x0, 0, BOX.z0], [BOX.x1, BOX.h - 1, BOX.z1], "air");
  await fillRel([BOX.x0, -1, BOX.z0], [BOX.x1, -1, BOX.z1], "stone");
}

async function killInSite(): Promise<void> {
  const a = at(BOX.x0 - 1, -2, BOX.z0 - 1);
  const b = at(BOX.x1 + 1, BOX.h + 2, BOX.z1 + 1);
  const all = `@e[type=!minecraft:player,x=${a.x},y=${a.y},z=${a.z},dx=${b.x - a.x},dy=${b.y - a.y},dz=${b.z - a.z}]`;
  await h.run(`kill ${all}`).catch(() => undefined);
  await h.run(`kill ${all}`).catch(() => undefined);
}

async function clearSite(): Promise<void> {
  await killInSite();
  await fillRel([BOX.x0 - 1, -2, BOX.z0 - 1], [BOX.x1 + 1, BOX.h, BOX.z1 + 1], "air");
  const a = at(BOX.x0 - 1, 0, BOX.z0 - 1);
  const b = at(BOX.x1 + 1, 0, BOX.z1 + 1);
  await h.run(`forceload remove ${a.x} ${a.z} ${b.x} ${b.z}`).catch(() => undefined);
}

const count = (name: string): number => inventoryCount(arena.bot, name);
/** The kit's 19 iron as carried: raw, ingots, and what the body's early gear may make of the ingots at once (earlyGear.ts: the boots, the bucket, the leggings, the helmet). */
const iron = (): number => count("iron_ingot") + count("raw_iron") + 4 * count("iron_boots") + 3 * count("bucket") + 7 * count("iron_leggings") + 5 * count("iron_helmet");
const here = (): Vec3 => arena.bot.entity.position;
const rel = (p: { x: number; y: number; z: number }): string => `(${(p.x - S.x).toFixed(1)},${(p.y - S.y).toFixed(1)},${(p.z - S.z).toFixed(1)})`;
const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
const furnaceAt = (p: Vec3 | null): boolean => !!p && arena.bot.blockAt(p)?.name === "furnace";
const cooking = (): string => observe(arena.bot).cooking ?? "";

/** The bot at x on the field's middle line, in z1y-s7's kit, health 20 and food 20. */
async function kit(x: number): Promise<void> {
  const p = at(x, 0, 0);
  await h.run(`tp ${arena.bot.username} ${p.x + 0.5} ${p.y} ${p.z + 0.5} -90 0`);
  await eventually(() => Math.abs(here().x - (p.x + 0.5)) < 0.3 && Math.abs(here().z - (p.z + 0.5)) < 0.3 && arena.bot.entity.onGround && arena.bot.blockAt(new Vec3(p.x, p.y - 1, p.z))?.name === "stone", "the bot on the field", 10000);
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const [item, n] of [["stone_sword", 1], ["iron_pickaxe", 1], ["furnace", 1], ["raw_iron", 19], ["birch_planks", 23], ["cooked_beef", 3]] as Array<[string, number]>) await h.give(item, n);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield" && arena.bot.inventory.slots[6]?.name === "iron_chestplate", "the chestplate and the shield");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => arena.bot.health >= 20 && arena.bot.food >= 20, "health 20 and food 20", 8000);
}

/** The model's smelt as in z1y-s7, started (not awaited); resolves with the furnace's position once it is set down and loaded. */
async function smeltStarted(timeoutMs = 240000): Promise<{ program: ReturnType<Arena["body"]["runProgram"]>; furnace: Vec3 }> {
  const program = arena.body.runProgram(`await mc.smelt("raw_iron", 19, {fuel: "birch_planks"});\nreturn {inventory: mc.inventory(), health: mc.observe().health};`, { timeoutMs });
  let furnace: Vec3 | null = null;
  // The smelt holds the furnace's window open while it smelts, and the client's inventory takes the window's slots only
  // when it closes (mineflayer copyInventory): the raw iron is read in the window's input slot, not in the inventory.
  await eventually(() => {
    const window = arena.bot.currentWindow as unknown as { type?: string; slots?: Array<{ name: string; count: number } | null> } | null;
    const input = window?.slots?.[0];
    if (!input || input.name !== "raw_iron" || input.count < 15) return false;
    const id = arena.bot.registry.blocksByName.furnace.id;
    furnace = arena.bot.findBlock({ matching: id, maxDistance: 6 })?.position ?? null;
    return furnace !== null;
  }, "the carried furnace set down and the 19 raw iron in it", 30000);
  return { program, furnace: furnace as unknown as Vec3 };
}

/** Until the furnace has done `n` (the smelt's window's output slot), as z1y-s7's had about 2 at the cut. */
async function smelted(n: number, ms: number): Promise<void> {
  await eventually(() => ((arena.bot.currentWindow as unknown as { slots?: Array<{ count: number } | null> } | null)?.slots?.[2]?.count ?? 0) >= n, `${n} done in the furnace`, ms);
}

/** The mobs of a kind on the site gone without a drop (sent into the void under it): a drop would draw the bot there (the loot reflex). */
function gone(type: string): Promise<string> {
  return h.run(`execute as @e[type=minecraft:${type},x=${S.x + BOX.x0},y=${S.y - 2},z=${S.z + BOX.z0},dx=${BOX.x1 - BOX.x0},dy=${BOX.h + 4},dz=${BOX.z1 - BOX.z0}] at @s run tp @s ~ ~-300 ~`);
}

/** What a test leaves running: its program stopped (a smelt's window with it), the reflexes off, no window open. */
async function stopAll(): Promise<void> {
  arena.body.reflexes.stop();
  if (arena.body.busy) arena.body.interrupt("the test ended");
  await eventually(() => !arena.body.busy, "the program stopped", 20000).catch(() => undefined);
  await arena.body.reflexes.settled();
  const window = arena.bot.currentWindow;
  if (window) {
    try {
      arena.bot.closeWindow(window);
    } catch {
      // gone already
    }
  }
  await sleep(300);
}

/** The fetch back: within `ms` the furnace carried again and gone from its place, the 19 iron all carried; the bot's nearest approach to it. */
async function fetchedBack(furnace: Vec3, ms: number): Promise<{ ok: boolean; nearest: number; seconds: number }> {
  const t0 = Date.now();
  let nearest = Infinity;
  while (Date.now() - t0 < ms) {
    nearest = Math.min(nearest, here().distanceTo(furnace.offset(0.5, 0.5, 0.5)));
    if (count("furnace") === 1 && !furnaceAt(furnace) && iron() === 19) return { ok: true, nearest, seconds: (Date.now() - t0) / 1000 };
    await sleep(100);
  }
  return { ok: false, nearest, seconds: (Date.now() - t0) / 1000 };
}

/** What the test saw, printed whatever the outcome. */
function said(t: TestContext, what: Record<string, unknown>): void {
  t.diagnostic(JSON.stringify(what));
}

describe("a furnace load left behind (7x)", () => {
  test("z1y-s7: the model's smelt of 19 raw iron cut by the flight from a creeper; the creeper gone, the bot goes back for the ingots, the rest and its furnace", { skip: !want("z1y"), timeout: 240000 }, async (t) => {
    await kit(20);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const { program, furnace } = await smeltStarted();
    await smelted(2, 40000);
    const me = here();
    await h.run(`summon minecraft:creeper ${(me.x + 6).toFixed(2)} ${Math.floor(me.y)} ${me.z.toFixed(2)} {PersistenceRequired:1b}`);
    const result = await program;
    const cutAt = here().clone();
    // The flight, then the creeper gone (2 s after the cut, before it can blow).
    await sleep(2000);
    await gone("creeper");
    const fledTo = here().clone();
    const back = await fetchedBack(furnace, LINE ? 45000 : 90000);
    await arena.body.reflexes.settled();
    const lines = reflexLines(cursor);
    said(t, { result: { status: result.status, error: result.error?.message }, furnace: rel(furnace), cutAt: rel(cutAt), fledTo: rel(fledTo), fled: Math.round(fledTo.distanceTo(furnace)), back, iron: { ingot: count("iron_ingot"), raw: count("raw_iron") }, furnaceCarried: count("furnace"), standing: furnaceAt(furnace), cooking: cooking(), health: arena.bot.health, food: arena.bot.food, lines });
    assert.equal(result.status, "interrupted", "the program cut by a reflex");
    if (LINE) {
      assert.equal(back.ok, false, "the line: not fetched");
      assert.ok(furnaceAt(furnace), "the line: the furnace stands with the load");
      return;
    }
    assert.ok(lines.some((l) => /^station: mc\.smelt\("raw_iron"\): .*19 raw_iron left smelting in it \(\d+ done\): the body fetches them once it is safe/.test(l)), "the station's words name the load");
    assert.ok(lines.some((l) => !/^(cook|station):/.test(l) && /19 raw_iron left smelting in the furnace at \(-?\d+, -?\d+, -?\d+\); the body fetches them once it is safe/.test(l)), "the flight's outcome names the load");
    assert.ok(back.ok, `fetched back within 90 s: ${JSON.stringify(back)}`);
    assert.ok(back.nearest <= 5, `the bot went back to the furnace (nearest ${back.nearest.toFixed(1)})`);
    assert.ok(count("iron_ingot") + count("iron_boots") + count("bucket") >= 1, "ingots taken out");
    assert.ok(lines.some((l) => /^cook: .*back to the furnace at/.test(l)), "the cook reflex fetched it back");
  });

  test("a danger that stays: 3 skeletons by the furnace; the bot does not go back, the load stays named; once they are gone it goes", { skip: !want("stays"), timeout: 300000 }, async (t) => {
    await kit(20);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const { program, furnace } = await smeltStarted();
    await smelted(2, 40000);
    const me = here();
    await h.run(`summon minecraft:creeper ${(me.x + 6).toFixed(2)} ${Math.floor(me.y)} ${me.z.toFixed(2)} {PersistenceRequired:1b}`);
    const result = await program;
    await sleep(1500);
    await eventually(() => arena.body.reflexes.reacting === null, "the flight over", 20000).catch(() => undefined);
    // A long flight (z1y-s7's bot was 16 to 35 blocks off): the bot 28 blocks from the furnace, and beyond the furnace
    // three skeletons in glass cells 4 off it (34 from the bot: out of the cooking's own rule, a skeleton within 24 of a
    // bare bot), then the creeper gone. What keeps the bot off the load is the fetch back's rule (shooters by the station).
    const away = Math.sign(furnace.x + 0.5 - here().x) || 1;
    const cells = [-3, 0, 3].map((dz) => new Vec3(furnace.x + 4 * away, furnace.y, furnace.z + dz));
    // Glass walls, a stone roof: a skeleton under the open sky burns by day, NoAI or not.
    for (const c of cells) {
      await fillSite({ x: c.x - 1, y: c.y, z: c.z - 1 }, { x: c.x + 1, y: c.y + 1, z: c.z + 1 }, "minecraft:glass");
      await fillSite({ x: c.x - 1, y: c.y + 2, z: c.z - 1 }, { x: c.x + 1, y: c.y + 2, z: c.z + 1 }, "minecraft:stone");
      await fillSite({ x: c.x, y: c.y, z: c.z }, { x: c.x, y: c.y + 1, z: c.z }, "minecraft:air");
      // bows2 (docs/phases/bows2.md): armed as a real one and proven, the owner's question 84 (bows1 kept it bare: NoAI behind glass, it draws no bow; the fetch back's rule reads its kind).
      await summonArmed(h.run, `summon minecraft:skeleton ${c.x + 0.5} ${c.y} ${c.z + 0.5} {NoAI:1b,PersistenceRequired:1b,Silent:1b}`);
    }
    const far = { x: furnace.x - 28 * away, y: furnace.y, z: furnace.z };
    await h.run(`tp ${arena.bot.username} ${far.x + 0.5} ${far.y} ${far.z + 0.5}`);
    await gone("creeper");
    await eventually(() => Math.abs(here().x - (far.x + 0.5)) < 1 && arena.bot.entity.onGround, "the bot 28 off", 10000);
    const held = await fetchedBack(furnace, 30000);
    const line = cooking();
    const skeletons = Object.values(arena.bot.entities).filter((e) => e.name === "skeleton" && e.isValid !== false).length;
    said(t, { result: { status: result.status, error: result.error?.message }, furnace: rel(furnace), bot: rel(here()), held, standing: furnaceAt(furnace), skeletons, cooking: line, iron: iron(), lines: reflexLines(cursor) });
    assert.equal(skeletons, 3, "the three skeletons still stand there (the setup)");
    assert.equal(held.ok, false, "not fetched while the skeletons stand there");
    assert.ok(furnaceAt(furnace), "the furnace stands with the load");
    assert.ok(held.nearest > 20, `the bot did not go to it (nearest ${held.nearest.toFixed(1)})`);
    if (!LINE) assert.match(line, /left behind: 19 raw_iron \(smelting, about \d+ done\) in the furnace at .*the body fetches it once it is safe .*; not yet: 3 skeleton about \(the nearest \d+ blocks from the station\)/, "the load named, and why not yet");
    await gone("skeleton");
    const back = await fetchedBack(furnace, LINE ? 30000 : 90000);
    await arena.body.reflexes.settled();
    said(t, { back, iron: { ingot: count("iron_ingot"), raw: count("raw_iron") }, furnaceCarried: count("furnace"), lines: reflexLines(cursor).slice(-6) });
    if (LINE) {
      assert.equal(back.ok, false, "the line: never fetched");
      return;
    }
    assert.ok(back.ok, `fetched once they are gone: ${JSON.stringify(back)}`);
    assert.ok(back.nearest <= 5, "the bot went back to it");
  });

  /** The smelt cut by its program's time limit with no reflexes on (no flight), the bot then `off` blocks east of the furnace. */
  async function cutAndAway(off: number): Promise<Vec3> {
    await kit(10);
    const { program, furnace } = await smeltStarted(25000);
    const result = await program;
    assert.equal(result.status, "timeout", JSON.stringify(result.error));
    await sleep(500);
    assert.ok(furnaceAt(furnace), "the furnace left standing");
    const p = { x: furnace.x + off, y: furnace.y, z: furnace.z };
    await h.run(`tp ${arena.bot.username} ${p.x + 0.5} ${p.y} ${p.z + 0.5} -90 0`);
    await eventually(() => Math.abs(here().x - (p.x + 0.5)) < 0.3 && arena.bot.entity.onGround, "the bot off the furnace", 10000);
    await sleep(300);
    return furnace;
  }

  test("a program walking away with the load 10 blocks off: the walk takes the load first and goes on", { skip: !want("near"), timeout: 240000 }, async (t) => {
    const furnace = await cutAndAway(10);
    const cursor = arena.body.events.cursor();
    const goal = { x: furnace.x + 40, y: furnace.y, z: furnace.z };
    const result = await arena.body.runProgram(`return await mc.goTo(${JSON.stringify(goal)}, { range: 1, timeoutMs: 60000 });`, { timeoutMs: 90000 });
    const end = here().clone();
    said(t, { result: { status: result.status, error: result.error?.message }, furnace: rel(furnace), end: rel(end), iron: { ingot: count("iron_ingot"), raw: count("raw_iron") }, furnaceCarried: count("furnace"), standing: furnaceAt(furnace), lines: reflexLines(cursor), cooking: cooking() });
    assert.equal(result.status, "ok", "the walk not cut");
    assert.ok(end.distanceTo(new Vec3(goal.x + 0.5, goal.y, goal.z + 0.5)) <= 3, "the walk went on to its end");
    if (LINE) {
      assert.ok(furnaceAt(furnace), "the line: the furnace left with the load");
      return;
    }
    assert.equal(count("furnace"), 1, "the furnace taken");
    assert.ok(!furnaceAt(furnace), "none left standing");
    assert.equal(iron(), 19, "all the iron carried");
  });

  test("a program walking away with the load 30 blocks off: the walk going away is cut, the load fetched back first", { skip: !want("far"), timeout: 240000 }, async (t) => {
    const furnace = await cutAndAway(30);
    const cursor = arena.body.events.cursor();
    const goal = { x: furnace.x + 62, y: furnace.y, z: furnace.z };
    const program = arena.body.runProgram(`return await mc.goTo(${JSON.stringify(goal)}, { range: 1, timeoutMs: 60000 });`, { timeoutMs: 90000 });
    await eventually(() => arena.body.busy, "the program under way", 5000);
    arena.body.reflexes.start();
    const result = await program;
    const back = await fetchedBack(furnace, LINE ? 20000 : 90000);
    await arena.body.reflexes.settled();
    said(t, { result: { status: result.status, error: result.error?.message }, furnace: rel(furnace), bot: rel(here()), back, iron: { ingot: count("iron_ingot"), raw: count("raw_iron") }, furnaceCarried: count("furnace"), standing: furnaceAt(furnace), lines: reflexLines(cursor) });
    if (LINE) {
      assert.equal(result.status, "ok", "the line: the walk not cut");
      assert.equal(back.ok, false, "the line: the load left");
      return;
    }
    assert.equal(result.status, "interrupted", "the walk cut");
    assert.match(result.error?.message ?? "", /reflex cook: the walk goes away from 19 raw_iron left smelting/);
    assert.ok(back.ok, `fetched back first: ${JSON.stringify(back)}`);
    assert.ok(back.nearest <= 5, "the bot went back to it");
  });

  test("a death mid-smelt: the load is the death's, named so, not fetched from the respawn", { skip: !want("death"), timeout: 180000 }, async (t) => {
    await kit(20);
    arena.body.reflexes.start();
    const { program, furnace } = await smeltStarted();
    await sleep(3000);
    await arena.cmd("kill {bot}");
    const result = await program;
    await eventually(() => arena.bot.health > 0, "the respawn", 20000);
    await sleep(3000);
    const o = observe(arena.bot) as ReturnType<typeof observe> & { stationLoads?: Array<{ death: boolean; text: string }> };
    const back = await fetchedBack(furnace, 20000);
    said(t, { result: { status: result.status, error: result.error?.message }, furnace: rel(furnace), bot: rel(here()), cooking: o.cooking ?? "", stationLoads: o.stationLoads ?? null, back });
    assert.equal(back.ok, false, "not fetched from the respawn");
    if (LINE) return;
    assert.match(o.cooking ?? "", /left behind: 19 raw_iron \(smelting, about \d+ done\) in the furnace at .*left at your death: the body does not fetch it/);
    assert.equal(o.stationLoads?.[0]?.death, true);
  });
});
