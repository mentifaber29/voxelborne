// Round 18l on the server (docs/phases/18l.md): z18e-s6 (the line b04da667, server 6, 264.7 min, "EvalBot was slain by
// Zombified Piglin" in the Nether at (-1641, 60, 1978)). Its mc.blazeCage at the fortress's blaze spawner (-1652, 63, 1870), a
// throne 3 high under the rock (the platform's floor y 62, a stair of two steps east down to the corridor at floor y 59): the room
// planned 3 high with a middle wall, the blazes fended off with the sword, three wall cells given up on (blocked), then at
// 263.57 min flee_group from "2 zombified_piglin (nearest 1.5), 2 blaze (nearest 1.9)", the piglins angry already (the body took
// them for hostile before their first blow): four group flights in 70 s, the piglins striking during each, dead in a corridor
// with a wither skeleton. The death world's entities (offline copy) hold a piglin at 19.06 of 20: the sweep's 1 through its armour.
//
// Cases (SWEEP18L, a comma list):
//   rule  the game's sweep (1.21.11) measured against shield.ts sweepWouldHit in the overworld arena: a held-still blaze 2.4 in
//         front of the bot and a held-still zombified piglin placed about it, one full-charge iron sword hit at the blaze from
//         the ground, the piglin's health read after.
//   cage  the drill on the run's place: the fixture 18l-z18e-s6-spawner (server 6's region files at the death read offline by
//         regionSite.ts; the bot's 21 cobblestones of the cage air again: the place at the call) laid in place before each rep
//         (10p's layDiff), the spawner the world's own and live; the run's kit at the call (turn 438's observation), the bot where
//         findSpawner left it (-1641.5, 60, 1871.8) facing north, the mobs of that observation (two blazes in the room, three
//         zombified piglins: one by the stair 3.8 off, two 23 north) summoned where it saw them; natural spawning off, easy,
//         vanilla perception, the End run's mode (the bow kept). The model's program word for word, again 3.5 s after it
//         returns (its turn) until the rep's time is up or a death. Every hit of the bot logged with its caller, the bot's
//         ground and the piglins about the target; every piglin the bot hurt (the client's damage event, the bot its cause);
//         the piglins angry at the server (1.21.11's anger_end_time against the game time) at the end.
// The knob: shield.ts sweepKnobs.margin, the sweep's reach read with the client's lag (on: SWEEP18L_MARGIN, default 0.5; off: 0,
// the line b04da667). SWEEP18L_KNOBS the arms of a pair ("off,on"), SWEEP18L_REPS the pairs, SWEEP18L_MS a rep's time (default
// 100 s), SWEEP18L_GAP the model's turn (3.5 s), SWEEP18L_LOG a file for the event log, SWEEP18L_TREE a tree's name for the MEASURE line.
// One MEASURE line a rep: dead (by what), the lowest health, the piglins the bot hurt (by its sweep or struck), the first, the
// piglins angry at the server at the end, the bot's hits (from the ground), the piglins' blows, the flights, the rods, the calls.
// Run with: npx tsx tools/coordinator/lockrun.ts 7 "18l drill" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/sweep18l.itest.ts
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { setEndRun } from "./bowLock";
import { forgetCaution } from "./caution";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield, sweepKnobs, sweepWouldHit } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { armed, summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.SWEEP18L ?? "cage").split(",").map((s) => s.trim());
const KNOBS = (process.env.SWEEP18L_KNOBS ?? "off,on").split(",").map((s) => s.trim()).filter((s) => s === "on" || s === "off");
const REPS = Math.max(1, Number(process.env.SWEEP18L_REPS ?? 1));
const CASE_MS = Number(process.env.SWEEP18L_MS ?? 100_000);
const GAP_MS = Number(process.env.SWEEP18L_GAP ?? 3_500);
const LOG = process.env.SWEEP18L_LOG ?? "";
const TREE = process.env.SWEEP18L_TREE ?? "";
const TAG = "s18l";
const SITE = "18l-z18e-s6-spawner";
const SPAWNER = { x: -1652, y: 63, z: 1870 };

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const r2 = (v: number): number => Math.round(v * 100) / 100;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

