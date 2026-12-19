// Round 10y (docs/phases/10y.md): z10o-s4's death (line e7f13b9, server 4, 106.6 min, "tried to swim in lava") at its own
// place, the Nether at (2346, 66, 466), laid again from the fixture read on server 4 after the run (10y-z10o-s4-bridge: x
// 2325 to 2365, y 22 to 72, z 450 to 490). A warped fungus's crown at feet 66, the bot's five cobbled deepslate south of
// it (x 2346/2347, z 465 to 467) with one hole at (2346, 65, 466), open 34 down to the lava sea. The model's goTo (2328, 66,
// 477) range 4 found no way on land, the plan with lava bridges a bridge of 10 from (2346, 66, 467) along +z; the walk to
// that shore from (2346.6, 66, 464.6) went over the hole (its plan a simple jump from 465 to 467) and walked off its rim.
// The cause (the record, section 3): the plugin pressed the jump at the rim, and the step guard (nav.ts
// keepStepsOnTheirLanding) judged its "a step instead" with the jump mineflayer had queued for that press: the look jumped
// and landed, the guard let go of the jump with its queue, and the body stepped off the rim.
// Cases (BRIDGE10Y=shore,death,pit,pitJump; BRIDGE10Y_REPS=n; BRIDGE10Y_ASSERT=0 logs only; BRIDGE10Y_LOG=<dir> per-tick
// logs; BRIDGE10Y_TREE=line|fix names the tree in the rows):
//   shore    the walk to the bridge's shore as walkWithBridges makes it (nav.ts runGoal to the shore's cell) from where the
//            run's walk began (2346.6, 66, 464.6) and from the six starts round it the offline lab saw fall on the line;
//   death    the run's program (mc.goTo (2328, 66, 477) range 4) from there, the reflexes on: falls, lava, where it ends;
//   pit      a plain place in the overworld sky: a ledge one block thick over a pit 31 deep to lava, the goal across 10 of
//            open pit: goTo bridges from the ledge's rim (sneak, the first block from the edge);
//   pitJump  the run's crown's end (its hole, the shore a lone block) in the plain pit: the walk to the shore.
// Needs a running server; servers in the pool by MC_SERVER. Its world must be z10o-s4's (server 4) for shore and death.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test, type TestContext } from "node:test";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { forgetLavaBridgePause } from "./lavaBridge";
import { runGoal, stopNavigation } from "./nav";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, siteLookup, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.BRIDGE10Y ?? "shore,death,pit,pitJump").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.BRIDGE10Y_REPS ?? 2);
const CHECK = process.env.BRIDGE10Y_ASSERT !== "0";
const LOG_DIR = process.env.BRIDGE10Y_LOG ?? "";
const TREE = process.env.BRIDGE10Y_TREE ?? "fix";

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const overworld = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

type Kit = Array<[string, number]>;
type Box = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };

/** z10o-s4's inventory at 106.5 min (its state then; worn a golden helmet, iron chest, legs and boots, a shield in the off hand). */
const RUN_KIT: Kit = [
  ["netherrack", 64], ["netherrack", 26], ["cobbled_deepslate", 25], ["cooked_beef", 17], ["cooked_porkchop", 17], ["raw_iron", 17], ["gravel", 16], ["coal", 15], ["feather", 13],
  ["cooked_chicken", 9], ["cooked_mutton", 8], ["oak_log", 8], ["flint", 4], ["warped_roots", 4], ["birch_door", 3], ["ender_pearl", 3], ["shield", 2], ["warped_wart_block", 3],
  ["oak_planks", 2], ["stone_pickaxe", 2], ["white_wool", 2], ["arrow", 1], ["flint_and_steel", 1], ["furnace", 1], ["iron_helmet", 1], ["iron_pickaxe", 1], ["oak_boat", 1], ["stick", 1],
  ["stone_sword", 1], ["warped_nylium", 1], ["water_bucket", 1]
];

