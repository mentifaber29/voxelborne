// Round 12h on the server (docs/phases/12h.md): z11h-s1 (the line b16e11d, server 1, 106 min, "EvalBot burned to death" at
// (-1697, 68, 1045) in the Nether) at a fortress's blaze spawner (-1698, 69, 1047): a small walled room (floor y 68, walls
// and fences two high, open above, its way in from the north at z 1044) in a crimson forest. The model's program
// `mc.nearbyEntities({name:"blaze",maxDistance:8})[0]` then `mc.attack(b.id)` walked the bot into the room's south-east
// corner and held it there 27 s under three blazes: no blaze killed, the shield up most of the time (its uses 248 to 52),
// five punches of the blazes at hand (0.6 off, "shield up"), 20 to 11.4; then break_off (walls that could not close, a
// fireball's fire, a raw porkchop eaten while burning, cut by a fire at the feet), out_of_fire, break_off again at 3, burned.
//
// The place is the fixture 12h-z11h-spawner (server 1's region files after the death, read by regionSite.ts), laid in place
// before each rep (10p's layDiff: only the cells the world holds otherwise), the bot's own cobblestone of the fight and the
// fires as air. Its spawner is the world's own: idle by default (RequiredPlayerRange 0; the blazes are the drill's), live
// with BLAZE12H_SPAWNER=live (vanilla's 16). Natural spawning off, easy, vanilla perception.
// The run's kit at the program's start (-39.6 s), the iron sword in the hand, the shield (256 uses left) in the off hand.
// Health 20, food 19, the saturation spent. The model's rhythm: the run's program, 3 s of the model's turn, again; at health 14
// or under the run's last words ("retreating along the fortress corridor to cover"): a goTo north along the bridge, a wait.
// Cases (BLAZE12H names them, a comma list; default "run"):
//   run    the bot at the program's start (-1696.3, 67, 1043.7) below the room's way in; the three blazes where the model's
//          last look before the program saw them (turn 132): #18129 3.3 off on the room's floor (the nearest: the program's
//          target), #18037 and #18130 4.8 off in its south part, charging. In the run #18129 hovered over the room's south-east
//          wall 2.9 off while #18130 (0.5 off) and #18037 (1.7 off) punched the bot in the corner, the shield turned to #18129.
//   four   the same and a fourth over the room's west wall.
//   corner the stand of the 27 s: the bot in the room's south-east corner (-1695.5, 69, 1049.2), the three where the look at
//          the break-off saw them (turn 133): #18130 0.5 off, #18037 1.7 off, #18129 2.9 off over the room's south-east wall,
//          and the program's mc.attack on that one (the run's target, kept since -39.6 s) while it lives, then as "run".
//   pinned the run's sequence with its target pinned: the bot at the program's start, #18037 and #18130 where turn 132 saw
//          them (the room's south part), the target where turn 133 saw #18129 (over the room's south-east wall), and the
//          program's mc.attack on the target while it lives (the chase walks the bot into the corner by the other two).
// BLAZE12H_REPS the reps (default 1), BLAZE12H_MS a rep's time (default 60 s), BLAZE12H_LOG a file for the event log,
// BLAZE12H_TREE a tree's name for the MEASURE line.
// Measured per rep (one MEASURE line): alive, the health at the end, the lowest, the blazes' punches (shield up or down), the
// fireball hits (up or down), the shield's blocks, the bot's hits on blazes, blazes killed, seconds alight and in fire, the
// meals (what), the programs (how long, how they ended), the reactions, where it ended.
// Run with: npx tsx tools/coordinator/lockrun.ts 1 "12h drill" --limit 30 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/blazeBurn12h.itest.ts
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { soundName } from "./hearing";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.BLAZE12H ?? "run").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.BLAZE12H_REPS ?? 1));
const CASE_MS = Number(process.env.BLAZE12H_MS ?? 60_000);
const LOG = process.env.BLAZE12H_LOG ?? "";
const TREE = process.env.BLAZE12H_TREE ?? "";
const LIVE = (process.env.BLAZE12H_SPAWNER ?? "idle").trim() === "live";
const SITE = "12h-z11h-spawner";
const TAG = "b12h";
const MODEL_TURN_MS = 3000;
const SPAWNER = { x: -1698, y: 69, z: 1047 };
/** The cells of the run's two break-offs (the bot's cobblestone) and the fires after the death: air in the drill. */
const RUN_WALLS = new Set(["-1699,68,1044", "-1697,68,1044", "-1699,69,1044", "-1697,69,1044", "-1698,69,1045", "-1697,69,1048", "-1696,69,1049", "-1697,70,1048", "-1696,70,1049"]);

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

