// Round 11g on the server (docs/phases/11g.md): z10v-s8 (the line b46b0e1, server 8, 143.6 min, "burned to a crisp while
// fighting Blaze") on a Nether fortress's bridge. mc.findSpawner walked the bridge (z 1302..1306, its floor y 73, walls one
// high on both sides) by the blaze spawner (744, 77, 1287); the defend reflex began at a wither skeleton 3.2 off; two
// fireballs, the bot alight; the defend cut for the group's flight (1 wither skeleton, 2 blazes 12 and 15 off: weight 2 of
// 2, the need 2 for being alight); out of a fire; the flight again ("weight 2 of 1.5") straight west along the open bridge,
// 40 blocks in 10 s, alight all the way (1 a second), the shield down, two fireballs in the back from blazes 29 and 37 off
// (each a fresh 5 s of fire): dead at (701, 74, 1303), health 20 to 0 in 13 s.
//
// The place is the fixture 11g-z10v-bridge (server 8's world after the death, read by dumpSite.ts before any test), laid in
// place before each rep (10p's layDiff: only the cells the world holds otherwise), its spawner as nether bricks and the
// fires after the death as air (the blazes in the drill are the test's), natural spawning off, easy, vanilla perception.
// The run's kit at the meeting: a golden helmet, iron chestplate, leggings and boots, one shield in the off hand (234 uses
// left), a stone sword, 12 ender pearls, food, 22 blackstone, 13 basalt, 76 netherrack, 31 nether bricks. Health 20, food 19,
// the saturation spent. The model's rhythm: a program (mc.wait 6 s), 4 s of the model's turn, again.
// Cases (BLAZE11G names them, a comma list; default "two"):
//   two   the run's meeting (-16 s): the bot at (748.5, 74, 1304.3), the wither skeleton 2.6 east at (751.1, 74, 1304.1), the
//         two blazes the group read counted: #21629 on the bridge 12 east (760.6, 75.2, 1304.4) and #21489 15 off over the
//         south bridge (743.1, 76.8, 1318.2).
//   five  the same with the three more the run's view showed in sight 24 to 29 off: (774.4, 75.4, 1305.9) and
//         (772.8, 74, 1303.6) on the bridge east, (749.7, 75, 1275.2) on the north bridge.
// BLAZE11G_START: "met" (default: health 20, not alight, the defend's start, -16 s), "alight" (the defend's cut, -12.2 s: health
// 16.7, alight 8 s from a fire at the feet a moment, the wither skeleton 2.9 off) or "fled" (the second flight's moment, -10.2 s:
// health 11.3, alight 8 s, the wither skeleton 1.2 off).
// BLAZE11G_ARM: "tree" (default; the tree as it is), "on" or "off" (loneStriker.ts's knob set so, when the tree has it).
// BLAZE11G_REPS the reps (default 1), BLAZE11G_MS a rep's time (default 40 s), BLAZE11G_LOG a file for the event log.
// Measured per rep (one MEASURE line): alive, the health at the end, the lowest, the fireball hits (shield up or down), the
// blocks (the shield's sound at the bot: a fireball's, a blow's), the wither skeleton's blows (up or down), seconds alight
// and in fire, the wither's hurts, the skeleton killed, the reactions, where it ended.
// Run with: npx tsx tools/coordinator/lockrun.ts 8 "11g drill" --limit 40 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/blazeFlee11g.itest.ts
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
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.BLAZE11G ?? "two").split(",").map((s) => s.trim()).filter(Boolean);
const START = (process.env.BLAZE11G_START ?? "met").trim();
const ARM = (process.env.BLAZE11G_ARM ?? "tree").trim();
const REPS = Math.max(1, Number(process.env.BLAZE11G_REPS ?? 1));
const CASE_MS = Number(process.env.BLAZE11G_MS ?? 40_000);
const LOG = process.env.BLAZE11G_LOG ?? "";
const TREE = process.env.BLAZE11G_TREE ?? "";
const SITE = "11g-z10v-bridge";
const TAG = "b11g";
const PROGRAM_MS = 6000;
const MODEL_TURN_MS = 4000;
const SPAWNER = { x: 744, y: 77, z: 1287 };

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

