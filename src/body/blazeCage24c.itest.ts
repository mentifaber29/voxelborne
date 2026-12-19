// Round 24c on the server (docs/phases/24c.md): z24d's death (snap-0fa94fb2, 160.0 min, "burned to a crisp while fighting
// Blaze" in mc.blazeCage) at its real place, the line (cageWayKnobs.emergency off: 9e7bf1e6) against the fix (on): the cage's
// emergency on the way in to the room, under the cage's phase, as between the build's blocks (the owner's word, 18k and 21a:
// it always comes; under the mark walled in where the bot stands with a roof, healed, then on the same way).
// The fixture 24c-z24d-cage, read offline from a copy of the run's Nether region r.-2.-2 (regionSite.ts): the fortress's spawner
// room at (-627, 56, -565) (bricks 2 high with fences on top, reached on foot only by its stairs from the corridor to the west),
// the soul sand slope south of it, the stair room (-644..-640, -554..-550) whose roof opening the walk went down, the corridors;
// laid where it was in the test server's Nether (a shell round it sealed where the test world's own lava falls in from above).
// The fires: the soul fires on the soul sand and soul soil kept (BLAZE24C_FIRES=soul, the default: they burn for good, the
// blazes' misses of the minutes before the death and of the 31 s; the call's observation saw 4 of them, the nearest
// (-627, 57, -561), and the walk went among the rest), the plain fires taken out (on nether bricks, ages 0 to 3: the last
// seconds' misses); BLAZE24C_FIRES=none takes out all. The main spawner live from the call (range 16, its next wave 10 s in),
// the fortress's second one at (-614, 62, -552) a blaze spawner too, as in the run.
// The case: z24d's second call at 9566.97 s, the bot where it began (-630.6, 57.9, -559.9), on the soul sand beside the room's
// south wall, 6.3 off the spawner, at about 17 and set alight (the run's: 17.5, burning from a fireball 0.9 s before), food 20,
// its kit (golden helmet and iron, a shield in the offhand and two carried, an iron sword, 130 netherrack, 38 cooked porkchops
// and 11 cooked beef, 1 blaze rod, no bow), the four blazes whose fireballs hit it in the run where the call's observation had
// them (one in the room, two 8 and 13 off east, one 21 off west: the one at range), the run's program word for word.
// BLAZE24C_BLAZES=8: the eight blazes of that observation (four more, two in the room and two 20 off east).
// The arms (BLAZE24C_ARMS, default "line,fix"; the order turned every other rep), BLAZE24C_REPS reps of each, BLAZE24C_MS a
// rep's watch (default 240 s; the model's call again 3 s after one returns, as 21a's drill). BLAZE24C_LOG: a file for the events.
// Measured (one MEASURE line a rep): died and by what, the lowest health, the emergencies (on the way in, and when the first one
// began and at what health), whether its walls closed round the bot ("enclosed"), the meals (rises of the hunger bar), when the
// bot first stood in the room, when the room was closed, the fireballs, the reflexes started, the rods. Asserted: nothing (a measure).
// Round 24c2 (docs/phases/24c2.md): BLAZE24C_KNOB says which knob the arms turn, the others at their defaults: "emergency" (24c's
// cageWayKnobs.emergency, the default), "up" (24c2's cageWayUpKnobs.first: the short way up first) or "soul" (24c2's
// cagePlanKnobs.lowTops: soul sand a support and a floor to the plan). The call's case measures the way in too: the blocks walked
// and the fireballs taken before the bot first stands in the room, the way's trace line and the way up's note. BLAZE24C_CASE=walls
// (24c2's part 2): the emergency's walls on the soul sand slope. The bot where z24d's rule was due in a call under the cage's
// phase, by turns (the rep's number): where the call began (-630.6, 57.9, -559.9) and where the walk was at the second due
// (-633.5, 57.9, -555.7), both within the spawner's 16 (the third due's place, (-640.6, 59.9, -555.5), is 17.1 off: a call
// begun there is outside the cage's phase, the reflexes' way in, no emergency of the cage's); at BLAZE24C_HEALTH (7: the rule due
// at the call), alight, food 20, the four blazes, the spawners live, the run's program: the emergency comes at the walk's first
// fend. Measured until the emergency's end (its note, BLAZE24C_MS 120 s at most): where it walled in (its own cell or a step
// aside), the walls placed of those wanted at first and at the end, enclosed at first, the seconds until the bot stood enclosed
// (its feet's and head's four sides closed, polled each tick), the lowest health. BLAZE24C_WAYPROBE=1: before a rep's clock, the
// first stand walk's way as the cage's movements plan it from the bot's place, searched whole (10 s) and bounded as the cage
// bounds it (blazeCage.ts wayBound), to the stand the cage takes from there, (-629, 56, -565): a WAYPROBE line each.
// Round 24c3 (docs/phases/24c3.md): BLAZE24C_KNOB=hand turns 24c3's cageAtHandKnobs.atHand and .ground (the mob at hand in the
// walls' cells fought first, the walls read standing), BLAZE24C_KNOB=meal its .meal (a meal before the walls while burning), the
// way up first (24c2) on in both arms. BLAZE24C_FOOD: the hunger bar at the start (20; 19 for the meal's case: under 20 a meal
// fits, under 18 12v's meal at the call comes first). Each emergency traced: its start (health, burning, the mobs at hand), its
// first walls cell by cell, the blows and fireballs taken until it stood enclosed, its lowest health, when it was healed: an
// EMERG line each after the rep's MEASURE line.
// Round 24c4 (docs/phases/24c4.md): BLAZE24C_KNOB=meal turns the meal before the walls (cageAtHandKnobs.meal) and its walk with
// the shield down (cageStepWalkKnobs.shieldDown) together, the line both off (7f651a3b), the fix both on (the defaults);
// BLAZE24C_KNOB=mealonly the meal alone (24c3's arms: the walk as before in both); BLAZE24C_KNOB=step the walk alone, the meal on
// in both arms. BLAZE24C_CASE=room: the emergency in the spawner's room among the blazes, the walls case's start in the room
// (by turns: beside the spawner with the room's blaze in a cell its walls take, and a cell off it), at BLAZE24C_HEALTH alight, food
// BLAZE24C_FOOD; the rep ends a second after the first emergency's heal. The `E` lines name the hand in use (USE:off the shield,
// USE:main a meal or a block), the EMERG lines the emergency's walk to its stand (got there or not, the shield's ticks up).
// BLAZE24C_START: the health at the clock's start, brought down to it by a magic hit once the bot is alight (the setting's
// health came out at about 4 or at 7.2 by turns, arm-blind: 24c3's w2, this round's w1 and r1); unset, as before.
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { goals, type Movements } from "mineflayer-pathfinder";
import { cageAtHandKnobs, cageMovements, cageStepWalkKnobs, cageWayKnobs, cageWayUpKnobs, wayBound, wayLength } from "./blazeCage";
import { cagePlanKnobs } from "./cagePlan";
import { forgetCaution } from "./caution";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { usedHand } from "./useSlow";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ARMS = (process.env.BLAZE24C_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((s): s is "line" | "fix" => s === "line" || s === "fix");
const REPS = Math.max(1, Number(process.env.BLAZE24C_REPS ?? 1));
/** 24c2: which knob the arms turn (the others at their defaults). */
const KNOBS = ["up", "soul", "hand", "meal", "mealonly", "step"] as const;
const KNOB: (typeof KNOBS)[number] | "emergency" = KNOBS.find((k) => k === process.env.BLAZE24C_KNOB) ?? "emergency";
/** 24c2: z24d's second call (the default), or the emergency's walls on the soul sand slope (part 2); 24c4: or in the room. */
const CASE = process.env.BLAZE24C_CASE === "walls" ? "walls" : process.env.BLAZE24C_CASE === "room" ? "room" : "call";
/** 24c4: the cases that start at the emergency (the walls case's start, on the slope or in the room). */
const AT_EMERGENCY = CASE === "walls" || CASE === "room";
const CASE_MS = Number(process.env.BLAZE24C_MS ?? (AT_EMERGENCY ? 120_000 : 240_000));
const EIGHT = process.env.BLAZE24C_BLAZES === "8";
const LOG = process.env.BLAZE24C_LOG ?? "";
const FIRES = process.env.BLAZE24C_FIRES === "none" ? "none" : "soul";
const WAYPROBE = process.env.BLAZE24C_WAYPROBE === "1";
/** 24c2: the room's stand the cage's way in takes from the call's place (its trace in the drill's first rep). */
const ENTRY: P = { x: -629, y: 56, z: -565 };
const TAG = "b24c";
const MODEL_TURN_MS = 3000;

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

const SITE = "24c-z24d-cage";
const SPAWNER: P = { x: -627, y: 56, z: -565 };
const SECOND_SPAWNER: P = { x: -614, y: 62, z: -552 };
/** The spawner's room as the cage plans it (cagePlan.ts planFor on the fixture): the feet's cells inside. */
const ROOM = { x0: -629, x1: -625, y0: 56, y1: 58, z0: -567, z1: -563 };
/** The call's observation at 9564.0 s (the first call's end): the four whose fireballs hit the bot after it, then the four more. */
const BLAZES: P[] = [
  { x: -627.8, y: 57.5, z: -564.2 }, // 30272, in the room (its fireball the last, at 9595.9)
  { x: -626.4, y: 60, z: -552.7 }, // 30090, 8.3 off
  { x: -622, y: 60.1, z: -549.4 }, // 30055, 13.5 off (two hits)
  { x: -649.3, y: 60.4, z: -550.2 } // 30231, 21.2 off west: the one at range
];
const MORE_BLAZES: P[] = [
  { x: -629.3, y: 58.1, z: -565.1 }, // 30273, in the room
  { x: -627.2, y: 62.8, z: -549.4 }, // 30091, 11.9 off
  { x: -614.2, y: 62, z: -549.3 }, // 30054, 19.8 off
  { x: -612, y: 62, z: -549.9 } // 30089, 21.3 off
];
const BOT: P = { x: -630.6, y: 57.875, z: -559.9 };
/** The cell the body is in over the soul sand it stands on: a fire there a moment sets it alight. */
const FIRE_CELL: P = { x: -631, y: 58, z: -560 };
const YAW = 67.7;
const HEALTH = 18;
/** 24c2 (BLAZE24C_CASE=walls): where z24d's emergency was due in its call under the cage's phase, by turns. */
const WALL_CELLS: P[] = [BOT, { x: -633.5, y: 57.875, z: -555.7 }];
/**
 * 24c4 (BLAZE24C_CASE=room): in the spawner's room, by turns: beside the spawner at (-627, 56, -564), the room's blaze (BLAZES[0])
 * 2.1 off in a cell its walls take there (24c3's fight first, then the meal), and at (-626, 56, -566), 3.0 off it (24c3's m1:
 * emergencies began at both, with blazes at hand).
 */
const ROOM_CELLS: P[] = [{ x: -626.5, y: 56, z: -563.5 }, { x: -625.5, y: 56, z: -565.5 }];
const WALLS_HEALTH = Number(process.env.BLAZE24C_HEALTH ?? 7);
/** 24c3: the hunger bar at the start (BLAZE24C_FOOD; the run's 20). */
const FOOD = Number(process.env.BLAZE24C_FOOD ?? 20);
/** 24c4: the health at the clock's start (BLAZE24C_START), brought down to it once alight; NaN: as the setting leaves it. */
const START = Number(process.env.BLAZE24C_START ?? NaN);
const CAGE = "return await mc.blazeCage({ spawner: { x: -627, y: 56, z: -565 }, rods: 7, minutes: 7 });";

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;
const KNOBS_WERE = { ...cageWayKnobs };
const UP_WERE = { ...cageWayUpKnobs };
const PLAN_WERE = { ...cagePlanKnobs };
const HAND_WERE = { ...cageAtHandKnobs };
const STEP_WERE = { ...cageStepWalkKnobs };

function setArm(arm: "line" | "fix"): void {
  Object.assign(cageWayKnobs, KNOBS_WERE);
  Object.assign(cageWayUpKnobs, UP_WERE);
  Object.assign(cagePlanKnobs, PLAN_WERE);
  Object.assign(cageAtHandKnobs, HAND_WERE);
  Object.assign(cageStepWalkKnobs, STEP_WERE);
  const on = arm === "fix";
  if (KNOB === "hand") {
    cageAtHandKnobs.atHand = on && HAND_WERE.atHand;
    cageAtHandKnobs.ground = on && HAND_WERE.ground;
    // 24c3's arms: the meal (off then) and 24c4's walk as the line 186f6f1d had them.
    cageAtHandKnobs.meal = false;
    cageStepWalkKnobs.shieldDown = false;
  } else if (KNOB === "meal") {
    // 24c4: the meal and its walk together (the line 7f651a3b against the fix).
    cageAtHandKnobs.meal = on;
    cageStepWalkKnobs.shieldDown = on;
  } else if (KNOB === "mealonly") {
    // 24c3's meal arms: the walk as before in both.
    cageAtHandKnobs.meal = on;
    cageStepWalkKnobs.shieldDown = false;
  } else if (KNOB === "step") cageStepWalkKnobs.shieldDown = on;
  else if (KNOB === "up") cageWayUpKnobs.first = on && UP_WERE.first;
  else if (KNOB === "soul") cagePlanKnobs.lowTops = on && PLAN_WERE.lowTops;
  else cageWayKnobs.emergency = on && KNOBS_WERE.emergency;
}

before(async () => {
  arena = await openArena("Blaze24c");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  // The run's difficulty (its level.dat: 1, easy), the test servers' own.
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  if (LOG) {
    logFile = LOG;
    fs.writeFileSync(logFile, "");
  }
});

after(async () => {
  Object.assign(cageWayKnobs, KNOBS_WERE);
  Object.assign(cageWayUpKnobs, UP_WERE);
  Object.assign(cagePlanKnobs, PLAN_WERE);
  Object.assign(cageAtHandKnobs, HAND_WERE);
  Object.assign(cageStepWalkKnobs, STEP_WERE);
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await clearBox().catch(() => undefined);
  for (const s of [SPAWNER, SECOND_SPAWNER]) await nether(`data merge block ${s.x} ${s.y} ${s.z} {RequiredPlayerRange:0s}`).catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob, item and projectile of the box and round it. */
async function clearBox(): Promise<void> {
  const K = readSite(SITE).kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 24},y=${K.y0 - 16},z=${K.z0 - 24},dx=${K.x1 - K.x0 + 48},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 48}]`).catch(() => undefined);
}

/** A block's state as dumpSite.ts writes it. */
function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([kk, v]) => `${kk}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);

