// Round 9m on the server: the death of z9g-s6 (2026-11-24, 125.35 min, server 6, the line e181d7a, "slain by Zombie" at
// (10242, 63, 6097)). Full iron, a shield in the off hand and 2 more, an iron sword, 18 meals, at night at the surface by
// its cast portal site. The defend against a zombie stopped at health 11; the low-health flight ("health 11/20 with zombie
// 0.8 blocks away") ran 21 blocks north from (10240.6, 64, 6119.8) and ended, no hostile within 14; its rest (recover)
// went to eat and waited for the hand, which the program's digDown had held since 88.37 min (a dig that made a pickaxe
// inside the hand's hold: the craft waited for the same hand). A zombie hit the standing bot 10 times in 14 s, 10.2 to
// 0.1, the shield down, no other reflex; the flight "did not end ... (an await in it ignored the abort)" only after the
// death. The place is the fixture 9m-z9g-flight, read from server 6's region files (saved at the bot's
// disconnect) and laid in place again (server 6's world is the run's own).
//
// The run's kit at 124.92 (its "Tool wear" and inventory, the spoil left out), vanilla perception, health 11.3, food 17,
// at night, easy. The "model" waits (mc.wait). Cases (HANG9M names them, default "spot,jam,goal,fence,hang"; HANG9M_REPS
// the reps, default 3; HANG9M_MS a case's time, default 30 s):
//  1. "spot": the bot where the run's flight began, the mobs of the model's view then (zombies 0.8, 2.8 and 7.4 off, a
//     creeper 14 off: "4 hostiles near", so the flight at 11.3), the hand free.
//  2. "jam": the same with the hand held for good by another holder from the start (the run's digDown), let go at the
//     case's end: the run's own state.
//  3. "goal": as "spot", and a second zombie summoned at the flight's goal cell as soon as the flight picks it.
//  4. "fence": a pen of fences round the bot (one cell of room on each side), a zombie in it with the bot and one outside
//     it: no leg gets anywhere (the line's flight began every second and ended 0.2 s later, "4 legs unreachable").
//  5. "hang" (the fix only: reflexes.ts flightHangKnobs): as "spot", the flight's first leg to its refuge hangs, its
//     await not ending and its abort ignored, until the rep's end lets it go (releaseHungLegs).
// Measured per rep: alive, the lowest health, the seconds the bot stood (moved under 0.5 in 2 s) with a mob's hit in the
// last 1.2 s, the mobs' hits, those taken standing (moved under 0.5 in the second before), the watch's cuts (the
// hurt_standing event), the reactions. Asserted on the fix: alive in every rep of every case, and no stretch of more than
// 3 s standing while hit.
// HANG9M_LOG a file for the tick log.
// Run with: npx tsx tools/coordinator/lockrun.ts 6 "9m hang" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/flightHang9m.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { forgetSpawners } from "./spawners";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.HANG9M ?? "spot,jam,goal,fence,hang").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.HANG9M_REPS ?? 3);
const CASE_MS = Number(process.env.HANG9M_MS ?? 30_000);
const LOG = process.env.HANG9M_LOG ?? "";
const SITE = "9m-z9g-flight";
const TAG = "m9";

let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

/** The bot as the run's low-health flight began (124.997 to 125.005: the zombie's 4th hit, the flight). */
const START = { x: 10240.6, y: 64, z: 6119.8 };
type Mob = [string, P];
/**
 * The model's view at 125.005 (the flight's start, "4 hostiles near"): zombie #20618 0.8 off in the cast pit's dip, #20576
 * 2.8 off (the one that killed the bot), #20568 7.4 off to the south, creeper #20619 14 off to the south (set a block east
 * of the run's, off a spruce's trunk).
 */
