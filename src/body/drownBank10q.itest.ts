// Server tests of round 10q: the death of z10k-s5 (2026-11-25, 3.76 min, server 5, the line b30280d, "EvalBot was slain
// by Drowned" at (19423, 62, -18688)). A fresh bot with nothing (no armour, no weapon; 7 oak planks, a wooden pickaxe),
// in a lake at the foot of a stone cliff: gatherFood's climb out of the water, at (19423.5, 62, -18697.6), was cut by
// flee_drowned ("drowned 15.7 blocks away, in sight, in the water"); the flight swam south along the cliff and stood under
// a lip of dirt and grass that hangs over the water from the cliff at (19423, 63 to 64, -18688), where two drowned hit it
// for 25 s. The place is the fixture 10q-z10k-bank, read on server 5 after the run (dumpSite.ts) and laid in place again.
// The drills (DROWNBANK10Q, a comma list, all by default; DROWNBANK10Q_REPS, default 2; DROWNBANK10Q_LOG, a directory for
// the per-tick samples):
//   - bank: the run's place and kit, the bot where the flight began, the two drowned summoned where they were then
//     (#773 at (19417.6, 52, -18687.6), 0.6 nearer than the run's so that it is in the reflexes' 16 at once; #949 at
//     (19417.1, 48.4, -18683.3); no weapon); the reflexes on, the run's gatherFood first (the flight cut it), then the
//     model's own program of the run's turns 11 and 12 (mc.nearestLand, then mc.goTo there), again 3 s after each time it
//     ends while the bot is in the water: alive, out of the water;
//   - lip: the same, the bot at the lip where the run stood (19423.5, 62.2, -18688.3), the drowned 1 and 4 off as they
//     were at 3.58 min: alive, out of the water;
//   - lake: not this place: a lake laid in the sky by command, 17 across and 8 deep, its banks two over the water's top
//     all round (out only by a step set, 7m), a lip over its north row as the run's (dirt one over the water's top, grass
//     on it, three wide), the bare bot with the run's kit two rows south of the lip, two drowned summoned 6 off, the
//     reflexes only: alive, out of the water;
//   - lakelip: the same lake with the lip's dirt over the cell south of it too (as over the run's spot), the bot pressed
//     under it against the lip, the drowned 1 and 4 off as the run's at 3.58 min: alive, out of the water.
// Each rep's line "MEASURE <drill> rep <n>: alive|DEAD lowest <health> hits <n> dry <s to the first sample out of the
// water> stalls <flight_stall events> ..." is the A/B's row.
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

