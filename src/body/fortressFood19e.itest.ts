// Round 19e on the server (docs/phases/19e.md): FOOD OUT at a fortress, z19g-s8's place (fixture 19e-z19g-s8-fortress,
// regionSite.ts from the world copy server-data-8/world.z19g-s8-death: the fortress south of the spawner the run farmed,
// (-818, 58, 516), with the blaze cage it built round it and left through its west wall at the FOOD OUT; the second spawner
// (-805, 58, 560) the way to the portal passed four times; the corridors south and east; the portal (-682, 71, 598) beyond
// the fortress's east end), the line (fortressFoodKnobs off: the tree before 19e) against the fix (on), alternating on the
// same server. The case: z19g-s8 at 233.94 min, the cage's call returned "farmed: food: 7 meals left, 8 kept for the way out
// and back to the portal (161 blocks to it)" with the bot just out of the cage at (-818.5, 56, 512.4), full iron, a golden
// helmet, a shield, an iron sword, 3 cooked porkchops and 4 cooked beef (7 meals), 1 rod, 16 pearls; the observation's FOOD
// OUT line ("walk to the portal at (-682, 71, 598) ... (mc.goTo it)"). The model's next call, as the run's:
// mc.goTo({x: -682, y: 71, z: 598}, {range: 3, timeoutMs: 240000}), called again 2 s after it is cut or fails (the model's
// rhythm), until the portal is reached (within 4), the bot dies, or the rep's time is out. The starts (FOOD19E): "cage" there;
// "detour", the run's calls from the bridge east of the cage after the magma cubes had cut its walk three times: its own
// detour into the fortress's middle first (mc.goTo({x: -790, y: 55, z: 530})), then the portal's, the walk that went on past the
// second spawner; "bridge" and "bypass", those two places with the portal's call alone. The two spawners set to blazes,
// the game's spawning on (the fortress's own blazes, wither skeletons, skeletons and magma cubes, easy), every mob in the box
// killed at the start; the vanilla perception, the end run's mode; the bot's book seeded with what the run's eyes had seen of
// the fortress (testing/z19gSeen.ts) and the visit's portal (the FOOD OUT reading's: noteNetherArrival).
// One MEASURE line a rep: alive (by what), the lowest health, the hits taken (by blazes), the reactions by name and the fights
// among them, the first second out of every fortress zone of what was seen ("out of the fortress", the line's too) with the
// meals carried then, the portal reached (s) with the meals then, the meals at the end, the nearest the second spawner came,
// the seconds within 16 of either spawner, the blocks walked, the calls and their ends, the zone told (when, its lock).
// Env: FOOD19E_REPS (pairs, default 3), FOOD19E_MS (a rep's time, default 480 s), FOOD19E_ARMS (default "line,fix"; "leave":
// the fix with fortressFoodKnobs.leave, mc.goTo's walk out first to the nearest place outside the fortress seen; "stand":
// 19e's fix and 19e2's foodOutBlazeKnobs.standBack, the defend standing back from a blaze at hand on the FOOD OUT walk, off in
// the other arms),
// FOOD19E_LOG (a log file), FOOD19E_TRACE ("1": a line each half second, 19e2: with the shield, the keys and the path), FOOD19E_STOP (a file whose presence stops before the next rep).
// Measured (docs/phases/19e.md): "cage" 6 pairs, line and fix alike (the plain walk east along the bridge, out at 47 to 162 s
// with 5 to 7 meals; no rep near the second spawner); "detour" 4 reps an arm: the line past the second spawner 3 of 4 (0.8 to 2.2
// off), out at 168 to 391 s with 3 to 7 meals, 1 to 26 fights; the fix (the detour refused) out at 39 to 42 s with 7 meals, no
// fight, never nearer the spawner than 54; "leave" out at 238 to 355 s with 4 to 6 meals, 3.6 to 4.1 from the spawner.
// Round 19e2 (docs/phases/19e2.md, foodOutBlazes.ts): the arm "stand" against "fix" (19e's, the defend as before) where the
// walk out meets the spawners' blazes ("bypass": the walk past the second spawner; "cage": the first's blazes on the bridge);
// the MEASURE line adds the defends at a blaze, the blazes left to the walk and those fought for striking with no way on (the
// "food_out_blaze" lines), the blazes' punches and the meals eaten.
// Measured (docs/phases/19e2.md, server 8, "bypass", 12 reps an arm, 3 with FOOD19E_TRACE): the line held by the blazes at
// spawner B 3 times with every meal eaten (one dead), 75 blaze defends in all; the fix at the portal in all 12, 3 blaze
// defends in all; with the host quieter (3 pairs) the fix at the portal at 138 to 155 s with 6 or 7 meals, the line at 195 s.
// Round 19e3 (docs/phases/19e3.md; foodOutBlazes.ts `rods`, spawnerWalk.ts): FOOD19E_KIT "rods" (all 7 rods, 19 meals: 14l's
// lock, no FOOD OUT), FOOD19E_CALL "hunt" (mc.pearlHunt, its walk out of the fortress first), the arms "rods", "walk", "both"
// against "stand" (19e2 as merged), the start "atB" (B's floor, the call once a blaze is known), the counts within 8 of B (stood
// by cause: the plan, the shield, the sneak, the dig, the blocks), the quick plans, the walls left, the host's CPU.
// Measured (server 6, 360 s a rep): "bypass" with the rods, 6 reps an arm: the line 19 blaze defends, 155 s of plan stood within
// 8 of B, 5 of 6 at the portal (median 176 s), 3 blaze hits; "rods" 1 defend, 89 s, 5 of 6 (163 s), 12 blaze hits, lower health.
// "atB", 4 reps an arm: the plan stood within 8 of B 226.7 s in the line against 7.9 in "walk", at the portal 2 of 4 against 4.
// "bypass" (FOOD OUT), 6 reps an arm: no plan by B in the line's reps; the difference made elsewhere (wither skeletons, wedges).
// Round 8v3 (docs/phases/8v3.md; shooterFight.ts cycleStartKnobs): the arm "pre8v3", 19e3's "both" with 8v3's knob off (the start of
// 8v's cycle reading the others as before: p1c-1's 42 starts ended at once); every other arm keeps the knob as it is (on: 8v3's fix).
// The MEASURE line adds the cycle's starts ended at once (within 0.5 s, "the other rules now") and the starts held (8v3's lines).
// Run: npx tsx tools/coordinator/lockrun.ts 8 "19e food out" --limit 120 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/fortressFood19e.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { countMeals, roundMeals } from "../core/meals";
import { rodsOf } from "../core/runItems";
import { countInventory } from "../core/worldState";
import { GoalOutOfZones, bastionKnobs, depthIn, edgeWayIn, fortressFoodKnobs, fortressFootprint, fortressZoneKnobs, forgetBastions, noteFortressCells, zoneAt } from "./bastion";
import { setEndRun } from "./bowLock";
import { forgetCaution } from "./caution";
import { resetEndermanWatch } from "./endermen";
import { forgetSearch } from "./fortressSearch";
import { forgetFortressSightings } from "./fortressSight";
import { foodOutBlazeKnobs, forgetStandBack } from "./foodOutBlazes";
import { cycleStartKnobs } from "./shooterFight";
import { spawnerWalkKnobs, spawnerWalkOf } from "./spawnerWalk";
import { planningNow } from "./nav";
import { forgetOutLatch, outLatched } from "./netherOut";
import { forgetPearlHunt } from "./pearlHunt";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { guardUp, readyShield } from "./shield";
import { forgetSpawnerSearch } from "./spawnerSearch";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { Z19G_SEEN_CELLS } from "./testing/z19gSeen";
import { noteNetherArrival, resetWarpedForest } from "./warpedForest";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;
const REPS = Math.max(1, Number(process.env.FOOD19E_REPS ?? 3));
const MS = Number(process.env.FOOD19E_MS ?? 480_000);
const ARMS = (process.env.FOOD19E_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const LOG = process.env.FOOD19E_LOG ?? "";
const STOP = process.env.FOOD19E_STOP ?? "";
const TRACE = process.env.FOOD19E_TRACE === "1";
/**
 * 19e3 (docs/phases/19e3.md): FOOD19E_KIT "rods" gives the run's kit with all 7 rods and 19 meals (no FOOD OUT: the rods' walk out,
 * 14l), "food" (the default) the run's 7 meals and 1 rod; FOOD19E_CALL "hunt" makes the model's call mc.pearlHunt (its walk out of the
 * fortress first, 14l's; the rep ends out of the fortress), "goto" (the default) the walk to the portal.
 */
const KIT = process.env.FOOD19E_KIT === "rods" ? "rods" : "food";
const CALL = process.env.FOOD19E_CALL === "hunt" ? "hunt" : "goto";
const HUNT_CODE = "const r = await mc.pearlHunt({pearls: 14, minutes: 8}); return r;";
/** 19e3: the near-spawner count's reach (horizontal, from spawner B's middle). */
const NEAR_B = 8;
/** The host's CPU, busy share of all cores since `from` (os.cpus' times). */
function cpuTimes(): { busy: number; all: number } {
  let busy = 0;
  let all = 0;
  for (const c of os.cpus()) {
    const t = c.times;
    busy += t.user + t.nice + t.sys + t.irq;
    all += t.user + t.nice + t.sys + t.irq + t.idle;
  }
  return { busy, all };
}
const cpuSince = (from: { busy: number; all: number }): number => {
  const now = cpuTimes();
  return Math.round((100 * (now.busy - from.busy)) / Math.max(1, now.all - from.all));
};
const TAG = "f19e";
const SITE = "19e-z19g-s8-fortress";
const SPAWNERS: P[] = [
  { x: -818, y: 58, z: 516 },
  { x: -805, y: 58, z: 560 }
];
const PORTAL = { x: -682, y: 71, z: 598 };
/**
 * The starts (FOOD19E, comma-separated; default "cage,detour"): "cage", where the cage's call left the bot at the FOOD OUT (233.94 min:
 * "left the cage through its wall to (-819, 56, 512)"); "bridge", on the bridge east of the cage where the run's walk was cut by
 * magma cubes (234.27 to 234.63 min: 2 medium and 4 small at (-793, 55, 508)); "bypass", where the model's own detour round
 * them ended (mc.goTo({x: -790, y: 55, z: 530}), 234.69 to 235.67 min, two lava bridges of 2 on the way) and its next goTo to the
 * portal (235.75) walked south to the second spawner, where the run's fights began.
 * 19e3 (docs/phases/19e3.md): "atB", on spawner B's floor 2 off it (-803.5, 58, 558.5), where the walks of "bypass" were begun
 * again after a cut; the portal's call once a blaze is known (spawnerWalkOf: the walk out's lock, the spawner, a known blaze
 * within 16; at most ATB_WAIT_MS, the bot standing, the reflexes not yet on), so that every rep's first walk is begun by the
 * spawner with blazes about.
 */
const STARTS: Record<string, P> = { cage: { x: -818.5, y: 56, z: 512.5 }, bridge: { x: -789.5, y: 55, z: 508.5 }, detour: { x: -789.5, y: 55, z: 508.5 }, bypass: { x: -794.5, y: 55, z: 530.5 }, atB: { x: -803.5, y: 58, z: 558.5 } };
/** 19e3: "atB" waits so long at most for a known blaze before the first call. */
const ATB_WAIT_MS = 20_000;
/**
 * "detour": the run's calls from the bridge after the cubes: its own detour first (234.69 min,
 * mc.goTo({x:-790,y:55,z:530},{range:3,timeoutMs:60000}): "routing around the magma-cube cluster"), then the portal's.
 */
const FIRST: Record<string, string> = { detour: "const r = await mc.goTo({x:-790,y:55,z:530},{range:3,timeoutMs:60000}); return r;" };
const CASES = (process.env.FOOD19E ?? "cage,detour").split(",").map((s) => s.trim()).filter(Boolean);
const CODE = "const r = await mc.goTo({x:-682,y:71,z:598},{range:3,timeoutMs:240000}); return r;";
/** The reactions that are fights (the shield's guard and the walls apart). */
const FIGHTS = new Set(["defend", "fight_close", "fight_cubes", "fight_shooters", "fight_witch", "answer_hit", "hit_back", "shoot_back", "endermen", "off_blaze_rim", "off_the_rim"]);

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;
const foodWere = { ...fortressFoodKnobs };
const standWere = { ...foodOutBlazeKnobs };
const spawnerWalkWere = { ...spawnerWalkKnobs };
const cycleWere = { ...cycleStartKnobs };
const zoneWere = { ...fortressZoneKnobs };
const knobsWere = { ...bastionKnobs };

function worn(item: string, left?: number): string {
  if (left === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** z19g-s8's kit at 233.94 min (its state record and the observation's armour and tool wear lines). */
async function kit(): Promise<void> {
  const bot = arena.bot;
  const rods = KIT === "rods";
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 45 / 77], ["chest", "iron_chestplate", 169 / 240], ["legs", "iron_leggings", 154 / 225], ["feet", "iron_boots", 124 / 195]] as Array<[string, string, number]>) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 268 / 336)}`);
  const hotbar: Array<[string, number, number | undefined]> = [["iron_sword", 1, 148 / 250], ["iron_pickaxe", 1, 244 / 250], ["cooked_beef", rods ? 16 : 4, undefined], ["cooked_porkchop", 3, undefined], ["netherrack", 64, undefined], ["cobblestone", 3, undefined], ["cobbled_deepslate", 3, undefined], ["water_bucket", 1, undefined], ["stone_pickaxe", 1, 88 / 131]];
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, left] = hotbar[i];
    await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(item, left)} ${n}`);
  }
  const rest: Array<[string, number]> = [["netherrack", 35], ["coal", 27], ["ender_pearl", 16], ["nether_bricks", 15], ["iron_ingot", 5], ["oak_log", 4], ["bone", 3], ["furnace", 3], ["oak_door", 3], ["raw_iron", 3], ["flint", 2], ["stick", 2], ["arrow", 1], ["blaze_rod", rods ? 7 : 1], ["crafting_table", 1], ["feather", 1], ["gold_nugget", 1], ["iron_helmet", 1], ["oak_boat", 1], ["warped_nylium", 1]];
  for (const [item, n] of rest) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 9 / 250)} 1`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "warped_nylium"), "the run's kit", 10000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

const mealsOf = (): number => roundMeals(countMeals(countInventory(arena.bot.inventory.slots)));

before(async () => {
  arena = await openArena("FoodOut19e");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  setEndRun(arena.bot, true);
  await arena.cmd("difficulty easy");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  if (LOG) {
    logFile = LOG;
    fs.writeFileSync(logFile, "");
  }
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  Object.assign(fortressFoodKnobs, foodWere);
  Object.assign(foodOutBlazeKnobs, standWere);
  Object.assign(spawnerWalkKnobs, spawnerWalkWere);
  Object.assign(cycleStartKnobs, cycleWere);
  Object.assign(fortressZoneKnobs, zoneWere);
  Object.assign(bastionKnobs, knobsWere);
  if (arena) {
    setPerception(arena.bot, OPEN);
    setEndRun(arena.bot, false);
  }
  await clearSite(readSite(SITE)).catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function clearSite(site: SiteFixture): Promise<void> {
  const K = site.kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 48},y=${K.y0 - 24},z=${K.z0 - 48},dx=${K.x1 - K.x0 + 96},dy=${K.y1 - K.y0 + 48},dz=${K.z1 - K.z0 + 96}]`).catch(() => undefined);
}

