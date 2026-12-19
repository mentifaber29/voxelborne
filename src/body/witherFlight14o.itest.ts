// Round 14o on the server: three wither skeletons at the north end of a fortress corridor, the bot walking in to its portal
// (z14e-s5, the line d64ef2a1, server 5, 152.5 min, "slain by Wither Skeleton" at (1334, 66, 511), docs/phases/14o.md). In the
// run: full iron (the helmet 138 of 165, the chestplate 136 of 240, the leggings 121 of 225, the boots 91 of 195), the shield in
// the off hand at 63 of 336, an iron sword (160 of 250), 8 blaze rods, 15 pearls, health and food 20. The model's
// mc.goTo({ x: 1321, y: 66, z: 534 }, { fortress: true }) to its portal (inside the fortress's east-west corridor at z 532..535)
// climbed out of the lower corridor (y 60) onto the north end of the north-south corridor (x 1332..1334, its floor y 65, a
// roof at y 69); at -10.3 s `flee_group` "3 wither_skeleton (nearest 3.1); weight 3 of 3" ran south past them, west into the
// junction at z 499..503, back and south to z 514: seven blows in 10 s, every one with the shield down, 20 to 0. The flight's
// group held a skeleton heard below (-18.6 s), out of sight: no 13u dead end read (deadEnd.ts unseenShooterKnobs, the fix).
//
// The place is the fixture 14o-z14e-s5-corridor (server 5's world copy at the death, read offline with regionSite.ts), laid in
// place before each rep by its differences (14l's laySite), its two blaze spawners set as nether bricks (no blazes in the run's
// last minute; they are no part of this measure); natural spawning off, easy, vanilla perception, the run's kit at -10.3 s.
// The fortress book: what the run's eyes had seen of this fortress (WITHER14O_SEED "run", default: testing/z14eSeen.ts, 1478
// blocks in 119 cells read offline along the run's track), every fortress block of the fixture ("all"), or none ("none": only
// what the drill's eyes see); the rods' cooloff over (the run's rods were 47 min old): the 14l zone acts as in the run once
// the program's {fortress: true} walk is cut.
// The model's rhythm: the run's call (its goTo with {fortress: true}), cut by a reflex, 3 s, the same call again; a rep ends at
// the death, at WITHER14O_MS (default 60 s), or 5 s after the walk reached the portal (the walk's own "ok", not a flight
// passing by it).
// The mobs: three wither skeletons with stone swords south of the bot, a skeleton with a bow in the lower corridor out of its
// sight (WITHER14O_SKELETON "lower", default, or "none"); the cases (WITHER14O_CASE) below.
// Arms (WITHER14O_ARMS, default "line,fix", alternating which comes first): "line" the tree's knobs as they are with this
// round's off (deadEnd.ts unseenShooterKnobs.out false); "fix" this round's knob on. Diagnosis arms on the line's other
// knobs: "meet" (12r's flightStrikerKnobs.meet on for every group), "nozone" (bastionKnobs.flights off: the flight's refuges
// not kept out of the fortress zone), "noahead" (deadEndAheadKnobs.refuge off: 14j's dead end ahead not passed over).
// Measured per rep (one MEASURE line): alive, the lowest health, the wither skeletons' blows (the shield up or down when each
// landed), the blows blocked, the wither's hurts, the bot's strikes, the skeletons killed, the portal reached (s), the flights'
// refuges, the reactions.
// Env: WITHER14O_REPS (pairs, default 1), WITHER14O_LOG (an event and tick log), WITHER14O_STOP (a file whose presence stops
// before the next rep). The record's sets: WITHER14O_CASE=run WITHER14O_REPS=6 on servers 7 and 8, "step" on 8.
// Run: npx tsx tools/coordinator/lockrun.ts 7 "14o drill" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/witherFlight14o.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { FORTRESS_ZONE_BLOCKS, bastionKnobs, fortressZoneKnobs, fortressZones, forgetBastions, noteFortressBlocks, noteFortressCells } from "./bastion";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { deadEndAheadKnobs } from "./deadEnd";
import * as deadEndModule from "./deadEnd";
import { flightStrikerKnobs } from "./flightStriker";
import { forgetFortressSightings } from "./fortressSight";
import { soundName } from "./hearing";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { Z14E_SEEN_CELLS } from "./testing/z14eSeen";
import { summonArmed } from "./testing/spawnHand";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;
const ARMS = (process.env.WITHER14O_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.WITHER14O_REPS ?? 1));
const CASE_MS = Number(process.env.WITHER14O_MS ?? 60_000);
const SEED = (process.env.WITHER14O_SEED ?? "run").trim();
const LOG = process.env.WITHER14O_LOG ?? "";
const STOP = process.env.WITHER14O_STOP ?? "";
const SITE = "14o-z14e-s5-corridor";
const TAG = "w14o";
const MODEL_TURN_MS = 3000;
const SPAWNERS: P[] = [
  { x: 1292, y: 63, z: 507 },
  { x: 1320, y: 69, z: 542 }
];
/** A rep ends this long after the walk reached the portal (the model's turn and mc.enterPortal's step in). */
const PORTAL_AFTER_S = 5;
const GO = "const r = await mc.goTo({ x: 1321, y: 66, z: 534 }, { range: 4, timeoutMs: 180000, fortress: true });\nreturn { position: r.position, distance: r.distance };";
/**
 * The bot at the corridor's north end (the run's -10.3 s: (1332.7, 66, 495.5), in the air over its own stair), facing south;
 * WITHER14O_CASE "step": on the basalt step at the corridor's end over them (the run's first blow at -9.3 s: (1333.6, 67.3, 496.9)).
 */
