// Round 18b on the server (docs/phases/18b.md): the walk to z17a-s1's portal that ended "no path" 13 straight above it, on the
// last layer of the plate of soul sand that roofs the portal's cave (17k's review drill and 17k's own natural rep, section 4),
// with 2 boats carried and no boat taken. The arms (BOAT18B_ARM "line" or "fix", default fix): boatHole.ts boatHoleKnobs
// afterWalk and made both off (the line) or on.
// The place (fixtures/sites/17k-z17a-s1-sea, read offline from server-data/world.z17a-s1-death, patched in the server's own
// Nether where it lies), as 17k's traced rep left it at its end (17k logs reps15 clear-2, 128.6 s): the column the walk dug down
// through the plate at (-2082, 47..54, 242) and the pit at its foot ((-2083, 46..48, 242), (-2084, 46..47, 242), (-2083,
// 46..47, 241)) as air. The bot in the pit on the plate's last layer at (-2082.5, 45.875, 241.5), the run's kit at 152.7 min
// (2 oak boats among it; the pickaxe and sword new), health 20, food 20, vanilla perception, the reflexes and the standstill
// watch on, mobs not spawning, difficulty easy; the program the model wrote: `mc.goTo({ x: -2083, y: 33, z: 241 }, { range: 8,
// timeoutMs: 240000 })` (the portal 12.9 below), 300 s.
// The cases (BOAT18B names them, a comma list; BOAT18B_REPS the reps of each, default 4):
//   pit   the above (the walk's end; the boat asked from the start there, as the goal lies 12.9 below it).
//   far   17k's `far`: the bridge of 32 built and the bot on its far end at (-2087.5, 34, 175.6), the portal level with it and 66
//         off: the whole walk (over the delta and the plate, or by the cave's floor), as the review's rep walked it.
//   hole  the same start, the boat alone: the line's boatDown({ toward: the portal }) (what goTo asks once its walk failed),
//         the fix's boatDownMade (what goTo asks then with `made`). The made edge on the case's own plate, in the vanilla profile.
//   climb  the case's walk in small, in a box of barriers in the Nether (CLIMB): the goal on the floor of a cave 9 high, under a
//          plate of netherrack one thick, the cave walled round with barriers; the bot outside it, level with the goal (no boat
//          asked at the start), 26 off, a ramp from its floor up to the plate's top. The walk's nearest to the goal is on the
//          plate over it (10 above, the goal's range 8). The cave's floor a crust of soul sand over lava under the goal and west
//          of it to 2 east, netherrack land (3 deep) from 3 east: the drop's foot straight below at the lava's edge.
// BOAT18B_TRACE=1 adds the walk's and the boat's events and the bot's place each second to the rep's lines (BOAT18B_LOG).
// Measured (one MEASURE line a rep): how the program ended, the seconds, where (and how far from the portal), the boat's lines
// (boat_down, boat_hole), the cells dug and placed, died, the lowest health, ticks in lava, the boats carried after.
// Needs a running server (MC_SERVER, under lockrun; measured on server 11, docs/phases/18b.md):
//   MC_SERVER=11 BOAT18B=pit BOAT18B_ARM=line npx tsx tools/coordinator/lockrun.ts 11 "18b pit line" --limit 60 --
//     npx tsx --test --test-concurrency=1 --test-force-exit src/body/boatHole18b.itest.ts
import fs from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { boatCount, boatDown, type BoatDownResult } from "./boatDrop";
import { boatDownMade, boatHoleKnobs } from "./boatHole";
import { forgetLavaBridgePause } from "./lavaBridge";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.BOAT18B ?? "pit").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.BOAT18B_REPS ?? 4);
const ARM = (process.env.BOAT18B_ARM ?? "fix").trim().toLowerCase();
const LOG_DIR = process.env.BOAT18B_LOG ?? "";
const TRACE = process.env.BOAT18B_TRACE === "1";
const TAG = "boat18b";

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

