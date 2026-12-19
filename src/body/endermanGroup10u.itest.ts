// Round 10u on the server: several angry endermen at the bot in the pearl hunt (z10m-s7, the line f0f14a4, server 7, 179.2 min,
// "slain by Enderman" at (1363, 53, 1714) in a warped forest with 7 pearls of 12). In the run: a golden helmet with one use
// left, an iron chestplate, leggings and boots, the shield in the off hand, a stone sword, food 17. From 174.98 to 178.97 the
// hunt's fight began a stare at a calm enderman four times with another angry one known (heard, behind the bot) and was
// stopped 0.1 to 0.6 s in by its own rule ("another enderman angry 14 blocks away"), the eyes left on the calm one: each turned
// angry. At 179.0 three were at the bot: the defend reflex cut for the group at 13, the model's wait, the group's flight with
// no way off the ledge and its walls given up ("south twisting_vines_plant in the way, north twisting_vines_plant in the
// way"): 8 blows in 10 s, 7 with the shield down.
//
// The same file runs on the line (ddba47e) and the fix: the round's knob (endermanGroup.ts endermanGroupKnobs) by a guarded
// require; the line has none (its arm is "line").
// Cases (ENDER10U, default "site,plain"):
//  - "site": z10m-s7's place (the fixture 10u-z10m-forest, laid in place before each rep), the bot where it died at (1363.5, 53,
//    1714.5), the run's kit and 7 pearls; three endermen made angry at the bot (a blow of 1 named the bot's): A 2 off on the
//    ledge, B 8 off, C 14 off; the model's rhythm from the run: mc.pearlHunt, cut, the model's turn, mc.wait(5000), again.
//  - "plain": a flat forest floor in the Nether's sky (warped nylium over netherrack, barrier walls), the run's kit; two angry
//    at the start (3 and 6 off), a third angry 10 s in (12 off); the same rhythm.
//  - "gather": the cause, on the plain floor: one enderman angry in a netherrack cell 13 off behind the bot (it cannot come, nor
//    be seen: known by its sounds; the run's 27419 did not come either), three calm ones free 28 to 36 off in front: one
//    mc.pearlHunt for the case's time; how many of the calm ones turned angry, the most angry at once, the stares stopped by
//    "another enderman angry".
//  - "roof": the mechanism: the bot standing still in the box under a roof (a block over its head: the cell two high) or in
//    the open, one angry enderman summoned 3 off, the reflexes off: its blows in 15 s.
// ENDER10U_ARM: the knob's answer on the fix ("flee": the line's group answer, "fight", "nook"); "line" on the line.
// ENDER10U_REPS (default 1), ENDER10U_MS a case's time (default 45 s; gather 60 s), ENDER10U_LOG a tick log file.
// One MEASURE line a rep: alive, the lowest health, the blows (shield up / down), blocked, endermen killed, pearls at the end,
// the angry ones at the end, the reactions.
// Run: npx tsx tools/coordinator/lockrun.ts 7 "10u ender" --limit 40 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/endermanGroup10u.itest.ts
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
import { resetWarpedForest } from "./warpedForest";

const ONLY = (process.env.ENDER10U ?? "site,plain").split(",").map((s) => s.trim()).filter(Boolean);
const ARM = (process.env.ENDER10U_ARM ?? "line").trim();
const REPS = Math.max(1, Number(process.env.ENDER10U_REPS ?? 1));
const CASE_MS = Number(process.env.ENDER10U_MS ?? 45_000);
const LOG = process.env.ENDER10U_LOG ?? "";
// 12l: ENDER10U_START=coming: the reflexes and the model on once the first angry one walks at the bot (default: at once).
const START = (process.env.ENDER10U_START ?? "at-once").trim();
const SITE = "10u-z10m-forest";
const TAG = "e10u";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

