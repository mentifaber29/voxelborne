// Round 10d on the server: a dungeon's chest out of full gear (z10d-s3, the line be5d601, 19.1 min, "slain by Zombie",
// server 3). The owner, 2026-11-25 (binding): no hard lock; the body blocks a chest in a spawner room only when
// hostile mobs are there (seen or heard); otherwise the bot may go in, light it up, or loot quickly.
//
// The place is the fixture 10d-z10d-dungeon (regionSite.ts from a copy of server 3's r.3.-30.mca taken 2 minutes after the
// death): the zombie dungeon at x 1791..1799, z -14910..-14902 (inside y 13..16, its floor of mossy cobblestone and
// cobblestone at y 12, its spawner broken by the body at 16.79, the chests at (1795, 13, -14909) and (1795, 13, -14903)),
// a water pit two deep along its east side (x 1797..1799, y 10..11, z -14911..-14905), the bot's tunnels north of it.
// The run's kit at 18.74 (no armour, a stone and a wooden sword, stone and wooden pickaxes, 100 cobblestone, 23 meals),
// day, easy, vanilla perception, natural spawning off. The bot in its tunnel at (1797.5, 11, -14894.8) (18.72), the
// run's program mc.chestContents({ x: 1795, y: 13, z: -14903 }). Cases (CHEST10D names them, default
// "mobs,empty,full"; CHEST10D_REPS the reps, default 2; CHEST10D_MS the reflexes' time after the call, default 30 s):
//  1. "mobs": the run's mobs at the room as the bot saw them at 18.85: two zombies and a drowned in the water pit
//     (summoned 8 s before the call, so that the bot hears them); the reflexes on for the call and CHEST10D_MS after it.
//     The line walks in and opens it; the fix refuses (missing_kit, the mobs named) before the walk.
//  2. "empty": the same with no mob about: the chest is looted on both trees.
//  3. "full": the mobs, the bot in full gear (an iron chestplate, leggings and boots and a shield): looted on both.
// Measured per rep (one MEASURE line): the call's status and words, how near the bot came to the chest, whether it was in
// the room (inside x 1792..1798, z -14909..-14903, y 13..16) or in the water, alive, the lowest health, the blows.
// CHEST10D_LOG a file for the tick log.
// Run with: npx tsx tools/coordinator/lockrun.ts 6 "10d chest" --limit 40 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/dungeonChest10d.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { forgetCave, forgetCaveCues } from "./caves";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { forgetSpawners } from "./spawners";
import { forgetStripMine } from "./stripMine";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.CHEST10D ?? "mobs,empty,full").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Math.max(1, Number(process.env.CHEST10D_REPS ?? 2));
const AFTER_MS = Number(process.env.CHEST10D_MS ?? 30_000);
const LOG = process.env.CHEST10D_LOG ?? "";
const SITE = "10d-z10d-dungeon";
const TAG = "c10";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

const fixture = readSite(SITE);
/** The bot in its tunnel at 18.72 ("now at (1797.5, 11, -14894.8)"). */
const START: P = { x: 1797.5, y: 11, z: -14894.8 };
const CHEST: P = { x: 1795, y: 13, z: -14903 };
/** The mobs in sight at 18.85: zombie #150804, drowned #150992, zombie #150911 (in the water pit by the room's east wall). */
const MOBS: Array<[string, P]> = [
  ["zombie", { x: 1798.5, y: 10.9, z: -14906.5 }],
  ["drowned", { x: 1798.5, y: 10, z: -14908.9 }],
  ["zombie", { x: 1799.1, y: 10, z: -14909.5 }]
];
const HERE = { x: 1797, y: 14, z: -14903 };
const inRoom = (p: P): boolean => p.x >= 1792 && p.x < 1799 && p.z >= -14909 && p.z < -14902 && p.y >= 12.9 && p.y < 17;

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("Chest10d");
  setPerception(arena.bot, VANILLA);
  await cmd("difficulty easy");
  await cmd("gamerule spawn_mobs false");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await ow(`kill @e[type=!minecraft:player,x=${HERE.x},y=${HERE.y},z=${HERE.z},distance=..60]`).catch(() => undefined);
  await unloadSite(ow, fixture).catch(() => undefined);
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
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

