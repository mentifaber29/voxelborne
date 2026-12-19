// Round 20f5 on the server (docs/phases/20f5.md, legLogs.ts legLogsKnobs.endPlayers, playersKept; descentKit.ts woodUpTop): the
// owner's word of 2026-12-05 on 20f4's questions 146 and 147, each case with the reflexes on, vanilla perception.
// A second player (Ada20f5, a plain client of the test: no body of this process, no teammate, so foreign) stands near the trees.
// The cases (LEGLOGS20F5 a comma list, default all; LEGLOGS20F5_REPS the reps of each arm, default 3):
//   watch   (146, 20f2's any stage) the sky arena (overworld): a player-built wall of oak logs (3 wide, 3 high) 6 east of the
//           bot, the second player 6 west of the bot (12.5 from the wall); the End run, no eye (20f2's watcher between
//           programs), a stone pickaxe, a table, bread and no wood. The line (LEG_LOGS_END_PLAYERS=off) takes the wall's logs;
//           the fix none for LEGLOGS20F5_WATCH_S s (25); then (the fix's arm only) the second player steps out to 40 west of
//           the wall, beyond 32: the fix takes them.
//   leg     (146, the leg) z20d-s5's savanna (fixtures/sites/20f-z20d-s5-savanna, 20f's place: the bot at (13419.5, 68,
//           17930.5), acacia trunks 8.5 and 10.8 off) with 20f's kit (13 eyes, 1 stick, no log) and mc.findStronghold toward
//           20f's crossing (presetStrongholdPoint), the second player 4 east of the bot's start. Every take's trunk (the leg's
//           step lines, the watcher's reactions) and its distance from the second player: the line takes trunks within 32
//           of it, the fix none (it may take trunks farther along the leg).
//   restock (146, the restock before the descent) 20g's staging (descentKit20g.itest.ts): the stronghold's point preset so
//           that its start's column is 4 west and 4 north of the arena's middle, the bot 7 off the column, two oak trunks of
//           5 logs 21 to 26 off; a kit short of wood only (no pickaxe, a stick, a table; 20 cooked porkchops: food enough),
//           the second player in the arena's south-east corner (11 to 21 from the trunks). mc.findStronghold() as the model
//           calls it; the rep ends 2 s after the way down began (the arena's floor stops the stair). The line restocks the
//           logs of the trees near the player and goes down; the fix takes none and holds (its words say why); then (the fix
//           only) the second player steps out beyond 32 of the trees (the stand 40 west), and the next call restocks and goes
//           down.
//   build   (147) the sky arena: the wall of oak logs 6 east, no foreign player near (the second player, when joined, on the
//           stand 40 west of the wall); not the End run, a diamond pickaxe (the stone stage), no wood: the "everywhere" rule
//           wants 4 logs' worth. The arm "build": a build of the build tools (BuildTools, a cobblestone wall 9 long, 2 thick,
//           3 high, 54 blocks, in the arena's north-west) started in a building task, which then ends: the next task is no
//           building task (setBuildingTask false 2 s after the start); the build goes on in the background. Counted: the
//           leg_logs takes while it runs (the build's idle hold, holds.ts, sampled), and after its end. The arm "none" (the
//           control): the same place and kit, no build. No code of this round changes this case (the build's idle hold of
//           2026-11-21 keeps every chore off while it runs): line = fix; the arms are the build and its control.
// The arms: LEGLOGS20F5_ARM "line", "fix" or "both" (default both): legLogsKnobs.endPlayers off or on (watch, leg, restock);
// LEGLOGS20F5_BUILD_ARM "build", "none" or "both" (default both).
// Measured (one MEASURE line a rep). Run each case as its own job:
//   npx tsx tools/coordinator/lockrun.ts <n> "20f5 leg logs" --limit 60 -- env LEGLOGS20F5=watch npx tsx --test --test-concurrency=1 --test-force-exit src/body/legLogs20f5.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mineflayer, { type Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { countMeals } from "../core/meals";
import type { Vec3Like } from "../core/worldState";
import { normalizeDimension } from "../core/worldState";
import { loadEvalConfig } from "../eval/config";
import { BuildTools } from "../build/agentTools";
import { blockState } from "../build/blockState";
import { StructureLibrary } from "../build/library";
import { structureFrom } from "../build/schematic";
import { KIT as BUILD_KIT, data } from "../build/testing/buildTest";
import { setEndRun } from "./bowLock";
import { descentKitCheck, descentKitKnobs, forgetDescentRestock, DESCENT_HOLD } from "./descentKit";
import { endKitViewOf } from "./endKit";
import { idleHeld } from "./holds";
import { forgetStonePickaxeStood, legLogsKnobs, logsWorth, setBuildingTask } from "./legLogs";
import { forgetRoom } from "./makeRoom";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { forgetStronghold, presetStrongholdPoint } from "./strongholdSearch";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { wayFoodKnobs } from "./wayFood";