function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);
/** Fire burns out and spreads on its own: not laid again (its age and sides differ each pass). */
const fireOf = (s: string | null): boolean => !!s && /^minecraft:(soul_)?fire/.test(s);

/** The fixture's cells the client sees otherwise, set (solids first, liquids last): 14l's layDiff. */
async function layDiff(site: SiteFixture): Promise<number> {
  const bot = arena.bot;
  const K = site.kept;
  const solids: string[] = [];
  const liquids: string[] = [];
  let cells = 0;
  for (const [y, z, runs] of site.rows) {
    let run: { x0: number; x1: number; state: string } | null = null;
    const flush = (): void => {
      if (!run) return;
      const cmd = run.x0 === run.x1 ? `setblock ${run.x0} ${y} ${z} ${run.state}` : `fill ${run.x0} ${y} ${z} ${run.x1} ${y} ${z} ${run.state}`;
      (liquidOf(run.state) ? liquids : solids).push(cmd);
      run = null;
    };
    for (const [dx, length, i] of runs) {
      for (let k = 0; k < length; k++) {
        const x = K.x0 + dx + k;
        const want = site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air") || (fireOf(want) && (fireOf(have) || have === "minecraft:air")) || (want === "minecraft:air" && fireOf(have));
        if (same) {
          flush();
          continue;
        }
        cells++;
        if (run && run.state === want && run.x1 === x - 1) run.x1 = x;
        else {
          flush();
          run = { x0: x, x1: x, state: want };
        }
      }
    }
    flush();
  }
  let n = 0;
  for (const cmd of [...solids, ...liquids]) {
    await nether(cmd);
    if (++n % 400 === 0) await new Promise((r) => setImmediate(r));
  }
  return cells;
}

