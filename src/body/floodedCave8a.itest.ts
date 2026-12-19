// Server tests of round 8a: the drowning of z2b-s3 (2026-11-22, 18.59 min, server 3, vanilla, the line 9a8337a). The
// place is the fixture 8a-z2b-fall, read from server 3's region file r.27.-20.mca after the run (saved 2 s after the
// death; regionSite.ts) and laid in place again (every pool server runs the seed mcagent-eval). It is no flooded
// passage: a dripstone cave of air whose west wall carries thin sheets of falling water. The bot stood in one of them
// at (13874.3, -9, -10018.3), its feet and eyes in falling water (level 8), the cobblestone its goTo had set at the
// head's height west of it, deepslate north at the feet; the cave's air one step east at the feet and the head, and
// over the head two cells of water and then air. Nine air reactions said "no way up under the ceiling; swam 0 blocks
// back the way it came, to air", and it drowned there.
// The drills:
//   - spot: the bot there with the run's inventory (no door; planks 3, logs 5, a crafting table), held in the water
//     until the air is the run's 6 of 20, then the reflexes on and no program; the trail's last air where the run's
//     walk had it (this file's goto drill stood there for seconds): on the edge of the cobblestone over the sheet,
//     (13874.27, -6, -10018.29), the box over the block by 0.03;
//   - spot-dry: the same, the trail's last air in the dry cell east of the sheet;
//   - spot-cold: the same with no air on the trail (the bot put there straight from above the cave);
//   - spot-air: the same, the trail's last air a point in the air over the sheet's top (the run's walk towered and
//     jumped there: "in the air at 13873.81,-10016.56" at 17.66), where nothing holds the bot;
//   - spot-goto: the bot at the spot at air 9, the run's goTo (below) running when the air reflex comes;
//   - goto: the run's own goTo from the dry cell east of the sheet, toward the column inside the wall it aimed at
//     (13868, -10020).
// And built in the sky (x 9700, z 9100 and up, no other test's ground):
//   - passage: the coordinator's read of the death, the drill the round asked for: a flooded passage of deepslate 2
//     high and 2 wide, the bot in its middle with the run's inventory (no door; 3 planks, 5 logs, a crafting table,
//     stone pickaxes), no air on the trail, and no way to air without a door: water over its roof (no pocket in the
//     ceiling), behind its walls (no nook) and under its floor (no shaft); the reflexes on, no program;
//   - dive: the run's inventory on the dry floor of a room at the west end of the same passage (48 long, its water's
//     top in the room's floor), the goTo to its far end under water: refused, or air on the way, never a drowning;
//   - fall: the jump of 16.78 min (a parkour jump of 4 over a gap 17 deep, its line through a waterfall's top): a gap
//     3 wide and 17 deep, a sheet of falling water two thick across the jump's line, the goTo to the far side.
// FLOODED8A_REPS (default 2) sets the reps, FLOODED8A a comma list of the drills (all by default), FLOODED8A_LOG a
// directory for the per-tick samples (none by default).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { DROWN_TYPE_ID } from "./airHurts";
import { airTrailOf, noteAir } from "./airPocket";
import { eyesInWater } from "./breathing";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const REPS = Number(process.env.FLOODED8A_REPS ?? 2);
const ONLY = (process.env.FLOODED8A ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const LOG_DIR = process.env.FLOODED8A_LOG ?? "";
const SITE = "8a-z2b-fall";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("Flooded8a");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await cmd("difficulty easy").catch(() => undefined);
  await cmd("time set day").catch(() => undefined);
  await unloadSite(ow, readSite(SITE)).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

type Kit = Array<[string, number]>;
/** The run's inventory at 17.89 min (the air reaction's start): no door, 3 planks, 5 logs, a crafting table. */
const RUN_KIT: Kit = [
  ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 22], ["diorite", 25], ["granite", 24], ["raw_iron", 9], ["raw_copper", 8], ["cooked_beef", 5], ["oak_log", 5], ["leaf_litter", 4],
  ["arrow", 3], ["bone", 3], ["oak_planks", 3], ["stone_pickaxe", 3], ["andesite", 2], ["pointed_dripstone", 2], ["crafting_table", 1], ["furnace", 1], ["stick", 1], ["stone_sword", 1]
];

