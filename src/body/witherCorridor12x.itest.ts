// Round 12x on the server: wither skeletons on a fortress bridge at a bot with a stone sword (z11t-s4, the line f73954b,
// server 4, 163.0 min, "withered away"). In the run: a golden helmet, iron chestplate, leggings and boots (15 points), 3
// shields (one in the off hand), a stone sword (51 of 131 left) and no better one in the whole run (36 raw iron carried).
// At -23.6 s the defend reflex began at a wither skeleton (A, #31602) 2.1 off north on the bridge; its first blow landed
// in the shield's raise (20 to 17.5, the wither on); with two more on the bridge south of the bot (B #31626 15.7 off, C
// #31603 17.8 off on its east wall) the defend was cut at -21.7 for the group's flight ("2 wither_skeleton (nearest 1.9);
// weight 2 of 2": 17.5 less 4 withering is under 14, the need 2). No pair fight: no iron sword, so no plainCrowd.ts
// fullKit. The flight ran 66 blocks south along the bridge (its north end a closed room: the only way past B and C),
// the shield down, the wither renewed by the blows it took (17.5 to 5.2), and at its end C at hand struck (5.6 to 3.1);
// fight_close killed C with 4 hits, the wither finished the bot.
//
// The place is the fixture 12x-z11t-s4-corridor (server 4's world z11t-s4 left, read offline with regionSite.ts), laid in
// place before each rep by its differences (10p's layDiff), its two blaze spawners set as nether bricks (the blazes are no
// part of this measure); natural spawning off, easy, vanilla perception, the run's kit at -23.66 s (the observation's
// inventory, the cobbled deepslate in the hand). The model's rhythm: a program (mc.wait 6 s), 4 s of the model's turn,
// again; the reflexes cut it as they would the model's.
// Cases (WITHER12X names them, default "run,pair"):
//  - "run": the run's three at their spots: A at hand at (-2274.5, 68, -2147.2), B on the bridge south at (-2274.3, 68,
//    -2129.7), C on its east wall at (-2271.5, 69, -2127.7); the bot at (-2273.5, 68, -2145.5) facing A; food 16.
//  - "pair": the pair at hand: A as in the run, B 5 off south on the bridge at (-2273.5, 68, -2140.5); no C.
//  - "pairfar": A as in the run, B at its run spot (15.7 off); no C.
//  - "lone": the third after the pair (the iron arm's deaths): health 11 and the wither on, one wither skeleton (C) 3.5 off
//    south on the bridge, the reflexes on at once (no priming); "lone7": health 8, no wither, C 7 off south.
// WITHER12X_START: "primed" (default: health 20, the reflexes off until A's first blow lands, then on: the run's sequence)
// or "struck" (health 17.5 and the wither on for 10 s, the reflexes on at once). WITHER12X_SWORD: "stone" (default, the
// run's 51 of 131 left) or "iron" (an iron sword in its place, 97 of 250 left: the full kit). WITHER12X_ARM: "tree" (the
// tree's own rules, default), "fight" or "flee": the round's witherPair.ts knob `stoneSword` (the pair's fight with a stone
// sword) on or off, when the tree has it (the line has none: "tree" only). WITHER12X_LONE: "tree" (default), "stand" or
// "flee": the knob `loneStand` (a lone wither skeleton stood against at low health in the full kit) on or off.
// WITHER12X_REPS the reps (default 1), WITHER12X_MS a case's time (default 45 s), WITHER12X_LOG a file for the tick log.
// Measured per rep (one MEASURE line): alive, the lowest health, all lost (every drop of health, the blows within the hurt
// cooldown included: the server sends no damage event for those), the blows seen (shield up or down), the blows blocked, the
// wither's hurts and its seconds on, the skeletons killed (of A, B, C), how far south the bot went, the reactions.
// Run with: npx tsx tools/coordinator/lockrun.ts 4 "12x drill" --limit 40 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/witherCorridor12x.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { soundName } from "./hearing";
import { watchLoopLag } from "./lag";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.WITHER12X ?? "run,pair").split(",").map((s) => s.trim()).filter(Boolean);
const START = (process.env.WITHER12X_START ?? "primed").trim();
const SWORD = (process.env.WITHER12X_SWORD ?? "stone").trim();
const ARM = (process.env.WITHER12X_ARM ?? "tree").trim();
const LONE = (process.env.WITHER12X_LONE ?? "tree").trim();
const REPS = Math.max(1, Number(process.env.WITHER12X_REPS ?? 1));
const CASE_MS = Number(process.env.WITHER12X_MS ?? 45_000);
const LOG = process.env.WITHER12X_LOG ?? "";
const SITE = "12x-z11t-s4-corridor";
const TAG = "w12x";
const PROGRAM_MS = 6000;
/** As 14u's lay of the same fixture: unsettled cells (running lava) allowed within this of the bot's place, and how many. */
const UNSETTLED_NEAR = 16;
const UNSETTLED_MOST = 80;
const MODEL_TURN_MS = 4000;
const SPAWNERS = [
  { x: -2293, y: 71, z: -2116 },
  { x: -2261, y: 77, z: -2066 }
];

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

