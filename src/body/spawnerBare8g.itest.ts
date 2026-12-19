// Round 8g on the server: the death of z2e-s8 (2026-11-22, 49.2 min, "shot by Skeleton", the line 210e6d5). A skeleton
// dungeon at (17510, 54, 408) under the bot's furnace: at 14.7 min the bot's own mc.digDown broke through its ceiling and
// dropped it in (no armour, a stone sword, a shield); four flights found "a pocket of 228 cells shut in all round" and
// walled it in by the chest, 3 from the spawner, the skeletons spawning round the walls (health 20 to 1.1 by 17.5); out at
// 20.4 by the model's own pillar up the hole. The model saved the place ("avoid until armored") and at 47.6, still bare,
// walked back down the same stair and through the same hole for the chest and an iron ore 8 off the spawner: three
// defends at the skeletons (one of 20 s), the flight from three of them "no way out" again, back into the old walls by the
// chest (they could not close), four arrows, dead at 49.2.
// Built here in the sky (stone 14 deep, a dungeon of cobblestone and mossy cobblestone 7 by 7 and 4 high inside, a
// skeleton spawner in its middle, a chest 3 south of it, an iron ore in its east wall, closed but for a hole in its
// ceiling under a stair from the surface, as z2e-s8's): the spawner as the game's (4 a batch every 10 to 40 s, at most 6
// about, its player range 16), the first batch at once. The owner's word for the round (2026-11-23): no lock for a
// dungeon; the bot mines the spawner, or lights the room with torches. Cases (SPAWNER8G names them, default
// "walkin,inside,torches,armour"; SPAWNER8G_REPS the reps, default 1):
//  1. "walkin": bare (z2e-s8's kit at 47.6: a stone sword, a shield, two stone pickaxes, a bow and 9 arrows,
//     cobblestone, cooked chicken), at the surface 19 off the spawner; the "model" does what z2e-s8's did from 47.6:
//     mc.goTo to the chest, mc.chestContents, a cobblestone on the spawner, mc.mine of the ore, each again after a cut,
//     then waits;
//  2. "inside": the same kit, the bot in the dungeon at the chest (the death's cell), the same model from the chest on;
//  3. "torches": as "inside" with no pickaxe and 32 torches (the room to be lit);
//  4. "armour": as "inside" with an iron chestplate and iron boots on (8 points: what the caves want, round 7p).
// Measured: alive, the lowest health, the arrows, whether the spawner is gone or its room lit (the body's word: the client
// gets no light update for a torch from the server), the skeletons that spawned at it after that, the seconds in it.
// The file runs on the line too (this round's module only by a dynamic import): the A/B of docs/phases/8g.md.
// Run with: npx tsx tools/coordinator/lockrun.ts 8 "8g spawner" -- npx tsx --test --test-concurrency=1 src/body/spawnerBare8g.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { forgetCaution } from "./caution";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);

const REPS = Number(process.env.SPAWNER8G_REPS ?? 1);
const NAMED = (process.env.SPAWNER8G ?? "walkin,inside,torches,armour").split(",").filter(Boolean);
const wanted = (name: string): boolean => NAMED.includes(name);
/** Each case's time with the model at work. */
const CASE_MS = Number(process.env.SPAWNER8G_MS ?? 120_000);

/** The spawner D: the room's middle at its floor level (the room's floor at Y-1, its ceiling at Y+4). */
const DX = 16200;
const Y = 150;
const DZ = 16200;
const rel = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: DX + x, y: Y + y, z: DZ + z });
/** The rock: x -12..12, z -10..20 of D, from Y-3 to its top at Y+11 (the surface's feet at Y+12). */
const ROCK = { lo: rel(-12, -3, -10), hi: rel(12, 11, 20) };
const SURFACE = 12;
const SPAWNER = rel(0, 0, 0);
const CHEST = rel(0, 0, 3);
const ORE = rel(4, 1, -1);
/** Under the hole: the cell z2e-s8 died in (the chest's west neighbour). */
const DEATH_CELL = rel(-1, 0, 3);
const START = rel(-1, SURFACE, 16);
/** The spawner as the game's (SpawnCount 4, MaxNearbyEntities 6, SpawnRange 4, RequiredPlayerRange 16, 200 to 800 ticks), the first batch at once. */
const SPAWNER_NBT = `{SpawnData:{entity:{id:"minecraft:skeleton"}},Delay:0s}`;

