// Round 9h on the server (docs/phases/9h.md). z7b-s6 (2026-11-23, the line 055c1fa, server 6) died 200.0 min in, in the
// Nether in full gear (a golden helmet, iron, 3 shields, 20 meals, health 20), "burned to death": in findFortress on the
// magma floor of a trench in a basalt delta, off_magma's step off went one up diagonally over a lava hole beside it, the
// bot slid along the basalt into the lava (19.2 to 10.2, alight 15 s, no water in the Nether); "off it" on the magma's
// corner, the body's middle over the hole; findFortress put the bot back on the magma; off_magma jumped 3 s in place
// against a step with the hole beside it before it stepped up on a carried block; burned to death 14 s after the lava.
// The place is the fixture 9h-z7b-magma, read from server 6's DIM-1 r.1.-1.mca after the death (regionSite.ts; the bot's
// own step-up block of 199.83 set back to air), laid in place again in the Nether, the bot waiting on the Nether's roof
// over it (the cave's ceiling is at y 76, the rock solid to the roof). The run's kit (its inventory of 199.34 min).
// The drills (a program standing as the model's, mc.wait run again when cut; the reflexes on):
//   - spot: the bot set on the magma at the run's spots, (587.5, 71, -365.5) (off_magma of 199.65 and 199.68) and
//     (584.5, 71, -365.5) (199.74), cold and alight (8 s of fire from a fire block on the roof, as from the lava);
//   - pool: a magma floor in the arena beside two lava pools in the floor with a strip of floor between them, the way off
//     the other side 5 off; cold and alight (the kit's water bucket works there);
//   - field: a magma field ringed by lava in the floor but for a one-wide gap, the only way off through it past lava;
//   - pit: a one-wide shaft with a magma floor (the step up on a carried block).
// Measured: alive, the lowest health, the ticks in lava, the seconds on magma (on the ground, not sneaking, the block the
// game counts as stood on magma), the jumps in place (a jump landing within 0.15 across of where it rose and no higher;
// those looking straight down are the step up's jump and place that did not take, counted apart, not asserted),
// off_magma's ends (and whether the bot stood on magma at each), the ways (magmaWayOff.ts "magma_way"; none on the line).
// MAGMA9H names the drills (a comma list, all by default), MAGMA9H_REPS the reps (default 3), MAGMA9H_BURN "cold",
// "alight" or both (default). Needs a running server (MC_SERVER, under lockrun).
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { setEndRun } from "./bowLock";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, siteLookup, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.MAGMA9H ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.MAGMA9H_REPS ?? 3);
const BURNS = (process.env.MAGMA9H_BURN ?? "cold,alight").split(",").filter(Boolean) as Array<"cold" | "alight">;
const SITE = "9h-z7b-magma";
const WATCH_MS = 10000;

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

type Kit = Array<[string, number]>;
/** z7b-s6's inventory at 199.34 min (its last state before the death): worn a golden helmet, iron chest, legs and boots, a shield in the off hand. */
const RUN_KIT: Kit = [
  ["netherrack", 120], ["cooked_porkchop", 20], ["coal", 16], ["warped_wart_block", 15], ["nether_wart_block", 14], ["arrow", 10], ["warped_stem", 8], ["bone", 8], ["acacia_log", 8], ["feather", 4],
  ["weeping_vines", 3], ["flint", 3], ["acacia_door", 3], ["crimson_roots", 3], ["shield", 2], ["soul_sand", 2], ["crimson_fungus", 2], ["oak_log", 2], ["brown_wool", 2], ["acacia_boat", 2],
  ["furnace", 2], ["flint_and_steel", 1], ["bucket", 1], ["water_bucket", 1], ["bow", 1], ["crafting_table", 1], ["cooked_chicken", 1], ["crimson_stem", 1], ["iron_sword", 1], ["shroomlight", 1]
];