// The round's knob, when the tree has it (the line has none: the file runs on both).
type Knobs = { answer: string };
let knobs: Knobs | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  knobs = (require("./endermanGroup") as { endermanGroupKnobs?: Knobs }).endermanGroupKnobs ?? null;
} catch {
  knobs = null;
}
// 12l: the tree's own default given back after (the line's "nook", 12l's "auto"); ENDER10U_ARM=auto runs 12l's answer.
const answerWas = knobs?.answer ?? "nook";

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

// The box in the Nether's sky (the plain floor, the roof probe): warped nylium over 4 of netherrack, barrier round it.
const S = { x: 5200, y: 150, z: -5200 };
const BOX = { x0: S.x - 22, x1: S.x + 40, y0: S.y - 6, y1: S.y + 10, z0: S.z - 16, z1: S.z + 16 };
const BOX_SEL = `x=${BOX.x0},y=${BOX.y0},z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=${BOX.y1 - BOX.y0 + 20},dz=${BOX.z1 - BOX.z0}`;

before(async () => {
  arena = await openArena("Ender10u");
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
  if (knobs) knobs.answer = answerWas;
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await clearSite().catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`).catch(() => undefined);
  await nether(`forceload remove ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob and item of the site and round it (the run's own endermen and piglins are still in this world). */
async function clearSite(): Promise<void> {
  const K = readSite(SITE).kept;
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

/** The fixture's cells the world (the client's view) holds otherwise, set (solids and air first, liquids last): as 10p's layDiff. */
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
        // The bot's own walls of the death (three cobblestones round (1363, 53, 1714)) are not the place's: air there.
        const raw = site.palette[i];
        const want = raw === "minecraft:cobblestone" ? "minecraft:air" : raw;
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
async function laySite(): Promise<void> {
  const bot = arena.bot;
  const site: SiteFixture = readSite(SITE);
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
  await clearSite();
}

/** The box in the Nether's sky: warped nylium over netherrack 4 deep, barrier walls and roof, the biome warped forest. */
async function buildBox(): Promise<void> {
  const { x0, x1, y0, y1, z0, z1 } = BOX;
  const fillN = (a: P, b: P, block: string): Promise<void> => fillIn("the_nether", a, b, `minecraft:${block}`);
  await nether(`forceload add ${x0} ${z0} ${x1} ${z1}`);
  // A layer at a time (the game's fill takes 32768 cells at most).
  for (let y = y0; y <= y1; y++) {
    await fillN({ x: x0, y, z: z0 }, { x: x1, y, z: z1 }, "barrier");
    if (y === y0 || y === y1) continue;
    const inner = y < S.y - 1 ? "netherrack" : y === S.y - 1 ? "warped_nylium" : "air";
    await fillN({ x: x0 + 1, y, z: z0 + 1 }, { x: x1 - 1, y, z: z1 - 1 }, inner);
  }
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`);
  await nether(`fillbiome ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} minecraft:warped_forest`);
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z10m-s7's kit at 178.9 (the run's state line): the stone sword in the hand, the shield in the off hand, 7 pearls. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 1], ["chest", "iron_chestplate", 146], ["legs", "iron_leggings", 130], ["feet", "iron_boots", 101]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 296)}`);
  // The hotbar as the run's: the crafting table, netherrack, the boat, a stone pickaxe, the furnace, the stone sword, berries,
  // a stone pickaxe, netherrack.
  const hotbar: Array<[string, number, number | undefined]> = [["crafting_table", 1, undefined], ["netherrack", 64, undefined], ["spruce_boat", 1, undefined], ["stone_pickaxe", 1, 20], ["furnace", 1, undefined], ["stone_sword", 1, 45], ["sweet_berries", 14, undefined], ["stone_pickaxe", 1, 63], ["netherrack", 6, undefined]];
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, left] = hotbar[i];
    await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(item, left)} ${n}`);
  }
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 62)}`);
  for (const [item, n] of [["blaze_rod", 7], ["spruce_door", 3], ["cooked_beef", 4], ["arrow", 2], ["coal", 16], ["cobbled_deepslate", 7], ["warped_roots", 6], ["spruce_planks", 3], ["white_bed", 1], ["flint", 6], ["water_bucket", 1], ["gravel", 16], ["warped_fungus", 1], ["feather", 7], ["string", 2], ["cooked_chicken", 4], ["ender_pearl", 7], ["cooked_porkchop", 10], ["warped_nylium", 2], ["cobblestone", 4], ["iron_helmet", 1], ["twisting_vines", 11], ["stick", 3]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && pearlsOf(bot) === 7 && bot.inventory.items().some((i) => i.name === "stick"), "the run's kit", 10000);
  bot.setQuickBarSlot(5);
  await readyShield(bot).catch(() => false);
}

