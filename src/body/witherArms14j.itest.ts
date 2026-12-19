// Round 14j on the server: the group's flight from wither skeletons on two open fortresses (the line df303ec1, server 6,
// 2026-11-29, both "slain by Wither Skeleton"; docs/phases/14j.md).
//  - z13v-s6 (129.9 min, at (348, 64, -265)): at the crossing of a north-south bridge (x 345 to 349, the deck at y 63) and an
//    east-west one (z -234 to -230), the bot at (343.6, 64, -231.7) after a defend (health 18, the wither on), three wither
//    skeletons west of it (#21536 3.5 off, #21537 behind it, a third heard south-west ~10). The flight sprinted east into the
//    east arm (a dead end, ending in nether bricks at x 378), two blows at its end, back west through them and north up the
//    north-south bridge (its north end broken off at z -287), the wither on every 2 s: dead at -265.
//  - z13n-s6 (108.8 min, at (443, 77, -2039)): on the east one of three parallel bridges (x 441 to 445, the deck at y 70), the
//    bot at (441.2, 72, -2103.5) on its west rim, five wither skeletons in sight (the observation at the flight's start):
//    #19606 7.3 south-east, #19670 8.5 north, #19506 9.9 north-west on the middle bridge, #19605 14.3 south, #19669 20.6 north.
//    The flight ran south past two of them, at the crossing (z -2055 to -2051) two blows, into a covered corridor, up its stair
//    onto the roof; 20 s up, "5 still within 14", the model's walk back north, dead on the roof. (A blaze shot at the bot from
//    17 north at the start: left out here, the drill is the flight's from the wither skeletons.)
// The places are the fixtures 14j-z13v-s6-arms and 14j-z13n-s6-fortress (server 6's worlds z13v-s6-death and z13n-s6-death,
// read offline with regionSite.ts), laid in place before each rep by their differences (13u's layDiff; the pool's worlds share
// the run's seed, so round the boxes the same fortresses stand), the spawners as nether bricks; natural spawning off,
// easy, vanilla perception, the run's kit at the flight's start. The model's rhythm: a program (mc.wait 6 s), 4 s of the
// model's turn, again; the reflexes cut it as they would the model's.
// WITHER14J names the cases (default "z13v,z13n"). WITHER14J_ARM: "tree" (the tree's own rules, default), "line" (14j's knobs
// off: deadEnd.ts deadEndAheadKnobs.refuge and .mouths), "fix" (both on), "refuge" (the refuge's read alone), "mouths" (the
// one-mouth read alone), when the tree has them (13u's knobs as the tree has them); "flightline" and "flightfix" with 13u's
// dead-end walls off (deadEndKnobs.walls: as in z13n-s6's run, where the blaze in sight kept 13u's read off), 14j's refuge
// read off and on; a list ("line,fix", "alternate" for it) runs the arms one after the other in each rep. WITHER14J_REPS the reps (default 1), WITHER14J_MS a case's time (default
// 60 s), WITHER14J_LOG a file for the tick log, WITHER14J_STOP a file whose being there skips the reps left. Measured per rep
// (one MEASURE line): alive, the lowest health, all lost, the blows (shield up or down), the wither's hurts and seconds on, the
// skeletons killed, the seconds in each of the case's arms, where the first flight ended, the legs' refuges, the reads (13u's
// dead end behind, 14j's dead ends ahead passed over), the reactions.
// Run with: npx tsx tools/coordinator/lockrun.ts <n> "14j drill" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/witherArms14j.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { soundName } from "./hearing";
import { watchLoopLag } from "./lag";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.WITHER14J ?? "z13v,z13n").split(",").map((s) => s.trim()).filter(Boolean);
const ARM = (process.env.WITHER14J_ARM ?? "tree").trim();
const REPS = Math.max(1, Number(process.env.WITHER14J_REPS ?? 1));
const CASE_MS = Number(process.env.WITHER14J_MS ?? 60_000);
const LOG = process.env.WITHER14J_LOG ?? "";
const STOP = process.env.WITHER14J_STOP ?? "";
const TAG = "w14j";
const PROGRAM_MS = 6000;
const MODEL_TURN_MS = 4000;

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