const PORTAL = { x: -2083, y: 33, z: 241 };
/** The pit's floor at the walk's end (17k reps15 clear-2): on the plate's last layer of soul sand, (-2083, 45, 241). */
const START_PIT = { x: -2082.5, y: 45.875, z: 241.5 };
/** 17k's `far`: the far end of the bridge of 32. */
const START_FAR = { x: -2087.5, y: 34, z: 175.6 };
/** A barrier cell over the box (its top y 62) to stand on while the place is put back. */
const PARK = { x: -2084.5, y: 65, z: 190.5 };
/** The death world's blocks round the shore that came after 152.7 min (17k's LATER): air but the lava. */
const LATER = { x0: -2092, x1: -2084, y0: 32, y1: 45, z0: 128, z1: 152 };
/** The run's first bridge (netherrack at y 33, x -2088), and to z 175 the bridge of 32 the walk builds first (17k's `far`). */
const BRIDGE = { x: -2088, y: 33, z0: 128, z1: 175 };
/** The cells the walk dug through the plate over the portal (17k reps15 clear-2, 89 to 125 s). */
const PIT: Array<[number, number, number]> = [
  ...[47, 48, 49, 50, 51, 52, 53, 54].map((y): [number, number, number] => [-2082, y, 242]),
  [-2083, 48, 242], [-2083, 47, 242], [-2083, 46, 242], [-2084, 47, 242], [-2084, 46, 242], [-2083, 47, 241], [-2083, 46, 241]
];

/** The `climb` site: the goal G on the cave's floor, the cave G -12..+12 in x and z under the plate at y 30, the bot's start. */
const CLIMB = { x: 4100, z: 4000, floor: 20, plate: 30, half: 12 };
const CLIMB_GOAL = { x: CLIMB.x, y: CLIMB.floor + 1, z: CLIMB.z };
const CLIMB_START = { x: CLIMB.x + 26.5, y: CLIMB.floor + 1, z: CLIMB.z + 0.5 };

async function fillIn(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  const per = Math.max(1, Math.floor(32768 / ((y1 - y0 + 1) * (z1 - z0 + 1))));
  for (let x = x0; x <= x1; x += per) {
    let out = "";
    for (let i = 0; i < 50; i++) {
      out = await nether(`fill ${x} ${y0} ${z0} ${Math.min(x1, x + per - 1)} ${y1} ${z1} minecraft:${block}`);
      if (/^Successfully filled|^No blocks were filled/.test(out)) break;
      await sleep(100);
    }
    if (!/^Successfully filled|^No blocks were filled/.test(out)) throw new Error(`fill answered "${out}"`);
  }
}

let climbLoaded = false;
/** The `climb` site built afresh (the file's head): barriers round it all, the cave, its crust and land, the plate, the ramp. */
async function buildClimb(): Promise<void> {
  const c = CLIMB;
  const [x0, x1, z0, z1] = [c.x - c.half - 6, c.x + 32, c.z - c.half - 4, c.z + c.half + 4];
  if (!climbLoaded) {
    await nether(`forceload add ${x0} ${z0} ${x1} ${z1}`);
    await sleep(3000);
    climbLoaded = true;
  }
  // The bot parked on the box's top (a pocket of air dug in the Nether's rock there) while it is built.
  await fillIn(c.x + 18, 46, c.z - 1, c.x + 20, 46, c.z + 1, "barrier");
  await fillIn(c.x + 18, 47, c.z - 1, c.x + 20, 49, c.z + 1, "air");
  await toPlace({ x: c.x + 19.5, y: 47, z: c.z + 0.5 });
  await fillIn(x0, 14, z0, x1, 46, z1, "barrier");
  const [cx0, cx1, cz0, cz1] = [c.x - c.half, c.x + c.half, c.z - c.half, c.z + c.half];
  // The cave: air from its floor up to the plate; its floor netherrack (y 17 to 20), from 2 east of the goal westward a crust
  // of soul sand (y 20) over lava (y 19).
  await fillIn(cx0, c.floor - 3, cz0, cx1, c.floor, cz1, "netherrack");
  await fillIn(cx0, c.floor - 1, cz0, c.x + 2, c.floor - 1, cz1, "lava");
  await fillIn(cx0, c.floor, cz0, c.x + 2, c.floor, cz1, "soul_sand");
  await fillIn(cx0, c.floor + 1, cz0, cx1, c.plate - 1, cz1, "air");
  // The plate, and over it and the ramp's side the open air to y 40.
  await fillIn(cx0, c.plate, cz0, cx1, c.plate, cz1, "netherrack");
  await fillIn(cx0, c.plate + 1, cz0, x1 - 2, 40, cz1, "air");
  // East of the cave's wall (x + half + 1, barrier up to the plate's level): the start's floor and the ramp up to the plate's top.
  await fillIn(cx1 + 2, c.floor - 3, cz0, x1 - 2, c.floor, cz1, "netherrack");
  await fillIn(cx1 + 2, c.floor + 1, cz0, x1 - 2, c.plate, cz1, "air");
  for (let k = 0; k <= c.plate - c.floor - 1; k++) await fillIn(cx1 + 2 + k, c.floor + 1, cz0, cx1 + 2 + k, c.plate - k, cz1, "netherrack");
  await nether(`kill @e[type=!minecraft:player,x=${x0},y=10,z=${z0},dx=${x1 - x0},dy=40,dz=${z1 - z0}]`);
}