before(async () => {
  arena = await openArena("Magma9h");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  // The run's: a dragon run, the bow kept for the End.
  setEndRun(arena.bot, true);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  // Rain puts a fire on the body out at once (the arena is under the sky).
  await arena.cmd("weather clear 3600");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of RUN_KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(bot, "netherrack") >= 120 && inventoryCount(bot, "water_bucket") >= 1 && inventoryCount(bot, "shroomlight") >= 1, "the kit", 10000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet", "the kit on", 8000);
  const sword = bot.inventory.items().find((i) => i.name === "iron_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
}

/** When the last watch ended: off_magma leaves a magma floor it found no way off to the program 8 s (MAGMA_LEFT_MS). */
let lastWatchEnd = 0;

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || deaths > 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** Health and food full, no effects; alight (8 s, a fire block at the feet where the bot stands, then gone) when `alight`. */
async function ready(alight: boolean, fireAt: (cell: Vec3) => Promise<string>): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
  if (alight) {
    const cell = bot.entity.position.floored();
    const said = await fireAt(cell);
    try {
      await eventually(() => onFire(bot.entity), "alight", 5000);
    } catch (error) {
      throw new Error(`not alight: the fire's setblock said "${said}", the client has ${bot.blockAt(cell)?.name} at ${cell}: ${String(error)}`);
    }
    await sleep(300);
  }
}

/** The run's place laid again (it holds the bot's own blocks after a rep), the bot on the Nether's roof over it meanwhile. */
const ROOF = { x: 586.5, y: 128, z: -364.5 };

async function layPlace(): Promise<void> {
  const bot = arena.bot;
  const site = readSite(SITE);
  const K = site.kept;
  await quiet();
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${ROOF.x} ${ROOF.y} ${ROOF.z}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && bot.entity.onGround && bot.entity.position.y > 127, "the bot on the Nether's roof, the place's chunks in", 30000);
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 32},y=${K.y0 - 8},z=${K.z0 - 32},dx=${K.x1 - K.x0 + 64},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 64}]`);
  await laySite(nether, site);
  // The trench as the fixture has it at the client, every cell (the lay's thousands of block updates come in after the
  // server has them: a cell still basalt over the head at the client held the step up's jump at 0 in the first runs).
  const want = siteLookup(site);
  const differs = (): string | null => {
    for (let x = 580; x <= 592; x++) for (let y = 69; y <= 76; y++) for (let z = -370; z <= -360; z++) {
      const p = new Vec3(x, y, z);
      if (bot.blockAt(p)?.name !== want(p)?.name) return `${p}: ${bot.blockAt(p)?.name} at the client, ${want(p)?.name} in the fixture`;
    }
    return null;
  };
  await eventually(() => differs() === null, "the place at the client", 20000).catch(() => {
    throw new Error(`the place not at the client: ${differs()}`);
  });
}

interface Watch {
  t0: number;
  started: Array<{ t: number; name: string; why: string }>;
  ended: Array<{ t: number; name: string; outcome: string; at: string; onMagma: boolean }>;
  ways: string[];
  lavaTicks: number;
  magmaTicks: number;
  jumps: number;
  /** Jumps in place not looking straight down (a walk's or a step's against a wall). */
  jumpsInPlace: string[];
  /** Jumps in place looking straight down: the step up's jump and place that did not take (pillar.ts, its three tries). */
  stepUpMisses: string[];
  /** The server's moves back of the bot. */
  forced: number;
  burningTicks: number;
  minHealth: number;
  track: string[];
  died: boolean;
  endOnMagma: boolean;
  endAt: string;
  endSneak: boolean;
}

/** The block the game counts the body as standing on (the nearest its middle among those under its box with their top at the feet; magmaWayOff.ts's rule, here for the line too). */
function stoodOn(p: Vec3): string | null {
  const bot = arena.bot;
  const y = Math.floor(p.y - 1e-3);
  let best: { name: string; d: number } | null = null;
  for (const x of new Set([Math.floor(p.x - 0.3 + 1e-6), Math.floor(p.x + 0.3 - 1e-6)])) {
    for (const z of new Set([Math.floor(p.z - 0.3 + 1e-6), Math.floor(p.z + 0.3 - 1e-6)])) {
      const b = bot.blockAt(new Vec3(x, y, z));
      if (b?.boundingBox !== "block") continue;
      const top = y + Math.min(1, Math.max(...((b as unknown as { shapes?: number[][] }).shapes ?? [[0, 0, 0, 1, 1, 1]]).map((s) => s[4])));
      if (Math.abs(top - p.y) > 0.05) continue;
      const d = (x + 0.5 - p.x) ** 2 + (y + 0.5 - p.y) ** 2 + (z + 0.5 - p.z) ** 2;
      if (!best || d < best.d) best = { name: b.name, d };
    }
  }
  return best?.name ?? null;
}

const onMagmaNow = (): boolean => arena.bot.entity.onGround && !arena.bot.getControlState("sneak") && stoodOn(arena.bot.entity.position) === "magma_block";

/** Watches the bot for `ms` while `during` runs: reactions, the ticks in lava and on magma, the jumps in place, the health. */
async function watch(ms: number, during: (w: Watch) => Promise<void>): Promise<Watch> {
  const bot = arena.bot;
  const t0 = Date.now();
  const w: Watch = { t0, started: [], ended: [], ways: [], lavaTicks: 0, magmaTicks: 0, jumps: 0, jumpsInPlace: [], stepUpMisses: [], forced: 0, burningTicks: 0, minHealth: bot.health, track: [], died: false, endOnMagma: false, endAt: "", endSneak: false };
  const t = (): number => Date.now() - t0;
  const where = (): string => `${bot.entity.position.x.toFixed(2)},${bot.entity.position.y.toFixed(2)},${bot.entity.position.z.toFixed(2)}`;
  const onStart = (d: { name: string; why: string }): void => {
    w.started.push({ t: t(), name: d.name, why: d.why.slice(0, 160) });
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    w.ended.push({ t: t(), name: d.name, outcome: d.outcome.slice(0, 240), at: where(), onMagma: onMagmaNow() });
  };
  const onWay = (d: unknown): void => {
    w.ways.push(`${(t() / 1000).toFixed(2)} ${JSON.stringify(d)}`);
  };
  let wasGround = bot.entity.onGround;
  let rose: Vec3 | null = null;
  let roseDown = false;
  let roseHeld = "";
  let roseTop = 0;
  let roseForced = 0;
  let roseOver = "";
  const onForced = (): void => {
    w.forced += 1;
  };
  const onTick = (): void => {
    const e = bot.entity;
    if ((e as typeof e & { isInLava?: boolean }).isInLava) w.lavaTicks += 1;
    if (onMagmaNow()) w.magmaTicks += 1;
    if (onFire(e)) w.burningTicks += 1;
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    // A jump: off the ground rising; in place when it lands within 0.15 across of where it rose, no higher.
    if (wasGround && !e.onGround && e.velocity.y > 0.2) {
      rose = e.position.clone();
      roseDown = e.pitch < -1.3;
      roseHeld = bot.heldItem?.name ?? "nothing";
      roseTop = e.position.y;
      roseForced = w.forced;
      roseOver = [1, 2, 3].map((dy) => bot.blockAt(e.position.floored().offset(0, dy, 0))?.name ?? "none").join("/");
      w.jumps += 1;
    }
    if (rose) roseTop = Math.max(roseTop, e.position.y);
    if (!wasGround && e.onGround && rose) {
      const across = Math.hypot(e.position.x - rose.x, e.position.z - rose.z);
      if (across < 0.15 && e.position.y < rose.y + 0.5) (roseDown ? w.stepUpMisses : w.jumpsInPlace).push(`${(t() / 1000).toFixed(2)} at ${where()} (${arena.body.reflexes.reacting ?? "-"}, ${roseHeld} in the hand, rose ${(roseTop - rose.y).toFixed(2)}, moved back ${w.forced - roseForced}, over the head ${roseOver})`);
      rose = null;
    }
    wasGround = e.onGround;
  };
  const deathsBefore = deaths;
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("magma_way" as never, onWay as never);
  bot.on("physicsTick", onTick);
  bot.on("forcedMove", onForced);
  let running: Promise<void> | null = null;
  try {
    running = during(w).catch((error: unknown) => {
      w.track.push(`during: ${error instanceof Error ? error.message : String(error)}`);
    });
    while (t() < ms && deaths === deathsBefore) {
      if (w.track.length < 80) w.track.push(`${(t() / 1000).toFixed(1)} ${where()} h${bot.health.toFixed(1)}${onFire(bot.entity) ? " alight" : ""}${onMagmaNow() ? " MAGMA" : ""}${bot.getControlState("sneak") ? " sneak" : ""} ${arena.body.reflexes.reacting ?? "-"}`);
      await sleep(250);
    }
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("magma_way" as never, onWay as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("forcedMove", onForced);
  }
  w.died = deaths !== deathsBefore;
  w.endOnMagma = !w.died && bot.entity.onGround && stoodOn(bot.entity.position) === "magma_block";
  w.endSneak = bot.getControlState("sneak");
  w.endAt = where();
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([running, sleep(5000)]);
  lastWatchEnd = Date.now();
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
  const magma = w.started.filter((s) => s.name === "off_magma").length;
  const summary = `${label}: ${w.died ? "DIED" : `alive at health ${arena.bot.health.toFixed(1)}`}, min health ${w.minHealth.toFixed(1)}, lava ticks ${w.lavaTicks}, on magma ${(w.magmaTicks / 20).toFixed(2)} s, jumps ${w.jumps}, in place ${w.jumpsInPlace.length}, step-up misses ${w.stepUpMisses.length}, moved back ${w.forced}, burning ticks ${w.burningTicks}, off_magma ${magma}, at the end ${w.endAt}${w.endOnMagma ? " ON MAGMA" : ""}${w.endSneak ? " sneaking" : ""}`;
  const lines = [
    summary,
    `${label} reactions: ${JSON.stringify(w.started.map((s) => `${(s.t / 1000).toFixed(2)} ${s.name}: ${s.why}`))}`,
    `${label} ended: ${JSON.stringify(w.ended.map((e) => `${(e.t / 1000).toFixed(2)} ${e.name}: ${e.outcome} at ${e.at}${e.onMagma ? " ON MAGMA" : ""}`))}`,
    `${label} ways: ${JSON.stringify(w.ways)}`,
    `${label} jumps in place: ${JSON.stringify(w.jumpsInPlace)}; step-up misses: ${JSON.stringify(w.stepUpMisses)}`,
    `${label} track: ${w.track.join(" | ")}`
  ];
  for (const l of lines) {
    t.diagnostic(l);
    console.log(l);
  }
  return summary;
}

/** What the fix holds to in every rep: alive, never in lava, at most one jump in place (the step up's misses apart), off_magma never ends with the bot on magma, not on magma at the end. */
function faults(rep: string, w: Watch): string[] {
  const bad: string[] = [];
  if (w.died) bad.push(`${rep}: died`);
  if (w.lavaTicks > 0) bad.push(`${rep}: ${w.lavaTicks} ticks in lava`);
  if (w.jumpsInPlace.length > 1) bad.push(`${rep}: ${w.jumpsInPlace.length} jumps in place`);
  if (w.started.every((s) => s.name !== "off_magma")) bad.push(`${rep}: no off_magma`);
  for (const e of w.ended.filter((x) => x.name === "off_magma" && x.onMagma)) bad.push(`${rep}: off_magma ended on the magma (${e.outcome.slice(0, 80)})`);
  if (w.endOnMagma && !w.endSneak) bad.push(`${rep}: on the magma at the end, not sneaking`);
  return bad;
}

async function waitOutTheQuiet(): Promise<void> {
  const left = lastWatchEnd + 8500 - Date.now();
  if (left > 0) await sleep(left);
}

/** The run's spots on the magma (the feet), the reflexes off until the bot stands there. */
const SPOTS: Array<{ name: string; at: { x: number; y: number; z: number }; what: string }> = [
  { name: "first", at: { x: 587.5, y: 71, z: -365.5 }, what: "on the magma at (587, 70, -366), the lava hole at (585..586, 70, -366) west of it (off_magma of 199.65 and 199.68)" },
  { name: "third", at: { x: 584.5, y: 71, z: -365.5 }, what: "on the magma at (584, 70, -366), the lava hole east of it (off_magma of 199.74: 3 s of jumps in place)" }
];

for (const spot of SPOTS) {
  for (const burn of BURNS) {
    test(`spot ${spot.name} ${burn}: set ${spot.what}, ${burn}, a program standing: off the magma never into the lava, no jumps in place`, { skip: !want("spot") }, async (t: TestContext) => {
      const bad: string[] = [];
      const lines: string[] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        await layPlace();
        await kit();
        await waitOutTheQuiet();
        await ready(burn === "alight", (c) => nether(`setblock ${c.x} ${c.y} ${c.z} minecraft:fire`));
        if (burn === "alight") await nether(`setblock ${Math.floor(ROOF.x)} ${Math.floor(ROOF.y)} ${Math.floor(ROOF.z)} minecraft:air`);
        await nether(`tp {bot} ${spot.at.x} ${spot.at.y} ${spot.at.z} 90 0`);
        await eventually(() => Math.abs(arena.bot.entity.position.x - spot.at.x) < 0.05 && Math.abs(arena.bot.entity.position.z - spot.at.z) < 0.05 && arena.bot.entity.onGround, "on the magma", 10000);
        const w = await watch(WATCH_MS, async (w0) => {
          arena.body.reflexes.start();
          await standing(w0.t0 + WATCH_MS);
        });
        lines.push(report(t, `SPOT ${spot.name} ${burn} ${rep}`, w));
        bad.push(...faults(`rep ${rep}`, w));
        await quiet();
      }
      for (const l of lines) console.log(`SUMMARY ${l}`);
      assert.deepEqual(bad, []);
    });
  }
}

/** The arena built for a variant (cells set into its stone floor and over it), the bot made ready aside (alight there: a fire at its feet, then gone), then set on the magma. */
async function variant(build: () => Promise<void>, built: Array<[number, number, number, string]>, at: { dx: number; dz: number }, alight: boolean): Promise<void> {
  await quiet();
  await arena.reset();
  // Out of the way while the variant is built (the pit's walls go where the reset left the bot).
  const aside = arena.at(9, 0, 9);
  await ow(`tp {bot} ${aside.x + 0.5} ${aside.y} ${aside.z + 0.5}`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - (aside.x + 0.5)) < 0.05 && arena.bot.entity.onGround, "aside", 10000);
  await build();
  // What was built at the client before the bot goes in (a cell still stone over the head holds a jump at 0).
  await eventually(() => built.every(([dx, dy, dz, name]) => arena.bot.blockAt(new Vec3(arena.at(dx, dy, dz).x, arena.at(dx, dy, dz).y, arena.at(dx, dy, dz).z))?.name === name), "the variant at the client", 10000);
  await kit();
  await waitOutTheQuiet();
  await ready(alight, (c) => ow(`setblock ${c.x} ${c.y} ${c.z} minecraft:fire`));
  if (alight) await ow(`setblock ${aside.x} ${aside.y} ${aside.z} minecraft:air`);
  const p = arena.at(at.dx, 0, at.dz);
  await ow(`tp {bot} ${p.x + 0.5} ${p.y} ${p.z + 0.5} -90 0`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - (p.x + 0.5)) < 0.05 && Math.abs(arena.bot.entity.position.z - (p.z + 0.5)) < 0.05 && arena.bot.entity.onGround, "on the magma", 10000);
}

const fillRel = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<string> => {
  const a = arena.at(x0, y0, z0);
  const b = arena.at(x1, y1, z1);
  return ow(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} ${block}`);
};

