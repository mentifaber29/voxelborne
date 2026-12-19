// Round 15l on the server (docs/phases/15l.md): the pace of an item in use (useSlow.ts) in the fight with angry endermen, on
// z15f-s6's warped forest slope (the fixture 15c-z15f-s6-forest, round 15c's, from server 6's world copy at the death) and on
// z11i-s5's (12l's). A copy of round 15c's endermanCount12l.itest.ts (rework/phase-15c at 8d1dca72: its meetings, kits and
// counts; the history below is 12l's and 15c's), each rep run with the slowdown off and on (ENDER15L_ARMS, default
// "line,slow": useSlowKnobs.on false, true; the order turned every other rep). Counted besides: the falls (a drop of more
// than FALL_DROP from a take-off to its landing: the ledge's east side drops to y 56) and the metres moved with an item in use.
// Run: ENDER12L=z15f ENDER12L_REPS=4 npx tsx tools/coordinator/lockrun.ts 6 "15l ender" -- npx tsx --test --test-concurrency=1
// --test-force-exit src/body/useSlowEnderman15l.itest.ts
//
// Round 12l on the server: how many angry endermen at once the bot beats in full gear with a shield, and z11i-s5's death
// (snap-1a286af, server 5, 83.6 min, "slain by Enderman" at (-2225, 62, 633) in a warped forest's pearl hunt). In the run: an
// iron sword, a golden helmet, an iron chestplate, leggings and boots, the shield at 0.97 in the off hand, food 20. Two angry
// endermen, 4 and 15 off; 10u's nook (two or more angry within 16) began three times with the nearest 3.9, 1.5 and 1.1 off,
// each "a shaft 4 down and a cell beside its bottom (6 dug)", each pushed off its first dig by their blows ("could not dig
// down one block after 0: dug under the feet, but did not drop"), the shield down and no blow struck back: 20 to 0 in 8.4 s.
//
// The same file runs on the line and the fix: the knob (endermanGroup.ts endermanGroupKnobs) by a guarded require.
// Cases (ENDER12L, default "site"):
//  - "site": z11i-s5's place (the fixture 12l-z11i-s5-forest, laid in place before each rep), the bot where the first nook
//    began at (-2227.5, 62, 628.5); the endermen made angry at the bot (a blow of 1 named the bot's) in this order: A 4 off
//    (the run's 15640), B 15 off north (the run's 16091), C 8 off west, D 12 off south-west.
//  - "plain": a flat forest floor in the Nether's sky (warped nylium over netherrack, barrier walls: 10u's box), the same
//    four at the same offsets.
//  - "roofed": the plain box with a netherrack block two over the bot's cell: a nook where it stands, nothing to dig.
// ENDER12L_COUNT: how many of A, B, C, D are summoned and made angry (a list: "2" or "1,2,3,4", a rep each per count).
// ENDER12L_ARM: "line" (the tree's knob untouched: on the line 10u's nook from two), "fight" (the measure: the knob's "fight"
// with no count limit, the nook off), "auto" (the fix's decision, its default), any other the knob's answer.
// ENDER12L_KIT: "run" (z11i-s5's, the default) or "bare" (the same without the armour and the shield: not full gear).
//
// Round 15c (z15f-s6, the line 20e3637f, server 6, 120.8 min, "slain by Enderman" at (-2179, 62, 625), docs/phases/15c.md; the
// owner's enderman rule of 2026-12-01: the fight with one armour piece less, never the group's flight from endermen):
//  - ENDER12L_KIT "noboots" (z11i-s5's kit without the iron boots: 13 points), "nohelmet" (without the golden helmet: 13),
//    "part" (only the chestplate and the leggings: 11, the shield and the sword kept).
//  - "z15f" (ENDER12L): z15f-s6's place (the fixture 15c-z15f-s6-forest, from its death world), the bot where the defend began
//    at (-2186.3, 66, 624.5) on a ledge over a drop to y 56; A 2.8 off (the one it fought), B 9 off (the run's other at 9.9).
//  - ENDER12L_HEALTH, ENDER12L_FOOD: the health and the food at the start (default 20 and full); under 20, the food first
//    (no regeneration under 18), then the health by magic (no armour).
//  - ENDER12L_ELSE: endermanGroupKnobs.otherwise, the answer where the fight's is not (unset: the tree's own; "flee" 12l's line,
//    "fight", "nook", "byArms" 15c's default). 15c measured a climb too ("climb", tried and dropped: docs/phases/15c.md).
//  - ENDER12L_KITMIN: endermanGroupKnobs.kitArmour, the armour points the fight asks (unset: the tree's own; 15 the line's).
//  The line before 15c on this tree: ENDER12L_ELSE=flee ENDER12L_KITMIN=15.
// ENDER12L_START: "at-once" (default: the reflexes on as they are made angry; one so made stands about 1.3 s before it walks)
// or "coming" (the reflexes and the model on once A walks at the bot, as in the run).
// ENDER12L_REPS (default 1), ENDER12L_MS a rep's time (default 60 s), ENDER12L_LOG a tick log file.
// The model's rhythm from the run: mc.pearlHunt; cut by a reflex, its turn (2 s), mc.pearlHunt again.
// One MEASURE line a rep: alive, the lowest health, the hits (health drops of 1 or more; the damage packet names only some),
// blocked, endermen killed and when the last died, the approach of each (from its anger to 3 off), the reactions, the nooks.
// Run: npx tsx tools/coordinator/lockrun.ts 7 "12l ender" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/endermanCount12l.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { resetEndermanWatch } from "./endermen";
import { forgetSearch } from "./fortressSearch";
import { soundName } from "./hearing";
import { forgetPearlHunt } from "./pearlHunt";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { useSlowKnobs, usingItem } from "./useSlow";
import { resetWarpedForest } from "./warpedForest";