/** The site laid in place (the bot on the Nether's roof over it meanwhile, its chunks at the client): 14l's. */
async function laySite(site: SiteFixture): Promise<void> {
  const bot = arena.bot;
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the site at the client", 60000);
  const t = Date.now();
  const passes: number[] = [];
  for (let pass = 0; pass < 8; pass++) {
    const n = await layDiff(site);
    passes.push(n);
    if (n === 0) break;
    await sleep(2000);
  }
  log(`laid ${site.name} in ${((Date.now() - t) / 1000).toFixed(1)} s (passes ${passes.join(", ")})`);
  if (passes[passes.length - 1] > 2500) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  await clearSite(site);
}

interface Outcome {
  case: string;
  arm: string;
  died: boolean;
  by: string;
  lowest: number;
  hits: number;
  blazeHits: number;
  fights: number;
  guards: number;
  walls: number;
  blazeDefends: number;
  stoodBack: number;
  struckStill: number;
  blazePunches: number;
  mealsEaten: number;
  outAt: number;
  mealsOut: number;
  portalAt: number;
  mealsPortal: number;
  mealsEnd: number;
  nearestB: number;
  nearSpawnersS: number;
  walked: number;
  calls: number;
  cut: number;
  zoneAt: number;
  zoneLock: string;
  where: string;
  seconds: number;
  reactions: string;
  /** 19e3: seconds within NEAR_B of spawner B with the program's walk under way, and of them: stood still, by cause. */
  nearWalk: number;
  stood: number;
  plan: number;
  stoodShield: number;
  stoodSneak: number;
  stoodDig: number;
  stoodPlace: number;
  stoodOther: number;
  shieldWalk: number;
  sneakWalk: number;
  reactNear: number;
  /** 19e3: seconds of the program's walk with the shield in use anywhere, stood within 16 of B, the quick plans taken by a spawner. */
  shieldAll: number;
  stood16: number;
  quick: number;
  wallsLeft: number;
  cpu: number;
  /** 8v3: the cycle's starts ended at once (within 0.5 s, "the other rules now"), and the starts held (the "cycle_held" lines). */
  cycleAtOnce: number;
  cycleHeld: number;
}