const TAG = "[20f5]";
const ONLY = (process.env.LEGLOGS20F5 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.LEGLOGS20F5_REPS ?? 3);
const WATCH_S = Number(process.env.LEGLOGS20F5_WATCH_S ?? 25);
const LEG_SECONDS = Number(process.env.LEGLOGS20F5_LEG_SECONDS ?? 75);
const RESTOCK_SECONDS = Number(process.env.LEGLOGS20F5_RESTOCK_SECONDS ?? 240);
const BUILD_S = Number(process.env.LEGLOGS20F5_BUILD_S ?? 240);
const ARMS = ((): Array<"line" | "fix"> => {
  const a = (process.env.LEGLOGS20F5_ARM ?? "both").trim().toLowerCase();
  return a === "line" ? ["line"] : a === "fix" ? ["fix"] : ["line", "fix"];
})();
const BUILD_ARMS = ((): Array<"build" | "none"> => {
  const a = (process.env.LEGLOGS20F5_BUILD_ARM ?? "both").trim().toLowerCase();
  return a === "build" ? ["build"] : a === "none" ? ["none"] : ["build", "none"];
})();

const PEER = "Ada20f5";
const SAVANNA = "20f-z20d-s5-savanna";
const FEET = { x: 13419.5, y: 68, z: 17930.5 };
/** The leg's peer: 4 east of the bot's start, on the grass (y 67 + 1). */
const LEG_PEER = { x: 13423.5, y: 68, z: 17930.5 };
/** 20f's crossing of the run's two lines (the leg's end, 2,000 blocks off). */
const CROSSING = { x: 12000, z: 16480 };

let arena: Arena;
let peer: Bot | null = null;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laidSavanna = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;

function carried(): Record<string, number> {
  const c: Record<string, number> = {};
  for (const i of arena.bot.inventory.items()) c[i.name] = (c[i.name] ?? 0) + i.count;
  return c;
}
const logsOf = (c: Record<string, number>): number => Object.entries(c).reduce((k, [name, v]) => k + (/_(log|stem)$/.test(name) ? v : 0), 0);
const atOf = (s: string): Vec3Like | null => {
  const m = /at \((-?\d+), (-?\d+), (-?\d+)\)/.exec(s);
  return m ? { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) } : null;
};
/** A trunk's lowest log to a player's feet, as legLogs.ts nearPlayer measures it (the log's middle). */
const fromPeer = (at: Vec3Like, p: Vec3Like): number => r1(Math.hypot(p.x - (at.x + 0.5), p.y - (at.y + 0.5), p.z - (at.z + 0.5)));

before(async () => {
  arena = await openArena("LegLogsBot20f5");
  await cmd("difficulty easy");
  setPerception(arena.bot, VANILLA);
  wayFoodKnobs.hunt = false;
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  legLogsKnobs.endPlayers = true;
  descentKitKnobs.on = true;
  wayFoodKnobs.hunt = true;
  if (peer) {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 3000);
      peer?.once("end", () => {
        clearTimeout(timer);
        resolve();
      });
      peer?.quit();
    });
  }
  if (arena) {
    setEndRun(arena.bot, false);
    setBuildingTask(arena.bot, false);
    setPerception(arena.bot, OPEN);
    forgetStonePickaxeStood(arena.bot);
    forgetDescentRestock(arena.bot);
    forgetStronghold(arena.bot);
    if (laidSavanna) await unloadSite(ow, readSite(SAVANNA)).catch(() => undefined);
  }
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The body free: no program, no reaction, nothing pressed. */
async function quiet(): Promise<void> {
  const bot = arena.bot;
  if (arena.body.busy) {
    arena.body.interrupt("the rep's start");
    await eventually(() => !arena.body.busy, "the last program over", 15000).catch(() => undefined);
  }
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The case's inventory given (stacks one by one), the worn pieces put on; checked. */
async function kit(items: Array<[string, number]>, worn: Array<[string, string]> = []): Promise<void> {
  const bot = arena.bot;
  bot.closeWindow(bot.currentWindow ?? bot.inventory);
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "an empty inventory", 8000).catch(() => undefined);
  for (const [slot, item] of worn) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  const wanted: Record<string, number> = {};
  for (const [name, n] of items) {
    for (let left = n; left > 0; left -= 64) await cmd(`give {bot} minecraft:${name} ${Math.min(64, left)}`);
    wanted[name] = (wanted[name] ?? 0) + n;
  }
  await eventually(() => Object.entries(wanted).every(([name, n]) => (carried()[name] ?? 0) === n), "the kit", 10000);
}

