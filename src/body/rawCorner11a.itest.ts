// Round 11a (docs/phases/11a.md): z10r-s4's death (line 7f184d0, server 4, 127.0 min, "tried to swim in lava") at its own
// place, the Nether at (-2155, 37, 815), laid again from the fixture read on server 4 after the run (11a-z10r-s4-step: x
// -2175 to -2135, y 24 to 48, z 800 to 830). A basalt delta's cavern: the run's goTo (-2156, 36, 814) range 2 went up onto
// (-2154, 37, 817), dug two blocks there (inferred: (-2155, 38/39, 817), put back here), stepped down one onto (-2155, 36,
// 816) and dropped 2 onto the lone block (-2155, 34, 815) at a wall's corner, the column (-2155, 814) beside it open down
// to the lava sea at y 31. From the node with the digs on the plugin aims at the nodes' raw corners (its postProcessPath
// centres only the nodes before it): the drop at (-2155.0, 815.0) on the wall's face; the body slid along the wall past the
// block's edge and fell into the lava.
// Cases (RAW11A=stand,death,nodig; RAW11A_REPS=n; RAW11A_ASSERT=0 logs only; RAW11A_LOG=<dir> per-tick logs; RAW11A_TREE=
// line|fix names the tree in the rows):
//   stand   the walk as the plugin made it from the stand (-2153.5, 38, 817.5): runGoal to the goal, the digs first, then the
//           step down and the drop (the reflexes off, fire resistance: a fall measured, not burnt);
//   death   the run's program (mc.goTo (-2156, 36, 814) range 2) from the walk's start (-2144.5, 36, 815.5), the reflexes on;
//   nodig   the stand's walk with the two blocks not put back (no dig: the plugin centres every node), the control.
// Needs a running server; servers in the pool by MC_SERVER. Its world must be z10r-s4's (server 4).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test, type TestContext } from "node:test";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { runGoal, stopNavigation } from "./nav";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, siteLookup, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.RAW11A ?? "stand,death,nodig").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.RAW11A_REPS ?? 1);
const CHECK = process.env.RAW11A_ASSERT !== "0";
const LOG_DIR = process.env.RAW11A_LOG ?? "";
const TREE = process.env.RAW11A_TREE ?? "fix";

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const overworld = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

type Kit = Array<[string, number]>;
type Box = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };

/**
 * z10r-s4's inventory at 126.9 min (its state then; worn a golden helmet, iron chest, legs and boots, a shield in the off
 * hand), the hotbar's order first (the stone pickaxe in hand: the walk's digs).
 */
const RUN_KIT: Kit = [
  ["cobblestone", 29], ["lava_bucket", 1], ["stone_pickaxe", 1], ["flint_and_steel", 1], ["diamond_sword", 1], ["cobbled_deepslate", 60], ["cooked_mutton", 24], ["water_bucket", 1], ["bucket", 1],
  ["cobbled_deepslate", 17], ["coal", 37], ["cooked_porkchop", 28], ["oak_planks", 23], ["gravel", 17], ["arrow", 7], ["flint", 7], ["white_wool", 6], ["basalt", 3], ["oak_door", 3], ["shield", 2],
  ["cooked_chicken", 2], ["oak_boat", 2], ["stick", 2], ["cooked_beef", 1], ["crafting_table", 1], ["diamond_pickaxe", 1], ["furnace", 1], ["iron_helmet", 1], ["iron_ingot", 1], ["iron_pickaxe", 1]
];

const SITE = readSite("11a-z10r-s4-step");
/** The part laid again before each rep: the cavern round the walk, the column and the lava sea under it. */
const PART: Box = { x0: -2162, x1: -2140, y0: 26, y1: 44, z0: 808, z1: 822 };
/** The lava escape's block after the death (in the fixture, read after it): lava at the case. */
const AFTER_DEATH: Array<[number, number, number]> = [[-2156, 31, 814]];
/** The two blocks the walk dug at the stand (inferred, section 3.2 of the record): basalt again. */
const DUG: Array<[number, number, number]> = [
  [-2155, 39, 817],
  [-2155, 38, 817]
];
const ROOF = { x: -2154.5, y: 128, z: 815.5 };
/** The walk's start (off_magma's end), the stand (the plugin's stop and digs), the goal, the lone block, the column. */
const START = { x: -2144.5, y: 36, z: 815.5 };
const STAND = { x: -2153.5, y: 38, z: 817.5 };
const GOAL = { x: -2156, y: 36, z: 814 };
const LANDING = { x: -2155, y: 34, z: 815 };
let siteLaid = false;

