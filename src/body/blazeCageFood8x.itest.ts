// Round 8x on the server: the food in the blaze cage. z5h-s8 (line 6f4ef81) was slain by a blaze in mc.blazeCage at 6 of
// 7 rods: it came into the cage with 14 meals and a stone sword (no iron sword in the whole run), ate all 14 in some
// 4.5 minutes (three blazes inside at every tally, six emergencies), and its last emergency, the last meal eaten, sat at
// health 15.9 with the bar at 17 (no regeneration) for its 45 s, then dug its walls back with a blaze at them and was
// punched from 15.9 to 0. Here the run's kit at the arena's far spawner (5w's fixture, blazeCage.itest.ts's setUp, the
// spawner on), called as the model calls it (again after "time" or an interruption), with a stone and with an iron sword:
// what the cage eats (meals a minute while it farms), the sword's hits a blaze, the blazes inside; and with the fix, the
// farming's stop with the reserve still carried and the way out of the cage on it. Needs a pool server, under its lock.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import type { Entity } from "prismarine-entity";
import { countInventory } from "../core/worldState";
import { countMeals } from "../core/meals";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { readyShield } from "./shield";
import { notePlaced } from "./placed";
import * as cage from "./blazeCage";
import { DAMAGE_TYPES } from "../eval/hits";
import { placeOf, resetArena, setSpawners, toWorld } from "../eval/arena/ground";
import { ARENA_START, SPAWNERS } from "../eval/arena/knobs";
import { forgetOutLatch } from "./netherOut";
import { noteNetherArrival, resetWarpedForest } from "./warpedForest";

let arena: Arena;
const place = placeOf("copy");
const nether = (command: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${command}`);
const FAR = toWorld(SPAWNERS[1], place);
/** Below the far spawner's stairs, on its bridge (blazeCage.itest.ts's FAR_FOOT). */
const FAR_FOOT = { x: FAR.x - 5 + 0.5, y: 60, z: FAR.z + 0.5 };
/** The way out: the arena's start, a cave in the deltas west of the far spawner's bridge, further than 24 from both spawners. */
const OUT = toWorld(ARENA_START, place);
/** z5h-s8's meals as it came into the cage (186.6 min): 9 cooked mutton, 3 cooked chicken, 2 cooked beef. */
const RUN_FOOD: Array<[string, number]> = [
  ["cooked_mutton", 9],
  ["cooked_chicken", 3],
  ["cooked_beef", 2]
];
/** For the flow (the leave, the stews, the way back in): near the reserve, so the stop comes before the pressure's own risk. */
const FLOW_FOOD: Array<[string, number]> = [
  ["cooked_mutton", 3],
  ["cooked_chicken", 3],
  ["cooked_beef", 2]
];
/** Its meals as its farming began (187.8 min, "built"): the way in and the build ate 3 (here the cage is built quietly first). */
const FARM_FOOD: Array<[string, number]> = [
  ["cooked_mutton", 6],
  ["cooked_chicken", 3],
  ["cooked_beef", 2]
];

before(async () => {
  arena = await openArena("CageFoodBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The ground reset (the spawners as asked), the bot at the far spawner's foot with z5h-s8's kit (the sword as given) and `food`. */
async function setUp(sword: "stone_sword" | "iron_sword", food: Array<[string, number]>, spawners: "blaze" | "off" = "blaze"): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  await resetArena(arena.cmd, place, spawners);
  const bot = arena.bot;
  await nether(`forceload add ${Math.floor(OUT.x) - 8} ${Math.floor(FAR_FOOT.z) - 24} ${Math.floor(FAR_FOOT.x) + 24} ${Math.floor(OUT.z) + 24}`);
  await nether(`tp ${bot.username} ${FAR_FOOT.x} ${FAR_FOOT.y} ${FAR_FOOT.z} 90 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(new Vec3(FAR_FOOT.x, FAR_FOOT.y, FAR_FOOT.z)) < 1 && bot.entity.onGround, "the bot at the spawner's foot", 30000);
  await eventually(() => bot.blockAt(new Vec3(FAR.x, FAR.y, FAR.z))?.name === "spawner", "the fortress at the client", 15000);
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  // z5h-s8's: 2 swords, 3 shields, 2 stone pickaxes, 113 cobbled deepslate and 19 netherrack, the meals; no bow (10 arrows only).
  const kit: Array<[string, number]> = [[sword, 2], ["shield", 3], ["stone_pickaxe", 2], ["cobbled_deepslate", 64], ["cobbled_deepslate", 49], ["netherrack", 19], ["crafting_table", 1], ...food];
  for (const [item, n] of kit) if (n > 0) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === "netherrack"), "the kit", 8000);
  await readyShield(bot);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await sleep(500);
}

/** The meals the farming keeps (blazeCage.ts); the line before 8x has none, and its run of this file reads 6. */
const CAGE_MEALS_RESERVE: number = (cage as { CAGE_MEALS_RESERVE?: number }).CAGE_MEALS_RESERVE ?? 6;

const meals = (): number => countMeals(countInventory(arena.bot.inventory.slots));

/** The room's air as the cage plans it (5 by 5 round the spawner, 3 high), half a block of slack. */
function inRoom(p: Vec3): boolean {
  return p.x >= FAR.x - 2 - 0.2 && p.x <= FAR.x + 3 + 0.2 && p.z >= FAR.z - 2 - 0.2 && p.z <= FAR.z + 3 + 0.2 && p.y >= FAR.y - 0.5 && p.y <= FAR.y + 3.5;
}

