// Round 9u on the server: the owner's word of 2026-11-24 on 9m's watch. When the watch cuts a reaction that held the bot
// standing while mobs struck it, the bot first flees if it is in danger, then reads the situation as ever: from a group it
// keeps away, a single mob it may fight. 9m answered every cut with a weapon and a mob at hand by the fight where it stands
// (8y's fightWhereStuck), also with a group at hand or at low health (9m's open point: its "hang" died so once).
//
// The place and the kit are 9m's (flightHang9m.itest.ts): the fixture 9m-z9g-flight (z9g-s6's spruce forest by its cast
// portal site, laid in place each rep), the run's kit at 124.92 (full iron, the shield in the off hand and 2 more, an iron
// sword, meals), vanilla perception, food 17, at night, easy, a program standing (mc.wait). The bot where z9g-s6's flight
// began. The cut is made the test's way: a reaction "flee" whose await never ends is started (the test's stand-in for 9m's
// hung awaits: the rest's meal at a held hand, a flight's leg), then the mobs are summoned at hand; they strike the
// standing bot and the watch cuts it. Cases (CUT9U names them, default "group,pairlow,pairhang,single"; CUT9U_REPS the reps,
// default 2; CUT9U_MS a case's time, default 30 s):
//  1. "group": health 20, three zombies at hand (0.8, 1.1 and 1.9 off) and a skeleton 8 off in sight: a group by 7z's crowd
//     (armoured: three at hand with a shooter), not the full kit's fight (8p: no shooter). The line fights at the cut (until
//     5r's rule cuts the fight at the next tick for the group's flight), the fix runs at once.
//  2. "pairlow": health 11.3, two zombies at hand: no group (the full kit fights up to five), but the low-health flight's
//     (fleeAt 12 with two within 8). The line fights them where it stands, the fix flees.
//  3. "pairhang": as "pairlow", and the next open flight's first leg hangs too (reflexes.ts flightHangKnobs): the flight
//     after the cut stands as the first did; the fix's bound answers its cut with the fight where it stands.
//  4. "single": health 16, one zombie at hand: no danger by any reading; both trees fight it where they stand.
//  5. "grouparrow" (10m2, docs/phases/10m2.md; not in the default list): "group" with the skeleton summoned LEAD10M2_MS
//     (1200) before the zombies, its arrows about the cut. On the line (CUT10M2_SHOOTER=off) the group read may leave the
//     skeleton out (its feet + 1 out of line of the bot's eyes) and the full kit fights; the fix counts it by sight or arrow.
//     The tick log has a scene at the first cut (each mob's howKnown, a skeleton's lines of sight, both reads) and the group
//     flight's own events.
//  6. "groupend" (10m4, docs/phases/10m4.md; not in the default list): "group" with the bot one step east, where 10m2's two reps
//     that read a dead end at the start stood after the cut's knock-back (10241.5, 64, 6120.4: the cast pit's dip north of it, the
//     floating spruce log over the head), the three zombies at hand where 10m2's rep 5 had them at the read: west, north (in the
//     dip) and south-east. No hung reaction first (`noHang`): the mobs summoned, then the reflexes on, the group read's flight at
//     once where they stand (its start stands for the cut in the measures). 10m2's record, section 4.2: the group's flight read "a
//     dead end of 1 (3) cells behind the bot, the 3 between it and the way on" and walled in where it stood with the zombies in the
//     cells, 16 to 19 s of blows (the owner's Q169). The read needs gatherFood.ts undergroundAt there: in this drill the client
//     reads sky light 0 at the head's cell (10241, 65, 6120), the cut trunk's (the scene line's "sky"; 15 one cell beside), the
//     place laid over the seed's tree; with the open air's light there the read does not come. Each rep's dead end reads, the walls'
//     lines and the blows while the walls went up are in the report (DEADENDS, WALLS, the summary).
//  7. "groupwide" (10m3, docs/phases/10m3.md; not in the default list): the group with its third zombie not yet at hand at the
//     cut, as 10m2's first fix met it in 2 of 16 (the third 3.3 and 3.5 off after the blows' knockback): two zombies at hand and
//     the skeleton at once, the third held (NoAI) in the bot's view, put 3.4 off west of the bot at 2.1 s (the cut comes at 2.4
//     to 2.5 s: the blows' knockback moves the bot up to a block either way, so a spot fixed from the start put it 2.6 to 4.3
//     off at the cut), let go at the first cut. On the line (CUT10M3_WIDE=off) two at hand with the shooter are no crowd in
//     armour: the fight where it stands; the fix counts the crowd the knockback's block wider at the cut (hurtStanding.ts
//     cutCrowdKnobs): the group's flight.
// Measured per rep: alive, the lowest health, the first cut (its time, the health then), the first reaction after it, the
// health lost and the mobs' blows after it (those taken standing), the arrows, the seconds standing while hit, the cuts,
// the seconds from the first cut to safety (the first moment from which 3 s pass with no mob's hit and no zombie within 3).
// Asserted on the fix (the tree with hurtStanding.ts afterCut): alive; group: flee_group first after the cut; pairlow:
// flee first; pairhang: a fight_close after a second cut; single: fight_close first.
// CUT9U_LOG a file for the tick log.
// Run with: npx tsx tools/coordinator/lockrun.ts 5 "9u cut" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/cutFlee9u.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { deadEndHeldKnobs } from "./flightWay";
import { undergroundAt } from "./gatherFood";
import { cutCrowdKnobs, cutShooterKnobs } from "./hurtStanding";
import { howKnown } from "./mobKnown";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { forgetSpawners } from "./spawners";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { armed, summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.CUT9U ?? "group,pairlow,pairhang,single").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.CUT9U_REPS ?? 2);
const CASE_MS = Number(process.env.CUT9U_MS ?? 30_000);
const LOG = process.env.CUT9U_LOG ?? "";
const SITE = "9m-z9g-flight";
const TAG = "u9";

