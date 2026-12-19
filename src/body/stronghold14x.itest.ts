// 14x on z14d-s4's stronghold: the seed's own (mcagent-eval, its point (-12880, -6528) on every pool server), kept as it
// generated (strongholdCopy.ts: cloned to a store before any arm, cloned back before each rep). In the vanilla profile,
// the reflexes on. Each arm starts where z14d-s4's last leg left the bot at 283.4 min, (-12873.5, 25, -6500.3), 24 south
// of the start's column, in the rock under the sea, with the run's localisation in the search's memory (the lines, 4
// throws) and the run's 10 eyes; then mc.findStronghold programs as the model ran them, and after each stop that is not
// the time the model's own eye (mc.useItem("ender_eye")) as z14d-s4's model threw five after "the corner was wrong".
//   line:   strongholdColumnKnobs off (the stair down only; no lock).
//   probes: the owner's procedure alone (the stair down with the probes every 5th row; the eye lock), no scan up.
//   fix:    all on (the column up first from under the highest start floor and the climb in through its floor, then
//           down with the probes; the eye lock).
// Measured: found (the portal room), seconds to the first stronghold block (within 3) and to the frames (within 6), eyes
// used, the hand's throws made and refused, deaths, blocks dug. Printed as `14X ...` lines; asserted only that the fix
// reaches the portal room alive and uses no eye. The probes arm answers the owner's question on this stronghold.
// STRONGHOLD_14X_REPS (default 1), STRONGHOLD_14X_ARMS (default "line,probes,fix"), STRONGHOLD_14X_CAP (minutes, default 25).
// Part "above" (STRONGHOLD_14X_PARTS=above): the probes' cost from the surface, on a stronghold of the seed whose start
// lies deep (its point (-688, 1760), the start's top at y -9, land over it): the fix with the probes against the fix
// without them, from the ground over the column, until the first stronghold block (the search's own clock), REPS each.
// 16e (docs/phases/16e.md): the arm "noHole" is the fix without 16e's climb through the first hole (15j's way in, the line);
// the under part's default arms "noHole,fix". Measured besides: the stronghold's bricks broken before the first second in
// it and in all, the first second in it by the owner's test (strongholdInside.ts standKind: its floor under the feet, its
// ceiling over the head) on the test's own clock and the search's, and the seconds on its roof (with their cells). The under
// part's start is checked each rep (the feet at (-12878, 34, -6522), the wall's cracked brick in sight; else put there again)
// and the kit carries 16 coal (with none the cook reflex mined the coal ore over the head before the search's first look in
// later arms of a process, and the search began out of sight of the wall). STRONGHOLD_14X_TRACE=1: the feet's cell and the
// body's events over each arm's first 8 s, and the search's own read of its block near before the first program.
// STRONGHOLD_14X_LOG=<file>: every line as it comes.
// Run with: npx tsx tools/coordinator/lockrun.ts 7 "14x drill" --limit 150 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/stronghold14x.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, perceptionOf, setPerception } from "./perception";
import { forgetStronghold, presetStrongholdPoint, strongholdBlockNear, strongholdReachKnobs, strongholdTimes } from "./strongholdSearch";
import { forgetStrongholdSightings } from "./strongholdSight";
import { STRONGHOLD_BLOCKS, strongholdColumnKnobs } from "./strongholdPlan";
import { standKind, type InsideCell } from "./strongholdInside";
import { blockInSight, eyePosition } from "./sight";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { STORE_SHIFT, copyKept, keep, restore, stored, type StrongholdCopy } from "./testing/strongholdCopy";

