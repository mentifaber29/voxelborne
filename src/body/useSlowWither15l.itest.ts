// Round 15l on the server (docs/phases/15l.md): the pace of an item in use (useSlow.ts) in the fight with two wither skeletons,
// on the real places of round 15f: z15e-s5's fortress walkway (the fixture 15f-z15e-s5-walkway) and z15g-s9's crimson slope
// (15f-z15g-s9-slope). A copy of round 15f's drill (witherPair15f.itest.ts at 939f9a81, its cases, kit, summons, rhythm and
// counts; the history of the cases below is 15f's), its arms the slowdown's: "line" (useSlowKnobs.on false: full pace with
// the shield up, the line) and "slow" (on: a fifth). The owner's condition (2026-12-01): no stand at an edge, no push off one,
// the fight not changed in its kind. Counted besides 15f's: the falls (a drop of more than FALL_DROP from a take-off to its
// landing: a push or a step off a ledge), the steps of the fight's positioning by their words (stepped or walked there, or
// "did not get there"), and the metres moved with the shield up.
//
// Round 15f on the server (docs/phases/15f.md): the pair of wither skeletons at a bot in full iron with a diamond sword and a
// shield on z15e-s5's fortress walkway (the line 20e3637f, server 5, 188.5 min, "withered away while fighting Blaze" at (284,
// 67, -1698)). In the run: the bot walked south along the walkway (findSpawner's leg "to 284,67,-1691"), #35275 came north
// 3.5 off ahead, #35276 9.8 off on the east rail beyond it, a blaze 21.6 off shooting; the defend reflex began at #35275, two
// blows landed with the shield "up", a third, the defend stopped at 12 (fleeAt: withering, two near), a blow with the shield
// down, fight_close killed one, a blow in the gap, the second fight_close's first blow before its shield was up, a fireball,
// the wither and the fire: dead.
//
// The place is the fixture 15f-z15e-s5-walkway (server 5's world copy at the death, read offline by regionSite.ts), laid in
// place by its differences (14u's layDiff), fire as air. The kit: the run's (an iron helmet, chestplate, leggings and boots,
// the shield in the off hand, a diamond sword and an iron sword, an iron pickaxe, netherrack, food); health 20, food 18 and no
// saturation (the run's bar). Natural spawning off, easy, vanilla perception. The model's rhythm: first the run's walk south
// (mc.goTo to the leg's end), then 4 s of the model's turn and a program (mc.wait 6 s), again; the reflexes cut it as they
// would the model's. W15L_BLAZE=1: the run's blaze (summoned with the two).
// Arms (W15L_ARMS, run in turn in each rep, the order turned every other rep): "line" (useSlowKnobs.on false), "slow" (on: the round),
// "slowraw" (on without its steps' time and the jumps' wait: what the pace alone does).
// One MEASURE line a rep: dead, the lowest health, the wither skeletons' blows (the shield down; up but raised under 250 ms,
// the server's block delay; up with the attacker more than 90 degrees off the look; up and in front), blocked, the wither's
// hurts, other hurts, killed, when the last died, the reactions and their ends.
// Cases (W15L_CASES, default "run,flank,pincer,struck,z15g"):
//  - "run": the run's moment: the bot 3 north of where the defend began, walking findSpawner's leg south into them, #35275's
//    and #35276's places at the defend's start (3.5 ahead, 9.8 on the east rail beyond it).
//  - "pincer": what the run came to at its second blow (#35276 at the bot's back, the shield toward #35275): the bot standing
//    where the defend began facing south, #35275's place 3.5 ahead, the second 6 behind it in the crossing to the north.
//  - "struck": the pincer at the run's health after that blow: 14, the wither on (10 s, as a blow gives it).
//  - "flank": both from the south as in the run, the second close behind the first in the walkway's east lane (7.6 off), so that
//    it comes while the first is fought, as the run's did (it came round the bot's east side to its back).
//  - "z15g": the second case, z15g-s9 (the line 20e3637f, server 9, 233.1 min, "withered away" at (-1672, 49, -539)), on its
//    place (the fixture 15f-z15g-s9-slope, server 9's world copy at the death): after the group's flight, at 232.83, the defend
//    began at #35907 3 off above the bot on the crimson slope, #35910 below it; the run's kit (a golden helmet, iron chestplate,
//    leggings and boots, the shield, a golden sword and a wooden one: no pair kit), health 14.5, food 17, no wither left.
// Env: W15L_CASES, W15L_ARMS (default "line,slow"), W15L_REPS (default 1), W15L_MS (a rep's time, default 60 s), W15L_LOG (an event
// and tick log), W15L_STOP (a file whose presence stops before the next rep).
// Run (line against the slowdown): W15L_REPS=4 npx tsx tools/coordinator/lockrun.ts 6 "15l wither pair" -- npx tsx --test
// --test-concurrency=1 --test-force-exit src/body/useSlowWither15l.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { soundName } from "./hearing";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { useSlowKnobs } from "./useSlow";
import { summonArmed } from "./testing/spawnHand";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

