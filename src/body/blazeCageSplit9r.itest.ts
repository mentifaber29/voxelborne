// Round 9r on the server: the blaze cage's middle wall (the owner, 2026-11-24: one more wall through the cage's middle with
// a 2-high opening, so that at most about 3 blazes share a room with the bot; walls only at critical health; a drop of up
// to 3 allowed). The natural case: the arena's far spawner with its own blazes (5w's fixture, blazeCage.itest.ts's), the
// run's kit (z5h-s8: a stone sword, 113 cobbled deepslate, 19 netherrack), called as the model calls it; measured while it
// farms: the blazes in the room, with the bot (its half of the room when the middle wall stands), in sight of it, where they
// spawn, the health lost, the emergencies and why, the rods a minute, the deaths. The same file runs on the line (no middle
// wall: every blaze in the room is with the bot) for the A/B. Needs a pool server, under its lock.
//
// CAGE9R_REPS (1): the natural, the farm and the rods' end case's repetitions in one file run; CAGE9R_ONLY=natural,farm: those
// cases alone (split, rodsend, rodsfull the others).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import type { Entity } from "prismarine-entity";
import { countInventory } from "../core/worldState";
import { countMeals } from "../core/meals";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { readyShield } from "./shield";
import { DAMAGE_TYPES } from "../eval/hits";
import { placeOf, resetArena, setSpawners, toWorld } from "../eval/arena/ground";
import { SPAWNERS } from "../eval/arena/knobs";

let arena: Arena;
const place = placeOf("copy");
const nether = (command: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${command}`);
const FAR = toWorld(SPAWNERS[1], place);
/** Below the far spawner's stairs, on its bridge (blazeCage.itest.ts's FAR_FOOT). */
const FAR_FOOT = { x: FAR.x - 5 + 0.5, y: 60, z: FAR.z + 0.5 };
/** The natural case's food: 20 meals (z5h-s8's kinds), long enough a farm for the crowds. */
const FOOD: Array<[string, number]> = [
  ["cooked_mutton", 10],
  ["cooked_chicken", 5],
  ["cooked_beef", 5]
];
const REPS = Math.max(1, Number(process.env.CAGE9R_REPS ?? 1));
const ONLY = (process.env.CAGE9R_ONLY ?? "").split(",").filter(Boolean);
/** Skipped when CAGE9R_ONLY names other cases (a comma list: natural, farm, split, rodsend, rodsfull). */
const skipUnless = (name: string): boolean => ONLY.length > 0 && !ONLY.includes(name);

before(async () => {
  arena = await openArena("CageSplitBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The ground reset (the spawners as asked), the bot at the far spawner's foot with z5h-s8's kit (a stone sword) and `food`. */
async function setUp(food: Array<[string, number]>, spawners: "blaze" | "off" = "blaze"): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  await resetArena(arena.cmd, place, spawners);
  const bot = arena.bot;
  await nether(`forceload add ${Math.floor(FAR_FOOT.x) - 24} ${Math.floor(FAR_FOOT.z) - 24} ${Math.floor(FAR_FOOT.x) + 24} ${Math.floor(FAR_FOOT.z) + 24}`);
  await nether(`tp ${bot.username} ${FAR_FOOT.x} ${FAR_FOOT.y} ${FAR_FOOT.z} 90 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(new Vec3(FAR_FOOT.x, FAR_FOOT.y, FAR_FOOT.z)) < 1 && bot.entity.onGround, "the bot at the spawner's foot", 30000);
  await eventually(() => bot.blockAt(new Vec3(FAR.x, FAR.y, FAR.z))?.name === "spawner", "the fortress at the client", 15000);
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  const kit: Array<[string, number]> = [["stone_sword", 2], ["shield", 3], ["stone_pickaxe", 2], ["cobbled_deepslate", 64], ["cobbled_deepslate", 49], ["netherrack", 19], ["crafting_table", 1], ...food];
  for (const [item, n] of kit) if (n > 0) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === "netherrack"), "the kit", 8000);
  await readyShield(bot);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await sleep(500);
}