const ONLY = (process.env.ENDER12L ?? "site").split(",").map((s) => s.trim()).filter(Boolean);
const COUNTS = (process.env.ENDER12L_COUNT ?? "2").split(",").map((s) => Number(s.trim())).filter((n) => n >= 1 && n <= 4);
const ARM = (process.env.ENDER12L_ARM ?? "line").trim();
// "run" (z11i-s5's kit, full gear) or "bare" (the same without armour and shield: not full gear).
const KIT = (process.env.ENDER12L_KIT ?? "run").trim();
// "at-once" (the reflexes on as the endermen are made angry: the measure's) or "coming" (on once A walks at the bot: the run's).
const START = (process.env.ENDER12L_START ?? "at-once").trim();
const REPS = Math.max(1, Number(process.env.ENDER12L_REPS ?? 1));
const CASE_MS = Number(process.env.ENDER12L_MS ?? 60_000);
const LOG = process.env.ENDER12L_LOG ?? "";
const SITE = "12l-z11i-s5-forest";
// 15c: z15f-s6's place.
const SITE_15C = "15c-z15f-s6-forest";
const START_HEALTH = Number(process.env.ENDER12L_HEALTH ?? 20);
const START_FOOD = Number(process.env.ENDER12L_FOOD ?? 17);
const ELSE = (process.env.ENDER12L_ELSE ?? "").trim();
const KITMIN = (process.env.ENDER12L_KITMIN ?? "").trim();
/** The sites laid in this file's run (unloaded after). */
const laid = new Set<string>();
const TAG = "e15l";
const ARMS_15L = (process.env.ENDER15L_ARMS ?? "line,slow").split(",").map((s) => s.trim()).filter(Boolean);
/** A drop from a take-off to its landing deeper than this is a fall. */
const FALL_DROP = 2.5;
/** 15l: the falls and the metres with an item in use, per rep (reset by the test). */
const moves = { falls: 0, deepest: 0, takeOff: null as number | null, useMetres: 0, last: null as Vec3 | null };

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

// The knob, when the tree has it.
type Knobs = { answer: string; fightMost?: number; otherwise?: string; kitArmour?: number };
let knobs: Knobs | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  knobs = (require("./endermanGroup") as { endermanGroupKnobs?: Knobs }).endermanGroupKnobs ?? null;
} catch {
  knobs = null;
}
const knobsWere: Knobs | null = knobs ? { ...knobs } : null;

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

