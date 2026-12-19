// Round 13u on the server: three wither skeletons on a fortress bridge whose one way off runs over a lava-flooded deck (z13a-s1,
// the line df303ec1, server 1, 121.3 min, "slain by Wither Skeleton" at (462, 53, -3718)). In the run: a golden helmet (15 of 77
// left), an iron chestplate, leggings and boots, a worn shield in the off hand and two new ones, an iron sword, 7 blaze rods.
// The model walked north onto the bridge (x 457 to 461, the deck at y 52, rims at y 53, open air either side) from the hillside
// at its south end; at (458.5, 53, -3677.7) the group's flight began ("3 wither_skeleton (nearest 3.4); weight 3 of 3") and ran
// south, the way the bot had come: over the deck's south part the lava runs (from z -3658), so the way is the west rim's top,
// one wide beside the lava over the drop. There the walk went at a walk ("sprinting it would miss its landing"), the lava guard
// let go of the keys, two of them came up and struck (20 to 11.4 with the wither); the next leg (35 in 8.0 s, timed out) ran
// back north through them to the bridge's dead end (the crossing at z -3721 to -3717, its ends open air). The defend at one 2.5
// off stopped at once ("health 10/20"); the low-health flight from it (the lone one left) ran round the crossing, struck four
// times with the shield down, the wither renewed: dead. The lone stand (12x) did not act: the golden helmet at 11 of 77 (14 %)
// counted for no armour in the care's read (caution.ts wornOut, under 15 %), 13 points, no full kit.
//
// The place is the fixture 13u-z13a-s1-bridge (server 1's world z13a-s1-death, read offline with regionSite.ts), laid in place
// before each rep by its differences (10p's layDiff); natural spawning off, easy, vanilla perception, the run's kit at -38.3 s.
// The model's rhythm: a program (mc.wait 6 s), 4 s of the model's turn, again; the reflexes cut it as they would the model's.
// Cases (WITHER13U names them, default "run,lone"):
//  - "run": the three north of the bot on the bridge at 3.4, 7 and 10.5 off, the bot at (458.5, 53, -3677.7) facing them,
//    health 20, food 20, the reflexes on at once.
//  - "lone": after the flight, at the low-health flight from the lone one (-14.2 s): the bot at (458.5, 53, -3706.5), health
//    11 and the wither on, one 3.6 off south (the run's "health 11/20 with wither_skeleton 3.6 blocks away").
//  - "seen" (round 20a2, docs/phases/20a2.md; only when named): "run" with a skeleton (a bow) on the deck 12.3 north of the bot,
//    behind the three, in sight of the bot along the open bridge: 13u's read was skipped while it saw the bot; with 20a2's
//    flightWay.ts deadEndSeenKnobs.seen it is read on the three and the far end is the walls' (no pillar in its sight). The
//    line: FLIGHT20A2_SEEN=off.
// WITHER13U_ARM: "tree" (the tree's own rules, default), "line" (the round's knobs off: witherPairKnobs.wornStand,
// deadEnd.ts deadEndKnobs.walls and .roof), "fix" (all on), "noroof" (the stand and the dead end's walls, no roof against the
// climb in), "stand" (the stand's alone), when the tree has them; a list
// ("line,fix", "alternate" for it) runs the arms one after the other in each rep. WITHER13U_REPS the reps (default 1), WITHER13U_MS a case's time (default 45 s),
// WITHER13U_LOG a file for the tick log. Measured per rep (one MEASURE line): alive, the lowest health, all lost, the blows
// (shield up or down), the blows blocked, the wither's hurts and seconds on, the skeletons killed, the farthest south and north,
// on the lava rim (the west or east rim's top beside the lava), the reactions.
// Round 14k (docs/phases/14k.md, the owner's word on 13u's pillar: 3 high within a buffer of 2 round it, else 4): the arms
// "pillar3" (13u's first answer, up a pillar at the dead end's far end, 7h's plan from the 8 columns next to it: 3 up) and
// "pillarring" (the same, the plan over the ring of 2: 4 up beside the rims) beside "fix" (13u's walls with the roof), with
// pillarUp.ts pillarKnobs (looked up, as the round's others). The MEASURE line adds the far end: the blows there (on the
// pillar's top or in the walls, each with where it came from: the deck or a rim, its feet's height), the highest the feet
// stood there, and whether the bot left it (off the top, out of the walls) while they were about. The owner's decision of
// 2026-11-30 (the tree's default since): "pillar4", the pillar by the ring at the dead end, against wither skeletons always 4
// high (pillarKnobs.witherHigh; beside the rims at 54 the ring's 3 over them, the feet at 57); "walls", the line's own: 13u's
// walls with the roof, 7h's plan and 5l's three (the ring off). Every arm but "tree" and "pillar4" at 5l's three.
// Run with: npx tsx tools/coordinator/lockrun.ts 10 "13u drill" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/witherBridge13u.itest.ts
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
import { proveHands, summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.WITHER13U ?? "run,lone").split(",").map((s) => s.trim()).filter(Boolean);
const ARM = (process.env.WITHER13U_ARM ?? "tree").trim();
const REPS = Math.max(1, Number(process.env.WITHER13U_REPS ?? 1));
const CASE_MS = Number(process.env.WITHER13U_MS ?? 45_000);
const LOG = process.env.WITHER13U_LOG ?? "";
const STOP = process.env.WITHER13U_STOP ?? "";
const SITE = "13u-z13a-s1-bridge";
const TAG = "w13u";
const PROGRAM_MS = 6000;
const MODEL_TURN_MS = 4000;

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

