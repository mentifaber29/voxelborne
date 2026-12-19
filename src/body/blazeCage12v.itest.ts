// Round 12v on the server (docs/phases/12v.md): z11s-s5 (the line 2b5cd61, server 5, 86.0 min, "EvalBot was slain by Wither
// Skeleton" at (455, 66, 308) in the Nether). At a fortress's blaze spawner (424, 69, 293): a small brick room (its floor y 68,
// walls one high and fences over them, open above; a way in from the north at (425, 69, 290) over the bot's own walkway of
// cobblestone, the room's south side open onto a stair down to a bridge at feet y 66) in the basalt deltas, a lava pool north.
// The model's `mc.blazeCage({spawner:{x:424,y:69,z:293},rods:7,minutes:7})` at health 20 and food 17 (no saturation: no
// natural healing below 18): 14 s on the way in and the plan, three blazes struck, then two fireballs with the shield up, 20
// to 10.6 in 7 s burning, and `flee_group` from "2 blaze (nearest 0.6), 1 wither_skeleton (nearest 4.3); weight 2 of 1.5" cut
// the call: 35 blocks in 10.8 s, a punch and a fireball on the way, the fire out at 1.8, the skeleton 3.5 behind at the end;
// the model's goTo back, and the skeleton's blow.
//
// The place is the fixture 12v-z11s-s5-spawner (server 5's region files after the death, read by regionSite.ts), laid in place
// before each rep (10p's layDiff: only the cells the world holds otherwise), the fires as air. Its spawner is the world's own,
// live (vanilla's RequiredPlayerRange 16, the run's), idle with BLAZE12V_SPAWNER=idle. Natural spawning off, easy, vanilla
// perception, the End run's mode on (the bow kept for the End: no thinning from range, as in the run).
// The run's kit at the call (5124 s of the run), the diamond sword, the worn shield in the off hand. Health 20, food 17, the
// saturation spent (the run's bar fell 20 to 17 just before the call). The model's rhythm: the run's program word for word,
// 3 s of the model's turn after it ends, again; below 18 health the run's next program (turn 151: a goTo back to the walkway
// north of the room), the reflexes' meals between.
// Cases (BLAZE12V names them, a comma list; default "run"):
//   run    the bot where the call began (426.5, 69, 288.5) on its walkway north of the room; two blazes where the run's
//          older ones flew (#16483 in the room's south opening, #16409 over its south-east corner); a wither skeleton on the
//          stair south of the room 3 s after the bot first catches fire (the run heard none at the call, one "south ~5"
//          22 s into it, 6 s after the first fireball's fire, and saw it 4.3 off on the stair at the flight).
//   fed    the same with a cooked porkchop eaten at the start: food 20, saturation 12.8 (the brief's question 3).
//   noskel the same as run with no wither skeleton (2 or more blazes alone are no group: the cage's own walls).
// BLAZE12V_REPS the reps (default 1), BLAZE12V_MS a rep's time (default 90 s), BLAZE12V_LOG a file for the event log,
// BLAZE12V_TREE a tree's name for the MEASURE line.
// Measured per rep (one MEASURE line): alive, the health at the end, the lowest, the health and the group when the first
// flight began, the flights, the cage's emergencies, seconds alight, the fireballs and blazes' punches (shield up or down), the
// skeleton's blows, the meals (what, at what health and food, alight or not), the cage calls and how they ended, the rods.
// Run with: npx tsx tools/coordinator/lockrun.ts 5 "12v drill" --limit 40 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/blazeCage12v.itest.ts
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { setEndRun } from "./bowLock";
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
import { armed, summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.BLAZE12V ?? "run").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.BLAZE12V_REPS ?? 1));
const CASE_MS = Number(process.env.BLAZE12V_MS ?? 90_000);
const LOG = process.env.BLAZE12V_LOG ?? "";
const TREE = process.env.BLAZE12V_TREE ?? "";
const LIVE = (process.env.BLAZE12V_SPAWNER ?? "live").trim() !== "idle";
const SITE = "12v-z11s-s5-spawner";
const TAG = "b12v";
const MODEL_TURN_MS = 3000;
const SPAWNER = { x: 424, y: 69, z: 293 };

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

