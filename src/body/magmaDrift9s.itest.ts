// Round 9s on the server (docs/phases/9s.md). z9r-s3 (2026-11-24, the line 268b322, server 3) died 177.69 min in, in the
// Nether in full gear (a golden helmet, iron, a diamond sword, 3 shields, health 20), "tried to swim in lava": in
// mc.pearlHunt the walk toward a lone enderman took it from the warped forest's floor (y 57) down to the lava sea's shore
// (y 33), a lava bridge of one block, no path on; the walk back up stepped onto a magma step (801, 33, -2960) and
// off_magma took the way to (796, 35, -2963) across a gap in the shore: the lava sea 2 under the shore's level there, the
// cell with it 4 below beside it, both past 9h's looks (lavaOnWay 2 down, lavaBesideStand 3). The step guard let go of the
// keys three times and the drift's hold held sneak twice, and the walk pressed forward again and let go of sneak each
// time (walkToCell's 50 ms loop): into the lava at (798.9, 31.4, -2961.1), no footing, dead in 6 s.
// The place is the fixture 9s-z9r-magma, read from server 3's Nether after the death (dumpSite.ts; the lava escape's two
// wall-off blocks set back to lava), laid in place once, its part round the magma again before each rep; the bot waits on
// the Nether's roof over it meanwhile. The run's kit (its inventory of 177.51 min).
// The drills:
//   - sneak: the vanilla fact, on the run's magma step (801, 33, -2960), the reflexes off: sneak held 8 s, then not 4 s;
//     the hurts counted in each;
//   - spot: the bot set where the magma first hurt it (801.7, 34, -2959.9), facing east as it walked, a program standing
//     (mc.wait, again when cut, as the model's), the reflexes on, 12 s: alive, lava ticks, off_magma's ways and ends;
//   - between: the same with no program running (the model's turn) 30 s, measured only: what follows the step up;
//   - walk: off_magma's walk alone to the line's cell (796, 35, -2963) from the same spot, the reaction's name set, the
//     reflexes off, fire resistance (the drill asks only whether the walk goes into the lava): `edgeStops` off (the line's
//     walk) and on (the fix's).
// MAGMA9S names the drills (a comma list, all by default), MAGMA9S_REPS the reps (default 4). Needs a running server
// (MC_SERVER, under lockrun).
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { setEndRun } from "./bowLock";
import { walkToCell } from "./fireWayOut";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, siteLookup, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.MAGMA9S ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.MAGMA9S_REPS ?? 4);
const SITE = readSite("9s-z9r-magma");
/** The part laid again before each rep: the magma steps, the bridge, the gap and the west shore, the lava under them. */
const PART = { x0: 792, x1: 810, y0: 29, y1: 42, z0: -2968, z1: -2952 };
/** Where the magma first hurt the bot (177.58 min), and the run's walk's way off it. */
const SPOT = { x: 801.7, y: 34, z: -2959.9 };
const LINE_CELL = new Vec3(796, 35, -2963);
/** The Nether's roof over the place, where the bot waits while it is laid. */
const ROOF = { x: 803.5, y: 128, z: -2958.5 };
const WATCH_MS = 12000;

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

/** The part of a fixture in `box`, as a fixture of its own (9o's crop). */
function crop(site: SiteFixture, box: typeof PART): SiteFixture {
  const rows: SiteFixture["rows"] = [];
  for (const [y, z, runs] of site.rows) {
    if (y < box.y0 || y > box.y1 || z < box.z0 || z > box.z1) continue;
    const out: Array<[number, number, number]> = [];
    for (const [dx, length, i] of runs) {
      const a = Math.max(site.kept.x0 + dx, box.x0);
      const b = Math.min(site.kept.x0 + dx + length - 1, box.x1);
      if (a <= b) out.push([a - box.x0, b - a + 1, i]);
    }
    rows.push([y, z, out]);
  }
  return { ...site, name: `${site.name} (part)`, kept: { ...box }, rows };
}

type Kit = Array<[string, number]>;
/** z9r-s3's inventory at 177.51 min (the state before the death); worn a golden helmet, iron chest, legs and boots, a shield in the off hand, the diamond sword in the hand. */
const RUN_KIT: Kit = [
  ["netherrack", 75], ["cobbled_deepslate", 49], ["gravel", 16], ["coal", 15], ["acacia_planks", 11], ["acacia_log", 9], ["warped_stem", 7], ["stick", 6], ["bone", 6], ["ender_pearl", 6],
  ["cooked_porkchop", 6], ["arrow", 5], ["feather", 4], ["gold_nugget", 3], ["shield", 2], ["chicken", 2], ["oak_door", 2], ["stone_pickaxe", 2], ["acacia_boat", 2], ["bucket", 1],
  ["furnace", 1], ["flint", 1], ["flint_and_steel", 1], ["water_bucket", 1], ["iron_helmet", 1], ["diamond_sword", 1]
];

