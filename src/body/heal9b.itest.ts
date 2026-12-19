// Server tests of round 9b (docs/phases/9b.md): mc.gatherFood waited to heal when it could not heal. z7c-s1 (line
// 055c1fa, 32.7 min, slain by a zombie): hurt to 13.3 before its first food, nothing to eat, the hunger bar at 15
// (vanilla regenerates only from 18); mc.gatherFood({ meals: 16 }) waited 40 s for health 16, walked 0, stopped "low
// health (13/20)" and said "heal first"; the model waited, the night came, and it died.
//  1. "deadlock": z7c-s1's state in a yard in the sky (health 13, the bar at 16 or a little under, no food, a wooden
//     sword and pickaxe and 5 oak logs), 3 cows in sight, the reflexes on (the body eats what the hunt brings): the call's
//     result, the meat got, the health over time. On the line: "low health" after 40 s, nothing killed.
//  2. "dusk": the same at 10,900 (some 40 s of hunting before the call's dusk at 12,000).
//  3. "food": the control: 3 cooked beef carried: the heal wait as on the line (the body eats, heals to 16), then the hunt.
//  4. "zombie": the same as 1 with a zombie (fire resistance: no burning by day) summoned 20 blocks off as the call
//     starts; the call again after each reflex, up to 150 s: the health lost, the cows got, alive or not. HEAL9B_HEALTH
//     sets the health it starts at (default 13; "deadlock" too): the measurement of the floor under which the call does
//     not hunt.
//     HEAL9B_ZOMBIE=near: the zombie among the cows, 12 blocks east, so that the bot meets it before its first kill (far,
//     the default: it comes after the first cow, and the body has eaten and healed some by then).
// old2 (docs/phases/old2.md): since 21b (healFirst.ts K1, the owner's word of 2026-12-06) the body's heal_up cuts the call at
// low health once there is something to heal on (the first cow's raw beef, the control's cooked beef); cases 1 to 3 call again
// after a cut, as the model does (gatherAgain), and count the cows hunted in the yard.
// The file imports nothing of round 9b, so the same file runs on the line (a frozen copy with this file copied in).
// HEAL9B (a comma list of deadlock, dusk, food, zombie; default all) picks the tests; HEAL9B_REPS repeats each (default 1).
// Run with: npx tsx tools/coordinator/lockrun.ts 1 "9b heal" --limit 40 -- npx tsx --test --test-concurrency=1 src/body/heal9b.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { countInventory } from "../core/worldState";
import { lookedOver, type GatherFoodResult } from "./gatherFood";
import { nearbyEntities } from "./observe";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ONLY = (process.env.HEAL9B ?? "deadlock,dusk,food,zombie").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Math.max(1, Number(process.env.HEAL9B_REPS ?? 1) || 1);
const START_HEALTH = Number(process.env.HEAL9B_HEALTH ?? 13) || 13;
const ZOMBIE_NEAR = process.env.HEAL9B_ZOMBIE === "near";

/** A yard of grass in the sky: x and z YX-40..YX+40, the floor at YY-1, barriers 3 high round it (room for a flight). */
const YX = 9600;
const YY = 200;
const YZ = 9600;
const R = 40;
const YARD = { lo: { x: YX - R, y: YY - 1, z: YZ - R }, hi: { x: YX + R, y: YY + 14, z: YZ + R } };
const inYard = `x=${YARD.lo.x},y=${YARD.lo.y - 40},z=${YARD.lo.z},dx=${YARD.hi.x - YARD.lo.x},dy=80,dz=${YARD.hi.z - YARD.lo.z}`;

async function fillTried(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let r = "";
  for (let attempt = 0; attempt < 50; attempt++) {
    r = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(r)) return;
    await sleep(200);
  }
  throw new Error(`the yard: fill of ${block} answered "${r}"`);
}

async function buildYard(): Promise<void> {
  const { lo, hi } = YARD;
  await h.run(`forceload add ${lo.x} ${lo.z} ${hi.x} ${hi.z}`);
  // In strips: a fill is at most 32,768 blocks.
  for (let x = lo.x; x <= hi.x; x += 20) await fillTried({ x, y: lo.y, z: lo.z }, { x: Math.min(hi.x, x + 19), y: hi.y, z: hi.z }, "air");
  await fillTried(lo, { x: hi.x, y: lo.y, z: hi.z }, "grass_block");
  for (const [a, b] of [
    [{ x: lo.x, y: YY, z: lo.z }, { x: hi.x, y: YY + 2, z: lo.z }],
    [{ x: lo.x, y: YY, z: hi.z }, { x: hi.x, y: YY + 2, z: hi.z }],
    [{ x: lo.x, y: YY, z: lo.z }, { x: lo.x, y: YY + 2, z: hi.z }],
    [{ x: hi.x, y: YY, z: lo.z }, { x: hi.x, y: YY + 2, z: hi.z }]
  ]) await fillTried(a, b, "barrier");
  await h.run(`kill @e[type=!minecraft:player,${inYard}]`);
}