/** The leg_logs reactions, timed from `t0`, with a counter of those running. */
function watchReactions(bot: Bot, t0: () => number): { lines: string[]; starts: Array<{ t: number; at: number; why: string }>; running: () => number; lastEnd: () => number; stop: () => void } {
  const lines: string[] = [];
  const starts: Array<{ t: number; at: number; why: string }> = [];
  let running = 0;
  let lastEnd = Date.now();
  const sec = (): string => ((Date.now() - t0()) / 1000).toFixed(1);
  const onStart = (d: { name: string; why: string }): void => {
    running += 1;
    if (d.name === "leg_logs") {
      starts.push({ t: (Date.now() - t0()) / 1000, at: Date.now(), why: d.why });
      lines.push(`${sec()} start ${d.name}: ${d.why.slice(0, 220)}`);
    }
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    running = Math.max(0, running - 1);
    lastEnd = Date.now();
    if (d.name === "leg_logs") lines.push(`${sec()} end ${d.name}: ${String(d.outcome ?? "").slice(0, 220)}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  return {
    lines,
    starts,
    running: () => running,
    lastEnd: () => lastEnd,
    stop: () => {
      bot.removeListener("reaction_start" as never, onStart as never);
      bot.removeListener("reaction_end" as never, onEnd as never);
    }
  };
}

async function peerJoined(): Promise<Bot> {
  if (peer) return peer;
  const config = loadEvalConfig();
  peer = await new Promise<Bot>((resolve, reject) => {
    const b = mineflayer.createBot({ host: config.mcHost, port: config.mcPort, username: PEER, auth: "offline", ...(config.mcVersion !== "auto" ? { version: config.mcVersion } : {}) });
    const timer = setTimeout(() => reject(new Error("the second player did not spawn within 30 s")), 30000);
    b.once("spawn", () => {
      clearTimeout(timer);
      resolve(b);
    });
    b.once("error", reject);
  });
  peer.on("error", () => undefined);
  await cmd(`gamemode survival ${PEER}`);
  await cmd(`effect give ${PEER} minecraft:resistance 100000 4 true`);
  return peer;
}

/** The second player put at `p` and seen there by the bot. */
async function peerAt(p: Vec3Like, what: string): Promise<void> {
  await ow(`tp ${PEER} ${p.x} ${p.y} ${p.z} 90 0`);
  await eventually(() => !!arena.bot.players[PEER]?.entity && Math.hypot(arena.bot.players[PEER]!.entity.position.x - p.x, arena.bot.players[PEER]!.entity.position.z - p.z) < 1, what, 20000);
}

/** The stand 40 west of the wall (outside the arena), the second player's far place. */
async function farStand(): Promise<Vec3Like> {
  const o = arena.origin;
  await ow(`fill ${o.x - 35} ${o.y - 1} ${o.z - 1} ${o.x - 33} ${o.y - 1} ${o.z + 1} minecraft:stone`);
  return { x: o.x - 33.5, y: o.y, z: o.z + 0.5 };
}

/** The wall a player built: oak logs 3 wide and 3 high, 6 east of the arena's middle; its logs at the client. */
async function logWall(): Promise<() => number> {
  const o = arena.origin;
  const bot = arena.bot;
  await ow(`fill ${o.x + 6} ${o.y} ${o.z - 1} ${o.x + 6} ${o.y + 2} ${o.z + 1} minecraft:oak_log`);
  const wallLogs = (): number => {
    let k = 0;
    for (let dy = 0; dy <= 2; dy++) for (let dz = -1; dz <= 1; dz++) if (bot.blockAt(new Vec3(o.x + 6, o.y + dy, o.z + dz))?.name === "oak_log") k++;
    return k;
  };
  await eventually(() => wallLogs() === 9, "the wall at the client", 10000);
  return wallLogs;
}

function deathCounter(bot: Bot): { n: () => number; stop: () => void } {
  let deaths = 0;
  const onDeath = (): void => {
    deaths += 1;
  };
  bot.on("death", onDeath);
  return { n: () => deaths, stop: () => bot.removeListener("death", onDeath) };
}

// ---- watch (146): 20f2's any stage in the End run, the player's log wall ----------------------------------------------------------

async function watchRep(arm: "line" | "fix", n: number): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  legLogsKnobs.endPlayers = arm === "fix";
  setEndRun(bot, true);
  setBuildingTask(bot, false);
  await quiet();
  await arena.reset();
  const p = await peerJoined();
  const o = arena.origin;
  const wallLogs = await logWall();
  const far = await farStand();
  await peerAt({ x: o.x - 5.5, y: o.y, z: o.z + 0.5 }, "the second player in the arena, seen by the bot");
  await kit([["stone_pickaxe", 1], ["crafting_table", 1], ["bread", 12]]);
  const t0 = Date.now();
  const w = watchReactions(bot, () => t0);
  const deaths = deathCounter(bot);
  arena.body.reflexes.start();
  try {
    const peerFromWall = r1(Math.hypot(p.entity.position.x - (o.x + 6.5), p.entity.position.z - (o.z + 0.5)));
    await sleep(WATCH_S * 1000);
    await eventually(() => w.running() === 0, "no reaction running", 50000).catch(() => undefined);
    const nearLogs = logsOf(carried());
    const nearTakes = w.starts.length;
    const wallNear = wallLogs();
    let farPart: Record<string, unknown> | null = null;
    if (arm === "fix") {
      await peerAt(far, "the second player on the far stand, still seen");
      const tFar = (Date.now() - t0) / 1000;
      await eventually(() => logsOf(carried()) >= 1 && w.running() === 0 && Date.now() - w.lastEnd() > 5000, "the wall's logs taken", 60000).catch(() => undefined);
      farPart = { peerFromWall: r1(Math.hypot(far.x - (o.x + 6.5), far.z - (o.z + 0.5))), logs: logsOf(carried()), firstTake: w.starts.find((s) => s.t >= tFar)?.t ?? null, at: r1(tFar) };
    }
    return { peerFromWall, nearTakes, nearLogs, wallNear, wallLeft: wallLogs(), far: farPart, reactions: w.lines.slice(0, 10), seconds: r1((Date.now() - t0) / 1000), deaths: deaths.n(), n };
  } finally {
    w.stop();
    deaths.stop();
    await quiet();
    setEndRun(bot, false);
  }
}

// ---- leg (146): z20d-s5's savanna, mc.findStronghold, the second player at the start ---------------------------------------------

async function atTheSavanna(): Promise<void> {
  const SITE = readSite(SAVANNA);
  const bot = arena.bot;
  await quiet();
  await cmd("time set day");
  await cmd("weather clear");
  if (!laidSavanna) {
    await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
    await ow(`tp {bot} ${FEET.x} ${SITE.kept.y1 + 40} ${FEET.z}`);
    await eventually(() => Math.hypot(bot.entity.position.x - FEET.x, bot.entity.position.z - FEET.z) < 1 && !!bot.blockAt(new Vec3(FEET.x + 6, FEET.y, FEET.z + 6)), "the bot over the place, its chunks in", 60000);
    await sleep(1500);
    await laySite(ow, SITE);
    laidSavanna = true;
    await sleep(2000);
  }
  await ow(`tp {bot} ${FEET.x} ${FEET.y} ${FEET.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(FEET.x, FEET.y, FEET.z)) < 1.2, "the bot at the place", 20000);
  const K = SITE.kept;
  await eventually(() => [[K.x0, K.y0, K.z0], [K.x1, K.y1, K.z1], [K.x0, K.y1, K.z1], [K.x1, K.y0, K.z0]].every(([x, y, z]) => !!bot.blockAt(new Vec3(x, y, z))), "the box's chunks at the client", 30000);
  await sleep(500);
  await patchSite(ow, SITE, (p) => bot.blockAt(p), 3, 800);
  await ow(`tp {bot} ${FEET.x} ${FEET.y} ${FEET.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(FEET.x, FEET.y, FEET.z)) < 0.8 && bot.entity.onGround, "the bot on its spot", 15000);
  for (const type of ["zombie", "skeleton", "creeper", "spider", "enderman", "witch", "husk", "item", "experience_orb", "sheep", "cow", "pig", "chicken", "rabbit", "horse", "donkey", "llama"]) await cmd(`execute at {bot} run kill @e[type=${type},distance=..96]`).catch(() => undefined);
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
}

async function legRep(arm: "line" | "fix", n: number): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  legLogsKnobs.endPlayers = arm === "fix";
  setEndRun(bot, true);
  setBuildingTask(bot, false);
  await peerJoined();
  await atTheSavanna();
  await peerAt(LEG_PEER, "the second player beside the start, seen by the bot");
  await kit(
    [["stone_pickaxe", 1], ["stone_sword", 1], ["ender_eye", 13], ["cooked_beef", 20], ["netherrack", 64], ["stick", 1], ["water_bucket", 1], ["bow", 1], ["arrow", 22]],
    [["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]
  );
  forgetStronghold(bot);
  presetStrongholdPoint(bot, CROSSING, "the lines", 2);
  const peerPos = (): Vec3Like => {
    const e = bot.players[PEER]?.entity;
    return e ? { x: e.position.x, y: e.position.y, z: e.position.z } : LEG_PEER;
  };
  const takes: Array<{ s: number; how: string; at: Vec3Like; fromPeer: number; line: string }> = [];
  const t0 = Date.now();
  const onLine = (line: string): void => {
    if (!line.startsWith("on the way, wood")) return;
    const at = atOf(line);
    if (at && /took [1-9]/.test(line)) takes.push({ s: r1((Date.now() - t0) / 1000), how: "leg", at, fromPeer: fromPeer(at, peerPos()), line: line.slice(0, 160) });
  };
  const w = watchReactions(bot, () => t0);
  const onStart = (d: { name: string; why: string }): void => {
    const at = d.name === "leg_logs" ? atOf(d.why) : null;
    if (at) takes.push({ s: r1((Date.now() - t0) / 1000), how: "watcher", at, fromPeer: fromPeer(at, peerPos()), line: d.why.slice(0, 160) });
  };
  bot.on("stronghold_search" as never, onLine as never);
  bot.on("reaction_start" as never, onStart as never);
  const deaths = deathCounter(bot);
  const start = bot.entity.position.clone();
  const before = logsOf(carried());
  arena.body.reflexes.start();
  let out: Awaited<ReturnType<typeof arena.body.runProgram>>;
  try {
    out = await arena.body.runProgram(`const r = await mc.findStronghold({maxSeconds:${LEG_SECONDS}}); return r;`, { timeoutMs: (LEG_SECONDS + 60) * 1000 });
  } finally {
    bot.removeListener("stronghold_search" as never, onLine as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    w.stop();
    deaths.stop();
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const pos = bot.entity.position;
  const toward = (p: { x: number; z: number }): number => Math.hypot(p.x - CROSSING.x, p.z - CROSSING.z);
  const data = {
    status: out.status,
    error: out.error ? `${out.error.code}: ${out.error.message}`.slice(0, 160) : null,
    peerFromStart: r1(Math.hypot(peerPos().x - start.x, peerPos().z - start.z)),
    takes,
    nearPeer: takes.filter((t) => t.fromPeer <= 32).length,
    gained: logsOf(carried()) - before,
    closer: Math.round(toward(start) - toward(pos)),
    seconds: r1(out.durationMs / 1000),
    deaths: deaths.n(),
    n
  };
  setEndRun(bot, false);
  return data;
}

// ---- restock (146): 20g's staging, the second player near the trees --------------------------------------------------------------

/** The stronghold's point (a chunk's corner) and its start's column: 4 west and 4 north of the arena's middle (20g's). */
const CORNER = { x: 8192, z: 8192 };
/** The bot's start: 9 west and 9 north of the middle (7 off the column). */
const START = { dx: -9, dz: -9 };
/** 20g's trees, a pair a rep in turn: oak trunks of 5 logs and a cap of leaves, 21 to 26 off the bot's start. */
const TREES = [
  [{ dx: 9, dz: 9 }, { dx: 9, dz: 5 }],
  [{ dx: 5, dz: 9 }, { dx: 9, dz: 1 }],
  [{ dx: 1, dz: 9 }, { dx: 7, dz: 7 }]
];
/** The second player in the arena's north-east corner, off the bot's way, 10.5 to 21 from every trunk. */
const REST_PEER = { dx: 10.5, dz: -9.5 };
/** Short of wood only: no pickaxe, a stick, a table; 20 cooked porkchops (18 wanted: 12 for the gate, 6 for the way). */
const REST_KIT: Array<[string, number]> = [["stick", 1], ["crafting_table", 1], ["cooked_porkchop", 20], ["stone_sword", 1], ["water_bucket", 1], ["ender_eye", 12], ["bow", 1], ["arrow", 24], ["netherrack", 88]];
const WORN: Array<[string, string]> = [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];

async function plantTrees(rep: number): Promise<Vec3Like[]> {
  const lows: Vec3Like[] = [];
  for (const t of TREES[(rep - 1) % TREES.length]) {
    const lo = arena.at(t.dx, 0, t.dz);
    await cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${lo.x} ${lo.y + 4} ${lo.z} minecraft:oak_log`);
    await cmd(`fill ${lo.x - 1} ${lo.y + 5} ${lo.z - 1} ${lo.x + 1} ${lo.y + 5} ${lo.z + 1} minecraft:oak_leaves[persistent=true]`);
    lows.push(lo);
  }
  const ids = [arena.bot.registry.blocksByName.oak_log.id];
  await eventually(() => arena.bot.findBlocks({ matching: ids, maxDistance: 40, count: 20 }).length === 10, "the 10 logs seen", 5000);
  return lows;
}