const BOT: P = { x: 748.5, y: 74, z: 1304.3 };
const SKELETON: P = { x: 751.1, y: 74, z: 1304.1 };
const SKELETON_ALIGHT: P = { x: 751.4, y: 74, z: 1304.3 };
const SKELETON_FLED: P = { x: 749.7, y: 74, z: 1304.3 };
const NEAR_BLAZES: P[] = [
  { x: 760.6, y: 75.2, z: 1304.4 },
  { x: 743.1, y: 76.8, z: 1318.2 }
];
const FAR_BLAZES: P[] = [
  { x: 774.4, y: 75.4, z: 1305.9 },
  { x: 772.8, y: 74, z: 1303.6 },
  { x: 749.7, y: 75, z: 1275.2 }
];
const CASES: Record<string, P[]> = { two: NEAR_BLAZES, five: [...NEAR_BLAZES, ...FAR_BLAZES] };

// The round's knob, when the tree has it (the line has none: the file runs on both).
let knobs: { on: boolean } | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  knobs = (require("./loneStriker") as { loneStrikerKnobs?: { on: boolean } }).loneStrikerKnobs ?? null;
} catch {
  knobs = null;
}
const knobWas = knobs?.on;

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

before(async () => {
  arena = await openArena("Blaze11g");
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
  if (knobs && knobWas !== undefined) knobs.on = knobWas;
  if (arena) setPerception(arena.bot, OPEN);
  await clearBox().catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob, item and projectile of the box and round it (the run's own blazes, skeletons and piglins are still in this world). */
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

/** The fixture's cells the world (the client's view) holds otherwise, set (10p's layDiff); the spawner as nether bricks, fire as air. */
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
        const want = x === SPAWNER.x && y === SPAWNER.y && z === SPAWNER.z ? "minecraft:nether_bricks" : fixture.startsWith("minecraft:fire") ? "minecraft:air" : fixture;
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
  await clearBox();
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z10v-s8's kit at -16 s (the observation at -15.98), the stone sword in the hand. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 43], ["chest", "iron_chestplate", 205], ["legs", "iron_leggings", 190], ["feet", "iron_boots", 160]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 240)}`);
  await arena.cmd(`give {bot} ${worn("stone_sword", 124)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 118)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 19)}`);
  await arena.cmd(`give {bot} ${worn("iron_helmet", 164)}`);
  for (const [item, n] of [["netherrack", 76], ["nether_bricks", 31], ["blackstone", 22], ["cooked_porkchop", 21], ["feather", 17], ["basalt", 13], ["ender_pearl", 12], ["cooked_beef", 10], ["cooked_chicken", 10], ["cooked_mutton", 7], ["acacia_planks", 5], ["coal", 5], ["acacia_log", 4], ["birch_door", 3], ["flint", 3], ["warped_fungus", 2], ["acacia_boat", 1], ["birch_planks", 1], ["bucket", 1], ["flint_and_steel", 1], ["furnace", 1], ["gray_wool", 1], ["nether_brick_fence", 1], ["oak_boat", 1], ["raw_iron", 1], ["stick", 1], ["warped_nylium", 1], ["water_bucket", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the run's kit", 10000);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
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

/** Alight from a fire set at the feet a moment (8 s of fire, vanilla's), then the health to `health` (the fire's hurt made up first). */
async function alightAt(health: number): Promise<void> {
  const bot = arena.bot;
  const f = bot.entity.position.floored();
  await nether(`setblock ${f.x} ${f.y} ${f.z} minecraft:fire`);
  await eventually(() => onFire(bot.entity), "alight", 3000).catch(() => undefined);
  await nether(`setblock ${f.x} ${f.y} ${f.z} minecraft:air`);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "healed", 3000).catch(() => undefined);
  await arena.cmd(`damage {bot} ${(bot.health - health).toFixed(1)} minecraft:starve`);
  await eventually(() => bot.health <= health + 0.3, `health ${health}`, 5000).catch(() => undefined);
}

async function summon(kind: string, p: P, name: string): Promise<void> {
  const extra = kind === "wither_skeleton" ? `,equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}` : "";
  const out = await summonArmed(nether, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"]${extra}}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

interface Outcome {
  died: boolean;
  by: string;
  end: number;
  lowest: number;
  fireUp: number;
  fireDown: number;
  blocks: number;
  fireBlocks: number;
  blowsUp: number;
  blowsDown: number;
  burnS: number;
  inFireS: number;
  burnHurts: number;
  witherHurts: number;
  killed: boolean;
  flightShield: string[];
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
  // East: yaw -90 for the command.
  await nether(`tp {bot} ${BOT.x} ${BOT.y} ${BOT.z} -90 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(BOT.x, BOT.y, BOT.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await clearBox();
  await stateOf();
  if (START === "alight") await alightAt(16.7);
  if (START === "fled") await alightAt(11.3);
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && (e.name === "wither_skeleton" || e.name === "blaze")) delete bot.entities[e.id];
  if (knobs) knobs.on = ARM === "tree" ? knobWas !== false : ARM === "on";
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const ended: string[] = [];
  const track: string[] = [];
  const flightShield: string[] = [];
  let lowest = bot.health;
  let fireUp = 0;
  let fireDown = 0;
  let blocks = 0;
  let fireBlocks = 0;
  let blowsUp = 0;
  let blowsDown = 0;
  let burnTicks = 0;
  let inFireTicks = 0;
  let burnHurts = 0;
  let witherHurts = 0;
  let by = "";
  const deathsBefore = deaths;
  let over = false;
  const where = (): string => fmt(bot.entity.position);
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec().toFixed(1)} ${d.name}: ${d.why.slice(0, 140)}`);
    log(`${sec().toFixed(2)} START ${d.name} at ${where()} h${r1(bot.health)}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    const text = String(d.outcome ?? "");
    ended.push(`${sec().toFixed(1)} ${d.name}: ${text.slice(0, 260)}`);
    log(`${sec().toFixed(2)} END ${d.name} at ${where()} h${r1(bot.health)}: ${text}`);
  };
  const onFlightShield = (what: unknown): void => {
    flightShield.push(`${sec().toFixed(1)} ${typeof what === "string" ? what : JSON.stringify(what)}`.slice(0, 200));
    log(`${sec().toFixed(2)} FLIGHT_SHIELD ${typeof what === "string" ? what : JSON.stringify(what)}`);
  };
  const onPlan = (d: Record<string, unknown>): void => log(`${sec().toFixed(2)} PLAN ${JSON.stringify(d)}`);
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const fireballNear = (): boolean => Object.values(bot.entities).some((e) => e.name === "small_fireball" && !!e.position && e.position.distanceTo(bot.entity.position.offset(0, 1, 0)) <= 4);
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const up = bot.usingHeldItem;
    if (type === "fireball") {
      if (up) fireUp += 1;
      else fireDown += 1;
      log(`${sec().toFixed(2)} FIREBALL shield ${up ? "up" : "down"} at ${where()} from ${cause?.position ? `${fmt(cause.position)} ${r1(cause.position.distanceTo(bot.entity.position))} off` : "?"} yaw ${r1((bot.entity.yaw * 180) / Math.PI)} ${arena.body.reflexes.reacting ?? "-"}`);
    } else if (type === "mob_attack" && cause?.name === "wither_skeleton") {
      if (up) blowsUp += 1;
      else blowsDown += 1;
      log(`${sec().toFixed(2)} BLOW shield ${up ? "up" : "down"} at ${where()} ${arena.body.reflexes.reacting ?? "-"}`);
    } else if (type === "on_fire" || type === "in_fire") burnHurts += 1;
    else if (type === "wither") witherHurts += 1;
    else log(`${sec().toFixed(2)} HURT ${type}`);
  };
  const onSound = (p: { sound?: unknown; soundId?: number; x: number; y: number; z: number }): void => {
    const s = soundName(bot, p.sound as never, p.soundId) ?? "";
    if (!/shield\.block/.test(s) || !bot.entity) return;
    if (Math.hypot(p.x / 8 - bot.entity.position.x, p.z / 8 - bot.entity.position.z) <= 2) {
      blocks += 1;
      const fb = fireballNear();
      if (fb) fireBlocks += 1;
      log(`${sec().toFixed(2)} BLOCKED ${fb ? "a fireball" : "a blow"} ${arena.body.reflexes.reacting ?? "-"}`);
    }
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava|withered|fire/.test(text)) by = text;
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
    const mobs = Object.values(bot.entities).filter((m) => m !== e && (m.name === "wither_skeleton" || m.name === "blaze") && m.position).map((m) => `${m.name === "blaze" ? "B" : "W"}${r1(m.position.distanceTo(e.position))}`).join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} h${r1(bot.health)}${onFire(e) ? " ALIGHT" : ""} yaw ${r1((e.yaw * 180) / Math.PI)} ${bot.usingHeldItem ? "USE" : ""} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} | ${mobs}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("flight_shield" as never, onFlightShield as never);
  bot.on("flight_plan" as never, onPlan as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  bot._client.on("sound_effect", onSound);
  log(`==== ${TREE} ${name} ${START} arm ${ARM}${knobs ? ` (knob ${knobs.on})` : " (no knob)"} rep ${rep} at ${where()} health ${r1(bot.health)} food ${bot.food} alight ${onFire(bot.entity)}`);
  await summon("wither_skeleton", START === "fled" ? SKELETON_FLED : START === "alight" ? SKELETON_ALIGHT : SKELETON, "W");
  for (const [i, b] of CASES[name].entries()) await summon("blaze", b, `B${i}`);
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      await arena.body.runProgram(`await mc.wait(${PROGRAM_MS}); return "waited";`, { timeoutMs: 60000 }).catch(() => undefined);
      if (over || deaths !== deathsBefore) break;
      await sleep(MODEL_TURN_MS);
    }
  })();
  let lastTrack = 0;
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore) {
      if (Date.now() - lastTrack >= 2000 && track.length < 30) {
        lastTrack = Date.now();
        track.push(`${sec().toFixed(0)} ${where()} h${r1(bot.health)}${onFire(bot.entity) ? "*" : ""} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}`);
      }
      await sleep(100);
    }
  } finally {
    over = true;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("flight_shield" as never, onFlightShield as never);
    bot.removeListener("flight_plan" as never, onPlan as never);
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
  const killed = !/passed/i.test(await nether(`execute if entity @e[type=minecraft:wither_skeleton,tag=${TAG}W]`).catch(() => "passed"));
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  await clearBox();
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, end, lowest: died ? 0 : r1(lowest), fireUp, fireDown, blocks, fireBlocks, blowsUp, blowsDown, burnS: r1(burnTicks / 20), inFireS: r1(inFireTicks / 20), burnHurts, witherHurts, killed, flightShield, started, ended, where: at, track, seconds: r1(seconds) };
}

for (const name of ONLY) {
  if (!CASES[name]) continue;
  for (let rep = 1; rep <= REPS; rep++) {
    test(`11g ${name} ${START} ${ARM} rep ${rep}: a wither skeleton at hand, blazes on z10v's fortress bridge`, { timeout: CASE_MS + 240_000 }, async (t) => {
      if (ARM !== "tree" && !knobs) {
        t.skip("the tree has no loneStriker knob");
        return;
      }
      const o = await runCase(name, rep);
      const line = `MEASURE ${TAG} ${TREE} ${name} ${START} ${ARM} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, fireballs ${o.fireUp + o.fireDown} (up ${o.fireUp}, down ${o.fireDown}), blocks ${o.blocks} (fireballs ${o.fireBlocks}), blows ${o.blowsUp + o.blowsDown} (up ${o.blowsUp}, down ${o.blowsDown}), alight ${o.burnS} s, in fire ${o.inFireS} s, burn hurts ${o.burnHurts}, wither hurts ${o.witherHurts}, skeleton killed ${o.killed}, ${o.seconds} s, at ${o.where}`;
      for (const l of [line, `  started: ${o.started.join(" | ")}`, `  ended: ${o.ended.join(" | ")}`, `  flight shield: ${o.flightShield.join(" | ")}`, `  track: ${o.track.join("; ")}`]) {
        t.diagnostic(l);
        console.log(l);
        log(l);
      }
    });
  }
}
