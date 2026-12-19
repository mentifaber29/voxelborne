// 16m (docs/phases/16m.md), the owner's word (2026-12-01): "yes, at the portal room the bot should not get stuck because of some
// lava pathfinding problems or other, check this too in a round, that everything here works smoothly; actually he should be
// able to walk up the stairs in front of the portal and then simply set the eyes from above". The portal room of z15i-s11's real
// stronghold (15j's fixture 15j-z15i-s11-stronghold, its store as stronghold15j.itest.ts keeps it) and of z14d-s4's (the
// seed's own, mcagent-eval, on every pool server), from the search to the eyes and the portal: mc.findStronghold programs
// until the portal room, then the model's own program for the eyes (mc.useOn("ender_eye", frame) for each frame whose eye
// is false, as the search's `next` says), then mc.enterPortal(). In the vanilla profile, the reflexes on, 12e's kit, 10 eyes.
//   stairs: the bot where 16e's cave rep (series 1, fix rep 2) stood 20 minutes: (-13937.2, -16.5, -2497.3) on the first
//           step of the stairs up to the frames' platform, with the lava as it was there: the room's corner pool let out by
//           its rim's infested brick at (-13938, -17, -2500) gone (the flow to (-13938, -17, -2498) and (-13937, -17, -2499)).
//   cave:   15j's cave start (-13978.5, -6, -2508.5), on the cave's floor over the start's roof, all the way to the End.
//   z14d:   z14d-s4's portal room (x -12937..-12922, y 23..30, z -6537..-6527, 14x's record), the bot in the stronghold's
//           corridor before its door; its own small store (STORE_14D below).
// Arms: line (lavaCellStepKnobs.on off: the plugin's start cell as before 16m) and fix (on). Measured by the test's
// own clock each second: the room's first sight (a frame in the bot's sight, perceivedFindBlocks), the search's "portal
// room", all 12 frames with an eye, the End; the longest the bot stood within 1 block before that; the lava (lavaTouches:
// the server's test of a box in lava each tick); deaths; the spawner; silverfish killed; infested bricks gone in the room.
// STRONGHOLD_16M_PARTS (default "stairs"), STRONGHOLD_16M_ARMS (default "line,fix"), STRONGHOLD_16M_REPS (default 1),
// STRONGHOLD_16M_CAP (the search's minutes, default 6), STRONGHOLD_16M_LOG (a file for the lines as they come).
// Run with: npx tsx tools/coordinator/lockrun.ts 1 "16m drill" --limit 120 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/stronghold16m.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, describe, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { normalizeDimension } from "../core/worldState";
import { inventoryCount } from "./items";
import { lavaCellStepKnobs } from "./lavaCellStep";
import { OPEN, VANILLA, perceivedFindBlocks, setPerception } from "./perception";
import { forgetStronghold, presetStrongholdPoint, strongholdTimes } from "./strongholdSearch";
import { forgetStrongholdSightings } from "./strongholdSight";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { countLavaTouches } from "./testing/lavaTouches";
import { readSite } from "./testing/siteFixture";
import { STORE_SHIFT, keep, restore, stored, type StrongholdCopy } from "./testing/strongholdCopy";

type PartName = "stairs" | "cave" | "z14d";
type ArmName = "line" | "fix";
const PARTS = new Set((process.env.STRONGHOLD_16M_PARTS ?? "stairs").split(",").map((s) => s.trim()));
const ARMS = (process.env.STRONGHOLD_16M_ARMS ?? "line,fix").split(",").map((s) => s.trim()) as ArmName[];
const REPS = Number(process.env.STRONGHOLD_16M_REPS ?? 1);
const CAP_MIN = Number(process.env.STRONGHOLD_16M_CAP ?? 6);
/** The eyes' programs: this long at most after the room, then the portal's. */
const EYES_CAP_MS = 4 * 60_000;
const EYES = 10;