/** z17a-s1's inventory at 152.7 min (17k's KIT; worn: a golden helmet, iron chest, legs and boots; a shield in the off hand). */
const KIT: Array<[string, number]> = [
  ["netherrack", 64], ["netherrack", 47], ["cobblestone", 17], ["coal", 23], ["ender_pearl", 14], ["birch_log", 10], ["iron_ingot", 7], ["cooked_beef", 5], ["flint", 5], ["raw_gold", 5],
  ["warped_roots", 5], ["arrow", 4], ["warped_nylium", 4], ["oak_door", 3], ["warped_fungus", 3], ["white_wool", 3], ["cooked_porkchop", 2], ["crafting_table", 2], ["oak_boat", 2],
  ["shield", 1], ["stick", 2], ["feather", 1], ["flint_and_steel", 1], ["furnace", 1], ["iron_helmet", 1], ["iron_pickaxe", 1], ["iron_sword", 1], ["stone_sword", 1],
  ["warped_stem", 1], ["warped_wart_block", 1], ["water_bucket", 1]
];
const BUILD = new Set(["cobblestone", "netherrack", "cobbled_deepslate", "blackstone", "stone", "dirt", "andesite", "diorite", "granite", "deepslate", "end_stone", "basalt"]);
const built = (): number => arena.bot.inventory.items().filter((i) => BUILD.has(i.name)).reduce((n, i) => n + i.count, 0);
const carried = (): number => arena.bot.inventory.items().reduce((n, i) => n + i.count, 0);

/** The fixture as the case has it: LATER air but its lava, the bridge to z 175, and for `pit` the walk's column and pit dug. */
function siteFor(site: SiteFixture, pit: boolean): SiteFixture {
  const palette = [...site.palette];
  const index = (state: string): number => {
    let i = palette.indexOf(state);
    if (i < 0) {
      i = palette.length;
      palette.push(state);
    }
    return i;
  };
  const AIR = index("minecraft:air");
  const ROCK = index("minecraft:netherrack");
  const K = site.kept;
  const dug = new Set(pit ? PIT.map(([x, y, z]) => `${x},${y},${z}`) : []);
  const rows: SiteFixture["rows"] = site.rows.map(([y, z, runs]) => {
    const cells: number[] = new Array(K.x1 - K.x0 + 1);
    for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) cells[dx + k] = i;
    if (y >= LATER.y0 && y <= LATER.y1 && z >= LATER.z0 && z <= LATER.z1) {
      for (let x = LATER.x0; x <= LATER.x1; x++) if (!/lava/.test(palette[cells[x - K.x0]])) cells[x - K.x0] = AIR;
    }
    if (y === BRIDGE.y && z >= BRIDGE.z0 && z <= BRIDGE.z1) cells[BRIDGE.x - K.x0] = ROCK;
    for (let x = K.x0; x <= K.x1; x++) if (dug.has(`${x},${y},${z}`)) cells[x - K.x0] = AIR;
    const out: Array<[number, number, number]> = [];
    for (let dx = 0; dx < cells.length; dx++) {
      if (out.length && out[out.length - 1][2] === cells[dx]) out[out.length - 1][1]++;
      else out.push([dx, 1, cells[dx]]);
    }
    return [y, z, out];
  });
  return { ...site, palette, rows };
}