const SITE = "15f-z15e-s5-walkway";
/** The run's moment at the defend's start (the observation of the interrupted program): the bot, #35275, #35276, the blaze. */
const RUN = {
  bot: { x: 282.7, y: 67, z: -1698.4 },
  a: { x: 282.5, y: 67, z: -1694.8 },
  b: { x: 285.5, y: 68, z: -1689.1 },
  blaze: { x: 297.3, y: 69.5, z: -1682.6 },
  /** The leg findSpawner walked: "a leg of 15 to 284,67,-1691" from (281, 68, -1701). */
  legEnd: { x: 284, y: 67, z: -1691 }
};
/** "walk": the bot this far north of its place at the defend's start, walking the leg south into them. */
const WALK_BACK = 3;

interface Case {
  name: string;
  bot: P;
  /** The run's walk south (findSpawner's leg) as the first program. */
  walk: boolean;
  a: P;
  b: P;
  /** The health at the start (by magic, through the armour) with the wither on for 10 s, as after a blow; else 20. */
  struck?: number;
  /** With `struck`: the wither not given (default on). */
  noWither?: boolean;
  /** The place's fixture (default z15e-s5's walkway) and the kit ("z15e" default, "z15g"), the food. */
  site?: string;
  kit?: "z15e" | "z15g";
  food?: number;
}
const CASES: Case[] = [
  { name: "run", bot: { ...RUN.bot, z: RUN.bot.z - WALK_BACK }, walk: true, a: RUN.a, b: RUN.b },
  { name: "pincer", bot: RUN.bot, walk: false, a: RUN.a, b: { x: 283.5, y: 67, z: -1704.5 } },
  { name: "struck", bot: RUN.bot, walk: false, a: RUN.a, b: { x: 283.5, y: 67, z: -1704.5 }, struck: 14 },
  { name: "flank", bot: RUN.bot, walk: false, a: RUN.a, b: { x: 284.5, y: 67, z: -1691.0 } },
  { name: "z15g", bot: { x: -1666.5, y: 62, z: -533.5 }, walk: false, a: { x: -1665.5, y: 65, z: -533.5 }, b: { x: -1666.5, y: 60, z: -532.5 }, struck: 14.5, noWither: true, site: "15f-z15g-s9-slope", kit: "z15g", food: 17 }
];
const ONLY = (process.env.W15L_CASES ?? "run,flank,pincer,struck,z15g").split(",").map((s) => s.trim()).filter(Boolean);

const ARMS = (process.env.W15L_ARMS ?? "line,slow").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.W15L_REPS ?? 1));
const CASE_MS = Number(process.env.W15L_MS ?? 60_000);
const BLAZE = process.env.W15L_BLAZE === "1";
const LOG = process.env.W15L_LOG ?? "";
const STOP = process.env.W15L_STOP ?? "";
const TAG = "w15l";
/** A drop from a take-off to its landing deeper than this is a fall (off the walkway, off a ledge of the slope). */
const FALL_DROP = 2.5;
const PROGRAM_MS = 6000;
const MODEL_TURN_MS = 4000;
/** A rep ends this long after the last of the two died. */
const AFTER_ALL_MS = 3000;
/** The server's shield blocks from this long after its raise (the shield's block delay of 5 ticks). */
const BLOCK_DELAY_MS = 250;

/** 15l's arms: "line" the slowdown off (full pace with an item in use), "slow" on (the round), "slowraw" on without its steps' time. */
function setArm(arm: string): void {
  if (arm !== "line" && arm !== "slow" && arm !== "slowraw") throw new Error(`no arm ${arm} (line, slow, slowraw)`);
  useSlowKnobs.on = arm !== "line";
  useSlowKnobs.steps = arm !== "slowraw";
  useSlowKnobs.jumps = arm !== "slowraw";
}
const knobs = useSlowKnobs;

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;
const laid = new Set<string>();

