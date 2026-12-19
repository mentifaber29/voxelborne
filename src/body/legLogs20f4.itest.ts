// Round 20f4 on the server (docs/phases/20f4.md, legLogs.ts legLogsKnobs.deathStage, .players and .stemsFar): the owner's word
// of 2026-12-05 on 20f3's questions 123 to 125, each case with the reflexes on, vanilla perception, no program (the
// model's turn: between programs, the chores' moment).
// The cases (LEGLOGS20F4 a comma list, default all; LEGLOGS20F4_REPS the reps of each arm, default 3):
//   death  (123) z20d-s5's savanna (fixtures/sites/20f-z20d-s5-savanna, 20f2's and 20f3's place: (13419.5, 68, 17930.5),
//          acacia trunks 8.6 and 11 off), not the End run, day: a stone pickaxe, a table, 4 oak logs (4 logs' worth: no take)
//          and bread carried until the watcher's look marks the stone pickaxe's stage; then the bot dies there (the
//          inventory cleared first, so nothing lies about; its spawn point the same spot) and respawns with nothing. For
//          LEGLOGS20F4_BARE s (30) nothing is given; then a stone pickaxe, and the watch goes on to LEGLOGS20F4_AFTER s (90).
//          The line (20f3: the stage kept through a death) takes the logs at once after the respawn; the fix (a death forgets
//          the stage) none until the stone pickaxe is carried, then the logs.
//   player (124) the sky arena (overworld): a player-built wall of oak logs (3 wide, 3 high) 6 east of the bot, a second
//          player (a plain client, no body of this process: foreign) 6 west of the bot, 12.5 from the wall; the bot outside
//          the End run with a stone pickaxe, a table and no wood. The line (LEG_LOGS_PLAYERS=off) takes the wall's logs; the
//          fix none for LEGLOGS20F4_PLAYER_S s (25). Then (the fix's arm only) the second player steps out to 40 west of the
//          wall, beyond 32: the fix takes them.
//   stems  (125) z18b-s2's Nether (fixtures/sites/20f4-z18b-s2-edge, read offline from server-data-2/world.z18b-s2-death): the
//          warped forest's south edge, the bot on the netherrack slope at (297.5, 66, 617.5), the nearest warped trunk in sight
//          19.7 off (278, 63, 614), none within 12; the End run, mobs off, 18j's kit (3 shields: no shield want), 2 warped
//          planks and 1 stick (0 logs' worth). The line (LEG_LOGS_STEMS_FAR=off: 18j's look within 12) takes none in 30 s; the fix
//          (the look out to 32) walks there and takes stems. LEGLOGS20F4_STEMS_S s (60) at most.
// The arms: LEGLOGS20F4_ARM "line", "fix" or "both" (default both): the case's 20f4 knob off or on.
// Measured (one MEASURE line a rep): the wood before and after, the leg_logs reactions with their outcomes and times, the
// stage's mark, the deaths (the death case's own one aside).
// Run with: npx tsx tools/coordinator/lockrun.ts <n> "20f4 leg logs" --limit 90 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/legLogs20f4.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mineflayer, { type Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { loadEvalConfig } from "../eval/config";
import { setEndRun } from "./bowLock";
import { forgetStonePickaxeStood, legLogsKnobs, logsWorth, setBuildingTask, stonePickaxeStood } from "./legLogs";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { wayFoodKnobs } from "./wayFood";

const TAG = "[20f4]";
const ONLY = (process.env.LEGLOGS20F4 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.LEGLOGS20F4_REPS ?? 3);
const BARE_S = Number(process.env.LEGLOGS20F4_BARE ?? 30);
const AFTER_S = Number(process.env.LEGLOGS20F4_AFTER ?? 90);
const PLAYER_S = Number(process.env.LEGLOGS20F4_PLAYER_S ?? 25);
const STEMS_S = Number(process.env.LEGLOGS20F4_STEMS_S ?? 60);
const ARMS = ((): Array<"line" | "fix"> => {
  const a = (process.env.LEGLOGS20F4_ARM ?? "both").trim().toLowerCase();
  return a === "line" ? ["line"] : a === "fix" ? ["fix"] : ["line", "fix"];
})();

const SAVANNA = "20f-z20d-s5-savanna";
const FEET = { x: 13419.5, y: 68, z: 17930.5 };
const EDGE = "20f4-z18b-s2-edge";
const SPOT = { x: 297.5, y: 66, z: 617.5 };
const PEER = "Ada20f4";

