// Server tests of round 6i at the places of the water deaths of 2026-11-20 on server 1 (5m3's p1 runs g
// and i, 6f's a1 and p1), read from server 1's region files after the runs (fixtures/sites/6i-*.json.gz)
// and laid in place again before each rep; and places built by command for the deaths on other servers
// (z1b A's pocket shut by a block) and the round's other items (treading water, digDown's way back out of
// water it opened into, a drowned throwing from land at night).
//
// Each drowning drill: the bot put where it drowned with what it carried, held there with the reflexes
// off and jump held (the old swim up's press against what is over it), until its air is down to 8/20;
// then the reflexes on, 30 s watched. WATER6I_REPS (default 3) sets the reps, WATER6I a comma list of
// the drills to run (all by default).
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { holdsWater } from "./breathing";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { proveHands } from "./testing/spawnHand";

const REPS = Number(process.env.WATER6I_REPS ?? 3);
const ONLY = (process.env.WATER6I ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const SITES = ["6i-m3i-cave", "6i-m3g-bridge", "6i-a1-bridge", "6i-p1-pond", "6i-p1-cave"];

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("WaterBot6i");
  await cmd("difficulty normal");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await cmd("time set day").catch(() => undefined);
  for (const name of SITES) await unloadSite(ow, readSite(name)).catch(() => undefined);
  await ow(`forceload remove ${B.x - 10} ${B.z - 10} ${B.x + 70} ${B.z + 30}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const eyesWet = (): boolean => holdsWater(arena.bot.blockAt(arena.bot.entity.position.offset(0, 1.62, 0).floored()));
const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));

async function kit(items: Array<[string, number]>): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "empty inventory");
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([item, n]) => inventoryCount(arena.bot, item) >= Math.min(n, 64)), "the kit", 8000);
}

/** The bot at `p` (exactly), full health and food, the kit given, the reflexes off. */
async function placeBot(p: Vec3Like, items: Array<[string, number]>, time = "day"): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await cmd(`time set ${time}`);
  await cmd("weather clear");
  await ow(`tp {bot} ${p.x} ${p.y} ${p.z}`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - p.x, arena.bot.entity.position.z - p.z) < 0.6 && !!arena.bot.blockAt(new Vec3(p.x + 12, p.y, p.z + 12)), "the bot at the place", 30000);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => arena.bot.health >= 20 && arena.bot.food >= 20, "full health and food", 8000);
  await kit(items);
  // No mob of the world's own about (the drills' drowned are summoned after this).
  for (const type of ["item", "drowned", "zombie", "skeleton", "creeper", "spider", "witch", "squid", "glow_squid", "cod", "salmon"]) await cmd(`execute at {bot} run kill @e[type=${type},distance=..48]`).catch(() => undefined);
}

interface Watched {
  alive: boolean;
  lowest: number;
  leastAir: number;
  /** Seconds from the reflexes' start to the eyes out of the water; null if never. */
  toAir: number | null;
  /** Seconds the eyes were in water while watched. */
  wetSeconds: number;
  surface: number;
  lines: string[];
  at: string;
}

/** The reflexes on, `ms` long (or until a death): what happened. */
async function watch(ms: number): Promise<Watched> {
  const bot = arena.bot;
  let lowest = bot.health;
  let leastAir = bot.oxygenLevel ?? 20;
  let died = false;
  let toAir: number | null = null;
  let wetSamples = 0;
  const onDeath = (): void => {
    died = true;
  };
  bot.once("death", onDeath);
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  try {
    arena.body.reflexes.start();
    while (Date.now() - t0 < ms && !died) {
      lowest = Math.min(lowest, bot.health);
      leastAir = Math.min(leastAir, bot.oxygenLevel ?? 20);
      if (eyesWet()) wetSamples++;
      else if (toAir === null) toAir = Math.round((Date.now() - t0) / 100) / 10;
      await sleep(100);
    }
  } finally {
    bot.removeListener("death", onDeath);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const p = bot.entity.position;
  const lines = reflexLines(cursor);
  return { alive: !died, lowest: died ? 0 : Math.round(lowest * 10) / 10, leastAir, toAir, wetSeconds: wetSamples / 10, surface: lines.filter((l) => l.startsWith("surface")).length, lines, at: `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})` };
}

/** Held with the reflexes off and jump held (pressed up against what is over it) until the air is `air` or less, then watched. */
async function drill(air: number, ms: number): Promise<Watched> {
  const bot = arena.bot;
  try {
    bot.setControlState("jump", true);
    await eventually(() => (bot.oxygenLevel ?? 20) <= air, `the air down to ${air}`, 25000);
  } finally {
    bot.clearControlStates();
  }
  return watch(ms);
}

function report(t: TestContext, rep: number, o: Watched): void {
  t.diagnostic(`rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"}, lowest health ${o.lowest}, least air ${o.leastAir}, to air ${o.toAir ?? "never"} s, eyes in water ${o.wetSeconds} s, ${o.surface} surface, at ${o.at}; ${o.lines.join(" | ") || "no reflex"}`);
}

