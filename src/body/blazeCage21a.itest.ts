// Round 21a on the server (docs/phases/21a.md): z21e's and z21f's cages (snap-4cf14b9f, both "burned to a crisp" in
// mc.blazeCage) at their real places, the line (cageThroughKnobs off: 4cf14b9f) against the fix (on), the owner's word of
// 2026-12-06: the room built straight through while armoured and at half health or over, under it walled in at the bot's own
// cell (never into a blaze), healed only inside its walls, then on the same way.
// The fixtures 21a-z21e-cage and 21a-z21f-cage, read offline from copies of the runs' Nether region files (regionSite.ts),
// laid in the test server's Nether where they were; the rooms as the cages started: every cobblestone (the bots'; a fortress
// has none), the bots' own netherrack named below and the fires taken out; in z21f the east wall's bricks and fences and the
// fence the first call dug for its slit put back (with them the plan is the run's: 3 high in 53 blocks against its 52). The
// spawner set with a blaze's spawn data (the test world has none there), live from the call (range 16, its next wave 10 s in).
// Cases (BLAZE21A, comma list, default "e,f"):
//   e  z21e's call at 109.8 - 146 s, the bot where its plan was made 11 s in (in the room's open east side at (56.5, 74, -148.5):
//      the walk up from the bridge is not this round's, and a fireball on it walled the first try in out there), health 15 (the run's 14.5),
//      food 17, its kit (golden helmet and iron, a shield, 97 netherrack and 6 cobblestone, the bow and 22 arrows kept for the
//      End: setEndRun), the blazes the call's observation listed (one over the room's south wall, three east over the bridge,
//      7 to 14 off) and the run's program word for word.
//   f  z21f's first call at 145.2 - 153 s, the bot where its plan was made 9 s in (in the room at (-35.5, 67, 40.5)), health 19, food 20,
//      its kit (golden helmet and iron, a shield, a diamond sword, 59 cobblestone and 22 netherrack, no bow), the two blazes and
//      the wither skeleton (a stone sword: summonArmed) the observation had in the room, the run's program.
// The arms (BLAZE21A_ARMS, default "line,fix"; the order turned every other rep; the fix arm the code's defaults, each knob
// overridable: BLAZE21A_THROUGH=on|off and the like, see knob below), BLAZE21A_REPS reps of each, BLAZE21A_MS a
// rep's watch (default 240 s; the model's call again 3 s after one returns, as 13v's drill; its limit the runs'
// 600 s). BLAZE21A_LOG: a file for the events.
// Measured (one MEASURE line a rep): died and by what, the lowest health, when the room was closed (the call's "built: ...
// closed" line), the emergencies, the walls again (out of its walls: the fix's), the seconds of the heal (from "walled in" to
// "healed") with the bot not walled in (its feet cell's four sides at the feet and the head not all closed), the fireballs and
// the punches, the reflexes' flights, the rods. Asserted: nothing (a measure).
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { cageThroughKnobs } from "./blazeCage";
import { setEndRun } from "./bowLock";
import { closedKind, kindOf } from "./cagePlan";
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
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.BLAZE21A ?? "e,f").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.BLAZE21A_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((s): s is "line" | "fix" => s === "line" || s === "fix");
const REPS = Math.max(1, Number(process.env.BLAZE21A_REPS ?? 1));
const CASE_MS = Number(process.env.BLAZE21A_MS ?? 240_000);
const LOG = process.env.BLAZE21A_LOG ?? "";
const TAG = "b21a";
const MODEL_TURN_MS = 3000;

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;
const k = (x: number, y: number, z: number): string => `${x},${y},${z}`;

interface Case {
  site: string;
  spawner: P;
  /** The bot's own blocks at the death but cobblestone (all of that is taken out): air again. */
  own: string[];
  /** Cells the bot dug in the cage, put back as the room had them. */
  restore: Record<string, string>;
  blazes: P[];
  witherSkeletons: P[];
  bot: P;
  yaw: number;
  health: number;
  food: number;
  kit: "e" | "f";
  cage: string;
}

