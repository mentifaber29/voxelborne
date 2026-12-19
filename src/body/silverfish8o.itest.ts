// Round 8o on the server: the silverfish of z4f-s6 (2026-11-23, the line 05dbfd9, 25.56 min, "EvalBot was slain by
// Silverfish" at (-14359, 16, -1485)). The model's mc.goTo({x: -14358, z: -1482}) dug a one-wide tunnel at feet 17 through
// a mountain's stone; at 25.106 its dig of the feet cell (-14359, 17, -1485), infested stone, let out a silverfish at that
// cell's middle, 0.4 off the bot. Iron boots, a shield in the off hand, a stone sword, no food. The defend reflex at it,
// cut at 25.148 by the crowd rule (7z: "4 silverfish ... a crowd: 4 plain mobs at hand"); the group flight found no way
// out (the dry tunnel a pocket of 31 cells) and walled in, a block refused for a silverfish in the cell; the floor, infested
// too, broke out under the bot; the defend again, 16 to 11; at 11 the break-off up a pillar (7h) whose step under the feet
// was refused five times in 9 s for the silverfish in the bot's own cell, no blow at them: 11.4 to 0, dead at 25.56.
//
// The place is the fixture 8o-z4f-silverfish, read from a copy of server 6's region file r.-29.-3.mca saved a minute after
// the death (regionSite.ts), laid in place again on server 6 (every pool server runs the seed mcagent-eval), afresh for
// every rep (a rep's silverfish break out of the mountain's infested stone and go into it again elsewhere). The run's
// fight changed the cells round the bot; the test sets them back as they were at 25.106 (BLOB, TUNNEL, CEILING below, the
// record's section 2): the infested blob the run broke out of, the run's walls gone, the pillar's ceiling back.
// Cases (SILVERFISH8O names them, a comma list; "crowd,low" by default; SILVERFISH8O_REPS the reps, 3), each rep 60 s with
// the reflexes on and no program (or until no silverfish has been within 16 for 5 s); a rep in which no silverfish came at
// the bot (a summoned one goes into the stone round it when it does not see the bot first) is run again, twice at most:
//  1. "run": the run's moment: the bot at (-14358.9, 17, -1484.5) facing east in the run's kit at health and food 20, the
//     first silverfish where the run's came out (-14358.5, 17, -1484.5). The rest come as they came in the run: out of the
//     infested stone when one is hurt and alive a second later (the game's own call for help). A measure (on the line 5 of
//     6 reps the defend killed the first one before it called).
//  2. "crowd": the moment of the crowd cut (25.148): the south, south-east and east cells of the blob broken out already,
//     four silverfish at hand (the bot's cell, south, south-east, east), the rest of the blob as before; health 20.
//  3. "low": the break-off's moment (25.30): the floor under the bot and south of it broken out, the group flight's walls
//     (west 2, east 1), the bot in the pit at (-14358.7, 16, -1484.5) at health 11 and food 17, four silverfish in and
//     beside its cell where the pillar's first line had them.
// SILVERFISH8O_SWEEP: see below.
// SILVERFISH8O_LOG a file for the tick log.
// Run with: npx tsx tools/coordinator/lockrun.ts 6 "8o" -- npx tsx --test --test-concurrency=1 src/body/silverfish8o.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { walledCells, watchHealthLoss } from "./breakOff";
import { forgetCaution } from "./caution";
import { placedBlocks } from "./placed";
import * as shieldRules from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.SILVERFISH8O ?? "crowd,low").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.SILVERFISH8O_REPS ?? 3);
const LOG = process.env.SILVERFISH8O_LOG ?? "";
const SITE = "8o-z4f-silverfish";
/**
 * SILVERFISH8O_SWEEP "sweep": the sword's sweep into silverfish as on the line (shield.ts sweepKnobs.silverfish false);
 * "spare" (the tree's default): none. A tree without the knob (the line's) sweeps.
 */
