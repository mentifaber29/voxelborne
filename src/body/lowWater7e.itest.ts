// Server tests of round 7e: the drowning of z1n-s8 (2026-11-22, 24.4 min, server 8, vanilla, the line bad372a). At
// health 1.7 with no food the model's program went into the sea by its ice, and mc.attack followed a salmon down under
// the ice to y 49, 13 under the water's top (62.9). The ice lies at y 62 over every cell from x 12315 west at z 1558,
// the open water from x 12316 east. The air reflex began only at 10 of 20 (under a ceiling it waits for what its way
// back needs), and the bot drowned at y 60.2 with its head against the ice, two cells from the open water: the first
// drowning tick took 2 of the 2.7 left, the second the rest. The place is the fixture 7e-z1n-ice, read from server 8's
// region file after the run (regionSite.ts) and laid in place again (every pool server runs the seed mcagent-eval).
// The drills there:
//   - ice-program: the run's program from where it began (on the ice, 8 from its edge), a salmon held where the run's
//     chase ended (under the ice's edge, 12 under), health 2, food 16, none carried, the run's inventory;
//   - ice-attack: the program's mc.attack alone, from where the goTo ended (the open water by the ice's edge), the
//     salmon held as in ice-program: refused, the bot kept within 3 of the water's top;
//   - ice-under: the bot where the run's air reaction began (13 under, under the ice), health 2, air 12;
//   - ice-under-10: the same at the run's own air then, 10 of 20, with its health then (2.7: one tick to spare);
//   - ice-under-cold: as ice-under, but no last air near to go back to (the bot in from high over the sea);
// and in a pond built in the sky, 12 deep, open water over it:
//   - pond-program: the bot at the shore (in the water's edge) at health 2, food 16, none carried, a stone sword, a
//     salmon held 9 under, mc.attack on it as a program;
//   - pond-under: the bot 10 under at health 2, air 12.
// LOWWATER7E_REPS (default 2) sets the reps, LOWWATER7E a comma list of the drills (all by default).
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { holdsWater } from "./breathing";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const REPS = Number(process.env.LOWWATER7E_REPS ?? 2);
const ONLY = (process.env.LOWWATER7E ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const SITE = "7e-z1n-ice";
/** The sea's water top at the site (its top water cell is y 62 where no ice lies over it). */
const SEA_TOP = 62.89;

/** The pond in the sky: stone floor at P.y, water from P.y + 1 to P.y + 12 (12 deep), its top at P.y + 12.89. */
const P = { x: 8240, y: 150, z: 8200 };
const POND_HALF = 4;
const POND_DEPTH = 12;
const POND_TOP = P.y + POND_DEPTH + 0.89;
/** The shore: a stone shelf east of the water at the water's top, the bot standing on it. */
const SHORE = { x: P.x + POND_HALF + 2, y: P.y + POND_DEPTH + 1, z: P.z };

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("LowWater7e");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await cmd("time set day").catch(() => undefined);
  await unloadSite(ow, readSite(SITE)).catch(() => undefined);
  await ow(`forceload remove ${P.x - 10} ${P.z - 10} ${P.x + 10} ${P.z + 10}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const eyes = (): Vec3 => arena.bot.entity.position.offset(0, 1.62, 0);
const eyesWet = (): boolean => holdsWater(arena.bot.blockAt(eyes().floored()));
const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));

type Kit = Array<[string, number]>;
/** The run's inventory at the death (no food, no doors). */
const RUN_KIT: Kit = [
  ["stone_sword", 1], ["iron_pickaxe", 1], ["wooden_pickaxe", 1], ["bow", 1], ["arrow", 15], ["cobblestone", 64], ["cobblestone", 32], ["cobbled_deepslate", 64], ["cobbled_deepslate", 1],
  ["spruce_planks", 27], ["string", 15], ["bone", 14], ["diorite", 9], ["clay_ball", 8], ["granite", 7], ["raw_copper", 6], ["tuff", 5], ["moss_block", 3], ["spruce_log", 1], ["stick", 1],
  ["gravel", 1], ["raw_iron", 1], ["flowering_azalea", 1], ["mossy_cobblestone", 1], ["crafting_table", 1]
];

async function kit(items: Kit, hold = "stone_sword"): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "empty inventory");
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  const want = new Map<string, number>();
  for (const [item, n] of items) want.set(item, (want.get(item) ?? 0) + n);
  await eventually(() => [...want].every(([item, n]) => inventoryCount(arena.bot, item) >= n), "the kit", 8000);
  const held = arena.bot.inventory.items().find((i) => i.name === hold);
  if (held) await arena.bot.equip(held, "hand");
}

/** Health to `to` and the hunger bar to 16 or less (no regeneration), as the run had them. */
async function lowHealth(to: number): Promise<void> {
  const bot = arena.bot;
  // settle()'s instant health heals every tick of its second: gone first, and the client's health up to date.
  await cmd("effect clear {bot} minecraft:instant_health");
  await sleep(300);
  await cmd("effect give {bot} minecraft:hunger 6 255 true");
  await eventually(() => bot.food <= 16, "food down", 20000);
  await cmd("effect clear {bot} minecraft:hunger");
  for (let attempt = 0; ; attempt++) {
    await cmd(`damage {bot} ${(bot.health - to).toFixed(1)} minecraft:generic`);
    try {
      await eventually(() => Math.abs(bot.health - to) < 0.3, `health ${to}`, 3000);
      await sleep(1000);
      if (Math.abs(bot.health - to) < 0.3) return;
    } catch (error) {
      if (attempt >= 2) throw error;
    }
    if (attempt >= 2) throw new Error(`the health came back to ${bot.health}`);
  }
}

async function killAround(): Promise<void> {
  for (const type of ["item", "drowned", "zombie", "skeleton", "creeper", "spider", "squid", "glow_squid", "cod", "salmon", "tropical_fish", "dolphin", "polar_bear"]) {
    await cmd(`execute at {bot} run kill @e[type=${type},distance=..48]`).catch(() => undefined);
  }
}

/** A salmon that stays where it is put (no AI, no sinking): the drill the same each rep. */
async function heldSalmon(at: Vec3Like): Promise<number> {
  await ow(`summon minecraft:salmon ${at.x} ${at.y} ${at.z} {NoAI:1b,NoGravity:1b,PersistenceRequired:1b}`);
  let id = -1;
  await eventually(() => {
    const e = Object.values(arena.bot.entities).find((x) => x.name === "salmon" && x.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 2);
    if (e) id = e.id;
    return !!e;
  }, "the salmon in sight", 8000);
  return id;
}

interface Watched {
  alive: boolean;
  lowest: number;
  leastAir: number;
  /** The eyes' deepest under `top` (the water's top over the place), blocks. */
  deepest: number;
  /** The same after the eyes first came out (a sinking back: the tread's jump let go under the air reflex, 7e). */
  deepestAfter: number;
  /** Seconds from the watch's start to the eyes first out of the water after being under; null if never. */
  toAir: number | null;
  /** Rise speed over the last 2 s before the eyes came out, blocks a second. */
  rise: number | null;
  surface: number;
  lines: string[];
  program?: string;
  at: string;
  path: string;
}

/**
 * The reflexes on, `ms` long (or until a death), with `program` run as the model's program meanwhile:
 * what happened. `top` is the water's top the depth is measured from.
 */
async function watch(ms: number, top: number, program?: string): Promise<Watched> {
  const bot = arena.bot;
  let lowest = bot.health;
  let leastAir = bot.oxygenLevel ?? 20;
  let deepest = 0;
  let deepestAfter = 0;
  let died = false;
  let toAir: number | null = null;
  let wasUnder = eyesWet();
  const samples: Array<{ t: number; y: number; x: number; z: number; air: number; hp: number; wet: boolean }> = [];
  const onDeath = (): void => {
    died = true;
  };
  bot.once("death", onDeath);
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  let programOut: string | undefined;
  let programDone = !program;
  try {
    arena.body.reflexes.start();
    if (program) {
      void arena.body
        .runProgram(program, { timeoutMs: 60000 })
        .then((r) => {
          programOut = `${r.status}${r.error ? `: ${r.error.message}` : ""}${r.value !== undefined ? ` -> ${JSON.stringify(r.value).slice(0, 160)}` : ""}`;
        })
        .catch((error: unknown) => {
          programOut = `threw: ${String(error)}`;
        })
        .finally(() => {
          programDone = true;
        });
    }
    while ((Date.now() - t0 < ms || !programDone) && Date.now() - t0 < ms + 60000 && !died) {
      const p = bot.entity.position;
      const wet = eyesWet();
      lowest = Math.min(lowest, bot.health);
      leastAir = Math.min(leastAir, bot.oxygenLevel ?? 20);
      if (wet) deepest = Math.max(deepest, top - (p.y + 1.62));
      if (wet && toAir !== null) deepestAfter = Math.max(deepestAfter, top - (p.y + 1.62));
      if (wet) wasUnder = true;
      else if (wasUnder && toAir === null) toAir = Math.round((Date.now() - t0) / 100) / 10;
      samples.push({ t: Date.now() - t0, x: p.x, y: p.y, z: p.z, air: bot.oxygenLevel ?? 20, hp: bot.health, wet });
      await sleep(100);
    }
  } finally {
    bot.removeListener("death", onDeath);
    if (program && !programDone) arena.body.interrupt("the drill's end");
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  // The rise: the 2 s before the eyes came out.
  let rise: number | null = null;
  if (toAir !== null) {
    const end = samples.find((s) => s.t >= toAir! * 1000 - 100) ?? samples[samples.length - 1];
    const start = [...samples].reverse().find((s) => s.t <= end.t - 2000);
    if (start) rise = Math.round(((end.y - start.y) / ((end.t - start.t) / 1000)) * 10) / 10;
  }
  const p = bot.entity.position;
  const lines = reflexLines(cursor);
  const path = samples.filter((_, i) => i % 5 === 0).map((s) => `${(s.t / 1000).toFixed(1)}s (${s.x.toFixed(1)},${s.y.toFixed(1)},${s.z.toFixed(1)}) a${s.air} h${s.hp.toFixed(1)}${s.wet ? "" : " dry"}`).join("; ");
  return { alive: !died, lowest: died ? 0 : Math.round(lowest * 10) / 10, leastAir, deepest: Math.round(deepest * 10) / 10, deepestAfter: Math.round(deepestAfter * 10) / 10, toAir, rise, surface: lines.filter((l) => l.startsWith("surface")).length, lines, program: programOut, at: `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`, path };
}

function report(t: TestContext, rep: number, o: Watched): void {
  t.diagnostic(`rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"}, lowest health ${o.lowest}, least air ${o.leastAir}, deepest eyes ${o.deepest} under (${o.deepestAfter} after the air), to air ${o.toAir ?? "never"} s, rise ${o.rise ?? "-"} b/s, ${o.surface} surface, at ${o.at}; program ${o.program ?? "none"}; ${o.lines.join(" | ") || "no reflex"}`);
  if (!o.alive || process.env.LOWWATER7E_PATH) t.diagnostic(`rep ${rep + 1} path: ${o.path}`);
}

function summary(t: TestContext, outcomes: Watched[]): void {
  t.diagnostic(`SUMMARY alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}, lowest ${outcomes.map((o) => o.lowest).join(", ")}, deepest ${outcomes.map((o) => o.deepest).join(", ")}, to air ${outcomes.map((o) => o.toAir ?? "never").join(", ")} s`);
}

/** Before each rep: no reaction running, alive, a moment to settle. */
async function settle(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await cmd("time set day");
  await cmd("weather clear");
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
}

/** Held at `at` (a tp every 400 ms, the reflexes off: no sinking, no swim) until the air is `air` or less. */
async function holdUntilAir(at: Vec3Like, air: number): Promise<void> {
  const bot = arena.bot;
  const t0 = Date.now();
  while ((bot.oxygenLevel ?? 20) > air) {
    if (Date.now() - t0 > 30000) throw new Error(`the air stayed at ${bot.oxygenLevel}`);
    await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
    await sleep(400);
  }
}

// The site of the death.

/** Over the site, its chunks in, then the site laid as the run left it. */
async function atSite(over: Vec3Like): Promise<void> {
  const site = readSite(SITE);
  const bot = arena.bot;
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${over.x} ${site.kept.y1 + 40} ${over.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - over.x, bot.entity.position.z - over.z) < 1 && !!bot.blockAt(new Vec3(over.x + 12, over.y, over.z + 12)), "the bot over the site, its chunks in", 30000);
  await sleep(1500);
  await laySite(ow, site);
  await killAround();
}

