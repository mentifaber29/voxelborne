// Server tests of round 6w: the three drownings in full gear of 2026-11-21/22, at their places
// read from the region files after the runs (fixtures/sites/6w-*.json.gz, regionSite.ts) and laid in place
// again (every pool server runs the seed mcagent-eval, so the world round each box is the same):
//   - z1k A (150.7 min, server 5): the aquifer its digDown opened at y 3, the stair's air two cells off
//     behind a lip of granite, no doors, an iron pickaxe;
//   - z1l C (134.1 min, server 6): a roofed flooded cave (an aquifer up to its ceiling), 3 doors, an iron
//     pickaxe, no axe;
//   - z1l-open B (63.5 min, server 8): a frozen sea, the bot 10 under its ice, the open water a cell beside
//     the column over it, a wooden pickaxe, no armour.
// Each drill: the bot a moment in the air it had last (so its trail holds it), then put where the last air
// reaction of the run began, held there with the reflexes off until the air is what it was then; then the
// reflexes on, 30 s watched. WATER6W_REPS (default 3) sets the reps, WATER6W a comma list of the drills (all by
// default; "ice" fails on the line only when the swim's quick plan finds no way, as it did under load).
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { holdsWater } from "./breathing";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const REPS = Number(process.env.WATER6W_REPS ?? 3);
const ONLY = (process.env.WATER6W ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const SITES = ["6w-z1k-aquifer", "6w-z1l-flooded", "6w-z1l-ice"];

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("WaterBot6w");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await cmd("time set day").catch(() => undefined);
  for (const name of SITES) await unloadSite(ow, readSite(name)).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const eyesWet = (): boolean => holdsWater(arena.bot.blockAt(arena.bot.entity.position.offset(0, 1.62, 0).floored()));
const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));

type Kit = Array<[string, number]>;
const ARMOUR: Array<[string, string]> = [["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];

async function kit(items: Kit, armour: boolean): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "empty inventory");
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([item, n]) => inventoryCount(arena.bot, item) >= Math.min(n, 64)), "the kit", 8000);
  if (armour) for (const [slot, item] of ARMOUR) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
}

interface Watched {
  alive: boolean;
  lowest: number;
  leastAir: number;
  /** Seconds from the reflexes' start to the eyes out of the water; null if never. */
  toAir: number | null;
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
      if (!eyesWet() && toAir === null) toAir = Math.round((Date.now() - t0) / 100) / 10;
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
  return { alive: !died, lowest: died ? 0 : Math.round(lowest * 10) / 10, leastAir, toAir, surface: lines.filter((l) => l.startsWith("surface")).length, lines, at: `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})` };
}

function report(t: TestContext, rep: number, o: Watched): void {
  t.diagnostic(`rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"}, lowest health ${o.lowest}, least air ${o.leastAir}, to air ${o.toAir ?? "never"} s, ${o.surface} surface, at ${o.at}; ${o.lines.join(" | ") || "no reflex"}`);
}

interface Drowning {
  site: string;
  /** Cells the drowning's own reflex placed, as the place was before it. */
  before?: Array<[number, number, number, string]>;
  /** Where the bot last had air (a moment there with the reflexes on, for its trail). */
  lastAir: Vec3Like;
  /** Where the run's last air reaction began, and the air then. */
  at: Vec3Like;
  air: number;
  items: Kit;
  armour: boolean;
  /** The item in the hand when the reaction began. */
  hold?: string;
}

/** The place laid again, the bot a moment in its last air, then held at `at` until its air is down: `reps` times, each watched. */
async function drowning(t: TestContext, d: Drowning): Promise<Watched[]> {
  const site = readSite(d.site);
  const bot = arena.bot;
  const outcomes: Watched[] = [];
  for (let rep = 0; rep < REPS; rep++) {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
    if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
    await sleep(500);
    // Over the place first, its chunks in, then the box laid (no fill waits on a chunk's load: the watchdog).
    await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
    await ow(`tp {bot} ${d.at.x} ${site.kept.y1 + 60} ${d.at.z}`);
    await eventually(() => Math.hypot(bot.entity.position.x - d.at.x, bot.entity.position.z - d.at.z) < 1 && !!bot.blockAt(new Vec3(d.at.x + 12, d.at.y, d.at.z + 12)), "the bot over the place, its chunks in", 30000);
    await sleep(1500);
    await laySite(ow, site);
    for (const [x, y, z, state] of d.before ?? []) await ow(`setblock ${x} ${y} ${z} minecraft:${state}`);
    await cmd("time set day");
    await cmd("weather clear");
    await cmd("effect clear {bot}");
    await cmd("effect give {bot} minecraft:instant_health 1 10 true");
    await cmd("effect give {bot} minecraft:saturation 1 20 true");
    await kit(d.items, d.armour);
    // chk2 (docs/phases/chk2.md): the kill round the place, not round the bot, which hangs 60 over the box's top here (its 48
    // reached down to y1 + 12 and never into the box, nor into the test world's cave under it, which the box's open floor joins:
    // the mobs there and the items of an earlier rep hurt the second run of the file on a kept server, health 11).
    for (const type of ["item", "drowned", "zombie", "skeleton", "creeper", "spider", "squid", "glow_squid", "cod", "salmon"]) await ow(`execute positioned ${d.at.x} ${d.at.y} ${d.at.z} run kill @e[type=minecraft:${type},distance=..48]`).catch(() => undefined);
    // A moment in the last air with the reflexes on: the trail holds it, as the run's did.
    await ow(`tp {bot} ${d.lastAir.x} ${d.lastAir.y} ${d.lastAir.z}`);
    await eventually(() => bot.entity.position.distanceTo(new Vec3(d.lastAir.x, d.lastAir.y, d.lastAir.z)) < 1, "the bot in its last air", 10000);
    arena.body.reflexes.start();
    await sleep(2000);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
    await eventually(() => bot.health >= 20 && (bot.oxygenLevel ?? 20) >= 20, "full health and air", 10000);
    if (d.hold) {
      const item = bot.inventory.items().find((i) => i.name === d.hold);
      if (item) await bot.equip(item, "hand");
    }
    // Held where the last reaction began (a tp a second: no sinking, no swim) until the air is down.
    const t0 = Date.now();
    while ((bot.oxygenLevel ?? 20) > d.air) {
      if (Date.now() - t0 > 30000) throw new Error(`the air stayed at ${bot.oxygenLevel}`);
      await ow(`tp {bot} ${d.at.x} ${d.at.y} ${d.at.z}`);
      await sleep(400);
    }
    const o = await watch(30000);
    report(t, rep, o);
    outcomes.push(o);
  }
  t.diagnostic(`SUMMARY alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}, lowest ${outcomes.map((o) => o.lowest).join(", ")}, to air ${outcomes.map((o) => o.toAir ?? "never").join(", ")} s`);
  await unloadSite(ow, site).catch(() => undefined);
  return outcomes;
}

