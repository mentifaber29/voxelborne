// Round 19g4 on the server (docs/phases/19g4.md, tableKit.ts hold, spend, craft): the owner's word on 19g3's questions
// (2026-12-04): with no crafting table carried the body keeps 4 planks' worth of wood as it is, against every other use,
// "even when a model wants to use them", and makes no table of it ahead of time; it becomes a table only when a craft needs one and
// none is carried, standing near or fetchable. The line is 19g3 as merged (19g's make in the quiet moment, 19g3's fetch before it
// with 4 planks or more); the fix turns on tableKitKnobs.hold, spend and craft.
// The places: 19g's (fixtures/sites/19g-z19a-s1-shaft, read offline by 19g from a copy of server-data/world.z19a-s1-death's region
// file), laid where the death world had it, as it stood at 320.6 min (19g3's drill); and the sky arena (no armour).
// The arms (TABLE19G4 names them, a comma list; default all; TABLE19G4_REPS the fix's reps, default 3; the line's 2):
//   shaft0   the shaft, z19a-s1's program of 320.6 min with the run's 20 planks (its mc.craft("stick", 40) takes them all), the
//            take-back cut (19g2's drill): no planks, the table left 2 blocks off. Then the quiet moment (12 s at most), then the
//            next program (mc.wait: 19g2's fetch). Line: the moment does nothing (under 4 planks), the next program fetches it;
//            fix: the moment fetches it (19g3's question 2).
//   hostile  the shaft with 24 planks (4 left after the program), a zombie (NoAI, silent) in 19g3's pocket 6 from the table: the
//            first quiet moment (12 s), then the zombie gone and a second one, then the next program. Line: the first moment makes
//            a new table of the 4 planks (19g3's question 1), the left one stands; fix: no table made, the 4 planks kept, the left
//            one fetched once the zombie is gone.
//   far      the sky arena: mc.craft("stone_pickaxe") sets the carried table down at (8, 8), the take-back cut, 4 oak planks
//            carried; the bot then 24.8 off (19g3's far place); the quiet moment (10 s); then the program
//            mc.craft("stone_pickaxe") (3 cobblestone and 2 sticks given), a table needed; then the bot 2 blocks from the old
//            table, a quiet moment and the next program. Line: the moment makes a table, the craft uses it; fix: nothing in the
//            moment, the craft makes one of the 4 planks, the old one not taken again. Tables carried and standing counted.
//   farback  the same cut and far place, the quiet moment there (10 s), then the bot back 2 blocks from the old table with no
//            craft between and a second quiet moment, then the next program: the owner's case. Line: the first moment makes a
//            table, the old one stays (two); fix: nothing made, the old one fetched back, the 4 planks kept.
//   fetchcraft  the same cut, the bot then 13.5 off (beyond the craft's 12 to walk to a table, within 16), no quiet moment: the
//            program's mc.craft("stone_pickaxe"). Line: a new table made of the 4 planks, the left one stands; fix: the left one
//            fetched first, the planks kept. With a creeper (NoAI) 3 from the left table (7x's danger rule): the fix makes one
//            (19g3's question 1 at the craft).
//   mixed    the sky arena, no table anywhere, 2 oak and 2 birch planks, 3 cobblestone and 2 sticks: mc.craft("stone_pickaxe").
//            Line: needs_crafting_table (a table only of 4 planks of one kind); fix: one made of the mixed planks.
//   uses     the sky arena, no table, 4 oak planks, a furnace, a stone pickaxe, 1 raw iron: the model's own uses of the planks,
//            each from 4: mc.craft("stick", 4), mc.place("oak_planks", ...), mc.smelt("raw_iron", 1) (planks the only fuel).
// Measured (one MEASURE line a rep): the lines the model reads, the tables carried and standing, the planks.
// Run with:
// npx tsx tools/coordinator/lockrun.ts <n> "19g4 table" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/tableKit19g4.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { ProgramResult } from "./body";
import { backUnsafe } from "./cook";
import { leftTablesOf } from "./crafting";
import { tableKitKnobs } from "./tableKit";
import { openArena, type Arena } from "./testing/arena";
import { mapSite } from "./testing/fall12s";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";

const TAG = "[19g4]";
const ONLY = (process.env.TABLE19G4 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.TABLE19G4_REPS ?? 3);
const LINE_REPS = Number(process.env.TABLE19G4_LINE_REPS ?? 2);