/** Where turn 150's call began: the end of turn 149's goTo, on the bot's walkway north of the room. */
const BOT: P = { x: 426.5, y: 69, z: 288.5 };
/** The run's older blazes: #16483 in the room's south opening (its fireball at 5140.8 s), #16409 over the south-east corner (at 5089.8 and 5144.3 s). */
const RUN_BLAZES: P[] = [
  { x: 423.5, y: 69.5, z: 296.5 },
  { x: 427.5, y: 73, z: 295.5 }
];
/** A wither skeleton on the stair below the room's south opening, where the run's stood at the flight (423.5, 67.3, 298.3). */
const SKELETON: P = { x: 423.5, y: 67, z: 298.5 };
/**
 * When the skeleton comes: by default (BLAZE12V_SKEL=fire) SKELETON_AFTER_FIRE_S after the bot first catches fire (the run's:
 * alight at 5140.8 s, the skeleton 4.3 off at 5147.5 s; none heard at the call), at the latest SKELETON_S into the rep;
 * BLAZE12V_SKEL=time: at SKELETON_S.
 */
const SKELETON_BY_FIRE = (process.env.BLAZE12V_SKEL ?? "fire").trim() !== "time";
const SKELETON_S = Number(process.env.BLAZE12V_SKEL_S ?? (SKELETON_BY_FIRE ? 40 : 12));
const SKELETON_AFTER_FIRE_S = Number(process.env.BLAZE12V_SKEL_FIRE_S ?? 3);
interface Case {
  blazes: P[];
  skeleton: boolean;
  fed: boolean;
}
const CASES: Record<string, Case> = {
  run: { blazes: RUN_BLAZES, skeleton: true, fed: false },
  fed: { blazes: RUN_BLAZES, skeleton: true, fed: true },
  noskel: { blazes: RUN_BLAZES, skeleton: false, fed: false }
};

/** The run's program (turns 147 and 150), word for word. */
const CAGE = `const r=await mc.blazeCage({spawner:{x:424,y:69,z:293},rods:7,minutes:7});
log({ready:r.ready,rods:r.rods,killed:r.killed,built:r.built,stoppedBecause:r.stoppedBecause,why:r.why,next:r.next,emergencies:r.emergencies,lowestHealth:r.lowestHealth});
return r;`;
/** Below 18: the run's next program after the flight (turn 151), word for word. */
const BACK = `const r=await mc.goTo({x:426.5,y:69,z:288.5},{range:2,timeoutMs:20000});
return {r,pos:mc.observe().position,health:mc.observe().health,entities:mc.nearbyEntities({maxDistance:12,kind:"hostile"})};`;

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