/** z15i-s11 (15j's drill): the point, the first block seen, the cave start, the box and its store. */
const Z15I = {
  corner: { x: -13984, z: -2512 },
  caveStart: { x: -13978.5, y: -6, z: -2508.5 },
  /** Where 16e's rep stood 20 minutes: on the first step, its middle over the cell west of it. */
  stairs: { x: -13937.2, y: -16.5, z: -2497.3 },
  /** The corner pool's rim brick (infested) whose loss let the lava out to the stairs. */
  rim: { x: -13938, y: -17, z: -2500 },
  /** The lava's run at the stairs as 16e's log has it. */
  flowAt: { x: -13938, y: -17, z: -2498 },
  spawner: { x: -13935, y: -15, z: -2497 },
  site: "15j-z15i-s11-stronghold",
  copy: {
    corner: { x: -13984, z: -2512 },
    box: { x0: -14040, x1: -13900, y0: -58, y1: 8, z0: -2595, z1: -2430 },
    column: { x0: -13986, x1: -13974, y0: 9, y1: 12, z0: -2514, z1: -2502 },
    shift: STORE_SHIFT
  } satisfies StrongholdCopy
};

/** z14d-s4's room: its own store, a box round the room only (14x's whole copy is 123 clones), shifted off 14x's store. */
const Z14D = {
  corner: { x: -12880, z: -6528 },
  room: { x0: -12937, x1: -12922, y0: 23, y1: 30, z0: -6537, z1: -6527 },
  spawner: { x: -12928, y: 26, z: -6532 },
  copy: {
    corner: { x: -12880, z: -6528 },
    box: { x0: -12960, x1: -12900, y0: 18, y1: 40, z0: -6560, z1: -6505 },
    column: { x0: -12935, x1: -12930, y0: 41, y1: 41, z0: -6535, z1: -6530 },
    shift: { x: 0, z: 4096 + 640 }
  } satisfies StrongholdCopy
};

let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
function say(line: string): void {
  console.log(line);
  if (process.env.STRONGHOLD_16M_LOG) fs.appendFileSync(process.env.STRONGHOLD_16M_LOG, `${new Date().toISOString().slice(11, 19)} ${line}\n`);
}

