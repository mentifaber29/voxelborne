// Round 13l on the server (docs/phases/13l.md): z11z-s3 (the line c3278ab, server 3, 241.0 min, "EvalBot burned to a crisp
// while fighting Blaze" in the Nether). At a fortress's blaze spawner (-2331, 57, 731): a monster throne's platform (its
// floor y 56, walls one high of nether bricks with fences over them, a netherrack ceiling 3 over the floor, the platform's
// east side open onto a stair down to the bridge at feet y 54) in a fortress buried in netherrack. The model's
// `mc.blazeCage({spawner:{x:-2331,y:57,z:731},rods:7,minutes:7})` twice: the first from beside the spawner, cut at 1.5 s; the
// second from the room's south-west corner (-2332.5, 57, 733.5), the bot walled in there by its own break-off walls (5
// netherrack: north and east at the feet and the head, west at the head; one over the head). Its plan from inside those
// walls: "a room 2 high (3: 7 blocks, 90 not closable; 2: 4 blocks, 79 not closable; 32 carried); no middle wall (no opening
// on the floor beside the spawner with a stand on each side)"; 4 of its blocks dug out of the room's air, then the build
// stood in its corner for 120 s (the program's limit) among five blazes, three emergencies, the shield broken.
//
// The place is the fixture 13l-z11z-s3-spawner (server 3's region files at the death, read by regionSite.ts), laid in place
// before each rep (10p's layDiff), the fires as air, the bot's own blocks in the room at the death air again. Its spawner is
// the world's own, live (vanilla's RequiredPlayerRange 16). Natural spawning off, easy, vanilla perception, the End run's
// mode on (the bow kept for the End, as in the run).
// The run's kit at the second call (turn 441, 14187.7 s of the run): iron armour and the golden helmet, the iron sword, the
// worn shield in the off hand, 32 netherrack, 9 cooked porkchops and 4 cooked beef. Health 20, food 20.
// The model's rhythm: the run's program word for word (no timeout_seconds: the program's 120 s), 3 s of the model's turn
// after it ends, again.
// Cases (BLAZE13L names them, a comma list; default "walled"):
//   walled  the run's second call: the bot in the room's south-west corner inside its 5 walls (the break-off's, listed as its
//           own; and one over its head), 32 netherrack, two blazes about (one in the room's east half, one over the stair).
//   open    the run's first call without its walls: the bot beside the spawner (-2332.5, 57, 731.2), 33 netherrack, the
//           same two blazes.
// BLAZE13L_REPS the reps (default 1), BLAZE13L_MS a rep's time (default 240 s), BLAZE13L_LOG a file for the event log,
// BLAZE13L_TREE a tree's name for the MEASURE line.
// Measured per rep (one MEASURE line): alive, the health at the end, the lowest, the cage's plan lines (the heights, the
// middle wall), its "built:" lines (closed or not), the middle wall whole or not, its gather line, the emergencies, the
// flights, the rods, the blocks carried at the end, the calls and how they ended.
// Run with: npx tsx tools/coordinator/lockrun.ts 3 "13l drill" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/blazeCage13l.itest.ts
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { setEndRun } from "./bowLock";
import { forgetCaution } from "./caution";
import { OPEN, VANILLA, setPerception } from "./perception";
import { notePlaced, placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.BLAZE13L ?? "walled").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.BLAZE13L_REPS ?? 1));
const CASE_MS = Number(process.env.BLAZE13L_MS ?? 240_000);
const LOG = process.env.BLAZE13L_LOG ?? "";
const TREE = process.env.BLAZE13L_TREE ?? "";
const SITE = "13l-z11z-s3-spawner";
const TAG = "b13l";
const MODEL_TURN_MS = 3000;
const SPAWNER = { x: -2331, y: 57, z: 731 };

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

