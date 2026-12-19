// Round 7q on the server: the death of z1t-s2 (2026-11-22, 54.1 min, "shot by Pillager", the line de4fbd6). A pillager
// outpost's pillagers met at 25 to 27 min; at 46.4 mc.gatherFood came up into the same place with an iron chestplate,
// leggings and boots, a shield and a stone sword, and its legs and hunts (the outpost's chickens and cows) and the
// model's next calls took it back there four times (8 hits at 47, 13 at 50, 7 at 51); by night zombies and skeletons
// came too, eight flights of 20 to 35 blocks from 51.7 ended inside the same crowd, and the model walked back each time.
// Built here on a platform in the sky (201 by 97, grass on dirt on stone, 16 thick, barriers round it, lit so that nothing spawns
// by itself), the bot in that gear:
//  1. "outpost": an outpost's spot O with chickens and cows round it and more of them 95 blocks east of it; two
//     pillagers summoned at O, two more 35 s later (met over and over), then two every 30 s for four minutes while the
//     "model" calls mc.gatherFood({meals: 16}) again after each stop, as z1t-s2's did. Measured: the pillagers' hits,
//     the lowest health, the time within 48 of O, the animals taken by O and away from it;
//  2. "night": the same platform at night, zombies and a skeleton summoned round the bot every 20 s, a pillager every
//     40 s, a spider every 60 s, for four and a half minutes; the "model" walks back to its spot (its smoker), attacks
//     what is near and waits, as z1t-s2's did, until the body says it went below, then mines on there.
// The file runs on the line too (no import of this round's modules but a dynamic one): the A/B of docs/phases/7q.md.
// OUTPOST7Q names the cases (default "outpost,night"); OUTPOST7Q_REPS the reps (default 1).
// Run with: npx tsx tools/coordinator/lockrun.ts 2 7q -- npx tsx --test --test-concurrency=1 src/body/outpost7q.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { forgetCaution } from "./caution";
import { lookedOver } from "./gatherFood";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);

const REPS = Number(process.env.OUTPOST7Q_REPS ?? 1);
const NAMED = (process.env.OUTPOST7Q ?? "outpost,night").split(",").filter(Boolean);
const wanted = (name: string): boolean => NAMED.includes(name);

/** The platform: x X0..X0+200, z Z0-48..Z0+48, the grass's top at Y-1 (feet at Y), stone from Y-16 (the first runs' 140 by 80 had the flights end in its corners). */
const X0 = 14200;
const Z0 = 14200;
const Y = 180;
const W = 200;
const D = 48;
const rel = (x: number, z: number, y = 0): { x: number; y: number; z: number } => ({ x: X0 + x, y: Y + y, z: Z0 + z });
/** The outpost's spot, and the far pasture. */
const O = rel(40, 0);
const FAR = rel(135, 0);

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

const BOX = { lo: rel(-1, -D - 1, -17), hi: rel(W + 1, D + 1, 12) };
const inBox = `x=${BOX.lo.x},y=${BOX.lo.y - 4},z=${BOX.lo.z},dx=${BOX.hi.x - BOX.lo.x},dy=${BOX.hi.y - BOX.lo.y + 8},dz=${BOX.hi.z - BOX.lo.z}`;

async function killAll(): Promise<void> {
  await h.run(`kill @e[type=!minecraft:player,${inBox}]`).catch(() => undefined);
  await h.run(`kill @e[type=!minecraft:player,${inBox}]`).catch(() => undefined);
}