before(async () => {
  arena = await openArena("Magma9s");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  // The run's: a dragon run, the bow kept for the End, the pearls kept.
  setEndRun(arena.bot, true);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await toRoof();
  const laid = Date.now();
  await laySite(nether, SITE);
  console.error(`9s: the site laid in ${Math.round((Date.now() - laid) / 1000)} s`);
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await unloadSite(nether, SITE).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

async function toRoof(): Promise<void> {
  const bot = arena.bot;
  const K = SITE.kept;
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${ROOF.x} ${ROOF.y} ${ROOF.z}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && bot.entity.onGround && bot.entity.position.y > 127, "the bot on the Nether's roof, the place's chunks in", 30000);
}

async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of RUN_KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(bot, "netherrack") >= 75 && inventoryCount(bot, "diamond_sword") >= 1 && inventoryCount(bot, "water_bucket") >= 1, "the kit", 10000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet", "the kit on", 8000);
  const sword = bot.inventory.items().find((i) => i.name === "diamond_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
}

/** The part round the magma laid again (the bot's blocks of the last rep gone), the bot on the roof meanwhile, the place checked at the client. */
async function layPart(): Promise<void> {
  const bot = arena.bot;
  await quiet();
  await toRoof();
  const P = PART;
  await nether(`kill @e[type=!minecraft:player,x=${P.x0 - 32},y=${P.y0 - 8},z=${P.z0 - 32},dx=${P.x1 - P.x0 + 64},dy=${P.y1 - P.y0 + 40},dz=${P.z1 - P.z0 + 64}]`);
  await laySite(nether, crop(SITE, P));
  const fixture = siteLookup(SITE);
  // Nylium under a block turns to netherrack on a random tick (the lay fills the box with netherrack first): the same floor.
  const same = (name: string | undefined): string | undefined => (name === "warped_nylium" ? "netherrack" : name);
  const differs = (): string | null => {
    for (let x = 794; x <= 806; x++) for (let y = 30; y <= 40; y++) for (let z = -2966; z <= -2956; z++) {
      const p = new Vec3(x, y, z);
      if (same(bot.blockAt(p)?.name) !== same(fixture(p)?.name)) return `${p}: ${bot.blockAt(p)?.name} at the client, ${fixture(p)?.name} in the fixture`;
    }
    return null;
  };
  await eventually(() => differs() === null, "the place at the client", 20000).catch(() => {
    throw new Error(`the place not at the client: ${differs()}`);
  });
}

async function ready(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
}

async function toSpot(yaw: number): Promise<void> {
  await nether(`tp {bot} ${SPOT.x} ${SPOT.y} ${SPOT.z} ${yaw} 0`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - SPOT.x) < 0.05 && Math.abs(arena.bot.entity.position.z - SPOT.z) < 0.05 && arena.bot.entity.onGround, "on the magma", 10000);
}

interface Watch {
  t0: number;
  started: string[];
  ended: string[];
  ways: string[];
  held: string[];
  lavaTicks: number;
  firstLava: string;
  minHealth: number;
  track: string[];
  died: boolean;
  endAt: string;
  endOn: string;
  placed: number;
}

function stoodOn(p: Vec3): string {
  const bot = arena.bot;
  const y = Math.floor(p.y - 1e-3);
  let best: { name: string; d: number } | null = null;
  for (const x of new Set([Math.floor(p.x - 0.3 + 1e-6), Math.floor(p.x + 0.3 - 1e-6)])) {
    for (const z of new Set([Math.floor(p.z - 0.3 + 1e-6), Math.floor(p.z + 0.3 - 1e-6)])) {
      const b = bot.blockAt(new Vec3(x, y, z));
      if (b?.boundingBox !== "block") continue;
      const d = (x + 0.5 - p.x) ** 2 + (z + 0.5 - p.z) ** 2;
      if (!best || d < best.d) best = { name: b.name, d };
    }
  }
  return best?.name ?? "air";
}