/** The bot's own blocks in the room at the death (the last emergency's walls a timeout left, two roof blocks of the 2-high plan): air again. */
const OWN_AT_DEATH: P[] = [
  { x: -2333, y: 57, z: 732 },
  { x: -2333, y: 58, z: 732 },
  { x: -2333, y: 59, z: 733 },
  { x: -2332, y: 59, z: 733 }
];
/**
 * The walls round the corner (-2333, 57, 733) at the second call: the break-off's north and east at the feet and the head and
 * west at the head (the brick and the fence row south), and one over the head (the death's block there; with it the line's need
 * of a 2-high room is the run's 32 carried, without it 33: the line then refuses "too few blocks" at once).
 */
const CORNER_WALLS: P[] = [
  { x: -2333, y: 57, z: 732 },
  { x: -2333, y: 58, z: 732 },
  { x: -2332, y: 57, z: 733 },
  { x: -2332, y: 58, z: 733 },
  { x: -2334, y: 58, z: 733 },
  { x: -2333, y: 59, z: 733 }
];
/** Two blazes about at the call (the run's: one at 1.4 off at -273 s, five in the room by 66 s into the call). */
const BLAZES: P[] = [
  { x: -2329.5, y: 57.2, z: 730.5 },
  { x: -2326.5, y: 56.2, z: 731.5 }
];
interface Case {
  bot: P;
  walls: P[];
  netherrack: number;
}
const CASES: Record<string, Case> = {
  walled: { bot: { x: -2332.5, y: 57, z: 733.5 }, walls: CORNER_WALLS, netherrack: 32 },
  open: { bot: { x: -2332.5, y: 57, z: 731.2 }, walls: [], netherrack: 33 }
};

/** The run's program (turns 439 and 441), word for word. */
const CAGE = `const r=await mc.blazeCage({spawner:{x:-2331,y:57,z:731},rods:7,minutes:7});
return {ready:r.ready,why:r.why,built:r.built,killed:r.killed,rods:r.rods,stoppedBecause:r.stoppedBecause,next:r.next};`;

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