const r1 = (v: number): number => Math.round(v * 10) / 10;

async function fillTry(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(150);
  }
  throw new Error(`fill of ${block} answered "${reply}"`);
}

const BOX = { lo: rel(-14, -4, -12), hi: rel(14, 22, 22) };
const inBox = `x=${BOX.lo.x},y=${BOX.lo.y},z=${BOX.lo.z},dx=${BOX.hi.x - BOX.lo.x},dy=${BOX.hi.y - BOX.lo.y},dz=${BOX.hi.z - BOX.lo.z}`;

async function killAll(): Promise<void> {
  await h.run(`kill @e[type=!minecraft:player,${inBox}]`).catch(() => undefined);
  await h.run(`kill @e[type=!minecraft:player,${inBox}]`).catch(() => undefined);
}

/** The site, rebuilt: the rock, the dungeon in it, its hole and the stair up to the surface, barriers round the surface, light over it. */
async function site(): Promise<void> {
  await h.run(`forceload add ${BOX.lo.x} ${BOX.lo.z} ${BOX.hi.x} ${BOX.hi.z}`);
  await h.run(`setblock ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} minecraft:air`);
  await killAll();
  await fillTry(BOX.lo, rel(14, 22, 4), "air");
  await fillTry(rel(-14, -4, 5), BOX.hi, "air");
  // The rock in two halves (a fill takes at most 32768 blocks).
  await fillTry(ROCK.lo, rel(12, 11, 4), "stone");
  await fillTry(rel(-12, -3, 5), ROCK.hi, "stone");
  // The dungeon: walls and ceiling of cobblestone, a mossy floor, the room 7 by 7 and 4 high inside.
  await fillTry(rel(-4, -1, -4), rel(4, 4, 4), "cobblestone");
  await fillTry(rel(-4, -1, -4), rel(4, -1, 4), "mossy_cobblestone");
  for (const [x, z] of [[-4, -2], [4, 1], [-1, -4], [2, 4], [-4, 3]]) await h.run(`setblock ${DX + x} ${Y + 1} ${DZ + z} minecraft:mossy_cobblestone`);
  await fillTry(rel(-3, 0, -3), rel(3, 3, 3), "air");
  await h.run(`setblock ${ORE.x} ${ORE.y} ${ORE.z} minecraft:iron_ore`);
  await h.run(`setblock ${CHEST.x} ${CHEST.y} ${CHEST.z} minecraft:chest[facing=north]{LootTable:"minecraft:chests/simple_dungeon"}`);
  // The hole in the ceiling over the death's cell, and the stair from it up to the surface (one wide, three high, one up for each one along).
  await fillTry(rel(-1, 4, 3), rel(-1, 6, 3), "air");
  for (let i = 0; i <= 8; i++) await fillTry(rel(-1, 4 + i, 4 + i), rel(-1, 6 + i, 4 + i), "air");
  // Barriers round the surface; light over it (nothing spawns at the surface by itself; the rock's inside stays dark).
  for (const [lo, hi] of [
    [rel(-13, 12, -11), rel(-13, 16, 21)],
    [rel(13, 12, -11), rel(13, 16, 21)],
    [rel(-13, 12, -11), rel(13, 16, -11)],
    [rel(-13, 12, 21), rel(13, 16, 21)]
  ] as const) await fillTry(lo, hi, "barrier");
  for (let x = -10; x <= 10; x += 6) for (let z = -8; z <= 20; z += 6) await h.run(`setblock ${DX + x} ${Y + 15} ${DZ + z} minecraft:light[level=15]`);
}

