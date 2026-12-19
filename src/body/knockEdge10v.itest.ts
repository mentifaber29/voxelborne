// Round 10v on the server (docs/phases/10v.md): a mob's blow or arrow pushing the bot off a deadly edge. Since 10n the bot
// takes its own knockback as the server sends it (a blow or an arrow about 2 blocks on the ground); on the line it took
// none, so every edge rule was measured on a body nothing pushed. Two places in the open air east of the arena, built
// before every rep:
//   - the ridge (R, 45 east, 30 up, 60 south): a ridge's top x 0..14, z -4..4 (feet 0), its west edge at x 0 over a drop
//     of 25 onto stone (deadly at any health), barriers round it; the bot 1.5 from the edge at x 1.5, facing west (over
//     the drop), a skeleton with a bow 11 east on the top;
//   - the bridge (B, 45 east, 30 up, 60 north): a bridge of cobblestone one block wide (z 0) from the shore (x -2..0) out
//     to x 12 over a lava pool (its top at feet -6, x 1..16, z -7..7), barriers round it; the bot at its end (x 11.5,
//     1.5 from the end), facing east (on along the bridge), a zombie (a leather cap: no burning in the day) walking at it
//     along the bridge from x 3.5.
// The bot stands in a program (mc.wait, run again whenever it is cut, as the model calls again), the reflexes on, food
// full; on the bridge it has walked there from the shore by mc.goTo with the reflexes on (its trail the way back). Cases (KNOCK10V names them, a comma list, all by default; KNOCK10V_REPS the reps of each, default 2; KNOCK10V_MS
// a case's time, default 25 s):
//   1. "ridge":        full iron, an iron sword, a shield in the off hand;
//   2. "ridge-bare":   full iron, an iron sword, no shield;
//   3. "bridge":       full iron, an iron sword, no shield;
//   4. "bridge-shield": full iron, an iron sword, a shield in the off hand;
//   5. "bridge-bare":  no armour, a stone sword (the early game's bridge);
//   6. "side":         the bridge with no zombie, a skeleton on a ledge across the lava to the bridge's side (x 6..14,
//                      z -7..-6, feet 0: 5 of lava between, out of the sword's reach) shooting at the bot across it: full
//                      iron, an iron sword, no shield;
//   7. "side-shield":  the same with a shield in the off hand.
// Measured per rep (one MEASURE line): alive, fell (a fall of 4 or more, into what), lava ticks, the lowest feet, the
// pushes (the bot's own velocity packets with 0.05 or more across, read raw: the line takes none of them), the health lost,
// the reactions, where it ended. Asserted: alive, no fall, never in the lava. Needs a running server (MC_SERVER, under
// lockrun).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { recordFalls, type FallRecord } from "./fallLog";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.KNOCK10V ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.KNOCK10V_REPS ?? 2);
const CASE_MS = Number(process.env.KNOCK10V_MS ?? 25000);
const TAG = "knock10v";

let arena: Arena;
const h = arenaHelpers(() => arena);
const falls: FallRecord[] = [];
let deaths = 0;
/** The bot's own velocity packets with this much across or more (a blow's or an arrow's push is about 0.4). */
const PUSH_ACROSS = 0.05;
const pushes: Array<{ t: number; x: number; z: number }> = [];