const SWEEP = process.env.SILVERFISH8O_SWEEP ?? "";
const sweepKnobs = (shieldRules as unknown as { sweepKnobs?: { silverfish: boolean } }).sweepKnobs;
if (sweepKnobs && SWEEP) sweepKnobs.silverfish = SWEEP !== "sweep";
const sweepWords = (): string => (sweepKnobs ? (sweepKnobs.silverfish ? "no sweep into silverfish" : "the sweep into silverfish") : "the line's sweep");

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

/** The bot's place at 25.106 (the trace's "Position (-14358.9, 17, -1484.5) ... facing east (yaw -84)"). */
const SPOT = { x: -14358.9, y: 17, z: -1484.5 };
/** Where the run's first silverfish was (#4063, "at (-14358.5, 17, -1484.5) 0.4m"): the middle of the feet cell the goTo dug. */
const FIRST = { x: -14358.5, y: 17, z: -1484.5 };
/**
 * The infested blob as it was at 25.106, of the cells the run's fight broke out (air in the capture, none of them on the
 * goTo's way): the floor under the bot (the trace: "infested_stone 3 @-14359,16,-1485 1" in sight at 25.106; the bot
 * dropped to 16 at 25.22), the cells south (a silverfish in it at 25.161) and east (open at 25.161, walled), the floor south
 * (the silverfish stood there at y 16.0 from 25.30), and those beyond them, 1 high or off the goTo's way. With the cell the
 * goTo dug (the first silverfish's) nine: an ore blob's size.
 */
const BLOB: Array<[number, number, number]> = [
  [-14359, 16, -1485],
  [-14359, 16, -1484],
  [-14359, 17, -1484],
  [-14359, 18, -1484],
  [-14358, 17, -1485],
  [-14358, 17, -1484],
  [-14358, 18, -1484],
  [-14358, 17, -1483]
];
/** The tunnel's cells the run walled (its west wall, 2 blocks: the cells the goTo came through). */
const TUNNEL: Array<[number, number, number]> = [
  [-14360, 17, -1485],
  [-14360, 18, -1485]
];
/** The ceiling the run's pillar dug ("dug 2 over the head", 2 cobblestone more: stone). */
const CEILING: Array<[number, number, number]> = [
  [-14359, 19, -1485],
  [-14359, 20, -1485]
];
/** The cells the crowd case finds broken out already (the silverfish of 25.148 at hand came from them). */
const CROWD_OPEN: Array<[number, number, number]> = [
  [-14359, 17, -1484],
  [-14358, 17, -1484],
  [-14358, 17, -1485]
];
/**
 * The low case's cells (the run at 25.30, the break-off's start): the floor under the bot and the floor south of it broken
 * out (the bot dropped to 16; the silverfish stood at y 16.0 in and south of its cell), south and south-east at 17 too,
 * and the group flight's walls of 25.16 (west 2, east 1).
 */
const LOW_OPEN: Array<[number, number, number]> = [
  [-14359, 16, -1485],
  [-14359, 16, -1484],
  [-14359, 17, -1484],
  [-14358, 17, -1484]
];
const LOW_WALLS: Array<[number, number, number]> = [
  [-14360, 17, -1485],
  [-14360, 18, -1485],
  [-14358, 17, -1485]
];
/** The bot at 25.30 ("at": [-14358.7, 16, -1484.5]) and the four silverfish of the pillar's first line. */
const LOW_SPOT = { x: -14358.7, y: 16, z: -1484.5 };
const LOW_AT: Array<[number, number, number]> = [
  [-14358.8, 16, -1484.2],
  [-14358.7, 16, -1484.0],
  [-14358.2, 16, -1484.1],
  [-14358.2, 16, -1483.6]
];
/** The crowd case's four at hand (25.148: "4 silverfish (nearest 0.5)"): in the bot's cell, south, south-east and east. */
const CROWD_AT: Array<[number, number, number]> = [
  [-14358.5, 17, -1484.5],
  [-14358.5, 17, -1483.5],
  [-14357.5, 17, -1483.5],
  [-14357.5, 17, -1484.5]
];

