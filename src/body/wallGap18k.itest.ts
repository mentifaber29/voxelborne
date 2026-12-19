// Round 18k on the server (docs/phases/18k.md): z18f-s7 (the line b04da667, server 7, 208.3 min, "EvalBot was slain by Blaze" in
// the Nether at (-1553, 63, 1905) WITH 7 RODS), in its closed blaze cage round the fortress's spawner (-1552, 63, 1902): a room 3
// high, x -1554..-1550, z 1900..1904, its middle wall at x -1552 (the opening at z 1903), the throne's nether brick fences in its
// walls at the head. The cage's call returned "rods" at 207.13 with the bot at (-1552.5, 63, 1904.3), health 10.5; a blaze spawned
// in, fight_close (2 hits), the guard, and at 11 the break-off "walled in where it stood (3 blocks placed)" at (-1553, 63, 1904):
// north (-1553, 63, 1903) and (-1553, 64, 1903), the cell over the head (-1553, 65, 1904); west at the head the throne's fence
// (-1554, 64, 1904), its arms south and west, its north-east corner open. The model's program then: `await mc.wait(50000); return
// mc.observe().health;`. A blaze in the diagonal cell (-1554, 63, 1903) struck the bot 9 times through the fence's corner
// (207.90 to 208.30), the meal reflex started 23 times, 21 stopped "blaze 1.7 blocks away, in reach", no other reflex.
//
// The place is the fixture 18k-z18f-s7-spawner (server 7's region files at the death, read offline by regionSite.ts), laid in place
// before each rep (15h's layDiff), the fires as air: the walls as they stood (the death world has them). Its spawner is the world's
// own, live (RequiredPlayerRange 16, its own delay). Natural spawning off, easy, vanilla perception, the End run's mode on.
// The run's kit at the cage's return (turn 338's observation): iron armour and the golden helmet as worn, the iron sword at 193
// uses, three shields (84 in the off hand), 7 rods, 4 cooked rabbit, 4 sweet berries, 3 cooked chicken, 2 rotten flesh, 146
// netherrack and the rest as carried. Health 11 (as at the walls' end), food 20. The mobs: two blazes in the room's west half
// where the run had them (MOBS: one in the diagonal cell where the blows came from; a first probe with both further north had
// none come to the corner in 60 s on the line); the spawner spawns the rest.
// The case: the bot in its walls, the reflexes on, the model's program word for word at once (WALLGAP18K_MS a rep, default 60 s:
// the run's wait and the 3 s after it).
// The knobs: wallGapKnobs.reach (wallGap.ts) and roofKnobs.always (walls.ts) (off: the line b04da667). WALLGAP18K_KNOBS the order of a pair (default
// "off,on"), WALLGAP18K_REPS the pairs (default 1), WALLGAP18K_LOG a file for the event log, WALLGAP18K_TREE a name for MEASURE.
// Run with: npx tsx tools/coordinator/lockrun.ts 11 "18k walls" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/wallGap18k.itest.ts
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { setEndRun } from "./bowLock";
import { forgetCaution } from "./caution";
import { countMeals, roundMeals } from "../core/meals";
import { countInventory } from "../core/worldState";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { sealedIn } from "./reflexes";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { wallGapKnobs } from "./wallGap";
import { roofKnobs } from "./walls";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const KNOBS = (process.env.WALLGAP18K_KNOBS ?? "off,on").split(",").map((s) => s.trim()).filter((s) => s === "on" || s === "off");
const REPS = Math.max(1, Number(process.env.WALLGAP18K_REPS ?? 1));
const CASE_MS = Number(process.env.WALLGAP18K_MS ?? 60_000);
const LOG = process.env.WALLGAP18K_LOG ?? "";
const TREE = process.env.WALLGAP18K_TREE ?? "";
const SITE = "18k-z18f-s7-spawner";
const TAG = "w18k";
const SPAWNER = { x: -1552, y: 63, z: 1902 };

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

