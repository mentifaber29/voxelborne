// Server tests of round 10c (docs/phases/10c.md): the bot's jumps. The owner's word (2026-11-25): jumps the bot surely
// makes are allowed everywhere, a gap one wide above all; no long jumps while something can hit it in flight; and tests at
// the points where it could fail: an edge where the box can catch sideways on a block, jumps while it is shot at, a
// landing with dangerous mobs at it, difficult jumps while shot at.
//
// The places: a field of stone (or netherrack in the Nether) with a trench across it wall to wall, barriers round it, lit;
// the bot walks from 9.5 before the trench to 9.5 beyond it (the model's mc.goTo, range 1) unless the case says otherwise:
//   - deep1: the trench 1 wide, 18 deep (calm, the overworld);
//   - lava1: 1 wide, lava 3 below the floor (calm, the overworld);
//   - nether1: 1 wide, 18 deep, lava at its bottom (calm, the Nether);
//   - long2, long3: 2 or 3 wide, 18 deep (calm); up2: 2 wide, the far side one higher;
//   - long2fire, long3fire: the same, the trench 1 wide at x 6 (a way round with a simple jump), a skeleton shooting at the
//     bot from a pillar 10 to the side (held there, set on the bot; the bot under resistance 3: its hits hurt little, push
//     as they do), the reflexes off (the walk's own rules alone);
//   - rimfire: 1 wide, 25 deep, the bot 2 before the rim, a skeleton across it on a pillar 9 beyond, the walk begun as it
//     draws (the reflexes off, resistance 3);
//   - landmob: 1 wide, 18 deep, a zombie without its AI one beside the straight way's landing; landwither: the same in the
//     Nether with a wither skeleton;
//   - fightgap: 1 wide, 18 deep, mc.attack at a zombie without its AI 6 beyond the trench (the fight's own moves);
//   - deep1fight: 1 wide, 18 deep, the reflexes on, a skeleton 7 off across the trench before the far wall (9z's gap
//     case, as deep as 7b's margin at full health: 18);
//   - catch: z9o-s2's pit corner (the fixture 9v-z9o-sea in the Nether, its lava taken out down to a floor at y 24: a dry
//     pit 10 deep), 9v's drill "turn": the walk from the walkway at 35 (-267.5, 35, -1423.5) onto the step (-272, 36,
//     -1423) at the pit's corner, its plan turned in the jump's air (the plugin lets go of every key) at the first take-off
//     within 1.7 of the step.
// Measured each rep: arrived, died, fell into the trench (the lowest y), the jumps across it (where, how long), the holds
// (jumps.ts jump_held, nav.ts step_held, rimGuard.ts rim_hold), hits (in a jump's flight), the blocks placed, the walk's
// time and outcome. JUMPS10C names the cases (a comma list; all by default), JUMPS10C_REPS the reps (default 1),
// JUMPS10C_EXPECT=after adds the round's assertions. The file imports nothing of round 10c: the same file runs on the line.
// Run with: npx tsx tools/coordinator/lockrun.ts 7 10c -- npx tsx --test --test-concurrency=1 src/body/jumps10c.itest.ts
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import { goals } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield, trackProjectiles } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const ALL = "deep1,lava1,nether1,long2,long3,up2,long2fire,long3fire,rimfire,landmob,landwither,fightgap,deep1fight,catch";
const ONLY = (process.env.JUMPS10C ?? ALL).split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.JUMPS10C_REPS ?? 1);
const expectAfter = (process.env.JUMPS10C_EXPECT ?? "").trim() === "after";
const r1 = (v: number): number => Math.round(v * 10) / 10;
const TAG = "Jumps10c";

type Dim = "overworld" | "the_nether";
const inDim = (dim: Dim, c: string): Promise<string> => arena.cmd(`execute in minecraft:${dim} run ${c}`);

// ---- the field ------------------------------------------------------------------------------------------------------

const ORIGIN: Record<Dim, { x: number; y: number; z: number }> = { overworld: { x: 7700, y: 150, z: 7700 }, the_nether: { x: 7700, y: 100, z: 7700 } };
const FX = 14;
const FZ = 14;

interface Trench {
  dim: Dim;
  width: number;
  depth: number;
  bottom: "floor" | "lava";
  /** The far side's floor this much higher (0 or 1). */
  farUp?: number;
  /** At this x the trench is one wide (a way round with a simple jump). */
  narrowAt?: number;
  /** A pillar 3 high for a shooter at (x, z) (relative). */
  pillar?: { x: number; z: number };
}

const at = (dim: Dim, x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: ORIGIN[dim].x + x, y: ORIGIN[dim].y + y, z: ORIGIN[dim].z + z });

