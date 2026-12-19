// Round 18k on the server (docs/phases/18k.md): z18g-s8 (the line b04da667, server 8, 173.2 min, "EvalBot burned to death" in the
// Nether at (2061, 61, 2031)), at its fortress's blaze spawner (2065, 63, 2030): the throne's platform (its floor y 62, x 2063..2067,
// z 2028..2032) in a basalt delta, fenced north, south and east, open west to a corridor a step and two down, magma and a lava lake
// south-east of it. Turn 198 at 170.19 min, the bot at (2055.6, 65, 2032.5), health 18.3, food 20, four blazes about the spawner:
// `mc.blazeCage({spawner:{x:2065,y:63,z:2030},rods:7,minutes:7})` (the program word for word below). No thinning (the bow is kept for
// the End); "planned a room 2 high (3: 50 blocks; 2: 45 blocks; 39 carried); no middle wall"; among 3 to 5 blazes no block of the
// walls went in; an emergency at 25 s (8.1, healed to 20 at 76 s), a second at once after its walls were dug back (9.0, healed
// to 20 at 163 s); the build's time (BUILD_MS, 150 s from the plan at 14 s) ran out a second later; the top row's slits capped
// next under fire with no emergency looked for: 20 to 3.9 in 13 s, burning ("7 capped, 3 open"); "not closed", 33 cells open, and
// "left the cage through its wall to (2061, 61, 2030)" at 3.9 burning; break_off at 2 "the walls first, through the fire"; dead.
//
// The place is the fixture 18k-z18g-s8-spawner (server 8's region files at the death, read offline by regionSite.ts), laid in
// place before each rep (15h's layDiff), the fires as air and the bot's own blocks of the death call (the 7 caps, the break-off's
// 5) air again: the place at the call. Its spawner is the world's own, live (RequiredPlayerRange 16, the next spawn due at once:
// Delay 0, as in the run the bot had been within its 16 for a minute). Natural spawning off, easy, vanilla perception, the End
// run's mode on (the bow lock as in the run).
// The run's kit at the call (turn 197's observation, the hotbar of the trace at 170.17 min). Health 18, food 20. The mobs: the
// four blazes of turn 197's sight; the spawner spawns the rest.
// The lead-in (CAGE18K_LEAD ms, default 2000): the bot at its place, the reflexes on (the run's call came 2 s after its walk
// there). Then the model's program (timeout_seconds 600), one call; the rep ends CAGE18K_AFTER ms after it returns (default 10 s,
// the reflexes on), at a death, or at CAGE18K_MS (default 420 s).
// The knobs: cageEndKnobs (blazeCage.ts: slitEmergency, healBeforeLeave, buildOn, roof), wallGapKnobs.reach (wallGap.ts) and
// roofKnobs.always (walls.ts) (off: the line b04da667).
// CAGE18K_KNOBS the order of a pair (default "off,on"), CAGE18K_REPS the pairs (default 1), CAGE18K_LOG a file for the event
// log, CAGE18K_TREE a name for the MEASURE line.
// The setups (CAGE18K_SETUP, below): "room" (default), "call", "rim"; with "room" CAGE18K_BUILD_MS (the build's time) and
// CAGE18K_DELAY0. A room the build closes ends the rep (CAGE18K_CLOSED_ENDS): not the case's way.
// The round's measure (docs/phases/18k.md): CAGE18K_BUILD_MS=15000 (the drill of the build's end), 4 pairs; CAGE18K_SETUP=rim, 4 pairs.
// The model's call made again after a reflex cut it (CAGE18K_GAP ms after, default 3 s; at most 6 calls), as the run's turns did.
// Run with: npx tsx tools/coordinator/lockrun.ts 11 "18k cage" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/cageEnd18k.itest.ts
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { cageEndKnobs, cageTimes } from "./blazeCage";
import { walledCells } from "./breakOff";
import { setEndRun } from "./bowLock";
import { forgetCaution } from "./caution";
import { countMeals, roundMeals } from "../core/meals";
import { countInventory } from "../core/worldState";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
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

