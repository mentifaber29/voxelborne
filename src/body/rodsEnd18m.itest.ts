// Round 18m on the server (docs/phases/18m.md): z18f-s7 (the line b04da667, server 7) at 207.13 min. The model's
// `mc.blazeCage({spawner:{x:-1552,y:63,z:1902},rods:7,minutes:7})` (turn 338) returned "farmed: rods, 6 blazes killed, 7 rods
// carried, 1 emergencies, lowest 7.8; 2 walks through the middle wall" with the bot at (-1552.5, 63, 1904.3) inside its closed cage
// (a room 3 high, x -1554..-1550, z 1900..1904, its middle wall at x -1552 with the opening at z 1903), health 10.5, food 20, no
// blaze in its half: 9r's leave came only with foes in the bot's half, so the call returned there, 2 off the live spawner. A blaze
// spawned in 1.7 off within 2 s (fight_close, the guard), the break-off walled the bot in where it stood at 11, and it died in those
// walls 70 s later with its 7 rods (18k's case B: the blows through the fence's corner).
//
// The place is the fixture 18k-z18f-s7-spawner (server 7's region files at the death, read offline by regionSite.ts), laid in place
// before each rep (15h's layDiff), the fires as air and the break-off's three blocks ((-1553, 63, 1903), (-1553, 64, 1903),
// (-1553, 65, 1904)) air again: the closed cage as the call left it. Its spawner is the world's own (RequiredPlayerRange 0 while the
// rep is set up and the call farms: no blaze in the room at the rods' end, as in the run). The bot remembers its own cage (13l's
// memory of the cells a plan saw, lookupOf): the run's bot saw the room whole before it built the middle wall and walked both
// halves after; here it looks round from both halves with the middle wall's eleven blocks out, then they are laid again (the
// first probe without: the 16 shell cells behind the wall's plane, unseen from either half, read open and the call from inside
// planned a room 2 high in the 3-high cage). So the call from inside plans the room it built and farms at once. Natural spawning
// off, easy, vanilla perception, the End run's mode on.
// The run's kit at the cage's return (turn 338's observation) with 6 rods (one short of the 7 asked). Health 10.5, the bar at 17
// (9r's rods' end: no heal before the call; the farm's meal fills it), 6 s before the call (no fall in the emergency's window).
// The case (RODS18M_SETUP): "nofoe" (default, z18f-s7): the 7th rod given by the harness once the farm runs with no blaze in the
// room; "foe" (9r's): one blaze put in the bot's half where the run's 39395 was at the rods' end, (-1553.7, 63.8, 1902.5), and the
// 7th rod given once the bot sees it (9r's rods' end with a foe with the bot: unchanged by the knob). At the call's "farmed:" line the
// spawner on (RequiredPlayerRange 16) with its next spawn RODS18M_SPAWN ms later (default 2000: the run's blaze within 2 s). Then
// RODS18M_AFTER ms (default 30 s) with the reflexes on, as between the model's calls (9r's rodsEnd).
// The knob: rodsEndKnobs.leave (blazeCage.ts; off: the line c6bef73e). RODS18M_KNOBS the order of a pair (default "off,on"),
// RODS18M_REPS the pairs (default 1), RODS18M_LOG a file for the event log, RODS18M_TREE a name for the MEASURE line.
// Run with: npx tsx tools/coordinator/lockrun.ts 9 "18m rods" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/rodsEnd18m.itest.ts
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { lookupOf, rodsEndKnobs } from "./blazeCage";
import { chooseCage } from "./cagePlan";
import { walledCells } from "./breakOff";
import { setEndRun } from "./bowLock";
import { cagePhase } from "./cagePhase";
import { forgetCaution } from "./caution";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const KNOBS = (process.env.RODS18M_KNOBS ?? "off,on").split(",").map((s) => s.trim()).filter((s) => s === "on" || s === "off");
const REPS = Math.max(1, Number(process.env.RODS18M_REPS ?? 1));
const SETUP = process.env.RODS18M_SETUP === "foe" ? "foe" : "nofoe";
const AFTER_MS = Number(process.env.RODS18M_AFTER ?? 30_000);
const SPAWN_MS = Number(process.env.RODS18M_SPAWN ?? 2_000);
const LOG = process.env.RODS18M_LOG ?? "";
const TREE = process.env.RODS18M_TREE ?? "";
const SITE = "18k-z18f-s7-spawner";
const TAG = "r18m";
const SPAWNER = { x: -1552, y: 63, z: 1902 };

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