function summary(t: TestContext, outcomes: Watched[]): void {
  t.diagnostic(`SUMMARY alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}, lowest ${outcomes.map((o) => o.lowest).join(", ")}, to air ${outcomes.map((o) => o.toAir ?? "never").join(", ")} s`);
}

const FULL_KIT: Array<[string, number]> = [["oak_door", 3], ["iron_axe", 1], ["diamond_pickaxe", 1], ["iron_pickaxe", 1], ["cobblestone", 64], ["cooked_beef", 16]];

/** A drowning's place laid again and the bot put there: `reps` times; each alive, the eyes out within 10 s, little hurt. */
async function deathPlace(t: TestContext, siteName: string, at: Vec3Like, items: Array<[string, number]>): Promise<void> {
  const site = readSite(siteName);
  const outcomes: Watched[] = [];
  for (let rep = 0; rep < REPS; rep++) {
    // The bot there first, its chunks loaded, then the site laid (a fill the server's main thread had to
    // wait on chunks for stopped server 1 by its watchdog once, the bot just respawned 20,000 away).
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
    await sleep(500);
    await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
    await ow(`tp {bot} ${at.x} 130 ${at.z}`);
    await eventually(() => Math.hypot(arena.bot.entity.position.x - at.x, arena.bot.entity.position.z - at.z) < 1 && !!arena.bot.blockAt(new Vec3(at.x + 12, at.y, at.z + 12)), "the bot over the place, its chunks in", 30000);
    await sleep(2000);
    await laySite(ow, site);
    await placeBot(at, items);
    const o = await drill(8, 30000);
    report(t, rep, o);
    outcomes.push(o);
  }
  summary(t, outcomes);
  await unloadSite(ow, site).catch(() => undefined);
  for (const o of outcomes) {
    assert.ok(o.alive, "alive");
    assert.ok(o.toAir !== null && o.toAir <= 10, `the eyes out within 10 s: ${o.toAir}`);
    assert.ok(o.lowest >= 14, `health ${o.lowest}`);
  }
}

describe("6i: the drownings' places on server 1", () => {
  test("5m3 i (10.4 min): pinned under a corner of diorite in the flooded cave its digDown opened, 3 doors, no tool", { skip: !want("m3i-corner") }, async (t) => {
    await deathPlace(t, "6i-m3i-cave", { x: -15338.8, y: 41.2, z: -11793.4 }, [["oak_door", 3], ["oak_planks", 18], ["shield", 1]]);
  });

  test("5m3 i (3.4 min): under the cave's ceiling 3 east of the stair's air, the full kit with 3 doors", { skip: !want("m3i-ceiling") }, async (t) => {
    await deathPlace(t, "6i-m3i-cave", { x: -15336.1, y: 42.2, z: -11793.4 }, FULL_KIT);
  });

  test("5m3 g (23.7 min): the box under the corner of the pathfinder's bridge in the water's top row, the full kit with 3 doors", { skip: !want("m3g-doors") }, async (t) => {
    await deathPlace(t, "6i-m3g-bridge", { x: -5870.2, y: 60.2, z: -18672.5 }, FULL_KIT);
  });

  test("5m3 g (24.9 min): the box under the bridge's edge, no doors, nothing carried (after a respawn)", { skip: !want("m3g-bare") }, async (t) => {
    await deathPlace(t, "6i-m3g-bridge", { x: -5868.3, y: 60.2, z: -18671.9 }, [["dirt", 1]]);
  });

  test("6f a1 (33.9 min): at sea under the model's granite one over the water, 3 doors and an iron axe", { skip: !want("a1-lid") }, async (t) => {
    await deathPlace(t, "6i-a1-bridge", { x: 13238.5, y: 61.2, z: 2766.5 }, [["oak_door", 3], ["iron_axe", 1], ["iron_pickaxe", 1], ["granite", 12], ["cooked_beef", 16]]);
  });

  test("6f p1 (16.9 min): under the pond's overhang of dirt, 2 doors, stone pickaxe", { skip: !want("p1-pond") }, async (t) => {
    await deathPlace(t, "6i-p1-pond", { x: 14934.5, y: 59.2, z: -40.5 }, [["birch_door", 2], ["stone_pickaxe", 1], ["wooden_pickaxe", 1], ["cobblestone", 17]]);
  });

  test("6f p1 (6.2 min): in the flooded cave at y -28 its digDown opened, the full kit with 3 doors", { skip: !want("p1-cave") }, async (t) => {
    await deathPlace(t, "6i-p1-cave", { x: 14880, y: -29.8, z: -85.3 }, FULL_KIT);
  });
});