const KNOBS = (process.env.CAGE18K_KNOBS ?? "off,on").split(",").map((s) => s.trim()).filter((s) => s === "on" || s === "off");
const REPS = Math.max(1, Number(process.env.CAGE18K_REPS ?? 1));
/**
 * CAGE18K_SETUP: "room" (default, the round's measure): the run's program from inside the room, where its build stood the 150 s
 * (the bot at (2064.5, 63, 2029.5), health 20, food 20, three blazes in the room as at 172.91 min, the spawner live at its own
 * pace): the build among them to its end by its time, the slits, the leave. "call": the run's call from (2055.6, 65, 2032.5) with
 * its four blazes and the spawner's next spawn at once (the first probe: one rep dead 12 s after the plan among six, one held
 * 20 s on the way in; neither came to the build's end). "rim" (a plain break-off's walls with blazes about,
 * not a death of its own; first the coordinator's item 4, the walls out of the spawner's spawn range, since taken out on the
 * owner's word): the bot on the throne's west edge at (2063.5, 63, 2030.5), 2 west of the spawner at its level, health 10, three
 * blazes in the room east of it, the spawner live, no program: the low-health break-off's walls. A rep CAGE18K_MS (default 45 s).
 */
const SETUP = process.env.CAGE18K_SETUP ?? "room";
const RIM = SETUP === "rim";
const CALL = SETUP === "call";
/** CAGE18K_CLOSED_ENDS: "off" to farm on in a room the build closed (the rep then runs to the rods or CAGE18K_MS). */
const CLOSED_ENDS = process.env.CAGE18K_CLOSED_ENDS !== "off";
/**
 * CAGE18K_DELAY0=1: "room" with the spawner's next spawn due at once too (Delay 0: a wave as the call's own), the room fuller as the
 * run's (5 blazes in it at its first emergency, 3 at its last): with the spawner at its own pace the bot cleared the room and closed
 * it in 33 to 39 s in 3 of 4 reps (not the case's way).
 */
const DELAY0 = process.env.CAGE18K_DELAY0 === "1";
/**
 * CAGE18K_BUILD_MS: the build's time (blazeCage.ts cageTimes.buildMs; default its 150 s). "room" with it short is the drill of the
 * build's end among the blazes: z18g-s8's 150 s went to its two emergencies; the room's first reps came to that end in 2 of 7
 * (the others closed the room in 33 to 50 s once the bot had struck its blazes down); with 30 s 4 of 4 closed it (32 to 40 s, the
 * slits after the loop). The round's measure: 15 s (39 cells to place: no close within it).
 */
const BUILD_MS_SET = process.env.CAGE18K_BUILD_MS ? Number(process.env.CAGE18K_BUILD_MS) : null;
const BUILD_MS_WAS = cageTimes.buildMs;
const CAGE_KNOBS_WERE = { ...cageEndKnobs };
const GAP_KNOBS_WERE = { ...wallGapKnobs };
const ROOF_ALWAYS_WAS = roofKnobs.always;
const CASE_MS = Number(process.env.CAGE18K_MS ?? (RIM ? 45_000 : 420_000));
const AFTER_MS = Number(process.env.CAGE18K_AFTER ?? 10_000);
const GAP_MS = Number(process.env.CAGE18K_GAP ?? 3_000);
const LEAD_MS = Number(process.env.CAGE18K_LEAD ?? 2_000);
const LOG = process.env.CAGE18K_LOG ?? "";
const TREE = process.env.CAGE18K_TREE ?? "";
const SITE = "18k-z18g-s8-spawner";
const TAG = "c18k";
const SPAWNER = { x: 2065, y: 63, z: 2030 };

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