/** (125) 18j's End run kit in the Nether: 3 shields (one in the off hand), half a log's worth of wood, 2 iron pickaxes, a table, food. */
const STEMS_KIT: Array<[string, number]> = [
  ["shield", 2], ["iron_pickaxe", 1], ["iron_pickaxe", 1], ["stone_sword", 1], ["crafting_table", 1], ["warped_planks", 2], ["stick", 1], ["cooked_beef", 24], ["cooked_porkchop", 16],
  ["cobblestone", 64], ["netherrack", 40], ["ender_pearl", 12], ["blaze_rod", 7], ["flint_and_steel", 1]
];

let arena: Arena;
let peer: Bot | null = null;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
let laidSavanna = false;
let usedEdge = false;

function carried(): Record<string, number> {
  const c: Record<string, number> = {};
  for (const i of arena.bot.inventory.items()) c[i.name] = (c[i.name] ?? 0) + i.count;
  return c;
}
const woodWords = (c: Record<string, number>): string =>
  Object.entries(c)
    .filter(([n]) => /_(planks|stem|log|hyphae|wood)$/.test(n) || n === "stick" || n === "crafting_table")
    .map(([n, k]) => `${k} ${n}`)
    .join(", ");
const logsOf = (c: Record<string, number>): number => Object.entries(c).reduce((k, [name, v]) => k + (/_(log|stem)$/.test(name) ? v : 0), 0);

before(async () => {
  arena = await openArena("LegLogsBot20f4");
  await cmd("difficulty easy");
  setPerception(arena.bot, VANILLA);
  wayFoodKnobs.hunt = false;
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  legLogsKnobs.deathStage = true;
  legLogsKnobs.players = true;
  legLogsKnobs.stemsFar = true;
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
    if (laidSavanna) await unloadSite(ow, readSite(SAVANNA)).catch(() => undefined);
    if (usedEdge) {
      await arena.cmd("gamerule spawn_mobs true").catch(() => undefined);
      await unloadSite(nether, readSite(EDGE)).catch(() => undefined);
      await ow("tp {bot} 8200.5 200 8200.5").catch(() => undefined);
      await sleep(1500);
    }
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
    await cmd(`give {bot} minecraft:${name} ${n}`);
    wanted[name] = (wanted[name] ?? 0) + n;
  }
  await eventually(() => Object.entries(wanted).every(([name, n]) => (carried()[name] ?? 0) === n), "the kit", 10000);
}