const FENCE_NS = "minecraft:nether_brick_fence[east=false,north=true,south=true,waterlogged=false,west=false]";
const CASES: Record<string, Case> = {
  // z21e: the second emergency's five walls, the north wall's top row (netherrack over its fences, a fortress has none there)
  // and the roof's east edge (netherrack with air over it: the bot's 13 netherrack of the build, 2 not found).
  e: {
    site: "21a-z21e-cage",
    spawner: { x: 54, y: 74, z: -149 },
    own: ["53,74,-151", "52,74,-150", "53,75,-151", "52,75,-150", "52,76,-151", "52,76,-152", "53,76,-152", "54,76,-152", "55,76,-152", "56,77,-151", "56,77,-150", "56,77,-149", "56,77,-148", "56,77,-147", "55,77,-148", "55,77,-147"],
    restore: {},
    blazes: [
      { x: 53.5, y: 76.2, z: -146.6 },
      { x: 65.2, y: 71.5, z: -147.5 },
      { x: 66, y: 75, z: -147.3 },
      { x: 67.7, y: 75.1, z: -145.6 }
    ],
    witherSkeletons: [],
    bot: { x: 56.5, y: 74, z: -148.5 },
    yaw: 90,
    health: 15,
    food: 17,
    kit: "e",
    cage: `const r = await mc.blazeCage({spawner:{x:54,y:74,z:-149},rods:7,minutes:7});\nlog('blaze cage',r);\nreturn {result:r,position:mc.observe().position,inventory:mc.inventory(),health:mc.observe().health};`
  },
  // z21f: the second emergency's netherrack wall; the east wall x -33 (bricks at the feet, fences over them: the bot dug three
  // fences and at least a brick, put back as cobblestone or left open) and the fence over the south wall the first call dug.
  f: {
    site: "21a-z21f-cage",
    spawner: { x: -36, y: 67, z: 42 },
    own: ["-37,68,44"],
    restore: {
      "-34,69,45": "minecraft:nether_brick_fence[east=true,north=false,south=false,waterlogged=false,west=true]",
      "-33,67,41": "minecraft:nether_bricks",
      "-33,67,42": "minecraft:nether_bricks",
      "-33,67,43": "minecraft:nether_bricks",
      "-33,68,41": FENCE_NS,
      "-33,68,42": FENCE_NS,
      "-33,68,43": FENCE_NS
    },
    blazes: [
      { x: -34, y: 67.4, z: 42.2 },
      { x: -35.6, y: 67, z: 43.7 }
    ],
    witherSkeletons: [{ x: -37.2, y: 67, z: 44.5 }],
    bot: { x: -35.5, y: 67, z: 40.5 },
    yaw: 0,
    health: 19,
    food: 20,
    kit: "f",
    cage: `const r = await mc.blazeCage({spawner: {x: -36, y: 67, z: 42}, rods: 7, minutes: 7});\nlog("Blaze cage", r.ready, r.rods, r.killed, r.stoppedBecause, r.next);\nreturn r;`
  }
};

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;
const KNOBS_WERE = { ...cageThroughKnobs };
let current: Case = CASES[ONLY.find((n) => CASES[n]) ?? "e"];

/**
 * A knob of the fix arm: BLAZE21A_<KNOB>=on or off (BLAZE21A_THROUGH, _FEWER, _GUARD, _CLEAR, _STRIKE, _HERE, _ENCLOSED, _FULL,
 * _MELEE), else the code's default (cageThroughKnobs as the module set it; CAGE21A=off would make that the line).
 */
const knob = (name: string, code: boolean): boolean => {
  const v = (process.env[`BLAZE21A_${name}`] ?? "").trim();
  return v === "on" ? true : v === "off" ? false : code;
};

function setArm(arm: "line" | "fix"): void {
  const on = arm === "fix";
  cageThroughKnobs.through = on && knob("THROUGH", KNOBS_WERE.through);
  cageThroughKnobs.strike = on && knob("STRIKE", KNOBS_WERE.strike);
  cageThroughKnobs.here = on && knob("HERE", KNOBS_WERE.here);
  cageThroughKnobs.enclosed = on && knob("ENCLOSED", KNOBS_WERE.enclosed);
  cageThroughKnobs.full = on && knob("FULL", KNOBS_WERE.full);
  cageThroughKnobs.melee = on && knob("MELEE", KNOBS_WERE.melee);
  cageThroughKnobs.guard = on && knob("GUARD", KNOBS_WERE.guard);
  cageThroughKnobs.clear = on && knob("CLEAR", KNOBS_WERE.clear);
  cageThroughKnobs.fewer = on && knob("FEWER", KNOBS_WERE.fewer);
}