const RAW = readSite("17k-z17a-s1-sea");
const SITE_PIT = siteFor(RAW, true);
const SITE_FAR = siteFor(RAW, false);

before(async () => {
  arena = await openArena("Boat18b");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("time set day");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  boatHoleKnobs.afterWalk = true;
  boatHoleKnobs.made = true;
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await unloadSite((c) => nether(c), SITE_PIT).catch(() => undefined);
  if (climbLoaded) await nether(`forceload remove ${CLIMB.x - CLIMB.half - 6} ${CLIMB.z - CLIMB.half - 4} ${CLIMB.x + 32} ${CLIMB.z + CLIMB.half + 4}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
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

async function toPlace(p: Vec3Like, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

/** The place put back as the case has it, the bot parked over it (its client seeing the box), the mobs and items round it killed. */
async function putBack(site: SiteFixture): Promise<void> {
  const bot = arena.bot;
  await nether(`fill ${PARK.x - 1.5} ${PARK.y} ${PARK.z - 1.5} ${PARK.x + 1.5} ${PARK.y + 2} ${PARK.z + 1.5} minecraft:air`).catch(() => undefined);
  await nether(`setblock ${Math.floor(PARK.x)} ${PARK.y - 1} ${Math.floor(PARK.z)} minecraft:barrier`).catch(() => undefined);
  await toPlace(PARK);
  const K = site.kept;
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 60000);
  await sleep(800);
  const set = await patchSite((c) => nether(c), site, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 64},y=${K.y0 - 16},z=${K.z0 - 64},dx=${K.x1 - K.x0 + 128},dy=${K.y1 - K.y0 + 64},dz=${K.z1 - K.z0 + 128}]`).catch(() => undefined);
}

async function giveKit(): Promise<void> {
  const bot = arena.bot;
  bot.closeWindow(bot.currentWindow ?? bot.inventory);
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000).catch(async () => {
    await arena.cmd("clear {bot}");
    await eventually(() => bot.inventory.items().length === 0, "empty inventory (cleared again)", 8000).catch(() => {
      for (const item of bot.inventory.items()) bot.inventory.updateSlot(item.slot, null as never);
    });
  });
  for (const [item, n] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  const total = KIT.reduce((s, [, n]) => s + n, 0);
  await eventually(() => carried() >= total, "the kit", 10000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield", "the kit on", 8000);
  const held = bot.inventory.items().find((i) => i.name === "netherrack");
  if (held) await bot.equip(held, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
}

const r1 = (n: number): number => Math.round(n * 10) / 10;

async function rep(name: string, n: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  if (name === "climb") await buildClimb();
  else await putBack(name === "pit" || name === "hole" ? SITE_PIT : SITE_FAR);
  await giveKit();
  await toPlace(name === "pit" || name === "hole" ? START_PIT : name === "climb" ? CLIMB_START : START_FAR, name === "climb" ? 90 : 0);
  await eventually(() => bot.entity.onGround, "on the ground", 10000);
  forgetLavaBridgePause(bot);
  await sleep(1000);
  boatHoleKnobs.afterWalk = ARM !== "line";
  boatHoleKnobs.made = ARM !== "line";
  const t0 = Date.now();
  const ms = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const lines: string[] = [];
  const boat: string[] = [];
  let legs = 0;
  let lavaTicks = 0;
  let lowest = bot.health;
  let dug = 0;
  const blocks0 = built();
  let placed = 0;
  let last = blocks0;
  const boats0 = boatCount(bot);
  const said = (event: string) => (...a: unknown[]): void => {
    const text = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x)?.slice(0, 200) ?? "")).join(" ").slice(0, 400);
    const p = bot.entity?.position;
    lines.push(`${ms()} ${p ? `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}` : "?"} [${event}] ${text}`);
    if (event === "walk_leg") legs += 1;
    if (event === "boat_down" || event === "boat_hole") boat.push(`${ms()} ${event}: ${text.slice(0, 220)}`);
  };
  const events = ["walk_leg", "lava_bridge", "reaction_start", "reaction_end", "fall", "lava_escape", "boat_down", "boat_hole", "standstill", "lava_guard", ...(TRACE ? ["staged_walk", "partial_walked", "search_on", "pickaxe_first"] : [])].map((e) => [e, said(e)] as const);
  for (const [e, f] of events) bot.on(e as never, f as never);
  const onDig = (): void => {
    dug++;
  };
  bot.on("diggingCompleted" as never, onDig as never);
  let traced = 0;
  const onTick = (): void => {
    const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
    if (!e?.position) return;
    if (e.isInLava) lavaTicks++;
    lowest = Math.min(lowest, bot.health);
    const b = built();
    if (b < last) placed += last - b;
    last = b;
    if (TRACE && Date.now() - traced >= 1000) {
      traced = Date.now();
      lines.push(`${ms()} ${e.position.x.toFixed(1)},${e.position.y.toFixed(1)},${e.position.z.toFixed(1)} [at] ${e.onGround ? "ground" : "air"} ${bot.heldItem?.name ?? "hand"} goal ${bot.pathfinder?.goal ? "set" : "none"}`);
    }
  };
  bot.on("physicsTick", onTick);
  const deathsBefore = deaths;
  arena.body.reflexes.start();
  let status = "";
  try {
    if (name === "hole") {
      // The boat alone, as goTo asks it after its walk (the walk's own fall watch is not under way here).
      const ctx = arena.body.context();
      const r: BoatDownResult & { made?: string; dug?: number } = ARM === "line" ? await boatDown(ctx, { toward: PORTAL }) : await boatDownMade(ctx, { toward: PORTAL });
      status = `ok ${JSON.stringify({ height: r.height, landedAt: r.landedAt, position: r.position, boatBack: r.boatBack, seconds: r.seconds, health: [r.healthBefore, r.healthAfter], made: r.made, dug: r.dug }).slice(0, 500)}`;
      throw null;
    }
    const g = name === "climb" ? CLIMB_GOAL : PORTAL;
    const r = await arena.body.runProgram(`const r = await mc.goTo({ x: ${g.x}, y: ${g.y}, z: ${g.z} }, { range: 8, timeoutMs: 240000 });\nreturn { position: r.position, distance: r.distance, way: r.way, boat: r.boat };`, { timeoutMs: 300000, standstill: true });
    status = r.status === "ok" ? `ok ${JSON.stringify(r.value ?? null).slice(0, 300)}` : `${r.status}: ${r.error?.message ?? ""}`;
  } catch (error) {
    if (error !== null) status = `threw ${error instanceof Error ? `${(error as { code?: string }).code ?? ""} ${error.message}` : String(error)}`;
  } finally {
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("diggingCompleted" as never, onDig as never);
    for (const [e, f] of events) bot.removeListener(e as never, f as never);
  }
  const seconds = (Date.now() - t0) / 1000;
  await sleep(500);
  await quiet();
  const p = bot.entity.position;
  const goal = name === "climb" ? CLIMB_GOAL : PORTAL;
  const toGoal = Math.hypot(goal.x - p.x, goal.y - p.y, goal.z - p.z);
  const nowBuilt = built();
  if (nowBuilt < last) placed += last - nowBuilt;
  const died = deaths !== deathsBefore;
  const data = {
    status: status.slice(0, 700),
    seconds: r1(seconds),
    at: [r1(p.x), r1(p.y), r1(p.z)],
    toGoal: r1(toGoal),
    dug,
    placed,
    legs,
    boats: `${boats0} -> ${boatCount(bot)}`,
    died,
    lowest: r1(lowest),
    lavaTicks,
    dimension: String(bot.game.dimension),
    boat: boat.slice(0, 16)
  };
  console.log(`MEASURE ${TAG} ${ARM} ${name} ${n} ${JSON.stringify(data)}`);
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${ARM}-${name}-${n}.txt`), `${JSON.stringify(data)}\n${status}\n${lines.join("\n")}\n`);
  }
  if (died || bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  // Back to the Nether when the walk went through the portal (the overworld's side is not this drill's).
  if (!String(bot.game.dimension).includes("nether")) await toPlace(PARK).catch(() => undefined);
}

for (const name of ["pit", "hole", "climb", "far"]) {
  if (!ONLY.includes(name)) continue;
  test(`18b ${name} (${ARM})`, { timeout: REPS * 420000 + 120000 }, async () => {
    for (let n = 1; n <= REPS; n++) await rep(name, n);
  });
}