/** The reactions of interest, timed from `t0`, with a counter of those running. */
function watchReactions(bot: Bot, t0: () => number): { lines: string[]; starts: Array<{ t: number; at: number; name: string; why: string }>; running: () => number; lastEnd: () => number; stop: () => void } {
  const lines: string[] = [];
  const starts: Array<{ t: number; at: number; name: string; why: string }> = [];
  let running = 0;
  let lastEnd = Date.now();
  const sec = (): string => ((Date.now() - t0()) / 1000).toFixed(1);
  const onStart = (d: { name: string; why: string }): void => {
    running += 1;
    if (/^(leg_logs|early_gear|room|junk_out|pick_up|arm_up)$/.test(d.name)) {
      starts.push({ t: (Date.now() - t0()) / 1000, at: Date.now(), name: d.name, why: d.why });
      lines.push(`${sec()} start ${d.name}: ${d.why.slice(0, 220)}`);
    }
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    running = Math.max(0, running - 1);
    lastEnd = Date.now();
    if (/^(leg_logs|early_gear|room|junk_out|pick_up|arm_up)$/.test(d.name)) lines.push(`${sec()} end ${d.name}: ${String(d.outcome ?? "").slice(0, 220)}`);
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

// ---- (123) the death on the savanna ----------------------------------------------------------------------------------------------

/** The savanna as the death world had it (laid once, patched back each rep), the bot on its spot, healed, day, nothing about. */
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
  await killAround();
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
}

async function killAround(): Promise<void> {
  for (const type of ["zombie", "skeleton", "creeper", "spider", "enderman", "witch", "husk", "item", "experience_orb", "sheep", "cow", "pig", "chicken", "rabbit", "horse", "donkey", "llama"]) await cmd(`execute at {bot} run kill @e[type=${type},distance=..64]`).catch(() => undefined);
}

async function deathRep(arm: "line" | "fix", n: number): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  legLogsKnobs.deathStage = arm === "fix";
  setEndRun(bot, false);
  setBuildingTask(bot, false);
  await atTheSavanna();
  await kit([["stone_pickaxe", 1], ["crafting_table", 1], ["oak_log", 4], ["bread", 12]]);
  forgetStonePickaxeStood(bot);
  let t0 = Date.now();
  const w = watchReactions(bot, () => t0);
  let deaths = 0;
  const onDeath = (): void => {
    deaths += 1;
  };
  bot.on("death", onDeath);
  arena.body.reflexes.start();
  try {
    // Before the death: the watcher's look marks the stage (a stone pickaxe carried; 4 logs' worth, so no take).
    await eventually(() => stonePickaxeStood(bot, {}), "the stone pickaxe's stage marked by the watcher's look", 15000);
    const markedBefore = stonePickaxeStood(bot, {});
    await eventually(() => w.running() === 0, "no reaction running", 30000).catch(() => undefined);
    // The death on the spot: the inventory cleared first (nothing lies about to pick up again), the spawn point the same spot.
    await ow(`spawnpoint {bot} ${Math.floor(FEET.x)} ${FEET.y} ${Math.floor(FEET.z)}`);
    await cmd("clear {bot}");
    await eventually(() => bot.inventory.items().length === 0, "the inventory cleared", 8000);
    const deathsBefore = deaths;
    await cmd("kill {bot}");
    await eventually(() => deaths > deathsBefore, "the bot died", 10000);
    await eventually(() => bot.health > 0 && !!bot.entity && bot.entity.position.distanceTo(new Vec3(FEET.x, FEET.y, FEET.z)) < 3, "respawned on the spot", 30000);
    // The times from here on count from the respawn; a reaction started before it (cut by the death) is not this case's.
    const respawnAt = Date.now();
    t0 = respawnAt;
    const markedAfter = stonePickaxeStood(bot, {});
    await killAround();
    // BARE_S with nothing carried.
    await sleep(BARE_S * 1000);
    const atGive = carried();
    const givenAt = Date.now();
    const takesBare = w.starts.filter((s) => s.name === "leg_logs" && s.at >= respawnAt && s.at < givenAt).length;
    await cmd("give {bot} minecraft:stone_pickaxe 1");
    await eventually(() => (carried().stone_pickaxe ?? 0) >= 1, "the stone pickaxe given", 8000);
    const given = (givenAt - t0) / 1000;
    await eventually(() => logsWorth(carried()) >= 4 && w.running() === 0 && Date.now() - w.lastEnd() > 6000, "the wood back to 4 logs' worth", (AFTER_S - BARE_S) * 1000).catch(() => undefined);
    const has = carried();
    const firstLegs = w.starts.find((s) => s.name === "leg_logs" && s.at >= respawnAt);
    return {
      marked: [markedBefore, markedAfter],
      takesBeforeDeath: w.starts.filter((s) => s.name === "leg_logs" && s.at < respawnAt).length,
      firstLegLogs: firstLegs ? Math.round(firstLegs.t * 10) / 10 : null,
      takesBeforeGive: takesBare,
      logsAtGive: logsOf(atGive),
      givenAt: Math.round(given * 10) / 10,
      takesAfterGive: w.starts.filter((s) => s.name === "leg_logs" && s.at >= givenAt).length,
      wood: woodWords(has),
      logs: logsOf(has),
      worth: logsWorth(has),
      reactions: w.lines.slice(-14),
      seconds: Math.round((Date.now() - t0) / 100) / 10,
      deaths: deaths - 1,
      n
    };
  } finally {
    w.stop();
    bot.removeListener("death", onDeath);
    await quiet();
  }
}

// ---- (124) the player's log wall in the sky arena ------------------------------------------------------------------------------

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
  return peer;
}

