// Round 27a on the server (docs/phases/27a.md): z27d's death (snap-ea5cfa01, 85.6 min, "burned to a crisp while fighting Blaze"
// in mc.blazeCage at the fortress's spawner (-140, 70, -440)) at its real place, the line (CAGE27A off: ea5cfa01) against the fix
// (cageTowardBlazeKnobs on: the emergency's step aside never with a mob in a cell its walls take there, `step`; the build's shield
// to a shot only at its stand and the blocks again at once, `salvo`, and no shield of the reflexes beside its walks, `walk`: the
// owner's word of 2026-12-12).
// The fixture 27a-z27d-cage, read offline from a copy of the run's Nether region r.-1.-1 (regionSite.ts): the spawner's platform
// (floor y 69 of nether bricks, the interior x -142..-138, z -442..-438, a rail of one brick with fences on it north, south and
// east, the west side open over a floor one lower, nothing over it), the bot's six blocks of its last emergency and the fires taken
// out; laid where it was in the test server's Nether (a shell round it sealed: 24c's sealShell).
// The run's kit at the call (its observation at -9.3 s before the death: the inventory, the hotbar's order and the wear), the
// sword in the hand, the shield in the offhand; easy (the run's level.dat), the spawner live (range 16, its next wave 10 s in).
// BLAZE27A_CASE:
// - `emergency` (the default): the last emergency's start. The bot where it began (-137.52, 70, -440.01) (its cell (-138, 70, -441),
//   on the line to the one south), alight, food 19 with no saturation, the health brought to 9.1 by a magic hit as the clock starts
//   (the rule due: 5 lost in the run's last 5 s, the hit's 10 here), the run's program word for word: the emergency comes at the
//   build's first pass. The blazes where they last struck from in the run's last 20 s: 14810 over the cell a step north, held
//   (NoAI, no gravity) until the emergency begins and let go then (the rim watch's blaze 3.3 off at the start; 13 s before at
//   (-136.9, 72.1, -441.7), at the east rail's fences; x -137.0 here, off the fence's post), 14599 at the south rail, 15109 at the east
//   rail, 14734 15 off west at range and 14777 north-west outside (BLAZE27A_HOLD=0: 14810 free from the start). The rep ends a
//   second after the first emergency's heal, at a death, or at BLAZE27A_MS (90 s).
// - `call`: the build's second turn under fire (the owner's word of 2026-12-12: the build defends at a salvo only at its stand and
//   builds on at once): the bot where the emergency's heal ended (-141.5, 70, -438.5), its walls dug back, at 20, food 20 with no
//   saturation, not alight; four blazes where they shot from then: 14599 over the floor at (-139.1, 71.1, -441.5), 15109 and 14810
//   at the east rail, 14734 outside 15 off at (-150.4, 74, -428.2); the run's program: the build from there. The rep ends 2 s after
//   the build's end (its `built:` note), at a death or at BLAZE27A_MS (150 s). Measured besides: the blocks the build placed (not
//   an emergency's) per 10 s of the build's own time, and each salvo's gap to the next block: a salvo, the small fireballs of one
//   blaze spawned within 24 of the bot less than 1 s apart; its end, when its last fireball is gone (1.5 s at most); the gap, from
//   there to the next block of the build, for the salvos that ended while the build went on.
// BLAZE27A_KNOB: which of the knobs the arms turn (`all`, the default; or a list of `step`, `salvo`, `walk`), the others as
// CAGE27A leaves them (CAGE27A=off BLAZE27A_KNOB=salvo,walk: the line against the owner's word of 2026-12-12 alone).
// BLAZE27A_ARMS ("line,fix"; the order turned every other rep), BLAZE27A_REPS (3), BLAZE27A_LOG (a file for the events).
// Measured (one MEASURE line a rep, an EMERG line an emergency): died and by what, the lowest health, the blocks the bot placed in
// the room's box and when the first went in, the emergencies (where, at what health, the stand, the first walls, enclosed and when,
// the blows and fireballs while walling, healed), the fireballs, the build's notes. Asserted: nothing (a measure).
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells, watchHealthLoss } from "./breakOff";
import { cageTowardBlazeKnobs } from "./blazeCage";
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