const BOT: P = { x: -1696.3, y: 67, z: 1043.7 };
/** The run's three as the observation before the program saw them (turn 132, -43 s): #18129 the nearest (the program's target), #18037 and #18130 charging. */
const RUN_BLAZES: P[] = [
  { x: -1695.8, y: 69, z: 1046.7 },
  { x: -1696.8, y: 69, z: 1048.3 },
  { x: -1697.4, y: 69, z: 1048.3 }
];
/** The bot in the room's south-east corner where it stood from -34.5 s (its cell (-1696, 69, 1049)). */
const CORNER: P = { x: -1695.5, y: 69, z: 1049.2 };
/** The three as the observation at the break-off saw them (turn 133, -12.4 s): #18130 0.5 off, #18037 1.7 off, #18129 (the program's target) 2.9 off over the room's south-east wall. */
const CORNER_BLAZES: P[] = [
  { x: -1696.0, y: 69.0, z: 1049.0 },
  { x: -1696.1, y: 70.7, z: 1049.7 },
  { x: -1694.2, y: 71.5, z: 1050.2 }
];
interface Case {
  bot: P;
  blazes: P[];
  /** The program's target, by its index in `blazes` (the run's #18129, picked as the nearest 36 s before); else the nearest within 8. */
  target?: number;
}
const CASES: Record<string, Case> = {
  run: { bot: BOT, blazes: RUN_BLAZES },
  four: { bot: BOT, blazes: [...RUN_BLAZES, { x: -1702.5, y: 72.5, z: 1047.5 }] },
  corner: { bot: CORNER, blazes: CORNER_BLAZES, target: 2 },
  pinned: { bot: BOT, blazes: [RUN_BLAZES[1], RUN_BLAZES[2], CORNER_BLAZES[2]], target: 2 }
};

/** The run's program at -39.6 s (turn 133), word for word. */
/** The same on a given blaze (the corner case: the run's target #18129 kept, as the program kept it). */
const attackOn = (id: number): string => `const r=await mc.attack(${id});
log(r);
return mc.observe().position;`;
const ATTACK = `const b=mc.nearbyEntities({name:"blaze",maxDistance:8})[0];
if(!b) return "No blaze currently in sight.";
const r=await mc.attack(b.id);
log(r);
return mc.observe().position;`;
/** At health 14 or under: the run's last words ("retreating along the fortress corridor to cover"), north along the bridge. */
const RETREAT = `const r = await mc.goTo({ x: -1698, y: 66, z: 1034 }, { range: 2, timeoutMs: 30000 });
log(r);
await mc.wait(5000);
return mc.observe().position;`;

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

before(async () => {
  arena = await openArena("Blaze12h");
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
  if (arena) setPerception(arena.bot, OPEN);
  await clearBox().catch(() => undefined);
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:16s}`).catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob, item and projectile of the box and round it (the run's own blazes, hoglins and piglins are still in this world). */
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

/** The fixture's cells the world (the client's view) holds otherwise, set (10p's layDiff); the run's walls and the fires as air. */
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
        const want = RUN_WALLS.has(`${x},${y},${z}`) || fixture.startsWith("minecraft:fire") ? "minecraft:air" : fixture;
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
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:${LIVE ? 16 : 0}s}`);
  await clearBox();
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z11h-s1's kit at -39.6 s (the observation after turn 132), the iron sword in the hand. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 62], ["chest", "iron_chestplate", 225], ["legs", "iron_leggings", 210], ["feet", "iron_boots", 180]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 256)}`);
  await arena.cmd(`give {bot} ${worn("iron_sword", 164)}`);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 56)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 16)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 59)}`);
  await arena.cmd(`give {bot} ${worn("iron_helmet", 165)}`);
  await arena.cmd(`give {bot} ${worn("flint_and_steel", 63)}`);
  await arena.cmd(`give {bot} minecraft:shield 2`);
  for (const [item, n] of [["netherrack", 77], ["cobblestone", 48], ["cooked_beef", 39], ["gravel", 16], ["cooked_mutton", 15], ["cooked_porkchop", 9], ["oak_log", 7], ["black_wool", 4], ["raw_iron", 4], ["birch_door", 3], ["cobbled_deepslate", 3], ["porkchop", 3], ["oak_boat", 2], ["raw_gold", 2], ["arrow", 1], ["bucket", 1], ["ender_pearl", 1], ["feather", 1], ["furnace", 1], ["nether_bricks", 1], ["nether_wart_block", 1], ["oak_planks", 1], ["soul_sand", 1], ["soul_soil", 1], ["water_bucket", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the run's kit", 10000);
  const sword = bot.inventory.items().find((i) => i.name === "iron_sword");
  if (sword) await bot.equip(sword, "hand");
  await readyShield(bot).catch(() => false);
}

/** Health 20 and food 19, the saturation spent (no quick regeneration meanwhile). */
async function stateOf(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => bot.food <= 19, "food down to the run's 19", 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
}

async function summon(p: P, name: string): Promise<void> {
  const out = await nether(`summon minecraft:blaze ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"]}`);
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