const CORNER = { x: -12880, z: -6528 };
/** Where z14d-s4's last leg toward the start's column left the bot (283.4 min): 24 south of it, at y 25. */
const ARRIVAL = { x: -12873.5, y: 25, z: -6500.5 };
const REPS = Number(process.env.STRONGHOLD_14X_REPS ?? 1);
// 14x2: "noReach" is 14x's fix without the explorer's way to frontier no seen way reaches (the merged line 3fcb7e22).
// 14x3: "noOwn" is 14x2's fix without 14x3's own frontier first, stuck-swim rule and tunnel keep (the merged line c603f3df).
// 16e: "noHole" is the fix without the climb through the first hole (strongholdReachKnobs.holeClimb off: 15j's way in).
type ArmName = "line" | "probes" | "fix" | "fixNoProbes" | "noReach" | "noOwn" | "noHole";
const PARTS = new Set((process.env.STRONGHOLD_14X_PARTS ?? "arrival").split(",").map((s) => s.trim()));
const ARMS = (process.env.STRONGHOLD_14X_ARMS ?? "line,probes,fix").split(",").map((s) => s.trim()) as ArmName[];
const CAP_MIN = Number(process.env.STRONGHOLD_14X_CAP ?? 25);
/** The eyes z14d-s4 carried at the start's column. */
const EYES = 10;
/** The model's own throws after a stop, at most (z14d-s4's model threw five). */
const HAND_THROWS = 5;

/**
 * The stronghold's pieces' box (the start chunk's structure data: x -12985..-12822, y 23..47, z -6577..-6459) and a
 * margin; the column round the start, the ring and the arrival from the floor of the world to over the sea, where the
 * arms dig.
 */
const COPY: StrongholdCopy = {
  corner: CORNER,
  box: { x0: -12990, x1: -12817, y0: 18, y1: 52, z0: -6582, z1: -6454 },
  column: { x0: -12896, x1: -12856, y0: -64, y1: 66, z0: -6546, z1: -6494 },
  shift: STORE_SHIFT
};

let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

