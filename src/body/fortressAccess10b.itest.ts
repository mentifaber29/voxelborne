// Round 10b on the server (docs/phases/10b.md). The owner, 2026-11-24, after z9x-s6 (line 8914121) met a fortress on
// entering the Nether (bricks 34 off) and mc.findSpawner found nothing in 11 calls from under it: a few nether bricks
// seen always mean a fortress, with spawners; its walkways are high; from far below, from the side behind netherrack or
// from above the agent must get onto them (pillar up beside the brick column, dig through, go down) and search the
// spawner there, remembering where it has been; giving up a fortress it knows must never happen.
// Several real fortresses of the pool's seed (the same on every server), each laid once per server 3000 east of its
// place from its fixture (a lodestone under the copy's corner marks it, the spawners' blaze set), then cloned over its
// place before every rep (the place keeps its structure: its own mobs spawn there, the game's spawning on; easy); the
// bisect fortress by its own copy (testing/bisectFortress.ts). The bot waits on the Nether's roof over the place
// meanwhile. The kit of z9d-s5's run (full iron, a diamond sword, 3 shields, blocks, food); the vanilla perception (in
// sight only); the reflexes on. A program as the model's, `mc.findSpawner({ maxSeconds: 300 })`, called again whenever
// it ends without a spawner or is cut, until a real spawner is found, the budget is spent, the bot dies, or three calls
// in a row return at once (calls a reflex cut do not count).
// Measured per rep: on the fortress (the first time it stood on its bricks at y 49 or more, and how high), found (a real
// spawner, which, the seconds), given up (a call that said "no lead" or "no way on", or the three quick returns), the
// calls and cuts, the blocks walked, the lowest health, deaths, lava touched (samples every 250 ms in lava).
// ACCESS10B names the starts ("fortress:start" or a fortress's name; a comma list, all by default), ACCESS10B_REPS the reps
// (2), ACCESS10B_BUDGET the seconds per rep (600). Asserted (ACCESS10B_ASSERT=1): a real spawner in every rep and no
// give-up; by default measured only (the record holds the tables). Needs a running server (MC_SERVER, under lockrun).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { setEndRun } from "./bowLock";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { forgetSpawnerSearch } from "./spawnerSearch";
import { openArena, type Arena } from "./testing/arena";
import { BISECT_SPAWNERS, KEPT as BISECT_KEPT, keepFortress } from "./testing/bisectFortress";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { laySite, readSite } from "./testing/siteFixture";

const ONLY = (process.env.ACCESS10B ?? "").split(",").filter(Boolean);
const REPS = Number(process.env.ACCESS10B_REPS ?? 2);
const BUDGET_S = Number(process.env.ACCESS10B_BUDGET ?? 600);
const ASSERT = process.env.ACCESS10B_ASSERT === "1";

interface Start {
  name: string;
  kind: "below" | "side" | "above";
  at: Vec3;
  what: string;
  setup?: string[];
}

interface Fortress {
  name: string;
  /** A site fixture laid DX east as the master copy; none: the bisect fortress's own copy. */
  site?: string;
  spawners: Vec3[];
  /** The roof over the place, where the bot waits while it is laid again. */
  roof: Vec3;
  /** Its main walkways' feet (the bridges' lanes). */
  walk: number;
  starts: Start[];
  /** The kit, when not z9d-s5's (RUN_KIT). */
  kit?: Array<[string, number]>;
}

const DX = 3000;
/** One clone is at most 32768 blocks: slices of 2 along x. */
const SLICE = 2;