const meals = (): number => countMeals(countInventory(arena.bot.inventory.slots));
const rods = (): number => arena.bot.inventory.items().filter((i) => i.name === "blaze_rod").reduce((n, i) => n + i.count, 0);

/** The room's air round the far spawner (5 by 5, 3 high), half a block of slack. */
function inRoom(p: Vec3): boolean {
  return p.x >= FAR.x - 2 - 0.2 && p.x <= FAR.x + 3 + 0.2 && p.z >= FAR.z - 2 - 0.2 && p.z <= FAR.z + 3 + 0.2 && p.y >= FAR.y - 0.5 && p.y <= FAR.y + 3.5;
}

/** The middle wall as the client sees it: the plane (x = FAR.x or z = FAR.z) whose cells in the room's air are mostly solid, or none (the line). */
function middleWall(): { axis: "x" | "z"; at: number } | null {
  const bot = arena.bot;
  const solid = (x: number, y: number, z: number): boolean => bot.blockAt(new Vec3(x, y, z))?.boundingBox === "block";
  let xs = 0;
  let zs = 0;
  for (let d = -2; d <= 2; d++) {
    if (d === 0) continue;
    for (let y = FAR.y; y <= FAR.y + 2; y++) {
      if (solid(FAR.x, y, FAR.z + d)) xs++;
      if (solid(FAR.x + d, y, FAR.z)) zs++;
    }
  }
  if (Math.max(xs, zs) < 8) return null;
  return xs >= zs ? { axis: "x", at: FAR.x } : { axis: "z", at: FAR.z };
}

/** Which side of the middle wall a point is on: -1, 1, or 0 in the wall's plane (its opening). */
function sideOf(wall: { axis: "x" | "z"; at: number }, p: Vec3): number {
  const v = wall.axis === "x" ? p.x : p.z;
  return v < wall.at ? -1 : v >= wall.at + 1 ? 1 : 0;
}

/** Whether a blaze's eyes see the bot's eyes (no block between). */
function seesBot(e: Entity): boolean {
  const bot = arena.bot;
  const from = e.position.offset(0, 1.5, 0);
  const to = bot.entity.position.offset(0, 1.62, 0);
  const d = to.minus(from);
  const length = d.norm();
  if (length < 0.01) return true;
  const hit = bot.world.raycast(from, d.scaled(1 / length), length);
  return !hit || hit.position.offset(0.5, 0.5, 0.5).distanceTo(from) > length;
}

interface Tape {
  stop(): void;
  t0: number;
  lines: Array<{ t: number; line: string }>;
  hurts: number;
  lost: number;
  lostFarming: number;
  byType: Record<string, number>;
  deaths: number;
  reactions: string[];
  /** Every 250 ms while it farms (from a "built: ... closed" line to its "farmed:"): the blazes in the room, with the bot (its half), in sight of it. */
  room: number[];
  withBot: number[];
  inSight: number[];
  /** Each blaze first seen in the room: where (the side of each plane through the spawner, its height over the floor). */
  spawns: Array<{ x: number; z: number; y: number }>;
  /** The bot's half each sample (-1, 0, 1; 0 with no wall), and its crossings. */
  sides: number[];
  farmMs: number;
  rodsAtFarm: number[];
}