before(async () => {
  arena = await openArena("Raw11a");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  if (siteLaid) await unloadSite(nether, SITE).catch(() => undefined);
  await overworld("tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

/** The part of a fixture in `box`, as a fixture of its own (9o's crop). */
function crop(site: SiteFixture, box: Box): SiteFixture {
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

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The place laid (whole once, then its part), the dug blocks back or not, the mobs gone, the bot on the Nether's roof meanwhile; checked at the client. */
async function layPlace(dug: boolean): Promise<void> {
  const bot = arena.bot;
  await quiet();
  const K = SITE.kept;
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${ROOF.x} ${ROOF.y} ${ROOF.z}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && bot.entity.onGround && bot.entity.position.y > 127, "the bot on the Nether's roof, the place's chunks in", 30000);
  if (!siteLaid) {
    const t0 = Date.now();
    await laySite(nether, SITE);
    siteLaid = true;
    await sleep(2500);
    console.error(`11a: the place laid in ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 32},y=${K.y0},z=${K.z0 - 32},dx=${K.x1 - K.x0 + 64},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 64}]`);
  await laySite(nether, crop(SITE, PART));
  for (const [x, y, z] of AFTER_DEATH) await nether(`setblock ${x} ${y} ${z} minecraft:lava`);
  if (dug) for (const [x, y, z] of DUG) await nether(`setblock ${x} ${y} ${z} minecraft:basalt`);
  await sleep(1500);
  const fixture = siteLookup(SITE);
  const expected = (p: Vec3): string | undefined => {
    if (DUG.some(([x, y, z]) => p.x === x && p.y === y && p.z === z)) return dug ? "basalt" : "air";
    if (AFTER_DEATH.some(([x, y, z]) => p.x === x && p.y === y && p.z === z)) return "lava";
    return fixture(p)?.name;
  };
  const same = (name: string | undefined): string | undefined => (name === "cave_air" ? "air" : name);
  const differs = (): string | null => {
    for (let x = PART.x0; x <= PART.x1; x++) for (let y = 32; y <= PART.y1; y++) for (let z = PART.z0; z <= PART.z1; z++) {
      const p = new Vec3(x, y, z);
      const want = same(expected(p));
      if (same(bot.blockAt(p)?.name) !== want) return `${p}: ${bot.blockAt(p)?.name} at the client, ${want} wanted`;
    }
    return null;
  };
  await eventually(() => differs() === null, "the place at the client", 20000).catch(() => {
    throw new Error(`the place not at the client: ${differs()}`);
  });
}

async function giveKit(kit: Kit, hand: string): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of kit) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  const want = (name: string): number => kit.filter(([i]) => i === name).reduce((s, [, n]) => s + n, 0);
  await eventually(() => kit.every(([name]) => inventoryCount(bot, name) >= Math.min(want(name), 1)), "the kit", 10000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield", "the kit on", 8000);
  const held = bot.inventory.items().find((i) => i.name === hand);
  if (held) await bot.equip(held, "hand").catch(() => undefined);
}

async function healed(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
  // A fall into the lava measured, not burnt: the run's walk is what is looked at.
  await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
}

async function toStart(at: { x: number; y: number; z: number }, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await nether(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => Math.abs(bot.entity.position.x - at.x) < 0.05 && Math.abs(bot.entity.position.z - at.z) < 0.05 && Math.abs(bot.entity.position.y - at.y) < 0.2 && bot.entity.onGround, "at the start", 15000).catch(() => {
    const p = bot.entity.position;
    throw new Error(`not at the start (${at.x}, ${at.y}, ${at.z}): at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} ${bot.entity.onGround ? "on the ground" : "in the air"} in ${bot.game.dimension}, health ${bot.health}`);
  });
  await sleep(600);
}

interface Watch {
  lines: string[];
  lavaTicks: number;
  lowest: number;
  minHealth: number;
  held: string[];
  centred: string[];
  plans: string[];
  died: boolean;
  stop(): void;
}

const KEYS: Array<[keyof Arena["bot"]["controlState"], string]> = [
  ["forward", "f"],
  ["back", "b"],
  ["left", "l"],
  ["right", "r"],
  ["jump", "j"],
  ["sprint", "s"],
  ["sneak", "c"]
];

/** Every tick the feet, the keys (after every listener of the tick) and the health; the walk's events and plans. */
function watch(t0: number): Watch {
  const bot = arena.bot;
  const w: Watch = { lines: [], lavaTicks: 0, lowest: bot.entity.position.y, minHealth: bot.health, held: [], centred: [], plans: [], died: false, stop: () => undefined };
  const ms = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  const where = (): string => `${bot.entity.position.x.toFixed(2)},${bot.entity.position.y.toFixed(2)},${bot.entity.position.z.toFixed(2)}`;
  const deathsBefore = deaths;
  const onTick = (): void => {
    const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
    if (!e?.position) return;
    if (e.isInLava) w.lavaTicks += 1;
    w.lowest = Math.min(w.lowest, e.position.y);
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    // Written after the tick's other listeners (a timer of 0): the keys as the physics takes them next tick.
    setImmediate(() => {
      const keys = KEYS.filter(([k]) => bot.controlState[k]).map(([, l]) => l).join("") || "-";
      w.lines.push(`${ms()} ${where()} ${e.onGround ? "g" : "a"} ${keys} h${bot.health.toFixed(1)}`);
    });
  };
  const said = (name: string) => (...a: unknown[]): void => {
    const text = (x: unknown): string => (typeof x === "string" ? x : x && typeof x === "object" ? JSON.stringify(x, (k, v) => (k === "world" || k === "bot" ? undefined : v))?.slice(0, 300) ?? "" : String(x));
    const line = `${ms()} [${name}] ${a.map(text).join(" ").slice(0, 400)}`;
    w.lines.push(line);
    if (name === "step_held" || name === "jump_held" || name === "edge_hold" || name === "recentre_kept") w.held.push(line);
    if (name === "corner_centred") w.centred.push(line);
    if (process.env.RAW11A_TRACE) console.error(line);
  };
  // The plan as the plugin walks it (after every path_update listener: setImmediate), its raw corners whole numbers.
  const onPath = (...a: unknown[]): void => {
    const r = a[0] as { status: string; path: Array<{ x: number; y: number; z: number; toBreak?: unknown[]; toPlace?: unknown[]; parkour?: boolean }> };
    setImmediate(() => {
      const line = `${r.status} at ${where()}: ${r.path.slice(0, 14).map((n) => `${n.x},${n.y},${n.z}${n.toBreak?.length ? ` b${n.toBreak.length}` : ""}${n.toPlace?.length ? ` p${n.toPlace.length}` : ""}${n.parkour ? " J" : ""}`).join(" > ")}`;
      w.plans.push(line);
      w.lines.push(`${ms()} [path_update] ${line}`);
    });
  };
  const events: Array<[string, (...a: unknown[]) => void]> = [
    ["path_update", onPath],
    ...["path_reset", "path_stop", "goal_reached", "staged_walk", "step_held", "jump_held", "edge_hold", "wedged_replan", "idle_replan", "recentre_kept", "corner_centred", "reaction_start", "reaction_end", "lava_escape", "diggingCompleted"].map(
      (n) => [n, said(n)] as [string, (...a: unknown[]) => void]
    )
  ];
  bot.on("physicsTick", onTick);
  for (const [n, f] of events) bot.on(n as never, f as never);
  w.stop = () => {
    w.died = deaths !== deathsBefore;
    bot.removeListener("physicsTick", onTick);
    for (const [n, f] of events) bot.removeListener(n as never, f as never);
  };
  return w;
}

interface Rep {
  row: string;
  w: Watch;
  at: Vec3;
}

/** One rep: the walk, measured; its log written when RAW11A_LOG is set. */
async function rep(t: TestContext, name: string, n: number, reflexes: boolean, walk: () => Promise<{ ok: boolean; text: string }>): Promise<Rep> {
  const bot = arena.bot;
  const t0 = Date.now();
  const w = watch(t0);
  if (reflexes) arena.body.reflexes.start();
  let result: { ok: boolean; text: string };
  try {
    result = await walk();
  } catch (error) {
    result = { ok: false, text: `threw ${error instanceof Error ? error.message : String(error)}` };
  }
  const ms = Date.now() - t0;
  await sleep(1500);
  w.stop();
  await quiet();
  const at = bot.entity.position.clone();
  const into = w.lavaTicks > 0 ? "INTO THE LAVA" : "never in the lava";
  const row = `RAW11A ${TREE} ${name} ${n}: ${w.died ? "DIED" : "alive"}, ${into}, ${(ms / 1000).toFixed(1)} s: ${result.text.slice(0, 220)}; at ${at.x.toFixed(2)},${at.y.toFixed(2)},${at.z.toFixed(2)}; lowest ${w.lowest.toFixed(1)}; lava ticks ${w.lavaTicks}; min health ${w.minHealth.toFixed(1)}; centred ${w.centred.map((l) => l.replace(/^.*aimed at the middle: /, "")).join(" | ") || "none"}; held ${w.held.length}; first plan ${(w.plans[0] ?? "").slice(0, 300)}`;
  t.diagnostic(row);
  console.log(row);
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${TREE}-${name}-${n}.txt`), `${row}\n${w.lines.join("\n")}\n`);
  }
  if (w.died || bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  return { row, w, at };
}

async function program(code: string, timeoutMs: number): Promise<{ ok: boolean; text: string }> {
  const r = await arena.body.runProgram(code, { timeoutMs });
  return r.status === "ok" ? { ok: true, text: `ok ${JSON.stringify(r.value ?? null).slice(0, 200)}` } : { ok: false, text: `${r.status}: ${(r.error?.message ?? "").slice(0, 300)}` };
}

const onTheLanding = (p: Vec3): boolean => Math.floor(p.x) === LANDING.x && Math.floor(p.z) === LANDING.z && Math.abs(p.y - (LANDING.y + 1)) < 0.1;

for (let n = 1; n <= REPS; n++) {
  test(`stand ${n}: the plugin's walk from the stand (-2153.5, 38, 817.5) with its two digs, the step down and the drop of 2 onto the lone block: never into the lava`, { skip: !want("stand"), timeout: 300_000 }, async (t) => {
    await layPlace(true);
    await giveKit(RUN_KIT, "stone_pickaxe");
    await toStart(STAND, 135);
    await healed();
    const r = await rep(t, "stand", n, false, async () => {
      await runGoal(arena.body.context(), new goals.GoalNear(GOAL.x, GOAL.y, GOAL.z, 2), 30000, "off the magma");
      return { ok: true, text: "reached" };
    });
    if (CHECK) {
      assert.ok(!r.w.died, "alive");
      assert.equal(r.w.lavaTicks, 0, "never in the lava");
      assert.ok(r.w.lowest > 34.9, `never off the lone block: lowest y ${r.w.lowest.toFixed(1)}`);
      assert.ok(onTheLanding(r.at), `on the lone block: at ${r.at}`);
    }
  });

  test(`death ${n}: the run's goTo (-2156, 36, 814) range 2 from the walk's start (-2144.5, 36, 815.5), the reflexes on: never into the lava`, { skip: !want("death"), timeout: 300_000 }, async (t) => {
    await layPlace(true);
    await giveKit(RUN_KIT, "stone_pickaxe");
    await toStart(START, 90);
    await healed();
    const r = await rep(t, "death", n, true, () => program("const r=await mc.goTo({x:-2156,y:36,z:814},{range:2,timeoutMs:30000}); return r;", 60000));
    if (CHECK) {
      assert.ok(!r.w.died, "alive");
      assert.equal(r.w.lavaTicks, 0, "never in the lava");
      assert.ok(r.w.lowest > 34.9, `never below the lone block: lowest y ${r.w.lowest.toFixed(1)}`);
    }
  });

  test(`nodig ${n}: the stand's walk with nothing to dig (the plugin centres every node): onto the lone block`, { skip: !want("nodig"), timeout: 300_000 }, async (t) => {
    await layPlace(false);
    await giveKit(RUN_KIT, "stone_pickaxe");
    await toStart(STAND, 135);
    await healed();
    const r = await rep(t, "nodig", n, false, async () => {
      await runGoal(arena.body.context(), new goals.GoalNear(GOAL.x, GOAL.y, GOAL.z, 2), 30000, "off the magma");
      return { ok: true, text: "reached" };
    });
    if (CHECK) {
      assert.ok(!r.w.died, "alive");
      assert.equal(r.w.lavaTicks, 0, "never in the lava");
      assert.ok(r.w.lowest > 34.9, `never off the lone block: lowest y ${r.w.lowest.toFixed(1)}`);
    }
  });
}