const FORTRESSES: Fortress[] = [
  {
    // z9x-s6's (the run that prompted the round): its start at (-2048, -2160), bridges at y 62 (lanes 67) and 74 (79).
    name: "z9x",
    site: "10b-z9x-fortress",
    spawners: [new Vec3(-2090, 70, -2149), new Vec3(-2022, 70, -2149)],
    roof: new Vec3(-2060.5, 128, -2150.5),
    walk: 67,
    starts: [
      { name: "foot", kind: "below", at: new Vec3(-2063.5, 49, -2167.5), what: "the run's spot at 71.7 min: at the foot of the castle's brick mass, 18 under the lanes, 300 and more bricks in sight up to y 72, no fortress floor seen from above" },
      { name: "crossing", kind: "below", at: new Vec3(-2047.5, 46, -2148.5), what: "under the bridge crossing, 3.5 east of where z9x-s6's search stood at 73.5 min (-2051.6, 46, -2148.5, in its own tunnel), 21 under the lanes, 980 bricks in sight up to y 59" },
      { name: "north", kind: "below", at: new Vec3(-1987.5, 49, -2109.5), what: "under the north bridges, 4 from where z9x-s6's search stood at 86.8 min (-1985.6, 45, -2110.4, on its own blocks), 18 under the lanes, the east spawner 50 off" },
      { name: "shore", kind: "below", at: new Vec3(-2029.5, 32, -2143.5), what: "the lava sea's shore under the bridges, 35 under the lanes" },
      { name: "side", kind: "side", at: new Vec3(-2018.5, 67, -2120.5), what: "in the netherrack at the lanes' height beside a bridge, 2 bricks in sight" },
      { name: "above", kind: "above", at: new Vec3(-2089.5, 90, -2149.5), what: "on the netherrack 20 over the west throne's spawner, rock between, the bricks below seen from above" }
    ]
  },
  {
    // The fortress at start (-2400, -2320), 360 west of z9x's: low, its bridges at y 48 (lanes 53).
    name: "f2400",
    site: "10b-f2400-fortress",
    spawners: [new Vec3(-2442, 56, -2328), new Vec3(-2389, 56, -2294)],
    roof: new Vec3(-2400.5, 128, -2320.5),
    walk: 53,
    starts: [
      { name: "below", kind: "below", at: new Vec3(-2369.5, 36, -2339.5), what: "under the bridges by the lava sea, 17 under the lanes, 600 bricks in sight" },
      { name: "side", kind: "side", at: new Vec3(-2463.5, 51, -2316.5), what: "in the netherrack under the west throne's bridge, 4 bricks in sight, the west spawner 25 off" },
      { name: "sidee", kind: "side", at: new Vec3(-2360.5, 54, -2280.5), what: "in the netherrack beside a corridor in the east, 10 bricks in sight; the east spawner (-2389, 56, -2294) is walled in by the castle's bricks on every side (out of every sight), the west one 85 off" },
      { name: "above", kind: "above", at: new Vec3(-2378.5, 76, -2334.5), what: "on the netherrack 23 over the bridges, their floors seen from above" }
    ]
  },
  {
    // z9d-s5's (round 9n's fixture): the throne's spawner in the delta's lava, the east throne's in the open.
    name: "z9d",
    site: "9n-z9d-fortress",
    spawners: [new Vec3(-1448, 63, -1155), new Vec3(-1388, 69, -1208)],
    roof: new Vec3(-1449.5, 128, -1150.5),
    walk: 60,
    starts: [
      { name: "below", kind: "below", at: new Vec3(-1389.5, 35, -1235.5), what: "the lava sea's shore under the east bridges, 25 under the lanes" },
      { name: "side", kind: "side", at: new Vec3(-1442.5, 57, -1192.5), what: "in the netherrack beside the bridge north of the throne, 4 bricks in sight" },
      { name: "above", kind: "above", at: new Vec3(-1419.5, 72, -1184.5), what: "on the basalt 12 over the lanes, their floors seen from above" }
    ]
  },
  {
    // 5j's bisect fortress (6b's and 9n's spawnerSearch suite): its spawners on thrones at y 58.
    name: "bisect",
    spawners: BISECT_SPAWNERS.map((s) => new Vec3(s.x, s.y, s.z)),
    roof: new Vec3(10720.5, 128, 14540.5),
    walk: 60,
    starts: [
      { name: "below", kind: "below", at: new Vec3(10734.5, 37, 14504.5), what: "at the foot of the castle's brick mass, 22 under its corridors, 387 bricks in sight up to y 64" },
      { name: "side", kind: "side", at: new Vec3(10730.5, 59, 14580.5), what: "in the basalt beside a bridge, 6 bricks in sight" },
      { name: "above", kind: "above", at: new Vec3(10721.5, 96, 14506.5), what: "6b's top start, 36 over the lanes" }
    ]
  }
];

