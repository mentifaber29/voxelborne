// Round 19g6 on the server (docs/phases/19g6.md, tableKit.ts arm): the owner's word on 19g5's open point 3 (2026-12-05,
// his question 116): the arm-up (armUp.ts) sets a table of its own down for the sword when none stands within 16 and left it
// standing since 5i, noted nowhere. It takes that table back after the sword when no mob is near; with a mob near it leaves it
// (safety first) and notes it as left (19g2's book) for a later fetch.
// The line is 19g5 as merged (tableKitKnobs.arm off); the fix turns it on. The place: the sky arena (no mob spawns), the bot bare
// with 8 oak planks (sticks, a table and a wooden sword: none within 16, none carried) and no weapon, the reflexes on, no program.
// The arms (TABLE19G6 names them, a comma list; default all; TABLE19G6_REPS each arm's reps, default 3):
//   night  at night (14000) with no mob: the arm-up before a mob comes (reflexes.ts, "no weapon, night at the surface"). Line: the
//          table stands; fix: taken back.
//   gone   by day a zombie (NoAI) 5 off in front: the arm-up instead of a flight; the zombie killed as the arm-up begins (the mob gone
//          before the sword is made). Line: the table stands; fix: taken back.
//   near   the same zombie stays 5 off (a mob near after the sword). Line: the table stands, noted nowhere; fix: left standing
//          and noted (19g2's book). Then the zombie killed and a program `mc.wait(1000)`: the fix's table fetched before mc.wait
//          (19g2's fetch), the line's stands.
//   comes  at night with no mob, as night; a zombie (NoAI) set 8 off beyond the table as the fix's take-back begins to dig (the
//          line's at the arm-up's end, it digs nothing): the dig stopped, the table left standing and noted. Line: it stands,
//          noted nowhere.
// Measured (one MEASURE line a rep): the arm-up's words and time, the tables carried / standing / noted, memory's "placed"
// events of a crafting table, and for near the end after the program.
// Run with:
// npx tsx tools/coordinator/lockrun.ts <n> "19g6 arm table" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/tableArm19g6.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { forgetCaution, thundering } from "./caution";
import { leftTablesOf } from "./crafting";
import { setReacting } from "./reacting";
import { tableKitKnobs } from "./tableKit";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const TAG = "[19g6]";
const ONLY = (process.env.TABLE19G6 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.TABLE19G6_REPS ?? 3);

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

function tablesStanding(within = 20): Vec3[] {
  const id = arena.bot.registry.blocksByName.crafting_table.id;
  return arena.bot.findBlocks({ matching: id, maxDistance: within, count: 8 });
}

const state = (): { carried: number; standing: number; noted: number } => ({ carried: carried().crafting_table ?? 0, standing: tablesStanding().length, noted: leftTablesOf(arena.bot).length });