/** Built places, at x 9000 and up, z 8600 (no other test's ground). */
const B = { x: 9000, y: 100, z: 8600 };
const b = (dx: number, dy: number, dz: number): Vec3Like => ({ x: B.x + dx, y: B.y + dy, z: B.z + dz });
const fill = (lo: Vec3Like, hi: Vec3Like, block: string): Promise<string> => ow(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:${block}`);

async function ground(): Promise<void> {
  // The bot over the place first, its chunks in (no fill waits on a chunk's load: the watchdog).
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${B.x + 30.5} 140 ${B.z + 10.5}`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - (B.x + 30.5), arena.bot.entity.position.z - (B.z + 10.5)) < 1 && !!arena.bot.blockAt(new Vec3(B.x + 60, B.y, B.z + 25)) && !!arena.bot.blockAt(new Vec3(B.x - 5, B.y, B.z - 5)), "the bot over the built place, its chunks in", 30000);
  await ow(`forceload add ${B.x - 10} ${B.z - 10} ${B.x + 70} ${B.z + 30}`);
  await fill(b(-6, -12, -6), b(66, -1, 26), "stone");
  await fill(b(-6, 0, -6), b(66, 12, 26), "air");
}

describe("6i: built places", () => {
  test("z1b A (62.6 min): a flooded tunnel, its only air a pocket over a block of dirt set into the pocket's lowest cell, a stone pickaxe, no doors", { skip: !want("pocket") }, async (t) => {
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await ground();
      // The tunnel two high along x (floor at -9, water at -8 and -7, ceiling -6), its west end shut.
      await fill(b(0, -8, 0), b(12, -7, 0), "water");
      // The pocket at (6, -5..-4, 0) over the ceiling cell (6, -6, 0), which is dirt now.
      await fill(b(6, -5, 0), b(6, -4, 0), "air");
      await ow(`setblock ${B.x + 6} ${B.y - 6} ${B.z} minecraft:dirt`);
      // The ceiling over the bot's own cell not diggable (as the run's andesite with a stone pickaxe floating took too long).
      await ow(`setblock ${B.x + 5} ${B.y - 6} ${B.z} minecraft:obsidian`);
      await placeBot({ x: B.x + 5.5, y: B.y - 8, z: B.z + 0.5 }, [["stone_pickaxe", 1], ["cobblestone", 23], ["dirt", 30]]);
      const o = await drill(8, 30000);
      report(t, rep, o);
      outcomes.push(o);
    }
    summary(t, outcomes);
    for (const o of outcomes) {
      assert.ok(o.alive, "alive");
      assert.ok(o.lowest >= 12, `health ${o.lowest}`);
    }
  });

  test("the door trick deep down (the owner's): a closed flooded room, no air in it, the bot pressed up under its ceiling, its floor 6 under the feet, 3 doors and an axe, no pickaxe", { skip: !want("door-deep") }, async (t) => {
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await ground();
      // The room x 0..8, z 10..18, water from -11 to -4 (its floor at -12, its ceiling at -3), shut in stone.
      await fill(b(0, -11, 10), b(8, -4, 18), "water");
      await placeBot({ x: B.x + 4.5, y: B.y - 4.8, z: B.z + 14.5 }, [["oak_door", 3], ["iron_axe", 1], ["cooked_beef", 8]]);
      const o = await drill(8, 30000);
      report(t, rep, o);
      outcomes.push(o);
    }
    summary(t, outcomes);
    for (const o of outcomes) {
      assert.ok(o.alive, "alive");
      assert.ok(o.lowest >= 14, `health ${o.lowest}`);
      assert.ok(o.lines.some((l) => /air from a door/.test(l)), o.lines.join(" | "));
    }
  });

  test("treading water: in a pool 8 deep with the reflexes on and no program, 40 s: afloat, no surface reaction", { skip: !want("tread") }, async (t) => {
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await ground();
      await fill(b(20, -9, 0), b(30, -1, 10), "water");
      await placeBot({ x: B.x + 25.5, y: B.y - 3, z: B.z + 5.5 }, []);
      const o = await watch(40000);
      report(t, rep, o);
      outcomes.push(o);
    }
    summary(t, outcomes);
    for (const o of outcomes) {
      assert.equal(o.surface, 0, "no surface reaction");
      assert.ok(o.wetSeconds <= 8, `eyes in water ${o.wetSeconds} s of 40`);
    }
  });

  test("digDown from the water at the foot of its stair (as the stair had opened into it): back up to the dry step", { skip: !want("digdown") }, async (t) => {
    const results: string[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await ground();
      // A pool 4 deep at x 40..46 (its top at -1), a dry step west of it at (39, 0, 3) on stone.
      await fill(b(40, -5, 0), b(46, -1, 6), "water");
      await fill(b(36, 0, 2), b(39, 1, 4), "air");
      await placeBot({ x: B.x + 39.5, y: B.y, z: B.z + 3.5 }, [["stone_pickaxe", 2], ["cobblestone", 16]]);
      arena.body.reflexes.start();
      await sleep(1500);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      await ow(`tp {bot} ${B.x + 41.5} ${B.y - 3} ${B.z + 3.5}`);
      await eventually(() => arena.bot.entity.position.y < B.y - 1, "in the pool", 5000);
      const r = await arena.body.api().digDown(B.y - 20).catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }));
      const p = arena.bot.entity.position;
      const dry = !holdsWater(arena.bot.blockAt(p.floored())) && !eyesWet();
      results.push(`${dry ? "dry" : "IN WATER"} at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}): ${JSON.stringify(r).slice(0, 400)}`);
      t.diagnostic(`rep ${rep + 1}: ${results[results.length - 1]}`);
    }
    for (const r of results) assert.match(r, /^dry/);
  });

  test("a drowned with a trident on the beach at night, 3.5 off and 2 up, the bot in a hole by it (z1b B, 116.9 min): alive, little hurt (the hole its cover: no flight out of it)", { skip: !want("thrower") }, async (t) => {
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await ground();
      // Sand ground (its top block at -1, standing at 0), the sea east from x 56 (8 deep), a hole 2 deep at
      // (50, -2..-1, 10): the bot's feet at -2, its eyes just under the ground's top, as the run had it.
      await fill(b(-6, -2, -6), b(55, -1, 26), "sand");
      await fill(b(56, -9, -6), b(66, -1, 26), "water");
      await fill(b(50, -2, 10), b(50, -1, 10), "air");
      await placeBot({ x: B.x + 50.5, y: B.y - 2, z: B.z + 10.5 }, [["iron_sword", 1], ["cooked_beef", 16], ["cobblestone", 32]], "midnight");
      for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
      await cmd(`execute at {bot} run kill @e[type=drowned,distance=..40]`).catch(() => undefined);
      const out = await ow(`summon minecraft:drowned ${B.x + 52.5} ${B.y} ${B.z + 7.5} {IsBaby:0b,PersistenceRequired:1b,Tags:["w6i"]}`);
      assert.match(out, /Summoned/, out);
      await ow(`item replace entity @e[tag=w6i,limit=1] weapon.mainhand with minecraft:trident`);
      // bows2 (docs/phases/bows2.md): the thrower's trident read back from the server.
      await proveHands(ow, "@e[tag=w6i]", "trident");
      const o = await watch(40000);
      await ow(`kill @e[tag=w6i]`).catch(() => undefined);
      report(t, rep, o);
      outcomes.push(o);
    }
    summary(t, outcomes);
    for (const o of outcomes) {
      assert.ok(o.alive, "alive");
      assert.ok(o.lowest >= 12, `health ${o.lowest}`);
    }
  });
});