const wanted = (f: Fortress, s: Start): boolean => ONLY.length === 0 || ONLY.includes(f.name) || ONLY.includes(`${f.name}:${s.name}`);

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

before(async () => {
  arena = await openArena("Access10b");
  setPerception(arena.bot, VANILLA);
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setEndRun(arena.bot, true);
  await arena.cmd("gamerule spawn_mobs true");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await nether("forceload remove all").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

function shifted(site: SiteFixture, dx: number): SiteFixture {
  return { ...site, kept: { ...site.kept, x0: site.kept.x0 + dx, x1: site.kept.x1 + dx } };
}

async function passed(command: string): Promise<boolean> {
  return /passed/i.test(await nether(command).catch(() => ""));
}

/** A site fortress's master copy DX east, laid from its fixture once per server (a lodestone under its corner marks it). */
async function keepMaster(f: Fortress): Promise<string> {
  const site = readSite(f.site!);
  const K = site.kept;
  const mark = `${K.x0 + DX} ${K.y0 - 1} ${K.z0}`;
  await nether(`tp {bot} ${K.x0 + DX + 0.5} 128 ${K.z0 + 0.5}`);
  await nether(`forceload add ${K.x0 + DX} ${K.z0} ${K.x1 + DX} ${K.z1}`);
  for (let tries = 0; tries < 240 && !(await passed(`execute if loaded ${K.x0 + DX} ${K.y0} ${K.z0}`)); tries++) await sleep(500);
  if (await passed(`execute if block ${mark} minecraft:lodestone`)) return `${f.name}: the master copy kept`;
  const started = Date.now();
  const commands = await laySite(nether, shifted(site, DX));
  for (const s of f.spawners) await nether(`setblock ${s.x + DX} ${s.y} ${s.z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:blaze"}}} replace`);
  await nether(`setblock ${mark} minecraft:lodestone`);
  await nether(`forceload remove ${K.x0 + DX} ${K.z0} ${K.x1 + DX} ${K.z1}`);
  return `${f.name}: the master copy laid (${commands} commands, ${((Date.now() - started) / 1000).toFixed(0)} s)`;
}

function box(f: Fortress): { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number } {
  return f.site ? readSite(f.site).kept : BISECT_KEPT;
}

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.interrupt("the test's rep is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 30000).catch(() => undefined);
}

/** The place laid again from its copy (it holds the last rep's digging and the lava it let go), its mobs killed. */
async function layPlace(f: Fortress): Promise<void> {
  const bot = arena.bot;
  const K = box(f);
  await quiet();
  await nether(`tp {bot} ${f.roof.x} ${f.roof.y} ${f.roof.z}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.onGround && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  const kill = `kill @e[type=!minecraft:player,x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 32}]`;
  await nether(kill);
  if (f.site) {
    await nether(`forceload add ${K.x0 + DX} ${K.z0} ${K.x1 + DX} ${K.z1}`);
    for (let tries = 0; tries < 240 && !(await passed(`execute if loaded ${K.x0 + DX} ${K.y0} ${K.z0}`)); tries++) await sleep(500);
    for (let x = K.x0; x <= K.x1; x += SLICE) {
      const x1 = Math.min(K.x1, x + SLICE - 1);
      const out = await nether(`clone ${x + DX} ${K.y0} ${K.z0} ${x1 + DX} ${K.y1} ${K.z1} ${x} ${K.y0} ${K.z0}`);
      if (!/cloned|^$/i.test(out) && !/No blocks/i.test(out)) throw new Error(`clone at x ${x}: ${out}`);
    }
    await nether(`forceload remove ${K.x0 + DX} ${K.z0} ${K.x1 + DX} ${K.z1}`);
  } else await keepFortress(arena);
  await nether(kill);
  await sleep(3000);
}

type Kit = Array<[string, number]>;
/** z9d-s5's kit in the fortress (spawnerFind9n.itest's): full iron worn, a diamond sword, 3 shields, blocks. */
const RUN_KIT: Kit = [
  ["cobblestone", 64], ["netherrack", 32], ["basalt", 17], ["blackstone", 17], ["coal", 31], ["cooked_beef", 10], ["cooked_porkchop", 7], ["oak_log", 6],
  ["arrow", 4], ["oak_door", 3], ["shield", 2], ["stone_pickaxe", 3], ["iron_pickaxe", 1], ["flint", 2], ["oak_boat", 2], ["oak_planks", 2], ["string", 2],
  ["bow", 1], ["bucket", 1], ["crafting_table", 1], ["flint_and_steel", 1], ["furnace", 1], ["golden_helmet", 1], ["water_bucket", 1], ["diamond_sword", 1]
];

async function kit(items: Kit = RUN_KIT): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  const [lastItem, lastCount] = items[items.length - 1];
  await eventually(() => inventoryCount(bot, lastItem) >= lastCount && inventoryCount(bot, "diamond_sword") >= 1, "the kit", 10000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:iron_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet", "the kit on", 8000);
  const sword = bot.inventory.items().find((i) => i.name === "diamond_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
}

const FORTRESS_FLOOR = /^(nether_bricks|nether_brick_fence|nether_brick_stairs|nether_brick_slab|cracked_nether_bricks|chiseled_nether_bricks)$/;

interface Rep {
  found: boolean;
  spawner: string;
  seconds: number;
  /** The first time the bot stood on the fortress's bricks at y 49 or more (s), and the highest it stood on them. */
  onFortress: number | null;
  topOnFortress: number | null;
  gaveUp: string[];
  /** Calls that said the fortress is explored through. */
  explored: string[];
  calls: number;
  cuts: number;
  reactions: string[];
  walked: number;
  minHealth: number;
  died: boolean;
  /** Samples (every 250 ms) with the bot in lava. */
  lava: number;
  results: string[];
  trail: string[];
  track: string[];
  end: string;
}

const r1 = (n: number): number => Math.round(n * 10) / 10;

async function rep(f: Fortress, start: Start): Promise<Rep> {
  const bot = arena.bot;
  await layPlace(f);
  for (const c of start.setup ?? []) await nether(c);
  await kit(f.kit);
  await nether(`tp {bot} ${start.at.x} ${start.at.y} ${start.at.z}`);
  await eventually(() => bot.entity.position.distanceTo(start.at) < 2 && bot.entity.onGround, `at the start ${start.name}`, 30000);
  await sleep(1500);
  forgetSpawnerSearch(bot);
  const out: Rep = { found: false, spawner: "", seconds: 0, onFortress: null, topOnFortress: null, gaveUp: [], explored: [], calls: 0, cuts: 0, reactions: [], walked: 0, minHealth: bot.health, died: false, lava: 0, results: [], trail: [], track: [], end: "" };
  const deathsBefore = deaths;
  const t0 = Date.now();
  const onStart = (d: { name: string; why: string }): void => {
    if (out.reactions.length < 80) out.reactions.push(`${((Date.now() - t0) / 1000).toFixed(0)} s ${d.name}: ${d.why.slice(0, 80)}`);
  };
  const onLine = (line: string): void => {
    out.trail.push(`${((Date.now() - t0) / 1000).toFixed(0)} s ${line}`);
    if (out.trail.length > 500) out.trail.shift();
  };
  let last = bot.entity.position.clone();
  let sampling = true;
  let samples = 0;
  const sampler = (async () => {
    while (sampling) {
      const p = bot.entity.position;
      if (samples++ % 20 === 0) out.track.push(`${Math.round((Date.now() - t0) / 1000)}:${p.floored().toArray().join(",")}`);
      const step = p.distanceTo(last);
      if (step < 6) out.walked += step;
      last = p.clone();
      if (bot.health > 0) out.minHealth = Math.min(out.minHealth, bot.health);
      if ((bot.entity as unknown as { isInLava?: boolean }).isInLava || bot.blockAt(p.floored())?.name === "lava") out.lava += 1;
      if (bot.entity.onGround && p.y >= 49) {
        const under = bot.blockAt(new Vec3(Math.floor(p.x), Math.floor(p.y - 0.2), Math.floor(p.z)))?.name ?? "";
        if (FORTRESS_FLOOR.test(under)) {
          if (out.onFortress === null) out.onFortress = r1((Date.now() - t0) / 1000);
          out.topOnFortress = Math.max(out.topOnFortress ?? 0, Math.floor(p.y));
        }
      }
      await sleep(250);
    }
  })();
  bot.on("reaction_start" as never, onStart as never);
  bot.on("spawner_search" as never, onLine as never);
  arena.body.reflexes.start();
  let quick = 0;
  try {
    while (Date.now() - t0 < BUDGET_S * 1000 && deaths === deathsBefore) {
      const left = BUDGET_S * 1000 - (Date.now() - t0);
      const seconds = Math.max(5, Math.min(300, Math.floor(left / 1000) - 5));
      const callStart = Date.now();
      const res = await arena.body.runProgram(`return await mc.findSpawner({ maxSeconds: ${seconds} });`, { timeoutMs: (seconds + 30) * 1000 }).catch((error: unknown) => ({ status: "threw", error: { message: String(error) } }) as never);
      out.calls += 1;
      const r = (res as { value?: { found?: boolean; spawner?: { x: number; y: number; z: number }; throughLava?: boolean; stoppedBecause?: string; lead?: string; searched?: string; next?: string } }).value;
      const status = (res as { status?: string }).status ?? "?";
      if (status === "interrupted") out.cuts += 1;
      if (r?.stoppedBecause && /no lead|no way on/.test(r.stoppedBecause)) out.gaveUp.push(`${((Date.now() - t0) / 1000).toFixed(0)} s: ${r.stoppedBecause}`);
      // Explored through (10b, the owner's word of 2026-11-25: a new fortress may be named only then): said, not a give-up.
      if (r?.stoppedBecause === "explored") out.explored.push(`${((Date.now() - t0) / 1000).toFixed(0)} s`);
      if (r?.stoppedBecause === "explored") break;
      out.results.push(`${((Date.now() - t0) / 1000).toFixed(0)} s ${status}${r ? `: found ${r.found}${r.spawner ? ` ${r.spawner.x},${r.spawner.y},${r.spawner.z}${r.throughLava ? " through the lava" : ""}` : ""}${r.stoppedBecause ? `, ${r.stoppedBecause}` : ""}${r.lead ? `, lead ${r.lead}` : ""}${r.next && !r.found ? `; next: ${r.next}` : ""}${r.searched ? `; searched: ${r.searched}` : ""}` : `: ${String((res as { error?: { message?: string } }).error?.message ?? "").slice(0, 120)}`}`);
      if (r?.found && r.spawner) {
        out.found = f.spawners.some((s) => s.x === r.spawner!.x && s.y === r.spawner!.y && s.z === r.spawner!.z);
        out.spawner = `${r.spawner.x},${r.spawner.y},${r.spawner.z}${out.found ? "" : " (not a real one)"}`;
        if (out.found) break;
      }
      if (status !== "interrupted" && Date.now() - callStart < 3000) {
        if (++quick >= 3) {
          out.results.push("three calls in a row ended at once: no way on");
          out.gaveUp.push(`${((Date.now() - t0) / 1000).toFixed(0)} s: three calls in a row ended at once`);
          break;
        }
        await sleep(2000);
      } else quick = 0;
      await sleep(300);
    }
  } finally {
    out.seconds = r1((Date.now() - t0) / 1000);
    sampling = false;
    await sampler;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("spawner_search" as never, onLine as never);
    out.died = deaths !== deathsBefore;
    out.end = `${bot.entity.position.floored().toString()}`;
    await quiet();
  }
  out.walked = r1(out.walked);
  out.minHealth = r1(out.minHealth);
  return out;
}

test("the fortresses' master copies", { timeout: 4 * 3_600_000 }, async (t) => {
  for (const f of FORTRESSES) {
    if (!f.site || !f.starts.some((s) => wanted(f, s))) continue;
    const said = await keepMaster(f);
    t.diagnostic(said);
    console.log(said);
  }
});

for (const f of FORTRESSES) {
  for (const start of f.starts) {
    if (!wanted(f, start)) continue;
    test(`${f.name} from ${start.kind} (${start.name}: ${start.what}): onto the fortress and a real spawner within ${BUDGET_S} s, never given up, ${REPS} reps`, { timeout: (BUDGET_S + 400) * 1000 * REPS }, async (t) => {
      const lines: string[] = [];
      let found = 0;
      let gaveUp = 0;
      for (let i = 1; i <= REPS; i++) {
        const r = await rep(f, start);
        if (r.found) found++;
        if (r.gaveUp.length) gaveUp++;
        const summary = `${f.name}:${start.name} rep ${i}: ${r.found ? `FOUND ${r.spawner}` : `not found${r.spawner ? ` (${r.spawner})` : ""}`} in ${r.seconds} s; on the fortress ${r.onFortress === null ? "never" : `at ${r.onFortress} s (up to y ${r.topOnFortress})`}; gave up ${r.gaveUp.length ? r.gaveUp.join(", ") : "never"};${r.explored.length ? ` explored through at ${r.explored.join(", ")};` : ""} ${r.calls} calls, ${r.cuts} cuts, walked ${r.walked}, min health ${r.minHealth}, lava ${r.lava}${r.died ? ", DIED" : ""}, at the end ${r.end}`;
        lines.push(summary);
        for (const l of [summary, `${f.name}:${start.name} rep ${i} results: ${JSON.stringify(r.results)}`, `${f.name}:${start.name} rep ${i} reactions: ${JSON.stringify(r.reactions)}`, `${f.name}:${start.name} rep ${i} trail: ${JSON.stringify(r.trail)}`, `${f.name}:${start.name} rep ${i} track: ${r.track.join(" ")}`]) {
          t.diagnostic(l);
          console.log(l);
        }
      }
      console.log(`${f.name}:${start.name}: ${found} of ${REPS} found, ${gaveUp} gave up`);
      if (ASSERT) {
        assert.equal(gaveUp, 0, lines.join("\n"));
        assert.equal(found, REPS, lines.join("\n"));
      }
    });
  }
}

// The cage's way onto the spawner's floor (10b, the coordinator's case from z9x-s6 at 245.5 to 249 min): at its second
// fortress (start (-1696, -1936)) the bot stood in a hole of its own in the south throne's brick pillar, 3 under its top,
// right under the spawner (-1666, 56, -2023), and `mc.blazeCage({ rods: 7 })` returned after 78.9 s "could not get in":
// "no way in to the spawner's floor on foot (no digging): get onto its platform first". The throne is the fixture
// 10b-z9x2-throne (server 6's region files copied at 227 min, before the bot came there): a pillar of bricks from the cave
// floor (y 41) to the spawner's floor (its feet at 56), in the open. Opt-in (ACCESS10B names z9x2 or one of its starts): the
// program `mc.blazeCage({ spawner, rods: 1, minutes: 1 })`, called again when a reflex cuts it, up to 300 s; measured:
// whether the cage got onto the spawner's floor and was built (ready, its blocks, closed), the seconds, health, deaths.
const CAGE: Fortress = {
  name: "z9x2",
  site: "10b-z9x2-throne",
  spawners: [new Vec3(-1666, 56, -2023)],
  roof: new Vec3(-1666.5, 128, -2023.5),
  walk: 56,
  starts: [
    { name: "inpillar", kind: "below", at: new Vec3(-1665.5, 52, -2022.5), what: "in a pocket of its own in the throne's brick pillar, 3 under the spawner's floor (the run's spot at 246.8 min)", setup: ["fill -1666 52 -2023 -1665 53 -2022 minecraft:air"] },
    { name: "foot", kind: "below", at: new Vec3(-1669.5, 42, -2024.5), what: "at the foot of the throne's brick pillar on the cave floor, 14 under the spawner's floor" }
  ]
};
const cageWanted = (s: Start): boolean => ONLY.includes(CAGE.name) || ONLY.includes(`${CAGE.name}:${s.name}`);

if (CAGE.starts.some(cageWanted)) {
  test("the throne's master copy", { timeout: 3_600_000 }, async (t) => {
    const said = await keepMaster(CAGE);
    t.diagnostic(said);
    console.log(said);
  });
}

for (const start of CAGE.starts) {
  if (!cageWanted(start)) continue;
  test(`the cage from ${start.name} (${start.what}): onto the spawner's floor and the cage built, ${REPS} reps`, { timeout: 900_000 * REPS }, async (t) => {
    const bot = arena.bot;
    let built = 0;
    for (let i = 1; i <= REPS; i++) {
      await layPlace(CAGE);
      for (const c of start.setup ?? []) await nether(c);
      await kit();
      await nether(`tp {bot} ${start.at.x} ${start.at.y} ${start.at.z}`);
      await eventually(() => bot.entity.position.distanceTo(start.at) < 2 && bot.entity.onGround, `at the start ${start.name}`, 30000);
      await sleep(1500);
      const deathsBefore = deaths;
      let minHealth = bot.health;
      const health = setInterval(() => {
        if (bot.health > 0) minHealth = Math.min(minHealth, bot.health);
      }, 250);
      const results: string[] = [];
      const t0 = Date.now();
      let ready = false;
      arena.body.reflexes.start();
      try {
        while (Date.now() - t0 < 300_000 && deaths === deathsBefore && !ready) {
          const s = CAGE.spawners[0];
          const res = await arena.body.runProgram(`return await mc.blazeCage({ spawner: { x: ${s.x}, y: ${s.y}, z: ${s.z} }, rods: 1, minutes: 1 });`, { timeoutMs: 400_000 }).catch((error: unknown) => ({ status: "threw", error: { message: String(error) } }) as never);
          const status = (res as { status?: string }).status ?? "?";
          const r = (res as { value?: { ready?: boolean; stoppedBecause?: string; why?: string; built?: { placed: number; closed: boolean }; log?: string[] } }).value;
          results.push(`${((Date.now() - t0) / 1000).toFixed(0)} s ${status}${r ? `: ready ${r.ready}, ${r.stoppedBecause ?? ""}${r.why ? ` (${r.why})` : ""}${r.built ? `, built ${r.built.placed} blocks, closed ${r.built.closed}` : ""}; log: ${JSON.stringify((r.log ?? []).slice(0, 8))}` : `: ${String((res as { error?: { message?: string } }).error?.message ?? "").slice(0, 160)}`}`);
          if (r?.ready && r.built?.closed) ready = true;
          else if (status !== "interrupted" && r?.stoppedBecause === "could not get in") break;
          await sleep(500);
        }
      } finally {
        clearInterval(health);
        await quiet();
      }
      if (ready) built++;
      const summary = `z9x2:${start.name} rep ${i}: ${ready ? "BUILT" : "not built"} in ${((Date.now() - t0) / 1000).toFixed(1)} s, min health ${Math.round(minHealth * 10) / 10}${deaths !== deathsBefore ? ", DIED" : ""}; ${results.join(" | ")}`;
      t.diagnostic(summary);
      console.log(summary);
    }
    console.log(`z9x2:${start.name}: ${built} of ${REPS} built`);
    if (ASSERT) assert.equal(built, REPS);
  });
}

