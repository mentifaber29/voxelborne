// Round 18j on the server (docs/phases/18j.md): z18b-s2 (b04da667, server 2, 157.1 min, "burned to a crisp while fighting
// Blaze") by a fortress's bridge. Full iron and the golden helmet, no shield, health 9 and food 16 after take_cover had put
// the bot at (245.5, 64, 744.3) on the bridge, out of the blazes' sight; the model's walk north (`mc.goTo({ x: 260, y: 65,
// z: 700 }, ...)`) was cut 0.6 s in by the low-health flight ("health 9/20 with blaze 7.5 blocks away": one behind the
// bridge's pillar), which ran 10 north along the bridge until none was within 14; the rest after it stood at (244.9, 64, 734.7)
// 16 s in the sight of four blazes over a second spawner's room 16 to 20 south-east and one 35 south-west: three fireballs,
// burning without a pause, health 9 to 0.
// The place (fixtures/sites/18j-z18b-s2-flight, read offline from server-data-2/world.z18b-s2-death), patched in the server's
// own Nether where it lies; the spawner (254, 67, 750) as nether bricks (the blazes are the test's), the fires on the bridge's
// bricks after the death as air (those on netherrack burn on, as in the run). The blazes where the death world saved them (the
// group's four by the spawner's room, the two south-west), AI on, each after the bot already (in the run they had shot it for
// two minutes: a touch of damage by the bot, vanilla's hurt-by target; a blaze keeps a target it sees). The bot at (245.5, 64,
// 744.3) facing south-west, the run's kit at 156.8 min (worn pieces at their uses left), health 9, food 16 with no saturation,
// vanilla perception, the reflexes on. The flight's trigger: the nearest blaze (7.85 off behind the crossing's pillar, out of
// the bot's sight: the run's "blaze 7.5 blocks away") known by a hit of 0.5 from it as the walk begins (a hit makes a mob known
// wherever it is, mobKnown.ts). The model: the run's walk first, then its `mc.wait(30000)` ("staying under cover briefly"),
// 3 s turns between.
// The arms (BLAZE18J_ARM "line" or "fix", default fix): blazeRest.ts blazeRestKnobs.cover off or on.
// BLAZE18J_REPS the reps (default 4), BLAZE18J_MS a rep's watch (default 40 s), BLAZE18J_LOG a directory for each rep's lines.
// Measured (one MEASURE line a rep): died, the lowest health, the fireball hits, the burn hurts, seconds alight, seconds
// standing still in a blaze's sight within 48 (the run's rest), the reactions started and how they ended, where it ended.
// Needs a running server (MC_SERVER, under lockrun):
//   BLAZE18J_ARM=line npx tsx tools/coordinator/lockrun.ts 6 "18j rest line" --limit 60 --
//     npx tsx --test --test-concurrency=1 --test-force-exit src/body/blazeRest18j.itest.ts
import fs from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { blazeRestKnobs } from "./blazeRest";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ARM = (process.env.BLAZE18J_ARM ?? "fix").trim().toLowerCase();
const REPS = Number(process.env.BLAZE18J_REPS ?? 4);
const CASE_MS = Number(process.env.BLAZE18J_MS ?? 40_000);
const LOG_DIR = process.env.BLAZE18J_LOG ?? "";
const TAG = "b18j";
const MODEL_TURN_MS = 3000;

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