// The box in the Nether's sky (10u's): warped nylium over 4 of netherrack, barrier round it.
const S = { x: 5200, y: 150, z: -5200 };
const BOX = { x0: S.x - 22, x1: S.x + 40, y0: S.y - 6, y1: S.y + 10, z0: S.z - 16, z1: S.z + 16 };
const BOX_SEL = `x=${BOX.x0},y=${BOX.y0},z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=${BOX.y1 - BOX.y0 + 20},dz=${BOX.z1 - BOX.z0}`;

before(async () => {
  arena = await openArena("Ender15l");
  arena.bot.on("physicsTick", () => {
    const e = arena.bot.entity;
    if (!e?.position) return;
    if (moves.last && usingItem(arena.bot)) moves.useMetres += Math.hypot(e.position.x - moves.last.x, e.position.z - moves.last.z);
    moves.last = e.position.clone();
    if (!e.onGround && !(e as { isInWater?: boolean }).isInWater) moves.takeOff = Math.max(moves.takeOff ?? -Infinity, e.position.y);
    else if (moves.takeOff !== null) {
      const drop = moves.takeOff - e.position.y;
      moves.deepest = Math.max(moves.deepest, drop);
      if (drop > FALL_DROP) moves.falls += 1;
      moves.takeOff = null;
    }
  });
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
  if (knobs && knobsWere) Object.assign(knobs, knobsWere);
  Object.assign(useSlowKnobs, { on: true, steps: true, jumps: true });
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  for (const site of laid) {
    await clearSite(site).catch(() => undefined);
    await unloadSite(nether, readSite(site)).catch(() => undefined);
  }
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`).catch(() => undefined);
  await nether(`forceload remove ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob and item of the site and round it. */
async function clearSite(name = SITE): Promise<void> {
  const K = readSite(name).kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 24},y=${K.y0 - 16},z=${K.z0 - 24},dx=${K.x1 - K.x0 + 48},dy=${K.y1 - K.y0 + 32},dz=${K.z1 - K.z0 + 48}]`).catch(() => undefined);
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

/** The fixture's cells the world (the client's view) holds otherwise, set (solids and air first, liquids last): 10p's layDiff. */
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
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air");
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
  for (const cmd of [...solids, ...liquids]) await nether(cmd);
  return cells;
}

/** The site laid in place (the bot waiting on the Nether's roof over it meanwhile, its chunks at the client). */
async function laySite(name = SITE): Promise<void> {
  const bot = arena.bot;
  const site: SiteFixture = readSite(name);
  laid.add(name);
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the site at the client", 30000);
  const t = Date.now();
  const passes: number[] = [];
  for (let pass = 0; pass < 4; pass++) {
    const n = await layDiff(site);
    passes.push(n);
    if (n === 0) break;
    await sleep(2000);
  }
  log(`laid in ${((Date.now() - t) / 1000).toFixed(1)} s (passes ${passes.join(", ")})`);
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  await clearSite(name);
}

/** The box in the Nether's sky: warped nylium over netherrack 4 deep, barrier walls and roof, the biome warped forest. */
async function buildBox(): Promise<void> {
  const { x0, x1, y0, y1, z0, z1 } = BOX;
  const fillN = (a: P, b: P, block: string): Promise<void> => fillIn("the_nether", a, b, `minecraft:${block}`);
  await nether(`forceload add ${x0} ${z0} ${x1} ${z1}`);
  for (let y = y0; y <= y1; y++) {
    await fillN({ x: x0, y, z: z0 }, { x: x1, y, z: z1 }, "barrier");
    if (y === y0 || y === y1) continue;
    const inner = y < S.y - 1 ? "netherrack" : y === S.y - 1 ? "warped_nylium" : "air";
    await fillN({ x: x0 + 1, y, z: z0 + 1 }, { x: x1 - 1, y, z: z1 - 1 }, inner);
  }
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`);
  await nether(`fillbiome ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} minecraft:warped_forest`);
}