const REPS = Number(process.env.DROWNBANK10Q_REPS ?? 2);
const ONLY = (process.env.DROWNBANK10Q ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const LOG_DIR = process.env.DROWNBANK10Q_LOG ?? "";
const SITE = "10q-z10k-bank";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;

before(async () => {
  arena = await openArena("Bank10q");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await cmd("difficulty easy").catch(() => undefined);
  await cmd("time set day").catch(() => undefined);
  await ow(`kill @e[tag=drill10q]`).catch(() => undefined);
  if (laid) await unloadSite(ow, readSite(SITE)).catch(() => undefined);
  await ow(`forceload remove ${LAKE.x - 14} ${LAKE.z - 14} ${LAKE.x + 14} ${LAKE.z + 14}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

type Kit = Array<[string, number]>;
/** The run's inventory at 3.35 min (the flight's start): no armour, no weapon. */
const RUN_KIT: Kit = [["oak_planks", 7], ["mutton", 5], ["stick", 2], ["black_wool", 1], ["brown_wool", 1], ["crafting_table", 1], ["wheat_seeds", 1], ["wooden_pickaxe", 1]];

async function kit(items: Kit, hold = "wooden_pickaxe"): Promise<void> {
  const bot = arena.bot;
  await cmd("execute at {bot} run kill @e[type=item,distance=..24]").catch(() => undefined);
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([item, n]) => inventoryCount(bot, item) >= n), "the kit", 8000);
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

/** Where the flight began (3.35 min): in the water at the lake's north end, under the cliff. */
const START = { x: 19423.5, y: 62, z: -18697.6 };
/** Where the run stood from 3.54 min to its death: at the lip's north face. */
const LIP = { x: 19423.5, y: 62.2, z: -18688.3 };
/** Over the place, out of the water, for the lay (the cliff's top). */
const OVER = { x: 19430.5, y: 80, z: -18688.5 };

async function layPlace(): Promise<void> {
  const bot = arena.bot;
  const site = readSite(SITE);
  await ow(`kill @e[tag=drill10q]`).catch(() => undefined);
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${OVER.x} ${site.kept.y1 + 30} ${OVER.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - OVER.x, bot.entity.position.z - OVER.z) < 1 && !!bot.blockAt(new Vec3(START.x - 20, 62, START.z - 10)), "the bot over the place, its chunks in", 30000);
  await sleep(1500);
  await laySite(ow, site);
  laid = true;
  for (const type of ["item", "drowned", "zombie", "skeleton", "creeper", "spider", "squid", "glow_squid", "salmon", "cod", "axolotl", "bat", "enderman", "witch"]) await ow(`kill @e[type=${type},x=${START.x},y=${START.y},z=${START.z},distance=..64]`).catch(() => undefined);
  // The run's time: day, 404 s until night.
  await cmd("time set 4600");
}

interface Watched {
  alive: boolean;
  lowest: number;
  hits: number;
  lines: string[];
  at: Vec3;
  wet: boolean;
  /** Seconds to the first sample out of the water (the feet's cell and the eyes dry, on the ground), or null. */
  dryAt: number | null;
  program: string;
  value: unknown;
  seconds: number;
  stalls: string[];
}

const outOfWater = (): boolean => {
  const bot = arena.bot;
  const p = bot.entity.position;
  return bot.entity.onGround && !eyesInWater(bot) && !/water|seagrass|kelp/.test(bot.blockAt(p.floored())?.name ?? "") && !(bot.blockAt(p.floored())?.getProperties?.() as { waterlogged?: boolean } | undefined)?.waterlogged;
};

/**
 * The reflexes on and `program` run, `ms` long or until a death or (with `untilDry`) the bot out of the water and the
 * program ended: what happened. With `again` the program is run once more each time it ends (a reflex cut it, as the
 * model's turn after one) while `again()` holds and the time lasts.
 */
async function watch(label: string, ms: number, program: string, again?: () => boolean, first = program): Promise<Watched> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  let hits = 0;
  let health = bot.health;
  let dryAt: number | null = null;
  const stalls: string[] = [];
  const onStall = (why: string): void => {
    stalls.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${why}`);
  };
  const onDeath = (): void => {
    died = true;
  };
  const onHealth = (): void => {
    if (bot.health < health - 0.01 && bot.health > 0) hits++;
    health = bot.health;
  };
  bot.once("death", onDeath);
  bot.on("health", onHealth);
  (bot as unknown as NodeJS.EventEmitter).on("flight_stall", onStall);
  const samples: string[] = [];
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  let outcome = "running";
  let value: unknown = null;
  let ended = false;
  let dryFor = 0;
  try {
    arena.body.reflexes.start();
    let runs = 0;
    const start = (): Promise<void> => {
      runs++;
      ended = false;
      return arena.body.runProgram(runs === 1 ? first : program, { timeoutMs: Math.max(5000, ms - (Date.now() - t0)) }).then(
        (r) => {
          outcome = `${runs > 1 ? `run ${runs}: ` : ""}${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 400)}` : ""}`;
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
    let nextAt = 0;
    while (Date.now() - t0 < ms && !died) {
      const dry = outOfWater();
      if (dry && dryAt === null) dryAt = Math.round((Date.now() - t0) / 100) / 10;
      dryFor = dry ? dryFor + 1 : 0;
      // Out of the water and staying out for 3 s, the reflexes quiet: the drill is over.
      if (dryFor >= 30 && !arena.body.reflexes.reacting) break;
      if (ended && again && again() && ms - (Date.now() - t0) > 10000) {
        // The model's next turn comes about 3 s after a cut (the run: 2.7 to 3.7 s).
        if (nextAt === 0) nextAt = Date.now() + 3000;
        else if (Date.now() >= nextAt) {
          nextAt = 0;
          run = start();
        }
      }
      lowest = Math.min(lowest, bot.health);
      if (LOG_DIR) {
        const p = bot.entity.position;
        const c = bot.controlState;
        const keys = (["forward", "back", "jump", "sneak", "sprint"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
        const r = arena.body.reflexes.reacting ?? "";
        const d = Object.values(bot.entities).filter((e) => e.name === "drowned").map((e) => `${e.position.distanceTo(p).toFixed(1)}@${e.position.x.toFixed(1)},${e.position.y.toFixed(1)},${e.position.z.toFixed(1)}`).join(" ");
        samples.push(`${((Date.now() - t0) / 1000).toFixed(1)} [${(Date.now() % 100000) / 1000}] ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} ${bot.entity.onGround ? "g" : "a"} eyes:${eyesInWater(bot) ? "W" : "air"} air:${bot.oxygenLevel} hp:${bot.health.toFixed(1)} keys:${keys} yaw:${bot.entity.yaw.toFixed(2)} pitch:${bot.entity.pitch.toFixed(2)} ${r}${d ? ` drowned:${d}` : ""}`);
      }
      await sleep(100);
    }
    if (!ended) arena.body.interrupt("the drill's time is up");
    await Promise.race([run, sleep(8000)]);
  } finally {
    bot.removeListener("death", onDeath);
    bot.removeListener("health", onHealth);
    (bot as unknown as NodeJS.EventEmitter).removeListener("flight_stall", onStall);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 600)}`] : []));
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${label}.txt`), [`program ${outcome}`, `value ${JSON.stringify(value)}`, ...lines, "", ...stalls, "", ...samples].join("\n"));
  }
  const p = bot.entity.position;
  return { alive: !died, lowest: died ? 0 : Math.round(lowest * 10) / 10, hits, lines, at: p.clone(), wet: !outOfWater(), dryAt, program: outcome, value, seconds: Math.round((Date.now() - t0) / 100) / 10, stalls };
}

function report(t: TestContext, drill: string, rep: number, o: Watched, extra = ""): void {
  const p = o.at;
  // One line per rep for the A/B tables (MEASURE).
  t.diagnostic(`MEASURE ${drill} rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"} lowest ${o.lowest} hits ${o.hits} dry ${o.dryAt ?? "never"} stalls ${o.stalls.length} at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}) ${o.wet ? "wet" : "dry"} after ${o.seconds} s${extra}`);
  t.diagnostic(`rep ${rep + 1}: program ${o.program}; value ${JSON.stringify(o.value)?.slice(0, 300)}; ${o.lines.join(" | ") || "no reflex"}`);
}