interface Case {
  name: string;
  bot: P;
  yaw: number;
  skeletons: Array<{ name: string; at: P }>;
  food: number;
  /** A case's own start (the lone ones): this health, the wither on or not, the reflexes on at once. */
  health?: { at: number; wither: boolean };
}
const BOT: P = { x: -2273.5, y: 68, z: -2145.5 };
const A: P = { x: -2274.5, y: 68, z: -2147.2 };
const CASES: Case[] = [
  { name: "run", bot: BOT, yaw: 0, skeletons: [{ name: "A", at: A }, { name: "B", at: { x: -2274.3, y: 68, z: -2129.7 } }, { name: "C", at: { x: -2271.5, y: 69, z: -2127.7 } }], food: 16 },
  { name: "pair", bot: BOT, yaw: 0, skeletons: [{ name: "A", at: A }, { name: "B", at: { x: -2273.5, y: 68, z: -2140.5 } }], food: 16 },
  { name: "pairfar", bot: BOT, yaw: 0, skeletons: [{ name: "A", at: A }, { name: "B", at: { x: -2274.3, y: 68, z: -2129.7 } }], food: 16 },
  { name: "lone", bot: BOT, yaw: 0, skeletons: [{ name: "C", at: { x: -2273.5, y: 68, z: -2142 } }], food: 16, health: { at: 11, wither: true } },
  { name: "lone7", bot: BOT, yaw: 0, skeletons: [{ name: "C", at: { x: -2273.5, y: 68, z: -2138.5 } }], food: 16, health: { at: 8, wither: false } }
];

// The round's knob, when the tree has it (the line has none: the file runs on both).
let knobs: { fight: boolean; stallShield: boolean; stoneSword?: boolean } | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  knobs = (require("./witherPair") as { witherPairKnobs?: { fight: boolean; stallShield: boolean; stoneSword?: boolean } }).witherPairKnobs ?? null;
} catch {
  knobs = null;
}
const stoneDefault = knobs?.stoneSword;
const loneDefault = (knobs as { loneStand?: boolean } | null)?.loneStand;

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