interface Case {
  name: string;
  bot: P;
  yaw: number;
  skeletons: Array<{ name: string; at: P }>;
  /** A case's own start: this health, the wither on or not. */
  health?: { at: number; wither: boolean };
  /** The golden helmet's uses left (the run's at the case's moment). */
  helmetLeft: number;
  /** 20a2: a skeleton (a bow) summoned here too, in sight of the bot. */
  archer?: P;
}
const CASES: Case[] = [
  {
    name: "run",
    bot: { x: 458.5, y: 53, z: -3677.7 },
    yaw: 180,
    skeletons: [
      { name: "A", at: { x: 458.9, y: 53, z: -3681.1 } },
      { name: "B", at: { x: 459.5, y: 53, z: -3684.7 } },
      { name: "C", at: { x: 458.5, y: 53, z: -3688.2 } }
    ],
    helmetLeft: 15
  },
  { name: "lone", bot: { x: 458.5, y: 53, z: -3706.5 }, yaw: 0, skeletons: [{ name: "B", at: { x: 458.5, y: 53, z: -3702.9 } }], health: { at: 11, wither: true }, helmetLeft: 11 },
  {
    name: "seen",
    bot: { x: 458.5, y: 53, z: -3677.7 },
    yaw: 180,
    skeletons: [
      { name: "A", at: { x: 458.9, y: 53, z: -3681.1 } },
      { name: "B", at: { x: 459.5, y: 53, z: -3684.7 } },
      { name: "C", at: { x: 458.5, y: 53, z: -3688.2 } }
    ],
    helmetLeft: 15,
    archer: { x: 459.5, y: 53, z: -3690 }
  }
];

