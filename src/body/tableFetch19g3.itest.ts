// Round 19g3 on the server (docs/phases/19g3.md, tableKit.ts quiet): the quiet moment between programs fetches a table a cut left
// near before it makes the kit's table of planks. 19g2's open point 1: with 4 planks or more and no table carried, 19g's kit made a
// new table in the quiet moment before the next program's first call could fetch the left one (z20a-s1 at 106.35 and 317.84 min,
// z20d-s5 at 123.60, z20g-s8 at 101.86: 4 planks' worth each time, the left table 1.7 to 7.4 blocks off). The owner's word
// (2026-12-04): fetch the left one first, by 19g2's rules (within 16, no table carried, 7x's danger rule clear).
// The place: 19g2's (fixtures/sites/19g-z19a-s1-shaft, 19g's, read offline from a copy of server-data/world.z19a-s1-death's region
// file), laid where the death world had it, as it stood at 320.6 min. The bot on the shaft's floor at (15316.5, 26, 7140.5) with
// the run's craft things of 320.57 min and 4 birch planks more (24: the model's mc.craft("stick", 40) leaves 4), a table carried,
// a stone pickaxe (with the program's, two: no spare pickaxe wanted, the table the moment's only job, as 19g's kit arm), iron
// worn and a shield. Each rep: the model's program of 320.6 min as it wrote it, its take-back of the placed table cut by the
// drill as 313.96's defend cut its (19g2's drill): the table left standing at (15315, 27, 7140), none carried, 4 planks. Then the
// reflexes on and no program (the model thinking): the quiet moment's early gear, until a table is carried (at most 20 s). Then
// the next program (mc.wait(1000): 19g2's fetch would act before it).
// The arms (TABLE19G3 names them, a comma list; default all; TABLE19G3_REPS the reps of the main arms, default 4):
//   line     tableKitKnobs.quiet off (main: 19g2's fetch on): the moment makes a new table of the 4 planks.
//   fix      the knob on: the moment fetches the left table, the 4 planks kept.
//   hostile  a zombie (NoAI, silent) in a pocket 6 blocks from the table and 7 from the bot, out of sight (beyond the moment's own
//            6 for an armoured bot, within 7x's 8 of the station): the fix fetches nothing, the left table stands (line 2 reps,
//            fix TABLE19G3_REPS).
//   far      the sky arena, no armour: mc.craft("stone_pickaxe") sets the carried table down beside the bot (8, 8), the take-back
//            cut the same way, 4 planks carried; the bot then 24.8 blocks off (19g2's far place): the fix leaves it (beyond 16)
//            and the moment makes a new one (line 1 rep, fix TABLE19G3_REPS - 1).
//   near     the same, the bot 9 blocks off (19g2's near place): the fix walks to it and fetches it (line 1, fix 2 reps).
// Measured (one MEASURE line a rep): after the cut, the moment's early gear and station lines, its seconds, the tables carried and
// standing and the planks after it, the next program's station lines. Run with:
// npx tsx tools/coordinator/lockrun.ts <n> "19g3 quiet fetch" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/tableFetch19g3.itest.ts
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

const TAG = "[19g3]";
const ONLY = (process.env.TABLE19G3 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.TABLE19G3_REPS ?? 4);