/** Where the bot stood at 320.6 min (the shaft's floor), and the cell the model placed its table in. */
const FEET = { x: 15316.5, y: 26, z: 7140.5 };
const TABLE_CELL = { x: 15315, y: 27, z: 7140 };
/** 19g3's hostile pocket: two cells of the site's stone, opened, 6.3 from the table's middle and 7.3 from the feet, out of sight. */
const POCKET = { x: 15309, y: 27, z: 7138 };
const ZOMBIE_AT = { x: POCKET.x + 0.5, y: POCKET.y, z: POCKET.z + 0.5 };
/** The model's look round the feet at 320.23 min (19g's drill). */
const LOOKED: Array<[number, number, number, string]> = [
  [15315, 26, 7140, "granite"], [15315, 27, 7139, "granite"], [15315, 27, 7140, "air"], [15315, 27, 7141, "diorite"], [15315, 28, 7140, "granite"],
  [15315, 28, 7141, "stone"], [15316, 26, 7139, "granite"], [15316, 26, 7140, "air"], [15316, 26, 7141, "stone"], [15316, 27, 7139, "air"],
  [15316, 27, 7140, "air"], [15316, 27, 7141, "air"], [15316, 28, 7139, "granite"], [15316, 28, 7140, "air"], [15316, 28, 7141, "air"],
  [15317, 26, 7140, "stone"], [15317, 27, 7139, "diorite"], [15317, 27, 7140, "air"], [15317, 27, 7141, "stone"], [15317, 28, 7140, "stone"],
  [15317, 28, 7141, "air"]
];

/** 19g's place as it stood at 320.6 min (tableKit19g.itest.ts atTheCrafts, as 19g2's and 19g3's drills). */
function atTheCrafts(): ReturnType<typeof readSite> {
  const looked = new Map(LOOKED.map(([x, y, z, s]) => [`${x},${y},${z}`, `minecraft:${s}`]));
  return mapSite(readSite("19g-z19a-s1-shaft"), "19g-z19a-s1-shaft at 320.6 min", (p, s) => {
    const seen = looked.get(`${p.x},${p.y},${p.z}`);
    if (seen) return seen;
    if (p.x === TABLE_CELL.x && p.y === TABLE_CELL.y && p.z === TABLE_CELL.z) return "minecraft:air";
    const dugLater = p.y <= 26 && p.x >= 15314 && p.x <= 15320 && p.z >= 7138 && p.z <= 7144;
    if (dugLater && /^minecraft:(air|cave_air)$/.test(s)) return "minecraft:stone";
    return s;
  });
}

const SITE = atTheCrafts();
let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let siteLaid = false;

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