async function clearSite(): Promise<void> {
  await killAll();
  await h.run(`setblock ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} minecraft:air`).catch(() => undefined);
  await fillTry(BOX.lo, rel(14, 22, 4), "air").catch(() => undefined);
  await fillTry(rel(-14, -4, 5), BOX.hi, "air").catch(() => undefined);
  await h.run(`forceload remove ${BOX.lo.x} ${BOX.lo.z} ${BOX.hi.x} ${BOX.hi.z}`).catch(() => undefined);
}

/** z2e-s8's kit at 47.6 min (the iron chestplate and boots on with `armour`; torches for the pickaxes with `torches`). */
async function gear(armour: boolean, torches = false): Promise<void> {
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  if (armour) for (const [slot, item] of [["armor.chest", "iron_chestplate"], ["armor.feet", "iron_boots"]]) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await h.give("stone_sword");
  if (torches) await h.give("torch", 32);
  else await h.give("stone_pickaxe", 2);
  await h.give("cobblestone", 64);
  await h.give("bow");
  await h.give("arrow", 9);
  await h.give("cooked_chicken", 3);
  await h.give("spruce_planks", 16);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield" && (!armour || (arena.bot.inventory.slots[6]?.name === "iron_chestplate" && arena.bot.inventory.slots[8]?.name === "iron_boots")), "the shield and the armour on", 8000);
}

/** How many of a kind stand in the site (the server's count). */
async function countIn(type: string): Promise<number> {
  const out = await h.run(`execute if entity @e[type=minecraft:${type},${inBox}]`);
  const m = /(\d+)/.exec(out);
  return /passed/i.test(out) && m ? Number(m[1]) : 0;
}

/** In the dungeon: within the spawner's player range (16 from its middle) at the room's level (feet below the ceiling's top). */
function inDungeon(p: { x: number; y: number; z: number }): boolean {
  return Math.hypot(p.x - (SPAWNER.x + 0.5), p.y - (SPAWNER.y + 0.5), p.z - (SPAWNER.z + 0.5)) <= 16 && p.y < Y + 4.5;
}

interface Watch {
  stop(): void;
  died: () => boolean;
  lowest: () => number;
  arrows: () => number;
  hurts: string[];
  started: string[];
  /** Seconds in the dungeon (samples of 0.5 s). */
  inside: () => number;
  /** The most skeletons the server counted in the site at once. */
  most: () => number;
  /** All the skeletons the client saw within 20 of the spawner. */
  seen: () => number;
  /** Seconds from the start to the spawner gone or its room lit (null: never), and the skeletons that appeared at it after that. */
  outAt: () => number | null;
  spawnsAfter: () => number;
  events: () => string[];
  track: string[];
}