/** Where the bot stood at 320.6 min (the shaft's floor), and the cell the model placed its table in. */
const FEET = { x: 15316.5, y: 26, z: 7140.5 };
const TABLE_CELL = { x: 15315, y: 27, z: 7140 };
/** 19g3's hostile: a pocket (two cells of the site's stone, opened) 6.3 from the table's middle and 7.3 from the feet, out of sight. */
const POCKET = { x: 15309, y: 27, z: 7138 };
const ZOMBIE_AT = { x: POCKET.x + 0.5, y: POCKET.y, z: POCKET.z + 0.5 };
/** The model's look round the feet at 320.23 min (the cells it read, "unseen" ones left out); 19g's drill. */
const LOOKED: Array<[number, number, number, string]> = [
  [15315, 26, 7140, "granite"], [15315, 27, 7139, "granite"], [15315, 27, 7140, "air"], [15315, 27, 7141, "diorite"], [15315, 28, 7140, "granite"],
  [15315, 28, 7141, "stone"], [15316, 26, 7139, "granite"], [15316, 26, 7140, "air"], [15316, 26, 7141, "stone"], [15316, 27, 7139, "air"],
  [15316, 27, 7140, "air"], [15316, 27, 7141, "air"], [15316, 28, 7139, "granite"], [15316, 28, 7140, "air"], [15316, 28, 7141, "air"],
  [15317, 26, 7140, "stone"], [15317, 27, 7139, "diorite"], [15317, 27, 7140, "air"], [15317, 27, 7141, "stone"], [15317, 28, 7140, "stone"],
  [15317, 28, 7141, "air"]
];

/** 19g's place as it stood at 320.6 min (tableKit19g.itest.ts atTheCrafts, as 19g2's drill). */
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

function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

const planks = (): number => Object.entries(carried()).reduce((n, [name, c]) => n + (/_planks$/.test(name) ? c : 0), 0);

function standing(within = 8): number {
  const id = arena.bot.registry.blocksByName.crafting_table.id;
  return arena.bot.findBlocks({ matching: id, maxDistance: within, count: 8 }).length;
}

function measure(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${name} ${rep} ${JSON.stringify(data)}`);
}

const stationLines = (out: ProgramResult): string[] => out.events.flatMap((e) => (e.type === "reflex" && e.name === "station" ? [e.detail] : []));

before(async () => {
  arena = await openArena("TableQuiet19g3");
  await cmd("difficulty easy");
  const bot = arena.bot;
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${FEET.x} ${SITE.kept.y1 + 60} ${FEET.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - FEET.x, bot.entity.position.z - FEET.z) < 1 && !!bot.blockAt(new Vec3(FEET.x + 6, FEET.y, FEET.z + 6)), "the bot over the place, its chunks in", 60000);
  await sleep(1500);
  await laySite(ow, SITE);
  await sleep(2000);
});

after(async () => {
  arena?.body.reflexes.stop();
  tableKitKnobs.quiet = true;
  tableKitKnobs.hold = true;
  await cmd(`execute at {bot} run kill @e[type=zombie,distance=..40]`).catch(() => undefined);
  await unloadSite(ow, SITE).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The place as at 320.6 min again (what the last rep changed), the bot on the shaft's floor, healed, the mobs and items gone. */
async function atThePlace(): Promise<void> {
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
  await eventually(() => standing() === 0, "no table standing in the shaft", 5000);
  await ow(`tp {bot} ${FEET.x} ${FEET.y} ${FEET.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(FEET.x, FEET.y, FEET.z)) < 0.6 && bot.entity.onGround, "the bot at its spot", 15000);
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  leftTablesOf(bot).length = 0;
}