let arena: Arena;
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;
const nether = (c: string): Promise<string> => inDim("the_nether", c);

before(async () => {
  arena = await openArena("Sweep18l");
  useArena(arena);
  await arena.cmd("difficulty easy");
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
  if (ONLY.includes("cage")) {
    await clearBox().catch(() => undefined);
    await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:16s}`).catch(() => undefined);
    await unloadSite(nether, readSite(SITE)).catch(() => undefined);
    await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
    await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
    await sleep(1000);
  }
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The round's knob for a rep (on: the fix, the sweep's reach read with SWEEP18L_MARGIN, default 0.5; off: the line b04da667, 0). */
const MARGIN = Number(process.env.SWEEP18L_MARGIN ?? 0.5);
function KNOB_SET(on: boolean): void {
  sweepKnobs.margin = on ? MARGIN : 0;
}
function KNOB_RESET(): void {
  sweepKnobs.margin = 0.5;
}

if (ONLY.includes("rule")) {
  test("18l rule: the game's sweep about a blaze struck from the ground, against sweepWouldHit", { timeout: 600_000 }, async (t) => {
    const bot = arena.bot;
    const o = arena.origin;
    // Piglin offsets from the blaze (dx along the look, dy, dz across).
    const cases: Array<[string, number, number, number]> = [
      ["beside 2.7", 0, 0, 1.2],
      ["beyond 3.2", 0.6, 0, 1.2],
      ["beyond 3.5", 1.0, 0, 1.0],
      ["behind 3.8", 1.4, 0, 0],
      ["behind 3.9", 1.5, 0, 0.3],
      ["up1 beside 2.9", 0, 1, 1.2],
      ["up1 beyond 3.4", 0.7, 1, 1.0],
      ["up2 beside", 0, 2.0, 1.0],
      ["side 1.55", 0, 0, 1.55],
      ["near side 2.0", -0.8, 0, 1.4]
    ];
    for (const [label, dx, dy, dz] of cases) {
      await arena.reset();
      await arena.cmd("item replace entity {bot} weapon.mainhand with minecraft:iron_sword");
      await eventually(() => bot.heldItem?.name === "iron_sword", "the sword in the hand", 5000);
      const b = { x: o.x + 0.5 + 2.4, y: o.y, z: o.z + 0.5 };
      const p = { x: b.x + dx, y: o.y + dy, z: b.z + dz };
      if (dy > 0) await arena.cmd(`setblock ${Math.floor(p.x)} ${o.y + dy - 1} ${Math.floor(p.z)} minecraft:stone`);
      await arena.cmd(`summon minecraft:blaze ${b.x} ${b.y} ${b.z} {NoAI:1b,Silent:1b,Tags:["${TAG}","${TAG}b"]}`);
      // bows2 (docs/phases/bows2.md): armed as a real one and proven, the owner's question 84 (bows1 kept it bare: NoAI, a body beside the blaze in the sweep's way; it never strikes).
      await summonArmed(arena.cmd, `summon minecraft:zombified_piglin ${p.x} ${p.y} ${p.z} {NoAI:1b,Silent:1b,Tags:["${TAG}","${TAG}p"]}`);
      await eventually(() => Object.values(bot.entities).some((e) => e.name === "blaze") && Object.values(bot.entities).some((e) => e.name === "zombified_piglin"), "the mobs at the client", 5000);
      await sleep(1200);
      const blaze = Object.values(bot.entities).find((e) => e.name === "blaze")!;
      const piglin = Object.values(bot.entities).find((e) => e.name === "zombified_piglin")!;
      await bot.lookAt(blaze.position.offset(0, 1.0, 0), true);
      await sleep(700);
      KNOB_SET(false);
      const predicted = !!sweepWouldHit(bot, blaze);
      KNOB_SET(true);
      const withMargin = !!sweepWouldHit(bot, blaze);
      KNOB_RESET();
      const feet = r2(piglin.position.distanceTo(bot.entity.position));
      const ground = bot.entity.onGround;
      bot.attack(blaze);
      await sleep(600);
      const health = /: ([\d.]+)f/.exec(await arena.cmd(`data get entity @e[tag=${TAG}p,limit=1] Health`))?.[1] ?? "?";
      const blazeHealth = /: ([\d.]+)f/.exec(await arena.cmd(`data get entity @e[tag=${TAG}b,limit=1] Health`))?.[1] ?? "?";
      const line = `RULE ${label}: piglin at feet ${feet}, offset (${dx}, ${dy}, ${dz}); on ground ${ground}; sweepWouldHit ${predicted} (with the margin ${withMargin}); blaze ${blazeHealth}; piglin ${health}${Number(health) < 20 ? " SWEPT" : ""}${(Number(health) < 20) !== predicted ? " MISMATCH" : ""}`;
      console.log(line);
      t.diagnostic(line);
    }
  });
}

// ---- the drill on the run's place ---------------------------------------------------------------------------------

/** The bot's own blocks at the death: the cage's 21 cobblestones (the only cobblestone in the box), air again. */
const OWN_BLOCK = "minecraft:cobblestone";
/** The bot at the call: where findSpawner left it, facing north (F3 yaw 178.7). */
const START: P = { x: -1641.5, y: 60, z: 1871.8 };
/** Turn 438's "Entities in sight within 32" at the call. */
const MOBS: Array<{ kind: string; at: P; name: string }> = [
  { kind: "zombified_piglin", at: { x: -1644.3, y: 61, z: 1869.4 }, name: "47153" },
  { kind: "blaze", at: { x: -1648.9, y: 63, z: 1869.8 }, name: "47208" },
  { kind: "blaze", at: { x: -1651.6, y: 64, z: 1870.6 }, name: "47209" },
  { kind: "zombified_piglin", at: { x: -1642, y: 60, z: 1848.8 }, name: "47152" },
  { kind: "zombified_piglin", at: { x: -1641.3, y: 60, z: 1848.6 }, name: "47154" }
];
const PIGLINS = MOBS.filter((m) => m.kind === "zombified_piglin");
/** The model's program (turn 439, and 440 after the flight), word for word. */
const CAGE = "return await mc.blazeCage({spawner:{x:-1652,y:63,z:1870},rods:7,minutes:7});";

/** Every mob, item and projectile of the box and round it. */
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

/** The fixture's cells the world (the client's view) holds otherwise, set (10p's layDiff); fires and the bot's cobblestone as air. */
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
        const want = fixture.startsWith("minecraft:fire") || fixture === OWN_BLOCK ? "minecraft:air" : fixture;
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the box is not loaded at the client at ${x},${y},${z}`);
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
  if (bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z))?.name !== "spawner") throw new Error("no spawner at (-1652, 63, 1870) in this world");
  await clearBox();
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z18e-s6's kit at the call (turn 438's observation; its hotbar from the trace's record at 262.6 min). */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 64], ["chest", "iron_chestplate", 97], ["legs", "iron_leggings", 82], ["feet", "iron_boots", 52]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 121)}`);
  const hotbar: Array<[number, string]> = [
    [0, "minecraft:cobblestone 27"],
    [1, worn("iron_sword", 103)],
    [2, "minecraft:netherrack 19"],
    [4, "minecraft:warped_roots"],
    [5, "minecraft:crafting_table"],
    [6, "minecraft:cobbled_deepslate 15"],
    [7, "minecraft:furnace"],
    [8, "minecraft:warped_fungus"]
  ];
  for (const [slot, item] of hotbar) await arena.cmd(`item replace entity {bot} hotbar.${slot} with ${item}`);
  for (const item of [worn("shield", 336), worn("shield", 336), worn("iron_helmet", 112), worn("iron_pickaxe", 250), worn("bow", 384), worn("flint_and_steel", 63)]) await arena.cmd(`give {bot} ${item}`);
  for (const [item, n] of [["arrow", 26], ["ender_pearl", 23], ["cooked_beef", 16], ["coal", 10], ["iron_ingot", 7], ["birch_log", 6], ["gold_ingot", 4], ["cooked_porkchop", 3], ["torch", 3], ["birch_planks", 2], ["oak_door", 2], ["birch_boat", 1], ["flint", 1], ["smoker", 1], ["light_gray_wool", 1], ["oak_planks", 1], ["rotten_flesh", 1], ["string", 1], ["warped_planks", 1], ["water_bucket", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket") && bot.inventory.items().some((i) => i.name === "iron_sword"), "the run's kit", 10000);
  bot.setQuickBarSlot(1);
  await readyShield(bot).catch(() => false);
}

async function fullHealth(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
}

/** The server's anger of each tagged piglin: the ticks of it left (anger_end_time less the game time; 0 calm, -1 gone). */
async function angerAll(): Promise<number[]> {
  const now = Number(/(\d+)/.exec(await nether("time query gametime"))?.[1] ?? 0);
  const out: number[] = [];
  for (const { name } of PIGLINS) {
    const text = await nether(`data get entity @e[tag=${TAG}${name},limit=1] anger_end_time`).catch(() => "");
    const m = /data: (-?\d+)/.exec(text);
    out.push(m ? Math.max(0, Number(m[1]) - now) : /No entity/.test(text) ? -1 : 0);
  }
  return out;
}

/** The frames of src/body in a stack, short: the hit's caller. */
function callers(stack: string | undefined): string {
  return (stack ?? "")
    .split("\n")
    .slice(2)
    .map((l) => /at (?:async )?([^\s(]+)?\s*\(?.*[\\/](\w+\.ts):(\d+)/.exec(l))
    .filter((m): m is RegExpExecArray => !!m && !/itest/.test(m[2]))
    .slice(0, 5)
    .map((m) => `${m[1] ?? "?"}@${m[2]}:${m[3]}`)
    .join(" < ");
}

interface Outcome {
  died: boolean;
  by: string;
  lowest: number;
  hits: number;
  hitsOnGround: number;
  piglinsHurt: string[];
  firstHurt: string;
  sweeps: number;
  angryEnd: number;
  flights: number;
  blows: number;
  calls: string[];
  notes: string[];
  started: string[];
  rods: number;
  seconds: number;
  where: string;
}

async function runCage(knob: "on" | "off", rep: number): Promise<Outcome> {
  const bot = arena.bot;
  KNOB_SET(knob === "on");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  setPerception(bot, VANILLA);
  setEndRun(bot, true);
  await arena.cmd("gamerule spawn_mobs false");
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  await layPlace();
  await runKit();
  await nether(`tp {bot} ${START.x} ${START.y} ${START.z} 178.7 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(START.x, START.y, START.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  await clearBox();
  await fullHealth();
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await arena.cmd("effect clear {bot} minecraft:fire_resistance");
  await eventually(() => !Object.values(bot.entities).some((e) => e !== bot.entity && (e.name === "blaze" || e.name === "zombified_piglin")), "the box's mobs gone at the client", 5000).catch(() => undefined);
  for (const m of MOBS) {
    // bows1 (docs/phases/bows1.md): the zombified piglins with their golden swords (a /summon with NBT gives none: they struck bare-handed before).
    const out = await summonArmed(nether, `summon minecraft:${m.kind} ${m.at.x} ${m.at.y} ${m.at.z} ${armed(m.kind, `{PersistenceRequired:1b,Tags:["${TAG}","${TAG}${m.name}"]}`)}`);
    if (!/Summoned/.test(out)) throw new Error(out);
  }
  await eventually(() => Object.values(bot.entities).filter((e) => e.name === "blaze" || e.name === "zombified_piglin").length >= MOBS.length, "the mobs at the client", 5000).catch(() => undefined);
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:16s,Delay:0s}`);
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const calls: string[] = [];
  const notes: string[] = [];
  const piglinsHurt: string[] = [];
  let firstHurt = "";
  let sweeps = 0;
  let lastHit: { t: number; id: number; name: string; caller: string } | null = null;
  let hits = 0;
  let hitsOnGround = 0;
  let flights = 0;
  let blows = 0;
  let lowest = bot.health;
  let by = "";
  let over = false;
  const deathsBefore = deaths;
  const where = (): string => fmt(bot.entity.position);
  const doing = (): string => arena.body.reflexes.reacting ?? (arena.body.busy ? `program${arena.body.activity.fighting ? " fighting" : ""}` : "-");
  /** Each piglin's position a tick ago (its motion at a hit). */
  const before = new Map<number, Vec3>();
  const piglinsAbout = (target: Entity): string =>
    Object.values(bot.entities)
      .filter((e) => e.name === "zombified_piglin" && e.position && target.position && e.position.distanceTo(target.position) <= 4)
      .map((e) => {
        const was = before.get(e.id);
        const moved = was ? ` moved ${r2(e.position.x - was.x)},${r2(e.position.y - was.y)},${r2(e.position.z - was.z)}` : "";
        return `Z${e.id}@${fmt(e.position)} feet ${r2(e.position.distanceTo(bot.entity.position))} dxz ${r2(Math.abs(e.position.x - target.position.x))}/${r2(Math.abs(e.position.z - target.position.z))} dy ${r2(e.position.y - target.position.y)}${moved}`;
      })
      .join("; ");
  // Every hit of the bot: its caller, the ground under it, the piglins about the target.
  const rawAttack = bot.attack;
  bot.attack = ((target: Entity, swing?: boolean) => {
    hits += 1;
    const ground = bot.entity.onGround;
    if (ground) hitsOnGround += 1;
    const spare = target?.position ? sweepWouldHit(bot, target) : null;
    const caller = callers(new Error().stack);
    lastHit = { t: Date.now(), id: target?.id ?? -1, name: target?.name ?? "?", caller: caller.split(" < ").slice(0, 3).join(" < ") };
    log(`${sec().toFixed(2)} HIT ${target?.name}#${target?.id} at ${target?.position ? fmt(target.position) : "?"} from ${where()} ground ${ground} vy ${r2(bot.entity.velocity.y)} hand ${bot.heldItem?.name ?? "-"} sweepWouldHit ${spare ? `${spare.name}#${spare.id}` : "none"} | ${target ? piglinsAbout(target) : ""} | ${caller}`);
    return (rawAttack as (t: Entity, s?: boolean) => void).call(bot, target, swing);
  }) as typeof bot.attack;
  const onHurt = (entity: Entity, source?: Entity): void => {
    if (!entity) return;
    if (entity === bot.entity) {
      if (source?.name === "zombified_piglin") blows += 1;
      return;
    }
    if (entity.name !== "zombified_piglin") return;
    const hit = lastHit && Date.now() - lastHit.t < 600 ? lastHit : null;
    const kind = source !== bot.entity ? "" : !hit ? " (no hit of the bot just before)" : hit.id === entity.id ? ` (struck itself: ${hit.caller})` : ` (THE SWEEP of a hit at ${hit.name}: ${hit.caller})`;
    if (source === bot.entity && hit && hit.id !== entity.id) sweeps += 1;
    const line = `${sec().toFixed(2)} Z${entity.id} hurt by ${source === bot.entity ? "THE BOT" : (source?.name ?? "?")}${kind} at ${fmt(entity.position)}, the bot at ${where()} ground ${bot.entity.onGround}`;
    log(`${sec().toFixed(2)} PIGLIN ${line}`);
    if (source === bot.entity) {
      piglinsHurt.push(line);
      if (!firstHurt) firstHurt = line;
    }
  };
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec().toFixed(1)} ${d.name} h${r1(bot.health)}: ${d.why.slice(0, 120)}`);
    if (d.name === "flee_group" || d.name === "flee") flights += 1;
    log(`${sec().toFixed(2)} START ${d.name} at ${where()} h${r1(bot.health)}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => log(`${sec().toFixed(2)} END ${d.name} at ${where()} h${r1(bot.health)}: ${String(d.outcome ?? "")}`);
  const onCage = (what: unknown): void => {
    const text = typeof what === "string" ? what : JSON.stringify(what);
    if (notes.length < 40) notes.push(`${sec().toFixed(1)} ${text.slice(0, 160)}`);
    log(`${sec().toFixed(2)} CAGE ${text}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava|withered|fire|crisp/.test(text)) by = text;
  };
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    for (const m of Object.values(bot.entities)) if (m.name === "zombified_piglin" && m.position) before.set(m.id, m.position.clone());
    const e = bot.entity;
    if (!logFile || !e?.position || bot.health <= 0 || ticks % 10 !== 0) return;
    const mobs = Object.values(bot.entities)
      .filter((m) => m !== e && (m.name === "blaze" || m.name === "zombified_piglin") && m.position && m.position.distanceTo(e.position) <= 12)
      .map((m) => `${m.name === "blaze" ? "B" : "Z"}${m.id}${fmt(m.position)}`)
      .join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} ${e.onGround ? "G" : "air"} h${r1(bot.health)}${onFire(e) ? " ALIGHT" : ""} ${bot.usingHeldItem ? "USE" : ""} hand ${bot.heldItem?.name ?? "-"} ${doing()} | ${mobs}`);
  };
  bot.on("entityHurt", onHurt);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("blaze_cage" as never, onCage as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  log(`==== ${TREE} knob ${knob} rep ${rep} at ${where()} health ${r1(bot.health)} food ${bot.food}`);
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      const from = sec();
      const result = (await arena.body.runProgram(CAGE, { timeoutMs: 600_000, standstill: true }).catch((error: unknown) => ({ status: "threw", error: String(error) }))) as unknown as { status?: string; error?: unknown; value?: unknown };
      const took = sec() - from;
      const why = result.error === undefined ? "" : `: ${(typeof result.error === "string" ? result.error : JSON.stringify(result.error)).slice(0, 140)}`;
      const v = (result.value ?? {}) as { stoppedBecause?: string; why?: string; rods?: number };
      const value = result.value === undefined ? "" : ` ${v.stoppedBecause ?? "?"}${v.why ? `: ${v.why.slice(0, 120)}` : ""} (rods ${v.rods ?? "?"})`;
      const text = `${from.toFixed(1)} cage ${took.toFixed(1)} s ${result.status ?? "?"}${why}${value} h${r1(bot.health)}`;
      calls.push(text);
      log(`${sec().toFixed(2)} PROGRAM ${text}`);
      if (over || deaths !== deathsBefore) break;
      await sleep(GAP_MS);
    }
  })();
  let modelDone = false;
  void model.then(() => {
    modelDone = true;
  });
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore && !modelDone) await sleep(100);
  } finally {
    over = true;
    bot.attack = rawAttack;
    bot.removeListener("entityHurt", onHurt);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("blaze_cage" as never, onCage as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const at = where();
  const rods = died ? 0 : bot.inventory.items().filter((i) => i.name === "blaze_rod").reduce((n, i) => n + i.count, 0);
  const anger = await angerAll().catch(() => [] as number[]);
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:0s}`).catch(() => undefined);
  await clearBox();
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  log(`anger at the end (ticks left, the run's piglins ${PIGLINS.map((p) => p.name).join(", ")}): ${anger.join(", ")}`);
  return { died, by, lowest: died ? 0 : r1(lowest), hits, hitsOnGround, piglinsHurt, firstHurt, sweeps, angryEnd: anger.filter((a) => a > 0).length, flights, blows, calls, notes, started, rods, seconds: r1(seconds), where: at };
}

if (ONLY.includes("cage")) {
  for (let rep = 1; rep <= REPS; rep++) {
    for (const knob of KNOBS as Array<"on" | "off">) {
      test(`18l cage knob ${knob} rep ${rep}: the model's mc.blazeCage at z18e-s6's spawner among blazes and zombified piglins`, { timeout: CASE_MS + 300_000 }, async (t) => {
        const o = await runCage(knob, rep);
        const line = `MEASURE ${TAG} ${TREE} knob ${knob} rep ${rep}: ${o.died ? `DIED (${o.by})` : "alive"}, lowest ${o.lowest}, piglins hurt by the bot ${o.piglinsHurt.length} (sweeps ${o.sweeps})${o.firstHurt ? ` (first ${o.firstHurt})` : ""}, angry at the server at the end ${o.angryEnd} of ${PIGLINS.length}, the bot's hits ${o.hits} (${o.hitsOnGround} on the ground), piglin blows ${o.blows}, flights ${o.flights}, rods ${o.rods}, calls ${o.calls.length}, ${o.seconds} s, at ${o.where}`;
        for (const l of [line, `  calls: ${o.calls.join(" | ")}`, `  started: ${o.started.join(" | ")}`, `  notes: ${o.notes.join(" | ")}`]) {
          t.diagnostic(l);
          console.log(l);
          log(l);
        }
      });
    }
  }
}
