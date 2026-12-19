// 12e on the seed's real stronghold (seed mcagent-eval: z11f-s5r's, its locate point at (3680, 11376) on every pool
// server), in the vanilla profile, the reflexes on (the silverfish, the spawner's put-out, the fights as in a run).
// Parts, by STRONGHOLD_12E (comma-separated; all when unset):
//   rule:    locate, the frames and the stronghold's blocks' heights (the 1.21.11 rule the pack now says).
//   eyes:    throws from known spots: the eyes' direction against the true one (ANGLE_SIGMA), a throw at the start (dive).
//   sight:   the sighting drill: from where z11f-s5r stood at 359.4 min (3679.5, -31, 11377.5) the model's goTo up to
//            (3679, -5, 11376): kept and named (fix) or not (line: the watcher stopped); then from there to the portal
//            room, mc.findStronghold (fix) against the pack's way by hand (line).
//   inside:  from where z11f-s5r2 stood (3679.5, -14, 11376.4) to the portal room: fix against line, REPS each.
//   surface: from the surface 500 blocks west (on the way from the portal at (1558, 11468)): fix against line, REPS each.
// Measured each: seconds to the first stronghold block and to the portal room, throws, eyes lost, deaths, blocks dug,
// blocks walked, the portal room's spawner (gone?), silverfish killed. Printed as `12E ...` lines; asserted only that the
// fix reaches the portal room alive.
// Run with: npx tsx tools/coordinator/lockrun.ts 6 12e --limit 240 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/stronghold12e.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { parseLocate } from "../eval/setup";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import fs from "node:fs";
import { cellInfo } from "./sight";
import { forgetStronghold, strongholdMapOf, strongholdTimes } from "./strongholdSearch";
import { forgetStrongholdSightings, stopWatchingStrongholds, strongholdSeen, watchStrongholds } from "./strongholdSight";
import { perceptionOf } from "./perception";
import { useItemTraced } from "./use";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { readEye } from "./strongholdPlan";
import { STORE_SHIFT, copyKept, keep, restore, stored, strongholdBox, type StrongholdCopy } from "./testing/strongholdCopy";

const PARTS = new Set((process.env.STRONGHOLD_12E ?? "rule,eyes,sight,inside,surface").split(",").map((s) => s.trim()));
const REPS = Number(process.env.STRONGHOLD_12E_REPS ?? 2);
/** The arms to run, in their order (STRONGHOLD_12E_ARMS=fix: the fix alone). */
const ARMS = (order: Array<"line" | "fix">): Array<"line" | "fix"> => order.filter((a) => (process.env.STRONGHOLD_12E_ARMS ?? "line,fix").split(",").includes(a));
let arena: Arena;
let corner = { x: 3680, z: 11376 };
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