const START = { x: 245.5, y: 64, z: 744.3 };
/** The second spawner's cell (its room east of the bridge's crossing): nether bricks in the drill. */
const SPAWNER = { x: 254, y: 67, z: 750 };
/** Fires on the bridge's nether bricks the death world kept (they burn out; at the flight they were not there). */
const BRICK_FIRES: Vec3Like[] = [
  { x: 244, y: 64, z: 727 },
  { x: 244, y: 64, z: 729 },
  { x: 245, y: 64, z: 732 },
  { x: 247, y: 65, z: 735 }
];
/** The blazes as the death world saved them: four by the spawner's room, two south-west (one shot from 35 at 156.9 min). */
const BLAZES: Vec3Like[] = [
  { x: 250.7, y: 65, z: 750.1 },
  { x: 251.0, y: 66, z: 749.5 },
  { x: 251.7, y: 66, z: 749.4 },
  { x: 253.5, y: 68, z: 753.9 },
  { x: 229.4, y: 64.7, z: 768.1 },
  { x: 227.7, y: 65.1, z: 763.5 }
];
/** The run's program when the flight began (turn 204), then its next (turn 205). */
const WALK = "const r = await mc.goTo({ x: 260, y: 65, z: 700 }, { range: 4, timeoutMs: 90000 });\nlog(r);\nreturn mc.observe().position;";
const WAIT = "await mc.wait(30000);\nreturn { position: mc.observe().position, health: mc.observe().health };";

/** The fixture as the place was at the flight: the spawner as nether bricks, the bricks' fires as air. */
function atFlight(site: SiteFixture): SiteFixture {
  const palette = [...site.palette];
  const index = (state: string): number => {
    let i = palette.indexOf(state);
    if (i < 0) {
      i = palette.length;
      palette.push(state);
    }
    return i;
  };
  const AIR = index("minecraft:air");
  const BRICKS = index("minecraft:nether_bricks");
  const K = site.kept;
  const rows: SiteFixture["rows"] = site.rows.map(([y, z, runs]) => {
    const cells: number[] = new Array(K.x1 - K.x0 + 1);
    for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) cells[dx + k] = i;
    if (y === SPAWNER.y && z === SPAWNER.z) cells[SPAWNER.x - K.x0] = BRICKS;
    for (const f of BRICK_FIRES) if (f.y === y && f.z === z) cells[f.x - K.x0] = AIR;
    const out: Array<[number, number, number]> = [];
    for (let dx = 0; dx < cells.length; dx++) {
      if (out.length && out[out.length - 1][2] === cells[dx]) out[out.length - 1][1]++;
      else out.push([dx, 1, cells[dx]]);
    }
    return [y, z, out];
  });
  return { ...site, palette, rows };
}

const SITE = atFlight(readSite("18j-z18b-s2-flight"));
const K = SITE.kept;

before(async () => {
  arena = await openArena("Blaze18j");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  blazeRestKnobs.cover = true;
  await clearBox().catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await unloadSite((c) => nether(c), SITE).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob, item and projectile in and round the box (the world's own fortress mobs among them). */
async function clearBox(): Promise<void> {
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 48},y=${K.y0 - 24},z=${K.z0 - 48},dx=${K.x1 - K.x0 + 96},dy=${K.y1 - K.y0 + 48},dz=${K.z1 - K.z0 + 96}]`).catch(() => undefined);
}

async function quiet(): Promise<void> {
  const bot = arena.bot;
  // The last rep's program (a wait the model began) ended first: the rep's own starts on a free body.
  if (arena.body.busy) {
    arena.body.interrupt("the rep's start");
    await eventually(() => !arena.body.busy, "the last program over", 15000).catch(() => undefined);
  }
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

async function toPlace(p: Vec3Like, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

/** The place put back as the run had it, the bot on the Nether's roof over it meanwhile (its client seeing the box). */
async function putBack(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await toPlace({ x: Math.floor((K.x0 + K.x1) / 2) + 0.5, y: 128, z: Math.floor((K.z0 + K.z1) / 2) + 0.5 });
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 60000);
  await sleep(800);
  const set = await patchSite((c) => nether(c), SITE, (p) => bot.blockAt(p), 4, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await clearBox();
}

const worn = (item: string, usesLeft?: number): string => {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
};

/** z18b-s2's kit at 156.8 min (the observation at 9408.7 s): worn pieces at their uses left, no shield, the chicken in hand. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  bot.closeWindow(bot.currentWindow ?? bot.inventory);
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000).catch(() => undefined);
  for (const [slot, item, left] of [["head", "golden_helmet", 25], ["chest", "iron_chestplate", 175], ["legs", "iron_leggings", 160], ["feet", "iron_boots", 130]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with minecraft:air`);
  for (const [item, left] of [["iron_pickaxe", 221], ["iron_pickaxe", 21], ["iron_pickaxe", 2], ["iron_sword", 244], ["iron_helmet", 152], ["flint_and_steel", 63]] as Array<[string, number]>) await arena.cmd(`give {bot} ${worn(item, left)}`);
  const items: Array<[string, number]> = [
    ["cooked_chicken", 14], ["netherrack", 60], ["feather", 20], ["cooked_beef", 18], ["gravel", 16], ["ender_pearl", 13], ["coal", 11], ["raw_gold", 9], ["cooked_porkchop", 8], ["iron_ingot", 8], ["flint", 6],
    ["warped_roots", 5], ["nether_bricks", 4], ["oak_door", 3], ["white_wool", 3], ["nether_brick_fence", 2], ["raw_iron", 2], ["stick", 2], ["blaze_rod", 1], ["cobblestone", 1], ["furnace", 1],
    ["warped_fungus", 1], ["warped_nylium", 1], ["warped_planks", 1], ["water_bucket", 1]
  ];
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket") && bot.inventory.items().filter((i) => i.name === "iron_pickaxe").length === 3, "the run's kit", 10000);
  const chicken = bot.inventory.items().find((i) => i.name === "cooked_chicken");
  if (chicken) await bot.equip(chicken, "hand").catch(() => undefined);
}

