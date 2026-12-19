// 15j on z15i-s11's real stronghold and cave (the owner, 2026-12-01: "secure it with itests from the real
// worlds"): the run's world at its death (server-data-11/world.z15i-s11-death, line 20e3637f, 257.8 min) read from its region
// files into the fixture 15j-z15i-s11-stronghold (x -14040..-13900, y -58..8, z -2595..-2430: the stronghold, point
// (-13984, -2512), its portal room's frames round (-13931, -15, -2497), and the cave over and beside it, the run's stair at the
// start's column to y 0 and its hole at (-13979, -7, -2510) over the start's roof). On a pool server (the seed's generation
// there is not block for block z15i-s11's: ores, sculk, mossy bricks differ) the box is put as the fixture has it where the
// world differs by name (the chests and spawners the two share keep their loot and mobs), then kept to a store
// (strongholdCopy.ts) and cloned back before each rep. In the vanilla profile, the reflexes on, the run's localisation held
// (the lines, 2 throws), its 10 eyes, 12e's kit; mc.findStronghold programs until the portal room or the cap, and after a
// stop that is not the time the model's own eye (the lock refuses it).
//   cave: the bot where z15i-s11 first saw the bricks (248.86 min): (-13978.5, -6, -2508.5), on the cave's floor over the
//         start, the start's roof (cracked_stone_bricks at (-13979, -8, -2510)) in sight through the run's hole.
//   foot: the bot at the foot of the run's stair, (-13979.5, 0, -2506.5), the column's scan going down (probed to row 2).
//   lost: as cave, the fix only; once the search has the bot in it, the bot put 50 off in the cave where z15i-s11 fled from
//         creepers at 250.1 min, (-14019.5, -26, -2549.5) (as a flight leaves it): the way back in, then on to the room.
// Arms: line (strongholdReachKnobs.enterFirst off: 14x3) and fix (on). Measured by the test's own clock each second, the
// owner's test (strongholdInside.ts standKind): in it (its floor under the feet, its ceiling over the head), on its roof
// (its floor's blocks under the feet, none of it over the head), or off it; the time to the first second in it; the time
// in it, on its roof, and off it after the first second in it, with the longest stretch off; blocks placed beside the bot
// while on its roof; how far from the first block it went; the frames within 6; deaths; eyes used.
// STRONGHOLD_15J_PARTS (default "cave"), STRONGHOLD_15J_ARMS (default "fix,line"), STRONGHOLD_15J_REPS (default 1),
// STRONGHOLD_15J_CAP (minutes, default 20). Part "survey": the seed's generation on the server read (the palette by name,
// the box, the frames) to STRONGHOLD_15J_DUMP.
// 16e (docs/phases/16e.md): the arm "noHole" is the fix without 16e's climb through the first hole (strongholdReachKnobs.holeClimb
// off: 15j's way in, 16e's line); measured besides: its bricks broken (not its doors, bars, frames) before the first second
// in it and in all.
// Run with: npx tsx tools/coordinator/lockrun.ts 3 "15j drill" --limit 200 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/stronghold15j.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { forgetStronghold, presetStrongholdPoint, strongholdReachKnobs, strongholdTimes } from "./strongholdSearch";
import { forgetStrongholdSightings } from "./strongholdSight";
import { STRONGHOLD_FLOORS, floorUnder, standKind, type InsideCell } from "./strongholdInside";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { readSite } from "./testing/siteFixture";
import { STORE_SHIFT, keep, restore, stored, type StrongholdCopy } from "./testing/strongholdCopy";