async function playerRep(arm: "line" | "fix", n: number): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  legLogsKnobs.players = arm === "fix";
  setEndRun(bot, false);
  setBuildingTask(bot, false);
  await quiet();
  await arena.reset();
  const p = await peerJoined();
  const o = arena.origin;
  // The wall a player built: oak logs 3 wide and 3 high, 6 east of the bot.
  await ow(`fill ${o.x + 6} ${o.y} ${o.z - 1} ${o.x + 6} ${o.y + 2} ${o.z + 1} minecraft:oak_log`);
  // The far stand outside the box (40 west of the wall) for the fix's second part.
  await ow(`fill ${o.x - 35} ${o.y - 1} ${o.z - 1} ${o.x - 33} ${o.y - 1} ${o.z + 1} minecraft:stone`);
  await ow(`tp ${PEER} ${o.x - 5.5} ${o.y} ${o.z + 0.5} 90 0`);
  await eventually(() => !!bot.players[PEER]?.entity && bot.players[PEER]!.entity.position.distanceTo(new Vec3(o.x - 5.5, o.y, o.z + 0.5)) < 1, "the second player in the arena, seen by the bot", 15000);
  await kit([["stone_pickaxe", 1], ["crafting_table", 1], ["bread", 12]]);
  forgetStonePickaxeStood(bot);
  const wallLogs = (): number => {
    let k = 0;
    for (let dy = 0; dy <= 2; dy++) for (let dz = -1; dz <= 1; dz++) if (bot.blockAt(new Vec3(o.x + 6, o.y + dy, o.z + dz))?.name === "oak_log") k++;
    return k;
  };
  await eventually(() => wallLogs() === 9, "the wall at the client", 10000);
  const t0 = Date.now();
  const w = watchReactions(bot, () => t0);
  let deaths = 0;
  const onDeath = (): void => {
    deaths += 1;
  };
  bot.on("death", onDeath);
  arena.body.reflexes.start();
  try {
    const peerAt = p.entity.position;
    const near = Math.hypot(peerAt.x - (o.x + 6.5), peerAt.z - (o.z + 0.5));
    await sleep(PLAYER_S * 1000);
    await eventually(() => w.running() === 0, "no reaction running", 50000).catch(() => undefined);
    const nearLogs = logsOf(carried());
    const nearTakes = w.starts.filter((s) => s.name === "leg_logs").length;
    const wallNear = wallLogs();
    let far: Record<string, unknown> | null = null;
    if (arm === "fix") {
      // The second player steps out beyond 32 of the wall: the trunks are free to take.
      await ow(`tp ${PEER} ${o.x - 33.5} ${o.y} ${o.z + 0.5} 90 0`);
      await eventually(() => !!bot.players[PEER]?.entity && bot.players[PEER]!.entity.position.x < o.x - 30, "the second player far off, still seen", 15000);
      const tFar = (Date.now() - t0) / 1000;
      await eventually(() => logsOf(carried()) >= 1 && w.running() === 0 && Date.now() - w.lastEnd() > 5000, "the wall's logs taken", 60000).catch(() => undefined);
      far = { peerFromWall: Math.round(Math.hypot(o.x - 33.5 - (o.x + 6.5), 0) * 10) / 10, logs: logsOf(carried()), firstTake: w.starts.find((s) => s.name === "leg_logs" && s.t >= tFar)?.t ?? null, at: Math.round(tFar * 10) / 10 };
    }
    return {
      peerFromWall: Math.round(near * 10) / 10,
      marked: stonePickaxeStood(bot, {}),
      nearTakes,
      nearLogs,
      wallNear,
      wallLeft: wallLogs(),
      far,
      reactions: w.lines.slice(0, 12),
      seconds: Math.round((Date.now() - t0) / 100) / 10,
      deaths,
      n
    };
  } finally {
    w.stop();
    bot.removeListener("death", onDeath);
    await quiet();
  }
}

// ---- (125) the End run's stems 20 off in z18b-s2's Nether ----------------------------------------------------------------------

