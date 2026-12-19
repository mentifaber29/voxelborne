// Round 9n on the server (docs/phases/9n.md). z9d-s5 (2026-11-24, the line e181d7a, server 5, 5 h, no death) met a
// Nether fortress at 103 min and took its 5 rods from blazes met one by one in 3 hours: mc.findSpawner, called about
// 46 times, never found the blaze spawner. The fortress is the fixture 9n-z9d-fortress, read from server 5's DIM-1
// region files after the run (regionSite.ts): its blaze spawners at (-1448, 63, -1155), on the throne at the fortress's
// south edge, overgrown by a basalt delta whose lava fell into the throne round the spawner, and (-1388, 69, -1208), on
// the throne at its east end; eight chests in its corridors to the west.
// The fortress is laid once per server 3000 east of its place (its master copy, a lodestone under it marks it built,
// the spawners' blaze set), and cloned over its place before every rep (the place keeps its structure: the fortress's
// own mobs spawn there, the game's spawning on; easy). The bot waits on the Nether's roof over it meanwhile. The run's
// kit (full iron, a diamond sword, 3 shields, blocks, food); the vanilla perception (in sight only); the reflexes on.
// A program as the model's, `mc.findSpawner({ maxSeconds: 300 })`, called again whenever it ends without a spawner or
// is cut, until a spawner is found, the budget is spent or the bot dies. Starts: the run's meeting with the fortress,
// on its pillar over the lava sea's shore below it ("meet", 74 south of the throne), the throne's top where the run's
// search gave the spawner up ("throne"), and the chests' corridors in the west where it searched for hours ("chests").
// Measured: found (a real spawner), the seconds, the calls, the cuts (reactions during the calls), the blocks walked,
// the lowest health, deaths. SPAWNER9N names the starts (a comma list, all by default), SPAWNER9N_REPS the reps (2),
// SPAWNER9N_BUDGET the seconds per rep (600). Asserted (the fix's bar): a real spawner found in every rep from "meet"
// and "throne"; "chests" measured (SPAWNER9N_ASSERT=0 measures all, =1 asserts all). Needs a running
// server (MC_SERVER, under lockrun).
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
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { laySite, readSite } from "./testing/siteFixture";

const ONLY = (process.env.SPAWNER9N ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.SPAWNER9N_REPS ?? 2);
const BUDGET_S = Number(process.env.SPAWNER9N_BUDGET ?? 600);
const ASSERT = process.env.SPAWNER9N_ASSERT;
const SITE = "9n-z9d-fortress";
/** The master copy: this far east of the place. */
const DX = 3000;
/** One clone is at most 32768 blocks: slices of 2 along x (2 x 51 x 243). */
const SLICE = 2;
const SPAWNERS = [new Vec3(-1448, 63, -1155), new Vec3(-1388, 69, -1208)];
/** The roof over the throne, where the bot waits while the place is laid again. */
const ROOF = new Vec3(-1449.5, 128, -1150.5);

const STARTS: Array<{ name: string; at: Vec3; what: string; setup?: string[]; asserted?: boolean }> = [
  // The run's pillar from the soul sand (33) stands to 62 in the fixture (the model's mc.pillar of 103.5 min went on
  // from 40): cut back to its top at 39, where the bot stood at 102.7 min.
  { name: "meet", at: new Vec3(-1459.5, 40, -1083.5), what: "the top of the run's pillar over the lava sea's shore below the fortress, where findFortress met it (102.7 min) and the first call said \"no lead\", 74 south of the throne's spawner", setup: ["fill -1460 40 -1084 -1460 62 -1084 minecraft:air"], asserted: true },
  { name: "throne", at: new Vec3(-1443.5, 67, -1148.5), what: "the basalt delta's top over the throne, where the run's search began at 106 min and gave the spawner up at 108 (8 off it)", asserted: true },
  { name: "chests", at: new Vec3(-1500.5, 56, -1217.5), what: "among the corridors' chests in the west, where the run's search spent hours (177.6 min), 82 from the throne's spawner" }
];

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

