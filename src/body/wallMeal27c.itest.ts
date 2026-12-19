// Round 27c on the server (docs/phases/27c.md): z27c (snap-ea5cfa01, 242.0 min, "fireballed by Blaze" walled in beside the blaze
// spawner (258, 63, -261), 4 rods, 16 cooked porkchops). Two cases, each line against fix:
//  - "walls" (walls.ts fenceWallKnobs.dig, FENCEWALL27C): the run's walls laid in the sky arena from the death world (the fixture
//    27c-z27c-walls, the fires as air, the spawner empty), the bot in its cell (259, 63, -259) at the walls' end (259.5, 63, -258.5)
//    with the run's kit as the shield had broken (none in the off hand), health 13.5, food 19. Its east side at the head is the
//    nether brick fence (260, 64, -259) joined only south. One blaze where the run's struck from, (263.2, 61, -260.9): 4 east, 2
//    lower, held there (a barrier under and over its cells, its movement speed 0). Then bunker() as the break-off's walls
//    (F27C_BUNKER_MS, 12 s) and the model's program mc.wait with the reflexes on, F27C_WALLS_MS (60 s) from the start in all.
//    Measured: the fence's cell after bunker(), the blaze's shots, the fireballs that hit (where the bot stood), the fire's hurts,
//    the health (start, lowest, end), a death.
//  - "meal" (shield.ts shieldBreakKnobs.release, SHIELDBREAK27C): the same walls, no blaze. The run's hands at the break: the cooked
//    porkchop held in the main hand, the last shield (1 use left) up in the off hand; a blow from in front (/damage 4 mob_attack
//    at a point east of the bot) breaks it while the break watch (watchShieldBreak, as the reflexes start it) runs. Then health 9,
//    food 17, the reflexes on and the model's program mc.wait, and a small fireball just over its head, straight down, at once and
//    again at 7 s (burning, as at 241.73 to 242.0). The kit without its water bucket (no water in the Nether) and its 3 iron ingots
//    (the early gear would make a shield of them with no mob about; the blaze kept it away in the run). F27C_MEAL_MS (20 s).
//    Measured: the body's meals begun, eaten and failed (meal_end's why, eat_burning's outcome), the health each second, the
//    lowest, a death.
// Env: F27C_CASES (default "walls,meal"), F27C_ARMS (default "line,fix", the order turned every other rep), F27C_REPS (3),
// F27C_LOG (a file for the event log). One MEASURE line a rep.
// Run (one job at a time on a test server of its own):
//   F27C_REPS=3 npm run test:file -- --keep src/body/wallMeal27c.itest.ts
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { placedBlocks } from "./placed";
import { bunker } from "./reflexes";
import { shieldBreakKnobs, watchShieldBreak } from "./shield";
import { onFire } from "./threats";
import { fenceWallKnobs } from "./walls";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite } from "./testing/siteFixture";

const CASES = (process.env.F27C_CASES ?? "walls,meal").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.F27C_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((s) => s === "line" || s === "fix");
const REPS = Math.max(1, Number(process.env.F27C_REPS ?? 3));
const WALLS_MS = Number(process.env.F27C_WALLS_MS ?? 60_000);
const BUNKER_MS = Number(process.env.F27C_BUNKER_MS ?? 12_000);
const MEAL_CASE_MS = Number(process.env.F27C_MEAL_MS ?? 20_000);
const LOG = process.env.F27C_LOG ?? "";
const SITE = "27c-z27c-walls";
const TAG = "f27c";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const r2 = (v: number): number => Math.round(v * 100) / 100;

let arena: Arena;
let deaths = 0;
const log = (line: string): void => {
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
};
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

/** The run's place in the arena: the bot's cell (259, 63, -259) at the arena's (0, 3, 0). */
const RUN_CELL = { x: 259, y: 63, z: -259 };
const toArena = (p: P): P => {
  const a = arena.at(0, 3, 0);
  return { x: p.x - RUN_CELL.x + a.x, y: p.y - RUN_CELL.y + a.y, z: p.z - RUN_CELL.z + a.z };
};
/** The bot at the walls' end (241.67 min), and the blaze 38255 that struck it (241.70 to 242.0). */
const BOT_AT: P = { x: 259.5, y: 63, z: -258.5 };
const BLAZE_AT: P = { x: 263.2, y: 61, z: -260.9 };
/** The fence that leaves the east side open, and the one joined east and west that closes the south. */
const EAST_FENCE: P = { x: 260, y: 64, z: -259 };
const SOUTH_FENCE: P = { x: 259, y: 64, z: -258 };