function tape(): Tape {
  const bot = arena.bot;
  const t0 = Date.now();
  const w: Tape = { stop: () => undefined, t0, lines: [], hurts: 0, lost: 0, lostFarming: 0, byType: {}, deaths: 0, reactions: [], room: [], withBot: [], inSight: [], spawns: [], sides: [], farmMs: 0, rodsAtFarm: [] };
  let health = bot.health;
  let farming = false;
  let farmFrom = 0;
  const seen = new Set<number>();
  const onHealth = (): void => {
    if (bot.health < health) {
      w.hurts++;
      w.lost += health - bot.health;
      if (farming) w.lostFarming += health - bot.health;
    }
    health = bot.health;
  };
  const onDeath = (): void => void w.deaths++;
  const onLine = (line: string): void => {
    w.lines.push({ t: Date.now() - t0, line });
    if (/: built: .*, closed/.test(line) && !farming) {
      farming = true;
      farmFrom = Date.now();
      w.rodsAtFarm.push(rods());
    }
    if (/: farmed: /.test(line) && farming) {
      farming = false;
      w.farmMs += Date.now() - farmFrom;
    }
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number }): void => {
    if (p.entityId !== bot.entity.id) return;
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    w.byType[type] = (w.byType[type] ?? 0) + 1;
  };
  const onReaction = (data: { name: string; why: string }): void => void w.reactions.push(`${Math.round((Date.now() - t0) / 1000)} ${data.name}: ${data.why}`.slice(0, 160));
  const timer = setInterval(() => {
    const blazes = Object.values(bot.entities).filter((e) => e.name === "blaze" && e.position && inRoom(e.position));
    for (const e of blazes) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      w.spawns.push({ x: Math.round((e.position.x - (FAR.x + 0.5)) * 100) / 100, z: Math.round((e.position.z - (FAR.z + 0.5)) * 100) / 100, y: Math.round((e.position.y - FAR.y) * 100) / 100 });
    }
    if (!farming) return;
    const wall = middleWall();
    const me = wall ? sideOf(wall, bot.entity.position) : 0;
    const withBot = wall && me !== 0 ? blazes.filter((e) => sideOf(wall, e.position) !== -me).length : blazes.length;
    w.room.push(blazes.length);
    w.withBot.push(withBot);
    w.inSight.push(blazes.filter(seesBot).length);
    w.sides.push(me);
  }, 250);
  bot.on("health", onHealth);
  bot.on("death", onDeath);
  bot.on("blaze_cage" as never, onLine as never);
  bot._client.on("damage_event", onDamage);
  bot.on("reaction_start" as never, onReaction as never);
  w.stop = () => {
    clearInterval(timer);
    if (farming) w.farmMs += Date.now() - farmFrom;
    farming = false;
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("blaze_cage" as never, onLine as never);
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("reaction_start" as never, onReaction as never);
  };
  return w;
}

interface Call {
  status: string;
  stoppedBecause?: string;
  why?: string;
  rods?: number;
  killed?: number;
  emergencies?: number;
  seconds?: number;
  error?: string;
}

/** mc.blazeCage as the model calls it: again after "time", "not closed" or an interruption, up to `calls`; ended by the rods, a stop for food, a refusal or a death. */
async function cageCalls(calls: number, rodsWanted: number): Promise<Call[]> {
  const out: Call[] = [];
  for (let i = 0; i < calls; i++) {
    const r = await arena.body.runProgram(`const r = await mc.blazeCage(${JSON.stringify({ spawner: FAR, rods: rodsWanted, minutes: 7 })}); return { ready: r.ready, stoppedBecause: r.stoppedBecause, why: r.why, rods: r.rods, killed: r.killed, emergencies: r.emergencies, seconds: r.seconds };`, { timeoutMs: 600000 });
    if (r.status === "ok") {
      const v = r.value as Record<string, unknown>;
      out.push({ status: "ok", stoppedBecause: v.stoppedBecause as string, why: v.why as string | undefined, rods: v.rods as number, killed: v.killed as number, emergencies: v.emergencies as number, seconds: v.seconds as number });
      // Again after the time, or a build left open or a way in not found (the model calls again, as the words say).
      if (!["time", "not closed", "could not get in"].includes(String(v.stoppedBecause))) break;
      continue;
    }
    const error = String((r.error as { message?: string } | undefined)?.message ?? r.error).slice(0, 200);
    out.push({ status: r.status, error });
    if (r.status !== "interrupted" || /died/.test(error)) break;
    await arena.body.reflexes.settled();
  }
  return out;
}

function histogram(a: number[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const n of a) out[n] = (out[n] ?? 0) + 1;
  for (const k of Object.keys(out)) out[k] = Math.round((out[k] / Math.max(1, a.length)) * 1000) / 10;
  return out;
}