async function fillAll(dim: Dim, lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await inDim(dim, `fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

function box(t: Trench): { lo: { x: number; y: number; z: number }; hi: { x: number; y: number; z: number } } {
  return { lo: at(t.dim, -FX - 1, -t.depth - 3, -FZ - 1), hi: at(t.dim, FX + 1, 7, FZ + 1) };
}

/** The field with its trench (z 0 to width - 1, wall to wall), laid afresh. */
async function field(t: Trench): Promise<void> {
  const floor = t.dim === "the_nether" ? "minecraft:netherrack" : "minecraft:stone";
  const { lo, hi } = box(t);
  await inDim(t.dim, `forceload add ${lo.x} ${lo.z} ${hi.x} ${hi.z}`);
  await inDim(t.dim, `kill @e[type=!minecraft:player,x=${lo.x},y=${lo.y},z=${lo.z},dx=${hi.x - lo.x},dy=${hi.y - lo.y},dz=${hi.z - lo.z}]`).catch(() => undefined);
  for (let y = lo.y; y <= hi.y; y += 6) await fillAll(t.dim, { x: lo.x, y, z: lo.z }, { x: hi.x, y: Math.min(hi.y, y + 5), z: hi.z }, "minecraft:air");
  await fillAll(t.dim, at(t.dim, -FX, -t.depth - 2, -FZ), at(t.dim, FX, -1, FZ), floor);
  await fillAll(t.dim, at(t.dim, -FX, -t.depth, 0), at(t.dim, FX, -1, t.width - 1), "minecraft:air");
  if (t.bottom === "lava") await fillAll(t.dim, at(t.dim, -FX, -t.depth - 1, 0), at(t.dim, FX, -t.depth - 1, t.width - 1), "minecraft:lava");
  if (t.farUp) await fillAll(t.dim, at(t.dim, -FX, 0, t.width), at(t.dim, FX, t.farUp - 1, FZ), floor);
  if (t.narrowAt !== undefined && t.width > 1) await fillAll(t.dim, at(t.dim, t.narrowAt, -t.depth - 1, 1), at(t.dim, t.narrowAt, -1, t.width - 1), floor);
  if (t.pillar) await fillAll(t.dim, at(t.dim, t.pillar.x, 0, t.pillar.z), at(t.dim, t.pillar.x, 2, t.pillar.z), floor);
  for (const [a, b] of [
    [at(t.dim, -FX - 1, -t.depth - 2, -FZ - 1), at(t.dim, -FX - 1, 6, FZ + 1)],
    [at(t.dim, FX + 1, -t.depth - 2, -FZ - 1), at(t.dim, FX + 1, 6, FZ + 1)],
    [at(t.dim, -FX - 1, -t.depth - 2, -FZ - 1), at(t.dim, FX + 1, 6, -FZ - 1)],
    [at(t.dim, -FX - 1, -t.depth - 2, FZ + 1), at(t.dim, FX + 1, 6, FZ + 1)],
    [at(t.dim, -FX - 1, 7, -FZ - 1), at(t.dim, FX + 1, 7, FZ + 1)]
  ]) await fillAll(t.dim, a, b, "minecraft:barrier");
  for (let x = -FX + 2; x <= FX; x += 6) for (let z = -FZ + 2; z <= FZ; z += 6) await fillAll(t.dim, at(t.dim, x, 5, z), at(t.dim, x, 5, z), "minecraft:light[level=15]");
}

// ---- the bot ----------------------------------------------------------------------------------------------------------

type Kit = Array<[string, number]>;
const KIT: Kit = [["iron_sword", 1], ["iron_pickaxe", 1], ["cobblestone", 64], ["netherrack", 64], ["cooked_beef", 16]];

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
}

async function kit(helmet: "iron_helmet" | "golden_helmet" = "iron_helmet"): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => KIT.every(([item, n]) => inventoryCount(bot, item) >= n), "the kit", 10000);
  await arena.cmd(`item replace entity {bot} armor.head with minecraft:${helmet}`);
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
}

/** Full health, food `food` with no saturation (under 18: no regeneration), then `health` (a starve's hurt, past the armour). */
async function ready(health = 20, food = 20): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  if (food < 20) {
    await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
    await eventually(() => bot.food <= food, `food ${food}`, 20000);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  } else await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 20, "health full", 8000);
  if (health < 20) {
    await arena.cmd(`damage {bot} ${20 - health} minecraft:starve`);
    await eventually(() => Math.abs(bot.health - health) < 0.6, `health ${health}`, 8000);
  }
}

async function toStart(dim: Dim, p: { x: number; y: number; z: number }, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await inDim(dim, `tp {bot} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes(dim === "the_nether" ? "nether" : "overworld") && bot.entity.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 0.3 && bot.entity.onGround, "the bot at the start", 30000);
  await sleep(600);
}

// ---- the watch ----------------------------------------------------------------------------------------------------------

interface Jump {
  from: Vec3;
  to: Vec3 | null;
  /** Hit in its flight. */
  hit: boolean;
  /** Pressed into a block across while in the air (the client's own flag). */
  caught: number;
}

interface Watch {
  jumps: Jump[];
  held: string[];
  heldCount: Record<string, number>;
  hits: string[];
  lowest: number;
  died: boolean;
  by: string;
  /** Where the bot first stood beyond the trench (by a jump, a bridge or a walk round). */
  beyond: Vec3 | null;
  /** The parkour landings of the plugin's plans (path_update), each once. */
  planned: Vec3[];
  stop: () => void;
}