/** One mc.findStronghold() call staged as 20g's: the lines, the way down's first line (the rep's end 2 s after), the result. */
async function descentCall(t0: number): Promise<{ lines: Array<{ s: number; line: string }>; down: { s: number; logs: number; short: boolean } | null; status: string; stage: unknown; stopped: string | null }> {
  const bot = arena.bot;
  const lines: Array<{ s: number; line: string }> = [];
  let down: { s: number; logs: number; short: boolean } | null = null;
  let stopAfter: ReturnType<typeof setTimeout> | undefined;
  const onLine = (line: string): void => {
    const s = r1((Date.now() - t0) / 1000);
    lines.push({ s, line });
    if (!down && /^over the start|^the column at|^the staircase/.test(line)) {
      down = { s, logs: logsWorth(carried()), short: descentKitCheck(endKitViewOf(bot)).short };
      stopAfter = setTimeout(() => arena.body.interrupt("the way down begun: the rep's end"), 2000);
    }
  };
  bot.on("stronghold_search" as never, onLine as never);
  try {
    const r = await arena.body.runProgram(`return await mc.findStronghold({ maxSeconds: ${RESTOCK_SECONDS} });`, { timeoutMs: (RESTOCK_SECONDS + 60) * 1000 });
    const v = (r.value ?? {}) as Record<string, unknown>;
    return { lines, down, status: r.status, stage: v.stage, stopped: typeof v.stoppedBecause === "string" ? v.stoppedBecause : null };
  } finally {
    if (stopAfter) clearTimeout(stopAfter);
    bot.removeListener("stronghold_search" as never, onLine as never);
  }
}