const VARIANTS: Array<{ name: string; what: string; at: { dx: number; dz: number }; build: () => Promise<void>; built: Array<[number, number, number, string]> }> = [
  {
    name: "pool",
    what: "magma x -3..2 beside two lava pools in the floor (x 3 and x 5) with a strip of stone between, stone west from x -4",
    at: { dx: 1, dz: 0 },
    build: async () => {
      await fillRel(-3, -1, -9, 2, -1, 9, "minecraft:magma_block");
      await fillRel(3, -1, -9, 3, -1, 9, "minecraft:lava");
      await fillRel(5, -1, -9, 5, -1, 9, "minecraft:lava");
    },
    built: [[1, -1, 0, "magma_block"], [-3, -1, 9, "magma_block"], [3, -1, 0, "lava"], [5, -1, 9, "lava"], [-4, -1, 0, "stone"]]
  },
  {
    name: "field",
    what: "a magma field (x and z -2..2) ringed by lava in the floor, the one way off a gap at (3, 0) east, stone beyond",
    at: { dx: 0, dz: 0 },
    build: async () => {
      await fillRel(-3, -1, -3, 3, -1, 3, "minecraft:lava");
      await fillRel(-2, -1, -2, 2, -1, 2, "minecraft:magma_block");
      await fillRel(3, -1, 0, 3, -1, 0, "minecraft:stone");
    },
    built: [[0, -1, 0, "magma_block"], [3, -1, 0, "stone"], [3, -1, 1, "lava"], [-3, -1, -3, "lava"], [2, -1, 2, "magma_block"]]
  },
  {
    name: "pit",
    what: "a one-wide shaft 4 deep with a magma floor",
    at: { dx: 0, dz: 0 },
    build: async () => {
      await fillRel(-2, 0, -2, 2, 3, 2, "minecraft:stone");
      await fillRel(0, 0, 0, 0, 3, 0, "minecraft:air");
      await fillRel(0, -1, 0, 0, -1, 0, "minecraft:magma_block");
    },
    built: [[0, -1, 0, "magma_block"], [0, 0, 0, "air"], [0, 1, 0, "air"], [0, 2, 0, "air"], [0, 3, 0, "air"], [1, 3, 0, "stone"], [-1, 0, 0, "stone"]]
  }
];

for (const v of VARIANTS) {
  for (const burn of BURNS) {
    test(`${v.name} ${burn}: ${v.what}, ${burn}, a program standing: off the magma never into the lava, no jumps in place`, { skip: !want(v.name) }, async (t: TestContext) => {
      const bad: string[] = [];
      const lines: string[] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        await variant(v.build, v.built, v.at, burn === "alight");
        const w = await watch(WATCH_MS, async (w0) => {
          arena.body.reflexes.start();
          await standing(w0.t0 + WATCH_MS);
        });
        lines.push(report(t, `${v.name.toUpperCase()} ${burn} ${rep}`, w));
        bad.push(...faults(`rep ${rep}`, w));
      }
      for (const l of lines) console.log(`SUMMARY ${l}`);
      assert.deepEqual(bad, []);
    });
  }
}