before(async () => {
  arena = await openArena("Strong16mBot");
  setPerception(arena.bot, VANILLA);
  arena.body.reflexes.start();
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  lavaCellStepKnobs.on = true;
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** 15j's laying of z15i-s11's box where this server's world differs from it by name, then kept (once a server). */
async function laidZ15i(): Promise<void> {
  const send = (c: string): Promise<string> => ow(c);
  await arena.cmd("gamemode spectator {bot}");
  await ow(`tp {bot} -13970 -10 -2512`);
  await sleep(15000);
  if (await stored(send, Z15I.copy)) {
    say("16M the store of z15i-s11's box is made: restored from it");
    return;
  }
  const site = readSite(Z15I.site);
  const K = site.kept;
  const bot = arena.bot;
  await eventually(() => [K.x0, K.x1].every((x) => [K.z0, K.z1].every((z) => bot.blockAt(new Vec3(x, 0, z)) !== null)), "the box's corners loaded in the client", 60000);
  const name = (state: string): string => state.replace(/^minecraft:/, "").replace(/\[.*$/, "");
  for (let round = 0; round < 2; round++) {
    const set: Array<{ x: number; y: number; z: number; state: string }> = [];
    for (const [y, z, runs] of site.rows) {
      for (const [dx, n, i] of runs) {
        const state = site.palette[i];
        for (let k = 0; k < n; k++) {
          const x = K.x0 + dx + k;
          const b = bot.blockAt(new Vec3(x, y, z));
          if (b && b.name !== name(state)) set.push({ x, y, z, state });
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
    say(`16M lay round ${round + 1}: ${set.length} cells set as z15i-s11 had them`);
    if (set.length === 0) break;
    await sleep(3000);
  }
  await ow(`kill @e[type=!minecraft:player,x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0},dz=${K.z1 - K.z0}]`);
  const n = await keep(send, Z15I.copy);
  say(`16M kept z15i-s11's box to the store in ${n} clones`);
}

/** z14d-s4: one cell into its room from the door's wall, in the door's line (the frames' end is the other end, as in z15i-s11's room). */
let z14dDoor: { x: number; y: number; z: number } | null = null;
function z14dStart(): { x: number; y: number; z: number } {
  assert.ok(z14dDoor, "z14d-s4's room looked at");
  return z14dDoor!;
}

/** The room's frames, its door's end, its floor: read once (the test's own look, a spectator over it). */
function readZ14dRoom(): void {
  const bot = arena.bot;
  const R = Z14D.room;
  const frames = bot.findBlocks({ matching: bot.registry.blocksByName.end_portal_frame.id, maxDistance: 24, count: 12 });
  const fx = frames.reduce((a, f) => a + f.x, 0) / Math.max(1, frames.length);
  const fy = Math.min(...frames.map((f) => f.y));
  const midZ = Math.round((R.z0 + R.z1) / 2);
  // The door's wall is the end away from the frames; one cell in from it, on the room's floor (the frames' level less 2).
  const doorX = Math.abs(fx - R.x0) > Math.abs(fx - R.x1) ? R.x0 + 1 : R.x1 - 1;
  z14dDoor = { x: doorX + 0.5, y: fy - 2, z: midZ + 0.5 };
  const rows: string[] = [];
  for (let y = fy - 3; y <= fy + 1; y++) {
    for (let z = R.z0; z <= R.z1; z++) {
      let row = "";
      for (let x = R.x0; x <= R.x1; x++) {
        const n = bot.blockAt(new Vec3(x, y, z))?.name ?? "?";
        row += n === "air" || n === "cave_air" ? "." : n === "lava" ? "L" : n === "end_portal_frame" ? "F" : n === "spawner" ? "S" : n === "stone_brick_stairs" ? "/" : n.startsWith("infested") ? "i" : n === "iron_bars" ? "|" : /door/.test(n) ? "D" : n === "water" ? "w" : "#";
      }
      rows.push(`y ${y} z ${z}: ${row}`);
    }
  }
  say(`16M z14d-s4's room: frames ${frames.length} round x ${r1(fx)}, y ${fy}; the start ${JSON.stringify(z14dDoor)}`);
  for (const row of rows) say(`16M   ${row}`);
}

/** z14d-s4's room as this server generated it, kept once (looked at first: its 12 frames there). */
async function laidZ14d(): Promise<void> {
  const send = (c: string): Promise<string> => ow(c);
  await arena.cmd("gamemode spectator {bot}");
  await ow(`tp {bot} -12930 32 -6532`);
  await sleep(15000);
  if (await stored(send, Z14D.copy)) {
    say("16M the store of z14d-s4's room is made: restored from it");
    await restore(send, Z14D.copy);
    await sleep(3000);
    readZ14dRoom();
    return;
  }
  const frames = arena.bot.findBlocks({ matching: arena.bot.registry.blocksByName.end_portal_frame.id, maxDistance: 24, count: 12 });
  const eyes = frames.filter((f) => arena.bot.blockAt(f)?.getProperties?.().eye === true).length;
  say(`16M z14d-s4's room on this server: ${frames.length} frames, ${eyes} with an eye`);
  assert.equal(frames.length, 12, "z14d-s4's room as generated: 12 frames");
  readZ14dRoom();
  const n = await keep(send, Z14D.copy);
  say(`16M kept z14d-s4's room to the store in ${n} clones`);
}

/** 12e's kit with the run's eyes: armour worn, sword, shield, pickaxes, blocks, food. */
async function kit(eyes: number): Promise<void> {
  await arena.cmd("advancement revoke {bot} only minecraft:story/follow_ender_eye");
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  for (const [item, n] of [["iron_pickaxe", 1], ["stone_pickaxe", 1], ["diamond_sword", 1], ["cobblestone", 64], ["cobblestone", 64], ["cooked_beef", 32], ["oak_log", 4], ["water_bucket", 1], ["oak_boat", 1], ["birch_door", 3], ["torch", 32], ["coal", 16]] as const) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd(`give {bot} minecraft:ender_eye ${eyes}`);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:iron_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await arena.cmd("time set day");
  await eventually(() => inventoryCount(arena.bot, "cooked_beef") === 32 && inventoryCount(arena.bot, "ender_eye") === eyes, "the kit", 10000);
}

/** The bot at `at` in survival, landed (a foot of air carved for it in stone, as 15j's placeAt). */
async function placeAt(at: { x: number; y: number; z: number }, near = 1): Promise<void> {
  await arena.cmd("gamemode survival {bot}");
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} 90 0`);
  await sleep(1500);
  for (const dy of [0, 1]) await ow(`execute if block ${Math.floor(at.x)} ${Math.floor(at.y) + dy} ${Math.floor(at.z)} minecraft:stone run setblock ${Math.floor(at.x)} ${Math.floor(at.y) + dy} ${Math.floor(at.z)} minecraft:air`);
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} 90 0`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - at.x, arena.bot.entity.position.z - at.z) < near && Math.abs(arena.bot.entity.position.y - at.y) < Math.max(0.2, near) && arena.bot.entity.onGround, `landed at ${at.x}, ${at.y}, ${at.z}`, 20000);
  await sleep(1000);
}

interface Rep {
  part: PartName;
  arm: ArmName;
  /** The room's first sight (a frame in the bot's sight), the search's portal room, all 12 eyes, the End: seconds into the rep. */
  sightS: number | null;
  roomS: number | null;
  eyesS: number | null;
  endS: number | null;
  /** Eyes in the frames at the end (of 12). */
  framesFull: number;
  /** The eyes the bot put in, and those from a stand over the frame's top (its feet at the frame's top or higher). */
  eyesPut: number;
  fromAbove: number;
  /** Blocks the eyes' walks placed (cobblestone used while the eyes' programs ran). */
  eyeBlocks: number;
  /** The longest the bot stood within 1 block, until the End (s), and where. */
  stillS: number;
  stillAt: string;
  lava: string;
  lavaTicks: number;
  deaths: number;
  spawner: string;
  silverfish: number;
  infestedGone: string[];
  why: string;
}

/** The test's own clock: each second the room's sight, the frames, the stand; each tick the lava (lavaTouches). */
function meter(part: PartName): { stop: () => Omit<Rep, "part" | "arm" | "roomS" | "why" | "endS" | "spawner"> & { t0: number; spawner: string } } {
  const bot = arena.bot;
  const t0 = Date.now();
  let guardLines = 0;
  const touches = countLavaTouches(bot, (line) => {
    // The guard's stops said 30 times at most a rep (a hang holds the keys many times a second).
    if (line.startsWith("LAVA_GUARD") && ++guardLines > 30) return;
    say(`16M   ${line}`);
  });
  touches.label(part);
  let sightMs: number | null = null;
  let eyesMs: number | null = null;
  let framesFull = 0;
  let deaths = 0;
  let silverfish = 0;
  const infestedGone: string[] = [];
  let anchor: Vec3 | null = null;
  let anchorMs = 0;
  let stillMs = 0;
  let stillAt = "-";
  const frameId = bot.registry.blocksByName.end_portal_frame.id;
  const onDeath = (): void => void deaths++;
  const onDead = (e: { name?: string; position?: Vec3 }): void => {
    if (e.name === "silverfish" && e.position && e.position.distanceTo(bot.entity.position) <= 16) silverfish++;
  };
  const onBlock = (old: { name?: string; position?: Vec3 } | null, now: { name?: string } | null): void => {
    if (!old?.position || !/^infested_/.test(old.name ?? "") || /^infested_/.test(now?.name ?? "")) return;
    if (old.position.distanceTo(bot.entity.position) > 24) return;
    infestedGone.push(`${old.name} at (${old.position.x}, ${old.position.y}, ${old.position.z}) to ${now?.name} at ${r1((Date.now() - t0) / 1000)} s`);
  };
  bot.on("death", onDeath);
  bot.on("entityDead" as never, onDead as never);
  bot.on("blockUpdate", onBlock as never);
  const timer = setInterval(() => {
    try {
      if (normalizeDimension(bot.game?.dimension) !== "overworld") return;
      const p = bot.entity.position;
      const now = Date.now();
      if (!anchor || anchor.distanceTo(p) > 1) {
        anchor = p.clone();
        anchorMs = now;
      } else if (now - anchorMs > stillMs) {
        stillMs = now - anchorMs;
        stillAt = `(${r1(anchor.x)}, ${r1(anchor.y)}, ${r1(anchor.z)}) from ${r1((anchorMs - t0) / 1000)} s`;
      }
      if (sightMs === null && perceivedFindBlocks(bot, "end_portal_frame", { maxDistance: 48, count: 1 }).length > 0) sightMs = now - t0;
      const frames = bot.findBlocks({ matching: frameId, maxDistance: 32, count: 12 });
      if (frames.length === 12) {
        framesFull = frames.filter((f) => bot.blockAt(f)?.getProperties?.().eye === true).length;
        if (framesFull === 12 && eyesMs === null) eyesMs = now - t0;
      }
    } catch {
      // the bot respawning or between worlds
    }
  }, 1000);
  return {
    stop: () => {
      clearInterval(timer);
      bot.removeListener("death", onDeath);
      bot.removeListener("entityDead" as never, onDead as never);
      bot.removeListener("blockUpdate", onBlock as never);
      const lavaTicks = [...touches.summary().matchAll(/\((\d+) ticks\)/g)].reduce((sum, x) => sum + Number(x[1]), 0);
      const lava = touches.summary();
      touches.stop();
      const s = (ms: number | null): number | null => (ms === null ? null : r1(ms / 1000));
      return { t0, sightS: s(sightMs), eyesS: s(eyesMs), framesFull, eyesPut: 0, fromAbove: 0, eyeBlocks: 0, stillS: r1(stillMs / 1000), stillAt, lava, lavaTicks, deaths, spawner: "-", silverfish, infestedGone };
    }
  };
}

/** The model's program for the eyes, as the search's `next` says it: an eye into each frame whose eye is false. */
const EYES_PROGRAM = `
  const frames = mc.findBlocks("end_portal_frame", { maxDistance: 24, count: 12 });
  const out = [];
  for (const f of frames) {
    const b = mc.blockAt(f.position);
    if (b.properties && b.properties.eye) continue;
    try {
      const r = await mc.useOn("ender_eye", f.position);
      out.push("eye into " + JSON.stringify(f.position) + " from " + JSON.stringify(mc.observe().position));
    } catch (e) {
      out.push("failed " + JSON.stringify(f.position) + ": " + e.code + " " + String(e.message).slice(0, 160));
    }
  }
  const left = mc.findBlocks("end_portal_frame", { maxDistance: 24, count: 12 }).filter((f) => !(mc.blockAt(f.position).properties || {}).eye).length;
  return { seen: frames.length, left, out };
`;

async function arm(part: PartName, which: ArmName): Promise<Rep> {
  const bot = arena.bot;
  lavaCellStepKnobs.on = which === "fix";
  forgetStronghold(bot);
  presetStrongholdPoint(bot, part === "z14d" ? Z14D.corner : Z15I.corner, "the lines", 2);
  const m = meter(part);
  const t0 = Date.now();
  const cursor = arena.body.events.cursor();
  // The body's reflexes and walks' steps said as they come (what moved the bot, besides the programs).
  const onReflexStep = (what: string) => (detail: unknown): void => say(`16M     ${what} at ${r1((Date.now() - t0) / 1000)} s: ${String(detail).slice(0, 220)}`);
  const stepped = onReflexStep("lava_read_step");
  const onto = onReflexStep("onto_its_block");
  bot.on("lava_read_step" as never, stepped as never);
  bot.on("onto_its_block" as never, onto as never);
  let roomS: number | null = null;
  let endS: number | null = null;
  let spawnerThen = "-";
  let eyesPut = 0;
  let fromAbove = 0;
  let eyeBlocks = 0;
  let why = "";
  const onStep = (line: string): void => {
    const p = bot.entity.position;
    say(`16M     step at (${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)}): ${line.slice(0, 240)}`);
  };
  bot.on("stronghold_search" as never, onStep as never);
  try {
    // The search until the portal room (its own stop three times the same: the rep's end, as 15j's).
    let sameStop = 0;
    let lastStop = "";
    while (roomS === null && Date.now() - t0 < CAP_MIN * 60_000) {
      const left = Math.max(30, Math.min(540, Math.round((CAP_MIN * 60_000 - (Date.now() - t0)) / 1000)));
      const r = await arena.body.runProgram(`return await mc.findStronghold({ maxSeconds: ${left} });`, { timeoutMs: (left + 60) * 1000 });
      const v = r.value as { found?: boolean; stage?: string; stoppedBecause?: string } | undefined;
      why = `${r.status}${v?.stage ? ` stage ${v.stage}${v.stoppedBecause ? `, ${v.stoppedBecause.slice(0, 160)}` : ""}` : `: ${String(r.error?.message ?? "").slice(0, 200)}`}`;
      say(`16M   search ${r.status} after ${r1(r.durationMs / 1000)} s at ${JSON.stringify(r.observation.position)}: ${why}`);
      if (r.death) say(`16M   death: ${JSON.stringify(r.death).slice(0, 300)}`);
      if (v?.found) roomS = r1((Date.now() - t0) / 1000);
      if (roomS !== null || r.status !== "ok" || !v?.stoppedBecause || v.stoppedBecause === "time") continue;
      sameStop = v.stoppedBecause === lastStop ? sameStop + 1 : 0;
      lastStop = v.stoppedBecause;
      if (sameStop >= 2) break;
      await sleep(2000);
    }
    // The eyes: the model's program again after a cut (a reflex), until none is left or the cap.
    const eyesFrom = Date.now();
    const cobble0 = inventoryCount(bot, "cobblestone");
    let left = 12;
    while (roomS !== null && left > 0 && Date.now() - eyesFrom < EYES_CAP_MS) {
      const r = await arena.body.runProgram(EYES_PROGRAM, { timeoutMs: 180_000 });
      const v = r.value as { seen?: number; left?: number; out?: string[] } | undefined;
      say(`16M   eyes ${r.status} after ${r1(r.durationMs / 1000)} s at ${JSON.stringify(r.observation.position)}: ${v ? `${v.seen} frames seen, ${v.left} left; ${(v.out ?? []).join("; ").slice(0, 900)}` : String(r.error?.message ?? "").slice(0, 300)}`);
      if (r.death) say(`16M   death: ${JSON.stringify(r.death).slice(0, 300)}`);
      for (const o of v?.out ?? []) {
        const m2 = /^eye into \{"x":-?\d+,"y":(-?\d+),"z":-?\d+\} from \{"x":-?[\d.]+,"y":(-?[\d.]+),/.exec(o);
        if (!m2) continue;
        eyesPut++;
        if (Number(m2[2]) >= Number(m2[1]) + 0.8) fromAbove++;
      }
      if (r.status === "ok" && v) {
        left = v.left ?? left;
        if ((v.out ?? []).every((o) => o.startsWith("failed")) && v.left !== 0) {
          why = `the eyes: none placed in a program (${(v.out ?? []).join("; ").slice(0, 200)})`;
          if (Date.now() - eyesFrom > 60_000 || (v.out ?? []).some((o) => o.includes("missing_item"))) break;
          await sleep(2000);
        }
      }
    }
    eyeBlocks = Math.max(0, cobble0 - inventoryCount(bot, "cobblestone"));
    // The room's spawner as the portal is entered (after it the bot is in the End).
    const spawnerAt = part === "z14d" ? Z14D.spawner : Z15I.spawner;
    spawnerThen = bot.blockAt(new Vec3(spawnerAt.x, spawnerAt.y, spawnerAt.z))?.name ?? "?";
    // The portal.
    for (let attempt = 0; roomS !== null && left === 0 && attempt < 3 && normalizeDimension(bot.game?.dimension) === "overworld"; attempt++) {
      const r = await arena.body.runProgram(`return await mc.enterPortal();`, { timeoutMs: 120_000 });
      say(`16M   portal ${r.status} after ${r1(r.durationMs / 1000)} s: ${JSON.stringify(r.value ?? r.error?.message ?? "").slice(0, 300)}`);
      if (normalizeDimension(bot.game?.dimension) === "the_end") endS = r1((Date.now() - t0) / 1000);
    }
    if (endS !== null) why = "the End";
  } finally {
    bot.removeListener("stronghold_search" as never, onStep as never);
    bot.removeListener("lava_read_step" as never, stepped as never);
    bot.removeListener("onto_its_block" as never, onto as never);
    const reflexes = arena.body.events.since(cursor).filter((e) => e.type === "reflex") as Array<{ t: number; name?: string; detail?: string }>;
    for (const e of reflexes.slice(0, 40)) say(`16M     reflex ${e.name} at ${r1((e.t - t0) / 1000)} s: ${String(e.detail ?? "").slice(0, 200)}`);
  }
  const got = m.stop();
  const spawner = spawnerThen;
  const times = strongholdTimes(bot);
  if (times?.portalRoomMs !== undefined) say(`16M   the search's portal room at ${r1(times.portalRoomMs / 1000)} s of its clock`);
  const { t0: _t, ...rest } = got;
  return { part, arm: which, roomS, endS, why, ...rest, spawner, eyesPut, fromAbove, eyeBlocks };
}

function report(label: string, r: Rep): void {
  say(
    `16M ${label} ${r.arm}: room in sight ${r.sightS ?? "-"} s, the search's portal room ${r.roomS ?? "-"} s, 12 eyes ${r.eyesS ?? "-"} s (${r.framesFull} of 12; ${r.eyesPut} put, ${r.fromAbove} from above, ${r.eyeBlocks} blocks placed for them), the End ${r.endS ?? "-"} s; ` +
      `stood longest ${r.stillS} s at ${r.stillAt}; lava: ${r.lava}; deaths ${r.deaths}; spawner ${r.spawner}; silverfish killed ${r.silverfish}; ` +
      `infested gone ${r.infestedGone.length}${r.infestedGone.length ? ` (${r.infestedGone.slice(0, 4).join("; ")})` : ""}; ${r.why.slice(0, 200)}`
  );
}

/** Back from the End (or wherever the rep ended) to over the box, a spectator, the End's dragon left alone. */
async function home(at: { x: number; y: number; z: number }): Promise<void> {
  await arena.cmd("gamemode spectator {bot}");
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
  await eventually(() => normalizeDimension(arena.bot.game?.dimension) === "overworld" && arena.bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 2, "back in the overworld over the box", 30000);
  await sleep(2000);
}

async function setUp(part: PartName): Promise<void> {
  const send = (c: string): Promise<string> => ow(c);
  const bot: Bot = arena.bot;
  if (part === "z14d") {
    await home({ x: -12930, y: 32, z: -6532 });
    await restore(send, Z14D.copy);
    await sleep(3000);
    return;
  }
  await home({ x: -13950, y: -14, z: -2497 });
  await restore(send, Z15I.copy);
  await sleep(4000);
  if (part === "stairs") {
    // The rim's infested brick gone, as a silverfish woke it in 16e's rep: the corner pool runs out to the stairs. The
    // spawner put out as the reflex had it there from 6 s on, the silverfish gone: the 20 minutes' room.
    await ow(`setblock ${Z15I.rim.x} ${Z15I.rim.y} ${Z15I.rim.z} minecraft:air`);
    await ow(`setblock ${Z15I.spawner.x} ${Z15I.spawner.y} ${Z15I.spawner.z} minecraft:air`);
    await ow(`kill @e[type=minecraft:silverfish,x=${Z15I.spawner.x},y=${Z15I.spawner.y},z=${Z15I.spawner.z},distance=..24]`);
    await eventually(() => bot.blockAt(new Vec3(Z15I.flowAt.x, Z15I.flowAt.y, Z15I.flowAt.z))?.name === "lava", "the lava's run at the stairs", 20000);
    await sleep(3000);
    const lava = [];
    for (let dx = -3; dx <= 1; dx++) for (let dz = -3; dz <= 1; dz++) {
      const c = new Vec3(Z15I.flowAt.x + dx, -17, Z15I.flowAt.z + dz);
      const b = bot.blockAt(c);
      if (b?.name === "lava") lava.push(`(${c.x}, ${c.z}) ${b.getProperties().level}`);
    }
    say(`16M   the lava at y -17 by the stairs: ${lava.join(", ")}`);
  }
}

describe("16m: the portal room, up the stairs and the eyes set, into the End", { timeout: 8 * 60 * 60 * 1000 }, () => {
  for (const part of ["stairs", "cave", "z14d"] as const) {
    test(`${part}: line against fix`, { skip: !PARTS.has(part) }, async () => {
      if (part === "z14d") await laidZ14d();
      else await laidZ15i();
      const reps: Rep[] = [];
      for (let rep = 0; rep < REPS; rep++) {
        for (const which of ARMS) {
          // The arm's knob from the start (a reflex's walk before the first program goes by it too), the kit before the bot
          // stands there (with no pickaxe carried the dig_out reflex walks it off by hand: the first runs of this drill).
          lavaCellStepKnobs.on = which === "fix";
          await setUp(part);
          say(`16M ${part} rep ${rep + 1} ${which}: restored`);
          // z14d-s4's room holds 1 eye of 12 as this server generated it: 11 to carry (z15i-s11's holds 2: the run's 10).
          const eyes = part === "z14d" ? 11 : EYES;
          try {
            await kit(eyes);
            // On the stair's low half to the tenth (16e's stand); elsewhere within a block (15j's placing).
            if (part === "stairs") await placeAt(Z15I.stairs, 0.2);
            else if (part === "cave") await placeAt(Z15I.caveStart);
            else await placeAt(z14dStart());
          } catch (error) {
            const p = arena.bot.entity.position;
            say(`16M ${part} rep ${rep + 1} ${which}: not set up (${String((error as Error).message).slice(0, 200)}) at (${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)}) in ${arena.bot.game?.dimension}, ${arena.bot.game?.gameMode}, beef ${inventoryCount(arena.bot, "cooked_beef")}, eyes ${inventoryCount(arena.bot, "ender_eye")}`);
            throw error;
          }
          // The kit as the client reads it once there (cave1's first line rep: none of it read on the cave's floor, dig_out
          // walked the bot off for 20 s): given again when its pickaxe is not read.
          if (inventoryCount(arena.bot, "iron_pickaxe") === 0) {
            say(`16M   the kit not read after the placing: given again`);
            await kit(eyes);
          }
          forgetStrongholdSightings(arena.bot);
          const r = await arm(part, which);
          report(`${part} rep ${rep + 1}`, r);
          reps.push(r);
        }
      }
      for (const r of reps) report(`${part} summary`, r);
      for (const r of reps.filter((x) => x.arm === "fix")) assert.ok(r.endS !== null && r.deaths === 0, JSON.stringify(r));
    });
  }
});