/** Health 9 and food 16 with no saturation (the run's at the flight). */
async function stateOf(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
  await eventually(() => bot.food <= 16, "food down to the run's 16", 20000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd(`damage {bot} ${Math.max(1, bot.health - 9)} minecraft:magic`);
  await eventually(() => bot.health <= 9.3, "health 9", 5000).catch(() => undefined);
}

async function summonBlazes(say: (line: string) => void): Promise<void> {
  for (const [i, b] of BLAZES.entries()) {
    const out = await nether(`summon minecraft:blaze ${b.x} ${b.y} ${b.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${i}"]}`);
    if (!/Summoned/.test(out)) throw new Error(out);
  }
  // After the bot already, as in the run (vanilla's hurt-by target): a touch of damage by it.
  for (let i = 0; i < BLAZES.length; i++) say(`aggro ${i}: ${await nether(`damage @e[type=minecraft:blaze,tag=${TAG}${i},limit=1] 0.1 minecraft:player_attack by ${arena.bot.username}`).catch((e: unknown) => String(e))}`);
}

const EYE = 1.62;
/** The blazes within 48 whose eyes see the bot's (the measure's, raycast as the rest's own reading). */
function blazesSeeing(): number {
  const bot = arena.bot;
  const eyes = bot.entity.position.offset(0, EYE, 0);
  let n = 0;
  for (const e of Object.values(bot.entities)) {
    if (e.name !== "blaze" || !e.position) continue;
    const from = e.position.offset(0, (e.height ?? 1.8) * 0.85, 0);
    const d = from.distanceTo(eyes);
    if (d > 48) continue;
    if (d < 0.5 || !bot.world.raycast(from, eyes.minus(from).normalize(), d)) n++;
  }
  return n;
}

const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: Vec3Like): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;
const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