/** z19a-s1's craft things at 320.57 min with 4 planks more (24), a table carried, a stone pickaxe, iron worn and a shield in the off hand. */
async function kit(): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "an empty inventory");
  const items: Array<[string, number]> = [["birch_planks", 24], ["stick", 5], ["cobblestone", 64], ["cobblestone", 64], ["stone_sword", 1], ["gravel", 21], ["granite", 7], ["dirt", 3], ["cooked_porkchop", 7], ["crafting_table", 1], ["stone_pickaxe", 1]];
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => carried().stone_pickaxe === 1 && (carried().birch_planks ?? 0) === 24 && (carried().cobblestone ?? 0) === 128 && (carried().cooked_porkchop ?? 0) === 7 && carried().crafting_table === 1, "the kit", 8000);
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
      if (!cut && bot.targetDigBlock?.name === "crafting_table") cut = arena.body.interrupt("reflex defend: zombie 3.4 blocks away (19g3's drill: the cut of z19a-s1 at 313.96 min)");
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
 * ended (the fetch's dig makes sure of its drop after the table is in: stopped sooner it would read as cut), at most `limitMs`,
 * then off. The reactions' and the station's lines, and the early gear's own seconds (its reaction_start to its reaction_end).
 */
async function quietMoment(limitMs = 20000): Promise<{ lines: string[]; seconds: number | null; waited: number }> {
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
  const t0 = Date.now();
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
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  const seconds = began !== null && ended !== null ? Math.round((ended - began) / 100) / 10 : null;
  return { lines, seconds, waited: Math.round((Date.now() - t0) / 100) / 10 };
}

/** The next program: its first call is no craft and no look (where 19g2's fetch acts). */
const NEXT_PROGRAM = "await mc.wait(1000);\nreturn mc.inventory();";

/** The model's program at 320.6 min, as it wrote it. */
const RUN_PROGRAM = [
  'await mc.craft("stick",40);',
  'const placed=await mc.place("crafting_table",{x:15315,y:27,z:7140});',
  'log("table placed",placed);',
  'const pick=await mc.craft("stone_pickaxe",1);',
  "return {pick,inventory:mc.inventory(),position:mc.observe().position};"
].join("\n");

const FETCHED = /^station: the crafting table a cut left standing at \(15315, 27, 7140\), \d+ blocks away: fetched it back \(no crafting table carried; the kit keeps one\) \(in the quiet moment between programs\)$/;

async function shaftCase(arm: "line" | "fix" | "hostile-line" | "hostile-fix", rep: number): Promise<Record<string, unknown>> {
  tableKitKnobs.quiet = arm === "fix" || arm === "hostile-fix";
  // 19g4 (docs/phases/19g4.md, tableKit.ts hold): with the knob on the moment makes no table and fetches with any planks; these
  // arms measure 19g3's moment (a make, or the fetch instead of it), so it is off here. 19g4's drill measures it on.
  tableKitKnobs.hold = false;
  await atThePlace();
  await kit();
  const first = await runCut(RUN_PROGRAM);
  const afterCut = { cut: first.cut, status: first.out.status, crafting_table: carried().crafting_table ?? 0, planks: planks(), standing: standing(), station: stationLines(first.out), noted: leftTablesOf(arena.bot).length };
  let danger: string | null = null;
  if (arm.startsWith("hostile")) {
    await ow(`fill ${POCKET.x} ${POCKET.y} ${POCKET.z} ${POCKET.x} ${POCKET.y + 1} ${POCKET.z} minecraft:air`);
    await ow(`summon minecraft:zombie ${ZOMBIE_AT.x} ${ZOMBIE_AT.y} ${ZOMBIE_AT.z} {NoAI:1b,Silent:1b,PersistenceRequired:1b}`);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "zombie" && e.position.distanceTo(new Vec3(ZOMBIE_AT.x, ZOMBIE_AT.y, ZOMBIE_AT.z)) < 1), "the zombie in its pocket", 8000);
    await sleep(300);
    danger = backUnsafe(arena.bot, { at: TABLE_CELL });
  }
  const moment = await quietMoment();
  const atMoment = { crafting_table: carried().crafting_table ?? 0, planks: planks(), standing: standing(), noted: leftTablesOf(arena.bot).length };
  const next = await arena.body.runProgram(NEXT_PROGRAM, { timeoutMs: 60000 });
  const zombie = Object.values(arena.bot.entities).some((e) => e.name === "zombie");
  await cmd(`execute at {bot} run kill @e[type=zombie,distance=..40]`).catch(() => undefined);
  const data = {
    afterCut,
    danger,
    moment: { ...moment, ...atMoment },
    next: { status: next.status, seconds: Math.round(next.durationMs / 100) / 10, station: stationLines(next) },
    crafting_table: carried().crafting_table ?? 0,
    planks: planks(),
    standing: standing(),
    zombieLived: zombie
  };
  measure(arm, rep, data);
  return data;
}