before(async () => {
  arena = await openArena("Wither12x");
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
  if (knobs && stoneDefault !== undefined) knobs.stoneSword = stoneDefault;
  if (knobs && loneDefault !== undefined) (knobs as { loneStand?: boolean }).loneStand = loneDefault;
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await clearBox().catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/**
 * Every mob and item of the box and far round it (the run's own skeletons and blazes are still in this world, and a rep's
 * skeletons that followed a flight out of the forced chunks stay in the world, loaded again when the bot comes near).
 */
async function clearBox(): Promise<void> {
  const K = readSite(SITE).kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}]`).catch(() => undefined);
  await nether(`execute positioned ${Math.floor((K.x0 + K.x1) / 2)} 70 ${Math.floor((K.z0 + K.z1) / 2)} run kill @e[type=!minecraft:player,distance=..260]`).catch(() => undefined);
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
const isSpawner = (x: number, y: number, z: number): boolean => SPAWNERS.some((s) => s.x === x && s.y === y && s.z === z);

/**
 * The fixture's cells the world (the client's view) holds otherwise, set (solids and air first, liquids last, runs along x
 * as fills); a liquid counts as the same whatever its level (10p's layDiff). The spawners as nether bricks.
 */
async function layDiff(site: SiteFixture, seen: string[] = [], at: P[] = []): Promise<number> {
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
        const want = isSpawner(x, y, z) ? "minecraft:nether_bricks" : site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the box is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:cave_air" && have === "minecraft:air");
        if (same) {
          flush();
          continue;
        }
        cells++;
        at.push({ x, y, z });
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

/** The place laid in place, the bot waiting on the Nether's roof over it meanwhile (its chunks at the client). */
async function layPlace(): Promise<void> {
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
  const t = Date.now();
  await nether(`fill ${K.x0} ${K.y1 + 1} ${K.z0} ${K.x1} ${K.y1 + 1} ${K.z1} minecraft:air replace minecraft:lava`);
  // The coordinator's review of 25a2: 14u's place z11t lays this fixture too and lets its lava run (its UNSETTLED_MOST), so on
  // a world 14u laid in, the box's lava still runs and the lay below never settled ("530, 414, 401, 388 cells set"). The box's
  // lava is cleared first, layer by layer, as 14u's own lay does; the lay then sets the fixture's lava again.
  const dy = Math.max(1, Math.floor(32768 / ((K.x1 - K.x0 + 1) * (K.z1 - K.z0 + 1))));
  for (let y = K.y0; y <= K.y1; y += dy) await nether(`fill ${K.x0} ${y} ${K.z0} ${K.x1} ${Math.min(K.y1, y + dy - 1)} ${K.z1} minecraft:air replace minecraft:lava`).catch(() => "");
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the box at the client", 30000);
  let set = 0;
  const passes: number[] = [];
  let left: string[] = [];
  let at: P[] = [];
  for (let pass = 0; pass < 4; pass++) {
    left = [];
    at = [];
    const n = await layDiff(site, left, at);
    passes.push(n);
    set += n;
    if (n === 0) break;
    await sleep(3000);
  }
  log(`laid in ${((Date.now() - t) / 1000).toFixed(1)} s: ${set} cells set (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.join(" | ")}` : ""}`);
  // The coordinator's review of 25a2: as 14u's lay of the same fixture, lava that keeps running in the box's far corners is no part
  // of the place; only an unsettled cell within UNSETTLED_NEAR of the bot's place refuses the case.
  const near = at.filter((c) => Math.hypot(c.x + 0.5 - BOT.x, c.z + 0.5 - BOT.z) <= UNSETTLED_NEAR);
  if (near.length > UNSETTLED_MOST || passes[passes.length - 1] > 800) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes; ${near.length} within ${UNSETTLED_NEAR} of the bot`);
  await clearBox();
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z11t-s4's kit at -23.66 s (the inventory of the run's observation), the cobbled deepslate in the hand. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 77], ["chest", "iron_chestplate", 213], ["legs", "iron_leggings", 217], ["feet", "iron_boots", 168]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 321)}`);
  await arena.cmd(`give {bot} ${SWORD === "iron" ? worn("iron_sword", 97) : worn("stone_sword", 51)}`);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 125)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 123)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 5)}`);
  await arena.cmd(`give {bot} ${worn("iron_helmet", 160)}`);
  await arena.cmd(`give {bot} ${worn("flint_and_steel", 63)}`);
  for (let i = 0; i < 2; i++) await arena.cmd("give {bot} minecraft:shield");
  for (const [item, n] of [["cobbled_deepslate", 98], ["raw_iron", 36], ["melon_slice", 24], ["gravel", 16], ["coal", 15], ["raw_gold", 14], ["feather", 13], ["cooked_chicken", 10], ["cooked_mutton", 7], ["arrow", 5], ["netherrack", 5], ["oak_log", 4], ["bone", 3], ["cooked_porkchop", 3], ["flint", 3], ["nether_bricks", 3], ["oak_door", 3], ["oak_boat", 2], ["stick", 2], ["torch", 2], ["crafting_table", 1], ["oak_planks", 1], ["tuff", 1], ["water_bucket", 1], ["white_wool", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "white_wool"), "the run's kit", 10000);
  const hold = bot.inventory.items().find((i) => i.name === "cobbled_deepslate");
  if (hold) await bot.equip(hold, "hand");
  await readyShield(bot).catch(() => false);
}

/** Health and food to the case's, the wither on for 10 s when `struck` (as after the run's first blow), no regeneration meanwhile. */
async function stateOf(c: Case, struck: boolean): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => bot.food <= c.food, `food down to the run's ${c.food}`, 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  if (c.health) {
    await arena.cmd(`damage {bot} ${20 - c.health.at} minecraft:magic`);
    if (c.health.wither) await arena.cmd("effect give {bot} minecraft:wither 10 0");
    await eventually(() => bot.health <= c.health!.at + 0.1, `health ${c.health.at}`, 5000);
  } else if (struck) {
    await arena.cmd("damage {bot} 2.5 minecraft:magic");
    await arena.cmd("effect give {bot} minecraft:wither 10 0");
    await eventually(() => bot.health <= 17.6, "health 17.5", 5000);
  }
}