async function kit(items: Kit, hold = "cobblestone"): Promise<void> {
  const bot = arena.bot;
  // The items on the ground near first (a rep's furnace, packed up or broken, drops its load: picked up again after the clear).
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
  await cmd("item replace entity {bot} armor.feet with minecraft:leather_boots");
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

/** Where the run's bot stood in the sheet of falling water (the air reactions' every start). */
const SPOT = { x: 13874.3, y: -9, z: -10018.3 };
/** The dry cell east of it, on the deepslate at y -10. */
const DRY = { x: 13875.5, y: -9, z: -10018.5 };
/** On the edge of the cobblestone the run's goTo set at (13873, -7, -10018), over the sheet: where the walk stood with its eyes in air. */
const LEDGE = { x: 13874.27, y: -6, z: -10018.29 };

async function laySpot(): Promise<void> {
  const bot = arena.bot;
  const site = readSite(SITE);
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${DRY.x} ${site.kept.y1 + 40} ${DRY.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - DRY.x, bot.entity.position.z - DRY.z) < 1 && !!bot.blockAt(new Vec3(DRY.x + 8, -9, DRY.z + 8)), "the bot over the place, its chunks in", 30000);
  await sleep(1500);
  await laySite(ow, site);
  // The cave is dark: its mobs are not this drill's (peaceful: the drowning hurts as on easy), easy again after.
  await cmd("difficulty peaceful");
  for (const type of ["item", "drowned", "zombie", "skeleton", "creeper", "spider", "squid", "glow_squid", "axolotl", "bat"]) await ow(`kill @e[type=${type},x=${DRY.x},y=${DRY.y},z=${DRY.z},distance=..48]`).catch(() => undefined);
  await cmd("time set 21900");
}

interface Watched {
  alive: boolean;
  lowest: number;
  drownHurts: number;
  /** The air's highest once it had been down to 10 or less (-1: it never was). */
  bestAir: number;
  lines: string[];
  at: Vec3;
  program: string;
}

/** The reflexes on and `program` run (if any), `ms` long or until a death: what happened. Samples every 100 ms to FLOODED8A_LOG. */
async function watch(t: TestContext, label: string, ms: number, program?: string): Promise<Watched> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  let drownHurts = 0;
  const startAir = bot.oxygenLevel ?? 20;
  let low = startAir <= 10;
  let bestAir = low ? startAir : -1;
  const onDeath = (): void => {
    died = true;
  };
  const onDamage = (packet: { entityId: number; sourceTypeId: number }): void => {
    if (!bot.entity || packet.entityId !== bot.entity.id) return;
    if (packet.sourceTypeId === DROWN_TYPE_ID) drownHurts++;
  };
  bot.once("death", onDeath);
  bot._client.on("damage_event", onDamage);
  const samples: string[] = [];
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  let outcome = "no program";
  try {
    arena.body.reflexes.start();
    const run = program
      ? arena.body.runProgram(program, { timeoutMs: ms }).then(
          (r) => {
            outcome = `${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 300)}` : ""}`;
          },
          (e: unknown) => {
            outcome = `threw: ${String(e)}`;
          }
        )
      : Promise.resolve();
    while (Date.now() - t0 < ms && !died) {
      lowest = Math.min(lowest, bot.health);
      const air = bot.oxygenLevel ?? 20;
      if (air <= 10) low = true;
      if (low) bestAir = Math.max(bestAir, air);
      if (LOG_DIR) {
        const p = bot.entity.position;
        const c = bot.controlState;
        const keys = (["forward", "back", "jump", "sneak", "sprint"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
        const r = (arena.body.reflexes as unknown as { reacting: string | null }).reacting ?? "";
        samples.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} ${bot.entity.onGround ? "g" : "a"} eyes:${eyesInWater(bot) ? "W" : "air"} air:${bot.oxygenLevel} hp:${bot.health.toFixed(1)} keys:${keys} ${r}`);
      }
      await sleep(100);
    }
    arena.body.interrupt("the drill's time is up");
    await Promise.race([run, sleep(8000)]);
  } finally {
    bot.removeListener("death", onDeath);
    bot._client.removeListener("damage_event", onDamage);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 400)}`] : []));
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${label}.txt`), [`start air ${startAir}`, ...lines, "", ...samples].join("\n"));
  }
  return { alive: !died, lowest: died ? 0 : Math.round(lowest * 10) / 10, drownHurts, bestAir, lines, at: bot.entity.position.clone(), program: outcome };
}

function report(t: TestContext, rep: number, o: Watched, extra = ""): void {
  const p = o.at;
  t.diagnostic(`rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"}, lowest ${o.lowest}, ${o.drownHurts} drowning hurts, best air ${o.bestAir}, at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})${extra}; program ${o.program}; ${o.lines.join(" | ") || "no reflex"}`);
}