const BOT: P = (process.env.WITHER14O_CASE ?? "run").trim() === "step" ? { x: 1333.5, y: 67, z: 497.5 } : { x: 1333.5, y: 66, z: 495.5 };
/** The three where the run's blows came from (#24017 and #24056 at (1333.4, 66, 498.4) and (1333.5, 66, 498.7), #24016 later in the junction). */
/**
 * A skeleton where the run's ears had one (-18.6 s: "skeleton heard 6 blocks away" from (1329, 60, 489), the lower corridor),
 * out of the bot's sight (the run's group read named none): within the flight's 14 it is of the flight's group, which is then
 * no group of wither skeletons alone (13u's dead end, 14j's dead end ahead not read). WITHER14O_SKELETON "lower" (default) or "none".
 */
const SKELETON_AT = (process.env.WITHER14O_SKELETON ?? "lower").trim();
const SKELETON: P = { x: 1336.5, y: 60, z: 488.5 };
/**
 * WITHER14O_CASE: "run" (default) the third in the corridor's crossing south of them; "west" the third in the crossing's west
 * arm, where #24016 first struck from ((1329.9, 66, 502.3) at -5.5 s); "step" as "run", the bot on the step over them.
 */
const CASE = (process.env.WITHER14O_CASE ?? "run").trim();
const WITHERS: P[] = [
  { x: 1333.5, y: 66, z: 498.5 },
  { x: 1332.5, y: 66, z: 499.5 },
  CASE === "west" ? { x: 1329.5, y: 66, z: 501.5 } : { x: 1333.5, y: 66, z: 502.0 }
];

// The knobs as the tree has them (the line has no 14o knob: the file runs on both).
const roundKnobs = (deadEndModule as unknown as { unseenShooterKnobs?: { out: boolean } }).unseenShooterKnobs ?? null;
const roundWere = roundKnobs ? { ...roundKnobs } : null;
const strikerWere = { ...flightStrikerKnobs };
const bastionWere = { ...bastionKnobs };
const zoneWere = { ...fortressZoneKnobs };
const aheadWere = { ...deadEndAheadKnobs };
const hasRoundKnob = roundKnobs !== null;

function setArm(arm: string): void {
  Object.assign(flightStrikerKnobs, strikerWere);
  Object.assign(bastionKnobs, bastionWere);
  Object.assign(fortressZoneKnobs, zoneWere);
  Object.assign(deadEndAheadKnobs, aheadWere);
  // The run's rods were 47 min old: the zone's cooloff long over.
  fortressZoneKnobs.cooloffMs = 0;
  // 14o (deadEnd.ts unseenShooterKnobs): on in "fix", off in every other arm (the line's reads).
  if (roundKnobs) roundKnobs.out = arm === "fix";
  if (arm === "meet") flightStrikerKnobs.meet = true;
  if (arm === "nozone") bastionKnobs.flights = false;
  if (arm === "noahead") deadEndAheadKnobs.refuge = false;
}

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

