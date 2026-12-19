// Round 13v on the server (docs/phases/13v.md): z13b-s2's death (snap-df303ec1, server 2, 130.7 min, "fireballed by Blaze") in
// mc.blazeCage at the fortress spawner (-1742, 64, -1587): the open spawner platform (a floor of nether bricks at y 63, a fence
// ring at y 64 and 65, nothing over it). The run: planned a room 3 high, an emergency at health 7 walled it in at (-1743, 64,
// -1588) and healed it to 16, its 8 walls dug back with two blazes in the room, three fireballs in 7 s (16 to 6.4), a second
// emergency at (-1744, 64, -1588): 4 walls of 5 (the cell over the head had no face), 45 s walled in at health 2.7 to 7, a
// blaze 2.8 off over the walls' top shooting in three times with the shield down, then at the time the walls dug back at 6:
// its next fireball and the fire, dead.
// The fixture 13v-z13b-s2-cage (read from the death's world copy, server-data-2/world.z13b-s2-death, never from server 2), its
// fires and the bot's one block at the death taken out; the spawner set with a blaze's spawn data (the servers here have no
// spawner there). Cases (BLAZE13V, a comma list; BLAZE13V_REPS, BLAZE13V_MS):
//   walled  the second emergency's start: the bot at its stand (-1743.5, 64, -1587.5), health 7 and burning-free, the run's
//           kit at that point, two blazes as in the run (one hovering 2.8 off over the walls' top to the north-east, one in
//           the room by the spawner), the run's program mc.blazeCage({spawner:{x:-1742,y:64,z:-1587},rods:7,minutes:7})
//           (an emergency due at once: health 8 or less), the spawner live: 120 s.
//   split   z13h-s7 (82.1 min, "slain by Blaze") on its fixture 13v-z13h-s7-cage: the enclosed spawner room (970, 64, 987)
//           with its middle wall planned at x 970, the bot at its emergency's stand (972.5, 64, 985.5), health 8, two blazes
//           (one in its half where the run's 15810 was, one beyond the middle wall), its 54 netherrack, z13b-s2's kit otherwise:
//           its program word for word.
// Measured (one MEASURE line a rep): died, by what, the lowest health, the emergencies' lines, the hits taken walled in (and
// whether the shield was up), the calls. Asserted: alive. Needs a running server (MC_SERVER, under lockrun).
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

const ONLY = (process.env.BLAZE13V ?? "walled").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.BLAZE13V_REPS ?? 1));
const CASE_MS = Number(process.env.BLAZE13V_MS ?? 120_000);
const LOG = process.env.BLAZE13V_LOG ?? "";
const TREE = process.env.BLAZE13V_TREE ?? "";
/** The case's place (set by runCase from its case; the first case's by default, for the hooks). */
let SITE = "13v-z13b-s2-cage";
const TAG = "b13v";
const MODEL_TURN_MS = 3000;
let SPAWNER = { x: -1742, y: 64, z: -1587 };

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

/** The bot's own block in the room at the death (the second emergency's wall the dig back left): air again. */
let OWN_AT_DEATH: P[] = [{ x: -1743, y: 64, z: -1588 }];
/**
 * Two blazes as in the run at the second emergency: 22238 hovering north-east over the walls' top (its hits from (-1742.3, 63.3
 * to 68.6, -1590.1)), and one in the room by the spawner (the emergency's "2 blazes in the room").
 */
const BLAZES: P[] = [
  { x: -1742.3, y: 66.5, z: -1590.1 },
  { x: -1740.5, y: 64.8, z: -1585.5 }
];
interface Case {
  site: string;
  spawner: P;
  own: P[];
  blazes: P[];
  cage: string;
  bot: P;
  walls: P[];
  netherrack: number;
  /** The health at the call (an emergency due at 8 or less). */
  health: number;
}
const CASES: Record<string, Case> = {
  walled: { site: "13v-z13b-s2-cage", spawner: { x: -1742, y: 64, z: -1587 }, own: [{ x: -1743, y: 64, z: -1588 }], blazes: [], cage: "", bot: { x: -1743.5, y: 64, z: -1587.5 }, walls: [], netherrack: 23, health: 7 },
  // z13h-s7 (82.1 min, "slain by Blaze"): the enclosed spawner room (970, 64, 987), a middle wall planned at x 970; the bot at
  // its emergency's stand (972, 64, 985), health 8 (the run's 9.4 with 6 lost in 5 s: due), two blazes, one in its half (the
  // run's 15810 at (971.2, 65, 990)) and one beyond the middle wall; its kit (54 netherrack, 36 cobbled deepslate, 12 meals).
  split: { site: "13v-z13h-s7-cage", spawner: { x: 970, y: 64, z: 987 }, own: [], blazes: [{ x: 971.2, y: 65, z: 990 }, { x: 967.5, y: 65, z: 987.5 }], cage: `const r=await mc.blazeCage({spawner:{x:970,y:64,z:987},rods:7,minutes:7}); log(r); return r;`, bot: { x: 972.5, y: 64, z: 985.5 }, walls: [], netherrack: 54, health: 8 }
};