let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

/** Where z9g-s6's low-health flight began (9m's START): open grass at y 64, the cast pit's dip east of it. */
const START = { x: 10240.6, y: 64, z: 6119.8 };
type Mob = [string, P];
/** At hand: 9m's two of the model's view at the flight's start (0.8 off in the pit's dip, 2.7 off west), a third 1.9 off south. */
const Z1: Mob = ["zombie", { x: 10241.3, y: 63, z: 6119.5 }];
const Z2: Mob = ["zombie", { x: 10237.9, y: 64, z: 6119.4 }];
const Z3: Mob = ["zombie", { x: 10241.5, y: 64, z: 6121.5 }];
/**
 * The group's second zombie 1.1 off west (the first round's 2.7 off walked to 4 off before the cut: two at hand only, no
 * crowd by 7z's reading at the cut on either tree).
 */
const Z2G: Mob = ["zombie", { x: 10239.5, y: 64, z: 6119.5 }];
/** A skeleton 8 off west on the open grass of the same row (in sight). */
const SK: Mob = ["skeleton", { x: 10232.5, y: 64, z: 6119.5 }];
/**
 * 10m4 (docs/phases/10m4.md), "groupend": where 10m2's two reps that read the dead end at the start stood (the cut's knock-back put
 * the bot under the floating log east of START), and the three zombies round it where 10m2's rep 5 had them at its read: west,
 * north in the cast pit's dip, south-east (offline, deadEnd.ts deadEndBehind reads the bot's cell a dead end of 1 to 3 cells for
 * every shift of 0.2 of them and of the bot within its cell; deadEndHeld10m4.test.ts).
 */
const END_AT = { x: 10241.5, y: 64, z: 6120.4 };
const ZE: ReadonlyArray<Mob> = [["zombie", { x: 10240.6, y: 64, z: 6120.5 }], ["zombie", { x: 10241.5, y: 63, z: 6119.6 }], ["zombie", { x: 10241.9, y: 64, z: 6121.1 }]];
/** 10m3: "groupwide"'s third zombie, 3.4 off west on the grass of the same row (in the bot's view), held until the first cut. */
const Z3W: Mob = ["zombie", { x: 10237.2, y: 64, z: 6119.5 }];
/** 10m3: the tag of the mobs held (NoAI) until the first cut. */
const HELD_TAG = "u9held";
/** 10m3: when the held mob is put beside the bot ("groupwide": before the cut at 2.4 to 2.5 s). */
const HELD_PLACE_MS = 2100;

