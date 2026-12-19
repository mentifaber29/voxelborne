// Round 15h on the server (docs/phases/15h.md): z15b-s2 (the line 20e3637f, server 2, 221.5 min, "EvalBot was burned to a crisp
// while fighting Blaze" in the Nether at (973, 67, -1887)), at its fortress's blaze spawner (974, 67, -1889), a monster throne at
// the top of a stair of three steps north from a corridor (its floor y 64; the spawner's floor y 67). Its first mc.blazeCage there
// (turns 221 to 223) built the room 3 high with its middle wall, farmed 5 rods and stopped "no sword left" (the iron sword broke);
// the cage stands, its south wall open at two cells 2 high (x 973 and 975, y 67 and 68) over the stair's top step. The model made a
// stone sword away from the fortress and walked back. Turn 249, the bot on the stair's top step at (973.5, 66, -1885.5), its head
// in the wall's opening, health 20, food 20: `mc.blazeCage({spawner:{x:974,y:67,z:-1889},rods:7,minutes:3})` returned "ok" after
// 76 s with no rod, never off that step ("38 s: onto the spawner's floor at (973.3, 66, -1885.5) (0 up, 0 s)"), 7.3 lost to two
// fireballs and their fire. The reflexes after it (defend, a meal under fire, the guard late, the flight at 10) and the model's
// next call (minutes 7) at 8.7, burning, back onto the spawner's floor: dead 7 s later.
//
// The place is the fixture 15h-z15b-s2-spawner (server 2's region files at the death, read by regionSite.ts), laid in place before
// each rep (10p's layDiff), the fires as air, the bot's own blocks of its last 7 s (three blackstone of the last call's emergency at
// (973, 67, -1888), (973, 68, -1888), (972, 69, -1888)) air again: the place at turn 249's call. Its spawner is the world's own, live
// (RequiredPlayerRange 16). Natural spawning off, easy, vanilla perception, the End run's mode on (as in the run).
// The run's kit at the call (turn 248's observation): iron armour and the golden helmet as worn, the stone sword at 130 uses, the
// wooden sword at 51, the shield in the off hand at 265 and one at 336, 80 netherrack, 4 blackstone, 5 basalt, 39 cooked meals, a
// water bucket, no bow. Health 20, food 20. The mobs about at the call (turn 248's sight): a blaze in the room's north half at
// (976, 67, -1889.3), one under the stair's west wall at (971.4, 64.2, -1885.4), three to the south 16 to 25 off, and five more
// where the run heard them (MOBS); the spawner spawns the rest.
// The lead-in (BLAZE15H_LEAD ms, default 8000): the bot at its place, the reflexes on, the spawner's next spawn due at once
// (Delay 0), as in the run the bot was back within the spawner's 16 for 30 s before the call (turn 247's walk back, the attack
// at the blaze under the wall, the guard to a burst). The model's programs word for word (timeout_seconds 600): the first with
// minutes 3; then, BLAZE15H_GAP ms after it returns (the run's 11.5 s turn: default 11000), the next with minutes 7, again after
// each return until the rep's time is up, a death, or 7 rods.
// BLAZE15H_SETUP (below): "run" (default), "doorfire", "run+doorfire". BLAZE15H_STEP=1: at the stair's top step under a program,
// a line a second of the walk's moves from there, the way's cells and the fires about.
// The knob: cageWalkKnobs, its two fields punchFire and placeCentred (off: the line 20e3637f; BLAZE15H_ON the fields the "on" arm
// sets, default both). BLAZE15H_KNOBS the order of a pair (default "off,on"), BLAZE15H_REPS the pairs (default 1), BLAZE15H_MS a
// rep's time (default 420 s), BLAZE15H_LOG a file for the event log, BLAZE15H_TREE a tree's name for the MEASURE line.
// Measured per rep (one MEASURE line): alive, the health at the end, the lowest, the rods got, when the 7th came, the first call's
// end (its seconds, stoppedBecause and why), the builds closed, the calls, the fireballs that hit (shield up or down), the flights.
// The round's measure (docs/phases/15h.md): doorfire, run+doorfire and run, 3 pairs each, BLAZE15H_MS 100000, 300000, 300000.
// Run with: npx tsx tools/coordinator/lockrun.ts 2 "15h drill" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/blazeCage15h.itest.ts
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { cageWalkKnobs } from "./blazeCage";
import { walledCells } from "./breakOff";
import { setEndRun } from "./bowLock";
import { forgetCaution } from "./caution";
import { countMeals, roundMeals } from "../core/meals";
import { countInventory } from "../core/worldState";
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

