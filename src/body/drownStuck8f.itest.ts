// Server tests of round 8f: the death of z2c-s7 (2026-11-22, 42.1 min, server 7, the line d94cf00, "EvalBot was slain by
// Drowned" at (-16256, 26, 13180)). The place is the fixture 8f-z2c-stair, read from server 7's region file
// r.-32.25.mca after the run (saved, 2 s after the death, the bot gone from the server a second
// before; regionSite.ts) and laid in place again (every pool server runs the seed mcagent-eval; server 7's world is
// the run's own). An aquifer under a stone ceiling at y 28 (water y 23 to 27, sources), the run's digDown stair coming
// down north to (-16256, 30, 13177), turned south there, and its foot: a hole one cell across, (-16256, 28 to 30,
// 13179), over the water at (-16256, 27, 13179); the stair's seal, cobblestone at (-16256, 28, 13178), the floor of its
// lowest dry step (-16256, 29, 13178), one over the water's top.
// The drills:
//   - descent: the place as it was before the stair's last steps (the cells it dug from (-16256, 32, 13179) on put
//     back, the seal's cell water again: section 1 of docs/phases/8f.md), the bot on the stair at (-16256, 32, 13179)
//     with the run's kit, the run's digDown(-53) going north: never in the water on the way, its foot dry, the stair
//     whole (the floor of its step at (-16256, 31, 13178) not dug);
//   - trap: the place as the run had it at 38.5 min (before the model's cobblestone at (-16256, 27, 13180) and the
//     reflex's pocket at (-16256, 28, 13180)), the bot in the hole at the run's spot (-16255.5, 27, 13179.5) with the
//     run's kit, the reflexes on and the model's goTo of 38.78 to the step (-16256, 29, 13178), then on up the stair to
//     (-16256, 33, 13180), the program again each time it ends (a reflex cut it) as the model's next turn: out and up
//     within 120 s, alive;
//   - drowned: the trap with a drowned (no trident) summoned in the aquifer 8.6 off at (-16262.5, 25, 13173.5), as the
//     run's came from 11.8 off at 41.55 min: alive, out and up within 150 s;
//   - cornered: the trap with no way out of the hole (the cells the seal's walk dug at (-16257, 29 and 30, 13178) stone
//     again: no bank level with the water let up a cell), a drowned (no trident) summoned 4 off in the aquifer, the
//     reflexes on and no program for 60 s: alive, and what came of the drowned.
// DROWNSTUCK8F_REPS (default 2) sets the reps, DROWNSTUCK8F a comma list of the drills (all by default), DROWNSTUCK8F_LOG
// a directory for the per-tick samples (none by default).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { airTrailOf } from "./airPocket";
import { eyesInWater } from "./breathing";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const REPS = Number(process.env.DROWNSTUCK8F_REPS ?? 2);
const ONLY = (process.env.DROWNSTUCK8F ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const LOG_DIR = process.env.DROWNSTUCK8F_LOG ?? "";
const SITE = "8f-z2c-stair";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("Stuck8f");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await cmd("difficulty easy").catch(() => undefined);
  await cmd("time set day").catch(() => undefined);
  await ow(`kill @e[tag=drill8f]`).catch(() => undefined);
  await unloadSite(ow, readSite(SITE)).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

type Kit = Array<[string, number]>;
/** The run's inventory at 38.0 min (the stair's end), less the food's odd raw pieces. */
const RUN_KIT: Kit = [
  ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 12], ["bread", 64], ["oak_planks", 18], ["dirt", 17], ["raw_iron", 13], ["coal", 12],
  ["cooked_beef", 4], ["feather", 10], ["torch", 9], ["arrow", 4], ["furnace", 2], ["string", 2], ["crafting_table", 1], ["oak_log", 1],
  ["iron_pickaxe", 1], ["wooden_pickaxe", 1], ["stone_sword", 1]
];