interface Tape {
  stop(): void;
  /** When (ms since the start) each meal went (the meals carried falling by one). */
  mealsAt: number[];
  /** The cage's own lines (blaze_cage), with their time. */
  lines: Array<{ t: number; line: string }>;
  hurts: number;
  lost: number;
  byType: Record<string, number>;
  deaths: number;
  /** The bot's hits at each blaze killed (a blaze it struck that died). */
  hitsPerKill: number[];
  /** What each of the bot's hits at a blaze took off it (its health before and 200 ms after, from the entity's data). */
  damage: number[];
  /** For each hit, the ms since the held item last changed (vanilla resets the attack's charge on a change). */
  sinceSwap: number[];
  /** Blazes inside the room: the most at once, and the samples (every 250 ms) for the mean. */
  insideMost: number;
  insideSamples: number[];
  /** The blazes seen inside the room, each once (what the spawner put in, and any that came in). */
  seenInside: Set<number>;
  t0: number;
}

/** A mob's health from its entity data (index 9, a living entity's), 20 when not seen yet (a blaze's full). */
function healthOf(e: Entity): number {
  const v = (e.metadata as unknown as Record<number, unknown> | undefined)?.[9];
  return typeof v === "number" ? v : 20;
}

/** While the calls run: the meals, the hurts, the hits at each blaze, the blazes inside, the cage's lines. */
function tape(): Tape {
  const bot = arena.bot;
  const t0 = Date.now();
  const w: Tape = { stop: () => undefined, mealsAt: [], lines: [], hurts: 0, lost: 0, byType: {}, deaths: 0, hitsPerKill: [], damage: [], sinceSwap: [], insideMost: 0, insideSamples: [], seenInside: new Set(), t0 };
  let health = bot.health;
  let carried = meals();
  const hits = new Map<number, number>();
  let swapped = 0;
  const onHeld = (): void => void (swapped = Date.now());
  const onHealth = (): void => {
    if (bot.health < health) {
      w.hurts++;
      w.lost += health - bot.health;
    }
    health = bot.health;
  };
  const onDeath = (): void => void w.deaths++;
  const onLine = (line: string): void => void w.lines.push({ t: Date.now() - t0, line });
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId: number; sourceDirectId: number }): void => {
    if (p.entityId === bot.entity.id) {
      const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
      w.byType[type] = (w.byType[type] ?? 0) + 1;
      return;
    }
    const target = bot.entities[p.entityId];
    if (target?.name !== "blaze") return;
    if (p.sourceCauseId - 1 !== bot.entity.id && p.sourceDirectId - 1 !== bot.entity.id) return;
    hits.set(p.entityId, (hits.get(p.entityId) ?? 0) + 1);
    const since = Date.now() - swapped;
    // The health in the entity's data (a living entity's index 9) arrives after the damage event, at the tick's end.
    const before = healthOf(target);
    setTimeout(() => {
      const now = bot.entities[p.entityId];
      const after = now ? healthOf(now) : 0;
      // A killing blow takes only what was left: not weighed as full or weak.
      if (after <= 0) return;
      w.damage.push(Math.round((before - after) * 10) / 10);
      w.sinceSwap.push(since);
    }, 200);
  };
  const onDead = (e: Entity): void => {
    if (e.name !== "blaze") return;
    const n = hits.get(e.id);
    if (n) w.hitsPerKill.push(n);
    hits.delete(e.id);
  };
  const timer = setInterval(() => {
    const now = meals();
    for (let i = now; i < carried; i++) w.mealsAt.push(Date.now() - t0);
    carried = now;
    const blazesIn = Object.values(bot.entities).filter((e) => e.name === "blaze" && e.position && inRoom(e.position));
    for (const e of blazesIn) w.seenInside.add(e.id);
    const inside = blazesIn.length;
    w.insideMost = Math.max(w.insideMost, inside);
    w.insideSamples.push(inside);
  }, 250);
  bot.on("health", onHealth);
  bot.on("death", onDeath);
  bot.on("blaze_cage" as never, onLine as never);
  bot._client.on("damage_event", onDamage);
  bot.on("entityDead", onDead);
  bot.on("heldItemChanged" as never, onHeld as never);
  w.stop = () => {
    clearInterval(timer);
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("blaze_cage" as never, onLine as never);
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("entityDead", onDead);
    bot.removeListener("heldItemChanged" as never, onHeld as never);
  };
  return w;
}

interface Call {
  status: string;
  stoppedBecause?: string;
  why?: string;
  next?: string;
  rods?: number;
  killed?: number;
  emergencies?: number;
  seconds?: number;
  error?: string;
  built?: unknown;
  left?: string;
}

/**
 * mc.blazeCage({ spawner, rods: 7, minutes: 7 }) as the model calls it: again after "time" or an interruption (a reflex cut
 * it), up to `calls`; ended by the rods, a stop for food, a refusal or a death.
 */
async function cageCalls(calls: number): Promise<Call[]> {
  const out: Call[] = [];
  for (let i = 0; i < calls; i++) {
    // The fields read here (a long call's whole result is over the program's 4000 characters: a preview).
    const r = await arena.body.runProgram(`const r = await mc.blazeCage(${JSON.stringify({ spawner: FAR, rods: 7, minutes: 7 })}); return { ready: r.ready, stoppedBecause: r.stoppedBecause, why: r.why, next: r.next, left: r.left, rods: r.rods, killed: r.killed, emergencies: r.emergencies, seconds: r.seconds, ...(r.ready === false ? { built: r.built } : {}) };`, { timeoutMs: 600000 });
    if (r.status === "ok") {
      const v = r.value as Record<string, unknown>;
      out.push({ status: "ok", stoppedBecause: v.stoppedBecause as string, why: v.why as string | undefined, next: v.next as string | undefined, left: v.left as string | undefined, rods: v.rods as number, killed: v.killed as number, emergencies: v.emergencies as number, seconds: v.seconds as number, ...(v.ready === false ? { built: v.built } : {}) });
      if (v.ready === false || v.stoppedBecause !== "time") break;
      continue;
    }
    const error = String((r.error as { message?: string } | undefined)?.message ?? r.error).slice(0, 200);
    out.push({ status: r.status, error });
    if (r.status !== "interrupted" || /died/.test(error)) break;
    await arena.body.reflexes.settled();
  }
  return out;
}