before(async () => {
  arena = await openArena("Blaze12v");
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

/** Every mob, item and projectile of the box and round it (the run's own blazes, skeletons and the bot's drop are still in this world). */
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

/** The fixture's cells the world (the client's view) holds otherwise, set (10p's layDiff); the fires as air. */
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
        const fixture = site.palette[i];
        const want = fixture.startsWith("minecraft:fire") ? "minecraft:air" : fixture;
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the box is not loaded at the client at ${x},${y},${z}`);
        // The spawner is the world's own (its blaze and its range kept): never set.
        const same = want === "minecraft:spawner" || (liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have);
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
  log(`laid in ${((Date.now() - t) / 1000).toFixed(1)} s: ${set} cells set (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.join(" | ")}` : ""}`);
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  if (bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z))?.name !== "spawner") throw new Error("no spawner at (424, 69, 293) in this world");
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:${LIVE ? 16 : 0}s}`);
  await clearBox();
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z11s-s5's kit at the call (turn 149's observation, 5117.6 s of the run), the diamond sword in the hand. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "iron_helmet", 130], ["chest", "iron_chestplate", 205], ["legs", "iron_leggings", 190], ["feet", "iron_boots", 160]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 264)}`);
  // The hotbar as the run's (cooked_beef, porkchops, pickaxes, a table, cobblestone, mutton), the rest after it.
  await arena.cmd("give {bot} minecraft:cooked_beef 2");
  await arena.cmd("give {bot} minecraft:cooked_porkchop 29");
  await arena.cmd(`give {bot} ${worn("diamond_sword", 1465)}`);
  await arena.cmd("give {bot} minecraft:crafting_table 1");
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 29)}`);
  await arena.cmd("give {bot} minecraft:cobblestone 39");
  await arena.cmd("give {bot} minecraft:cooked_mutton 16");
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 208)}`);
  await arena.cmd("give {bot} minecraft:cobblestone 64");
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 250)}`);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 36)}`);
  await arena.cmd(`give {bot} ${worn("iron_sword", 226)}`);
  await arena.cmd(`give {bot} ${worn("stone_sword", 125)}`);
  await arena.cmd(`give {bot} ${worn("bow", 17)}`);
  await arena.cmd(`give {bot} ${worn("flint_and_steel", 63)}`);
  await arena.cmd("give {bot} minecraft:shield 2");
  for (const [item, n] of [["gravel", 14], ["netherrack", 13], ["arrow", 11], ["nether_bricks", 6], ["feather", 5], ["kelp", 5], ["basalt", 4], ["iron_ingot", 4], ["white_wool", 4], ["oak_door", 3], ["rotten_flesh", 3], ["coal", 2], ["magma_cream", 2], ["oak_boat", 2], ["stick", 2], ["furnace", 1], ["water_bucket", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the run's kit", 10000);
  const sword = bot.inventory.items().find((i) => i.name === "diamond_sword");
  if (sword) await bot.equip(sword, "hand");
  await readyShield(bot).catch(() => false);
}

/** Health 20 and food 17, the saturation spent (the run's at the call: no natural healing below 18); `fed`: a cooked porkchop eaten then. */
async function stateOf(fed: boolean): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  await arena.cmd("effect give {bot} minecraft:hunger 6 255 true");
  await eventually(() => bot.food <= 17, "food down to the run's 17", 20000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await eventually(() => bot.health >= 20, "full health again", 8000).catch(async () => {
    await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  });
  if (fed) {
    const chop = bot.inventory.items().find((i) => i.name === "cooked_porkchop");
    if (!chop) throw new Error("no cooked porkchop for the fed case");
    const held = bot.heldItem?.name;
    await bot.equip(chop, "hand");
    await bot.consume();
    const sword = bot.inventory.items().find((i) => i.name === (held ?? "diamond_sword"));
    if (sword) await bot.equip(sword, "hand");
    await eventually(() => bot.food >= 20, "the bar full after the porkchop", 5000);
  }
}

async function summon(kind: string, p: P, name: string): Promise<void> {
  // bows1 (docs/phases/bows1.md): the wither skeleton with its stone sword (a /summon with NBT gives none: it struck bare-handed before).
  const out = await summonArmed(nether, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} ${armed(kind, `{PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"]}`)}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

/** What the bot carries that it can eat, by name. */
function foodCounts(): Map<string, number> {
  const bot = arena.bot;
  const out = new Map<string, number>();
  for (const i of bot.inventory.items()) if (bot.registry.foodsByName?.[i.name]) out.set(i.name, (out.get(i.name) ?? 0) + i.count);
  return out;
}

const saturationOf = (): number => r1((arena.bot as unknown as { foodSaturation?: number }).foodSaturation ?? 0);

interface Outcome {
  died: boolean;
  by: string;
  end: number;
  lowest: number;
  firstFlee: string;
  flights: number;
  walls: number;
  emergencies: string[];
  fireUp: number;
  fireDown: number;
  punchUp: number;
  punchDown: number;
  skeletonBlows: number;
  burnS: number;
  inFireS: number;
  meals: string[];
  calls: string[];
  notes: string[];
  rods: number;
  started: string[];
  ended: string[];
  where: string;
  track: string[];
  seconds: number;
}

async function runCase(name: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  const c = CASES[name];
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  // Laid again when the start is not the run's (the spawner's blazes are live meanwhile: one setup's bot was knocked off the
  // walkway into the lava below while the bar went down, and started at 2.7 health 15 under its place).
  for (let attempt = 1; ; attempt++) {
    await layPlace();
    await runKit();
    // South: yaw 0 for the command.
    await nether(`tp {bot} ${BOT.x} ${BOT.y} ${BOT.z} 0 0`);
    await eventually(() => bot.entity.position.distanceTo(new Vec3(BOT.x, BOT.y, BOT.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
    await arena.cmd("effect clear {bot} minecraft:resistance");
    await clearBox();
    await stateOf(c.fed);
    if (bot.entity.position.distanceTo(new Vec3(BOT.x, BOT.y, BOT.z)) < 1 && bot.health >= 19.5 && !onFire(bot.entity)) break;
    log(`setup ${attempt}: the bot at ${fmt(bot.entity.position)} health ${r1(bot.health)}${onFire(bot.entity) ? " alight" : ""}, not the run's start: laid again`);
    if (attempt >= 3) throw new Error(`the start not reached in 3 setups: at ${fmt(bot.entity.position)} health ${r1(bot.health)}`);
    await nether(`tp {bot} ${BOT.x} 128 ${BOT.z}`);
    await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
    await arena.cmd("effect give {bot} minecraft:fire_resistance 10 0 true");
    await sleep(2000);
    await arena.cmd("effect clear {bot} minecraft:fire_resistance");
  }
  // The mobs the lay killed gone at the client too (deleting their records by hand leaves late packets a nameless ghost).
  await eventually(() => !Object.values(bot.entities).some((e) => e !== bot.entity && (e.name === "blaze" || e.name === "wither_skeleton")), "the box's mobs gone at the client", 5000).catch(() => undefined);
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const ended: string[] = [];
  const track: string[] = [];
  const meals: string[] = [];
  const calls: string[] = [];
  const notes: string[] = [];
  const emergencies: string[] = [];
  let firstFlee = "";
  let flights = 0;
  let walls = 0;
  let lowest = bot.health;
  let punchUp = 0;
  let punchDown = 0;
  let fireUp = 0;
  let fireDown = 0;
  let skeletonBlows = 0;
  let burnTicks = 0;
  let inFireTicks = 0;
  let rods = 0;
  let by = "";
  const deathsBefore = deaths;
  let over = false;
  let food = foodCounts();
  const where = (): string => fmt(bot.entity.position);
  const doing = (): string => arena.body.reflexes.reacting ?? (arena.body.busy ? `program${arena.body.activity.fighting ? " fighting" : ""}` : "-");
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec().toFixed(1)} ${d.name} h${r1(bot.health)}: ${d.why.slice(0, 140)}`);
    if (d.name === "flee_group") {
      flights += 1;
      if (!firstFlee) firstFlee = `${sec().toFixed(1)} s h${r1(bot.health)} f${bot.food}${onFire(bot.entity) ? " alight" : ""}: ${d.why.slice(0, 100)}`;
    }
    if (d.name === "break_off") walls += 1;
    log(`${sec().toFixed(2)} START ${d.name} at ${where()} h${r1(bot.health)} f${bot.food} s${saturationOf()}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    const text = String(d.outcome ?? "");
    ended.push(`${sec().toFixed(1)} ${d.name}: ${text.slice(0, 220)}`);
    log(`${sec().toFixed(2)} END ${d.name} at ${where()} h${r1(bot.health)}: ${text}`);
  };
  const onWalls = (what: unknown): void => log(`${sec().toFixed(2)} WALLS ${typeof what === "string" ? what : JSON.stringify(what)}`);
  const onCage = (what: unknown): void => {
    const text = typeof what === "string" ? what : JSON.stringify(what);
    if (notes.length < 30) notes.push(`${sec().toFixed(1)} ${text.slice(0, 160)}`);
    if (/emergency/.test(text)) emergencies.push(`${sec().toFixed(1)} ${text.slice(0, 200)}`);
    log(`${sec().toFixed(2)} CAGE ${text}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    const now = foodCounts();
    // A meal is one item less of a food, alive (the death's drop takes them all at once).
    for (const [item, n] of food) {
      if (deaths === deathsBefore && bot.health > 0 && (now.get(item) ?? 0) === n - 1) {
        meals.push(`${sec().toFixed(1)} ${item} (h${r1(bot.health)}${onFire(bot.entity) ? " alight" : ""}, food ${bot.food}, ${doing()})`);
        log(`${sec().toFixed(2)} MEAL ${item} h${r1(bot.health)} food ${bot.food}${onFire(bot.entity) ? " ALIGHT" : ""} ${doing()}`);
      }
    }
    food = now;
    if (deaths === deathsBefore) rods = Math.max(rods, bot.inventory.items().filter((i) => i.name === "blaze_rod").reduce((n, i) => n + i.count, 0));
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    const up = bot.usingHeldItem;
    if (type === "fireball") {
      if (up) fireUp += 1;
      else fireDown += 1;
      log(`${sec().toFixed(2)} FIREBALL shield ${up ? "up" : "down"} at ${where()} h${r1(bot.health)} from ${cause?.position ? `${fmt(cause.position)} ${r1(cause.position.distanceTo(bot.entity.position))} off` : "?"} yaw ${r1((bot.entity.yaw * 180) / Math.PI)} ${doing()}`);
    } else if (type === "mob_attack" && cause?.name === "blaze") {
      if (up) punchUp += 1;
      else punchDown += 1;
      log(`${sec().toFixed(2)} PUNCH #${cause.id} shield ${up ? "up" : "down"} at ${where()} h${r1(bot.health)} from ${fmt(cause.position)} ${r1(cause.position.distanceTo(bot.entity.position))} off ${doing()}`);
    } else if (type === "mob_attack" && cause?.name === "wither_skeleton") {
      skeletonBlows += 1;
      log(`${sec().toFixed(2)} SKELETON blow shield ${up ? "up" : "down"} at ${where()} h${r1(bot.health)} ${doing()}`);
    } else if (type !== "on_fire" && type !== "in_fire") log(`${sec().toFixed(2)} HURT ${type} h${r1(bot.health)} ${cause?.name ?? ""} ${doing()}`);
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
    if (onFire(e)) burnTicks += 1;
    const f = e.position.floored();
    if (["fire", "soul_fire"].includes(bot.blockAt(f)?.name ?? "") || ["fire", "soul_fire"].includes(bot.blockAt(f.offset(0, 1, 0))?.name ?? "")) inFireTicks += 1;
    if (!logFile || ticks % 5 !== 0) return;
    const mobs = Object.values(bot.entities)
      .filter((m) => m !== e && (m.name === "blaze" || m.name === "wither_skeleton") && m.position && m.position.distanceTo(e.position) <= 16)
      .map((m) => `${m.name === "blaze" ? "B" : "W"}${m.id}:${r1(m.position.distanceTo(e.position))}`)
      .join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} h${r1(bot.health)} f${bot.food} s${saturationOf()}${onFire(e) ? " ALIGHT" : ""} ${bot.usingHeldItem ? "USE" : ""} ${bot.heldItem?.name ?? "-"} ${doing()} | ${mobs}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("walls" as never, onWalls as never);
  bot.on("blaze_cage" as never, onCage as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  log(`==== ${TREE} ${name} rep ${rep} spawner ${LIVE ? "live" : "idle"} at ${where()} health ${r1(bot.health)} food ${bot.food} saturation ${saturationOf()}`);
  for (const [i, b] of c.blazes.entries()) await summon("blaze", b, `B${i}`);
  let skeletonDue = c.skeleton;
  let firstFire: number | null = null;
  await eventually(() => Object.values(bot.entities).filter((m) => m.name === "blaze").length >= c.blazes.length, "the blazes at the client", 5000).catch(() => undefined);
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      const low = bot.health < 18;
      const code = low ? BACK : CAGE;
      const from = sec();
      const result = (await arena.body.runProgram(code, { timeoutMs: 600000 }).catch((error: unknown) => ({ status: "threw", error: String(error) }))) as unknown as { status?: string; error?: unknown; logs?: string[] };
      const took = sec() - from;
      const why = result.error === undefined ? "" : `: ${(typeof result.error === "string" ? result.error : JSON.stringify(result.error)).slice(0, 140)}`;
      const logs = result.logs?.length ? ` [${result.logs.join(" ").slice(0, 260)}]` : "";
      const text = `${from.toFixed(1)} ${low ? "back" : "cage"} ${took.toFixed(1)} s ${result.status ?? "?"}${why}${logs}`;
      calls.push(text);
      log(`${sec().toFixed(2)} PROGRAM ${text}`);
      if (over || deaths !== deathsBefore) break;
      await sleep(MODEL_TURN_MS);
    }
  })();
  let lastTrack = 0;
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore) {
      if (skeletonDue && firstFire === null && onFire(bot.entity)) firstFire = sec();
      if (skeletonDue && (sec() >= SKELETON_S || (SKELETON_BY_FIRE && firstFire !== null && sec() >= firstFire + SKELETON_AFTER_FIRE_S))) {
        skeletonDue = false;
        await summon("wither_skeleton", SKELETON, "W");
        log(`${sec().toFixed(2)} SUMMONED the wither skeleton at ${fmt(SKELETON)}`);
      }
      if (Date.now() - lastTrack >= 3000 && track.length < 40) {
        lastTrack = Date.now();
        track.push(`${sec().toFixed(0)} ${where()} h${r1(bot.health)}${onFire(bot.entity) ? "*" : ""} f${bot.food} ${doing()}`);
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
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  await clearBox();
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, end, lowest: died ? 0 : r1(lowest), firstFlee, flights, walls, emergencies, fireUp, fireDown, punchUp, punchDown, skeletonBlows, burnS: r1(burnTicks / 20), inFireS: r1(inFireTicks / 20), meals, calls, notes, rods, started, ended, where: at, track, seconds: r1(seconds) };
}

for (const name of ONLY) {
  if (!CASES[name]) continue;
  for (let rep = 1; rep <= REPS; rep++) {
    test(`12v ${name} rep ${rep}: the model's mc.blazeCage at z11s-s5's blaze spawner`, { timeout: CASE_MS + 240_000 }, async (t) => {
      const o = await runCase(name, rep);
      const line = `MEASURE ${TAG} ${TREE} ${name} ${LIVE ? "live" : "idle"} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, flights ${o.flights}, first flight ${o.firstFlee || "none"}, walls ${o.walls}, emergencies ${o.emergencies.length}, alight ${o.burnS} s, in fire ${o.inFireS} s, fireballs ${o.fireUp + o.fireDown} (up ${o.fireUp}, down ${o.fireDown}), punches ${o.punchUp + o.punchDown} (up ${o.punchUp}, down ${o.punchDown}), skeleton blows ${o.skeletonBlows}, meals ${o.meals.length}, rods ${o.rods}, ${o.seconds} s, at ${o.where}`;
      for (const l of [line, `  meals: ${o.meals.join(" | ")}`, `  calls: ${o.calls.join(" | ")}`, `  emergencies: ${o.emergencies.join(" | ")}`, `  notes: ${o.notes.join(" | ")}`, `  started: ${o.started.join(" | ")}`, `  ended: ${o.ended.join(" | ")}`, `  track: ${o.track.join("; ")}`]) {
        t.diagnostic(l);
        console.log(l);
        log(l);
      }
    });
  }
}