before(async () => {
  arena = await openArena("Strong14xBot");
  setPerception(arena.bot, VANILLA);
  arena.body.reflexes.start();
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  strongholdColumnKnobs.both = true;
  strongholdReachKnobs.on = true;
  strongholdReachKnobs.swing = true;
  strongholdReachKnobs.ownFirst = true;
  strongholdReachKnobs.stuckWater = true;
  strongholdReachKnobs.tunnelKeep = true;
  strongholdReachKnobs.holeClimb = true;
  strongholdColumnKnobs.probes = true;
  strongholdColumnKnobs.eyeLock = true;
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** In the rock at (x, y, z): a cell of air for the feet and the head carved there (12e's inRock). */
async function inRock(x: number, y: number, z: number): Promise<void> {
  await arena.cmd(`gamemode survival {bot}`);
  await ow(`tp {bot} ${x} ${y + 30} ${z}`);
  await sleep(2000);
  const fx = Math.floor(x);
  const fz = Math.floor(z);
  for (let i = 0; i < 20; i++) {
    const a = await ow(`setblock ${fx} ${y} ${fz} minecraft:air`);
    const b = await ow(`setblock ${fx} ${y + 1} ${fz} minecraft:air`);
    if (!/not loaded|Cannot place/.test(a + b)) break;
    await sleep(500);
  }
  await ow(`tp {bot} ${x} ${y} ${z}`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - x, arena.bot.entity.position.z - z) < 1 && Math.abs(arena.bot.entity.position.y - y) < 1.5, `in the rock at ${x}, ${y}, ${z}`, 20000);
  await sleep(3000);
}

/** 12e's kit with the run's eyes: armour worn, sword, shield, pickaxes, blocks, food. */
async function kit(eyes: number, coal = 0): Promise<void> {
  await arena.cmd("advancement revoke {bot} only minecraft:story/follow_ender_eye");
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  for (const [item, n] of [["iron_pickaxe", 1], ["stone_pickaxe", 1], ["diamond_sword", 1], ["cobblestone", 64], ["cobblestone", 64], ["cooked_beef", 32], ["oak_log", 4], ["water_bucket", 1], ["oak_boat", 1], ["birch_door", 3]] as const) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd(`give {bot} minecraft:ender_eye ${eyes}`);
  if (coal > 0) await arena.cmd(`give {bot} minecraft:coal ${coal}`);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:iron_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await arena.cmd("time set day");
  await eventually(() => inventoryCount(arena.bot, "cooked_beef") === 32 && inventoryCount(arena.bot, "ender_eye") === eyes, "the kit", 10000);
}

/** The column's blocks as generated, y 10 to 50 at the start's middle and the arrival (the test's own look, a spectator). */
function columnWords(x: number, z: number): string {
  const out: string[] = [];
  let last = "";
  let from = 0;
  for (let y = 50; y >= 10; y--) {
    const n = arena.bot.blockAt(new Vec3(x, y, z))?.name ?? "?";
    if (n !== last) {
      if (last) out.push(`${last} ${from}..${y + 1}`);
      last = n;
      from = y;
    }
  }
  out.push(`${last} ${from}..10`);
  return out.join(", ");
}

interface Rep {
  arm: ArmName;
  found: boolean;
  firstS: number | null;
  /** The search's own clock to its first stronghold block, and the probes' digs (their step lines' sum). */
  skillFirstS: number | null;
  probeDug: number;
  roomS: number | null;
  seconds: number;
  eyesUsed: number;
  handThrows: number;
  handRefused: number;
  handCut: number;
  searchThrows: number;
  deaths: number;
  dug: number;
  /** 16e: the stronghold's bricks broken before the first second in it, and in all; the first second in it (the test's own clock and the search's); the seconds on its roof. */
  bricksIn: number;
  bricks: number;
  inFirstS: number | null;
  skillInS: number | null;
  roofS: number;
  /** 16e: where the seconds on its roof were (the feet's cells, seconds each). */
  roofAt: string;
  why: string;
}

/** The test's own clock: a stronghold block within 3 below y 48 (the start's top), a frame within 6; digs, deaths. */
function meter(): { stop: () => { dug: number; deaths: number; firstMs: number | null; roomMs: number | null; bricksIn: number; bricks: number; inFirstMs: number | null; roofS: number; roofAt: string } } {
  const bot = arena.bot;
  const t0 = Date.now();
  let dug = 0;
  let deaths = 0;
  let firstMs: number | null = null;
  let roomMs: number | null = null;
  // 16e: its bricks broken (not its doors, bars or frames), before the first second in it and in all; in it by the owner's test.
  let bricks = 0;
  let bricksIn = 0;
  let inFirstMs: number | null = null;
  let roofS = 0;
  const roofAt = new Map<string, number>();
  const cell: InsideCell = (x, y, z) => {
    const b = bot.blockAt(new Vec3(x, y, z));
    return b ? { name: b.name, open: b.boundingBox === "empty" } : null;
  };
  const onDig = (old: { name?: string; position?: Vec3 } | null, now: { name?: string } | null): void => {
    if (!old?.name || !old.position || /^(air|cave_air|void_air|water|lava|fire|bubble_column)$/.test(old.name) || now?.name !== "air") return;
    if (old.position.offset(0.5, 0.5, 0.5).distanceTo(bot.entity.position) <= 6.5) {
      dug++;
      if (STRONGHOLD_BLOCKS.has(old.name) && !/door|bars|frame/.test(old.name)) {
        bricks++;
        if (inFirstMs === null) bricksIn++;
      }
    }
  };
  const onDeath = (): void => void deaths++;
  bot.on("blockUpdate", onDig as never);
  bot.on("death", onDeath);
  const ids = ["stone_bricks", "mossy_stone_bricks", "cracked_stone_bricks", "infested_stone_bricks", "infested_mossy_stone_bricks", "infested_cracked_stone_bricks"].map((n) => bot.registry.blocksByName[n].id);
  const frameId = bot.registry.blocksByName.end_portal_frame.id;
  const timer = setInterval(() => {
    try {
      if (firstMs === null && bot.findBlocks({ matching: ids, maxDistance: 3, count: 8 }).some((b) => b.y <= 48)) firstMs = Date.now() - t0;
      if (roomMs === null && bot.findBlocks({ matching: frameId, maxDistance: 6, count: 1 }).length > 0) roomMs = Date.now() - t0;
      const p = bot.entity.position;
      const kind = standKind(cell, Math.floor(p.x), Math.floor(p.y + 0.01), Math.floor(p.z));
      if (kind === "inside" && inFirstMs === null) inFirstMs = Date.now() - t0;
      if (kind === "roof") {
        roofS++;
        const k = `(${Math.floor(p.x)}, ${Math.floor(p.y + 0.01)}, ${Math.floor(p.z)})`;
        roofAt.set(k, (roofAt.get(k) ?? 0) + 1);
      }
    } catch {
      // the bot respawning
    }
  }, 1000);
  return {
    stop: () => {
      clearInterval(timer);
      bot.removeListener("blockUpdate", onDig as never);
      bot.removeListener("death", onDeath);
      return { dug, deaths, firstMs, roomMs, bricksIn, bricks, inFirstMs, roofS, roofAt: [...roofAt.entries()].map(([k, n]) => `${k} ${n}`).join(", ") };
    }
  };
}

/** One arm: mc.findStronghold until the portal room or the cap; after a stop the model's own eye, as z14d-s4's model. */
async function arm(which: ArmName, corner = CORNER, untilFirst = false): Promise<Rep> {
  const bot = arena.bot;
  strongholdColumnKnobs.both = which === "fix" || which === "fixNoProbes" || which === "noReach" || which === "noOwn";
  strongholdColumnKnobs.probes = which === "fix" || which === "probes" || which === "noReach" || which === "noOwn";
  strongholdColumnKnobs.eyeLock = which !== "line";
  strongholdReachKnobs.on = which === "fix" || which === "fixNoProbes" || which === "noOwn";
  strongholdReachKnobs.swing = strongholdReachKnobs.on;
  strongholdReachKnobs.ownFirst = which === "fix" || which === "fixNoProbes";
  strongholdReachKnobs.stuckWater = which === "fix" || which === "fixNoProbes";
  strongholdReachKnobs.tunnelKeep = which === "fix" || which === "fixNoProbes";
  // 16e: the fix's ownFirst, stuckWater and tunnelKeep as the fix; only the climb through the first hole off.
  if (which === "noHole") {
    strongholdColumnKnobs.both = true;
    strongholdColumnKnobs.probes = true;
    strongholdReachKnobs.on = true;
    strongholdReachKnobs.swing = true;
    strongholdReachKnobs.ownFirst = true;
    strongholdReachKnobs.stuckWater = true;
    strongholdReachKnobs.tunnelKeep = true;
  }
  strongholdReachKnobs.holeClimb = which !== "noHole";
  forgetStronghold(bot);
  presetStrongholdPoint(bot, corner, "the lines", 4);
  const m = meter();
  const t0 = Date.now();
  const eyes0 = inventoryCount(bot, "ender_eye");
  let found = false;
  let why = "";
  let handThrows = 0;
  let handRefused = 0;
  /** A throw by hand a reflex cut (the eye thrown or not: the eyes counted say). */
  let handCut = 0;
  let sameStop = 0;
  let lastStop = "";
  let probeDug = 0;
  const onStep = (line: string): void => {
    const p = bot.entity.position;
    const dugHere = /^the probes? .*\((\d+) blocks dug/.exec(line);
    if (dugHere) probeDug += Number(dugHere[1]);
    const text = `14X     step at (${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)}): ${line.slice(0, 220)}`;
    console.log(text);
    if (process.env.STRONGHOLD_14X_LOG) fs.appendFileSync(process.env.STRONGHOLD_14X_LOG, `${new Date().toISOString().slice(11, 19)} ${text}
`);
  };
  bot.on("stronghold_search" as never, onStep as never);
  // 16e: the feet's cell over the arm's first 8 s, each change (what moved the bot before the search's first look).
  let lastCell = "";
  const trace = process.env.STRONGHOLD_14X_TRACE
    ? setInterval(() => {
        const p = bot.entity.position;
        const cell = `(${Math.floor(p.x)}, ${Math.floor(p.y + 0.01)}, ${Math.floor(p.z)})`;
        if (cell !== lastCell) {
          lastCell = cell;
          const line = `14X   trace ${r1((Date.now() - t0) / 1000)} s: feet ${cell}, keys ${Object.entries(bot.controlState).filter(([, v]) => v).map(([k]) => k).join(" ") || "none"}`;
          console.log(line);
          if (process.env.STRONGHOLD_14X_LOG) fs.appendFileSync(process.env.STRONGHOLD_14X_LOG, `${new Date().toISOString().slice(11, 19)} ${line}
`);
        }
      }, 100)
    : null;
  if (trace) setTimeout(() => clearInterval(trace), 8000);
  if (trace) {
    const cursor = arena.body.events.cursor();
    setTimeout(() => {
      const evs = arena.body.events.since(cursor).filter((e) => e.type !== "chat").map((e) => `${r1((e.t - t0) / 1000)} s ${e.type}${e.type === "reflex" ? ` ${e.name}: ${e.detail.slice(0, 100)}` : ""}`);
      const line = `14X   trace: the body's events in the first 8 s: ${evs.join(" | ") || "none"}`;
      console.log(line);
      if (process.env.STRONGHOLD_14X_LOG) fs.appendFileSync(process.env.STRONGHOLD_14X_LOG, `${new Date().toISOString().slice(11, 19)} ${line}
`);
    }, 8000);
    const near = strongholdBlockNear(bot);
    const line = `14X   trace: before the first program, the perception ${JSON.stringify(perceptionOf(bot)).slice(0, 80)}, its block near ${near ? `${near.name} at (${near.at.x}, ${near.at.y}, ${near.at.z})` : "none"}`;
    console.log(line);
    if (process.env.STRONGHOLD_14X_LOG) fs.appendFileSync(process.env.STRONGHOLD_14X_LOG, `${new Date().toISOString().slice(11, 19)} ${line}
`);
  }
  try {
    while (!found && Date.now() - t0 < CAP_MIN * 60_000) {
      if (untilFirst && strongholdTimes(bot)?.firstBlockMs !== undefined) break;
      const left = Math.max(30, Math.min(untilFirst ? 60 : 540, Math.round((CAP_MIN * 60_000 - (Date.now() - t0)) / 1000)));
      const r = await arena.body.runProgram(`return await mc.findStronghold({ maxSeconds: ${left} });`, { timeoutMs: (left + 60) * 1000 });
      const v = r.value as { found?: boolean; stage?: string; stoppedBecause?: string; steps?: string[] } | undefined;
      found = v?.found === true;
      why = `${r.status}${v?.stage ? ` stage ${v.stage}${v.stoppedBecause ? `, ${v.stoppedBecause.slice(0, 200)}` : ""}` : v ? `: ${JSON.stringify(v).slice(0, 200)}` : `: ${String(r.error?.message ?? "").slice(0, 200)}`}`;
      // 16e: the reflexes that acted during the program (what moved the bot before the search's first look, if anything).
      const acted = r.events.filter((e) => e.type === "reflex" || e.type === "damage").map((e) => (e.type === "reflex" ? `${e.name}: ${e.detail.slice(0, 80)}` : `damage ${e.amount}`));
      const progLine = `14X   program ${r.status} after ${r1(r.durationMs / 1000)} s at ${JSON.stringify(r.observation.position)}: ${why}${acted.length ? `; reflexes ${acted.slice(0, 4).join(" | ")}` : ""}`;
      console.log(progLine);
      if (process.env.STRONGHOLD_14X_LOG) fs.appendFileSync(process.env.STRONGHOLD_14X_LOG, `${new Date().toISOString().slice(11, 19)} ${progLine}
`);
      if (r.death) console.log(`14X   death: ${JSON.stringify(r.death).slice(0, 300)}`);
      if (found || r.status !== "ok" || !v?.stoppedBecause || v.stoppedBecause === "time") continue;
      sameStop = v.stoppedBecause === lastStop ? sameStop + 1 : 0;
      lastStop = v.stoppedBecause;
      // The model's own eye after the search's stop (z14d-s4: 319.3, 326.6, 329.7, 341.2, 364.0 min).
      if (handThrows + handRefused + handCut < HAND_THROWS) {
        const t = await arena.body.runProgram(`const r = await mc.useItem("ender_eye"); return r.eye;`, { timeoutMs: 60_000 });
        if (t.status === "ok") handThrows++;
        else if (/eyes are locked/.test(String(t.error?.message ?? ""))) handRefused++;
        else handCut++;
        console.log(`14X   the model's eye: ${t.status} ${t.status === "ok" ? JSON.stringify(t.value).slice(0, 160) : String(t.error?.message ?? "").slice(0, 200)}`);
      }
      if (sameStop >= 2) break;
      await sleep(2000);
    }
  } finally {
    bot.removeListener("stronghold_search" as never, onStep as never);
  }
  const times = strongholdTimes(bot);
  // The lock's own check: the model's eye once more, the point confirmed (the lines snapped): refused with the lock on.
  if (which !== "line") {
    const before = inventoryCount(bot, "ender_eye");
    const t = await arena.body.runProgram(`const r = await mc.useItem("ender_eye"); return r.eye;`, { timeoutMs: 60_000 });
    const refused = /eyes are locked/.test(String(t.error?.message ?? ""));
    if (refused) handRefused++;
    console.log(`14X   the lock: the model's eye at the end ${refused ? "refused" : t.status}, eyes ${before} to ${inventoryCount(bot, "ender_eye")}: ${String(t.error?.message ?? JSON.stringify(t.value)).slice(0, 300)}`);
  }
  if (found) await sleep(10000);
  const got = m.stop();
  return {
    arm: which,
    found,
    firstS: got.firstMs !== null ? r1(got.firstMs / 1000) : null,
    skillFirstS: times?.firstBlockMs !== undefined ? r1(times.firstBlockMs / 1000) : null,
    probeDug,
    roomS: got.roomMs !== null ? r1(got.roomMs / 1000) : null,
    seconds: r1((Date.now() - t0) / 1000),
    eyesUsed: eyes0 - inventoryCount(bot, "ender_eye"),
    handThrows,
    handRefused,
    handCut,
    searchThrows: Math.max(0, (times?.throws ?? 4) - 4),
    deaths: got.deaths,
    dug: got.dug,
    bricksIn: got.bricksIn,
    bricks: got.bricks,
    inFirstS: got.inFirstMs !== null ? r1(got.inFirstMs / 1000) : null,
    skillInS: times?.insideMs !== undefined ? r1(times.insideMs / 1000) : null,
    roofS: got.roofS,
    roofAt: got.roofAt,
    why
  };
}

function report(label: string, r: Rep): void {
  console.log(`14X ${label} ${r.arm}: ${r.found ? "portal room" : "NOT found"} in ${r.seconds} s; first stronghold block ${r.firstS ?? "-"} s (the search's clock ${r.skillFirstS ?? "-"} s), frames ${r.roomS ?? "-"} s; the probes dug ${r.probeDug}; eyes used ${r.eyesUsed} (the search's throws ${r.searchThrows}, the hand's ${r.handThrows} thrown, ${r.handRefused} refused by the lock, ${r.handCut} cut by a reflex); deaths ${r.deaths}; dug ${r.dug}; first in it (floor and ceiling) ${r.inFirstS ?? "-"} s (the search's ${r.skillInS ?? "-"} s); its bricks broken ${r.bricksIn} before the first in, ${r.bricks} in all; on its roof ${r.roofS} s${r.roofAt ? ` (${r.roofAt.slice(0, 300)})` : ""}; ${r.why.slice(0, 200)}`);
  if (process.env.STRONGHOLD_14X_LOG) fs.appendFileSync(process.env.STRONGHOLD_14X_LOG, `${new Date().toISOString().slice(11, 19)} 14X ${label} ${r.arm}: ${JSON.stringify(r)}
`);
}

describe("14x: z14d-s4's stronghold, the bot come in by a tunnel under it", { timeout: 4 * 60 * 60 * 1000 }, () => {
  test("from where the run's last leg left it: line against fix", { skip: !PARTS.has("arrival") }, async () => {
    const send = (c: string): Promise<string> => ow(c);
    await arena.cmd("gamemode spectator {bot}");
    await ow(`tp {bot} ${CORNER.x + 4} 30 ${CORNER.z + 4}`);
    await sleep(10000);
    const kept = copyKept(CORNER);
    const copy = kept ?? COPY;
    if (!(await stored(send, copy))) {
      const t = Date.now();
      const n = await keep(send, copy);
      console.log(`14X kept to the store in ${n} clones, ${r1((Date.now() - t) / 1000)} s`);
    }
    await restore(send, copy);
    await ow(`tp {bot} ${CORNER.x + 4} 30 ${CORNER.z + 4}`);
    await sleep(5000);
    console.log(`14X column at the start's middle (-12876, -6524): ${columnWords(-12876, -6524)}`);
    console.log(`14X column at the arrival (-12874, -6501): ${columnWords(-12874, -6501)}`);
    await arena.cmd("gamemode survival {bot}");
    const reps: Rep[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      for (const which of ARMS) {
        await restore(send, copy);
        await sleep(2000);
        await inRock(ARRIVAL.x, ARRIVAL.y, ARRIVAL.z);
        await kit(EYES);
        forgetStrongholdSightings(arena.bot);
        const r = await arm(which);
        report(`rep ${rep + 1}`, r);
        reps.push(r);
      }
    }
    for (const r of reps.filter((x) => x.arm === "fix")) {
      assert.ok(r.found && r.deaths === 0, JSON.stringify(r));
      assert.equal(r.eyesUsed, 0, "no eye used: the point was confirmed by the lines");
      assert.ok(r.handRefused >= 1, "the model's eye refused by the lock");
    }
  });

  // 14x2: where the coordinator's review of 14x stopped: the bot at (-12877.3, 34, -6521.5), in a shaft of the column's
  // climb at the start's 2 by 2 spot (-12878, -6522), its head beside the five-way crossing's east wall (x -12879, its
  // floor at y 35); "nothing in sight leads on (2 frontier groups, 0 of them by a way seen, 6 cells the way reaches) after
  // 8 digs into its blocks". The bricks in sight at once: the search goes in from there. noReach (the line) against fix.
  test("under: from the review's stop under the five-way crossing's floor, noReach against fix", { skip: !PARTS.has("under") }, async () => {
    const send = (c: string): Promise<string> => ow(c);
    await arena.cmd("gamemode spectator {bot}");
    await ow(`tp {bot} ${CORNER.x + 4} 30 ${CORNER.z + 4}`);
    await sleep(10000);
    const copy = copyKept(CORNER) ?? COPY;
    if (!(await stored(send, copy))) console.log(`14X kept to the store in ${await keep(send, copy)} clones`);
    await arena.cmd("gamemode survival {bot}");
    const arms = (process.env.STRONGHOLD_14X_ARMS ?? "noHole,fix").split(",").map((a) => a.trim()) as ArmName[];
    const reps: Rep[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      for (const which of arms) {
        await restore(send, copy);
        await sleep(2000);
        await inRock(-12877.5, 34, -6521.5);
        // 16e: 16 coal carried: with none the cook reflex ("coal low (0 carried, under 16)") mined the coal ore over the head
        // at (-12878, 36, -6522) and its vein before the search's first look in later arms of a process (the trace's events),
        // and the search began a block north and up, out of sight of the wall: 14x's climb through the start's floor.
        await kit(EYES, 16);
        forgetStrongholdSightings(arena.bot);
        // 16e: the review's start checked (in two reps after a fix arm the search saw no brick at first and climbed in through
        // the start's floor from (-12878, 35, -6523) instead): the feet at (-12878, 34, -6522), the wall's cracked brick beside
        // the head in sight; else the bot put there again.
        for (let t = 0; t < 3; t++) {
          const p = arena.bot.entity.position;
          const wall = new Vec3(-12879, 35, -6522);
          const words = `feet (${Math.floor(p.x)}, ${Math.floor(p.y + 0.01)}, ${Math.floor(p.z)}) at y ${r1(p.y)}, the head's cell ${arena.bot.blockAt(new Vec3(-12878, 35, -6522))?.name}, the wall's brick ${arena.bot.blockAt(wall)?.name} ${blockInSight(arena.bot, wall, eyePosition(arena.bot), 4) ? "in sight" : "not in sight"}`;
          const ok = Math.floor(p.x) === -12878 && Math.floor(p.y + 0.01) === 34 && Math.floor(p.z) === -6522 && arena.bot.blockAt(wall)?.name === "cracked_stone_bricks" && blockInSight(arena.bot, wall, eyePosition(arena.bot), 4);
          const line = `14X under rep ${rep + 1} ${which}: the start ${ok ? "as the review's" : "NOT as the review's"}: ${words}`;
          console.log(line);
          if (process.env.STRONGHOLD_14X_LOG) fs.appendFileSync(process.env.STRONGHOLD_14X_LOG, `${new Date().toISOString().slice(11, 19)} ${line}
`);
          if (ok) break;
          await restore(send, copy);
          await sleep(3000);
          await inRock(-12877.5, 34, -6521.5);
        }
        // 16e: facing west, into the crossing's east wall, the same in every rep (the search's sight of a block is by its line
        // from the eyes, not the facing; the look only keeps the starts alike).
        await arena.bot.look(Math.PI / 2, 0, true);
        // 16e: nothing of the arm before left moving the bot (a pathfinder's goal, keys held), and the feet still there.
        arena.bot.pathfinder?.setGoal(null);
        arena.bot.clearControlStates();
        await sleep(1000);
        {
          const p = arena.bot.entity.position;
          const line = `14X under rep ${rep + 1} ${which}: at the arm's start the feet at (${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)})`;
          console.log(line);
          if (process.env.STRONGHOLD_14X_LOG) fs.appendFileSync(process.env.STRONGHOLD_14X_LOG, `${new Date().toISOString().slice(11, 19)} ${line}
`);
        }
        const r = await arm(which);
        report(`under rep ${rep + 1}`, r);
        reps.push(r);
      }
    }
    for (const r of reps.filter((x) => x.arm === "fix")) assert.ok(r.found && r.deaths === 0, JSON.stringify(r));
  });

  test("above: the probes' cost from the surface over a deep start, the fix with and without them", { skip: !PARTS.has("above") }, async () => {
    const corner = { x: -688, z: 1760 };
    // The start chunk's structure data (server 7, 14x's reading): pieces x -785..-669, y -39..-9, z 1734..1874.
    const copy: StrongholdCopy = {
      corner,
      box: { x0: -790, x1: -664, y0: -44, y1: -4, z0: 1729, z1: 1879 },
      column: { x0: -694, x1: -674, y0: -44, y1: 120, z0: 1754, z1: 1774 },
      shift: STORE_SHIFT
    };
    const send = (c: string): Promise<string> => ow(c);
    await arena.cmd("gamemode spectator {bot}");
    await ow(`tp {bot} ${corner.x + 4} 0 ${corner.z + 4}`);
    await sleep(10000);
    if (!(await stored(send, copy))) console.log(`14X above: kept to the store in ${await keep(send, copy)} clones`);
    await restore(send, copy);
    await sleep(3000);
    console.log(`14X above: column at the start's middle (${corner.x + 4}, ${corner.z + 4}): ${columnWords(corner.x + 4, corner.z + 4)}`);
    const reps: Rep[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      for (const which of ["fix", "fixNoProbes"] as const) {
        await restore(send, copy);
        await sleep(2000);
        await arena.cmd("gamemode survival {bot}");
        await ow(`spreadplayers ${corner.x + 4.5} ${corner.z + 4.5} 0 1 false {bot}`);
        await eventually(() => Math.hypot(arena.bot.entity.position.x - corner.x - 4.5, arena.bot.entity.position.z - corner.z - 4.5) < 3 && arena.bot.entity.onGround, "on the ground over the column", 30000);
        await sleep(3000);
        await kit(EYES);
        forgetStrongholdSightings(arena.bot);
        const r = await arm(which, corner, true);
        report(`above rep ${rep + 1}`, r);
        reps.push(r);
      }
    }
    for (const r of reps) assert.ok(r.skillFirstS !== null && r.deaths === 0, JSON.stringify(r));
  });
});