/** The farm phases from the cage's lines: from each "built:" (or a call that found its cage closed) to its "farmed:". */
function farmMinutes(w: Tape, end: number): number {
  let ms = 0;
  let from: number | null = null;
  for (const { t, line } of w.lines) {
    if (/: built: .*, closed/.test(line) && from === null) from = t;
    if (/: farmed: /.test(line) && from !== null) {
      ms += t - from;
      from = null;
    }
  }
  if (from !== null) ms += end - from;
  return ms / 60000;
}

function summary(sword: string, w: Tape, calls: Call[], start: number, end: number): Record<string, unknown> {
  // A full-charge hit: the stone sword's 5, the iron sword's 6 (a blaze has no armour).
  const fullAt = sword === "iron_sword" ? 5.9 : 4.9;
  const farm = farmMinutes(w, end);
  const builtAt = w.lines.find((l) => /: built: /.test(l.line))?.t ?? null;
  const inFarm = w.mealsAt.filter((t) => builtAt !== null && t >= builtAt).length;
  const killed = calls.reduce((n, c) => n + (c.killed ?? 0), 0);
  const mean = (a: number[]): number => (a.length ? Math.round((a.reduce((s, x) => s + x, 0) / a.length) * 100) / 100 : 0);
  return {
    sword,
    calls,
    meals: { start, end: meals(), eaten: w.mealsAt.length, inFarm, farmMinutes: Math.round(farm * 100) / 100, perFarmMinute: farm > 0 ? Math.round((inFarm / farm) * 100) / 100 : null, perMinute: Math.round((w.mealsAt.length / ((end) / 60000)) * 100) / 100 },
    minutes: Math.round((end / 60000) * 100) / 100,
    killed,
    killsPerFarmMinute: farm > 0 ? Math.round((killed / farm) * 100) / 100 : null,
    hitsPerKill: { mean: mean(w.hitsPerKill), all: w.hitsPerKill },
    hits: {
      n: w.damage.length,
      full: w.damage.filter((d) => d >= fullAt).length,
      weak: w.damage.filter((d) => d < fullAt).length,
      // The weak ones within a charge (625 ms) of a change of the held item, and the full ones so.
      weakAfterSwap: w.damage.filter((d, i) => d < fullAt && w.sinceSwap[i] < 700).length,
      fullAfterSwap: w.damage.filter((d, i) => d >= fullAt && w.sinceSwap[i] < 700).length,
      meanDamage: mean(w.damage),
      all: w.damage.map((d, i) => `${d}@${w.sinceSwap[i]}`)
    },
    inside: { most: w.insideMost, mean: mean(w.insideSamples), seen: w.seenInside.size, seenPerMinute: Math.round((w.seenInside.size / (end / 60000)) * 100) / 100 },
    hurts: w.hurts,
    lost: Math.round(w.lost),
    lostPerMinute: Math.round(w.lost / (end / 60000)),
    byType: w.byType,
    deaths: w.deaths,
    rods: arena.bot.inventory.items().filter((i) => i.name === "blaze_rod").reduce((n, i) => n + i.count, 0),
    mealsAt: w.mealsAt.map((t) => Math.round(t / 1000)),
    lines: w.lines.map((l) => `${Math.round(l.t / 1000)} ${l.line.slice(0, 200)}`)
  };
}

/** After a stop for food, the way out as the model would take it: mc.goTo the arena's start (48 off), again after a cut; the meals it eats. */
async function wayOut(): Promise<{ reached: boolean; seconds: number; eaten: number; lowest: number; died: boolean; calls: string[] }> {
  const bot = arena.bot;
  const t0 = Date.now();
  const from = meals();
  let lowest = bot.health;
  let died = false;
  const onHealth = (): void => void (lowest = Math.min(lowest, bot.health));
  const onDeath = (): void => void (died = true);
  bot.on("health", onHealth);
  bot.on("death", onDeath);
  const calls: string[] = [];
  let reached = false;
  try {
    for (let i = 0; i < 6 && !reached && !died && Date.now() - t0 < 240000; i++) {
      const r = await arena.body.runProgram(`await mc.goTo(${JSON.stringify(OUT)}, { range: 2, timeoutMs: 90000 }); return mc.observe().position;`, { timeoutMs: 110000 });
      calls.push(`${r.status}${r.status === "ok" ? "" : `: ${String((r.error as { message?: string } | undefined)?.message ?? r.error).slice(0, 120)}`}`);
      reached = bot.entity.position.distanceTo(new Vec3(OUT.x, OUT.y, OUT.z)) <= 3;
      if (!reached) await arena.body.reflexes.settled();
    }
  } finally {
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
  }
  return { reached, seconds: Math.round((Date.now() - t0) / 1000), eaten: from - meals(), lowest: Math.round(lowest * 10) / 10, died, calls };
}