before(async () => {
  arena = await openArena("WallMeal27c");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  if (LOG) fs.writeFileSync(LOG, "");
});

const FENCE_WAS = fenceWallKnobs.dig;
const SHIELD_WAS = shieldBreakKnobs.release;

after(async () => {
  fenceWallKnobs.dig = FENCE_WAS;
  shieldBreakKnobs.release = SHIELD_WAS;
  arena?.body.reflexes.stop();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const blockAt = (p: P): ReturnType<Arena["bot"]["blockAt"]> => arena.bot.blockAt(new Vec3(p.x, p.y, p.z));

/** The fixture's cells moved into the arena, the fires as air: the box emptied, then each block set, passes until the client agrees. */
async function layWalls(): Promise<string> {
  const site: SiteFixture = readSite(SITE);
  const K = site.kept;
  const lo = toArena({ x: K.x0, y: K.y0, z: K.z0 });
  const hi = toArena({ x: K.x1, y: K.y1, z: K.z1 });
  await ow(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:air`);
  const want = new Map<string, { p: P; state: string }>();
  for (const [y, z, runs] of site.rows) {
    for (const [dx, length, i] of runs) {
      for (let k = 0; k < length; k++) {
        const state = site.palette[i].startsWith("minecraft:fire") ? "minecraft:air" : site.palette[i].replace(",waterlogged=false", "");
        const p = toArena({ x: K.x0 + dx + k, y, z });
        want.set(`${p.x},${p.y},${p.z}`, { p, state });
      }
    }
  }
  const passes: number[] = [];
  for (let pass = 0; pass < 4; pass++) {
    let n = 0;
    for (const { p, state } of want.values()) {
      const have = stateString(blockAt(p) as never)?.replace(",waterlogged=false", "") ?? null;
      if (have === state || (state === "minecraft:air" && have === null)) continue;
      n++;
      await ow(`setblock ${p.x} ${p.y} ${p.z} ${state}`);
    }
    passes.push(n);
    if (n === 0) break;
    await sleep(800);
  }
  const fence = (p: P): string => (stateString(blockAt(toArena(p)) as never) ?? "?").replace("minecraft:", "").replace(",waterlogged=false", "");
  return `laid (passes ${passes.join(", ")}); east head ${fence(EAST_FENCE)}, south head ${fence(SOUTH_FENCE)}`;
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/**
 * z27c's kit at 241.6 (the state of 241.63, the hotbar of 241.47, the equipment of 241.70): the shield as asked. Not its 3 iron
 * ingots: with no mob about the early gear makes a shield of them (the smoke run's meal line at 13.5 s), and a shield in the off
 * hand ends the server's stale use; in the run the blaze kept the early gear away. Not its water bucket: in the Nether no water
 * puts the fire out (the smoke run's put_out_fire did, in the arena's overworld).
 */
async function runKit(shieldUses: number | null): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["chest", "iron_chestplate", 115], ["legs", "iron_leggings", 99], ["feet", "iron_boots", 68]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  if (shieldUses !== null) await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", shieldUses)}`);
  const hotbar: Array<[number, string]> = [
    [0, "minecraft:netherrack 52"],
    [1, worn("iron_sword", 243)],
    [2, "minecraft:cooked_porkchop 16"],
    [5, "minecraft:nether_bricks 18"],
    [6, "minecraft:netherrack 64"],
    [7, worn("iron_pickaxe", 107)],
    [8, "minecraft:spruce_boat 1"]
  ];
  for (const [slot, item] of hotbar) await arena.cmd(`item replace entity {bot} hotbar.${slot} with ${item}`);
  for (const [item, n] of [["iron_helmet", 1], ["ender_pearl", 11], ["blaze_rod", 4], ["bow", 1], ["arrow", 23], ["oak_log", 24], ["coal", 25], ["rotten_flesh", 5], ["flint_and_steel", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.items().some((i) => i.name === "flint_and_steel") && bot.inventory.items().some((i) => i.name === "iron_pickaxe") && (shieldUses === null || bot.inventory.slots[45]?.name === "shield"), "the run's kit", 10000);
  bot.setQuickBarSlot(2);
}

async function healthTo(health: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "full health", 8000).catch(() => undefined);
  await sleep(600);
  for (let attempt = 0; attempt < 4 && bot.health > health + 0.5; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.5, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.5) await sleep(600);
  }
  if (bot.health > health + 0.5) throw new Error(`health ${bot.health}, not ${health}`);
}

/** heal21b's way: the hunger effect until the bar is at `food`. */
async function foodTo(food: number): Promise<void> {
  const bot = arena.bot;
  for (let i = 0; i < 80 && bot.food > food; i++) {
    await arena.cmd("effect give {bot} minecraft:hunger 1 120 true");
    await sleep(250);
  }
  await arena.cmd("effect clear {bot} minecraft:hunger");
}

const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

/** Before each rep: the reflexes off, the box rebuilt, the walls laid, the bot in its cell at the walls' end. */
async function setUp(c: "walls" | "meal", arm: string, shieldUses: number | null): Promise<string> {
  const bot = arena.bot;
  // Each case's own knob for its arm, the other's as the process has it.
  fenceWallKnobs.dig = c === "walls" ? arm === "fix" : FENCE_WAS;
  shieldBreakKnobs.release = c === "meal" ? arm === "fix" : SHIELD_WAS;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await arena.reset();
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  // Off the box while it is laid.
  const aside = arena.at(9, 0, 9);
  await ow(`tp {bot} ${aside.x + 0.5} ${aside.y} ${aside.z + 0.5}`);
  await sleep(500);
  const laid = await layWalls();
  await runKit(shieldUses);
  const at = toArena(BOT_AT);
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} -90 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 0.3 && bot.entity.onGround, "the bot in its walls", 10000);
  return laid;
}