before(async () => {
  arena = await openArena("Cut9u");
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

/** The place laid in place (the bot waits over it meanwhile), at night, the bot at `at` (9m's layPlace). */
async function layPlace(at: P): Promise<void> {
  const bot = arena.bot;
  const site = readSite(SITE);
  const K = site.kept;
  await ow(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await arena.cmd("effect give {bot} minecraft:resistance 90 4 true");
  const wait = { x: Math.floor(at.x), y: K.y1 + 5, z: Math.floor(at.z) };
  await ow(`setblock ${wait.x} ${wait.y} ${wait.z} minecraft:barrier`);
  await ow(`tp ${bot.username} ${wait.x + 0.5} ${wait.y + 1} ${wait.z + 0.5}`);
  await eventually(() => Math.abs(bot.entity.position.x - at.x) < 1 && !!bot.blockAt(new Vec3(Math.floor(at.x), Math.floor(at.y) - 1, Math.floor(at.z))), "the bot over the place, its chunks in", 30000);
  await sleep(1000);
  await laySite(ow, site);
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

/** z9g-s6's kit at 124.92 (9m's runKit). */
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

/** 16c (docs/phases/16c.md): the food the bot starts at (CUT9U_FOOD, default the run's 17): 6 or less, no sprint. */
const FOOD = Number(process.env.CUT9U_FOOD ?? 17);

/** Health to `to` by magic (through the armour), food to 17 (no regeneration; CUT9U_FOOD). */
async function hurtTo(to: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  await arena.cmd(`effect give {bot} minecraft:hunger ${FOOD < 17 ? 30 : 4} 255 true`);
  await eventually(() => bot.food <= FOOD, `food down to ${FOOD}`, 30000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  if (to < 20) {
    await arena.cmd(`damage {bot} ${20 - to} minecraft:magic`);
    await eventually(() => bot.health <= to + 0.3, `health ${to}`, 5000);
  }
}

async function summonMob(type: string, p: P, held = false): Promise<void> {
  // 10m3: `held`, without its AI (and so standing) until the first cut lets it go (the case "groupwide").
  const extra = `${type === "zombie" ? ",IsBaby:0b" : ""}${held ? `,NoAI:1b,Tags:["${TAG}","${HELD_TAG}"]` : ""}`;
  // bows1 (docs/phases/bows1.md): a skeleton with its bow (a /summon with NBT gives none: it struck at hand before).
  const out = await summonArmed(ow, `summon minecraft:${type} ${p.x} ${p.y} ${p.z} ${armed(type, `{PersistenceRequired:1b,CanPickUpLoot:0b${extra}${held ? "" : `,Tags:["${TAG}"]`}}`)}`);
  assert.match(out, /Summoned/, out);
}

const MOBS = ["zombie", "skeleton"];
const mobsSeen = (): Array<{ id: number; name: string; position: Vec3 }> =>
  Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && MOBS.includes(e.name ?? "") && e.position && e.isValid !== false && (e as { health?: number }).health !== 0 && e.position.distanceTo(arena.bot.entity.position) <= 40) as Array<{ id: number; name: string; position: Vec3 }>;

/** The reflexes' private takeOver (the test's stand-in for a reaction whose await hangs). */
type TakeOver = { takeOver(name: string, why: string, ms: number, react: () => Promise<string>): Promise<void> };

// ---- the watch ----------------------------------------------------------------------------------------------

interface Watched {
  alive: boolean;
  lowest: number;
  cuts: string[];
  /** Seconds into the case of the first cut, and the health then. */
  firstCut: number | null;
  healthAtCut: number;
  /** 10m2 (docs/phases/10m2.md): the scene at the first cut: each mob's distance and how the bot knows of it, the group read then. */
  scene: string;
  /** 10m4: the group flight's dead end reads (flight_dead_end, flight_dead_end_held) and its walls' lines, with their times. */
  deadEnds: string[];
  walls: string[];
  /** 10m4: the mobs' blows from a group flight's first walls line to that flight's end (none: no walls in it), and that stretch's seconds. */
  wallsBlows: number;
  wallsSecs: number;
  /** 10m4: the first group flight after the cut: "walls" (its outcome "no way out ..."), else how far it ran, and where it ended. */
  way: string;
  /** 10m3: "groupwide": the third zombie (the farthest within 6) in the bot's view at the first cut (howKnown "seen"); null elsewhere. */
  heldSeen: boolean | null;
  /** The first reaction started after the first cut: its name and why. */
  next: string;
  nextName: string;
  /** The reactions started after the first cut, by name. */
  after: string[];
  /** Health lost from the first cut to the lowest after it. */
  lostAfter: number;
  /** The mobs' blows after the first cut, those taken standing (moved under 0.5 in the second before), the arrows. */
  blowsAfter: number;
  standingAfter: number;
  arrows: number;
  /** Seconds standing while hit (moved under 0.5 in 2 s, a mob's blow in the last 1.2 s), the longest stretch. */
  standingHit: number;
  longestStanding: number;
  /** Seconds from the first cut to safety: the first moment after which 3 s pass with no mob's hit and no zombie within 3. */
  toSafety: number | null;
  started: string[];
  ended: string[];
  lines: string[];
  hurts: string[];
  track: string[];
  end: Vec3;
}

async function watch(label: string, spec: RepSpec): Promise<Watched> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  const t0 = Date.now();
  const secs = (t = Date.now()): number => r1((t - t0) / 1000);
  const started: Array<{ t: number; text: string; name: string }> = [];
  const ended: string[] = [];
  const ticks: string[] = [];
  const cuts: Array<{ t: number; text: string }> = [];
  const note = (line: string): void => {
    if (ticks.length < 8000) ticks.push(`${secs()} ${line}`);
  };
  // 10m4: the first group flight's outcome after the cut (its way).
  let way = "";
  const onStart = (data: { name: string; why: string }): void => {
    // 10m4 (`noHang`): the group's flight's start stands for the cut (the measures after it count from there).
    if (spec.noHang && cuts.length === 0 && data.name === "flee_group") onCut({ name: "flee_group", why: "10m4: no hung reaction, the group's flight began" });
    started.push({ t: Date.now(), name: data.name, text: `${secs()} ${data.name} (h${r1(bot.health)}): ${String(data.why).slice(0, 260)}` });
    note(`REACTION ${data.name}: ${String(data.why).slice(0, 400)}`);
    if (data.name === "flee_group") groupFlightOn = true;
  };
  const onEnd = (data: { name: string; outcome: string }): void => {
    ended.push(`${secs()} ${data.name}: ${String(data.outcome).slice(0, 200)}`);
    note(`END ${data.name}: ${String(data.outcome).slice(0, 300)}`);
    if (data.name !== "flee_group") return;
    groupFlightOn = false;
    if (wallsFrom !== null) wallStretches.push({ from: wallsFrom, to: Date.now() });
    wallsFrom = null;
    if (!way && cuts.length > 0) {
      const o = String(data.outcome);
      const ran = /ran (\d+) blocks/.exec(o);
      const p = bot.entity?.position;
      way = `${/^no way out/.test(o) || / walls? on \d of 4 sides| walled in where it stood/.test(o) ? "walls" : ran ? `ran ${ran[1]}` : o.slice(0, 40)} at ${p ? fmt(p) : "?"}`;
    }
  };
  let healthAtCut = bot.health;
  let scene = "";
  let heldSeen = null as boolean | null;
  const onCut = (data: { name: string; why: string }): void => {
    if (cuts.length === 0) {
      healthAtCut = bot.health;
      scene = sceneNow();
      note(`SCENE ${scene}`);
      if (spec.held?.length) {
        const at = bot.entity.position;
        const third = mobsSeen().filter((e) => e.name === "zombie" && e.position.distanceTo(at) <= 6).sort((a, b) => b.position.distanceTo(at) - a.position.distanceTo(at))[0];
        heldSeen = !!third && howKnown(bot, bot.entities[third.id]) === "seen";
      }
      // 10m3: the held mobs let go at the first cut ("groupwide": the third zombie comes on as it did after the knockback).
      if (spec.held?.length) void ow(`data merge entity @e[tag=${HELD_TAG},limit=1] {NoAI:0b}`).catch(() => undefined);
    }
    cuts.push({ t: Date.now(), text: `${secs()} ${data.name}: ${data.why}` });
    note(`CUT ${data.name}: ${data.why}`);
  };
  const onDeath = (): void => {
    died = true;
  };
  // 10m2 (docs/phases/10m2.md): the group flight's own words for the tick log (its plan, stalls, the way back, walls, seals).
  const onFlight = (kind: string) => (data: unknown): void => note(`${kind} ${(typeof data === "string" ? data : JSON.stringify(data) ?? "").slice(0, 400)}`);
  // 10m4: the dead end reads and the walls' lines kept for the report, the walls' stretch in a group flight (its blows counted below).
  const deadEnds: string[] = [];
  const wallLines: string[] = [];
  let groupFlightOn = false;
  let wallsFrom: number | null = null;
  const wallStretches: Array<{ from: number; to: number }> = [];
  const keep = (into: string[], kind: string) => (data: unknown): void => {
    if (into.length < 40) into.push(`${secs()} ${kind} ${(typeof data === "string" ? data : JSON.stringify(data) ?? "").slice(0, 300)}`);
    if (kind === "WALLS" && groupFlightOn && wallsFrom === null) wallsFrom = Date.now();
  };
  const flightEvents: Array<[string, (data: unknown) => void]> = [["flight_plan", onFlight("PLAN")], ["flight_stall", onFlight("STALL")], ["flight_back", onFlight("BACK")], ["walls", onFlight("WALLS")], ["flight_dead_end", onFlight("DEADEND")], ["flight_seal", onFlight("SEAL")], ["flight_dead_end", keep(deadEnds, "DEADEND")], ["flight_dead_end_held", keep(deadEnds, "HELD")], ["flight_dead_end_held", onFlight("HELD")], ["walls", keep(wallLines, "WALLS")]];
  for (const [event, f] of flightEvents) bot.on(event as never, f as never);
  const samples: Array<{ t: number; p: Vec3 }> = [];
  const movedIn = (now: number, window: number): number => {
    const last = samples[samples.length - 1];
    if (!last) return 0;
    let most = 0;
    for (const s of samples) if (now - s.t <= window) most = Math.max(most, s.p.distanceTo(last.p));
    return most;
  };
  // 10m2: the mobs at the cut (distance, how known: seen, kept, heard, hit, reach, or unknown) and the group read then (reflexes.ts dangerNow).
  const sceneNow = (): string => {
    const p = bot.entity.position;
    // A shooter's sight of the bot's eyes from its feet + 1 (the group read's, reflexes.ts inSightOf) and from its own eyes (1.74).
    const eyes = new Vec3(p.x, p.y + 1.62, p.z);
    const clear = (from: Vec3): boolean => {
      const d = from.distanceTo(eyes);
      return d < 0.5 || !bot.world.raycast(from, eyes.minus(from).normalize(), d);
    };
    const sight = (e: { name: string; position: Vec3 }): string => (e.name === "skeleton" ? ` sight ${clear(e.position.offset(0, 1, 0)) ? "y" : "n"}/${clear(e.position.offset(0, 1.74, 0)) ? "y" : "n"}` : "");
    const mobs = mobsSeen().map((e) => `${e.name} ${r1(e.position.distanceTo(p))} ${howKnown(bot, bot.entities[e.id]) ?? "unknown"}${sight(e)}`).join(", ");
    type Read = { flee: boolean; score: number; need: number; crowd?: number; members: Array<{ name: string; distance: number }> };
    const reflexes = arena.body.reflexes as unknown as { dangerNow(hostiles?: unknown, hittable?: unknown, shooterKnown?: boolean, crowdWide?: boolean): Read };
    const read = reflexes.dangerNow();
    // The cut's own read (10m2: a shooter known by sight or by its arrow counts, hurtStanding.ts cutShooterKnobs; 10m3: the crowd
    // the knockback's block wider, cutCrowdKnobs).
    const cut = reflexes.dangerNow(undefined, undefined, cutShooterKnobs.known, cutCrowdKnobs?.wide === true);
    const lastHit = shots.length ? `${r1((Date.now() - shots[shots.length - 1]) / 1000)} s since an arrow` : "no arrow";
    const head = p.offset(0, 1.62, 0).floored();
    const sky = (bot.world as unknown as { getSkyLight?: (v: Vec3) => number }).getSkyLight?.(head);
    return `${mobs}; under ${undergroundAt(bot)} (sky ${sky ?? "-"} at the head ${head.x} ${head.y} ${head.z}); read: flee ${read.flee}, crowd ${read.crowd ?? "-"}, weight ${read.score} of ${read.need}, members ${read.members.map((m) => `${m.name} ${m.distance}`).join(" ")}; the cut's read: flee ${cut.flee}, crowd ${cut.crowd ?? "-"}; ${lastHit}`;
  };
  const hurts: string[] = [];
  const blows: Array<{ t: number; still: boolean }> = [];
  const shots: number[] = [];
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; cause: { name?: string } | null; health: number[]; reaction: string | null; at: number[]; shield?: string };
    const who = d.cause?.name ?? d.damage;
    const now = Date.now();
    if (d.damage === "mob_attack") blows.push({ t: now, still: movedIn(now, 1000) < 0.5 });
    else if (d.damage === "arrow" || d.damage === "mob_projectile") shots.push(now);
    const text = `${secs()}s ${who} ${d.damage} ${d.health[0]}->${d.health[1]} at ${fmt({ x: d.at[0], y: d.at[1], z: d.at[2] })} ${d.reaction ?? "-"} shield ${d.shield ?? "?"}`;
    hurts.push(text);
    note(`HURT ${text}`);
  });
  // Every 100 ms: a zombie of the round's within 3, for the safety read.
  const near: Array<{ t: number; zombie: boolean }> = [];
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
    const line = `keys ${keys} ${state} held ${bot.heldItem?.name ?? "-"} ${arena.body.reflexes.reacting ?? "-"}`;
    if (line !== last || n % 10 === 0) note(`${fmt(p)} h${r1(bot.health)} ${line}; ${mobsSeen().map((e) => `${e.name} ${r1(e.position.distanceTo(p))}`).join(" ")}`);
    last = line;
    n += 1;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("hurt_standing" as never, onCut as never);
  bot.once("death", onDeath);
  bot.on("physicsTick", onTick);
  const cursor = arena.body.events.cursor();
  const track: string[] = [];
  let strays = 0;
  try {
    // 10m4 (`noHang`): the mobs first, then the reflexes on.
    if (spec.noHang) {
      if (spec.lead) for (const [type, p] of spec.lead.mobs) await summonMob(type, p);
      for (const [type, p] of spec.mobs) await summonMob(type, p);
    }
    arena.body.reflexes.start();
    (arena.body.reflexes as unknown as { trail: unknown[] }).trail = [];
    const model = (async (): Promise<void> => {
      let k = 0;
      while (Date.now() - t0 < CASE_MS - 500 && !died && k++ < 40) await arena.body.runProgram("await mc.wait(5000); return mc.observe().position;", { timeoutMs: Math.max(1000, CASE_MS - (Date.now() - t0)) }).catch(() => undefined);
    })();
    if (!spec.noHang) {
      await sleep(400);
      // The reaction that hangs (its await never ends, its abort ignored), then the mobs at hand.
      void (arena.body.reflexes as unknown as TakeOver).takeOver("flee", "9u test: a flight whose await hangs (the test's stand-in for 9m's hung awaits)", 60_000, () => new Promise<string>(() => undefined));
      await eventually(() => arena.body.reflexes.reacting === "flee", "the hung reaction under way", 3000);
      const knobs = spec.hangLegs ? await hangKnobs() : null;
      if (knobs) knobs.legs = spec.hangLegs ?? 0;
      if (spec.lead) {
        for (const [type, p] of spec.lead.mobs) await summonMob(type, p);
        await sleep(spec.lead.ms);
      }
      for (const [type, p] of spec.mobs) await summonMob(type, p);
    }
    // 10m3: the held mobs (NoAI until the first cut), after the others in either order of 10m4's `noHang`.
    for (const [type, p] of spec.held ?? []) await summonMob(type, p, true);
    let lastTrack = 0;
    let heldPlaced = false;
    while (Date.now() - t0 < CASE_MS && !died) {
      const now = Date.now();
      // 10m3: the held mob put `heldOff` west of the bot on the grass row (y 64) just before the cut.
      if (spec.heldOff && !heldPlaced && cuts.length === 0 && now - t0 >= HELD_PLACE_MS) {
        heldPlaced = true;
        const b = bot.entity.position;
        void ow(`tp @e[tag=${HELD_TAG},limit=1] ${(b.x - spec.heldOff).toFixed(2)} 64 ${b.z.toFixed(2)}`).catch(() => undefined);
        note(`HELD put ${spec.heldOff} west of the bot at ${fmt(b)}`);
      }
      lowest = Math.min(lowest, bot.health);
      samples.push({ t: now, p: bot.entity.position.clone() });
      while (samples.length > 0 && now - samples[0].t > 3000) samples.shift();
      const standing = now - t0 >= 2000 && movedIn(now, 2000) < 0.5;
      const struck = blows.some((b) => now - b.t <= 1200);
      if (standing && struck) {
        standingHit += 0.1;
        stretch += 0.1;
        longest = Math.max(longest, stretch);
      } else stretch = 0;
      const p = bot.entity.position;
      near.push({ t: now, zombie: mobsSeen().some((e) => e.name === "zombie" && e.position.distanceTo(p) <= 3) });
      if (now - lastTrack >= 1000 && track.length < 120) {
        lastTrack = now;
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
    for (const [event, f] of flightEvents) bot.removeListener(event as never, f as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("physicsTick", onTick);
    stopHits(bot);
    arena.body.reflexes.stop();
    await Promise.race([arena.body.reflexes.settled(), sleep(5000)]);
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  if (LOG) fs.appendFileSync(LOG, `\n==== ${label} ====\n${started.map((s) => s.text).join("\n")}\n-- ended\n${ended.join("\n")}\n-- lines\n${lines.join("\n")}\n-- ticks\n${ticks.join("\n")}\n`);
  const cutAt = cuts[0]?.t ?? null;
  const afterCut = cutAt === null ? [] : started.filter((s) => s.t >= cutAt);
  // The lowest health after the cut: the hurts' "after" values from then on.
  let lowAfter = healthAtCut;
  if (cutAt !== null) {
    for (const h of hurts) {
      const m = /^([\d.]+)s .* ([\d.]+)->([\d.]+) at /.exec(h);
      if (m && t0 + Number(m[1]) * 1000 >= cutAt - 50) lowAfter = Math.min(lowAfter, Number(m[3]));
    }
  }
  let toSafety: number | null = null;
  if (cutAt !== null) {
    for (const s of near) {
      if (s.t < cutAt) continue;
      const clear = near.filter((q) => q.t >= s.t && q.t <= s.t + 3000);
      if (s.t + 3000 > (near[near.length - 1]?.t ?? 0)) break;
      if (!clear.some((q) => q.zombie) && !blows.some((b) => b.t >= s.t && b.t <= s.t + 3000) && !shots.some((t) => t >= s.t && t <= s.t + 3000)) {
        toSafety = r1((s.t - cutAt) / 1000);
        break;
      }
    }
  }
  const blowsAfter = cutAt === null ? [] : blows.filter((b) => b.t > cutAt);
  return {
    alive: !died,
    lowest: died ? 0 : r1(lowest),
    cuts: cuts.map((c) => c.text),
    firstCut: cutAt === null ? null : secs(cutAt),
    scene,
    deadEnds,
    walls: wallLines,
    wallsBlows: blows.filter((b) => [...wallStretches, ...(wallsFrom !== null ? [{ from: wallsFrom, to: Date.now() }] : [])].some((s) => b.t >= s.from && b.t <= s.to)).length,
    wallsSecs: r1([...wallStretches, ...(wallsFrom !== null ? [{ from: wallsFrom, to: Date.now() }] : [])].reduce((n, s) => n + (s.to - s.from) / 1000, 0)),
    way: way || "none",
    heldSeen,
    healthAtCut: r1(healthAtCut),
    next: afterCut[0]?.text ?? "none",
    nextName: afterCut[0]?.name ?? "none",
    after: afterCut.map((s) => s.name),
    lostAfter: died ? r1(healthAtCut) : r1(Math.max(0, healthAtCut - lowAfter)),
    blowsAfter: blowsAfter.length,
    standingAfter: blowsAfter.filter((b) => b.still).length,
    arrows: shots.length,
    standingHit: r1(standingHit),
    longestStanding: r1(longest),
    toSafety,
    started: started.map((s) => s.text),
    ended,
    lines,
    hurts,
    track,
    end: bot.entity.position.clone()
  };
}

function report(t: { diagnostic(s: string): void }, label: string, o: Watched): void {
  t.diagnostic(`${label}: ${o.alive ? `alive, lowest ${o.lowest}` : "DEAD"}; first cut at ${o.firstCut ?? "-"} s (health ${o.healthAtCut}); next ${o.nextName}; after it ${o.after.join(" > ") || "none"}; lost ${o.lostAfter} after the cut, ${o.blowsAfter} blows (${o.standingAfter} standing), ${o.arrows} arrows in all; ${o.standingHit} s standing while hit (longest ${o.longestStanding}); safety ${o.toSafety ?? "never"} s after the cut; cuts ${o.cuts.join(" | ") || "none"}; the bot at ${fmt(o.end)}`);
  t.diagnostic(`${label} next: ${o.next}`);
  t.diagnostic(`${label} scene at the cut: ${o.scene || "-"}`);
  t.diagnostic(`${label} DEADENDS: ${o.deadEnds.join(" | ") || "none"}`);
  t.diagnostic(`${label} WALLS (${o.wallsBlows} blows in ${o.wallsSecs} s of a group flight's walls; its way: ${o.way}): ${o.walls.join(" | ") || "none"}`);
  t.diagnostic(`${label} started: ${o.started.join(" | ") || "none"}`);
  t.diagnostic(`${label} ended: ${o.ended.join(" | ") || "none"}`);
  t.diagnostic(`${label} hurts: ${o.hurts.join("; ") || "none"}`);
  t.diagnostic(`${label} track: ${o.track.join("; ")}`);
}

interface RepSpec {
  health: number;
  mobs: ReadonlyArray<Mob>;
  /** 10m2: the mobs summoned this long before the rest (the skeleton of "grouparrow", its bow drawn by the time the zombies strike). */
  lead?: { mobs: ReadonlyArray<Mob>; ms: number };
  /** 10m3: the mobs summoned held (NoAI) with the rest, let go at the first cut ("groupwide"). */
  held?: ReadonlyArray<Mob>;
  /** 10m3: how far west of the bot the held mob is put at HELD_PLACE_MS (before the cut). */
  heldOff?: number;
  /** The open flight's next legs that hang (reflexes.ts flightHangKnobs). */
  hangLegs?: number;
  /** 10m4: where the bot starts (START by default). */
  at?: P;
  /** 10m4: no hung reaction first: the mobs summoned, then the reflexes on (the group read's flight at once where they stand). */
  noHang?: boolean;
}

/** reflexes.ts's test hook (9m's). */
async function hangKnobs(): Promise<{ legs: number } | null> {
  const mod = (await import("./reflexes")) as unknown as { flightHangKnobs?: { legs: number } };
  return mod.flightHangKnobs ?? null;
}

async function releaseHung(): Promise<void> {
  const mod = (await import("./reflexes")) as unknown as { releaseHungLegs?: () => void };
  mod.releaseHungLegs?.();
}

async function rep(label: string, spec: RepSpec, t: { diagnostic(s: string): void }): Promise<Watched> {
  const bot = arena.bot;
  await arena.reset();
  const at = spec.at ?? START;
  await layPlace(at);
  await runKit();
  setPerception(bot, VANILLA);
  forgetCaution(bot);
  forgetSpawners(bot);
  await hurtTo(spec.health);
  await ow(`tp ${bot.username} ${at.x} ${at.y} ${at.z} 90 10`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 0.6, "the bot in its place again", 8000);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await clearStrays();
  t.diagnostic(`${label} start: the bot at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food}; mobs ${spec.mobs.map(([n, p]) => `${n} ${fmt(p)}`).join(", ")}${spec.hangLegs ? `; ${spec.hangLegs} flight leg(s) to hang` : ""}`);
  let o: Watched;
  try {
    o = await watch(label, spec);
  } finally {
    const knobs = await hangKnobs();
    if (knobs) knobs.legs = 0;
    await releaseHung();
    await sleep(500);
  }
  report(t, label, o);
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (bot.health <= 0 || !o.alive) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return o;
}

function summary(t: { diagnostic(s: string): void }, name: string, all: Watched[]): void {
  const list = (f: (o: Watched) => unknown): string => all.map(f).join(", ");
  t.diagnostic(`SUMMARY ${name}: alive ${all.filter((o) => o.alive).length}/${all.length}; lowest ${list((o) => o.lowest)}; first cut ${list((o) => o.firstCut ?? "-")} s at health ${list((o) => o.healthAtCut)}; next ${list((o) => o.nextName)}; lost after ${list((o) => o.lostAfter)}; blows after ${list((o) => o.blowsAfter)} (standing ${list((o) => o.standingAfter)}); arrows ${list((o) => o.arrows)}; s standing while hit ${list((o) => o.standingHit)} (longest ${list((o) => o.longestStanding)}); to safety ${list((o) => o.toSafety ?? "never")} s; cuts ${list((o) => o.cuts.length)}; dead ends read ${list((o) => o.deadEnds.filter((d) => / DEADEND /.test(d)).length)}, held ${list((o) => o.deadEnds.filter((d) => / HELD /.test(d)).length)}; walls blows ${list((o) => o.wallsBlows)} in ${list((o) => o.wallsSecs)} s; way ${list((o) => o.way)}`);
}

/** The fix's tree (hurtStanding.ts afterCut); the line's runs measure only. */
const isFix = async (): Promise<boolean> => !!((await import("./hurtStanding")) as unknown as { afterCut?: unknown }).afterCut;
/** 10m2: the cut's group read counts a shooter known by sight or by its arrow (hurtStanding.ts cutShooterKnobs; off: the line). */
const shooterKnownFix = async (): Promise<boolean> => !!((await import("./hurtStanding")) as unknown as { cutShooterKnobs?: { known: boolean } }).cutShooterKnobs?.known;

describe("9u: after the watch's cut, the flight first in danger, the fight at a single mob", () => {
  test("group: three zombies at hand and a skeleton in sight, health 20, the full kit: away from the group at once", { skip: !want("group"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) all.push(await rep(`GROUP rep ${i + 1}`, { health: 20, mobs: [Z1, Z2G, Z3, SK] }, t));
    summary(t, "group", all);
    if (!(await isFix())) return;
    for (const o of all) {
      assert.ok(o.alive, "alive");
      assert.ok(o.firstCut !== null, "the watch cut the hung reaction");
      assert.equal(o.nextName, "flee_group", `the group's flight first after the cut (${o.next})`);
    }
  });

  // 10m2 (docs/phases/10m2.md), bows1's question 5 (the owner's word 2026-12-05: the group's flight holds there): the same group,
  // the skeleton summoned LEAD10M2_MS (default 1200) before the zombies, so that its arrows come in about the cut, as in bows1's
  // one rep in seven (an arrow 0.5 s before the cut, the skeleton 6.6 off, the zombies 0.5 to 1.6: fight_close). Asserted as
  // "group" on 10m2's fix (CUT10M2_SHOOTER=off: the line, not asserted). Not in the default list (CUT9U names it).
  test("grouparrow: the group with the skeleton's arrows coming in about the cut: away from the group at once", { skip: !want("grouparrow"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    const lead = Number(process.env.LEAD10M2_MS ?? 1200);
    for (let i = 0; i < REPS; i++) all.push(await rep(`GROUPARROW rep ${i + 1}`, { health: 20, mobs: [Z1, Z2G, Z3], lead: { mobs: [SK], ms: lead } }, t));
    summary(t, "grouparrow", all);
    if (!(await isFix()) || !(await shooterKnownFix())) return;
    for (const o of all) {
      assert.ok(o.alive, "alive");
      assert.ok(o.firstCut !== null, "the watch cut the hung reaction");
      assert.equal(o.nextName, "flee_group", `the group's flight first after the cut (${o.next})`);
    }
  });

  // 10m4 (docs/phases/10m4.md), the owner's Q169: the group at the start cell 10m2's two reps read as a dead end ("the 3 between it
  // and the way on"). Asserted as "group" on any tree (alive, flee_group next); the dead end reads, the walls and their blows are
  // in the report (FLIGHT10M4_HELD=off: the line, the walls there).
  test("groupend: the group at the cell under the log east of the start, three zombies round it: away through them, not walled in among them", { skip: !want("groupend"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) all.push(await rep(`GROUPEND rep ${i + 1}`, { health: 20, mobs: [...ZE, SK], at: END_AT, noHang: true }, t));
    summary(t, "groupend", all);
    // 10m4's fix (flightWay.ts deadEndHeldKnobs.held; FLIGHT10M4_HELD=off: the line, not asserted): no walls among them.
    if (!deadEndHeldKnobs.held) return;
    for (const o of all) {
      assert.ok(o.alive, "alive");
      assert.ok(!o.deadEnds.some((d) => / DEADEND .*"cells":[123],/.test(d)), `no dead end of 1 to 3 cells among them (${o.deadEnds.join(" | ")})`);
    }
  });

  // 10m3 (docs/phases/10m3.md), the owner's 170: the cut's group read counts the crowd the knockback's block wider. The group with
  // its third zombie 3.4 off at the cut (held until it, then let go). Asserted on the fix (CUT10M3_WIDE=off: the line, not asserted)
  // in the reps where the third is in the bot's view at the cut: one out of it ("kept", behind the bot) is no member of the group
  // read in either arm (7z: a mob the bot does not see is not of the crowd), and the fight where it stands follows both ways.
  test("groupwide: two zombies at hand and the skeleton, the third 3.4 off at the cut: away from the group at once", { skip: !want("groupwide"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) all.push(await rep(`GROUPWIDE rep ${i + 1}`, { health: 20, mobs: [Z1, Z2G, SK], held: [Z3W], heldOff: 3.4 }, t));
    summary(t, "groupwide", all);
    t.diagnostic(`groupwide: the third in view at the cut ${all.map((o) => (o.heldSeen ? "y" : "n")).join(", ")}`);
    if (!(await isFix()) || !cutCrowdKnobs.wide) return;
    assert.ok(all.some((o) => o.heldSeen), "the third in view at the cut in a rep at least");
    for (const o of all) {
      assert.ok(o.alive, "alive");
      assert.ok(o.firstCut !== null, "the watch cut the hung reaction");
      if (o.heldSeen) assert.equal(o.nextName, "flee_group", `the group's flight first after the cut (${o.next})`);
    }
  });

  test("pairlow: two zombies at hand at health 11.3 (fleeAt 12): the low-health flight, not the fight where it stands", { skip: !want("pairlow"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) all.push(await rep(`PAIRLOW rep ${i + 1}`, { health: 11.3, mobs: [Z1, Z2] }, t));
    summary(t, "pairlow", all);
    if (!(await isFix())) return;
    for (const o of all) {
      assert.ok(o.alive, "alive");
      assert.ok(o.firstCut !== null, "the watch cut the hung reaction");
      assert.equal(o.nextName, "flee", `the low-health flight first after the cut (${o.next})`);
    }
  });

  test("pairhang: as pairlow, the flight after the cut hangs too: the bound, the fight where it stands at its cut", { skip: !want("pairhang"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) all.push(await rep(`PAIRHANG rep ${i + 1}`, { health: 11.3, mobs: [Z1, Z2], hangLegs: 1 }, t));
    summary(t, "pairhang", all);
    if (!(await isFix())) return;
    for (const o of all) {
      assert.ok(o.alive, "alive");
      assert.equal(o.nextName, "flee", `the low-health flight first after the cut (${o.next})`);
      assert.ok(o.cuts.length >= 2, `the flight after the cut cut in its turn (${o.cuts.join(" | ")})`);
      assert.ok(o.after.slice(1).includes("fight_close"), `then the fight where it stands (${o.after.join(" > ")})`);
    }
  });

  test("single: one zombie at hand at health 16: no danger, the fight where it stands (9m's, on both trees)", { skip: !want("single"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) all.push(await rep(`SINGLE rep ${i + 1}`, { health: 16, mobs: [Z1] }, t));
    summary(t, "single", all);
    if (!(await isFix())) return;
    for (const o of all) {
      assert.ok(o.alive, "alive");
      assert.ok(o.firstCut !== null, "the watch cut the hung reaction");
      assert.equal(o.nextName, "fight_close", `the fight at hand after the cut (${o.next})`);
    }
  });
});