function measure(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${name} ${rep} ${JSON.stringify(data)}`);
}

const lines = (out: ProgramResult): string[] => out.events.flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));

/** The line: 19g3 as merged (19g4's three knobs off); the fix: on. */
function setArm(fix: boolean): void {
  tableKitKnobs.hold = fix;
  tableKitKnobs.spend = fix;
  tableKitKnobs.craft = fix;
}

before(async () => {
  arena = await openArena("TableHold19g4");
  await cmd("difficulty easy");
});

after(async () => {
  arena?.body.reflexes.stop();
  setArm(true);
  await cmd(`execute at {bot} run kill @e[type=zombie,distance=..40]`).catch(() => undefined);
  if (siteLaid) await unloadSite(ow, SITE).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function laidSite(): Promise<void> {
  if (siteLaid) return;
  const bot = arena.bot;
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${FEET.x} ${SITE.kept.y1 + 60} ${FEET.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - FEET.x, bot.entity.position.z - FEET.z) < 1 && !!bot.blockAt(new Vec3(FEET.x + 6, FEET.y, FEET.z + 6)), "the bot over the place, its chunks in", 60000);
  await sleep(1500);
  await laySite(ow, SITE);
  await sleep(2000);
  siteLaid = true;
}

/** The place as at 320.6 min again, the bot on the shaft's floor, healed, the mobs and items gone (19g3's drill). */
async function atThePlace(): Promise<void> {
  await laidSite();
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await cmd("time set day");
  await ow(`tp {bot} ${FEET.x} ${FEET.y} ${FEET.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(FEET.x, FEET.y, FEET.z)) < 0.8, "the bot on the shaft's floor", 15000);
  const K = SITE.kept;
  await eventually(() => [[K.x0, K.y0, K.z0], [K.x1, K.y1, K.z1], [K.x0, K.y1, K.z1], [K.x1, K.y0, K.z0]].every(([x, y, z]) => !!bot.blockAt(new Vec3(x, y, z))), "the box's chunks at the client", 15000);
  await sleep(500);
  for (const type of ["zombie", "skeleton", "creeper", "spider", "cave_spider", "enderman", "witch", "item"]) await cmd(`execute at {bot} run kill @e[type=${type},distance=..40]`).catch(() => undefined);
  await patchSite(ow, SITE, (p) => bot.blockAt(p), 3, 800);
  await eventually(() => tablesStanding(8) === 0, "no table standing in the shaft", 5000);
  await ow(`tp {bot} ${FEET.x} ${FEET.y} ${FEET.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(FEET.x, FEET.y, FEET.z)) < 0.6 && bot.entity.onGround, "the bot at its spot", 15000);
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  leftTablesOf(bot).length = 0;
}

/** z19a-s1's craft things at 320.57 min (`planksGiven` birch planks), a table carried, a stone pickaxe, iron worn and a shield. */
async function shaftKit(planksGiven: number): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "an empty inventory");
  const items: Array<[string, number]> = [["birch_planks", planksGiven], ["stick", 5], ["cobblestone", 64], ["cobblestone", 64], ["stone_sword", 1], ["gravel", 21], ["granite", 7], ["dirt", 3], ["cooked_porkchop", 7], ["crafting_table", 1], ["stone_pickaxe", 1]];
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => carried().stone_pickaxe === 1 && (carried().birch_planks ?? 0) === planksGiven && (carried().cobblestone ?? 0) === 128 && (carried().cooked_porkchop ?? 0) === 7 && carried().crafting_table === 1, "the kit", 8000);
  for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await sleep(600);
}

/** A program whose take-back of a crafting table is cut as a reflex cuts it (313.96 min's defend): 19g2's drill. */
async function runCut(code: string): Promise<{ out: ProgramResult; cut: boolean }> {
  const bot = arena.bot as unknown as { targetDigBlock?: { name: string } | null };
  let cut = false;
  let stop = false;
  const watch = (async (): Promise<void> => {
    while (!stop) {
      if (!cut && bot.targetDigBlock?.name === "crafting_table") cut = arena.body.interrupt("reflex defend: zombie 3.4 blocks away (19g4's drill: the cut of z19a-s1 at 313.96 min)");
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

/**
 * The quiet moment between programs: the reflexes on and no program, until a table is carried and the early gear's reaction has
 * ended, at most `limitMs`, then off (19g3's drill). The reactions' and the station's lines, the early gear's seconds.
 */
async function quietMoment(limitMs: number): Promise<{ lines: string[]; seconds: number | null }> {
  const bot = arena.bot as unknown as { on(e: string, f: (d: { name: string }) => void): void; removeListener(e: string, f: (d: { name: string }) => void): void };
  const cursor = arena.body.events.cursor();
  let began: number | null = null;
  let ended: number | null = null;
  const start = (d: { name: string }): void => {
    if (d.name === "early_gear" && began === null) began = Date.now();
  };
  const end = (d: { name: string }): void => {
    if (d.name === "early_gear" && began !== null && ended === null) ended = Date.now();
  };
  bot.on("reaction_start", start);
  bot.on("reaction_end", end);
  try {
    arena.body.reflexes.start();
    const until = Date.now() + limitMs;
    while (Date.now() < until && ((carried().crafting_table ?? 0) === 0 || (began !== null && ended === null))) await sleep(100);
    await sleep(500);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  } finally {
    bot.removeListener("reaction_start", start);
    bot.removeListener("reaction_end", end);
  }
  const said = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  return { lines: said, seconds: began !== null && ended !== null ? Math.round((ended - began) / 100) / 10 : null };
}

const NEXT_PROGRAM = "await mc.wait(1000);\nreturn mc.inventory();";

/** The model's program at 320.6 min, as it wrote it. */
const RUN_PROGRAM = [
  'await mc.craft("stick",40);',
  'const placed=await mc.place("crafting_table",{x:15315,y:27,z:7140});',
  'log("table placed",placed);',
  'const pick=await mc.craft("stone_pickaxe",1);',
  "return {pick,inventory:mc.inventory(),position:mc.observe().position};"
].join("\n");

const state = (within = 40): { carried: number; standing: number; planks: number } => ({ carried: carried().crafting_table ?? 0, standing: tablesStanding(within), planks: planks() });

async function shaftCase(name: "shaft0" | "hostile", fix: boolean, rep: number): Promise<Record<string, any>> {
  setArm(fix);
  await atThePlace();
  await shaftKit(name === "shaft0" ? 20 : 24);
  const first = await runCut(RUN_PROGRAM);
  const afterCut = { cut: first.cut, status: first.out.status, ...state(8), noted: leftTablesOf(arena.bot).length, lines: lines(first.out).filter((l) => /^station:/.test(l)) };
  let danger: string | null = null;
  if (name === "hostile") {
    await ow(`fill ${POCKET.x} ${POCKET.y} ${POCKET.z} ${POCKET.x} ${POCKET.y + 1} ${POCKET.z} minecraft:air`);
    await ow(`summon minecraft:zombie ${ZOMBIE_AT.x} ${ZOMBIE_AT.y} ${ZOMBIE_AT.z} {NoAI:1b,Silent:1b,PersistenceRequired:1b}`);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "zombie" && e.position.distanceTo(new Vec3(ZOMBIE_AT.x, ZOMBIE_AT.y, ZOMBIE_AT.z)) < 1), "the zombie in its pocket", 8000);
    await sleep(300);
    danger = backUnsafe(arena.bot, { at: TABLE_CELL });
  }
  const moment = await quietMoment(12000);
  const atMoment = state(8);
  let second: Record<string, unknown> | null = null;
  if (name === "hostile") {
    await cmd(`execute at {bot} run kill @e[type=zombie,distance=..40]`).catch(() => undefined);
    // Within 40 only: the client also knows zombies the dark spawns farther off (the probe's first try waited on one).
    await eventually(() => !Object.values(arena.bot.entities).some((e) => e.name === "zombie" && e.position.distanceTo(arena.bot.entity.position) < 40), "the zombie gone", 8000);
    await sleep(300);
    const dangerAfter = backUnsafe(arena.bot, { at: TABLE_CELL });
    const m2 = await quietMoment(12000);
    second = { dangerAfter, ...m2, ...state(8) };
  }
  const t0 = Date.now();
  const next = await arena.body.runProgram(NEXT_PROGRAM, { timeoutMs: 60000 });
  const data = { afterCut, danger, moment: { ...moment, ...atMoment }, second, next: { status: next.status, seconds: Math.round((Date.now() - t0) / 100) / 10, lines: lines(next) }, end: state(8) };
  measure(`${name}-${fix ? "fix" : "line"}`, rep, data);
  return data;
}

function cutAsDrilled(d: Record<string, any>, planksLeft: number): void {
  assert.equal(d.afterCut.cut, true, "the drill cut the take-back");
  assert.ok(d.afterCut.lines.some((l: string) => /left it standing \(cut while digging it; remembered\) \(the program's end\)$/.test(l)), d.afterCut.lines.join("\n"));
  assert.deepEqual([d.afterCut.carried, d.afterCut.planks, d.afterCut.standing, d.afterCut.noted], [0, planksLeft, 1, 1], "the table left standing, none carried");
}

const QUIET_FETCHED = /^station: the crafting table a cut left standing at \(15315, 27, 7140\), \d+ blocks away: fetched it back \(no crafting table carried; the kit keeps one\) \(in the quiet moment between programs\)$/;

test("shaft0: z19a-s1's program with all 20 planks used, the take-back cut: the quiet moment fetches the left table (the fix) with no planks; the line waits for the next program", { skip: !want("shaft0"), timeout: (REPS + LINE_REPS) * 120000 + 60000 }, async (t) => {
  for (const [fix, reps] of [[false, LINE_REPS], [true, REPS]] as const) {
    for (let rep = 1; rep <= reps; rep++) {
      const d = await shaftCase("shaft0", fix, rep);
      t.diagnostic(`shaft0 ${fix ? "fix" : "line"} ${rep} ${JSON.stringify(d)}`);
      cutAsDrilled(d, 0);
      if (fix) {
        assert.equal(d.moment.lines.filter((l: string) => QUIET_FETCHED.test(l)).length, 1, d.moment.lines.join("\n"));
        assert.deepEqual([d.moment.carried, d.moment.standing], [1, 0]);
        assert.deepEqual(d.next.lines.filter((l: string) => /^station:/.test(l)), []);
      } else {
        assert.deepEqual([d.moment.carried, d.moment.standing], [0, 1], d.moment.lines.join("\n"));
        assert.ok(d.next.lines.some((l: string) => /fetched it back \(no crafting table carried; the kit keeps one\) \(before mc\.wait\)$/.test(l)), d.next.lines.join("\n"));
      }
      assert.deepEqual([d.end.carried, d.end.standing], [1, 0], "one table, carried");
    }
  }
});

test("hostile: a zombie by the left table, 4 planks: the line makes a new table in the quiet moment; the fix keeps the planks and fetches the left one once the zombie is gone", { skip: !want("hostile"), timeout: (REPS + LINE_REPS) * 150000 + 60000 }, async (t) => {
  for (const [fix, reps] of [[false, LINE_REPS], [true, REPS]] as const) {
    for (let rep = 1; rep <= reps; rep++) {
      const d = await shaftCase("hostile", fix, rep);
      t.diagnostic(`hostile ${fix ? "fix" : "line"} ${rep} ${JSON.stringify(d)}`);
      cutAsDrilled(d, 4);
      assert.match(String(d.danger), /^zombie 6 blocks from the station$/, "7x's danger rule holds");
      if (fix) {
        assert.deepEqual([d.moment.carried, d.moment.standing, d.moment.planks], [0, 1, 4], `no table made: ${d.moment.lines.join("\n")}`);
        assert.equal(d.second.lines.filter((l: string) => QUIET_FETCHED.test(l)).length, 1, d.second.lines.join("\n"));
        assert.deepEqual([d.end.carried, d.end.standing, d.end.planks], [1, 0, 4]);
      } else {
        assert.ok(d.moment.lines.some((l: string) => /^early_gear: no crafting table carried, 4 planks: a crafting table made of 4 planks \(the kit's table\)/.test(l)), d.moment.lines.join("\n"));
        assert.deepEqual([d.end.carried, d.end.standing, d.end.planks], [1, 1, 0], "two tables: one carried, the left one standing");
      }
    }
  }
});

/** The sky arena: the carried table set down for mc.craft("stone_pickaxe") at (8, 8), its take-back cut, `left` planks carried; the bot then at `to`. */
async function arenaCut(left: Array<[string, number]>, to: [number, number]): Promise<{ afterCut: Record<string, unknown>; table: Vec3; distance: number }> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  await cmd("time set day");
  const bot = arena.bot;
  const start = arena.at(8, 0, 8);
  await ow(`tp {bot} ${start.x + 0.5} ${start.y} ${start.z + 0.5}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x + 0.5, start.y, start.z + 0.5)) < 0.6 && bot.entity.onGround, "the bot at the arena's corner", 15000);
  leftTablesOf(bot).length = 0;
  for (const [item, n] of [["crafting_table", 1], ["cobblestone", 3], ["stick", 2], ...left] as Array<[string, number]>) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => carried().crafting_table === 1 && carried().cobblestone === 3 && carried().stick === 2 && left.every(([n, c]) => carried()[n] === c), "the craft things", 8000);
  await sleep(400);
  const first = await runCut('const r = await mc.craft("stone_pickaxe"); return mc.inventory();');
  const id = bot.registry.blocksByName.crafting_table.id;
  const found = bot.findBlocks({ matching: id, maxDistance: 8, count: 2 })[0] ?? null;
  assert.ok(found, "the table left standing");
  const afterCut = { cut: first.cut, ...state(), noted: leftTablesOf(bot).length, lines: lines(first.out).filter((l) => /^station:/.test(l)) };
  const there = arena.at(to[0], 0, to[1]);
  await ow(`tp {bot} ${there.x + 0.5} ${there.y} ${there.z + 0.5}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(there.x + 0.5, there.y, there.z + 0.5)) < 0.6 && bot.entity.onGround, "the bot moved off", 15000);
  await sleep(500);
  const table = new Vec3(found.x, found.y, found.z);
  return { afterCut, table, distance: Math.round(bot.entity.position.distanceTo(table.offset(0.5, 0.5, 0.5)) * 10) / 10 };
}

async function give(items: Array<[string, number]>): Promise<void> {
  const before = carried();
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([n, c]) => (carried()[n] ?? 0) >= (before[n] ?? 0) + c), "given", 8000);
  await sleep(300);
}

const CRAFT_PICKAXE = 'const r = await mc.craft("stone_pickaxe"); return { r, inventory: mc.inventory() };';

test("far: the left table 24.8 off, 4 planks: the line makes a table in the quiet moment; the fix makes none until mc.craft needs one, of the 4 planks; back by the old one, no second table taken", { skip: !want("far"), timeout: (REPS + LINE_REPS) * 150000 + 60000 }, async (t) => {
  for (const [fix, reps] of [[false, LINE_REPS], [true, REPS]] as const) {
    for (let rep = 1; rep <= reps; rep++) {
      setArm(fix);
      const cut = await arenaCut([["oak_planks", 4]], [-10, -10]);
      const moment = await quietMoment(10000);
      const atMoment = state();
      await give([["cobblestone", 3], ["stick", 2]]);
      const craft = await arena.body.runProgram(CRAFT_PICKAXE, { timeoutMs: 60000 });
      const atCraft = state();
      // Back by the old table (2 blocks off), a quiet moment and the next program: is a second one taken?
      const bot = arena.bot;
      await ow(`tp {bot} ${cut.table.x + 0.5} ${cut.table.y} ${cut.table.z + 2.5}`);
      await eventually(() => bot.entity.onGround && bot.entity.position.distanceTo(new Vec3(cut.table.x + 0.5, cut.table.y, cut.table.z + 2.5)) < 0.6, "the bot by the old table", 15000);
      const back = await quietMoment(6000);
      const next = await arena.body.runProgram(NEXT_PROGRAM, { timeoutMs: 60000 });
      const d = { afterCut: cut.afterCut, distance: cut.distance, moment: { ...moment, ...atMoment }, craft: { status: craft.status, error: craft.error?.message ?? null, lines: lines(craft) }, atCraft, back: back.lines, next: lines(next), end: state() };
      measure(`far-${fix ? "fix" : "line"}`, rep, d);
      t.diagnostic(`far ${fix ? "fix" : "line"} ${rep} ${JSON.stringify(d)}`);
      assert.equal(cut.afterCut.cut, true);
      assert.ok(cut.distance > 16, String(cut.distance));
      assert.equal(craft.status, "ok", JSON.stringify(d.craft));
      if (fix) {
        assert.deepEqual([atMoment.carried, atMoment.planks], [0, 4], `nothing made in the moment: ${moment.lines.join("\n")}`);
        assert.ok(d.craft.lines.some((l: string) => /^station: mc\.craft\("stone_pickaxe"\): no crafting table near: made one of 4 oak_planks and set it down at/.test(l)), d.craft.lines.join("\n"));
      } else {
        assert.deepEqual([atMoment.carried, atMoment.planks], [1, 0], `made in the moment: ${moment.lines.join("\n")}`);
      }
      assert.deepEqual([atCraft.carried, atCraft.planks], [1, 0]);
      assert.deepEqual([d.end.carried, d.end.standing], [1, 1], "one carried; the old one stands (a table carried: not taken)");
    }
  }
});

test("farback: the left table 24.8 off, 4 planks, the quiet moment, then back by it with no craft between: the line made a second table; the fix fetches the old one, the planks kept", { skip: !want("farback"), timeout: (REPS + LINE_REPS) * 120000 + 60000 }, async (t) => {
  for (const [fix, reps] of [[false, LINE_REPS], [true, REPS]] as const) {
    for (let rep = 1; rep <= reps; rep++) {
      setArm(fix);
      const cut = await arenaCut([["oak_planks", 4]], [-10, -10]);
      const moment = await quietMoment(10000);
      const atMoment = state();
      const bot = arena.bot;
      await ow(`tp {bot} ${cut.table.x + 0.5} ${cut.table.y} ${cut.table.z + 2.5}`);
      await eventually(() => bot.entity.onGround && bot.entity.position.distanceTo(new Vec3(cut.table.x + 0.5, cut.table.y, cut.table.z + 2.5)) < 0.6, "the bot by the old table", 15000);
      await sleep(300);
      const back = await quietMoment(12000);
      const atBack = state();
      const next = await arena.body.runProgram(NEXT_PROGRAM, { timeoutMs: 60000 });
      const d = { afterCut: cut.afterCut, distance: cut.distance, moment: { ...moment, ...atMoment }, back: { ...back, ...atBack }, next: lines(next), end: state() };
      measure(`farback-${fix ? "fix" : "line"}`, rep, d);
      t.diagnostic(`farback ${fix ? "fix" : "line"} ${rep} ${JSON.stringify(d)}`);
      assert.equal(cut.afterCut.cut, true);
      assert.ok(cut.distance > 16, String(cut.distance));
      if (fix) {
        assert.deepEqual([atMoment.carried, atMoment.standing, atMoment.planks], [0, 1, 4], `nothing made far off: ${moment.lines.join("\n")}`);
        assert.equal(back.lines.filter((l: string) => /blocks away: fetched it back \(no crafting table carried; the kit keeps one\) \(in the quiet moment between programs\)$/.test(l)).length, 1, back.lines.join("\n"));
        assert.deepEqual([d.end.carried, d.end.standing, d.end.planks], [1, 0, 4], "one table, the old one, the planks kept");
      } else {
        assert.deepEqual([atMoment.carried, atMoment.planks], [1, 0], `made far off: ${moment.lines.join("\n")}`);
        assert.deepEqual([d.end.carried, d.end.standing, d.end.planks], [1, 1, 0], "two tables: the made one carried, the old one standing");
      }
    }
  }
});

test("fetchcraft: the left table 13.5 off (beyond the craft's walk, within 16), no quiet moment: the line's mc.craft makes a new table; the fix fetches the left one first; danger: the fix makes one", { skip: !want("fetchcraft"), timeout: (REPS + LINE_REPS + 2) * 120000 + 60000 }, async (t) => {
  const arms: Array<[string, boolean, number]> = [["line", false, LINE_REPS], ["fix", true, REPS], ["creeper-fix", true, 2]];
  for (const [name, fix, reps] of arms) {
    for (let rep = 1; rep <= reps; rep++) {
      setArm(fix);
      const cut = await arenaCut([["oak_planks", 4]], [-6, 8]);
      let danger: string | null = null;
      if (name === "creeper-fix") {
        await ow(`summon minecraft:creeper ${cut.table.x + 0.5} ${cut.table.y} ${cut.table.z + 3.5} {NoAI:1b,Silent:1b,PersistenceRequired:1b}`);
        await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "creeper"), "the creeper", 8000);
        await sleep(300);
        danger = backUnsafe(arena.bot, { at: cut.table });
      }
      await give([["cobblestone", 3], ["stick", 2]]);
      const t0 = Date.now();
      const craft = await arena.body.runProgram(CRAFT_PICKAXE, { timeoutMs: 60000 });
      const seconds = Math.round((Date.now() - t0) / 100) / 10;
      const d = { afterCut: cut.afterCut, distance: cut.distance, danger, craft: { status: craft.status, error: craft.error?.message ?? null, seconds, lines: lines(craft) }, end: state() };
      await cmd(`execute at {bot} run kill @e[type=creeper,distance=..40]`).catch(() => undefined);
      measure(`fetchcraft-${name}`, rep, d);
      t.diagnostic(`fetchcraft ${name} ${rep} ${JSON.stringify(d)}`);
      assert.equal(cut.afterCut.cut, true);
      assert.ok(cut.distance > 12 && cut.distance <= 16, String(cut.distance));
      assert.equal(craft.status, "ok", JSON.stringify(d.craft));
      if (name === "fix") {
        assert.ok(d.craft.lines.some((l: string) => /^station: the crafting table a cut left standing at .*: fetched it back \(no crafting table carried; the kit keeps one\) \(before mc\.craft\("stone_pickaxe"\) makes a new one\)$/.test(l)), d.craft.lines.join("\n"));
        assert.deepEqual([d.end.carried, d.end.standing, d.end.planks], [1, 0, 4], "the left one fetched, the planks kept");
      } else {
        if (name === "creeper-fix") assert.match(String(danger), /creeper/);
        assert.ok(d.craft.lines.some((l: string) => /no crafting table near: made one of 4 oak_planks and set it down at/.test(l)), d.craft.lines.join("\n"));
        assert.deepEqual([d.end.carried, d.end.standing, d.end.planks], [1, 1, 0], "a new one made, the left one stands");
      }
    }
  }
});

test("mixed: no table, 2 oak and 2 birch planks: the line's mc.craft(\"stone_pickaxe\") needs a crafting table; the fix makes one of the mixed planks", { skip: !want("mixed"), timeout: (REPS + LINE_REPS) * 90000 + 60000 }, async (t) => {
  for (const [fix, reps] of [[false, LINE_REPS], [true, Math.min(REPS, 2)]] as const) {
    for (let rep = 1; rep <= reps; rep++) {
      setArm(fix);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      await arena.reset();
      leftTablesOf(arena.bot).length = 0;
      await cmd("time set day");
      await give([["oak_planks", 2], ["birch_planks", 2], ["cobblestone", 3], ["stick", 2]]);
      const craft = await arena.body.runProgram(CRAFT_PICKAXE, { timeoutMs: 60000 });
      const d = { craft: { status: craft.status, error: craft.error?.message ?? null, lines: lines(craft) }, end: { ...state(), stone_pickaxe: carried().stone_pickaxe ?? 0 } };
      measure(`mixed-${fix ? "fix" : "line"}`, rep, d);
      t.diagnostic(`mixed ${fix ? "fix" : "line"} ${rep} ${JSON.stringify(d)}`);
      if (fix) {
        assert.equal(craft.status, "ok", JSON.stringify(d.craft));
        assert.ok(d.craft.lines.some((l: string) => /no crafting table near: made one of 2 birch_planks, 2 oak_planks and set it down at/.test(l)), d.craft.lines.join("\n"));
        assert.deepEqual([d.end.carried, d.end.standing, d.end.planks, d.end.stone_pickaxe], [1, 0, 0, 1]);
      } else {
        assert.equal(craft.status, "error");
        assert.match(String(d.craft.error), /needs a crafting table/);
        assert.deepEqual([d.end.carried, d.end.planks, d.end.stone_pickaxe], [0, 4, 0]);
      }
    }
  }
});

test("uses: no table, 4 oak planks: the model's mc.craft(\"stick\"), mc.place(\"oak_planks\") and mc.smelt with planks the only fuel: each refused (the fix), the line's place and smelt take them", { skip: !want("uses"), timeout: (REPS + LINE_REPS) * 3 * 60000 + 60000 }, async (t) => {
  const programs: Array<[string, (spot: { x: number; y: number; z: number }) => string]> = [
    ["sticks", () => 'return await mc.craft("stick", 4);'],
    ["place", (s) => `return await mc.place("oak_planks", {x:${s.x},y:${s.y},z:${s.z}});`],
    ["smelt", () => 'return await mc.smelt("raw_iron", 1);']
  ];
  for (const [fix, reps] of [[false, LINE_REPS], [true, Math.min(REPS, 2)]] as const) {
    for (let rep = 1; rep <= reps; rep++) {
      for (const [use, code] of programs) {
        setArm(fix);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        await arena.reset();
        leftTablesOf(arena.bot).length = 0;
        await cmd("time set day");
        await give([["oak_planks", 4], ["furnace", 1], ["stone_pickaxe", 1], ["raw_iron", 1], ["cobblestone", 16]]);
        const t0 = Date.now();
        const out = await arena.body.runProgram(code(arena.at(2, 0, 0)), { timeoutMs: 60000 });
        const d = { status: out.status, error: out.error?.message ?? null, seconds: Math.round((Date.now() - t0) / 100) / 10, end: { ...state(), iron_ingot: carried().iron_ingot ?? 0, stick: carried().stick ?? 0 } };
        measure(`uses-${use}-${fix ? "fix" : "line"}`, rep, d);
        t.diagnostic(`uses ${use} ${fix ? "fix" : "line"} ${rep} ${JSON.stringify(d)}`);
        assert.equal(d.end.carried, 0);
        if (use === "sticks" || fix) {
          assert.equal(out.status, "error", JSON.stringify(d));
          assert.equal(d.end.planks, 4, "the 4 planks kept");
          if (fix && use === "place") assert.match(String(d.error), /no oak_planks to place beyond the wood kept for a crafting table/);
          if (fix && use === "smelt") assert.match(String(d.error), /no fuel for 1 item\(s\).*kept as it is to make one when a craft needs a table/);
        } else {
          assert.equal(out.status, "ok", JSON.stringify(d));
          assert.equal(d.end.planks, 3, "the line: one plank taken");
        }
      }
    }
  }
});
