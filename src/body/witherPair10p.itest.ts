// Round 10p on the server: two wither skeletons at a bot in full gear (z10j-s1, the line 2b3fbce, server 1, 64.0 min,
// "burned to a crisp while fighting Blaze"). In the run: a golden helmet, iron chestplate, leggings and boots (15 points), a
// shield in the off hand and 2 more, an iron sword, the stone pickaxe in the hand. Twice the defend reflex began at a wither
// skeleton and was cut at once for the group's flight (two of them, the need 2 with the wither effect on after the first
// blow); the second flight began on a netherrack slope below the fortress's bridge, stood 1.5 s ("away from the group: 0.4
// in 1.5 s, wither_skeleton 1.4 off") with the shield down, 4 blows in 3 s (20 to 8.5), the wither, a blaze's fireball and
// the fire on the way out: dead.
//
// The place is the fixture 10p-z10j-corridor (server 1's world after the death, read by dumpSite.ts), laid in place before
// each rep, its blaze spawner (-1077, 63, 2237) set as nether bricks (the blazes are no part of this measure); natural spawning
// off, easy, vanilla perception, the run's kit at the meeting (the stone pickaxe in the hand). The model's rhythm: a program
// (mc.wait 6 s), 4 s of the model's turn, again; the reflexes cut it as they would the model's.
// Cases (WITHER10P names them, default "slope,gate,corridor"):
//  - "slope": the second meeting (63.684): the bot on the slope at (-1031.5, 61, 2289.5) facing west, A (#12311) 2.2 off up the
//    slope at (-1033.3, 62, 2290.4) (the run's (-1033.3, 63.8, 2290.4), 3 off, in the air), B (#12312) 5.8 off below on the
//    bot's own way up the slope's east face at (-1028.5, 58, 2293.5) (the run's (-1028.3, 58.5, 2294.7), 6.7 off, in the air:
//    on its way up after the bot); food 19.
//  - "gate": the same at the run's stall (63.72: "away from the group: 0.4 in 1.5 s, wither_skeleton 1.4 off"): A in the cell
//    (-1033, 62, 2289), 1.4 off, the one step up the ridge from the bot's ledge (the flight's way north goes through it; the
//    run's first blow in the flight came from (-1032.3, 62.5, 2289.3)).
//  - "corridor": the first meeting (62.277): the bot in the bridge's crossing doorway at (-1074.2, 66, 2287.5) facing west, A
//    (#12312) 1.4 off in the bridge at (-1075.5, 66, 2286.8), B (#12311) 6.7 off on its north wall at (-1080.7, 67, 2288.5);
//    food 16.
// WITHER10P_START: "struck" (default: the run's moment the flight began, after the first blow: health 17.5, the wither effect
// on for 10 s), "met" (health 20, no effect: the defend's start) or "primed" (health 20, the reflexes off until A's first blow
// lands, then on: the run's sequence, the flight beginning with A at hand and its attack under way). WITHER10P_ARM: "flee"
// (default) or "fight": the tree's witherPair.ts knobs set so, when the tree has them (the line has none: "flee" only):
// "flee" the pair's fight off and the stall's shield on (the round's flight), "fight" both on.
// WITHER10P_REPS the reps (default 1), WITHER10P_MS a case's time (default 40 s), WITHER10P_LOG a file for the tick log.
// Measured per rep (one MEASURE line): alive, the lowest health, the blows (shield up or down at each), the blows blocked, the
// wither's hurts and its seconds, the other hurts, the skeletons killed, the flight's stalls, the seconds to the last blow,
// the reactions, where it ended.
// Run with: npx tsx tools/coordinator/lockrun.ts 1 "10p wither" --limit 30 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/witherPair10p.itest.ts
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

const ONLY = (process.env.WITHER10P ?? "slope,gate,corridor").split(",").map((s) => s.trim()).filter(Boolean);
const START = (process.env.WITHER10P_START ?? "struck").trim();
const ARM = (process.env.WITHER10P_ARM ?? "flee").trim();
const REPS = Math.max(1, Number(process.env.WITHER10P_REPS ?? 1));
const CASE_MS = Number(process.env.WITHER10P_MS ?? 40_000);
const LOG = process.env.WITHER10P_LOG ?? "";
const SITE = "10p-z10j-corridor";
const TAG = "w10p";
const PROGRAM_MS = 6000;
const MODEL_TURN_MS = 4000;
const SPAWNER = { x: -1077, y: 63, z: 2237 };

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

interface Case {
  name: string;
  bot: P;
  yaw: number;
  a: P;
  b: P;
  food: number;
}
const CASES: Case[] = [
  { name: "slope", bot: { x: -1031.5, y: 61, z: 2289.5 }, yaw: 90, a: { x: -1033.3, y: 62, z: 2290.4 }, b: { x: -1028.5, y: 58, z: 2293.5 }, food: 19 },
  { name: "gate", bot: { x: -1031.5, y: 61, z: 2289.5 }, yaw: 90, a: { x: -1032.5, y: 62, z: 2289.5 }, b: { x: -1028.5, y: 58, z: 2293.5 }, food: 19 },
  { name: "corridor", bot: { x: -1074.2, y: 66, z: 2287.5 }, yaw: 90, a: { x: -1075.5, y: 66, z: 2286.8 }, b: { x: -1080.7, y: 67, z: 2288.5 }, food: 16 }
];

