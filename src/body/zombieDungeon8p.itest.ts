// Round 8p on the server: the death of z4c-s3 (2026-11-23, 89.76 min, server 3, the line 05dbfd9, "slain by Zombie" at
// (-82, -42, 745)). In full iron with a shield, an iron sword and food, the bot's own mc.digDown(-54) stair came down
// through the east wall of a zombie dungeon (the spawner at (-67, -41, 756), the room x -69..-65, z 753..759, its floor
// at y -42, its ceiling at -37). At 89.178 it stood in the wall's gap at (-63.3, -38, 757.5), its feet 3 above the
// room's floor, five zombies in the room in sight 3.7 to 6 off (three on the spawner's top), none of them able to reach
// it; the spawner 4.55 from its eyes (the dig's reach 4.5). 8g's break_spawner took over ("at most one at hand": none
// within 3) and its mine walked the bot down into the room among them: hit at once (20 to 15.3 in 1 s), the crowd
// flight from five at hand (two more hits in the room, one on the way), 39 blocks through the cave, the one with an iron
// sword after it all the way; then the model's attack, a creeper's fuse with the shield to the creeper and that zombie
// at the back (8 to 3), dead at 89.76.
//
// The place is the fixture 8p-z4c-dungeon, read from server 3's region file r.-1.1.mca after the run (saved a minute
// after the death; regionSite.ts) and laid in place again: the dungeon, the bot's stair down to it, the cave to the
// north and west the flight ran through. The one block the bot stood on at 89.178, the wall's cobblestone at
// (-64, -39, 757) (dug after), is set back. The spawner is set as the game's zombie spawner (its first batch 15 s on).
// The run's kit at 89.178 (full iron, a shield in the off hand and three carried, an iron sword, an iron and a stone
// pickaxe, the stone one held, food, 125 cobblestone), vanilla perception, health 20, food 16. Zombies summoned where
// the run's view of 89.178 had them, the one that dealt 2.5 a blow through full iron with an iron sword (easy's 5 of
// 3 + 5). Cases (DUNGEON8P names them, default "perch,one"; DUNGEON8P_REPS the reps, default 2; DUNGEON8P_MS each
// case's time, default 40 s):
//  1. "perch": the bot where break_spawner took over, the five zombies; the reflexes on, the "model" waits (mc.wait).
//     Asserted: alive; no break_spawner started with more than one of them about the spawner (8g's "at most one at
//     hand" where the walk ends; the line: the walk at 0.3 s with five, the crowd flight from the room at 2.3 s).
//  2. "one": the same with only the nearest zombie in the room (#15745): the spawner is mined (8g's way, kept).
//     Asserted: alive, the spawner gone.
//  3. "three" (named only): three of them (no crowd in full iron: 7z's four): a measure.
//  4. "approach" (named only): the bot on its stair 2 s before (-64.5, -36, 757.5), the five zombies, the run's own
//     program (mc.equip the stone pickaxe, mc.digDown(-54, {maxSteps: 100, direction: "north"})): a measure.
// Measured: alive, the lowest health, the hurts and by what, the reactions, whether the bot went down into the room, the
// spawner's state, the track.
//
// The second part (DUNGEON8P=measure, named only): the coordinator's question (3), fight against flight for 2, 3, 4 and
// 5 zombies at hand, in full iron with an iron sword, with and without a shield, in the open (a hall 29 by 29, 4 high,
// under rock, lit) and in a cave pocket (a room 5 by 5, 3 high, its way out a passage 2 wide past the zombies to a hall).
// "fight": no crowd flight (7z's crowd read off: crowdOff), the body's defend one at a time and its low-health flight as
// ever; "flight": the crowd flight from two at hand on (7z's read forced from two). DUNGEON8P_SIZES, _KITS
// (shield,noshield), _MODES (fight,flight), _PLACES (open,pocket) narrow it; DUNGEON8P_MREPS the reps (2),
// DUNGEON8P_MMS a case's time (60 s; it ends once every zombie is dead).
// The file runs on the line too (the A/B of docs/phases/8p.md).
//
// husk1 (the owner's word of 2026-12-04, docs/phases/husk1.md; DUNGEON8P=husk1, named only): the full kit (full iron,
// an iron sword, a shield) against 4 and 5 husks, and husks and zombies mixed, at hand in the open hall, the tree's own
// rules: the line (plainCrowd.ts kitKindKnobs.husk off: a husk makes 7z's crowd, the flight) against the fix (fought).
// HUSK1_SIZES (4,5), HUSK1_KINDS (husk,mixed), HUSK1_ARMS (line,fix), DUNGEON8P_KREPS the reps (2). Measured: alive, the
// health lost, the time to the last one dead, the crowd flights, the food at the end (a husk's blow brings Hunger).
// Run with: npx tsx tools/coordinator/lockrun.ts 3 "8p dungeon" --limit 60 -- npx tsx --test --test-concurrency=1 src/body/zombieDungeon8p.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { walledCells } from "./breakOff";
import { nearbyEntities } from "./observe";
import { forgetCaution } from "./caution";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { CROWD_KINDS, kitKindKnobs } from "./plainCrowd";
import { forgetSpawners } from "./spawners";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, readSite, siteLookup, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";
import { iron1Knobs } from "./ironReserve";

// iron1: this file measures the stair down at a dungeon, not the iron reserve: the top-up before the lava search (ironTopUp.ts) off.
iron1Knobs.topUp = false;

const ONLY = (process.env.DUNGEON8P ?? "perch,one,kit").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.DUNGEON8P_REPS ?? 2);
const CASE_MS = Number(process.env.DUNGEON8P_MS ?? 40_000);
const LOG = process.env.DUNGEON8P_LOG ?? "";
const SITE = "8p-z4c-dungeon";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