function measure(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${name} ${rep} ${JSON.stringify(data)}`);
}

/** The line: 19g5 as merged (the arm-up's table left standing, noted nowhere); the fix: tableKitKnobs.arm on. */
function setArm(fix: boolean): void {
  tableKitKnobs.arm = fix;
}

before(async () => {
  arena = await openArena("TableArm19g6");
  await cmd("difficulty easy");
  await cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  setArm(true);
  if (arena) setReacting(arena.bot, null);
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The day (or `night`'s time) and clear weather set and seen by the client, the care's cache dropped (19g5's dayAtTheClient). */
async function timeAtTheClient(time: number): Promise<void> {
  await cmd(`time set ${time}`);
  await cmd("weather clear");
  await eventually(() => Math.abs((arena.bot.time.timeOfDay % 24000) - time) < 400 && !thundering(arena.bot), `time ${time} and no thunder at the client`, 20000);
  forgetCaution(arena.bot);
}

/** 5 south of the bot, in front of it (the arena faces it south): seen, so known (mobKnown.ts). */
const zombieAt = (): { x: number; y: number; z: number } => arena.at(0, 0, 5);
const living = (): number => Object.values(arena.bot.entities).filter((e) => e.name === "zombie" && (e as { health?: number }).health !== 0 && e.position && e.position.distanceTo(arena.bot.entity.position) < 30).length;
const killZombies = (): Promise<string> => ow(`kill @e[type=minecraft:zombie,x=${arena.origin.x},y=${arena.origin.y},z=${arena.origin.z},distance=..30]`);

/** A fresh rep: the arena reset, the bot bare with 8 oak planks, no table anywhere, nothing noted; `zombie`: one (NoAI) 5 off in front. */
async function setUp(time: number, zombie: boolean): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  await arena.reset();
  leftTablesOf(arena.bot).length = 0;
  await cmd("give {bot} minecraft:oak_planks 8");
  await eventually(() => carried().oak_planks === 8, "the planks", 8000);
  await timeAtTheClient(time);
  if (zombie) {
    const z = zombieAt();
    await ow(`summon minecraft:zombie ${z.x + 0.5} ${z.y} ${z.z + 0.5} {NoAI:1b,PersistenceRequired:1b,active_effects:[{id:"minecraft:fire_resistance",duration:100000,amplifier:0}]}`);
    await eventually(() => living() === 1, "the zombie", 8000);
  }
  assert.equal(tablesStanding().length, 0, "no table anywhere");
  await sleep(400);
}

/** The reflexes on, no program, until arm_up has begun and ended (at most `limitMs`), then off at once. `atStart`: run as it begins. */
async function armUpRun(limitMs: number, atStart?: () => Promise<unknown>): Promise<{ line: string | null; started: string[]; seconds: number | null; placed: number; stations: string[] }> {
  const bot = arena.bot as unknown as { on(e: string, f: (d: { name: string; why?: string }) => void): void; removeListener(e: string, f: (d: { name: string; why?: string }) => void): void };
  const cursor = arena.body.events.cursor();
  const started: string[] = [];
  let began: number | null = null;
  let ended: number | null = null;
  let kicked: Promise<unknown> | null = null;
  const start = (d: { name: string; why?: string }): void => {
    started.push(`${d.name}: ${(d.why ?? "").slice(0, 120)}`);
    if (d.name === "arm_up" && began === null) {
      began = Date.now();
      if (atStart) kicked = atStart().catch(() => undefined);
    }
  };
  const end = (d: { name: string }): void => {
    if (d.name === "arm_up" && began !== null && ended === null) ended = Date.now();
  };
  bot.on("reaction_start", start);
  bot.on("reaction_end", end);
  try {
    arena.body.reflexes.start();
    const until = Date.now() + limitMs;
    while (Date.now() < until && ended === null) await sleep(50);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    if (kicked) await kicked;
  } finally {
    bot.removeListener("reaction_start", start);
    bot.removeListener("reaction_end", end);
  }
  const events = arena.body.events.since(cursor);
  const line = events.flatMap((e) => (e.type === "reflex" && e.name === "arm_up" ? [e.detail] : []))[0] ?? null;
  const placed = events.filter((e) => e.type === "placed" && e.block === "crafting_table").length;
  const stations = events.flatMap((e) => (e.type === "reflex" && e.name === "station" ? [e.detail] : []));
  return { line, started, seconds: began !== null && ended !== null ? Math.round((ended - began) / 100) / 10 : null, placed, stations };
}

const TOOK = /made sticks, a crafting table set down and a wooden_sword; the crafting table: took it back \(no mob near\)/;
const LEFT = /made sticks, a crafting table set down and a wooden_sword; the crafting table: left it standing at \(-?\d+, -?\d+, -?\d+\) \(zombie \d+ blocks away; remembered\)/;
const LINE = /made sticks, a crafting table set down and a wooden_sword; now at/;

function armUpMade(run: { line: string | null; started: string[] }, why: RegExp): void {
  assert.ok(run.line !== null, `an arm_up: ${run.started.join(" | ")}`);
  assert.match(run.line as string, why, run.line as string);
  assert.equal(carried().wooden_sword ?? 0, 1, "the sword made");
}

for (const arm of ["night", "gone"] as const) {
  test(`${arm}: the arm-up's own table ${arm === "night" ? "at night before a mob comes" : "with the zombie gone before the sword"}: the line leaves it standing; the fix takes it back`, { skip: !want(arm), timeout: REPS * 2 * 90000 + 60000 }, async (t) => {
    for (const [name, fix] of [["line", false], ["fix", true]] as Array<[string, boolean]>) {
      for (let rep = 1; rep <= REPS; rep++) {
        setArm(fix);
        await setUp(arm === "night" ? 14000 : 1000, arm === "gone");
        const run = await armUpRun(30000, arm === "gone" ? killZombies : undefined);
        const d = { run, end: { ...state(), sword: carried().wooden_sword ?? 0, planks: carried().oak_planks ?? 0, zombies: living() } };
        measure(`${arm}-${name}`, rep, d);
        t.diagnostic(`${arm} ${name} ${rep} ${JSON.stringify(d)}`);
        armUpMade(run, arm === "night" ? /^no weapon, night at the surface/ : /^no weapon and zombie 5 blocks away: a wooden_sword made from what is carried, instead of a flight/);
        if (fix) {
          assert.match(run.line as string, TOOK);
          assert.deepEqual([d.end.carried, d.end.standing, d.end.noted, run.placed], [1, 0, 0, 0], "taken back; memory heard of no table");
        } else {
          assert.match(run.line as string, LINE);
          assert.deepEqual([d.end.carried, d.end.standing, d.end.noted, run.placed], [0, 1, 0, 1], "left standing, noted nowhere");
        }
      }
    }
  });
}