type P = { x: number; y: number; z: number };
const ARMS = (process.env.BLAZE27A_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((s): s is "line" | "fix" => s === "line" || s === "fix");
const REPS = Math.max(1, Number(process.env.BLAZE27A_REPS ?? 3));
const CASE = process.env.BLAZE27A_CASE === "call" ? "call" : "emergency";
const KNOBS_TURNED = (process.env.BLAZE27A_KNOB ?? "all").split(",").map((s) => s.trim());
const KNOB = KNOBS_TURNED.join("+");
const CASE_MS = Number(process.env.BLAZE27A_MS ?? (CASE === "call" ? 150_000 : 90_000));
const HOLD = process.env.BLAZE27A_HOLD !== "0";
const LOG = process.env.BLAZE27A_LOG ?? "";
const TAG = "b27a";
const MODEL_TURN_MS = 3000;
const SITE = "27a-z27d-cage";
const SPAWNER: P = { x: -140, y: 70, z: -440 };
/** The room's box: the interior and its rail, the floor to over the roof (the blocks the bot places there counted). */
const BOX = { x0: -143, x1: -137, y0: 69, y1: 74, z0: -443, z1: -437 };
const INTERIOR = { x0: -142, x1: -138, y0: 70, y1: 72, z0: -442, z1: -438 };
const YAW = 180;
/** The run's program word for word (its last call, at -113.8 s). */
const CAGE = "const r = await mc.blazeCage({rods:7, minutes:7});\nlog(r);\nreturn mc.observe();";

interface Start {
  bot: P;
  health: number;
  food: number;
  alight: boolean;
  /** The blazes: where, and whether held until the emergency begins. */
  blazes: Array<{ at: P; id: string; held?: boolean }>;
}

const STARTS: Record<"emergency" | "call", Start> = {
  emergency: {
    bot: { x: -137.52, y: 70, z: -440.01 },
    health: 9.1,
    food: 19,
    alight: true,
    blazes: [
      { at: { x: -137.0, y: 72.8, z: -441.7 }, id: "14810", held: HOLD },
      { at: { x: -138.3, y: 72.3, z: -437.1 }, id: "14599" },
      { at: { x: -137.0, y: 71.7, z: -439.1 }, id: "15109" },
      { at: { x: -150.4, y: 74, z: -428.3 }, id: "14734" },
      { at: { x: -143.2, y: 74, z: -445.2 }, id: "14777" }
    ]
  },
  call: {
    bot: { x: -141.5, y: 70, z: -438.5 },
    health: 20,
    food: 20,
    alight: false,
    blazes: [
      { at: { x: -139.1, y: 71.1, z: -441.5 }, id: "14599" },
      { at: { x: -137.0, y: 71.7, z: -439.1 }, id: "15109" },
      { at: { x: -137.0, y: 72.8, z: -441.7 }, id: "14810" },
      { at: { x: -150.4, y: 74, z: -428.2 }, id: "14734" }
    ]
  }
};

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;
const KNOBS_WERE = { ...cageTowardBlazeKnobs };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

function setArm(arm: "line" | "fix"): void {
  Object.assign(cageTowardBlazeKnobs, KNOBS_WERE);
  const on = arm === "fix";
  for (const k of ["step", "salvo", "walk"] as const) if (KNOBS_TURNED.includes("all") || KNOBS_TURNED.includes(k)) cageTowardBlazeKnobs[k] = on;
}

before(async () => {
  arena = await openArena("Blaze27a");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  // The health's drops counted from the start (the emergency's rule reads them; the reflexes install it at their first start).
  watchHealthLoss(arena.bot);
  // The run's difficulty (its level.dat: 1, easy), the test servers' own.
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
  Object.assign(cageTowardBlazeKnobs, KNOBS_WERE);
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await clearBox().catch(() => undefined);
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:0s}`).catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob, item and projectile of the box and round it. */
async function clearBox(): Promise<void> {
  const K = readSite(SITE).kept;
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

/** 24c's sealShell: the shell round the box closed with netherrack where it is air or lava (the test world's own lava out). */
async function sealShell(K: SiteFixture["kept"]): Promise<void> {
  const [x0, y0, z0, x1, y1, z1] = [K.x0 - 1, K.y0 - 1, K.z0 - 1, K.x1 + 1, K.y1 + 1, K.z1 + 1];
  const faces: Array<[number, number, number, number, number, number]> = [
    [x0, y1, z0, x1, y1, z1],
    [x0, y0, z0, x1, y0, z1],
    [x0, y0, z0, x0, y1, z1],
    [x1, y0, z0, x1, y1, z1],
    [x0, y0, z0, x1, y1, z0],
    [x0, y0, z1, x1, y1, z1]
  ];
  for (const [a, b, c, d, e, f] of faces) {
    for (const what of ["lava", "air", "cave_air"]) await nether(`fill ${a} ${b} ${c} ${d} ${e} ${f} minecraft:netherrack replace minecraft:${what}`);
  }
}

/** The fixture's cells the world (the client's view) holds otherwise, set (21a's layDiff); the fires out, the spawner set below. */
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
      for (let n = 0; n < length; n++) {
        const x = K.x0 + dx + n;
        const want = /^minecraft:(soul_)?fire/.test(site.palette[i]) ? "minecraft:air" : site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the box is not loaded at the client at ${x},${y},${z}`);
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
    await sealShell(K);
    left = [];
    const n = await layDiff(site, left);
    passes.push(n);
    set += n;
    if (n === 0) break;
    await sleep(3000);
  }
  log(`laid ${SITE} in ${((Date.now() - t) / 1000).toFixed(1)} s: ${set} cells set (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.join(" | ")}` : ""}`);
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  if (bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z))?.name !== "spawner") {
    await nether(`setblock ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:blaze"}},RequiredPlayerRange:0s}`);
    await eventually(() => bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z))?.name === "spawner", "the spawner set", 5000);
  }
  await clearBox();
}