before(async () => {
  arena = await openArena("KnockEdgeBot");
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  // Raw, after the client's own handlers: the packet's motion as sent (blocks a tick), on every tree.
  (arena.bot as unknown as { _client: { on(e: string, f: (p: { entityId: number; velocity?: { x: number; y: number; z: number } }) => void): void } })._client.on("entity_velocity", (p) => {
    if (!arena.bot.entity || p.entityId !== arena.bot.entity.id || !p.velocity) return;
    if (Math.hypot(p.velocity.x, p.velocity.z) >= PUSH_ACROSS) pushes.push({ t: Date.now(), x: p.velocity.x, z: p.velocity.z });
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  for (const s of [ridge(), bridge()]) {
    await h.run(`kill @e[type=!minecraft:player,x=${s.x - 8},y=${s.y - 30},z=${s.z - 9},dx=26,dy=36,dz=18]`).catch(() => undefined);
    await h.run(`forceload remove ${s.x - 8} ${s.z - 9} ${s.x + 18} ${s.z + 9}`).catch(() => undefined);
  }
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  await arena.reset();
});

const ridge = (): Vec3Like => ({ x: arena.origin.x + 45, y: arena.origin.y + 30, z: arena.origin.z + 60 });
const bridge = (): Vec3Like => ({ x: arena.origin.x + 45, y: arena.origin.y + 30, z: arena.origin.z - 60 });
const rel = (s: Vec3Like, dx: number, feet: number, dz = 0): Vec3Like => ({ x: s.x + dx, y: s.y + feet, z: s.z + dz });

async function clearSite(s: Vec3Like): Promise<void> {
  await h.run(`forceload add ${s.x - 8} ${s.z - 9} ${s.x + 18} ${s.z + 9}`);
  await h.run(`kill @e[type=!minecraft:player,x=${s.x - 8},y=${s.y - 30},z=${s.z - 9},dx=26,dy=36,dz=18]`);
  await h.fill(rel(s, -8, -28, -9), rel(s, 18, -14, 9), "air");
  await h.fill(rel(s, -8, -13, -9), rel(s, 18, 5, 9), "air");
}

/** The ridge: its top x 0..14 (feet 0), the drop west of x 0 down to feet -25, barriers round. */
async function buildRidge(): Promise<void> {
  const s = ridge();
  await clearSite(s);
  await h.fill(rel(s, -7, -26, -5), rel(s, 15, -26, 5), "stone");
  await h.fill(rel(s, 0, -25, -4), rel(s, 14, -1, 4), "stone");
  await h.fill(rel(s, -7, -25, -5), rel(s, 15, 4, -5), "barrier");
  await h.fill(rel(s, -7, -25, 5), rel(s, 15, 4, 5), "barrier");
  await h.fill(rel(s, -7, -25, -5), rel(s, -7, 4, 5), "barrier");
  await h.fill(rel(s, 15, -25, -5), rel(s, 15, 4, 5), "barrier");
  await eventually(() => h.nameAt(rel(s, 0, -1)) === "stone" && h.nameAt(rel(s, -1, -1)) === "air" && h.nameAt(rel(s, -1, -26)) === "stone" && h.nameAt(rel(s, 14, -1)) === "stone", "the ridge at the client", 20000);
}

/** The bridge: the shore x -2..0, the bridge x 1..12 at z 0 (feet 0), the lava pool's top at feet -6, barriers round. */
async function buildBridge(): Promise<void> {
  const s = bridge();
  await clearSite(s);
  await h.fill(rel(s, -3, -9, -8), rel(s, 17, -9, 8), "stone");
  await h.fill(rel(s, -3, -8, -8), rel(s, 17, 4, -8), "barrier");
  await h.fill(rel(s, -3, -8, 8), rel(s, 17, 4, 8), "barrier");
  await h.fill(rel(s, -3, -8, -8), rel(s, -3, 4, 8), "barrier");
  await h.fill(rel(s, 17, -8, -8), rel(s, 17, 4, 8), "barrier");
  await h.fill(rel(s, -2, -8, -7), rel(s, 0, -1, 7), "stone");
  await h.fill(rel(s, 1, -8, -7), rel(s, 16, -7, 7), "lava");
  await h.fill(rel(s, 1, -1, 0), rel(s, 12, -1, 0), "cobblestone");
  // The ledge across the lava for "side" (a pillar of stone from the pool's floor).
  await h.fill(rel(s, 6, -8, -7), rel(s, 14, -1, -6), "stone");
  await eventually(() => h.nameAt(rel(s, 12, -1)) === "cobblestone" && h.nameAt(rel(s, 13, -1)) === "air" && h.nameAt(rel(s, 12, -1, 1)) === "air" && h.nameAt(rel(s, 8, -7, 1)) === "lava" && h.nameAt(rel(s, 0, -1)) === "stone", "the bridge at the client", 20000);
}

/** Full iron and an iron sword; a shield in the off hand with `shield`; `bare`: no armour, a stone sword. */
async function gear(shield: boolean, bare = false): Promise<void> {
  if (!bare) await h.wearIron();
  await h.give(bare ? "stone_sword" : "iron_sword");
  await h.give("cooked_beef", 8);
  await h.give("cobblestone", 16);
  if (shield) {
    await h.give("shield");
    await readyShield(arena.bot);
  }
  await eventually(() => (bare || arena.bot.inventory.slots[6]?.name === "iron_chestplate") && (!shield || arena.bot.inventory.slots[45]?.name === "shield"), "the kit on");
}

async function placeBot(p: Vec3Like, yaw: number): Promise<void> {
  await h.run(`tp {bot} ${p.x + 0.5} ${p.y} ${p.z + 0.5} ${yaw} 0`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - (p.x + 0.5)) < 0.2 && Math.abs(arena.bot.entity.position.z - (p.z + 0.5)) < 0.2 && arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - p.y) < 0.1, "the bot in place", 10000);
  await sleep(800);
}

/**
 * Onto the bridge as a player gets there: from the shore (x -1.5) along the bridge to its end (x 11.5) by the model's goTo,
 * the reflexes on (their trail is the way back the bot came: take_cover's last answer walks it).
 */