/** The platform, rebuilt: air over it, grass on dirt on stone, barriers round its sides, light blocks over it. */
async function platform(): Promise<void> {
  await h.run(`forceload add ${BOX.lo.x} ${BOX.lo.z} ${BOX.hi.x} ${BOX.hi.z}`);
  await killAll();
  // In strips of 12 along z (a fill takes at most 32768 blocks).
  for (let z = -D; z <= D; z += 12) {
    const z2 = Math.min(D, z + 11);
    await fillTry(rel(0, z, 0), rel(W, z2, 10), "air");
    await fillTry(rel(0, z, -16), rel(W, z2, -6), "stone");
    await fillTry(rel(0, z, -5), rel(W, z2, -2), "dirt");
    await fillTry(rel(0, z, -1), rel(W, z2, -1), "grass_block");
  }
  for (const [lo, hi] of [
    [rel(-1, -D - 1, -16), rel(-1, D + 1, 8)],
    [rel(W + 1, -D - 1, -16), rel(W + 1, D + 1, 8)],
    [rel(-1, -D - 1, -16), rel(W + 1, -D - 1, 8)],
    [rel(-1, D + 1, -16), rel(W + 1, D + 1, 8)]
  ]) await fillTry(lo, hi, "barrier");
  for (let x = 4; x <= W; x += 8) for (let z = -D + 4; z <= D; z += 8) {
    const p = rel(x, z, 5);
    await h.run(`setblock ${p.x} ${p.y} ${p.z} minecraft:light[level=15]`);
  }
}

async function clearPlatform(): Promise<void> {
  await killAll();
  // In strips of 8 along z and two heights (a fill takes at most 32768 blocks).
  for (let z = -D - 1; z <= D + 1; z += 8) {
    const z2 = Math.min(D + 1, z + 7);
    await fillTry(rel(-1, z, -17), rel(W + 1, z2, -4), "air").catch(() => undefined);
    await fillTry(rel(-1, z, -3), rel(W + 1, z2, 10), "air").catch(() => undefined);
  }
  await h.run(`forceload remove ${BOX.lo.x} ${BOX.lo.z} ${BOX.hi.x} ${BOX.hi.z}`).catch(() => undefined);
}