/** The run's program when the flight began (its turn 10). */
const GATHER = `const r = await mc.gatherFood({meals: 24, maxSeconds: 240}); return r;`;
/** The model's program of the run's turns 11 and 12: the nearest land, a walk there. */
const TO_SHORE = `const l = mc.nearestLand({maxDistance: 160}); if (!l) return "no shore"; return await mc.goTo(l.position, {range: 1, timeoutMs: 90000});`;

async function summonDrowned(tag: string, at: Array<{ x: number; y: number; z: number }>): Promise<void> {
  for (const [i, a] of at.entries()) {
    const t = `${tag}_${i}`;
    await ow(`summon minecraft:drowned ${a.x} ${a.y} ${a.z} {IsBaby:0b,PersistenceRequired:1b,Tags:["drill10q","${tag}","${t}"]}`);
    await ow(`item replace entity @e[tag=${t},limit=1] weapon.mainhand with minecraft:air`);
    await ow(`item replace entity @e[tag=${t},limit=1] weapon.offhand with minecraft:air`);
  }
}

async function botAt(p: { x: number; y: number; z: number }, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 1, "the bot in place", 10000);
  await cmd("effect clear {bot} minecraft:slow_falling");
  airTrailOf(bot).length = 0;
}

// ---- the lake (not this place) -----------------------------------------------------------------------------------------