const pearlsOf = (bot: Bot): number => bot.inventory.items().filter((i) => i.name === "ender_pearl").reduce((n, i) => n + i.count, 0);

/** Health 20, food to `food` (the run's 17), no effect. */
async function stateOf(food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await sleep(300);
  if (bot.food > food) {
    await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
    await eventually(() => bot.food <= food, `food down to ${food}`, 15000);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
}

let summons = 0;
/** An enderman summoned (tagged), waited for at the client. */
async function summonEnderman(p: P, name: string, extra = ""): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "enderman").map((e) => e.id));
  summons += 1;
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

interface Outcome {
  died: boolean;
  by: string;
  lowest: number;
  end: number;
  blowsUp: number;
  blowsDown: number;
  blocked: number;
  killed: number;
  pearls: number;
  angryEnd: number;
  madeAngry: string[];
  /** The most free endermen angry at once (the caged one aside), and the hunt's fights stopped for another angry one. */
  maxAngry: number;
  stoppedStares: number;
  angryAfterStop: number;
  hurts: string[];
  started: string[];
  ended: string[];
  lines: string[];
  walls: string[];
  where: string;
  track: string[];
  seconds: number;
}

interface Meeting {
  name: string;
  bot: P;
  yaw: number;
  /** Endermen: where, made angry at once or after `atMs`, or calm (free), or angry and caged (a barrier cell round it). */
  ender: Array<{ name: string; at: P; angry: boolean; atMs?: number; caged?: boolean }>;
  program: "rhythm" | "hunt";
  ms: number;
}

const MEETINGS: Record<string, Meeting> = {
  site: {
    name: "site",
    bot: { x: 1363.5, y: 53, z: 1714.5 },
    yaw: 90,
    ender: [
      { name: "A", at: { x: 1361.5, y: 53, z: 1714.5 }, angry: true },
      { name: "B", at: { x: 1357.5, y: 52, z: 1714.5 }, angry: true },
      { name: "C", at: { x: 1371.5, y: 56, z: 1706.5 }, angry: true, atMs: 3000 }
    ],
    program: "rhythm",
    ms: CASE_MS
  },
  plain: {
    name: "plain",
    bot: { x: S.x + 0.5, y: S.y, z: S.z + 0.5 },
    yaw: -90,
    ender: [
      { name: "A", at: { x: S.x + 3.5, y: S.y, z: S.z + 0.5 }, angry: true },
      { name: "B", at: { x: S.x - 2.5, y: S.y, z: S.z + 5.5 }, angry: true },
      { name: "C", at: { x: S.x + 10.5, y: S.y, z: S.z - 6.5 }, angry: true, atMs: 10_000 }
    ],
    program: "rhythm",
    ms: CASE_MS
  },
  gather: {
    name: "gather",
    bot: { x: S.x - 5.5, y: S.y, z: S.z + 0.5 },
    yaw: -90,
    ender: [
      { name: "H", at: { x: S.x - 18.5, y: S.y, z: S.z + 0.5 }, angry: true, caged: true },
      { name: "H2", at: { x: S.x - 16.5, y: S.y, z: S.z - 9.5 }, angry: true, caged: true },
      { name: "C1", at: { x: S.x + 22.5, y: S.y, z: S.z - 8.5 }, angry: false },
      { name: "C2", at: { x: S.x + 26.5, y: S.y, z: S.z + 0.5 }, angry: false },
      { name: "C3", at: { x: S.x + 30.5, y: S.y, z: S.z + 9.5 }, angry: false }
    ],
    program: "hunt",
    ms: Number(process.env.ENDER10U_MS ?? 60_000)
  }
};