before(async () => {
  arena = await openArena("Wither15l");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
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
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  Object.assign(useSlowKnobs, { on: true, steps: true, jumps: true });
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  for (const name of laid) {
    await clearBox(readSite(name)).catch(() => undefined);
    await unloadSite(nether, readSite(name)).catch(() => undefined);
  }
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob and item of the box and round it (the run's own blazes and skeletons are still in this world). */
async function clearBox(site: SiteFixture): Promise<void> {
  const K = site.kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 32},y=${K.y0 - 24},z=${K.z0 - 32},dx=${K.x1 - K.x0 + 64},dy=${K.y1 - K.y0 + 48},dz=${K.z1 - K.z0 + 64}]`).catch(() => undefined);
}

function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);
const vineOf = (s: string): string | null => (/^minecraft:(weeping|twisting)_vines/.test(s) ? s.replace(/_plant/, "").replace(/\[.*$/, "") : null);
const fireOf = (s: string): boolean => /^minecraft:(soul_)?fire/.test(s);

/** The fixture's cells the client sees otherwise, set (solids first, liquids last): 14u's layDiff. */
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
      for (let k = 0; k < length; k++) {
        const x = K.x0 + dx + k;
        const raw = site.palette[i];
        const want = fireOf(raw) ? "minecraft:air" : raw;
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : vineOf(want) ? vineOf(want) === vineOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air") || (want === "minecraft:cave_air" && have === "minecraft:air");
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
  let n = 0;
  for (const cmd of [...solids, ...liquids]) {
    await nether(cmd);
    if (++n % 400 === 0) await new Promise((r) => setImmediate(r));
  }
  return cells;
}

/** The place laid in place (the bot on the Nether's roof over it meanwhile, its chunks at the client). */
async function layPlace(name: string): Promise<void> {
  const bot = arena.bot;
  const site = readSite(name);
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  laid.add(name);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127 && Math.abs(bot.entity.position.x - cx - 0.5) < 2, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the site at the client", 60000);
  const t = Date.now();
  const passes: number[] = [];
  let left: string[] = [];
  for (let pass = 0; pass < 6; pass++) {
    left = [];
    const n = await layDiff(site, left);
    passes.push(n);
    if (n === 0) break;
    await sleep(2000);
  }
  log(`laid ${site.name} in ${((Date.now() - t) / 1000).toFixed(1)} s (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.join(" | ")}` : ""}`);
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  await clearBox(site);
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** The run's kit at 188.3 (its observation: the pieces' uses left), netherrack in the hand as in the run's walk. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "iron_helmet", 125], ["chest", "iron_chestplate", 200], ["legs", "iron_leggings", 185], ["feet", "iron_boots", 155]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 255)}`);
  const hotbar: Array<[string, number, number?]> = [["diamond_sword", 1, 1534], ["netherrack", 36], ["iron_pickaxe", 1, 233], ["cooked_porkchop", 8], ["iron_sword", 1, 81], ["spruce_planks", 24], ["cooked_beef", 5], ["water_bucket", 1], ["cobbled_deepslate", 8]];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(hotbar[i][0], hotbar[i][2])} ${hotbar[i][1]}`);
  for (const [item, n] of [["cooked_mutton", 5], ["oak_log", 5], ["coal", 6], ["string", 4], ["arrow", 20], ["bow", 1], ["crafting_table", 1], ["stone_pickaxe", 1], ["spruce_door", 3]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the kit", 10000);
  bot.setQuickBarSlot(1);
  await readyShield(bot).catch(() => false);
}

/** z15g-s9's kit at 232.8 (its observation: the pieces' uses left), the wooden pickaxe in the hand. */
async function kitZ15g(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 48], ["chest", "iron_chestplate", 130], ["legs", "iron_leggings", 115], ["feet", "iron_boots", 85]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with minecraft:shield`);
  const hotbar: Array<[string, number, number?]> = [["wooden_pickaxe", 1], ["golden_sword", 1, 30], ["wooden_sword", 1], ["netherrack", 64], ["cooked_mutton", 21], ["cooked_beef", 8], ["water_bucket", 1], ["netherrack", 64], ["gravel", 16]];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(hotbar[i][0], hotbar[i][2])} ${hotbar[i][1]}`);
  for (const [item, n] of [["ender_pearl", 4], ["blaze_rod", 3], ["oak_door", 3], ["spruce_boat", 2], ["iron_helmet", 1], ["flint_and_steel", 1], ["gold_ingot", 2]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the kit", 10000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

/**
 * A wither skeleton as the fortress makes one: its stone sword, and the attack's base of 4 its spawn sets (the game's
 * setup at a natural spawn; a summon with data skips it and keeps the monsters' 2: 15f's probe, "Attack Damage ... is 2.0", its blows 1.9
 * through the iron as against the run's 2.5).
 */
async function summon(kind: string, p: P, name: string): Promise<void> {
  const gear = kind === "wither_skeleton" ? `,equipment:{mainhand:{id:"minecraft:stone_sword",count:1}},attributes:[{id:"minecraft:attack_damage",base:4.0}]` : "";
  const out = await summonArmed(nether, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"]${gear}}`);
  assert.match(out, /Summoned/, out);
}

