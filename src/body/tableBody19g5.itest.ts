// Round 19g5 on the server (docs/phases/19g5.md, tableKit.ts body): the owner's word on 19g4's open point 3 (2026-12-04,
// his question 77): the body's own crafts (the bed, the early gear's tiers, the gold pieces, the furnace, the boat and the
// like) fetch a table a cut left near (19g2's fetch: within 16, a short way, 7x's danger rule) before they make one of the
// reserve; in danger the make goes on (19g3's question 1); never for the air's door or another emergency's craft (life first).
// The line is 19g4 as merged (only the program's mc.craft fetches first); the fix turns on tableKitKnobs.body.
// The place: 19g4's fetchcraft (tableKit19g4.itest.ts): the sky arena (no mob spawns), the carried table set down for
// mc.craft("stone_pickaxe") at (8, 8) and its take-back cut, the table left standing; the bot then 13.5 off (beyond crafting.ts's
// 12 to walk to a table, within 16), the body's craft instead of the program's. The arms (TABLE19G5 names them, a comma list;
// default all; TABLE19G5_REPS each arm's reps, default 3):
//   shield   the early gear's first tier in a real quiet moment (the reflexes on, no program): 1 iron ingot, an iron pickaxe (the
//            shield's order: 1 ingot with one) and 10 oak planks (6 for the shield, 4 for a table: none near, none carried), so the
//            shield's craft needs a table; the first tier runs before the kit's table step (19g3's quiet fetch is the second
//            tier's: with no shield to make, the line's moment fetches the left table itself, the probe's first try). Line: a
//            table made of 4 planks, the left one stands; fix: the left one fetched first, the 4 planks kept. creeper-fix: a
//            creeper (NoAI) 3 from the left table (7x's danger rule, 17 from the bot): the fix makes one.
//   bed      the night's bed in the real `sleep` reaction (time 13000, BED_CARRY=always): 3 white wool, 7 oak planks (3 for the
//            bed, 4 for a table), full iron armour, a shield and a sword; nightBed.ts reads the left table as near (its own look,
//            16), so it makes none itself and the bed's craft (crafting.ts) meets the table question. Line: a table made of 4
//            planks; fix: the left one fetched first. poor-fix: the same with no armour worn (7x's "night at the surface in less
//            than full gear"): the fix makes one.
//   pickaxe  the early gear's stone pickaxe tier (makeEarlyGear with only that step, in the early_gear reaction's name: the
//            reflexes off), 3 cobblestone, 2 sticks, 4 oak planks: the brief's example, the tier met when the second tier's
//            table step did not fetch first. Line: a table made; fix: fetched; creeper-fix: made.
//   life     an emergency's craft (crafting.ts craftForLife, as doorAir.ts's door: 3 oak doors of 6 planks, 4 more for a table,
//            in the `surface` reaction's name): never fetched, line and fix alike make one at once.
// Measured (one MEASURE line a rep): the lines the body said, the danger read, the tables carried and standing, the planks.
// Run with:
// npx tsx tools/coordinator/lockrun.ts <n> "19g5 table body" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/tableBody19g5.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { ProgramResult } from "./body";
import { forgetCaution, thundering } from "./caution";
import { backUnsafe } from "./cook";
import { craftForLife, leftTablesOf } from "./crafting";
import { makeEarlyGear, type GearPlan } from "./earlyGear";
import { forgetBeds } from "./nightBed";
import { setReacting } from "./reacting";
import { tableKitKnobs } from "./tableKit";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const TAG = "[19g5]";
const ONLY = (process.env.TABLE19G5 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.TABLE19G5_REPS ?? 3);

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const bedCarryWas = process.env.BED_CARRY;

function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

const planks = (): number => Object.entries(carried()).reduce((n, [name, c]) => n + (/_planks$/.test(name) ? c : 0), 0);

function tablesStanding(within = 40): number {
  const id = arena.bot.registry.blocksByName.crafting_table.id;
  return arena.bot.findBlocks({ matching: id, maxDistance: within, count: 8 }).length;
}

const state = (): { carried: number; standing: number; planks: number } => ({ carried: carried().crafting_table ?? 0, standing: tablesStanding(), planks: planks() });