/** The run's program (its last call), word for word. */
const CAGE = `const r=await mc.blazeCage({spawner:{x:-1742,y:64,z:-1587},rods:7,minutes:7});
log(r.ready,r.why,r.rods,r.built,r.stoppedBecause,r.next);
return r;`;

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

before(async () => {
  arena = await openArena("Blaze13v");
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
const ownAtDeath = { has: (k: string): boolean => OWN_AT_DEATH.some((p) => `${p.x},${p.y},${p.z}` === k) };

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
  // 13v: the pool's servers have no spawner there: set with a blaze's spawn data, its range at 0 until the case.
  if (bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z))?.name !== "spawner") {
    await nether(`setblock ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:blaze"}},RequiredPlayerRange:0s}`);
    await eventually(() => bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z))?.name === "spawner", "the spawner set", 5000);
  }
  await clearBox();
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z13b-s2's kit at the second emergency (its state at -59.7 s and the hotbar), the iron sword in the hand. */
async function runKit(netherrack: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as Array<[string, string]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await arena.cmd("give {bot} minecraft:iron_sword 1");
  await arena.cmd(`give {bot} minecraft:netherrack ${netherrack}`);
  for (const [item, n] of [["cooked_chicken", 9], ["crafting_table", 1], ["iron_pickaxe", 1], ["cooked_mutton", 4], ["cooked_porkchop", 5], ["stone_pickaxe", 2], ["cobbled_deepslate", 33], ["raw_iron", 19], ["feather", 16], ["acacia_log", 5], ["coal", 13], ["oak_log", 4], ["raw_gold", 8], ["bow", 1], ["iron_helmet", 1], ["shield", 2], ["bone", 5], ["soul_sand", 6], ["birch_door", 3], ["arrow", 11], ["water_bucket", 1], ["furnace", 1], ["bucket", 1], ["acacia_boat", 2], ["flint_and_steel", 1], ["cobblestone", 4]] as Array<[string, number]>) {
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
  // 13v: the case's place.
  SITE = c.site;
  SPAWNER = c.spawner;
  OWN_AT_DEATH = c.own;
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
  // 13v: the health at the call (the second emergency's: 7, an emergency due at 8 or less), the saturation drained first (the
  // run's bar stood at 19 to 20 with none: the slow regeneration; fullHealth's saturation would heal 7 to 20 in seconds).
  if (c.health < 20) {
    await arena.cmd("effect clear {bot}");
    await arena.cmd("effect give {bot} minecraft:hunger 3 255 true");
    await sleep(3200);
    await arena.cmd("effect clear {bot} minecraft:hunger");
    await arena.cmd(`damage {bot} ${Math.max(1, bot.health - c.health)} minecraft:magic`);
    await eventually(() => bot.health <= c.health + 0.5, `health ${c.health} (at ${bot.health})`, 8000);
  }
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
  const blazes = c.blazes.length ? c.blazes : BLAZES;
  for (const [i, b] of blazes.entries()) await summon("blaze", b, `B${i}`);
  await eventually(() => Object.values(bot.entities).filter((m) => m.name === "blaze").length >= blazes.length, "the blazes at the client", 5000).catch(() => undefined);
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      const from = sec();
      const result = (await arena.body.runProgram(c.cage || CAGE).catch((error: unknown) => ({ status: "threw", error: String(error) }))) as unknown as { status?: string; error?: unknown; value?: unknown };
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
    test(`13v ${name} rep ${rep}: the run's mc.blazeCage at z13b-s2's open spawner platform, an emergency due at the call`, { timeout: CASE_MS + 300_000 }, async (t) => {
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