/** The registry's damage types in id order (12x's list). */
const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

const withers = (): Array<{ id: number; position: Vec3 }> =>
  Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && e.name === "wither_skeleton" && e.position && e.isValid !== false && (e as { health?: number }).health !== 0) as Array<{ id: number; position: Vec3 }>;

/** The angle in degrees between the bot's look across (mineflayer's yaw: the look (-sin, -cos)) and the way to `p`. */
function offLook(p: P): number {
  const e = arena.bot.entity;
  const dx = p.x - e.position.x;
  const dz = p.z - e.position.z;
  const len = Math.hypot(dx, dz) || 1;
  const dot = (-Math.sin(e.yaw) * dx - Math.cos(e.yaw) * dz) / len;
  return Math.round((Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI);
}

interface Outcome {
  case: string;
  arm: string;
  blaze: boolean;
  died: boolean;
  by: string;
  lowest: number;
  blows: { down: number; early: number; behind: number; front: number };
  blowLines: string[];
  /**
   * Every fall of the health that is no wither tick (1 while withering) nor another hurt's: a blow, also one the server sent no
   * damage event for (within 10 ticks of a hurt the next lands as its difference), by the shield as the body had it.
   */
  drops: { down: number; up: number; lost: number };
  blocked: number;
  witherHurts: number;
  other: string[];
  killed: number;
  allAt: number;
  strikes: number;
  /** 15f `front`: the steps to the pair's stand. */
  stands: number;
  /** 15l: falls (drops deeper than FALL_DROP), the deepest drop, the positioning steps there and short, metres with the shield up. */
  falls: number;
  deepest: number;
  steps: { there: number; short: number };
  shieldMetres: number;
  reactions: string;
  ends: string[];
  where: string;
  seconds: number;
}

async function runRep(c: Case, arm: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  const site = readSite(c.site ?? SITE);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await layPlace(c.site ?? SITE);
  if (c.kit === "z15g") await kitZ15g();
  else await kit();
  const start = c.bot;
  await nether(`tp {bot} ${start.x} ${start.y} ${start.z} 0 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x, start.y, start.z)) < 0.8 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  // The run's bar: 18 (z15g's 17), no saturation (Hunger CXCIX drains the saturation, then the bar).
  const food = c.food ?? 18;
  await arena.cmd("effect give {bot} minecraft:hunger 10 199 true");
  await eventually(() => bot.food <= food, `the bar down to ${food}`, 15000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await sleep(300);
  if (c.struck !== undefined) {
    await arena.cmd(`damage {bot} ${20 - c.struck} minecraft:magic`);
    if (!c.noWither) await arena.cmd("effect give {bot} minecraft:wither 10 0");
    await eventually(() => bot.health <= c.struck! + 0.1, `health ${c.struck}`, 5000);
  }
  await clearBox(site);
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && (e.name === "wither_skeleton" || e.name === "blaze")) delete bot.entities[e.id];
  setArm(arm);
  if (arena.body.busy) {
    arena.body.interrupt("the rep's start");
    await eventually(() => !arena.body.busy, "the rep before's program ended", 20000).catch(() => undefined);
  }
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const deathsBefore = deaths;
  let lowest = bot.health;
  const blows = { down: 0, early: 0, behind: 0, front: 0 };
  const blowLines: string[] = [];
  let blocked = 0;
  let witherHurts = 0;
  let strikes = 0;
  let by = "";
  const other: string[] = [];
  const ends: string[] = [];
  const reactions: Record<string, number> = {};
  const witherId = bot.registry.effectsByName?.Wither?.id;
  const witherOn = (): boolean => witherId !== undefined && !!(bot.entity?.effects as unknown as Record<number, unknown> | undefined)?.[witherId];
  // The shield's raise as the body sends it: when the use began (a use sent while one is under way does not begin anew).
  let usingSince = 0;
  const realActivate = bot.activateItem.bind(bot) as (offHand?: boolean) => void;
  const realDeactivate = bot.deactivateItem.bind(bot) as () => void;
  (bot as unknown as { activateItem: (offHand?: boolean) => void }).activateItem = (offHand?: boolean): void => {
    if (!usingSince) usingSince = Date.now();
    realActivate(offHand);
  };
  (bot as unknown as { deactivateItem: () => void }).deactivateItem = (): void => {
    usingSince = 0;
    realDeactivate();
  };
  const onStart = (d: { name: string; why: string }): void => {
    reactions[d.name] = (reactions[d.name] ?? 0) + 1;
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    const text = String(d.outcome ?? "");
    stepWords(text);
    if (ends.length < 12) ends.push(`${sec().toFixed(1)} ${d.name}: ${text.slice(0, 160)}`);
    log(`${sec().toFixed(2)} END ${d.name}: ${text}`);
  };
  const onLetGo = (d: Record<string, unknown>): void => log(`${sec().toFixed(2)} LET_GO ${JSON.stringify(d)}`);
  let stands = 0;
  const onStand = (words: string): void => {
    stands += 1;
    log(`${sec().toFixed(2)} STAND ${words}`);
  };
  // 15l: the falls and the positioning steps' words; the metres moved with the shield up.
  let falls = 0;
  let deepest = 0;
  let takeOff: number | null = null;
  const steps = { there: 0, short: 0 };
  let shieldMetres = 0;
  let lastP = bot.entity.position.clone();
  const onMove = (): void => {
    const e = bot.entity;
    if (!e?.position) return;
    if (usingSince > 0) shieldMetres += Math.hypot(e.position.x - lastP.x, e.position.z - lastP.z);
    lastP = e.position.clone();
    if (!e.onGround && !(e as { isInWater?: boolean }).isInWater) takeOff = Math.max(takeOff ?? -Infinity, e.position.y);
    else if (takeOff !== null) {
      const drop = takeOff - e.position.y;
      deepest = Math.max(deepest, drop);
      if (drop > FALL_DROP) {
        falls += 1;
        log(`${sec().toFixed(2)} FALL ${r1(drop)} to ${fmt(e.position)}`);
      }
      takeOff = null;
    }
  };
  const stepWords = (text: string): void => {
    steps.there += (text.match(/stepped to|walked to|stepped back from the edge/g) ?? []).length;
    steps.short += (text.match(/did not get there|the step back failed/g) ?? []).length;
  };
  const onRim = (words: string): void => {
    log(`${sec().toFixed(2)} RIM ${words}`);
    stepWords(String(words));
  };
  const drops = { down: 0, up: 0, lost: 0 };
  let healthWas = bot.health;
  let lastOther = 0;
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    const lost = r1(healthWas - bot.health);
    healthWas = bot.health;
    if (lost <= 0 || bot.health <= 0) return;
    // A wither tick takes 1 (Wither I); a fire's or a fireball's hurt is named by its damage event just before.
    if (Math.abs(lost - 1) < 0.05 && witherOn()) return;
    if (Date.now() - lastOther < 300) return;
    const up = usingSince > 0;
    if (up) drops.up += 1;
    else drops.down += 1;
    drops.lost = r1(drops.lost + lost);
    const near = withers()
      .filter((s) => s.position.distanceTo(bot.entity.position) <= 3)
      .map((s) => `${s.id} ${r1(s.position.distanceTo(bot.entity.position))} off ${offLook(s.position)}deg`)
      .join(", ");
    log(`${sec().toFixed(2)} DROP ${lost} shield ${up ? `up ${Date.now() - usingSince} ms` : "down"} h ${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} | ${near}`);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    if (type === "mob_attack" && cause?.name === "wither_skeleton") {
      const up = usingSince > 0;
      const upMs = up ? Date.now() - usingSince : -1;
      const off = offLook(cause.position);
      const kind = !up ? "down" : upMs < BLOCK_DELAY_MS ? "early" : off > 90 ? "behind" : "front";
      blows[kind] += 1;
      const line = `${sec().toFixed(2)} ${kind}${up ? ` up ${upMs} ms` : ""} off ${off} from ${cause.id} ${r1(cause.position.distanceTo(bot.entity.position))} h ${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}`;
      if (blowLines.length < 12) blowLines.push(line);
      log(`BLOW ${line} at ${fmt(bot.entity.position)} from ${fmt(cause.position)}`);
    } else if (type === "wither") witherHurts += 1;
    else {
      lastOther = Date.now();
      if (other.length < 8) other.push(`${sec().toFixed(1)} ${type}${cause?.name ? `:${cause.name}` : ""}`);
      log(`${sec().toFixed(2)} HURT ${type} ${cause?.name ?? "-"} shield ${usingSince > 0 ? "up" : "down"}`);
    }
  };
  const onSound = (p: { sound?: unknown; soundId?: number; x: number; y: number; z: number }): void => {
    const name = soundName(bot, p.sound as never, p.soundId) ?? "";
    if (!/shield\.block/.test(name) || !bot.entity) return;
    if (Math.hypot(p.x / 8 - bot.entity.position.x, p.z / 8 - bot.entity.position.z) <= 2) {
      blocked += 1;
      log(`${sec().toFixed(2)} BLOCKED`);
    }
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava|withered|fireball/.test(text)) by = text;
  };
  const attack = bot.attack.bind(bot) as unknown as (...args: unknown[]) => unknown;
  (bot as unknown as { attack: (...args: unknown[]) => unknown }).attack = (...args: unknown[]): unknown => {
    if ((args[0] as { name?: string })?.name === "wither_skeleton") {
      strikes += 1;
      log(`${sec().toFixed(2)} STRIKE shield ${usingSince > 0 ? "up" : "down"}`);
    }
    return attack(...args);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("let_go_hold" as never, onLetGo as never);
  bot.on("pair_stand" as never, onStand as never);
  bot.on("health", onHealth);
  bot.on("physicsTick", onMove);
  bot.on("rim_fence" as never, onRim as never);
  bot.on("message", onChat as never);
  bot._client.on("damage_event", onDamage);
  bot._client.on("sound_effect", onSound);
  log(`==== ${c.name} rep ${rep} arm ${arm} blaze ${BLAZE} knobs ${JSON.stringify(knobs)} at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food} saturation ${r1(bot.foodSaturation ?? -1)}`);
  await summon("wither_skeleton", c.a, "a");
  await summon("wither_skeleton", c.b, "b");
  if (BLAZE) await summon("blaze", RUN.blaze, "z");
  if (rep === 1) {
    // What a summoned one strikes with (the run's struck 2.5 through the iron: 5 on easy, the base 4 and a stone sword's 4).
    const probe = [await arena.cmd("difficulty"), await nether(`attribute @e[tag=${TAG}a,limit=1] minecraft:attack_damage get`), await nether(`data get entity @e[tag=${TAG}a,limit=1] equipment`)];
    log(`PROBE ${probe.join(" | ")}`);
  }
  await eventually(() => withers().length >= 2, "the skeletons at the client", 5000).catch(() => undefined);
  const ids = new Set(withers().map((s) => s.id));
  let killed = 0;
  let allAt = -1;
  const onDead = (e: { id: number; position?: P }): void => {
    if (ids.has(e.id)) {
      ids.delete(e.id);
      killed += 1;
      if (killed === 2) allAt = r1(sec());
      log(`${sec().toFixed(2)} KILLED ${e.id} at ${e.position ? fmt(e.position) : "?"}`);
    }
  };
  bot.on("entityDead", onDead as never);
  let over = false;
  arena.body.reflexes.start();
  // The model's rhythm: the run's walk first (findSpawner's leg south), then the model's turn and a wait, again.
  const model = (async (): Promise<void> => {
    if (c.walk) await arena.body.runProgram(`await mc.goTo({x: ${RUN.legEnd.x}, y: ${RUN.legEnd.y}, z: ${RUN.legEnd.z}}, {range: 0}); return "walked";`, { timeoutMs: 60000 }).catch(() => undefined);
    while (!over && deaths === deathsBefore) {
      await sleep(MODEL_TURN_MS);
      if (over || deaths !== deathsBefore) break;
      await arena.body.runProgram(`await mc.wait(${PROGRAM_MS}); return "waited";`, { timeoutMs: 60000 }).catch(() => undefined);
    }
  })();
  let tick = 0;
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore && !(allAt >= 0 && sec() > allAt + AFTER_ALL_MS / 1000)) {
      const p = bot.entity.position;
      const sk = withers()
        .map((s) => `${s.id}@${fmt(s.position)}/${r1(s.position.distanceTo(p))}/${offLook(s.position)}deg`)
        .join(" ");
      if (tick % 2 === 0 || sec() < 8) log(`${sec().toFixed(2)} T ${fmt(p)} h${r1(bot.health)} ${bot.entity.onGround ? "G" : "A"} ${usingSince > 0 ? `USE ${Date.now() - usingSince}` : ""} hand ${bot.heldItem?.name ?? "-"} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} | ${sk}`);
      tick++;
      await sleep(sec() < 8 ? 100 : 250);
    }
  } finally {
    over = true;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("let_go_hold" as never, onLetGo as never);
    bot.removeListener("pair_stand" as never, onStand as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("physicsTick", onMove);
    bot.removeListener("rim_fence" as never, onRim as never);
    bot.removeListener("message", onChat as never);
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("sound_effect", onSound);
    bot.removeListener("entityDead", onDead as never);
    (bot as unknown as { attack: unknown }).attack = attack;
    (bot as unknown as { activateItem: unknown }).activateItem = realActivate;
    (bot as unknown as { deactivateItem: unknown }).deactivateItem = realDeactivate;
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const where = fmt(bot.entity.position);
  arena.body.interrupt("the rep's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(10000)]);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  const out: Outcome = {
    case: c.name,
    arm,
    blaze: BLAZE,
    died,
    by,
    lowest: died ? 0 : r1(lowest),
    blows,
    blowLines,
    drops,
    blocked,
    witherHurts,
    other,
    killed,
    allAt,
    strikes,
    stands,
    falls,
    deepest: r1(deepest),
    steps,
    shieldMetres: r1(shieldMetres),
    reactions: Object.entries(reactions)
      .map(([k, v]) => `${k} ${v}`)
      .join(", "),
    ends,
    where,
    seconds: r1(seconds)
  };
  const line = `MEASURE rep ${rep} ${JSON.stringify(out)}`;
  console.log(line);
  log(line);
  return out;
}

test("15l: the pair of wither skeletons on 15f's places, the slowdown off and on", { timeout: 12 * 3600_000 }, async (t) => {
  const all: Outcome[] = [];
  const cases = CASES.filter((c) => ONLY.includes(c.name));
  let stopped = false;
  for (let rep = 1; rep <= REPS && !stopped; rep++) {
    for (const c of cases) {
      for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) {
        if (STOP && fs.existsSync(STOP)) {
          console.log(`STOP file ${STOP}: stopped before ${c.name} rep ${rep} ${arm}`);
          stopped = true;
          break;
        }
        all.push(await runRep(c, arm, rep));
      }
      if (stopped) break;
    }
  }
  for (const c of cases) {
    for (const arm of ARMS) {
      const of = all.filter((o) => o.arm === arm && o.case === c.name);
      if (of.length === 0) continue;
      const sum = (k: keyof Outcome["blows"]): number => of.reduce((n, o) => n + o.blows[k], 0);
      const line = `SUMMARY ${c.name} ${arm}${BLAZE ? " blaze" : ""}: ${of.length} reps, ${of.filter((o) => o.died).length} died, lowest ${of.map((o) => o.lowest).join("/")}, drops ${of.map((o) => `${o.drops.down + o.drops.up}(${o.drops.down}d)`).join("/")} lost ${r1(of.reduce((n, o) => n + o.drops.lost, 0))}, blows ${of.map((o) => o.blows.down + o.blows.early + o.blows.behind + o.blows.front).join("/")} (down ${sum("down")}, early ${sum("early")}, behind ${sum("behind")}, front ${sum("front")}), killed ${of.map((o) => o.killed).join("/")}, all at ${of.map((o) => o.allAt).join("/")}, falls ${of.reduce((n, o) => n + o.falls, 0)} (deepest ${of.map((o) => o.deepest).join("/")}), steps there ${of.reduce((n, o) => n + o.steps.there, 0)} short ${of.reduce((n, o) => n + o.steps.short, 0)}, shield metres ${of.map((o) => o.shieldMetres).join("/")}`;
      console.log(line);
      log(line);
      t.diagnostic(line);
    }
  }
});