async function kit(items: Kit, hold = "wooden_pickaxe"): Promise<void> {
  const bot = arena.bot;
  await cmd("execute at {bot} run kill @e[type=item,distance=..24]").catch(() => undefined);
  await cmd("clear {bot}");
  try {
    await eventually(() => bot.inventory.items().length === 0, "empty inventory");
  } catch {
    await cmd("execute at {bot} run kill @e[type=item,distance=..24]").catch(() => undefined);
    await cmd("clear {bot}");
    await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  }
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([item]) => inventoryCount(bot, item) >= Math.min(64, items.filter(([i]) => i === item).reduce((s, [, k]) => s + k, 0))), "the kit", 8000);
  // The run's armour: a leather helmet, iron chestplate, leggings and boots, the shield in the off hand.
  for (const [slot, item] of [["armor.head", "leather_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  const held = bot.inventory.items().find((i) => i.name === hold);
  if (held) await bot.equip(held, "hand").catch(() => undefined);
}

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
}

/** The hole's water cell, the run's spot in it (the bot's position from 38.4 to 41.3 min). */
const SPOT = { x: -16255.5, y: 27, z: 13179.5 };
/** On the stair over the place (its step at y 40, dry). */
const OVER = { x: -16255.5, y: 40, z: 13187.5 };

/** Cells set after the lay, by drill (section 1 of the record). */
const AT_38_5: Array<[number, number, number, string]> = [
  // The model's cobblestone of 41.92 min, the reflex's pocket dug after 39.62.
  [-16256, 27, 13180, "water"],
  [-16256, 28, 13180, "stone"]
];
const BEFORE_THE_FOOT: Array<[number, number, number, string]> = [
  ...AT_38_5,
  // The seal's cell: water (the stair's single water face under its step at (-16256, 29, 13178)).
  [-16256, 28, 13178, "water"],
  // The pathfinder's dig of 38.36 into the hole's floor.
  [-16256, 23, 13179, "stone"],
  // The stair's cells from its step at (-16256, 32, 13179) on: north to (-16256, 31, 13178) and (-16256, 30, 13177), then
  // the turn south, and what the seal's walk dug.
  [-16256, 33, 13178, "stone"], [-16256, 32, 13178, "stone"], [-16256, 31, 13178, "stone"], [-16256, 30, 13178, "stone"], [-16256, 29, 13178, "stone"],
  [-16256, 32, 13177, "stone"], [-16256, 31, 13177, "stone"], [-16256, 30, 13177, "stone"],
  [-16256, 30, 13179, "stone"], [-16256, 29, 13179, "stone"], [-16256, 28, 13179, "stone"],
  [-16257, 30, 13178, "stone"], [-16257, 29, 13178, "stone"]
];

async function layPlace(cells: Array<[number, number, number, string]>): Promise<void> {
  const bot = arena.bot;
  const site = readSite(SITE);
  await ow(`kill @e[tag=drill8f]`).catch(() => undefined);
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${OVER.x} ${site.kept.y1 + 30} ${OVER.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - OVER.x, bot.entity.position.z - OVER.z) < 1 && !!bot.blockAt(new Vec3(SPOT.x - 8, 27, SPOT.z - 8)), "the bot over the place, its chunks in", 30000);
  await sleep(1500);
  await laySite(ow, site);
  for (const [x, y, z, block] of cells) await ow(`setblock ${x} ${y} ${z} minecraft:${block}`);
  for (const type of ["item", "drowned", "zombie", "skeleton", "creeper", "spider", "squid", "glow_squid", "axolotl", "bat", "enderman", "witch"]) await ow(`kill @e[type=${type},x=${SPOT.x},y=${SPOT.y},z=${SPOT.z},distance=..64]`).catch(() => undefined);
  // The run's time: the night's end (38 min: 75 s until day); day for the drills that run long, the place is dark anyway.
  await cmd("time set 1000");
}

interface Watched {
  alive: boolean;
  lowest: number;
  hits: number;
  lines: string[];
  at: Vec3;
  wet: boolean;
  /** In the water at any sample (the feet's cell or the eyes). */
  wentIn: boolean;
  program: string;
  value: unknown;
  seconds: number;
}

/**
 * The reflexes on and `program` run, `ms` long or until a death or the program's end (with `untilEnd`): what happened.
 * With `again` the program is run once more each time it ends (a reflex cut it, as the model's turn after one) while
 * `again()` holds and the time lasts.
 */