/**
 * The run's last air before its dive: at the open water's top by the ice's edge, where the program's goTo went in from
 * the ice (the trail's last point in ice-program's reps, as the run's way in left it: 7 across, 13 up and 4 along from
 * where the reaction began).
 */
const LAST_AIR: Vec3Like = { x: 12321.4, y: 61.9, z: 1562.8 };
/** Where the run's air reaction began: 13 under, under the ice, two cells from the open water. */
const RUN_REACTION: Vec3Like = { x: 12314.0, y: 49.0, z: 1558.3 };

/**
 * The bot a moment in its last air (its trail holds it, as the run's did; `cold`: none, the bot straight from the air
 * high over the site), then held where the reaction began until the air is down.
 */
async function underIce(t: TestContext, air: number, health: number, cold = false): Promise<Watched[]> {
  const bot = arena.bot;
  const outcomes: Watched[] = [];
  for (let rep = 0; rep < REPS; rep++) {
    await settle();
    await atSite(RUN_REACTION);
    await kit(RUN_KIT);
    if (!cold) {
      await ow(`tp {bot} ${LAST_AIR.x} ${LAST_AIR.y} ${LAST_AIR.z}`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(LAST_AIR.x, LAST_AIR.y, LAST_AIR.z)) < 1.5, "the bot in its last air", 10000);
      await cmd("effect clear {bot}");
      arena.body.reflexes.start();
      await sleep(2000);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      bot.clearControlStates();
      await eventually(() => (bot.oxygenLevel ?? 20) >= 20, "full air", 10000);
      await lowHealth(health);
    } else {
      // Still high over the sea (slow falling on): the health down there, then straight into the water.
      await lowHealth(health);
      await ow(`tp {bot} ${RUN_REACTION.x} ${RUN_REACTION.y} ${RUN_REACTION.z}`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(RUN_REACTION.x, RUN_REACTION.y, RUN_REACTION.z)) < 1.5, "the bot under the ice", 10000);
      await cmd("effect clear {bot}");
    }
    await holdUntilAir(RUN_REACTION, air);
    const o = await watch(25000, SEA_TOP);
    report(t, rep, o);
    outcomes.push(o);
    await killAround();
  }
  summary(t, outcomes);
  return outcomes;
}