before(async () => {
  arena = await openArena("Spawner9n");
  setPerception(arena.bot, VANILLA);
  arena.bot.on("death", () => {
    deaths += 1;
  });
  // The run's: a dragon run, the bow kept for the End.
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

/** The fixture moved `dx` along x (its runs are kept from its x0). */
function shifted(site: SiteFixture, dx: number): SiteFixture {
  return { ...site, kept: { ...site.kept, x0: site.kept.x0 + dx, x1: site.kept.x1 + dx } };
}

async function passed(command: string): Promise<boolean> {
  return /passed/i.test(await nether(command).catch(() => ""));
}

/** The master copy 3000 east, laid from the fixture once per server (a lodestone under its corner marks it). */
async function keepMaster(): Promise<string> {
  const site = readSite(SITE);
  const K = site.kept;
  const mark = `${K.x0 + DX} ${K.y0 - 1} ${K.z0}`;
  await nether(`forceload add ${K.x0 + DX} ${K.z0} ${K.x1 + DX} ${K.z1}`);
  for (let tries = 0; tries < 120 && !(await passed(`execute if loaded ${K.x0 + DX} ${K.y0} ${K.z0}`)); tries++) await sleep(500);
  if (await passed(`execute if block ${mark} minecraft:lodestone`)) return "the master copy kept";
  const started = Date.now();
  const commands = await laySite(nether, shifted(site, DX));
  for (const s of SPAWNERS) await nether(`setblock ${s.x + DX} ${s.y} ${s.z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:blaze"}}} replace`);
  await nether(`setblock ${mark} minecraft:lodestone`);
  return `the master copy laid (${commands} commands, ${((Date.now() - started) / 1000).toFixed(0)} s)`;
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

/** The place cloned again from the master (it holds the last rep's digging and the lava it let go), its mobs killed. */
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  const K = readSite(SITE).kept;
  await quiet();
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${ROOF.x} ${ROOF.y} ${ROOF.z}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.onGround && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 32}]`);
  for (let x = K.x0; x <= K.x1; x += SLICE) {
    const x1 = Math.min(K.x1, x + SLICE - 1);
    const out = await nether(`clone ${x + DX} ${K.y0} ${K.z0} ${x1 + DX} ${K.y1} ${K.z1} ${x} ${K.y0} ${K.z0}`);
    if (!/cloned|^$/i.test(out) && !/No blocks/i.test(out)) throw new Error(`clone at x ${x}: ${out}`);
  }
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 32}]`);
  await sleep(3000);
}

type Kit = Array<[string, number]>;
/** z9d-s5's kit in the fortress (its inventory at 103 and 158 min): full iron worn (the iron helmet), a diamond sword, 3 shields. */
const RUN_KIT: Kit = [
  ["cobblestone", 64], ["netherrack", 32], ["basalt", 17], ["blackstone", 17], ["coal", 31], ["cooked_beef", 10], ["cooked_porkchop", 7], ["oak_log", 6],
  ["arrow", 4], ["oak_door", 3], ["shield", 2], ["stone_pickaxe", 3], ["iron_pickaxe", 1], ["flint", 2], ["oak_boat", 2], ["oak_planks", 2], ["string", 2],
  ["bow", 1], ["bucket", 1], ["crafting_table", 1], ["flint_and_steel", 1], ["furnace", 1], ["golden_helmet", 1], ["water_bucket", 1], ["diamond_sword", 1]
];

async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of RUN_KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(bot, "cobblestone") >= 64 && inventoryCount(bot, "diamond_sword") >= 1, "the kit", 10000);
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

interface Rep {
  found: boolean;
  spawner: string;
  seconds: number;
  calls: number;
  /** The calls a reflex cut. */
  cuts: number;
  reactions: string[];
  walked: number;
  minHealth: number;
  died: boolean;
  results: string[];
  trail: string[];
  /** Where the bot was every 5 s. */
  track: string[];
  end: string;
}

const r1 = (n: number): number => Math.round(n * 10) / 10;