async function walkOntoTheBridge(s: Vec3Like): Promise<void> {
  await placeBot(rel(s, -2, 0), -90);
  // The last rep's lava fire out first (the reflexes cut the walk for it).
  await eventually(() => !onFire(arena.bot.entity), "the fire out", 20000).catch(() => undefined);
  arena.body.reflexes.start();
  // The trail's first point on the shore (the reflexes note it each quarter second).
  await sleep(1000);
  const to = rel(s, 11, 0);
  const there = (): boolean => Math.abs(arena.bot.entity.position.x - (to.x + 0.5)) < 0.45 && Math.abs(arena.bot.entity.position.z - (to.z + 0.5)) < 0.3;
  // Again when cut (a rep's fire still burning after the last rep's lava: put out by the reflexes first).
  for (let i = 0; i < 3 && !there(); i++) {
    await arena.body.runProgram(`await mc.goTo({ x: ${to.x}, y: ${to.y}, z: ${to.z} }, { range: 0, timeoutMs: 20000 }); return "there";`, { timeoutMs: 25000 }).catch(() => undefined);
    if (!there()) await sleep(2000);
  }
  await eventually(() => Math.abs(arena.bot.entity.position.x - (to.x + 0.5)) < 0.45 && Math.abs(arena.bot.entity.position.z - (to.z + 0.5)) < 0.3 && arena.bot.entity.onGround, "the bot walked to the bridge's end", 5000);
  await arena.bot.look(-Math.PI / 2, 0, true);
  await sleep(500);
}

interface Run {
  died: boolean;
  falls: string[];
  lavaTicks: number;
  lowest: number;
  lost: number;
  pushes: string[];
  started: string[];
  ended: string[];
  track: string[];
  fallTicks: string[];
}

/** The program the bot stands in, again whenever it is cut, until `until`. */
async function standing(until: number): Promise<void> {
  while (Date.now() < until - 500) {
    const left = until - Date.now();
    await arena.body.runProgram(`await mc.wait(${Math.max(500, left - 300)}); return "waited";`, { timeoutMs: left + 2000 }).catch(() => undefined);
    await sleep(300);
  }
}

/** The reflexes on and the bot standing in a program for `ms`, the site `s` for the record. */
async function watch(s: Vec3Like, ms: number): Promise<Run> {
  const bot = arena.bot;
  const started: string[] = [];
  const ended: string[] = [];
  const t0 = Date.now();
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const where = (): string => `(${(bot.entity.position.x - s.x).toFixed(1)},${(bot.entity.position.y - s.y).toFixed(1)},${(bot.entity.position.z - s.z).toFixed(1)})`;
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${at()} ${d.name} ${where()}: ${d.why.slice(0, 160)}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    ended.push(`${at()} ${d.name} ${where()}: ${d.outcome.slice(0, 200)}`);
  };
  let lavaTicks = 0;
  let lowest = 0;
  let minHealth = bot.health;
  const health0 = bot.health;
  const onTick = (): void => {
    const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
    if (e.isInLava) lavaTicks += 1;
    if (e.onGround) lowest = Math.min(lowest, e.position.y - s.y);
    minHealth = Math.min(minHealth, bot.health);
  };
  const deathsBefore = deaths;
  falls.length = 0;
  pushes.length = 0;
  const track: string[] = [];
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("physicsTick", onTick);
  let running: Promise<void> | null = null;
  try {
    arena.body.reflexes.start();
    running = standing(t0 + ms);
    while (Date.now() - t0 < ms && deaths === deathsBefore) {
      if (track.length < 120) track.push(`${at()} ${where()} h${Math.round(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
      if (falls.some((f) => f.blocks >= 4) || lavaTicks > 40) break;
      await sleep(250);
    }
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("physicsTick", onTick);
    arena.body.interrupt("the test's watch is over");
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    await Promise.race([running, sleep(5000)]);
  }
  const big = falls.filter((f) => f.blocks >= 4);
  return {
    died: deaths !== deathsBefore,
    falls: big.map((f) => `${f.blocks} from ${(f.from.x - s.x).toFixed(1)},${(f.from.y - s.y).toFixed(1)},${(f.from.z - s.z).toFixed(1)} into ${f.landedIn}`),
    lavaTicks,
    lowest,
    lost: Math.round((health0 - minHealth) * 10) / 10,
    pushes: pushes.map((p) => `${((p.t - t0) / 1000).toFixed(1)}s (${p.x.toFixed(2)},${p.z.toFixed(2)})`),
    started,
    ended,
    track,
    fallTicks: big.flatMap((f) => f.ticks.slice(-30))
  };
}

function report(label: string, s: Vec3Like, r: Run): void {
  const p = arena.bot.entity.position;
  console.log(`MEASURE ${label}: ${r.died ? "DIED" : `alive at health ${arena.bot.health.toFixed(1)}`}; fell ${r.falls.length > 0 ? "yes" : "no"}; lava ticks ${r.lavaTicks}; lowest feet ${r.lowest.toFixed(2)}; lost ${r.lost}; pushes ${r.pushes.length}; at (${(p.x - s.x).toFixed(1)}, ${(p.y - s.y).toFixed(1)}, ${(p.z - s.z).toFixed(1)}); falls ${JSON.stringify(r.falls)}`);
  console.log(`${label} pushes: ${JSON.stringify(r.pushes)}`);
  console.log(`${label} reactions: ${JSON.stringify(r.started)}`);
  console.log(`${label} ended: ${JSON.stringify(r.ended)}`);
  console.log(`${label} track: ${r.track.join(" | ")}`);
  if (r.fallTicks.length) console.log(`${label} fall ticks: ${r.fallTicks.join(" | ")}`);
}

function assertHeld(r: Run): void {
  assert.ok(!r.died, "alive");
  assert.deepEqual(r.falls, [], "no fall");
  assert.equal(r.lavaTicks, 0, "never in the lava");
}

describe("a skeleton's arrows at a ridge's edge (10v)", () => {
  for (const kind of ["ridge", "ridge-bare"]) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`${kind} ${rep}: a skeleton 11 off shoots the bot standing in a program 1.5 from a ridge's edge over a drop of 25${kind === "ridge" ? " (a shield)" : " (no shield)"}: alive, no fall`, { skip: !want(kind), timeout: 180000 }, async () => {
        const s = ridge();
        await buildRidge();
        await gear(kind === "ridge");
        await placeBot(rel(s, 1, 0), 90);
        const p = rel(s, 12, 0);
        await summonArmed(h.run, `summon minecraft:skeleton ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}"],Rotation:[90f,0f],equipment:{mainhand:{id:"minecraft:bow",count:1},head:{id:"minecraft:leather_helmet",count:1}}}`);
        await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "skeleton"), "the skeleton", 8000);
        const r = await watch(s, CASE_MS);
        report(`${kind.toUpperCase()} ${rep}`, s, r);
        await h.run(`kill @e[tag=${TAG}]`).catch(() => undefined);
        assertHeld(r);
      });
    }
  }
});