/**
 * z5h-s8's farming as its tallies saw it: three blazes inside at every tally after the first emergency. While `run` runs, a
 * blaze summoned into the closed room (a floor cell of it away from the bot and the spawner) whenever fewer than three
 * are inside, every 1.5 s; the spawner on as well.
 */
async function threeInside<T>(run: () => Promise<T>, most = 3, from: () => boolean = () => true): Promise<{ value: T; summoned: number }> {
  const bot = arena.bot;
  let summoned = 0;
  let busy = false;
  const cells: Array<{ x: number; z: number }> = [];
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (dx || dz) cells.push({ x: FAR.x + dx, z: FAR.z + dz });
  const keep = setInterval(() => {
    if (busy || !from()) return;
    const inside = Object.values(bot.entities).filter((e) => e.name === "blaze" && e.position && inRoom(e.position)).length;
    if (inside >= most) return;
    const free = cells.filter((c) => Math.hypot(c.x + 0.5 - bot.entity.position.x, c.z + 0.5 - bot.entity.position.z) > 2 && bot.blockAt(new Vec3(c.x, FAR.y, c.z))?.name === "air" && bot.blockAt(new Vec3(c.x, FAR.y + 1, c.z))?.name === "air");
    if (!free.length) return;
    const c = free[Math.floor(Math.random() * free.length)];
    busy = true;
    summoned++;
    void nether(`summon minecraft:blaze ${c.x + 0.5} ${FAR.y} ${c.z + 0.5}`).finally(() => (busy = false));
  }, 1500);
  try {
    return { value: await run(), summoned };
  } finally {
    clearInterval(keep);
  }
}

/** The bot's feet in the room's 5 by 5 round the far spawner. */
function feetInRoom(): boolean {
  const p = arena.bot.entity.position;
  return Math.abs(Math.floor(p.x) - FAR.x) <= 2 && Math.abs(Math.floor(p.z) - FAR.z) <= 2 && Math.floor(p.y + 0.2) >= FAR.y && Math.floor(p.y + 0.2) <= FAR.y + 2;
}

/**
 * The assertions of a stop: no death; with the rods short, the stop for food with the reserve (less one emergency's meals)
 * carried, out of the cage (the owner's word), the cage reported for memory, the words, and the way out alive. True when
 * it stopped for food and got out.
 */