const KNOBS = (process.env.BLAZE15H_KNOBS ?? "off,on").split(",").map((s) => s.trim()).filter((s) => s === "on" || s === "off");
const REPS = Math.max(1, Number(process.env.BLAZE15H_REPS ?? 1));
const CASE_MS = Number(process.env.BLAZE15H_MS ?? 420_000);
const GAP_MS = Number(process.env.BLAZE15H_GAP ?? 11_000);
const LEAD_MS = Number(process.env.BLAZE15H_LEAD ?? 8_000);
const LOG = process.env.BLAZE15H_LOG ?? "";
const TREE = process.env.BLAZE15H_TREE ?? "";
const STEP_PROBE = process.env.BLAZE15H_STEP === "1";
/**
 * BLAZE15H_SETUP: "run" (default): the run's mobs and the live spawner. "doorfire": the mechanism alone, no mob and the spawner
 * off: a fire on the room's floor in the cell that leads in from the step, (973, 67, -1887), set again every 2 s while the bot
 * is not in the room (as the run's fireballs that missed the bot in the opening would keep it), the bot on the step at the
 * call, one call. "run+doorfire": both.
 */
const SETUP = process.env.BLAZE15H_SETUP ?? "run";
const DOOR_FIRE = SETUP === "doorfire" || SETUP === "run+doorfire";
/** The mobs of the run (MOBS) and the spawner live: "run" and "run+doorfire"; "doorfire" alone has none. */
const MOBS_ON = SETUP !== "doorfire";
const DOOR = { x: 973, y: 67, z: -1887 };
const SITE = "15h-z15b-s2-spawner";
const TAG = "b15h";
const SPAWNER = { x: 974, y: 67, z: -1889 };
const RODS_AT_START = 6;

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

/** The bot's own blocks of its last 7 s (the death call's emergency walls), air again: the place at turn 249's call. */
const OWN_AT_DEATH: P[] = [
  { x: 973, y: 67, z: -1888 },
  { x: 973, y: 68, z: -1888 },
  { x: 972, y: 69, z: -1888 }
];
/** The bot at the call: (973.5, 66, -1885.5) on the stair's top step, its head in the cage's south opening, facing north-east. */
const START: P = { x: 973.5, y: 66, z: -1885.5 };
/**
 * The mobs about at the call: turn 248's "Entities in sight" and the attack's error before it (the first five: one in the room's
 * north half, one under the stair's west wall, three south 15 to 25 off), and five more where the run heard them ("blaze west ~5,
 * north ~10, north-east ~5", turns 248 and 249) toward the "10 hostiles within 14 blocks" its flight counted 76 s later: one in the
 * room's south half, one more in its north half, two in the hall west of the stair, one in the open east of the corridor.
 */
const MOBS: Array<{ kind: string; at: P }> = [
  { kind: "blaze", at: { x: 976.5, y: 67, z: -1889.5 } },
  { kind: "blaze", at: { x: 971.4, y: 64.2, z: -1885.4 } },
  { kind: "blaze", at: { x: 968.7, y: 66.2, z: -1869.7 } },
  { kind: "blaze", at: { x: 979.2, y: 66.8, z: -1867.4 } },
  { kind: "blaze", at: { x: 981.4, y: 70, z: -1862 } },
  { kind: "blaze", at: { x: 976.5, y: 67.1, z: -1888.4 } },
  { kind: "blaze", at: { x: 972.5, y: 67.1, z: -1890.5 } },
  { kind: "blaze", at: { x: 966.5, y: 66, z: -1880.5 } },
  { kind: "blaze", at: { x: 968.5, y: 65, z: -1888.5 } },
  { kind: "blaze", at: { x: 977.5, y: 66, z: -1872.5 } }
];

/** The run's programs (turns 249 and 250), word for word but the minutes. */
const cage = (minutes: number): string => `const r=await mc.blazeCage({spawner:{x:974,y:67,z:-1889},rods:7,minutes:${minutes}}); log(r); return r;`;

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