before(async () => {
  arena = await openArena("Silverfish8o");
  watchHealthLoss(arena.bot);
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await ow(`kill @e[type=minecraft:silverfish,x=${SPOT.x},y=${SPOT.y},z=${SPOT.z},distance=..40]`).catch(() => undefined);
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
});

/** The body's memory of the last rep's walls and blocks forgotten, as a fresh start. */
function forgetRep(): void {
  walledCells(arena.bot).length = 0;
  placedBlocks(arena.bot).length = 0;
  for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity && e.name === "silverfish") delete arena.bot.entities[e.id];
  forgetCaution(arena.bot);
}

/**
 * The place laid afresh from the fixture, every rep: a rep's silverfish break out of the mountain's infested blocks (dozens
 * within the call for help's reach, 10 across and 5 up and down) and go into its stone again, and its walls stay. The bot
 * up out of it meanwhile, falling slowly.
 */
let chunksIn = false;
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  const site = readSite(SITE);
  await cmd("effect give {bot} minecraft:slow_falling 90 0 true");
  await cmd("effect give {bot} minecraft:resistance 90 4 true");
  await ow(`tp {bot} ${SPOT.x} 140 ${SPOT.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - SPOT.x, bot.entity.position.z - SPOT.z) < 1 && bot.entity.position.y > 100 && !!bot.blockAt(new Vec3(SPOT.x, 17, SPOT.z + 12)), "the bot over the place, its chunks in", 30000);
  if (!chunksIn) await sleep(1500);
  chunksIn = true;
  await killAbout();
  await laySite(ow, site);
  await killAbout();
}

async function killAbout(): Promise<void> {
  for (const type of ["silverfish", "item", "experience_orb", "zombie", "skeleton", "creeper", "spider"]) await ow(`kill @e[type=minecraft:${type},x=${SPOT.x},y=${SPOT.y},z=${SPOT.z},distance=..48]`).catch(() => undefined);
}

async function setCells(cells: Array<[number, number, number]>, block: string): Promise<void> {
  for (const [x, y, z] of cells) {
    const out = await ow(`setblock ${x} ${y} ${z} minecraft:${block}`);
    assert.ok(/Changed the block|Could not set the block/.test(out), out);
  }
}

/** The cells round the bot as they were at 25.106 (`crowd`: the moment of 25.148; `low`: of 25.30), no mob nor item about. */
async function restore(layout: "run" | "crowd" | "low" = "run"): Promise<void> {
  forgetRep();
  await setCells(BLOB, "infested_stone");
  await setCells(TUNNEL, "air");
  await setCells(CEILING, "stone");
  if (layout === "crowd") await setCells(CROWD_OPEN, "air");
  if (layout === "low") {
    await setCells(LOW_OPEN, "air");
    await setCells(LOW_WALLS, "cobblestone");
  }
  await killAbout();
}

/** An item with `left` of `max` uses left, as an item argument. */
function worn(item: string, left: number, max: number): string {
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - left)}]`;
}