async function runMeeting(m: Meeting, rep: number): Promise<Outcome> {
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
  if (m.name !== "site") {
    await nether(`forceload add ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`);
    await nether(`tp {bot} ${S.x + 0.5} ${S.y + 30} ${S.z + 0.5}`);
    await eventually(() => String(bot.game.dimension).includes("nether"), "in the Nether", 20000);
    await buildBox();
  } else await laySite();
  await runKit();
  await nether(`tp {bot} ${m.bot.x} ${m.bot.y} ${m.bot.z} ${m.yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(m.bot.x, m.bot.y, m.bot.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  if (m.name !== "site") await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`);
  else await clearSite();
  await stateOf(17);
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.name === "enderman") delete bot.entities[e.id];
  if (knobs) knobs.answer = ARM === "line" ? "flee" : ARM;
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const ended: string[] = [];
  const hurts: string[] = [];
  const lines: string[] = [];
  const walls: string[] = [];
  const track: string[] = [];
  let lowest = bot.health;
  let blowsUp = 0;
  let blowsDown = 0;
  let blocked = 0;
  let by = "";
  const deathsBefore = deaths;
  let over = false;
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec().toFixed(1)} ${d.name}: ${d.why.slice(0, 140)}`);
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    ended.push(`${sec().toFixed(1)} ${d.name}: ${String(d.outcome ?? "").slice(0, 260)}`);
    log(`${sec().toFixed(2)} END ${d.name}: ${String(d.outcome ?? "")}`);
  };
  let stoppedStares = 0;
  const onLine = (line: string): void => {
    if (/not killed in [0-9.]+ s: stopped: another enderman angry/.test(line)) stoppedStares += 1;
    if (lines.length < 80) lines.push(`${sec().toFixed(1)} ${line.slice(0, 160)}`);
    log(`${sec().toFixed(2)} HUNT ${line}`);
  };
  const onWalls = (what: string): void => {
    walls.push(`${sec().toFixed(1)} ${what.slice(0, 200)}`);
    log(`${sec().toFixed(2)} WALLS ${what}`);
  };
  const onNook = (what: unknown): void => log(`${sec().toFixed(2)} NOOK ${typeof what === "string" ? what : JSON.stringify(what)}`);
  // settle1 (docs/phases/settle1.md, enderAside.ts): a fight gone on with the enderman at hand, into the log.
  const onAside = (what: unknown): void => log(`${sec().toFixed(2)} ASIDE ${typeof what === "string" ? what : JSON.stringify(what)}`);
  const stops = new Map<number, number>();
  let angryAfterStop = 0;
  const onWatch = (d: Record<string, unknown>): void => {
    if (d.hunt && d.killed === false && typeof d.target === "number") {
      const e = bot.entities[d.target];
      if (e && !creepy(bot, e)) stops.set(d.target, Date.now());
    }
    log(`${sec().toFixed(2)} WATCH ${JSON.stringify(d).slice(0, 300)}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    if (cause?.name === "enderman") {
      if (bot.usingHeldItem) blowsUp += 1;
      else blowsDown += 1;
      log(`${sec().toFixed(2)} BLOW shield ${bot.usingHeldItem ? "up" : "down"} at ${fmt(bot.entity.position)} from ${fmt(cause.position)} h ${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}`);
    } else {
      hurts.push(`${sec().toFixed(1)} ${p.sourceTypeId}`);
      log(`${sec().toFixed(2)} HURT type ${p.sourceTypeId} by ${cause?.name ?? "-"}`);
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
    log(`${sec().toFixed(2)} T ${fmt(e.position)} ${e.onGround ? "G" : "A"} ${cs} yaw ${r1((e.yaw * 180) / Math.PI)} pitch ${r1((e.pitch * 180) / Math.PI)} ${bot.usingHeldItem ? "USE" : ""} hand ${bot.heldItem?.name ?? "-"} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} h ${r1(bot.health)} | ${en}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("pearl_hunt" as never, onLine as never);
  bot.on("walls" as never, onWalls as never);
  bot.on("nook" as never, onNook as never);
  bot.on("enderman_aside" as never, onAside as never);
  bot.on("enderman_watch" as never, onWatch as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  bot._client.on("sound_effect", onSound);
  log(`==== ${m.name} rep ${rep} arm ${ARM}${knobs ? ` (knob ${knobs.answer})` : " (no knob)"} at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food} pearls ${pearlsOf(bot)}`);
  // The endermen: all of the start summoned first (calm, NoAI until the start so none moves meanwhile), then the angry ones
  // made so together and the reflexes and the model on at once; the later ones at their time. (The probes' first setup made A
  // angry, then waited for B: 2 to 3 blows landed before the reflexes were on.)
  const ids = new Map<string, number>();
  const calm = new Set<string>();
  const later: Array<() => Promise<void>> = [];
  const ents = new Map<string, Entity>();
  for (const e of m.ender) {
    if (e.caged) {
      const c = { x: Math.floor(e.at.x), y: Math.floor(e.at.y), z: Math.floor(e.at.z) };
      await nether(`fill ${c.x - 1} ${c.y - 1} ${c.z - 1} ${c.x + 1} ${c.y + 3} ${c.z + 1} minecraft:netherrack`);
      await nether(`fill ${c.x} ${c.y} ${c.z} ${c.x} ${c.y + 2} ${c.z} minecraft:air`);
    }
    if (e.atMs) {
      later.push(async () => {
        await sleep(e.atMs!);
        if (over) return;
        const ent = await summonEnderman(e.at, e.name);
        ids.set(e.name, ent.id);
        if (e.angry) log(`${sec().toFixed(2)} ${e.name} angry by a blow ${await anger(e.name, ent)} at ${fmt(ent.position)}`);
        else calm.add(e.name);
      });
      continue;
    }
    // All held still (NoAI) until the start.
    const ent = await summonEnderman(e.at, e.name, "NoAI:1b");
    ids.set(e.name, ent.id);
    ents.set(e.name, ent);
    if (!e.angry) calm.add(e.name);
  }
  const angryNow = m.ender.filter((e) => e.angry && ents.has(e.name));
  for (const e of m.ender) if (ents.has(e.name)) await nether(`data merge entity @e[type=minecraft:enderman,tag=${TAG}${e.name},limit=1] {NoAI:0b}`);
  // A moment for their goals to run again (a blow the tick the AI came back angered none in the probes).
  await sleep(500);
  const tStart = sec();
  if (START !== "coming") arena.body.reflexes.start();
  // Angry at the bot by a blow of 1 named the bot's, one after another (10l's way: the game's anger at once; the body files it
  // provoked with it, as after the bot's own blow). A persistent anger merged or summoned (AngerTime, AngryAt) did not take in
  // the probes of this round.
  const angering = (async (): Promise<void> => {
    for (const e of angryNow) {
      const ok = await anger(e.name, ents.get(e.name)!, 1000);
      log(`${sec().toFixed(2)} ${e.name} angry by a blow ${ok} at ${fmt(bot.entities[ents.get(e.name)!.id]?.position ?? e.at)}`);
    }
  })();
  if (START === "coming" && angryNow.length > 0) {
    // 12l: the reflexes on once the first angry one walks at the bot (one made angry by such a blow stands about 1.3 s first).
    await angering;
    const a = ents.get(angryNow[0].name)!.id;
    const d0 = bot.entities[a]?.position?.distanceTo(bot.entity.position) ?? 99;
    await eventually(() => !!bot.entities[a]?.position && bot.entities[a].position.distanceTo(bot.entity.position) <= d0 - 0.4, "the first on its way", 4000).catch(() => undefined);
    arena.body.reflexes.start();
  } else if (START === "coming") arena.body.reflexes.start();
  log(`${tStart.toFixed(2)} the start: the reflexes on, ${angryNow.length} to be made angry`);
  for (const l of later) void l().catch((error: unknown) => log(`later summon failed: ${String(error)}`));
  // The model: the hunt as in the run; on a cut its turn (2 s), mc.wait(5000) (the run's next program), its turn, the hunt again.
  const model = (async (): Promise<void> => {
    let n = 0;
    while (!over && deaths === deathsBefore) {
      const hunt = m.program === "hunt" || n % 2 === 0;
      n += 1;
      const code = hunt ? `return await mc.pearlHunt({ pearls: 12, minutes: 8 });` : `await mc.wait(5000); return "waited";`;
      const r = await arena.body.runProgram(code, { timeoutMs: 600_000 }).catch((error: unknown) => ({ status: "error", error: { code: "x", message: String(error) } }));
      log(`${sec().toFixed(2)} PROGRAM ${hunt ? "pearlHunt" : "wait"}: ${(r as { status: string }).status} ${JSON.stringify((r as { error?: unknown }).error ?? "").slice(0, 200)}`);
      if (over || deaths !== deathsBefore) break;
      await sleep(2000);
    }
  })();
  let lastTrack = 0;
  const madeAngry = new Set<string>();
  let maxAngry = 0;
  const cagedIds = (): Set<number> => new Set(m.ender.filter((e) => e.caged).map((e) => ids.get(e.name)).filter((v): v is number => v !== undefined));
  try {
    while (sec() * 1000 < m.ms && deaths === deathsBefore) {
      const now = Date.now();
      for (const name of calm) {
        const id = ids.get(name);
        const ent = id !== undefined ? bot.entities[id] : undefined;
        if (ent && creepy(bot, ent) && !madeAngry.has(name)) {
          madeAngry.add(name);
          const stopped = stops.get(ent.id);
          const after = stopped !== undefined && Date.now() - stopped <= 3000;
          if (after) angryAfterStop += 1;
          log(`${sec().toFixed(2)} MADE_ANGRY ${name} #${ent.id} at ${fmt(ent.position)} ${r1(ent.position.distanceTo(bot.entity.position))} off${after ? ` ${((Date.now() - stopped!) / 1000).toFixed(1)} s after its fight was stopped calm` : ""}`);
        }
      }
      const caged = cagedIds();
      maxAngry = Math.max(maxAngry, endermen().filter((e) => !caged.has(e.id) && creepy(bot, e)).length);
      if (now - lastTrack >= 3000 && track.length < 30) {
        lastTrack = now;
        const p = bot.entity.position;
        const near = endermen().map((s) => `${r1(s.position.distanceTo(p))}${creepy(bot, s) ? "!" : ""}`);
        track.push(`${sec().toFixed(0)} ${fmt(p)} h${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} e[${near.join(",")}]`);
      }
      await sleep(100);
    }
  } finally {
    over = true;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("pearl_hunt" as never, onLine as never);
    bot.removeListener("walls" as never, onWalls as never);
    bot.removeListener("nook" as never, onNook as never);
    bot.removeListener("enderman_aside" as never, onAside as never);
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
  const pearls = died ? 0 : pearlsOf(bot);
  const angryEnd = died ? -1 : endermen().filter((e) => creepy(bot, e)).length;
  let killed = 0;
  for (const e of m.ender) if (!/passed/i.test(await nether(`execute if entity @e[type=minecraft:enderman,tag=${TAG}${e.name}]`).catch(() => "passed"))) killed += 1;
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, lowest: died ? 0 : r1(lowest), end, blowsUp, blowsDown, blocked, killed, pearls, angryEnd, madeAngry: [...madeAngry], maxAngry, stoppedStares, angryAfterStop, hurts, started, ended, lines, walls, where, track, seconds: r1(seconds) };
}