/** The place as the call began: the fixture with its plain fires as air, its soul fires kept unless BLAZE24C_FIRES=none. */
function wantAt(fixture: string): string {
  if (/^minecraft:fire/.test(fixture)) return "minecraft:air";
  return FIRES === "none" && fixture === "minecraft:soul_fire" ? "minecraft:air" : fixture;
}

/**
 * The shell round the box closed with netherrack where it is air or lava: the test world's own lava (sources outside the box,
 * not the run's world) flowed into the box's north-west top in the first lays (y 68 to 72, 20 to 48 cells a pass). The shell is
 * outside the place the run's world gave; the walk and the fight are 8 and more blocks within it.
 */
async function sealShell(K: SiteFixture["kept"]): Promise<void> {
  const [x0, y0, z0, x1, y1, z1] = [K.x0 - 1, K.y0 - 1, K.z0 - 1, K.x1 + 1, K.y1 + 1, K.z1 + 1];
  const faces: Array<[number, number, number, number, number, number]> = [
    [x0, y1, z0, x1, y1, z1],
    [x0, y0, z0, x1, y0, z1],
    [x0, y0, z0, x0, y1, z1],
    [x1, y0, z0, x1, y1, z1],
    [x0, y0, z0, x1, y1, z0],
    [x0, y0, z1, x1, y1, z1]
  ];
  for (const [a, b, c, d, e, f] of faces) {
    for (const what of ["lava", "air", "cave_air"]) await nether(`fill ${a} ${b} ${c} ${d} ${e} ${f} minecraft:netherrack replace minecraft:${what}`);
  }
}