/** The dungeon: its spawner, the room's inside (x -69..-65, y -41..-38, z 753..759). */
const SPAWNER = { x: -67, y: -41, z: 756 };
const MIDDLE = { x: -66.5, y: -40.5, z: 756.5 };
const inRoom = (p: P): boolean => p.x >= -69 && p.x < -64 && p.z >= 753 && p.z < 760 && p.y >= -41.2 && p.y < -37;
/**
 * Where break_spawner took over (89.178): in the east wall's gap, the feet 3 above the room's floor; the run's own x. The
 * spawner is 4.54 from the eyes there, beyond the dig's 4.5, so mine walks first; from the cell's middle (-63.5) it is
 * 4.43 and the line mines it from where it stands (this round's first line runs: unhurt, the zombies then killed from
 * the gap by the defend, none able to reach it).
 */
const PERCH = { x: -63.3, y: -38, z: 757.5 };
/** The wall's cobblestone the bot stood on then (dug after; set back). */
const WALL_TOP = { x: -64, y: -39, z: 757 };
/** The bot on its stair 2 s before (89.141). */
const STAIR = { x: -64.5, y: -36, z: 757.5 };
/** The zombies of the run's view at 89.178, nearest first; #15655 the one with the iron sword. */
const ZOMBIES: Array<P & { id: string; sword?: boolean }> = [
  { id: "15745", x: -65.1, y: -41, z: 756.3 },
  { id: "15656", x: -66.6, y: -40, z: 757.1 },
  { id: "15655", x: -66.7, y: -40, z: 756.5, sword: true },
  { id: "15746", x: -66.7, y: -40, z: 756 },
  { id: "15744", x: -68.2, y: -41, z: 759.4 }
];
const SPAWNER_NBT = `{SpawnData:{entity:{id:"minecraft:zombie"}},Delay:300s}`;
const TAG = "p8";