before(async () => {
  arena = await openArena("Wither14o");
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
  Object.assign(flightStrikerKnobs, strikerWere);
  Object.assign(bastionKnobs, bastionWere);
  Object.assign(fortressZoneKnobs, zoneWere);
  Object.assign(deadEndAheadKnobs, aheadWere);
  if (roundKnobs && roundWere) Object.assign(roundKnobs, roundWere);
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await clearSite(readSite(SITE)).catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob and item of the box and round it (a rep's skeletons that followed a flight out of the box among them). */
async function clearSite(site: SiteFixture): Promise<void> {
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
const isSpawner = (x: number, y: number, z: number): boolean => SPAWNERS.some((s) => s.x === x && s.y === y && s.z === z);

/** The fixture's cells the client sees otherwise, set (solids first, liquids last): 14l's layDiff, the spawners as nether bricks. */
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
        const want = isSpawner(x, y, z) ? "minecraft:nether_bricks" : site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air") || (want === "minecraft:cave_air" && have === "minecraft:air");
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

/** The site laid in place (the bot on the Nether's roof over it meanwhile, its chunks at the client): 14l's. */
async function laySite(site: SiteFixture): Promise<void> {
  const bot = arena.bot;
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the site at the client", 60000);
  // The server's own Nether's lava round the box kept out: the ring and the layer over the box, where they hold lava, netherrack.
  for (const [a, b] of [
    [{ x: K.x0 - 1, y: K.y1 + 1, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1 + 2, z: K.z1 + 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1, z: K.z0 - 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z1 + 1 }, { x: K.x1 + 1, y: K.y1, z: K.z1 + 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z0 - 1 }, { x: K.x0 - 1, y: K.y1, z: K.z1 + 1 }],
    [{ x: K.x1 + 1, y: K.y0, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1, z: K.z1 + 1 }]
  ] as Array<[P, P]>) {
    const area = (b.x - a.x + 1) * (b.z - a.z + 1);
    const dy = Math.max(1, Math.floor(32768 / area));
    for (let y = a.y; y <= b.y; y += dy) await nether(`fill ${a.x} ${y} ${a.z} ${b.x} ${Math.min(b.y, y + dy - 1)} ${b.z} minecraft:netherrack replace minecraft:lava`).catch(() => "");
  }
  const t = Date.now();
  const passes: number[] = [];
  for (let pass = 0; pass < 8; pass++) {
    const n = await layDiff(site);
    passes.push(n);
    if (n === 0) break;
    await sleep(2000);
  }
  log(`laid ${site.name} in ${((Date.now() - t) / 1000).toFixed(1)} s (passes ${passes.join(", ")})`);
  if (passes[passes.length - 1] > 400) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  await clearSite(site);
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z14e-s5's kit at -10.3 s (the observation of turn 171 and the hotbar record at -15.2 s), the iron pickaxe in the hand. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "iron_helmet", 138], ["chest", "iron_chestplate", 136], ["legs", "iron_leggings", 121], ["feet", "iron_boots", 91]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 63)}`);
  const hotbar: Array<[string, number, number | undefined]> = [["crafting_table", 1, undefined], ["oak_boat", 1, undefined], ["iron_pickaxe", 1, 116], ["iron_sword", 1, 160], ["cooked_porkchop", 23, undefined], ["netherrack", 64, undefined], ["iron_sword", 1, 18], ["cooked_beef", 9, undefined], ["cobblestone", 18, undefined]];
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, left] = hotbar[i];
    await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(item, left)} ${n}`);
  }
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 250)}`);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 26)}`);
  await arena.cmd(`give {bot} ${worn("flint_and_steel", 63)}`);
  for (const [item, n] of [["netherrack", 106], ["coal", 19], ["arrow", 16], ["gravel", 16], ["ender_pearl", 15], ["oak_log", 12], ["feather", 10], ["iron_ingot", 10], ["blaze_rod", 8], ["basalt", 4], ["bone", 3], ["gold_ingot", 3], ["oak_door", 3], ["oak_planks", 3], ["blackstone", 2], ["bow", 1], ["crimson_fungus", 1], ["furnace", 1], ["warped_roots", 1], ["water_bucket", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the run's kit", 10000);
  bot.setQuickBarSlot(2);
  await readyShield(bot).catch(() => false);
}

/** Every fortress block of the fixture, as the run's eyes had seen this fortress (SEED "all"). */
function fixtureBricks(site: SiteFixture): Array<{ x: number; y: number; z: number; name: string }> {
  const K = site.kept;
  const out: Array<{ x: number; y: number; z: number; name: string }> = [];
  for (const [y, z, runs] of site.rows) {
    for (const [dx, length, i] of runs) {
      const name = site.palette[i].replace(/^minecraft:/, "").replace(/\[.*$/, "");
      if (!FORTRESS_ZONE_BLOCKS.has(name)) continue;
      for (let k = 0; k < length; k++) if (!isSpawner(K.x0 + dx + k, y, z)) out.push({ x: K.x0 + dx + k, y, z, name });
    }
  }
  return out;
}

async function summonSkeleton(p: P, name: string): Promise<void> {
  const out = await summonArmed(nether, `summon minecraft:wither_skeleton ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"],equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}}`);
  assert.match(out, /Summoned/, out);
}