async function checkStop(sword: string, w: Tape, calls: Call[], s: Record<string, unknown>, cursor: number, keepReflexes = false): Promise<boolean> {
  const last = calls[calls.length - 1];
  const mealsAtStop = meals();
  const outside = !feetInRoom();
  const cageEvents = arena.body.events.since(cursor).filter((e) => e.type === "cage");
  let out: Awaited<ReturnType<typeof wayOut>> | null = null;
  const forFood = !w.deaths && last?.status === "ok" && String(last.stoppedBecause).startsWith("food");
  if (forFood) {
    out = await wayOut();
    console.log(`CAGEFOOD OUT ${sword} ${JSON.stringify(out)}; meals at the stop ${mealsAtStop}; outside the room after the call ${outside}; left ${JSON.stringify(last.left)}; cage events ${JSON.stringify(cageEvents)}`);
  }
  if (!keepReflexes) {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  assert.equal(w.deaths, 0, `died in the cage: ${JSON.stringify(s)}`);
  assert.equal(last?.status, "ok", JSON.stringify(calls));
  if (last.stoppedBecause === "not closed") {
    // The line's own build left a cell open (a top-row fence slit, 0 of the plan's cells: the first line run on 6ba6aac and
    // blazeCage's "item 3" alike): the review's rule, not reported closed and out of the open cage, said.
    assert.match(String(last.why), /; left the cage through its wall to /, String(last.why));
    assert.equal(outside, true, "out of the open room");
    return false;
  }
  if (Number(s.rods) < 7) {
    assert.match(String(last.stoppedBecause), /^food: /, JSON.stringify(calls));
    assert.ok(mealsAtStop >= CAGE_MEALS_RESERVE - 2, `${mealsAtStop} meals at the stop: ${JSON.stringify(calls)}`);
    assert.match(String(last.left), /^left the cage through its wall to /, String(last.left));
    assert.equal(outside, true, "out of the room when the call returned");
    assert.equal(cageEvents.length, 1, JSON.stringify(cageEvents));
    assert.match(String(last.next), /get food now: .*then come back to this cage \(remembered: the blaze cage at /, String(last.next));
    assert.ok(out && !out.died, `the way out: ${JSON.stringify(out)}`);
  }
  return forFood && !!out?.reached;
}

/**
 * The owner's stews (2026-11-23): mushrooms placed on the floor about the arena's start (10 brown, 10 red) and 3 crimson
 * stems, then what the cage's words say, as a program: the mushrooms and the stems collected, planks, bowls at the carried
 * crafting table, as many stews as the free slots allow but 3. What it made.
 */
async function makeStews(): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  // A pad of netherrack with air over it round the bot (the deltas' magma and fire cut the program's walks: off_magma four
  // times in a row in one run); the arena's reset lays the ground again for the next test.
  // At the arena's start (the reflexes may have taken the bot elsewhere after the way out: once 35 below in the deltas).
  await nether(`tp ${bot.username} ${OUT.x + 0.5} ${OUT.y} ${OUT.z + 0.5}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(OUT.x + 0.5, OUT.y, OUT.z + 0.5)) < 1.5, "at the arena's start", 10000);
  const pad = new Vec3(OUT.x, OUT.y, OUT.z);
  // Walled round (a walk to a cell off it dropped the bot 35 into the deltas once), the mushrooms on it only.
  await nether(`fill ${pad.x - 7} ${pad.y - 1} ${pad.z - 7} ${pad.x + 7} ${pad.y + 2} ${pad.z + 7} minecraft:netherrack`);
  await nether(`fill ${pad.x - 6} ${pad.y} ${pad.z - 6} ${pad.x + 6} ${pad.y + 3} ${pad.z + 6} minecraft:air`);
  await nether(`kill @e[type=minecraft:magma_cube,x=${pad.x},y=${pad.y},z=${pad.z},distance=..24]`);
  await eventually(() => bot.blockAt(pad.offset(6, -1, 6))?.name === "netherrack" && bot.blockAt(pad.offset(-6, 0, -6))?.name === "air", "the pad at the client", 8000);
  const cells: Vec3[] = [];
  const base = pad;
  for (let dx = -5; dx <= 5; dx++) for (let dz = -5; dz <= 5; dz++) for (let dy = 0; dy <= 0; dy++) {
    const c = base.offset(dx, dy, dz);
    if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) continue;
    const here = bot.blockAt(c);
    const under = bot.blockAt(c.offset(0, -1, 0));
    const over = bot.blockAt(c.offset(0, 1, 0));
    if (here?.name !== "air" && here?.name !== "cave_air") continue;
    if (over?.name !== "air" && over?.name !== "cave_air") continue;
    if (!under || under.boundingBox !== "block" || /magma|lava|soul_sand/.test(under.name)) continue;
    cells.push(c);
  }
  cells.sort((a, b) => a.distanceTo(base) - b.distanceTo(base));
  const kinds = [...Array<string>(10).fill("brown_mushroom"), ...Array<string>(10).fill("red_mushroom"), "crimson_stem", "crimson_stem", "crimson_stem"];
  const placed: string[] = [];
  for (let i = 0; i < kinds.length && i < cells.length; i++) {
    // Every other cell: no two side by side (a stem would stand on a mushroom's cell otherwise).
    const c = cells[i * 2] ?? cells[i];
    placed.push(await nether(`setblock ${c.x} ${c.y} ${c.z} minecraft:${kinds[i]}`));
  }
  await eventually(() => bot.findBlocks({ matching: bot.registry.blocksByName.red_mushroom.id, maxDistance: 12, count: 20 }).length >= 8, "the mushrooms at the client", 8000);
  // As the model calls it again after a reflex cut it (off_magma in the deltas, a fight): from what is carried by then.
  let r = await arena.body.runProgram(STEW_PROGRAM, { timeoutMs: 480000 });
  for (let i = 0; i < 3 && r.status === "interrupted"; i++) {
    await arena.body.reflexes.settled();
    r = await arena.body.runProgram(STEW_PROGRAM, { timeoutMs: 480000 });
  }
  return { status: r.status, value: r.value, error: r.status === "ok" ? undefined : String((r.error as { message?: string } | undefined)?.message ?? r.error).slice(0, 300), cells: cells.length, placed: placed.filter((x) => /Changed/.test(x)).length };
}

/** The cage's words as a program: the mushrooms and the stems collected, planks, bowls, the stews the room allows. */
const STEW_PROGRAM = `const r = {};
     // As the model goes on with what a collect got (not_found: fewer within reach).
     r.why = [];
     const once = async (name, n) => { try { return (await mc.collect(name, n)).collected; } catch (e) { if (e.code !== "not_found") throw e; r.why.push(String(e.message).slice(0, 160)); return e.data?.collected ?? {}; } };
     // Nothing got: once more after a moment, as the model looks again.
     const got = async (name, n) => { const c = await once(name, n); if (Object.keys(c ?? {}).length) return c; await mc.wait(2000); return once(name, n); };
     r.brown = await got("brown_mushroom", 10);
     r.red = await got("red_mushroom", 10);
     r.stem = await got("crimson_stem", 3);
     // From what was got: a stem makes 4 planks, 3 planks 4 bowls.
     const stems = mc.inventory().crimson_stem ?? 0;
     if (stems) r.planks = (await mc.craft("crimson_planks", stems * 4)).crafted;
     const bowls = Math.min(8, Math.floor((mc.inventory().crimson_planks ?? 0) / 3) * 4);
     if (bowls) r.bowls = (await mc.craft("bowl", bowls)).crafted;
     const inv = mc.inventory();
     r.free = mc.observe().freeSlots;
     r.n = Math.min(inv.brown_mushroom ?? 0, inv.red_mushroom ?? 0, inv.bowl ?? 0, r.free - 3);
     if (r.n > 0) r.stews = (await mc.craft("mushroom_stew", r.n)).crafted;
     r.after = { stews: mc.inventory().mushroom_stew ?? 0, free: mc.observe().freeSlots };
     return r;`;

describe("8x: the food in the blaze cage (z5h-s8)", () => {
  test(`the arena's own spawner, the run's kit with a stone sword and its 14 meals, called as the model calls it: no death; the rods, or the stop for food with the reserve (${CAGE_MEALS_RESERVE} meals) still carried and the way out alive`, async () => {
    await setUp("stone_sword", RUN_FOOD);
    const start = meals();
    arena.body.reflexes.start();
    const w = tape();
    let calls: Call[] = [];
    try {
      calls = await cageCalls(4);
    } finally {
      w.stop();
    }
    const s = summary("stone_sword", w, calls, start, Date.now() - w.t0);
    console.log(`CAGEFOOD natural ${JSON.stringify(s)}`);
    await checkStop("stone_sword", w, calls, s, 0);
  });

  for (const [dz, kept, from] of [[-1, false, "foot"], [1, false, "foot"], [-1, true, "room"], [-1, true, "opening"]] as const) {
    test(`8x: back in through an opening over the platform's edge (the wall's column at z ${FAR.z + dz}, the stairs' gap, air under it)${kept ? `, an emergency's walls kept round the stand by it (the leave from them), the bot ${from === "room" ? "in the room beyond them" : "just outside the opening"}` : ""}: closed again`, async () => {
      await setUp("stone_sword", RUN_FOOD, "off");
      arena.body.reflexes.start();
      const built = await arena.body.runProgram(`return await mc.blazeCage(${JSON.stringify({ spawner: FAR, rods: 1, minutes: 0.1 })});`, { timeoutMs: 300000 });
      assert.equal((built.value as { ready?: boolean }).ready, true, JSON.stringify(built.value));
      // The leave's opening: the wall's column on the stairs' side, dug; the bot out at the stairs' foot.
      const col = { x: FAR.x - 3, z: FAR.z + dz };
      for (const y of [FAR.y, FAR.y + 1]) await nether(`setblock ${col.x} ${y} ${col.z} minecraft:air`);
      if (kept) {
        // The walls of an emergency at the stand inside the opening (its other sides and over the head), the bot's own.
        const stand = { x: col.x + 1, y: FAR.y, z: col.z };
        const cells = [
          ...[0, 1].flatMap((dy) => [
            { x: stand.x + 1, y: stand.y + dy, z: stand.z },
            { x: stand.x, y: stand.y + dy, z: stand.z - 1 },
            { x: stand.x, y: stand.y + dy, z: stand.z + 1 }
          ]),
          { x: stand.x, y: stand.y + 2, z: stand.z }
        ];
        for (const c of cells) {
          await nether(`setblock ${c.x} ${c.y} ${c.z} minecraft:cobbled_deepslate`);
          notePlaced(arena.bot, { x: c.x, y: c.y, z: c.z, name: "cobbled_deepslate", dimension: "the_nether", at: Date.now(), by: null, scaffold: false });
        }
        await eventually(() => cells.every((c) => arena.bot.blockAt(new Vec3(c.x, c.y, c.z))?.name === "cobbled_deepslate"), "the kept walls at the client", 10000);
      }
      // Out at the stairs' foot; with the walls kept, in the room on their far side (where the failed runs' bot stood:
      // (16763.5, 63, 14540.4), the walls between it and the stand by the opening).
      // Just outside the opening: the cell the leave stepped down to (a reflex cut the call on the way back in there).
      const at = from === "room" ? { x: FAR.x + 2 + 0.5, y: FAR.y, z: FAR.z + 2 + 0.5 } : from === "opening" ? { x: col.x - 1 + 0.5, y: FAR.y - 2, z: col.z + 0.5 } : FAR_FOOT;
      await nether(`tp ${arena.bot.username} ${at.x} ${at.y} ${at.z} 90 0`);
      await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 1 && arena.bot.blockAt(new Vec3(col.x, FAR.y, col.z))?.name === "air", "there, the column open", 10000);
      const lines: string[] = [];
      const onLine = (line: string): void => void lines.push(line);
      arena.bot.on("blaze_cage" as never, onLine as never);
      let back: Record<string, unknown> = {};
      try {
        const r = await arena.body.runProgram(`return await mc.blazeCage(${JSON.stringify({ spawner: FAR, rods: 1, minutes: 0.1 })});`, { timeoutMs: 300000 });
        back = (r.value as Record<string, unknown>) ?? { status: r.status, error: String((r.error as { message?: string } | undefined)?.message ?? r.error) };
      } finally {
        arena.bot.removeListener("blaze_cage" as never, onLine as never);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
      }
      const open = [FAR.y, FAR.y + 1].filter((y) => arena.bot.blockAt(new Vec3(col.x, y, col.z))?.name === "air");
      console.log(`CAGEFOOD REENTRY dz ${dz}: ${JSON.stringify({ ready: back.ready, stoppedBecause: back.stoppedBecause, why: back.why, built: back.built })}; open after ${JSON.stringify(open)}; ${lines.join(" | ")}`);
      assert.equal(back.ready, true, JSON.stringify(back));
      assert.deepEqual(open, []);
    });
  }

  for (const sword of ["stone_sword", "iron_sword"] as const) {
    const back = sword === "stone_sword";
    // The flow (stone): 8 meals, two blazes kept inside; the iron's stop and way out: 11, one (with the spawner's own). More
    // kill now and then on the line and on the fix alike before any stop, by the emergency's walls dug back among the blazes
    // (line-iron11.log; docs/phases/8x.md, Open).
    const most = back ? 2 : 1;
    test(`z5h-s8's farming, ${back ? "two blazes" : "a blaze"} kept inside the closed cage, the run's kit with a ${sword} and ${back ? "8 meals" : "the 11 meals its farming began with"}, the bar at 16 with no saturation: no death; the stop for food with the reserve (${CAGE_MEALS_RESERVE} meals) still carried, unless the rods come first; out of the cage, remembered, the way out alive${back ? "; stews made from mushrooms and stems by the words, and back into the same cage, closed, the stews eaten there" : ""}`, async () => {
      // The cage built with its spawner off (no meal eaten), then the bar down to 16 and its saturation spent (the run's came
      // in from a fight at the fortress), the spawner on, three blazes kept inside.
      await setUp(sword, back ? FLOW_FOOD : FARM_FOOD, "off");
      arena.body.reflexes.start();
      const buildIt = (): ReturnType<typeof arena.body.runProgram> => arena.body.runProgram(`return await mc.blazeCage(${JSON.stringify({ spawner: FAR, rods: 1, minutes: 0.1 })});`, { timeoutMs: 300000 });
      let built = await buildIt();
      // As the model calls it again (the client a moment behind the reset's blocks: "could not get in" once in eleven).
      if (built.status === "ok" && (built.value as { stoppedBecause?: string }).stoppedBecause === "could not get in") {
        await sleep(2000);
        built = await buildIt();
      }
      assert.equal(built.status, "ok", JSON.stringify(built.error));
      assert.equal((built.value as { ready?: boolean }).ready, true, JSON.stringify(built.value));
      await arena.cmd("effect give {bot} minecraft:hunger 6 255 true");
      await eventually(() => arena.bot.food <= 16, "food down", 20000);
      await arena.cmd("effect clear {bot} minecraft:hunger");
      await setSpawners(arena.cmd, place, "blaze");
      // The spawner set again (air, then the spawner): at the client before the call looks for it.
      await sleep(500);
      await eventually(() => arena.bot.blockAt(new Vec3(FAR.x, FAR.y, FAR.z))?.name === "spawner", "the spawner at the client", 8000);
      const start = meals();
      const cursor = arena.body.events.cursor();
      const w = tape();
      let calls: Call[] = [];
      let summoned = 0;
      try {
        const r = await threeInside(() => cageCalls(4), most);
        calls = r.value;
        summoned = r.summoned;
      } finally {
        w.stop();
      }
      const s = { ...summary(sword, w, calls, start, Date.now() - w.t0), summoned };
      console.log(`CAGEFOOD three ${JSON.stringify(s)}`);
      const killBlazes = (): Promise<string> => nether(`kill @e[type=minecraft:blaze,x=${FAR.x - 70},y=40,z=${FAR.z - 40},dx=110,dy=60,dz=80]`);
      try {
        const gotOut = await checkStop(sword, w, calls, s, cursor, back);
        if (!back || !gotOut) return;
        // The stews (the owner's word), the blazes that followed it out gone first (the reflexes' own; not what is tested).
        await killBlazes();
        // The spawner off while the stews are made (its blazes' fire on the pad: the merge's run found 4 of the pad's 10
        // brown mushrooms and walked off into the deltas for more), on again for the return.
        await setSpawners(arena.cmd, place, "off");
        await killBlazes();
        const stews = await makeStews();
        console.log(`CAGEFOOD STEWS ${JSON.stringify(stews)}`);
        assert.equal(stews.status, "ok", JSON.stringify(stews));
        const made = Number((stews.value as { after?: { stews?: number } }).after?.stews ?? 0);
        assert.ok(made >= 3, JSON.stringify(stews));
        // The bar down to 16 again, as at the case's start: the farm eats under 18 (FARM_FOOD_KEEP), so the return shows its
        // stews eaten first (the merge's run got its 7 rods in 97 s unhurt at 19 to 20 and ate nothing).
        await arena.cmd("effect give {bot} minecraft:hunger 6 255 true");
        await eventually(() => arena.bot.food <= 16, "food down before the return", 20000);
        await arena.cmd("effect clear {bot} minecraft:hunger");
        await setSpawners(arena.cmd, place, "blaze");
        await sleep(500);
        await eventually(() => arena.bot.blockAt(new Vec3(FAR.x, FAR.y, FAR.z))?.name === "spawner", "the spawner at the client before the return", 8000);
        // Back into the same cage (its spawner remembered: the words' call), three blazes kept inside again.
        const again = meals();
        const rodsBefore = arena.bot.inventory.items().filter((i) => i.name === "blaze_rod").reduce((n, i) => n + i.count, 0);
        const stewsBefore = arena.bot.inventory.items().filter((i) => i.name === "mushroom_stew").length;
        // The owner's answer: the reserve kept as meat (the cage eats its stews first).
        const meatBefore = meals() - stewsBefore;
        const w2 = tape();
        let calls2: Call[] = [];
        try {
          // The spawner's own blazes only on the way back in: the return shows the closing, the stews eaten and the meat kept.
          // With blazes summoned on top, an emergency's walls dug back among 4 to 6 killed with 13 meals carried (w2, i3; the
          // run's own last blows, the line's too: docs/phases/8x.md, Open).
          calls2 = await cageCalls(3);
        } finally {
          w2.stop();
        }
        const stewsAfter = arena.bot.inventory.items().filter((i) => i.name === "mushroom_stew").length;
        const meatAfter = meals() - stewsAfter;
        const s2 = { ...summary(sword, w2, calls2, again, Date.now() - w2.t0), rodsBefore, stewsBefore, stewsAfter, meatBefore, meatAfter, bowls: arena.bot.inventory.items().filter((i) => i.name === "bowl").reduce((n, i) => n + i.count, 0) };
        console.log(`CAGEFOOD BACK ${JSON.stringify(s2)}`);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        assert.equal(w2.deaths, 0, `died back in the cage: ${JSON.stringify(s2)}`);
        assert.equal(calls2[calls2.length - 1]?.status, "ok", JSON.stringify(calls2));
        assert.ok(w2.lines.some((l) => /: built: .*, closed/.test(l.line)), `closed again: ${JSON.stringify(s2)}`);
        assert.ok(stewsAfter < stewsBefore, `stews eaten in the cage: ${stewsBefore} to ${stewsAfter}`);
        assert.ok(meatAfter >= meatBefore || stewsAfter === 0, `meat eaten while stews were left: meat ${meatBefore} to ${meatAfter}, stews ${stewsBefore} to ${stewsAfter}`);
      } finally {
        arena.body.reflexes.stop();
        await killBlazes().catch(() => undefined);
      }
    });
  }
});