/** The fixture's cells the world (the client's view) holds otherwise, set (21a's layDiff). */
async function layDiff(site: SiteFixture, seen: string[] = []): Promise<number> {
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
      for (let n = 0; n < length; n++) {
        const x = K.x0 + dx + n;
        const want = wantAt(site.palette[i]);
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the box is not loaded at the client at ${x},${y},${z}`);
        // The spawners are set once below (with their spawn data), never by the lay.
        const same = want === "minecraft:spawner" || (liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air"));
        if (same) {
          flush();
          continue;
        }
        cells++;
        if (seen.length < 12) seen.push(`${x},${y},${z} ${have.replace("minecraft:", "")} -> ${want.replace("minecraft:", "")}`);
        if (run && run.state === want && run.x1 === x - 1) run.x1 = x;
        else {
          flush();
          run = { x0: x, x1: x, state: want };
        }
      }
    }
    flush();
  }
  for (const cmd of [...solids, ...liquids]) await nether(cmd);
  return cells;
}

/** The place laid where it was, the bot waiting on the Nether's roof over it meanwhile (its chunks at the client). */
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  const site: SiteFixture = readSite(SITE);
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 120 0 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  for (const s of [SPAWNER, SECOND_SPAWNER]) await nether(`data merge block ${s.x} ${s.y} ${s.z} {RequiredPlayerRange:0s}`).catch(() => undefined);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  const t = Date.now();
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the box at the client", 30000);
  let set = 0;
  const passes: number[] = [];
  let left: string[] = [];
  for (let pass = 0; pass < 4; pass++) {
    await sealShell(K);
    left = [];
    const n = await layDiff(site, left);
    passes.push(n);
    set += n;
    if (n === 0) break;
    await sleep(3000);
  }
  log(`laid ${SITE} in ${((Date.now() - t) / 1000).toFixed(1)} s: ${set} cells set (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.join(" | ")}` : ""}`);
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  for (const s of [SPAWNER, SECOND_SPAWNER]) {
    if (bot.blockAt(new Vec3(s.x, s.y, s.z))?.name === "spawner") continue;
    await nether(`setblock ${s.x} ${s.y} ${s.z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:blaze"}},RequiredPlayerRange:0s}`);
    await eventually(() => bot.blockAt(new Vec3(s.x, s.y, s.z))?.name === "spawner", "the spawner set", 5000);
  }
  await clearBox();
}