before(async () => {
  arena = await openArena("Blaze21a");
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
  Object.assign(cageThroughKnobs, KNOBS_WERE);
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  if (arena) setEndRun(arena.bot, false);
  await clearBox().catch(() => undefined);
  for (const c of Object.values(CASES)) await nether(`data merge block ${c.spawner.x} ${c.spawner.y} ${c.spawner.z} {RequiredPlayerRange:0s}`).catch(() => undefined);
  for (const name of ONLY) if (CASES[name]) await unloadSite(nether, readSite(CASES[name].site)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob, item and projectile of the box and round it. */
async function clearBox(): Promise<void> {
  const K = readSite(current.site).kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 24},y=${K.y0 - 16},z=${K.z0 - 24},dx=${K.x1 - K.x0 + 48},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 48}]`).catch(() => undefined);
}

/** A block's state as dumpSite.ts writes it. */
function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([kk, v]) => `${kk}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);

/** The room as the cage started: the fixture with the fires, the cobblestone and the bot's own blocks as air, the dug cells back. */
function wantAt(c: Case, x: number, y: number, z: number, fixture: string): string {
  const restored = c.restore[k(x, y, z)];
  if (restored) return restored;
  if (fixture.startsWith("minecraft:fire") || fixture === "minecraft:cobblestone" || c.own.includes(k(x, y, z))) return "minecraft:air";
  return fixture;
}

/** The fixture's cells the world (the client's view) holds otherwise, set (10p's layDiff, as 13v's drill). */
async function layDiff(c: Case, site: SiteFixture, seen: string[] = []): Promise<number> {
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
      for (let n = 0; n < length; n++) {
        const x = K.x0 + dx + n;
        const want = wantAt(c, x, y, z, site.palette[i]);
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the box is not loaded at the client at ${x},${y},${z}`);
        // The spawner is set once below (with its spawn data), never by the lay.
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

/** The place laid where it was, the bot waiting on the Nether's roof over it meanwhile (its chunks at the client). */
async function layPlace(c: Case): Promise<void> {
  const bot = arena.bot;
  const site: SiteFixture = readSite(c.site);
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 120 0 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`data merge block ${c.spawner.x} ${c.spawner.y} ${c.spawner.z} {RequiredPlayerRange:0s}`).catch(() => undefined);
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
    const n = await layDiff(c, site, left);
    passes.push(n);
    set += n;
    if (n === 0) break;
    await sleep(3000);
  }
  log(`laid ${c.site} in ${((Date.now() - t) / 1000).toFixed(1)} s: ${set} cells set (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.join(" | ")}` : ""}`);
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  if (bot.blockAt(new Vec3(c.spawner.x, c.spawner.y, c.spawner.z))?.name !== "spawner") {
    await nether(`setblock ${c.spawner.x} ${c.spawner.y} ${c.spawner.z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:blaze"}},RequiredPlayerRange:0s}`);
    await eventually(() => bot.blockAt(new Vec3(c.spawner.x, c.spawner.y, c.spawner.z))?.name === "spawner", "the spawner set", 5000);
  }
  await clearBox();
}