/** An item with `left` of its durability (0 to 1) worn off as the run's line says (`dur`). */
function worn(item: string, left?: number): string {
  if (left === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** z11i-s5's kit at 5003 s (the run's state, hotbar and equipment lines): the iron sword in the hand, the shield in the off hand. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  const bare = KIT === "bare";
  await arena.cmd("clear {bot}");
  if (!bare) {
    // 15c: one piece less ("noboots", "nohelmet": 13 points), or only the chestplate and the leggings ("part": 11).
    const leftOut = KIT === "noboots" ? ["feet"] : KIT === "nohelmet" ? ["head"] : KIT === "part" ? ["head", "feet"] : [];
    for (const [slot, item, left] of [["head", "golden_helmet", 0.97], ["chest", "iron_chestplate", 0.97], ["legs", "iron_leggings", 0.97], ["feet", "iron_boots", 0.96]] as Array<[string, string, number]>) {
      if (leftOut.includes(slot)) continue;
      await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
    }
    await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.97)}`);
  }
  const hotbar: Array<[string, number, number | undefined]> = [["crafting_table", 1, undefined], ["water_bucket", 1, undefined], ["iron_sword", 1, 0.66], ["stone_pickaxe", 1, 0.66], ["netherrack", 16, undefined], ["cobblestone", 15, undefined], ["oak_boat", 1, undefined], ["cooked_chicken", 14, undefined], ["cooked_mutton", 20, undefined]];
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, left] = hotbar[i];
    await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(item, left)} ${n}`);
  }
  for (const [item, n] of [["iron_pickaxe", 1], ["stone_pickaxe", 1], ["netherrack", 64], ["cooked_porkchop", 7], ["cooked_beef", 12], ["oak_door", 3], ["gravel", 11], ["ender_pearl", 1], ["oak_boat", 1], ["bucket", 1], ["coal", 12], ["birch_log", 8], ["oak_log", 4], ["string", 4], ["feather", 17], ["flint", 2], ["gold_nugget", 7], ["gold_ingot", 1], ["furnace", 1], ["white_wool", 4], ["arrow", 2], ["stick", 3]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => (bare || (bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[6]?.name === "iron_chestplate")) && pearlsOf(bot) === 1 && bot.inventory.items().some((i) => i.name === "stick"), "the run's kit", 10000);
  bot.setQuickBarSlot(2);
  await readyShield(bot).catch(() => false);
}

/** 15c: the food to START_FOOD (the saturation spent: no regeneration under 18), then the health to START_HEALTH (magic: no armour). */
async function lowStart(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
  await eventually(() => bot.food <= START_FOOD, `food ${START_FOOD}`, 20000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  // The damage does not always land just after the instant health (13u's drill): again until it does.
  let landed = false;
  for (let i = 0; i < 6 && !landed; i++) {
    await arena.cmd(`damage {bot} ${r1(bot.health - START_HEALTH)} minecraft:magic`);
    landed = await eventually(() => bot.health <= START_HEALTH + 0.5, `health ${START_HEALTH}`, 1200).then(() => true, () => false);
  }
  if (!landed) throw new Error(`health ${r1(bot.health)}, not ${START_HEALTH}: the damage did not land`);
}

const pearlsOf = (bot: Bot): number => bot.inventory.items().filter((i) => i.name === "ender_pearl").reduce((n, i) => n + i.count, 0);

/** Health 20, food 20, no effect. */
async function fullState(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await sleep(300);
}

/** An enderman summoned (tagged), waited for at the client. */
async function summonEnderman(p: P, name: string, extra = ""): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "enderman").map((e) => e.id));
  const out = await nether(`summon minecraft:enderman ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"]${extra ? `,${extra}` : ""}}`);
  assert.match(out, /Summoned/, out);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "enderman" && !before.has(e.id) && e.position && e.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 4)), `enderman ${name} at the client`, 10000);
  return found!;
}

function creepy(bot: Bot, e: Entity): boolean {
  const keys = (bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined>).enderman?.metadataKeys;
  const i = keys ? keys.indexOf("creepy") : -1;
  return i >= 0 && (e.metadata as unknown[] | undefined)?.[i] === true;
}