function cutAsDrilled(d: Record<string, any>): void {
  assert.equal(d.afterCut.cut, true, "the drill cut the take-back");
  assert.ok(d.afterCut.station.some((l: string) => /left it standing \(cut while digging it; remembered\) \(the program's end\)$/.test(l)), d.afterCut.station.join("\n"));
  assert.deepEqual([d.afterCut.crafting_table, d.afterCut.planks, d.afterCut.standing, d.afterCut.noted], [0, 4, 1, 1], "the table left standing, none carried, 4 planks");
}

for (const arm of ["line", "fix"] as const) {
  test(`${arm}: z19a-s1's program of 320.6 min with its take-back cut and 4 planks left, then the quiet moment before the next program`, { skip: !want(arm), timeout: REPS * 120000 + 60000 }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      const d = (await shaftCase(arm, rep)) as Record<string, any>;
      t.diagnostic(`${arm} ${rep} ${JSON.stringify(d)}`);
      cutAsDrilled(d);
      assert.equal(d.moment.crafting_table, 1, d.moment.lines.join("\n"));
      if (arm === "fix") {
        assert.equal(d.moment.lines.filter((l: string) => FETCHED.test(l)).length, 1, d.moment.lines.join("\n"));
        assert.ok(d.moment.lines.some((l: string) => /^early_gear: no crafting table carried, 4 planks: the crafting table a cut left standing at \(15315, 27, 7140\), 2 blocks away, fetched back instead of making a new one of 4 planks \(the kit's table\); the kit's crafting table: the one a cut left fetched back, carried \(4 planks kept\)/.test(l)), d.moment.lines.join("\n"));
        assert.deepEqual([d.moment.planks, d.moment.standing, d.moment.noted], [4, 0, 0], "fetched: the 4 planks kept, none standing, forgotten");
      } else {
        assert.ok(d.moment.lines.some((l: string) => /^early_gear: no crafting table carried, 4 planks: a crafting table made of 4 planks \(the kit's table\); made the kit's crafting table, carried \(0 planks left\)/.test(l)), d.moment.lines.join("\n"));
        assert.deepEqual([d.moment.planks, d.moment.standing], [0, 1], "made: the 4 planks spent, the left one stands");
      }
      assert.equal(d.next.status, "ok");
      assert.deepEqual(d.next.station, [], "a table carried: the next program fetches nothing");
    }
  });
}

test("hostile: a zombie by the left table (6 from it, 7 from the bot, out of sight): the moment fetches nothing, the left table stands", { skip: !want("hostile"), timeout: (REPS + 2) * 120000 + 60000 }, async (t) => {
  const arms: Array<["hostile-line" | "hostile-fix", number]> = [["hostile-line", 2], ["hostile-fix", REPS]];
  for (const [arm, reps] of arms) {
    for (let rep = 1; rep <= reps; rep++) {
      const d = (await shaftCase(arm, rep)) as Record<string, any>;
      t.diagnostic(`${arm} ${rep} ${JSON.stringify(d)}`);
      cutAsDrilled(d);
      assert.match(String(d.danger), /^zombie 6 blocks from the station$/, "7x's danger rule holds");
      assert.equal(d.zombieLived, true, "the reflexes left the zombie (not known: out of sight, silent)");
      assert.equal(d.moment.lines.filter((l: string) => /^station: the crafting table a cut left/.test(l)).length, 0, d.moment.lines.join("\n"));
      assert.equal(d.moment.standing, 1, "the left table stands");
      assert.ok(d.moment.lines.some((l: string) => /^early_gear: no crafting table carried, 4 planks: a crafting table made of 4 planks \(the kit's table\)/.test(l)), d.moment.lines.join("\n"));
    }
  }
});

/** The sky arena: the carried table set down for mc.craft("stone_pickaxe") at (8, 8), its take-back cut, 4 planks carried; the bot then at `to`. */
async function arenaCase(name: "near" | "far", fix: boolean, rep: number, to: [number, number]): Promise<Record<string, unknown>> {
  tableKitKnobs.quiet = fix;
  tableKitKnobs.hold = false; // 19g4: as in shaftCase
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  const bot = arena.bot;
  const start = arena.at(8, 0, 8);
  await ow(`tp {bot} ${start.x + 0.5} ${start.y} ${start.z + 0.5}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x + 0.5, start.y, start.z + 0.5)) < 0.6 && bot.entity.onGround, "the bot at the arena's corner", 15000);
  leftTablesOf(bot).length = 0;
  for (const [item, n] of [["crafting_table", 1], ["cobblestone", 3], ["stick", 2], ["oak_planks", 4]] as Array<[string, number]>) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => carried().crafting_table === 1 && carried().cobblestone === 3 && carried().stick === 2 && carried().oak_planks === 4, "the craft things", 8000);
  await sleep(400);
  const first = await runCut('const r = await mc.craft("stone_pickaxe"); return mc.inventory();');
  const id = bot.registry.blocksByName.crafting_table.id;
  const table = bot.findBlocks({ matching: id, maxDistance: 8, count: 2 })[0] ?? null;
  const afterCut = { cut: first.cut, crafting_table: carried().crafting_table ?? 0, planks: planks(), table: table ? { x: table.x, y: table.y, z: table.z } : null, station: stationLines(first.out), noted: leftTablesOf(bot).length };
  const there = arena.at(to[0], 0, to[1]);
  await ow(`tp {bot} ${there.x + 0.5} ${there.y} ${there.z + 0.5}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(there.x + 0.5, there.y, there.z + 0.5)) < 0.6 && bot.entity.onGround, "the bot moved off", 15000);
  await sleep(500);
  const distance = table ? Math.round(bot.entity.position.distanceTo(table.offset(0.5, 0.5, 0.5)) * 10) / 10 : null;
  const moment = await quietMoment();
  const data = { afterCut, distance, moment, crafting_table: carried().crafting_table ?? 0, planks: planks(), standing: standing(40) };
  measure(`${name}-${fix ? "fix" : "line"}`, rep, data);
  return data;
}

test("far and near: the sky arena, the bot 24.8 or 9 blocks from the table its cut take-back left, 4 planks carried: fetched within 16 (the fix), made beyond", { skip: !want("near") && !want("far"), timeout: 10 * 90000 + 60000 }, async (t) => {
  const arms: Array<["near" | "far", boolean, [number, number], number]> = [];
  if (want("far")) arms.push(["far", false, [-10, -10], 1], ["far", true, [-10, -10], Math.max(1, REPS - 1)]);
  if (want("near")) arms.push(["near", false, [-2, 8], 1], ["near", true, [-2, 8], 2]);
  for (const [name, fix, to, reps] of arms) {
    for (let rep = 1; rep <= reps; rep++) {
      const d = (await arenaCase(name, fix, rep, to)) as Record<string, any>;
      t.diagnostic(`${name} ${fix ? "fix" : "line"} ${rep} ${JSON.stringify(d)}`);
      assert.equal(d.afterCut.cut, true);
      assert.ok(d.afterCut.station.some((l: string) => /for 1 craft in a row: left it standing \(cut while digging it; remembered\) \(the program's end\)$/.test(l)), d.afterCut.station.join("\n"));
      assert.deepEqual([d.afterCut.crafting_table, d.afterCut.planks], [0, 4]);
      assert.equal(d.crafting_table, 1, d.moment.lines.join("\n"));
      if (name === "near" && fix) {
        assert.ok(d.distance > 8 && d.distance <= 16, String(d.distance));
        assert.equal(d.moment.lines.filter((l: string) => /blocks away: fetched it back \(no crafting table carried; the kit keeps one\) \(in the quiet moment between programs\)$/.test(l)).length, 1, d.moment.lines.join("\n"));
        assert.deepEqual([d.planks, d.standing], [4, 0]);
      } else {
        if (name === "far") assert.ok(d.distance > 16, String(d.distance));
        assert.equal(d.moment.lines.filter((l: string) => /^station: the crafting table a cut left/.test(l)).length, 0, d.moment.lines.join("\n"));
        assert.deepEqual([d.planks, d.standing], [0, 1]);
      }
    }
  }
});