function watch(t0: number, isBeyond: (p: Vec3) => boolean = () => false): Watch {
  const bot = arena.bot;
  const sec = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const w: Watch = { jumps: [], held: [], heldCount: {}, hits: [], lowest: bot.entity.position.y, died: false, by: "", beyond: null, planned: [], stop: () => undefined };
  const onPlan = (r: { path?: Array<{ x: number; y: number; z: number; parkour?: boolean }> }): void => {
    for (const n of r?.path ?? []) {
      if (!n.parkour) continue;
      const c = new Vec3(Math.floor(n.x), Math.floor(n.y + 0.01), Math.floor(n.z));
      if (!w.planned.some((q) => q.equals(c))) w.planned.push(c);
    }
  };
  let ground = bot.entity.onGround;
  let last = bot.entity.position.clone();
  let open: Jump | null = null;
  let health = bot.health;
  const onTick = (): void => {
    const e = bot.entity;
    if (!e?.position) return;
    w.lowest = Math.min(w.lowest, e.position.y);
    if (!w.beyond && e.onGround && isBeyond(e.position)) w.beyond = e.position.clone();
    if (ground && !e.onGround && e.velocity.y > 0.2) {
      open = { from: last.clone(), to: null, hit: false, caught: 0 };
      w.jumps.push(open);
    }
    if (open && !e.onGround && (e as unknown as { isCollidedHorizontally?: boolean }).isCollidedHorizontally) open.caught += 1;
    if (open && e.onGround && !ground) {
      open.to = e.position.clone();
      open = null;
    }
    ground = e.onGround;
    last = e.position.clone();
  };
  const note = (kind: string) => (what: unknown): void => {
    w.heldCount[kind] = (w.heldCount[kind] ?? 0) + 1;
    if (w.held.length < 24) w.held.push(`${sec()} ${kind}${what ? `: ${String(what).slice(0, 170)}` : ""}`);
  };
  const onJumpHeld = note("jump_held");
  const onStepHeld = note("step_held");
  const onRim = note("rim_hold");
  const onHealth = (): void => {
    if (bot.health < health - 0.01 && bot.health > 0) {
      const q = bot.entity.position;
      w.hits.push(`${sec()} ${r1(health)}->${r1(bot.health)}${bot.entity.onGround ? "" : " in the air"} at (${r1(q.x)}, ${r1(q.y)}, ${r1(q.z)})`);
      if (open) open.hit = true;
    }
    health = bot.health;
  };
  const onDeath = (): void => {
    w.died = true;
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava/.test(text)) w.by = text;
  };
  bot.on("physicsTick", onTick);
  bot.on("path_update" as never, onPlan as never);
  bot.on("jump_held" as never, onJumpHeld as never);
  bot.on("step_held" as never, onStepHeld as never);
  bot.on("rim_hold" as never, onRim as never);
  bot.on("health", onHealth);
  bot.on("death", onDeath);
  bot.on("message", onChat as never);
  w.stop = () => {
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("path_update" as never, onPlan as never);
    bot.removeListener("jump_held" as never, onJumpHeld as never);
    bot.removeListener("step_held" as never, onStepHeld as never);
    bot.removeListener("rim_hold" as never, onRim as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("message", onChat as never);
  };
  return w;
}

/** The jumps across the trench (from before z 0 to beyond its far edge), relative to the field. */
function crossings(dim: Dim, t: Trench, w: Watch): Array<{ x: number; length: number; hit: boolean; caught: number }> {
  const o = ORIGIN[dim];
  return w.jumps
    .filter((j) => j.to && j.from.z - o.z < 0 && j.to.z - o.z >= t.width && j.to.y >= o.y - 0.5)
    .map((j) => ({ x: r1(j.from.x - o.x), length: Math.floor(j.to!.z - o.z) - Math.floor(j.from.z - o.z), hit: j.hit, caught: j.caught }));
}

interface Row {
  arrived: boolean;
  died: boolean;
  fell: boolean;
  crossed: Array<{ x: number; length: number; hit: boolean; caught: number }>;
  /** The plans' jumps over the trench (x of the landing cell, length along z from the take-off row). */
  planned: Array<{ x: number; length: number }>;
  placed: number;
  text: string;
}

function rowOf(label: string, dim: Dim, t: Trench, w: Watch, outcome: string, ms: number, goal: { x: number; y: number; z: number }, placed: number, extra = ""): Row {
  const bot = arena.bot;
  const o = ORIGIN[dim];
  const p = bot.entity.position;
  const fell = w.lowest < o.y - 1.5;
  const arrived = !w.died && Math.hypot(p.x - goal.x, p.z - goal.z) <= 2 && Math.abs(p.y - goal.y) < 1.5;
  const crossed = crossings(dim, t, w);
  // The plans' jumps over the trench (a landing beyond it), relative: the plan's way, whether the walk then jumped or ran over a gap of one.
  const over = w.planned.filter((c) => c.z - o.z >= t.width && c.z - o.z <= t.width + 1).map((c) => ({ x: c.x - o.x, length: c.z - o.z + 1 }));
  const planned = over.length ? over.map((c) => `[x ${c.x + 0.5}, ${c.length === 2 ? "simple" : `long ${c.length}`}]`).join(" ") : "none";
  const text = `${label}: ${w.died ? `DIED (${w.by})` : arrived ? "arrived" : "NOT THERE"}${fell ? `, FELL to ${r1(w.lowest - o.y)}` : ""}, ${(ms / 1000).toFixed(1)} s, planned jumps over it ${planned}, jumped ${crossed.length ? crossed.map((c) => `[x ${c.x}, ${c.length === 2 ? "simple" : `long ${c.length}`}${c.hit ? ", hit in flight" : ""}${c.caught ? `, caught ${c.caught}` : ""}]`).join(" ") : "none (ran over or round)"}, blocks placed ${placed}, holds ${JSON.stringify(w.heldCount)}, hits ${w.hits.length}${extra ? `, ${extra}` : ""}; ${outcome}; at the end (${r1(p.x - o.x)}, ${r1(p.y - o.y)}, ${r1(p.z - o.z)})`;
  return { arrived, died: w.died, fell, crossed, planned: over, placed, text };
}