before(async () => {
  arena = await openArena("Strong12eBot");
  setPerception(arena.bot, VANILLA);
  await ow("gamerule announceAdvancements true");
  // As in a run: the reflexes on (the silverfish, the spawner put out, the fights, eating).
  arena.body.reflexes.start();
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** On the ground at (x, z): spreadplayers puts the player on the top block there. */
async function onSurface(x: number, z: number): Promise<void> {
  await arena.cmd(`gamemode survival {bot}`);
  // A dry top block near there (spreadplayers takes none in water or lava): the range widened until one is found.
  let out = "";
  let range = 2;
  for (; range <= 16; range *= 2) {
    out = await ow(`spreadplayers ${x} ${z} 0 ${range} false {bot}`);
    if (/Spread 1 player/.test(out)) break;
  }
  const down = (): boolean => arena.bot.entity.onGround || Boolean((arena.bot.entity as unknown as { isInWater?: boolean }).isInWater);
  if (!/Spread 1 player/.test(out)) {
    // The sea there (z11f-s5r walked east over water): down onto it from high up, slowly.
    await arena.cmd("effect give {bot} minecraft:slow_falling 60 0 true");
    await ow(`tp {bot} ${x} 140 ${z}`);
    await eventually(() => Math.hypot(arena.bot.entity.position.x - x, arena.bot.entity.position.z - z) < 2 && arena.bot.entity.position.y < 130 && down(), `down at ${x}, ${z}`, 60000);
    await arena.cmd("effect clear {bot} minecraft:slow_falling");
    range = 2;
  }
  await eventually(() => Math.hypot(arena.bot.entity.position.x - x, arena.bot.entity.position.z - z) < range + 2 && down(), `on the ground near ${x}, ${z}`, 30000);
  await sleep(3000);
}

/** In the rock at (x, y, z): a cell of air for the feet and the head carved there (it stands on what is under it). */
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

/** The run's kit (z11f-s5r at 3 h 40 min, as far as it bears on this): armour worn, sword, shield, pickaxes, blocks, food, 14 eyes. */
async function kit(eyes = 14): Promise<void> {
  // A run's start revokes the advancements (conditions.ts); Eye Spy is given only once.
  await arena.cmd("advancement revoke {bot} only minecraft:story/follow_ender_eye");
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  for (const [item, n] of [["iron_pickaxe", 1], ["stone_pickaxe", 1], ["diamond_sword", 1], ["cobblestone", 64], ["cobblestone", 64], ["cooked_beef", 32], ["oak_log", 4], ["water_bucket", 1], ["oak_boat", 1], ["birch_door", 3]] as const) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  if (eyes > 0) await arena.cmd(`give {bot} minecraft:ender_eye ${eyes}`);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:iron_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await arena.cmd("time set day");
  await eventually(() => inventoryCount(arena.bot, "cooked_beef") === 32 && inventoryCount(arena.bot, "ender_eye") === eyes, "the kit", 10000);
}

/** The frames, found by the test (not the bot: it sees nothing through rock), and their room's spawner. */
function portalRoom(): { frames: Vec3[]; spawner: Vec3 | null } {
  const bot = arena.bot;
  const frames = bot.findBlocks({ matching: bot.registry.blocksByName.end_portal_frame.id, maxDistance: 160, count: 12 });
  if (frames.length === 0) return { frames, spawner: null };
  const c = frames.reduce((s, f) => s.offset(f.x, f.y, f.z), new Vec3(0, 0, 0)).scaled(1 / frames.length);
  const spawner = bot.findBlocks({ matching: bot.registry.blocksByName.spawner.id, maxDistance: 160, count: 20 }).find((s) => s.distanceTo(c) < 14) ?? null;
  return { frames, spawner };
}

let roomSpawner: Vec3 | null = null;
let scanned = false;

/** The stronghold read by the test (a spectator over the start, the chunks loaded): its frames, spawner and bricks' heights. */
async function scan(): Promise<string> {
  const out = await arena.cmd(`execute in minecraft:overworld positioned 1558 64 11468 run locate structure minecraft:stronghold`);
  const located = parseLocate(out);
  assert.ok(located, out);
  corner = { x: located.x, z: located.z };
  await arena.cmd("gamemode spectator {bot}");
  await ow(`tp {bot} ${corner.x + 4} 20 ${corner.z + 4}`);
  await sleep(8000);
  const bot = arena.bot;
  const room = portalRoom();
  roomSpawner = room.spawner;
  const ids = ["stone_bricks", "mossy_stone_bricks", "cracked_stone_bricks", "infested_stone_bricks"].map((n) => bot.registry.blocksByName[n].id);
  const bricks = bot.findBlocks({ matching: ids, maxDistance: 128, count: 20000 });
  const ys = bricks.map((b) => b.y);
  const startBricks = bricks.filter((b) => b.x >= corner.x + 2 && b.x <= corner.x + 6 && b.z >= corner.z + 2 && b.z <= corner.z + 6);
  const startTop = startBricks.length ? Math.max(...startBricks.map((b) => b.y)) : null;
  await arena.cmd("gamemode survival {bot}");
  scanned = true;
  assert.ok(room.frames.length >= 12, "the portal room's frames");
  assert.ok(startTop !== null, "the start's staircase under the corner's 4, 4");
  const mid = (k: "x" | "z"): number => Math.round(room.frames.reduce((s, f) => s + f[k], 0) / room.frames.length);
  return `locate from the portal (1558, 11468): ${out}; corner (${corner.x}, ${corner.z}); ${bricks.length} stone bricks within 128, y ${Math.min(...ys)} to ${Math.max(...ys)}; the start's 5 by 5 (x ${corner.x + 2}..${corner.x + 6}, z ${corner.z + 2}..${corner.z + 6}) top at y ${startTop}; ${room.frames.length} frames at y ${room.frames[0]?.y} round (${mid("x")}, ${mid("z")}); spawner ${room.spawner ?? "none"}`;
}

/** The portal room as generated: its silverfish spawner back (a rep before mined it), its frames empty. */
async function roomAfresh(): Promise<void> {
  if (!scanned) console.log(`12E rule: ${await scan()}`);
  if (!roomSpawner) return;
  await ow(`setblock ${roomSpawner.x} ${roomSpawner.y} ${roomSpawner.z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:silverfish"}}}`);
  await ow(`kill @e[type=minecraft:silverfish,x=${roomSpawner.x - 40},y=${roomSpawner.y - 30},z=${roomSpawner.z - 40},dx=80,dy=60,dz=80]`);
}

interface Rep {
  arm: "fix" | "line";
  found: boolean;
  firstS: number | null;
  roomS: number | null;
  seconds: number;
  throws: number;
  eyesLost: number;
  deaths: number;
  dug: number;
  walked: number;
  spawnerGone: boolean | null;
  silverfishKilled: number;
  why: string;
}

/** Counts digs, the way walked, silverfish dead, deaths, and when a frame or a stronghold block first came within 6 (test-side). */
function meter(): { stop: () => { dug: number; walked: number; silverfish: number; deaths: number; firstMs: number | null; roomMs: number | null } } {
  const bot = arena.bot;
  const t0 = Date.now();
  let dug = 0;
  let walked = 0;
  let silverfish = 0;
  let deaths = 0;
  let firstMs: number | null = null;
  let roomMs: number | null = null;
  // A block next to the bot turned to air (mine's digs did not all come as diggingCompleted: the first walls broken
  // counted none); a door counts its two halves.
  const onDig = (old: { name?: string; position?: Vec3 } | null, now: { name?: string } | null): void => {
    if (!old?.name || !old.position || /^(air|cave_air|void_air|water|lava|fire|bubble_column)$/.test(old.name) || now?.name !== "air") return;
    if (old.position.offset(0.5, 0.5, 0.5).distanceTo(bot.entity.position) <= 6.5) dug++;
  };
  const onDead = (e: { name?: string }): void => {
    if (e.name === "silverfish") silverfish++;
  };
  const onDeath = (): void => void deaths++;
  bot.on("blockUpdate", onDig as never);
  bot.on("entityDead", onDead as never);
  bot.on("death", onDeath);
  let last = bot.entity.position.clone();
  const ids = ["stone_bricks", "mossy_stone_bricks", "cracked_stone_bricks", "infested_stone_bricks", "infested_mossy_stone_bricks", "infested_cracked_stone_bricks"].map((n) => bot.registry.blocksByName[n].id);
  const frameId = bot.registry.blocksByName.end_portal_frame.id;
  const timer = setInterval(() => {
    try {
      const p = bot.entity.position;
      const step = p.distanceTo(last);
      if (step < 12) walked += step;
      last = p.clone();
      // Below the strongholds' top and where no village or ruin stands (fresh 1 of the surface drill counted one at 91 s).
      if (firstMs === null && bot.findBlocks({ matching: ids, maxDistance: 3, count: 8 }).some((b) => b.y <= 40)) firstMs = Date.now() - t0;
      if (roomMs === null && bot.findBlocks({ matching: frameId, maxDistance: 6, count: 1 }).length > 0) roomMs = Date.now() - t0;
    } catch {
      // the bot respawning
    }
  }, 1000);
  return {
    stop: () => {
      clearInterval(timer);
      bot.removeListener("blockUpdate", onDig as never);
      bot.removeListener("entityDead", onDead as never);
      bot.removeListener("death", onDeath);
      return { dug, walked: Math.round(walked), silverfish, deaths, firstMs, roomMs };
    }
  };
}

/** A program's events in short words (the reflexes, deaths, damage). */
function eventWords(events: ReadonlyArray<{ type: string }>): string {
  return events
    .filter((e) => e.type !== "chat")
    .map((e) => {
      const x = e as { type: string; name?: string; detail?: string; reason?: string };
      return `${x.type}${x.name ? ` ${x.name}` : ""}${x.detail ? ` ${String(x.detail).slice(0, 70)}` : x.reason ? ` ${String(x.reason).slice(0, 70)}` : ""}`;
    })
    .join(" | ")
    .slice(0, 500);
}

function report(label: string, r: Rep): void {
  console.log(`12E ${label} ${r.arm}: ${r.found ? "portal room" : "NOT found"} in ${r.seconds} s; first stronghold block ${r.firstS ?? "-"} s, portal room ${r.roomS ?? "-"} s; throws ${r.throws}, eyes lost ${r.eyesLost}; deaths ${r.deaths}; dug ${r.dug}, walked ${r.walked}; spawner ${r.spawnerGone === null ? "-" : r.spawnerGone ? "gone" : "there"}, silverfish killed ${r.silverfishKilled}; ${r.why}`);
}

/** STRONGHOLD_12E_MAPS: the search's map written there (its seen cells and where the bot is), for a look afterwards. */
function writeMap(name: string): void {
  const bot = arena.bot;
  const map = strongholdMapOf(bot);
  if (!map || !process.env.STRONGHOLD_12E_MAPS) return;
  const cells: number[][] = [];
  for (const [k, state] of map.seen) {
    const c = map.decode(k);
    const info = state === 2 ? cellInfo(bot, c.x, c.y, c.z) : null;
    const low = !!info && !info.full && !!info.boxes && info.boxes.length > 0 && info.boxes.every((b) => b[4] <= 0.5 + 1e-6);
    cells.push([c.x, c.y, c.z, state, low ? 1 : 0]);
  }
  const p = bot.entity.position;
  fs.writeFileSync(`${process.env.STRONGHOLD_12E_MAPS}/${name}.json`, JSON.stringify({ at: { x: p.x, y: p.y, z: p.z }, dead: [...map.dead].map((k) => map.decode(k)), visited: map.visited, cells }));
}

/** The fix: mc.findStronghold programs until the portal room, at most `minutes`. */
async function fixArm(minutes: number): Promise<Rep> {
  const bot = arena.bot;
  forgetStronghold(bot);
  const m = meter();
  const t0 = Date.now();
  let found = false;
  let why = "";
  const eyes0 = inventoryCount(bot, "ender_eye");
  let lastStop = "";
  // The skill's own steps as they come, with where the bot is and the hostiles in sight then.
  const onStep = (line: string): void => {
    const p = bot.entity.position;
    if (/^no way on in sight/.test(line)) writeMap(`wall-${Date.now()}`);
    const mobs = Object.values(bot.entities).filter((e) => e.type === "hostile" && e.position.distanceTo(p) < 16).map((e) => `${e.name} ${r1(e.position.distanceTo(p))}`);
    console.log(`12E     step at (${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)})${mobs.length ? ` [${mobs.join(", ")}]` : ""}: ${line.slice(0, 220)}`);
  };
  bot.on("stronghold_search" as never, onStep as never);
  while (!found && Date.now() - t0 < minutes * 60_000) {
    const r = await arena.body.runProgram("return await mc.findStronghold({ maxSeconds: 540 });", { timeoutMs: 600_000 });
    const v = r.value as { found?: boolean; stage?: string; stoppedBecause?: string; steps?: string[] } | undefined;
    found = v?.found === true;
    why = `${r.status}${v ? ` stage ${v.stage}${v.stoppedBecause ? `, ${v.stoppedBecause.slice(0, 160)}` : ""}` : `: ${String(r.error?.message ?? "").slice(0, 160)}`}`;
    console.log(`12E   program ${r.status} after ${r1(r.durationMs / 1000)} s: ${why}; ${(v?.steps ?? []).slice(-6).join(" | ")}${r.status !== "ok" ? `; events: ${eventWords(r.events)}` : ""}`);
    if (r.death) console.log(`12E   death: ${JSON.stringify(r.death).slice(0, 300)}`);
    // The same stop twice in a row: the model would turn to something else; so does the drill.
    if (!found && r.status === "ok" && v?.stoppedBecause && v.stoppedBecause !== "time") {
      if (v.stoppedBecause === lastStop) break;
      lastStop = v.stoppedBecause;
      await sleep(2000);
    }
  }
  bot.removeListener("stronghold_search" as never, onStep as never);
  const t = strongholdTimes(bot);
  writeMap(`map-${Date.now()}`);
  // The reflexes' time at the portal room (8o: the silverfish spawner put out, the silverfish fought).
  if (found) await sleep(20000);
  const got = m.stop();
  console.log(`12E   the skill's own clock: first block ${t?.firstBlockMs !== undefined ? r1(t.firstBlockMs / 1000) : "-"} s, portal room ${t?.portalRoomMs !== undefined ? r1(t.portalRoomMs / 1000) : "-"} s`);
  // The test's own clock for both arms: a stronghold block within 3 of the bot, a frame within 6.
  return {
    arm: "fix",
    found,
    firstS: got.firstMs !== null ? r1(got.firstMs / 1000) : null,
    roomS: got.roomMs !== null ? r1(got.roomMs / 1000) : null,
    seconds: r1((Date.now() - t0) / 1000),
    throws: t?.throws ?? 0,
    eyesLost: eyes0 - inventoryCount(bot, "ender_eye"),
    deaths: got.deaths,
    dug: got.dug,
    walked: got.walked,
    spawnerGone: spawnerState(),
    silverfishKilled: got.silverfish,
    why
  };
}

/** The portal room's spawner gone (mined), there, or not known (its chunk not loaded where the bot ended). */
function spawnerState(): boolean | null {
  if (!roomSpawner) return null;
  const name = arena.bot.blockAt(roomSpawner)?.name;
  return name === undefined ? null : name !== "spawner";
}

/** The pack's way inside by hand on the line: the frames in sight, else to the farthest stone bricks in sight not yet gone to, else a few steps down. */
const LINE_INSIDE = `
const t0 = Date.now();
const visited = globalThis.__visited ?? [];
while (Date.now() - t0 < 540000) {
  const frames = mc.findBlocks("end_portal_frame", { maxDistance: 64, count: 1 });
  if (frames.length) { await mc.goTo(frames[0].position, { range: 3, timeoutMs: 90000 }).catch((e) => log("frames", e.message)); return { found: true }; }
  const bricks = mc.findBlocks("*stone_bricks", { maxDistance: 48, count: 100 }).filter((b) => !visited.some((v) => Math.hypot(v.x - b.position.x, v.y - b.position.y, v.z - b.position.z) < 6));
  if (!bricks.length) { const p = mc.observe().position; visited.push(p); await mc.digDown(Math.floor(p.y) - 6, { maxSteps: 8 }).catch((e) => log("down", e.message)); continue; }
  const b = bricks[bricks.length - 1];
  visited.push(b.position);
  await mc.goTo(b.position, { range: 2, timeoutMs: 60000 }).catch((e) => log("to", e.message));
}
return { found: false };
`;

/** The line's way from the surface (z11f-s5r's programs and the pack's recipe): 2 throws 60 apart sideways, a third 160 off when parallel, the crossing (rounded results), there, a third throw, a stair down to y 0, then inside by hand. */
const LINE_SURFACE = `
const cross = (a, b) => { const d = a.direction.x * b.direction.z - a.direction.z * b.direction.x; if (Math.abs(d) < 0.05) return null; const t = ((b.from.x - a.from.x) * b.direction.z - (b.from.z - a.from.z) * b.direction.x) / d; return { x: Math.round(a.from.x + t * a.direction.x), z: Math.round(a.from.z + t * a.direction.z) }; };
const first = await mc.useItem("ender_eye"); const d = first.eye.direction; const s = first.eye.from;
await mc.goTo({ x: s.x - d.z * 60, z: s.z + d.x * 60 }, { timeoutMs: 90000 }).catch((e) => log("side", e.message));
const second = await mc.useItem("ender_eye");
let c = cross(first.eye, second.eye);
if (!c) { await mc.goTo({ x: s.x - d.z * 160, z: s.z + d.x * 160 }, { timeoutMs: 120000 }).catch((e) => log("side2", e.message)); const third = await mc.useItem("ender_eye"); c = cross(first.eye, third.eye); }
log("crossing", JSON.stringify(c));
return c;
`;

async function lineArm(start: "inside" | "surface", minutes: number): Promise<Rep> {
  const bot = arena.bot;
  // The line: no watcher, nothing kept (strongholdSight.ts is 12e's).
  stopWatchingStrongholds(bot);
  forgetStrongholdSightings(bot);
  const m = meter();
  const t0 = Date.now();
  const eyes0 = inventoryCount(bot, "ender_eye");
  let found = false;
  let why = "";
  let throws = 0;
  try {
    if (start === "surface") {
      const r = await arena.body.runProgram(LINE_SURFACE, { timeoutMs: 600_000 });
      const c = r.value as { x: number; z: number } | null;
      throws = 2 + (/side2/.test(JSON.stringify(r.logs ?? [])) ? 1 : 0);
      console.log(`12E   line crossing ${JSON.stringify(c)} (${r.status})`);
      if (c) {
        for (let leg = 0; leg < 6 && Date.now() - t0 < minutes * 60_000 - 30_000; leg++) {
          const w = await arena.body.runProgram(`return await mc.goTo({ x: ${c.x}, z: ${c.z} }, { range: 4, timeoutMs: 300000 });`, { timeoutMs: 320_000 });
          if (w.status === "ok") break;
        }
        // z11f-s5r threw again at the crossing.
        const third = await arena.body.runProgram(`const r = await mc.useItem("ender_eye"); return r.eye;`, { timeoutMs: 60_000 });
        throws++;
        console.log(`12E   line throw at the crossing: ${JSON.stringify(third.value).slice(0, 200)}`);
        // The pack: "underground, mostly between y 0 and 40": a stair down to y 0, a look.
        await arena.body.runProgram(`return await mc.digDown(0, { maxSteps: 120 });`, { timeoutMs: 600_000 });
      }
    }
    (globalThis as Record<string, unknown>).__visited = [];
    while (!found && Date.now() - t0 < minutes * 60_000) {
      const r = await arena.body.runProgram(LINE_INSIDE, { timeoutMs: 600_000 });
      found = (r.value as { found?: boolean } | undefined)?.found === true;
      why = `${r.status}`;
      if (r.death) console.log(`12E   death: ${JSON.stringify(r.death).slice(0, 300)}`);
    }
  } finally {
    watchStrongholds(bot, () => perceptionOf(bot));
  }
  if (found) await sleep(20000);
  const got = m.stop();
  return {
    arm: "line",
    found: found || got.roomMs !== null,
    firstS: got.firstMs !== null ? r1(got.firstMs / 1000) : null,
    roomS: got.roomMs !== null ? r1(got.roomMs / 1000) : null,
    seconds: r1((Date.now() - t0) / 1000),
    throws,
    eyesLost: eyes0 - inventoryCount(bot, "ender_eye"),
    deaths: got.deaths,
    dug: got.dug,
    walked: got.walked,
    spawnerGone: spawnerState(),
    silverfishKilled: got.silverfish,
    why
  };
}

describe("12e: the seed's stronghold", { timeout: 4 * 60 * 60 * 1000 }, () => {
  test("rule: its locate point, its frames and the heights of its blocks", { skip: !PARTS.has("rule") }, async () => {
    console.log(`12E rule: ${await scan()}`);
  });

  test("eyes: the direction against the true one from known spots; a throw at the start", { skip: !PARTS.has("eyes") }, async () => {
    if (!scanned) console.log(`12E rule: ${await scan()}`);
    const errors: number[] = [];
    for (const [dx, dz] of [[-500, 20], [-300, 200], [250, -350], [-80, -60]]) {
      await onSurface(corner.x + dx, corner.z + dz);
      await kit(4);
      const { result, flight } = await useItemTraced(arena.body.context(), "ender_eye");
      assert.ok(flight, JSON.stringify(result));
      const reading = readEye(flight);
      const truth = Math.atan2(corner.z - flight.from.z, corner.x - flight.from.x);
      const got = Math.atan2(flight.to.z - flight.from.z, flight.to.x - flight.from.x);
      const err = Math.abs(((got - truth + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      errors.push(err);
      console.log(`12E eyes: from (${r1(flight.from.x)}, ${r1(flight.from.z)}) ${Math.round(Math.hypot(corner.x - flight.from.x, corner.z - flight.from.z))} off: error ${err.toExponential(2)} rad, ${result.eye?.outcome}, travel ${r1(reading.travel)}`);
    }
    await onSurface(corner.x + 4, corner.z + 4);
    await kit(2);
    const { result, flight } = await useItemTraced(arena.body.context(), "ender_eye");
    const reading = readEye(flight!);
    console.log(`12E eyes: at the start (${r1(flight!.from.x)}, ${r1(flight!.from.y)}, ${r1(flight!.from.z)}): to (${r1(flight!.to.x)}, ${r1(flight!.to.y)}, ${r1(flight!.to.z)}), near ${JSON.stringify(reading.near)}, dove ${reading.dove}; dive words: ${result.eye?.dive?.text ?? "none"}`);
    console.log(`12E eyes: largest error ${Math.max(...errors).toExponential(2)} rad (ANGLE_SIGMA 3e-4)`);
    assert.deepEqual(reading.near, corner);
  });

  test("sight: z11f-s5r's goTo from y -31 up through the stronghold, kept and named (fix) or not (line); then to the portal room", { skip: !PARTS.has("sight") }, async () => {
    for (const arm of ARMS(["line", "fix"])) {
      await roomAfresh();
      await inRock(3679.5, -31, 11377.5);
      await kit(14);
      if (arm === "line") {
        stopWatchingStrongholds(arena.bot);
        forgetStrongholdSightings(arena.bot);
      } else {
        forgetStrongholdSightings(arena.bot);
        watchStrongholds(arena.bot, () => perceptionOf(arena.bot));
      }
      // The model's goTo, again after a cut as the model would.
      const goUp = "return await mc.goTo({ x: 3679, y: -5, z: 11376 }, { range: 2, timeoutMs: 90000 });";
      let r = await arena.body.runProgram(goUp, { timeoutMs: 120_000 });
      for (let again = 0; again < 4 && r.status !== "ok"; again++) {
        console.log(`12E   sight ${arm} goTo ${r.status}: ${String(r.error?.message ?? "").slice(0, 200)}; events: ${eventWords(r.events)}`);
        await sleep(2000);
        r = await arena.body.runProgram(goUp, { timeoutMs: 120_000 });
      }
      const kept = strongholdSeen(arena.bot);
      const line = r.observation.stronghold ?? null;
      const eyeSpy = r.events.some((e) => e.type === "chat" && /Eye Spy/.test((e as { message?: string }).message ?? ""));
      console.log(`12E sight ${arm}: goTo ${r.status} to ${JSON.stringify(r.observation.position)}; Eye Spy ${eyeSpy}; kept ${kept ? `${kept.how} ${kept.block} at (${kept.at.x}, ${kept.at.y}, ${kept.at.z})` : "nothing"}; STRONGHOLD line: ${line ?? "none"}`);
      if (arm === "line") {
        watchStrongholds(arena.bot, () => perceptionOf(arena.bot));
        report("sight", await lineArm("inside", 10));
      } else {
        assert.ok(kept, "the stronghold kept");
        assert.ok(line, "the STRONGHOLD line");
        const rep = await fixArm(15);
        report("sight", rep);
        assert.ok(rep.found && rep.deaths === 0, JSON.stringify(rep));
        assert.equal(rep.throws, 0, "no eye thrown: in from the sighting");
      }
    }
  });

  test("inside: from where z11f-s5r2 stood (3679.5, -14, 11376.4) to the portal room", { skip: !PARTS.has("inside") }, async () => {
    for (let rep = 0; rep < REPS; rep++) {
      for (const arm of ARMS(["fix", "line"])) {
        await roomAfresh();
        await inRock(3679.5, -14, 11376.4);
        await kit(14);
        forgetStrongholdSightings(arena.bot);
        const r = arm === "fix" ? await fixArm(15) : await lineArm("inside", 10);
        report(`inside ${rep + 1}`, r);
        if (arm === "fix") assert.ok(r.found && r.deaths === 0, JSON.stringify(r));
      }
    }
  });

  test("fresh: other strongholds of the seed, each untouched and its own arm: from beside the start's staircase to the portal room", { skip: !PARTS.has("fresh") }, async () => {
    // z11f-s5r's stronghold on this server was dug through by the drill's earlier arms and flooded from the rock's
    // water: each arm here gets a stronghold no one has been in (far from every test site, generated on the visit).
    const origins = (process.env.STRONGHOLD_12E_FRESH ?? "-9000,9000;9000,-9000;-9000,-9000;12000,3000").split(";").map((s) => s.split(",").map(Number));
    const arms = ARMS(["fix", "line"]);
    for (let i = 0; i < origins.length; i++) {
      const arm = arms[i % arms.length];
      const [ox, oz] = origins[i];
      const out = await arena.cmd(`execute in minecraft:overworld positioned ${ox} 64 ${oz} run locate structure minecraft:stronghold`);
      const at = parseLocate(out);
      assert.ok(at, out);
      corner = { x: at.x, z: at.z };
      await arena.cmd("gamemode spectator {bot}");
      await ow(`tp {bot} ${corner.x + 4} 0 ${corner.z + 4}`);
      await sleep(10000);
      const bot = arena.bot;
      const room = portalRoom();
      roomSpawner = room.spawner;
      const ids = ["stone_bricks", "mossy_stone_bricks", "cracked_stone_bricks", "infested_stone_bricks"].map((n) => bot.registry.blocksByName[n].id);
      const start = bot.findBlocks({ matching: ids, maxDistance: 80, count: 4000 }).filter((b) => b.x >= corner.x + 2 && b.x <= corner.x + 6 && b.z >= corner.z + 2 && b.z <= corner.z + 6);
      const top = start.length ? Math.max(...start.map((b) => b.y)) : null;
      console.log(`12E fresh ${i + 1} ${arm}: stronghold at (${corner.x}, ${corner.z}) from (${ox}, ${oz}); the start's top y ${top}; ${room.frames.length} frames at y ${room.frames[0]?.y}, the spawner ${room.spawner ?? "none"}`);
      if (top === null || room.frames.length < 12) continue;
      // Beside the start's staircase as z11f-s5r2 stood beside its stronghold: in the rock just over its ceiling; or
      // (STRONGHOLD_12E_FROM=surface) on the ground 500 west of it, the eyes to throw.
      // STRONGHOLD_12E_FROM=column: on the ground over the start (the stair down through what lies over it, an
      // aquifer's water in the rock at (-6480, -12176)), the eyes to throw there.
      const surface = process.env.STRONGHOLD_12E_FROM === "surface" || process.env.STRONGHOLD_12E_FROM === "column";
      if (process.env.STRONGHOLD_12E_FROM === "column") await onSurface(corner.x + 4, corner.z + 4);
      else if (surface) await onSurface(corner.x - 500, corner.z + 20);
      else await inRock(corner.x + 4.5, top + 1, corner.z + 4.5);
      await kit(14);
      forgetStrongholdSightings(bot);
      const cap = Number(process.env.STRONGHOLD_12E_CAP ?? (surface ? 25 : 15));
      const r = arm === "fix" ? await fixArm(cap) : await lineArm(surface ? "surface" : "inside", cap);
      report(`fresh ${i + 1} (${corner.x}, ${corner.z})`, r);
    }
  });

  test("sites: strongholds of the seed kept as they generated (strongholdCopy.ts), restored before each rep: line against fix, REPS each", { skip: !PARTS.has("sites") }, async () => {
    // Untouched strongholds (none of the earlier arms' ten nor z11f-s5r's), each cloned to its store before any arm
    // goes in, cloned back before every rep: each arm meets the same stronghold as it generated.
    const origins = (process.env.STRONGHOLD_12E_SITES ?? "5000,0;-5000,0;0,5000").split(";").map((s) => s.split(",").map(Number));
    const surface = process.env.STRONGHOLD_12E_FROM === "surface";
    const cap = Number(process.env.STRONGHOLD_12E_CAP ?? (surface ? 25 : 15));
    const send = (c: string): Promise<string> => ow(c);
    for (const [ox, oz] of origins) {
      const out = await arena.cmd(`execute in minecraft:overworld positioned ${ox} 64 ${oz} run locate structure minecraft:stronghold`);
      const at = parseLocate(out);
      assert.ok(at, out);
      corner = { x: at.x, z: at.z };
      await arena.cmd("gamemode spectator {bot}");
      await ow(`tp {bot} ${corner.x + 4} 0 ${corner.z + 4}`);
      await sleep(12000);
      const bot = arena.bot;
      // The box as kept (read again after an arm it could differ); a copy written down whose store is gone means a
      // fresh world: kept anew.
      const before = copyKept(corner);
      const read = strongholdBox(bot, corner);
      const bricks = read.bricks;
      const copy: StrongholdCopy = before ?? { corner, box: read.box, column: read.column, shift: STORE_SHIFT };
      const { box } = copy;
      const made = await stored(send, copy);
      if (!made) {
        const t = Date.now();
        const n = await keep(send, copy);
        console.log(`12E site (${corner.x}, ${corner.z}): kept to the store in ${n} clones, ${r1((Date.now() - t) / 1000)} s`);
      }
      const t = Date.now();
      const n = await restore(send, copy);
      await sleep(3000);
      const room = portalRoom();
      roomSpawner = room.spawner;
      const ids = ["stone_bricks", "mossy_stone_bricks", "cracked_stone_bricks", "infested_stone_bricks"].map((k) => bot.registry.blocksByName[k].id);
      const start = bot.findBlocks({ matching: ids, maxDistance: 80, count: 4000 }).filter((b) => b.x >= corner.x + 2 && b.x <= corner.x + 6 && b.z >= corner.z + 2 && b.z <= corner.z + 6);
      const top = start.length ? Math.max(...start.map((b) => b.y)) : null;
      console.log(`12E site (${corner.x}, ${corner.z}) from (${ox}, ${oz}): ${bricks} blocks, box x ${box.x0}..${box.x1} y ${box.y0}..${box.y1} z ${box.z0}..${box.z1} (${made ? "the store made before" : "kept now"}; restored in ${n} clones, ${r1((Date.now() - t) / 1000)} s); the start's top y ${top}; ${room.frames.length} frames at y ${room.frames[0]?.y}, the spawner ${room.spawner ?? "none"}`);
      await arena.cmd("gamemode survival {bot}");
      if (top === null || room.frames.length < 12) continue;
      for (let rep = 0; rep < REPS; rep++) {
        for (const arm of ARMS(["fix", "line"])) {
          await restore(send, copy);
          // STRONGHOLD_12E_FLOOD="x0,y0,z0,x1,y1,z1": that stretch of the stronghold's air filled with water after the
          // restore (a flooded corridor on the way, as aquifers flood strongholds since 1.18), restored again by the next rep.
          const flood = process.env.STRONGHOLD_12E_FLOOD?.split(",").map(Number);
          if (flood && flood.length === 6) console.log(`12E   flooded: ${await ow(`fill ${flood.join(" ")} minecraft:water replace #minecraft:air`)}`);
          await sleep(2000);
          if (surface) await onSurface(corner.x - 500, corner.z + 20);
          else await inRock(corner.x + 4.5, top + 1, corner.z + 4.5);
          await kit(14);
          forgetStrongholdSightings(bot);
          const r = arm === "fix" ? await fixArm(cap) : await lineArm(surface ? "surface" : "inside", cap);
          report(`site (${corner.x}, ${corner.z}) rep ${rep + 1}`, r);
        }
      }
    }
  });

  test("surface: from 500 blocks west on the ground, eyes thrown, to the portal room", { skip: !PARTS.has("surface") }, async () => {
    const starts = [{ x: corner.x - 500, z: corner.z + 22 }, { x: corner.x - 420, z: corner.z - 280 }, { x: corner.x - 470, z: corner.z + 180 }];
    for (let rep = 0; rep < REPS; rep++) {
      for (const arm of ARMS(["fix", "line"])) {
        await roomAfresh();
        const s = starts[rep % starts.length];
        await onSurface(s.x, s.z);
        await kit(14);
        forgetStrongholdSightings(arena.bot);
        const r = arm === "fix" ? await fixArm(25) : await lineArm("surface", 20);
        report(`surface ${rep + 1} from (${s.x}, ${s.z})`, r);
        if (arm === "fix") assert.ok(r.found && r.deaths === 0, JSON.stringify(r));
      }
    }
  });
});