function worn(item: string, left: number): string {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** The run's kit at the call (the observation at 9564.0 s: its inventory and its tool wear), the sword in the hand. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  const armour: Array<[string, string, number]> = [["head", "golden_helmet", 49 / 77], ["chest", "iron_chestplate", 190 / 240], ["legs", "iron_leggings", 175 / 225], ["feet", "iron_boots", 145 / 195]];
  for (const [slot, item, left] of armour) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 231 / 336)}`);
  await arena.cmd(`give {bot} ${worn("iron_sword", 184 / 250)} 1`);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 194 / 250)} 1`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 121 / 131)} 1`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 18 / 131)} 1`);
  await arena.cmd(`give {bot} ${worn("stone_sword", 26 / 131)} 1`);
  await arena.cmd(`give {bot} ${worn("iron_helmet", 162 / 165)} 1`);
  await arena.cmd(`give {bot} ${worn("flint_and_steel", 63 / 64)} 1`);
  const items: Array<[string, number]> = [["netherrack", 130], ["cooked_porkchop", 38], ["birch_log", 20], ["coal", 17], ["gravel", 16], ["soul_soil", 13], ["cooked_beef", 11], ["feather", 9], ["iron_ingot", 7], ["arrow", 4], ["bone", 3], ["dark_oak_door", 3], ["shield", 2], ["birch_boat", 2], ["flint", 2], ["raw_iron", 2], ["soul_sand", 2], ["white_wool", 2], ["blaze_rod", 1], ["crimson_roots", 1], ["furnace", 1], ["raw_gold", 1], ["water_bucket", 1]];
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the run's kit", 10000);
  const held = bot.inventory.items().find((i) => i.name === "iron_sword");
  if (held) await bot.equip(held, "hand");
  await readyShield(bot).catch(() => false);
}

/** 24c2 (BLAZE24C_WAYPROBE): the first stand walk's way from where the bot stands, whole (10 s) and bounded as the cage bounds it. */
async function wayProbe(): Promise<string[]> {
  const bot = arena.bot;
  type Planned = { status: string; path: P[]; cost: number; time: number; visitedNodes: number };
  type Planner = { getPathFromTo: (m: Movements, start: Vec3, goal: goals.Goal, o: { timeout: number; searchRadius?: number }) => Generator<{ result: Planned }> };
  const planner = bot.pathfinder as unknown as Planner;
  const from = bot.entity.position.clone();
  const straight = Math.hypot(ENTRY.x + 0.5 - from.x, ENTRY.y - from.y, ENTRY.z + 0.5 - from.z);
  const goal = new goals.GoalBlock(ENTRY.x, ENTRY.y, ENTRY.z);
  const out: string[] = [];
  for (const bounded of [false, true]) {
    const start = from.floored().offset(0, 1, 0);
    const options = bounded ? { timeout: 10000, searchRadius: Math.max(0.5, wayBound(straight) - goal.heuristic(start as never)) } : { timeout: 10000 };
    const search = planner.getPathFromTo(cageMovements(bot.pathfinder.movements), from, goal, options);
    let r = search.next().value!.result;
    while (r.status === "partial") {
      await sleep(0);
      r = search.next().value!.result;
    }
    out.push(`WAYPROBE ${bounded ? `bounded to ${wayBound(straight).toFixed(1)}` : "whole"} from ${fmt(from)} to ${fmt(ENTRY)} (${straight.toFixed(1)} straight): ${r.status}, ${r.path.length} nodes, ${wayLength({ x: from.x, y: from.y, z: from.z }, r.path).toFixed(1)} blocks, cost ${r.cost.toFixed(1)}, ${Math.round(r.time)} ms, ${r.visitedNodes} nodes searched${r.path.length ? `, ends at ${fmt(r.path[r.path.length - 1])}` : ""}`);
  }
  return out;
}