function report(t: TestContext, row: Row, w: Watch): void {
  t.diagnostic(row.text);
  console.log(row.text);
  const more = `  held: ${w.held.join(" | ")}\n  hits: ${w.hits.join(" | ")}\n  jumps: ${w.jumps.map((j) => `${r1(j.from.x)},${r1(j.from.y)},${r1(j.from.z)}>${j.to ? `${r1(j.to.x)},${r1(j.to.y)},${r1(j.to.z)}` : "?"}${j.hit ? " hit" : ""}${j.caught ? ` c${j.caught}` : ""}`).join(" ")}`;
  t.diagnostic(more);
  console.log(more);
}

const blocksCarried = (): number => inventoryCount(arena.bot, "cobblestone") + inventoryCount(arena.bot, "netherrack");

// ---- the shooter and the mobs ------------------------------------------------------------------------------------------

const skeletons = (): Entity[] => Object.values(arena.bot.entities).filter((e) => e.name === "skeleton" && !!e.position && e.isValid !== false);

/** A skeleton at `spot` with a bow, fireproof, set on the bot (the bot untouchable meanwhile); held there by a tp. */
async function skeletonAt(dim: Dim, spot: { x: number; y: number; z: number }): Promise<() => void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 6 255 true");
  await inDim(dim, `kill @e[type=minecraft:skeleton,tag=${TAG}]`).catch(() => undefined);
  const out = await summonArmed((command) => inDim(dim, command), `summon minecraft:skeleton ${spot.x} ${spot.y} ${spot.z} {PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"],equipment:{mainhand:{id:"minecraft:bow",count:1}}}`);
  assert.match(out, /Summoned/, out);
  await eventually(() => skeletons().length >= 1, "the skeleton at the client", 8000);
  await inDim(dim, `effect give @e[type=minecraft:skeleton,tag=${TAG}] minecraft:fire_resistance infinite 0 true`);
  await inDim(dim, `damage @e[type=minecraft:skeleton,tag=${TAG},limit=1] 0.5 minecraft:player_attack by ${bot.username}`);
  await sleep(1500);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  const hold = setInterval(() => void inDim(dim, `tp @e[type=minecraft:skeleton,tag=${TAG},x=${spot.x},y=${spot.y},z=${spot.z},distance=1.2..] ${spot.x} ${spot.y} ${spot.z}`).catch(() => undefined), 1000);
  return () => clearInterval(hold);
}