before(async () => {
  arena = await openArena("Dungeon8p");
  await arena.cmd("difficulty easy");
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await killTagged().catch(() => undefined);
  await unloadSite(ow, readSite(SITE)).catch(() => undefined);
  await measureUnload().catch(() => undefined);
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

async function killTagged(): Promise<void> {
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await ow(`kill @e[tag=${TAG}m]`).catch(() => undefined);
}

/** Every mob and item of the box but the round's own (the world's dark cave spawns its own; the spawner's batches kept near it). */
async function clearStrays(spawnerToo: boolean): Promise<void> {
  const K = readSite(SITE).kept;
  const box = `x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 32}`;
  if (spawnerToo) await ow(`kill @e[type=!minecraft:player,tag=!${TAG},${box}]`).catch(() => undefined);
  else await ow(`kill @e[type=!minecraft:player,type=!minecraft:zombie,type=!minecraft:item,type=!minecraft:experience_orb,tag=!${TAG},${box}]`).catch(() => undefined);
  // A zombie of the world's (not the spawner's: those stand within 8 of it) beyond its room.
  if (!spawnerToo) await ow(`kill @e[type=minecraft:zombie,tag=!${TAG},x=${MIDDLE.x},y=${MIDDLE.y},z=${MIDDLE.z},distance=8..80]`).catch(() => undefined);
}

/** The place laid in place, the wall's block set back, the spawner set (its first batch 15 s on), the bot at `at`. */
async function layDungeon(at: P): Promise<void> {
  const bot = arena.bot;
  const site = readSite(SITE);
  const K = site.kept;
  await ow(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  // The bot waits at the surface over the place while it is laid (inside the box it would be shut in stone).
  await arena.cmd("effect give {bot} minecraft:resistance 90 4 true");
  await arena.cmd("execute in minecraft:overworld positioned -63.5 0 757.5 positioned over motion_blocking_no_leaves run tp {bot} ~ ~ ~");
  await eventually(() => bot.entity.position.y > 0 && Math.abs(bot.entity.position.x + 63.5) < 1 && !!bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z)), "the bot over the place, its chunks in", 30000);
  await sleep(1000);
  await laySite(ow, site);
  await ow(`setblock ${WALL_TOP.x} ${WALL_TOP.y} ${WALL_TOP.z} minecraft:cobblestone`);
  await ow(`setblock ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} minecraft:air`);
  await ow(`setblock ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} minecraft:spawner${SPAWNER_NBT}`);
  await killTagged();
  await clearStrays(true);
  await arena.cmd("time set 9500");
  await arena.cmd("weather clear");
  await ow(`tp ${bot.username} ${at.x} ${at.y} ${at.z} 90 20`);
  await eventually(
    () => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 0.6 && bot.entity.onGround && h.nameAt(SPAWNER) === "spawner" && h.nameAt(WALL_TOP) === "cobblestone" && /air$/.test(h.nameAt({ x: -65, y: -38, z: 757 }) ?? "") && h.nameAt({ x: -66, y: -42, z: 757 }) === "mossy_cobblestone",
    "the bot in its place, the place at the client",
    20000
  );
  await clearStrays(true);
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** The run's kit at 89.178 (its "Tool wear" and inventory; the spoil of gravel, tuff and lapis left out: no junk_out). */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  for (const [slot, item, left] of [["head", "iron_helmet", 158], ["chest", "iron_chestplate", 229], ["legs", "iron_leggings", 218], ["feet", "iron_boots", 184]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 324)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 81)}`);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 81)}`);
  await arena.cmd(`give {bot} ${worn("iron_sword", 186)}`);
  await arena.cmd(`give {bot} ${worn("stone_shovel", 99)}`);
  await arena.cmd(`give {bot} ${worn("stone_sword", 2)}`);
  for (let i = 0; i < 3; i++) await arena.cmd("give {bot} minecraft:shield");
  for (const [item, n] of [["cobblestone", 64], ["cobblestone", 61], ["cobbled_deepslate", 33], ["raw_iron", 11], ["cooked_beef", 8], ["cooked_mutton", 7], ["coal", 6], ["oak_planks", 6], ["arrow", 5], ["string", 5], ["oak_log", 4], ["white_wool", 4], ["oak_door", 3], ["raw_gold", 3], ["feather", 2], ["stick", 2], ["apple", 1], ["crafting_table", 1], ["flint_and_steel", 1], ["furnace", 1], ["golden_helmet", 1], ["iron_ingot", 1], ["water_bucket", 1], ["oak_boat", 1], ["oak_boat", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.slots[8]?.name === "iron_boots" && bot.inventory.items().some((i) => i.name === "oak_boat") && bot.inventory.items().some((i) => i.name === "stone_pickaxe"), "the run's kit", 10000);
  const pick = bot.inventory.items().find((i) => i.name === "stone_pickaxe");
  if (pick) await bot.equip(pick, "hand");
}

async function summonZombie(p: P, tag: string, sword = false, type: "zombie" | "husk" = "zombie"): Promise<void> {
  const eq = sword ? `,equipment:{mainhand:{id:"minecraft:iron_sword",count:1}}` : "";
  const out = await summonArmed(ow, `summon minecraft:${type} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,CanPickUpLoot:0b,IsBaby:0b,Tags:["${tag}"]${eq}}`);
  assert.match(out, /Summoned/, out);
}

const zombiesSeen = (): Array<{ id: number; position: Vec3 }> =>
  Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && (e.name === "zombie" || e.name === "husk") && e.position && e.isValid !== false && (e as { health?: number }).health !== 0) as Array<{ id: number; position: Vec3 }>;

/** The stair the run came down by (x -66 from z 765 to 757, then the step east to the gap), as the reflexes' trail. */
function stairTrail(): Array<{ x: number; y: number; z: number; t: number; air: boolean }> {
  const look = siteLookup(readSite(SITE));
  const empty = (x: number, y: number, z: number): boolean => look(new Vec3(x, y, z))?.boundingBox === "empty";
  const points: P[] = [];
  for (let z = 765; z >= 757; z--) {
    for (let y = -38; y <= -26; y++) {
      if (!empty(-66, y - 1, z) && empty(-66, y, z) && empty(-66, y + 1, z)) {
        points.push({ x: -65.5, y, z: z + 0.5 });
        break;
      }
    }
  }
  points.push({ x: -64.5, y: -36, z: 757.5 }, PERCH);
  const now = Date.now();
  return points.map((p, i) => ({ ...p, t: now - (points.length - 1 - i) * 300, air: true }));
}

// ---- the watch ----------------------------------------------------------------------------------------------

interface Watched {
  alive: boolean;
  lowest: number;
  started: string[];
  lines: string[];
  track: string[];
  hurts: string[];
  by: Record<string, number>;
  /** Seconds to the first step into the room (null: never). */
  intoRoom: number | null;
  /** Seconds to the spawner gone (null: it stands). */
  spawnerGone: number | null;
  zombiesLeft: number;
  /** The first break_spawner's start: its seconds and the zombies within 5 of the spawner then. */
  breakAt: { t: number; about: number } | null;
  end: Vec3;
  program: string;
}

async function watch(label: string, ms: number, program: string | null, stopWhen?: () => boolean, measure = false): Promise<Watched> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  const t0 = Date.now();
  const secs = (): number => r1((Date.now() - t0) / 1000);
  const started: string[] = [];
  const ticks: string[] = [];
  const note = (line: string): void => {
    if (ticks.length < 6000) ticks.push(`${secs()} ${line}`);
  };
  let breakAt: Watched["breakAt"] = null;
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${secs()} ${data.name} (h${r1(bot.health)}): ${String(data.why).slice(0, 220)}`);
    // The mobs that walk up and strike within 5 of the spawner's middle as the body reads them (the dying left out).
    if (data.name === "break_spawner" && !breakAt) breakAt = { t: secs(), about: nearbyEntities(bot, { kind: "hostile", maxDistance: 40 }).filter((e) => CROWD_KINDS.has(e.name) && new Vec3(e.position.x, e.position.y, e.position.z).distanceTo(new Vec3(MIDDLE.x, MIDDLE.y, MIDDLE.z)) <= 5).length };
    note(`REACTION ${data.name}: ${String(data.why).slice(0, 300)}`);
  };
  const onDeath = (): void => {
    died = true;
  };
  const hurts: string[] = [];
  const by: Record<string, number> = {};
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; cause: { name?: string } | null; health: number[]; reaction: string | null; at: number[]; shield?: string };
    const who = d.cause?.name ?? d.damage;
    by[who] = (by[who] ?? 0) + 1;
    const text = `${secs()}s ${who} ${d.health[0]}->${d.health[1]} at ${fmt({ x: d.at[0], y: d.at[1], z: d.at[2] })} ${d.reaction ?? "-"} shield ${d.shield ?? "?"}`;
    hurts.push(text);
    note(`HURT ${text}`);
  });
  const events = ["flight_plan", "staged_walk", "onto_its_block", "recentre_kept", "step_held", "edge_hold", "wedged_replan", "flight_stall", "walls", "creeper_watch"];
  const listeners = events.map((name) => {
    const fn = (...a: unknown[]): void => note(`EVENT ${name} ${JSON.stringify(a[0] ?? null)?.slice(0, 300)}`);
    bot.on(name as never, fn as never);
    return [name, fn] as const;
  });
  let last = "";
  let n = 0;
  let intoRoom: number | null = null;
  const onTick = (): void => {
    const p = bot.entity.position;
    if (intoRoom === null && inRoom(p)) intoRoom = secs();
    if (LOG) {
      const c = bot.controlState;
      const keys = (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
      const pf = bot.pathfinder;
      const state = `${pf.isMoving() ? "M" : ""}${pf.isBuilding() ? "B" : ""}${pf.isMining() ? "D" : ""}${bot.usingHeldItem ? "U" : ""}` || "-";
      const line = `keys ${keys} ${state} held ${bot.heldItem?.name ?? "-"} ${arena.body.reflexes.reacting ?? "-"}`;
      if (line !== last || n % 10 === 0) note(`${fmt(p)} h${r1(bot.health)} ${line}; zombies ${zombiesSeen().map((e) => r1(e.position.distanceTo(p))).join(" ")}`);
      last = line;
    }
    n += 1;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.once("death", onDeath);
  bot.on("physicsTick", onTick);
  const cursor = arena.body.events.cursor();
  const track: string[] = [];
  let outcome = "no program";
  let spawnerGone: number | null = null;
  let strays = 0;
  try {
    arena.body.reflexes.start();
    // The trail the reflexes keep: the run's stair at the dungeon; none in the measure's site (the bot was set there).
    (arena.body.reflexes as unknown as { trail: unknown[] }).trail = measure ? [] : stairTrail();
    const runOne = async (code: string): Promise<string> => {
      const r = await arena.body.runProgram(code, { timeoutMs: Math.max(1000, ms - (Date.now() - t0)) });
      const err = r.error as { code?: string; message?: string } | undefined;
      return `${secs()}s ${r.status}${err ? ` ${err.code}: ${String(err.message).slice(0, 220)}` : ""}${r.value !== undefined ? ` -> ${JSON.stringify(r.value).slice(0, 300)}` : ""}`;
    };
    const model = (async (): Promise<void> => {
      const lines: string[] = [];
      if (program) lines.push(await runOne(program).catch((e: unknown) => `threw ${String(e)}`));
      while (Date.now() - t0 < ms - 500 && !died) {
        lines.push(await runOne("await mc.wait(5000); return mc.observe().position;").catch((e: unknown) => `threw ${String(e)}`));
        if (lines.length > 40) break;
      }
      outcome = lines.slice(0, 12).join(" || ");
    })();
    let lastTrack = 0;
    while (Date.now() - t0 < ms && !died) {
      lowest = Math.min(lowest, bot.health);
      if (spawnerGone === null && h.nameAt(SPAWNER) !== "spawner") spawnerGone = secs();
      if (Date.now() - lastTrack >= 1000 && track.length < 120) {
        lastTrack = Date.now();
        const p = bot.entity.position;
        track.push(`${secs()}s ${fmt(p)} h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"} [${zombiesSeen().map((e) => r1(e.position.distanceTo(p))).join(" ")}]`);
        if (!measure && ++strays % 2 === 0) void clearStrays(false);
      }
      if (stopWhen?.()) break;
      await sleep(100);
    }
    arena.body.interrupt("the case's time is up");
    await Promise.race([model, sleep(3000)]);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("physicsTick", onTick);
    for (const [name, fn] of listeners) bot.removeListener(name as never, fn as never);
    stopHits(bot);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  if (LOG) fs.appendFileSync(LOG, `\n==== ${label} ====\n${started.join("\n")}\n-- lines\n${lines.join("\n")}\n-- program\n${outcome}\n-- ticks\n${ticks.join("\n")}\n`);
  return { alive: !died, lowest: died ? 0 : r1(lowest), started, lines, track, hurts, by, intoRoom, spawnerGone, zombiesLeft: zombiesSeen().length, breakAt, end: bot.entity.position.clone(), program: outcome };
}

