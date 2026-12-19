// Round 7n on the server: the death of z1t-s4 (2026-11-22, 80.3 min, "EvalBot tried to swim in lava"). In the Nether in
// full kit (a golden helmet, iron, 3 shields, an iron sword) mc.findSpawner stood the bot still for 1.8 s on a floor
// one block thick 35 above the lava sea; a ghast 51 off fired, its fireball hit the bot (the shield up, 1.9 lost) and
// its burst took the block under the feet: the same tick the bot was in the air, at rest, and it fell straight down
// 35.9 into the lava and burned. take_cover began 12 ticks after the hit, the bot falling already.
//
// The Nether site (S, feet 66) in a barrier box x -12..58, z -9..9, y 27..84: the lava sea at y 29 and 30 over stone;
// the cliff x -10..-1, z -5..5, netherrack from the sea up to 65 (ground that holds); the ledge x 0..6, z -2..2, one
// layer of netherrack at 65 with the open air under it down to the sea. The bot in the run's kit (and fire resistance:
// a fall into the lava shows as a failure, not as a death) on the ledge at x 5, a program standing (mc.wait). Cases:
//  1. "fireball": a ghast's fireball (power 1, the ghast's start speed and acceleration) summoned 50 off and 10 up,
//     aimed at the bot: off the weak floor onto the cliff before its burst, no fall;
//  2. "ghast": a ghast 46 off and 8 up with its AI, for 30 s, the program run again whenever it is cut: no fall, never in
//     the lava, alive;
// and in the overworld's sky 7b's stair by a ravine (edgeFight7b.itest's site, 30 south of it):
//  3. "take-off": 7b's keys (down the stair at a sprint, a sprint-jump at the first touch-down, every key let go the tick
//     after) in the take_cover and the flee reactions: the jump not taken, no fall (before, the step guard judged only
//     a fight's jumps with the keys let go; the sprint-jump with the keys held landed on the stair).
// COVEREDGE7N names the cases (a comma list; all by default), COVEREDGE7N_REPS their reps (default 2).
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { recordFalls, type FallRecord } from "./fallLog";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const ONLY = (process.env.COVEREDGE7N ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.COVEREDGE7N_REPS ?? 2);

let arena: Arena;
const h = arenaHelpers(() => arena);
const falls: FallRecord[] = [];
let deaths = 0;

/** The Nether site: the ledge's feet level 66. */
const S = { x: 1700, y: 66, z: 1700 };
const BOX = { x0: S.x - 12, x1: S.x + 58, y0: 27, y1: 84, z0: S.z - 9, z1: S.z + 9 };
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const N = (dx: number, y: number, dz: number): Vec3Like => ({ x: S.x + dx, y, z: S.z + dz });
const fillN = (a: Vec3Like, b: Vec3Like, block: string): Promise<void> => fillIn("the_nether", a, b, `minecraft:${block}`);
const TAG = "coverEdge7n";