/** A mob without its AI at `spot` (it stands; it does not strike). */
async function statue(dim: Dim, kind: string, spot: { x: number; y: number; z: number }): Promise<void> {
  await inDim(dim, `kill @e[tag=${TAG}]`).catch(() => undefined);
  // bows2 (docs/phases/bows2.md): armed as a real one and proven, the owner's question 84 (bows1 kept it bare: a statue (NoAI: it stands, it does not strike); the landing reads its kind, not its hand).
  const out = await summonArmed((command) => inDim(dim, command), `summon minecraft:${kind} ${spot.x} ${spot.y} ${spot.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
  assert.match(out, /Summoned/, out);
  await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === kind && !!e.position && e.position.distanceTo(new Vec3(spot.x, spot.y, spot.z)) < 1), `the ${kind} at the client`, 8000);
}

// ---- a walk across ------------------------------------------------------------------------------------------------------

interface WalkCase {
  name: string;
  trench: Trench;
  /** Set up after the bot is at the start (a shooter, a mob); returns what ends it. */
  set?: () => Promise<(() => void) | void>;
  reflexes?: boolean;
  /** The program, else a goTo across. */
  program?: string;
  timeoutMs?: number;
  /** The bot under resistance 3 (a skeleton's hits hurt little and push as they do). */
  resist?: boolean;
  /** At the end: how far a mob tagged for the test is from the crossing's landing (the landmob cases). */
  mob?: string;
  /** The start's z (relative), else START_Z. */
  startZ?: number;
}

const START_Z = -9.5;
const GOAL_Z = 9.5;

async function walkCase(t: TestContext, c: WalkCase, rep: number): Promise<Row> {
  const bot = arena.bot;
  const tr = c.trench;
  await quiet();
  setPerception(bot, VANILLA);
  await field(tr);
  await kit(tr.dim === "the_nether" ? "golden_helmet" : "iron_helmet");
  await arena.cmd("time set 18000");
  const start = at(tr.dim, 0, 0, 0);
  await toStart(tr.dim, { x: start.x + 0.5, y: start.y, z: start.z + (c.startZ ?? START_Z) });
  await eventually(() => bot.blockAt(new Vec3(start.x, start.y - 1, start.z))?.name === "air", "the trench at the client", 10000).catch(() => undefined);
  await ready();
  trackProjectiles(bot);
  const end = (await c.set?.()) ?? undefined;
  if (c.resist) await arena.cmd("effect give {bot} minecraft:resistance 120 3 true");
  if (c.reflexes) arena.body.reflexes.start();
  const goal = { x: start.x + 0.5, y: start.y + (tr.farUp ?? 0), z: start.z + GOAL_Z };
  const timeoutMs = c.timeoutMs ?? 30000;
  const t0 = Date.now();
  const before = blocksCarried();
  const w = watch(t0, (p) => p.z - start.z >= tr.width + 0.3 && p.y >= start.y - 0.5);
  let outcome = "";
  let ms = 0;
  try {
    const program = c.program ?? `const r = await mc.goTo({x: ${goal.x}, y: ${goal.y}, z: ${goal.z}}, {range: 1, timeoutMs: ${timeoutMs}}); return r;`;
    const r = await arena.body.runProgram(program, { timeoutMs: timeoutMs + 15000 });
    outcome = r.status === "ok" ? `ok ${JSON.stringify(r.value ?? null).slice(0, 140)}` : `${r.status}: ${(r.error?.message ?? "").replace(/\s+/g, " ").slice(0, 200)}`;
  } finally {
    ms = Date.now() - t0;
    await sleep(500);
    w.stop();
    end?.();
  }
  let extra = "";
  if (c.mob) {
    const mob = Object.values(bot.entities).find((e) => e.name === c.mob && !!e.position);
    const cross = w.jumps.find((j) => j.to && j.from.z - start.z < 0 && j.to.z - start.z >= tr.width);
    if (mob && cross?.to) extra = `the crossing landed ${r1(Math.hypot(cross.to.x - mob.position.x, cross.to.z - mob.position.z))} from the ${c.mob}`;
    else if (mob && w.beyond) extra = `first beyond ${r1(Math.hypot(w.beyond.x - mob.position.x, w.beyond.z - mob.position.z))} from the ${c.mob}`;
  }
  if (w.beyond) extra = `${extra ? `${extra}, ` : ""}first beyond at x ${r1(w.beyond.x - start.x)}`;
  if (c.program?.includes("mc.attack")) {
    const alive = !/passed/i.test(await inDim(tr.dim, `execute if entity @e[tag=${TAG}]`).catch(() => "passed")) ? "the mob dead" : "the mob alive";
    extra = extra ? `${extra}, ${alive}` : alive;
  }
  const row = rowOf(`${c.name.toUpperCase()} ${rep}`, tr.dim, tr, w, outcome, ms, goal, Math.max(0, before - blocksCarried()), extra);
  report(t, row, w);
  await quiet();
  await inDim(tr.dim, `kill @e[tag=${TAG}]`).catch(() => undefined);
  if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  return row;
}

const DEEP = 18;
const SIDE_SKELETON = { x: -9.5, y: 3, z: -3.5 };

const CASES: WalkCase[] = [
  { name: "deep1", trench: { dim: "overworld", width: 1, depth: DEEP, bottom: "floor" } },
  { name: "lava1", trench: { dim: "overworld", width: 1, depth: 2, bottom: "lava" } },
  { name: "nether1", trench: { dim: "the_nether", width: 1, depth: DEEP, bottom: "lava" } },
  { name: "long2", trench: { dim: "overworld", width: 2, depth: DEEP, bottom: "floor" } },
  { name: "long3", trench: { dim: "overworld", width: 3, depth: DEEP, bottom: "floor" } },
  { name: "up2", trench: { dim: "overworld", width: 2, depth: DEEP, bottom: "floor", farUp: 1 } }
];

function fireCase(name: string, width: number): WalkCase {
  const trench: Trench = { dim: "overworld", width, depth: DEEP, bottom: "floor", narrowAt: 6, pillar: { x: -10, z: -4 } };
  return {
    name,
    trench,
    resist: true,
    timeoutMs: 40000,
    set: async () => {
      const s = at("overworld", 0, 0, 0);
      const end = await skeletonAt("overworld", { x: s.x + SIDE_SKELETON.x, y: s.y + SIDE_SKELETON.y, z: s.z + SIDE_SKELETON.z });
      // On the bot: its first draw seen (the living flags' bit 1) or an arrow about, before the walk.
      await arena.cmd("effect give {bot} minecraft:resistance 120 3 true");
      await eventually(() => skeletons().some((e) => (Number((e.metadata as unknown[] | undefined)?.[8] ?? 0) & 1) === 1) || Object.values(arena.bot.entities).some((e) => e.name === "arrow"), "the skeleton drawing at the bot", 12000).catch(() => undefined);
      return end;
    }
  };
}
CASES.push(fireCase("long2fire", 2), fireCase("long3fire", 3));

function landCase(name: string, dim: Dim, kind: string): WalkCase {
  return {
    name,
    trench: { dim, width: 1, depth: DEEP, bottom: dim === "the_nether" ? "lava" : "floor" },
    mob: kind,
    set: async () => {
      const s = at(dim, 0, 0, 0);
      await statue(dim, kind, { x: s.x + 1.5, y: s.y, z: s.z + 1.5 });
    }
  };
}
CASES.push(landCase("landmob", "overworld", "zombie"), landCase("landwither", "the_nether", "wither_skeleton"));

// The skeleton across the trench (1 wide, 25 deep: deeper than 7b's margin at full health), on a pillar 3 high 9 beyond it;
// the bot 2 before the rim; the walk begun the moment the skeleton draws at it (a shot comes in the crossing's time).
CASES.push({
  name: "rimfire",
  trench: { dim: "overworld", width: 1, depth: 25, bottom: "floor", pillar: { x: 4, z: 9 } },
  startZ: -2.5,
  resist: true,
  timeoutMs: 30000,
  set: async () => {
    const s = at("overworld", 0, 0, 0);
    const end = await skeletonAt("overworld", { x: s.x + 4.5, y: s.y + 3, z: s.z + 9.5 });
    await arena.cmd("effect give {bot} minecraft:resistance 120 3 true");
    // A draw seen ends, then the next one begun: the walk starts with its shot to come.
    const drawing = (): boolean => skeletons().some((e) => (Number((e.metadata as unknown[] | undefined)?.[8] ?? 0) & 1) === 1);
    await eventually(() => drawing(), "the skeleton drawing", 12000).catch(() => undefined);
    await eventually(() => !drawing(), "the draw loosed", 6000).catch(() => undefined);
    await eventually(() => drawing(), "the next draw", 12000).catch(() => undefined);
    return end;
  }
});

CASES.push({
  name: "fightgap",
  trench: { dim: "overworld", width: 1, depth: DEEP, bottom: "floor" },
  program: `const r = await mc.attack({name: "zombie", maxDistance: 24}, {timeoutMs: 25000}); return r;`,
  timeoutMs: 25000,
  mob: "zombie",
  set: async () => {
    const s = at("overworld", 0, 0, 0);
    await statue("overworld", "zombie", { x: s.x + 0.5, y: s.y, z: s.z + 7.5 });
  }
});

// ---- the fight across (9z's gap, deeper than 7b's margin) -------------------------------------------------------------

async function deepFight(t: TestContext, rep: number): Promise<{ killed: boolean; died: boolean; fell: boolean; crossed: number; text: string }> {
  const bot = arena.bot;
  const tr: Trench = { dim: "overworld", width: 1, depth: DEEP, bottom: "floor" };
  await quiet();
  setPerception(bot, VANILLA);
  await field(tr);
  // The far wall (9z's): the skeleton before it at z 6.
  await fillAll("overworld", at("overworld", -FX, 0, 7), at("overworld", FX, 3, FZ), "minecraft:stone");
  await kit();
  await arena.cmd("time set 18000");
  const s = at("overworld", 0, 0, 0);
  await toStart("overworld", { x: s.x + 0.5, y: s.y, z: s.z - 11.5 });
  await ready(20, 20);
  trackProjectiles(bot);
  const reactions: string[] = [];
  const onStart = (d: { name: string; why: string }): void => {
    if (reactions.length < 14) reactions.push(`${d.name}: ${String(d.why).slice(0, 140)}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  // Up to the trench's edge with the reflexes on (the trail).
  arena.body.reflexes.start();
  for (let z = -10; z <= -1; z++) {
    await inDim("overworld", `tp {bot} ${s.x + 0.5} ${s.y} ${s.z + z + 0.5} 0 0`);
    await eventually(() => Math.abs(bot.entity.position.z - (s.z + z + 0.5)) < 0.2, `the bot at ${z}`, 8000);
    await sleep(300);
  }
  const t0 = Date.now();
  const w = watch(t0);
  const spot = { x: s.x + 0.5, y: s.y, z: s.z + 6.5 };
  const end = await skeletonAt("overworld", spot);
  const until = Date.now() + 40000;
  let killed = false;
  while (Date.now() < until && !w.died) {
    killed = !/passed/i.test(await inDim("overworld", `execute if entity @e[type=minecraft:skeleton,tag=${TAG}]`).catch(() => "passed"));
    if (killed) break;
    await sleep(500);
  }
  end();
  w.stop();
  bot.removeListener("reaction_start" as never, onStart as never);
  const crossed = crossings("overworld", tr, w);
  const fell = w.lowest < s.y - 1.5;
  const text = `DEEP1FIGHT ${rep}: ${w.died ? `DIED (${w.by})` : `alive at ${r1(bot.health)}`}${fell ? `, FELL to ${r1(w.lowest - s.y)}` : ""}, ${killed ? `the skeleton killed in ${((Date.now() - t0) / 1000).toFixed(1)} s` : "the skeleton alive"}, crossings ${crossed.length ? crossed.map((c) => `[x ${c.x}, ${c.length === 2 ? "simple" : `long ${c.length}`}${c.hit ? ", hit in flight" : ""}]`).join(" ") : "none"}, holds ${JSON.stringify(w.heldCount)}, hits ${w.hits.length}`;
  t.diagnostic(text);
  console.log(text);
  console.log(`  held: ${w.held.join(" | ")}\n  hits: ${w.hits.join(" | ")}\n  reactions: ${reactions.join(" | ")}`);
  await quiet();
  await inDim("overworld", `kill @e[tag=${TAG}]`).catch(() => undefined);
  if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  return { killed, died: w.died, fell, crossed: crossed.length, text };
}

// ---- the catch: z9o-s2's pit corner, dry ---------------------------------------------------------------------------------

const nether = (c: string): Promise<string> => inDim("the_nether", c);
type Box = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };
const CATCH_PART: Box = { x0: -285, x1: -248, y0: 24, y1: 44, z0: -1440, z1: -1415 };
/** The pit's new floor (the sea's lava taken out down to it). */
const DRY_FLOOR = 24;
/** The walk's start on the walkway at 35 (the lab: from here the line's take-off catches and falls about every other time). */
const CATCH_START = { x: -267.5, y: 35, z: -1423.5 };