/**
 * The run's kit at 25.106 (the trace's inventory and "Tool wear"): iron boots worn, the shield in the off hand (332/336),
 * a stone sword (117/131), an iron pickaxe (new), four stone pickaxes (63, 14, 16, 18 of 131), a stone shovel (89), a
 * wooden pickaxe (38/59), 591 cobblestone and the rest of its blocks and things; no food.
 */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "an empty inventory", 8000);
  await cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 332, 336)}`);
  for (const [item, left, max] of [["stone_shovel", 89, 131], ["stone_pickaxe", 63, 131], ["stone_pickaxe", 14, 131], ["stone_pickaxe", 16, 131], ["stone_sword", 117, 131], ["stone_pickaxe", 18, 131], ["iron_pickaxe", 250, 250], ["wooden_pickaxe", 38, 59]] as Array<[string, number, number]>) {
    await cmd(`give {bot} ${worn(item, left, max)}`);
  }
  for (const [item, n] of [["diorite", 12], ["crafting_table", 1], ["dirt", 12], ["cobblestone", 591], ["andesite", 26], ["gravel", 14], ["granite", 9], ["flint", 3], ["spruce_door", 3], ["spruce_log", 3], ["spruce_planks", 3], ["arrow", 2], ["cobbled_deepslate", 2], ["coal", 1], ["furnace", 1], ["raw_iron", 1], ["stick", 1]] as Array<[string, number]>) {
    await cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await shieldRules.readyShield(bot);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[8]?.name === "iron_boots" && bot.inventory.items().some((i) => i.name === "stone_sword") && bot.inventory.items().filter((i) => i.name === "cobblestone").reduce((n, i) => n + i.count, 0) === 591, "the kit on", 10000);
  forgetCaution(bot);
}

async function placeBot(at: { x: number; y: number; z: number } = SPOT): Promise<void> {
  const bot = arena.bot;
  await cmd("effect clear {bot}");
  // Yaw -84 in the game (east, a little north): -84 here.
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} -84 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 0.3 && bot.entity.onGround, "the bot at its place", 10000);
  const floor = at === SPOT ? "infested_stone" : "air";
  await eventually(() => bot.blockAt(new Vec3(-14359, 16, -1485))?.name === floor && !!bot.blockAt(new Vec3(-14360, 18, -1485)), "the place at the client", 8000);
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 5000);
  await cmd("effect clear {bot}");
  await sleep(500);
}

/** The low case's moment (25.30): the hunger bar to 17 (no regeneration: it needs 18), then the health to `to` (magic). */
async function hurtTo(to: number): Promise<void> {
  const bot = arena.bot;
  await cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => bot.food <= 17, "food down", 15000);
  await cmd("effect clear {bot} minecraft:hunger");
  await eventually(() => bot.health >= 20, "full health", 8000);
  await cmd(`damage {bot} ${20 - to} minecraft:magic`);
  await eventually(() => bot.health <= to + 0.5, `health ${to}`, 5000);
}

async function summon(p: { x: number; y: number; z: number }): Promise<void> {
  const out = await ow(`summon minecraft:silverfish ${p.x} ${p.y} ${p.z}`);
  assert.match(out, /Summoned/, out);
}

const r1 = (v: number): number => Math.round(v * 10) / 10;
const silverfishNear = (within = 16) => Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && e.name === "silverfish" && e.position && e.isValid !== false && e.position.distanceTo(arena.bot.entity.position) <= within);

interface Watch {
  alive: boolean;
  /** The health at the start. */
  from: number;
  lowest: number;
  seconds: number;
  started: string[];
  lines: string[];
  hurts: string[];
  bySilverfish: number;
  /** Silverfish seen (by id) and those seen to die. */
  seen: number;
  killed: number;
  left: number;
  track: string[];
}

/** The reflexes on for at most `ms`, until the bot dies or no silverfish has been within 16 for 5 s. */
async function watch(ms: number, label: string): Promise<Watch> {
  const bot = arena.bot;
  const from = bot.health;
  let lowest = bot.health;
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  const t0 = Date.now();
  const secs = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  const ticks: string[] = [];
  const note = (line: string): void => {
    if (ticks.length < 8000) ticks.push(`${secs()} ${line}`);
  };
  const started: string[] = [];
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${secs()} ${data.name} (h${r1(bot.health)}): ${data.why.slice(0, 260)}`);
    note(`REACTION ${data.name}: ${data.why.slice(0, 300)}`);
  };
  const hurts: string[] = [];
  let bySilverfish = 0;
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; cause: { name?: string } | null; health: number[]; reaction: string | null; shield: string };
    const who = d.cause?.name ?? d.damage;
    if (who === "silverfish") bySilverfish += 1;
    const text = `${secs()}s ${who} ${r1(d.health[0])}->${r1(d.health[1])} ${d.reaction ?? "-"} shield ${d.shield}`;
    hurts.push(text);
    note(`HURT ${text}`);
  });
  const seen = new Set<number>();
  const dead = new Set<number>();
  const onDead = (e: { id: number; name?: string }): void => {
    if (e.name === "silverfish") dead.add(e.id);
  };
  const onTick = (): void => {
    for (const e of silverfishNear(24)) seen.add(e.id);
    if (!LOG) return;
    const p = bot.entity.position;
    const c = bot.controlState;
    const keys = (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
    note(`(${r1(p.x)},${r1(p.y)},${r1(p.z)}) h${r1(bot.health)} keys ${keys} held ${bot.heldItem?.name ?? "-"}${bot.usingHeldItem ? " U" : ""} ${arena.body.reflexes.reacting ?? "-"}; sf ${silverfishNear(8).map((e) => `${e.id}@${r1(e.position.x)},${r1(e.position.y)},${r1(e.position.z)}`).join(" ")}`);
  };
  const events = ["pillar", "walls", "flight_plan"];
  const listeners = events.map((name) => {
    const fn = (...a: unknown[]): void => note(`EVENT ${name} ${JSON.stringify(a[0] ?? null)?.slice(0, 400)}`);
    bot.on(name as never, fn as never);
    return [name, fn] as const;
  });
  bot.once("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("entityDead", onDead as never);
  bot.on("physicsTick", onTick);
  const cursor = arena.body.events.cursor();
  const track: string[] = [];
  let quietSince = Date.now();
  try {
    arena.body.reflexes.start();
    let lastTrack = 0;
    while (Date.now() - t0 < ms && !died) {
      lowest = Math.min(lowest, bot.health);
      const near = silverfishNear(16);
      if (near.length > 0 || arena.body.reflexes.reacting) quietSince = Date.now();
      else if (Date.now() - quietSince >= 5000) break;
      if (Date.now() - lastTrack >= 1000 && track.length < 80) {
        lastTrack = Date.now();
        const p = bot.entity.position;
        track.push(`${secs()}s (${r1(p.x)},${r1(p.y)},${r1(p.z)}) h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"} [${near.map((e) => r1(e.position.distanceTo(p))).join(" ")}]`);
      }
      await sleep(100);
    }
  } finally {
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("entityDead", onDead as never);
    bot.removeListener("physicsTick", onTick);
    for (const [name, fn] of listeners) bot.removeListener(name as never, fn as never);
    stopHits(bot);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  const left = Number(/(\d+)/.exec(await ow(`execute if entity @e[type=minecraft:silverfish,x=${SPOT.x},y=${SPOT.y},z=${SPOT.z},distance=..24]`).catch(() => "0"))?.[1] ?? 0);
  if (LOG) fs.appendFileSync(LOG, `\n==== ${label} ====\n${started.join("\n")}\n-- lines\n${lines.join("\n")}\n-- track\n${track.join("\n")}\n-- ticks\n${ticks.join("\n")}\n`);
  return { alive: !died, from: r1(from), lowest: died ? 0 : r1(lowest), seconds: Math.round((Date.now() - t0) / 100) / 10, started, lines, hurts, bySilverfish, seen: seen.size, killed: dead.size, left: died ? -1 : left, track };
}

function report(t: { diagnostic(s: string): void }, label: string, o: Watch): void {
  t.diagnostic(`${label}: from ${o.from}, ${o.alive ? `alive, lowest ${o.lowest}` : "DEAD"} after ${o.seconds} s; ${o.hurts.length} hurts (${o.bySilverfish} by silverfish); silverfish seen ${o.seen}, seen to die ${o.killed}, left ${o.left < 0 ? "?" : o.left}`);
  t.diagnostic(`${label} started: ${o.started.join(" | ") || "none"}`);
  t.diagnostic(`${label} lines: ${o.lines.map((l) => l.slice(0, 500)).join(" | ") || "none"}`);
  t.diagnostic(`${label} track: ${o.track.join("; ")}`);
  t.diagnostic(`${label} hurts: ${o.hurts.join("; ") || "none"}`);
}

function summary(t: { diagnostic(s: string): void }, name: string, outcomes: Watch[]): void {
  const lost = outcomes.map((o) => r1(o.from - o.lowest));
  t.diagnostic(`SUMMARY ${name} (${sweepWords()}): alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}; health lost ${lost.join(", ")}; hurts ${outcomes.map((o) => o.hurts.length).join(", ")}; silverfish seen ${outcomes.map((o) => o.seen).join(", ")}, killed ${outcomes.map((o) => o.killed).join(", ")}; reactions ${outcomes.map((o) => o.started.map((s) => s.split(" ")[1]).join(">")).join(" / ")}`);
}

/**
 * A drill's reps: the place laid afresh, the cells set back, the kit, the bot in its place, `summonAll`; 60 s. A rep in which
 * no silverfish came at the bot (none hurt it, no reaction began: a summoned one goes into the stone round it when it does
 * not see the bot first, the game's own merge) tested nothing and is run again, at most twice.
 */
async function drill(t: { diagnostic(s: string): void }, name: string, layout: "run" | "crowd" | "low", summonAll: () => Promise<void>): Promise<Watch[]> {
  const outcomes: Watch[] = [];
  let unengaged = 0;
  for (let rep = 1; rep <= REPS; rep++) {
    for (let tries = 0; ; tries++) {
      if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
      await layPlace();
      await restore(layout);
      await kit();
      await placeBot(layout === "low" ? LOW_SPOT : SPOT);
      if (layout === "low") await hurtTo(11);
      await summonAll();
      const o = await watch(60000, `${name}-${rep}${tries ? `-again${tries}` : ""}`);
      if (o.hurts.length === 0 && o.started.length === 0 && tries < 2) {
        unengaged += 1;
        t.diagnostic(`${name} ${rep}: no silverfish came at the bot (seen ${o.seen}); again`);
        continue;
      }
      report(t, `${name} ${rep}`, o);
      outcomes.push(o);
      break;
    }
  }
  summary(t, name, outcomes);
  if (unengaged) t.diagnostic(`${name}: ${unengaged} reps run again, no silverfish came at the bot`);
  return outcomes;
}

describe("8o: the silverfish of z4f-s6 in its tunnel", { timeout: 1_800_000 }, () => {
  test("run: the run's moment, the first silverfish out of the feet cell, the rest out of the blob: alive", { skip: !want("run") }, async (t) => {
    const outcomes = await drill(t, "run", "run", () => summon(FIRST));
    for (const o of outcomes) assert.ok(o.alive, `alive: ${o.started.join(" | ")}`);
  });

  test("crowd: the moment of the crowd cut, four silverfish at hand: alive", { skip: !want("crowd") }, async (t) => {
    const outcomes = await drill(t, "crowd", "crowd", async () => {
      for (const [x, y, z] of CROWD_AT) await summon({ x, y, z });
    });
    for (const o of outcomes) assert.ok(o.alive, `alive: ${o.started.join(" | ")}`);
  });

  test("low: the break-off's moment, health 11 and food 17 in the pit, four silverfish in and beside its cell: alive", { skip: !want("low") }, async (t) => {
    const outcomes = await drill(t, "low", "low", async () => {
      for (const [x, y, z] of LOW_AT) await summon({ x, y, z });
    });
    for (const o of outcomes) assert.ok(o.alive, `alive: ${o.started.join(" | ")}`);
  });
});