/** Made angry at the bot as a blow of the bot's makes it (a damage of 1 by the bot), waited for at the client (10l's). */
async function anger(name: string, e: Entity, waitMs = 3000): Promise<boolean> {
  const bot = arena.bot;
  for (let i = 0; i < 4; i++) {
    await nether(`damage @e[type=minecraft:enderman,tag=${TAG}${name},limit=1] 1 minecraft:player_attack by ${bot.username}`);
    try {
      await eventually(() => !!bot.entities[e.id] && creepy(bot, bot.entities[e.id]), `${name} angry at the bot`, waitMs);
      return true;
    } catch {
      // again
    }
  }
  return false;
}

const endermen = (): Entity[] => Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && e.name === "enderman" && e.position && e.isValid !== false) as Entity[];

interface Meeting {
  name: string;
  /** A recorded place laid in before each rep (else the box in the Nether's sky). */
  site?: string;
  bot: P;
  yaw: number;
  /** A, B, C, D in the order they are made angry (the first `count` of them). */
  ender: Array<{ name: string; at: P }>;
}

const MEETINGS: Record<string, Meeting> = {
  site: {
    name: "site",
    site: SITE,
    bot: { x: -2227.5, y: 62, z: 628.5 },
    yaw: 180,
    ender: [
      { name: "A", at: { x: -2224.5, y: 62, z: 631.5 } },
      { name: "B", at: { x: -2227.5, y: 62, z: 613.5 } },
      { name: "C", at: { x: -2235.5, y: 62, z: 628.5 } },
      { name: "D", at: { x: -2235.5, y: 62, z: 637.5 } }
    ]
  },
  // 15c: z15f-s6's place: the defend began at (-2186.3, 66, 624.5) with the one it fought 2.8 off (the run's 19802), the other
  // 9.9 off (20141; here 8.9, on the forest floor at y 65 south-west); the ledge's east side drops to y 56.
  z15f: {
    name: "z15f",
    site: SITE_15C,
    bot: { x: -2186.3, y: 66, z: 624.5 },
    yaw: 45,
    ender: [
      { name: "A", at: { x: -2188.5, y: 65, z: 626.5 } },
      { name: "B", at: { x: -2194.5, y: 65, z: 620.5 } },
      { name: "C", at: { x: -2192.5, y: 66, z: 628.5 } },
      { name: "D", at: { x: -2178.5, y: 64, z: 629.5 } }
    ]
  },
  // 12l: the plain box with a netherrack block two over the bot's cell: a nook where it stands (no digs, time enough).
  roofed: {
    name: "roofed",
    bot: { x: S.x + 0.5, y: S.y, z: S.z + 0.5 },
    yaw: 180,
    ender: [
      { name: "A", at: { x: S.x + 3.5, y: S.y, z: S.z + 3.5 } },
      { name: "B", at: { x: S.x + 0.5, y: S.y, z: S.z - 14.5 } },
      { name: "C", at: { x: S.x - 7.5, y: S.y, z: S.z + 0.5 } },
      { name: "D", at: { x: S.x - 7.5, y: S.y, z: S.z + 9.5 } }
    ]
  },
  plain: {
    name: "plain",
    bot: { x: S.x + 0.5, y: S.y, z: S.z + 0.5 },
    yaw: 180,
    ender: [
      { name: "A", at: { x: S.x + 3.5, y: S.y, z: S.z + 3.5 } },
      { name: "B", at: { x: S.x + 0.5, y: S.y, z: S.z - 14.5 } },
      { name: "C", at: { x: S.x - 7.5, y: S.y, z: S.z + 0.5 } },
      { name: "D", at: { x: S.x - 7.5, y: S.y, z: S.z + 9.5 } }
    ]
  }
};

interface Outcome {
  died: boolean;
  by: string;
  lowest: number;
  end: number;
  blowsUp: number;
  blowsDown: number;
  /** Health drops of 1 or more (a blow the damage packet did not name counts too), and those with the shield up. */
  hits: number;
  hitsUp: number;
  blocked: number;
  killed: number;
  lastKill: number;
  approach: string[];
  firstBlow: number;
  counts: Record<string, number>;
  nooks: string[];
  started: string[];
  ended: string[];
  where: string;
  seconds: number;
}