function worn(item: string, left: number): string {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** The run's kit at the call (its state and equipment records), the sword in the hand. */
async function runKit(kind: "e" | "f"): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  const armour: Array<[string, string, number]> =
    kind === "e"
      ? [["head", "golden_helmet", 0.83], ["chest", "iron_chestplate", 0.85], ["legs", "iron_leggings", 0.84], ["feet", "iron_boots", 0.82]]
      : [["head", "golden_helmet", 0.97], ["chest", "iron_chestplate", 0.9], ["legs", "iron_leggings", 0.9], ["feet", "iron_boots", 0.88]];
  for (const [slot, item, left] of armour) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", kind === "e" ? 0.59 : 0.78)}`);
  const sword = kind === "e" ? "iron_sword" : "diamond_sword";
  await arena.cmd(`give {bot} ${worn(sword, kind === "e" ? 0.8 : 0.94)} 1`);
  const items: Array<[string, number]> =
    kind === "e"
      ? [["netherrack", 97], ["cobblestone", 6], ["cooked_beef", 11], ["cooked_porkchop", 13], ["cooked_mutton", 2], ["iron_pickaxe", 1], ["stone_pickaxe", 1], ["stone_sword", 1], ["bow", 1], ["arrow", 22], ["shield", 2], ["water_bucket", 1], ["crafting_table", 1], ["furnace", 1], ["oak_log", 16], ["acacia_log", 2], ["acacia_planks", 2], ["stick", 2], ["coal", 5], ["iron_ingot", 10], ["gold_nugget", 21], ["iron_helmet", 1], ["flint_and_steel", 1], ["oak_boat", 2], ["acacia_door", 3], ["feather", 10], ["bone", 4], ["white_wool", 1]]
      : [["cobblestone", 59], ["netherrack", 22], ["nether_brick_fence", 2], ["cooked_porkchop", 36], ["cooked_beef", 10], ["chicken", 4], ["iron_pickaxe", 1], ["stone_pickaxe", 3], ["shield", 2], ["water_bucket", 1], ["crafting_table", 1], ["furnace", 1], ["raw_iron", 19], ["raw_gold", 25], ["flint", 20], ["arrow", 3], ["iron_helmet", 1], ["iron_ingot", 8], ["coal", 12], ["oak_log", 3], ["cherry_log", 2], ["cherry_planks", 6], ["stick", 2], ["feather", 8], ["string", 1]];
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the run's kit", 10000);
  const held = bot.inventory.items().find((i) => i.name === sword);
  if (held) await bot.equip(held, "hand");
  await readyShield(bot).catch(() => false);
}

