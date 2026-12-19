// Round 19g2 on the server (docs/phases/19g2.md, tableKit.ts fetch): a table left by a cut is fetched, only with none carried.
// 19g's open point 1: 9i's take-back cut by a reflex (z19a-s1, the line e8efd24d, at 313.96 min: the defend reflex cut the dig of
// the table at the program's end, "left it standing (cut while digging it; remembered)") leaves the table standing and nothing goes
// back for it. The hole 19g left: a table carried, all the planks used (the owner's word allows it), then the last table left by a
// cut: z19a-s1's own program of 320.6 min in the stronghold search's shaft is that case when 19g's take-back of the placed table is
// cut. The owner's word (2026-12-04): fetch it when near (about 16 blocks) and no danger, only with no table carried.
// The place: fixtures/sites/19g-z19a-s1-shaft (19g's, read offline from a copy of server-data/world.z19a-s1-death's region file),
// laid where the death world had it, as it stood at 320.6 min (atTheCrafts, as 19g's drill). The bot on the shaft's floor at
// (15316.5, 26, 7140.5), the craft things of the run's 320.57 min (20 birch planks, 5 sticks, cobblestone, a table carried), iron
// worn and a shield; reflexes off (the arena's: the cut is the drill's own, below).
// Each rep: the model's program of 320.6 min as it wrote it (mc.craft("stick", 40) takes every plank, mc.place the table at
// (15315, 27, 7140), mc.craft("stone_pickaxe", 1) at it); 19g takes the placed table back at the program's end, and the drill cuts
// that dig as the defend reflex cut 313.96's (Body.interrupt once the bot digs the table): the table left standing, none carried,
// no planks. Then the next program (mc.wait(1000): its first call that is not a craft or a look), and the bot taken up to the sky
// arena, away from any table, and asked mc.craft("stone_pickaxe") (what the End asked of the kit when its pickaxe broke).
// The arms (TABLE19G2 names them, a comma list; default all; TABLE19G2_REPS the reps of each, default 4):
//   line     tableKitKnobs.fetch off (main: 19g's three parts on): the table stays.
//   fix      the fetch on, no table carried: fetched before the next program's mc.wait.
//   carried  the fetch on, a table given before the next program (the kit's one carried): the one left stands.
//   hostile  the fetch on, a zombie (NoAI) summoned at hand in the shaft before the next program: the one left stands.
//   near     the sky arena, no armour: mc.craft("stone_pickaxe") sets the carried table down beside the bot, the take-back at the
//            program's end cut the same way, the bot then 10 blocks off (as a flight leaves it): line and fix (TABLE19G2_REPS - 1).
//   far      the same, the bot 25 blocks off: the fix leaves it (beyond the owner's 16).
// Measured (one MEASURE line a rep): the cut program's station line, the tables carried and standing, the next program's station
// lines and seconds, the craft away. Run with:
// npx tsx tools/coordinator/lockrun.ts <n> "19g2 table fetch" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/tableFetch19g2.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { ProgramResult } from "./body";
import { leftTablesOf } from "./crafting";
import { tableKitKnobs } from "./tableKit";
import { openArena, type Arena } from "./testing/arena";
import { mapSite } from "./testing/fall12s";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";

const TAG = "[19g2]";
const ONLY = (process.env.TABLE19G2 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.TABLE19G2_REPS ?? 4);

/** Where the bot stood at 320.6 min (the shaft's floor), and the cell the model placed its table in. */
const FEET = { x: 15316.5, y: 26, z: 7140.5 };
const TABLE_CELL = { x: 15315, y: 27, z: 7140 };
/** A zombie at hand in the shaft (on the stone at (15316, 26, 7141), the air over it open): 19g2's hostile arm. */
const ZOMBIE_AT = { x: 15316.5, y: 27, z: 7141.5 };
/** The model's look round the feet at 320.23 min (the cells it read, "unseen" ones left out); 19g's drill. */
const LOOKED: Array<[number, number, number, string]> = [
  [15315, 26, 7140, "granite"], [15315, 27, 7139, "granite"], [15315, 27, 7140, "air"], [15315, 27, 7141, "diorite"], [15315, 28, 7140, "granite"],
  [15315, 28, 7141, "stone"], [15316, 26, 7139, "granite"], [15316, 26, 7140, "air"], [15316, 26, 7141, "stone"], [15316, 27, 7139, "air"],
  [15316, 27, 7140, "air"], [15316, 27, 7141, "air"], [15316, 28, 7139, "granite"], [15316, 28, 7140, "air"], [15316, 28, 7141, "air"],
  [15317, 26, 7140, "stone"], [15317, 27, 7139, "diorite"], [15317, 27, 7140, "air"], [15317, 27, 7141, "stone"], [15317, 28, 7140, "stone"],
  [15317, 28, 7141, "air"]
];