/** The bot in its walls: (-1552.5, 63, 1904.5), the cell (-1553, 63, 1904). */
const START: P = { x: -1552.5, y: 63, z: 1904.5 };
/**
 * The two blazes of the run in the room's west half, where the run had them: 39395 at (-1553.6, 63.2, 1903.6) in the diagonal
 * cell (its blows at 207.90 and 208.28), and one where 39395 was at the cage's return, (-1553.7, 63.8, 1902.5).
 */
const MOBS: Array<{ kind: string; at: P }> = [
  { kind: "blaze", at: { x: -1553.6, y: 63.2, z: 1903.6 } },
  { kind: "blaze", at: { x: -1553.7, y: 63.8, z: 1902.5 } }
];
const PROGRAM = "await mc.wait(50000); return mc.observe().health;";

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

before(async () => {
  arena = await openArena("WallGap18k");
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
  KNOB_RESET();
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

const KNOBS_WERE = { ...wallGapKnobs };
const ROOF_ALWAYS_WAS = roofKnobs.always;
function KNOB_SET(on: boolean): void {
  wallGapKnobs.reach = on;
  roofKnobs.always = on;
}
function KNOB_RESET(): void {
  Object.assign(wallGapKnobs, KNOBS_WERE);
  roofKnobs.always = ROOF_ALWAYS_WAS;
}

/** Every mob, item and projectile of the box and round it. */
async function clearBox(): Promise<void> {
  const K = readSite(SITE).kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 24},y=${K.y0 - 16},z=${K.z0 - 24},dx=${K.x1 - K.x0 + 48},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 48}]`).catch(() => undefined);
}

function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);

/** The fixture's cells the world (the client's view) holds otherwise, set (10p's layDiff); the fires as air. */
async function layDiff(site: SiteFixture, seen: string[] = [], seenMax = 12): Promise<number> {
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
        // The spawner is the world's own (its range kept): never set. A fence's arms are its neighbours': the world's kept.
        const fenceSame = /_fence\[/.test(want) && want.replace(/\[.*$/, "") === have.replace(/\[.*$/, "");
        const same = want === "minecraft:spawner" || fenceSame || (liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air"));
        if (same) {
          flush();
          continue;
        }
        cells++;
        if (seen.length < seenMax) seen.push(`${x},${y},${z} ${have.replace("minecraft:", "")} -> ${want.replace("minecraft:", "")}`);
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
  log(`laid in ${((Date.now() - t) / 1000).toFixed(1)} s: ${set} cells set (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.slice(0, 12).join(" | ")}` : ""}`);
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  if (bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z))?.name !== "spawner") throw new Error(`no spawner at (${SPAWNER.x}, ${SPAWNER.y}, ${SPAWNER.z}) in this world`);
  await clearBox();
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z18f-s7's kit at the cage's return (turn 338's observation). */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 22], ["chest", "iron_chestplate", 74], ["legs", "iron_leggings", 59], ["feet", "iron_boots", 29]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 84)}`);
  const hotbar: Array<[number, string]> = [
    [0, worn("iron_sword", 193)],
    [1, "minecraft:sweet_berries 4"],
    [2, "minecraft:cooked_rabbit 4"],
    [3, "minecraft:cooked_chicken 3"],
    [4, worn("iron_pickaxe", 100)],
    [5, "minecraft:blaze_rod 7"],
    [6, "minecraft:netherrack 64"],
    [7, "minecraft:netherrack 64"],
    [8, "minecraft:netherrack 18"]
  ];
  for (const [slot, item] of hotbar) await arena.cmd(`item replace entity {bot} hotbar.${slot} with ${item}`);
  await arena.cmd(`give {bot} ${worn("shield", 336)}`);
  await arena.cmd(`give {bot} ${worn("shield", 336)}`);
  await arena.cmd(`give {bot} ${worn("iron_helmet", 65)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 21)}`);
  await arena.cmd(`give {bot} ${worn("bow", 130)}`);
  await arena.cmd(`give {bot} ${worn("flint_and_steel", 63)}`);
  for (const [item, n] of [["coal", 30], ["spruce_planks", 22], ["feather", 12], ["iron_ingot", 10], ["arrow", 9], ["bone", 7], ["oak_planks", 6], ["spruce_door", 3], ["gold_ingot", 2], ["rotten_flesh", 2], ["spruce_boat", 2], ["black_wool", 1], ["crafting_table", 1], ["ender_pearl", 1], ["furnace", 1], ["gold_nugget", 1], ["spruce_log", 1], ["stick", 1], ["water_bucket", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket") && bot.inventory.items().some((i) => i.name === "iron_sword"), "the run's kit", 10000);
  bot.setQuickBarSlot(1);
  await readyShield(bot).catch(() => false);
}

async function healthTo(health: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "full health and food", 8000).catch(() => undefined);
  await sleep(600);
  // 15g2's way: again until it is there (a hurt right after the heal may not land).
  for (let attempt = 0; attempt < 4 && bot.health > health + 0.5; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.5, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.5) await sleep(600);
  }
  if (bot.health > health + 0.5) throw new Error(`health ${bot.health}, not ${health}`);
}

async function summon(kind: string, p: P, name: string): Promise<void> {
  const out = await summonArmed(nether, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

const meals = (): number => roundMeals(countMeals(countInventory(arena.bot.inventory.slots)));

interface Outcome {
  died: boolean;
  by: string;
  end: number;
  lowest: number;
  punches: number;
  punchesSealed: number;
  fireballs: number;
  struckBlazes: number;
  killed: number;
  mealsEaten: number;
  started: string[];
  program: string;
  where: string;
  track: string[];
  seconds: number;
}

async function runCase(knob: "on" | "off", rep: number): Promise<Outcome> {
  const bot = arena.bot;
  KNOB_SET(knob === "on");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  await layPlace();
  await runKit();
  await nether(`tp {bot} ${START.x} ${START.y} ${START.z} 180 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(START.x, START.y, START.z)) < 0.6 && bot.entity.onGround, "the bot in its walls", 20000);
  await clearBox();
  await healthTo(11);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await arena.cmd("effect clear {bot} minecraft:fire_resistance");
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:16s}`);
  await eventually(() => !Object.values(bot.entities).some((e) => e !== bot.entity && e.name === "blaze"), "the box's mobs gone at the client", 5000).catch(() => undefined);
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const track: string[] = [];
  let lowest = bot.health;
  let punches = 0;
  let punchesSealed = 0;
  let fireballs = 0;
  let struckBlazes = 0;
  let killed = 0;
  let by = "";
  let program = "";
  const mealsAtStart = meals();
  const deathsBefore = deaths;
  let over = false;
  const where = (): string => fmt(bot.entity.position);
  const doing = (): string => arena.body.reflexes.reacting ?? (arena.body.busy ? `program${arena.body.activity.fighting ? " fighting" : ""}` : "-");
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec().toFixed(1)} ${d.name} h${r1(bot.health)}: ${d.why.slice(0, 100)}`);
    log(`${sec().toFixed(2)} START ${d.name} at ${where()} h${r1(bot.health)}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => log(`${sec().toFixed(2)} END ${d.name} at ${where()} h${r1(bot.health)}: ${String(d.outcome ?? "")}`);
  const onWalls = (what: unknown): void => log(`${sec().toFixed(2)} WALLS ${typeof what === "string" ? what : JSON.stringify(what)}`);
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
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
      const sealedNow = sealedIn(bot);
      if (sealedNow) punchesSealed += 1;
      log(`${sec().toFixed(2)} PUNCH shield ${up ? "up" : "down"} at ${where()} h${r1(bot.health)} ${doing()} from ${fmt(cause.position)}${sealedNow ? " SEALED" : ""}`);
    } else if (type !== "on_fire" && type !== "in_fire") log(`${sec().toFixed(2)} HURT ${type} h${r1(bot.health)} ${cause?.name ?? ""} ${doing()}`);
  };
  const onAttack = (entity: { name?: string }): void => {
    if (entity?.name === "blaze") struckBlazes += 1;
  };
  const onDead = (e: { name?: string; position?: Vec3 }): void => {
    if (e.name === "blaze" && e.position && e.position.distanceTo(bot.entity.position) < 6) {
      killed += 1;
      log(`${sec().toFixed(2)} BLAZE DEAD at ${fmt(e.position)}`);
    }
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|burn|fire|crisp/.test(text)) by = text;
  };
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    const e = bot.entity;
    if (!logFile || !e?.position || bot.health <= 0 || ticks % 10 !== 0) return;
    const mobs = Object.values(bot.entities)
      .filter((m) => m !== e && m.name === "blaze" && m.position && m.position.distanceTo(e.position) <= 16)
      .map((m) => `B${m.id}:${fmt(m.position)}`)
      .join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} h${r1(bot.health)} f${bot.food}${onFire(e) ? " ALIGHT" : ""} ${bot.usingHeldItem ? "USE" : ""} hand ${bot.heldItem?.name ?? "-"} ${sealedIn(bot) ? "sealed" : "open"} ${doing()} | ${mobs}`);
  };
  // The bot's own blows (mineflayer's attack): counted at blazes.
  const attack = bot.attack.bind(bot);
  (bot as unknown as { attack: (e: unknown) => void }).attack = (e: unknown) => {
    onAttack(e as { name?: string });
    return attack(e as never);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("walls" as never, onWalls as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot.on("entityDead", onDead as never);
  bot._client.on("damage_event", onDamage);
  log(`==== ${TREE} knob ${knob} rep ${rep} at ${where()} health ${r1(bot.health)} food ${bot.food} meals ${mealsAtStart} sealedIn ${sealedIn(bot)}`);
  for (const [i, m] of MOBS.entries()) await summon(m.kind, m.at, `M${i}`);
  await eventually(() => Object.values(bot.entities).filter((m) => m.name === "blaze").length >= MOBS.length, "the mobs at the client", 5000).catch(() => undefined);
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    const from = sec();
    const result = (await arena.body.runProgram(PROGRAM, { timeoutMs: 70_000, standstill: true }).catch((error: unknown) => ({ status: "threw", error: String(error) }))) as unknown as { status?: string; error?: unknown; value?: unknown };
    program = `${from.toFixed(1)} +${(sec() - from).toFixed(1)} s ${result.status ?? "?"}${result.error === undefined ? "" : `: ${String(typeof result.error === "string" ? result.error : JSON.stringify(result.error)).slice(0, 120)}`}${result.value === undefined ? "" : ` -> ${JSON.stringify(result.value)}`}`;
    log(`${sec().toFixed(2)} PROGRAM ${program}`);
  })();
  try {
    let lastTrack = 0;
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore) {
      if (Date.now() - lastTrack >= 5000 && track.length < 30) {
        lastTrack = Date.now();
        track.push(`${sec().toFixed(0)} ${where()} h${r1(bot.health)}${onFire(bot.entity) ? "*" : ""} ${doing()}`);
      }
      await sleep(100);
    }
  } finally {
    over = true;
    (bot as unknown as { attack: unknown }).attack = attack;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("walls" as never, onWalls as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("entityDead", onDead as never);
    bot._client.removeListener("damage_event", onDamage);
  }
  void over;
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const at = fmt(bot.entity.position);
  const end = died ? 0 : r1(bot.health);
  const mealsEaten = died ? -1 : r1(mealsAtStart - meals());
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:0s}`).catch(() => undefined);
  await clearBox();
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, end, lowest: died ? 0 : r1(lowest), punches, punchesSealed, fireballs, struckBlazes, killed, mealsEaten, started, program, where: at, track, seconds: r1(seconds) };
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const knob of KNOBS as Array<"on" | "off">) {
    test(`18k knob ${knob} rep ${rep}: z18f-s7 walled in at 11 in its closed cage, the model's mc.wait(50000), blazes at the fence's corner`, { timeout: CASE_MS + 240_000 }, async (t) => {
      const o = await runCase(knob, rep);
      const line = `MEASURE ${TAG} ${TREE} knob ${knob} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, punches ${o.punches} (${o.punchesSealed} while sealedIn), fireballs ${o.fireballs}, blows at blazes ${o.struckBlazes}, blazes killed ${o.killed}, meals eaten ${o.mealsEaten}, ${o.seconds} s, at ${o.where}`;
      for (const l of [line, `  program: ${o.program}`, `  started: ${o.started.join(" | ")}`, `  track: ${o.track.join("; ")}`]) {
        t.diagnostic(l);
        console.log(l);
        log(l);
      }
    });
  }
}