async function runMeeting(m: Meeting, count: number, rep: number, onRepStart?: () => void): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  forgetPearlHunt(bot);
  forgetSearch(bot);
  resetWarpedForest(bot);
  resetEndermanWatch(bot);
  if (!m.site) {
    await nether(`forceload add ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`);
    await nether(`tp {bot} ${S.x + 0.5} ${S.y + 30} ${S.z + 0.5}`);
    await eventually(() => String(bot.game.dimension).includes("nether"), "in the Nether", 20000);
    await buildBox();
    if (m.name === "roofed") await nether(`setblock ${S.x} ${S.y + 2} ${S.z} minecraft:netherrack`);
  } else await laySite(m.site);
  await runKit();
  await nether(`tp {bot} ${m.bot.x} ${m.bot.y} ${m.bot.z} ${m.yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(m.bot.x, m.bot.y, m.bot.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  if (!m.site) await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`);
  else await clearSite(m.site);
  await fullState();
  if (START_HEALTH < 20) await lowStart();
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.name === "enderman") delete bot.entities[e.id];
  if (knobs && knobsWere) {
    Object.assign(knobs, knobsWere);
    if (ARM === "fight") {
      knobs.answer = "fight";
      knobs.fightMost = 99;
    } else if (ARM !== "line") knobs.answer = ARM;
    if (ELSE) knobs.otherwise = ELSE;
    if (KITMIN) knobs.kitArmour = Number(KITMIN);
  }
  forgetCaution(bot);
  const t0 = Date.now();
  onRepStart?.();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const ended: string[] = [];
  const nooks: string[] = [];
  const counts: Record<string, number> = {};
  let lowest = bot.health;
  let blowsUp = 0;
  let blowsDown = 0;
  let blocked = 0;
  let hits = 0;
  let hitsUp = 0;
  let was = bot.health;
  let firstBlow = -1;
  let by = "";
  const deathsBefore = deaths;
  let over = false;
  const onStart = (d: { name: string; why: string }): void => {
    counts[d.name] = (counts[d.name] ?? 0) + 1;
    started.push(`${sec().toFixed(1)} ${d.name}: ${d.why.slice(0, 140)}`);
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    ended.push(`${sec().toFixed(1)} ${d.name}: ${String(d.outcome ?? "").slice(0, 200)}`);
    log(`${sec().toFixed(2)} END ${d.name}: ${String(d.outcome ?? "")}`);
  };
  const onLine = (line: string): void => log(`${sec().toFixed(2)} HUNT ${line}`);
  const onNook = (what: unknown): void => {
    const text = typeof what === "string" ? what : JSON.stringify(what);
    nooks.push(`${sec().toFixed(1)} ${text.slice(0, 160)}`);
    log(`${sec().toFixed(2)} NOOK ${text}`);
  };
  const onWatch = (d: Record<string, unknown>): void => log(`${sec().toFixed(2)} WATCH ${JSON.stringify(d).slice(0, 300)}`);
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    if (bot.health <= was - 1) {
      hits += 1;
      if (bot.usingHeldItem) hitsUp += 1;
    }
    was = bot.health;
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    if (cause?.name === "enderman") {
      if (firstBlow < 0) firstBlow = r1(sec());
      if (bot.usingHeldItem) blowsUp += 1;
      else blowsDown += 1;
      log(`${sec().toFixed(2)} BLOW shield ${bot.usingHeldItem ? "up" : "down"} at ${fmt(bot.entity.position)} from ${fmt(cause.position)} h ${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}`);
    } else log(`${sec().toFixed(2)} HURT type ${p.sourceTypeId} by ${cause?.name ?? "-"}`);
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
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava|withered/.test(text)) by = text;
  };
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    if (!logFile || ticks % 4 !== 0) return;
    const e = bot.entity;
    if (!e?.position) return;
    const cs = ["forward", "back", "left", "right", "jump", "sprint", "sneak"].filter((k) => bot.getControlState(k as never)).join("+") || "-";
    const en = endermen().map((s) => `${s.id}${creepy(bot, s) ? "!" : ""}@${fmt(s.position)}/${r1(s.position.distanceTo(e.position))}`).join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} ${e.onGround ? "G" : "A"} ${cs} ${bot.usingHeldItem ? "USE" : ""} hand ${bot.heldItem?.name ?? "-"} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} h ${r1(bot.health)} | ${en}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("pearl_hunt" as never, onLine as never);
  bot.on("nook" as never, onNook as never);
  bot.on("enderman_watch" as never, onWatch as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  bot._client.on("sound_effect", onSound);
  log(`==== ${m.name} count ${count} rep ${rep} arm ${ARM}${knobs ? ` (knob ${JSON.stringify(knobs)})` : " (no knob)"} at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food}`);
  // All summoned still (NoAI) first, then let go, then made angry one after another with the reflexes and the model on.
  const which = m.ender.slice(0, count);
  const ents = new Map<string, Entity>();
  for (const e of which) ents.set(e.name, await summonEnderman(e.at, e.name, "NoAI:1b"));
  for (const e of which) await nether(`data merge entity @e[type=minecraft:enderman,tag=${TAG}${e.name},limit=1] {NoAI:0b}`);
  await sleep(500);
  if (START !== "coming") arena.body.reflexes.start();
  const angryAt = new Map<string, { t: number; d: number }>();
  const reached = new Map<string, number>();
  const angering = (async (): Promise<void> => {
    for (const e of which) {
      const ent = ents.get(e.name)!;
      const ok = await anger(e.name, ent, 1000);
      const p = bot.entities[ent.id]?.position ?? new Vec3(e.at.x, e.at.y, e.at.z);
      angryAt.set(e.name, { t: sec(), d: p.distanceTo(bot.entity.position) });
      log(`${sec().toFixed(2)} ${e.name} angry by a blow ${ok} at ${fmt(p)} ${r1(p.distanceTo(bot.entity.position))} off`);
    }
  })();
  if (START === "coming") {
    // As in the run: the endermen angry and on their way when the body reads them (an angry one made so by a blow stands
    // about 1.3 s before it walks; z11i-s5's 15640 was walking at the bot, 3.9 off, when the nook began).
    await angering;
    const a = ents.get(which[0].name)!.id;
    const d0 = angryAt.get(which[0].name)?.d ?? 99;
    await eventually(() => !!bot.entities[a]?.position && bot.entities[a].position.distanceTo(bot.entity.position) <= d0 - 0.4, "A on its way", 4000).catch(() => undefined);
    arena.body.reflexes.start();
  }
  log(`${sec().toFixed(2)} the start: the reflexes on (${START}), ${which.length} to be made angry`);
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      const r = await arena.body.runProgram(`return await mc.pearlHunt({ pearls: 14, minutes: 8 });`, { timeoutMs: 600_000 }).catch((error: unknown) => ({ status: "error", error: { code: "x", message: String(error) } }));
      log(`${sec().toFixed(2)} PROGRAM pearlHunt: ${(r as { status: string }).status} ${JSON.stringify((r as { error?: unknown }).error ?? "").slice(0, 200)}`);
      if (over || deaths !== deathsBefore) break;
      await sleep(2000);
    }
  })();
  let lastKill = -1;
  const alive = new Set(which.map((e) => e.name));
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore) {
      for (const e of which) {
        const id = ents.get(e.name)!.id;
        const ent = bot.entities[id];
        if (ent?.position && angryAt.has(e.name) && !reached.has(e.name) && ent.position.distanceTo(bot.entity.position) <= 3) reached.set(e.name, sec());
        if (alive.has(e.name) && (!ent || ent.isValid === false)) {
          // Gone at the client: dead or out of its range (checked at the end on the server).
          alive.delete(e.name);
          lastKill = r1(sec());
        }
      }
      if (alive.size === 0) {
        // All down: a few seconds more for the pearls and the reflexes' end.
        await sleep(3000);
        break;
      }
      await sleep(100);
    }
  } finally {
    over = true;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("pearl_hunt" as never, onLine as never);
    bot.removeListener("nook" as never, onNook as never);
    bot.removeListener("enderman_watch" as never, onWatch as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("sound_effect", onSound);
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const where = fmt(bot.entity.position);
  const end = died ? 0 : r1(bot.health);
  let killed = 0;
  for (const e of which) if (!/passed/i.test(await nether(`execute if entity @e[type=minecraft:enderman,tag=${TAG}${e.name}]`).catch(() => "passed"))) killed += 1;
  const approach = which.map((e) => {
    const a = angryAt.get(e.name);
    const r = reached.get(e.name);
    return a && r !== undefined ? `${e.name} ${r1(a.d)} to 3 in ${r1(r - a.t)} s (${r1((a.d - 3) / Math.max(0.05, r - a.t))} b/s)` : `${e.name} ${a ? `${r1(a.d)} off, never within 3` : "not angry"}`;
  });
  // The model's program ended before the next rep: one waiting for a reaction's end (the nook's hold) starts only after the
  // reflexes stop, so it is interrupted again until the loop is over (the first A/B batch's rep 3 began with rep 2's hunt).
  let modelDone = false;
  void model.finally(() => {
    modelDone = true;
  });
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  for (let i = 0; i < 40 && !modelDone; i++) {
    arena.body.interrupt("the test's watch is over");
    await sleep(250);
  }
  if (!modelDone) log("the model's program did not end");
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, lowest: died ? 0 : r1(lowest), end, blowsUp, blowsDown, hits, hitsUp, blocked, killed, lastKill: killed === which.length ? lastKill : -1, approach, firstBlow, counts, nooks, started, ended, where, seconds: r1(seconds) };
}