const SITE = readSite("10y-z10o-s4-bridge");
/** The part laid again before each rep: the crown, the bot's blocks and the bridge's way (its 10 blocks to z 477), and the lava sea under them (a fall's escape builds there). */
const PARTS: Box[] = [
  { x0: 2336, x1: 2356, y0: 58, y1: 70, z0: 455, z1: 484 },
  { x0: 2336, x1: 2356, y0: 24, y1: 36, z0: 455, z1: 478 }
];
/** The lava escape's blocks after the death (in the fixture, read after it): lava at the case. */
const AFTER_DEATH: Array<[number, number, number]> = [
  [2345, 29, 466],
  [2346, 29, 465],
  [2346, 30, 466]
];
const ROOF = { x: 2346.5, y: 128, z: 466.5 };
/** Where the run's walk to the shore began (the fall's first tick), and the bridge's shore and goal. */
const START = { x: 2346.6, y: 66, z: 464.6 };
const SHORE = { x: 2346, y: 66, z: 467 };
const HOLE = { x: 2346, y: 65, z: 466 };
let siteLaid = false;

before(async () => {
  arena = await openArena("Bridge10y");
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

/** The place laid (whole once, then its parts), the mobs gone, the bot on the Nether's roof meanwhile; the crown checked at the client. */
async function layPlace(): Promise<void> {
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
    console.error(`10y: the place laid in ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 32},y=${K.y0},z=${K.z0 - 32},dx=${K.x1 - K.x0 + 64},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 64}]`);
  for (const part of PARTS) await laySite(nether, crop(SITE, part));
  for (const [x, y, z] of AFTER_DEATH) await nether(`setblock ${x} ${y} ${z} minecraft:lava`);
  const fixture = siteLookup(SITE);
  const P = PARTS[0];
  // 12z (docs/phases/12z.md): the soil under the part's bottom plants, warped roots at y 58 on nylium at y 57, under the part
  // and laid only with the whole place. laySite's base fill covers each plant with a wart block for a moment every lay; a
  // random tick then turns the nylium under it into netherrack, the roots set again do not stay on it, and the check below
  // fails for the rest of the file ("the place not at the client: (2351, 58, 459): air at the client, warped_roots in the
  // fixture"; on the line and on 12z's tree, now and then). The fixture's soil put back, then the plant.
  for (let x = P.x0; x <= P.x1; x++) for (let z = P.z0; z <= P.z1; z++) {
    const plant = fixture(new Vec3(x, P.y0, z))?.name ?? "";
    const soil = fixture(new Vec3(x, P.y0 - 1, z))?.name;
    if (!/roots|fungus|sprouts/.test(plant) || !soil) continue;
    await nether(`setblock ${x} ${P.y0 - 1} ${z} minecraft:${soil}`);
    await nether(`setblock ${x} ${P.y0} ${z} minecraft:${plant}`);
  }
  await sleep(1500);
  const same = (name: string | undefined): string | undefined => (name && /_nylium$/.test(name) ? "netherrack" : name);
  const differs = (): string | null => {
    for (let x = P.x0; x <= P.x1; x++) for (let y = P.y0; y <= P.y1; y++) for (let z = P.z0; z <= P.z1; z++) {
      const p = new Vec3(x, y, z);
      const fix = same(fixture(p)?.name);
      if (same(bot.blockAt(p)?.name) !== fix) return `${p}: ${bot.blockAt(p)?.name} at the client, ${fix} in the fixture`;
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

async function toStart(dim: "the_nether" | "overworld", at: { x: number; y: number; z: number }, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await arena.cmd(`execute in minecraft:${dim} run tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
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
  placed: string[];
  held: string[];
  bridge: string[];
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

/** Every tick the feet, the keys (after every listener of the tick) and the health; the walk's events, its plans, the blocks placed. */
function watch(t0: number): Watch {
  const bot = arena.bot;
  const w: Watch = { lines: [], lavaTicks: 0, lowest: bot.entity.position.y, minHealth: bot.health, placed: [], held: [], bridge: [], died: false, stop: () => undefined };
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
    if (name === "step_held" || name === "jump_held" || name === "edge_hold") w.held.push(line);
    if (name === "lava_bridge") w.bridge.push(line);
    if (process.env.BRIDGE10Y_TRACE) console.error(line);
  };
  const onPath = (...a: unknown[]): void => {
    const r = a[0] as { status: string; path: Array<{ x: number; y: number; z: number; toBreak?: unknown[]; toPlace?: unknown[]; parkour?: boolean }> };
    w.lines.push(`${ms()} [path_update] ${r.status} at ${where()}: ${r.path.slice(0, 14).map((n) => `${n.x},${n.y},${n.z}${n.toBreak?.length ? ` b${n.toBreak.length}` : ""}${n.toPlace?.length ? ` p${n.toPlace.length}` : ""}${n.parkour ? " J" : ""}`).join(" > ")}`);
  };
  const AIRY = /^(air|cave_air|void_air)$/;
  const onUpdate = (old: { name?: string; position?: Vec3 } | null, now: { name?: string; boundingBox?: string; position?: Vec3 } | null): void => {
    if (!old?.position || !now || old.position.distanceTo(bot.entity.position) > 8) return;
    if (now.boundingBox === "block" && (AIRY.test(old.name ?? "") || /^(lava|water)$/.test(old.name ?? ""))) {
      w.placed.push(`${now.name}@${old.position}`);
      w.lines.push(`${ms()} [placed] ${now.name} at ${old.position} (was ${old.name})`);
    }
  };
  const events: Array<[string, (...a: unknown[]) => void]> = [
    ["path_update", onPath],
    ["blockUpdate", onUpdate as (...a: unknown[]) => void],
    ...["path_reset", "path_stop", "goal_reached", "staged_walk", "step_held", "jump_held", "edge_hold", "wedged_replan", "idle_replan", "recentre_kept", "lava_bridge", "bridge_start", "boat_down", "reaction_start", "reaction_end", "lava_escape"].map(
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
  ok: boolean;
  text: string;
  at: Vec3;
}

/** One rep: the walk, measured; its log written when BRIDGE10Y_LOG is set. */
async function rep(t: TestContext, name: string, n: number, reflexes: boolean, walk: () => Promise<{ ok: boolean; text: string }>): Promise<Rep> {
  const bot = arena.bot;
  const t0 = Date.now();
  forgetLavaBridgePause(bot);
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
  const row = `BRIDGE10Y ${TREE} ${name} ${n}: ${w.died ? "DIED" : "alive"}, ${(ms / 1000).toFixed(1)} s: ${result.text.slice(0, 260)}; at ${at.x.toFixed(1)},${at.y.toFixed(1)},${at.z.toFixed(1)}; lowest ${w.lowest.toFixed(1)}; lava ticks ${w.lavaTicks}; min health ${w.minHealth.toFixed(1)}; placed ${w.placed.length}; held ${w.held.length}; bridge ${w.bridge.map((l) => l.replace(/^\S+ \[lava_bridge\] /, "")).join(" | ").slice(0, 600)}`;
  t.diagnostic(row);
  console.log(row);
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${TREE}-${name}-${n}.txt`), `${row}\n${w.lines.join("\n")}\n`);
  }
  if (w.died || bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  return { row, w, ok: result.ok, text: result.text, at };
}

async function program(code: string, timeoutMs: number): Promise<{ ok: boolean; text: string }> {
  const r = await arena.body.runProgram(code, { timeoutMs });
  return r.status === "ok" ? { ok: true, text: `ok ${JSON.stringify(r.value ?? null).slice(0, 200)}` } : { ok: false, text: `${r.status}: ${(r.error?.message ?? "").slice(0, 300)}` };
}

/**
 * The walk's starts for the shore case: the run's (the fall's first tick, its tenths), and the six the offline lab
 * (bridgeStart10y.test.ts's walk over the fixture, the line's guard) saw fall of 45 starts round it.
 */
const STARTS: Array<{ name: string; x: number; z: number }> = [
  { name: "run", x: START.x, z: START.z },
  { name: "a", x: 2346.5, z: 464.525 },
  { name: "b", x: 2346.55, z: 464.525 },
  { name: "c", x: 2346.55, z: 464.575 },
  { name: "d", x: 2346.6, z: 464.575 },
  { name: "e", x: 2346.65, z: 464.575 },
  { name: "f", x: 2346.7, z: 464.575 }
];

// ---- The plain place: the overworld's sky, a ledge one block thick over a pit 31 deep with lava at its foot.

/** The ledge's last cell (the bridge's start, feet), the far shore 11 on along +z: a bridge of 10. */
const C = { x: 9700, y: 150, z: 9500 };
const PIT = { x0: C.x - 6, x1: C.x + 10, y0: C.y - 33, y1: C.y + 8, z0: C.z - 14, z1: C.z + 22 };

/**
 * The pit laid: air, lava at its foot (31 under the ledge's floor), barrier walls round it (the plans stay in it); the
 * ledge (stone, one thick: x 0..5 over z -8..-3, then the run's crown's end: x 0/1 at z -2, x 1 at z -1, x 0/1 at z 0;
 * `hole` leaves (0, -1) open, the run's hole, else it is stone too) and the far shore (x 0/1, z 11..16).
 */
async function layPit(hole: boolean): Promise<void> {
  const bot = arena.bot;
  await quiet();
  await overworld(`forceload add ${PIT.x0 - 2} ${PIT.z0 - 2} ${PIT.x1 + 2} ${PIT.z1 + 2}`);
  await overworld(`fill ${PIT.x0 - 1} ${PIT.y0} ${PIT.z0 - 1} ${PIT.x1 + 1} ${PIT.y1} ${PIT.z1 + 1} minecraft:barrier outline`);
  await overworld(`fill ${PIT.x0} ${PIT.y0 + 1} ${PIT.z0} ${PIT.x1} ${PIT.y1 - 1} ${PIT.z1} minecraft:air`);
  await overworld(`fill ${PIT.x0} ${C.y - 33} ${PIT.z0} ${PIT.x1} ${C.y - 33} ${PIT.z1} minecraft:stone`);
  await overworld(`fill ${PIT.x0} ${C.y - 32} ${PIT.z0} ${PIT.x1} ${C.y - 32} ${PIT.z1} minecraft:lava`);
  const floor = C.y - 1;
  await overworld(`fill ${C.x} ${floor} ${C.z - 8} ${C.x + 5} ${floor} ${C.z - 3} minecraft:stone`);
  for (const [dx, dz] of [[0, -2], [1, -2], [1, -1], [0, 0], [1, 0]]) await overworld(`setblock ${C.x + dx} ${floor} ${C.z + dz} minecraft:stone`);
  if (!hole) await overworld(`setblock ${C.x} ${floor} ${C.z - 1} minecraft:stone`);
  await overworld(`fill ${C.x} ${floor} ${C.z + 11} ${C.x + 1} ${floor} ${C.z + 16} minecraft:stone`);
  await overworld(`kill @e[type=!minecraft:player,x=${PIT.x0},y=${PIT.y0},z=${PIT.z0},dx=${PIT.x1 - PIT.x0},dy=${PIT.y1 - PIT.y0},dz=${PIT.z1 - PIT.z0}]`);
  const holeCell = new Vec3(C.x, floor, C.z - 1);
  await eventually(() => bot.blockAt(new Vec3(C.x, floor, C.z + 16))?.name === "stone" && bot.blockAt(holeCell)?.name === (hole ? "air" : "stone"), "the pit at the client", 20000).catch(() => undefined);
}

for (let n = 1; n <= REPS; n++) {
  for (const s of STARTS) {
    test(`shore ${n} ${s.name}: the walk to the bridge's shore (2346, 66, 467) from (${s.x}, 66, ${s.z}): never off the hole's rim`, { skip: !want("shore"), timeout: 300_000 }, async (t) => {
      await layPlace();
      await giveKit(RUN_KIT, "cobbled_deepslate");
      await toStart("the_nether", { x: s.x, y: START.y, z: s.z }, 0);
      await healed();
      const r = await rep(t, `shore-${s.name}`, n, false, async () => {
        await runGoal(arena.body.context(), new goals.GoalBlock(SHORE.x, SHORE.y, SHORE.z), 30000, "to the lava's shore");
        return { ok: true, text: "reached" };
      });
      if (CHECK) {
        assert.ok(!r.w.died, "alive");
        assert.ok(r.w.lowest > 64, `never off the crown: lowest y ${r.w.lowest.toFixed(1)}`);
        assert.equal(r.w.lavaTicks, 0, "never in the lava");
      }
    });
  }

  test(`death ${n}: the run's goTo (2328, 66, 477) range 4 from (2346.6, 66, 464.6), the reflexes on: never into the hole`, { skip: !want("death"), timeout: 400_000 }, async (t) => {
    await layPlace();
    await giveKit(RUN_KIT, "cobbled_deepslate");
    await toStart("the_nether", START, 0);
    await healed();
    const r = await rep(t, "death", n, true, () => program("return await mc.goTo({x:2328,y:66,z:477},{range:4,timeoutMs:60000});", 90000));
    const p = r.at;
    if (CHECK) {
      assert.ok(!r.w.died, "alive");
      assert.equal(r.w.lavaTicks, 0, "never in the lava");
      assert.ok(r.w.lowest > 60, `never down the hole or off the crown: lowest y ${r.w.lowest.toFixed(1)}`);
      assert.ok(!(Math.floor(p.x) === HOLE.x && Math.floor(p.z) === HOLE.z && p.y < 65), "not in the hole");
    }
  });

  test(`pit ${n}: a ledge one thick over a pit 31 deep to lava, the goal across 10 of open pit: the bridge from the ledge's rim, never into the pit`, { skip: !want("pit"), timeout: 300_000 }, async (t) => {
    await layPit(false);
    await giveKit(RUN_KIT, "netherrack");
    await toStart("overworld", { x: C.x + 0.6, y: C.y, z: C.z - 2.4 }, 0);
    await healed();
    const goal = { x: C.x + 0.5, y: C.y, z: C.z + 14.5 };
    const r = await rep(t, "pit", n, true, () => program(`return await mc.goTo({x:${goal.x},y:${goal.y},z:${goal.z}},{range:1,timeoutMs:60000});`, 90000));
    if (CHECK) {
      assert.ok(!r.w.died, "alive");
      assert.equal(r.w.lavaTicks, 0, "never in the lava");
      assert.ok(r.w.lowest > C.y - 1.5, `never into the pit: lowest y ${r.w.lowest.toFixed(1)}`);
      assert.ok(Math.hypot(r.at.x - goal.x, r.at.z - goal.z) <= 2.5, `across: at ${r.at}`);
    }
  });

  test(`pitJump ${n}: the run's crown's end in the plain pit (its hole, the shore a lone block): the walk to the shore from the run's start, never into the pit`, { skip: !want("pitJump"), timeout: 300_000 }, async (t) => {
    await layPit(true);
    await giveKit(RUN_KIT, "netherrack");
    // The run's start (as at the crown: 2.4 before the shore's cell), then starts the line's guard fell from in the offline
    // sweep of this shape (bridgeStart10y.test.ts's plain place).
    const dz = [2.4, 2.375, 2.5875, 2.8][(n - 1) % 4];
    await toStart("overworld", { x: C.x + 0.6, y: C.y, z: C.z - dz }, 0);
    await healed();
    const r = await rep(t, "pitJump", n, false, async () => {
      await runGoal(arena.body.context(), new goals.GoalBlock(C.x, C.y, C.z), 30000, "to the lava's shore");
      return { ok: true, text: "reached" };
    });
    if (CHECK) {
      assert.ok(!r.w.died, "alive");
      assert.equal(r.w.lavaTicks, 0, "never in the lava");
      assert.ok(r.w.lowest > C.y - 1.5, `never into the pit: lowest y ${r.w.lowest.toFixed(1)}`);
    }
  });
}