interface Outcome {
  died: boolean;
  by: string;
  end: number;
  lowest: number;
  punchUp: number;
  punchDown: number;
  fireUp: number;
  fireDown: number;
  blocks: number;
  hitsOnBlazes: number;
  hitsByProgram: number;
  punchesInProgram: number;
  killed: number;
  burnS: number;
  inFireS: number;
  burnHurts: number;
  meals: string[];
  programs: string[];
  longestProgram: number;
  guardAtHandS: number;
  guardAwayS: number;
  started: string[];
  ended: string[];
  where: string;
  track: string[];
  seconds: number;
}

async function runCase(name: string, rep: number): Promise<Outcome> {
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
  // South: yaw 0 for the command.
  const start = CASES[name].bot;
  await nether(`tp {bot} ${start.x} ${start.y} ${start.z} 0 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x, start.y, start.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await clearBox();
  await stateOf();
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.name === "blaze") delete bot.entities[e.id];
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const ended: string[] = [];
  const track: string[] = [];
  const meals: string[] = [];
  const programs: string[] = [];
  let longestProgram = 0;
  let lowest = bot.health;
  let punchUp = 0;
  let punchDown = 0;
  let fireUp = 0;
  let fireDown = 0;
  let blocks = 0;
  let hitsOnBlazes = 0;
  let hitsByProgram = 0;
  let punchesInProgram = 0;
  let burnTicks = 0;
  let inFireTicks = 0;
  let guardAtHandTicks = 0;
  let guardAwayTicks = 0;
  let burnHurts = 0;
  let by = "";
  const deathsBefore = deaths;
  let over = false;
  let food = foodCounts();
  const where = (): string => fmt(bot.entity.position);
  const doing = (): string => arena.body.reflexes.reacting ?? (arena.body.busy ? `program${arena.body.activity.fighting ? " fighting" : ""}` : "-");
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec().toFixed(1)} ${d.name}: ${d.why.slice(0, 140)}`);
    log(`${sec().toFixed(2)} START ${d.name} at ${where()} h${r1(bot.health)}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    const text = String(d.outcome ?? "");
    ended.push(`${sec().toFixed(1)} ${d.name}: ${text.slice(0, 220)}`);
    log(`${sec().toFixed(2)} END ${d.name} at ${where()} h${r1(bot.health)}: ${text}`);
  };
  const onWalls = (what: unknown): void => log(`${sec().toFixed(2)} WALLS ${typeof what === "string" ? what : JSON.stringify(what)}`);
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    const now = foodCounts();
    // A meal is one item less of a food, alive (the death's drop takes them all at once).
    for (const [item, n] of food) {
      if (deaths === deathsBefore && bot.health > 0 && (now.get(item) ?? 0) === n - 1) {
        meals.push(`${sec().toFixed(1)} ${item} (h${r1(bot.health)}${onFire(bot.entity) ? " alight" : ""}, food ${bot.food})`);
        log(`${sec().toFixed(2)} MEAL ${item} h${r1(bot.health)} food ${bot.food}${onFire(bot.entity) ? " ALIGHT" : ""}`);
      }
    }
    food = now;
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    if (p.entityId !== bot.entity?.id) {
      const victim = bot.entities[p.entityId];
      if (victim?.name === "blaze" && (p.sourceCauseId ?? 0) - 1 === bot.entity?.id) {
        hitsOnBlazes += 1;
        if (arena.body.reflexes.reacting === null && arena.body.busy) hitsByProgram += 1;
        log(`${sec().toFixed(2)} HIT blaze #${victim.id} ${r1(victim.position.distanceTo(bot.entity.position))} off ${doing()}`);
      }
      return;
    }
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    const up = bot.usingHeldItem;
    if (type === "fireball") {
      if (up) fireUp += 1;
      else fireDown += 1;
      log(`${sec().toFixed(2)} FIREBALL shield ${up ? "up" : "down"} at ${where()} from ${cause?.position ? `${fmt(cause.position)} ${r1(cause.position.distanceTo(bot.entity.position))} off` : "?"} ${doing()}`);
    } else if (type === "mob_attack" && cause?.name === "blaze") {
      if (up) punchUp += 1;
      else punchDown += 1;
      if (arena.body.reflexes.reacting === null && arena.body.busy) punchesInProgram += 1;
      log(`${sec().toFixed(2)} PUNCH #${cause.id} shield ${up ? "up" : "down"} at ${where()} from ${fmt(cause.position)} ${r1(cause.position.distanceTo(bot.entity.position))} off, yaw ${r1((bot.entity.yaw * 180) / Math.PI)} pitch ${r1((bot.entity.pitch * 180) / Math.PI)} ${doing()}`);
    } else if (type === "on_fire" || type === "in_fire") burnHurts += 1;
    else log(`${sec().toFixed(2)} HURT ${type}`);
  };
  const onSound = (p: { sound?: unknown; soundId?: number; x: number; y: number; z: number }): void => {
    const s = soundName(bot, p.sound as never, p.soundId) ?? "";
    if (!/shield\.block/.test(s) || !bot.entity) return;
    if (Math.hypot(p.x / 8 - bot.entity.position.x, p.z / 8 - bot.entity.position.z) <= 2) blocks += 1;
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
    const blazes = Object.values(bot.entities).filter((m) => m !== e && m.name === "blaze" && m.position);
    const atHand = blazes.some((m) => m.position.distanceTo(e.position) <= 2.5);
    if (arena.body.activity.fighting && bot.usingHeldItem && atHand) guardAtHandTicks += 1;
    // The shield up with a blaze within its punch (2 off) behind the bot's facing (mineflayer's yaw: the view (-sin, -cos)).
    const vx = -Math.sin(e.yaw);
    const vz = -Math.cos(e.yaw);
    const behind = blazes.some((m) => {
      if (m.position.distanceTo(e.position) > 2.2) return false;
      const hx = m.position.x - e.position.x;
      const hz = m.position.z - e.position.z;
      const h = Math.hypot(hx, hz);
      return h > 0.05 && (hx * vx + hz * vz) / h < 0;
    });
    if (bot.usingHeldItem && behind) guardAwayTicks += 1;
    if (!logFile || ticks % 5 !== 0) return;
    const mobs = blazes.map((m) => `B${m.id}:${r1(m.position.distanceTo(e.position))}`).join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} h${r1(bot.health)} f${bot.food}${onFire(e) ? " ALIGHT" : ""} yaw ${r1((e.yaw * 180) / Math.PI)} pitch ${r1((e.pitch * 180) / Math.PI)} ${bot.usingHeldItem ? "USE" : ""} ${bot.heldItem?.name ?? "-"} ${doing()} | ${mobs}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("walls" as never, onWalls as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  bot._client.on("sound_effect", onSound);
  log(`==== ${TREE} ${name} rep ${rep} spawner ${LIVE ? "live" : "idle"} at ${where()} health ${r1(bot.health)} food ${bot.food}`);
  const { blazes: placed, target } = CASES[name];
  for (const [i, b] of placed.entries()) await summon(b, `B${i}`);
  await eventually(() => Object.values(bot.entities).filter((m) => m.name === "blaze").length >= placed.length, "the blazes at the client", 5000).catch(() => undefined);
  // The target's id at the client: the blaze nearest where it was summoned.
  const targetAt = target === undefined ? null : placed[target];
  const targetId = targetAt ? (Object.values(bot.entities).filter((m) => m.name === "blaze" && m.position).sort((a, b) => a.position.distanceTo(new Vec3(targetAt.x, targetAt.y, targetAt.z)) - b.position.distanceTo(new Vec3(targetAt.x, targetAt.y, targetAt.z)))[0]?.id ?? null) : null;
  if (targetAt) log(`target #${targetId}`);
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      const low = bot.health <= 14;
      const code = low ? RETREAT : targetId !== null && bot.entities[targetId] ? attackOn(targetId) : ATTACK;
      const from = sec();
      const result = (await arena.body.runProgram(code, { timeoutMs: 90000 }).catch((error: unknown) => ({ status: "threw", error: String(error) }))) as unknown as { status?: string; error?: unknown; logs?: string[] };
      const took = sec() - from;
      longestProgram = Math.max(longestProgram, took);
      const why = result.error === undefined ? "" : `: ${(typeof result.error === "string" ? result.error : JSON.stringify(result.error)).slice(0, 140)}`;
      const logs = result.logs?.length ? ` [${result.logs.join(" ").slice(0, 120)}]` : "";
      const text = `${from.toFixed(1)} ${low ? "retreat" : "attack"} ${took.toFixed(1)} s ${result.status ?? "?"}${why}${logs}`;
      programs.push(text);
      log(`${sec().toFixed(2)} PROGRAM ${text}`);
      if (over || deaths !== deathsBefore) break;
      await sleep(MODEL_TURN_MS);
    }
  })();
  let lastTrack = 0;
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore) {
      if (Date.now() - lastTrack >= 2000 && track.length < 40) {
        lastTrack = Date.now();
        track.push(`${sec().toFixed(0)} ${where()} h${r1(bot.health)}${onFire(bot.entity) ? "*" : ""} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}`);
      }
      await sleep(100);
    }
  } finally {
    over = true;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("walls" as never, onWalls as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("sound_effect", onSound);
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const at = fmt(bot.entity.position);
  const end = died ? 0 : r1(bot.health);
  // "Test passed, count: N" for the blazes of the drill still alive.
  const alive = Number(/count: (\d+)/i.exec(await nether(`execute if entity @e[type=minecraft:blaze,tag=${TAG}]`).catch(() => ""))?.[1] ?? 0);
  const killed = placed.length - alive;
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  await clearBox();
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, end, lowest: died ? 0 : r1(lowest), punchUp, punchDown, fireUp, fireDown, blocks, hitsOnBlazes, hitsByProgram, punchesInProgram, killed, burnS: r1(burnTicks / 20), inFireS: r1(inFireTicks / 20), burnHurts, meals, programs, longestProgram: r1(longestProgram), guardAtHandS: r1(guardAtHandTicks / 20), guardAwayS: r1(guardAwayTicks / 20), started, ended, where: at, track, seconds: r1(seconds) };
}