const CORNER = { x: -13984, z: -2512 };
/** The first stronghold block z15i-s11 saw (248.86 min), from the cave over it. */
const FIRST = { x: -13979, y: -8, z: -2510 };
const FRAMES = { x: -13931, y: -15, z: -2499 };
const CAVE_START = { x: -13978.5, y: -6, z: -2508.5 };
const FOOT_START = { x: -13979.5, y: 0, z: -2506.5 };
const LOST_AT = { x: -14019.5, y: -26, z: -2549.5 };
const SITE = "15j-z15i-s11-stronghold";
const PARTS = new Set((process.env.STRONGHOLD_15J_PARTS ?? "cave").split(",").map((s) => s.trim()));
type ArmName = "line" | "fix" | "noHole";
const ARMS = (process.env.STRONGHOLD_15J_ARMS ?? "fix,line").split(",").map((s) => s.trim()) as ArmName[];
const REPS = Number(process.env.STRONGHOLD_15J_REPS ?? 1);
const CAP_MIN = Number(process.env.STRONGHOLD_15J_CAP ?? 20);
const EYES = 10;
const HAND_THROWS = 5;

/** The fixture's box (the stronghold and the cave) and a little over the start (strongholdCopy wants a column). */
const COPY: StrongholdCopy = {
  corner: CORNER,
  box: { x0: -14040, x1: -13900, y0: -58, y1: 8, z0: -2595, z1: -2430 },
  column: { x0: -13986, x1: -13974, y0: 9, y1: 12, z0: -2514, z1: -2502 },
  shift: STORE_SHIFT
};

let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
/** A line of the drill: printed, and with STRONGHOLD_15J_LOG appended to that file at once (node:test prints a file's lines at its end). */
function say(line: string): void {
  console.log(line);
  if (process.env.STRONGHOLD_15J_LOG) fs.appendFileSync(process.env.STRONGHOLD_15J_LOG, `${new Date().toISOString().slice(11, 19)} ${line}
`);
}