function assertLived(outcomes: Watched[], toAirWithin: number): void {
  for (const o of outcomes) {
    assert.ok(o.alive, `alive: ${o.lines.join(" | ")}; ${o.path}`);
    assert.ok(o.toAir !== null && o.toAir <= toAirWithin, `the eyes out within ${toAirWithin} s: ${o.toAir}; ${o.lines.join(" | ")}`);
    // Out, it stays at the surface: no sinking back (the tread's jump let go under the next air reaction, 7e).
    assert.ok(o.deepestAfter <= 2.5, `the eyes at most 2.5 under after the air: ${o.deepestAfter}; ${o.lines.join(" | ")}`);
  }
}

describe("7e: at low health in deep water (the z1n-s8 drowning)", () => {
  test("ice-program: the run's program at health 2 with no food, a salmon held under the ice's edge 12 under", { skip: !want("ice-program") }, async (t) => {
    const bot = arena.bot;
    const outcomes: Watched[] = [];
    // The program began on the ice (the state at 24.08 min: (12321, 63, 1564)).
    const start: Vec3Like = { x: 12320.5, y: 63, z: 1564.5 };
    for (let rep = 0; rep < REPS; rep++) {
      await settle();
      await atSite(start);
      await kit(RUN_KIT);
      await ow(`tp {bot} ${start.x} ${start.y} ${start.z}`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x, start.y, start.z)) < 1 && bot.entity.onGround, "the bot on the ice", 10000);
      await cmd("effect clear {bot}");
      await lowHealth(2);
      // Where the run's chase ended (the bot at y 49 to 50 at x 12314), under the ice's edge.
      await heldSalmon({ x: 12314.5, y: 50.5, z: 1558.5 });
      const program = "await mc.goTo({x:12317,y:59,z:1558},{timeoutMs:30000}); log('arrived',mc.observe().position,mc.observe().oxygen); const e=mc.nearbyEntities({maxDistance:12,name:'salmon'})[0]; log('fish',e); if(e) await mc.attack(e.id,{timeoutMs:25000}); return mc.inventory();";
      const o = await watch(25000, SEA_TOP, program);
      report(t, rep, o);
      outcomes.push(o);
      await killAround();
    }
    summary(t, outcomes);
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.program}; ${o.lines.join(" | ")}; ${o.path}`);
      assert.ok(o.lowest >= 1.5, `no drowning tick: lowest health ${o.lowest}`);
      // At health 2 the eyes stay within a few blocks of the water's top (the goTo itself takes them 2.4 under).
      assert.ok(o.deepest <= 4, `the eyes at most 4 under: ${o.deepest}`);
    }
  });

  test("ice-attack: from the open water by the ice's edge at health 2, mc.attack on the salmon 12 under the ice", { skip: !want("ice-attack") }, async (t) => {
    const bot = arena.bot;
    const outcomes: Watched[] = [];
    // Where the goTo ended in the run: in the open water by the edge, 3 under (the air reflex now takes it up from there).
    const start: Vec3Like = { x: 12317.7, y: 61.9, z: 1558.5 };
    for (let rep = 0; rep < REPS; rep++) {
      await settle();
      await atSite(start);
      await kit(RUN_KIT);
      await lowHealth(2);
      await ow(`tp {bot} ${start.x} ${start.y} ${start.z}`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x, start.y, start.z)) < 1.5, "the bot at the ice's edge", 10000);
      await cmd("effect clear {bot}");
      await heldSalmon({ x: 12314.5, y: 50.5, z: 1558.5 });
      const program = "const e=mc.nearbyEntities({maxDistance:16,name:'salmon'})[0]; log('fish',e); if(!e) return 'no fish'; await mc.attack(e.id,{timeoutMs:25000}); return mc.inventory();";
      const o = await watch(15000, SEA_TOP, program);
      report(t, rep, o);
      outcomes.push(o);
      await killAround();
    }
    summary(t, outcomes);
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.program}; ${o.lines.join(" | ")}; ${o.path}`);
      assert.ok(o.lowest >= 1.5, `no drowning tick: lowest health ${o.lowest}`);
      assert.ok(o.deepest <= 3, `the eyes at most 3 under: ${o.deepest}`);
      assert.match(o.program ?? "", /unreachable|under a ceiling|dives no deeper/, `the attack refused: ${o.program}`);
    }
  });

  test("ice-under: 13 under the ice, two cells from the open water, health 2, air 12 (the run's inventory)", { skip: !want("ice-under") }, async (t) => {
    const outcomes = await underIce(t, 12, 2);
    assertLived(outcomes, 9);
    for (const o of outcomes) assert.ok(o.lowest >= 1.5, `no drowning tick: lowest health ${o.lowest}`);
  });

  test("ice-under-10: as the run's reaction began, 13 under the ice at air 10 and health 2.7", { skip: !want("ice-under-10") }, async (t) => {
    const outcomes = await underIce(t, 10, 2.7);
    assertLived(outcomes, 8.5);
  });

  test("ice-under-cold: 13 under the ice at health 2 and air 12, no last air near (the bot in from high over the sea)", { skip: !want("ice-under-cold") }, async (t) => {
    const outcomes = await underIce(t, 12, 2, true);
    assertLived(outcomes, 9);
    for (const o of outcomes) assert.ok(o.lowest >= 1.5, `no drowning tick: lowest health ${o.lowest}`);
  });

  // The pond in the sky.

  async function pond(): Promise<void> {
    await ow(`forceload add ${P.x - 10} ${P.z - 10} ${P.x + 10} ${P.z + 10}`);
    const lo = { x: P.x - POND_HALF - 1, z: P.z - POND_HALF - 1 };
    const hi = { x: SHORE.x + 2, z: P.z + POND_HALF + 1 };
    for (let attempt = 0; attempt < 100; attempt++) {
      const out = await ow(`fill ${lo.x - 1} ${P.y - 1} ${lo.z - 1} ${hi.x + 1} ${P.y + POND_DEPTH + 5} ${hi.z + 1} minecraft:barrier outline`);
      if (/^Successfully filled|^No blocks were filled/.test(out)) break;
      await sleep(100);
    }
    await ow(`fill ${lo.x} ${P.y} ${lo.z} ${hi.x} ${P.y + POND_DEPTH + 4} ${hi.z} minecraft:air`);
    await ow(`fill ${lo.x} ${P.y} ${lo.z} ${hi.x} ${P.y + POND_DEPTH} ${hi.z} minecraft:stone`);
    await ow(`fill ${P.x - POND_HALF} ${P.y + 1} ${P.z - POND_HALF} ${P.x + POND_HALF} ${P.y + POND_DEPTH} ${P.z + POND_HALF} minecraft:water`);
    await ow(`kill @e[type=!minecraft:player,x=${lo.x - 1},y=${P.y - 1},z=${lo.z - 1},dx=${hi.x - lo.x + 2},dy=${POND_DEPTH + 6},dz=${hi.z - lo.z + 2}]`);
  }

  async function toPond(at: Vec3Like): Promise<void> {
    const bot = arena.bot;
    await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
    await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 1.5 && !!bot.blockAt(new Vec3(P.x, P.y + 1, P.z)), "the bot at the pond", 10000);
  }

  test("pond-program: at the shore at health 2 with no food (in the water's edge), mc.attack on a salmon held 9 under", { skip: !want("pond-program") }, async (t) => {
    const bot = arena.bot;
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await settle();
      await pond();
      await kit([["stone_sword", 1], ["cobblestone", 32], ["oak_planks", 16]]);
      await toPond({ x: SHORE.x + 0.5, y: SHORE.y, z: SHORE.z + 0.5 });
      await eventually(() => bot.entity.onGround, "on the shore", 10000);
      await cmd("effect clear {bot}");
      await lowHealth(2);
      // Stepped off the shore into the water's edge, floating with the eyes out (from the shore itself the
      // pathfinder goes in or not by chance: the line's first runs, one rep each way).
      await toPond({ x: P.x + POND_HALF + 0.5, y: POND_TOP - 1.4, z: P.z + 0.5 });
      await heldSalmon({ x: P.x + 0.5, y: POND_TOP - 9, z: P.z + 0.5 });
      const program = "const e=mc.nearbyEntities({maxDistance:16,name:'salmon'})[0]; log('fish',e); if(!e) return 'no fish'; await mc.attack(e.id,{timeoutMs:25000}); return mc.inventory();";
      const o = await watch(20000, POND_TOP, program);
      report(t, rep, o);
      outcomes.push(o);
    }
    summary(t, outcomes);
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.program}; ${o.lines.join(" | ")}`);
      assert.ok(o.lowest >= 1.5, `no drowning tick: lowest health ${o.lowest}`);
      assert.ok(o.deepest <= 3.5, `the eyes at most 3.5 under the pond's top at health 2: ${o.deepest}; ${o.program}`);
    }
  });

  test("pond-under: 10 under open water, health 2, air 12", { skip: !want("pond-under") }, async (t) => {
    const bot = arena.bot;
    const outcomes: Watched[] = [];
    // The eyes 10 under the pond's top.
    const at: Vec3Like = { x: P.x + 0.5, y: POND_TOP - 10 - 1.62, z: P.z + 0.5 };
    for (let rep = 0; rep < REPS; rep++) {
      await settle();
      await pond();
      await kit([["stone_sword", 1], ["cobblestone", 32]]);
      await toPond({ x: SHORE.x + 0.5, y: SHORE.y, z: SHORE.z + 0.5 });
      await eventually(() => (bot.oxygenLevel ?? 20) >= 20, "full air", 10000);
      await lowHealth(2);
      await holdUntilAir(at, 12);
      const o = await watch(15000, POND_TOP);
      report(t, rep, o);
      outcomes.push(o);
    }
    summary(t, outcomes);
    // Up at once: the 10 blocks at a player's 3.5 a second, and the reaction's start.
    assertLived(outcomes, 5);
    for (const o of outcomes) assert.ok(o.lowest >= 1.5, `no drowning tick: lowest health ${o.lowest}`);
  });
});