/** The roof probe: the bot still (the reflexes off) under a block over its head or in the open, one angry enderman 3 off: its blows in 15 s. */
async function roofProbe(roofed: boolean, rep: number): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await nether(`forceload add ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`);
  await nether(`tp {bot} ${S.x + 0.5} ${S.y + 30} ${S.z + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether"), "in the Nether", 20000);
  await buildBox();
  await runKit();
  if (roofed) await nether(`setblock ${S.x} ${S.y + 2} ${S.z} minecraft:netherrack`);
  await nether(`tp {bot} ${S.x + 0.5} ${S.y} ${S.z + 0.5} -90 0`);
  await eventually(() => bot.entity.onGround && bot.entity.position.distanceTo(new Vec3(S.x + 0.5, S.y, S.z + 0.5)) < 0.5, "the bot in its place", 20000);
  await stateOf(20);
  let blows = 0;
  let swings = 0;
  const onDamage = (p: { entityId: number; sourceCauseId?: number }): void => {
    if (p.entityId === bot.entity?.id && bot.entities[(p.sourceCauseId ?? 0) - 1]?.name === "enderman") blows += 1;
  };
  const onSwing = (e: Entity): void => {
    if (e.name === "enderman") swings += 1;
  };
  bot._client.on("damage_event", onDamage);
  bot.on("entitySwingArm", onSwing);
  const e = await summonEnderman({ x: S.x + 3.5, y: S.y, z: S.z + 0.5 }, "R");
  const angry = await anger("R", e);
  const t0 = Date.now();
  let nearest = 99;
  const deathsBefore = deaths;
  while (Date.now() - t0 < 15000 && deaths === deathsBefore) {
    const m = bot.entities[e.id];
    if (m?.position) nearest = Math.min(nearest, m.position.distanceTo(bot.entity.position));
    // Not looked at in its eyes: down at the floor.
    await bot.look(bot.entity.yaw, -1.2, true);
    await sleep(200);
  }
  bot._client.removeListener("damage_event", onDamage);
  bot.removeListener("entitySwingArm", onSwing);
  const line = `MEASURE roof ${roofed ? "roofed" : "open"} rep ${rep}: angry ${angry}, blows ${blows}, swings ${swings}, nearest ${r1(nearest)}, health ${r1(bot.health)}`;
  console.log(line);
  log(line);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (roofed) await nether(`setblock ${S.x} ${S.y + 2} ${S.z} minecraft:air`);
}

for (const name of ["site", "plain", "gather"]) {
  if (!ONLY.includes(name)) continue;
  for (let rep = 1; rep <= REPS; rep++) {
    test(`10u ${name} ${ARM} rep ${rep}: angry endermen at the bot in the hunt`, { timeout: MEETINGS[name].ms + 300_000 }, async (t) => {
      if (ARM !== "line" && !knobs) {
        t.skip("the tree has no endermanGroup knob");
        return;
      }
      const o = await runMeeting(MEETINGS[name], rep);
      const out = [
        `MEASURE ${name} ${ARM} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, blows ${o.blowsUp + o.blowsDown} (up ${o.blowsUp}, down ${o.blowsDown}), blocked ${o.blocked}, killed ${o.killed}, pearls ${o.pearls}, angry at the end ${o.angryEnd}, made angry ${o.madeAngry.length ? o.madeAngry.join("+") : "none"}, most angry at once ${o.maxAngry}, stares stopped for another angry ${o.stoppedStares}, angry after a stopped stare ${o.angryAfterStop}, other hurts ${o.hurts.length}, ${o.seconds} s, at ${o.where}`,
        `  started: ${o.started.join(" | ")}`,
        `  ended: ${o.ended.join(" | ")}`,
        `  walls: ${o.walls.join(" | ")}`,
        `  hunt: ${o.lines.slice(0, 30).join(" | ")}`,
        `  track: ${o.track.join("; ")}`
      ];
      for (const l of out) {
        t.diagnostic(l);
        console.log(l);
        log(l);
      }
    });
  }
}

if (ONLY.includes("roof")) {
  for (let rep = 1; rep <= REPS; rep++) {
    for (const roofed of [true, false]) {
      test(`10u roof ${roofed ? "roofed" : "open"} rep ${rep}: an angry enderman at a bot under a block over its head`, { timeout: 200_000 }, async () => {
        await roofProbe(roofed, rep);
      });
    }
  }
}