/** 19g's place as it stood at 320.6 min (tableKit19g.itest.ts atTheCrafts). */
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

function standing(within = 8): number {
  const id = arena.bot.registry.blocksByName.crafting_table.id;
  return arena.bot.findBlocks({ matching: id, maxDistance: within, count: 8 }).length;
}

function measure(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${name} ${rep} ${JSON.stringify(data)}`);
}

const stationLines = (out: ProgramResult): string[] => out.events.flatMap((e) => (e.type === "reflex" && e.name === "station" ? [e.detail] : []));

before(async () => {
  arena = await openArena("TableFetch19g2");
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
  tableKitKnobs.fetch = true;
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

/** z19a-s1's craft things at 320.57 min (and some of the shaft's spoil), a table carried, iron worn and a shield in the off hand. */
async function kit(): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "an empty inventory");
  const items: Array<[string, number]> = [["birch_planks", 20], ["stick", 5], ["cobblestone", 64], ["cobblestone", 64], ["stone_sword", 1], ["gravel", 21], ["granite", 7], ["dirt", 3], ["cooked_porkchop", 7], ["crafting_table", 1]];
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => (carried().birch_planks ?? 0) === 20 && (carried().cobblestone ?? 0) === 128 && (carried().cooked_porkchop ?? 0) === 7 && carried().crafting_table === 1, "the kit", 8000);
  for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await sleep(600);
}

/**
 * A program whose take-back of a crafting table is cut as a reflex cuts it (313.96 min's defend): Body.interrupt once the bot digs
 * a crafting table. Whether it was cut.
 */
async function runCut(code: string): Promise<{ out: ProgramResult; cut: boolean }> {
  const bot = arena.bot as unknown as { targetDigBlock?: { name: string } | null };
  let cut = false;
  let stop = false;
  const watch = (async (): Promise<void> => {
    while (!stop) {
      if (!cut && bot.targetDigBlock?.name === "crafting_table") cut = arena.body.interrupt("reflex defend: zombie 3.4 blocks away (19g2's drill: the cut of z19a-s1 at 313.96 min)");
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

/** The next program: its first call is no craft and no look (where 9i's take-back acts). */
const NEXT_PROGRAM = "await mc.wait(1000);\nreturn mc.inventory();";

/** The bot up in the sky arena, away from any table, the kit kept: mc.craft("stone_pickaxe") there (the End's need). */
async function craftAway(): Promise<{ status: string; error: string | null; carried: Record<string, number> }> {
  const bot = arena.bot;
  const o = arena.origin;
  await ow(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(o.x + 0.5, o.y, o.z + 0.5)) < 0.6 && bot.entity.onGround, "the bot in the arena", 15000);
  await sleep(500);
  const out = await arena.body.runProgram('const r = await mc.craft("stone_pickaxe"); return r;', { timeoutMs: 60000 });
  const c = carried();
  return { status: out.status, error: out.error ? `${out.error.code}: ${out.error.message}`.slice(0, 200) : null, carried: { crafting_table: c.crafting_table ?? 0, stone_pickaxe: c.stone_pickaxe ?? 0 } };
}

/** The model's program at 320.6 min, as it wrote it. */
const RUN_PROGRAM = [
  'await mc.craft("stick",40);',
  'const placed=await mc.place("crafting_table",{x:15315,y:27,z:7140});',
  'log("table placed",placed);',
  'const pick=await mc.craft("stone_pickaxe",1);',
  "return {pick,inventory:mc.inventory(),position:mc.observe().position};"
].join("\n");

type ShaftArm = "line" | "fix" | "carried" | "hostile";

async function shaftCase(arm: ShaftArm, rep: number): Promise<Record<string, unknown>> {
  tableKitKnobs.fetch = arm !== "line";
  await atThePlace();
  await kit();
  const first = await runCut(RUN_PROGRAM);
  const afterCut = { cut: first.cut, status: first.out.status, crafting_table: carried().crafting_table ?? 0, birch_planks: carried().birch_planks ?? 0, standing: standing(), station: stationLines(first.out), noted: leftTablesOf(arena.bot).length };
  if (arm === "carried") {
    await cmd("give {bot} minecraft:crafting_table 1");
    await eventually(() => carried().crafting_table === 1, "the kit's table given", 8000);
  }
  if (arm === "hostile") {
    await ow(`summon minecraft:zombie ${ZOMBIE_AT.x} ${ZOMBIE_AT.y} ${ZOMBIE_AT.z} {NoAI:1b,Silent:1b,PersistenceRequired:1b}`);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "zombie" && e.position.distanceTo(new Vec3(ZOMBIE_AT.x, ZOMBIE_AT.y, ZOMBIE_AT.z)) < 1), "the zombie at hand", 8000);
  }
  const next = await arena.body.runProgram(NEXT_PROGRAM, { timeoutMs: 60000 });
  const c = carried();
  const data = {
    afterCut,
    next: { status: next.status, error: next.error ? `${next.error.code}: ${next.error.message}`.slice(0, 200) : null, seconds: Math.round(next.durationMs / 100) / 10, station: stationLines(next) },
    crafting_table: c.crafting_table ?? 0,
    birch_planks: c.birch_planks ?? 0,
    standing: standing(),
    noted: leftTablesOf(arena.bot).length
  };
  await cmd(`execute at {bot} run kill @e[type=zombie,distance=..40]`).catch(() => undefined);
  const away = await craftAway();
  const all = { ...data, away };
  measure(arm, rep, all);
  return all;
}

for (const arm of ["line", "fix", "carried", "hostile"] as const) {
  test(`${arm}: z19a-s1's program of 320.6 min with its take-back cut, then the next program`, { skip: !want(arm), timeout: REPS * 150000 + 60000 }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      const d = (await shaftCase(arm, rep)) as Record<string, any>;
      t.diagnostic(`${arm} ${rep} ${JSON.stringify(d)}`);
      // The cut as 313.96's: the placed table left standing, none carried, every plank in sticks.
      assert.equal(d.afterCut.cut, true, "the drill cut the take-back");
      assert.ok(d.afterCut.station.some((l: string) => /left it standing \(cut while digging it; remembered\) \(the program's end\)$/.test(l)), d.afterCut.station.join("\n"));
      assert.deepEqual([d.afterCut.crafting_table, d.afterCut.birch_planks, d.afterCut.standing], [0, 0, 1]);
      assert.equal(d.next.status, "ok", String(d.next.error));
      const fetched = d.next.station.filter((l: string) => /^the crafting table a cut left standing at \(15315, 27, 7140\), \d+ blocks away: fetched it back \(no crafting table carried; the kit keeps one\) \(before mc\.wait\)$/.test(l));
      if (arm === "fix") {
        assert.equal(fetched.length, 1, d.next.station.join("\n"));
        assert.deepEqual([d.crafting_table, d.standing, d.noted], [1, 0, 0], "the fix: fetched, carried, forgotten");
        assert.equal(d.away.status, "ok", String(d.away.error));
        assert.deepEqual(d.away.carried, { crafting_table: 1, stone_pickaxe: 2 });
      } else {
        assert.deepEqual(d.next.station, [], "no fetch");
        assert.equal(d.standing, 1, "the table left stands");
        assert.equal(d.crafting_table, arm === "carried" ? 1 : 0);
        if (arm === "carried") assert.equal(d.away.status, "ok", String(d.away.error));
        else assert.notEqual(d.away.status, "ok", "no table and no planks: no pickaxe away from the place");
      }
    }
  });
}