const HOSTILES = ["skeleton", "zombie", "creeper", "spider", "enderman", "witch", "slime", "phantom", "drowned", "husk", "stray"];
async function killHostilesAbout(): Promise<void> {
  for (const kind of HOSTILES) await h.run(`execute positioned ${YX} ${YY} ${YZ} run kill @e[type=minecraft:${kind},distance=..160]`);
}

/** The hunger bar to `food` or a little under (no regeneration under 18), then the health to `to` (magic, from full). */
async function lowAt(to: number, food: number): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:hunger 30 40 true");
  await eventually(() => arena.bot.food <= food, `food ${food}`, 30000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await eventually(() => arena.bot.health >= 20, "full health", 8000).catch(() => undefined);
  await arena.cmd(`damage {bot} ${Math.max(1, Math.round(arena.bot.health - to))} minecraft:magic`);
  await eventually(() => arena.bot.health <= to + 0.5, `health ${to}`, 5000);
}

/** z7c-s1's kit at 28.5 min: a wooden sword (its arm_up's) and pickaxe, 5 oak logs, nothing to eat. */
async function z7cKit(): Promise<void> {
  await h.give("wooden_sword");
  await h.give("wooden_pickaxe");
  await h.give("oak_log", 5);
}

/** The bot into the yard's middle, the yard empty of mobs and items, the client with its blocks. */
async function toYard(): Promise<void> {
  await killHostilesAbout();
  await h.run(`kill @e[type=!minecraft:player,${inYard}]`);
  await h.run(`tp ${arena.bot.username} ${YX + 0.5} ${YY} ${YZ + 0.5} -90 0`);
  await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(YX + 0.5, YY, YZ + 0.5)) < 0.5 && arena.bot.entity.onGround, "the bot in the yard", 10000);
  await eventually(() => arena.bot.blockAt(new Vec3(YX + 30, YY - 1, YZ))?.name === "grass_block", "the yard at the client", 15000);
  await sleep(500);
}

const cows = (): number => nearbyEntities(arena.bot, { name: "cow", maxDistance: 80 }).filter((e) => e.position.y >= YY - 2).length;

async function threeCows(): Promise<void> {
  for (const [dx, dz] of [[8, 3], [11, -4], [14, 6]]) await h.run(`summon minecraft:cow ${YX + dx + 0.5} ${YY} ${YZ + dz + 0.5} {PersistenceRequired:1b}`);
  await eventually(() => cows() === 3, "3 cows in the yard", 10000);
}

interface Sample {
  s: number;
  health: number;
  food: number;
}

/** The health and bar every half second while `work` runs, the deaths, the call's notes. */
async function watched<T>(work: () => Promise<T>): Promise<{ value: T; samples: Sample[]; deaths: number; notes: string[] }> {
  const t0 = Date.now();
  const samples: Sample[] = [];
  const look = (): void => {
    samples.push({ s: Math.round((Date.now() - t0) / 100) / 10, health: Math.round(arena.bot.health * 10) / 10, food: arena.bot.food });
  };
  look();
  const timer = setInterval(look, 500);
  let deaths = 0;
  const onDeath = (): void => {
    deaths += 1;
  };
  const notes: string[] = [];
  const onNote = (data: Record<string, unknown>): void => {
    if (data.cannotHeal || data.avoid || data.left) notes.push(JSON.stringify(data).slice(0, 200));
  };
  arena.bot.on("death", onDeath);
  arena.bot.on("gather_food" as never, onNote as never);
  try {
    const value = await work();
    look();
    return { value, samples, deaths, notes };
  } finally {
    clearInterval(timer);
    arena.bot.removeListener("death", onDeath);
    arena.bot.removeListener("gather_food" as never, onNote as never);
  }
}

/** The samples where the health or the bar changed, and the lowest health. */
function curve(samples: Sample[]): { from: Sample; min: number; end: Sample; changes: string } {
  const out: string[] = [];
  let last = "";
  for (const s of samples) {
    const k = `${s.health}/${s.food}`;
    if (k !== last) out.push(`${s.s}s:${k}`);
    last = k;
  }
  return { from: samples[0], min: Math.min(...samples.map((s) => s.health)), end: samples[samples.length - 1], changes: out.join(" ") };
}

interface Call {
  status: string;
  value: GatherFoodResult;
  error?: unknown;
  seconds: number;
}