async function healthTo(health: number, food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  // The saturation drained first (the run's bar: 20 falling to 17 within 12 s of healing), then the health as at the call.
  await arena.cmd("effect give {bot} minecraft:hunger 3 255 true");
  await sleep(3200);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  if (health < 20) {
    await arena.cmd(`damage {bot} ${Math.max(1, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.5, `health ${health} (at ${bot.health})`, 8000);
  }
  if (bot.food > food) {
    await arena.cmd("effect give {bot} minecraft:hunger 10 60 true");
    await eventually(() => bot.food <= food, `food ${food} (at ${bot.food})`, 15000).catch(() => undefined);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
}

async function summon(kind: string, p: P, name: string): Promise<void> {
  const out = await summonArmed(nether, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

const CAGE_BLOCK_NAMES = ["cobblestone", "cobbled_deepslate", "blackstone", "nether_bricks", "stone", "deepslate", "andesite", "diorite", "granite", "tuff", "basalt", "polished_basalt", "polished_blackstone", "netherrack", "soul_soil", "dirt"];
const blocksCarried = (): number => arena.bot.inventory.items().filter((i) => CAGE_BLOCK_NAMES.includes(i.name)).reduce((n, i) => n + i.count, 0);

function inRoom(p: P): boolean {
  const x = Math.floor(p.x);
  const y = Math.floor(p.y + 0.2);
  const z = Math.floor(p.z);
  return x >= ROOM.x0 && x <= ROOM.x1 && y >= ROOM.y0 && y <= ROOM.y1 && z >= ROOM.z0 && z <= ROOM.z1;
}

interface Outcome {
  died: boolean;
  by: string;
  end: number;
  lowest: number;
  emergencies: number;
  wayEmergencies: number;
  firstEmergency: string;
  enclosed: number;
  notEnclosed: number;
  meals: number;
  inRoomAt: number | null;
  closedAt: number | null;
  furthest: number;
  fireballs: number;
  flights: number;
  rods: number;
  blocks: number;
  calls: string[];
  notes: string[];
  started: string[];
  where: string;
  track: string[];
  seconds: number;
  /** 24c2: the blocks walked and the fireballs taken before the bot first stood in the room; the way's trace line and note. */
  walked: number;
  fireballsIn: number;
  way: string;
  /** 24c2 (walls): the emergency's start, its first walls, the seconds to enclosed, its end. */
  begunAt: number | null;
  firstWalls: string;
  enclosedAfter: number | null;
  wallsEnd: string;
  start: P;
  /** 24c3: each emergency: its start, the room or not, its first walls, enclosed (its word and the tick's poll), the hits taken until enclosed, its lowest. */
  emergs: Emerg[];
}

/** 24c3 (docs/phases/24c3.md): one emergency as the drill saw it. */
interface Emerg {
  /** 24c3: the fight at hand first's and the meal before the walls' trace lines (cageAtHandKnobs). */
  before: string;
  /** 24c4: the emergency's walk to its stand (its trace line: where to, got there or not, the shield's ticks up). */
  step: string;
  at: number;
  health: number;
  burning: boolean;
  room: boolean;
  atHand: string;
  walls: string;
  word: string;
  first: string;
  enclosedAfter: number | null;
  blows: number;
  fireballs: number;
  lowest: number;
  healedAt: number | null;
}

async function runCase(arm: "line" | "fix", rep: number): Promise<Outcome> {
  const bot = arena.bot;
  setArm(arm);
  const start = CASE === "walls" ? WALL_CELLS[(rep - 1) % WALL_CELLS.length] : CASE === "room" ? ROOM_CELLS[(rep - 1) % ROOM_CELLS.length] : BOT;
  const fireCell: P = AT_EMERGENCY ? { x: Math.floor(start.x), y: Math.floor(start.y + 0.2), z: Math.floor(start.z) } : FIRE_CELL;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  await layPlace();
  await runKit();
  await nether(`tp {bot} ${start.x} ${start.y} ${start.z} ${YAW} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x, start.y, start.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  await clearBox();
  if (WAYPROBE) {
    for (const l of await wayProbe()) {
      console.log(l);
      log(l);
    }
  }
  await healthTo(AT_EMERGENCY ? WALLS_HEALTH : HEALTH, FOOD);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await arena.cmd("effect clear {bot} minecraft:fire_resistance");
  await eventually(() => !Object.values(bot.entities).some((e) => e !== bot.entity && e.name === "blaze"), "the box's mobs gone at the client", 5000).catch(() => undefined);
  const blazes = EIGHT ? [...BLAZES, ...MORE_BLAZES] : BLAZES;
  for (const [i, b] of blazes.entries()) await summon("blaze", b, `B${i}`);
  await eventually(() => Object.values(bot.entities).filter((m) => m.name === "blaze").length >= blazes.length, "the blazes at the client", 5000).catch(() => undefined);
  // Alight as the call began (the run's fireball 0.9 s before it): a fire in the body's cell a moment, then out.
  const beforeFire = bot.health;
  await nether(`setblock ${fireCell.x} ${fireCell.y} ${fireCell.z} minecraft:fire`);
  await eventually(() => onFire(bot.entity), "the bot alight", 5000).catch(() => undefined);
  // 24c4 (BLAZE24C_START): in the fire until its first hit (the game sets the body alight for 8 s at the fire block's touch; a
  // touch of a moment left it alight under a second now and then: the 7.2 starts).
  if (Number.isFinite(START)) await eventually(() => bot.health <= beforeFire - 0.9, "the fire's first hit", 5000).catch(() => undefined);
  await nether(`setblock ${fireCell.x} ${fireCell.y} ${fireCell.z} minecraft:air`);
  // 24c4 (BLAZE24C_START): the health brought down to the start's (a hit in the hurt time takes only its excess: tried again).
  for (let i = 0; Number.isFinite(START) && i < 4 && bot.health > START + 0.4; i++) {
    await arena.cmd(`damage {bot} ${(bot.health - START).toFixed(1)} minecraft:magic`);
    await sleep(600);
  }
  // The spawners live as ones that have just spawned (the next wave in 10 s, the game's least delay).
  for (const s of [SPAWNER, SECOND_SPAWNER]) await nether(`data merge block ${s.x} ${s.y} ${s.z} {RequiredPlayerRange:16s,Delay:200s}`);
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const track: string[] = [];
  const calls: string[] = [];
  const notes: string[] = [];
  let closedAt: number | null = null;
  let inRoomAt: number | null = null;
  let emergencies = 0;
  let wayEmergencies = 0;
  let firstEmergency = "";
  let enclosed = 0;
  let notEnclosed = 0;
  let meals = 0;
  let lastFood = bot.food;
  let flights = 0;
  let lowest = bot.health;
  let fireballs = 0;
  let rods = 0;
  let furthest = 0;
  let by = "";
  const deathsBefore = deaths;
  let over = false;
  // 24c2: the way in (until the bot first stands in the room) and the walls case's emergency.
  let walked = 0;
  let fireballsIn = 0;
  const way: string[] = [];
  let lastPos: Vec3 | null = null;
  let begunAt: number | null = null;
  let firstWalls = "";
  let enclosedAfter: number | null = null;
  let wallsEnd = "";
  let wallsEndedAt: number | null = null;
  /** 24c4 (room): when the first emergency was healed. */
  let healedFirstAt: number | null = null;
  const emergs: Emerg[] = [];
  /** 24c3: the emergency under way (from its start to its heal's end), null else. */
  let emerg: Emerg | null = null;
  const where = (): string => fmt(bot.entity.position);
  const doing = (): string => arena.body.reflexes.reacting ?? (arena.body.busy ? `program${arena.body.activity.fighting ? " fighting" : ""}` : "-");
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec().toFixed(1)} ${d.name} h${r1(bot.health)}: ${d.why.slice(0, 100)}`);
    if (d.name === "flee_group") flights += 1;
    log(`${sec().toFixed(2)} START ${d.name} at ${where()} h${r1(bot.health)}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => log(`${sec().toFixed(2)} END ${d.name} at ${where()} h${r1(bot.health)}: ${String(d.outcome ?? "")}`);
  const onCage = (what: unknown): void => {
    const text = typeof what === "string" ? what : JSON.stringify(what);
    if (notes.length < 60) notes.push(`${sec().toFixed(1)} ${text.slice(0, 220)}`);
    if (/built: /.test(text) && /, closed/.test(text) && closedAt === null) closedAt = r1(sec());
    if (/^emergency begun/.test(text)) {
      // 24c3: one record an emergency.
      emerg = { before: "", step: "", at: r1(sec()), health: r1(bot.health), burning: onFire(bot.entity), room: inRoom(bot.entity.position), atHand: /at hand (.*)$/.exec(text)?.[1] ?? "", walls: "", word: "", first: "", enclosedAfter: null, blows: 0, fireballs: 0, lowest: bot.health, healedAt: null };
      emergs.push(emerg);
      emergencies++;
      if (!firstEmergency) firstEmergency = `${sec().toFixed(1)} s at ${r1(bot.health)}${onFire(bot.entity) ? " burning" : ""} ${inRoom(bot.entity.position) ? "in the room" : `out of the room at ${where()}`}`;
    }
    if (/^emergency walled in at/.test(text)) {
      if (/not enclosed/.test(text)) notEnclosed++;
      else enclosed++;
      if (emerg) {
        emerg.walls = /with (\d+ of \d+) blocks/.exec(text)?.[1] ?? "";
        emerg.word = /not enclosed/.test(text) ? "not enclosed" : "enclosed";
        emerg.first = /enclosed \((.*)\)$/.exec(text)?.[1] ?? "";
      }
    }
    if (/^emergency: (fought at hand first|a meal before the walls)/.test(text) && emerg) emerg.before += `${emerg.before ? "; " : ""}${text.replace(/^emergency: /, "")}`;
    if (/^emergency: the walk to /.test(text) && emerg && !emerg.step) emerg.step = text.replace(/^emergency: the walk to /, "");
    if (/^emergency healed at/.test(text) && emerg) {
      emerg.healedAt = r1(sec());
      emerg = null;
      if (healedFirstAt === null) healedFirstAt = sec();
    }
    if (/^\d+ s: emergency on the way in/.test(text)) wayEmergencies++;
    // 24c2: the way's reading (a trace line) and the way up's note.
    if (/^(\d+ s: )?the way to the room's stand/.test(text) && way.length < 4) way.push(`${sec().toFixed(1)} ${text.slice(0, 200)}`);
    if (/^emergency begun/.test(text) && begunAt === null) begunAt = sec();
    if (/^emergency walled in at/.test(text) && !firstWalls) firstWalls = `${sec().toFixed(1)} ${text.replace(/^emergency walled in at /, "")}`;
    if (/^\d+ s: emergency on the way in/.test(text) && !wallsEnd) {
      wallsEnd = text.replace(/^\d+ s: emergency on the way in at /, "").slice(0, 260);
      wallsEndedAt = sec();
    }
    log(`${sec().toFixed(2)} CAGE ${text}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    if (emerg && bot.health > 0) emerg.lowest = Math.min(emerg.lowest, bot.health);
    if (bot.food > lastFood) meals++;
    lastFood = bot.food;
    if (deaths === deathsBefore) rods = Math.max(rods, bot.inventory.items().filter((i) => i.name === "blaze_rod").reduce((n, i) => n + i.count, 0));
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    // 24c3: the hits taken while walling in (the emergency begun, the bot not stood enclosed yet).
    if (emerg && emerg.enclosedAfter === null) {
      if (type === "fireball") emerg.fireballs++;
      else if (type === "mob_attack") emerg.blows++;
    }
    if (type === "fireball") {
      fireballs += 1;
      if (inRoomAt === null) fireballsIn += 1;
      log(`${sec().toFixed(2)} FIREBALL shield ${bot.usingHeldItem ? "up" : "down"} at ${where()} h${r1(bot.health)} ${doing()}`);
    } else if (type !== "on_fire" && type !== "in_fire") log(`${sec().toFixed(2)} HURT ${type} h${r1(bot.health)} ${cause?.name ?? ""}${cause?.position ? ` ${r1(cause.position.distanceTo(bot.entity.position))} off` : ""} ${doing()}`);
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava|withered|fire|crisp/.test(text)) by = text;
  };
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    const e = bot.entity;
    if (!e?.position || bot.health <= 0) return;
    if (inRoomAt === null && inRoom(e.position)) inRoomAt = r1(sec());
    furthest = Math.max(furthest, Math.hypot(e.position.x - start.x, e.position.z - start.z));
    // 24c2: the blocks walked before the bot first stands in the room (a jump of 2 or more in a tick is a teleport, not counted).
    if (inRoomAt === null && lastPos) {
      const d = e.position.distanceTo(lastPos);
      if (d < 2) walked += d;
    }
    lastPos = e.position.clone();
    // 24c2 (walls): the first tick the bot stands enclosed after the emergency began: its feet's and head's four sides closed.
    if (begunAt !== null && enclosedAfter === null && enclosedNow()) enclosedAfter = r1(sec() - begunAt);
    if (emerg && emerg.enclosedAfter === null && enclosedNow()) emerg.enclosedAfter = r1(sec() - emerg.at);
    // 24c3: during an emergency every second tick: the bot (on the ground or not, the hand), the blazes within 4 (their offset).
    if (logFile && emerg && ticks % 2 === 0) {
      const near = Object.values(bot.entities)
        .filter((m) => m !== e && m.name === "blaze" && m.position && m.position.distanceTo(e.position) <= 4)
        .map((m) => `B${m.id}:${r1(m.position.distanceTo(e.position))}(${r1(m.position.x - e.position.x)},${r1(m.position.y - e.position.y)},${r1(m.position.z - e.position.z)})`)
        .join(" ");
      log(`${sec().toFixed(2)} E ${fmt(e.position)} ${e.onGround ? "G" : "-"} h${r1(bot.health)} f${bot.food}${onFire(e) ? " ALIGHT" : ""}${bot.usingHeldItem ? ` USE${usedHand(bot) ? `:${usedHand(bot)}` : ""}` : ""} ${bot.heldItem?.name ?? "-"}${enclosedNow() ? " ENCL" : ""} | ${near}`);
    }
    if (!logFile || ticks % 10 !== 0) return;
    const mobs = Object.values(bot.entities)
      .filter((m) => m !== e && m.name === "blaze" && m.position && m.position.distanceTo(e.position) <= 24)
      .map((m) => `B${m.id}:${r1(m.position.distanceTo(e.position))}`)
      .join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} h${r1(bot.health)} f${bot.food}${onFire(e) ? " ALIGHT" : ""}${bot.usingHeldItem ? " USE" : ""} blocks ${blocksCarried()} ${doing()} | ${mobs}`);
  };
  function enclosedNow(): boolean {
    const p = bot.entity.position;
    const f = { x: Math.floor(p.x), y: Math.floor(p.y + 0.2), z: Math.floor(p.z) };
    for (const dy of [0, 1]) {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (bot.blockAt(new Vec3(f.x + dx, f.y + dy, f.z + dz))?.boundingBox !== "block") return false;
      }
    }
    return true;
  }
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("blaze_cage" as never, onCage as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  // 24c3: a blaze within 5 hurt (the bot's strokes, mostly).
  const onMobHurt = (m: { name?: string; id: number; position?: Vec3 }): void => {
    if (m.name !== "blaze" || !m.position || m.position.distanceTo(bot.entity.position) > 5) return;
    log(`${sec().toFixed(2)} BLAZEHURT B${m.id} ${r1(m.position.distanceTo(bot.entity.position))} off`);
  };
  bot.on("entityHurt" as never, onMobHurt as never);
  log(`==== ${CASE} ${KNOB} ${arm} rep ${rep} at ${where()} health ${r1(bot.health)} food ${bot.food}${onFire(bot.entity) ? " alight" : " NOT alight"} blocks ${blocksCarried()} blazes ${blazes.length} fires ${FIRES}`);
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      const from = sec();
      const result = (await arena.body.runProgram(CAGE, { timeoutMs: 600_000 }).catch((error: unknown) => ({ status: "threw", error: String(error) }))) as unknown as { status?: string; error?: unknown; value?: unknown };
      const took = sec() - from;
      const why = result.error === undefined ? "" : `: ${(typeof result.error === "string" ? result.error : JSON.stringify(result.error)).slice(0, 140)}`;
      const r = result.value as { stoppedBecause?: string; why?: string; emergencies?: number } | undefined;
      const text = `${from.toFixed(1)} cage ${took.toFixed(1)} s ${result.status ?? "?"}${why}${r?.stoppedBecause ? ` ${r.stoppedBecause}` : ""}${r?.why ? ` (${String(r.why).slice(0, 160)})` : ""}`;
      calls.push(text);
      log(`${sec().toFixed(2)} PROGRAM ${text}`);
      if (over || deaths !== deathsBefore) break;
      await sleep(MODEL_TURN_MS);
    }
  })();
  let lastTrack = 0;
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore) {
      // 24c2 (walls): the rep ends a second after the emergency's end.
      if (CASE === "walls" && wallsEndedAt !== null && sec() - wallsEndedAt > 1) break;
      // 24c4 (room): a second after the first emergency's heal.
      if (CASE === "room" && healedFirstAt !== null && sec() - healedFirstAt > 1) break;
      if (Date.now() - lastTrack >= 5000 && track.length < 60) {
        lastTrack = Date.now();
        track.push(`${sec().toFixed(0)} ${where()} h${r1(bot.health)}${onFire(bot.entity) ? "*" : ""} f${bot.food} ${doing()}`);
      }
      await sleep(100);
    }
  } finally {
    over = true;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("blaze_cage" as never, onCage as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("entityHurt" as never, onMobHurt as never);
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const at = fmt(bot.entity.position);
  const end = died ? 0 : r1(bot.health);
  const blocks = blocksCarried();
  if (!died) rods = Math.max(rods, bot.inventory.items().filter((i) => i.name === "blaze_rod").reduce((n, i) => n + i.count, 0));
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  for (const s of [SPAWNER, SECOND_SPAWNER]) await nether(`data merge block ${s.x} ${s.y} ${s.z} {RequiredPlayerRange:0s}`).catch(() => undefined);
  await clearBox();
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, end, lowest: died ? 0 : r1(lowest), emergencies, wayEmergencies, firstEmergency, enclosed, notEnclosed, meals, inRoomAt, closedAt, furthest: r1(furthest), fireballs, flights, rods, blocks, calls, notes, started, where: at, track, seconds: r1(seconds), walked: r1(walked), fireballsIn, way: way.join(" | "), begunAt: begunAt === null ? null : r1(begunAt), firstWalls, enclosedAfter, wallsEnd, start, emergs };
}

