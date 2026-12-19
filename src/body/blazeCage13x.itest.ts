// Round 13x on the server (docs/phases/13x.md): z13f-s6 (the line df303ec1, server 6, 215.1 min, "EvalBot was burned to a
// crisp while fighting Blaze" in the Nether at (-1173, 58, 1990)). Its death began 8 minutes earlier at its fortress's blaze
// spawner (-1184, 60, 2011), a monster throne at the east end of a corridor on pillars over the void (the corridor's floor
// y 56, a stair of three steps up east onto the spawner's floor y 59, fences round it). The model's first
// `mc.blazeCage({spawner:{x:-1184,y:60,z:2011},rods:7,minutes:7})` (turn 357, 12405.6 s of the run) from the north-south
// corridor 15 off the spawner, the iron sword at 3 uses of 250 and a fresh stone sword: 2 s in the iron sword broke in the
// fend on the way in, and the call ended after 12.3 s, "could not get near: no way to the spawner: no iron_sword in the
// inventory", with 19 meals, health 20 and 127 netherrack. The model took it for "blazeCage requires iron_sword", fought by
// hand for 8 minutes (1 rod, 14 meals eaten), the next call was refused on the meals and the walk out for food was its death.
//
// The place is the fixture 13x-z13f-s6-spawner (server 6's region files at the death, read by regionSite.ts), laid in place
// before each rep (10p's layDiff), the fires as air, the bot's own blocks at the death (its break-off walls in the corridor
// and on the throne, a cobblestone beside the spawner, three netherrack in the corridor of the way out) air again. Its
// spawner is the world's own, live (vanilla's RequiredPlayerRange 16). Natural spawning off, easy, vanilla perception, the
// End run's mode on (as in the run).
// The run's kit at the call (turn 356's observation): iron armour and the golden helmet as worn, the iron sword at 3 uses,
// the stone sword at 131, three shields (195 in the off hand), 127 netherrack, 10 bread, 8 cooked rabbit, 1 cooked chicken,
// no bow. Health 20, food 20. The mobs about (turn 356's sight and the call's end): two wither skeletons 13 and 16 north in
// the corridor behind the bot, a blaze on the throne beside the spawner, one more over it; the spawner spawns the rest.
// The model's program word for word (timeout_seconds 600), once: in the run the model never called it again after the
// refusal (BLAZE13X_AGAIN=1: again 3 s after it returns, the model's rhythm, until the rep's time is up).
// The knob: cageWeaponKnobs.rechoose (off: df303ec1's line). BLAZE13X_KNOBS the order of a pair (default "off,on"),
// BLAZE13X_REPS the pairs (default 1), BLAZE13X_MS a rep's time (default 600 s), BLAZE13X_MINUTES the program's minutes
// (default the run's 7), BLAZE13X_LOG a file for the event log, BLAZE13X_TREE a tree's name for the MEASURE line,
// BLAZE13X_AUDIT=1 every cell the lay sets, logged. BLAZE13X_IRON the iron sword's uses left (default the run's 3; 250: the control,
// a sword that does not break, the cage at this throne as on any call).
// Measured per rep (one MEASURE line): alive, the health at the end, the lowest, when the iron sword broke and in which of the
// cage's phases, the call's end (its stoppedBecause and why), the builds closed, the rods, the meals eaten, the emergencies,
// the flights.
// Run with: npx tsx tools/coordinator/lockrun.ts 9 "13x drill" --limit 90 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/blazeCage13x.itest.ts
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { cageWeaponKnobs } from "./blazeCage";
import { walledCells } from "./breakOff";
import { setEndRun } from "./bowLock";
import { cagePhase } from "./cagePhase";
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
import { armed, summonArmed } from "./testing/spawnHand";

const KNOBS = (process.env.BLAZE13X_KNOBS ?? "off,on").split(",").map((s) => s.trim()).filter((s) => s === "on" || s === "off");
const REPS = Math.max(1, Number(process.env.BLAZE13X_REPS ?? 1));
const CASE_MS = Number(process.env.BLAZE13X_MS ?? 600_000);
const MINUTES = Number(process.env.BLAZE13X_MINUTES ?? 7);
const IRON = Math.max(1, Math.min(250, Number(process.env.BLAZE13X_IRON ?? 3)));
const AGAIN = process.env.BLAZE13X_AGAIN === "1";
const AUDIT = process.env.BLAZE13X_AUDIT === "1";
const LOG = process.env.BLAZE13X_LOG ?? "";
const TREE = process.env.BLAZE13X_TREE ?? "";
const SITE = "13x-z13f-s6-spawner";
const TAG = "b13x";
const MODEL_TURN_MS = 3000;
const SPAWNER = { x: -1184, y: 60, z: 2011 };

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