function report(t: { diagnostic(s: string): void }, label: string, o: Watched): void {
  const b = o.breakAt as { t: number; about: number } | null;
  t.diagnostic(`${label}: ${o.alive ? `alive, lowest ${o.lowest}` : "DEAD"}; ${o.hurts.length} hurts (${Object.entries(o.by).map(([k, v]) => `${v} ${k}`).join(", ") || "none"}); break_spawner ${b ? `at ${b.t} s with ${b.about} zombies within 5 of the spawner` : "never"}; into the room ${o.intoRoom === null ? "never" : `at ${o.intoRoom} s`}; spawner ${o.spawnerGone === null ? "stands" : `gone at ${o.spawnerGone} s`}; ${o.zombiesLeft} zombies seen at the end, the bot at ${fmt(o.end)}`);
  t.diagnostic(`${label} started: ${o.started.join(" | ") || "none"}`);
  t.diagnostic(`${label} lines: ${o.lines.map((l) => l.slice(0, 500)).join(" | ") || "none"}`);
  t.diagnostic(`${label} hurts: ${o.hurts.join("; ") || "none"}`);
  t.diagnostic(`${label} track: ${o.track.join("; ")}`);
  t.diagnostic(`${label} program: ${o.program}`);
}

/** One rep of a dungeon case: the place, the kit, the zombies (indices into ZOMBIES), the watch. */
async function dungeonRep(label: string, at: P, which: number[], program: string | null, t: { diagnostic(s: string): void }): Promise<Watched> {
  const bot = arena.bot;
  await layDungeon(at);
  await runKit();
  setPerception(bot, VANILLA);
  forgetCaution(bot);
  forgetSpawners(bot);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 2 true");
  await sleep(300);
  // Food 16 as the run's: hunger for a moment.
  await arena.cmd("effect give {bot} minecraft:hunger 2 120 true");
  await eventually(() => bot.food <= 17, "food down to the run's 16", 6000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  for (const i of which) await summonZombie(ZOMBIES[i], TAG, ZOMBIES[i].sword === true);
  await eventually(() => zombiesSeen().length >= which.length, `${which.length} zombies at the client`, 8000);
  await sleep(300);
  t.diagnostic(`${label} start: the bot at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food}; zombies ${zombiesSeen().map((e) => `${fmt(e.position)} ${r1(e.position.distanceTo(bot.entity.position))}`).join(", ")}; the spawner ${r1(Math.hypot(MIDDLE.x - bot.entity.position.x, MIDDLE.y - (bot.entity.position.y + 1.62), MIDDLE.z - bot.entity.position.z))} from the eyes`);
  const o = await watch(label, CASE_MS, program);
  report(t, label, o);
  await killTagged();
  if (bot.health <= 0 || !o.alive) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return o;
}

function summary(t: { diagnostic(s: string): void }, name: string, all: Watched[]): void {
  t.diagnostic(`SUMMARY ${name}: alive ${all.filter((o) => o.alive).length}/${all.length}; flee_group ${all.map((o) => o.started.filter((x) => / flee_group /.test(x)).length).join(", ")}; lowest ${all.map((o) => o.lowest).join(", ")}; hurts ${all.map((o) => o.hurts.length).join(", ")}; break_spawner ${all.map((o) => (o.breakAt ? `${(o.breakAt as { t: number; about: number }).t}s/${(o.breakAt as { t: number; about: number }).about} about` : "never")).join(", ")}; into the room ${all.map((o) => o.intoRoom ?? "never").join(", ")}; spawner gone ${all.map((o) => o.spawnerGone ?? "no").join(", ")}`);
}

describe("z4c-s3: a zombie dungeon met from a gap in its wall, five zombies in it, full iron (8p)", () => {
  test("perch: the bot where break_spawner took over, five zombies below it about the spawner: not walked down into the crowd", { skip: !want("perch"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) {
      if (i > 0) await arena.reset();
      all.push(await dungeonRep(`PERCH rep ${i + 1}`, PERCH, [0, 1, 2, 3, 4], null, t));
    }
    summary(t, "perch", all);
    for (const o of all) {
      assert.ok(o.alive, "alive");
      const b = o.breakAt as { t: number; about: number } | null;
      assert.ok(b === null || b.about <= 1, `no break_spawner's walk to more than one about the spawner (8g's at most one at hand, where the walk ends): ${JSON.stringify(b)}`);
    }
  });

  test("one: the same with one zombie in the room: the spawner is mined (8g's way kept)", { skip: !want("one"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) {
      if (i > 0) await arena.reset();
      all.push(await dungeonRep(`ONE rep ${i + 1}`, PERCH, [0], null, t));
    }
    summary(t, "one", all);
    for (const o of all) {
      assert.ok(o.alive, "alive");
      assert.notEqual(o.spawnerGone, null, "the spawner mined");
    }
  });

  test("three (measure): three zombies in the room, no crowd in full iron", { skip: !want("three"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) {
      if (i > 0) await arena.reset();
      all.push(await dungeonRep(`THREE rep ${i + 1}`, PERCH, [0, 1, 2], null, t));
    }
    summary(t, "three", all);
    for (const o of all) assert.ok(o.alive, "alive");
  });

  test("approach (measure): on the stair 2 s before, the run's own digDown, five zombies in the room", { skip: !want("approach"), timeout: 1_800_000 }, async (t) => {
    const all: Watched[] = [];
    for (let i = 0; i < REPS; i++) {
      if (i > 0) await arena.reset();
      all.push(await dungeonRep(`APPROACH rep ${i + 1}`, STAIR, [0, 1, 2, 3, 4], `await mc.equip("stone_pickaxe"); const r = await mc.digDown(-54, {maxSteps: 100, direction: "north"}); return r;`, t));
    }
    summary(t, "approach", all);
    for (const o of all) assert.ok(o.alive, "alive");
  });
});

// ---- the measure: fight against flight, 2 to 5 zombies, full iron, with and without a shield ----------------

const M = { x: 11200, y: 150, z: 11200 };
const mAt = (x: number, y: number, z: number): P => ({ x: M.x + x, y: M.y + y, z: M.z + z });
const MBOX = { x0: -22, x1: 22, y0: -2, y1: 8, z0: -22, z1: 22 };
const SIZES = (process.env.DUNGEON8P_SIZES ?? "2,3,4,5").split(",").map(Number);
const KITS = (process.env.DUNGEON8P_KITS ?? "shield,noshield").split(",");
const MODES = (process.env.DUNGEON8P_MODES ?? "fight,flight").split(",");
const PLACES = (process.env.DUNGEON8P_PLACES ?? "open,pocket").split(",");
const MREPS = Number(process.env.DUNGEON8P_MREPS ?? 2);
const MMS = Number(process.env.DUNGEON8P_MMS ?? 60_000);

async function measureUnload(): Promise<void> {
  const a = mAt(MBOX.x0, 0, MBOX.z0);
  const b = mAt(MBOX.x1, 0, MBOX.z1);
  await ow(`kill @e[tag=${TAG}m]`).catch(() => undefined);
  await ow(`forceload remove ${a.x} ${a.z} ${b.x} ${b.z}`).catch(() => undefined);
}

async function fillM(lo: [number, number, number], hi: [number, number, number], block: string): Promise<void> {
  const a = mAt(...lo);
  const b = mAt(...hi);
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await ow(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

/**
 * The measure's site: barriers round it, stone inside, then "open": a hall x -14..14, z -14..14, 4 high; "pocket": a room
 * x -2..2, z -2..2, 3 high, its way out a passage 2 wide (z 0..1), 3 high, east from x 3 to 12, into a hall x 13..21, z
 * -20..20, 4 high (with it over 300 cells: a way out for the flight, not 5r's pocket; with a hall half as long the pilot's
 * flight read "a pocket" and walled in). Light blocks keep the world's mobs off; under 4 of rock (below ground: the day's care, no sun to burn
 * the zombies).
 */
async function measureSite(place: string): Promise<void> {
  const a = mAt(MBOX.x0, 0, MBOX.z0);
  const b = mAt(MBOX.x1, 0, MBOX.z1);
  await ow(`forceload add ${a.x} ${a.z} ${b.x} ${b.z}`);
  const { x0, x1, y0, y1, z0, z1 } = MBOX;
  for (const [lo, hi] of [
    [[x0, y0, z0], [x1, y0, z1]],
    [[x0, y1, z0], [x1, y1, z1]],
    [[x0, y0, z0], [x0, y1, z1]],
    [[x1, y0, z0], [x1, y1, z1]],
    [[x0, y0, z0], [x1, y1, z0]],
    [[x0, y0, z1], [x1, y1, z1]]
  ] as Array<[[number, number, number], [number, number, number]]>) await fillM(lo, hi, "barrier");
  await fillM([x0 + 1, y0 + 1, z0 + 1], [x1 - 1, y1 - 1, z1 - 1], "stone");
  await ow(`kill @e[type=!minecraft:player,x=${a.x},y=${M.y + y0},z=${a.z},dx=${b.x - a.x},dy=${y1 - y0},dz=${b.z - a.z}]`).catch(() => undefined);
  const lights: Array<[number, number, number]> = [];
  if (place === "open") {
    await fillM([-14, 0, -14], [14, 3, 14], "air");
    for (let x = -12; x <= 12; x += 6) for (let z = -12; z <= 12; z += 6) lights.push([x, 3, z]);
  } else {
    await fillM([-2, 0, -2], [2, 2, 2], "air");
    await fillM([3, 0, 0], [12, 2, 1], "air");
    await fillM([13, 0, -20], [21, 3, 20], "air");
    lights.push([-2, 2, -2], [2, 2, 2], [6, 2, 0], [10, 2, 1]);
    for (let z = -18; z <= 18; z += 6) lights.push([15, 3, z], [20, 3, z]);
  }
  for (const c of lights) {
    const p = mAt(...c);
    await ow(`setblock ${p.x} ${p.y} ${p.z} minecraft:light[level=15]`);
  }
}

/** Full iron, an iron sword (or `sword`), an iron pickaxe, cobblestone and food; the shield in the off hand with `shield`. */
async function measureKit(shield: boolean, sword = "iron_sword"): Promise<void> {
  const bot = arena.bot;
  await h.wearIron();
  if (shield) await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await h.give(sword);
  await h.give("iron_pickaxe");
  await h.give("cobblestone", 64);
  await h.give("cooked_beef", 16);
  await eventually(() => bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.slots[8]?.name === "iron_boots" && (!shield || bot.inventory.slots[45]?.name === "shield"), "the kit on", 8000);
  const held = bot.inventory.items().find((i) => i.name === sword);
  if (held) await bot.equip(held, "hand");
}

/**
 * Where the zombies stand at the start, at hand (within 2.6): "open" an arc of 100 degrees to the west of the bot, 2.2
 * off; "pocket" the bot at the room's west end, the zombies between it and the passage east.
 */
function zombieSpots(place: string, n: number): Array<[number, number, number]> {
  if (place === "open") {
    const out: Array<[number, number, number]> = [];
    for (let i = 0; i < n; i++) {
      const angle = Math.PI + (n === 1 ? 0 : (-50 + (100 * i) / (n - 1)) * (Math.PI / 180));
      out.push([0.5 + 2.2 * Math.cos(angle), 0, 0.5 + 2.2 * Math.sin(angle)]);
    }
    return out;
  }
  const spots: Array<[number, number, number]> = [[0.5, 0, 0.5], [0.5, 0, -0.9], [0.5, 0, 1.9], [1.7, 0, -0.2], [1.7, 0, 1.2]];
  return spots.slice(0, n);
}

const BOT_AT: Record<string, [number, number, number]> = { open: [0.5, 0, 0.5], pocket: [-1.5, 0, 0.5] };

interface Reflexes8p {
  crowdOff?: unknown;
  dangerNow?: unknown;
}

/** The mode: "fight" with 7z's crowd read off, "flight" with it forced from two zombies at hand, "rule" the tree's own. Undone by the return. */
function setMode(mode: string): () => void {
  const r = arena.body.reflexes as unknown as Reflexes8p;
  if (mode === "rule") return () => undefined;
  const proto = Object.getPrototypeOf(r) as { crowdOff: (list: unknown[]) => boolean; dangerNow: (...a: unknown[]) => { flee: boolean; crowd?: number } };
  if (mode === "fight") r.crowdOff = (): boolean => true;
  else {
    const orig = proto.dangerNow;
    r.dangerNow = function (this: unknown, ...a: unknown[]) {
      const d = orig.apply(this, a);
      if (d.flee) return d;
      const p = arena.bot.entity.position;
      const atHand = zombiesSeen().filter((e) => e.position.distanceTo(p) <= 3).length;
      return atHand >= 2 ? { ...d, flee: true, crowd: atHand } : d;
    };
  }
  return () => {
    delete r.crowdOff;
    delete r.dangerNow;
  };
}

interface Measured {
  alive: boolean;
  lost: number;
  hurts: number;
  /** Seconds to every zombie dead, or null (some left at the case's end). */
  allDead: number | null;
  left: number;
  flights: number;
  defends: number;
}

async function measureRep(t: { diagnostic(s: string): void }, place: string, kit: string, mode: string, n: number, rep: number, kind: "zombie" | "husk" | "mixed" = "zombie"): Promise<Measured & { crowdFlights: number }> {
  const bot = arena.bot;
  const label = `M ${place} ${kit} ${mode} ${n} rep ${rep}`;
  await measureSite(place);
  await arena.cmd("time set 6000");
  const [bx, by, bz] = BOT_AT[place];
  const p0 = mAt(bx, by, bz);
  await ow(`tp ${bot.username} ${p0.x} ${p0.y} ${p0.z} 90 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(p0.x, p0.y, p0.z)) < 0.5 && bot.entity.onGround && h.nameAt(mAt(1, 3, 1)) === (place === "open" ? "air" : "stone"), "the bot in the measure's site", 15000);
  await eventually(() => zombiesSeen().length === 0, "no zombie of the last rep at the client", 8000).catch(() => undefined);
  await measureKit(kit === "shield" || kit === "stone", kit === "stone" ? "stone_sword" : "iron_sword");
  setPerception(bot, VANILLA);
  forgetCaution(bot);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 5000);
  // husk1: husks, or husks and zombies by turns (the first a husk).
  let i = 0;
  for (const [x, y, z] of zombieSpots(place, n)) await summonZombie(mAt(x, y, z), `${TAG}m`, false, kind === "husk" || (kind === "mixed" && i++ % 2 === 0) ? "husk" : "zombie");
  await eventually(() => zombiesSeen().length >= n, `${n} zombies at the client`, 8000);
  const undo = setMode(mode);
  let lastCount = 0;
  let counting = false;
  let allDead: number | null = null;
  const t0 = Date.now();
  const stopWhen = (): boolean => {
    if (!counting && Date.now() - lastCount > 700) {
      counting = true;
      lastCount = Date.now();
      void ow(`execute if entity @e[tag=${TAG}m]`)
        .then((out) => {
          if (!/passed/i.test(out) && allDead === null) allDead = r1((Date.now() - t0) / 1000);
        })
        .catch(() => undefined)
        .finally(() => {
          counting = false;
        });
    }
    return allDead !== null;
  };
  let o: Watched;
  try {
    o = await watch(label, MMS, null, stopWhen, true);
  } finally {
    undo();
  }
  const leftOut = await ow(`execute if entity @e[tag=${TAG}m]`).catch(() => "");
  const left = /passed/i.test(leftOut) ? Number(/(\d+)/.exec(leftOut)?.[1] ?? 0) : 0;
  const m = { alive: o.alive, lost: r1(20 - o.lowest), hurts: o.hurts.length, allDead, left, flights: o.started.filter((s) => / flee_group /.test(s)).length, defends: o.started.filter((s) => / (defend|answer_hit|fight_close) /.test(s)).length, crowdFlights: o.started.filter((s) => / flee_group .*a crowd: /.test(s)).length };
  t.diagnostic(`${label}: ${JSON.stringify(m)}`);
  t.diagnostic(`${label} started: ${o.started.join(" | ")}`);
  t.diagnostic(`${label} hurts: ${o.hurts.join("; ") || "none"}`);
  t.diagnostic(`${label} lines: ${o.lines.map((l) => l.slice(0, 400)).join(" | ") || "none"}`);
  t.diagnostic(`${label} track: ${o.track.slice(0, 40).map((x) => x.replace(/\((-?[\d.]+),(-?[\d.]+),(-?[\d.]+)\)/, (_m, a: string, b: string, c: string) => `(${r1(Number(a) - M.x)},${r1(Number(b) - M.y)},${r1(Number(c) - M.z)})`)).join("; ")}`);
  await ow(`kill @e[tag=${TAG}m]`).catch(() => undefined);
  if (bot.health <= 0 || !o.alive) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return m;
}

describe("the measure: fight against flight, 2 to 5 zombies at hand, full iron and an iron sword (8p)", () => {
  for (const place of PLACES)
    for (const kit of KITS)
      for (const mode of MODES)
        for (const n of SIZES) {
          test(`measure ${place} ${kit} ${mode} ${n}`, { skip: !want("measure"), timeout: 900_000 }, async (t) => {
            const all: Measured[] = [];
            for (let i = 1; i <= MREPS; i++) {
              if (i > 1) await arena.reset();
              all.push(await measureRep(t, place, kit, mode, n, i));
            }
            t.diagnostic(`MEASURE ${place} ${kit} ${mode} ${n}: alive ${all.filter((m) => m.alive).length}/${all.length}; lost ${all.map((m) => m.lost).join(", ")}; hurts ${all.map((m) => m.hurts).join(", ")}; all dead at ${all.map((m) => m.allDead ?? `-(${m.left} left)`).join(", ")} s; flights ${all.map((m) => m.flights).join(", ")}; defends ${all.map((m) => m.defends).join(", ")}`);
          });
        }
});

// ---- the owner's word (2026-11-23): "Yes, a group of zombies can be fought when fully equipped; up to 5 should be
// doable. Put that in a test." The full kit (plainCrowd.ts fullKit: full iron, an iron sword, a shield) against 1 to 5
// zombies at hand in the measure's open hall, the tree's own rules (no mode set): alive, no crowd flight; the health lost
// and the time to the last one dead reported. Beside it the line's rules where the word does not reach: six zombies, and
// four against a stone sword: the crowd flight. DUNGEON8P=kit (with DUNGEON8P_KREPS, default 2).
const KREPS = Number(process.env.DUNGEON8P_KREPS ?? 2);

describe("the owner's word: a group of up to 5 zombies fought in the full kit (8p)", () => {
  for (const n of [1, 2, 3, 4, 5]) {
    test(`kit ${n}: ${n} zombie${n === 1 ? "" : "s"} at hand, full iron, an iron sword and a shield: fought, no crowd flight, alive`, { skip: !want("kit"), timeout: 900_000 }, async (t) => {
      const all: Array<Measured & { crowdFlights: number }> = [];
      for (let i = 1; i <= KREPS; i++) {
        if (i > 1) await arena.reset();
        all.push(await measureRep(t, "open", "shield", "rule", n, i));
      }
      t.diagnostic(`KIT ${n}: alive ${all.filter((m) => m.alive).length}/${all.length}; health lost ${all.map((m) => m.lost).join(", ")}; all dead at ${all.map((m) => m.allDead ?? `-(${m.left} left)`).join(", ")} s; crowd flights ${all.map((m) => m.crowdFlights).join(", ")}`);
      for (const m of all) {
        assert.ok(m.alive, `alive: ${JSON.stringify(m)}`);
        assert.equal(m.crowdFlights, 0, `no crowd flight: ${JSON.stringify(m)}`);
      }
    });
  }
  test("kit 6: six zombies at hand in the full kit: the line's rule, the crowd flight", { skip: !want("kit"), timeout: 900_000 }, async (t) => {
    const all: Array<Measured & { crowdFlights: number }> = [];
    for (let i = 1; i <= KREPS; i++) {
      if (i > 1) await arena.reset();
      all.push(await measureRep(t, "open", "shield", "rule", 6, i));
    }
    t.diagnostic(`KIT 6: alive ${all.filter((m) => m.alive).length}/${all.length}; health lost ${all.map((m) => m.lost).join(", ")}; crowd flights ${all.map((m) => m.crowdFlights).join(", ")}`);
    for (const m of all) assert.ok(m.crowdFlights >= 1, `the crowd flight: ${JSON.stringify(m)}`);
  });
  test("kit stone: four zombies at hand, full iron and a shield but a stone sword: the line's rule, the crowd flight", { skip: !want("kit"), timeout: 900_000 }, async (t) => {
    const all: Array<Measured & { crowdFlights: number }> = [];
    for (let i = 1; i <= KREPS; i++) {
      if (i > 1) await arena.reset();
      all.push(await measureRep(t, "open", "stone", "rule", 4, i));
    }
    t.diagnostic(`KIT stone 4: alive ${all.filter((m) => m.alive).length}/${all.length}; health lost ${all.map((m) => m.lost).join(", ")}; crowd flights ${all.map((m) => m.crowdFlights).join(", ")}`);
    for (const m of all) assert.ok(m.crowdFlights >= 1, `the crowd flight: ${JSON.stringify(m)}`);
  });
});

// ---- husk1, the owner's word (2026-12-04, translated): "yes, take husks into the fight in the full kit". The line
// (kitKindKnobs.husk off) against the fix, husks alone and husks with zombies, 4 and 5 at hand in the open hall.
const HUSK1_SIZES = (process.env.HUSK1_SIZES ?? "4,5").split(",").map(Number);
const HUSK1_KINDS = (process.env.HUSK1_KINDS ?? "husk,mixed").split(",") as Array<"husk" | "mixed">;
const HUSK1_ARMS = (process.env.HUSK1_ARMS ?? "line,fix").split(",");

describe("husk1: husks in the full kit's fight (the owner's word of 2026-12-04)", () => {
  for (const n of HUSK1_SIZES)
    for (const kind of HUSK1_KINDS)
      for (const arm of HUSK1_ARMS) {
        test(`husk1 ${arm} ${kind} ${n}: ${n} ${kind === "husk" ? "husks" : "husks and zombies"} at hand, full iron, an iron sword and a shield: ${arm === "fix" ? "fought, no crowd flight, alive" : "the line's crowd flight"}`, { skip: !want("husk1"), timeout: 900_000 }, async (t) => {
          const all: Array<Measured & { crowdFlights: number; food: number }> = [];
          kitKindKnobs.husk = arm === "fix";
          try {
            for (let i = 1; i <= KREPS; i++) {
              if (i > 1) await arena.reset();
              const m = await measureRep(t, "open", "shield", "rule", n, i, kind);
              all.push({ ...m, food: arena.bot.food });
            }
          } finally {
            kitKindKnobs.husk = true;
          }
          t.diagnostic(`HUSK1 ${arm} ${kind} ${n}: alive ${all.filter((m) => m.alive).length}/${all.length}; health lost ${all.map((m) => m.lost).join(", ")}; all dead at ${all.map((m) => m.allDead ?? `-(${m.left} left)`).join(", ")} s; crowd flights ${all.map((m) => m.crowdFlights).join(", ")}; hurts ${all.map((m) => m.hurts).join(", ")}; food at the end ${all.map((m) => m.food).join(", ")}`);
          for (const m of all) {
            if (arm === "fix") {
              assert.ok(m.alive, `alive: ${JSON.stringify(m)}`);
              assert.equal(m.crowdFlights, 0, `no crowd flight: ${JSON.stringify(m)}`);
            } else assert.ok(m.crowdFlights >= 1, `the line's crowd flight: ${JSON.stringify(m)}`);
          }
        });
      }
});