async function rep(start: (typeof STARTS)[number]): Promise<Rep> {
  const bot = arena.bot;
  await layPlace();
  for (const c of start.setup ?? []) await nether(c);
  await kit();
  await nether(`tp {bot} ${start.at.x} ${start.at.y} ${start.at.z}`);
  await eventually(() => bot.entity.position.distanceTo(start.at) < 2 && bot.entity.onGround, `at the start ${start.name}`, 30000);
  await sleep(1500);
  forgetSpawnerSearch(bot);
  const out: Rep = { found: false, spawner: "", seconds: 0, calls: 0, cuts: 0, reactions: [], walked: 0, minHealth: bot.health, died: false, results: [], trail: [], track: [], end: "" };
  const deathsBefore = deaths;
  const onStart = (d: { name: string; why: string }): void => {
    if (out.reactions.length < 60) out.reactions.push(`${((Date.now() - t0) / 1000).toFixed(0)} s ${d.name}: ${d.why.slice(0, 80)}`);
  };
  const onLine = (line: string): void => {
    out.trail.push(`${((Date.now() - t0) / 1000).toFixed(0)} s ${line}`);
    if (out.trail.length > 400) out.trail.shift();
  };
  const t0 = Date.now();
  let last = bot.entity.position.clone();
  let sampling = true;
  let samples = 0;
  const sampler = (async () => {
    while (sampling) {
      if (samples++ % 20 === 0) out.track.push(`${Math.round((Date.now() - t0) / 1000)}:${bot.entity.position.floored().toArray().join(",")}`);
      const p = bot.entity.position;
      const step = p.distanceTo(last);
      if (step < 6) out.walked += step;
      last = p.clone();
      if (bot.health > 0) out.minHealth = Math.min(out.minHealth, bot.health);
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
      const r = (res as { value?: { found?: boolean; spawner?: { x: number; y: number; z: number }; throughLava?: boolean; stoppedBecause?: string; lead?: string; searched?: string } }).value;
      const status = (res as { status?: string }).status ?? "?";
      if (status === "interrupted") out.cuts += 1;
      out.results.push(`${((Date.now() - t0) / 1000).toFixed(0)} s ${status}${r ? `: found ${r.found}${r.spawner ? ` ${r.spawner.x},${r.spawner.y},${r.spawner.z}${r.throughLava ? " through the lava" : ""}` : ""}${r.stoppedBecause ? `, ${r.stoppedBecause}` : ""}${r.lead ? `, lead ${r.lead}` : ""}${r.searched ? `; searched: ${r.searched}` : ""}` : `: ${String((res as { error?: { message?: string } }).error?.message ?? "").slice(0, 120)}`}`);
      if (r?.found && r.spawner) {
        out.found = SPAWNERS.some((s) => s.x === r.spawner!.x && s.y === r.spawner!.y && s.z === r.spawner!.z);
        out.spawner = `${r.spawner.x},${r.spawner.y},${r.spawner.z}${out.found ? "" : " (not a real one)"}`;
        if (out.found) break;
      }
      // A call that returns at once (not one a reflex cut), three in a row: the search has no way on.
      if (status !== "interrupted" && Date.now() - callStart < 3000) {
        if (++quick >= 3) {
          out.results.push("three calls in a row ended at once: no way on");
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

test("the fortress's master copy", { timeout: 3_600_000 }, async (t) => {
  const said = await keepMaster();
  t.diagnostic(said);
  console.log(said);
});

for (const start of STARTS) {
  if (!want(start.name)) continue;
  test(`findSpawner from ${start.name} (${start.what}): a real spawner found within ${BUDGET_S} s, ${REPS} reps`, { timeout: (BUDGET_S + 300) * 1000 * REPS }, async (t) => {
    const lines: string[] = [];
    let found = 0;
    for (let i = 1; i <= REPS; i++) {
      const r = await rep(start);
      if (r.found) found++;
      const summary = `${start.name} rep ${i}: ${r.found ? `FOUND ${r.spawner}` : `not found${r.spawner ? ` (${r.spawner})` : ""}`} in ${r.seconds} s, ${r.calls} calls, ${r.cuts} cuts, walked ${r.walked}, min health ${r.minHealth}${r.died ? ", DIED" : ""}, at the end ${r.end}`;
      lines.push(summary);
      for (const l of [summary, `${start.name} rep ${i} results: ${JSON.stringify(r.results)}`, `${start.name} rep ${i} reactions: ${JSON.stringify(r.reactions)}`, `${start.name} rep ${i} trail: ${JSON.stringify(r.trail)}`, `${start.name} rep ${i} track: ${r.track.join(" ")}`]) {
        t.diagnostic(l);
        console.log(l);
      }
    }
    console.log(`${start.name}: ${found} of ${REPS} found`);
    if (ASSERT === "1" || (ASSERT !== "0" && start.asserted)) assert.equal(found, REPS, lines.join("\n"));
  });
}