const AT_FLIGHT: Mob[] = [
  ["zombie", { x: 10241.3, y: 63, z: 6119.5 }],
  ["zombie", { x: 10237.9, y: 64, z: 6119.4 }],
  ["zombie", { x: 10242, y: 65, z: 6127 }],
  ["creeper", { x: 10239.5, y: 65, z: 6133.5 }]
];
/** The fence's pen: west of the cast site on level grass (y 63), the bot in its middle, one cell of room each side. */
const PEN = { x: 10237, y: 64, z: 6124 };

before(async () => {
  arena = await openArena("Hang9m");
  await arena.cmd("difficulty easy");
});

after(async () => {
  await releaseHung();
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await unloadSite(ow, readSite(SITE)).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(300);
  await arena.reset();
  walledCells(arena.bot).length = 0;
  placedBlocks(arena.bot).length = 0;
  forgetCaution(arena.bot);
  forgetSpawners(arena.bot);
  for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity) delete arena.bot.entities[e.id];
});

/** Every mob and item of the box but the round's own (the forest at night spawns its own). */
async function clearStrays(): Promise<void> {
  const K = readSite(SITE).kept;
  await ow(`kill @e[type=!minecraft:player,tag=!${TAG},x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}]`).catch(() => undefined);
}

/** The place laid in place (the bot waits over it meanwhile), at night, the bot at `at`. */
async function layPlace(at: P, fence: boolean): Promise<void> {
  const bot = arena.bot;
  const site = readSite(SITE);
  const K = site.kept;
  await ow(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await arena.cmd("effect give {bot} minecraft:resistance 90 4 true");
  // Over the place on a barrier above the box while it is laid (the place is the surface: no standing in it meanwhile).
  const wait = { x: Math.floor(at.x), y: K.y1 + 5, z: Math.floor(at.z) };
  await ow(`setblock ${wait.x} ${wait.y} ${wait.z} minecraft:barrier`);
  await ow(`tp ${bot.username} ${wait.x + 0.5} ${wait.y + 1} ${wait.z + 0.5}`);
  await eventually(() => Math.abs(bot.entity.position.x - at.x) < 1 && !!bot.blockAt(new Vec3(Math.floor(at.x), Math.floor(at.y) - 1, Math.floor(at.z))), "the bot over the place, its chunks in", 30000);
  await sleep(1000);
  await laySite(ow, site);
  if (fence) {
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (Math.abs(dx) === 2 || Math.abs(dz) === 2) await ow(`setblock ${PEN.x + dx} ${PEN.y} ${PEN.z + dz} minecraft:oak_fence`);
  }
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await clearStrays();
  await arena.cmd("time set 17700");
  await arena.cmd("weather clear");
  await ow(`tp ${bot.username} ${at.x} ${at.y} ${at.z} 90 10`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  await ow(`setblock ${wait.x} ${wait.y} ${wait.z} minecraft:air`);
  await clearStrays();
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** The run's kit at 124.92 (its "Tool wear" and inventory; the spoil of stone kinds, dirt, clay and the like left out). */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  for (const [slot, item, left] of [["head", "iron_helmet", 164], ["chest", "iron_chestplate", 227], ["legs", "iron_leggings", 212], ["feet", "iron_boots", 182]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 324)}`);
  await arena.cmd(`give {bot} ${worn("iron_sword", 235)}`);
  for (let i = 0; i < 2; i++) await arena.cmd("give {bot} minecraft:shield");
  for (const [item, n] of [["cobblestone", 64], ["cobblestone", 64], ["cooked_beef", 9], ["cooked_mutton", 5], ["cooked_chicken", 4], ["sweet_berries", 13], ["golden_helmet", 1], ["water_bucket", 1], ["bucket", 2], ["spruce_door", 3], ["spruce_boat", 2], ["spruce_log", 7], ["spruce_planks", 2], ["flint_and_steel", 1], ["crafting_table", 1], ["gold_ingot", 1], ["black_wool", 2], ["stick", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.slots[8]?.name === "iron_boots" && bot.inventory.items().some((i) => i.name === "iron_sword") && bot.inventory.items().some((i) => i.name === "stick"), "the run's kit", 10000);
  const sword = bot.inventory.items().find((i) => i.name === "iron_sword");
  if (sword) await bot.equip(sword, "hand");
}

/** Health to `to` by magic (through the armour), food to 17 (no regeneration). */
async function hurtTo(to: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => bot.food <= 17, "food down to the run's 17", 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd(`damage {bot} ${20 - to} minecraft:magic`);
  await eventually(() => bot.health <= to + 0.3, `health ${to}`, 5000);
}

async function summonMob(type: string, p: P): Promise<void> {
  const extra = type === "zombie" ? ",IsBaby:0b" : "";
  const out = await summonArmed(ow, `summon minecraft:${type} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,CanPickUpLoot:0b${extra},Tags:["${TAG}"]}`);
  assert.match(out, /Summoned/, out);
}

const mobsSeen = (): Array<{ id: number; name: string; position: Vec3 }> =>
  Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && ["zombie", "creeper"].includes(e.name ?? "") && e.position && e.isValid !== false && (e as { health?: number }).health !== 0 && e.position.distanceTo(arena.bot.entity.position) <= 40) as Array<{ id: number; name: string; position: Vec3 }>;

// ---- the watch ----------------------------------------------------------------------------------------------

interface Watched {
  alive: boolean;
  lowest: number;
  /** Seconds the bot stood (moved under 0.5 in 2 s) with a mob's hit in the last 1.2 s. */
  standingHit: number;
  /** The longest such stretch, s. */
  longestStanding: number;
  /** The mobs' hits, and those taken standing (moved under 0.5 in the second before). */
  hits: number;
  stillHits: number;
  cuts: string[];
  started: string[];
  ended: string[];
  lines: string[];
  hurts: string[];
  track: string[];
  goal: string;
  end: Vec3;
}

async function watch(label: string, ms: number, onPlan?: (refuge: P) => void): Promise<Watched> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  const t0 = Date.now();
  const secs = (): number => r1((Date.now() - t0) / 1000);
  const started: string[] = [];
  const ended: string[] = [];
  const ticks: string[] = [];
  const cuts: string[] = [];
  const note = (line: string): void => {
    if (ticks.length < 8000) ticks.push(`${secs()} ${line}`);
  };
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${secs()} ${data.name} (h${r1(bot.health)}): ${String(data.why).slice(0, 220)}`);
    note(`REACTION ${data.name}: ${String(data.why).slice(0, 300)}`);
  };
  const onEnd = (data: { name: string; outcome: string }): void => {
    ended.push(`${secs()} ${data.name}: ${String(data.outcome).slice(0, 200)}`);
    note(`END ${data.name}: ${String(data.outcome).slice(0, 300)}`);
  };
  const onCut = (data: { name: string; why: string }): void => {
    cuts.push(`${secs()} ${data.name}: ${data.why}`);
    note(`CUT ${data.name}: ${data.why}`);
  };
  let goal = "";
  const onPlanEvent = (data: { open?: boolean; refuge?: P | null }): void => {
    note(`EVENT flight_plan ${JSON.stringify(data)}`);
    if (!goal && data?.refuge && onPlan) {
      goal = fmt(data.refuge);
      onPlan(data.refuge);
    }
  };
  const onDeath = (): void => {
    died = true;
  };
  const samples: Array<{ t: number; p: Vec3 }> = [];
  const movedIn = (now: number, window: number): number => {
    const last = samples[samples.length - 1];
    if (!last) return 0;
    let most = 0;
    for (const s of samples) if (now - s.t <= window) most = Math.max(most, s.p.distanceTo(last.p));
    return most;
  };
  const hurts: string[] = [];
  const hitTimes: number[] = [];
  let stillHits = 0;
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; cause: { name?: string } | null; health: number[]; reaction: string | null; at: number[]; shield?: string };
    const who = d.cause?.name ?? d.damage;
    const mob = d.damage === "mob_attack";
    const now = Date.now();
    if (mob) {
      hitTimes.push(now);
      if (movedIn(now, 1000) < 0.5) stillHits += 1;
    }
    const text = `${secs()}s ${who} ${d.health[0]}->${d.health[1]} at ${fmt({ x: d.at[0], y: d.at[1], z: d.at[2] })} ${d.reaction ?? "-"} shield ${d.shield ?? "?"}`;
    hurts.push(text);
    note(`HURT ${text}`);
  });
  let standingHit = 0;
  let stretch = 0;
  let longest = 0;
  let last = "";
  let n = 0;
  const onTick = (): void => {
    const p = bot.entity.position;
    if (!LOG) return;
    const c = bot.controlState;
    const keys = (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
    const pf = bot.pathfinder;
    const state = `${pf.isMoving() ? "M" : ""}${pf.isMining() ? "D" : ""}${bot.usingHeldItem ? "U" : ""}${bot.entity.onGround ? "g" : "a"}`;
    const line = `keys ${keys} ${state} held ${bot.heldItem?.name ?? "-"} ${arena.body.reflexes.reacting ?? "-"} hand ${arena.body.hand.locked ? "held" : "free"}`;
    if (line !== last || n % 10 === 0) note(`${fmt(p)} h${r1(bot.health)} ${line}; ${mobsSeen().map((e) => `${e.name} ${r1(e.position.distanceTo(p))}`).join(" ")}`);
    last = line;
    n += 1;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("hurt_standing" as never, onCut as never);
  bot.on("flight_plan" as never, onPlanEvent as never);
  bot.once("death", onDeath);
  bot.on("physicsTick", onTick);
  const cursor = arena.body.events.cursor();
  const track: string[] = [];
  let strays = 0;
  try {
    arena.body.reflexes.start();
    (arena.body.reflexes as unknown as { trail: unknown[] }).trail = [];
    const model = (async (): Promise<void> => {
      let k = 0;
      while (Date.now() - t0 < ms - 500 && !died && k++ < 40) await arena.body.runProgram("await mc.wait(5000); return mc.observe().position;", { timeoutMs: Math.max(1000, ms - (Date.now() - t0)) }).catch(() => undefined);
    })();
    let lastTrack = 0;
    while (Date.now() - t0 < ms && !died) {
      const now = Date.now();
      lowest = Math.min(lowest, bot.health);
      samples.push({ t: now, p: bot.entity.position.clone() });
      while (samples.length > 0 && now - samples[0].t > 3000) samples.shift();
      const standing = now - t0 >= 2000 && movedIn(now, 2000) < 0.5;
      const struck = hitTimes.some((t) => now - t <= 1200);
      if (standing && struck) {
        standingHit += 0.1;
        stretch += 0.1;
        longest = Math.max(longest, stretch);
      } else stretch = 0;
      if (now - lastTrack >= 1000 && track.length < 120) {
        lastTrack = now;
        const p = bot.entity.position;
        track.push(`${secs()}s ${fmt(p)} h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"} [${mobsSeen().map((e) => `${e.name[0]} ${r1(e.position.distanceTo(p))}`).join(" ")}]`);
        if (++strays % 2 === 0) void clearStrays();
      }
      await sleep(100);
    }
    arena.body.interrupt("the case's time is up");
    await Promise.race([model, sleep(3000)]);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("hurt_standing" as never, onCut as never);
    bot.removeListener("flight_plan" as never, onPlanEvent as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("physicsTick", onTick);
    stopHits(bot);
    arena.body.reflexes.stop();
    await Promise.race([arena.body.reflexes.settled(), sleep(5000)]);
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  if (LOG) fs.appendFileSync(LOG, `\n==== ${label} ====\n${started.join("\n")}\n-- ended\n${ended.join("\n")}\n-- lines\n${lines.join("\n")}\n-- ticks\n${ticks.join("\n")}\n`);
  return { alive: !died, lowest: died ? 0 : r1(lowest), standingHit: r1(standingHit), longestStanding: r1(longest), hits: hitTimes.length, stillHits, cuts, started, ended, lines, hurts, track, goal, end: bot.entity.position.clone() };
}

function report(t: { diagnostic(s: string): void }, label: string, o: Watched): void {
  t.diagnostic(`${label}: ${o.alive ? `alive, lowest ${o.lowest}` : "DEAD"}; ${o.hits} mob hits (${o.stillHits} standing); ${o.standingHit} s standing while hit (longest ${o.longestStanding} s); cuts ${o.cuts.join(" | ") || "none"}${o.goal ? `; the goal's zombie at ${o.goal}` : ""}; the bot at ${fmt(o.end)}`);
  t.diagnostic(`${label} started: ${o.started.join(" | ") || "none"}`);
  t.diagnostic(`${label} ended: ${o.ended.join(" | ") || "none"}`);
  t.diagnostic(`${label} hurts: ${o.hurts.join("; ") || "none"}`);
  t.diagnostic(`${label} track: ${o.track.join("; ")}`);
}

interface RepSpec {
  at: P;
  mobs: ReadonlyArray<Mob>;
  /** The hand held for good from the start (the run's digDown), let go at the end. */
  jam?: boolean;
  /** A second zombie at the flight's goal cell once picked. */
  goal?: boolean;
  fence?: boolean;
  /** The flight's legs that hang (reflexes.ts flightHangKnobs, the fix only). */
  hangLegs?: number;
}

/** reflexes.ts's test hook, where the tree has it (the fix; the line has none). */
async function hangKnobs(): Promise<{ legs: number } | null> {
  const mod = (await import("./reflexes")) as unknown as { flightHangKnobs?: { legs: number } };
  return mod.flightHangKnobs ?? null;
}

/**
 * The hook's hung legs let go (reflexes.ts releaseHungLegs, where the tree has it): a leg left hung keeps the leg's
 * watchers' timers (legWithSeal's lookout, cutForMeal's look, the flight's StallWatch) running, and the file's process
 * never ended after its last test (the coordinator's trial merge: 47 min, no summary).
 */
async function releaseHung(): Promise<void> {
  const mod = (await import("./reflexes")) as unknown as { releaseHungLegs?: () => void };
  mod.releaseHungLegs?.();
}

async function rep(label: string, spec: RepSpec, t: { diagnostic(s: string): void }): Promise<Watched> {
  const bot = arena.bot;
  await arena.reset();
  await layPlace(spec.at, !!spec.fence);
  await runKit();
  setPerception(bot, VANILLA);
  forgetCaution(bot);
  forgetSpawners(bot);
  await hurtTo(11.3);
  await ow(`tp ${bot.username} ${spec.at.x} ${spec.at.y} ${spec.at.z} 90 10`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(spec.at.x, spec.at.y, spec.at.z)) < 0.6, "the bot in its place again", 8000);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await clearStrays();
  let free: (() => void) | null = null;
  if (spec.jam) {
    // The run's digDown: the hand held by a holder that never lets go (until the case's end).
    void arena.body.hand.run(() => new Promise<void>((resolve) => (free = resolve)));
    await eventually(() => arena.body.hand.locked, "the hand held", 2000);
  }
  const knobs = spec.hangLegs ? await hangKnobs() : null;
  if (knobs) knobs.legs = spec.hangLegs ?? 0;
  for (const [type, p] of spec.mobs) await summonMob(type, p);
  await eventually(() => mobsSeen().length >= spec.mobs.length, "the mobs at the client", 8000);
  t.diagnostic(`${label} start: the bot at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food}${spec.jam ? ", the hand held" : ""}${knobs ? `, ${knobs.legs} leg(s) to hang` : ""}; ${mobsSeen().map((e) => `${e.name} ${fmt(e.position)} ${r1(e.position.distanceTo(bot.entity.position))}`).join(", ")}`);
  let o: Watched;
  try {
    o = await watch(label, CASE_MS, spec.goal ? (refuge) => void summonMob("zombie", { x: refuge.x + 0.5, y: refuge.y, z: refuge.z + 0.5 }).catch(() => undefined) : undefined);
  } finally {
    (free as (() => void) | null)?.();
    if (knobs) knobs.legs = 0;
    // The hung leg let go while the bot is still here; the flight it held, cut long since, ends on its aborted signal.
    await releaseHung();
    await sleep(500);
  }
  report(t, label, o);
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (bot.health <= 0 || !o.alive) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return o;
}

function summary(t: { diagnostic(s: string): void }, name: string, all: Watched[]): void {
  const sum = (f: (o: Watched) => number): number => r1(all.reduce((n, o) => n + f(o), 0));
  t.diagnostic(
    `SUMMARY ${name}: alive ${all.filter((o) => o.alive).length}/${all.length}; lowest ${all.map((o) => o.lowest).join(", ")}; s standing while hit ${all.map((o) => o.standingHit).join(", ")} (longest ${all.map((o) => o.longestStanding).join(", ")}; sum ${sum((o) => o.standingHit)}); hits ${all.map((o) => o.hits).join(", ")} (standing ${all.map((o) => o.stillHits).join(", ")}); cuts ${all.map((o) => o.cuts.length).join(", ")}`
  );
}

function assertFix(all: Watched[]): void {
  for (const o of all) {
    assert.ok(o.alive, "alive");
    assert.ok(o.longestStanding <= 3, `no stretch over 3 s standing while hit (${o.longestStanding} s)`);
  }
}

/** The fix's tree (it has the test hook); the line's runs measure only. */
const isFix = async (): Promise<boolean> => !!(await hangKnobs());

describe("z9g-s6: the low-health flight's await that never ended, a zombie on the standing bot (9m)", () => {
  test("spot: the run's flight start at health 11.3, the zombie 0.8 off, the hand free", { skip: !want("spot"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) all.push(await rep(`SPOT rep ${i + 1}`, { at: START, mobs: AT_FLIGHT }, t));
    summary(t, "spot", all);
    if (await isFix()) assertFix(all);
  });

  test("jam: the same with the hand held for good (the run's digDown): the rest's meal and the watch let the bot answer", { skip: !want("jam"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) all.push(await rep(`JAM rep ${i + 1}`, { at: START, mobs: AT_FLIGHT, jam: true }, t));
    summary(t, "jam", all);
    if (await isFix()) assertFix(all);
  });

  test("goal: a second zombie at the low-health flight's goal cell as it is picked", { skip: !want("goal"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) all.push(await rep(`GOAL rep ${i + 1}`, { at: START, mobs: AT_FLIGHT, goal: true }, t));
    summary(t, "goal", all);
    if (await isFix()) assertFix(all);
  });

  test("fence: a pen of fences round the bot and the zombie: no leg makes progress", { skip: !want("fence"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) all.push(await rep(`FENCE rep ${i + 1}`, { at: { x: PEN.x + 0.5, y: PEN.y, z: PEN.z + 0.5 }, mobs: [["zombie", { x: PEN.x + 1.5, y: PEN.y, z: PEN.z + 0.5 }], ["zombie", { x: PEN.x + 0.5, y: PEN.y, z: PEN.z + 3.5 }]], fence: true }, t));
    summary(t, "fence", all);
    if (await isFix()) assertFix(all);
  });

  test("hang: the flight's first leg hangs for good (the fix's test hook): the watch cuts it, the fight at hand next", { skip: !want("hang"), timeout: 1_800_000 }, async (t) => {
    if (!(await hangKnobs())) {
      t.diagnostic("no flightHangKnobs in this tree (the line): skipped");
      return;
    }
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) all.push(await rep(`HANG rep ${i + 1}`, { at: START, mobs: AT_FLIGHT, hangLegs: 1 }, t));
    summary(t, "hang", all);
    assertFix(all);
    for (const o of all) assert.ok(o.cuts.some((c) => / flee: stood /.test(c)), `the watch cut the flight (${o.cuts.join(" | ") || "no cut"})`);
  });
});