async function restockRep(arm: "line" | "fix", n: number): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  legLogsKnobs.endPlayers = arm === "fix";
  descentKitKnobs.on = true;
  forgetDescentRestock(bot);
  setEndRun(bot, true);
  setBuildingTask(bot, false);
  forgetRoom(bot);
  await quiet();
  await arena.reset();
  await eventually(() => normalizeDimension(bot.game?.dimension) === "overworld", "in the overworld", 10000);
  await peerJoined();
  const far = await farStand();
  const lows = await plantTrees(n);
  const rp = arena.at(REST_PEER.dx, 0, REST_PEER.dz);
  await peerAt(rp, "the second player in the arena's corner, seen by the bot");
  await kit(REST_KIT, WORN);
  const st = arena.at(START.dx, 0, START.dz);
  await cmd(`tp {bot} ${st.x + 0.5} ${st.y} ${st.z + 0.5} 0 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (st.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.z - (st.z + 0.5)) < 0.3 && bot.entity.onGround, "at the start", 5000);
  await sleep(500);
  forgetStronghold(bot);
  presetStrongholdPoint(bot, CORNER, "the lines", 2);
  const before = descentKitCheck(endKitViewOf(bot));
  const peerFromTrees = lows.map((lo) => fromPeer(lo, rp));
  const t0 = Date.now();
  const deaths = deathCounter(bot);
  try {
    const first = await descentCall(t0);
    const afterFirst = carried();
    const row: Record<string, unknown> = {
      before: { woodShort: before.wood.short, logsWanted: before.wood.logs, foodShort: before.food.short, meals: before.food.meals },
      peerFromTrees,
      first: {
        restock: first.lines.filter((l) => /^before the way down/.test(l.line)).map((l) => `${l.s}s ${l.line.slice(0, 220)}`),
        down: first.down,
        status: first.status,
        stage: first.stage,
        stopped: first.stopped ? first.stopped.slice(0, 300) : null,
        logs: logsOf(afterFirst),
        meals: countMeals(afterFirst)
      }
    };
    if (arm === "fix" && !first.down) {
      // The second player steps out beyond 32 of the trees: the next call restocks.
      await quiet();
      await peerAt(far, "the second player on the far stand, still seen");
      const st2 = bot.entity.position;
      const second = await descentCall(t0);
      row.second = {
        peerFromTrees: lows.map((lo) => fromPeer(lo, far)),
        from: { x: r1(st2.x), z: r1(st2.z) },
        restock: second.lines.filter((l) => /^before the way down/.test(l.line)).map((l) => `${l.s}s ${l.line.slice(0, 220)}`),
        down: second.down,
        status: second.status,
        stopped: second.stopped ? second.stopped.slice(0, 200) : null,
        logs: logsOf(carried())
      };
    }
    row.seconds = r1((Date.now() - t0) / 1000);
    row.deaths = deaths.n();
    row.n = n;
    return row;
  } finally {
    deaths.stop();
    await quiet();
    setEndRun(bot, false);
  }
}

// ---- build (147): a build of its own in the background into a task that is no building task ---------------------------------------

/** A cobblestone wall 9 long (west to east), 2 thick, 3 high: 54 blocks. */
const WALL2 = structureFrom({ x: 9, y: 3, z: 2 }, data.dataVersion, () => blockState("cobblestone"));
const library = new StructureLibrary([{ name: "wall2", description: "a cobblestone wall 9 long, 2 thick, 3 high", structure: WALL2 }]);

async function buildRep(arm: "build" | "none", n: number): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  legLogsKnobs.endPlayers = true;
  setEndRun(bot, false);
  setBuildingTask(bot, false);
  await quiet();
  await arena.reset();
  forgetStonePickaxeStood(bot);
  if (peer) await peerAt(await farStand(), "the second player on the far stand");
  const wallLogs = await logWall();
  await kit([...Object.entries(BUILD_KIT), ["cobblestone", 55], ["dirt", 16], ["bread", 12]] as Array<[string, number]>);
  const events: Array<Record<string, unknown>> = [];
  const tools = arm === "build" ? new BuildTools({ body: arena.body, data, library, log: (e) => events.push(e) }) : null;
  const t0 = Date.now();
  const w = watchReactions(bot, () => t0);
  const deaths = deathCounter(bot);
  let heldSamples = 0;
  let samples = 0;
  const sampler = setInterval(() => {
    if (tools?.running) {
      samples += 1;
      if (idleHeld(bot)) heldSamples += 1;
    }
  }, 500);
  try {
    let started = "";
    let ended: number | null = null;
    let next: number | null = null;
    if (tools) {
      // The building task starts the build (the router's building group: the mark on) ...
      setBuildingTask(bot, true);
      const origin = arena.at(-11, 0, -11);
      started = await tools.execute("build_structure", { structure: "wall2", x: origin.x, y: origin.y, z: origin.z });
      arena.body.reflexes.start();
      // ... and ends; the next task is no building task (loop.ts sets the mark at its start); the build goes on.
      await sleep(2000);
      setBuildingTask(bot, false);
      next = r1((Date.now() - t0) / 1000);
      await eventually(() => !tools.running, "the build's end", BUILD_S * 1000).catch(() => undefined);
      if (tools.running) await tools.execute("build_stop", { reason: "the drill's time" });
      ended = r1((Date.now() - t0) / 1000);
    } else {
      arena.body.reflexes.start();
    }
    const endAt = t0 + (ended ?? 0) * 1000;
    const during = w.starts.filter((s) => s.at < endAt).length;
    // After the build (or from the start, the control): the "everywhere" rule's take of the wall.
    await eventually(() => logsOf(carried()) >= 1 && w.running() === 0 && Date.now() - w.lastEnd() > 5000, "the wall's logs taken", 60000).catch(() => undefined);
    const firstAfter = w.starts.find((s) => s.at >= endAt);
    return {
      started: started.split("\n")[0]?.slice(0, 120) ?? "",
      nextTaskAt: next,
      buildEnded: ended,
      built: events.filter((e) => e.type === "click").length,
      heldWhileRunning: tools ? `${heldSamples}/${samples}` : null,
      takesDuring: during,
      firstTakeAfterEnd: firstAfter ? r1((firstAfter.at - endAt) / 1000) : null,
      logs: logsOf(carried()),
      wallLeft: wallLogs(),
      reactions: w.lines.slice(0, 8),
      seconds: r1((Date.now() - t0) / 1000),
      deaths: deaths.n(),
      n
    };
  } finally {
    clearInterval(sampler);
    w.stop();
    deaths.stop();
    await quiet();
    tools?.dispose();
  }
}

// ---- the tests ---------------------------------------------------------------------------------------------------------------------

test("20f5 build: (147) a build of its own running into a task that is no building task, against no build", { skip: !want("build"), timeout: REPS * BUILD_ARMS.length * (BUILD_S + 150) * 1000 + 300000 }, async (t) => {
  for (const arm of BUILD_ARMS) {
    for (let n = 1; n <= REPS; n++) {
      const d = await buildRep(arm, n);
      console.log(`MEASURE ${TAG} ${arm} build ${n} ${JSON.stringify(d)}`);
      t.diagnostic(`${arm} ${n} ${JSON.stringify(d)}`);
      assert.equal(d.deaths, 0, "no death");
      if (arm === "build") assert.equal(d.takesDuring, 0, `no take while the build runs: ${JSON.stringify(d)}`);
      assert.ok((d.logs as number) >= 1, `the take once nothing holds it: ${JSON.stringify(d)}`);
    }
  }
});

test("20f5 watch: (146) 20f2's any stage, no log of a wall within 32 of a foreign player, line against fix", { skip: !want("watch"), timeout: REPS * ARMS.length * (WATCH_S + 160) * 1000 + 300000 }, async (t) => {
  for (const arm of ARMS) {
    for (let n = 1; n <= REPS; n++) {
      const d = await watchRep(arm, n);
      console.log(`MEASURE ${TAG} ${arm} watch ${n} ${JSON.stringify(d)}`);
      t.diagnostic(`${arm} ${n} ${JSON.stringify(d)}`);
      assert.equal(d.deaths, 0, "no death");
      assert.ok((d.peerFromWall as number) < 32, "the second player within 32 of the wall");
      if (arm === "line") assert.ok((d.nearLogs as number) >= 1, `the line takes the wall's logs: ${JSON.stringify(d)}`);
      else {
        assert.equal(d.nearTakes, 0, `the fix: none near the player: ${JSON.stringify(d)}`);
        assert.equal(d.nearLogs, 0);
        assert.ok(((d.far as { logs: number } | null)?.logs ?? 0) >= 1, `the fix: taken once the player is beyond 32: ${JSON.stringify(d)}`);
      }
    }
  }
});