// The round's knob, when the tree has it (the line has none: the file runs on both).
let knobs: { fight: boolean; stallShield: boolean } | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  knobs = (require("./witherPair") as { witherPairKnobs?: { fight: boolean; stallShield: boolean } }).witherPairKnobs ?? null;
} catch {
  knobs = null;
}

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

before(async () => {
  arena = await openArena("Wither10p");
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
  if (knobs) {
    knobs.fight = true;
    knobs.stallShield = true;
  }
  if (arena) setPerception(arena.bot, OPEN);
  const K = readSite(SITE).kept;
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}]`).catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob and item of the box and round it (the run's own skeletons, piglins and blazes are still in this world). */
async function clearBox(): Promise<void> {
  const K = readSite(SITE).kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}]`).catch(() => undefined);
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

/**
 * The fixture's cells the world (the client's view) holds otherwise, set (solids and air first, liquids last, runs along x
 * as fills); a liquid counts as the same whatever its level. Not siteFixture.ts laySite: its slices filled solid first made
 * the box's top (y 84) solid for a moment, the lava falls from above spread over it as a sheet at y 85, and the sheet stayed,
 * fed, pouring into the box at 265 new places once the top was air again (the first probes of this round: a rep died in
 * such lava on the bridge). The spawner as nether bricks. Returns the cells set.
 */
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
        const want = x === SPAWNER.x && y === SPAWNER.y && z === SPAWNER.z ? "minecraft:nether_bricks" : site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the box is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have;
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