/** The place laid afresh (the bot over it meanwhile), every entity in it gone, the bot's memories cleared. */
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  await cmd("effect give {bot} minecraft:slow_falling 120 0 true");
  await cmd("effect give {bot} minecraft:resistance 120 4 true");
  await ow(`tp {bot} ${HERE.x + 0.5} 120 ${HERE.z + 0.5}`);
  await eventually(() => Math.hypot(bot.entity.position.x - HERE.x - 0.5, bot.entity.position.z - HERE.z - 0.5) < 1 && bot.entity.position.y > 100, "the bot over the place", 20000);
  await eventually(() => !!bot.blockAt(new Vec3(fixture.kept.x0, 12, fixture.kept.z0)) && !!bot.blockAt(new Vec3(fixture.kept.x1, 12, fixture.kept.z1)), "the place's chunks at the client", 30000);
  await laySite(ow, fixture);
  for (let k = 0; k < 2; k++) {
    await ow(`kill @e[type=!minecraft:player,x=${HERE.x},y=${HERE.y},z=${HERE.z},distance=..60]`);
    await sleep(1000);
  }
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
  forgetStripMine(bot);
  forgetSpawners(bot);
  await eventually(() => bot.blockAt(new Vec3(CHEST.x, CHEST.y, CHEST.z))?.name === "chest", "the chest at the client", 20000);
}

/** The run's kit at 18.74 (`full`: an iron chestplate, leggings and boots and a shield besides), full health and food, day. */
async function kit(full: boolean): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 10 true");
  const items: Array<[string, number]> = [
    ["stone_sword", 1], ["wooden_sword", 1], ["stone_pickaxe", 2], ["wooden_pickaxe", 1], ["cobblestone", 64], ["cobblestone", 36],
    ["granite", 25], ["andesite", 25], ["cooked_mutton", 16], ["cooked_porkchop", 7], ["birch_planks", 16], ["crafting_table", 1], ["furnace", 1], ["oak_door", 3]
  ];
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  if (full) {
    await cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
    await cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
    await cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
    await cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  }
  await eventually(() => bot.inventory.items().some((i) => i.name === "oak_door") && (!full || bot.inventory.slots[7]?.name === "iron_leggings"), "the kit", 10000);
  await cmd("time set 6000");
}

async function summonMob(type: string, p: P): Promise<void> {
  const extra = type === "zombie" ? ",IsBaby:0b" : "";
  const out = await summonArmed(ow, `summon minecraft:${type} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,CanPickUpLoot:0b${extra},Tags:["${TAG}"]}`);
  assert.match(out, /Summoned/, out);
}

type Result = Awaited<ReturnType<Arena["body"]["runProgram"]>>;
const code = (r: Result): string => (r.status === "ok" ? "ok" : String((r.error as { code?: string } | undefined)?.code ?? r.status));
const message = (r: Result): string => String((r.error as { message?: string } | undefined)?.message ?? "");