// The round's knobs, when the tree has them (the line has none: the file runs on both).
type Knobs = { wornStand?: boolean };
let knobs: Knobs | null = null;
let endKnobs: { walls?: boolean; roof?: boolean } | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  knobs = (require("./witherPair") as { witherPairKnobs?: Knobs }).witherPairKnobs ?? null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  endKnobs = (require("./deadEnd") as { deadEndKnobs?: { walls?: boolean; roof?: boolean } }).deadEndKnobs ?? null;
} catch {
  endKnobs ??= null;
}
// 14k: the pillar's switches, when the tree has them.
let pillarKnobs: { ring?: boolean; deadEnd?: boolean; witherHigh?: number } | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  pillarKnobs = (require("./pillarUp") as { pillarKnobs?: { ring?: boolean; deadEnd?: boolean; witherHigh?: number } }).pillarKnobs ?? null;
} catch {
  pillarKnobs = null;
}
const PILLAR_ARMS = ["pillar3", "pillarring", "pillar4"];
const wornDefault = knobs?.wornStand;
const wallsDefault = endKnobs?.walls;
const roofDefault = endKnobs?.roof;
const ringDefault = pillarKnobs?.ring;
const pillarDefault = pillarKnobs?.deadEnd;
const witherHighDefault = pillarKnobs?.witherHigh;
/** The arm's knobs (the tree's own for "tree"). */
function setArm(arm: string): void {
  if (arm === "tree") {
    // 14k: the tree's own knobs back after another arm of the rep (a "tree" after "walls" ran with the walls' knobs).
    if (knobs && wornDefault !== undefined) knobs.wornStand = wornDefault;
    if (endKnobs && wallsDefault !== undefined) endKnobs.walls = wallsDefault;
    if (endKnobs && roofDefault !== undefined) endKnobs.roof = roofDefault;
    if (pillarKnobs && ringDefault !== undefined) pillarKnobs.ring = ringDefault;
    if (pillarKnobs && pillarDefault !== undefined) pillarKnobs.deadEnd = pillarDefault;
    if (pillarKnobs && witherHighDefault !== undefined) pillarKnobs.witherHigh = witherHighDefault;
    return;
  }
  const pillar = PILLAR_ARMS.includes(arm);
  // 14k: "walls" is "fix" with the pillar's line (the ring off, 5l's three).
  const walls = arm === "fix" || arm === "walls";
  if (knobs) knobs.wornStand = walls || arm === "noroof" || arm === "stand" || pillar;
  if (endKnobs) endKnobs.walls = walls || arm === "noroof" || pillar;
  if (endKnobs) endKnobs.roof = walls;
  // 14k: the pillar at the dead end's far end for its arms; the ring for "pillarring", "pillar4" and 13u's own arms but its line.
  if (pillarKnobs) pillarKnobs.deadEnd = pillar;
  if (pillarKnobs) pillarKnobs.ring = arm === "pillarring" || arm === "pillar4" || (arm !== "pillar3" && arm !== "line" && arm !== "walls");
  // 14k, the owner's decision of 2026-11-30: always 4 high against wither skeletons for "pillar4", 5l's three for every other arm.
  if (pillarKnobs && "witherHigh" in pillarKnobs) pillarKnobs.witherHigh = arm === "pillar4" ? 4 : 3;
}

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