async function runRep(name: string, arm: string, rep: number): Promise<Outcome> {
  const START = STARTS[name];
  assert.ok(START, `no start ${name}`);
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  forgetPearlHunt(bot);
  forgetSearch(bot);
  forgetSpawnerSearch(bot);
  forgetFortressSightings(bot);
  resetWarpedForest(bot);
  resetEndermanWatch(bot);
  forgetBastions(bot);
  forgetOutLatch(bot);
  forgetStandBack(bot);
  await arena.cmd("gamerule spawn_mobs false");
  const site = readSite(SITE);
  await laySite(site);
  for (const s of SPAWNERS) await nether(`setblock ${s.x} ${s.y} ${s.z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:blaze"}}} replace`);
  await kit();
  await nether(`tp {bot} ${START.x} ${START.y} ${START.z} 90 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(START.x, START.y, START.z)) < 0.8 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  await clearSite(site);
  // The visit's portal (the FOOD OUT reading's) and what the run's eyes had seen of the fortress.
  forgetBastions(bot);
  forgetFortressSightings(bot);
  noteNetherArrival(bot, PORTAL);
  forgetOutLatch(bot);
  noteFortressCells(bot, Z19G_SEEN_CELLS);
  Object.assign(bastionKnobs, knobsWere);
  Object.assign(fortressZoneKnobs, zoneWere);
  // "line": the tree before 19e; "fix": the lock and the refusal from inside (the defaults); "leave": and the walk out first.
  fortressFoodKnobs.lock = arm !== "line";
  fortressFoodKnobs.refuse = arm !== "line";
  fortressFoodKnobs.leave = arm === "leave";
  // 19e2: "stand", the defend standing back from a blaze at hand on the FOOD OUT walk; off in the others (19e's arms as measured).
  // 19e3 (docs/phases/19e3.md): "stand" is 19e2 as merged (19e3's knobs off, the line); "rods" with 19e3's rods' walk out on
  // (foodOutBlazeKnobs.rods); "walk" with 19e3's walk by the spawner on; "both" with both.
  // 8v3: "pre8v3" is 19e3's "both" with 8v3's knob off; the other arms keep the knob as it is.
  const a = arm === "pre8v3" ? "both" : arm;
  foodOutBlazeKnobs.standBack = ["stand", "rods", "walk", "both"].includes(a);
  foodOutBlazeKnobs.rods = a === "rods" || a === "both";
  spawnerWalkKnobs.quickPlan = a === "walk" || a === "both";
  spawnerWalkKnobs.shieldDown = a === "walk" || a === "both";
  spawnerWalkKnobs.wallsOut = a === "walk" || a === "both";
  cycleStartKnobs.agree = arm === "pre8v3" ? false : cycleWere.agree;
  const latched = outLatched(bot);
  if (KIT === "rods") assert.ok(!latched && rodsOf(countInventory(bot.inventory.slots)) >= 7, `all the rods and no FOOD OUT at the start: ${mealsOf()} meals`);
  else assert.ok(latched, `FOOD OUT at the start: ${mealsOf()} meals`);
  await arena.cmd("gamerule spawn_mobs true");
  // 19e3: "atB" begins its walk by the spawner with a blaze known (the same wait in every arm; spawnerWalkOf reads no knob).
  if (name === "atB") {
    const w0 = Date.now();
    while (Date.now() - w0 < ATB_WAIT_MS && spawnerWalkOf(bot) === null) await sleep(100);
    log(`atB: ${spawnerWalkOf(bot) ?? "no blaze known"} after ${r1((Date.now() - w0) / 1000)} s, h ${r1(bot.health)}`);
  }
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const deathsBefore = deaths;
  let lowest = bot.health;
  let by = "";
  let hits = 0;
  let blazeHits = 0;
  let walked = 0;
  let last = bot.entity.position.clone();
  let outAt = -1;
  let mealsOut = -1;
  let portalAt = -1;
  let mealsPortal = -1;
  let nearestB = 999;
  let nearSpawners = 0;
  let zoneAt0 = -1;
  let zoneLock = "-";
  let calls = 0;
  let cut = 0;
  let blazeDefends = 0;
  let stoodBack = 0;
  let struckStill = 0;
  let blazePunches = 0;
  const nb = { nearWalk: 0, stood: 0, plan: 0, stoodShield: 0, stoodSneak: 0, stoodDig: 0, stoodPlace: 0, stoodOther: 0, shieldWalk: 0, sneakWalk: 0, reactNear: 0, shieldAll: 0, stood16: 0, quick: 0, wallsLeft: 0 };
  const onQuick = (what: unknown): void => {
    if (/by a blaze spawner/.test(String(what))) nb.quick += 1;
  };
  // 19e3: the walls' lines (the break-off's, roof_up's, the walls left to the walk out).
  const onWalls = (what: unknown): void => {
    if (/roof_up left to/.test(String(what))) nb.wallsLeft += 1;
    log(`${sec().toFixed(2)} WALLS ${String(what).slice(0, 200)}`);
  };
  const cpu0 = cpuTimes();
  const mealsStart = mealsOf();
  const reactions: Record<string, number> = {};
  const onZone = (z: { x: number; z: number; radius: number; blocks: number; cells: number; lock?: string }): void => {
    if (zoneAt0 < 0) {
      zoneAt0 = r1(sec());
      zoneLock = String(z.lock ?? "-");
    }
    log(`${sec().toFixed(2)} ZONE ${JSON.stringify(z)} at ${fmt(bot.entity.position)}`);
  };
  // 8v3: the cycle's starts ended at once, and the starts held.
  let cycleAtOnce = 0;
  let cycleHeld = 0;
  let cycleFrom = 0;
  const onStart = (d: { name: string; why: string }): void => {
    reactions[d.name] = (reactions[d.name] ?? 0) + 1;
    if (d.name === "defend" && /blaze/.test(d.why)) blazeDefends += 1;
    if (d.name === "fight_shooters") cycleFrom = Date.now();
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why} at ${fmt(bot.entity.position)} h ${r1(bot.health)} meals ${mealsOf()}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    if (d.name === "fight_shooters" && Date.now() - cycleFrom <= 500 && /the other rules now/.test(String(d.outcome ?? ""))) cycleAtOnce += 1;
    log(`${sec().toFixed(2)} END ${d.name}: ${String(d.outcome ?? "")}`);
  };
  const onHeld = (what: unknown): void => {
    cycleHeld += 1;
    log(`${sec().toFixed(2)} CYCLE HELD ${String(what)}`);
  };
  const onStood = (what: string): void => {
    if (/left to the walk/.test(what)) stoodBack += 1;
    else struckStill += 1;
    log(`${sec().toFixed(2)} STOOD BACK ${what} h ${r1(bot.health)}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onDamage = (p: { entityId: number; sourceCauseId?: number; sourceDirectId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    hits += 1;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    if (cause?.name === "blaze") blazeHits += 1;
    if (cause?.name === "blaze" && p.sourceDirectId === p.sourceCauseId) blazePunches += 1;
    log(`${sec().toFixed(2)} HURT by ${cause?.name ?? "-"} at ${fmt(bot.entity.position)} h ${r1(bot.health)}`);
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|burn|lava|wither|fireball/.test(text)) by = text;
  };
  const walkEvents = ["staged_walk", "partial_walked", "walk_leg", "lava_bridge", "lava_replan", "plan_held", "goal_reached", "path_reset", "lava_guard", "step_held", "edge_hold", "jump_held", "jump_kept", "wedged_replan", "idle_replan", "mode_replan", "tower_replan"];
  const walkListeners = walkEvents.map((name) => [name, (...a: unknown[]): void => log(`${sec().toFixed(2)} WALK ${name} ${a.map((x) => (typeof x === "object" && x !== null ? JSON.stringify(x).slice(0, 160) : String(x))).join(" ")}`)] as const);
  if (TRACE) for (const [name, f] of walkListeners) bot.on(name as never, f as never);
  bot.on("fortress_zone" as never, onZone as never);
  bot.on("staged_walk" as never, onQuick as never);
  bot.on("walls" as never, onWalls as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("food_out_blaze" as never, onStood as never);
  bot.on("cycle_held" as never, onHeld as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot._client.on("damage_event", onDamage);
  log(`==== ${name} rep ${rep} arm ${arm} kit ${KIT} call ${CALL} at ${fmt(bot.entity.position)} food knobs ${JSON.stringify(fortressFoodKnobs)} stand ${JSON.stringify(foodOutBlazeKnobs)} walk ${JSON.stringify(spawnerWalkKnobs)} cycle ${JSON.stringify(cycleStartKnobs)} meals ${mealsOf()} latched ${JSON.stringify(latched)}`);
  let over = false;
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      calls += 1;
      if (TRACE) {
        const here = bot.entity.position;
        const foot = fortressFootprint(bot);
        const z = zoneAt(foot, here);
        const g = z ? new GoalOutOfZones(foot, here) : null;
        log(`${sec().toFixed(2)} CALL at ${fmt(here)}: ${z ? `in the fortress (${z.cells?.size ?? 0} cells, depth ${r1(depthIn(z, here))}, edge ${r1(edgeWayIn(z, here))}), the nearest place outside (${g?.x}, ${g?.z})` : "outside the fortress"}`);
      }
      const code = calls === 1 && FIRST[name] ? FIRST[name] : CALL === "hunt" ? HUNT_CODE : CODE;
      const r = await arena.body.runProgram(code, { timeoutMs: 300_000 }).catch((error: unknown) => ({ status: "error", error: { message: String(error) } }));
      const status = (r as { status: string }).status;
      if (status === "interrupted") cut += 1;
      log(`${sec().toFixed(2)} PROGRAM ${status} ${JSON.stringify((r as { error?: unknown }).error ?? (r as { value?: unknown }).value ?? "").slice(0, 600)}`);
      if (over || deaths !== deathsBefore) break;
      const v = (r as { value?: { distance?: number } }).value;
      if (status === "ok" && typeof v?.distance === "number" && v.distance <= 4 && code === CODE) break;
      // 19e3: the hunt's walk out done (out of the fortress): the rep's end.
      if (code === HUNT_CODE && outAt >= 0) break;
      await sleep(2000);
    }
  })();
  try {
    let tick = 0;
    let lastAt = Date.now();
    while (sec() * 1000 < MS && deaths === deathsBefore) {
      const p = bot.entity.position;
      const step = Math.hypot(p.x - last.x, p.z - last.z);
      walked += p.distanceTo(last);
      last = p.clone();
      const dt = (Date.now() - lastAt) / 1000;
      lastAt = Date.now();
      const dB = Math.hypot(p.x - (SPAWNERS[1].x + 0.5), p.z - (SPAWNERS[1].z + 0.5));
      nearestB = Math.min(nearestB, dB);
      if (SPAWNERS.some((s) => p.distanceTo(new Vec3(s.x + 0.5, s.y + 0.5, s.z + 0.5)) <= 16)) nearSpawners += dt;
      // 19e3: the program's walk with the shield in use anywhere; stood within 16 of B.
      if (dt > 0 && dt < 1 && !arena.body.reflexes.reacting && arena.body.busy) {
        const c = bot.controlState;
        if (bot.usingHeldItem && (c.forward || c.back || c.left || c.right)) nb.shieldAll += dt;
        if (dB <= 16 && (planningNow(bot) !== null || step / dt < 0.5)) nb.stood16 += dt;
      }
      // 19e3: within NEAR_B of spawner B: the program's walk, stood (under 0.5 a second), by cause; the shield and sneak beside the walk.
      if (dB <= NEAR_B && dt > 0 && dt < 1) {
        const reacting = arena.body.reflexes.reacting;
        if (reacting) nb.reactNear += dt;
        else if (arena.body.busy) {
          nb.nearWalk += dt;
          const c = bot.controlState;
          const keys = c.forward || c.back || c.left || c.right;
          const shield = bot.usingHeldItem;
          if (shield && keys) nb.shieldWalk += dt;
          if (c.sneak) nb.sneakWalk += dt;
          if (planningNow(bot) !== null) {
            nb.stood += dt;
            nb.plan += dt;
          } else if (step / dt < 0.5) {
            nb.stood += dt;
            if (shield) nb.stoodShield += dt;
            else if (c.sneak) nb.stoodSneak += dt;
            else if (bot.pathfinder?.isMining?.() || bot.targetDigBlock) nb.stoodDig += dt;
            else if (bot.pathfinder?.isBuilding?.()) nb.stoodPlace += dt;
            else nb.stoodOther += dt;
          }
        }
      }
      const foot = fortressFootprint(bot);
      if (outAt < 0 && foot.length > 0 && zoneAt(foot, p) === null) {
        outAt = r1(sec());
        mealsOut = mealsOf();
        log(`${sec().toFixed(2)} OUTSIDE the fortress at ${fmt(p)} meals ${mealsOut} h ${r1(bot.health)}`);
      }
      if (portalAt < 0 && Math.hypot(p.x - (PORTAL.x + 0.5), p.z - (PORTAL.z + 0.5)) <= 5 && Math.abs(p.y - PORTAL.y) <= 3) {
        portalAt = r1(sec());
        mealsPortal = mealsOf();
        log(`${sec().toFixed(2)} AT THE PORTAL ${fmt(p)} meals ${mealsPortal} h ${r1(bot.health)}`);
        await Promise.race([model, sleep(8000)]);
        break;
      }
      // 19e3: the hunt's walk out: the rep ends once out of the fortress.
      if (CALL === "hunt" && outAt >= 0) {
        await Promise.race([model, sleep(4000)]);
        break;
      }
      // 19e2: the shield (the guard's beside the walk), the keys and the path with it, at half a second (the walk standing at spawner B).
      if (TRACE && (tick % 5 === 0 || (dB <= NEAR_B + 2 && tick % 2 === 0))) log(`${sec().toFixed(2)} T ${fmt(p)} h ${r1(bot.health)} food ${bot.food} meals ${mealsOf()} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} B ${r1(dB)} shield ${guardUp(bot) ? "guard" : bot.usingHeldItem ? "use" : "-"} keys ${Object.entries(bot.controlState).filter(([, v]) => v).map(([k]) => k).join("+") || "none"} path ${bot.pathfinder?.isMoving() ? "moving" : "-"}${planningNow(bot) !== null ? " PLAN" : ""}${bot.pathfinder?.isMining?.() || bot.targetDigBlock ? ` DIG ${bot.targetDigBlock?.name ?? ""}` : ""}${bot.pathfinder?.isBuilding?.() ? " PLACE" : ""} v ${r1(Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) * 20)}`);
      tick++;
      // 19e3: a sample each 100 ms (the near-spawner count); the trace's line each half second, each 0.2 s near spawner B.
      await sleep(100);
    }
  } finally {
    over = true;
    for (const [name, f] of walkListeners) bot.removeListener(name as never, f as never);
    bot.removeListener("fortress_zone" as never, onZone as never);
    bot.removeListener("staged_walk" as never, onQuick as never);
    bot.removeListener("walls" as never, onWalls as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("food_out_blaze" as never, onStood as never);
    bot.removeListener("cycle_held" as never, onHeld as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot._client.removeListener("damage_event", onDamage);
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const where = fmt(bot.entity.position);
  const mealsEnd = died ? 0 : mealsOf();
  arena.body.reflexes.stop();
  arena.body.interrupt("the rep's end");
  await Promise.race([model, sleep(15000)]);
  await arena.cmd("gamerule spawn_mobs false");
  await clearSite(site);
  const fights = Object.entries(reactions).reduce((n, [k, v]) => n + (FIGHTS.has(k) ? v : 0), 0);
  const out: Outcome = {
    case: name,
    arm,
    died,
    by,
    lowest: died ? 0 : r1(lowest),
    hits,
    blazeHits,
    fights,
    guards: reactions.guard ?? 0,
    walls: (reactions.break_off ?? 0) + (reactions.dig_in ?? 0),
    blazeDefends,
    stoodBack,
    struckStill,
    blazePunches,
    mealsEaten: r1(mealsStart - mealsEnd),
    outAt,
    mealsOut,
    portalAt,
    mealsPortal,
    mealsEnd,
    nearestB: r1(nearestB),
    nearSpawnersS: r1(nearSpawners),
    walked: Math.round(walked),
    calls,
    cut,
    zoneAt: zoneAt0,
    zoneLock,
    where,
    seconds: r1(seconds),
    reactions: Object.entries(reactions)
      .map(([k, v]) => `${k} ${v}`)
      .join(", "),
    nearWalk: r1(nb.nearWalk),
    stood: r1(nb.stood),
    plan: r1(nb.plan),
    stoodShield: r1(nb.stoodShield),
    stoodSneak: r1(nb.stoodSneak),
    stoodDig: r1(nb.stoodDig),
    stoodPlace: r1(nb.stoodPlace),
    stoodOther: r1(nb.stoodOther),
    shieldWalk: r1(nb.shieldWalk),
    sneakWalk: r1(nb.sneakWalk),
    reactNear: r1(nb.reactNear),
    shieldAll: r1(nb.shieldAll),
    stood16: r1(nb.stood16),
    quick: nb.quick,
    wallsLeft: nb.wallsLeft,
    cpu: cpuSince(cpu0),
    cycleAtOnce,
    cycleHeld
  };
  const line = `MEASURE ${SITE} rep ${rep} ${JSON.stringify(out)}`;
  console.log(line);
  log(line);
  return out;
}

test("19e: FOOD OUT at z19g-s8's fortress, the line against the fix", { timeout: 6 * 3600_000 }, async () => {
  const all: Outcome[] = [];
  for (let rep = 1; rep <= REPS; rep++) {
    for (const name of CASES) {
      for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) {
        if (STOP && fs.existsSync(STOP)) {
          console.log(`STOP file ${STOP}: stopped before ${name} rep ${rep} ${arm}`);
          return;
        }
        all.push(await runRep(name, arm, rep));
      }
    }
  }
  for (const name of CASES) for (const arm of ARMS) {
    const of = all.filter((o) => o.arm === arm && o.case === name);
    console.log(`SUMMARY ${name} ${arm}: ${of.length} reps, ${of.filter((o) => o.died).length} died, out of the fortress ${of.map((o) => o.outAt).join("/")} s with meals ${of.map((o) => o.mealsOut).join("/")}, portal ${of.map((o) => o.portalAt).join("/")} s with ${of.map((o) => o.mealsPortal).join("/")}, meals at the end ${of.map((o) => o.mealsEnd).join("/")}, fights ${of.map((o) => o.fights).join("/")}, hits ${of.map((o) => o.hits).join("/")}, nearest B ${of.map((o) => o.nearestB).join("/")}, cut ${of.map((o) => o.cut).join("/")}, blaze defends ${of.map((o) => o.blazeDefends).join("/")}, stood back ${of.map((o) => o.stoodBack).join("/")}, struck with no way on ${of.map((o) => o.struckStill).join("/")}, punches ${of.map((o) => o.blazePunches).join("/")}, eaten ${of.map((o) => o.mealsEaten).join("/")}, stood within ${NEAR_B} of B ${of.map((o) => o.stood).join("/")} (plan ${of.map((o) => o.plan).join("/")}), within 16 ${of.map((o) => o.stood16).join("/")}, shield walking ${of.map((o) => o.shieldWalk).join("/")} (anywhere ${of.map((o) => o.shieldAll).join("/")}), quick plans ${of.map((o) => o.quick).join("/")}, walls left ${of.map((o) => o.wallsLeft).join("/")}, cpu ${of.map((o) => o.cpu).join("/")}, cycle at once ${of.map((o) => o.cycleAtOnce).join("/")}, held ${of.map((o) => o.cycleHeld).join("/")}`);
  }
});