// The counts alternate within a rep (rep 1 of each count, then rep 2 ...); 15l: each with the slowdown off and on.
for (const name of ["site", "plain", "roofed", "z15f"]) {
  if (!ONLY.includes(name)) continue;
  for (let rep = 1; rep <= REPS; rep++) {
    for (const count of COUNTS) {
      for (const arm15 of rep % 2 === 1 ? ARMS_15L : [...ARMS_15L].reverse()) {
        test(`15l ${name} ${count} angry ${ARM} ${arm15} rep ${rep}: angry endermen at a bot in full gear`, { timeout: CASE_MS + 300_000 }, async () => {
          Object.assign(useSlowKnobs, { on: arm15 !== "line", steps: arm15 !== "slowraw", jumps: arm15 !== "slowraw" });
          const o = await runMeeting(MEETINGS[name], count, rep, () => {
            moves.falls = 0;
            moves.deepest = 0;
            moves.takeOff = null;
            moves.useMetres = 0;
            moves.last = null;
          });
          const reactions = Object.entries(o.counts).map(([k, v]) => `${k} ${v}`).join(", ") || "none";
          const out = [
            `MEASURE ${name} n${count} ${ARM} ${arm15}${KIT === "run" ? "" : ` ${KIT}`}${ELSE ? ` else ${ELSE}` : ""}${KITMIN ? ` kitmin ${KITMIN}` : ""}${START_HEALTH < 20 ? ` h${START_HEALTH} f${START_FOOD}` : ""}${START === "coming" ? " coming" : ""} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, hits ${o.hits} (shield up ${o.hitsUp}), blows named ${o.blowsUp + o.blowsDown} (up ${o.blowsUp}, down ${o.blowsDown}), blocked ${o.blocked}, killed ${o.killed} of ${count}${o.lastKill >= 0 ? ` (the last at ${o.lastKill} s)` : ""}, first blow ${o.firstBlow} s, reactions ${reactions}, nooks ${o.nooks.filter((l) => / plan: /.test(l)).length}, falls ${moves.falls} (deepest ${r1(moves.deepest)}), metres in use ${r1(moves.useMetres)}, ${o.seconds} s, at ${o.where}`,
            `  approach: ${o.approach.join("; ")}`,
            `  started: ${o.started.join(" | ")}`,
            `  ended: ${o.ended.join(" | ")}`,
            `  nook: ${o.nooks.join(" | ")}`
          ];
          for (const l of out) {
            console.log(l);
            log(l);
          }
        });
      }
    }
  }
}