/** The room's air (3 high) and its shell. */
const ROOM = { x0: -1554, x1: -1550, y0: 63, y1: 65, z0: 1900, z1: 1904 };
/** The bot inside the cage's shell (its feet within the shell's box, half a block of slack). */
const inCage = (p: P): boolean => p.x >= ROOM.x0 - 0.7 && p.x <= ROOM.x1 + 1.7 && p.z >= ROOM.z0 - 0.7 && p.z <= ROOM.z1 + 1.7 && p.y >= ROOM.y0 - 0.5 && p.y <= ROOM.y1 + 1;
/** The break-off's three blocks of the death world: air again (the cage at the call's return). */
const AIR = new Set(["-1553,63,1903", "-1553,64,1903", "-1553,65,1904"]);
/** Where the call returned the bot: (-1552.5, 63, 1904.3), the cell (-1553, 63, 1904), the room's west half. */
const START: P = { x: -1552.5, y: 63, z: 1904.3 };
/** The east half, where the bot looks round first (the room remembered from both halves). */
const EAST: P = { x: -1550.5, y: 63, z: 1901.5 };
/** The middle wall's own blocks (x -1552 in the room's air but the spawner and the opening's two cells). */
const MIDDLE: P[] = [];
for (let y = ROOM.y0; y <= ROOM.y1; y++) for (let z = ROOM.z0; z <= ROOM.z1; z++) if (!(y === 63 && z === 1902) && !(z === 1903 && y <= 64)) MIDDLE.push({ x: -1552, y, z });
/** "foe": the run's 39395 at the cage's return, in the bot's half. */
const FOE: P = { x: -1553.7, y: 63.8, z: 1902.5 };
const PROGRAM = "const r=await mc.blazeCage({spawner:{x:-1552,y:63,z:1902},rods:7,minutes:7}); log(r); return { stoppedBecause: r.stoppedBecause, left: r.left ?? null, rods: r.rods, emergencies: r.emergencies, seconds: r.seconds };";

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

before(async () => {
  arena = await openArena("RodsEnd18m");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  setEndRun(arena.bot, true);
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
  KNOB_RESET();
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  if (arena) setEndRun(arena.bot, false);
  await clearBox().catch(() => undefined);
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:16s}`).catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const KNOB_WAS = rodsEndKnobs.leave;
function KNOB_SET(on: boolean): void {
  rodsEndKnobs.leave = on;
}
function KNOB_RESET(): void {
  rodsEndKnobs.leave = KNOB_WAS;
}

/** Every mob, item and projectile of the box and round it. */
async function clearBox(): Promise<void> {
  const K = readSite(SITE).kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 24},y=${K.y0 - 16},z=${K.z0 - 24},dx=${K.x1 - K.x0 + 48},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 48}]`).catch(() => undefined);
}

function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);