async function healthTo(health: number, food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  // The saturation drained first (the runs' bars had little: the slow regeneration), then the health and the bar as at the call.
  await arena.cmd("effect give {bot} minecraft:hunger 3 255 true");
  await sleep(3200);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  if (health < 20) {
    await arena.cmd(`damage {bot} ${Math.max(1, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.5, `health ${health} (at ${bot.health})`, 8000);
  }
  if (bot.food > food) {
    await arena.cmd("effect give {bot} minecraft:hunger 10 60 true");
    await eventually(() => bot.food <= food, `food ${food} (at ${bot.food})`, 15000).catch(() => undefined);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
}

async function summon(kind: string, p: P, name: string): Promise<void> {
  const out = await summonArmed(nether, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

const CAGE_BLOCK_NAMES = ["cobblestone", "cobbled_deepslate", "blackstone", "nether_bricks", "stone", "deepslate", "andesite", "diorite", "granite", "tuff", "basalt", "polished_basalt", "polished_blackstone", "netherrack", "soul_soil", "dirt"];
const blocksCarried = (): number => arena.bot.inventory.items().filter((i) => CAGE_BLOCK_NAMES.includes(i.name)).reduce((n, i) => n + i.count, 0);

/** The bot's feet cell's four sides at the feet and at the head all closed (cagePlan.ts closedKind): walled in where it stands. */
function walledInNow(): boolean {
  const bot = arena.bot;
  const p = bot.entity.position;
  const x = Math.floor(p.x);
  const y = Math.floor(p.y + 0.2);
  const z = Math.floor(p.z);
  for (const dy of [0, 1]) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const b = bot.blockAt(new Vec3(x + dx, y + dy, z + dz));
      if (!b) continue;
      const full = b.boundingBox === "block" && Array.isArray(b.shapes) && b.shapes.length === 1 && b.shapes[0].join() === "0,0,0,1,1,1";
      if (!closedKind(kindOf({ name: b.name, full }))) return false;
    }
  }
  return true;
}

interface Outcome {
  died: boolean;
  by: string;
  end: number;
  lowest: number;
  closedAt: number | null;
  builds: string[];
  emergencies: number;
  emergencyLines: string[];
  rewalls: number;
  healS: number;
  outsideS: number;
  notEnclosedWalled: number;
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

async function runCase(name: string, arm: "line" | "fix", rep: number): Promise<Outcome> {
  const bot = arena.bot;
  const c = CASES[name];
  current = c;
  setArm(arm);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  await layPlace(c);
  await runKit(c.kit);
  await nether(`tp {bot} ${c.bot.x} ${c.bot.y} ${c.bot.z} ${c.yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(c.bot.x, c.bot.y, c.bot.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  await clearBox();
  await healthTo(c.health, c.food);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await arena.cmd("effect clear {bot} minecraft:fire_resistance");
  // Live as a spawner that has just spawned (its next wave in 10 s, the game's least delay): the runs' calls came among the
  // blazes of a wave (the summons), not before the first one.
  await nether(`data merge block ${c.spawner.x} ${c.spawner.y} ${c.spawner.z} {RequiredPlayerRange:16s,Delay:200s}`);
  await eventually(() => !Object.values(bot.entities).some((e) => e !== bot.entity && (e.name === "blaze" || e.name === "wither_skeleton")), "the box's mobs gone at the client", 5000).catch(() => undefined);
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const track: string[] = [];
  const calls: string[] = [];
  const notes: string[] = [];
  const builds: string[] = [];
  const emergencyLines: string[] = [];
  let closedAt: number | null = null;
  let emergencies = 0;
  let rewalls = 0;
  let notEnclosedWalled = 0;
  let healing = false;
  let healTicks = 0;
  let outsideTicks = 0;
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
    started.push(`${sec().toFixed(1)} ${d.name} h${r1(bot.health)}: ${d.why.slice(0, 120)}`);
    if (d.name === "flee_group") flights += 1;
    log(`${sec().toFixed(2)} START ${d.name} at ${where()} h${r1(bot.health)}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => log(`${sec().toFixed(2)} END ${d.name} at ${where()} h${r1(bot.health)}: ${String(d.outcome ?? "")}`);
  const onWalls = (what: unknown): void => log(`${sec().toFixed(2)} WALLS ${typeof what === "string" ? what : JSON.stringify(what)}`);
  const onCage = (what: unknown): void => {
    const text = typeof what === "string" ? what : JSON.stringify(what);
    if (notes.length < 60) notes.push(`${sec().toFixed(1)} ${text.slice(0, 200)}`);
    if (/built: /.test(text)) {
      builds.push(`${sec().toFixed(1)} ${text.replace(/^\d+ s: /, "").slice(0, 200)}`);
      if (/, closed/.test(text) && closedAt === null) closedAt = r1(sec());
    }
    if (/^emergency begun/.test(text)) emergencies++;
    if (/^emergency walled in at/.test(text)) {
      healing = true;
      if (/not enclosed/.test(text)) notEnclosedWalled++;
    }
    if (/^emergency healed at/.test(text)) healing = false;
    if (/^emergency: out of its walls/.test(text)) rewalls++;
    if (/^\d+ s: .*emergency/.test(text)) {
      healing = false;
      emergencyLines.push(`${sec().toFixed(1)} ${text.slice(0, 220)}`);
    }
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
      log(`${sec().toFixed(2)} FIREBALL shield ${up ? "up" : "down"} at ${where()} h${r1(bot.health)} ${doing()}${healing ? " HEALING" : ""}`);
    } else if (type === "mob_attack" && cause?.name === "blaze") {
      punches += 1;
      log(`${sec().toFixed(2)} PUNCH shield ${up ? "up" : "down"} at ${where()} h${r1(bot.health)} ${doing()}${healing ? " HEALING" : ""}`);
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
    if (healing) {
      healTicks++;
      if (!walledInNow()) outsideTicks++;
    }
    if (!logFile || ticks % 10 !== 0) return;
    const mobs = Object.values(bot.entities)
      .filter((m) => m !== e && (m.name === "blaze" || m.name === "wither_skeleton") && m.position && m.position.distanceTo(e.position) <= 16)
      .map((m) => `${m.name === "blaze" ? "B" : "W"}${m.id}:${r1(m.position.distanceTo(e.position))}`)
      .join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} h${r1(bot.health)} f${bot.food}${onFire(e) ? " ALIGHT" : ""}${bot.usingHeldItem ? " USE" : ""}${healing ? (walledInNow() ? " HEAL-IN" : " HEAL-OUT") : ""} blocks ${blocksCarried()} ${doing()} | ${mobs}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("walls" as never, onWalls as never);
  bot.on("blaze_cage" as never, onCage as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  log(`==== ${name} ${arm} rep ${rep} at ${where()} health ${r1(bot.health)} food ${bot.food} blocks ${blocksCarried()}`);
  for (const [i, b] of c.blazes.entries()) await summon("blaze", b, `B${i}`);
  for (const [i, w] of c.witherSkeletons.entries()) await summon("wither_skeleton", w, `W${i}`);
  await eventually(() => Object.values(bot.entities).filter((m) => m.name === "blaze").length >= c.blazes.length, "the blazes at the client", 5000).catch(() => undefined);
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      const from = sec();
      const result = (await arena.body.runProgram(c.cage, { timeoutMs: 600_000 }).catch((error: unknown) => ({ status: "threw", error: String(error) }))) as unknown as { status?: string; error?: unknown; value?: unknown };
      const took = sec() - from;
      const why = result.error === undefined ? "" : `: ${(typeof result.error === "string" ? result.error : JSON.stringify(result.error)).slice(0, 140)}`;
      const v = result.value as { result?: { stoppedBecause?: string; why?: string }; stoppedBecause?: string; why?: string } | undefined;
      const r = v?.result ?? v;
      const text = `${from.toFixed(1)} cage ${took.toFixed(1)} s ${result.status ?? "?"}${why}${r?.stoppedBecause ? ` ${r.stoppedBecause}` : ""}${r?.why ? ` (${String(r.why).slice(0, 160)})` : ""}`;
      calls.push(text);
      log(`${sec().toFixed(2)} PROGRAM ${text}`);
      healing = false;
      if (over || deaths !== deathsBefore) break;
      await sleep(MODEL_TURN_MS);
    }
  })();
  let lastTrack = 0;
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore) {
      if (Date.now() - lastTrack >= 5000 && track.length < 60) {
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
  await nether(`data merge block ${c.spawner.x} ${c.spawner.y} ${c.spawner.z} {RequiredPlayerRange:0s}`).catch(() => undefined);
  await clearBox();
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, end, lowest: died ? 0 : r1(lowest), closedAt, builds, emergencies, emergencyLines, rewalls, healS: r1(healTicks / 20), outsideS: r1(outsideTicks / 20), notEnclosedWalled, flights, rods, blocks, calls, notes, started, where: at, track, seconds: r1(seconds), fireballs, punches };
}

for (const name of ONLY) {
  if (!CASES[name]) continue;
  for (let rep = 1; rep <= REPS; rep++) {
    const order = rep % 2 === 1 ? ARMS : [...ARMS].reverse();
    for (const arm of order) {
      test(`21a ${name} ${arm} rep ${rep}: the run's mc.blazeCage at ${name === "e" ? "z21e" : "z21f"}'s spawner room, its blazes, the spawner live`, { timeout: CASE_MS + 300_000 }, async (t) => {
        const o = await runCase(name, arm, rep);
        const line = `MEASURE ${TAG} ${name} ${arm} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, closed ${o.closedAt === null ? "never" : `at ${o.closedAt} s`}, emergencies ${o.emergencies}, walled again ${o.rewalls}, walled in not enclosed ${o.notEnclosedWalled}, healing ${o.healS} s of which out of its walls ${o.outsideS} s, flights ${o.flights}, rods ${o.rods}, blocks left ${o.blocks}, fireballs ${o.fireballs}, punches ${o.punches}, calls ${o.calls.length}, ${o.seconds} s, at ${o.where}`;
        for (const l of [line, `  builds: ${o.builds.join(" | ")}`, `  emergencies: ${o.emergencyLines.join(" | ")}`, `  calls: ${o.calls.join(" | ")}`, `  notes: ${o.notes.join(" | ")}`, `  started: ${o.started.join(" | ")}`, `  track: ${o.track.join("; ")}`]) {
          t.diagnostic(l);
          console.log(l);
          log(l);
        }
      });
    }
  }
}