before(async () => {
  arena = await openArena("Wither13u");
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
  if (knobs && wornDefault !== undefined) knobs.wornStand = wornDefault;
  if (endKnobs && wallsDefault !== undefined) endKnobs.walls = wallsDefault;
  if (endKnobs && roofDefault !== undefined) endKnobs.roof = roofDefault;
  if (pillarKnobs && ringDefault !== undefined) pillarKnobs.ring = ringDefault;
  if (pillarKnobs && pillarDefault !== undefined) pillarKnobs.deadEnd = pillarDefault;
  if (pillarKnobs && witherHighDefault !== undefined) pillarKnobs.witherHigh = witherHighDefault;
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await clearBox().catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob and item of the box and far round it (a rep's skeletons that followed out of the forced chunks stay in the world). */
async function clearBox(): Promise<void> {
  const K = readSite(SITE).kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}]`).catch(() => undefined);
  await nether(`execute positioned ${Math.floor((K.x0 + K.x1) / 2)} 55 ${Math.floor((K.z0 + K.z1) / 2)} run kill @e[type=!minecraft:player,distance=..200]`).catch(() => undefined);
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
        const want = site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the box is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : vineOf(want) ? vineOf(want) === vineOf(have) : want === have || (want === "minecraft:cave_air" && have === "minecraft:air");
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
  // 14k (servers 4 and 7, whose worlds round the box are not z13a-s1's): lava running in through the box's west face (x 430,
  // z -3656 to -3650, y 44 to 54) kept the lay from settling (the last pass 58 to 196 cells, all of it that lava); the column
  // just outside that face sealed where it holds lava (netherrack), 27 blocks west of the bridge.
  await nether(`fill ${K.x0 - 1} ${K.y0} ${K.z0} ${K.x0 - 1} ${K.y1} ${K.z1} minecraft:netherrack replace minecraft:lava`).catch(() => undefined);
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
  if (passes[passes.length - 1] > 60) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  await clearBox();
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z13a-s1's kit at -38.3 s (the inventory of the run's observation), the wooden pickaxe in the hand. */
async function runKit(helmetLeft: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", helmetLeft], ["chest", "iron_chestplate", 165], ["legs", "iron_leggings", 150], ["feet", "iron_boots", 120]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 92)}`);
  await arena.cmd(`give {bot} ${worn("iron_sword", 117)}`);
  await arena.cmd(`give {bot} ${worn("wooden_pickaxe", 55)}`);
  await arena.cmd(`give {bot} ${worn("iron_helmet", 152)}`);
  await arena.cmd(`give {bot} ${worn("flint_and_steel", 63)}`);
  for (let i = 0; i < 2; i++) await arena.cmd("give {bot} minecraft:shield");
  for (const [item, n] of [["netherrack", 95], ["cooked_porkchop", 21], ["cooked_beef", 17], ["gold_nugget", 16], ["gravel", 16], ["feather", 11], ["cooked_mutton", 8], ["oak_log", 8], ["blaze_rod", 7], ["oak_door", 3], ["arrow", 2], ["bone", 2], ["cobblestone", 2], ["crimson_roots", 2], ["furnace", 2], ["oak_boat", 2], ["quartz", 2], ["stick", 2], ["charcoal", 1], ["coal", 1], ["crafting_table", 1], ["flint", 1], ["iron_ingot", 1], ["leather", 1], ["water_bucket", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the run's kit", 10000);
  const hold = bot.inventory.items().find((i) => i.name === "wooden_pickaxe");
  if (hold) await bot.equip(hold, "hand");
  await readyShield(bot).catch(() => false);
}

/** Health and food to the case's, the wither on for 10 s when the case says so, no regeneration meanwhile. */
async function stateOf(c: Case): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  if (c.health) {
    // The damage does not always land just after the instant health (13q's drill saw the same): again until it does. Food 20
    // as in the run: the regeneration gives about one a half second back at once, so only the damage is waited for.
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

/** On a rim's top beside the lava over the deck (the flight's way south in the run): x 457 or 461, feet at 54, z -3660 to -3645. */
const onLavaRim = (p: Vec3): boolean => (Math.floor(p.x) === 457 || Math.floor(p.x) === 461) && p.y >= 53.9 && p.z >= -3660 && p.z <= -3645;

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
  south: number;
  north: number;
  rimSeconds: number;
  strikes: number;
  started: string[];
  /** The pillar's notes (pillarUp.ts) and the flight's dead end read (13u). */
  notes: string[];
  ended: string[];
  where: string;
  track: string[];
  seconds: number;
  /** 14k: the dead end's far end as the flight read it, the blows there, the feet's highest there, left while they were about. */
  farEnd: string;
  endBlows: string[];
  endTop: number | null;
  offTop: boolean;
  leftEnd: string;
}

async function runCase(c: Case, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  await layPlace();
  await runKit(c.helmetLeft);
  await nether(`tp {bot} ${c.bot.x} ${c.bot.y} ${c.bot.z} ${c.yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(c.bot.x, c.bot.y, c.bot.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await clearBox();
  await stateOf(c);
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.name === "wither_skeleton") delete bot.entities[e.id];
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const ended: string[] = [];
  const otherHurts: string[] = [];
  const track: string[] = [];
  let lowest = bot.health;
  let lastHealth = bot.health;
  let lost = 0;
  let blowsUp = 0;
  let blowsDown = 0;
  let blocked = 0;
  let witherHurts = 0;
  let witherMs = 0;
  let rimMs = 0;
  let strikes = 0;
  let by = "";
  let south = c.bot.z;
  let north = c.bot.z;
  const deathsBefore = deaths;
  let over = false;
  const witherId = bot.registry.effectsByName?.Wither?.id;
  const withering = (): boolean => witherId !== undefined && !!(bot.entity?.effects as unknown as Record<number, unknown> | undefined)?.[witherId];
  // 14k: the dead end's far end (its column), once the bot stood in it: the blows there, the feet's highest, leaving it.
  let farEnd: P | null = null;
  let arrived = false;
  let endTop: number | null = null;
  let offTop = false;
  let leftEnd = "";
  const endBlows: string[] = [];
  const atEnd = (p: Vec3): boolean => !!farEnd && Math.floor(p.x) === farEnd.x && Math.floor(p.z) === farEnd.z;
  /** Where a blow came from: a rim's top (x 457, 461) or the deck, the attacker's feet. */
  const fromWhere = (q: Vec3): string => `${Math.floor(q.x) === 457 || Math.floor(q.x) === 461 ? "rim" : "deck"} ${fmt(q)}`;
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec().toFixed(1)} ${d.name}: ${d.why.slice(0, 160)}`);
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    ended.push(`${sec().toFixed(1)} ${d.name}: ${String(d.outcome ?? "").slice(0, 300)}`);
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
      if (arrived && atEnd(bot.entity.position)) endBlows.push(`${sec().toFixed(1)} ${bot.usingHeldItem ? "up" : "down"} feet ${r1(bot.entity.position.y)} from ${fromWhere(cause.position)}`);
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
  const attack = bot.attack.bind(bot) as unknown as (...args: unknown[]) => unknown;
  (bot as unknown as { attack: (...args: unknown[]) => unknown }).attack = (...args: unknown[]): unknown => {
    if ((args[0] as { name?: string })?.name === "wither_skeleton") strikes += 1;
    return attack(...args);
  };
  let ticks = 0;
  let lastTick = Date.now();
  const onTick = (): void => {
    ticks += 1;
    const e = bot.entity;
    if (!e?.position) return;
    const now = Date.now();
    if (bot.health > 0 && String(bot.game.dimension).includes("nether")) {
      if (e.position.z > south) south = e.position.z;
      if (e.position.z < north) north = e.position.z;
      if (onLavaRim(e.position)) rimMs += now - lastTick;
      if (farEnd && atEnd(e.position)) {
        arrived = true;
        if (e.onGround) endTop = Math.max(endTop ?? -Infinity, Math.floor(e.position.y + 0.2));
      } else if (farEnd && arrived && !leftEnd && skeletons().some((s) => s.position.distanceTo(e.position) < 16)) leftEnd = `${sec().toFixed(1)} at ${fmt(e.position)}`;
    }
    lastTick = now;
    if (!logFile || (sec() > 8 && ticks % 5 !== 0)) return;
    const cs = ["forward", "back", "left", "right", "jump", "sprint", "sneak"].filter((k) => bot.getControlState(k as never)).join("+") || "-";
    const sk = skeletons().map((s) => `${s.id}@${fmt(s.position)}/${r1(s.position.distanceTo(e.position))}`).join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} h${r1(bot.health)} ${e.onGround ? "G" : "A"} ${cs} ${bot.usingHeldItem ? "USE" : ""} hand ${bot.heldItem?.name ?? "-"} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} | ${sk}`);
  };
  const notes: string[] = [];
  const onPillar = (what: string): void => {
    if (/left the hold: off the top/.test(String(what))) offTop = true;
    if (notes.length < 12) notes.push(`${sec().toFixed(1)} pillar ${String(what).slice(0, 200)}`);
    log(`${sec().toFixed(2)} PILLAR ${what}`);
  };
  const onDeadEnd = (d: { why: string; end: P & { clear: number } }): void => {
    farEnd ??= { x: d.end.x, y: d.end.y, z: d.end.z };
    notes.push(`${sec().toFixed(1)} dead end: ${d.why}, its far end ${fmt(d.end)} ${d.end.clear} from them`);
    log(`${sec().toFixed(2)} DEAD_END ${JSON.stringify(d)}`);
  };
  const onWalls = (what: string): void => {
    if (notes.length < 16) notes.push(`${sec().toFixed(1)} walls ${String(what).slice(0, 160)}`);
    log(`${sec().toFixed(2)} WALLS ${what}`);
  };
  bot.on("walls" as never, onWalls as never);
  bot.on("pillar" as never, onPillar as never);
  bot.on("flight_dead_end" as never, onDeadEnd as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  bot._client.on("sound_effect", onSound);
  const stopLag = watchLoopLag((lag) => log(`${sec().toFixed(2)} LOOP_LAG ${lag.ms} ms during ${lag.during ?? "?"}`), () => undefined);
  log(`==== ${c.name} rep ${rep} arm ${ARM}${knobs ? ` (knobs wornStand ${String(knobs.wornStand)}, walls ${String(endKnobs?.walls)}, roof ${String(endKnobs?.roof)}, ring ${String(pillarKnobs?.ring)}, deadEnd pillar ${String(pillarKnobs?.deadEnd)}, witherHigh ${String(pillarKnobs?.witherHigh)})` : " (no knob)"} at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food} withering ${withering()}`);
  for (const s of c.skeletons) await summonSkeleton(s.at, s.name);
  // 20a2: the skeleton with its bow, in sight of the bot (a /summon with NBT makes no spawn's equipment: the bow put in its hand).
  if (c.archer) {
    assert.match(await summonArmed(nether, `summon minecraft:skeleton ${c.archer.x} ${c.archer.y} ${c.archer.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}archer"]}`), /Summoned/);
    await nether(`item replace entity @e[type=minecraft:skeleton,tag=${TAG}archer,limit=1] weapon.mainhand with minecraft:bow`);
    await proveHands(nether, `@e[type=minecraft:skeleton,tag=${TAG}archer]`, "bow");
  }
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
    bot.removeListener("pillar" as never, onPillar as never);
    bot.removeListener("flight_dead_end" as never, onDeadEnd as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("sound_effect", onSound);
    (bot as unknown as { attack: unknown }).attack = attack;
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
  return { died, by, lowest: died ? 0 : r1(lowest), end, lost: r1(lost), blowsUp, blowsDown, blocked, witherHurts, witherSeconds: r1(witherMs / 1000), otherHurts, killed, south: r1(south - c.bot.z), north: r1(c.bot.z - north), rimSeconds: r1(rimMs / 1000), strikes, started, notes, ended, where, track, seconds: r1(seconds), farEnd: farEnd ? fmt(farEnd) : "none", endBlows, endTop, offTop, leftEnd };
}

// The cases and arms in turn, rep by rep: WITHER13U_ARM "alternate" runs the line and the fix of each case one after the other.
const ARMS = ARM === "alternate" ? ["line", "fix"] : ARM.split(",").map((a) => a.trim()).filter(Boolean);
for (let rep = 1; rep <= REPS; rep++) {
  for (const c of CASES) {
    if (!ONLY.includes(c.name)) continue;
    for (const arm of ARMS) {
      test(`13u ${c.name} ${arm} rep ${rep}: wither skeletons on the fortress bridge over the lava`, { timeout: CASE_MS + 240_000 }, async (t) => {
        if (STOP && fs.existsSync(STOP)) {
          t.skip("the stop file is there");
          return;
        }
        if ((arm !== "tree" && !(knobs && "wornStand" in knobs && endKnobs)) || (PILLAR_ARMS.includes(arm) && !(pillarKnobs && "deadEnd" in pillarKnobs)) || (arm === "pillar4" && !(pillarKnobs && "witherHigh" in pillarKnobs)) || (arm === "walls" && !(pillarKnobs && "ring" in pillarKnobs))) {
          t.skip("the tree has no such knob");
          return;
        }
        setArm(arm);
        const o = await runCase(c, rep);
        const line = `MEASURE ${c.name} ${arm} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, lost ${o.lost}, blows ${o.blowsUp + o.blowsDown} (up ${o.blowsUp}, down ${o.blowsDown}), blocked ${o.blocked}, wither hurts ${o.witherHurts} (${o.witherSeconds} s on), other ${o.otherHurts.length ? o.otherHurts.join(" ") : "none"}, strikes ${o.strikes}, killed ${o.killed.length ? o.killed.join("") : "none"} of ${c.skeletons.length}, south ${o.south}, north ${o.north}, on the lava rim ${o.rimSeconds} s, ${o.seconds} s, at ${o.where}`;
        // 14k: the far end's own line.
        const endLine = `  far end ${o.farEnd}${o.endTop === null ? ", never stood in" : `, feet at most ${o.endTop}`}: blows there ${o.endBlows.length}${o.endBlows.length ? ` [${o.endBlows.join("; ")}]` : ""}${o.offTop ? ", off the top" : ""}, left it ${o.leftEnd || "no"}`;
        for (const l of [line, endLine, `  started: ${o.started.join(" | ")}`, `  notes: ${o.notes.join(" | ")}`, `  ended: ${o.ended.join(" | ")}`, `  track: ${o.track.join("; ")}`]) {
          t.diagnostic(l);
          console.log(l);
          log(l);
        }
      });
    }
  }
}