before(async () => {
  arena = await openArena("CoverEdgeBot");
  useArena(arena);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  await nether(`kill @e[type=!minecraft:player,x=${BOX.x0},y=${BOX.y0},z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=${BOX.y1 - BOX.y0},dz=${BOX.z1 - BOX.z0}]`).catch(() => undefined);
  await nether(`forceload remove ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`).catch(() => undefined);
  await h.run(`forceload remove ${sky().x - 9} ${sky().z - 6} ${sky().x + 14} ${sky().z + 6}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  await arena.reset();
});

// ---- the Nether site ---------------------------------------------------------------------------------------

async function killInBox(filter = "type=!minecraft:player"): Promise<void> {
  await nether(`kill @e[${filter},x=${BOX.x0},y=${BOX.y0},z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=${BOX.y1 - BOX.y0},dz=${BOX.z1 - BOX.z0}]`);
}

async function buildNether(): Promise<void> {
  const { x0, x1, y0, y1, z0, z1 } = BOX;
  await nether(`forceload add ${x0} ${z0} ${x1} ${z1}`);
  // The shell first (the terrain's lava kept out), then the inside cleared in three slabs (the fill's limit).
  await fillN({ x: x0, y: y0, z: z0 }, { x: x1, y: y0, z: z1 }, "barrier");
  await fillN({ x: x0, y: y1, z: z0 }, { x: x1, y: y1, z: z1 }, "barrier");
  await fillN({ x: x0, y: y0, z: z0 }, { x: x0, y: y1, z: z1 }, "barrier");
  await fillN({ x: x1, y: y0, z: z0 }, { x: x1, y: y1, z: z1 }, "barrier");
  await fillN({ x: x0, y: y0, z: z0 }, { x: x1, y: y1, z: z0 }, "barrier");
  await fillN({ x: x0, y: y0, z: z1 }, { x: x1, y: y1, z: z1 }, "barrier");
  for (const [a, b] of [[y0 + 1, 46], [47, 65], [66, y1 - 1]]) await fillN({ x: x0 + 1, y: a, z: z0 + 1 }, { x: x1 - 1, y: b, z: z1 - 1 }, "air");
  await killInBox();
  // The lava sea, the cliff, the ledge.
  await fillN({ x: x0 + 1, y: y0 + 1, z: z0 + 1 }, { x: x1 - 1, y: y0 + 1, z: z1 - 1 }, "stone");
  await fillN({ x: x0 + 1, y: y0 + 2, z: z0 + 1 }, { x: x1 - 1, y: y0 + 3, z: z1 - 1 }, "lava");
  await fillN(N(-10, y0 + 2, -5), N(-1, S.y - 1, 5), "netherrack");
  await fillN(N(0, S.y - 1, -2), N(6, S.y - 1, 2), "netherrack");
}

/** The run's kit: a golden helmet and iron, 3 shields (one in the off hand), an iron sword, 13 cooked beef, 20 cobblestone, 3 netherrack. */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("shield", 3);
  await h.give("iron_sword");
  await h.give("cooked_beef", 13);
  await h.give("cobblestone", 20);
  await h.give("netherrack", 3);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield" && arena.bot.inventory.slots[5]?.name === "golden_helmet", "the kit on");
}

/**
 * On the ledge at x 5.0 (on the line between its cells 4 and 5), facing the way the shots come from (east). At x 4.5 the
 * burst east of the bot took its cell, and its knock-back (0.3 west) set it on cell 3, which held (the line, 3 of 3).
 */
async function toTheLedge(): Promise<void> {
  const bot = arena.bot;
  // "5.0": a whole number is set to the block's middle by the command.
  await nether(`tp ${bot.username} ${(S.x + 5).toFixed(1)} ${S.y} ${S.z + 0.5} -90 0`);
  await eventually(
    () => String(bot.game.dimension).includes("nether") && bot.entity.onGround && Math.abs(bot.entity.position.x - (S.x + 5)) < 0.3 && bot.blockAt(bot.entity.position.offset(0, -1, 0))?.name === "netherrack" && bot.blockAt(bot.entity.position.offset(-6, -1, 0))?.name === "netherrack" && bot.blockAt(bot.entity.position.offset(0, -2, 0))?.name === "air",
    "on the ledge, the site at the client",
    20000
  );
  await arena.cmd("effect give {bot} minecraft:fire_resistance 300 0 true");
  await sleep(1000);
}

/** The ledge's blocks left (35 built). */
function ledgeLeft(): number {
  let n = 0;
  for (let dx = 0; dx <= 6; dx++) for (let dz = -2; dz <= 2; dz++) if (arena.bot.blockAt(new Vec3(S.x + dx, S.y - 1, S.z + dz))?.name === "netherrack") n += 1;
  return n;
}

/** The ledge's and the cliff top's cells a burst took (x,z), for the record. */
function blownCells(): string[] {
  const out: string[] = [];
  for (let dx = -10; dx <= 6; dx++) {
    for (let dz = -5; dz <= 5; dz++) {
      if (dx >= 0 && Math.abs(dz) > 2) continue;
      if (arena.bot.blockAt(new Vec3(S.x + dx, S.y - 1, S.z + dz))?.name !== "netherrack") out.push(`${dx},${dz}`);
    }
  }
  return out;
}

/**
 * A ghast's fireball from `from` at the bot: the ghast's start (0.1 a tick along its way, acceleration 0.1) and power
 * (1). Aimed at the feet (`up` 0.3): a ghast aims at the middle, and its burst there takes the floor under the feet
 * only now and then (the line's first run: 5 of the ledge's blocks, not the bot's); at the feet the burst is at the
 * floor, as in z1t-s4.
 */
async function fireAtTheBot(from: Vec3Like, up = 0.3): Promise<void> {
  const p = arena.bot.entity.position;
  const d = { x: p.x - from.x, y: p.y + up - from.y, z: p.z - from.z };
  const n = Math.hypot(d.x, d.y, d.z);
  const m = (v: number): string => `${((v / n) * 0.1).toFixed(4)}d`;
  await nether(`summon minecraft:fireball ${from.x} ${from.y} ${from.z} {Motion:[${m(d.x)},${m(d.y)},${m(d.z)}],acceleration_power:0.1d,ExplosionPower:1b}`);
}

interface Watch {
  started: string[];
  ended: string[];
  held: string[];
  falls: string[];
  fallTicks: string[];
  /** The lowest feet y on the ground. */
  lowest: number;
  lavaTicks: number;
  died: boolean;
  track: string[];
  /** Each fireball: when first seen and when gone (ms from the watch's start), and where the bot stood then. */
  fireballs: string[];
}

const fallsOf = (list: FallRecord[]): string[] => list.filter((f) => f.blocks >= 4).map((f) => `${f.blocks} from ${(f.from.x - S.x).toFixed(1)},${f.from.y.toFixed(1)},${(f.from.z - S.z).toFixed(1)} into ${f.landedIn}`);

/** Watches the bot for `ms` while `during` runs (it is not awaited past the time): reactions, falls, the lowest feet, the lava, the fireballs. */
async function watch(ms: number, during: (t0: number) => Promise<void>): Promise<Watch> {
  const bot = arena.bot;
  const w: Watch = { started: [], ended: [], held: [], falls: [], fallTicks: [], lowest: bot.entity.position.y, lavaTicks: 0, died: false, track: [], fireballs: [] };
  const t0 = Date.now();
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => `(${(bot.entity.position.x - S.x).toFixed(1)},${bot.entity.position.y.toFixed(1)},${(bot.entity.position.z - S.z).toFixed(1)})`;
  const onStart = (d: { name: string; why: string }): void => {
    w.started.push(`${at()} ${d.name}: ${d.why.slice(0, 220)}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    w.ended.push(`${at()} ${d.name}: ${d.outcome.slice(0, 220)}`);
  };
  const onHeld = (what: string): void => {
    if (w.held.length < 20) w.held.push(`${at()} ${what}`);
  };
  const seen = new Map<number, string>();
  const onTick = (): void => {
    const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
    if (e.onGround) w.lowest = Math.min(w.lowest, e.position.y);
    if (e.isInLava) w.lavaTicks += 1;
    const balls = new Set<number>();
    for (const b of Object.values(bot.entities)) {
      if (b.name !== "fireball") continue;
      balls.add(b.id);
      if (!seen.has(b.id)) seen.set(b.id, `#${b.id} seen at ${at()} ${Math.round(b.position.distanceTo(e.position))} off, the bot at ${where()}`);
    }
    for (const [id, text] of seen) {
      if (balls.has(id)) continue;
      w.fireballs.push(`${text}; gone at ${at()}, the bot at ${where()} ${e.onGround ? "on the ground" : "in the air"}, ${arena.body.reflexes.reacting ?? "no reaction"}`);
      seen.delete(id);
    }
  };
  const deathsBefore = deaths;
  falls.length = 0;
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("step_held" as never, onHeld as never);
  bot.on("physicsTick", onTick);
  let running: Promise<void> | null = null;
  try {
    running = during(t0).catch((error: unknown) => {
      w.track.push(`during: ${error instanceof Error ? error.message : String(error)}`);
    });
    while (Date.now() - t0 < ms && deaths === deathsBefore) {
      if (w.track.length < 80) w.track.push(`${at()} ${where()} h${Math.round(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
      if (fallsOf(falls).length > 0 && w.lavaTicks > 20) break;
      await sleep(250);
    }
    // 10v: a fall under way when the time is up is waited for (from the cliff's top it lands within 3 s): the watch ended
    // with the bot in the air past the cliff's edge (10v's base, a rep at x -10.7, y 54.3) and the rep passed.
    const landBy = Date.now() + 4000;
    while (deaths === deathsBefore && Date.now() < landBy && !bot.entity.onGround && !(bot.entity as typeof bot.entity & { isInLava?: boolean }).isInLava) await sleep(100);
    await sleep(300);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("step_held" as never, onHeld as never);
    bot.removeListener("physicsTick", onTick);
  }
  w.died = deaths !== deathsBefore;
  w.falls = fallsOf(falls);
  w.fallTicks = falls.filter((f) => f.blocks >= 4).flatMap((f) => f.ticks.slice(-30));
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await Promise.race([running, sleep(5000)]);
  return w;
}

function report(label: string, w: Watch): void {
  console.log(`${label}: ${w.died ? "DIED" : `alive at health ${arena.bot.health.toFixed(1)}`}, at (${(arena.bot.entity.position.x - S.x).toFixed(1)}, ${arena.bot.entity.position.y.toFixed(1)}, ${(arena.bot.entity.position.z - S.z).toFixed(1)}); lowest feet ${w.lowest.toFixed(2)}; lava ticks ${w.lavaTicks}; the ledge's blocks left ${ledgeLeft()} of 35, cells blown ${JSON.stringify(blownCells())}; falls ${JSON.stringify(w.falls)}`);
  console.log(`${label} fireballs: ${JSON.stringify(w.fireballs)}`);
  console.log(`${label} reactions: ${JSON.stringify(w.started)}`);
  console.log(`${label} ended: ${JSON.stringify(w.ended)}`);
  console.log(`${label} held: ${JSON.stringify(w.held.slice(0, 8))}`);
  console.log(`${label} track: ${w.track.join(" | ")}`);
  if (w.fallTicks.length) console.log(`${label} fall ticks: ${w.fallTicks.join(" | ")}`);
}

/** The program the bot stands in, again whenever it is cut (as the model calls again), until `until`. */
async function standing(until: number): Promise<void> {
  while (Date.now() < until - 500) {
    const left = until - Date.now();
    await arena.body.runProgram(`await mc.wait(${Math.max(500, left - 300)}); return "waited";`, { timeoutMs: left + 2000 }).catch(() => undefined);
    await sleep(300);
  }
}

describe("a ghast's burst through the floor over the lava sea (7n, z1t-s4)", () => {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`fireball ${rep}: a ghast's fireball from 50 off at the bot standing in a program on one layer of netherrack 35 over the lava: onto the cliff before its burst, no fall`, { skip: !want("fireball") }, async () => {
      await buildNether();
      await kit();
      await toTheLedge();
      const w = await watch(9000, async (t0) => {
        arena.body.reflexes.start();
        const program = standing(t0 + 9000);
        // Standing in it a moment first (findSpawner stood 1.8 s).
        await sleep(1800);
        await fireAtTheBot(N(54.5, S.y + 10, 0.5));
        await program;
      });
      report(`FIREBALL ${rep}`, w);
      const at = arena.bot.entity.position;
      assert.deepEqual(w.falls, [], "no fall");
      assert.equal(w.lavaTicks, 0, "never in the lava");
      assert.ok(!w.died, "alive");
      assert.ok(w.lowest >= S.y - 1.5, `never below the burst's crater: lowest ${w.lowest.toFixed(2)}`);
      assert.ok(at.x < S.x - 0.3, `on the cliff at the end: x ${(at.x - S.x).toFixed(2)}`);
      assert.ok(w.started.some((s) => /firm_ground/.test(s)), `firm_ground: ${JSON.stringify(w.started)}`);
    });
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`ghast ${rep}: a ghast 46 off with its AI fires at the bot for 30 s, the program run again when cut: no fall, never in the lava, alive`, { skip: !want("ghast") }, async () => {
      await buildNether();
      await kit();
      await toTheLedge();
      const w = await watch(30000, async (t0) => {
        await killInBox("type=!minecraft:player");
        await nether(`summon minecraft:ghast ${S.x + 46.5} ${S.y + 8} ${S.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
        arena.body.reflexes.start();
        // What the Nether spawns in the box meanwhile (not the test's ghast nor its fireballs) is taken away.
        const sweep = setInterval(() => void killInBox(`type=!minecraft:player,type=!minecraft:ghast,type=!minecraft:fireball,type=!minecraft:item`).catch(() => undefined), 3000);
        const strays = setInterval(() => void killInBox(`type=minecraft:ghast,tag=!${TAG}`).catch(() => undefined), 3000);
        try {
          await standing(t0 + 30000);
        } finally {
          clearInterval(sweep);
          clearInterval(strays);
        }
      });
      report(`GHAST ${rep}`, w);
      await killInBox("type=minecraft:ghast");
      assert.deepEqual(w.falls, [], "no fall");
      assert.equal(w.lavaTicks, 0, "never in the lava");
      assert.ok(!w.died, "alive");
      assert.ok(w.lowest >= S.y - 6, `on the cliff's top or its craters: lowest ${w.lowest.toFixed(2)}`);
    });
  }
});

// ---- 7b's stair by the ravine, in the reflexes' movements --------------------------------------------------------

/** 7b's site (edgeFight7b.itest), 30 south of it: 45 east of the arena and 30 up. */
const sky = (): Vec3Like => ({ x: arena.origin.x + 45, y: arena.origin.y + 30, z: arena.origin.z + 30 });
const at = (dx: number, feet: number, dz = 0): Vec3Like => ({ x: sky().x + dx, y: sky().y + feet, z: sky().z + dz });
const BOTTOM = -20;
const feetNow = (): number => arena.bot.entity.position.y - sky().y;

async function row(x0: number, x1: number, feet: number): Promise<void> {
  await h.fill(at(x0, feet - 1, -3), at(x1, feet - 1, 3), "stone");
}

/** The bot's ledge (feet 0) x -6..0, a stair down x 1..4 (feet -1 to -4), the ravine x 5..6 down to feet -20, the ledge across x 7..11 (feet -5); barriers round it. */
async function buildStair(): Promise<void> {
  const s = sky();
  await h.run(`forceload add ${s.x - 9} ${s.z - 6} ${s.x + 14} ${s.z + 6}`);
  await h.run(`kill @e[type=!minecraft:player,x=${s.x - 9},y=${s.y + BOTTOM - 2},z=${s.z - 6},dx=23,dy=${-BOTTOM + 8},dz=12]`);
  await h.fill({ x: s.x - 9, y: s.y + BOTTOM - 2, z: s.z - 6 }, { x: s.x + 14, y: s.y + 4, z: s.z + 6 }, "air");
  await h.fill(at(-8, BOTTOM - 1, -5), at(13, BOTTOM - 1, 5), "stone");
  await row(-6, 0, 0);
  for (let i = 1; i <= 4; i++) await row(i, i, -i);
  await row(7, 11, -5);
  await h.fill(at(-7, BOTTOM, -4), at(12, 3, -4), "barrier");
  await h.fill(at(-7, BOTTOM, 4), at(12, 3, 4), "barrier");
  await h.fill(at(-7, BOTTOM, -4), at(-7, 3, 4), "barrier");
  await h.fill(at(12, BOTTOM, -4), at(12, 3, 4), "barrier");
  await eventually(() => h.nameAt(at(0, -1)) === "stone" && h.nameAt(at(4, -5)) === "stone" && h.nameAt(at(9, -6)) === "stone" && h.nameAt(at(5, -1)) === "air" && h.nameAt(at(5, BOTTOM - 1)) === "stone", "the stair at the client", 20000);
}

async function toTheStairTop(): Promise<void> {
  const p = at(-2, 0);
  await h.run(`tp {bot} ${p.x + 0.5} ${p.y} ${p.z + 0.5} -90 0`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - (p.x + 0.5)) < 0.3 && arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - p.y) < 0.1, "on the stair's top", 10000);
}

describe("7b's take-off in the reflexes' movements (7n)", () => {
  for (const reaction of ["take_cover", "flee"]) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`take-off ${reaction} ${rep}: down the stair at a sprint, a sprint-jump at the touch-down, every key let go in the air, in ${reaction}: the jump is not taken, no fall`, { skip: !want("take-off") }, async () => {
        await buildStair();
        await h.wearIron();
        await toTheStairTop();
        const bot = arena.bot;
        falls.length = 0;
        const deathsBefore = deaths;
        const held: string[] = [];
        const onHeld = (what: string): void => {
          held.push(what);
        };
        bot.on("step_held" as never, onHeld as never);
        // Before the body's own listeners, as the pathfinder's: the keys the guards then see (edgeFight7b's take-off).
        const now: { phase: "run" | "jump" | "air" | "done" } = { phase: "run" };
        let jumpFrom = "";
        const press = (): void => {
          const p = bot.entity.position;
          const feet = p.y - sky().y;
          if (now.phase === "run") {
            void bot.look(-Math.PI / 2, 0, true);
            bot.setControlState("forward", true);
            bot.setControlState("sprint", true);
            if (bot.entity.onGround && feet < -0.5) {
              now.phase = "jump";
              jumpFrom = `${(p.x - sky().x).toFixed(2)},${feet.toFixed(2)}`;
              bot.setControlState("jump", true);
            }
          } else if (now.phase === "jump") {
            now.phase = "air";
            bot.clearControlStates();
          } else if (now.phase === "air" && bot.entity.onGround) {
            now.phase = "done";
            bot.clearControlStates();
          }
        };
        setReacting(bot, reaction);
        bot.prependListener("physicsTick", press);
        try {
          const until = Date.now() + 8000;
          while (Date.now() < until && now.phase !== "done" && deaths === deathsBefore) await sleep(50);
          await sleep(1500);
        } finally {
          bot.removeListener("physicsTick", press);
          bot.removeListener("step_held" as never, onHeld as never);
          bot.clearControlStates();
          setReacting(bot, null);
        }
        const died = deaths !== deathsBefore;
        const list = falls.filter((f) => f.blocks >= 4).map((f) => `${f.blocks} from ${(f.from.x - sky().x).toFixed(1)},${(f.from.y - sky().y).toFixed(1)} into ${f.landedIn}`);
        console.log(`TAKE-OFF ${reaction} ${rep}: ${died ? "DIED" : `alive at health ${bot.health.toFixed(1)}`}, feet ${feetNow().toFixed(2)}, x ${(bot.entity.position.x - sky().x).toFixed(2)}; the jump pressed at ${jumpFrom}; falls ${JSON.stringify(list)}; held ${JSON.stringify(held.slice(0, 6))}`);
        assert.deepEqual(list, [], "no fall");
        assert.ok(!died, "alive");
      });
    }
  }
});