async function rep(n: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  await putBack();
  await runKit();
  await toPlace(START, 45);
  await eventually(() => bot.entity.onGround, "on the bridge", 10000);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await stateOf();
  blazeRestKnobs.cover = ARM !== "line";
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.name === "blaze") delete bot.entities[e.id];
  const lines: string[] = [];
  const t0 = Date.now();
  const sec = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const say = (line: string): void => {
    lines.push(`${sec()} ${line}`);
  };
  const started: string[] = [];
  const ended: string[] = [];
  let lowest = bot.health;
  let fireballs = 0;
  let burnHurts = 0;
  let alightTicks = 0;
  let standSeenTicks = 0;
  let restSeenTicks = 0;
  let by = "";
  let last = bot.entity.position.clone();
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec()} ${d.name}: ${d.why.slice(0, 120)}`);
    say(`START ${d.name} at ${fmt(bot.entity.position)} h${r1(bot.health)}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    ended.push(`${sec()} ${d.name}: ${String(d.outcome ?? "").slice(0, 400)}`);
    say(`END ${d.name} at ${fmt(bot.entity.position)} h${r1(bot.health)}: ${d.outcome ?? ""}`);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    if (type === "fireball") {
      fireballs += 1;
      say(`FIREBALL at ${fmt(bot.entity.position)} from ${cause?.position ? `${fmt(cause.position)} ${r1(cause.position.distanceTo(bot.entity.position))} off` : "?"} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}`);
    } else if (type === "on_fire" || type === "in_fire") burnHurts += 1;
    else say(`HURT ${type}`);
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /burn|slain|fire|died|killed|fell|blown/.test(text)) by = text;
  };
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    const e = bot.entity;
    if (!e?.position || bot.health <= 0) return;
    lowest = Math.min(lowest, bot.health);
    if (onFire(e)) alightTicks += 1;
    const moved = Math.hypot(e.position.x - last.x, e.position.z - last.z);
    last = e.position.clone();
    const seen = blazesSeeing();
    const reacting = arena.body.reflexes.reacting;
    if (moved < 0.05 && seen > 0) {
      standSeenTicks += 1;
      if (reacting === "flee" || reacting === "take_cover") restSeenTicks += 1;
    }
    if (ticks % 10 === 0) say(`T ${fmt(e.position)} h${r1(bot.health)}${onFire(e) ? " ALIGHT" : ""} seen-by ${seen} ${reacting ?? (arena.body.busy ? "program" : "-")}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  const deathsBefore = deaths;
  let over = false;
  say(`==== 18j ${ARM} rep ${n} at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food}`);
  await summonBlazes(say);
  await sleep(500);
  // The flight's trigger: the blaze behind the pillar known by its hit (the run's "blaze 7.5 blocks away"), the reflexes on at once.
  say(`trigger: ${await nether(`damage ${bot.username} 0.5 minecraft:mob_attack by @e[type=minecraft:blaze,tag=${TAG}0,limit=1]`).catch((e: unknown) => String(e))}`);
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    let code = WALK;
    while (!over && deaths === deathsBefore) {
      const r = await arena.body.runProgram(code, { timeoutMs: 120000 }).catch((e: unknown) => ({ status: "threw", error: { message: String(e) } }) as never);
      const res = r as { status: string; error?: { message?: string } };
      say(`PROGRAM ${code === WALK ? "walk" : "wait"}: ${res.status}${res.error?.message ? ` ${res.error.message.slice(0, 160)}` : ""}`);
      if (over || deaths !== deathsBefore) break;
      code = WAIT;
      await sleep(MODEL_TURN_MS);
    }
  })();
  try {
    while (Date.now() - t0 < CASE_MS && deaths === deathsBefore) await sleep(100);
  } finally {
    over = true;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
    bot._client.removeListener("damage_event", onDamage);
  }
  const died = deaths !== deathsBefore;
  const at = fmt(bot.entity.position);
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  await clearBox();
  const data = {
    died,
    by: by.slice(0, 80),
    end: died ? 0 : r1(bot.health),
    lowest: died ? 0 : r1(lowest),
    fireballs,
    burnHurts,
    alightS: r1(alightTicks / 20),
    standInSightS: r1(standSeenTicks / 20),
    restInSightS: r1(restSeenTicks / 20),
    seconds: r1((Date.now() - t0) / 1000),
    at,
    started: started.slice(0, 12),
    ended: ended.slice(0, 12)
  };
  console.log(`MEASURE ${TAG} ${ARM} ${n} ${JSON.stringify(data)}`);
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${ARM}-${n}.txt`), `${JSON.stringify(data)}\n${lines.join("\n")}\n`);
  }
  if (died || bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

test(`18j the rest after the flight in the blazes' sight (${ARM})`, { timeout: REPS * 300000 + 120000 }, async () => {
  for (let n = 1; n <= REPS; n++) await rep(n);
});