async function summonSkeleton(p: P, name: string): Promise<void> {
  const out = await summonArmed(nether, `summon minecraft:wither_skeleton ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"],equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}}`);
  assert.match(out, /Summoned/, out);
}

const skeletons = (): Array<{ id: number; position: Vec3 }> =>
  Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && e.name === "wither_skeleton" && e.position && e.isValid !== false && (e as { health?: number }).health !== 0) as Array<{ id: number; position: Vec3 }>;

interface Outcome {
  died: boolean;
  by: string;
  lowest: number;
  end: number;
  lost: number;
  blowsUp: number;
  blowsDown: number;
  blocked: number;
  witherHurts: number;
  witherSeconds: number;
  otherHurts: string[];
  killed: string[];
  south: number;
  strikes: number;
  started: string[];
  ended: string[];
  where: string;
  track: string[];
  seconds: number;
}

async function runCase(c: Case, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  await layPlace();
  await runKit();
  await nether(`tp {bot} ${c.bot.x} ${c.bot.y} ${c.bot.z} ${c.yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(c.bot.x, c.bot.y, c.bot.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await clearBox();
  await stateOf(c, START === "struck");
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.name === "wither_skeleton") delete bot.entities[e.id];
  if (knobs && ARM !== "tree" && "stoneSword" in knobs) knobs.stoneSword = ARM === "fight";
  if (knobs && "loneStand" in knobs) (knobs as { loneStand?: boolean }).loneStand = LONE === "stand" ? true : LONE === "flee" ? false : (knobs as { loneStand?: boolean }).loneStand;
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const ended: string[] = [];
  const otherHurts: string[] = [];
  const track: string[] = [];
  let lowest = bot.health;
  let lastHealth = bot.health;
  let lost = 0;
  let blowsUp = 0;
  let blowsDown = 0;
  let blocked = 0;
  let witherHurts = 0;
  let witherMs = 0;
  let strikes = 0;
  let by = "";
  let south = c.bot.z;
  const deathsBefore = deaths;
  let over = false;
  const witherId = bot.registry.effectsByName?.Wither?.id;
  const withering = (): boolean => witherId !== undefined && !!(bot.entity?.effects as unknown as Record<number, unknown> | undefined)?.[witherId];
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec().toFixed(1)} ${d.name}: ${d.why.slice(0, 160)}`);
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    ended.push(`${sec().toFixed(1)} ${d.name}: ${String(d.outcome ?? "").slice(0, 300)}`);
    log(`${sec().toFixed(2)} END ${d.name}: ${String(d.outcome ?? "")}`);
  };
  const onStall = (what: string): void => log(`${sec().toFixed(2)} STALL ${what}`);
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    if (bot.health < lastHealth) {
      lost += lastHealth - bot.health;
      log(`${sec().toFixed(2)} HEALTH ${r1(lastHealth)} -> ${r1(bot.health)} shield ${bot.usingHeldItem ? "up" : "down"} ${arena.body.reflexes.reacting ?? "-"}`);
    }
    lastHealth = Math.max(0, bot.health);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    const types = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];
    const type = types[p.sourceTypeId] ?? String(p.sourceTypeId);
    if (type === "mob_attack" && cause?.name === "wither_skeleton") {
      if (bot.usingHeldItem) blowsUp += 1;
      else blowsDown += 1;
      log(`${sec().toFixed(2)} BLOW shield ${bot.usingHeldItem ? "up" : "down"} at ${fmt(bot.entity.position)} from ${cause.id} ${fmt(cause.position)} ${arena.body.reflexes.reacting ?? "-"}`);
    } else if (type === "wither") witherHurts += 1;
    else {
      otherHurts.push(`${sec().toFixed(1)} ${type}`);
      log(`${sec().toFixed(2)} HURT ${type}`);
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
  // The bot's own strikes (its arm's swing at an entity).
  const attack = bot.attack.bind(bot) as unknown as (...args: unknown[]) => unknown;
  (bot as unknown as { attack: (...args: unknown[]) => unknown }).attack = (...args: unknown[]): unknown => {
    if ((args[0] as { name?: string })?.name === "wither_skeleton") strikes += 1;
    return attack(...args);
  };
  // The tick log: the first 8 s each tick, then every 5th.
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    const e = bot.entity;
    if (!e?.position) return;
    if (bot.health > 0 && String(bot.game.dimension).includes("nether") && e.position.z > south) south = e.position.z;
    if (!logFile || (sec() > 8 && ticks % 5 !== 0)) return;
    const cs = ["forward", "back", "left", "right", "jump", "sprint", "sneak"].filter((k) => bot.getControlState(k as never)).join("+") || "-";
    const sk = skeletons().map((s) => `${s.id}@${fmt(s.position)}/${r1(s.position.distanceTo(e.position))}`).join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} h${r1(bot.health)} ${e.onGround ? "G" : "A"} ${cs} ${bot.usingHeldItem ? "USE" : ""} hand ${bot.heldItem?.name ?? "-"} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} | ${sk}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("flight_stall" as never, onStall as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  bot._client.on("sound_effect", onSound);
  const stopLag = watchLoopLag((lag) => log(`${sec().toFixed(2)} LOOP_LAG ${lag.ms} ms during ${lag.during ?? "?"}`), () => undefined);
  log(`==== ${c.name} rep ${rep} start ${START} sword ${SWORD} arm ${ARM} lone ${LONE}${knobs ? ` (knobs fight ${knobs.fight}, stoneSword ${String(knobs.stoneSword)}, loneStand ${String((knobs as { loneStand?: boolean }).loneStand)})` : " (no knob)"} at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food} withering ${withering()}`);
  for (const s of c.skeletons) await summonSkeleton(s.at, s.name);
  // Which entity is which: the one nearest each summon's spot once the client has them; a kill is the client's death event.
  const ids = new Map<number, string>();
  await eventually(() => {
    ids.clear();
    for (const s of c.skeletons) {
      const at = new Vec3(s.at.x, s.at.y, s.at.z);
      const e = skeletons().filter((k) => !ids.has(k.id)).sort((a, b) => a.position.distanceTo(at) - b.position.distanceTo(at))[0];
      if (e && e.position.distanceTo(at) < 2) ids.set(e.id, s.name);
    }
    return ids.size === c.skeletons.length;
  }, "the summoned skeletons at the client", 5000).catch(() => undefined);
  const killed: string[] = [];
  const onDead = (e: { id: number }): void => {
    const name = ids.get(e.id);
    if (name && !killed.includes(name)) {
      killed.push(name);
      log(`${sec().toFixed(2)} KILLED ${name} (${e.id})`);
    }
  };
  bot.on("entityDead", onDead as never);
  log(`${sec().toFixed(2)} ids ${[...ids.entries()].map(([id, n]) => `${n}=${id}`).join(" ")}`);
  if (START === "primed" && !c.health) {
    // The run's sequence: A's first blow lands (in the run in the shield's raise), the wither on, then the reflexes.
    const struck = Date.now();
    await eventually(() => blowsDown + blowsUp > 0 || Date.now() - struck > 8000, "A's first blow", 9000).catch(() => undefined);
    log(`${sec().toFixed(2)} primed: ${blowsDown + blowsUp} blow(s), health ${r1(bot.health)}, withering ${withering()} at ${fmt(bot.entity.position)}`);
  }
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      await arena.body.runProgram(`await mc.wait(${PROGRAM_MS}); return "waited";`, { timeoutMs: 60000 }).catch(() => undefined);
      if (over || deaths !== deathsBefore) break;
      await sleep(MODEL_TURN_MS);
    }
  })();
  let lastTrack = 0;
  let lastWither = Date.now();
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore) {
      const now = Date.now();
      if (withering()) witherMs += now - lastWither;
      lastWither = now;
      if (now - lastTrack >= 2000 && track.length < 40) {
        lastTrack = now;
        const p = bot.entity.position;
        const near = skeletons().map((s) => r1(s.position.distanceTo(p))).sort((a, b) => a - b);
        track.push(`${sec().toFixed(0)} ${fmt(p)} h${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} ws[${near.join(",")}]`);
      }
      await sleep(100);
    }
  } finally {
    over = true;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("flight_stall" as never, onStall as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("sound_effect", onSound);
    (bot as unknown as { attack: unknown }).attack = attack;
    bot.removeListener("entityDead", onDead as never);
    stopLag();
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const p = bot.entity.position;
  const where = fmt(p);
  const end = died ? 0 : r1(bot.health);
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, lowest: died ? 0 : r1(lowest), end, lost: r1(lost), blowsUp, blowsDown, blocked, witherHurts, witherSeconds: r1(witherMs / 1000), otherHurts, killed, south: r1(south - c.bot.z), strikes, started, ended, where, track, seconds: r1(seconds) };
}