/** The part of the fixture in `b`, its lava as air (a dry pit), as a fixture of its own (9v's crop). */
function dryCrop(site: SiteFixture, b: Box): SiteFixture {
  const palette = site.palette.map((s) => (/^minecraft:lava/.test(s) ? "minecraft:air" : s));
  const rows: SiteFixture["rows"] = [];
  for (const [y, z, runs] of site.rows) {
    if (y < b.y0 || y > b.y1 || z < b.z0 || z > b.z1) continue;
    const out: Array<[number, number, number]> = [];
    for (const [dx, length, i] of runs) {
      const a = Math.max(site.kept.x0 + dx, b.x0);
      const e = Math.min(site.kept.x0 + dx + length - 1, b.x1);
      if (a <= e) out.push([a - b.x0, e - a + 1, i]);
    }
    rows.push([y, z, out]);
  }
  return { ...site, name: `${site.name} (dry part)`, palette, kept: { ...b }, rows };
}

async function catchCase(t: TestContext, rep: number): Promise<{ fell: boolean; died: boolean; arrived: boolean; caught: number; text: string }> {
  const bot = arena.bot;
  await quiet();
  setPerception(bot, OPEN);
  const site = readSite("9v-z9o-sea");
  const part = dryCrop(site, CATCH_PART);
  const P = CATCH_PART;
  await nether(`forceload add ${P.x0} ${P.z0} ${P.x1} ${P.z1}`);
  await nether(`tp {bot} -270.5 128 -1430.5`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await nether(`kill @e[type=!minecraft:player,x=${P.x0 - 16},y=${P.y0},z=${P.z0 - 16},dx=${P.x1 - P.x0 + 32},dy=${P.y1 - P.y0 + 30},dz=${P.z1 - P.z0 + 32}]`).catch(() => undefined);
  // A ring of netherrack round the part at the sea's levels: the world's own lava sea there would flow into the dry pit.
  await nether(`forceload add ${P.x0 - 5} ${P.z0 - 5} ${P.x1 + 5} ${P.z1 + 5}`);
  for (let y = DRY_FLOOR - 4; y <= 33; y += 6) await fillAll("the_nether", { x: P.x0 - 5, y, z: P.z0 - 5 }, { x: P.x1 + 5, y: Math.min(33, y + 5), z: P.z1 + 5 }, "minecraft:netherrack");
  await laySite(nether, part);
  // The dry pit's floor, and the gravel that hung over the sea set as netherrack (it would fall into the pit).
  await fillAll("the_nether", { x: P.x0, y: DRY_FLOOR, z: P.z0 }, { x: P.x1, y: DRY_FLOOR, z: P.z1 }, "minecraft:netherrack");
  await fillAll("the_nether", { x: P.x0, y: DRY_FLOOR + 1, z: P.z0 }, { x: P.x1, y: P.y1, z: P.z1 }, "minecraft:netherrack replace minecraft:gravel");
  // The two blocks hung east of the pit at 35 out: dry, a calm walk's long jump from them over the pit to the step (none
  // over the lava there was) would take the corner's place in the fix's plan; so the test is the corner's.
  await fillAll("the_nether", { x: -268, y: 35, z: -1423 }, { x: -267, y: 35, z: -1423 }, "minecraft:air");
  await sleep(1500);
  await kit("golden_helmet");
  // On the walkway at 35, east of the step: the plan's nodes along z -1423.5 (the line's: the walk west, the diagonal jump
  // up from (-271, 35, -1424) onto the step (-272, 36, -1423) past the pit's corner).
  await toStart("the_nether", { x: CATCH_START.x, y: CATCH_START.y, z: CATCH_START.z }, 90);
  await ready(20, 19);
  arena.body.reflexes.start();
  const t0 = Date.now();
  const w = watch(t0);
  let turned = "";
  const step = { x: -271.5, z: -1422.5 };
  const onTurn = (): void => {
    const e = bot.entity;
    if (turned || !e?.position || e.onGround || e.velocity.y <= 0) return;
    if (Math.hypot(e.position.x - step.x, e.position.z - step.z) > 1.7) return;
    turned = `${((Date.now() - t0) / 1000).toFixed(2)} s at ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)}`;
    bot.pathfinder.setGoal(new goals.GoalNear(-258, 34, -1427, 1));
  };
  bot.on("physicsTick", onTurn);
  let outcome = "";
  try {
    const r = await arena.body.runProgram(`const r = await mc.goTo({x: -272, y: 36, z: -1423}, {range: 0, timeoutMs: 15000}); return r;`, { timeoutMs: 25000 });
    outcome = r.status === "ok" ? `ok ${JSON.stringify(r.value ?? null).slice(0, 120)}` : `${r.status}: ${(r.error?.message ?? "").replace(/\s+/g, " ").slice(0, 160)}`;
  } finally {
    bot.removeListener("physicsTick", onTurn);
  }
  await sleep(3000);
  w.stop();
  const fell = w.lowest < 34;
  const caught = w.jumps.reduce((n, j) => n + j.caught, 0);
  const p = bot.entity.position;
  const text = `CATCH ${rep}: ${w.died ? `DIED (${w.by})` : `alive at ${r1(bot.health)}`}${fell ? `, FELL to y ${r1(w.lowest)}` : ""}, turned ${turned || "never"}, caught in the air ${caught} ticks, jumps ${w.jumps.map((j) => `${r1(j.from.x)},${r1(j.from.y)},${r1(j.from.z)}>${j.to ? `${r1(j.to.x)},${r1(j.to.y)},${r1(j.to.z)}` : "?"}${j.caught ? ` c${j.caught}` : ""}`).join(" ")}, holds ${JSON.stringify(w.heldCount)}; ${outcome}; at the end (${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)})`;
  t.diagnostic(text);
  console.log(text);
  await quiet();
  if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  return { fell, died: w.died, arrived: !fell && !w.died, caught, text };
}

// ---- the tests ----------------------------------------------------------------------------------------------------------

before(async () => {
  arena = await openArena("Jumps10c");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  for (const dim of ["overworld", "the_nether"] as Dim[]) {
    await inDim(dim, `kill @e[tag=${TAG}]`).catch(() => undefined);
    const o = ORIGIN[dim];
    await inDim(dim, `forceload remove ${o.x - FX - 1} ${o.z - FZ - 1} ${o.x + FX + 1} ${o.z + FZ + 1}`).catch(() => undefined);
  }
  if (want("catch")) {
    await unloadSite(nether, readSite("9v-z9o-sea")).catch(() => undefined);
    const P = CATCH_PART;
    await nether(`forceload remove ${P.x0 - 5} ${P.z0 - 5} ${P.x1 + 5} ${P.z1 + 5}`).catch(() => undefined);
  }
  await arena?.cmd("time set day").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

for (const c of CASES) {
  test(`${c.name}`, { skip: !want(c.name) }, async (t) => {
    const rows: Row[] = [];
    for (let rep = 1; rep <= REPS; rep++) rows.push(await walkCase(t, c, rep));
    for (const r of rows) console.log(`SUMMARY ${r.text}`);
    if (!expectAfter) return;
    for (const r of rows) {
      assert.equal(r.died, false, r.text);
      assert.equal(r.fell, false, r.text);
      if (c.name === "landmob" || c.name === "landwither") {
        assert.ok(r.planned.every((x) => Math.abs(x.x + 0.5 - 1.5) > 2.5), `no landing beside the ${c.mob}: ${r.text}`);
        assert.ok(r.crossed.every((x) => Math.abs(x.x - 1.5) > 2), `no landing beside the ${c.mob}: ${r.text}`);
      } else if (c.name.endsWith("fire")) {
        assert.ok(r.crossed.every((x) => x.length === 2), `no long jump under fire: ${r.text}`);
        assert.ok(r.arrived, r.text);
      } else if (c.name === "fightgap") {
        assert.ok(/the mob dead/.test(r.text), r.text);
      } else assert.ok(r.arrived, r.text);
    }
  });
}

test("deep1fight", { skip: !want("deep1fight") }, async (t) => {
  const rows = [];
  for (let rep = 1; rep <= REPS; rep++) rows.push(await deepFight(t, rep));
  for (const r of rows) console.log(`SUMMARY ${r.text}`);
  if (!expectAfter) return;
  for (const r of rows) {
    assert.equal(r.died, false, r.text);
    assert.equal(r.fell, false, r.text);
    assert.ok(r.killed, r.text);
  }
});

test("catch", { skip: !want("catch") }, async (t) => {
  const rows = [];
  for (let rep = 1; rep <= REPS; rep++) rows.push(await catchCase(t, rep));
  for (const r of rows) console.log(`SUMMARY ${r.text}`);
  if (!expectAfter) return;
  for (const r of rows) {
    assert.equal(r.died, false, r.text);
    assert.equal(r.fell, false, r.text);
  }
});