/**
 * The place laid in place, the bot waiting on the Nether's roof over it meanwhile (its chunks at the client); its spawner as
 * nether bricks. First the lava at y 85 over the box (a sheet an earlier lay made: see layDiff) taken out; the falls from
 * above refill their own columns straight down.
 */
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
    // Unfed flows decay meanwhile (the Nether's lava a step each 10 ticks).
    await sleep(3000);
  }
  log(`laid in ${((Date.now() - t) / 1000).toFixed(1)} s: ${set} cells set (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.join(" | ")}` : ""}`);
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  await clearBox();
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z10j-s1's kit at 63.68 (the inventory of the run's observation), the stone pickaxe in the hand. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 75], ["chest", "iron_chestplate", 227], ["legs", "iron_leggings", 212], ["feet", "iron_boots", 182]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 290)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 57)}`);
  await arena.cmd(`give {bot} ${worn("iron_sword", 169)}`);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 242)}`);
  await arena.cmd(`give {bot} ${worn("iron_helmet", 154)}`);
  for (let i = 0; i < 2; i++) await arena.cmd("give {bot} minecraft:shield");
  for (const [item, n] of [["cobblestone", 57], ["bread", 25], ["netherrack", 24], ["coal", 21], ["gravel", 16], ["feather", 8], ["oak_planks", 8], ["oak_log", 6], ["string", 5], ["cooked_beef", 3], ["cooked_chicken", 3], ["cooked_mutton", 3], ["oak_door", 3], ["potato", 3], ["chicken", 2], ["flint", 2], ["gray_wool", 2], ["oak_boat", 2], ["stick", 2], ["white_wool", 2], ["crafting_table", 1], ["ender_pearl", 1], ["flint_and_steel", 1], ["light_gray_wool", 1], ["water_bucket", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the run's kit", 10000);
  const pick = bot.inventory.items().find((i) => i.name === "stone_pickaxe");
  if (pick) await bot.equip(pick, "hand");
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
  if (struck) {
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
  blowsUp: number;
  blowsDown: number;
  blocked: number;
  witherHurts: number;
  witherSeconds: number;
  otherHurts: string[];
  killed: number;
  stalls: string[];
  lastBlow: number;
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
  // "primed": no blow taken yet (stateOf leaves health 20); the blows' counter starts with the summons.
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.name === "wither_skeleton") delete bot.entities[e.id];
  if (knobs) {
    knobs.fight = ARM === "fight";
    knobs.stallShield = true;
  }
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const ended: string[] = [];
  const stalls: string[] = [];
  const otherHurts: string[] = [];
  const track: string[] = [];
  let lowest = bot.health;
  let blowsUp = 0;
  let blowsDown = 0;
  let blocked = 0;
  let witherHurts = 0;
  let witherMs = 0;
  let lastBlow = 0;
  let by = "";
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
  const onStall = (what: string): void => {
    stalls.push(`${sec().toFixed(1)} ${what}`);
    log(`${sec().toFixed(2)} STALL ${what}`);
  };
  const onPlan = (d: Record<string, unknown>): void => log(`${sec().toFixed(2)} PLAN ${JSON.stringify(d)}`);
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    const types = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];
    const type = types[p.sourceTypeId] ?? String(p.sourceTypeId);
    if (type === "mob_attack" && cause?.name === "wither_skeleton") {
      if (bot.usingHeldItem) blowsUp += 1;
      else blowsDown += 1;
      lastBlow = sec();
      log(`${sec().toFixed(2)} BLOW shield ${bot.usingHeldItem ? "up" : "down"} at ${fmt(bot.entity.position)} from ${fmt(cause.position)} ${arena.body.reflexes.reacting ?? "-"}`);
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
  // The tick log: the first 8 s each tick, then every 10th.
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    if (!logFile || (sec() > 8 && ticks % 10 !== 0)) return;
    const e = bot.entity;
    if (!e?.position) return;
    const cs = ["forward", "back", "left", "right", "jump", "sprint", "sneak"].filter((k) => bot.getControlState(k as never)).join("+") || "-";
    const sk = skeletons().map((s) => `${s.id}@${fmt(s.position)}/${r1(s.position.distanceTo(e.position))}`).join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} v(${r1(e.velocity.x)},${r1(e.velocity.y)},${r1(e.velocity.z)}) ${e.onGround ? "G" : "A"} ${cs} yaw ${r1((e.yaw * 180) / Math.PI)} ${bot.usingHeldItem ? "USE" : ""} hand ${bot.heldItem?.name ?? "-"} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} moving ${bot.pathfinder.isMoving() ? 1 : 0} | ${sk}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("flight_stall" as never, onStall as never);
  bot.on("flight_plan" as never, onPlan as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  bot._client.on("sound_effect", onSound);
  // A hold of the event loop over 200 ms, what the body ran then (two probe reps stood 20 s and more with nothing moving).
  const stopLag = watchLoopLag((lag) => log(`${sec().toFixed(2)} LOOP_LAG ${lag.ms} ms during ${lag.during ?? "?"}`), () => undefined);
  log(`==== ${c.name} rep ${rep} start ${START} arm ${ARM}${knobs ? ` (knobs fight ${knobs.fight}, stall shield ${knobs.stallShield})` : " (no knob)"} at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food} withering ${withering()}`);
  await summonSkeleton(c.a, "A");
  await summonSkeleton(c.b, "B");
  if (START === "primed") {
    // The run's sequence: A's first blow lands (in the run 240 ms into the defend, the shield not yet up), the wither on,
    // then the reflexes; here the bot stands with the reflexes off until that blow (A's attack under way, as in the run).
    const struck = Date.now();
    await eventually(() => blowsDown + blowsUp > 0 || Date.now() - struck > 8000, "A's first blow", 9000).catch(() => undefined);
    log(`${sec().toFixed(2)} primed: ${blowsDown + blowsUp} blow(s), health ${r1(bot.health)}, withering ${withering()} at ${fmt(bot.entity.position)}`);
  }
  arena.body.reflexes.start();
  // The model's rhythm: a program, the model's turn, again.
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
        log(`${sec().toFixed(2)} HEAP ${Math.round(process.memoryUsage().heapUsed / 1e6)} MB`);
      }
      await sleep(100);
    }
  } finally {
    over = true;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("flight_stall" as never, onStall as never);
    bot.removeListener("flight_plan" as never, onPlan as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("sound_effect", onSound);
    stopLag();
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const p = bot.entity.position;
  const where = fmt(p);
  const end = died ? 0 : r1(bot.health);
  // Killed: the test's skeletons gone from the world (the server's word).
  let killed = 0;
  for (const name of ["A", "B"]) if (!/passed/i.test(await nether(`execute if entity @e[type=minecraft:wither_skeleton,tag=${TAG}${name}]`).catch(() => "passed"))) killed += 1;
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, lowest: died ? 0 : r1(lowest), end, blowsUp, blowsDown, blocked, witherHurts, witherSeconds: r1(witherMs / 1000), otherHurts, killed, stalls, lastBlow: r1(lastBlow), started, ended, where, track, seconds: r1(seconds) };
}

for (const c of CASES) {
  if (!ONLY.includes(c.name)) continue;
  for (let rep = 1; rep <= REPS; rep++) {
    test(`10p ${c.name} ${START} ${ARM} rep ${rep}: two wither skeletons at the geared bot`, { timeout: CASE_MS + 240_000 }, async (t) => {
      if (ARM === "fight" && !knobs) {
        t.skip("the tree has no witherPair knob");
        return;
      }
      const o = await runCase(c, rep);
      const line = `MEASURE ${c.name} ${START} ${ARM} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, blows ${o.blowsUp + o.blowsDown} (up ${o.blowsUp}, down ${o.blowsDown}), blocked ${o.blocked}, wither hurts ${o.witherHurts} (${o.witherSeconds} s on), other ${o.otherHurts.length ? o.otherHurts.join(" ") : "none"}, killed ${o.killed}, stalls ${o.stalls.length}, last blow at ${o.lastBlow} s, ${o.seconds} s, at ${o.where}`;
      for (const l of [line, `  started: ${o.started.join(" | ")}`, `  ended: ${o.ended.join(" | ")}`, `  stalls: ${o.stalls.join(" | ")}`, `  track: ${o.track.join("; ")}`]) {
        t.diagnostic(l);
        console.log(l);
        log(l);
      }
    });
  }
}