test("20f5 restock: (146) the restock before the descent, no tree within 32 of a foreign player, line against fix", { skip: !want("restock"), timeout: REPS * ARMS.length * (2 * RESTOCK_SECONDS + 200) * 1000 + 300000 }, async (t) => {
  for (const arm of ARMS) {
    for (let n = 1; n <= REPS; n++) {
      const d = await restockRep(arm, n);
      console.log(`MEASURE ${TAG} ${arm} restock ${n} ${JSON.stringify(d)}`);
      t.diagnostic(`${arm} ${n} ${JSON.stringify(d)}`);
      assert.equal(d.deaths, 0, "no death");
      const b = d.before as { woodShort: boolean; foodShort: boolean };
      assert.ok(b.woodShort && !b.foodShort, "short of wood only");
      const first = d.first as { logs: number; down: unknown; stopped: string | null; restock: string[] };
      if (arm === "line") assert.ok(first.logs >= 1, `the line restocks the trees near the player: ${JSON.stringify(d)}`);
      else {
        assert.equal(first.logs, 0, `the fix: none near the player: ${JSON.stringify(d)}`);
        assert.equal(first.down, null, "not down");
        assert.ok(String(first.stopped ?? "").startsWith(DESCENT_HOLD), `held: ${first.stopped}`);
        assert.ok(first.restock.some((l) => /within 32 of another player .*a player's logs, left/.test(l)), "the words say why");
        const second = d.second as { logs: number } | undefined;
        assert.ok((second?.logs ?? 0) >= 1, `the fix: restocked once the player is beyond 32: ${JSON.stringify(d)}`);
      }
    }
  }
});

test("20f5 leg: (146) z20d-s5's leg with a foreign player at the start, line against fix", { skip: !want("leg"), timeout: REPS * ARMS.length * (LEG_SECONDS + 180) * 1000 + 300000 }, async (t) => {
  for (const arm of ARMS) {
    for (let n = 1; n <= REPS; n++) {
      const d = await legRep(arm, n);
      console.log(`MEASURE ${TAG} ${arm} leg ${n} ${JSON.stringify(d)}`);
      t.diagnostic(`${arm} ${n} ${JSON.stringify(d)}`);
      assert.equal(d.deaths, 0, "no death");
      if (arm === "line") assert.ok((d.nearPeer as number) >= 1, `the line takes trunks within 32 of the player: ${JSON.stringify(d)}`);
      else assert.equal(d.nearPeer, 0, `the fix: no trunk within 32 of the player: ${JSON.stringify(d)}`);
    }
  }
});