/** Watches the bot for `ms` while `during` runs: the reactions, the ways, the guard's holds, the ticks in lava, the health. */
async function watch(ms: number, during: (w: Watch) => Promise<void>): Promise<Watch> {
  const bot = arena.bot;
  const t0 = Date.now();
  const blocksBefore = inventoryCount(bot, "netherrack") + inventoryCount(bot, "cobbled_deepslate") + inventoryCount(bot, "gravel");
  const w: Watch = { t0, started: [], ended: [], ways: [], held: [], lavaTicks: 0, firstLava: "", minHealth: bot.health, track: [], died: false, endAt: "", endOn: "", placed: 0 };
  const t = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  const where = (): string => `${bot.entity.position.x.toFixed(2)},${bot.entity.position.y.toFixed(2)},${bot.entity.position.z.toFixed(2)}`;
  const onStart = (d: { name: string; why: string }): void => void w.started.push(`${t()} ${d.name}: ${d.why.slice(0, 120)}`);
  const onEnd = (d: { name: string; outcome: string }): void => void w.ended.push(`${t()} ${d.name}: ${d.outcome.slice(0, 260)} at ${where()}`);
  const onWay = (d: unknown): void => void w.ways.push(`${t()} ${JSON.stringify(d)}`);
  const onHeld = (what: unknown): void => void w.held.push(`${t()} ${String(what).slice(0, 140)}`);
  const onTick = (): void => {
    const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
    if (e.isInLava) {
      if (w.lavaTicks === 0) w.firstLava = `${t()} at ${where()}`;
      w.lavaTicks += 1;
    }
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
  };
  const deathsBefore = deaths;
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("magma_way" as never, onWay as never);
  bot.on("step_held" as never, onHeld as never);
  bot.on("edge_hold" as never, onHeld as never);
  bot.on("physicsTick", onTick);
  let running: Promise<void> | null = null;
  try {
    running = during(w).catch((error: unknown) => {
      w.track.push(`during: ${error instanceof Error ? error.message : String(error)}`);
    });
    while (Date.now() - t0 < ms && deaths === deathsBefore) {
      if (w.track.length < 60) w.track.push(`${t()} ${where()} h${bot.health.toFixed(1)}${bot.getControlState("sneak") ? " sneak" : ""} ${arena.body.reflexes.reacting ?? "-"}`);
      await sleep(200);
    }
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("magma_way" as never, onWay as never);
    bot.removeListener("step_held" as never, onHeld as never);
    bot.removeListener("edge_hold" as never, onHeld as never);
    bot.removeListener("physicsTick", onTick);
  }
  w.died = deaths !== deathsBefore;
  w.endAt = w.died ? "dead" : where();
  w.endOn = w.died ? "-" : stoodOn(bot.entity.position);
  w.placed = w.died ? -1 : blocksBefore - (inventoryCount(bot, "netherrack") + inventoryCount(bot, "cobbled_deepslate") + inventoryCount(bot, "gravel"));
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([running, sleep(5000)]);
  return w;
}

/** The program the bot stands in, again whenever it is cut (as the model calls again), until `until`. */
async function standing(until: number): Promise<void> {
  while (Date.now() < until - 500) {
    const left = until - Date.now();
    await arena.body.runProgram(`await mc.wait(${Math.max(500, left - 300)}); return "waited";`, { timeoutMs: left + 2000 }).catch(() => undefined);
    await sleep(300);
  }
}

function report(t: TestContext, label: string, w: Watch): string {
  const summary = `${label}: ${w.died ? "DIED" : `alive at health ${arena.bot.health.toFixed(1)}`}, min health ${w.minHealth.toFixed(1)}, lava ticks ${w.lavaTicks}${w.firstLava ? ` (first ${w.firstLava})` : ""}, keys let go ${w.held.filter((h) => /keys let go/.test(h)).length}, drift held ${w.held.filter((h) => /sneak held/.test(h)).length}, blocks placed ${w.placed}, at the end ${w.endAt} on ${w.endOn}`;
  const lines = [summary, `${label} reactions: ${JSON.stringify(w.started)}`, `${label} ended: ${JSON.stringify(w.ended)}`, `${label} ways: ${JSON.stringify(w.ways)}`, `${label} held: ${JSON.stringify(w.held.slice(0, 12))}`, `${label} track: ${w.track.join(" | ")}`];
  for (const l of lines) {
    t.diagnostic(l);
    console.log(l);
  }
  return summary;
}