async function gather(options: Record<string, unknown>, timeoutMs: number): Promise<Call> {
  const t0 = Date.now();
  const r = await arena.body.runProgram(`return await mc.gatherFood(${JSON.stringify(options)});`, { timeoutMs });
  return { status: r.status, value: r.value as GatherFoodResult, error: r.error, seconds: Math.round((Date.now() - t0) / 100) / 10 };
}

const killedOf = (v: GatherFoodResult | undefined): number => Object.values(v?.killed ?? {}).reduce((n, c) => n + c, 0);
const brief = (c: Call): Record<string, unknown> => ({ status: c.status, seconds: c.seconds, stopped: c.value?.stoppedBecause, killed: c.value?.killed, got: c.value?.got, eaten: c.value?.eaten, meals: c.value?.meals, walked: c.value?.walked, next: c.value?.next?.slice(0, 120), error: c.error ? String((c.error as { message?: string }).message ?? c.error).slice(0, 160) : undefined });

/**
 * old2 (docs/phases/old2.md): mc.gatherFood called for `ms`, and again after a reflex cut it, as the model calls again after an
 * interrupted program. Since 21b (healFirst.ts K1, the owner's word of 2026-12-06: low health is healed first when no mob is
 * near, "not walking about with little health") the body's heal_up cuts a walking program at low health once there is something
 * to heal on: the bar at 18, or safe food carried (the control's cooked beef, the hunt's first raw beef). 9b's cases were written
 * on one call that waited to heal itself; the call's own result is gone with the cut, so the cows hunted are counted in the
 * yard (3 at the start, `cows()`), and `onSample` sees the time while the calls run.
 */
async function gatherAgain(meals: number, ms: number, onSample: () => void = () => undefined): Promise<Call[]> {
  const t0 = Date.now();
  const calls: Call[] = [];
  const timer = setInterval(onSample, 250);
  try {
    while (Date.now() - t0 < ms && arena.bot.health > 0) {
      const left = ms - (Date.now() - t0);
      const c = await gather({ meals, maxSeconds: Math.max(20, Math.floor(left / 1000)) }, Math.max(30_000, left + 25_000));
      calls.push(c);
      if (arena.bot.health <= 0 || c.status === "ok" || c.status === "error") break;
      await arena.body.settled();
    }
  } finally {
    clearInterval(timer);
    onSample();
  }
  return calls;
}

const lowHealthStop = (calls: Call[]): string | undefined => calls.map((c) => c.value?.stoppedBecause ?? "").find((s) => /^low health/.test(s));

/** z7c-s1's state in the yard: the kit, the bar at 16 or under, the health at `health`, the hurt 11 s old (no "hurt 0 s ago"). */
async function z7cState(health: number, extra: () => Promise<void> = async () => undefined): Promise<{ health: number; food: number }> {
  await buildYard();
  await z7cKit();
  await extra();
  await toYard();
  await lowAt(health, 16);
  await threeCows();
  await sleep(11_000);
  await killHostilesAbout();
  return { health: Math.round(arena.bot.health * 10) / 10, food: arena.bot.food };
}