function measure(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${name} ${rep} ${JSON.stringify(data)}`);
}

const lines = (out: ProgramResult): string[] => out.events.flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));

/** The line: 19g4 as merged (the body's crafts make a table at once); the fix: tableKitKnobs.body on. */
function setArm(fix: boolean): void {
  tableKitKnobs.body = fix;
}

before(async () => {
  arena = await openArena("TableBody19g5");
  await cmd("difficulty easy");
  await cmd("gamerule spawn_mobs false");
  process.env.BED_CARRY = "always";
});

after(async () => {
  arena?.body.reflexes.stop();
  setArm(true);
  if (bedCarryWas === undefined) delete process.env.BED_CARRY;
  else process.env.BED_CARRY = bedCarryWas;
  if (arena) setReacting(arena.bot, null);
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** A program whose take-back of a crafting table is cut as a reflex cuts it (19g2's drill). */
async function runCut(code: string): Promise<{ out: ProgramResult; cut: boolean }> {
  const bot = arena.bot as unknown as { targetDigBlock?: { name: string } | null };
  let cut = false;
  let stop = false;
  const watch = (async (): Promise<void> => {
    while (!stop) {
      if (!cut && bot.targetDigBlock?.name === "crafting_table") cut = arena.body.interrupt("reflex defend: zombie 3.4 blocks away (19g5's drill: the cut of z19a-s1 at 313.96 min)");
      await sleep(20);
    }
  })();
  try {
    const out = await arena.body.runProgram(code, { timeoutMs: 90000 });
    return { out, cut };
  } finally {
    stop = true;
    await watch;
  }
}

/** 19g4's fetchcraft place: the carried table set down for mc.craft("stone_pickaxe") at (8, 8), its take-back cut, `left` carried; the bot then at (-6, 8), 13.5 off. */
async function arenaCut(left: Array<[string, number]>): Promise<{ afterCut: Record<string, unknown>; table: Vec3; distance: number }> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  await arena.reset();
  await cmd("time set day");
  const bot = arena.bot;
  forgetBeds(bot);
  const start = arena.at(8, 0, 8);
  await ow(`tp {bot} ${start.x + 0.5} ${start.y} ${start.z + 0.5}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x + 0.5, start.y, start.z + 0.5)) < 0.6 && bot.entity.onGround, "the bot at the arena's corner", 15000);
  leftTablesOf(bot).length = 0;
  const given: Array<[string, number]> = [["crafting_table", 1], ["cobblestone", 3], ["stick", 2], ...left];
  for (const [item, n] of given) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => carried().crafting_table === 1 && carried().cobblestone === 3 && carried().stick === 2 && left.every(([n, c]) => carried()[n] === c), "the craft things", 8000);
  await sleep(400);
  const first = await runCut('const r = await mc.craft("stone_pickaxe"); return mc.inventory();');
  const id = bot.registry.blocksByName.crafting_table.id;
  const found = bot.findBlocks({ matching: id, maxDistance: 8, count: 2 })[0] ?? null;
  assert.ok(found, "the table left standing");
  const afterCut = { cut: first.cut, ...state(), noted: leftTablesOf(bot).length };
  const there = arena.at(-6, 0, 8);
  await ow(`tp {bot} ${there.x + 0.5} ${there.y} ${there.z + 0.5}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(there.x + 0.5, there.y, there.z + 0.5)) < 0.6 && bot.entity.onGround, "the bot moved off", 15000);
  await sleep(500);
  const table = new Vec3(found.x, found.y, found.z);
  await dayAtTheClient();
  return { afterCut, table, distance: Math.round(bot.entity.position.distanceTo(table.offset(0.5, 0.5, 0.5)) * 10) / 10 };
}

/**
 * The day and clear weather set again and seen by the client, the care's cache dropped: the probe's second and third tries ran in
 * a thunderstorm on the server, which the care reads as night (caution.ts nightHour), so 7x's rule held and the arm-up came first.
 */
async function dayAtTheClient(): Promise<void> {
  await cmd("time set day");
  await cmd("weather clear");
  try {
    await eventually(() => (arena.bot.time.timeOfDay % 24000) < 11000 && !thundering(arena.bot), "the day and no thunder at the client", 20000);
  } catch (error) {
    const b = arena.bot as unknown as { isRaining?: boolean; thunderState?: number };
    throw new Error(`${error instanceof Error ? error.message : String(error)}: the client reads time ${arena.bot.time.timeOfDay}, raining ${b.isRaining}, thunder ${b.thunderState}; the server ${await cmd("time query daytime")}`);
  }
  forgetCaution(arena.bot);
}

async function give(items: Array<[string, number]>): Promise<void> {
  const before = carried();
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([n, c]) => (carried()[n] ?? 0) >= (before[n] ?? 0) + c), "given", 8000);
  await sleep(300);
}

/** A creeper (NoAI) 3 east of the left table, on its far side from the bot (17 off): 7x's danger rule holds, no reflex's. */
async function creeperBy(table: Vec3): Promise<string | null> {
  await ow(`summon minecraft:creeper ${table.x + 3.5} ${table.y} ${table.z + 0.5} {NoAI:1b,Silent:1b,PersistenceRequired:1b}`);
  await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "creeper"), "the creeper", 8000);
  await sleep(300);
  return backUnsafe(arena.bot, { at: table });
}

/** The reflexes on and no program until the reaction `name` has begun and ended (at most `limitMs`), then off: what was said. */
async function reflexesUntil(name: string, limitMs: number): Promise<{ lines: string[]; seconds: number | null }> {
  const bot = arena.bot as unknown as { on(e: string, f: (d: { name: string }) => void): void; removeListener(e: string, f: (d: { name: string }) => void): void };
  const cursor = arena.body.events.cursor();
  let began: number | null = null;
  let ended: number | null = null;
  const start = (d: { name: string }): void => {
    if (d.name === name && began === null) began = Date.now();
  };
  const end = (d: { name: string }): void => {
    if (d.name === name && began !== null && ended === null) ended = Date.now();
  };
  bot.on("reaction_start", start);
  bot.on("reaction_end", end);
  try {
    arena.body.reflexes.start();
    const until = Date.now() + limitMs;
    while (Date.now() < until && ended === null) await sleep(100);
    await sleep(300);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  } finally {
    bot.removeListener("reaction_start", start);
    bot.removeListener("reaction_end", end);
  }
  const said = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  return { lines: said, seconds: began !== null && ended !== null ? Math.round((ended - began) / 100) / 10 : null };
}

/** The body's own craft run in a reaction's name with the reflexes off (a direct call): what was said. */
async function inReaction<T>(name: string, run: () => Promise<T>): Promise<{ lines: string[]; result: T | null; error: string | null; seconds: number }> {
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  setReacting(arena.bot, name);
  let result: T | null = null;
  let error: string | null = null;
  try {
    result = await run();
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  } finally {
    setReacting(arena.bot, null);
  }
  const said = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  return { lines: said, result, error, seconds: Math.round((Date.now() - t0) / 100) / 10 };
}

const fetchedBefore = (when: string): RegExp => new RegExp(`^station: the crafting table a cut left standing at .*: fetched it back \\(no crafting table carried; the kit keeps one\\) \\(${when.replace(/[()]/g, "\\$&")}\\)$`);
const MADE = /no crafting table near: made one of 4 oak_planks and set it down at/;
const FETCHED = /fetched it back/;

function cutAsDrilled(cut: { afterCut: Record<string, unknown>; distance: number }): void {
  assert.equal(cut.afterCut.cut, true, "the drill cut the take-back");
  assert.equal(cut.afterCut.noted, 1, "the table noted as left by the cut");
  assert.ok(cut.distance > 12 && cut.distance <= 16, String(cut.distance));
}

test("shield: the early gear's first shield in a real quiet moment, the left table 13.5 off: the line makes a second table; the fix fetches the left one first; a creeper by it: the fix makes one", { skip: !want("shield"), timeout: REPS * 3 * 120000 + 60000 }, async (t) => {
  const arms: Array<[string, boolean]> = [["line", false], ["fix", true], ["creeper-fix", true]];
  for (const [name, fix] of arms) {
    for (let rep = 1; rep <= REPS; rep++) {
      setArm(fix);
      const cut = await arenaCut([["iron_ingot", 1], ["iron_pickaxe", 1], ["oak_planks", 10]]);
      const danger = name === "creeper-fix" ? await creeperBy(cut.table) : backUnsafe(arena.bot, { at: cut.table });
      const moment = await reflexesUntil("early_gear", 45000);
      const d = { afterCut: cut.afterCut, distance: cut.distance, danger, time: Math.round(arena.bot.time.timeOfDay % 24000), moment, end: { ...state(), shield: (carried().shield ?? 0) + (arena.bot.inventory.slots[45]?.name === "shield" ? 1 : 0), iron_ingot: carried().iron_ingot ?? 0 } };
      await ow(`kill @e[type=creeper,distance=..40]`).catch(() => undefined);
      measure(`shield-${name}`, rep, d);
      t.diagnostic(`shield ${name} ${rep} ${JSON.stringify(d)}`);
      cutAsDrilled(cut);
      assert.equal(d.end.shield, 1, `a shield made: ${moment.lines.join("\n")}`);
      if (name === "fix") {
        assert.equal(danger, null);
        assert.equal(moment.lines.filter((l) => fetchedBefore("before the body's shield craft in early_gear makes a new one").test(l)).length, 1, moment.lines.join("\n"));
        assert.deepEqual([d.end.carried, d.end.standing, d.end.planks], [1, 0, 4], "the left one fetched, the 4 planks kept");
      } else {
        if (name === "creeper-fix") assert.match(String(danger), /^creeper 3 blocks from the station$/);
        assert.ok(moment.lines.some((l) => MADE.test(l)), moment.lines.join("\n"));
        assert.ok(!moment.lines.some((l) => FETCHED.test(l)), moment.lines.join("\n"));
        assert.deepEqual([d.end.carried, d.end.standing, d.end.planks], [1, 1, 0], "a new one made, the left one stands");
      }
    }
  }
});

/** Full iron armour (unless `bare`), a shield in the off hand and a stone sword in the hand. */
async function nightGear(bare: boolean): Promise<void> {
  const slots: Array<[string, string]> = [["weapon.offhand", "shield"], ...(bare ? [] : ([["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"]] as Array<[string, string]>))];
  for (const [slot, item] of slots) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await give([["stone_sword", 1]]);
  const sword = arena.bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await arena.bot.equip(sword, "hand");
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield" && (bare || arena.bot.inventory.slots[6]?.name === "iron_chestplate"), "the gear on", 8000);
}

test("bed: the night's bed in the real sleep reaction, the left table 13.5 off: the line makes a second table; the fix fetches the left one first; no armour (night in poor gear): the fix makes one", { skip: !want("bed"), timeout: REPS * 3 * 150000 + 60000 }, async (t) => {
  const arms: Array<[string, boolean]> = [["line", false], ["fix", true], ["poor-fix", true]];
  for (const [name, fix] of arms) {
    for (let rep = 1; rep <= REPS; rep++) {
      setArm(fix);
      const cut = await arenaCut([["white_wool", 3], ["oak_planks", 7]]);
      await nightGear(name === "poor-fix");
      await cmd("time set 13000");
      await eventually(() => Math.abs((arena.bot.time.timeOfDay % 24000) - 13000) < 300 && !thundering(arena.bot), "the night at the client", 5000);
      forgetCaution(arena.bot);
      const danger = backUnsafe(arena.bot, { at: cut.table });
      const night = await reflexesUntil("sleep", 90000);
      const d = { afterCut: cut.afterCut, distance: cut.distance, danger, night, end: { ...state(), white_bed: carried().white_bed ?? 0, white_wool: carried().white_wool ?? 0, time: Math.round(arena.bot.time.timeOfDay % 24000) } };
      measure(`bed-${name}`, rep, d);
      t.diagnostic(`bed ${name} ${rep} ${JSON.stringify(d)}`);
      cutAsDrilled(cut);
      assert.ok(night.lines.some((l) => /^sleep: .*a white_bed/.test(l)), `the bed crafted: ${night.lines.join("\n")}`);
      assert.equal(d.end.white_wool, 0);
      if (name === "fix") {
        assert.equal(danger, null);
        assert.equal(night.lines.filter((l) => fetchedBefore("before the body's white_bed craft in sleep makes a new one").test(l)).length, 1, night.lines.join("\n"));
        assert.deepEqual([d.end.carried, d.end.standing, d.end.planks], [1, 0, 4], "the left one fetched, the 4 planks kept");
      } else {
        if (name === "poor-fix") assert.equal(danger, "night at the surface in less than full gear");
        assert.ok(night.lines.some((l) => MADE.test(l)), night.lines.join("\n"));
        assert.ok(!night.lines.some((l) => FETCHED.test(l)), night.lines.join("\n"));
        assert.deepEqual([d.end.carried, d.end.standing, d.end.planks], [1, 1, 0], "a new one made, the left one stands");
      }
      await cmd("time set day");
    }
  }
});

const PICKAXE_TIER: GearPlan = { wear: [], shield: null, leather: [], pickaxe: { item: "stone_pickaxe", sticks: false } };

test("pickaxe: the early gear's stone pickaxe tier in the early_gear reaction's name, the left table 13.5 off: the line makes a second table; the fix fetches the left one first; a creeper by it: the fix makes one", { skip: !want("pickaxe"), timeout: REPS * 3 * 90000 + 60000 }, async (t) => {
  const arms: Array<[string, boolean]> = [["line", false], ["fix", true], ["creeper-fix", true]];
  for (const [name, fix] of arms) {
    for (let rep = 1; rep <= REPS; rep++) {
      setArm(fix);
      const cut = await arenaCut([["oak_planks", 4]]);
      const danger = name === "creeper-fix" ? await creeperBy(cut.table) : backUnsafe(arena.bot, { at: cut.table });
      await give([["cobblestone", 3], ["stick", 2]]);
      const tier = await inReaction("early_gear", () => makeEarlyGear(arena.body.context(), PICKAXE_TIER));
      const d = { afterCut: cut.afterCut, distance: cut.distance, danger, tier, end: { ...state(), stone_pickaxe: carried().stone_pickaxe ?? 0 } };
      await ow(`kill @e[type=creeper,distance=..40]`).catch(() => undefined);
      measure(`pickaxe-${name}`, rep, d);
      t.diagnostic(`pickaxe ${name} ${rep} ${JSON.stringify(d)}`);
      cutAsDrilled(cut);
      assert.equal(tier.error, null);
      assert.match(String(tier.result), /made a spare stone_pickaxe/);
      assert.equal(d.end.stone_pickaxe, 2);
      if (name === "fix") {
        assert.equal(danger, null);
        assert.equal(tier.lines.filter((l) => fetchedBefore("before the body's stone_pickaxe craft in early_gear makes a new one").test(l)).length, 1, tier.lines.join("\n"));
        assert.deepEqual([d.end.carried, d.end.standing, d.end.planks], [1, 0, 4], "the left one fetched, the 4 planks kept");
      } else {
        if (name === "creeper-fix") assert.match(String(danger), /^creeper 3 blocks from the station$/);
        assert.ok(tier.lines.some((l) => MADE.test(l)), tier.lines.join("\n"));
        assert.ok(!tier.lines.some((l) => FETCHED.test(l)), tier.lines.join("\n"));
        assert.deepEqual([d.end.carried, d.end.standing, d.end.planks], [1, 1, 0], "a new one made, the left one stands");
      }
    }
  }
});

test("life: an emergency's craft (craftForLife, the air's door) with the left table 13.5 off: never fetched, line and fix make one at once", { skip: !want("life"), timeout: REPS * 2 * 90000 + 60000 }, async (t) => {
  const arms: Array<[string, boolean]> = [["line", false], ["fix", true]];
  for (const [name, fix] of arms) {
    for (let rep = 1; rep <= (name === "line" ? 1 : REPS); rep++) {
      setArm(fix);
      const cut = await arenaCut([["oak_planks", 10]]);
      const danger = backUnsafe(arena.bot, { at: cut.table });
      const door = await inReaction("surface", () => craftForLife(arena.body.context(), "oak_door", 1));
      const d = { afterCut: cut.afterCut, distance: cut.distance, danger, door, end: { ...state(), oak_door: carried().oak_door ?? 0 } };
      measure(`life-${name}`, rep, d);
      t.diagnostic(`life ${name} ${rep} ${JSON.stringify(d)}`);
      cutAsDrilled(cut);
      assert.equal(danger, null, "nothing holds the fetch: only life first does");
      assert.equal(door.error, null);
      assert.equal(d.end.oak_door, 3);
      assert.ok(door.lines.some((l) => MADE.test(l)), door.lines.join("\n"));
      assert.ok(!door.lines.some((l) => FETCHED.test(l)), door.lines.join("\n"));
      assert.deepEqual([d.end.carried, d.end.standing, d.end.planks], [1, 1, 0], "a new one made at once, the left one stands");
    }
  }
});