test("sneak: on the run's magma step, sneaking 8 s takes no hurt; standing on it 4 s not sneaking does (the vanilla fact)", { skip: !want("sneak") }, async (t: TestContext) => {
  const bot = arena.bot;
  const lines: string[] = [];
  const bad: string[] = [];
  for (let rep = 1; rep <= Math.min(REPS, 2); rep++) {
    await layPart();
    await kit();
    await ready();
    // On the step's middle, sneak pressed before the feet touch it (set there from the roof, falling 0 blocks: the tp puts the feet on it).
    bot.setControlState("sneak", true);
    await sleep(300);
    await nether(`tp {bot} 801.5 34 -2959.5 90 0`);
    await eventually(() => Math.abs(bot.entity.position.x - 801.5) < 0.05 && bot.entity.onGround, "on the magma", 10000);
    let hurts = 0;
    let last = bot.health;
    const onHealth = (): void => {
      if (bot.health < last - 0.01) hurts += 1;
      last = bot.health;
    };
    bot.on("health", onHealth);
    try {
      await sleep(8000);
      const sneaking = { hurts, health: bot.health, on: stoodOn(bot.entity.position) };
      hurts = 0;
      bot.setControlState("sneak", false);
      await sleep(4000);
      const standingOn = { hurts, health: bot.health, on: stoodOn(bot.entity.position) };
      const line = `SNEAK ${rep}: sneaking 8 s on ${sneaking.on}: ${sneaking.hurts} hurts, health ${sneaking.health.toFixed(1)}; not sneaking 4 s on ${standingOn.on}: ${standingOn.hurts} hurts, health ${standingOn.health.toFixed(1)}`;
      lines.push(line);
      t.diagnostic(line);
      console.log(line);
      if (sneaking.on !== "magma_block" || standingOn.on !== "magma_block") bad.push(`rep ${rep}: not on the magma`);
      if (sneaking.hurts > 0) bad.push(`rep ${rep}: hurt while sneaking`);
      if (standingOn.hurts === 0) bad.push(`rep ${rep}: no hurt while not sneaking`);
    } finally {
      bot.removeListener("health", onHealth);
      bot.clearControlStates();
    }
  }
  for (const l of lines) console.log(`SUMMARY ${l}`);
  assert.deepEqual(bad, []);
});

test("spot: set where the magma first hurt the bot (801.7, 34, -2959.9), a program standing: off the magma never into the lava", { skip: !want("spot") }, async (t: TestContext) => {
  const bad: string[] = [];
  const lines: string[] = [];
  for (let rep = 1; rep <= REPS; rep++) {
    await layPart();
    await kit();
    await ready();
    // Facing east, as it walked up the steps.
    await toSpot(-90);
    const w = await watch(WATCH_MS, async (w0) => {
      arena.body.reflexes.start();
      await standing(w0.t0 + WATCH_MS);
    });
    lines.push(report(t, `SPOT ${rep}`, w));
    if (w.died) bad.push(`rep ${rep}: died`);
    if (w.lavaTicks > 0) bad.push(`rep ${rep}: ${w.lavaTicks} ticks in lava`);
    if (!w.started.some((s) => / off_magma:/.test(s))) bad.push(`rep ${rep}: no off_magma`);
    await quiet();
  }
  for (const l of lines) console.log(`SUMMARY ${l}`);
  assert.deepEqual(bad, []);
});

test("between: set on the spot with no program running (the model's turn), 30 s: what the reflexes do after off_magma's step up (measured, not asserted)", { skip: !want("between") }, async (t: TestContext) => {
  const lines: string[] = [];
  for (let rep = 1; rep <= Math.min(REPS, 2); rep++) {
    await layPart();
    await kit();
    await ready();
    await toSpot(-90);
    const w = await watch(30000, async () => {
      arena.body.reflexes.start();
    });
    lines.push(report(t, `BETWEEN ${rep}`, w));
    await quiet();
  }
  for (const l of lines) console.log(`SUMMARY ${l}`);
});

for (const edgeStops of [false, true]) {
  test(`walk ${edgeStops ? "held" : "line"}: off_magma's walk from the spot to the line's cell (796, 35, -2963) across the gap, edgeStops ${edgeStops}: ${edgeStops ? "held at the edge, out of the lava" : "the run's drift into the lava (shown, not asserted)"}`, { skip: !want("walk") }, async (t: TestContext) => {
    const bot = arena.bot;
    const lines: string[] = [];
    const bad: string[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      await layPart();
      await kit();
      await ready();
      // Fire resistance: the drill asks only whether the walk goes into the lava.
      await arena.cmd("effect give {bot} minecraft:fire_resistance 60 0 true");
      await toSpot(-90);
      setReacting(bot, "off_magma");
      let walked = "";
      const w = await watch(6000, async () => {
        walked = await walkToCell(arena.body.context(), LINE_CELL, { ms: 4000, sprint: false, stallMs: 750, edgeStops, done: (atCell) => atCell && bot.entity.onGround });
      });
      setReacting(bot, null);
      lines.push(report(t, `WALK ${edgeStops ? "held" : "line"} ${rep} (${walked})`, w));
      if (edgeStops && w.lavaTicks > 0) bad.push(`rep ${rep}: ${w.lavaTicks} ticks in lava`);
      await arena.cmd("effect clear {bot}");
      await quiet();
    }
    for (const l of lines) console.log(`SUMMARY ${l}`);
    assert.deepEqual(bad, []);
  });
}