for (let rep = 1; rep <= REPS; rep++) {
  const order = rep % 2 === 1 ? ARMS : [...ARMS].reverse();
  for (const arm of order) {
    const title =
      CASE === "walls"
        ? `24c2 walls (${KNOB}) ${arm} rep ${rep}: the emergency on z24d's soul sand slope at ${fmt(WALL_CELLS[(rep - 1) % WALL_CELLS.length])}, at ${WALLS_HEALTH} alight, ${EIGHT ? "eight" : "four"} blazes`
        : CASE === "room"
          ? `24c4 room (${KNOB}) ${arm} rep ${rep}: the emergency in the spawner's room at ${fmt(ROOM_CELLS[(rep - 1) % ROOM_CELLS.length])}, at ${WALLS_HEALTH} alight, ${EIGHT ? "eight" : "four"} blazes, the spawner live`
          : `24c (${KNOB}) ${arm} rep ${rep}: z24d's second mc.blazeCage from beside the room's south wall, alight at 17, ${EIGHT ? "eight" : "four"} blazes, the spawner live`;
    test(title, { timeout: CASE_MS + 300_000 }, async (t) => {
      const o = await runCase(arm, rep);
      const line =
        AT_EMERGENCY
          ? `MEASURE ${TAG} ${CASE} ${KNOB} ${arm} rep ${rep} from ${fmt(o.start)}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, the emergency begun ${o.begunAt === null ? "never" : `at ${o.begunAt} s`}; its first walls ${o.firstWalls || "none"}; enclosed ${o.enclosedAfter === null ? "never" : `${o.enclosedAfter} s after it began`}; at its end ${o.wallsEnd || "none"}; meals ${o.meals}, fireballs ${o.fireballs}, ${o.seconds} s, at ${o.where}`
          : `MEASURE ${TAG} ${KNOB} ${arm} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, emergencies ${o.emergencies} (on the way in ${o.wayEmergencies}; the first ${o.firstEmergency || "none"}), walled in enclosed ${o.enclosed} not ${o.notEnclosed}, meals ${o.meals}, in the room ${o.inRoomAt === null ? "never" : `at ${o.inRoomAt} s`} (walked ${o.walked}, fireballs ${o.fireballsIn} on the way), closed ${o.closedAt === null ? "never" : `at ${o.closedAt} s`}, furthest ${o.furthest} from the start, fireballs ${o.fireballs}, flights ${o.flights}, rods ${o.rods}, blocks left ${o.blocks}, calls ${o.calls.length}, ${o.seconds} s, at ${o.where}`;
      const emergLines = o.emergs.map((m, i) => `  EMERG ${i + 1} at ${m.at} s, health ${m.health}${m.burning ? " burning" : ""}, ${m.room ? "in the room" : "out of the room"}${m.atHand ? `, at hand ${m.atHand}` : ""}${m.before ? ` [${m.before}]` : ""}${m.step ? ` {walk to ${m.step}}` : ""}: walls ${m.walls || "-"} ${m.word || "-"} (${m.first || "-"}), enclosed ${m.enclosedAfter === null ? "never" : `${m.enclosedAfter} s in`}, while walling ${m.blows} blows ${m.fireballs} fireballs, lowest ${r1(m.lowest)}, healed ${m.healedAt === null ? "never" : `at ${m.healedAt} s`}`);
      for (const l of [line, ...emergLines, `  way: ${o.way || "-"}`, `  calls: ${o.calls.join(" | ")}`, `  notes: ${o.notes.join(" | ")}`, `  started: ${o.started.join(" | ")}`, `  track: ${o.track.join("; ")}`]) {
        t.diagnostic(l);
        console.log(l);
        log(l);
      }
    });
  }
}
