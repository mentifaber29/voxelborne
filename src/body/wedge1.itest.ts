// Round wedge1 on the server (docs/phases/wedge1.md): the wedges 19e3 met in both arms of its drill at z19g-s8's fortress
// (fixture 19e-z19g-s8-fortress, 19e's place: spawner B (-805, 58, 560), the portal (-682, 71, 598)), each laid as its own
// start: the walk's state at the wedge, the model's call mc.goTo to the portal as the drill's, again 2 s after it fails.
// The spawners stay (spawnerWalk.ts reads them) but spawn nothing (no player in their range); the reflexes are off (the
// wedge alone: no guard, no flight), WEDGE1_REFLEXES=1 for them.
// The cases (WEDGE1, comma-separated):
// - "rim" (19e3's (a), p2a walk-2 at 21.4 s, diag d1): on the plugin's pillar east of B (netherrack at (-803, 58..60, 559)),
//   the walk's stage of the run, to (-799, 62, 560) (then the portal); the plugin bridging east at y 61 over the gap (-802
//   and -801 at y 60) brings the bot back and sneaking to the pillar's east rim, its middle over the air cell (-802, 61,
//   559); there the walk is planned again (the run's mode_replan: here once, the walk's goal set again as nav.ts's
//   mode_replan does, at the first tick past the cell's edge, as the run's at -801.93) while a blaze is within 4 in front of
//   the bot (a NoAI blaze, the hold's "under fire"; not over the landing).
// - "knock" (19e3's (a), p1a rods-2 at 20.2 s): the same stage from the pillar one west (netherrack at (-804, 58..60, 559));
//   at the plugin's first block from it the fireball's push is the server's tp onto the brick wall's top beside the fence
//   post at (-801.925, 59, 560.37), the box against the fence's face as the push left it, and the plan again (the run's
//   place_error), a blaze 3 off.
// The rim's and the knock's time to move on counts from the plan again to the stage's goal reached (or MOVED_ON off).
// - "pit" (19e3's (b), atB stand-1 at 40.8 s): the basalt pit 7.5 off B at (-797.5, 58, 560.5) after the fall of 8; the
//   shield raised and left up by nobody (the run's: the guard's, forgotten at the plugin's dig, 19e3's line arm); "pitbare":
//   the same pit, the shield down (the control: the pit's way up alone).
// - "corridor" (19e3's (c), p2b walk-2 at 74 s): the walk's shaft down through the bridge deck at (-756, 65..66, 578), the
//   bot in it at (-755.6, 65, 578.5); the walk begun there.
// - "knockshield" (wedge2, docs/phases/wedge2.md): the knock with the shield raised before the walk and left up by nobody.
// The arms: "line" wedge1's knobs off, "fix" on (wedge2's walk rule off: wedge1 as merged), "wedge2" all on (wedge.ts
// shieldOnWalk: the shield left up by nobody lowered as the walk goes on, not at the wedge only).
// Env: WEDGE1_REPS (pairs, default 1), WEDGE1_MS (a rep's time, default 60 s), WEDGE1_ARMS (default "line,fix"),
// WEDGE1_LOG (a log file), WEDGE1_TRACE ("1": the path, keys and walk events), WEDGE1_REFLEXES ("1": the reflexes on).
// Measured (server 5, docs/phases/wedge1.md section 6; the line WEDGEWALK1's knobs off, the fix on): "rim" 4 reps an arm: the
// line moved on at 15.5 s each (3 wedged plans, a "stuck", the model's second call), the fix at 3.1 to 3.4 s (one call);
// "knock" 6 reps an arm: the line never in 60 s (5 calls, 12 to 13 wedged, 4 "stuck"), the fix at 7.2 to 7.5 s; "pit" 4 reps:
// the line never (3 calls, 6 wedged, 2 "stuck"), the fix at 15.4 to 15.9 s (the whole-way plan's 10 s first); "corridor" 4
// reps: the line never (3 calls, 6 wedged, 2 "stuck"), the fix at 14.5 to 14.8 s with no wedge; "pitbare" 2 reps: both arms
// at 13.9 to 14 s, no wedge.
// Run: npx tsx tools/coordinator/lockrun.ts 5 "wedge1 drill" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/wedge1.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { countMeals, roundMeals } from "../core/meals";
import { countInventory } from "../core/worldState";
import { bastionKnobs, forgetBastions, fortressZoneKnobs, noteFortressCells } from "./bastion";
import { setEndRun } from "./bowLock";
import { forgetCaution } from "./caution";
import { resetEndermanWatch } from "./endermen";
import { forgetStandBack } from "./foodOutBlazes";
import { forgetSearch } from "./fortressSearch";
import { forgetFortressSightings } from "./fortressSight";
import { planningNow, supportingCell } from "./nav";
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
import { usingItem } from "./useSlow";
import { noteNetherArrival, resetWarpedForest } from "./warpedForest";
import { wedgeKnobs } from "./wedge";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const r2 = (v: number): number => Math.round(v * 100) / 100;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;
const REPS = Math.max(1, Number(process.env.WEDGE1_REPS ?? 1));
const MS = Number(process.env.WEDGE1_MS ?? 60_000);
const ARMS = (process.env.WEDGE1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const CASES = (process.env.WEDGE1 ?? "rim,knock,pit,corridor").split(",").map((s) => s.trim()).filter(Boolean);
const LOG = process.env.WEDGE1_LOG ?? "";
const TRACE = process.env.WEDGE1_TRACE === "1";
const REFLEXES = process.env.WEDGE1_REFLEXES === "1";
const SITE = "19e-z19g-s8-fortress";
const SPAWNERS: P[] = [
  { x: -818, y: 58, z: 516 },
  { x: -805, y: 58, z: 560 }
];
const PORTAL = { x: -682, y: 71, z: 598 };
const CODE = "const r = await mc.goTo({x:-682,y:71,z:598},{range:3,timeoutMs:240000}); return r;";
/** The rim's and the knock's walk: the run's stage to (-799, 62, 560) (p2a walk-2, p1a rods-2: "staged_walk stage to -799,62,560"), then the portal. */
const STAGE_CODE = "await mc.goTo({x:-799,y:62,z:560},{range:2,timeoutMs:60000}); const r = await mc.goTo({x:-682,y:71,z:598},{range:3,timeoutMs:240000}); return r;";
/** A rep has moved on once the bot is this far (3D) from where the case left it. */
const MOVED_ON = 4;

interface Case {
  /** Where the bot is put (its feet). */
  at: P;
  yaw: number;
  /** Blocks set before (fixture cells the walk had changed). */
  blocks: Array<[number, number, number, string]>;
  /** A NoAI blaze here (the "under fire" of the jump hold, a blaze the walk knows of). */
  blaze?: P;
  /** The wedge's point: moved on counts from here. */
  point: P;
  /** The rim case: the walk's goal set again once the bot stands on the ground with its middle over no floor while the plugin places. */
  replanAtRim?: boolean;
  /** The knock case: at the plugin's first block the bot put here by the server and the walk's goal set again. */
  knockTo?: P;
  /** The program (default CODE). */
  code?: string;
  /** The shield raised before the walk and left up by nobody. */
  shieldUp?: boolean;
}

const CASE_DEFS: Record<string, Case> = {
  rim: {
    at: { x: -802.5, y: 61, z: 559.5 },
    yaw: -90,
    blocks: [
      [-803, 58, 559, "minecraft:netherrack"],
      [-803, 59, 559, "minecraft:netherrack"],
      [-803, 60, 559, "minecraft:netherrack"]
    ],
    blaze: { x: -799.5, y: 63.1, z: 558.5 },
    point: { x: -801.9, y: 61, z: 559.5 },
    replanAtRim: true,
    code: STAGE_CODE
  },
  knock: {
    at: { x: -803.5, y: 61, z: 559.5 },
    yaw: -90,
    blocks: [
      [-804, 58, 559, "minecraft:netherrack"],
      [-804, 59, 559, "minecraft:netherrack"],
      [-804, 60, 559, "minecraft:netherrack"]
    ],
    blaze: { x: -800.5, y: 61.5, z: 557.5 },
    point: { x: -801.925, y: 59, z: 560.37 },
    knockTo: { x: -801.9251, y: 59, z: 560.37 },
    code: STAGE_CODE
  },
  pit: {
    at: { x: -797.5, y: 58, z: 560.5 },
    yaw: -90,
    blocks: [],
    blaze: { x: -796.5, y: 66, z: 556.5 },
    point: { x: -797.5, y: 58, z: 560.5 },
    shieldUp: true
  },
  pitbare: {
    at: { x: -797.5, y: 58, z: 560.5 },
    yaw: -90,
    blocks: [],
    blaze: { x: -796.5, y: 66, z: 556.5 },
    point: { x: -797.5, y: 58, z: 560.5 }
  },
  knockshield: {
    at: { x: -803.5, y: 61, z: 559.5 },
    yaw: -90,
    blocks: [
      [-804, 58, 559, "minecraft:netherrack"],
      [-804, 59, 559, "minecraft:netherrack"],
      [-804, 60, 559, "minecraft:netherrack"]
    ],
    blaze: { x: -800.5, y: 61.5, z: 557.5 },
    point: { x: -801.925, y: 59, z: 560.37 },
    knockTo: { x: -801.9251, y: 59, z: 560.37 },
    code: STAGE_CODE,
    shieldUp: true
  },
  corridor: {
    at: { x: -755.6, y: 65, z: 578.5 },
    yaw: 90,
    blocks: [
      [-756, 66, 578, "minecraft:air"],
      [-756, 65, 578, "minecraft:air"]
    ],
    point: { x: -755.6, y: 65, z: 578.5 }
  }
};

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
  else if (TRACE) console.log(line);
};
let deaths = 0;
const wedgeWere = { ...wedgeKnobs };
const zoneWere = { ...fortressZoneKnobs };
const knobsWere = { ...bastionKnobs };