/** The bot's own blocks of the death call, air again: the 7 caps of the top row's slits, the break-off's 5 at (2061, 61, 2031). */
const OWN_AT_DEATH: P[] = [
  ...[2063, 2064, 2065, 2066, 2067].map((x) => ({ x, y: 65, z: 2027 })),
  { x: 2063, y: 65, z: 2033 },
  { x: 2065, y: 65, z: 2033 },
  { x: 2060, y: 61, z: 2031 },
  { x: 2060, y: 62, z: 2031 },
  { x: 2061, y: 61, z: 2030 },
  { x: 2061, y: 62, z: 2030 },
  { x: 2062, y: 62, z: 2031 }
];
const ownAtDeath = new Set(OWN_AT_DEATH.map((p) => `${p.x},${p.y},${p.z}`));
/** The bot at the call: (2055.6, 65, 2032.5), facing west (turn 197's F3: yaw 90). */
const START: P = RIM ? { x: 2063.5, y: 63, z: 2030.5 } : CALL ? { x: 2055.6, y: 65, z: 2032.5 } : { x: 2064.5, y: 63, z: 2029.5 };
/** "call": turn 197's "Entities in sight", four blazes about the spawner; "room" and "rim": three in the room. */
const MOBS: Array<{ kind: string; at: P }> = !CALL
  ? [
      { kind: "blaze", at: { x: 2066.5, y: 63.5, z: 2029.5 } },
      { kind: "blaze", at: { x: 2066.5, y: 64, z: 2031.5 } },
      { kind: "blaze", at: { x: 2065.5, y: 64.5, z: 2028.5 } }
    ]
  : [
  { kind: "blaze", at: { x: 2063.8, y: 66.2, z: 2029.3 } },
  { kind: "blaze", at: { x: 2065.1, y: 64.7, z: 2030.7 } },
  { kind: "blaze", at: { x: 2065.1, y: 65.6, z: 2029.9 } },
  { kind: "blaze", at: { x: 2066.7, y: 63.4, z: 2029.4 } }
  ];
/** The run's program at 170.19 min (turn 198's), word for word. */
const PROGRAM = "const r=await mc.blazeCage({spawner:{x:2065,y:63,z:2030},rods:7,minutes:7}); log(r.stoppedBecause,r.rods,r.next); return r;";

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