before(async () => {
  arena = await openArena("Heal9bBot");
  await arena.cmd("difficulty easy");
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await h.run(`kill @e[type=!minecraft:player,${inYard}]`).catch(() => undefined);
  await h.run(`forceload remove ${YARD.lo.x} ${YARD.lo.z} ${YARD.hi.x} ${YARD.hi.z}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.bot.health <= 0) await new Promise<void>((resolve) => arena.bot.once("spawn", () => resolve()));
  await arena.reset();
  await arena.cmd("time set 1000");
  setPerception(arena.bot, VANILLA);
  lookedOver(arena.bot, true);
});

describe("9b: mc.gatherFood hurt with nothing to heal with (z7c-s1)", () => {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`deadlock ${rep}: health ${START_HEALTH}, the bar under 18, no food, 3 cows in sight: it hunts (the line: waits 40 s, 'low health', nothing killed)`, { skip: !want("deadlock"), timeout: 200_000 }, async (t) => {
      const from = await z7cState(START_HEALTH);
      arena.body.reflexes.start();
      const w = await watched(() => gatherAgain(16, 75_000));
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const c = curve(w.samples);
      const hunted = 3 - cows();
      t.diagnostic(JSON.stringify({ from, calls: w.value.map(brief), hunted, deaths: w.deaths, health: { min: c.min, end: c.end }, curve: c.changes, notes: w.notes.slice(0, 6), inv: countInventory(arena.bot.inventory.slots) }));
      assert.equal(w.deaths, 0, "alive");
      assert.ok(from.food < 18 && from.health < 16, `z7c-s1's state: ${JSON.stringify(from)}`);
      assert.equal(lowHealthStop(w.value), undefined, "no wait for health that cannot come");
      assert.ok(hunted >= 1, `the cows hunted: ${hunted}, ${JSON.stringify(w.value.map((x) => x.value?.killed))}`);
    });
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`dusk ${rep}: the same at 10,900: it hunts until the dusk (the line: the heal wait takes what is left of the day)`, { skip: !want("dusk"), timeout: 200_000 }, async (t) => {
      const from = await z7cState(13);
      await arena.cmd("time set 10900");
      arena.body.reflexes.start();
      const timeOfDay = (): number | undefined => (arena.bot as unknown as { time?: { timeOfDay?: number } }).time?.timeOfDay;
      // old2: the time of the first cow's death (the call's dusk is gatherFood.ts DUSK, 12,000).
      let firstKill: number | null = null;
      const w = await watched(() => gatherAgain(16, 120_000, () => {
        if (firstKill === null && cows() < 3) firstKill = timeOfDay() ?? null;
      }));
      const time = timeOfDay();
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const c = curve(w.samples);
      const hunted = 3 - cows();
      t.diagnostic(JSON.stringify({ from, calls: w.value.map(brief), hunted, firstKill, time, deaths: w.deaths, health: { min: c.min, end: c.end }, curve: c.changes, notes: w.notes.slice(0, 6) }));
      assert.equal(w.deaths, 0, "alive");
      assert.equal(lowHealthStop(w.value), undefined);
      assert.ok(hunted >= 1 && firstKill !== null && firstKill < 12_000, `the cows hunted before the dusk: ${hunted}, the first at ${firstKill}`);
    });
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`food ${rep}: the control, 3 cooked beef carried: the heal wait as on the line (the body eats, heals to 16), then the hunt`, { skip: !want("food"), timeout: 200_000 }, async (t) => {
      const from = await z7cState(13, () => h.give("cooked_beef", 3));
      arena.body.reflexes.start();
      const w = await watched(() => gatherAgain(16, 75_000));
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const c = curve(w.samples);
      const sixteenAt = w.samples.find((s) => s.health >= 16)?.s ?? null;
      const hunted = 3 - cows();
      t.diagnostic(JSON.stringify({ from, calls: w.value.map(brief), hunted, deaths: w.deaths, sixteenAt, health: { min: c.min, end: c.end }, curve: c.changes, notes: w.notes.slice(0, 6) }));
      assert.equal(w.deaths, 0, "alive");
      assert.ok(sixteenAt !== null && sixteenAt < 40, `healed to 16 within the wait: ${sixteenAt}`);
      assert.equal(lowHealthStop(w.value), undefined);
      assert.ok(hunted >= 1, `then the cows hunted: ${hunted}, ${JSON.stringify(w.value.map((x) => x.value?.killed))}`);
    });
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`zombie ${rep}: health ${START_HEALTH}, no food, cows, a zombie coming from ${ZOMBIE_NEAR ? "12 blocks, among the cows" : "20 blocks"}: the call again after each reflex, up to 150 s`, { skip: !want("zombie"), timeout: 300_000 }, async (t) => {
      const from = await z7cState(START_HEALTH);
      arena.body.reflexes.start();
      await h.run(`summon minecraft:zombie ${YX + (ZOMBIE_NEAR ? 12 : -20) + 0.5} ${YY} ${YZ + 0.5} {PersistenceRequired:1b,CanPickUpLoot:0b,IsBaby:0b,active_effects:[{id:"minecraft:fire_resistance",duration:8000,amplifier:0,show_particles:0b}]}`);
      const zombies = (): number => nearbyEntities(arena.bot, { name: "zombie", maxDistance: 80 }).length;
      await eventually(() => zombies() === 1, "the zombie", 10000);
      const t0 = Date.now();
      const calls: Array<Record<string, unknown>> = [];
      let killed = 0;
      const w = await watched(async () => {
        while (Date.now() - t0 < 150_000 && arena.bot.health > 0) {
          const left = 150_000 - (Date.now() - t0);
          const c = await gather({ meals: 16, maxSeconds: Math.max(30, Math.min(90, Math.floor(left / 1000))) }, Math.max(35_000, left + 10_000));
          calls.push(brief(c));
          killed += killedOf(c.value);
          if (arena.bot.health <= 0) break;
          await arena.body.settled();
          if (c.status === "ok" && !/^danger|^too hurt|^low health/.test(c.value?.stoppedBecause ?? "")) break;
          await sleep(1000);
        }
      });
      const zombieLeft = zombies();
      const cowsLeft = cows();
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled().catch(() => undefined);
      const c = curve(w.samples);
      t.diagnostic(JSON.stringify({ from, deaths: w.deaths, zombieLeft, cowsLeft, cowsKilled: killed, health: { min: c.min, end: c.end }, curve: c.changes, calls, notes: w.notes.slice(0, 8) }));
      assert.equal(w.deaths, 0, "alive");
    });
  }
});