async function toNetherPlace(p: Vec3Like, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

/** z18b-s2's forest edge patched back where it lies in the server's own Nether, the bot on its spot. */
async function atTheEdge(): Promise<void> {
  const SITE = readSite(EDGE);
  const K = SITE.kept;
  const bot = arena.bot;
  await quiet();
  if (!usedEdge) {
    await arena.cmd("gamerule spawn_mobs false");
    usedEdge = true;
  }
  await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await toNetherPlace({ x: Math.floor((K.x0 + K.x1) / 2) + 0.5, y: 128, z: Math.floor((K.z0 + K.z1) / 2) + 0.5 });
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 60000);
  await sleep(800);
  const set = await patchSite(nether, SITE, (p) => bot.blockAt(p), 4, 1500);
  if (set.some((k) => k > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 48},y=${K.y0 - 24},z=${K.z0 - 48},dx=${K.x1 - K.x0 + 96},dy=${K.y1 - K.y0 + 48},dz=${K.z1 - K.z0 + 96}]`).catch(() => undefined);
}

async function stemsRep(arm: "line" | "fix", n: number): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  legLogsKnobs.stemsFar = arm === "fix";
  setEndRun(bot, true);
  setBuildingTask(bot, false);
  await atTheEdge();
  await kit(STEMS_KIT, [["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]);
  await toNetherPlace(SPOT, 90);
  await eventually(() => bot.entity.onGround, "on the ground", 10000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await readyShield(bot).catch(() => false);
  const before = carried();
  const t0 = Date.now();
  const w = watchReactions(bot, () => t0);
  let deaths = 0;
  const onDeath = (): void => {
    deaths += 1;
  };
  bot.on("death", onDeath);
  arena.body.reflexes.start();
  try {
    const on = arm === "fix";
    // The line watched 30 s at least (15 of the watcher's looks); the fix until its wood is back to 4 logs' worth.
    const done = (): boolean => (!on || logsWorth(carried()) >= 4) && w.running() === 0 && Date.now() - w.lastEnd() > 8000 && Date.now() - t0 > (on ? 15000 : 30000);
    await eventually(done, "the case settled", STEMS_S * 1000).catch(() => undefined);
  } finally {
    w.stop();
    bot.removeListener("death", onDeath);
    await quiet();
  }
  const has = carried();
  const stems = (has.warped_stem ?? 0) + (has.crimson_stem ?? 0) - (before.warped_stem ?? 0) - (before.crimson_stem ?? 0);
  const first = w.starts.find((s) => s.name === "leg_logs");
  return {
    wood: { before: woodWords(before), after: woodWords(has) },
    worth: [logsWorth(before), logsWorth(has)],
    stems,
    firstLegLogs: first ? { t: Math.round(first.t * 10) / 10, away: Number(/(\d+) blocks away/.exec(first.why)?.[1] ?? NaN) } : null,
    at: bot.entity ? { x: Math.round(bot.entity.position.x * 10) / 10, y: Math.round(bot.entity.position.y * 10) / 10, z: Math.round(bot.entity.position.z * 10) / 10 } : null,
    reactions: w.lines.slice(0, 12),
    seconds: Math.round((Date.now() - t0) / 100) / 10,
    deaths,
    n
  };
}

// ---- the tests ---------------------------------------------------------------------------------------------------------------------

test("20f4 death: (123) a death forgets the stone pickaxe's stage, line against fix", { skip: !want("death"), timeout: REPS * ARMS.length * (AFTER_S + 120) * 1000 + 300000 }, async (t) => {
  for (const arm of ARMS) {
    for (let n = 1; n <= REPS; n++) {
      const d = await deathRep(arm, n);
      console.log(`MEASURE ${TAG} ${arm} death ${n} ${JSON.stringify(d)}`);
      t.diagnostic(`${arm} ${n} ${JSON.stringify(d)}`);
      assert.equal(d.deaths, 0, "no death but the case's own");
      assert.deepEqual(d.marked, [true, arm === "line"], "the stage before and right after the death");
      if (arm === "line") assert.ok((d.takesBeforeGive as number) >= 1 && (d.logsAtGive as number) >= 1, `the line: logs at once after the respawn: ${JSON.stringify(d)}`);
      else {
        assert.equal(d.takesBeforeGive, 0, `the fix: no take before a stone pickaxe stands: ${JSON.stringify(d)}`);
        assert.equal(d.logsAtGive, 0);
        assert.ok((d.takesAfterGive as number) >= 1 && (d.logs as number) >= 1, `the fix: the logs once the stone pickaxe is carried: ${JSON.stringify(d)}`);
      }
    }
  }
});

test("20f4 player: (124) no log of a wall within 32 of a foreign player, line against fix", { skip: !want("player"), timeout: REPS * ARMS.length * (PLAYER_S + 160) * 1000 + 300000 }, async (t) => {
  for (const arm of ARMS) {
    for (let n = 1; n <= REPS; n++) {
      const d = await playerRep(arm, n);
      console.log(`MEASURE ${TAG} ${arm} player ${n} ${JSON.stringify(d)}`);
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

test("20f4 stems: (125) the End run's Nether stems 20 off, line against fix", { skip: !want("stems"), timeout: REPS * ARMS.length * (STEMS_S + 150) * 1000 + 300000 }, async (t) => {
  for (const arm of ARMS) {
    for (let n = 1; n <= REPS; n++) {
      const d = await stemsRep(arm, n);
      console.log(`MEASURE ${TAG} ${arm} stems ${n} ${JSON.stringify(d)}`);
      t.diagnostic(`${arm} ${n} ${JSON.stringify(d)}`);
      assert.equal(d.deaths, 0, "no death");
      if (arm === "line") assert.equal(d.stems, 0, `the line takes no stems beyond 12: ${JSON.stringify(d)}`);
      else {
        const first = d.firstLegLogs as { away: number } | null;
        assert.ok(first && first.away > 12 && first.away <= 32, `the fix: a trunk beyond 12 within 32: ${JSON.stringify(d)}`);
        assert.ok((d.stems as number) >= 1, `the fix takes stems: ${JSON.stringify(d)}`);
      }
    }
  }
});