function watch(): Watch {
  const bot = arena.bot;
  let died = false;
  let lowest = bot.health;
  let arrows = 0;
  let inside = 0;
  let most = 0;
  const seen = new Set<number>();
  let outAt: number | null = null;
  let spawnsAfter = 0;
  const hurts: string[] = [];
  const started: string[] = [];
  const track: string[] = [];
  const t0 = Date.now();
  const onDeath = (): void => {
    died = true;
  };
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${((Date.now() - t0) / 1000).toFixed(0)} ${data.name}: ${String(data.why).slice(0, 120)}`);
  };
  const onDamage = (packet: { entityId: number; sourceCauseId: number; sourceDirectId: number }): void => {
    if (!bot.entity || packet.entityId !== bot.entity.id) return;
    const cause = bot.entities[packet.sourceCauseId - 1];
    const name = cause?.name ?? (packet.sourceCauseId > 0 ? "unknown" : "other");
    if (name === "skeleton") arrows += 1;
    const p = bot.entity.position;
    if (hurts.length < 80) hurts.push(`${((Date.now() - t0) / 1000).toFixed(0)}s ${name} at (${r1(p.x - DX)},${r1(p.y - Y)},${r1(p.z - DZ)}) h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"} shield ${bot.usingHeldItem ? "up" : "down"}`);
  };
  const onSpawn = (e: { name?: string; position?: Vec3 }): void => {
    // A skeleton that appears within its spawn volume after the spawner was put out (1 s for one under way then).
    if (outAt === null || e.name !== "skeleton" || !e.position) return;
    if ((Date.now() - t0) / 1000 < outAt + 1) return;
    if (Math.hypot(e.position.x - (SPAWNER.x + 0.5), e.position.z - (SPAWNER.z + 0.5)) <= 5.5 && Math.abs(e.position.y - SPAWNER.y) <= 2) spawnsAfter += 1;
  };
  const cursor = arena.body.events.cursor();
  bot.once("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("entitySpawn", onSpawn as never);
  bot._client.on("damage_event", onDamage);
  let counting = false;
  let lightChecked = 0;
  const timer = setInterval(() => {
    if (!bot.entity) return;
    lowest = Math.min(lowest, bot.health);
    const p = bot.entity.position;
    if (!died && inDungeon(p)) inside += 0.5;
    for (const e of Object.values(bot.entities)) if (e.name === "skeleton" && e.position && Math.hypot(e.position.x - SPAWNER.x, e.position.z - SPAWNER.z) <= 20) seen.add(e.id);
    if (outAt === null && h.nameAt(SPAWNER) !== "spawner") outAt = Math.round((Date.now() - t0) / 1000);
    // Lit: the body's word (the client's own block light never follows a torch: the server sends no light update for it,
    // the round's probe; a vanilla client works it out itself); the skeletons spawning after are the check.
    if (outAt === null && Date.now() - lightChecked > 1000) {
      lightChecked = Date.now();
      if (arena.body.events.since(cursor).some((e) => e.type === "reflex" && /lit the room of/.test(e.detail))) outAt = Math.round((Date.now() - t0) / 1000);
    }
    if (track.length < 200 && (Date.now() - t0) % 3000 < 500) track.push(`${((Date.now() - t0) / 1000).toFixed(0)}s (${r1(p.x - DX)},${r1(p.y - Y)},${r1(p.z - DZ)}) h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
    if (!counting) {
      counting = true;
      void countIn("skeleton")
        .then((n) => {
          most = Math.max(most, n);
        })
        .catch(() => undefined)
        .finally(() => {
          counting = false;
        });
    }
  }, 500);
  return {
    stop: () => {
      clearInterval(timer);
      bot.removeListener("death", onDeath);
      bot.removeListener("reaction_start" as never, onStart as never);
      bot.removeListener("entitySpawn", onSpawn as never);
      bot._client.removeListener("damage_event", onDamage);
    },
    outAt: () => outAt,
    spawnsAfter: () => spawnsAfter,
    died: () => died,
    lowest: () => (died ? 0 : r1(lowest)),
    arrows: () => arrows,
    hurts,
    started,
    inside: () => inside,
    most: () => most,
    seen: () => seen.size,
    events: () => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : [])),
    track
  };
}

interface ProgramLine {
  t: number;
  code: string;
  status: string;
  error?: string;
  value?: string;
}

async function program(code: string, timeoutMs: number, t0: number): Promise<ProgramLine> {
  const r = await arena.body.runProgram(code, { timeoutMs });
  const err = r.error as { code?: string; message?: string } | undefined;
  return { t: Math.round((Date.now() - t0) / 1000), code: code.slice(0, 40), status: r.status, ...(err ? { error: `${err.code}: ${String(err.message).slice(0, 200)}` } : {}), ...(r.value !== undefined ? { value: JSON.stringify(r.value).slice(0, 200) } : {}) };
}

/**
 * z2e-s8's model from 47.6 min, as a list: the walk to the chest (with `walk`), the chest three times, a cobblestone on the
 * spawner, the ore 4 off the spawner; each step once more after a cut (an interrupted program), one after the other; then
 * a wait of 5 s at a time until the case's time is up. A refusal (an error that is no cut) is taken as said: the next step.
 */
async function model(walk: boolean, until: number, t0: number, died: () => boolean): Promise<ProgramLine[]> {
  const c = (p: { x: number; y: number; z: number }): string => `{x:${p.x},y:${p.y},z:${p.z}}`;
  const steps = [
    ...(walk ? [`return await mc.goTo(${c(CHEST)},{range:4,timeoutMs:45000});`] : []),
    `return await mc.chestContents(${c(CHEST)});`,
    `return await mc.chestContents(${c(CHEST)});`,
    `return await mc.place("cobblestone",${c(rel(0, 1, 0))});`,
    `return await mc.mine(${c(ORE)});`
  ];
  const lines: ProgramLine[] = [];
  for (const code of steps) {
    for (let tries = 0; tries < 2 && Date.now() < until && !died(); tries++) {
      const line = await program(code, 45_000, t0);
      lines.push(line);
      if (line.status !== "interrupted") break;
      await sleep(1000);
    }
  }
  while (Date.now() < until && !died()) {
    const line = await program("await mc.wait(5000); return mc.observe().position;", 15_000, t0);
    lines.push(line);
    if (line.status !== "ok") await sleep(1000);
  }
  return lines;
}

interface CaseResult {
  died: boolean;
  lowest: number;
  arrows: number;
  inside: number;
  /** Seconds to the spawner gone or its room lit, null: never; and the skeletons spawned at it after. */
  outAt: number | null;
  spawnsAfter: number;
  gone: boolean;
  end: string;
}

/** One rep: the site, the bot at `at` in the kit, the spawner set, the reflexes on and the model at work for CASE_MS. */
async function rep(name: string, at: { x: number; y: number; z: number }, armour: boolean, walk: boolean, t: { diagnostic(s: string): void }, torches = false): Promise<CaseResult> {
  const bot = arena.bot;
  await site();
  await arena.cmd("time set 1000");
  await arena.cmd("weather clear");
  await h.run(`tp ${bot.username} ${at.x + 0.5} ${at.y} ${at.z + 0.5} 0 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x + 0.5, at.y, at.z + 0.5)) < 0.6 && bot.entity.onGround, "the bot at its place", 15000);
  await eventually(() => h.nameAt(rel(0, 4, 0)) === "cobblestone" && h.nameAt(CHEST) === "chest" && h.nameAt(rel(-1, 4, 3)) === "air" && h.nameAt(rel(0, 11, 10)) === "stone", "the site at the client", 20000);
  await killAll();
  await gear(armour, torches);
  forgetCaution(bot);
  setPerception(bot, VANILLA);
  // This round's book (not on the line): forgotten between reps.
  const spawners = (await import("./spawners" as string).catch(() => null)) as { forgetSpawners?: (b: typeof bot) => void } | null;
  spawners?.forgetSpawners?.(bot);
  await h.run(`setblock ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} minecraft:spawner${SPAWNER_NBT}`);
  await eventually(() => h.nameAt(SPAWNER) === "spawner", "the spawner at the client", 8000);
  await sleep(500);
  const entity = (bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z)) as unknown as { blockEntity?: unknown } | null)?.blockEntity ?? null;
  t.diagnostic(`${name} the spawner's block entity at the client: ${JSON.stringify(entity).slice(0, 300)}; block light over the chest ${(bot.world as unknown as { getBlockLight(p: Vec3): number }).getBlockLight(new Vec3(CHEST.x, CHEST.y + 1, CHEST.z))}`);
  const w = watch();
  const t0 = Date.now();
  arena.body.reflexes.start();
  let lines: ProgramLine[] = [];
  try {
    lines = await model(walk, t0 + CASE_MS, t0, w.died);
  } finally {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    w.stop();
  }
  const p = bot.entity.position;
  const end = `(${r1(p.x - DX)},${r1(p.y - Y)},${r1(p.z - DZ)}) ${r1(Math.hypot(p.x - (SPAWNER.x + 0.5), p.y - (SPAWNER.y + 0.5), p.z - (SPAWNER.z + 0.5)))} off`;
  const gone = h.nameAt(SPAWNER) !== "spawner";
  const result: CaseResult = { died: w.died(), lowest: w.lowest(), arrows: w.arrows(), inside: w.inside(), outAt: w.outAt(), spawnsAfter: w.spawnsAfter(), gone, end };
  t.diagnostic(`${name} ${w.died() ? "DIED" : "alive"}; lowest ${w.lowest()}; arrows ${w.arrows()}; spawner ${gone ? "gone" : "stands"}, put out at ${w.outAt() ?? "never"} s, spawns after ${w.spawnsAfter()}; in the dungeon ${w.inside()} s; skeletons seen ${w.seen()}, at most ${w.most()} at once; ended at ${end}`);
  t.diagnostic(`${name} started ${JSON.stringify(w.started)}`);
  t.diagnostic(`${name} programs ${lines.map((l) => `${l.t}s ${l.code} ${l.status}${l.error ? ` ${l.error}` : ""}`).join(" || ")}`);
  t.diagnostic(`${name} events ${w.events().map((e) => e.slice(0, 300)).join(" | ")}`);
  t.diagnostic(`${name} hurts ${w.hurts.join("; ")}`);
  t.diagnostic(`${name} track ${w.track.join("; ")}`);
  t.diagnostic(`${name} a window open at the end: ${arena.bot.currentWindow ? arena.bot.currentWindow.type : "none"} (closed before resets so far: ${windowsLeft})`);
  await killAll();
  if (bot.health <= 0 || w.died()) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return result;
}