interface Zone {
  name: string;
  in: (p: Vec3) => boolean;
}
interface Case {
  name: string;
  site: string;
  bot: P;
  yaw: number;
  skeletons: Array<{ name: string; at: P }>;
  /** A case's own start: this health, the wither on or not. */
  health?: { at: number; wither: boolean };
  kit: () => Promise<void>;
  /** The arms of the place the flight's way runs through (dead ends and ways on), the seconds in each measured. */
  zones: Zone[];
}

const between = (v: number, a: number, b: number): boolean => v >= a && v <= b;
const CASES: Case[] = [
  {
    name: "z13v",
    site: "14j-z13v-s6-arms",
    bot: { x: 343.6, y: 64, z: -231.7 },
    yaw: 90,
    // The flight's start: three within 10 (the group's count), the nearest 3.5, all west of the bot (the first pick east; the
    // blows at the arm's end from #21536 and #21537, come from the west). In the trace's last observation (1.7 s before) #21536
    // 3.1 and #21537 11.1 off, the third out of sight (heard west and south-west): here 7.1 and 9.2 off, on the deck.
    skeletons: [
      { name: "A", at: { x: 340.1, y: 64, z: -231.4 } },
      { name: "B", at: { x: 336.5, y: 64, z: -232.3 } },
      { name: "C", at: { x: 334.5, y: 64, z: -230.5 } }
    ],
    health: { at: 18, wither: true },
    kit: z13vKit,
    zones: [
      { name: "east arm (dead end)", in: (p) => p.x >= 352 && between(p.z, -235, -229) },
      { name: "north arm (dead end)", in: (p) => p.z <= -240 && between(p.x, 344, 350.9) },
      { name: "south (way on)", in: (p) => p.z >= -225 && between(p.x, 344, 350.9) }
    ]
  },
  {
    name: "z13n",
    site: "14j-z13n-s6-fortress",
    bot: { x: 441.2, y: 72, z: -2103.5 },
    yaw: -90,
    skeletons: [
      { name: "A", at: { x: 445.4, y: 72, z: -2097.5 } },
      { name: "B", at: { x: 441.5, y: 72, z: -2112 } },
      { name: "C", at: { x: 432.5, y: 72, z: -2108.2 } },
      { name: "D", at: { x: 444.5, y: 71, z: -2089.6 } },
      { name: "E", at: { x: 443.5, y: 71, z: -2124 } }
    ],
    kit: z13nKit,
    zones: [
      { name: "crossing's east stub (dead end)", in: (p) => p.x >= 446 && p.x < 453 && between(p.z, -2055, -2050.1) },
      { name: "corridor and its roofs", in: (p) => between(p.x, 440, 453.9) && between(p.z, -2043, -2033) },
      { name: "middle bridge", in: (p) => between(p.x, 427, 433.9) },
      { name: "west bridge", in: (p) => between(p.x, 414, 420.9) }
    ]
  }
];

// The round's knobs, when the tree has them (the line has none: the file runs on both).
type Knobs = { refuge?: boolean; mouths?: boolean };
let knobs: Knobs | null = null;
let wallKnobs: { walls?: boolean } | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require("./deadEnd") as { deadEndAheadKnobs?: Knobs; deadEndKnobs?: { walls?: boolean } };
  knobs = mod.deadEndAheadKnobs ?? null;
  wallKnobs = mod.deadEndKnobs ?? null;
} catch {
  knobs = null;
}
const refugeDefault = knobs?.refuge;
const mouthsDefault = knobs?.mouths;
const wallsDefault = wallKnobs?.walls;
/** The arm's knobs (the tree's own for "tree"). */
function setArm(arm: string): void {
  if (wallKnobs && wallsDefault !== undefined) wallKnobs.walls = arm.startsWith("flight") ? false : wallsDefault;
  if (arm === "tree" || !knobs) return;
  knobs.refuge = arm === "fix" || arm === "refuge" || arm === "flightfix";
  knobs.mouths = arm === "fix" || arm === "mouths";
}

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;
const laidSites = new Set<string>();