/** The fixture's cells the world (the client's view) holds otherwise, set (10p's layDiff); the fires and AIR as air. */
async function layDiff(site: SiteFixture, seen: string[] = [], seenMax = 12): Promise<number> {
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
        const fixture = site.palette[i];
        // 18m: the fires as air, and the break-off's three blocks (the cage as the call left it).
        const want = fixture.startsWith("minecraft:fire") || AIR.has(`${x},${y},${z}`) ? "minecraft:air" : fixture;
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the box is not loaded at the client at ${x},${y},${z}`);
        // The spawner is the world's own (its range kept): never set. A fence's arms are its neighbours': the world's kept.
        const fenceSame = /_fence\[/.test(want) && want.replace(/\[.*$/, "") === have.replace(/\[.*$/, "");
        const same = want === "minecraft:spawner" || fenceSame || (liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air"));
        if (same) {
          flush();
          continue;
        }
        cells++;
        if (seen.length < seenMax) seen.push(`${x},${y},${z} ${have.replace("minecraft:", "")} -> ${want.replace("minecraft:", "")}`);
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

/** The place laid in place, the bot waiting on the Nether's roof over it meanwhile (its chunks at the client). */
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  const site: SiteFixture = readSite(SITE);
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 120 0 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:0s}`).catch(() => undefined);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  const t = Date.now();
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the box at the client", 30000);
  let set = 0;
  const passes: number[] = [];
  let left: string[] = [];
  for (let pass = 0; pass < 4; pass++) {
    left = [];
    const n = await layDiff(site, left);
    passes.push(n);
    set += n;
    if (n === 0) break;
    await sleep(3000);
  }
  log(`laid in ${((Date.now() - t) / 1000).toFixed(1)} s: ${set} cells set (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.slice(0, 12).join(" | ")}` : ""}`);
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  if (bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z))?.name !== "spawner") throw new Error(`no spawner at (${SPAWNER.x}, ${SPAWNER.y}, ${SPAWNER.z}) in this world`);
  await clearBox();
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z18f-s7's kit at the cage's return (turn 338's observation), with 6 rods: one short of the 7 asked. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 22], ["chest", "iron_chestplate", 74], ["legs", "iron_leggings", 59], ["feet", "iron_boots", 29]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 84)}`);
  const hotbar: Array<[number, string]> = [
    [0, "minecraft:sweet_berries 4"],
    [1, worn("iron_sword", 193)],
    [2, worn("iron_pickaxe", 100)],
    [3, "minecraft:furnace 1"],
    [4, "minecraft:cooked_chicken 3"],
    [5, worn("stone_pickaxe", 21)],
    [6, "minecraft:netherrack 64"],
    [7, "minecraft:netherrack 64"],
    [8, "minecraft:netherrack 18"]
  ];
  for (const [slot, item] of hotbar) await arena.cmd(`item replace entity {bot} hotbar.${slot} with ${item}`);
  await arena.cmd("give {bot} minecraft:blaze_rod 6");
  await arena.cmd("give {bot} minecraft:cooked_rabbit 4");
  await arena.cmd(`give {bot} ${worn("shield", 336)}`);
  await arena.cmd(`give {bot} ${worn("shield", 336)}`);
  await arena.cmd(`give {bot} ${worn("iron_helmet", 65)}`);
  await arena.cmd(`give {bot} ${worn("bow", 130)}`);
  await arena.cmd(`give {bot} ${worn("flint_and_steel", 63)}`);
  for (const [item, n] of [["coal", 30], ["spruce_planks", 22], ["feather", 12], ["iron_ingot", 10], ["arrow", 9], ["bone", 7], ["oak_planks", 6], ["spruce_door", 3], ["gold_ingot", 2], ["rotten_flesh", 2], ["spruce_boat", 2], ["black_wool", 1], ["crafting_table", 1], ["ender_pearl", 1], ["gold_nugget", 1], ["spruce_log", 1], ["stick", 1], ["water_bucket", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket") && rods() === 6, "the run's kit", 10000);
  bot.setQuickBarSlot(1);
  await readyShield(bot).catch(() => false);
}

const rods = (): number => arena.bot.inventory.items().filter((i) => i.name === "blaze_rod").reduce((n, i) => n + i.count, 0);

/** Health `health`, the bar at 17 (9r's rods' end: no heal before the call). */
async function healthTo(health: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "full health and food", 8000).catch(() => undefined);
  await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
  await eventually(() => bot.food <= 17, "the bar at 17", 30000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await sleep(600);
  // 15g2's way: again until it is there (a hurt right after the heal may not land).
  for (let attempt = 0; attempt < 4 && bot.health > health + 0.5; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.5, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.5) await sleep(600);
  }
  if (bot.health > health + 0.5) throw new Error(`health ${bot.health}, not ${health}`);
}

/** 13l's memory of the room: the cells a plan reads (lookupOf) from where the bot stands, the cage's box and round it. */
function lookRound(): number {
  const look = lookupOf(arena.bot);
  let seen = 0;
  for (let x = ROOM.x0 - 2; x <= ROOM.x1 + 2; x++) for (let y = ROOM.y0 - 2; y <= ROOM.y1 + 2; y++) for (let z = ROOM.z0 - 2; z <= ROOM.z1 + 2; z++) if (look(x, y, z)?.name !== "unseen") seen++;
  return seen;
}

async function summon(kind: string, p: P, name: string): Promise<void> {
  const out = await summonArmed(nether, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

interface Outcome {
  died: boolean;
  by: string;
  /** The cage's own lines from the rods' end on (the "farmed:" line, the end's decision, the leave). */
  end: string[];
  stopped: string;
  left: string;
  /** Inside the cage when the call returned; seconds from the "farmed:" line to the bot's first moment outside (null: never). */
  insideAtReturn: boolean;
  outAfter: number | null;
  /** Health at the "farmed:" line, at the return, the lowest from the farmed line on, at the end. */
  atRods: number;
  atReturn: number;
  lowest: number;
  endHealth: number;
  hurts: number;
  lost: number;
  punches: number;
  fireballs: number;
  blazesNear: number;
  started: string[];
  program: string;
  where: string;
  insideAtEnd: boolean;
  track: string[];
  seconds: number;
}

async function runCase(knob: "on" | "off", rep: number): Promise<Outcome> {
  const bot = arena.bot;
  KNOB_SET(knob === "on");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  await layPlace();
  await runKit();
  // The room remembered (the run's bot saw it whole before its middle wall, and walked both halves after): the wall's blocks out
  // for the look round from both halves, then laid again.
  for (const c of MIDDLE) await nether(`setblock ${c.x} ${c.y} ${c.z} minecraft:air`);
  await eventually(() => MIDDLE.every((c) => bot.blockAt(new Vec3(c.x, c.y, c.z))?.name === "air"), "the middle wall out", 8000);
  await nether(`tp {bot} ${EAST.x} ${EAST.y} ${EAST.z} 90 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(EAST.x, EAST.y, EAST.z)) < 0.6 && bot.entity.onGround, "the bot in the east half", 20000);
  await sleep(800);
  const seenEast = lookRound();
  await nether(`tp {bot} ${START.x} ${START.y} ${START.z} 180 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(START.x, START.y, START.z)) < 0.6 && bot.entity.onGround, "the bot in the west half", 20000);
  await sleep(800);
  const seenWest = lookRound();
  const relaid = await layDiff(readSite(SITE));
  await eventually(() => MIDDLE.every((c) => bot.blockAt(new Vec3(c.x, c.y, c.z))?.name !== "air"), "the middle wall back", 8000);
  // The plan the call will make from here (its 3-high room closed: 0 blocks, none stuck).
  const choice = chooseCage(lookupOf(bot), SPAWNER, START, { height: 3, split: true });
  const planned = `${choice.plan.height} high (${choice.heights.map((h) => `${h.height}: ${h.blocks} blocks${h.stuck ? `, ${h.stuck} stuck` : ""}`).join("; ")}), the middle wall ${choice.plan.split ? `at x ${choice.plan.split.at}` : "none"}; ${relaid} cells laid again`;
  await clearBox();
  await healthTo(10.5);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await arena.cmd("effect clear {bot} minecraft:fire_resistance");
  await eventually(() => !Object.values(bot.entities).some((e) => e !== bot.entity && e.name === "blaze"), "the box's mobs gone at the client", 5000).catch(() => undefined);
  // No fall in the emergency's 5 s window at the call.
  await sleep(6000);
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const track: string[] = [];
  const lines: string[] = [];
  let farmedAt = 0;
  let outAt = 0;
  let atRods = -1;
  let lowest = Infinity;
  let hurts = 0;
  let lost = 0;
  let punches = 0;
  let fireballs = 0;
  let by = "";
  let program = "";
  let stopped = "";
  let left = "";
  let returned = false;
  let atReturn = -1;
  let insideAtReturn = true;
  const deathsBefore = deaths;
  let given = false;
  let summoned = false;
  let spawnerOn = false;
  let busy = false;
  let lastHealth = bot.health;
  const where = (): string => fmt(bot.entity.position);
  const doing = (): string => arena.body.reflexes.reacting ?? (arena.body.busy ? `program${arena.body.activity.fighting ? " fighting" : ""}` : "-");
  const blazesWithBot = (): number => Object.values(bot.entities).filter((e) => e.name === "blaze" && e.position && e.position.x >= ROOM.x0 - 0.2 && e.position.x < SPAWNER.x && e.position.z >= ROOM.z0 - 0.2 && e.position.z <= ROOM.z1 + 1.2 && e.position.y >= ROOM.y0 - 1 && e.position.y <= ROOM.y1 + 1).length;
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec().toFixed(1)} ${d.name} h${r1(bot.health)}: ${d.why.slice(0, 90)}`);
    log(`${sec().toFixed(2)} START ${d.name} at ${where()} h${r1(bot.health)}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => log(`${sec().toFixed(2)} END ${d.name} at ${where()} h${r1(bot.health)}: ${String(d.outcome ?? "")}`);
  const onLine = (line: string): void => {
    log(`${sec().toFixed(2)} CAGE ${line}`);
    if (/: farmed: /.test(line) && !farmedAt) {
      farmedAt = Date.now();
      atRods = r1(bot.health);
      lowest = bot.health;
      lastHealth = bot.health;
    }
    if (farmedAt) lines.push(line.slice(0, 220));
  };
  const onHealth = (): void => {
    if (bot.health > 0 && farmedAt) lowest = Math.min(lowest, bot.health);
    if (farmedAt && bot.health < lastHealth) {
      hurts += 1;
      lost += lastHealth - bot.health;
    }
    lastHealth = bot.health;
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    if (type === "fireball") fireballs += farmedAt ? 1 : 0;
    else if (type === "mob_attack" && cause?.name === "blaze") punches += farmedAt ? 1 : 0;
    log(`${sec().toFixed(2)} HURT ${type} shield ${bot.usingHeldItem ? "up" : "down"} at ${where()} h${r1(bot.health)} ${cause?.name ?? ""} ${doing()}`);
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|burn|fire|crisp/.test(text)) by = text;
  };
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    const e = bot.entity;
    if (!e?.position) return;
    if (farmedAt && !outAt && !inCage(e.position)) outAt = Date.now();
    if (!logFile || bot.health <= 0 || ticks % 10 !== 0) return;
    const mobs = Object.values(bot.entities)
      .filter((m) => m !== e && m.name === "blaze" && m.position && m.position.distanceTo(e.position) <= 16)
      .map((m) => `B${m.id}:${fmt(m.position)}`)
      .join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} h${r1(bot.health)} f${bot.food}${onFire(e) ? " ALIGHT" : ""} ${inCage(e.position) ? "IN" : "OUT"} ${doing()} | ${mobs}`);
  };
  // The harness: the 7th rod once the farm runs ("nofoe": no blaze with the bot; "foe": the run's blaze put in the bot's half
  // first and seen); the spawner on at the "farmed:" line, its next spawn SPAWN_MS later.
  const harness = setInterval(() => {
    if (busy) return;
    const phase = cagePhase(bot);
    if (!given && phase?.phase === "farm") {
      if (SETUP === "foe" && !summoned) {
        busy = true;
        summoned = true;
        void summon("blaze", FOE, "F").finally(() => (busy = false));
        return;
      }
      if (SETUP === "foe" ? blazesWithBot() >= 1 : blazesWithBot() === 0) {
        busy = true;
        given = true;
        log(`${sec().toFixed(2)} GIVE the 7th rod (${blazesWithBot()} blazes with the bot) h${r1(bot.health)} f${bot.food}`);
        void arena.cmd("give {bot} minecraft:blaze_rod 1").finally(() => (busy = false));
      }
      return;
    }
    if (farmedAt && !spawnerOn) {
      busy = true;
      spawnerOn = true;
      void nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:16s,Delay:${Math.max(1, Math.round(SPAWN_MS / 50))}s}`)
        .then((out) => log(`${sec().toFixed(2)} SPAWNER on: ${out}`))
        .finally(() => (busy = false));
    }
  }, 100);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("blaze_cage" as never, onLine as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  log(`==== ${TREE} ${SETUP} knob ${knob} rep ${rep} at ${where()} health ${r1(bot.health)} food ${bot.food} rods ${rods()}; the room remembered: ${seenEast} cells seen from the east half, ${seenWest} from the west; the plan from here: ${planned}`);
  arena.body.reflexes.start();
  let returnedAt = 0;
  const model = (async (): Promise<void> => {
    const result = (await arena.body.runProgram(PROGRAM, { timeoutMs: 600_000, standstill: true }).catch((error: unknown) => ({ status: "threw", error: String(error) }))) as unknown as { status?: string; error?: unknown; value?: { stoppedBecause?: string; left?: string | null; rods?: number; emergencies?: number; seconds?: number } };
    returned = true;
    returnedAt = Date.now();
    atReturn = r1(bot.health);
    insideAtReturn = inCage(bot.entity.position);
    stopped = String(result.value?.stoppedBecause ?? result.status ?? "?");
    left = String(result.value?.left ?? "");
    program = `+${sec().toFixed(1)} s ${result.status ?? "?"}${result.error === undefined ? "" : `: ${String(typeof result.error === "string" ? result.error : JSON.stringify(result.error)).slice(0, 160)}`}${result.value === undefined ? "" : ` -> ${JSON.stringify(result.value)}`}`;
    log(`${sec().toFixed(2)} PROGRAM ${program}`);
  })();
  try {
    let lastTrack = 0;
    while (deaths === deathsBefore && sec() < 300 && !(returned && Date.now() - returnedAt >= AFTER_MS)) {
      if (farmedAt && Date.now() - lastTrack >= 3000 && track.length < 30) {
        lastTrack = Date.now();
        track.push(`${((Date.now() - farmedAt) / 1000).toFixed(0)} ${where()} h${r1(bot.health)}${onFire(bot.entity) ? "*" : ""} ${inCage(bot.entity.position) ? "in" : "out"} ${doing()}`);
      }
      await sleep(100);
    }
  } finally {
    clearInterval(harness);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("blaze_cage" as never, onLine as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
    bot._client.removeListener("damage_event", onDamage);
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const at = fmt(bot.entity.position);
  const insideAtEnd = inCage(bot.entity.position);
  const blazesNear = Object.values(bot.entities).filter((e) => e.name === "blaze" && e.position && e.position.distanceTo(bot.entity.position) <= 8).length;
  const endHealth = died ? 0 : r1(bot.health);
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:0s}`).catch(() => undefined);
  await clearBox();
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, end: lines, stopped, left, insideAtReturn, outAfter: outAt && farmedAt ? r1((outAt - farmedAt) / 1000) : null, atRods, atReturn, lowest: died ? 0 : r1(Number.isFinite(lowest) ? lowest : bot.health), endHealth, hurts, lost: r1(lost), punches, fireballs, blazesNear, started, program, where: at, insideAtEnd, track, seconds: r1(seconds) };
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const knob of KNOBS as Array<"on" | "off">) {
    test(`18m ${SETUP} knob ${knob} rep ${rep}: z18f-s7's rods' end in its closed cage (${SETUP === "foe" ? "a blaze with the bot: 9r's" : "no blaze with the bot"}), then ${AFTER_MS / 1000} s with the reflexes`, { timeout: 420_000 }, async (t) => {
      const o = await runCase(knob, rep);
      const line = `MEASURE ${TAG} ${TREE} ${SETUP} knob ${knob} rep ${rep}: stopped ${o.stopped}; ${o.died && o.stopped === "interrupted" ? "dead before the return" : `${o.insideAtReturn ? "IN the cage" : "OUT of the cage"} at the return`}${o.outAfter !== null ? `, out ${o.outAfter} s after the rods` : ", never out"}; ${o.died ? `DIED (${o.by})` : `alive at ${o.endHealth}`}, ${o.insideAtEnd ? "in" : "out"} at the end ${o.where}; health at the rods ${o.atRods}, at the return ${o.atReturn}, lowest ${o.lowest}; after the rods ${o.hurts} hurts (${o.lost} lost: ${o.punches} punches, ${o.fireballs} fireballs), ${o.blazesNear} blazes within 8 at the end; ${o.seconds} s`;
      for (const l of [line, `  left: ${o.left || "-"}`, `  end: ${o.end.join(" | ")}`, `  program: ${o.program}`, `  started: ${o.started.join(" | ")}`, `  track: ${o.track.join("; ")}`]) {
        t.diagnostic(l);
        console.log(l);
        log(l);
      }
    });
  }
}