async function watch(label: string, ms: number, program: string, untilEnd = true, again?: () => boolean): Promise<Watched> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  let hits = 0;
  let health = bot.health;
  let wentIn = false;
  const onDeath = (): void => {
    died = true;
  };
  const onHealth = (): void => {
    if (bot.health < health - 0.01 && bot.health > 0) hits++;
    health = bot.health;
  };
  bot.once("death", onDeath);
  bot.on("health", onHealth);
  const samples: string[] = [];
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  let outcome = "running";
  let value: unknown = null;
  let ended = false;
  try {
    arena.body.reflexes.start();
    let runs = 0;
    const start = (): Promise<void> => {
      runs++;
      ended = false;
      return arena.body.runProgram(program, { timeoutMs: Math.max(5000, ms - (Date.now() - t0)) }).then(
        (r) => {
          outcome = `${runs > 1 ? `run ${runs}: ` : ""}${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 600)}` : ""}`;
          value = (r as { value?: unknown }).value ?? null;
          ended = true;
        },
        (e: unknown) => {
          outcome = `threw: ${String(e)}`;
          ended = true;
        }
      );
    };
    let run = start();
    while (Date.now() - t0 < ms && !died && !(untilEnd && ended)) {
      if (eyesInWater(bot) || /water/.test(bot.blockAt(bot.entity.position.floored())?.name ?? "")) wentIn = true;
      if (ended && again && again() && ms - (Date.now() - t0) > 10000) {
        await sleep(1000);
        run = start();
      }
      lowest = Math.min(lowest, bot.health);
      if (LOG_DIR) {
        const p = bot.entity.position;
        const c = bot.controlState;
        const keys = (["forward", "back", "jump", "sneak", "sprint"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
        const r = (arena.body.reflexes as unknown as { reacting: string | null }).reacting ?? "";
        const d = Object.values(bot.entities).filter((e) => e.name === "drowned").map((e) => e.position.distanceTo(p).toFixed(1)).join(",");
        samples.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} ${bot.entity.onGround ? "g" : "a"} eyes:${eyesInWater(bot) ? "W" : "air"} air:${bot.oxygenLevel} hp:${bot.health.toFixed(1)} keys:${keys} shield:${bot.usingHeldItem ? "up" : "-"} ${r}${d ? ` drowned:${d}` : ""}`);
      }
      await sleep(100);
    }
    if (!ended) arena.body.interrupt("the drill's time is up");
    await Promise.race([run, sleep(8000)]);
  } finally {
    bot.removeListener("death", onDeath);
    bot.removeListener("health", onHealth);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 500)}`] : []));
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${label}.txt`), [`program ${outcome}`, `value ${JSON.stringify(value)}`, ...lines, "", ...samples].join("\n"));
  }
  const p = bot.entity.position;
  const wet = eyesInWater(bot) || [0, -1].some((dy) => /water/.test(bot.blockAt(p.offset(0, dy, 0))?.name ?? ""));
  return { alive: !died, lowest: died ? 0 : Math.round(lowest * 10) / 10, hits, lines, at: p.clone(), wet, wentIn, program: outcome, value, seconds: Math.round((Date.now() - t0) / 100) / 10 };
}

function report(t: TestContext, rep: number, o: Watched, extra = ""): void {
  const p = o.at;
  t.diagnostic(`rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"}, lowest ${o.lowest}, ${o.hits} hits, at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}) ${o.wet ? "in the water" : "dry"}${o.wentIn ? " (was in the water)" : ""} after ${o.seconds} s${extra}; program ${o.program}; value ${JSON.stringify(o.value)?.slice(0, 600)}; ${o.lines.join(" | ") || "no reflex"}`);
}

async function intoTheHole(): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${SPOT.x} ${SPOT.y} ${SPOT.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(SPOT.x, SPOT.y, SPOT.z)) < 0.8, "the bot in the hole", 10000);
  await cmd("effect clear {bot} minecraft:slow_falling");
  airTrailOf(bot).length = 0;
  await sleep(1000);
}

/** The model's goTo of 38.78 min to the stair's lowest dry step, then on up the stair over its broken step. */
const OUT_AND_UP = `const a = await mc.goTo({x:-16256,y:29,z:13178},{range:0,timeoutMs:60000}).catch(e => String(e.message || e).slice(0, 300));
const b = await mc.goTo({x:-16256,y:33,z:13180},{range:1,timeoutMs:60000}).catch(e => String(e.message || e).slice(0, 300));
return {a, b, pos: mc.observe().position, water: mc.observe().inWater};`;

/** The hole with no way out (no bank to let the water up to): the place-walk's cells at (-16257, 29 and 30, 13178) stone. */
const NO_WAY_OUT: Array<[number, number, number, string]> = [...AT_38_5, [-16257, 29, 13178, "stone"], [-16257, 30, 13178, "stone"]];