interface Watch {
  sec: () => number;
  hurts: string[];
  fireballHits: number;
  fireHurts: number;
  lowest: number;
  stop: () => void;
}

/** The hurts, the health and the reactions from now (the log too). */
function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const w: Watch = { sec, hurts: [], fireballHits: 0, fireHurts: 0, lowest: bot.health, stop: () => undefined };
  const where = (): string => {
    const p = bot.entity.position;
    const a = toArena(RUN_CELL);
    return `(${r2(p.x - a.x + RUN_CELL.x)},${r2(p.y - a.y + RUN_CELL.y)},${r2(p.z - a.z + RUN_CELL.z)})`;
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    if (type === "fireball") {
      w.fireballHits += 1;
      w.hurts.push(`${sec().toFixed(1)} fireball at ${where()}`);
    } else if (type === "on_fire" || type === "in_fire") w.fireHurts += 1;
    else w.hurts.push(`${sec().toFixed(1)} ${type}`);
    log(`${sec().toFixed(2)} HURT ${type} at ${where()} h${r1(bot.health)} ${bot.usingHeldItem ? "USE" : ""}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) w.lowest = Math.min(w.lowest, bot.health);
  };
  const onStart = (d: { name: string; why: string }): void => log(`${sec().toFixed(2)} START ${d.name} h${r1(bot.health)}: ${d.why}`);
  const onEnd = (d: { name: string; outcome?: string }): void => log(`${sec().toFixed(2)} END ${d.name} h${r1(bot.health)}: ${String(d.outcome ?? "")}`);
  const onWalls = (what: unknown): void => log(`${sec().toFixed(2)} WALLS ${typeof what === "string" ? what : JSON.stringify(what)}`);
  bot._client.on("damage_event", onDamage);
  bot.on("health", onHealth);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("walls" as never, onWalls as never);
  w.stop = () => {
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("health", onHealth);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("walls" as never, onWalls as never);
  };
  return w;
}

/** The model's program in the walls, as z27c's: mc.wait, the reflexes on; ends with the window or a death. */
async function programUntil(w: Watch, untilSec: number, deathsBefore: number): Promise<string> {
  const bot = arena.bot;
  arena.body.reflexes.start();
  const ms = Math.max(1000, Math.round((untilSec - w.sec()) * 1000));
  let program = "";
  const run = arena.body
    .runProgram(`await mc.wait(${ms}); return mc.observe().health;`, { timeoutMs: ms + 30_000, standstill: true })
    .then((r) => {
      const result = r as unknown as { status?: string; error?: unknown };
      program = `${result.status ?? "?"}${result.error === undefined ? "" : `: ${String(typeof result.error === "string" ? result.error : JSON.stringify(result.error)).slice(0, 100)}`}`;
    })
    .catch((error: unknown) => {
      program = `threw: ${String(error).slice(0, 100)}`;
    });
  while (w.sec() < untilSec && deaths === deathsBefore) await sleep(100);
  if (deaths === deathsBefore) await Promise.race([run, sleep(35_000)]);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return program;
}

async function wallsRep(arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  const laid = await setUp("walls", arm, null);
  await foodTo(19);
  await healthTo(13.5);
  // The blaze held where z27c's stood: a barrier under and over its two cells, its movement speed 0.
  const b = toArena(BLAZE_AT);
  const bx = Math.floor(b.x);
  const bz = Math.floor(b.z);
  await ow(`fill ${bx - 1} ${b.y - 1} ${bz} ${bx} ${b.y - 1} ${bz} minecraft:barrier`);
  await ow(`fill ${bx - 1} ${b.y + 3} ${bz} ${bx} ${b.y + 3} ${bz} minecraft:barrier`);
  const out = await ow(`summon minecraft:blaze ${b.x} ${b.y} ${b.z} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
  await ow(`attribute @e[type=minecraft:blaze,tag=${TAG},limit=1] minecraft:movement_speed base set 0`);
  await eventually(() => Object.values(bot.entities).some((e) => e.name === "blaze"), "the blaze at the client", 5000);
  let shots = 0;
  const onSpawn = (e: { name?: string }): void => {
    if (e.name === "small_fireball") shots += 1;
  };
  bot.on("entitySpawn", onSpawn as never);
  const deathsBefore = deaths;
  const healthAt = bot.health;
  log(`==== walls ${arm} rep ${rep}: ${laid}; health ${r1(healthAt)} food ${bot.food}`);
  const w = watch();
  let walls = "";
  let fenceAfter = "";
  let program = "";
  try {
    // The break-off's walls (the reflexes off, as its reaction holds the body).
    walls = await bunker(arena.body.context(AbortSignal.timeout(BUNKER_MS))).catch((error: unknown) => `ended: ${error instanceof Error ? error.message : String(error)}`);
    fenceAfter = blockAt(toArena(EAST_FENCE))?.name ?? "?";
    const bunkerHits = w.fireballHits;
    log(`${w.sec().toFixed(2)} BUNKER ${walls}; the east head cell ${fenceAfter}; ${bunkerHits} fireball hits in it`);
    if (deaths === deathsBefore) program = await programUntil(w, WALLS_MS / 1000, deathsBefore);
  } finally {
    w.stop();
    bot.removeListener("entitySpawn", onSpawn as never);
  }
  const died = deaths > deathsBefore;
  console.log(`MEASURE walls ${arm} rep ${rep}: ${died ? "DIED" : "alive"}; east head cell after bunker() ${fenceAfter}; blaze shots ${shots}; fireball hits ${w.fireballHits}; fire hurts ${w.fireHurts}; health ${r1(healthAt)} lowest ${r1(w.lowest)} end ${r1(Math.max(0, bot.health))}; bunker: ${walls.slice(0, 140)}; program ${program}; hits ${w.hurts.join(" | ")}`);
}

async function mealRep(arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  const laid = await setUp("meal", arm, 1);
  await foodTo(17);
  // The run's hands at the break: the porkchop held (the cut meal's), the last shield up; a blow from in front breaks it while the
  // break watch runs (the reflexes' own, watchShieldBreak, here alone: the reflexes off until the shield is gone).
  bot.setQuickBarSlot(2);
  await eventually(() => bot.heldItem?.name === "cooked_porkchop", "the porkchop in the hand", 3000);
  const said: string[] = [];
  const stopWatch = watchShieldBreak(bot, (text) => said.push(text));
  bot.activateItem(true);
  await sleep(600);
  const p = bot.entity.position;
  await ow(`damage {bot} 4 minecraft:mob_attack at ${r2(p.x + 2)} ${r2(p.y + 1.5)} ${r2(p.z)}`);
  await eventually(() => !bot.inventory.slots[45], "the shield broken", 3000).catch(() => undefined);
  await sleep(300);
  stopWatch();
  const broke = !bot.inventory.slots[45];
  await healthTo(9);
  const deathsBefore = deaths;
  const food0 = bot.food;
  const porkchops = (): number => bot.inventory.items().filter((i) => i.name === "cooked_porkchop").reduce((n, i) => n + i.count, 0);
  const chops0 = porkchops();
  log(`==== meal ${arm} rep ${rep}: ${laid}; shield ${broke ? "broke" : "NOT BROKEN"} (${said.join("; ")}); health ${r1(bot.health)} food ${food0}`);
  const w = watch();
  const meals: string[] = [];
  let begun = 0;
  let failed = 0;
  const onMealStart = (): void => {
    begun += 1;
  };
  const onMealEnd = (d: { ate: string | null; why?: string }): void => {
    if (!d.ate) failed += 1;
    meals.push(`${w.sec().toFixed(1)} ${d.ate ? `ate ${d.ate}` : `none: ${d.why ?? "?"}`}`);
  };
  const onReaction = (d: { name: string; outcome?: string }): void => {
    if (d.name === "eat_burning" || d.name === "heal_up" || d.name === "out_of_fire") meals.push(`${w.sec().toFixed(1)} ${d.name}: ${String(d.outcome ?? "").slice(0, 60)}`);
  };
  const curve: string[] = [];
  const timer = setInterval(() => curve.push(`${r1(Math.max(0, bot.health))}${onFire(bot.entity) ? "*" : ""}`), 1000);
  bot.on("meal_start" as never, onMealStart as never);
  bot.on("meal_end" as never, onMealEnd as never);
  bot.on("reaction_end" as never, onReaction as never);
  // A small fireball just over the head (under the roof), straight down onto it: alight 5 s and its hurt, as a blaze's that hits. Its
  // fire set on the floor instead (a miss) would make a meal's cut (out_of_fire) that lets the stale use go: said in the log.
  const fire = async (): Promise<void> => {
    const q = bot.entity.position;
    const out = await ow(`summon minecraft:small_fireball ${r2(q.x)} ${r2(q.y + 1.9)} ${r2(q.z)} {Motion:[0.0,-0.2,0.0],acceleration_power:0.1d}`);
    log(`${w.sec().toFixed(2)} FIREBALL summoned over the head at h${r1(bot.health)}: ${out}`);
  };
  let program = "";
  try {
    const run = programUntil(w, MEAL_CASE_MS / 1000, deathsBefore);
    await sleep(200);
    await fire();
    const again = setTimeout(() => void fire().catch(() => undefined), 7000);
    program = await run;
    clearTimeout(again);
  } finally {
    clearInterval(timer);
    w.stop();
    bot.removeListener("meal_start" as never, onMealStart as never);
    bot.removeListener("meal_end" as never, onMealEnd as never);
    bot.removeListener("reaction_end" as never, onReaction as never);
  }
  const died = deaths > deathsBefore;
  console.log(`MEASURE meal ${arm} rep ${rep}: ${died ? "DIED" : "alive"}; shield ${broke ? "broke" : "NOT BROKEN"}; meals begun ${begun}, failed ${failed}, porkchops eaten ${died ? "?" : chops0 - porkchops()}; food ${food0} to ${bot.food}; fire hurts ${w.fireHurts}; lowest ${r1(w.lowest)}; health each s ${curve.join(" ")}; program ${program}; meals ${meals.join(" | ")}`);
}

test("27c: z27c's walls (a lone fence at the east head) and its meals after the last shield broke, line against fix", { timeout: 60 * 60 * 1000 }, async () => {
  for (const c of CASES) {
    for (let rep = 1; rep <= REPS; rep++) {
      const order = rep % 2 === 0 ? [...ARMS].reverse() : ARMS;
      for (const arm of order) {
        if (c === "walls") await wallsRep(arm, rep);
        else if (c === "meal") await mealRep(arm, rep);
      }
    }
  }
});