/** The sky arena: the carried table set down for mc.craft("stone_pickaxe") at (8, 8), its take-back cut; the bot then at `to`. */
async function arenaCase(name: "near" | "far", fix: boolean, rep: number, to: [number, number]): Promise<Record<string, unknown>> {
  tableKitKnobs.fetch = fix;
  await arena.reset();
  const bot = arena.bot;
  const start = arena.at(8, 0, 8);
  await ow(`tp {bot} ${start.x + 0.5} ${start.y} ${start.z + 0.5}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x + 0.5, start.y, start.z + 0.5)) < 0.6 && bot.entity.onGround, "the bot at the arena's corner", 15000);
  leftTablesOf(bot).length = 0;
  for (const [item, n] of [["crafting_table", 1], ["cobblestone", 3], ["stick", 2]] as Array<[string, number]>) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => carried().crafting_table === 1 && carried().cobblestone === 3 && carried().stick === 2, "the craft things", 8000);
  await sleep(400);
  const first = await runCut('const r = await mc.craft("stone_pickaxe"); return mc.inventory();');
  const id = bot.registry.blocksByName.crafting_table.id;
  const table = bot.findBlocks({ matching: id, maxDistance: 8, count: 2 })[0] ?? null;
  const afterCut = { cut: first.cut, crafting_table: carried().crafting_table ?? 0, table: table ? { x: table.x, y: table.y, z: table.z } : null, station: stationLines(first.out), noted: leftTablesOf(bot).length };
  const there = arena.at(to[0], 0, to[1]);
  await ow(`tp {bot} ${there.x + 0.5} ${there.y} ${there.z + 0.5}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(there.x + 0.5, there.y, there.z + 0.5)) < 0.6 && bot.entity.onGround, "the bot moved off", 15000);
  await sleep(500);
  const distance = table ? Math.round(bot.entity.position.distanceTo(table.offset(0.5, 0.5, 0.5)) * 10) / 10 : null;
  const next = await arena.body.runProgram(NEXT_PROGRAM, { timeoutMs: 60000 });
  const c = carried();
  const data = { afterCut, distance, next: { status: next.status, seconds: Math.round(next.durationMs / 100) / 10, station: stationLines(next) }, crafting_table: c.crafting_table ?? 0, standing: standing(40) };
  measure(`${name}-${fix ? "fix" : "line"}`, rep, data);
  return data;
}