before(async () => {
  arena = await openArena("Blaze13l");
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
const ownAtDeath = new Set(OWN_AT_DEATH.map((p) => `${p.x},${p.y},${p.z}`));

/** The fixture's cells the world (the client's view) holds otherwise, set (10p's layDiff); the fires and the bot's own blocks at the death as air. */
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
        const want = fixture.startsWith("minecraft:fire") || ownAtDeath.has(`${x},${y},${z}`) ? "minecraft:air" : fixture;
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the box is not loaded at the client at ${x},${y},${z}`);
        // The spawner is the world's own (its range kept): never set.
        const same = want === "minecraft:spawner" || (liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air"));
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
  log(`laid in ${((Date.now() - t) / 1000).toFixed(1)} s: ${set} cells set (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.join(" | ")}` : ""}`);
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  if (bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z))?.name !== "spawner") throw new Error("no spawner at (-2331, 57, 731) in this world");
  await clearBox();
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z11z-s3's kit at the second call (turn 440's observation, 14177.9 s of the run), the iron sword in the hand. */
async function runKit(netherrack: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 17], ["chest", "iron_chestplate", 156], ["legs", "iron_leggings", 141], ["feet", "iron_boots", 111]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 180)}`);
  await arena.cmd(`give {bot} ${worn("iron_sword", 73)}`);
  await arena.cmd(`give {bot} minecraft:netherrack ${netherrack}`);
  await arena.cmd("give {bot} minecraft:cooked_porkchop 9");
  await arena.cmd("give {bot} minecraft:cooked_beef 4");
  await arena.cmd(`give {bot} ${worn("wooden_pickaxe", 49)}`);
  await arena.cmd(`give {bot} ${worn("bow", 20)}`);
  for (const [item, n] of [["raw_iron", 41], ["ender_pearl", 14], ["raw_gold", 12], ["arrow", 8], ["bone", 8], ["nether_wart_block", 6], ["birch_door", 3], ["crimson_roots", 3], ["feather", 3], ["stick", 3], ["coal", 2], ["oak_planks", 2], ["warped_roots", 2], ["crafting_table", 1], ["flint", 1], ["iron_helmet", 1], ["iron_ingot", 1], ["leather", 1], ["oak_boat", 1], ["oak_log", 1], ["warped_wart_block", 1], ["water_bucket", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the run's kit", 10000);
  const sword = bot.inventory.items().find((i) => i.name === "iron_sword");
  if (sword) await bot.equip(sword, "hand");
  await readyShield(bot).catch(() => false);
}

async function fullHealth(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
}

/** The break-off's walls of the case round the bot, set and listed as the bot's own (the walls reflex's, as in the run). */
async function setWalls(walls: P[]): Promise<void> {
  const bot = arena.bot;
  for (const w of walls) await nether(`setblock ${w.x} ${w.y} ${w.z} minecraft:netherrack`);
  await eventually(() => walls.every((w) => bot.blockAt(new Vec3(w.x, w.y, w.z))?.name === "netherrack"), "the walls at the client", 5000);
  const dimension = String(bot.game.dimension).replace(/^minecraft:/, "");
  for (const w of walls) notePlaced(bot, { ...w, name: "netherrack", dimension, at: Date.now(), by: "break_off", scaffold: false });
}

async function summon(kind: string, p: P, name: string): Promise<void> {
  const out = await summonArmed(nether, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

const CAGE_BLOCK_NAMES = ["cobblestone", "cobbled_deepslate", "blackstone", "nether_bricks", "stone", "deepslate", "andesite", "diorite", "granite", "tuff", "basalt", "polished_basalt", "polished_blackstone", "netherrack", "soul_soil", "dirt"];
const blocksCarried = (): number => arena.bot.inventory.items().filter((i) => CAGE_BLOCK_NAMES.includes(i.name)).reduce((n, i) => n + i.count, 0);

interface Outcome {
  died: boolean;
  by: string;
  end: number;
  lowest: number;
  plans: string[];
  builds: string[];
  closed: number;
  middleWhole: number;
  gathers: string[];
  emergencies: string[];
  flights: number;
  rods: number;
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
  await layPlace();
  await runKit(c.netherrack);
  await nether(`tp {bot} ${c.bot.x} ${c.bot.y} ${c.bot.z} 90 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(c.bot.x, c.bot.y, c.bot.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  if (c.walls.length) await setWalls(c.walls);
  await clearBox();
  await fullHealth();
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await arena.cmd("effect clear {bot} minecraft:fire_resistance");
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:16s}`);
  // The mobs the lay killed gone at the client too.
  await eventually(() => !Object.values(bot.entities).some((e) => e !== bot.entity && (e.name === "blaze" || e.name === "wither_skeleton")), "the box's mobs gone at the client", 5000).catch(() => undefined);
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const track: string[] = [];
  const calls: string[] = [];
  const notes: string[] = [];
  const plans: string[] = [];
  const builds: string[] = [];
  const gathers: string[] = [];
  const emergencies: string[] = [];
  let closed = 0;
  let middleWhole = 0;
  let flights = 0;
  let lowest = bot.health;
  let fireballs = 0;
  let punches = 0;
  let rods = 0;
  let by = "";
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
    if (/planned a room/.test(text)) plans.push(`${sec().toFixed(1)} ${text.replace(/^\d+ s: /, "").slice(0, 260)}`);
    if (/built: /.test(text)) {
      builds.push(`${sec().toFixed(1)} ${text.replace(/^\d+ s: /, "").slice(0, 200)}`);
      if (/, closed/.test(text)) closed += 1;
    }
    if (/the middle wall: .* whole/.test(text) || /the middle wall whole/.test(text)) middleWhole += 1;
    if (/gather|netherrack first/.test(text)) gathers.push(`${sec().toFixed(1)} ${text.replace(/^\d+ s: /, "").slice(0, 220)}`);
    if (/emergency/.test(text)) emergencies.push(`${sec().toFixed(1)} ${text.slice(0, 200)}`);
    log(`${sec().toFixed(2)} CAGE ${text}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    if (deaths === deathsBefore) rods = Math.max(rods, bot.inventory.items().filter((i) => i.name === "blaze_rod").reduce((n, i) => n + i.count, 0));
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
  const onTick = (): void => {
    ticks += 1;
    const e = bot.entity;
    if (!logFile || !e?.position || bot.health <= 0 || ticks % 10 !== 0) return;
    const mobs = Object.values(bot.entities)
      .filter((m) => m !== e && (m.name === "blaze" || m.name === "wither_skeleton") && m.position && m.position.distanceTo(e.position) <= 16)
      .map((m) => `${m.name === "blaze" ? "B" : "W"}${m.id}:${r1(m.position.distanceTo(e.position))}`)
      .join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} h${r1(bot.health)} f${bot.food}${onFire(e) ? " ALIGHT" : ""} ${bot.usingHeldItem ? "USE" : ""} blocks ${blocksCarried()} ${doing()} | ${mobs}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("walls" as never, onWalls as never);
  bot.on("blaze_cage" as never, onCage as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  log(`==== ${TREE} ${name} rep ${rep} at ${where()} health ${r1(bot.health)} food ${bot.food} blocks ${blocksCarried()}`);
  for (const [i, b] of BLAZES.entries()) await summon("blaze", b, `B${i}`);
  await eventually(() => Object.values(bot.entities).filter((m) => m.name === "blaze").length >= BLAZES.length, "the blazes at the client", 5000).catch(() => undefined);
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      const from = sec();
      const result = (await arena.body.runProgram(CAGE).catch((error: unknown) => ({ status: "threw", error: String(error) }))) as unknown as { status?: string; error?: unknown; value?: unknown };
      const took = sec() - from;
      const why = result.error === undefined ? "" : `: ${(typeof result.error === "string" ? result.error : JSON.stringify(result.error)).slice(0, 140)}`;
      const value = result.value === undefined ? "" : ` ${JSON.stringify(result.value).slice(0, 300)}`;
      const text = `${from.toFixed(1)} cage ${took.toFixed(1)} s ${result.status ?? "?"}${why}${value}`;
      calls.push(text);
      log(`${sec().toFixed(2)} PROGRAM ${text}`);
      if (over || deaths !== deathsBefore) break;
      await sleep(MODEL_TURN_MS);
    }
  })();
  let lastTrack = 0;
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore) {
      if (Date.now() - lastTrack >= 5000 && track.length < 50) {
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
  if (!died) rods = Math.max(rods, bot.inventory.items().filter((i) => i.name === "blaze_rod").reduce((n, i) => n + i.count, 0));
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:0s}`).catch(() => undefined);
  await clearBox();
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, end, lowest: died ? 0 : r1(lowest), plans, builds, closed, middleWhole, gathers, emergencies, flights, rods, blocks, calls, notes, started, where: at, track, seconds: r1(seconds), fireballs, punches };
}

for (const name of ONLY) {
  if (!CASES[name]) continue;
  for (let rep = 1; rep <= REPS; rep++) {
    test(`13l ${name} rep ${rep}: the model's mc.blazeCage at z11z-s3's blaze spawner`, { timeout: CASE_MS + 300_000 }, async (t) => {
      const o = await runCase(name, rep);
      const line = `MEASURE ${TAG} ${TREE} ${name} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, closed ${o.closed} of ${o.builds.length} builds, middle wall whole ${o.middleWhole}, emergencies ${o.emergencies.length}, flights ${o.flights}, rods ${o.rods}, blocks left ${o.blocks}, fireballs ${o.fireballs}, punches ${o.punches}, calls ${o.calls.length}, ${o.seconds} s, at ${o.where}`;
      for (const l of [line, `  plans: ${o.plans.join(" | ")}`, `  builds: ${o.builds.join(" | ")}`, `  gathers: ${o.gathers.join(" | ")}`, `  calls: ${o.calls.join(" | ")}`, `  emergencies: ${o.emergencies.join(" | ")}`, `  notes: ${o.notes.join(" | ")}`, `  started: ${o.started.join(" | ")}`, `  track: ${o.track.join("; ")}`]) {
        t.diagnostic(l);
        console.log(l);
        log(l);
      }
    });
  }
}