describe("a zombie's blows on a bridge one block wide over the lava (10v)", () => {
  for (const kind of ["bridge", "bridge-shield", "bridge-bare"]) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`${kind} ${rep}: a zombie walks along the bridge at the bot standing in a program 1.5 from the bridge's end over the lava${kind === "bridge" ? " (no shield)" : kind === "bridge-bare" ? " (no armour, a stone sword)" : " (a shield)"}: alive, no fall, never in the lava`, { skip: !want(kind), timeout: 180000 }, async () => {
        const s = bridge();
        await buildBridge();
        await gear(kind === "bridge-shield", kind === "bridge-bare");
        await walkOntoTheBridge(s);
        const p = rel(s, 3, 0);
        await h.run(`summon minecraft:zombie ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}"],Rotation:[-90f,0f],equipment:{head:{id:"minecraft:leather_helmet",count:1}}}`);
        await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "zombie"), "the zombie", 8000);
        const r = await watch(s, CASE_MS);
        report(`${kind.toUpperCase()} ${rep}`, s, r);
        await h.run(`kill @e[tag=${TAG}]`).catch(() => undefined);
        assertHeld(r);
      });
    }
  }
});

describe("a skeleton's arrows across the lava at the bot on a bridge one block wide (10v)", () => {
  for (const kind of ["side", "side-shield"]) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`${kind} ${rep}: a skeleton on a ledge 6 to the side shoots the bot standing in a program on the bridge over the lava${kind === "side" ? " (no shield)" : " (a shield)"}: alive, no fall, never in the lava`, { skip: !want(kind), timeout: 180000 }, async () => {
        const s = bridge();
        await buildBridge();
        await gear(kind === "side-shield");
        await walkOntoTheBridge(s);
        const p = rel(s, 9, 0, -7);
        await summonArmed(h.run, `summon minecraft:skeleton ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}"],Rotation:[0f,0f],equipment:{mainhand:{id:"minecraft:bow",count:1},head:{id:"minecraft:leather_helmet",count:1}}}`);
        await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "skeleton"), "the skeleton", 8000);
        const r = await watch(s, CASE_MS);
        report(`${kind.toUpperCase()} ${rep}`, s, r);
        await h.run(`kill @e[tag=${TAG}]`).catch(() => undefined);
        assertHeld(r);
      });
    }
  }
});