/** Held at `at` (a tp every 400 ms, the reflexes off) until the air is `air` of 20 or less. */
async function holdUnder(at: { x: number; y: number; z: number }, air: number): Promise<void> {
  const bot = arena.bot;
  const t0 = Date.now();
  while ((bot.oxygenLevel ?? 20) > air) {
    if (Date.now() - t0 > 30000) throw new Error(`the air stayed at ${bot.oxygenLevel}`);
    await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
    await sleep(400);
  }
}

/** The built places' corner (west, low, north): x 9700, y 150, z 9100. */
const B = { x: 9700, y: 150, z: 9100 };
const b = (dx: number, dy: number, dz: number): { x: number; y: number; z: number } => ({ x: B.x + dx, y: B.y + dy, z: B.z + dz });
const fill = (lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<string> => ow(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:${block}`);
const PASSAGE_LONG = 48;

/**
 * The flooded passage (x 2 to PASSAGE_LONG, y 1 and 2, z 0 and 1) in deepslate, a jacket of water one cell beyond its
 * walls, roof and floor; with `room`, a dry room over its west end (x -4 to 2, floor at y 2, air up to y 7) whose air
 * the passage's water reaches at x 2 (its top there open to the room).
 */
async function layPassage(room: boolean): Promise<void> {
  const X1 = PASSAGE_LONG + 2;
  await ow(`forceload add ${B.x - 8} ${B.z - 8} ${B.x + X1 + 8} ${B.z + 8}`);
  await fill(b(-6, -3, -4), b(X1, 9, 5), "air");
  await fill(b(-5, -2, -3), b(X1 - 1, 5, 4), "deepslate");
  // The jacket: water under the floor (y -1), over the roof (y 4), beyond the walls (z -2 and z 3).
  await fill(b(1, -1, -2), b(X1 - 2, -1, 3), "water");
  await fill(b(1, 4, -2), b(X1 - 2, 4, 3), "water");
  await fill(b(1, 0, -2), b(X1 - 2, 3, -2), "water");
  await fill(b(1, 0, 3), b(X1 - 2, 3, 3), "water");
  await fill(b(2, 1, 0), b(PASSAGE_LONG, 2, 1), "water");
  if (room) {
    // The room: its floor at y 2 (x -4 to 1), air from y 3 to 7 out to x 2, a lid at y 8; over the passage's first
    // cells (x 2) the roof is the room's air.
    await fill(b(-5, 3, -2), b(3, 8, 3), "deepslate");
    await fill(b(-4, 3, -1), b(2, 7, 2), "air");
  }
}

async function clearPassage(): Promise<void> {
  await fill(b(-6, -3, -4), b(PASSAGE_LONG + 2, 9, 5), "air").catch(() => undefined);
  await ow(`forceload remove ${B.x - 8} ${B.z - 8} ${B.x + PASSAGE_LONG + 10} ${B.z + 8}`).catch(() => undefined);
}

/** The fall's place, at x 9700, z 9130: platform A (x 0 to 2) and B (x 6 to 8) at feet level 30, a gap of 3 between, 17 deep to a pool. */
const F = { x: 9700, y: 150, z: 9130 };
const f = (dx: number, dy: number, dz: number): { x: number; y: number; z: number } => ({ x: F.x + dx, y: F.y + dy, z: F.z + dz });

async function layFall(): Promise<void> {
  await ow(`forceload add ${F.x - 8} ${F.z - 8} ${F.x + 16} ${F.z + 8}`);
  await fill(f(-3, 9, -4), f(11, 40, 4), "air");
  // The pool at the gap's foot (y 12 and 13) in stone; the platforms on stone pillars, 3 wide (z -1 to 1), their top at y 29.
  await fill(f(-3, 10, -4), f(11, 13, 4), "stone");
  await fill(f(3, 12, -3), f(5, 13, 3), "water");
  await fill(f(-3, 14, -1), f(2, 29, 1), "stone");
  await fill(f(6, 14, -1), f(11, 29, 1), "stone");
  // The waterfall: two columns of falling water across the jump's line (x 4 and 5), from sources at y 36 held in a
  // stone cup, falling through the body's height on the jump (y 30 to 32) into the pool.
  await fill(f(3, 36, -2), f(6, 37, 2), "stone");
  await fill(f(4, 36, -1), f(5, 36, 1), "water");
  await fill(f(4, 35, -1), f(5, 35, 1), "air");
  await fill(f(3, 35, -2), f(6, 35, 2), "air");
}

async function clearFall(): Promise<void> {
  await fill(f(-3, 9, -4), f(11, 40, 4), "air").catch(() => undefined);
  await ow(`forceload remove ${F.x - 8} ${F.z - 8} ${F.x + 16} ${F.z + 8}`).catch(() => undefined);
}

describe("8a: the sheet of falling water at the cave's wall (z2b-s3)", () => {
  /** The model's program of turn 27 (17.19 min). */
  const RUN_GOTO = `await mc.goTo({x:13868,z:-10020},{range:2,timeoutMs:60000});
return {pos:mc.observe().position,water:mc.observe().inWater};`;
  /** A point in the air over the sheet's top, the eyes out of the water there (nothing to stand on). */
  const OVER = { x: 13874.3, y: -6.6, z: -10018.3 };
  const TRAILS: Array<[string, { x: number; y: number; z: number } | null, string, "stand" | "noted" | "goto" | null]> = [
    ["spot", LEDGE, ", the trail's last air on the cobblestone's edge over the sheet", "stand"],
    ["spot-dry", DRY, ", the trail's last air in the dry cell east of it", "stand"],
    ["spot-cold", null, ", no air on the trail", null],
    ["spot-air", OVER, ", the trail's last air in the air over the sheet's top", "noted"],
    ["spot-goto", LEDGE, ", the trail's last air on the cobblestone's edge, the run's goTo running", "goto"]
  ];
  for (const [name, trail, words, how] of TRAILS) {
    test(`${name} (z2b-s3, 17.89 min): in the sheet at the run's spot, air 6 of 20, no door, planks 3, logs 5 and a crafting table${words}`, { skip: !want(name) }, async (t) => {
      const bot = arena.bot;
      const outcomes: Watched[] = [];
      for (let rep = 0; rep < REPS; rep++) {
        await fresh();
        await laySpot();
        await kit(RUN_KIT);
        // The trail only as the drill sets it (the lay's hover over the cave and earlier reps' points out).
        airTrailOf(bot).length = 0;
        if (trail && how !== "noted") {
          await ow(`tp {bot} ${trail.x} ${trail.y} ${trail.z}`);
          await eventually(() => bot.entity.position.distanceTo(new Vec3(trail.x, trail.y, trail.z)) < 0.6, "the bot at the trail's last air", 10000);
          await cmd("effect clear {bot} minecraft:slow_falling");
          await sleep(1500);
        }
        await ow(`tp {bot} ${SPOT.x} ${SPOT.y} ${SPOT.z}`);
        await eventually(() => bot.entity.position.distanceTo(new Vec3(SPOT.x, SPOT.y, SPOT.z)) < 0.6, "the bot at the spot", 10000);
        await cmd("effect clear {bot} minecraft:slow_falling");
        if (!trail) airTrailOf(bot).length = 0;
        await holdUnder(SPOT, how === "goto" ? 9 : 6);
        if (how === "noted") {
          airTrailOf(bot).length = 0;
          noteAir(airTrailOf(bot), trail!, Date.now());
        }
        const o = await watch(t, `${name}-${rep + 1}`, 40000, how === "goto" ? RUN_GOTO : undefined);
        report(t, rep, o);
        outcomes.push(o);
      }
      await cmd("difficulty easy");
      for (const o of outcomes) {
        assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
        assert.ok(o.bestAir >= 15, `the air back (best ${o.bestAir}): ${o.lines.join(" | ")}`);
        assert.ok(o.drownHurts <= 1, `no drowning (${o.drownHurts} hurts): ${o.lines.join(" | ")}`);
      }
    });
  }

  test("passage (z2b-s3 as the coordinator read it): a flooded deepslate passage, no way to air without a door, 3 planks, 5 logs and a crafting table carried", { skip: !want("passage") }, async (t) => {
    const bot = arena.bot;
    const outcomes: Watched[] = [];
    try {
      for (let rep = 0; rep < REPS; rep++) {
        await fresh();
        await layPassage(false);
        await kit(RUN_KIT);
        const at = b(12.5, 1, 0.5);
        await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
        await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 0.6 && bot.blockAt(new Vec3(at.x, at.y, at.z).floored())?.name === "water", "the bot in the passage", 10000);
        airTrailOf(bot).length = 0;
        const o = await watch(t, `passage-${rep + 1}`, 45000);
        const doors = bot.inventory.items().filter((i) => /_door$/.test(i.name)).reduce((n, i) => n + i.count, 0);
        report(t, rep, o, `, ${doors} doors carried after`);
        outcomes.push(o);
      }
    } finally {
      await clearPassage();
    }
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.ok(o.bestAir >= 15, `the air back (best ${o.bestAir}): ${o.lines.join(" | ")}`);
      assert.equal(o.drownHurts, 0, `no drowning hurt: ${o.lines.join(" | ")}`);
    }
  });

  test("dive: the goTo from a dry room to the far end of a flooded passage 48 long, no door, 3 planks, 5 logs and a crafting table carried", { skip: !want("dive") }, async (t) => {
    const bot = arena.bot;
    const outcomes: Watched[] = [];
    try {
      for (let rep = 0; rep < REPS; rep++) {
        await fresh();
        await layPassage(true);
        await kit(RUN_KIT);
        const at = b(-1.5, 3, 0.5);
        await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
        await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 0.6 && bot.entity.onGround, "the bot in the dry room", 10000);
        await sleep(1000);
        const far = b(PASSAGE_LONG - 1 + 0.5, 1, 0.5);
        const o = await watch(t, `dive-${rep + 1}`, 60000, `await mc.goTo({x:${far.x},y:${far.y},z:${far.z}},{range:1,timeoutMs:50000});
return mc.observe().position;`);
        const p = bot.entity.position;
        report(t, rep, o, `, ${eyesInWater(bot) ? "EYES UNDER WATER" : "eyes out of the water"} at the end, ${Math.round(p.x - B.x)} along the passage`);
        outcomes.push(o);
      }
    } finally {
      await clearPassage();
    }
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.program}; ${o.lines.join(" | ")}`);
      assert.equal(o.drownHurts, 0, `no drowning hurt: ${o.program}; ${o.lines.join(" | ")}`);
    }
  });

  test("fall (z2b-s3, 16.78 min): the goTo across a gap 3 wide and 17 deep, a sheet of falling water across the jump's line", { skip: !want("fall") }, async (t) => {
    const bot = arena.bot;
    const outcomes: Array<{ o: Watched; lowest: number; across: boolean }> = [];
    try {
      for (let rep = 0; rep < REPS; rep++) {
        await fresh();
        await layFall();
        await kit([["cobblestone", 64], ["stone_pickaxe", 1], ["stone_sword", 1], ["cooked_beef", 5]]);
        const at = f(0.5, 30, 0.5);
        await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
        await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 0.6 && bot.entity.onGround, "the bot on platform A", 10000);
        await eventually(() => bot.blockAt(new Vec3(F.x + 4, F.y + 30, F.z))?.name === "water", "the waterfall over the gap", 10000);
        await sleep(1000);
        let lowest = bot.entity.position.y;
        const sampler = setInterval(() => {
          lowest = Math.min(lowest, bot.entity.position.y);
        }, 50);
        const far = f(7.5, 30, 0.5);
        let o: Watched;
        try {
          o = await watch(t, `fall-${rep + 1}`, 40000, `await mc.goTo({x:${far.x},y:${far.y},z:${far.z}},{range:0,timeoutMs:35000});