function summary(w: Tape, calls: Call[], mealsStart: number, end: number): Record<string, unknown> {
  const mean = (a: number[]): number => (a.length ? Math.round((a.reduce((s, x) => s + x, 0) / a.length) * 100) / 100 : 0);
  const farmMin = w.farmMs / 60000;
  const rodsFarmed = rods() - (w.rodsAtFarm[0] ?? 0);
  const emergencies = w.lines.filter((l) => /: emergency /.test(l.line)).map((l) => {
    const m = /emergency (while building the middle wall |while building |while clearing the room )?at health ([\d.]+)(, burning)?, ([\d.]+) lost in 5 s(?: \((\d+) blazes in the room(?:, (\d+) with the bot)?\))?/.exec(l.line);
    const phase = !m?.[1] ? "farm" : m[1].includes("middle") ? "middle" : "build";
    return m ? `${phase} ${m[2]}${m[3] ? "b" : ""} -${m[4]}${m[5] !== undefined ? ` ${m[5]}${m[6] !== undefined ? `/${m[6]}` : ""}` : ""}` : l.line.slice(0, 80);
  });
  let crossings = 0;
  let lastSide = 0;
  for (const s of w.sides) {
    if (s !== 0 && lastSide !== 0 && s !== lastSide) crossings++;
    if (s !== 0) lastSide = s;
  }
  const spawnSides = { xMinus: w.spawns.filter((s) => s.x < -0.5).length, xPlus: w.spawns.filter((s) => s.x >= 0.5).length, xMid: w.spawns.filter((s) => s.x >= -0.5 && s.x < 0.5).length, zMinus: w.spawns.filter((s) => s.z < -0.5).length, zPlus: w.spawns.filter((s) => s.z >= 0.5).length, zMid: w.spawns.filter((s) => s.z >= -0.5 && s.z < 0.5).length, level: w.spawns.filter((s) => s.y < 0.5).length, above: w.spawns.filter((s) => s.y >= 0.5).length };
  return {
    wall: middleWall(),
    calls,
    minutes: Math.round((end / 60000) * 100) / 100,
    farmMinutes: Math.round(farmMin * 100) / 100,
    rods: rods(),
    rodsFarmed,
    rodsPerFarmMinute: farmMin > 0 ? Math.round((rodsFarmed / farmMin) * 100) / 100 : null,
    killed: calls.reduce((n, c) => n + (c.killed ?? 0), 0),
    deaths: w.deaths,
    hurts: w.hurts,
    lost: Math.round(w.lost),
    lostFarming: Math.round(w.lostFarming),
    lostPerFarmMinute: farmMin > 0 ? Math.round(w.lostFarming / farmMin) : null,
    byType: w.byType,
    meals: { start: mealsStart, end: Math.round(meals() * 10) / 10 },
    emergencies,
    room: { most: Math.max(0, ...w.room), mean: mean(w.room), dist: histogram(w.room) },
    withBot: { most: Math.max(0, ...w.withBot), mean: mean(w.withBot), dist: histogram(w.withBot) },
    inSight: { most: Math.max(0, ...w.inSight), mean: mean(w.inSight), dist: histogram(w.inSight) },
    samples: w.room.length,
    crossings,
    spawns: w.spawns.length,
    spawnSides,
    spawnsAt: w.spawns.map((p) => `${p.x},${p.z},${p.y}`),
    reactions: w.reactions,
    lines: w.lines.map((l) => `${Math.round(l.t / 1000)} ${l.line.slice(0, 220)}`)
  };
}