/** The lake's middle at its water's top cell: in the sky, away from the arena (8200, 200, 8200) and the water arena. */
const LAKE = { x: 8300, y: 150, z: 8300 };
/** The lake's half width (17 across) and depth (8). */
const LAKE_HALF = 8;
const LAKE_DEEP = 8;

/**
 * A lake of stone 17 across and 8 deep, its banks two over the water's top all round (no bank a swimmer climbs out onto: a
 * step is set, 7m), and on its north side a lip over the water as z10k-s5's: dirt one over the water's top and grass on it,
 * three wide over the water's north row (x - 1 .. x + 1, z - 8), the water under it. With `overhead`, the lip's dirt two
 * over the water's top over the cell south of it too (x, z - 7), as over the run's spot.
 */
async function layLake(overhead = false): Promise<void> {
  const bot = arena.bot;
  const { x, y, z } = LAKE;
  const h = LAKE_HALF;
  await ow(`forceload add ${x - 14} ${z - 14} ${x + 14} ${z + 14}`);
  await ow(`kill @e[tag=drill10q]`).catch(() => undefined);
  // A stone block round it, the water's top at y, the banks' tops two over it (y + 2: the stand at y + 3), cleared over.
  await ow(`fill ${x - h - 4} ${y - LAKE_DEEP - 1} ${z - h - 4} ${x + h + 4} ${y + 2} ${z + h + 4} minecraft:stone`);
  await ow(`fill ${x - h - 4} ${y + 3} ${z - h - 4} ${x + h + 4} ${y + 8} ${z + h + 4} minecraft:air`);
  await ow(`fill ${x - h} ${y - LAKE_DEEP} ${z - h} ${x + h} ${y} ${z + h} minecraft:water`);
  await ow(`fill ${x - h} ${y + 1} ${z - h} ${x + h} ${y + 2} ${z + h} minecraft:air`);
  // The lip over the north row.
  await ow(`fill ${x - 1} ${y + 1} ${z - h} ${x + 1} ${y + 1} ${z - h} minecraft:dirt`);
  await ow(`fill ${x - 1} ${y + 2} ${z - h} ${x + 1} ${y + 2} ${z - h} minecraft:grass_block`);
  if (overhead) await ow(`setblock ${x} ${y + 2} ${z - h + 1} minecraft:dirt`);
  // Barriers round the top so nothing walks off.
  await ow(`fill ${x - h - 5} ${y + 3} ${z - h - 5} ${x + h + 5} ${y + 8} ${z - h - 5} minecraft:barrier`);
  await ow(`fill ${x - h - 5} ${y + 3} ${z + h + 5} ${x + h + 5} ${y + 8} ${z + h + 5} minecraft:barrier`);
  await ow(`fill ${x - h - 5} ${y + 3} ${z - h - 5} ${x - h - 5} ${y + 8} ${z + h + 5} minecraft:barrier`);
  await ow(`fill ${x + h + 5} ${y + 3} ${z - h - 5} ${x + h + 5} ${y + 8} ${z + h + 5} minecraft:barrier`);
  await ow(`kill @e[type=item,x=${x},y=${y},z=${z},distance=..24]`).catch(() => undefined);
  await cmd("time set 4600");
  await ow(`tp {bot} ${x + 0.5} ${y + 4} ${z + 0.5}`);
  await eventually(() => bot.blockAt(new Vec3(x, y + 2, z - h))?.name === "grass_block" && bot.blockAt(new Vec3(x, y, z + h))?.name === "water", "the lake laid, its chunks in", 20000);
}