function worn(item: string, left: number): string {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** The run's kit at -9.3 s (its inventory, the hotbar's order and the wear of its equipment and hotbar records), the sword in the hand. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  const armour: Array<[string, string, number]> = [["head", "golden_helmet", 0.69], ["chest", "iron_chestplate", 0.88], ["legs", "iron_leggings", 0.88], ["feet", "iron_boots", 0.86]];
  for (const [slot, item, left] of armour) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.82)}`);
  const hotbar = ["minecraft:cooked_mutton 6", "minecraft:cobblestone 2", "minecraft:cooked_porkchop 8", `${worn("stone_pickaxe", 0.8)} 1`, "minecraft:nether_bricks 18", `${worn("iron_pickaxe", 0.33)} 1`, "minecraft:netherrack 64", `${worn("iron_sword", 0.67)} 1`, "minecraft:cooked_chicken 10"];
  for (const [i, what] of hotbar.entries()) await arena.cmd(`item replace entity {bot} hotbar.${i} with ${what}`);
  const items: Array<[string, number]> = [["oak_planks", 8], ["iron_ingot", 10], ["iron_helmet", 1], ["coal", 12], ["furnace", 1], ["dark_oak_door", 3], ["oak_log", 29], ["feather", 10], ["dark_oak_planks", 1], ["netherrack", 13], ["cooked_beef", 29], ["shield", 2], ["crafting_table", 1], ["stick", 2], ["birch_log", 2], ["gravel", 11], ["oak_boat", 2], ["flint_and_steel", 1], ["water_bucket", 1], ["white_wool", 4]];
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.slots[43]?.name === "iron_sword" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the run's kit", 10000);
  bot.setQuickBarSlot(7);
  await readyShield(bot).catch(() => false);
}

async function healthTo(health: number, food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  // The saturation drained (the run's bar: 20 falling to 19 at -7.4 s), then the health and the bar.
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

const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];
const CAGE_BLOCKS = new Set(["cobblestone", "nether_bricks", "netherrack"]);
const inBoxP = (p: P, b: typeof BOX): boolean => p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1 && p.z >= b.z0 && p.z <= b.z1;

interface Emerg {
  at: number;
  health: number;
  cell: string;
  atHand: string;
  passed: string;
  step: string;
  walls: string;
  word: string;
  first: string;
  enclosedAfter: number | null;
  blows: number;
  fireballs: number;
  lowest: number;
  healedAt: number | null;
}

interface Outcome {
  died: boolean;
  by: string;
  end: number;
  lowest: number;
  placed: number;
  dug: number;
  firstPlacedAt: number | null;
  standing: number;
  emergs: Emerg[];
  fireballs: number;
  blows: number;
  notes: string[];
  calls: string[];
  track: string[];
  seconds: number;
  where: string;
  /** The build's own: its blocks (not an emergency's), its seconds (the call's less the emergencies'), closed or not. */
  buildPlaced: number;
  buildSeconds: number;
  built: string;
  /** Each salvo that ended while the build went on: the gap to the build's next block (null: none came; "e": an emergency began first). */
  gaps: Array<number | null | "e">;
  salvos: number;
}

async function runCase(arm: "line" | "fix", rep: number): Promise<Outcome> {
  const bot = arena.bot;
  setArm(arm);
  const s = STARTS[CASE];
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  await layPlace();
  await runKit();
  await nether(`tp {bot} ${s.bot.x} ${s.bot.y} ${s.bot.z} ${YAW} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(s.bot.x, s.bot.y, s.bot.z)) < 0.3 && bot.entity.onGround, "the bot in its place", 20000);
  await clearBox();
  await healthTo(20, s.food);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await arena.cmd("effect clear {bot} minecraft:fire_resistance");
  await eventually(() => !Object.values(bot.entities).some((e) => e !== bot.entity && e.name === "blaze"), "the box's mobs gone at the client", 5000).catch(() => undefined);
  // Alight (the emergency's case): a fire in the body's cell a moment, then out.
  if (s.alight) {
    const cell = { x: Math.floor(s.bot.x), y: Math.floor(s.bot.y + 0.2), z: Math.floor(s.bot.z) };
    await nether(`setblock ${cell.x} ${cell.y} ${cell.z} minecraft:fire`);
    await eventually(() => onFire(bot.entity), "the bot alight", 5000).catch(() => undefined);
    await nether(`setblock ${cell.x} ${cell.y} ${cell.z} minecraft:air`);
  }
  for (const b of s.blazes) {
    const nbt = `PersistenceRequired:1b,Tags:["${TAG}","${TAG}B${b.id}"]${b.held ? ",NoAI:1b,NoGravity:1b" : ""}`;
    const out = await summonArmed(nether, `summon minecraft:blaze ${b.at.x} ${b.at.y} ${b.at.z} {${nbt}}`);
    if (!/Summoned/.test(out)) throw new Error(out);
  }
  await eventually(() => Object.values(bot.entities).filter((m) => m.name === "blaze").length >= s.blazes.length, "the blazes at the client", 5000).catch(() => undefined);
  // The health as the clock starts (the emergency's case: 9.1, the hit makes the rule due as the run's 5 s of loss did).
  for (let i = 0; i < 4 && bot.health > s.health + 0.4; i++) {
    await arena.cmd(`damage {bot} ${(bot.health - s.health).toFixed(1)} minecraft:magic`);
    await sleep(300);
  }
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:16s,Delay:200s}`);
  // The room's box as it stands at the start (the blocks the bot places there counted against it).
  const startSolid = new Set<string>();
  for (let x = BOX.x0; x <= BOX.x1; x++) for (let y = BOX.y0; y <= BOX.y1; y++) for (let z = BOX.z0; z <= BOX.z1; z++) if (bot.blockAt(new Vec3(x, y, z))?.boundingBox === "block") startSolid.add(`${x},${y},${z}`);
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const notes: string[] = [];
  const calls: string[] = [];
  const track: string[] = [];
  const emergs: Emerg[] = [];
  let emerg: Emerg | null = null;
  let healedFirstAt: number | null = null;
  let lowest = bot.health;
  let fireballs = 0;
  let blows = 0;
  let placed = 0;
  let dug = 0;
  let firstPlacedAt: number | null = null;
  let by = "";
  // The build's spans: an emergency from its `begun` to the build's note of it (after the dig back); the build's end at `built:`.
  let inEmergency = false;
  let emergMs = 0;
  let emergFrom = 0;
  let builtAt: number | null = null;
  let built = "";
  const buildBlocks: number[] = [];
  // The salvos: small fireballs by shooter (the blaze nearest their spawn), a burst while they come less than 1 s apart.
  const bursts = new Map<number, { last: number; live: Set<number>; endAt: number | null }>();
  const fireballOf = new Map<number, number>();
  const salvoEnds: number[] = [];
  const emergStarts: number[] = [];
  let salvos = 0;
  const deathsBefore = deaths;
  let over = false;
  const where = (): string => fmt(bot.entity.position);
  const doing = (): string => arena.body.reflexes.reacting ?? (arena.body.busy ? `program${arena.body.activity.fighting ? " fighting" : ""}` : "-");
  const release = async (): Promise<void> => {
    for (const b of s.blazes.filter((x) => x.held)) await nether(`data merge entity @e[tag=${TAG}B${b.id},limit=1] {NoAI:0b,NoGravity:0b}`).catch(() => undefined);
  };
  const onCage = (what: unknown): void => {
    const text = typeof what === "string" ? what : JSON.stringify(what);
    if (notes.length < 50) notes.push(`${sec().toFixed(1)} ${text.slice(0, 240)}`);
    if (/^emergency begun/.test(text) && !inEmergency) {
      inEmergency = true;
      emergFrom = Date.now();
      emergStarts.push(sec());
    }
    if (/^\d+ s: emergency (while|on the way|while closing)/.test(text) && inEmergency) {
      inEmergency = false;
      emergMs += Date.now() - emergFrom;
    }
    const b = /^\d+ s: built: (.*)$/.exec(text);
    if (b && builtAt === null) {
      builtAt = sec();
      built = b[1].slice(0, 120);
    }
    if (/^emergency begun/.test(text)) {
      if (!emergs.length) void release();
      emerg = { at: r1(sec()), health: r1(bot.health), cell: /^emergency begun at \(([^)]*)\)/.exec(text)?.[1] ?? "", atHand: /at hand (.*)$/.exec(text)?.[1] ?? "", passed: "", step: "", walls: "", word: "", first: "", enclosedAfter: null, blows: 0, fireballs: 0, lowest: bot.health, healedAt: null };
      emergs.push(emerg);
    }
    if (/^emergency: passed over/.test(text) && emerg && !emerg.passed) emerg.passed = text.replace(/^emergency: passed over /, "");
    if (/^emergency: the walk to /.test(text) && emerg && !emerg.step) emerg.step = text.replace(/^emergency: the walk to /, "");
    if (/^emergency walled in at/.test(text) && emerg) {
      emerg.walls = /at \(([^)]*)\) with (\d+ of \d+) blocks/.exec(text)?.slice(1).join(" ") ?? "";
      emerg.word = /not enclosed/.test(text) ? "not enclosed" : "enclosed";
      emerg.first = /enclosed \((.*)\)$/.exec(text)?.[1] ?? "";
    }
    if (/^emergency healed at/.test(text) && emerg) {
      emerg.healedAt = r1(sec());
      emerg = null;
      if (healedFirstAt === null) healedFirstAt = sec();
    }
    log(`${sec().toFixed(2)} CAGE ${text}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    if (emerg && bot.health > 0) emerg.lowest = Math.min(emerg.lowest, bot.health);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    if (type === "fireball") fireballs++;
    if (type === "mob_attack") blows++;
    if (emerg && emerg.enclosedAfter === null) {
      if (type === "fireball") emerg.fireballs++;
      else if (type === "mob_attack") emerg.blows++;
    }
    if (type !== "on_fire" && type !== "in_fire") log(`${sec().toFixed(2)} HURT ${type} h${r1(bot.health)} ${cause?.name ?? ""}${cause?.position ? ` from ${fmt(cause.position)}` : ""} at ${where()} shield ${bot.usingHeldItem ? "up" : "down"} ${doing()}`);
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava|withered|fire|crisp/.test(text)) by = text;
  };
  const onBlock = (old: { name?: string; boundingBox?: string } | null, now: { name?: string; boundingBox?: string; position: Vec3 }): void => {
    const p = now.position;
    if (!inBoxP(p, BOX) || deaths !== deathsBefore) return;
    const was = old?.boundingBox === "block";
    const is = now.boundingBox === "block";
    if (!was && is && CAGE_BLOCKS.has(now.name ?? "")) {
      placed++;
      if (!inEmergency && builtAt === null) buildBlocks.push(sec());
      log(`${sec().toFixed(2)} BLOCK ${now.name} at (${p.x},${p.y},${p.z})${inEmergency ? " (emergency)" : builtAt !== null ? " (built)" : ""} from ${where()}`);
      if (firstPlacedAt === null) firstPlacedAt = r1(sec());
    } else if (was && !is) dug++;
  };
  function enclosedNow(): boolean {
    const p = bot.entity.position;
    const f = { x: Math.floor(p.x), y: Math.floor(p.y + 0.2), z: Math.floor(p.z) };
    for (const dy of [0, 1]) {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (bot.blockAt(new Vec3(f.x + dx, f.y + dy, f.z + dz))?.boundingBox !== "block") return false;
      }
    }
    return true;
  }
  const onSpawn = (e: { id: number; name?: string; position?: Vec3 }): void => {
    if (e.name !== "small_fireball" || !e.position || !bot.entity?.position || e.position.distanceTo(bot.entity.position) > 24) return;
    let shooter: { id: number; d: number } | null = null;
    for (const m of Object.values(bot.entities)) {
      if (m.name !== "blaze" || !m.position) continue;
      const d = m.position.offset(0, 0.9, 0).distanceTo(e.position);
      if (d < 3 && (!shooter || d < shooter.d)) shooter = { id: m.id, d };
    }
    const who = shooter?.id ?? -1;
    const now = sec();
    let burst = bursts.get(who);
    if (!burst || now - burst.last > 1) {
      burst = { last: now, live: new Set(), endAt: null };
      bursts.set(who, burst);
      salvos++;
      log(`${now.toFixed(2)} SALVO from B${who} at ${fmt(e.position)}${inEmergency ? " (emergency)" : ""}`);
    }
    burst.last = now;
    burst.live.add(e.id);
    fireballOf.set(e.id, who);
  };
  const onGone = (e: { id: number }): void => {
    const who = fireballOf.get(e.id);
    if (who === undefined) return;
    fireballOf.delete(e.id);
    const burst = bursts.get(who);
    if (!burst) return;
    burst.live.delete(e.id);
  };
  /** The bursts over now (none live, the last spawned more than 1 s ago, or 1.5 s after it at most): their ends. */
  const burstsOver = (): void => {
    const now = sec();
    for (const [who, burst] of bursts) {
      if (now - burst.last < 0.35) continue;
      if (burst.live.size > 0 && now - burst.last < 1.5) continue;
      const end = burst.live.size > 0 ? burst.last + 1.5 : now;
      if (!inEmergency && builtAt === null) salvoEnds.push(end);
      log(`${now.toFixed(2)} SALVO END B${who}${inEmergency ? " (emergency)" : builtAt !== null ? " (built)" : ""}`);
      bursts.delete(who);
    }
  };
  let ticks = 0;
  const onTick = (): void => {
    burstsOver();
    ticks++;
    const e = bot.entity;
    if (!e?.position || bot.health <= 0) return;
    if (emerg && emerg.enclosedAfter === null && enclosedNow()) emerg.enclosedAfter = r1(sec() - emerg.at);
    if (!logFile || ticks % (emerg ? 2 : 10) !== 0) return;
    const near = Object.values(bot.entities)
      .filter((m) => m !== e && m.name === "blaze" && m.position && m.position.distanceTo(e.position) <= 6)
      .map((m) => `B${m.id}:${r1(m.position.distanceTo(e.position))}(${r1(m.position.x - e.position.x)},${r1(m.position.y - e.position.y)},${r1(m.position.z - e.position.z)})`)
      .join(" ");
    log(`${sec().toFixed(2)} ${emerg ? "E" : "T"} ${fmt(e.position)} ${e.onGround ? "G" : "-"} h${r1(bot.health)} f${bot.food}${onFire(e) ? " ALIGHT" : ""}${bot.usingHeldItem ? " USE" : ""} ${bot.heldItem?.name ?? "-"}${enclosedNow() ? " ENCL" : ""} ${doing()} | ${near}`);
  };
  bot.on("blaze_cage" as never, onCage as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot.on("blockUpdate", onBlock as never);
  bot.on("entitySpawn", onSpawn as never);
  bot.on("entityGone", onGone as never);
  bot._client.on("damage_event", onDamage);
  log(`==== ${CASE} ${KNOB} ${arm} rep ${rep} at ${where()} health ${r1(bot.health)} food ${bot.food}${onFire(bot.entity) ? " alight" : ""} blazes ${s.blazes.length}${s.blazes.some((b) => b.held) ? " (14810 held)" : ""} knobs ${JSON.stringify(cageTowardBlazeKnobs)}`);
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      const from = sec();
      const result = (await arena.body.runProgram(CAGE, { timeoutMs: 600_000 }).catch((error: unknown) => ({ status: "threw", error: String(error) }))) as unknown as { status?: string; error?: unknown };
      const why = result.error === undefined ? "" : `: ${(typeof result.error === "string" ? result.error : JSON.stringify(result.error)).slice(0, 140)}`;
      const text = `${from.toFixed(1)} cage ${(sec() - from).toFixed(1)} s ${result.status ?? "?"}${why}`;
      calls.push(text);
      log(`${sec().toFixed(2)} PROGRAM ${text}`);
      if (over || deaths !== deathsBefore) break;
      await sleep(MODEL_TURN_MS);
    }
  })();
  let lastTrack = 0;
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore) {
      if (CASE === "emergency" && healedFirstAt !== null && sec() - healedFirstAt > 1) break;
      if (CASE === "call" && builtAt !== null && sec() - builtAt > 2) break;
      if (Date.now() - lastTrack >= 5000 && track.length < 40) {
        lastTrack = Date.now();
        track.push(`${sec().toFixed(0)} ${where()} h${r1(bot.health)}${onFire(bot.entity) ? "*" : ""} f${bot.food} ${doing()}`);
      }
      await sleep(100);
    }
  } finally {
    over = true;
    bot.removeListener("blaze_cage" as never, onCage as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("blockUpdate", onBlock as never);
    bot.removeListener("entitySpawn", onSpawn as never);
    bot.removeListener("entityGone", onGone as never);
    bot._client.removeListener("damage_event", onDamage);
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  if (inEmergency) emergMs += Date.now() - emergFrom;
  const buildSeconds = r1((builtAt ?? seconds) - emergMs / 1000);
  const gaps = salvoEnds.map((end): number | null | "e" => {
    const next = buildBlocks.find((t) => t >= end);
    if (emergStarts.some((at) => at >= end && (next === undefined || at < next))) return "e";
    return next === undefined ? null : Math.round((next - end) * 100) / 100;
  });
  const at = where();
  const end = died ? 0 : r1(bot.health);
  let standing = 0;
  if (!died) for (let x = BOX.x0; x <= BOX.x1; x++) for (let y = BOX.y0; y <= BOX.y1; y++) for (let z = BOX.z0; z <= BOX.z1; z++) if (!startSolid.has(`${x},${y},${z}`) && bot.blockAt(new Vec3(x, y, z))?.boundingBox === "block") standing++;
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:0s}`).catch(() => undefined);
  await clearBox();
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, end, lowest: died ? 0 : r1(lowest), placed, dug, firstPlacedAt, standing, emergs, fireballs, blows, notes, calls, track, seconds: r1(seconds), where: at, buildPlaced: buildBlocks.length, buildSeconds, built: builtAt === null ? "not built" : `${built} (at ${r1(builtAt)} s)`, gaps, salvos };
}

for (let rep = 1; rep <= REPS; rep++) {
  const order = rep % 2 === 1 ? ARMS : [...ARMS].reverse();
  for (const arm of order) {
    const title =
      CASE === "emergency"
        ? `27a emergency (${KNOB}) ${arm} rep ${rep}: z27d's last emergency at (-137.52, 70, -440.01), 9.1 alight, a blaze over the step north${HOLD ? " (held till it begins)" : ""}, four more`
        : `27a call (${KNOB}) ${arm} rep ${rep}: z27d's build from the heal's end at (-141.5, 70, -438.5), 20, six blazes (four at the rail and over the floor, two outside)`;
    test(title, { timeout: CASE_MS + 300_000 }, async (t) => {
      const o = await runCase(arm, rep);
      const line = `MEASURE ${TAG} ${CASE} ${KNOB} ${arm} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, placed ${o.placed} in the room's box (the first at ${o.firstPlacedAt === null ? "never" : `${o.firstPlacedAt} s`}), dug ${o.dug}, standing at the end ${o.standing}, emergencies ${o.emergs.length}, fireballs ${o.fireballs}, blows ${o.blows}, ${o.seconds} s, at ${o.where}`;
      const shown = o.gaps.filter((g): g is number => typeof g === "number").sort((a, b) => a - b);
      const median = shown.length ? shown[Math.floor(shown.length / 2)] : null;
      const buildLine = `  BUILD ${TAG} ${CASE} ${KNOB} ${arm} rep ${rep}: ${o.buildPlaced} blocks of the build in ${o.buildSeconds} s of its own (${o.buildSeconds > 0 ? r1((o.buildPlaced / o.buildSeconds) * 10) : 0} per 10 s); ${o.built}; salvos ${o.salvos}, ${o.gaps.length} ended while it built, the gap to the next block median ${median ?? "-"} s, max ${shown.length ? shown[shown.length - 1] : "-"} s, ${o.gaps.filter((g) => g === null).length} with no block after, ${o.gaps.filter((g) => g === "e").length} with an emergency first; gaps ${o.gaps.map((g) => (g === null ? "-" : g === "e" ? "e" : g.toFixed(2))).join(" ")}`;
      const emergLines = o.emergs.map((m, i) => `  EMERG ${i + 1} at ${m.at} s at (${m.cell}), health ${m.health}${m.atHand ? `, at hand ${m.atHand}` : ""}${m.passed ? ` [passed over ${m.passed}]` : ""}${m.step ? ` {walk to ${m.step}}` : ""}: walls ${m.walls || "-"} ${m.word || "-"} (${m.first || "-"}), enclosed ${m.enclosedAfter === null ? "never" : `${m.enclosedAfter} s in`}, while walling ${m.blows} blows ${m.fireballs} fireballs, lowest ${r1(m.lowest)}, healed ${m.healedAt === null ? "never" : `at ${m.healedAt} s`}`);
      for (const l of [line, buildLine, ...emergLines, `  calls: ${o.calls.join(" | ")}`, `  notes: ${o.notes.join(" | ")}`, `  track: ${o.track.join("; ")}`]) {
        t.diagnostic(l);
        console.log(l);
        log(l);
      }
    });
  }
}