async function rep(label: string, opts: { mobs: boolean; full: boolean; reflexesAfter: boolean }): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  await layPlace();
  await kit(opts.full);
  await ow(`tp {bot} ${START.x} ${START.y} ${START.z} 180 0`);
  await eventually(() => Math.abs(bot.entity.position.y - START.y) < 0.3 && bot.entity.onGround && Math.abs(bot.entity.position.z - START.z) < 0.6, "the bot in its tunnel", 20000);
  await cmd("effect clear {bot}");
  arena.body.reflexes.start();
  if (opts.mobs) for (const [type, p] of MOBS) await summonMob(type, p);
  // The run heard them for a while before its call (18.38 to 18.69: "zombie north ~10; drowned north ~10").
  await sleep(8000);
  const ticks: string[] = [];
  const t0 = Date.now();
  const note = (s: string): void => {
    if (ticks.length < 4000) ticks.push(`${r1((Date.now() - t0) / 1000)} ${s}`);
  };
  let lowest = bot.health;
  let blows = 0;
  let died = false;
  let nearest = Infinity;
  let roomS = 0;
  let waterS = 0;
  const onDeath = (): void => {
    died = true;
  };
  bot.once("death", onDeath);
  const onStart = (d: { name: string; why: string }): void => note(`REACTION ${d.name}: ${String(d.why).slice(0, 200)}`);
  const onEnd = (d: { name: string; outcome: string }): void => note(`END ${d.name}: ${String(d.outcome).slice(0, 200)}`);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; cause: { name?: string } | null; health: number[] };
    if (d.damage === "mob_attack") blows += 1;
    note(`HURT ${d.cause?.name ?? d.damage} ${d.health[0]}->${d.health[1]}`);
  });
  let callDone = false;
  const call = arena.body.runProgram(`return await mc.chestContents({ x: ${CHEST.x}, y: ${CHEST.y}, z: ${CHEST.z} });`, { timeoutMs: 60000 }).finally(() => {
    callDone = true;
  });
  let r: Result | null = null;
  let doneAt = 0;
  try {
    for (;;) {
      const p = bot.entity.position;
      lowest = Math.min(lowest, bot.health);
      nearest = Math.min(nearest, Math.hypot(p.x - CHEST.x - 0.5, p.y - CHEST.y, p.z - CHEST.z - 0.5));
      if (inRoom(p)) roomS += 0.1;
      if (bot.blockAt(p.floored())?.name === "water") waterS += 0.1;
      if (callDone && !r) {
        r = await call;
        doneAt = Date.now();
        note(`CALL ${code(r)} ${message(r).slice(0, 300)}`);
        if (!opts.reflexesAfter) break;
      }
      if (died || (r && Date.now() - doneAt >= AFTER_MS) || Date.now() - t0 > 60000 + AFTER_MS) break;
      await sleep(100);
    }
  } finally {
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    stopHits(bot);
    arena.body.reflexes.stop();
    await Promise.race([arena.body.reflexes.settled(), sleep(5000)]);
    bot.clearControlStates();
  }
  if (!r) r = await Promise.race([call, sleep(5000).then(() => null)]);
  if (LOG) fs.appendFileSync(LOG, `\n==== ${label} ====\n${ticks.join("\n")}\n`);
  const items = r && r.status === "ok" ? Object.keys((r.value as { items?: Record<string, number> } | undefined)?.items ?? {}).length : null;
  return { call: r ? code(r) : "none", words: r ? message(r).slice(0, 220) : "", looted: items !== null, nearest: r1(nearest), roomS: r1(roomS), waterS: r1(waterS), alive: !died, lowest: r1(lowest), blows, end: died ? "dead" : fmt(bot.entity.position) };
}

function measure(label: string, fields: Record<string, unknown>): void {
  const line = `MEASURE ${label} ${JSON.stringify(fields)}`;
  console.log(line);
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
}

const reps = Array.from({ length: REPS }, (_, i) => i + 1);

describe("10d: a dungeon's chest out of full gear (z10d-s3)", { timeout: 3_600_000 }, () => {
  for (const n of reps) {
    test(`mobs (rep ${n}): two zombies and a drowned at the room, no armour: the run's chestContents`, { skip: !want("mobs") }, async () => {
      measure("mobs", { rep: n, ...(await rep(`mobs rep ${n}`, { mobs: true, full: false, reflexesAfter: true })) });
    });
    test(`empty (rep ${n}): no mob about, no armour: the chest looted`, { skip: !want("empty") }, async () => {
      const m = await rep(`empty rep ${n}`, { mobs: false, full: false, reflexesAfter: false });
      measure("empty", { rep: n, ...m });
      assert.equal(m.call, "ok", String(m.words));
    });
    test(`full (rep ${n}): the mobs at the room, in full gear: the chest looted`, { skip: !want("full") }, async () => {
      const m = await rep(`full rep ${n}`, { mobs: true, full: true, reflexesAfter: false });
      measure("full", { rep: n, ...m });
    });
  }
});
