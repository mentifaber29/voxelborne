// Round 27d on the server (docs/phases/27d.md, mealTurn.ts mealTurnKnobs.first): z27c's last minute (snap-ea5cfa01, 241.70 to
// 242.0 min, walled in beside the blaze spawner (258, 63, -261), "fireballed by Blaze") on 27c's place: burning in the walls, hurt,
// the bar at 17, the model's mc.wait, two blazes heard and not seen. Line (MEALTURN27D's knob off: the turn toward a sound first,
// the meals wait for its end) against fix (a needed meal first).
//  - The walls: 27c's fixture (27c-z27c-walls, its fires as air, the spawner empty) as 27c's dig leaves them: the east fence at the
//    head (260, 64, -259) a netherrack (closed on four sides and the roof: no blaze sees the bot). The bot at (259.5, 63, -258.3),
//    where it stood from -17.7 s on, with z27c's kit of the last minute (no shield: the last broke at 241.706; without its water
//    bucket and its 3 iron ingots, as 27c's meal case), health 13.5, food 17.
//  - Blaze A where the run's struck from, (263.2, 61, -260.9), 4.9 off; blaze B on the spawner, (258.5, 64, -260.5), 2.6 off
//    (the run's observation at 241.87: "2 hostiles near, the nearest blaze 4.9m away"; its turns went to blazes heard 2 to 5 off
//    and one 10 off). Each held (a barrier under and over, its movement speed 0).
//  - The fireballs of the run, each a small fireball of A's (its Owner) just over the head, straight down: 38322's at the start
//    (t0: its hit, 13.5 to 11.6 in the run, alight 5 s; the blaze's hit holds the body's meal 3 s, MEAL_AFTER_HIT_MS), 38330's at
//    +9.2 s, 38348's at +17.8 s, 38351's at +18.7 s.
//  - The sounds the run's turns went to (its 21 turns from 241.71 to 242.0, by name: the blazes' ambient sound, their steps on
//    nether bricks, netherrack and the spawner), played at the blaze the run's distance names (an ambient sound 4 or more off at A,
//    the rest at B): one at each reflex tick (250 ms) through the run's two stretches of turns, +0.5 to +9.75 s and +16.1 to +18.3
//    s (each of the run's turns began in the tick after the last one ended: a new sound was there at every tick). None between:
//    the run's eat_burning, where no turn could be made.
//  - The model's program: mc.wait, begun again at once when a reflex cut it (the run's model did so 4 s later).
// Measured, from t0 for S27D_MS (24 s): the first meal (the body's or eat_burning's: its second and the health then), the meals
// begun and eaten, the turns (begun, ended "nothing seen there", ended "it is known now", cut), the health each second, the lowest,
// a death.
// Env: S27D_ARMS (default "line,fix", the order turned every other rep), S27D_REPS (3), S27D_MS (24000), S27D_LOG (a file for the
// event log). One MEASURE line a rep.
// Run (one job at a time on a test server of its own):
//   S27D_REPS=3 npm run test:file -- --keep src/body/soundMeal27d.itest.ts
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { mealTurnKnobs } from "./mealTurn";
import { mobKnown } from "./mobKnown";
import { placedBlocks } from "./placed";
import { entityInView } from "./sight";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite } from "./testing/siteFixture";