before(async () => {
  arena = await openArena("Strong15jBot");
  setPerception(arena.bot, VANILLA);
  arena.body.reflexes.start();
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  strongholdReachKnobs.enterFirst = true;
  strongholdReachKnobs.holeClimb = true;
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const BRICKISH = /stone_brick|infested|bookshelf|iron_bars|iron_door|oak_door|end_portal_frame|smooth_stone_slab|cobblestone_stairs|chiseled/;

/** The world's cells as the owner's test reads them (the test's own look). */
function worldCell(): InsideCell {
  return (x, y, z) => {
    const b = arena.bot.blockAt(new Vec3(x, y, z));
    return b ? { name: b.name, open: b.boundingBox === "empty" } : null;
  };
}

/**
 * z15i-s11's box put on this server where the world differs from it by name (bottom up, liquids last, two rounds), the
 * entities in it killed, then kept to the store. Once a server: the store's marker says it is made.
 */
async function laid(): Promise<void> {
  const send = (c: string): Promise<string> => ow(c);
  await arena.cmd("gamemode spectator {bot}");
  await ow(`tp {bot} -13970 -10 -2512`);
  await sleep(15000);
  if (await stored(send, COPY)) {
    say("15J the store of z15i-s11's box is made: restored from it");
    return;
  }
  const site = readSite(SITE);
  const K = site.kept;
  const bot = arena.bot;
  await eventually(() => [K.x0, K.x1].every((x) => [K.z0, K.z1].every((z) => bot.blockAt(new Vec3(x, 0, z)) !== null)), "the box's corners loaded in the client", 60000);
  const name = (state: string): string => state.replace(/^minecraft:/, "").replace(/\[.*$/, "");
  for (let round = 0; round < 2; round++) {
    const set: Array<{ x: number; y: number; z: number; state: string }> = [];
    let unloaded = 0;
    for (const [y, z, runs] of site.rows) {
      for (const [dx, n, i] of runs) {
        const state = site.palette[i];
        for (let k = 0; k < n; k++) {
          const x = K.x0 + dx + k;
          const b = bot.blockAt(new Vec3(x, y, z));
          if (!b) {
            unloaded++;
            continue;
          }
          if (b.name !== name(state)) set.push({ x, y, z, state });
        }
      }
    }
    const liquid = (s: string): boolean => /minecraft:(lava|water|bubble_column)/.test(s);
    set.sort((a, b) => Number(liquid(a.state)) - Number(liquid(b.state)) || a.y - b.y);
    for (let j = 0; j < set.length; j++) {
      const c = set[j];
      await ow(`setblock ${c.x} ${c.y} ${c.z} ${c.state}`);
      if (j % 500 === 0) await new Promise((r) => setImmediate(r));
    }
    say(`15J lay round ${round + 1}: ${set.length} cells set as z15i-s11 had them (${unloaded} unloaded)`);
    if (set.length === 0) break;
    await sleep(3000);
  }
  await ow(`kill @e[type=!minecraft:player,x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0},dz=${K.z1 - K.z0}]`);
  const t = Date.now();
  const n = await keep(send, COPY);
  say(`15J kept to the store in ${n} clones, ${r1((Date.now() - t) / 1000)} s`);
}

/** 12e's kit with the run's eyes: armour worn, sword, shield, pickaxes, blocks, food. */
async function kit(eyes: number): Promise<void> {
  await arena.cmd("advancement revoke {bot} only minecraft:story/follow_ender_eye");
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  for (const [item, n] of [["iron_pickaxe", 1], ["stone_pickaxe", 1], ["diamond_sword", 1], ["cobblestone", 64], ["cobblestone", 64], ["cooked_beef", 32], ["oak_log", 4], ["water_bucket", 1], ["oak_boat", 1], ["birch_door", 3], ["torch", 32]] as const) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd(`give {bot} minecraft:ender_eye ${eyes}`);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:iron_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await arena.cmd("time set day");
  await eventually(() => inventoryCount(arena.bot, "cooked_beef") === 32 && inventoryCount(arena.bot, "ender_eye") === eyes, "the kit", 10000);
}

/** The bot at `at` in survival, landed (a foot of air carved for it in rock, as 14x's inRock). */
async function placeAt(at: { x: number; y: number; z: number }): Promise<void> {
  await arena.cmd("gamemode survival {bot}");
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
  await sleep(1500);
  for (const dy of [0, 1]) await ow(`execute if block ${Math.floor(at.x)} ${at.y + dy} ${Math.floor(at.z)} minecraft:stone run setblock ${Math.floor(at.x)} ${at.y + dy} ${Math.floor(at.z)} minecraft:air`);
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - at.x, arena.bot.entity.position.z - at.z) < 1 && Math.abs(arena.bot.entity.position.y - at.y) < 1.5 && arena.bot.entity.onGround, `landed at ${at.x}, ${at.y}, ${at.z}`, 20000);
  await sleep(2000);
}

interface Rep {
  arm: ArmName;
  found: boolean;
  seconds: number;
  firstS: number | null;
  inFirstS: number | null;
  skillInS: number | null;
  roomS: number | null;
  inS: number;
  roofS: number;
  roofAfterInS: number;
  offAfterInS: number;
  longestOffS: number;
  roofBuilt: number;
  roofMoved: number;
  /** lost: seconds from the bot put in the cave to its first second in it again. */
  backInS: number | null;
  maxFromFirst: number;
  /** 16e: its bricks broken before the first second in it, and in all. */
  bricksIn: number;
  bricks: number;
  deaths: number;
  eyesUsed: number;
  handRefused: number;
  why: string;
}

/** The test's own clock, each second: where the bot stands by the owner's test; blocks placed beside it on the roof. */
function meter(): { lost: () => void; stop: () => Omit<Rep, "arm" | "found" | "seconds" | "skillInS" | "eyesUsed" | "handRefused" | "why"> } {
  const bot = arena.bot;
  const t0 = Date.now();
  const cell = worldCell();
  let firstMs: number | null = null;
  let inFirstMs: number | null = null;
  let roomMs: number | null = null;
  let inS = 0;
  let roofS = 0;
  let roofAfterInS = 0;
  let offAfterInS = 0;
  let longestOffS = 0;
  let offRun = 0;
  let roofBuilt = 0;
  let roofMoved = 0;
  let maxFromFirst = 0;
  let deaths = 0;
  let kind: "inside" | "roof" | "off" = "off";
  let lastRoofAt: Vec3 | null = null;
  let lostMs: number | null = null;
  let backInMs: number | null = null;
  const onPlace = (old: { name?: string; position?: Vec3 } | null, now: { name?: string; boundingBox?: string } | null): void => {
    if (kind !== "roof" || !old?.position || !/^(air|cave_air|water)$/.test(old.name ?? "") || now?.boundingBox !== "block") return;
    if (old.position.offset(0.5, 0.5, 0.5).distanceTo(bot.entity.position) <= 3) roofBuilt++;
  };
  const onDeath = (): void => void deaths++;
  let bricks = 0;
  let bricksIn = 0;
  const onDig = (old: { name?: string; position?: Vec3 } | null, now: { name?: string } | null): void => {
    if (!old?.name || !old.position || now?.name !== "air" || !STRONGHOLD_FLOORS.has(old.name) || /frame|planks/.test(old.name)) return;
    if (old.position.offset(0.5, 0.5, 0.5).distanceTo(bot.entity.position) > 6.5) return;
    bricks++;
    if (inFirstMs === null) bricksIn++;
  };
  bot.on("blockUpdate", onDig as never);
  bot.on("blockUpdate", onPlace as never);
  bot.on("death", onDeath);
  const frameId = bot.registry.blocksByName.end_portal_frame.id;
  const brickIds = Object.values(bot.registry.blocksByName).filter((b) => /stone_bricks$/.test(b.name)).map((b) => b.id);
  const timer = setInterval(() => {
    try {
      const p = bot.entity.position;
      const f = { x: Math.floor(p.x), y: Math.floor(p.y + 0.01), z: Math.floor(p.z) };
      kind = standKind(cell, f.x, f.y, f.z);
      if (kind === "inside") {
        inS++;
        if (inFirstMs === null) inFirstMs = Date.now() - t0;
        if (lostMs !== null && backInMs === null) backInMs = Date.now() - t0 - lostMs;
      }
      if (kind === "roof") {
        roofS++;
        if (inFirstMs !== null) {
          roofAfterInS++;
          if (lastRoofAt) roofMoved += lastRoofAt.distanceTo(p);
          lastRoofAt = p.clone();
        }
      } else lastRoofAt = null;
      if (inFirstMs !== null && kind !== "inside") {
        offAfterInS++;
        offRun++;
        longestOffS = Math.max(longestOffS, offRun);
      } else offRun = 0;
      maxFromFirst = Math.max(maxFromFirst, Math.hypot(p.x - FIRST.x - 0.5, p.y - FIRST.y, p.z - FIRST.z - 0.5));
      if (firstMs === null && bot.findBlocks({ matching: brickIds, maxDistance: 4, count: 4 }).length > 0) firstMs = Date.now() - t0;
      if (roomMs === null && bot.findBlocks({ matching: frameId, maxDistance: 6, count: 1 }).length > 0) roomMs = Date.now() - t0;
    } catch {
      // the bot respawning
    }
  }, 1000);
  return {
    lost: () => {
      lostMs = Date.now() - t0;
      offRun = 0;
    },
    stop: () => {
      clearInterval(timer);
      bot.removeListener("blockUpdate", onPlace as never);
      bot.removeListener("blockUpdate", onDig as never);
      bot.removeListener("death", onDeath);
      const s = (ms: number | null): number | null => (ms === null ? null : r1(ms / 1000));
      return { firstS: s(firstMs), inFirstS: s(inFirstMs), roomS: s(roomMs), inS, roofS, roofAfterInS, offAfterInS, longestOffS, roofBuilt, roofMoved: r1(roofMoved), backInS: s(backInMs), maxFromFirst: r1(maxFromFirst), bricksIn, bricks, deaths };
    }
  };
}

/** One arm: mc.findStronghold until the portal room or the cap; after a stop the model's own eye. */
async function arm(which: ArmName, scanDownFrom?: number, lostAt?: { x: number; y: number; z: number }): Promise<Rep> {
  const bot = arena.bot;
  strongholdReachKnobs.enterFirst = which !== "line";
  strongholdReachKnobs.holeClimb = which !== "noHole";
  forgetStronghold(bot);
  presetStrongholdPoint(bot, CORNER, "the lines", 2, scanDownFrom);
  const m = meter();
  const t0 = Date.now();
  const eyes0 = inventoryCount(bot, "ender_eye");
  let found = false;
  let why = "";
  let hand = 0;
  let handRefused = 0;
  let sameStop = 0;
  let lastStop = "";
  let moved = false;
  const onStep = (line: string): void => {
    const p = bot.entity.position;
    say(`15J     step at (${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)}): ${line.slice(0, 240)}`);
  };
  bot.on("stronghold_search" as never, onStep as never);
  try {
    while (!found && Date.now() - t0 < CAP_MIN * 60_000) {
      // lost: once in it, the bot put in the cave (between two programs, as a flight leaves it).
      if (lostAt && !moved && strongholdTimes(bot)?.insideMs !== undefined) {
        moved = true;
        await ow(`tp {bot} ${lostAt.x} ${lostAt.y} ${lostAt.z}`);
        await eventually(() => Math.hypot(bot.entity.position.x - lostAt.x, bot.entity.position.z - lostAt.z) < 1.5, "put in the cave", 10000);
        m.lost();
        say(`15J   put in the cave at (${lostAt.x}, ${lostAt.y}, ${lostAt.z}), ${r1((Date.now() - t0) / 1000)} s into the rep`);
      }
      const left = lostAt && !moved ? 10 : Math.max(30, Math.min(540, Math.round((CAP_MIN * 60_000 - (Date.now() - t0)) / 1000)));
      const r = await arena.body.runProgram(`return await mc.findStronghold({ maxSeconds: ${left} });`, { timeoutMs: (left + 60) * 1000 });
      const v = r.value as { found?: boolean; stage?: string; stoppedBecause?: string } | undefined;
      found = v?.found === true;
      why = `${r.status}${v?.stage ? ` stage ${v.stage}${v.stoppedBecause ? `, ${v.stoppedBecause.slice(0, 200)}` : ""}` : `: ${String(r.error?.message ?? "").slice(0, 200)}`}`;
      say(`15J   program ${r.status} after ${r1(r.durationMs / 1000)} s at ${JSON.stringify(r.observation.position)}: ${why}`);
      if (r.death) say(`15J   death: ${JSON.stringify(r.death).slice(0, 300)}`);
      if (found || r.status !== "ok" || !v?.stoppedBecause || v.stoppedBecause === "time") continue;
      sameStop = v.stoppedBecause === lastStop ? sameStop + 1 : 0;
      lastStop = v.stoppedBecause;
      if (hand < HAND_THROWS) {
        hand++;
        const t = await arena.body.runProgram(`const r = await mc.useItem("ender_eye"); return r.eye;`, { timeoutMs: 60_000 });
        if (/eyes are locked/.test(String(t.error?.message ?? ""))) handRefused++;
        say(`15J   the model's eye: ${t.status} ${String(t.error?.message ?? JSON.stringify(t.value)).slice(0, 160)}`);
      }
      if (sameStop >= 2) break;
      await sleep(2000);
    }
  } finally {
    bot.removeListener("stronghold_search" as never, onStep as never);
  }
  const times = strongholdTimes(bot);
  if (found) await sleep(5000);
  const got = m.stop();
  return { arm: which, found, seconds: r1((Date.now() - t0) / 1000), skillInS: times?.insideMs !== undefined ? r1(times.insideMs / 1000) : null, eyesUsed: eyes0 - inventoryCount(bot, "ender_eye"), handRefused, why, ...got };
}

function report(label: string, r: Rep): void {
  say(
    `15J ${label} ${r.arm}: ${r.found ? "portal room" : "NOT found"} in ${r.seconds} s (frames within 6 at ${r.roomS ?? "-"} s); first brick within 4 at ${r.firstS ?? "-"} s; ` +
      `first in it (floor and ceiling) at ${r.inFirstS ?? "-"} s (the search's ${r.skillInS ?? "-"} s); in it ${r.inS} s, on its roof ${r.roofS} s (after the first in ${r.roofAfterInS} s, ${r.roofMoved} blocks moved, ${r.roofBuilt} placed there), ` +
      `out of it after the first in ${r.offAfterInS} s (longest ${r.longestOffS} s)${r.backInS !== null ? `; back in ${r.backInS} s after put in the cave` : ""}; its bricks broken ${r.bricksIn} before the first in, ${r.bricks} in all; furthest from the first block ${r.maxFromFirst}; deaths ${r.deaths}; eyes used ${r.eyesUsed} (${r.handRefused} hand throws refused); ${r.why.slice(0, 200)}`
  );
}

const BRICK = (n: string): boolean => BRICKISH.test(n);

describe("15j: z15i-s11's stronghold under the cave", { timeout: 6 * 60 * 60 * 1000 }, () => {
  test("survey: the seed's generation on this server", { skip: !PARTS.has("survey") }, async () => {
    const out: string[] = [];
    await arena.cmd("gamemode spectator {bot}");
    await ow(`tp {bot} ${CORNER.x + 4} 0 ${CORNER.z + 4}`);
    await sleep(20000);
    const bot = arena.bot;
    const counts = new Map<string, number>();
    const ids = Object.values(bot.registry.blocksByName).filter((b) => BRICK(b.name)).map((b) => b.id);
    const found = bot.findBlocks({ matching: ids, maxDistance: 140, count: 80000 }).filter((b) => b.y <= 60 && b.y >= -64);
    for (const b of found) {
      const n = bot.blockAt(b)?.name ?? "?";
      counts.set(n, (counts.get(n) ?? 0) + 1);
    }
    out.push(`palette-like blocks within 140: ${found.length}: ${[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} ${c}`).join(", ")}`);
    const frames = bot.findBlocks({ matching: bot.registry.blocksByName.end_portal_frame.id, maxDistance: 140, count: 12 });
    out.push(`frames: ${frames.map((f) => `(${f.x}, ${f.y}, ${f.z})`).join(" ")}`);
    const file = process.env.STRONGHOLD_15J_DUMP ?? "stronghold15j-survey.txt";
    fs.writeFileSync(file, out.join("\n"));
    say(`15J survey written to ${file}: ${out.join(" | ").slice(0, 600)}`);
  });

  for (const part of ["cave", "foot", "lost"] as const) {
    test(`${part}: line against fix on z15i-s11's stronghold and cave`, { skip: !PARTS.has(part) }, async () => {
      const send = (c: string): Promise<string> => ow(c);
      await laid();
      const reps: Rep[] = [];
      for (let rep = 0; rep < REPS; rep++) {
        for (const which of part === "lost" ? (["fix"] as const) : ARMS) {
          await arena.cmd("gamemode spectator {bot}");
          await ow(`tp {bot} -13970 -10 -2512`);
          await restore(send, COPY);
          await sleep(3000);
          const under = floorUnder(worldCell(), FIRST.x, FIRST.y + 1, FIRST.z);
          say(`15J ${part} rep ${rep + 1} ${which}: restored; over the first block ${arena.bot.blockAt(new Vec3(FIRST.x, FIRST.y + 1, FIRST.z))?.name}, under that cell ${under}; the frames ${arena.bot.blockAt(new Vec3(FRAMES.x, FRAMES.y, FRAMES.z))?.name}`);
          await placeAt(part === "foot" ? FOOT_START : CAVE_START);
          await kit(EYES);
          forgetStrongholdSightings(arena.bot);
          const r = await arm(which, part === "foot" ? 38 : undefined, part === "lost" ? LOST_AT : undefined);
          report(`${part} rep ${rep + 1}`, r);
          reps.push(r);
        }
      }
      for (const r of reps) report(`${part} summary`, r);
      for (const r of reps.filter((x) => x.arm !== "line")) {
        assert.ok(r.found && r.deaths === 0, JSON.stringify(r));
        assert.equal(r.eyesUsed, 0);
      }
    });
  }
});