/** z1t-s2's gear at 46.2 min: an iron chestplate, leggings and boots, a shield, a stone sword; and what it carried to cook and dig. */
async function gear(): Promise<void> {
  for (const [slot, item] of [["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await h.give("stone_sword");
  await h.give("stone_pickaxe");
  await h.give("cobblestone", 32);
  await h.give("cooked_porkchop", 6);
  await h.give("coal", 8);
  await h.give("furnace");
}

const CROSSBOW = `{PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:crossbow",count:1}}}`;
const BOW = `{PersistenceRequired:1b,CanPickUpLoot:0b,equipment:{mainhand:{id:"minecraft:bow",count:1}}}`;
const PLAIN = "{PersistenceRequired:1b}";

async function summon(type: string, p: { x: number; y: number; z: number }, nbt: string): Promise<void> {
  await summonArmed(h.run, `summon minecraft:${type} ${p.x + 0.5} ${p.y} ${p.z + 0.5} ${nbt}`);
}

/** How many of a kind stand within `r` of a point (the server's count). */
let countSaid = "";
async function countNear(type: string, p: { x: number; y: number; z: number }, r: number): Promise<number> {
  const out = await arena.cmd(`execute in minecraft:overworld if entity @e[type=minecraft:${type},x=${p.x + 0.5},y=${p.y},z=${p.z + 0.5},distance=..${r}]`);
  countSaid ||= out;
  const m = /(\d+)/.exec(out);
  return /passed/i.test(out) && m ? Number(m[1]) : 0;
}

/** A point on the platform (kept 2 inside its edges). */
function onPlatform(x: number, z: number): { x: number; y: number; z: number } {
  return { x: Math.max(X0 + 2, Math.min(X0 + W - 2, Math.round(x))), y: Y, z: Math.max(Z0 - D + 2, Math.min(Z0 + D - 2, Math.round(z))) };
}

interface Watch {
  stop(): void;
  died: () => boolean;
  lowest: () => number;
  hits: Record<string, number>;
  /** Hits after `mark()` (the second phase). */
  hitsAfter: Record<string, number>;
  mark(): void;
  hurts: string[];
  started: string[];
  /** The body's reflex events since the watch began ("name: detail"). */
  events: () => string[];
  /** Seconds from the watch's start to the outpost zone (this round's trace event), or null. */
  zoneAt: () => number | null;
  /** Samples within 48 of O, of all. */
  nearO: () => [number, number];
  track: string[];
}

/** Everything noted while the reflexes have the bot: hits by kind, health, reactions, where it was. */
function watch(origin: { x: number; y: number; z: number }): Watch {
  const bot = arena.bot;
  let died = false;
  let lowest = bot.health;
  let marked = false;
  const hits: Record<string, number> = {};
  const hitsAfter: Record<string, number> = {};
  const hurts: string[] = [];
  const started: string[] = [];
  const track: string[] = [];
  let near = 0;
  let all = 0;
  const t0 = Date.now();
  const o = new Vec3(origin.x, origin.y, origin.z);
  const onDeath = (): void => {
    died = true;
  };
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${((Date.now() - t0) / 1000).toFixed(0)} ${data.name}: ${String(data.why).slice(0, 140)}`);
  };
  const onDamage = (packet: { entityId: number; sourceCauseId: number; sourceDirectId: number }): void => {
    if (!bot.entity || packet.entityId !== bot.entity.id) return;
    const cause = bot.entities[packet.sourceCauseId - 1];
    const name = cause?.name ?? (packet.sourceCauseId > 0 ? "unknown" : "other");
    hits[name] = (hits[name] ?? 0) + 1;
    if (marked) hitsAfter[name] = (hitsAfter[name] ?? 0) + 1;
    const p = bot.entity.position;
    if (hurts.length < 120) hurts.push(`${((Date.now() - t0) / 1000).toFixed(0)}s ${name} at (${r1(p.x - o.x)},${r1(p.y - o.y)},${r1(p.z - o.z)}) h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
  };
  let zoneAt: number | null = null;
  const onZone = (): void => {
    zoneAt ??= Math.round((Date.now() - t0) / 1000);
  };
  const cursor = arena.body.events.cursor();
  bot.once("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("outpost_zone" as never, onZone as never);
  bot._client.on("damage_event", onDamage);
  const timer = setInterval(() => {
    if (!bot.entity) return;
    lowest = Math.min(lowest, bot.health);
    const p = bot.entity.position;
    if (marked) {
      all += 1;
      if (Math.hypot(p.x - (O.x + 0.5), p.z - (O.z + 0.5)) <= 48) near += 1;
    }
    if (track.length < 140 && (Date.now() - t0) % 4000 < 500) track.push(`${((Date.now() - t0) / 1000).toFixed(0)}s (${r1(p.x - o.x)},${r1(p.y - o.y)},${r1(p.z - o.z)}) h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
  }, 500);
  return {
    stop: () => {
      clearInterval(timer);
      bot.removeListener("death", onDeath);
      bot.removeListener("reaction_start" as never, onStart as never);
      bot.removeListener("outpost_zone" as never, onZone as never);
      bot._client.removeListener("damage_event", onDamage);
    },
    events: () => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : [])),
    zoneAt: () => zoneAt,
    died: () => died,
    lowest: () => (died ? 0 : r1(lowest)),
    hits,
    hitsAfter,
    mark: () => {
      marked = true;
    },
    hurts,
    started,
    nearO: () => [near, all],
    track
  };
}

/** The bot on the platform at `p`, the client with the blocks, in the gear, the reflexes on. */
async function onto(p: { x: number; y: number; z: number }, time: number): Promise<void> {
  const bot = arena.bot;
  await platform();
  await arena.cmd(`time set ${time}`);
  await arena.cmd("weather clear");
  await h.run(`tp ${bot.username} ${p.x + 0.5} ${p.y} ${p.z + 0.5} 90 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(p.x + 0.5, p.y, p.z + 0.5)) < 0.5 && bot.entity.onGround, "the bot on the platform", 15000);
  await eventually(() => h.nameAt(rel(10, 0, -1)) === "grass_block" && h.nameAt(rel(W - 50, 30, -1)) === "grass_block" && h.nameAt(rel(60, 0, -10)) === "stone", "the platform at the client", 20000);
  await killAll();
  await gear();
  await eventually(() => Math.abs(bot.time.timeOfDay - time) < 400, `the time ${time} at the client`, 5000);
  forgetCaution(bot);
  setPerception(bot, VANILLA);
}

interface ProgramLine {
  t: number;
  code: string;
  status: string;
  error?: string;
  value?: string;
  events: string[];
}

async function program(code: string, timeoutMs: number, t0: number): Promise<ProgramLine> {
  const r = await arena.body.runProgram(code, { timeoutMs });
  const events = r.events.flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  const err = r.error as { code?: string; message?: string } | undefined;
  return { t: Math.round((Date.now() - t0) / 1000), code: code.slice(0, 60), status: r.status, ...(err ? { error: `${err.code}: ${String(err.message).slice(0, 220)}` } : {}), ...(r.value !== undefined ? { value: JSON.stringify(r.value).slice(0, 400) } : {}), events };
}

before(async () => {
  arena = await openArena("OutpostBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  setPerception(arena.bot, OPEN);
  await clearPlatform().catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await arena.reset();
  forgetCaution(arena.bot);
  lookedOver(arena.bot, true);
  // This round's books (not on the line): forgotten between cases.
  const outpost = await import("./outpost").catch(() => null);
  outpost?.forgetOutposts(arena.bot);
  const night = await import("./nightBelow").catch(() => null);
  night?.noteNightFlights(arena.bot, []);
  for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity) delete arena.bot.entities[e.id];
});

describe("z1t-s2: a pillager outpost, gatherFood's legs into it, the night's flights by it (7q)", () => {
  test("outpost: pillagers met over and over at a spot with animals round it, gatherFood called again and again: kept clear of it, the animals away taken", { skip: !wanted("outpost"), timeout: 1_500_000 }, async (t) => {
    const failures: string[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
        await arena.reset();
        lookedOver(arena.bot, true);
        (await import("./outpost").catch(() => null))?.forgetOutposts(arena.bot);
      }
      const start = rel(62, 4);
      await onto(start, 1000);
      // The animals: by O (in sight from the start, 22 off), and 95 east of it (beyond sight from there).
      for (const [dx, dz] of [[-6, -8], [4, -10], [8, 6], [-4, 9], [10, -3], [-9, 2]]) await summon("chicken", rel(40 + dx, dz), PLAIN);
      for (const [dx, dz] of [[-10, 5], [6, 10], [2, -12]]) await summon("cow", rel(40 + dx, dz), PLAIN);
      for (const [dx, dz] of [[-6, -8], [4, -10], [8, 6], [-4, 9]]) await summon("chicken", rel(135 + dx, dz), PLAIN);
      for (const [dx, dz] of [[-10, 5], [6, 10], [2, -12], [-3, -2]]) await summon("cow", rel(135 + dx, dz), PLAIN);
      const nearBefore = (await countNear("chicken", O, 40)) + (await countNear("cow", O, 40));
      const farBefore = (await countNear("chicken", FAR, 40)) + (await countNear("cow", FAR, 40));
      const w = watch(O);
      const t0 = Date.now();
      const lines: ProgramLine[] = [];
      let nearAtMark = 0;
      let waves = 0;
      let waving = true;
      // The outpost: two at O at once, two more 35 s later, then two every 30 s while fewer than 6 are about it.
      const wave = async (): Promise<void> => {
        // Every pillager on the platform counts (those that came out after the bot too).
        if ((await countNear("pillager", O, 220)) >= 6) return;
        waves += 1;
        await summon("pillager", rel(40 + (waves % 3) - 1, -2 + (waves % 2) * 4), CROSSBOW);
        await summon("pillager", rel(38 - (waves % 2) * 3, 3 - (waves % 3)), CROSSBOW);
      };
      const waver = (async () => {
        await wave();
        await sleep(35_000);
        while (waving) {
          await wave();
          for (let s = 0; s < 30 && waving; s++) await sleep(1000);
        }
      })();
      try {
        arena.body.reflexes.start();
        // The first meetings: the reflexes alone, as at 25 to 27 min (the chicken watcher may take some by O meanwhile).
        await sleep(40_000);
        w.mark();
        nearAtMark = (await countNear("chicken", O, 40)) + (await countNear("cow", O, 40));
        // Then the model's calls, again after each stop, for four minutes.
        while (Date.now() - t0 < 280_000 && !w.died()) {
          const line = await program("return await mc.gatherFood({meals:16,maxSeconds:120});", 150_000, t0);
          lines.push(line);
          if (w.died()) break;
          if (line.status === "ok" && /"stoppedBecause":"target"/.test(line.value ?? "")) break;
          await sleep(1500);
        }
      } finally {
        waving = false;
        await waver.catch(() => undefined);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        w.stop();
      }
      const nearAfter = (await countNear("chicken", O, 40)) + (await countNear("cow", O, 40));
      const farAfter = (await countNear("chicken", FAR, 40)) + (await countNear("cow", FAR, 40));
      const [near, all] = w.nearO();
      const pillagerHits = w.hitsAfter.pillager ?? 0;
      const told = w.events().filter((e) => /^outpost: /.test(e));
      t.diagnostic(`OUTPOST rep ${rep + 1}: ${w.died() ? "DEAD" : `alive, lowest ${w.lowest()}`}; hits ${JSON.stringify(w.hits)}, after the first meetings ${JSON.stringify(w.hitsAfter)}; within 48 of O ${near}/${all} samples; animals by O ${nearBefore}, ${nearAtMark} after the first meetings, ${nearAfter} at the end; away ${farBefore} to ${farAfter}; waves ${waves}; told ${told.length}, the zone at ${w.zoneAt() ?? "never"} s; the count said "${countSaid.slice(0, 60)}"`);
      t.diagnostic(`OUTPOST rep ${rep + 1} told: ${told.map((e) => e.slice(0, 400)).join(" | ")}`);
      t.diagnostic(`OUTPOST rep ${rep + 1} programs: ${lines.map((l) => `${l.t}s ${l.status}${l.error ? ` ${l.error}` : ""} ${l.value ?? ""}`).join(" || ")}`);
      t.diagnostic(`OUTPOST rep ${rep + 1} started: ${w.started.join(" | ")}`);
      t.diagnostic(`OUTPOST rep ${rep + 1} hurts: ${w.hurts.join("; ")}`);
      t.diagnostic(`OUTPOST rep ${rep + 1} track: ${w.track.join("; ")}`);
      const check = (ok: boolean, what: string): void => {
        if (!ok) failures.push(`rep ${rep + 1}: ${what}`);
      };
      check(!w.died(), `dead: ${w.hurts.slice(-8).join("; ")}`);
      check(told.length >= 1, "the model not told of the outpost");
      check(nearAfter >= nearAtMark - 1, `the outpost's animals taken once it was known (${nearAtMark} to ${nearAfter})`);
      check(farAfter < farBefore, `the animals away not taken (${farBefore} to ${farAfter})`);
      check(near <= all * 0.15, `not kept clear of it (${near}/${all} samples within 48)`);
      check(w.lowest() >= 4, `lowest ${w.lowest()} (pillager hits after the first meetings: ${pillagerHits})`);
    }
    t.diagnostic(`SUMMARY outpost: ${failures.length ? failures.join(" | ") : `all ${REPS} reps well`}`);
    assert.deepEqual(failures, []);
  });

  test("night: zombies, skeletons, spiders and pillagers coming in waves at night at the surface, the model walking back: the way below, alive", { skip: !wanted("night"), timeout: 1_500_000 }, async (t) => {
    const failures: string[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
        await arena.reset();
        (await import("./nightBelow").catch(() => null))?.noteNightFlights(arena.bot, []);
      }
      const spot = rel(100, 0);
      await onto(spot, 14000);
      const bot = arena.bot;
      // The night case alone: the outpost's zone (the first case's) kept off, so the model's walk back is not refused.
      const outpost = await import("./outpost").catch(() => null);
      const w = watch(spot);
      w.mark();
      const t0 = Date.now();
      const lines: ProgramLine[] = [];
      let waving = true;
      let waves = 0;
      const ring = (k: number, r: number): { x: number; y: number; z: number } => {
        const p = bot.entity.position;
        const a = (k * 137.5 * Math.PI) / 180;
        return onPlatform(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r);
      };
      const waver = (async () => {
        while (waving) {
          waves += 1;
          const s = bot.entity.position;
          const at = { x: Math.floor(s.x), y: Y, z: Math.floor(s.z) };
          if ((await countNear("zombie", at, 64)) < 8) {
            await summon("zombie", ring(waves * 3, 18), PLAIN);
            await summon("zombie", ring(waves * 3 + 1, 19), PLAIN);
          }
          if ((await countNear("skeleton", at, 64)) < 4) await summon("skeleton", ring(waves * 3 + 2, 20), BOW);
          if (waves % 2 === 0 && (await countNear("pillager", at, 64)) < 3) await summon("pillager", ring(waves * 5, 22), CROSSBOW);
          if (waves % 3 === 0) await summon("spider", ring(waves * 7, 18), PLAIN);
          for (let k = 0; k < 20 && waving; k++) {
            outpost?.forgetOutposts(bot);
            await sleep(1000);
          }
        }
      })();
      let below = false;
      let rot = 0;
      try {
        arena.body.reflexes.start();
        await sleep(3000);
        while (Date.now() - t0 < 270_000 && !w.died()) {
          // The model: back to its smoker, at the nearest, a wait, as z1t-s2's; once the body went below, mining on there.
          const code = below
            ? rot++ % 3 === 0
              ? "const y=Math.floor(mc.observe().position.y); const r=await mc.digDown(y-3,{maxSteps:4}); await mc.wait(8000); return r;"
              : "await mc.wait(15000); return mc.observe().position;"
            : [
                `await mc.goTo({x:${spot.x},z:${spot.z}},{timeoutMs:25000}); return mc.observe().position;`,
                "const e=mc.nearbyEntities({maxDistance:16,kind:'hostile'}); if(e.length) return await mc.attack(e[0].id,{timeoutMs:20000}); return 'none';",
                "await mc.wait(3000); return mc.observe().position;"
              ][rot++ % 3];
          const line = await program(code, 60_000, t0);
          lines.push(line);
          // As the brain reads them: every event since the last result (a reaction that cut a program ends after it).
          if (w.events().some((e) => /^go_below: .*below ground now/.test(e))) below = true;
          await sleep(1000);
        }
      } finally {
        waving = false;
        await waver.catch(() => undefined);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        w.stop();
      }
      const flights = w.started.filter((s) => /^\d+ (flee|flee_group):/.test(s)).length;
      const ways = w.events().filter((e) => /^go_below: /.test(e));
      const p = bot.entity.position;
      t.diagnostic(`NIGHT rep ${rep + 1}: ${w.died() ? "DEAD" : `alive, lowest ${w.lowest()}`}; hits ${JSON.stringify(w.hits)}; flights ${flights}; go_below ${ways.length}; below ${below}; end (${r1(p.x - spot.x)}, ${r1(p.y - spot.y)}, ${r1(p.z - spot.z)}); waves ${waves}`);
      t.diagnostic(`NIGHT rep ${rep + 1} go_below: ${ways.map((e) => e.slice(0, 600)).join(" | ")}`);
      t.diagnostic(`NIGHT rep ${rep + 1} programs: ${lines.map((l) => `${l.t}s ${l.code.slice(0, 30)} ${l.status}${l.error ? ` ${l.error}` : ""}`).join(" || ")}`);
      t.diagnostic(`NIGHT rep ${rep + 1} started: ${w.started.join(" | ")}`);
      t.diagnostic(`NIGHT rep ${rep + 1} hurts: ${w.hurts.join("; ")}`);
      t.diagnostic(`NIGHT rep ${rep + 1} track: ${w.track.join("; ")}`);
      const check = (ok: boolean, what: string): void => {
        if (!ok) failures.push(`rep ${rep + 1}: ${what}`);
      };
      check(!w.died(), `dead: ${w.hurts.slice(-8).join("; ")}`);
      check(below, `the body did not go below: ${ways.join(" | ").slice(0, 600)}`);
      check(w.lowest() >= 6, `lowest ${w.lowest()}`);
    }
    t.diagnostic(`SUMMARY night: ${failures.length ? failures.join(" | ") : `all ${REPS} reps well`}`);
    assert.deepEqual(failures, []);
  });
});