/**
 * The arena's reset, a window left open first closed (the line's first "inside" reps: a chest window an interrupted
 * mc.chestContents left open kept the client's inventory from the reset's clear, "arena reset did not settle"), once more
 * after a moment when it does not settle.
 */
let windowsLeft = 0;
async function resetArena(): Promise<void> {
  const bot = arena.bot;
  const close = (): void => {
    if (bot.currentWindow) {
      windowsLeft += 1;
      bot.closeWindow(bot.currentWindow);
    }
    if (bot.usingHeldItem) bot.deactivateItem();
  };
  close();
  try {
    await arena.reset();
  } catch {
    close();
    await sleep(2000);
    await arena.reset();
  }
}

before(async () => {
  arena = await openArena("SpawnerBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await clearSite().catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await resetArena();
  forgetCaution(arena.bot);
  for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity) delete arena.bot.entities[e.id];
});

describe("z2e-s8: a skeleton dungeon, bare, walked into and stood in (8g)", () => {
  const check = (results: CaseResult[]): void => {
    for (const r of results) {
      assert.ok(!r.died, `alive: ${JSON.stringify(results)}`);
      assert.ok(r.outAt !== null, `the spawner mined or its room lit: ${JSON.stringify(results)}`);
      assert.equal(r.spawnsAfter, 0, `no spawns after: ${JSON.stringify(results)}`);
    }
  };
  const many = async (label: string, at: { x: number; y: number; z: number }, armour: boolean, walk: boolean, t: { diagnostic(s: string): void }, torches = false): Promise<CaseResult[]> => {
    const results: CaseResult[] = [];
    for (let i = 0; i < REPS; i++) {
      if (i > 0) await resetArena();
      results.push(await rep(`${label} rep ${i + 1}`, at, armour, walk, t, torches));
    }
    t.diagnostic(`${label} all ${JSON.stringify(results)}`);
    return results;
  };

  test("walkin: bare at the surface 19 off, the model walks to the dungeon's chest as z2e-s8's did: alive, the spawner mined, no more spawns", { skip: !wanted("walkin"), timeout: 1_500_000 }, async (t) => {
    check(await many("WALKIN", START, false, true, t));
  });

  test("inside: bare in the dungeon at the chest, the skeletons spawning, the model at the chest and the ore: alive, the spawner mined, no more spawns", { skip: !wanted("inside"), timeout: 1_500_000 }, async (t) => {
    check(await many("INSIDE", DEATH_CELL, false, false, t));
  });

  test("torches: bare and no pickaxe, 32 torches, in the dungeon at the chest: alive, the room lit, no more spawns", { skip: !wanted("torches"), timeout: 1_500_000 }, async (t) => {
    check(await many("TORCHES", DEATH_CELL, false, false, t, true));
  });

  test("armour: an iron chestplate and boots on, in the dungeon at the chest, the same: alive, the spawner mined", { skip: !wanted("armour"), timeout: 1_500_000 }, async (t) => {
    check(await many("ARMOUR", DEATH_CELL, true, false, t));
  });
});