before(async () => {
  arena = await openArena("Wither14j");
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
  if (knobs && refugeDefault !== undefined) knobs.refuge = refugeDefault;
  if (knobs && mouthsDefault !== undefined) knobs.mouths = mouthsDefault;
  if (wallKnobs && wallsDefault !== undefined) wallKnobs.walls = wallsDefault;
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  for (const name of laidSites) {
    await clearBox(name).catch(() => undefined);
    await unloadSite(nether, readSite(name)).catch(() => undefined);
  }
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob and item of the box and far round it (a rep's skeletons that followed out of the forced chunks stay in the world). */
async function clearBox(name: string): Promise<void> {
  const K = readSite(name).kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}]`).catch(() => undefined);
  await nether(`execute positioned ${Math.floor((K.x0 + K.x1) / 2)} ${Math.floor((K.y0 + K.y1) / 2)} ${Math.floor((K.z0 + K.z1) / 2)} run kill @e[type=!minecraft:player,distance=..200]`).catch(() => undefined);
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
/** The vines grow on their own (their age, the plant and tip swapping): one name for them whatever their state. */
const vineOf = (s: string): string | null => (/^minecraft:(weeping|twisting)_vines/.test(s) ? s.replace(/_plant/, "").replace(/\[.*$/, "") : null);
/** Fire burns out on the bricks (the run's fire on a deck): not laid again. */
const fireOf = (s: string): boolean => /^minecraft:(soul_)?fire/.test(s);
/** The fortresses' blaze spawners (z13v-s6's at the east arm's end and at the cage, z13n-s6's by the west crossing) as nether bricks: the blazes are no part of this measure (12x's drill did the same). */
const spawnerOf = (s: string): boolean => /^minecraft:spawner/.test(s);

/** The fixture's cells the world (the client's view) holds otherwise, set (solids and air first, liquids last); a liquid counts as the same whatever its level (10p's layDiff). */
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
        const want = fireOf(site.palette[i]) ? "minecraft:air" : spawnerOf(site.palette[i]) ? "minecraft:nether_bricks" : site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the box is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : vineOf(want) ? vineOf(want) === vineOf(have) : want === have || (want === "minecraft:cave_air" && have === "minecraft:air") || (want === "minecraft:air" && have === "minecraft:cave_air");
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

/** The case's place laid in place, the bot waiting on the Nether's roof over it meanwhile (its chunks at the client). */
async function layPlace(name: string): Promise<void> {
  const bot = arena.bot;
  const site: SiteFixture = readSite(name);
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 300 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  laidSites.add(name);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127 && Math.abs(bot.entity.position.x - cx - 0.5) < 2, "the bot on the Nether's roof over the place", 30000);
  await sleep(1000);
  const t = Date.now();
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the box at the client", 30000);
  let set = 0;
  const passes: number[] = [];
  let left: string[] = [];
  for (let pass = 0; pass < 5; pass++) {
    left = [];
    const n = await layDiff(site, left);
    passes.push(n);
    set += n;
    if (n === 0) break;
    await sleep(3000);
  }
  log(`laid ${name} in ${((Date.now() - t) / 1000).toFixed(1)} s: ${set} cells set (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.join(" | ")}` : ""}`);
  if (passes[passes.length - 1] > 80) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  await clearBox(name);
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

async function armour(pieces: Array<[string, string, number]>, shieldLeft: number): Promise<void> {
  for (const [slot, item, left] of pieces) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", shieldLeft)}`);
}

async function kitDone(hold: string): Promise<void> {
  const bot = arena.bot;
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the run's kit", 10000);
  const held = bot.inventory.items().find((i) => i.name === hold);
  if (held) await bot.equip(held, "hand");
  await readyShield(bot).catch(() => false);
}

/** z13v-s6's kit at the flight's start (the observation of -25.4 s), the stone pickaxe in the hand. */
async function z13vKit(): Promise<void> {
  await arena.cmd("clear {bot}");
  await armour([["head", "golden_helmet", 55], ["chest", "iron_chestplate", 207], ["legs", "iron_leggings", 192], ["feet", "iron_boots", 162]], 268);
  await arena.cmd(`give {bot} ${worn("iron_sword", 40)}`);
  for (const left of [131, 128, 10]) await arena.cmd(`give {bot} ${worn("stone_pickaxe", left)}`);
  for (const left of [77, 1]) await arena.cmd(`give {bot} ${worn("stone_sword", left)}`);
  await arena.cmd(`give {bot} ${worn("iron_helmet", 154)}`);
  await arena.cmd(`give {bot} ${worn("flint_and_steel", 63)}`);
  await arena.cmd("give {bot} minecraft:shield");
  for (const [item, n] of [["cobbled_deepslate", 59], ["spruce_planks", 35], ["cooked_mutton", 22], ["coal", 12], ["gold_nugget", 8], ["blaze_rod", 7], ["stick", 7], ["cooked_porkchop", 5], ["cooked_beef", 3], ["netherrack", 3], ["oak_door", 3], ["bucket", 2], ["gold_ingot", 2], ["spruce_boat", 2], ["bone", 1], ["chest", 1], ["crafting_table", 1], ["ender_pearl", 1], ["flint", 1], ["nether_brick_fence", 1], ["water_bucket", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await kitDone("stone_pickaxe");
}

/** z13n-s6's kit at the flight's start (the observation of -22.1 s, the inventory full), the cobbled deepslate in the hand. */
async function z13nKit(): Promise<void> {
  await arena.cmd("clear {bot}");
  await armour([["head", "golden_helmet", 69], ["chest", "iron_chestplate", 230], ["legs", "iron_leggings", 215], ["feet", "iron_boots", 185]], 294);
  await arena.cmd(`give {bot} ${worn("diamond_sword", 1522)}`);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 37)}`);
  for (const left of [129, 3, 37, 19]) await arena.cmd(`give {bot} ${worn("stone_pickaxe", left)}`);
  for (const left of [7, 10, 127]) await arena.cmd(`give {bot} ${worn("stone_sword", left)}`);
  await arena.cmd(`give {bot} ${worn("flint_and_steel", 63)}`);
  for (const [item, n] of [["netherrack", 48], ["gold_nugget", 25], ["cobbled_deepslate", 22], ["cooked_beef", 22], ["cooked_mutton", 16], ["gravel", 16], ["basalt", 14], ["feather", 13], ["soul_soil", 13], ["oak_planks", 9], ["cooked_chicken", 7], ["raw_iron", 6], ["soul_sand", 6], ["acacia_door", 3], ["nether_bricks", 3], ["magma_cream", 2], ["oak_boat", 2], ["oak_log", 2], ["raw_gold", 2], ["bone", 1], ["crafting_table", 1], ["flint", 1], ["furnace", 1], ["string", 1], ["water_bucket", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await kitDone("cobbled_deepslate");
}

/** Health and food to the case's, the wither on for 10 s when the case says so, no regeneration meanwhile. */
async function stateOf(c: Case): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  if (c.health) {
    // The damage does not always land just after the instant health (13q's drill saw the same): again until it does.
    let landed = false;
    for (let i = 0; i < 6 && !landed; i++) {
      await arena.cmd(`damage {bot} ${r1(bot.health - c.health.at)} minecraft:magic`);
      landed = await eventually(() => bot.health <= c.health!.at + 1.5, `health ${c.health.at}`, 1200).then(() => true, () => false);
    }
    if (!landed) throw new Error(`health ${r1(bot.health)}, not ${c.health.at}: the damage did not land`);
    if (c.health.wither) await arena.cmd("effect give {bot} minecraft:wither 10 0");
  }
}

async function summonSkeleton(p: P, name: string): Promise<void> {
  const out = await summonArmed(nether, `summon minecraft:wither_skeleton ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"],equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}}`);
  assert.match(out, /Summoned/, out);
}

const skeletons = (): Array<{ id: number; position: Vec3 }> =>
  Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && e.name === "wither_skeleton" && e.position && e.isValid !== false && (e as { health?: number }).health !== 0) as Array<{ id: number; position: Vec3 }>;

interface Outcome {
  died: boolean;
  by: string;
  lowest: number;
  end: number;
  lost: number;
  blowsUp: number;
  blowsDown: number;
  blocked: number;
  witherHurts: number;
  witherSeconds: number;
  otherHurts: string[];
  killed: string[];
  zones: string;
  flightEnd: string;
  legs: string[];
  started: string[];
  notes: string[];
  ended: string[];
  where: string;
  track: string[];
  seconds: number;
}

async function runCase(c: Case, rep: number, arm: string): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  await layPlace(c.site);
  await c.kit();
  await nether(`tp {bot} ${c.bot.x} ${c.bot.y} ${c.bot.z} ${c.yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(c.bot.x, c.bot.y, c.bot.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await clearBox(c.site);
  await stateOf(c);
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.name === "wither_skeleton") delete bot.entities[e.id];
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const ended: string[] = [];
  const otherHurts: string[] = [];
  const track: string[] = [];
  const notes: string[] = [];
  const legs: string[] = [];
  let flightEnd = "";
  let lowest = bot.health;
  let lastHealth = bot.health;
  let lost = 0;
  let blowsUp = 0;
  let blowsDown = 0;
  let blocked = 0;
  let witherHurts = 0;
  let witherMs = 0;
  let by = "";
  const zoneMs = new Map<string, number>(c.zones.map((z) => [z.name, 0]));
  const deathsBefore = deaths;
  let over = false;
  const witherId = bot.registry.effectsByName?.Wither?.id;
  const withering = (): boolean => witherId !== undefined && !!(bot.entity?.effects as unknown as Record<number, unknown> | undefined)?.[witherId];
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec().toFixed(1)} ${d.name}: ${d.why.slice(0, 160)}`);
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    ended.push(`${sec().toFixed(1)} ${d.name}: ${String(d.outcome ?? "").slice(0, 300)}`);
    if (d.name === "flee_group" && !flightEnd && bot.entity) flightEnd = `${sec().toFixed(1)} s at ${fmt(bot.entity.position)}`;
    log(`${sec().toFixed(2)} END ${d.name}: ${String(d.outcome ?? "")}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    if (bot.health < lastHealth) {
      lost += lastHealth - bot.health;
      log(`${sec().toFixed(2)} HEALTH ${r1(lastHealth)} -> ${r1(bot.health)} shield ${bot.usingHeldItem ? "up" : "down"} ${arena.body.reflexes.reacting ?? "-"}`);
    }
    lastHealth = Math.max(0, bot.health);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    const types = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];
    const type = types[p.sourceTypeId] ?? String(p.sourceTypeId);
    if (type === "mob_attack" && cause?.name === "wither_skeleton") {
      if (bot.usingHeldItem) blowsUp += 1;
      else blowsDown += 1;
      log(`${sec().toFixed(2)} BLOW shield ${bot.usingHeldItem ? "up" : "down"} at ${fmt(bot.entity.position)} from ${cause.id} ${fmt(cause.position)} ${arena.body.reflexes.reacting ?? "-"}`);
    } else if (type === "wither") witherHurts += 1;
    else {
      otherHurts.push(`${sec().toFixed(1)} ${type}`);
      log(`${sec().toFixed(2)} HURT ${type}`);
    }
  };
  const onSound = (p: { sound?: unknown; soundId?: number; x: number; y: number; z: number }): void => {
    const name = soundName(bot, p.sound as never, p.soundId) ?? "";
    if (!/shield\.block/.test(name) || !bot.entity) return;
    if (Math.hypot(p.x / 8 - bot.entity.position.x, p.z / 8 - bot.entity.position.z) <= 2) {
      blocked += 1;
      log(`${sec().toFixed(2)} BLOCKED`);
    }
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava|withered/.test(text)) by = text;
  };
  let ticks = 0;
  let lastTick = Date.now();
  const onTick = (): void => {
    ticks += 1;
    const e = bot.entity;
    if (!e?.position) return;
    const now = Date.now();
    if (bot.health > 0 && String(bot.game.dimension).includes("nether")) for (const z of c.zones) if (z.in(e.position)) zoneMs.set(z.name, (zoneMs.get(z.name) ?? 0) + now - lastTick);
    lastTick = now;
    if (!logFile || (sec() > 8 && ticks % 5 !== 0)) return;
    const cs = ["forward", "back", "left", "right", "jump", "sprint", "sneak"].filter((k) => bot.getControlState(k as never)).join("+") || "-";
    const sk = skeletons().map((s) => `${s.id}@${fmt(s.position)}/${r1(s.position.distanceTo(e.position))}`).join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} h${r1(bot.health)} ${e.onGround ? "G" : "A"} ${cs} ${bot.usingHeldItem ? "USE" : ""} hand ${bot.heldItem?.name ?? "-"} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} | ${sk}`);
  };
  const onDeadEnd = (d: { why: string; end: P & { clear: number } }): void => {
    notes.push(`${sec().toFixed(1)} 13u dead end: ${d.why}, its far end ${fmt(d.end)} ${d.end.clear} from them`);
    log(`${sec().toFixed(2)} DEAD_END ${JSON.stringify(d)}`);
  };
  const onAhead = (d: { passed: Array<P & { cells: number }>; reads: number; refuge: P | null }): void => {
    if (notes.length < 16) notes.push(`${sec().toFixed(1)} passed over ${d.passed.map((p) => `${fmt(p)} (${p.cells} cells)`).join(", ")} for ${d.refuge ? fmt(d.refuge) : "none"} (${d.reads} reads)`);
    log(`${sec().toFixed(2)} AHEAD ${JSON.stringify(d)}`);
  };
  const onPlan = (d: { cells: number; enclosed: boolean; refuge: P | null; group: number }): void => {
    if (legs.length < 14 && bot.entity) legs.push(`${sec().toFixed(1)} ${fmt(bot.entity.position)}->${d.refuge ? fmt(d.refuge) : "none"} g${d.group}`);
    log(`${sec().toFixed(2)} PLAN ${JSON.stringify(d)}`);
  };
  const onWalls = (what: string): void => {
    if (notes.length < 16) notes.push(`${sec().toFixed(1)} walls ${String(what).slice(0, 160)}`);
    log(`${sec().toFixed(2)} WALLS ${what}`);
  };
  bot.on("walls" as never, onWalls as never);
  bot.on("flight_dead_end" as never, onDeadEnd as never);
  bot.on("flight_dead_end_ahead" as never, onAhead as never);
  bot.on("flight_plan" as never, onPlan as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  bot._client.on("sound_effect", onSound);
  const stopLag = watchLoopLag((lag) => log(`${sec().toFixed(2)} LOOP_LAG ${lag.ms} ms during ${lag.during ?? "?"}`), () => undefined);
  log(`==== ${c.name} rep ${rep} arm ${arm}${knobs ? ` (knobs refuge ${String(knobs.refuge)}, mouths ${String(knobs.mouths)}, 13u walls ${String(wallKnobs?.walls)})` : " (no knob)"} at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food} withering ${withering()}`);
  for (const s of c.skeletons) await summonSkeleton(s.at, s.name);
  const ids = new Map<number, string>();
  await eventually(() => {
    ids.clear();
    for (const s of c.skeletons) {
      const at = new Vec3(s.at.x, s.at.y, s.at.z);
      const e = skeletons().filter((k) => !ids.has(k.id)).sort((a, b) => a.position.distanceTo(at) - b.position.distanceTo(at))[0];
      if (e && e.position.distanceTo(at) < 2) ids.set(e.id, s.name);
    }
    return ids.size === c.skeletons.length;
  }, "the summoned skeletons at the client", 5000).catch(() => undefined);
  const killed: string[] = [];
  const onDead = (e: { id: number }): void => {
    const name = ids.get(e.id);
    if (name && !killed.includes(name)) {
      killed.push(name);
      log(`${sec().toFixed(2)} KILLED ${name} (${e.id})`);
    }
  };
  bot.on("entityDead", onDead as never);
  log(`${sec().toFixed(2)} ids ${[...ids.entries()].map(([id, n]) => `${n}=${id}`).join(" ")}`);
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      await arena.body.runProgram(`await mc.wait(${PROGRAM_MS}); return "waited";`, { timeoutMs: 60000 }).catch(() => undefined);
      if (over || deaths !== deathsBefore) break;
      await sleep(MODEL_TURN_MS);
    }
  })();
  let lastTrack = 0;
  let lastWither = Date.now();
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore) {
      const now = Date.now();
      if (withering()) witherMs += now - lastWither;
      lastWither = now;
      if (now - lastTrack >= 2000 && track.length < 40) {
        lastTrack = now;
        const p = bot.entity.position;
        const near = skeletons().map((s) => r1(s.position.distanceTo(p))).sort((a, b) => a - b);
        track.push(`${sec().toFixed(0)} ${fmt(p)} h${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} ws[${near.join(",")}]`);
      }
      await sleep(100);
    }
  } finally {
    over = true;
    bot.removeListener("walls" as never, onWalls as never);
    bot.removeListener("flight_dead_end" as never, onDeadEnd as never);
    bot.removeListener("flight_dead_end_ahead" as never, onAhead as never);
    bot.removeListener("flight_plan" as never, onPlan as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("sound_effect", onSound);
    bot.removeListener("entityDead", onDead as never);
    stopLag();
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const p = bot.entity.position;
  const where = fmt(p);
  const end = died ? 0 : r1(bot.health);
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  const zones = [...zoneMs.entries()].map(([n, ms]) => `${n} ${r1(ms / 1000)} s`).join(", ");
  return { died, by, lowest: died ? 0 : r1(lowest), end, lost: r1(lost), blowsUp, blowsDown, blocked, witherHurts, witherSeconds: r1(witherMs / 1000), otherHurts, killed, zones, flightEnd, legs, started, notes, ended, where, track, seconds: r1(seconds) };
}

// The cases and arms in turn, rep by rep: WITHER14J_ARM "alternate" runs the line and the fix of each case one after the other.
const ARMS = ARM === "alternate" ? ["line", "fix"] : ARM.split(",").map((a) => a.trim()).filter(Boolean);
for (let rep = 1; rep <= REPS; rep++) {
  for (const c of CASES) {
    if (!ONLY.includes(c.name)) continue;
    for (const arm of ARMS) {
      test(`14j ${c.name} ${arm} rep ${rep}: wither skeletons in an open fortress, the flight's dead ends`, { timeout: CASE_MS + 300_000 }, async (t) => {
        if (STOP && fs.existsSync(STOP)) {
          t.skip("the stop file is there");
          return;
        }
        if (arm !== "tree" && !(knobs && "refuge" in knobs)) {
          t.skip("the tree has no such knob");
          return;
        }
        setArm(arm);
        const o = await runCase(c, rep, arm);
        const line = `MEASURE ${c.name} ${arm} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, lost ${o.lost}, blows ${o.blowsUp + o.blowsDown} (up ${o.blowsUp}, down ${o.blowsDown}), blocked ${o.blocked}, wither hurts ${o.witherHurts} (${o.witherSeconds} s on), other ${o.otherHurts.length ? o.otherHurts.join(" ") : "none"}, killed ${o.killed.length ? o.killed.join("") : "none"} of ${c.skeletons.length}, in: ${o.zones}, the first flight's end ${o.flightEnd || "none"}, ${o.seconds} s, at ${o.where}`;
        for (const l of [line, `  legs: ${o.legs.join(" | ")}`, `  started: ${o.started.join(" | ")}`, `  notes: ${o.notes.join(" | ")}`, `  ended: ${o.ended.join(" | ")}`, `  track: ${o.track.join("; ")}`]) {
          t.diagnostic(l);
          console.log(l);
          log(l);
        }
      });
    }
  }
}