/** 9r: the rods' end among blazes (z9q-s7), `o.health` at the call (20: full), `o.kept` blazes kept in the bot's half once it farms. */
async function rodsEnd(o: { tag: string; health: number; kept: number }): Promise<{ call: Record<string, unknown>; atStop: Record<string, unknown>; after: Record<string, unknown> | null }> {
  await setUp(FOOD, "off");
  const bot = arena.bot;
  arena.body.reflexes.start();
  const built = await arena.body.runProgram(`return await mc.blazeCage(${JSON.stringify({ spawner: FAR, rods: 1, minutes: 0.1 })});`, { timeoutMs: 300000 });
  assert.equal((built.value as { ready?: boolean } | undefined)?.ready, true, JSON.stringify(built.value ?? built.error));
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.cmd("give {bot} minecraft:blaze_rod 6");
  // A sword whose next kill brings the 7th rod (looting III: 7 in 8): the call's end comes with the blazes about, not after
  // a long fight that kills on its own (the first try, five kept with a plain sword: slain in the farm, 24 summoned).
  await arena.cmd("clear {bot} minecraft:stone_sword");
  const gave = await arena.cmd(`give {bot} minecraft:stone_sword[enchantments={"minecraft:looting":3}] 1`);
  console.log(`CAGE9R ${o.tag} sword: ${gave}`);
  if (!/Gave/i.test(gave)) await arena.cmd("give {bot} minecraft:stone_sword 1");
  await eventually(() => rods() === 6 && bot.inventory.items().some((i) => i.name === "stone_sword"), "the rods and the sword", 8000);
  // In the west half (the line has no wall: the same cells), at its middle.
  const stand = { x: FAR.x - 2 + 0.5, y: FAR.y, z: FAR.z + 0.5 };
  await nether(`tp ${bot.username} ${stand.x} ${stand.y} ${stand.z} 90 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(stand.x, stand.y, stand.z)) < 0.8 && bot.entity.onGround, "the bot in the west half", 8000);
  if (o.health < 20) {
    await arena.cmd("effect give {bot} minecraft:hunger 8 255 true");
    await eventually(() => bot.food <= 17, "the bar at 17", 20000);
    await arena.cmd("effect clear {bot} minecraft:hunger");
    await arena.cmd(`damage {bot} ${Math.max(0, Math.round(bot.health - o.health))} minecraft:generic`);
    await eventually(() => bot.health <= o.health + 0.5, `health ${o.health}`, 8000);
  } else {
    await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
    await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
    await eventually(() => bot.health >= 20 && bot.food >= 20, "full health", 8000);
  }
  // No fall in the emergency's 5 s window when the call starts (the spawner still off: no blazes in the closed room, whose
  // build would clear them first).
  await sleep(6000);
  const w = tape();
  const t0 = Date.now();
  let call: Record<string, unknown> = {};
  let after: Record<string, unknown> | null = null;
  let atStop: Record<string, unknown> = {};
  // `o.kept` blazes kept in the bot's half once it farms (the floor cells there, away from it).
  const KEPT = o.kept;
  // After the call's "farmed:" line: when the bot is first out of the cage, its hurts, the blazes killed meanwhile.
  let farmedAt = 0;
  let outAt = 0;
  let hurtsAfter = 0;
  let lostAfter = 0;
  let killedAfter = 0;
  let lastHealth = bot.health;
  const onHealthAfter = (): void => {
    if (farmedAt && !outAt && bot.health < lastHealth) {
      hurtsAfter++;
      lostAfter += lastHealth - bot.health;
    }
    lastHealth = bot.health;
  };
  const onDeadAfter = (e: Entity): void => void (farmedAt && !outAt && e.name === "blaze" && e.position && inRoom(e.position) && killedAfter++);
  const outWatch = setInterval(() => {
    if (!farmedAt || outAt) return;
    const q = bot.entity.position;
    if (!(Math.abs(Math.floor(q.x) - FAR.x) <= 3 && Math.abs(Math.floor(q.z) - FAR.z) <= 3 && q.y >= FAR.y - 1 && q.y <= FAR.y + 4)) outAt = Date.now();
  }, 100);
  bot.on("health", onHealthAfter);
  bot.on("entityDead", onDeadAfter);
  let farming = false;
  const onLine = (line: string): void => {
    if (/: built: .*, closed/.test(line)) farming = true;
    if (/: farmed: /.test(line) && !farmedAt) farmedAt = Date.now();
  };
  bot.on("blaze_cage" as never, onLine as never);
  let summoned = 0;
  let busy = false;
  let spawnerOn = false;
  const keep = setInterval(() => {
    if (!farming || busy) return;
    if (!spawnerOn) {
      spawnerOn = true;
      busy = true;
      void setSpawners(arena.cmd, place, "blaze").finally(() => (busy = false));
      return;
    }
    const side = bot.entity.position.x < FAR.x ? -1 : bot.entity.position.x >= FAR.x + 1 ? 1 : -1;
    const half = (x: number): boolean => (side < 0 ? x < FAR.x : x > FAR.x);
    const inHalf = Object.values(bot.entities).filter((e) => e.name === "blaze" && e.position && inRoom(e.position) && half(Math.floor(e.position.x))).length;
    if (inHalf >= KEPT) return;
    const free: Array<{ x: number; z: number }> = [];
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      const c = { x: FAR.x + dx, z: FAR.z + dz };
      if (!half(c.x) || Math.hypot(c.x + 0.5 - bot.entity.position.x, c.z + 0.5 - bot.entity.position.z) < 1.5) continue;
      if (bot.blockAt(new Vec3(c.x, FAR.y, c.z))?.name === "air" && bot.blockAt(new Vec3(c.x, FAR.y + 1, c.z))?.name === "air") free.push(c);
    }
    if (!free.length) return;
    const c = free[Math.floor(Math.random() * free.length)];
    busy = true;
    summoned++;
    void nether(`summon minecraft:blaze ${c.x + 0.5} ${FAR.y} ${c.z + 0.5}`).finally(() => (busy = false));
  }, 700);
  arena.body.reflexes.start();
  try {
    const r = await arena.body.runProgram(`const r = await mc.blazeCage(${JSON.stringify({ spawner: FAR, rods: 7, minutes: 4 })}); return { ready: r.ready, stoppedBecause: r.stoppedBecause, left: r.left, rods: r.rods, killed: r.killed, emergencies: r.emergencies, seconds: r.seconds };`, { timeoutMs: 300000 });
    clearInterval(keep);
    call = r.status === "ok" ? (r.value as Record<string, unknown>) : { status: r.status, error: String((r.error as { message?: string } | undefined)?.message ?? r.error).slice(0, 300) };
    const lastFarm = [...w.lines].reverse().find((l) => /: farmed: /.test(l.line));
    atStop = { health: Math.round(bot.health * 10) / 10, food: bot.food, blazesInRoom: Object.values(bot.entities).filter((e) => e.name === "blaze" && e.position && inRoom(e.position)).length, summoned, farmed: lastFarm?.line.slice(0, 160) };
    // 30 s with the reflexes on, as between the model's calls; the blazes as they are.
    let lowest = bot.health;
    let died = w.deaths > 0;
    const onHealth = (): void => void (lowest = Math.min(lowest, bot.health));
    const onDeath = (): void => void (died = true);
    bot.on("health", onHealth);
    bot.on("death", onDeath);
    const s0 = Date.now();
    try {
      for (let i = 0; i < 60 && !died; i++) await sleep(500);
    } finally {
      bot.removeListener("health", onHealth);
      bot.removeListener("death", onDeath);
    }
    const p = bot.entity.position;
    const outside = !(Math.abs(Math.floor(p.x) - FAR.x) <= 3 && Math.abs(Math.floor(p.z) - FAR.z) <= 3 && p.y >= FAR.y - 1 && p.y <= FAR.y + 4);
    after = { died, lowest: Math.round(lowest * 10) / 10, health: Math.round(bot.health * 10) / 10, outside, seconds: Math.round((Date.now() - s0) / 1000), outAfter: outAt && farmedAt ? Math.round((outAt - farmedAt) / 100) / 10 : null, hurtsBeforeOut: hurtsAfter, lostBeforeOut: Math.round(lostAfter * 10) / 10, killedBeforeOut: killedAfter };
  } finally {
    clearInterval(keep);
    clearInterval(outWatch);
    bot.removeListener("health", onHealthAfter);
    bot.removeListener("entityDead", onDeadAfter);
    bot.removeListener("blaze_cage" as never, onLine as never);
    w.stop();
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    console.log(`CAGE9R ${o.tag} ${JSON.stringify({ wall: middleWall(), call, atStop, after, seconds: Math.round((Date.now() - t0) / 1000), hurts: w.hurts, lost: Math.round(w.lost), byType: w.byType, reactions: w.reactions, lines: w.lines.map((l) => `${Math.round(l.t / 1000)} ${l.line.slice(0, 260)}`) })}`);
    await nether(`kill @e[type=minecraft:blaze,x=${FAR.x - 30},y=40,z=${FAR.z - 30},dx=60,dy=60,dz=60]`).catch(() => "");
  }
  assert.ok(w.deaths === 0 && after && !after.died, `died: ${JSON.stringify({ call, atStop, after })}`);
  return { call, atStop, after };
}

describe("9r: the blaze cage's middle wall, measured at the arena's far spawner", () => {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`the natural case ${rep} of ${REPS}: the arena's own spawner and blazes, the run's kit (a stone sword, 20 meals), 10 rods asked, called as the model calls it: measured (no assertion but that the calls ran)`, { skip: skipUnless("natural") }, async () => {
      await setUp(FOOD);
      const start = meals();
      arena.body.reflexes.start();
      const w = tape();
      let calls: Call[] = [];
      try {
        calls = await cageCalls(4, 10);
      } finally {
        w.stop();
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
      }
      const s = summary(w, calls, start, Date.now() - w.t0);
      console.log(`CAGE9R natural ${JSON.stringify(s)}`);
      assert.ok(calls.length > 0);
    });
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`the farm ${rep} of ${REPS}: the cage built at the far spawner with its spawner off, then the spawner on (its own blazes only), the run's kit (a stone sword, 20 meals), 10 rods asked: measured (no assertion but that the calls ran)`, { skip: skipUnless("farm") }, async () => {
      await setUp(FOOD, "off");
      arena.body.reflexes.start();
      const buildIt = (): ReturnType<typeof arena.body.runProgram> => arena.body.runProgram(`return await mc.blazeCage(${JSON.stringify({ spawner: FAR, rods: 1, minutes: 0.1 })});`, { timeoutMs: 300000 });
      let built = await buildIt();
      if (built.status === "ok" && (built.value as { stoppedBecause?: string }).stoppedBecause === "could not get in") {
        await sleep(2000);
        built = await buildIt();
      }
      const b = built.value as Record<string, unknown> | undefined;
      console.log(`CAGE9R farm built ${JSON.stringify({ status: built.status, ready: b?.ready, stoppedBecause: b?.stoppedBecause, why: b?.why, built: b?.built, wall: middleWall() })}`);
      await setSpawners(arena.cmd, place, "blaze");
      await sleep(500);
      await eventually(() => arena.bot.blockAt(new Vec3(FAR.x, FAR.y, FAR.z))?.name === "spawner", "the spawner at the client", 8000);
      const start = meals();
      const w = tape();
      let calls: Call[] = [];
      try {
        calls = await cageCalls(4, 10);
      } finally {
        w.stop();
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
      }
      const s = summary(w, calls, start, Date.now() - w.t0);
      console.log(`CAGE9R farm ${JSON.stringify(s)}`);
      assert.ok(calls.length > 0);
    });
  }

  test("the far spawner built quietly (its spawner off), then on: the middle wall in with its opening, closed; blazes spawn in both halves and are killed in both (the bot crosses)", { skip: skipUnless("split") }, async () => {
    await setUp(FOOD, "off");
    arena.body.reflexes.start();
    try {
      const built = await arena.body.runProgram(`return await mc.blazeCage(${JSON.stringify({ spawner: FAR, rods: 1, minutes: 0.1 })});`, { timeoutMs: 300000 });
      const v = built.value as Record<string, unknown>;
      console.log(`CAGE9R split built ${JSON.stringify({ ready: v?.ready, stoppedBecause: v?.stoppedBecause, why: v?.why, built: v?.built, log: v?.log })}`);
      assert.equal(v?.ready, true, JSON.stringify(v));
      const wall = middleWall();
      assert.ok(wall, "a middle wall");
      await setSpawners(arena.cmd, place, "blaze");
      await sleep(500);
      await eventually(() => arena.bot.blockAt(new Vec3(FAR.x, FAR.y, FAR.z))?.name === "spawner", "the spawner at the client", 8000);
      const w = tape();
      const killedAt: number[] = [];
      const onDead = (e: Entity): void => {
        if (e.name === "blaze" && e.position && inRoom(e.position)) killedAt.push(sideOf(wall!, e.position));
      };
      arena.bot.on("entityDead", onDead);
      let calls: Call[] = [];
      try {
        calls = await cageCalls(2, 4);
      } finally {
        w.stop();
        arena.bot.removeListener("entityDead", onDead);
      }
      const s = { ...summary(w, calls, meals(), Date.now() - w.t0), killedBySide: { minus: killedAt.filter((k) => k < 0).length, plus: killedAt.filter((k) => k > 0).length, mid: killedAt.filter((k) => k === 0).length } };
      console.log(`CAGE9R split farmed ${JSON.stringify(s)}`);
      assert.equal(w.deaths, 0, JSON.stringify(s));
      const minus = w.spawns.filter((p) => (wall!.axis === "x" ? p.x : p.z) < -0.5).length;
      const plus = w.spawns.filter((p) => (wall!.axis === "x" ? p.x : p.z) >= 0.5).length;
      assert.ok(minus > 0 && plus > 0, `spawns in both halves: ${minus} and ${plus}`);
      assert.ok(killedAt.some((k) => k < 0) && killedAt.some((k) => k > 0), `kills in both halves: ${JSON.stringify(killedAt)}`);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
  });
  // 9r, the coordinator's z9q-s7 (a9ee15c, 166.85 min): farming with 5 or 6 blazes inside with the bot at every report, the
  // 7th rod came while an emergency's walls were dug back unhealed (2.2 to 10.5 in 53 s), and mc.blazeCage returned ready
  // at health 8.2 with 6 blazes inside; break_off then ("health 8/20 with blaze 0.5 blocks away, 6 shooters in sight"), its
  // walls "cannot close; east a blaze in it, north a blaze in it", dead 7 s later. Here: the cage built quietly, 6 rods
  // carried and 7 asked, the bar at 17, the health at 10 (6 s before the call: no fall in the emergency's window), the bot
  // in the room's west half, the spawner off, a looting sword (the next kill brings the 7th rod); once it farms, the spawner
  // on and four blazes kept in its half (summoned again as they die); the next rod ends the call among them. Then 30 s with
  // the reflexes on, as in the run between the model's calls (rodsEnd).
  for (let rep = 1; rep <= REPS; rep++) {
    test(`the rods' end among blazes (z9q-s7) ${rep} of ${REPS}: the 7th rod with four blazes kept in the bot's half, from health 10; then 30 s with the reflexes: alive (the fix: healed in its walls and out of the cage)`, { skip: skipUnless("rodsend") }, async () => {
      await rodsEnd({ tag: "rodsend", health: 10, kept: 4 });
    });
  }

  // 9r, the owner (2026-11-24): the rods in and the bot healed, it leaves the cage at once with no fight on, blazes about or
  // not. The same case from full health with three blazes kept in its half.
  for (let rep = 1; rep <= REPS; rep++) {
    test(`the rods' end healed (the owner's) ${rep} of ${REPS}: the 7th rod from full health with three blazes kept in the bot's half; out of the cage at once (the fix), alive after 30 s`, { skip: skipUnless("rodsfull") }, async () => {
      const r = await rodsEnd({ tag: "rodsfull", health: 20, kept: 3 });
      const done = (r.atStop.farmed as string | undefined) ?? "";
      assert.ok(/rods/.test(done), JSON.stringify(r));
    });
  }
});