for (const c of CASES) {
  if (!ONLY.includes(c.name)) continue;
  for (let rep = 1; rep <= REPS; rep++) {
    test(`12x ${c.name} ${START} ${SWORD} ${ARM} ${LONE} rep ${rep}: wither skeletons on the fortress bridge`, { timeout: CASE_MS + 240_000 }, async (t) => {
      if ((ARM !== "tree" && !(knobs && "stoneSword" in knobs)) || (LONE !== "tree" && !(knobs && "loneStand" in knobs))) {
        t.skip("the tree has no such knob");
        return;
      }
      const o = await runCase(c, rep);
      const line = `MEASURE ${c.name} ${START} ${SWORD} ${ARM} ${LONE} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, lost ${o.lost}, blows ${o.blowsUp + o.blowsDown} (up ${o.blowsUp}, down ${o.blowsDown}), blocked ${o.blocked}, wither hurts ${o.witherHurts} (${o.witherSeconds} s on), other ${o.otherHurts.length ? o.otherHurts.join(" ") : "none"}, strikes ${o.strikes}, killed ${o.killed.length ? o.killed.join("") : "none"} of ${c.skeletons.length}, south ${o.south}, ${o.seconds} s, at ${o.where}`;
      for (const l of [line, `  started: ${o.started.join(" | ")}`, `  ended: ${o.ended.join(" | ")}`, `  track: ${o.track.join("; ")}`]) {
        t.diagnostic(l);
        console.log(l);
        log(l);
      }
    });
  }
}