test("comes: a zombie comes near while the fix digs its table back: the dig stopped, the table left standing and noted; the line leaves it noted nowhere", { skip: !want("comes"), timeout: REPS * 2 * 90000 + 60000 }, async (t) => {
  for (const [name, fix] of [["line", false], ["fix", true]] as Array<[string, boolean]>) {
    for (let rep = 1; rep <= REPS; rep++) {
      setArm(fix);
      await setUp(14000, false);
      // A zombie (NoAI) 8 off the bot beyond the table (the bot looks at the table as it digs it: seen): the fix's at the dig's
      // start, the line's (no dig) once the arm-up has ended.
      let summonedAt: number | null = null;
      const summonBeyond = async (): Promise<void> => {
        const table = tablesStanding()[0];
        if (!table || summonedAt !== null) return;
        summonedAt = Date.now();
        const from = arena.bot.entity.position;
        const dx = table.x + 0.5 - from.x;
        const dz = table.z + 0.5 - from.z;
        const len = Math.hypot(dx, dz) || 1;
        await ow(`summon minecraft:zombie ${from.x + (dx / len) * 8} ${table.y} ${from.z + (dz / len) * 8} {NoAI:1b,PersistenceRequired:1b,active_effects:[{id:"minecraft:fire_resistance",duration:100000,amplifier:0}]}`);
      };
      const digger = arena.bot as unknown as { targetDigBlock?: { name: string } | null };
      let stop = false;
      const watch = (async (): Promise<void> => {
        while (!stop) {
          if (fix && summonedAt === null && digger.targetDigBlock?.name === "crafting_table") await summonBeyond();
          await sleep(20);
        }
      })();
      let run: Awaited<ReturnType<typeof armUpRun>>;
      try {
        run = await armUpRun(30000);
      } finally {
        stop = true;
        await watch;
      }
      if (!fix) await summonBeyond();
      await eventually(() => living() === 1, "the zombie", 8000).catch(() => undefined);
      const table = tablesStanding()[0] ?? null;
      const d = { run, summoned: summonedAt !== null, end: { ...state(), sword: carried().wooden_sword ?? 0, zombies: living() }, table, noted: leftTablesOf(arena.bot).map((l) => l.at) };
      await killZombies();
      measure(`comes-${name}`, rep, d);
      t.diagnostic(`comes ${name} ${rep} ${JSON.stringify(d)}`);
      armUpMade(run, /^no weapon, night at the surface/);
      assert.ok(d.summoned, "the zombie set");
      assert.deepEqual([d.end.carried, d.end.standing], [0, 1], "the table stands");
      assert.equal(run.placed, 1, "memory heard of the table left");
      if (fix) {
        assert.match(run.line as string, /made sticks, a crafting table set down and a wooden_sword; the crafting table: left it standing at \(-?\d+, -?\d+, -?\d+\) \(the take-back stopped: zombie \d+ blocks away; remembered\)/);
        assert.deepEqual(d.noted, [{ x: (table as Vec3).x, y: (table as Vec3).y, z: (table as Vec3).z }], "noted where it stands");
      } else {
        assert.match(run.line as string, LINE);
        assert.equal(d.noted.length, 0, "noted nowhere");
      }
    }
  }
});

test("near: the zombie stays 5 off after the sword: the line leaves the table noted nowhere; the fix leaves it noted, and the next program's call fetches it once the zombie is gone", { skip: !want("near"), timeout: REPS * 2 * 120000 + 60000 }, async (t) => {
  for (const [name, fix] of [["line", false], ["fix", true]] as Array<[string, boolean]>) {
    for (let rep = 1; rep <= REPS; rep++) {
      setArm(fix);
      await setUp(1000, true);
      const run = await armUpRun(30000);
      const atEnd = { ...state(), sword: carried().wooden_sword ?? 0, zombies: living() };
      const table = tablesStanding()[0] ?? null;
      const noted = leftTablesOf(arena.bot).map((l) => l.at);
      await killZombies();
      await eventually(() => living() === 0, "the zombie gone", 8000);
      await sleep(500);
      const cursor = arena.body.events.cursor();
      const out = await arena.body.runProgram("await mc.wait(1000); return 1;", { timeoutMs: 60000 });
      const fetched = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" && e.name === "station" ? [e.detail] : []));
      const d = { run, atEnd, table, noted, program: { status: out.status, fetched }, end: state() };
      measure(`near-${name}`, rep, d);
      t.diagnostic(`near ${name} ${rep} ${JSON.stringify(d)}`);
      armUpMade(run, /^no weapon and zombie 5 blocks away: a wooden_sword made from what is carried, instead of a flight/);
      assert.deepEqual([atEnd.carried, atEnd.standing], [0, 1], "the table stands after the sword");
      assert.equal(run.placed, 1, "memory heard of the table left");
      if (fix) {
        assert.match(run.line as string, LEFT);
        assert.deepEqual(noted, [{ x: (table as Vec3).x, y: (table as Vec3).y, z: (table as Vec3).z }], "noted where it stands");
        assert.equal(fetched.filter((l) => /^the crafting table a cut left standing at .*: fetched it back \(no crafting table carried; the kit keeps one\) \(before mc\.wait\)$/.test(l)).length, 1, fetched.join("\n"));
        assert.deepEqual([d.end.carried, d.end.standing, d.end.noted], [1, 0, 0], "fetched");
      } else {
        assert.match(run.line as string, LINE);
        assert.equal(noted.length, 0, "noted nowhere");
        assert.equal(fetched.length, 0, fetched.join("\n"));
        assert.deepEqual([d.end.carried, d.end.standing, d.end.noted], [0, 1, 0], "it stands on");
      }
    }
  }
});