function worn(item: string, left?: number): string {
  if (left === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** z19g-s8's kit at 233.94 min, as 19e's drill (fortressFood19e.itest.ts): the FOOD OUT kit, 7 meals. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 45 / 77], ["chest", "iron_chestplate", 169 / 240], ["legs", "iron_leggings", 154 / 225], ["feet", "iron_boots", 124 / 195]] as Array<[string, string, number]>) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 268 / 336)}`);
  const hotbar: Array<[string, number, number | undefined]> = [["iron_sword", 1, 148 / 250], ["iron_pickaxe", 1, 244 / 250], ["cooked_beef", 4, undefined], ["cooked_porkchop", 3, undefined], ["netherrack", 64, undefined], ["cobblestone", 3, undefined], ["cobbled_deepslate", 3, undefined], ["water_bucket", 1, undefined], ["stone_pickaxe", 1, 88 / 131]];
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, left] = hotbar[i];
    await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(item, left)} ${n}`);
  }
  const rest: Array<[string, number]> = [["netherrack", 35], ["coal", 27], ["ender_pearl", 16], ["nether_bricks", 15], ["iron_ingot", 5], ["oak_log", 4], ["bone", 3], ["furnace", 3], ["oak_door", 3], ["raw_iron", 3], ["flint", 2], ["stick", 2], ["arrow", 1], ["blaze_rod", 1], ["crafting_table", 1], ["feather", 1], ["gold_nugget", 1], ["iron_helmet", 1], ["oak_boat", 1], ["warped_nylium", 1]];
  for (const [item, n] of rest) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 9 / 250)} 1`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "warped_nylium"), "the run's kit", 10000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

const mealsOf = (): number => roundMeals(countMeals(countInventory(arena.bot.inventory.slots)));

before(async () => {
  arena = await openArena("Wedge1");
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
  Object.assign(wedgeKnobs, wedgeWere);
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
const fireOf = (s: string | null): boolean => !!s && /^minecraft:(soul_)?fire/.test(s);

/** The fixture's cells the client sees otherwise, set (solids first, liquids last): 14l's layDiff, as 19e's drill. */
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

/** The site laid in place (the bot on the Nether's roof over it meanwhile, its chunks at the client): 14l's, as 19e's drill. */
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
  /** The rim's plan again or the knock came (the other cases: always). */
  staged: boolean;
  died: boolean;
  /** Seconds from the walk's start (rim: from the plan again at the rim) to MOVED_ON from the case's point, -1 if never. */
  movedOn: number;
  /** The program calls, the whole-way plans (staged_walk round lines), the wedged replans, the jump holds, the "stuck" ends. */
  calls: number;
  plans: number;
  wedged: number;
  holds: number;
  stuck: number;
  /** wedge1's own lines (the onto, the shield lowered). */
  wedge1: number;
  /** wedge2's lines (the shield left up lowered as the walk goes on); the seconds the shield was up, to moved on. */
  wedge2: number;
  up: number;
  /** Seconds stood (under 0.3 a second, no plan under way) within MOVED_ON of the point. */
  stood: number;
  where: string;
  lowest: number;
  seconds: number;
}

async function runRep(name: string, arm: string, rep: number, site: SiteFixture): Promise<Outcome> {
  const C = CASE_DEFS[name];
  assert.ok(C, `no case ${name}`);
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.body.interrupt("the rep's start");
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
  await clearSite(site);
  // The place as laid (the last rep's digs and blocks put back), then the case's own cells.
  const t0lay = Date.now();
  const passes: number[] = [];
  for (let pass = 0; pass < 4; pass++) {
    const n = await layDiff(site);
    passes.push(n);
    if (n <= 12) break;
    await sleep(1000);
  }
  log(`relaid in ${r1((Date.now() - t0lay) / 1000)} s (passes ${passes.join(", ")})`);
  // The spawners as blocks (spawnerWalk.ts's reading), none spawning: no player within their range of 0.
  for (const s of SPAWNERS) await nether(`setblock ${s.x} ${s.y} ${s.z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:blaze"}},RequiredPlayerRange:0s,MaxNearbyEntities:0s} replace`);
  for (const [x, y, z, state] of C.blocks) await nether(`setblock ${x} ${y} ${z} ${state}`);
  await kit();
  await nether(`tp {bot} ${C.at.x} ${C.at.y} ${C.at.z} ${C.yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(C.at.x, C.at.y, C.at.z)) < 0.05 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  await clearSite(site);
  if (C.blaze) {
    await nether(`summon minecraft:blaze ${C.blaze.x} ${C.blaze.y} ${C.blaze.z} {NoAI:1b,Invulnerable:1b,Silent:1b,PersistenceRequired:1b}`);
    await eventually(() => Object.values(bot.entities).some((e) => e.name === "blaze"), "the blaze seen", 5000);
  }
  // The visit's portal (the FOOD OUT reading's) and what the run's eyes had seen of the fortress, as 19e's drill.
  forgetBastions(bot);
  forgetFortressSightings(bot);
  noteNetherArrival(bot, PORTAL);
  forgetOutLatch(bot);
  noteFortressCells(bot, Z19G_SEEN_CELLS);
  Object.assign(bastionKnobs, knobsWere);
  Object.assign(fortressZoneKnobs, zoneWere);
  // "line": main as merged (the knobs off); "fix": wedge1's knobs on; "wedge2": with wedge2's walk rule too (wedge.ts shieldOnWalk).
  wedgeKnobs.onto = arm !== "line";
  wedgeKnobs.shield = arm !== "line";
  wedgeKnobs.corner = arm !== "line";
  wedgeKnobs.post = arm !== "line";
  wedgeKnobs.shieldOnWalk = arm === "wedge2";
  if (C.shieldUp) {
    bot.activateItem(true);
    await eventually(() => usingItem(bot), "the shield up", 3000);
  }
  const point = new Vec3(C.point.x, C.point.y, C.point.z);
  let lowest = bot.health;
  let calls = 0;
  let plans = 0;
  let wedged = 0;
  let holds = 0;
  let stuck = 0;
  let wedge1 = 0;
  let wedge2 = 0;
  let up = 0;
  let stood = 0;
  let movedOn = -1;
  let from = -1;
  const deathsBefore = deaths;
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  let pathLogged = 0;
  const onPath = (r: { status?: string; path?: Array<{ x: number; y: number; z: number; parkour?: boolean; toBreak?: unknown[]; toPlace?: unknown[] }> }): void => {
    if (!TRACE || pathLogged > 60) return;
    if (bot.entity.position.distanceTo(point) > 8) return;
    pathLogged++;
    const nodes = (r.path ?? []).slice(0, 6).map((n) => `${r1(n.x)},${r1(n.y)},${r1(n.z)}${n.parkour ? " P" : ""}${n.toBreak?.length ? ` B${n.toBreak.length}` : ""}${n.toPlace?.length ? ` +${n.toPlace.length}` : ""}`);
    log(`${sec().toFixed(2)} PATH ${r.status} ${r.path?.length ?? 0} from ${fmt(bot.entity.position)}: ${nodes.join(" | ")}`);
  };
  const walkEvents = ["staged_walk", "partial_walked", "walk_leg", "lava_bridge", "lava_replan", "plan_held", "goal_reached", "path_reset", "lava_guard", "step_held", "edge_hold", "jump_held", "jump_kept", "wedged_replan", "idle_replan", "mode_replan", "tower_replan", "onto_its_block", "recentre_kept", "wedge1", "wedge2"];
  const counts = (n: string, a: unknown[]): void => {
    if (n === "goal_reached" && C.code === STAGE_CODE && from >= 0 && movedOn < 0) {
      const g = a[0] as { x?: number; z?: number } | undefined;
      if (g?.x === -799 && g?.z === 560) {
        movedOn = r1(sec() - from);
        log(`${sec().toFixed(2)} MOVED ON: the stage's goal reached after ${movedOn} s`);
      }
    }
    if (n === "staged_walk" && /round \d+:/.test(String(a[0]))) plans += 1;
    if (n === "wedged_replan") wedged += 1;
    if (n === "jump_held") holds += 1;
    if (n === "wedge1") wedge1 += 1;
    if (n === "wedge2") wedge2 += 1;
  };
  const walkListeners = walkEvents.map((n) => [n, (...a: unknown[]): void => {
    counts(n, a);
    if (TRACE) log(`${sec().toFixed(2)} WALK ${n} ${a.map((x) => (typeof x === "object" && x !== null ? JSON.stringify(x).slice(0, 160) : String(x))).join(" ")}`);
  }] as const);
  for (const [n, f] of walkListeners) bot.on(n as never, f as never);
  bot.on("path_update" as never, onPath as never);
  bot.on("health", onHealth);
  log(`==== ${name} rep ${rep} arm ${arm} at ${fmt(bot.entity.position)} knobs ${JSON.stringify(wedgeKnobs)} shield ${usingItem(bot) ? "up" : "down"} meals ${mealsOf()} latched ${JSON.stringify(outLatched(bot))} reflexes ${REFLEXES}`);
  let over = false;
  if (REFLEXES) arena.body.reflexes.start();
  let replanned = !C.replanAtRim && !C.knockTo;
  if (replanned) from = 0;
  const code = C.code ?? CODE;
  // The rim: the walk's goal set again once, at the first tick the middle is past the pillar's rim over no floor while the
  // plugin places (its bridging), the body on the pillar's block still (as mode_replan does).
  const onTick = (): void => {
    if (replanned || !C.replanAtRim || calls !== 1 || !bot.pathfinder?.goal || !bot.entity.onGround || !bot.pathfinder.isBuilding()) return;
    const q = bot.entity.position;
    if (Math.abs(q.y - point.y) > 0.1 || bot.blockAt(q.floored().offset(0, -1, 0))?.boundingBox === "block" || supportingCell((c) => bot.blockAt(c), q) === null) return;
    replanned = true;
    from = sec();
    log(`${sec().toFixed(2)} REPLAN at the rim ${fmt(q)} xz ${r2(q.x)},${r2(q.z)} (as mode_replan)`);
    bot.pathfinder.setGoal(bot.pathfinder.goal);
  };
  bot.on("physicsTick", onTick);
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      calls += 1;
      const r = await arena.body.runProgram(code, { timeoutMs: 300_000 }).catch((error: unknown) => ({ status: "error", error: { message: String(error) } }));
      const status = (r as { status: string }).status;
      const err = (r as { error?: { code?: string; message?: string } }).error;
      if (err?.code === "stuck" || /no progress for/.test(String(err?.message ?? ""))) stuck += 1;
      log(`${sec().toFixed(2)} PROGRAM ${status} ${JSON.stringify(err ?? (r as { value?: unknown }).value ?? "").slice(0, 400)}`);
      if (over || deaths !== deathsBefore) break;
      const v = (r as { value?: { distance?: number } }).value;
      if (status === "ok" && typeof v?.distance === "number" && v.distance <= 4) break;
      await sleep(2000);
    }
  })();
  try {
    let tick = 0;
    let last = bot.entity.position.clone();
    let lastAt = Date.now();
    while (sec() * 1000 < MS && deaths === deathsBefore) {
      const p = bot.entity.position;
      const dt = (Date.now() - lastAt) / 1000;
      const step = p.distanceTo(last);
      last = p.clone();
      lastAt = Date.now();
      // The knock: at the plugin's first block from the pillar the bot put on the wall's top beside the fence and planned again.
      if (!replanned && C.knockTo && calls === 1 && bot.pathfinder?.goal && bot.pathfinder.isBuilding()) {
        replanned = true;
        const goal = bot.pathfinder.goal;
        await nether(`tp {bot} ${C.knockTo.x} ${C.knockTo.y} ${C.knockTo.z}`);
        await eventually(() => bot.entity.position.distanceTo(new Vec3(C.knockTo!.x, C.knockTo!.y, C.knockTo!.z)) < 0.05, "the knock's place", 5000).catch(() => undefined);
        from = sec();
        log(`${sec().toFixed(2)} KNOCK to ${fmt(bot.entity.position)} xz ${r2(bot.entity.position.x)},${r2(bot.entity.position.z)} from ${fmt(p)} (as the push and the place_error)`);
        if (bot.pathfinder.goal === goal) bot.pathfinder.setGoal(goal);
      }
      if (from >= 0 && movedOn < 0 && p.distanceTo(point) >= MOVED_ON) {
        movedOn = r1(sec() - from);
        log(`${sec().toFixed(2)} MOVED ON ${fmt(p)} after ${movedOn} s`);
      }
      if (from >= 0 && movedOn < 0 && dt > 0 && dt < 1 && step / dt < 0.3 && planningNow(bot) === null) stood += dt;
      if (movedOn < 0 && dt > 0 && dt < 1 && usingItem(bot)) up += dt;
      if (TRACE && tick % 5 === 0) {
        const c = bot.controlState;
        log(`${sec().toFixed(2)} T ${fmt(p)} h ${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} shield ${guardUp(bot) ? "guard" : usingItem(bot) ? "use" : "-"} keys ${Object.entries(c).filter(([, v]) => v).map(([k]) => k).join("+") || "none"} path ${bot.pathfinder?.isMoving() ? "moving" : "-"}${planningNow(bot) !== null ? " PLAN" : ""}${bot.pathfinder?.isMining?.() || bot.targetDigBlock ? ` DIG ${bot.targetDigBlock?.name ?? ""}` : ""}${bot.pathfinder?.isBuilding?.() ? " PLACE" : ""} xz ${r2(p.x)},${r2(p.z)}`);
      }
      tick++;
      // Done: moved on and 5 s more (what it does next), or the portal.
      if (movedOn >= 0 && sec() - from - movedOn > 5) break;
      await sleep(100);
    }
  } finally {
    over = true;
    for (const [n, f] of walkListeners) bot.removeListener(n as never, f as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("path_update" as never, onPath as never);
    bot.removeListener("health", onHealth);
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const where = fmt(bot.entity.position);
  arena.body.reflexes.stop();
  arena.body.interrupt("the rep's end");
  await Promise.race([model, sleep(15000)]);
  if (usingItem(bot)) bot.deactivateItem();
  await clearSite(site);
  if (!replanned) log(`NOT STAGED: the ${name} case's plan again never came`);
  const out: Outcome = { case: name, arm, staged: replanned, died, movedOn, calls, plans, wedged, holds, stuck, wedge1, wedge2, up: r1(up), stood: r1(stood), where, lowest: died ? 0 : r1(lowest), seconds: r1(seconds) };
  const line = `MEASURE wedge1 ${name} rep ${rep} ${JSON.stringify(out)}`;
  console.log(line);
  log(line);
  return out;
}

test("wedge1: the wedges of 19e3's drill at z19g-s8's fortress, the line against the fix", { timeout: 6 * 3600_000 }, async () => {
  const site = readSite(SITE);
  await laySite(site);
  const all: Outcome[] = [];
  for (let rep = 1; rep <= REPS; rep++) {
    for (const name of CASES) {
      for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) all.push(await runRep(name, arm, rep, site));
    }
  }
  for (const name of CASES) for (const arm of ARMS) {
    const of = all.filter((o) => o.arm === arm && o.case === name);
    console.log(`SUMMARY ${name} ${arm}: ${of.length} reps (${of.filter((o) => o.staged).length} staged), ${of.filter((o) => o.died).length} died, moved on ${of.map((o) => o.movedOn).join("/")} s, calls ${of.map((o) => o.calls).join("/")}, plans ${of.map((o) => o.plans).join("/")}, wedged ${of.map((o) => o.wedged).join("/")}, holds ${of.map((o) => o.holds).join("/")}, stuck ${of.map((o) => o.stuck).join("/")}, wedge1 ${of.map((o) => o.wedge1).join("/")}, wedge2 ${of.map((o) => o.wedge2).join("/")}, shield up ${of.map((o) => o.up).join("/")} s, stood ${of.map((o) => o.stood).join("/")}`);
  }
});