for (const name of ONLY) {
  if (!CASES[name]) continue;
  for (let rep = 1; rep <= REPS; rep++) {
    test(`12h ${name} rep ${rep}: the model's mc.attack at z11h's blaze spawner`, { timeout: CASE_MS + 240_000 }, async (t) => {
      const o = await runCase(name, rep);
      const line = `MEASURE ${TAG} ${TREE} ${name} ${LIVE ? "live" : "idle"} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, punches ${o.punchUp + o.punchDown} (up ${o.punchUp}, down ${o.punchDown}; ${o.punchesInProgram} in a program), fireballs ${o.fireUp + o.fireDown} (up ${o.fireUp}, down ${o.fireDown}), blocks ${o.blocks}, hits on blazes ${o.hitsOnBlazes} (${o.hitsByProgram} by a program), killed ${o.killed}, alight ${o.burnS} s, in fire ${o.inFireS} s, burn hurts ${o.burnHurts}, meals ${o.meals.length}, longest program ${o.longestProgram} s, guard at hand ${o.guardAtHandS} s, shield turned from one at hand ${o.guardAwayS} s, ${o.seconds} s, at ${o.where}`;
      for (const l of [line, `  meals: ${o.meals.join(" | ")}`, `  programs: ${o.programs.join(" | ")}`, `  started: ${o.started.join(" | ")}`, `  ended: ${o.ended.join(" | ")}`, `  track: ${o.track.join("; ")}`]) {
        t.diagnostic(l);
        console.log(l);
        log(l);
      }
    });
  }
}