describe("8f: the stair's foot in the aquifer (z2c-s7)", () => {
  test("descent (z2c-s7, 37.5 min): the run's digDown(-53) from its step at (-16256, 32, 13179), north: never in the water, its foot dry, the stair whole", { skip: !want("descent") }, async (t) => {
    const bot = arena.bot;
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await fresh();
      await layPlace(BEFORE_THE_FOOT);
      await kit(RUN_KIT);
      await ow(`tp {bot} -16255.5 32 13179.5 0 0`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(-16255.5, 32, 13179.5)) < 0.6 && bot.entity.onGround, "the bot on the stair", 10000);
      await cmd("effect clear {bot} minecraft:slow_falling");
      airTrailOf(bot).length = 0;
      await sleep(1000);
      const o = await watch(`descent-${rep + 1}`, 90000, `const d = await mc.digDown(-53, {maxSteps: 200, direction: "north"}); return {d, pos: mc.observe().position, water: mc.observe().inWater};`);
      // The stair whole: the floor of its step at (-16256, 31, 13178), the cell the line's turn south digs.
      const floor = bot.blockAt(new Vec3(-16256, 30, 13178))?.name ?? "?";
      report(t, rep, o, `; the floor of the step (-16256, 31, 13178): ${floor}`);
      outcomes.push({ ...o, program: `${o.program}; floor ${floor}` });
    }
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.ok(!o.wet && o.at.y >= 29, `the stair's foot dry, on the stair (at ${o.at}): ${o.program} ${JSON.stringify(o.value)}`);
      assert.ok(!o.wentIn, `never in the water on the way down: ${o.program}`);
      assert.ok(!/floor air/.test(o.program), `the stair whole (the floor of its step at (-16256, 31, 13178) not dug): ${o.program}`);
    }
  });

  test("trap (z2c-s7, 38.5 min): in the hole at the stair's foot, the model's goTo to its step and on up: out and up the stair, alive", { skip: !want("trap") }, async (t) => {
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await fresh();
      await layPlace(AT_38_5);
      await kit(RUN_KIT, "iron_pickaxe");
      await intoTheHole();
      // The model's turn after a reflex: the program again while the bot is not out and up (the run tried for 3.5 min).
      const bot = arena.bot;
      const o = await watch(`trap-${rep + 1}`, 120000, OUT_AND_UP, false, () => !(bot.entity.position.y >= 31.9 && !eyesInWater(bot)));
      report(t, rep, o);
      outcomes.push(o);
    }
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.ok(!o.wet && o.at.y >= 31.9, `out of the water and up the stair (at ${o.at}): ${o.program} ${JSON.stringify(o.value)}`);
    }
  });

  test("drowned (z2c-s7, 41.55 min): the trap with a drowned coming at it through the aquifer: alive", { skip: !want("drowned") }, async (t) => {
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await fresh();
      await layPlace(AT_38_5);
      await kit(RUN_KIT, "iron_pickaxe");
      await intoTheHole();
      const tag = `drill8f_${rep}`;
      await ow(`summon minecraft:drowned -16262.5 25 13173.5 {IsBaby:0b,PersistenceRequired:1b,Tags:["drill8f","${tag}"]}`);
      await ow(`item replace entity @e[tag=${tag},limit=1] weapon.mainhand with minecraft:air`);
      await ow(`item replace entity @e[tag=${tag},limit=1] weapon.offhand with minecraft:air`);
      // The model's turn after a reflex: the program again while the bot is not out and up the stair.
      const bot = arena.bot;
      const outAndUp = (): boolean => bot.entity.position.y >= 31.9 && !eyesInWater(bot);
      const o = await watch(`drowned-${rep + 1}`, 150000, OUT_AND_UP, false, () => !outAndUp());
      const left = await ow(`execute if entity @e[tag=${tag}]`).catch(() => "");
      report(t, rep, o, `; the drowned ${/passed/i.test(left) ? "still there" : "dead"}`);
      await ow(`kill @e[tag=${tag}]`).catch(() => undefined);
      outcomes.push(o);
    }
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.ok(!o.wet && o.at.y >= 31.9, `out of the water and up the stair (at ${o.at}): ${o.program} ${JSON.stringify(o.value)}`);
    }
  });

  test("cornered (z2c-s7, 41.77 to 42.13 min): in the hole with no way out, a drowned at it: alive, the shield and blows back", { skip: !want("cornered") }, async (t) => {
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await fresh();
      await layPlace(NO_WAY_OUT);
      await kit(RUN_KIT, "iron_pickaxe");
      await intoTheHole();
      const tag = `drill8f_c${rep}`;
      await ow(`summon minecraft:drowned -16258.5 25 13177.5 {IsBaby:0b,PersistenceRequired:1b,Tags:["drill8f","${tag}"]}`);
      await ow(`item replace entity @e[tag=${tag},limit=1] weapon.mainhand with minecraft:air`);
      await ow(`item replace entity @e[tag=${tag},limit=1] weapon.offhand with minecraft:air`);
      const o = await watch(`cornered-${rep + 1}`, 60000, "return \"the reflexes only\";", false);
      const left = await ow(`execute if entity @e[tag=${tag}]`).catch(() => "");
      report(t, rep, o, `; the drowned ${/passed/i.test(left) ? "still there" : "dead"}`);
      await ow(`kill @e[tag=${tag}]`).catch(() => undefined);
      outcomes.push(o);
    }
    for (const o of outcomes) assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
  });
});