before(async () => {
  arena = await openArena("CageEnd18k");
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

function KNOB_SET(on: boolean): void {
  cageTimes.buildMs = BUILD_MS_SET ?? BUILD_MS_WAS;
  cageEndKnobs.slitEmergency = on;
  cageEndKnobs.healBeforeLeave = on;
  cageEndKnobs.buildOn = on;
  cageEndKnobs.roof = on;
  wallGapKnobs.reach = on;
  roofKnobs.always = on;
}
function KNOB_RESET(): void {
  Object.assign(cageEndKnobs, CAGE_KNOBS_WERE);
  Object.assign(wallGapKnobs, GAP_KNOBS_WERE);
  roofKnobs.always = ROOF_ALWAYS_WAS;
  cageTimes.buildMs = BUILD_MS_WAS;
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

/** The fixture's cells the world (the client's view) holds otherwise, set (10p's layDiff); the fires and the bot's own blocks of the death call as air. */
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
        const want = fixture.startsWith("minecraft:fire") || ownAtDeath.has(`${x},${y},${z}`) ? "minecraft:air" : fixture;
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the box is not loaded at the client at ${x},${y},${z}`);
        // The spawner is the world's own (its range kept): never set. A fence's arms are its neighbours': the world's kept.
        const fenceSame = /_fence\[/.test(want) && want.replace(/\[.*$/, "") === have.replace(/\[.*$/, "");
        // Running lava where the fixture has air (a fall in the box's far north-west corner, 15 off the spawner, that runs in
        // again from outside the box in this world: the first probe set its 74 cells in every pass): left to run.
        const runningIn = want === "minecraft:air" && /^minecraft:lava\[level=[1-9]/.test(have);
        const same = want === "minecraft:spawner" || fenceSame || runningIn || (liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air"));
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

/** z18g-s8's kit at the call (turn 197's observation, the trace's hotbar at 170.17 min, the stone pickaxe in hand). */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 41], ["chest", "iron_chestplate", 190], ["legs", "iron_leggings", 175], ["feet", "iron_boots", 145]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 272)}`);
  const hotbar: Array<[number, string]> = [
    [0, "minecraft:cooked_chicken 10"],
    [1, "minecraft:furnace"],
    [2, worn("iron_sword", 130)],
    [3, "minecraft:crafting_table"],
    [4, "minecraft:cooked_mutton 5"],
    [5, worn("stone_pickaxe", 111)],
    [6, "minecraft:netherrack 8"],
    [7, "minecraft:blackstone 2"],
    [8, "minecraft:cooked_porkchop 14"]
  ];
  for (const [slot, item] of hotbar) await arena.cmd(`item replace entity {bot} hotbar.${slot} with ${item}`);
  for (const item of [worn("iron_pickaxe", 195), worn("iron_pickaxe", 36), worn("bow", 263), worn("flint_and_steel", 63), worn("iron_helmet", 151), worn("stone_sword", 129)]) await arena.cmd(`give {bot} ${item}`);
  for (const [item, n] of [["gold_nugget", 26], ["basalt", 21], ["arrow", 18], ["feather", 17], ["gravel", 16], ["ender_pearl", 13], ["oak_log", 11], ["cobbled_deepslate", 8], ["iron_ingot", 8], ["coal", 3], ["oak_planks", 3], ["spruce_door", 3], ["white_wool", 3], ["chicken", 2], ["bone", 1], ["spruce_boat", 1], ["stick", 1], ["warped_wart_block", 1], ["water_bucket", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket") && bot.inventory.items().some((i) => i.name === "cobbled_deepslate"), "the run's kit", 10000);
  bot.setQuickBarSlot(5);
  await readyShield(bot).catch(() => false);
}

async function healthTo(health: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "full health and food", 8000).catch(() => undefined);
  await sleep(600);
  for (let attempt = 0; attempt < 4 && bot.health > health + 0.5; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.5, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.5) await sleep(600);
  }
}

async function summon(kind: string, p: P, name: string): Promise<void> {
  const out = await summonArmed(nether, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

const meals = (): number => roundMeals(countMeals(countInventory(arena.bot.inventory.slots)));

interface Outcome {
  builtOn: number;
  calls: number;
  walls: string[];
  ended: string[];
  died: boolean;
  by: string;
  end: number;
  lowest: number;
  call: string;
  stopped: string;
  built: string;
  emergencies: number;
  slitEmergencies: number;
  beforeLeave: string;
  left: string;
  leftAt: string;
  notes: string[];
  started: string[];
  punches: number;
  fireballs: number;
  mealsEaten: number;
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
  await nether(`tp {bot} ${START.x} ${START.y} ${START.z} ${CALL ? 90 : -90} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(START.x, START.y, START.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  await clearBox();
  await healthTo(RIM ? 10 : CALL ? 18 : 20);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await arena.cmd("effect clear {bot} minecraft:fire_resistance");
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:16s}`);
  await eventually(() => !Object.values(bot.entities).some((e) => e !== bot.entity && e.name === "blaze"), "the box's mobs gone at the client", 5000).catch(() => undefined);
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const track: string[] = [];
  const notes: string[] = [];
  let lowest = bot.health;
  let punches = 0;
  let fireballs = 0;
  let emergencies = 0;
  let slitEmergencies = 0;
  let beforeLeave = "";
  let left = "";
  let leftAt = "";
  let built = "";
  let closedAt = 0;
  let calls = 0;
  let builtOn = 0;
  let by = "";
  let call = "";
  let stopped = "";
  const mealsAtStart = meals();
  const deathsBefore = deaths;
  const where = (): string => fmt(bot.entity.position);
  const doing = (): string => arena.body.reflexes.reacting ?? (arena.body.busy ? `program${arena.body.activity.fighting ? " fighting" : ""}` : "-");
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec().toFixed(1)} ${d.name} h${r1(bot.health)}: ${d.why.slice(0, 100)}`);
    log(`${sec().toFixed(2)} START ${d.name} at ${where()} h${r1(bot.health)}: ${d.why}`);
  };
  const ended: string[] = [];
  const onEnd = (d: { name: string; outcome?: string }): void => {
    if (d.name === "break_off" && ended.length < 6) ended.push(`${sec().toFixed(1)} h${r1(bot.health)} ${String(d.outcome ?? "").slice(0, 200)}`);
    log(`${sec().toFixed(2)} END ${d.name} at ${where()} h${r1(bot.health)}: ${String(d.outcome ?? "")}`);
  };
  const onCage = (what: unknown): void => {
    const text = typeof what === "string" ? what : JSON.stringify(what);
    if (notes.length < 40) notes.push(`${sec().toFixed(1)} ${text.slice(0, 220)}`);
    if (/^\d+ s: (emergency|not closed, an emergency|the rods done at [^:]*: walled)/.test(text)) emergencies += 1;
    if (/emergency while closing the slits/.test(text)) slitEmergencies += 1;
    if (/: built on \(/.test(text)) builtOn += 1;
    if (/not closed, an emergency before leaving/.test(text)) beforeLeave = `${sec().toFixed(1)} ${text.replace(/^\d+ s: /, "").slice(0, 200)}`;
    if (/built: /.test(text)) {
      built = `${sec().toFixed(1)} ${text.replace(/^\d+ s: /, "").slice(0, 200)}`;
      // CAGE18K_CLOSED_ENDS (default on): a room closed is not the case's way (the build's end among the blazes): the rep ends.
      if (CLOSED_ENDS && /, closed/.test(text)) closedAt = Date.now();
    }
    if (/left the cage|not left/.test(text)) {
      left = `${sec().toFixed(1)} ${text.replace(/^\d+ s: /, "").slice(0, 160)}`;
      leftAt = `h${r1(bot.health)}${onFire(bot.entity) ? " burning" : ""}`;
    }
    log(`${sec().toFixed(2)} CAGE ${text}`);
  };
  const walls: string[] = [];
  const onWalls = (what: unknown): void => {
    const text = typeof what === "string" ? what : JSON.stringify(what);
    if (!/roof_up held/.test(text) && walls.length < 12) walls.push(`${sec().toFixed(1)} h${r1(bot.health)} ${text.slice(0, 160)}`);
    log(`${sec().toFixed(2)} WALLS ${text}`);
  };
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
      log(`${sec().toFixed(2)} PUNCH shield ${up ? "up" : "down"} at ${where()} h${r1(bot.health)} ${doing()}`);
    } else if (type !== "on_fire" && type !== "in_fire") log(`${sec().toFixed(2)} HURT ${type} h${r1(bot.health)} ${cause?.name ?? ""} ${doing()}`);
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|burn|fire|crisp|lava/.test(text)) by = text;
  };
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    const e = bot.entity;
    if (!logFile || !e?.position || bot.health <= 0 || ticks % 10 !== 0) return;
    const mobs = Object.values(bot.entities)
      .filter((m) => m !== e && m.name === "blaze" && m.position && m.position.distanceTo(e.position) <= 16)
      .map((m) => `B${m.id}:${r1(m.position.distanceTo(e.position))}`)
      .join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} h${r1(bot.health)} f${bot.food}${onFire(e) ? " ALIGHT" : ""} ${bot.usingHeldItem ? "USE" : ""} hand ${bot.heldItem?.name ?? "-"} ${doing()} | ${mobs}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("blaze_cage" as never, onCage as never);
  bot.on("walls" as never, onWalls as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  log(`==== ${TREE} knob ${knob} rep ${rep} at ${where()} health ${r1(bot.health)} food ${bot.food} meals ${mealsAtStart}`);
  for (const [i, m] of MOBS.entries()) await summon(m.kind, m.at, `M${i}`);
  await eventually(() => Object.values(bot.entities).filter((m) => m.name === "blaze").length >= MOBS.length - 1, "the mobs at the client", 5000).catch(() => undefined);
  if (CALL || DELAY0) await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {Delay:0s}`).catch(() => undefined);
  arena.body.reflexes.start();
  if (LEAD_MS > 0) await sleep(LEAD_MS);
  let returnedAt = 0;
  const model = (async (): Promise<void> => {
    if (RIM) return;
    // The model's call again after a reflex cut it (the run's turns 190 to 198: two calls cut by off_magma, the next made), after
    // CAGE18K_GAP ms (default 3 s, the run's turns); a call that returns is the end.
    for (;;) {
      const from = sec();
      const result = (await arena.body.runProgram(PROGRAM, { timeoutMs: 600_000, standstill: true }).catch((error: unknown) => ({ status: "threw", error: String(error) }))) as unknown as { status?: string; error?: unknown; value?: unknown };
      const v = (result.value ?? {}) as { stoppedBecause?: string; why?: string; emergencies?: number; lowestHealth?: number };
      stopped = v.stoppedBecause ?? "";
      call = `${from.toFixed(1)} +${(sec() - from).toFixed(1)} s ${result.status ?? "?"}${result.error === undefined ? "" : `: ${String(typeof result.error === "string" ? result.error : JSON.stringify(result.error)).slice(0, 140)}`}${result.value === undefined ? "" : ` ${v.stoppedBecause ?? "?"}${v.why ? `: ${v.why.slice(0, 200)}` : ""}`} h${r1(bot.health)}`;
      calls += 1;
      log(`${sec().toFixed(2)} PROGRAM ${call}`);
      if (result.status !== "interrupted" || deaths !== deathsBefore || closedAt || sec() * 1000 >= CASE_MS - GAP_MS || calls >= 6) break;
      await sleep(GAP_MS);
    }
    returnedAt = Date.now();
  })();
  try {
    let lastTrack = 0;
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore && !(returnedAt && Date.now() - returnedAt >= AFTER_MS) && !(closedAt && Date.now() - closedAt >= 2000)) {
      if (Date.now() - lastTrack >= 5000 && track.length < 80) {
        lastTrack = Date.now();
        track.push(`${sec().toFixed(0)} ${where()} h${r1(bot.health)}${onFire(bot.entity) ? "*" : ""} ${doing()}`);
      }
      await sleep(100);
    }
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("blaze_cage" as never, onCage as never);
    bot.removeListener("walls" as never, onWalls as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
    bot._client.removeListener("damage_event", onDamage);
  }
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
  return { builtOn, calls, walls, ended, died, by, end, lowest: died ? 0 : r1(lowest), call, stopped, built, emergencies, slitEmergencies, beforeLeave, left, leftAt, notes, started, punches, fireballs, mealsEaten, where: at, track, seconds: r1(seconds) };
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const knob of KNOBS as Array<"on" | "off">) {
    test(`18k ${SETUP} knob ${knob} rep ${rep}: ${RIM ? "z18g-s8's throne, the low-health walls at its west edge in the spawn range" : CALL ? "z18g-s8's mc.blazeCage from its place at the call" : "z18g-s8's mc.blazeCage from inside the throne's room, the build's end among the blazes"}`, { timeout: CASE_MS + 300_000 }, async (t) => {
      const o = await runCase(knob, rep);
      const line = `MEASURE ${TAG} ${TREE} ${SETUP}${DELAY0 ? "+delay0" : ""}${BUILD_MS_SET ? `+build${BUILD_MS_SET / 1000}s` : ""} knob ${knob} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, ${/, closed/.test(o.built) ? "the room CLOSED (not the case's way), " : ""}stopped ${o.stopped || "-"}, emergencies ${o.emergencies} (${o.slitEmergencies} at the slits), built on ${o.builtOn}, left ${o.left ? `at ${o.leftAt}` : "no"}${o.beforeLeave ? ", an emergency before leaving" : ""}, punches ${o.punches}, fireballs ${o.fireballs}, meals eaten ${o.mealsEaten}, ${o.seconds} s, at ${o.where}`;
      for (const l of [line, `  calls: ${o.calls}`, ...(RIM ? [`  walls: ${o.walls.join(" | ")}`, `  break_off: ${o.ended.join(" | ")}`] : []), `  call: ${o.call}`, `  built: ${o.built}`, `  before leaving: ${o.beforeLeave}`, `  left: ${o.left}`, `  notes: ${o.notes.join(" | ")}`, `  started: ${o.started.join(" | ")}`, `  track: ${o.track.join("; ")}`]) {
        t.diagnostic(l);
        console.log(l);
        log(l);
      }
    });
  }
}