/**
 * The bot's own blocks at the death, air again (the place at the call, 8 minutes before): the break-off's walls in the
 * north-south corridor at (-1199, 57, 2006) and the block it jumped onto their east top; those on the throne at (-1182, 60,
 * 2011); the cobblestone beside the spawner (the call's kit carried 1, the death's none); three netherrack in the east-west
 * corridor of the way out.
 */
const OWN_AT_DEATH: P[] = [
  { x: -1199, y: 57, z: 2005 },
  { x: -1199, y: 58, z: 2005 },
  { x: -1198, y: 57, z: 2006 },
  { x: -1198, y: 58, z: 2006 },
  { x: -1198, y: 59, z: 2006 },
  { x: -1199, y: 59, z: 2006 },
  { x: -1199, y: 57, z: 2007 },
  { x: -1199, y: 58, z: 2007 },
  { x: -1182, y: 60, z: 2009 },
  { x: -1182, y: 60, z: 2012 },
  { x: -1183, y: 61, z: 2011 },
  { x: -1182, y: 61, z: 2012 },
  { x: -1182, y: 62, z: 2011 },
  { x: -1183, y: 60, z: 2011 },
  { x: -1178, y: 57, z: 1992 },
  { x: -1176, y: 57, z: 1992 },
  { x: -1176, y: 58, z: 1992 }
];
/** The bot at the call: (-1197.2, 58.2, 2006.6) in a jump in the north-south corridor (its floor y 56), facing east. */
const START: P = { x: -1197.5, y: 57, z: 2006.5 };
/** The mobs about at the call (turn 356's "Entities in sight" and the call's end: blaze #40511 at (-1186.9, 59, 2011)). */
const MOBS: Array<{ kind: string; at: P }> = [
  { kind: "wither_skeleton", at: { x: -1199.5, y: 57, z: 1994.5 } },
  { kind: "wither_skeleton", at: { x: -1200.5, y: 57, z: 1991.5 } },
  { kind: "blaze", at: { x: -1186.5, y: 59.2, z: 2011.5 } },
  { kind: "blaze", at: { x: -1183.5, y: 63.2, z: 2010.5 } }
];

/** The run's program (turn 357), word for word (the minutes BLAZE13X_MINUTES). */
const CAGE = `const r=await mc.blazeCage({spawner:{x:-1184,y:60,z:2011},rods:7,minutes:${MINUTES}});
log(r.ready,r.height,r.built,r.killed,r.rods,r.stoppedBecause,r.why,r.next);
return r;`;

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