test("near and far: the sky arena, the bot 10 or 25 blocks from the table its cut take-back left: fetched within 16 (the fix), left beyond", { skip: !want("near") && !want("far"), timeout: 9 * 90000 + 60000 }, async (t) => {
  const reps = Math.max(1, REPS - 1);
  const arms: Array<["near" | "far", boolean, [number, number]]> = [];
  if (want("near")) arms.push(["near", false, [-2, 8]], ["near", true, [-2, 8]]);
  if (want("far")) arms.push(["far", true, [-10, -10]]);
  for (const [name, fix, to] of arms) {
    for (let rep = 1; rep <= reps; rep++) {
      const d = (await arenaCase(name, fix, rep, to)) as Record<string, any>;
      t.diagnostic(`${name} ${fix ? "fix" : "line"} ${rep} ${JSON.stringify(d)}`);
      assert.equal(d.afterCut.cut, true);
      assert.ok(d.afterCut.station.some((l: string) => /for 1 craft in a row: left it standing \(cut while digging it; remembered\) \(the program's end\)$/.test(l)), d.afterCut.station.join("\n"));
      assert.equal(d.afterCut.crafting_table, 0);
      if (name === "near" && fix) {
        assert.ok(d.distance > 8 && d.distance <= 16, String(d.distance));
        assert.equal(d.next.station.length, 1, d.next.station.join("\n"));
        assert.match(d.next.station[0], /blocks away: fetched it back \(no crafting table carried; the kit keeps one\) \(before mc\.wait\)$/);
        assert.deepEqual([d.crafting_table, d.standing], [1, 0]);
      } else {
        if (name === "far") assert.ok(d.distance > 16, String(d.distance));
        assert.deepEqual(d.next.station, []);
        assert.deepEqual([d.crafting_table, d.standing], [0, 1]);
      }
    }
  }
});