// 14h, the owner (2026-11-29): "it should get the new mark too, for the blaze cages." The mark of the way back
// (netherOut.ts: 6 and a meal for each 80 blocks to the visit's portal) where it is over the cage's 6: here the visit's portal
// noted 500 blocks west of the far spawner (the mark 12.3; z13u-s3's fortress lay 436 to 520 blocks from its portal), line
// (cageFoodKnobs.mark "fixed": the 6) against fix. At the call with the 11 meals z5h-s8's farming began with; and in the farm
// with its 14, a blaze kept inside. Run alone: --test-name-pattern="14h".
describe("14h: the mark of the way back in the blaze cage", () => {
  const portalFar = async (): Promise<void> => {
    noteNetherArrival(arena.bot, { x: FAR.x - 500, y: FAR.y, z: FAR.z });
    forgetOutLatch(arena.bot);
  };
  for (const mark of ["fixed", "way"] as const) {
    const fix = mark === "way";
    test(`14h ${fix ? "fix" : "line"} (cage mark ${mark}): 11 meals, the visit's portal 500 off: the call ${fix ? "refused at the mark of 12.3" : "goes in (the 6)"}`, async () => {
      const was = cage.cageFoodKnobs.mark;
      cage.cageFoodKnobs.mark = mark;
      try {
        await setUp("stone_sword", FARM_FOOD, "off");
        await portalFar();
        arena.body.reflexes.start();
        const r = await arena.body.runProgram(`const r = await mc.blazeCage(${JSON.stringify({ spawner: FAR, rods: 1, minutes: 0.1 })}); return { ready: r.ready, stoppedBecause: r.stoppedBecause, why: r.why, next: r.next };`, { timeoutMs: 300000 });
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        const v = (r.value as { ready?: boolean; stoppedBecause?: string; why?: string; next?: string }) ?? {};
        console.log(`CAGEFOOD14H call ${mark}: ${r.status} ${JSON.stringify(v).slice(0, 700)}; meals ${meals()}`);
        assert.equal(r.status, "ok", JSON.stringify(r.error));
        if (fix) {
          assert.equal(v.ready, false);
          assert.match(String(v.why), /^only 11 meals: 12\.\d are kept for the way out and back to the portal \(the mark of the way back: \d+ blocks to it\)$/);
          assert.match(String(v.next), /then come back to this cage \(remembered: the blaze cage at .*\) with more than 12\.\d:/);
        } else {
          assert.equal(v.ready, true, JSON.stringify(v));
        }
      } finally {
        cage.cageFoodKnobs.mark = was;
        resetWarpedForest(arena.bot);
      }
    });

    test(`14h ${fix ? "fix" : "line"} (cage mark ${mark}): the farm with 14 meals, a blaze kept inside, the visit's portal 500 off: the stop for food at ${fix ? "the mark (12.3)" : "the 6"}`, async () => {
      const was = cage.cageFoodKnobs.mark;
      cage.cageFoodKnobs.mark = mark;
      try {
        await setUp("stone_sword", RUN_FOOD, "off");
        await portalFar();
        arena.body.reflexes.start();
        const built = await arena.body.runProgram(`return await mc.blazeCage(${JSON.stringify({ spawner: FAR, rods: 1, minutes: 0.1 })});`, { timeoutMs: 300000 });
        assert.equal((built.value as { ready?: boolean }).ready, true, JSON.stringify(built.value));
        await arena.cmd("effect give {bot} minecraft:hunger 6 255 true");
        await eventually(() => arena.bot.food <= 16, "food down", 20000);
        await arena.cmd("effect clear {bot} minecraft:hunger");
        await setSpawners(arena.cmd, place, "blaze");
        await sleep(500);
        await eventually(() => arena.bot.blockAt(new Vec3(FAR.x, FAR.y, FAR.z))?.name === "spawner", "the spawner at the client", 8000);
        const start = meals();
        const w = tape();
        let calls: Call[] = [];
        try {
          calls = (await threeInside(() => cageCalls(4), 1)).value;
        } finally {
          w.stop();
        }
        const last = calls[calls.length - 1];
        const atStop = meals();
        const rods = arena.bot.inventory.items().filter((i) => i.name === "blaze_rod").reduce((n, i) => n + i.count, 0);
        console.log(`CAGEFOOD14H farm ${mark}: meals ${start} -> ${atStop} at the stop, rods ${rods}, deaths ${w.deaths}, ${Math.round((Date.now() - w.t0) / 1000)} s, stopped ${JSON.stringify(last?.stoppedBecause)}, calls ${JSON.stringify(calls).slice(0, 600)}`);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        assert.equal(w.deaths, 0, "no death in the cage");
        assert.equal(last?.status, "ok", JSON.stringify(calls));
        if (rods < 7) {
          assert.match(String(last.stoppedBecause), /^food: /, JSON.stringify(calls));
          if (fix) {
            assert.match(String(last.stoppedBecause), /kept for the way out and back to the portal \(the mark of the way back: \d+ blocks to it\)$/);
            assert.ok(atStop >= 12.3 - 2, `${atStop} meals at the stop`);
          } else assert.ok(atStop <= 6 + 1, `the line farms down to its 6: ${atStop}`);
        }
      } finally {
        cage.cageFoodKnobs.mark = was;
        resetWarpedForest(arena.bot);
        arena.body.reflexes.stop();
        await nether(`kill @e[type=minecraft:blaze,x=${FAR.x - 70},y=40,z=${FAR.z - 40},dx=110,dy=60,dz=80]`).catch(() => undefined);
      }
    });
  }
});