function assertBreathed(outcomes: Watched[]): void {
  for (const o of outcomes) {
    assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
    assert.ok(o.toAir !== null && o.toAir <= 10, `the eyes out within 10 s: ${o.toAir}; ${o.lines.join(" | ")}`);
    assert.ok(o.lowest >= 12, `health ${o.lowest}`);
  }
}

describe("6w: the drownings in full gear", () => {
  test("z1k A (150.7 min): the aquifer its digDown opened at y 3, the stair's air two cells off behind a lip, no doors, an iron pickaxe", { skip: !want("aquifer") }, async (t) => {
    const outcomes = await drowning(t, {
      site: "6w-z1k-aquifer",
      lastAir: { x: 8846.7, y: 4, z: 843.5 },
      at: { x: 8841.4, y: 3.2, z: 845.5 },
      air: 6,
      items: [["iron_pickaxe", 1], ["stone_sword", 1], ["cobblestone", 64], ["dirt", 31], ["gravel", 16], ["oak_planks", 26], ["cooked_beef", 16]],
      armour: true
    });
    assertBreathed(outcomes);
  });

  test("z1l C (134.1 min): 9 under the roof of a flooded cave, 3 doors, an iron pickaxe, no axe", { skip: !want("flooded") }, async (t) => {
    const outcomes = await drowning(t, {
      site: "6w-z1l-flooded",
      // The four cobblestones the run's last air reaction set there (the bot swam through those cells before).
      before: [
        [19604, 24, 3383, "water"],
        [19604, 25, 3383, "water"],
        [19605, 25, 3383, "water"],
        [19605, 26, 3383, "water"]
      ],
      lastAir: { x: 19626.5, y: 35, z: 3383.5 },
      at: { x: 19604.6, y: 25, z: 3383.4 },
      air: 6,
      items: [["oak_door", 3], ["iron_pickaxe", 1], ["stone_sword", 1], ["cobblestone", 64], ["cooked_beef", 12]],
      armour: true
    });
    assertBreathed(outcomes);
  });

  test("z1l C (134.1 min), as the run had it: on the edge of the diorite at y 25, a door in the hand, the inventory nearly full", { skip: !want("flooded-edge") }, async (t) => {
    const outcomes = await drowning(t, {
      site: "6w-z1l-flooded",
      before: [
        [19604, 24, 3383, "water"],
        [19604, 25, 3383, "water"],
        [19605, 25, 3383, "water"],
        [19605, 26, 3383, "water"]
      ],
      lastAir: { x: 19626.5, y: 35, z: 3383.5 },
      at: { x: 19604.29, y: 25, z: 3383.5 },
      air: 6,
      items: [
        ["oak_door", 3], ["cobblestone", 64], ["cobblestone", 54], ["arrow", 17], ["bone", 15], ["cooked_beef", 12], ["coal", 11], ["cooked_porkchop", 11], ["granite", 8], ["oak_log", 8],
        ["raw_iron", 8], ["rotten_flesh", 8], ["gravel", 5], ["raw_copper", 5], ["wildflowers", 4], ["leather", 3], ["raw_gold", 3], ["shield", 2], ["oak_boat", 2], ["bucket", 1],
        ["crafting_table", 1], ["dirt", 1], ["flint_and_steel", 1], ["furnace", 1], ["smoker", 1], ["iron_pickaxe", 1], ["stone_sword", 1], ["water_bucket", 1]
      ],
      armour: true,
      hold: "oak_door"
    });
    assertBreathed(outcomes);
  });

  test("z1l-open B (63.5 min): 10 under the ice of a frozen sea, the open water beside the column over it, a wooden pickaxe, no armour", { skip: !want("ice") }, async (t) => {
    const outcomes = await drowning(t, {
      site: "6w-z1l-ice",
      lastAir: { x: 12324.5, y: 62.4, z: 1573.5 },
      at: { x: 12310.8, y: 51.9, z: 1579.4 },
      air: 11,
      items: [["wooden_pickaxe", 1], ["wooden_sword", 1], ["spruce_log", 5], ["spruce_planks", 5], ["crafting_table", 1]],
      armour: false
    });
    assertBreathed(outcomes);
  });
});