const ARMS = (process.env.S27D_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((s) => s === "line" || s === "fix");
const REPS = Math.max(1, Number(process.env.S27D_REPS ?? 3));
const CASE_MS = Number(process.env.S27D_MS ?? 24_000);
const LOG = process.env.S27D_LOG ?? "";
const SITE = "27c-z27c-walls";
const TAG = "f27d";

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
/** Where the bot stood from 241.708 (-17.7 s) to the death. */
const BOT_AT: P = { x: 259.5, y: 63, z: -258.3 };
/** Blaze 38255 (the run's shooter) and the one on the spawner. */
const BLAZE_A: P = { x: 263.2, y: 61, z: -260.9 };
const BLAZE_B: P = { x: 258.5, y: 64, z: -260.5 };
const EAST_FENCE: P = { x: 260, y: 64, z: -259 };

/** The run's turns' sounds (241.7101 to 241.9954), with the distance of the blaze each was turned to. */
const RUN_SOUNDS: Array<[string, number]> = [
  ["entity.blaze.ambient", 5],
  ["block.nether_bricks.step", 3],
  ["block.nether_bricks.step", 3],
  ["entity.blaze.ambient", 3],
  ["block.nether_bricks.step", 4],
  ["block.netherrack.step", 2],
  ["entity.blaze.ambient", 5],
  ["block.netherrack.step", 3],
  ["block.netherrack.step", 3],
  ["block.spawner.step", 3],
  ["entity.blaze.ambient", 3],
  ["entity.blaze.ambient", 5],
  ["block.netherrack.step", 3],
  ["entity.blaze.ambient", 10],
  ["entity.blaze.ambient", 2],
  ["entity.blaze.ambient", 5],
  ["entity.blaze.ambient", 2],
  ["block.spawner.step", 3],
  ["block.netherrack.step", 2],
  ["entity.blaze.ambient", 3],
  ["block.netherrack.step", 3]
];
/** The run's two stretches of turns after t0 (s), and the sounds of each. */
const STRETCHES: Array<{ from: number; to: number; sounds: Array<[string, number]> }> = [
  { from: 0.5, to: 9.75, sounds: RUN_SOUNDS.slice(0, 17) },
  { from: 16.1, to: 18.3, sounds: RUN_SOUNDS.slice(17) }
];
/** The run's fireballs after 38322's hit (s): 38330, 38348, 38351. */
const FIREBALLS_AFTER = [9.2, 17.8, 18.7];

before(async () => {
  arena = await openArena("SoundMeal27d");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  if (LOG) fs.writeFileSync(LOG, "");
});

const KNOB_WAS = mealTurnKnobs.first;

after(async () => {
  mealTurnKnobs.first = KNOB_WAS;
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

/** 27c's walls moved into the arena, the fires as air, the east fence at the head a netherrack: passes until the client agrees. */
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
  const fence = toArena(EAST_FENCE);
  want.set(`${fence.x},${fence.y},${fence.z}`, { p: fence, state: "minecraft:netherrack" });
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
  return `laid (passes ${passes.join(", ")}); east head ${blockAt(fence)?.name ?? "?"}`;
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z27c's kit of the last minute (27c's meal case): no shield, no water bucket, no iron ingots. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["chest", "iron_chestplate", 115], ["legs", "iron_leggings", 99], ["feet", "iron_boots", 68]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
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
  await eventually(() => bot.inventory.items().some((i) => i.name === "flint_and_steel") && bot.inventory.items().some((i) => i.name === "iron_pickaxe"), "the run's kit", 10000);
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

/**
 * A blaze held at `at`, tagged, its movement speed 0: A as 27c's (a barrier under and 3 over its two cells across x), B on the
 * spawner (a barrier 2 over its cell). Its id at the client.
 */
async function heldBlaze(at: P, tag: string): Promise<number> {
  const bot = arena.bot;
  const b = toArena(at);
  const bx = Math.floor(b.x);
  const bz = Math.floor(b.z);
  if (at === BLAZE_A) {
    await ow(`fill ${bx - 1} ${b.y - 1} ${bz} ${bx} ${b.y - 1} ${bz} minecraft:barrier`);
    await ow(`fill ${bx - 1} ${b.y + 3} ${bz} ${bx} ${b.y + 3} ${bz} minecraft:barrier`);
  } else await ow(`setblock ${bx} ${Math.floor(b.y) + 2} ${bz} minecraft:barrier`);
  const out = await ow(`summon minecraft:blaze ${b.x} ${b.y} ${b.z} {PersistenceRequired:1b,Tags:["${tag}"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
  await ow(`attribute @e[type=minecraft:blaze,tag=${tag},limit=1] minecraft:movement_speed base set 0`);
  let id = -1;
  await eventually(() => {
    const e = Object.values(bot.entities).find((x) => x.name === "blaze" && x.position.distanceTo(new Vec3(b.x, b.y, b.z)) < 0.8);
    id = e?.id ?? -1;
    return id >= 0;
  }, `the blaze ${tag} at the client`, 5000);
  return id;
}

/** The blaze's UUID as the summon's Owner takes it ([I; a, b, c, d]). */
async function uuidOf(tag: string): Promise<string> {
  const out = await ow(`data get entity @e[type=minecraft:blaze,tag=${tag},limit=1] UUID`);
  const m = /\[I;\s*(-?\d+),\s*(-?\d+),\s*(-?\d+),\s*(-?\d+)\]/.exec(out);
  if (!m) throw new Error(`no UUID: ${out}`);
  return `[I;${m[1]},${m[2]},${m[3]},${m[4]}]`;
}

const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

async function rep(arm: string, n: number): Promise<void> {
  const bot = arena.bot;
  mealTurnKnobs.first = arm === "fix";
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await arena.reset();
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  const aside = arena.at(9, 0, 9);
  await ow(`tp {bot} ${aside.x + 0.5} ${aside.y} ${aside.z + 0.5}`);
  await sleep(500);
  const laid = await layWalls();
  await runKit();
  const at = toArena(BOT_AT);
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} -90 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 0.3 && bot.entity.onGround, "the bot in its walls", 10000);
  await foodTo(17);
  await healthTo(13.5);
  const idA = await heldBlaze(BLAZE_A, `${TAG}_a`);
  const idB = await heldBlaze(BLAZE_B, `${TAG}_b`);
  const owner = await uuidOf(`${TAG}_a`);
  const seen = [idA, idB].map((id) => `${id === idA ? "A" : "B"} ${r1(bot.entities[id].position.distanceTo(bot.entity.position))} off, in view ${entityInView(bot, bot.entities[id])}, known ${mobKnown(bot, bot.entities[id])}`);
  const deathsBefore = deaths;
  log(`==== ${arm} rep ${n}: ${laid}; health ${r1(bot.health)} food ${bot.food}; ${seen.join("; ")}`);

  // The watches, from now.
  const t0 = Date.now();
  let hitAt = 0;
  const sec = (): number => (Date.now() - (hitAt || t0)) / 1000;
  let lowest = bot.health;
  let fireHurts = 0;
  let fireballHits = 0;
  const firsts: string[] = [];
  const meals: string[] = [];
  let begun = 0;
  let eaten = 0;
  const turns = { begun: 0, nothing: 0, known: 0, cut: 0 };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    if (type === "fireball") {
      fireballHits += 1;
      if (!hitAt) hitAt = Date.now();
    } else if (type === "on_fire" || type === "in_fire") fireHurts += 1;
    log(`${sec().toFixed(2)} HURT ${type}${p.sourceCauseId ? ` by #${p.sourceCauseId - 1}` : ""} h${r1(bot.health)}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const first = (what: string): void => {
    if (hitAt && firsts.length === 0) firsts.push(`${what} at +${sec().toFixed(1)} s, health ${r1(bot.health)}${onFire(bot.entity) ? " alight" : ""}`);
  };
  let bodyFirst = "";
  const onMealStart = (): void => {
    begun += 1;
    first("the body's meal");
    if (hitAt && !bodyFirst) bodyFirst = `+${sec().toFixed(1)} s, health ${r1(bot.health)}${onFire(bot.entity) ? " alight" : ""}`;
    log(`${sec().toFixed(2)} MEAL_START h${r1(bot.health)} f${bot.food}`);
  };
  const onMealEnd = (d: { ate: string | null; why?: string }): void => {
    if (d.ate) eaten += 1;
    meals.push(`${sec().toFixed(1)} ${d.ate ? `ate ${d.ate}` : `none: ${d.why ?? "?"}`}`);
    log(`${sec().toFixed(2)} MEAL_END ${d.ate ?? `none: ${d.why ?? "?"}`} h${r1(bot.health)} f${bot.food}`);
  };
  const onStart = (d: { name: string; why: string }): void => {
    if (d.name === "eat_burning") first("eat_burning");
    log(`${sec().toFixed(2)} START ${d.name} h${r1(bot.health)}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    if (d.name === "eat_burning") meals.push(`${sec().toFixed(1)} eat_burning: ${String(d.outcome ?? "").slice(0, 60)}`);
    log(`${sec().toFixed(2)} END ${d.name} h${r1(bot.health)}: ${String(d.outcome ?? "")}`);
  };
  const onTurn = (line: string): void => {
    if (line.startsWith("turning toward")) turns.begun += 1;
    else if (/nothing seen there$/.test(line)) turns.nothing += 1;
    else if (/it is known now$/.test(line)) turns.known += 1;
    else if (/cut: the head taken$/.test(line)) turns.cut += 1;
    log(`${sec().toFixed(2)} TURN ${line}`);
  };
  bot._client.on("damage_event", onDamage);
  bot.on("health", onHealth);
  bot.on("meal_start" as never, onMealStart as never);
  bot.on("meal_end" as never, onMealEnd as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("sound_turn" as never, onTurn as never);

  const fireball = async (label: string): Promise<void> => {
    if (deaths > deathsBefore) return;
    const q = bot.entity.position;
    const out = await ow(`summon minecraft:small_fireball ${r2(q.x)} ${r2(q.y + 1.9)} ${r2(q.z)} {Motion:[0.0,-0.2,0.0],acceleration_power:0.1d,Owner:${owner}}`);
    log(`${sec().toFixed(2)} FIREBALL ${label} over the head at h${r1(bot.health)}: ${out}`);
  };
  const sound = async (name: string, distance: number): Promise<void> => {
    const b = toArena(name === "entity.blaze.ambient" && distance >= 4 ? BLAZE_A : BLAZE_B);
    await ow(`playsound minecraft:${name} hostile {bot} ${b.x} ${b.y} ${b.z} 1 1`);
  };

  // The model's mc.wait, begun again at once when a reflex cut it, the reflexes on.
  let programs = 0;
  let running = true;
  arena.body.reflexes.start();
  const loop = (async () => {
    while (running && deaths === deathsBefore) {
      programs += 1;
      await arena.body.runProgram(`await mc.wait(${CASE_MS + 10_000}); return 0;`, { timeoutMs: CASE_MS + 40_000, standstill: true }).catch(() => undefined);
    }
  })();
  const timers: NodeJS.Timeout[] = [];
  const curve: string[] = [];
  try {
    await sleep(400);
    await fireball("38322");
    await eventually(() => hitAt > 0 || deaths > deathsBefore, "the first fireball's hit", 4000).catch(() => undefined);
    if (!hitAt) hitAt = Date.now();
    for (const s of FIREBALLS_AFTER) timers.push(setTimeout(() => void fireball(`+${s}`).catch(() => undefined), s * 1000 - (Date.now() - hitAt)));
    for (const st of STRETCHES) {
      let i = 0;
      for (let t = st.from; t <= st.to + 1e-9; t += 0.25) {
        const [name, distance] = st.sounds[i++ % st.sounds.length];
        timers.push(setTimeout(() => void sound(name, distance).catch(() => undefined), t * 1000 - (Date.now() - hitAt)));
      }
    }
    timers.push(setInterval(() => curve.push(`${r1(Math.max(0, bot.health))}${onFire(bot.entity) ? "*" : ""}`), 1000));
    while (sec() < CASE_MS / 1000 && deaths === deathsBefore) await sleep(100);
  } finally {
    for (const t of timers) clearTimeout(t);
    running = false;
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    await Promise.race([loop, sleep(35_000)]);
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("health", onHealth);
    bot.removeListener("meal_start" as never, onMealStart as never);
    bot.removeListener("meal_end" as never, onMealEnd as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("sound_turn" as never, onTurn as never);
  }
  const died = deaths > deathsBefore;
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  console.log(`MEASURE ${arm} rep ${n}: ${died ? "DIED" : "alive"}; first meal ${firsts[0] ?? "none"}; first body's meal ${bodyFirst || "none"}; body's meals begun ${begun}, eaten ${eaten}; meals ${meals.join(" | ") || "none"}; turns begun ${turns.begun}, nothing seen ${turns.nothing}, known ${turns.known}, cut ${turns.cut}; fireball hits ${fireballHits}; fire hurts ${fireHurts}; lowest ${r1(lowest)}; health each s ${curve.join(" ")}; programs ${programs}; ${seen.join("; ")}`);
}

test("27d: z27c's last minute in its walls (burning, hurt, two blazes heard and not seen), line against fix", { timeout: 60 * 60 * 1000 }, async () => {
  for (let n = 1; n <= REPS; n++) {
    const order = n % 2 === 0 ? [...ARMS].reverse() : ARMS;
    for (const arm of order) await rep(arm, n);
  }
});