before(async () => {
  arena = await openArena("Blaze15h");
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

/** The knob of the round, set for a rep (on: the fix, off: the line 20e3637f). */
/** BLAZE15H_ON: the knob's fields the "on" arm sets (default both: "fire,centre"); the "off" arm sets none. */
const ON_FIELDS = (process.env.BLAZE15H_ON ?? "fire,centre").split(",").map((f) => f.trim());
function KNOB_SET(on: boolean): void {
  cageWalkKnobs.punchFire = on && ON_FIELDS.includes("fire");
  cageWalkKnobs.placeCentred = on && ON_FIELDS.includes("centre");
}
function KNOB_RESET(): void {
  cageWalkKnobs.punchFire = true;
  cageWalkKnobs.placeCentred = true;
}

/** Every mob, item and projectile of the box and round it. */
async function clearBox(): Promise<void> {
  const K = readSite(SITE).kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 24},y=${K.y0 - 16},z=${K.z0 - 24},dx=${K.x1 - K.x0 + 48},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 48}]`).catch(() => undefined);
}

/** A block's state as dumpSite.ts writes it. */
function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);
const ownAtDeath = new Set(OWN_AT_DEATH.map((p) => `${p.x},${p.y},${p.z}`));

/** The fixture's cells the world (the client's view) holds otherwise, set (10p's layDiff); the fires and the bot's own blocks of its last 7 s as air. */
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
        const want = fixture.startsWith("minecraft:fire") || ownAtDeath.has(`${x},${y},${z}`) ? "minecraft:air" : fixture;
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
  if (bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z))?.name !== "spawner") throw new Error("no spawner at (974, 67, -1889) in this world");
  await clearBox();
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z15b-s2's kit at the call (turn 248's observation, the hotbar of the trace's record at 220.1 min). */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 14], ["chest", "iron_chestplate", 154], ["legs", "iron_leggings", 139], ["feet", "iron_boots", 109]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 265)}`);
  const hotbar: Array<[number, string]> = [
    [0, worn("wooden_sword", 51)],
    [1, "minecraft:cooked_beef 11"],
    [2, `minecraft:blaze_rod ${RODS_AT_START}`],
    [3, "minecraft:crafting_table"],
    [4, worn("stone_sword", 130)],
    [5, worn("stone_pickaxe", 60)],
    [6, "minecraft:cooked_mutton 13"],
    [7, "minecraft:netherrack 62"],
    [8, "minecraft:nether_brick_fence 1"]
  ];
  for (const [slot, item] of hotbar) await arena.cmd(`item replace entity {bot} hotbar.${slot} with ${item}`);
  await arena.cmd(`give {bot} ${worn("shield", 336)}`);
  await arena.cmd(`give {bot} ${worn("iron_helmet", 141)}`);
  for (const [item, n] of [["netherrack", 18], ["coal", 16], ["ender_pearl", 16], ["cooked_porkchop", 15], ["feather", 9], ["flint", 9], ["arrow", 8], ["spruce_planks", 6], ["basalt", 5], ["blackstone", 4], ["gold_nugget", 4], ["oak_door", 3], ["spruce_boat", 2], ["white_wool", 2], ["iron_ingot", 1], ["oak_planks", 1], ["quartz", 1], ["soul_soil", 1], ["warped_roots", 1], ["water_bucket", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket") && bot.inventory.items().some((i) => i.name === "stone_sword"), "the run's kit", 10000);
  bot.setQuickBarSlot(5);
  await readyShield(bot).catch(() => false);
}

async function fullHealth(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
}

async function summon(kind: string, p: P, name: string): Promise<void> {
  const out = await summonArmed(nether, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

const CAGE_BLOCK_NAMES = ["cobblestone", "cobbled_deepslate", "blackstone", "nether_bricks", "stone", "deepslate", "andesite", "diorite", "granite", "tuff", "basalt", "polished_basalt", "polished_blackstone", "netherrack", "soul_soil", "dirt"];
const blocksCarried = (): number => arena.bot.inventory.items().filter((i) => CAGE_BLOCK_NAMES.includes(i.name)).reduce((n, i) => n + i.count, 0);
const meals = (): number => roundMeals(countMeals(countInventory(arena.bot.inventory.slots)));
const carried = (name: string): number => arena.bot.inventory.items().filter((i) => i.name === name).reduce((n, i) => n + i.count, 0);

interface Outcome {
  died: boolean;
  by: string;
  end: number;
  lowest: number;
  rods: number;
  seventh: string;
  firstEnd: string;
  builds: string[];
  closed: number;
  farmed: string[];
  emergencies: number;
  flights: number;
  mealsEaten: number;
  calls: string[];
  notes: string[];
  started: string[];
  where: string;
  track: string[];
  seconds: number;
  fireballsUp: number;
  fireballsDown: number;
  punches: number;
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
  await nether(`tp {bot} ${START.x} ${START.y} ${START.z} -135 -11`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(START.x, START.y, START.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  await clearBox();
  await fullHealth();
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await arena.cmd("effect clear {bot} minecraft:fire_resistance");
  if (MOBS_ON) await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:16s}`);
  await eventually(() => !Object.values(bot.entities).some((e) => e !== bot.entity && e.name === "blaze"), "the box's mobs gone at the client", 5000).catch(() => undefined);
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const track: string[] = [];
  const calls: string[] = [];
  const notes: string[] = [];
  const builds: string[] = [];
  const farmed: string[] = [];
  let closed = 0;
  let emergencies = 0;
  let flights = 0;
  let lowest = bot.health;
  let fireballsUp = 0;
  let fireballsDown = 0;
  let punches = 0;
  let rods = RODS_AT_START;
  let seventh = "none";
  let by = "";
  let firstEnd = "";
  const mealsAtStart = meals();
  const deathsBefore = deaths;
  let over = false;
  const where = (): string => fmt(bot.entity.position);
  const doing = (): string => arena.body.reflexes.reacting ?? (arena.body.busy ? `program${arena.body.activity.fighting ? " fighting" : ""}` : "-");
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec().toFixed(1)} ${d.name} h${r1(bot.health)}: ${d.why.slice(0, 120)}`);
    if (d.name === "flee" || d.name === "flee_group") flights += 1;
    log(`${sec().toFixed(2)} START ${d.name} at ${where()} h${r1(bot.health)}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => log(`${sec().toFixed(2)} END ${d.name} at ${where()} h${r1(bot.health)}: ${String(d.outcome ?? "")}`);
  const onCage = (what: unknown): void => {
    const text = typeof what === "string" ? what : JSON.stringify(what);
    if (notes.length < 40) notes.push(`${sec().toFixed(1)} ${text.slice(0, 200)}`);
    if (/built: /.test(text)) {
      builds.push(`${sec().toFixed(1)} ${text.replace(/^\d+ s: /, "").slice(0, 200)}`);
      if (/, closed/.test(text)) closed += 1;
    }
    if (/farmed: /.test(text)) farmed.push(`${sec().toFixed(1)} ${text.replace(/^\d+ s: /, "").slice(0, 200)}`);
    if (/emergency/.test(text)) emergencies += 1;
    log(`${sec().toFixed(2)} CAGE ${text}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    if (deaths === deathsBefore) {
      rods = Math.max(rods, carried("blaze_rod"));
      if (rods >= 7 && seventh === "none") seventh = `${sec().toFixed(1)} s`;
    }
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    const up = bot.usingHeldItem;
    if (type === "fireball") {
      if (up) fireballsUp += 1;
      else fireballsDown += 1;
      log(`${sec().toFixed(2)} FIREBALL shield ${up ? "up" : "down"} at ${where()} h${r1(bot.health)} ${doing()}`);
    } else if (type === "mob_attack" && cause?.name === "blaze") {
      punches += 1;
      log(`${sec().toFixed(2)} PUNCH shield ${up ? "up" : "down"} at ${where()} h${r1(bot.health)} ${doing()}`);
    } else if (type !== "on_fire" && type !== "in_fire") log(`${sec().toFixed(2)} HURT ${type} h${r1(bot.health)} ${cause?.name ?? ""} ${doing()}`);
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava|withered|fire|crisp/.test(text)) by = text;
  };
  const onPath = (r: { status?: string; path?: unknown[] }): void => log(`${sec().toFixed(2)} PATH ${r.status ?? "?"} ${Array.isArray(r.path) ? r.path.length : "?"} at ${where()}`);
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    const e = bot.entity;
    if (!logFile || !e?.position || bot.health <= 0 || ticks % 10 !== 0) return;
    const mobs = Object.values(bot.entities)
      .filter((m) => m !== e && m.name === "blaze" && m.position && m.position.distanceTo(e.position) <= 16)
      .map((m) => `B${m.id}:${r1(m.position.distanceTo(e.position))}`)
      .join(" ");
    if (STEP_PROBE && ticks % 20 === 0 && Math.floor(e.position.y + 0.2) === 66 && Math.floor(e.position.z) === -1886 && arena.body.busy) {
      // 15h's probe: at the stair's top step under a program, the pathfinder's moves from there and the way's cells.
      const m = bot.pathfinder.movements as unknown as { getNeighbors(n: unknown): Array<{ x: number; y: number; z: number; cost: number }>; exclusionAreasStep: Array<(b: unknown) => number>; clearCollisionIndex?: () => void; updateCollisionIndex?: () => void; calculateEntityIntersections?: () => void };
      const node = { x: Math.floor(e.position.x), y: 66, z: -1886, remainingBlocks: 0 };
      let moves = "?";
      try {
        m.calculateEntityIntersections?.();
        moves = m.getNeighbors(node).map((n) => `${n.x},${n.y},${n.z}:${Math.round(n.cost)}`).join(" ");
      } catch (error) {
        moves = `threw ${String(error).slice(0, 80)}`;
      }
      const cells = [[973, 67, -1887], [973, 68, -1887], [973, 67, -1886], [973, 68, -1886], [973, 69, -1886], [972, 67, -1885], [974, 66, -1886]].map(([x, y, z]) => {
        const b = bot.blockAt(new Vec3(x, y, z));
        const step = m.exclusionAreasStep.map((f) => f(b)).reduce((a, c) => a + c, 0);
        return `${x},${y},${z}=${b?.name ?? "?"}${step ? `(step ${Math.round(step)})` : ""}`;
      });
      const near = Object.values(bot.entities).filter((m2) => m2 !== e && m2.name === "blaze" && m2.position && m2.position.distanceTo(e.position) <= 4).map((m2) => `B${m2.id}@${fmt(m2.position)}`);
      const fires: string[] = [];
      for (let x = 970; x <= 977; x++) for (let y = 65; y <= 69; y++) for (let z = -1891; z <= -1883; z++) if (/fire/.test(bot.blockAt(new Vec3(x, y, z))?.name ?? "")) fires.push(`${x},${y},${z}`);
      log(`${sec().toFixed(2)} STEP moves [${moves}] cells ${cells.join(" ")} fires ${fires.join(" ") || "none"} near ${near.join(" ")}`);
    }
    log(`${sec().toFixed(2)} T ${fmt(e.position)} h${r1(bot.health)} f${bot.food}${onFire(e) ? " ALIGHT" : ""} ${bot.usingHeldItem ? "USE" : ""} hand ${bot.heldItem?.name ?? "-"} blocks ${blocksCarried()} ${doing()} | ${mobs}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("blaze_cage" as never, onCage as never);
  bot.on("path_update" as never, onPath as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  log(`==== ${TREE} knob ${knob} rep ${rep} at ${where()} health ${r1(bot.health)} food ${bot.food} meals ${mealsAtStart} blocks ${blocksCarried()}`);
  let doorFire: ReturnType<typeof setInterval> | null = null;
  const inRoomNow = (): boolean => Math.floor(bot.entity.position.y + 0.2) === 67 && Math.floor(bot.entity.position.z) <= -1887;
  if (DOOR_FIRE) {
    const light = async (): Promise<void> => {
      if (over || inRoomNow() || bot.blockAt(new Vec3(DOOR.x, DOOR.y, DOOR.z))?.name !== "air") return;
      await nether(`setblock ${DOOR.x} ${DOOR.y} ${DOOR.z} minecraft:fire`).catch(() => undefined);
    };
    await light();
    doorFire = setInterval(() => void light(), 2000);
  }
  if (MOBS_ON) {
    for (const [i, m] of MOBS.entries()) await summon(m.kind, m.at, `M${i}`);
    await eventually(() => Object.values(bot.entities).filter((m) => m.name === "blaze").length >= MOBS.length - 1, "the mobs at the client", 5000).catch(() => undefined);
    await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {Delay:0s}`).catch(() => undefined);
  }
  arena.body.reflexes.start();
  if (LEAD_MS > 0 && MOBS_ON) {
    await sleep(LEAD_MS);
    log(`${sec().toFixed(2)} LEAD over at ${where()} h${r1(bot.health)}${onFire(bot.entity) ? " ALIGHT" : ""}, blazes within 16: ${Object.values(bot.entities).filter((m) => m.name === "blaze" && m.position && m.position.distanceTo(bot.entity.position) <= 16).length}`);
  }
  const model = (async (): Promise<void> => {
    let minutes = 3;
    while (!over && deaths === deathsBefore && carried("blaze_rod") < 7) {
      const from = sec();
      const result = (await arena.body.runProgram(cage(minutes), { timeoutMs: 600_000, standstill: true }).catch((error: unknown) => ({ status: "threw", error: String(error) }))) as unknown as { status?: string; error?: unknown; value?: unknown };
      const took = sec() - from;
      const why = result.error === undefined ? "" : `: ${(typeof result.error === "string" ? result.error : JSON.stringify(result.error)).slice(0, 140)}`;
      const v = (result.value ?? {}) as { stoppedBecause?: string; why?: string; rods?: number; ready?: boolean; fended?: unknown; seconds?: number };
      const value = result.value === undefined ? "" : ` ${v.stoppedBecause ?? "?"}${v.why ? `: ${v.why.slice(0, 160)}` : ""} (rods ${v.rods ?? "?"}${v.fended ? `, fended ${JSON.stringify(v.fended)}` : ""})`;
      const text = `${from.toFixed(1)} cage(${minutes}) ${took.toFixed(1)} s ${result.status ?? "?"}${why}${value} h${r1(bot.health)}`;
      calls.push(text);
      if (!firstEnd) firstEnd = `${took.toFixed(1)} s ${result.status ?? "?"}${why}${value}`;
      log(`${sec().toFixed(2)} PROGRAM ${text}`);
      minutes = 7;
      if (over || deaths !== deathsBefore || !MOBS_ON) break;
      await sleep(GAP_MS);
    }
  })();
  let lastTrack = 0;
  let modelDone = false;
  void model.then(() => {
    modelDone = true;
  });
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore && !modelDone) {
      if (seventh === "none" && deaths === deathsBefore && carried("blaze_rod") >= 7) seventh = `${sec().toFixed(1)} s`;
      if (Date.now() - lastTrack >= 5000 && track.length < 90) {
        lastTrack = Date.now();
        track.push(`${sec().toFixed(0)} ${where()} h${r1(bot.health)}${onFire(bot.entity) ? "*" : ""} b${blocksCarried()} ${doing()}`);
      }
      await sleep(100);
    }
  } finally {
    over = true;
    if (doorFire) clearInterval(doorFire);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("blaze_cage" as never, onCage as never);
    bot.removeListener("path_update" as never, onPath as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
    bot._client.removeListener("damage_event", onDamage);
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const at = fmt(bot.entity.position);
  const end = died ? 0 : r1(bot.health);
  const mealsEaten = died ? -1 : r1(mealsAtStart - meals());
  if (!died) rods = Math.max(rods, carried("blaze_rod"));
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:0s}`).catch(() => undefined);
  await clearBox();
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, end, lowest: died ? 0 : r1(lowest), rods: rods - RODS_AT_START, seventh, firstEnd, builds, closed, farmed, emergencies, flights, mealsEaten, calls, notes, started, where: at, track, seconds: r1(seconds), fireballsUp, fireballsDown, punches };
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const knob of KNOBS as Array<"on" | "off">) {
    test(`15h knob ${knob} rep ${rep}: the model's mc.blazeCage from the stair's top step under z15b-s2's open cage`, { timeout: CASE_MS + 300_000 }, async (t) => {
      const o = await runCase(knob, rep);
      const line = `MEASURE ${TAG} ${TREE} ${SETUP} knob ${knob} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, rods got ${o.rods}, 7th ${o.seventh}, first call ${o.firstEnd}, closed ${o.closed} of ${o.builds.length} builds, emergencies ${o.emergencies}, flights ${o.flights}, meals eaten ${o.mealsEaten}, fireballs up ${o.fireballsUp} down ${o.fireballsDown}, punches ${o.punches}, calls ${o.calls.length}, ${o.seconds} s, at ${o.where}`;
      for (const l of [line, `  builds: ${o.builds.join(" | ")}`, `  farmed: ${o.farmed.join(" | ")}`, `  calls: ${o.calls.join(" | ")}`, `  notes: ${o.notes.join(" | ")}`, `  started: ${o.started.join(" | ")}`, `  track: ${o.track.join("; ")}`]) {
        t.diagnostic(l);
        console.log(l);
        log(l);
      }
    });
  }
}