return mc.observe().position;`);
        } finally {
          clearInterval(sampler);
        }
        const across = bot.entity.position.x > F.x + 5.5 && bot.entity.position.y > F.y + 29;
        report(t, rep, o, `, lowest y ${(lowest - F.y).toFixed(1)} (the platforms' feet at 30), ${across ? "across" : "NOT across"}`);
        outcomes.push({ o, lowest: lowest - F.y, across });
      }
    } finally {
      await clearFall();
    }
    for (const { o, lowest, across } of outcomes) {
      assert.ok(o.alive, `alive: ${o.program}; ${o.lines.join(" | ")}`);
      assert.ok(lowest > 27, `no fall into the gap (lowest y ${lowest.toFixed(1)}, the platforms' feet at 30): ${o.program}`);
      // On the line the walk planned the jump, its own check of it said it would not land, and it stood at the edge
      // ("no progress for 12 s"); without the jump through the water it bridges the gap.
      assert.ok(across, `across: ${o.program}`);
    }
  });

  test("goto (z2b-s3, 17.19 min): the run's goTo toward the column inside the wall, from the dry cell east of the sheet, no door", { skip: !want("goto") }, async (t) => {
    const bot = arena.bot;
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await fresh();
      await laySpot();
      await kit(RUN_KIT);
      await ow(`tp {bot} ${DRY.x} ${DRY.y} ${DRY.z}`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(DRY.x, DRY.y, DRY.z)) < 0.6, "the bot in the dry cell", 10000);
      await cmd("effect clear {bot} minecraft:slow_falling");
      await sleep(1500);
      const o = await watch(t, `goto-${rep + 1}`, 70000, RUN_GOTO);
      report(t, rep, o);
      outcomes.push(o);
    }
    await cmd("difficulty easy");
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.ok(o.drownHurts <= 1, `no drowning (${o.drownHurts} hurts): ${o.lines.join(" | ")}`);
    }
  });
});