before(async () => {
  arena = await openArena("Blaze13x");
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
  cageWeaponKnobs.rechoose = true;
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

/** The fixture's cells the world (the client's view) holds otherwise, set (10p's layDiff); the fires and the bot's own blocks at the death as air. */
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
        // The spawner is the world's own (its range kept): never set. A fence's arms are its neighbours' (the death's own blocks
        // beside two of the throne's fences): the world's kept.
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
    const n = await layDiff(site, left, AUDIT && pass === 0 ? 400 : 12);
    if (AUDIT && pass === 0) log(`AUDIT the first pass sets ${n} cells: ${left.join(" | ")}`);
    passes.push(n);
    set += n;
    if (n === 0) break;
    await sleep(3000);
  }
  log(`laid in ${((Date.now() - t) / 1000).toFixed(1)} s: ${set} cells set (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.slice(0, 12).join(" | ")}` : ""}`);
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  if (bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z))?.name !== "spawner") throw new Error("no spawner at (-1184, 60, 2011) in this world");
  await clearBox();
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z13f-s6's kit at the call (turn 356's observation, 12404 s of the run), the stone sword's slot and the iron sword's as there. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 71], ["chest", "iron_chestplate", 127], ["legs", "iron_leggings", 112], ["feet", "iron_boots", 82]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 195)}`);
  // The run's hotbar at the call: the table, the pickaxe, the iron sword, the rabbit, the cobblestone, netherrack twice, the stone sword, the bread.
  const hotbar: Array<[number, string]> = [
    [0, "minecraft:crafting_table"],
    [1, worn("wooden_pickaxe", 24)],
    [2, worn("iron_sword", IRON)],
    [3, "minecraft:cooked_rabbit 8"],
    [4, "minecraft:cobblestone 1"],
    [5, "minecraft:netherrack 64"],
    [6, "minecraft:netherrack 63"],
    [7, worn("stone_sword", 131)],
    [8, "minecraft:bread 10"]
  ];
  for (const [slot, item] of hotbar) await arena.cmd(`item replace entity {bot} hotbar.${slot} with ${item}`);
  await arena.cmd(`give {bot} ${worn("shield", 336)}`);
  await arena.cmd(`give {bot} ${worn("shield", 336)}`);
  await arena.cmd(`give {bot} ${worn("flint_and_steel", 62)}`);
  for (const [item, n] of [["coal", 19], ["gravel", 16], ["arrow", 8], ["gold_nugget", 4], ["bone", 3], ["nether_bricks", 3], ["oak_door", 3], ["oak_planks", 3], ["flint", 2], ["oak_boat", 2], ["quartz", 2], ["soul_sand", 2], ["stick", 2], ["cooked_chicken", 1], ["feather", 1], ["furnace", 1], ["iron_helmet", 1], ["oak_log", 1], ["soul_soil", 1], ["string", 1], ["water_bucket", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket") && bot.inventory.items().some((i) => i.name === "iron_sword"), "the run's kit", 10000);
  bot.setQuickBarSlot(3);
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
  // bows1 (docs/phases/bows1.md): the wither skeletons with their stone swords (a /summon with NBT gives none: they struck bare-handed before).
  const out = await summonArmed(nether, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} ${armed(kind, `{PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"]}`)}`);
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
  broke: string;
  firstEnd: string;
  builds: string[];
  closed: number;
  farmed: string[];
  emergencies: number;
  flights: number;
  rods: number;
  mealsEaten: number;
  blocks: number;
  calls: string[];
  notes: string[];
  started: string[];
  where: string;
  track: string[];
  seconds: number;
  fireballs: number;
  punches: number;
}

async function runCase(knob: "on" | "off", rep: number): Promise<Outcome> {
  const bot = arena.bot;
  cageWeaponKnobs.rechoose = knob === "on";
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  await layPlace();
  await runKit();
  await nether(`tp {bot} ${START.x} ${START.y} ${START.z} -90 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(START.x, START.y, START.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  await clearBox();
  await fullHealth();
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await arena.cmd("effect clear {bot} minecraft:fire_resistance");
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:16s}`);
  await eventually(() => !Object.values(bot.entities).some((e) => e !== bot.entity && (e.name === "blaze" || e.name === "wither_skeleton")), "the box's mobs gone at the client", 5000).catch(() => undefined);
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
  let fireballs = 0;
  let punches = 0;
  let rods = 0;
  let by = "";
  let broke = "not broken";
  let firstEnd = "";
  const mealsAtStart = meals();
  const deathsBefore = deaths;
  let over = false;
  const where = (): string => fmt(bot.entity.position);
  const doing = (): string => arena.body.reflexes.reacting ?? (arena.body.busy ? `program${arena.body.activity.fighting ? " fighting" : ""}` : "-");
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec().toFixed(1)} ${d.name} h${r1(bot.health)}: ${d.why.slice(0, 140)}`);
    if (d.name === "flee_group") flights += 1;
    log(`${sec().toFixed(2)} START ${d.name} at ${where()} h${r1(bot.health)}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => log(`${sec().toFixed(2)} END ${d.name} at ${where()} h${r1(bot.health)}: ${String(d.outcome ?? "")}`);
  const onWalls = (what: unknown): void => log(`${sec().toFixed(2)} WALLS ${typeof what === "string" ? what : JSON.stringify(what)}`);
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
    if (deaths === deathsBefore) rods = Math.max(rods, carried("blaze_rod"));
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    const up = bot.usingHeldItem;
    if (type === "fireball") {
      fireballs += 1;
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
  let ticks = 0;
  let hadSword = true;
  const onTick = (): void => {
    ticks += 1;
    const e = bot.entity;
    if (hadSword && deaths === deathsBefore && bot.health > 0 && carried("iron_sword") === 0) {
      hadSword = false;
      const phase = cagePhase(bot)?.phase ?? "none";
      broke = `${sec().toFixed(1)} s (cage phase ${phase}${arena.body.busy ? "" : ", no program"})`;
      log(`${sec().toFixed(2)} SWORD the iron sword broke, cage phase ${phase}, holding ${bot.heldItem?.name ?? "nothing"}, at ${where()} h${r1(bot.health)}`);
    }
    if (!logFile || !e?.position || bot.health <= 0 || ticks % 10 !== 0) return;
    const mobs = Object.values(bot.entities)
      .filter((m) => m !== e && (m.name === "blaze" || m.name === "wither_skeleton") && m.position && m.position.distanceTo(e.position) <= 16)
      .map((m) => `${m.name === "blaze" ? "B" : "W"}${m.id}:${r1(m.position.distanceTo(e.position))}`)
      .join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} h${r1(bot.health)} f${bot.food}${onFire(e) ? " ALIGHT" : ""} ${bot.usingHeldItem ? "USE" : ""} hand ${bot.heldItem?.name ?? "-"} blocks ${blocksCarried()} ${doing()} | ${mobs}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("walls" as never, onWalls as never);
  bot.on("blaze_cage" as never, onCage as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  log(`==== ${TREE} knob ${knob} iron ${IRON} rep ${rep} at ${where()} health ${r1(bot.health)} food ${bot.food} meals ${mealsAtStart} blocks ${blocksCarried()}`);
  for (const [i, m] of MOBS.entries()) await summon(m.kind, m.at, `M${i}`);
  await eventually(() => Object.values(bot.entities).filter((m) => m.name === "blaze" || m.name === "wither_skeleton").length >= MOBS.length, "the mobs at the client", 5000).catch(() => undefined);
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      const from = sec();
      const result = (await arena.body.runProgram(CAGE, { timeoutMs: 600_000, standstill: true }).catch((error: unknown) => ({ status: "threw", error: String(error) }))) as unknown as { status?: string; error?: unknown; value?: unknown };
      const took = sec() - from;
      const why = result.error === undefined ? "" : `: ${(typeof result.error === "string" ? result.error : JSON.stringify(result.error)).slice(0, 140)}`;
      const v = (result.value ?? {}) as { stoppedBecause?: string; why?: string; rods?: number; ready?: boolean };
      const value = result.value === undefined ? "" : ` ${v.stoppedBecause ?? "?"}${v.why ? `: ${v.why.slice(0, 160)}` : ""} (rods ${v.rods ?? "?"})`;
      const text = `${from.toFixed(1)} cage ${took.toFixed(1)} s ${result.status ?? "?"}${why}${value}`;
      calls.push(text);
      if (!firstEnd) firstEnd = `${took.toFixed(1)} s ${result.status ?? "?"}${why}${value}`;
      log(`${sec().toFixed(2)} PROGRAM ${text}`);
      if (!AGAIN || over || deaths !== deathsBefore) break;
      await sleep(MODEL_TURN_MS);
    }
  })();
  let lastTrack = 0;
  let modelDone = false;
  void model.then(() => {
    modelDone = true;
  });
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore && !modelDone) {
      if (Date.now() - lastTrack >= 5000 && track.length < 60) {
        lastTrack = Date.now();
        track.push(`${sec().toFixed(0)} ${where()} h${r1(bot.health)}${onFire(bot.entity) ? "*" : ""} b${blocksCarried()} ${doing()}`);
      }
      await sleep(100);
    }
  } finally {
    over = true;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("walls" as never, onWalls as never);
    bot.removeListener("blaze_cage" as never, onCage as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
    bot._client.removeListener("damage_event", onDamage);
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const at = fmt(bot.entity.position);
  const end = died ? 0 : r1(bot.health);
  const blocks = blocksCarried();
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
  return { died, by, end, lowest: died ? 0 : r1(lowest), broke, firstEnd, builds, closed, farmed, emergencies, flights, rods, mealsEaten, blocks, calls, notes, started, where: at, track, seconds: r1(seconds), fireballs, punches };
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const knob of KNOBS as Array<"on" | "off">) {
    test(`13x knob ${knob} rep ${rep}: the model's mc.blazeCage at z13f-s6's blaze spawner, the iron sword at 3 uses`, { timeout: CASE_MS + 300_000 }, async (t) => {
      const o = await runCase(knob, rep);
      const line = `MEASURE ${TAG} ${TREE} knob ${knob}${IRON === 3 ? "" : ` iron ${IRON}`} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, sword broke ${o.broke}, first call ${o.firstEnd}, closed ${o.closed} of ${o.builds.length} builds, rods ${o.rods}, meals eaten ${o.mealsEaten}, emergencies ${o.emergencies}, flights ${o.flights}, blocks left ${o.blocks}, fireballs ${o.fireballs}, punches ${o.punches}, calls ${o.calls.length}, ${o.seconds} s, at ${o.where}`;
      for (const l of [line, `  builds: ${o.builds.join(" | ")}`, `  farmed: ${o.farmed.join(" | ")}`, `  calls: ${o.calls.join(" | ")}`, `  notes: ${o.notes.join(" | ")}`, `  started: ${o.started.join(" | ")}`, `  track: ${o.track.join("; ")}`]) {
        t.diagnostic(l);
        console.log(l);
        log(l);
      }
    });
  }
}