// The end of its own bridge by the fortress (10b, the coordinator's live case from z10a-s5, line ec38750, from 88.7 min):
// the bot bridged 9 over a drop of 34 to the lava sea and stood at the bridge's end (277.5, 65, 843.5), the fortress's
// bridge 3 to 5 west of it (its wall's top at y 64 to x 272 on z 842), and every walk said "no path ... (the pathfinder found
// no move from here)" for 8 minutes and more. The fixture 10b-z10a-ledge: server 5's region file copied at about 97 min
// (the bot's own bridge and pillar in it), the model's three later blocks taken out at the start. Opt-in (ACCESS10B names
// z10a): the findSpawner reps as above.
const LEDGE: Fortress = {
  name: "z10a",
  site: "10b-z10a-ledge",
  spawners: [new Vec3(254, 67, 750), new Vec3(233, 67, 785)],
  roof: new Vec3(277.5, 128, 843.5),
  walk: 64,
  // z10a-s5's kit at 89.2 min: 3 cobblestone, 80 cobbled deepslate, 36 netherrack (the plugin's own towers and steps take
  // dirt and cobblestone only).
  kit: [["cobblestone", 3], ["cobbled_deepslate", 80], ["netherrack", 36], ["coal", 15], ["cooked_porkchop", 13], ["cooked_mutton", 5], ["spruce_log", 3], ["spruce_door", 3], ["shield", 2], ["stone_pickaxe", 2], ["iron_pickaxe", 1], ["flint_and_steel", 1], ["water_bucket", 1], ["bucket", 1], ["crafting_table", 1], ["furnace", 1], ["golden_helmet", 1], ["spruce_boat", 2], ["diamond_sword", 1]],
  starts: [{ name: "bridgeend", kind: "side", at: new Vec3(277.5, 65, 842.5), what: "the end of its own 9-long bridge over the drop to the lava sea, the fortress's bridge 3 to 5 west", setup: ["fill 276 64 842 276 65 842 minecraft:air", "setblock 277 65 843 minecraft:air"] }]
};
const ledgeWanted = (s: Start): boolean => ONLY.includes(LEDGE.name) || ONLY.includes(`${LEDGE.name}:${s.name}`);
if (LEDGE.starts.some(ledgeWanted)) {
  test("the ledge's master copy", { timeout: 3_600_000 }, async (t) => {
    const said = await keepMaster(LEDGE);
    t.diagnostic(said);
    console.log(said);
  });
  for (const start of LEDGE.starts) {
    if (!ledgeWanted(start)) continue;
    test(`z10a from the end of its own bridge (${start.what}): onto the fortress, ${REPS} reps`, { timeout: (BUDGET_S + 400) * 1000 * REPS }, async (t) => {
      for (let i = 1; i <= REPS; i++) {
        const r = await rep(LEDGE, start);
        const summary = `z10a:${start.name} rep ${i}: ${r.found ? `FOUND ${r.spawner}` : "not found"} in ${r.seconds} s; on the fortress ${r.onFortress === null ? "never" : `at ${r.onFortress} s (up to y ${r.topOnFortress})`}; gave up ${r.gaveUp.length ? r.gaveUp.join(", ") : "never"};${r.explored.length ? ` explored through at ${r.explored.join(", ")};` : ""} ${r.calls} calls, ${r.cuts} cuts, walked ${r.walked}, min health ${r.minHealth}, lava ${r.lava}${r.died ? ", DIED" : ""}, at the end ${r.end}`;
        for (const l of [summary, `z10a:${start.name} rep ${i} results: ${JSON.stringify(r.results)}`, `z10a:${start.name} rep ${i} trail: ${JSON.stringify(r.trail)}`, `z10a:${start.name} rep ${i} track: ${r.track.join(" ")}`]) {
          t.diagnostic(l);
          console.log(l);
        }
      }
    });
  }
}