describe("10q: the drowned at the lip over the lake (z10k-s5)", () => {
  test("bank (z10k-s5, 3.35 min): the bare bot where the flight began, the two drowned where they were: alive, out of the water", { skip: !want("bank") }, async (t) => {
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await fresh();
      await layPlace();
      await kit(RUN_KIT);
      await botAt(START, 0);
      await sleep(1000);
      // #773 a little nearer than the run's 15.7 (it drifts as it comes to): in the reflexes' 16 at their first tick.
      await summonDrowned(`b${rep}`, [{ x: 19417.6, y: 52, z: -18687.6 }, { x: 19417.1, y: 48.4, z: -18683.3 }]);
      // The run's program when the flight began (its turn 10), then the model's turns 11 and 12 after each cut.
      const o = await watch(`bank-${rep + 1}`, 90000, TO_SHORE, () => !outOfWater(), GATHER);
      report(t, "bank", rep, o);
      await ow(`kill @e[tag=drill10q]`).catch(() => undefined);
      outcomes.push(o);
    }
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.ok(o.dryAt !== null, `out of the water: ${o.lines.join(" | ")}`);
    }
  });

  test("lip (z10k-s5, 3.58 min): the bare bot at the lip where the run stood, the drowned at 1 and 4: alive, out of the water", { skip: !want("lip") }, async (t) => {
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await fresh();
      await layPlace();
      await kit(RUN_KIT);
      await botAt(LIP, 0);
      await sleep(500);
      await summonDrowned(`l${rep}`, [{ x: 19422.9, y: 61.8, z: -18689.2 }, { x: 19421.2, y: 61.6, z: -18691.1 }]);
      const o = await watch(`lip-${rep + 1}`, 60000, TO_SHORE, () => !outOfWater());
      report(t, "lip", rep, o);
      await ow(`kill @e[tag=drill10q]`).catch(() => undefined);
      outcomes.push(o);
    }
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.ok(o.dryAt !== null, `out of the water: ${o.lines.join(" | ")}`);
    }
  });

  test("lake (not this place): banks two over the water all round, a lip over its north row, the bare bot with planks by the lip, two drowned 6 off: alive, out of the water", { skip: !want("lake") }, async (t) => {
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await fresh();
      await layLake();
      await kit(RUN_KIT);
      // Two rows south of the lip's.
      await botAt({ x: LAKE.x + 0.5, y: LAKE.y, z: LAKE.z - LAKE_HALF + 2.5 }, 0);
      await sleep(500);
      await summonDrowned(`k${rep}`, [{ x: LAKE.x - 2.5, y: LAKE.y - 4, z: LAKE.z - LAKE_HALF + 8.5 }, { x: LAKE.x + 2.5, y: LAKE.y - 5, z: LAKE.z - LAKE_HALF + 8.5 }]);
      // The reflexes only (no program of the model's).
      const o = await watch(`lake-${rep + 1}`, 60000, 'return "the reflexes only";');
      report(t, "lake", rep, o);
      await ow(`kill @e[tag=drill10q]`).catch(() => undefined);
      outcomes.push(o);
    }
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.ok(o.dryAt !== null, `out of the water: ${o.lines.join(" | ")}`);
    }
  });
  test("lakelip (not this place): the same lake, the bot pressed under the lip as the run stood (its dirt over the bot's cell too), the drowned at 1 and 4: alive, out of the water", { skip: !want("lakelip") }, async (t) => {
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await fresh();
      await layLake(true);
      await kit(RUN_KIT);
      // Against the lip's south face from under the dirt over the cell south of it (the run's spot, turned north).
      await botAt({ x: LAKE.x + 0.5, y: LAKE.y + 0.2, z: LAKE.z - LAKE_HALF + 1.3 }, 180);
      await sleep(500);
      // As the run's at 3.58 min about its spot: 0.6 west, 0.9 out and 0.4 down; 2.3 west, 2.8 out and 0.6 down.
      await summonDrowned(`u${rep}`, [{ x: LAKE.x - 0.1, y: LAKE.y - 0.2, z: LAKE.z - LAKE_HALF + 2.2 }, { x: LAKE.x - 1.8, y: LAKE.y - 0.4, z: LAKE.z - LAKE_HALF + 4.1 }]);
      const o = await watch(`lakelip-${rep + 1}`, 60000, 'return "the reflexes only";');
      report(t, "lakelip", rep, o);
      await ow(`kill @e[tag=drill10q]`).catch(() => undefined);
      outcomes.push(o);
    }
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.ok(o.dryAt !== null, `out of the water: ${o.lines.join(" | ")}`);
    }
  });
});