/** The registry's damage types in id order (12x's list). */
const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

const skeletons = (): Array<{ id: number; position: Vec3 }> =>
  Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && e.name === "wither_skeleton" && e.position && e.isValid !== false && (e as { health?: number }).health !== 0) as Array<{ id: number; position: Vec3 }>;

interface Outcome {
  arm: string;
  died: boolean;
  by: string;
  lowest: number;
  blowsUp: number;
  blowsDown: number;
  blocked: number;
  witherHurts: number;
  strikes: number;
  killed: number;
  portalAt: number;
  refuges: string[];
  met: number;
  reactions: string;
  where: string;
  seconds: number;
}

async function runRep(arm: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  forgetBastions(bot);
  forgetFortressSightings(bot);
  const site = readSite(SITE);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await laySite(site);
  await runKit();
  await nether(`tp {bot} ${BOT.x} ${BOT.y} ${BOT.z} 0 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(BOT.x, BOT.y, BOT.z)) < 0.8 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  await clearSite(site);
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.name === "wither_skeleton") delete bot.entities[e.id];
  forgetBastions(bot);
  forgetFortressSightings(bot);
  if (SEED === "run") noteFortressCells(bot, Z14E_SEEN_CELLS);
  else if (SEED === "all") noteFortressBlocks(bot, fixtureBricks(site));
  setArm(arm);
  // The rep before's last program let go (its model loop's call may outlive the rep's end by a few seconds).
  if (arena.body.busy) {
    arena.body.interrupt("the rep's start");
    await eventually(() => !arena.body.busy, "the rep before's program ended", 20000).catch(() => undefined);
  }
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const deathsBefore = deaths;
  let lowest = bot.health;
  let blowsUp = 0;
  let blowsDown = 0;
  let blocked = 0;
  let witherHurts = 0;
  let strikes = 0;
  let by = "";
  let portalAt = -1;
  let met = 0;
  const refuges: string[] = [];
  const reactions: Record<string, number> = {};
  const onStart = (d: { name: string; why: string }): void => {
    reactions[d.name] = (reactions[d.name] ?? 0) + 1;
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    const text = String(d.outcome ?? "");
    const m = /met by the shield rule (\d+) time/.exec(text);
    if (m) met += Number(m[1]);
    log(`${sec().toFixed(2)} END ${d.name}: ${text}`);
  };
  const onPlan = (p: { refuge?: P | null; cells?: number; group?: number }): void => {
    const r = p.refuge ? `(${p.refuge.x},${p.refuge.y},${p.refuge.z})` : "none";
    if (refuges.length < 8) refuges.push(`${sec().toFixed(1)} ${r}`);
    log(`${sec().toFixed(2)} FLIGHT_PLAN refuge ${r} cells ${p.cells} group ${p.group} at ${fmt(bot.entity.position)}`);
  };
  const onAhead = (p: unknown): void => log(`${sec().toFixed(2)} FLIGHT_DEAD_END_AHEAD ${JSON.stringify(p).slice(0, 300)}`);
  const onStall = (what: unknown): void => log(`${sec().toFixed(2)} STALL ${JSON.stringify(what).slice(0, 200)}`);
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    if (cause?.name === "wither_skeleton") {
      if (bot.usingHeldItem) blowsUp += 1;
      else blowsDown += 1;
      log(`${sec().toFixed(2)} BLOW shield ${bot.usingHeldItem ? "up" : "down"} at ${fmt(bot.entity.position)} from ${cause.id} ${fmt(cause.position)} h ${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
    } else if (DAMAGE_TYPES[p.sourceTypeId] === "wither") witherHurts += 1;
    else log(`${sec().toFixed(2)} HURT ${cause?.name ?? "-"} ${DAMAGE_TYPES[p.sourceTypeId] ?? p.sourceTypeId}`);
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
  const attack = bot.attack.bind(bot) as unknown as (...args: unknown[]) => unknown;
  (bot as unknown as { attack: (...args: unknown[]) => unknown }).attack = (...args: unknown[]): unknown => {
    if ((args[0] as { name?: string })?.name === "wither_skeleton") strikes += 1;
    return attack(...args);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("flight_plan" as never, onPlan as never);
  bot.on("flight_dead_end_ahead" as never, onAhead as never);
  bot.on("flight_stall" as never, onStall as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot._client.on("damage_event", onDamage);
  bot._client.on("sound_effect", onSound);
  log(`==== rep ${rep} arm ${arm} case ${CASE} seed ${SEED} skeleton ${SKELETON_AT} knobs ${JSON.stringify(flightStrikerKnobs)} unseen ${JSON.stringify(roundKnobs)} flights ${bastionKnobs.flights} ahead ${deadEndAheadKnobs.refuge} at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food}`);
  for (let i = 0; i < WITHERS.length; i++) await summonSkeleton(WITHERS[i], `w${i}`);
  if (SKELETON_AT === "lower") {
    const out = await summonArmed(nether, `summon minecraft:skeleton ${SKELETON.x} ${SKELETON.y} ${SKELETON.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}s"],equipment:{mainhand:{id:"minecraft:bow",count:1}}}`);
    assert.match(out, /Summoned/, out);
  }
  await eventually(() => skeletons().length >= WITHERS.length, "the skeletons at the client", 5000).catch(() => undefined);
  const ids = new Set(skeletons().map((s) => s.id));
  let killed = 0;
  const onDead = (e: { id: number }): void => {
    if (ids.has(e.id)) {
      ids.delete(e.id);
      killed += 1;
      log(`${sec().toFixed(2)} KILLED ${e.id}`);
    }
  };
  bot.on("entityDead", onDead as never);
  let over = false;
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      const r = await arena.body.runProgram(GO, { timeoutMs: 240_000 }).catch((error: unknown) => ({ status: "error", error: { message: String(error) } }));
      log(`${sec().toFixed(2)} PROGRAM ${(r as { status: string }).status} ${JSON.stringify((r as { error?: unknown }).error ?? (r as { value?: unknown }).value ?? "").slice(0, 300)}`);
      if (over || deaths !== deathsBefore) break;
      if ((r as { status: string }).status === "ok" && portalAt < 0) portalAt = r1(sec());
      await sleep(MODEL_TURN_MS);
    }
  })();
  let tick = 0;
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore && !(portalAt >= 0 && sec() > portalAt + PORTAL_AFTER_S)) {
      const p = bot.entity.position;
      if (tick % 4 === 0) {
        const sk = skeletons().map((s) => `${s.id}@${fmt(s.position)}/${r1(s.position.distanceTo(p))}`).join(" ");
        log(`${sec().toFixed(2)} T ${fmt(p)} h${r1(bot.health)} ${bot.entity.onGround ? "G" : "A"} ${bot.usingHeldItem ? "USE" : ""} hand ${bot.heldItem?.name ?? "-"} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} zones ${fortressZones(bot).length} | ${sk}`);
      }
      tick++;
      await sleep(250);
    }
  } finally {
    over = true;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("flight_plan" as never, onPlan as never);
    bot.removeListener("flight_dead_end_ahead" as never, onAhead as never);
    bot.removeListener("flight_stall" as never, onStall as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("sound_effect", onSound);
    bot.removeListener("entityDead", onDead as never);
    (bot as unknown as { attack: unknown }).attack = attack;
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
    arm,
    died,
    by,
    lowest: died ? 0 : r1(lowest),
    blowsUp,
    blowsDown,
    blocked,
    witherHurts,
    strikes,
    killed,
    portalAt,
    refuges,
    met,
    reactions: Object.entries(reactions)
      .map(([k, v]) => `${k} ${v}`)
      .join(", "),
    where,
    seconds: r1(seconds)
  };
  const line = `MEASURE ${CASE} rep ${rep} ${JSON.stringify(out)}`;
  console.log(line);
  log(line);
  return out;
}

test("14o: three wither skeletons at the corridor's north end (z14e-s5), the line against the fix", { timeout: 6 * 3600_000 }, async (t) => {
  if (ARMS.includes("fix") && !hasRoundKnob) {
    t.skip("the tree has no 14o knob");
    return;
  }
  const all: Outcome[] = [];
  for (let rep = 1; rep <= REPS; rep++) {
    for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) {
      if (STOP && fs.existsSync(STOP)) {
        console.log(`STOP file ${STOP}: stopped before rep ${rep} ${arm}`);
        rep = REPS + 1;
        break;
      }
      all.push(await runRep(arm, rep));
    }
  }
  for (const arm of ARMS) {
    const of = all.filter((o) => o.arm === arm);
    const line = `SUMMARY ${CASE} ${arm}: ${of.length} reps, ${of.filter((o) => o.died).length} died, lowest ${of.map((o) => o.lowest).join("/")}, blows ${of.map((o) => `${o.blowsUp + o.blowsDown}(${o.blowsDown}d)`).join("/")}, blocked ${of.map((o) => o.blocked).join("/")}, killed ${of.map((o) => o.killed).join("/")}, portal ${of.map((o) => o.portalAt).join("/")}, met ${of.map((o) => o.met).join("/")}`;
    console.log(line);
    log(line);
    t.diagnostic(line);
  }
});
