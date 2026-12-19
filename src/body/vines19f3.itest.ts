// Round 19f3 on the server (docs/phases/19f3.md): a walk up a column of climb plants, and walks through the warped forest's
// twisting vines. The owner's word (2026-12-04) on 19f2's open points: climbing vines is not barred; he should be allowed
// and able to climb them, only carefully, so that he does not fall when he does it; and weeping, twisting and cave vines are taken
// in like vines. vines.ts vineKnobs: the arms (VINES19F3_ARM "line" or "fix", default fix) all off or all on; or a comma list of
// the knobs on ("jumps", "corners", "plants", "climb").
// The cases (VINES19F3 names them, a comma list; VINES19F3_REPS the reps of each, default 4):
//   bushtop  19f2's real place (fixtures/sites/19f2-z19d-s5-vines with the vines the model cut put back, testing/vinePlace19f2),
//            laid in place: the bot where z19d-s5 stood in the bush at 366.69 min (-6041.5, 73, 10173.5), the feet and the head
//            in the vine column the canopy's leaves hang down to the bush (-6042, 73..77, 10173); the walk up onto the small
//            jungle tree's canopy beside it, goTo({ x: -6040, y: 78, z: 10173 }, { range: 1 }), 5 up.
//   trunk    the same place: a jungle tree's trunk 2 by 2 (x -6055..-6054, z 10206..10207) with vines on its south side, the
//            column (-6054, 68..90, 10208) unbroken from the floor; the bot at its foot on the floor (-6053.5, 68, 10209.5), the
//            walk to the leaves of a branch 17 up, goTo({ x: -6055, y: 85, z: 10208 }, { range: 1 }).
//   trunkstop the trunk's walk with the goTo's own time 4 s (timeoutMs: 4000): the walk stops mid-climb, the keys let go; where
//            the body ends 5 s after (the fix's arm: no grip, the game counts no fall in a climb plant).
//   cliff    generic, in the sky arena: a stone cliff 6 high across the arena east of x 2, one vine column on its west face at
//            z 0 (x 1, y 0..5); the walk from (-8, 0, 0) onto its top at (6, 6, 0), range 1.
//   warp*    z13c-s3's warped forest in the Nether (fixtures/sites/19f3-z13c-s3-warped, cropped from 13t's
//            13t-z13c-s3-forest: x 1386..1430, y 48..118, z 56..95; 306 twisting_vines_plant, 81 twisting_vines), laid in
//            place; walks past and through its twisting vines, the ones where the line's and the fix's plans differ in memory
//            (logs of the round): warpclimb (1397, 61, 65) to (1413, 65, 67), the fix's plan up the column at (1402, 59..64, 69);
//            warpstep (1399, 62, 69) to (1411, 65, 71), up out of a vine cell onto the wart; warpup (1403, 63, 74) to
//            (1405, 68, 59) through the vine cells at (1403, 64..66, 69); warpacross (1409, 57, 71) to (1394, 61, 63) past
//            the vines at (1400..1401, 59, 66). All range 1. z13c-s3's kit at 5300 s (13t's: a golden helmet, iron armour, a
//            shield, a stone pickaxe and sword, 82 netherrack, 38 cobblestone).
// The kit: z19d-s5's at 366.2 min (19f2's), vanilla perception, no reflexes, mob spawning off, the place's mobs killed. The
// program is the model's: one goTo with the standstill watch on, 90 s.
// Measured (one MEASURE line a rep): how the program ended, reached, the seconds, the highest feet, the ticks the body climbed
// (in a plant, off the ground, going up) and the blocks it slid down in one with no movement key held, the deepest fall out of
// the plants (from leaving a stand or a plant to the landing), the lowest health and the hurts, the cells the walk changed in
// the place (placed, dug), the server's corrections, the plugin's path resets, the walk's wedged replans. VINES19F3_TRACE=1: the
// plans and the ticks.
// Needs a running server (MC_SERVER, under lockrun):
//   VINES19F3=bushtop,trunk,cliff VINES19F3_ARM=line npx tsx tools/coordinator/lockrun.ts 7 "19f3 line" --limit 60 --
//     npx tsx --test --test-concurrency=1 --test-force-exit src/body/vines19f3.itest.ts
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, siteCells, unloadSite } from "./testing/siteFixture";
import { vinePlace } from "./testing/vinePlace19f2";
import { CLIMB_PLANTS, vineKnobs } from "./vines";

const ONLY = (process.env.VINES19F3 ?? "bushtop,trunk,cliff,warpclimb,warpstep,warpup,warpacross").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.VINES19F3_REPS ?? 4);
const ARM = (process.env.VINES19F3_ARM ?? "fix").trim().toLowerCase();
const TRACE = process.env.VINES19F3_TRACE === "1";
const TAG = "vines19f3";

let arena: Arena;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const isPlant = (name: string | undefined): boolean => name !== undefined && CLIMB_PLANTS.includes(name);

/** The arm's knobs: "line" all off, "fix" all on, else the knobs it names on. */
function applyArm(): void {
  const named = ARM.split(",").map((k) => k.trim());
  for (const k of Object.keys(vineKnobs) as Array<keyof typeof vineKnobs>) vineKnobs[k] = ARM === "fix" || named.includes(k);
}

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${ARM} ${name} ${rep} ${JSON.stringify(data)}`);
}

const PLACE: SiteFixture = vinePlace();

/** z19d-s5's inventory at 366.2 min (19f2's kit), worn: iron armour, a shield in the off hand. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "iron_helmet[damage=125]"], ["chest", "iron_chestplate[damage=26]"], ["legs", "iron_leggings[damage=36]"], ["feet", "iron_boots[damage=54]"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  const items: Array<[string, number]> = [
    ["diamond_sword[damage=6]", 1], ["iron_sword[damage=4]", 1], ["iron_pickaxe[damage=6]", 1], ["bamboo", 64], ["bamboo", 3], ["arrow", 23], ["leaf_litter", 22], ["dark_oak_log", 21],
    ["glowstone_dust", 16], ["blaze_rod", 7], ["feather", 7], ["cooked_mutton", 5], ["ender_pearl", 4], ["bow", 1], ["bow", 1], ["bow", 1], ["cooked_chicken", 3], ["cooked_porkchop", 3],
    ["gravel", 3], ["iron_ingot", 3], ["string", 3], ["brown_wool", 2], ["dark_oak_door", 2], ["mutton", 2], ["shield", 1], ["stick", 2], ["chicken", 1], ["coal", 1], ["dark_oak_boat", 1],
    ["dark_oak_button", 1], ["egg", 1], ["golden_helmet", 1], ["magma_cream", 1], ["rotten_flesh", 1], ["water_bucket", 1], ["white_wool", 1]
  ];
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "white_wool"), "the kit on", 10000);
}

type Box = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };
type Walk = {
  status: string;
  reached: boolean;
  seconds: number;
  top: number;
  climbTicks: number;
  slid: number;
  fall: number;
  lowest: number;
  hurts: number;
  placed: Record<string, number>;
  dug: Record<string, number>;
  corrections: number;
  resets: Record<string, number>;
  wedged: number;
  end: Vec3Like;
  lines: string[];
};

/** The model's kind of program: one goTo, the standstill watch on. The measures round it. */
async function walk(goal: { x: number; y?: number; z: number }, range: number, timeoutMs: number, box: Box, settleMs = 1500): Promise<Walk> {
  const bot = arena.bot;
  const resets: Record<string, number> = {};
  const placed: Record<string, number> = {};
  const dug: Record<string, number> = {};
  const lines: string[] = [];
  let corrections = 0;
  let wedged = 0;
  const t0 = Date.now();
  const ms = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const at = (): string => {
    const p = bot.entity?.position;
    return p ? `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}` : "?";
  };
  const inBox = (q: Vec3): boolean => q.x >= box.x0 && q.x <= box.x1 && q.y >= box.y0 && q.y <= box.y1 && q.z >= box.z0 && q.z <= box.z1;
  const open = (name: string): boolean => name === "air" || name === "cave_air" || isPlant(name) || name === "short_grass" || name === "tall_grass" || name === "fern";
  const onUpdate = (old: { name: string; position: Vec3 } | null, now: { name: string } | null): void => {
    if (!old || !now || old.name === now.name || !inBox(old.position)) return;
    // The place's own flows and fires (lava running on in the warped forest, fire on the jungle's floor) are no change of the walk's.
    if (/^(lava|water|fire|soul_fire)$/.test(old.name) || /^(lava|water|fire|soul_fire)$/.test(now.name)) return;
    // The game's own vine growth (air to vine) is no change of the walk's.
    if (open(old.name) && !open(now.name)) placed[now.name] = (placed[now.name] ?? 0) + 1;
    else if (!open(old.name) && open(now.name)) dug[old.name] = (dug[old.name] ?? 0) + 1;
    else if (isPlant(old.name) && !isPlant(now.name)) dug[old.name] = (dug[old.name] ?? 0) + 1;
    else return;
    if (TRACE) lines.push(`${ms()} ${at()} [cell] ${old.position} ${old.name} -> ${now.name}`);
  };
  const onReset = (reason: string): void => {
    resets[reason] = (resets[reason] ?? 0) + 1;
    if (TRACE) lines.push(`${ms()} ${at()} [path_reset] ${reason}`);
  };
  const onWedged = (what: string): void => {
    wedged++;
    if (TRACE) lines.push(`${ms()} ${at()} [wedged_replan] ${what}`);
  };
  const client = (bot as unknown as { _client: { on(e: string, f: (p: { x: number; y: number; z: number }) => void): void; removeListener(e: string, f: (p: { x: number; y: number; z: number }) => void): void } })._client;
  const onPosition = (p: { x: number; y: number; z: number }): void => {
    corrections++;
    if (TRACE) lines.push(`${ms()} ${at()} [server position] ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`);
  };
  let lowest = bot.health;
  let hurts = 0;
  let lastHealth = bot.health;
  const onHealth = (): void => {
    if (bot.health < lastHealth) {
      hurts++;
      if (TRACE) lines.push(`${ms()} ${at()} [hurt] ${lastHealth} -> ${bot.health}`);
    }
    lastHealth = bot.health;
    lowest = Math.min(lowest, bot.health);
  };
  let lastPlan = "";
  const onPlan = (r: { status?: string; path?: Array<{ x: number; y: number; z: number; toBreak?: Vec3Like[]; toPlace?: Vec3Like[]; parkour?: boolean }> }): void => {
    const path = r?.path ?? [];
    const text = `[plan] ${r?.status} ${path.length} moves: ${path.slice(0, 24).map((m) => `${Math.round(m.x * 10) / 10},${Math.round(m.y * 10) / 10},${Math.round(m.z * 10) / 10}${m.parkour ? " parkour" : ""}${m.toBreak?.length ? ` dig ${m.toBreak.map((b) => `${b.x},${b.y},${b.z}`).join(" ")}` : ""}${m.toPlace?.length ? ` place ${m.toPlace.map((b) => `${b.x},${b.y},${b.z}`).join(" ")}` : ""}`).join(" | ")}`;
    if (text !== lastPlan) lines.push(`${ms()} ${at()} ${text}`);
    lastPlan = text;
  };
  // The body's climb, slide and falls, a tick at a time: in a plant off the ground going up (a climb tick); going down in one with
  // no movement key held (a slide); out of the plants and off the ground, the drop from where it last stood or held to where it
  // lands (a fall).
  let top = bot.entity.position.y;
  let climbTicks = 0;
  let slid = 0;
  let fall = 0;
  let fallFrom: number | null = null;
  let lastY = bot.entity.position.y;
  let tick = 0;
  let lastKeys = "";
  const onTick = (): void => {
    tick++;
    const p = bot.entity.position;
    const c = bot.controlState;
    const feet = bot.blockAt(p.floored())?.name;
    const inPlant = isPlant(feet);
    const moving = c.forward || c.back || c.left || c.right || c.jump;
    if (inPlant && !bot.entity.onGround && p.y > lastY + 0.01) climbTicks++;
    if (inPlant && !bot.entity.onGround && p.y < lastY - 0.01 && !moving) slid += lastY - p.y;
    if (bot.entity.onGround || inPlant) {
      if (fallFrom !== null) fall = Math.max(fall, fallFrom - p.y);
      fallFrom = null;
    } else if (fallFrom === null) fallFrom = lastY;
    top = Math.max(top, p.y);
    lastY = p.y;
    if (!TRACE) return;
    const keys = `${c.forward ? "F" : ""}${c.back ? "B" : ""}${c.jump ? "J" : ""}${c.sprint ? "S" : ""}${c.sneak ? "N" : ""}${c.left ? "L" : ""}${c.right ? "R" : ""}`;
    const head = bot.blockAt(p.offset(0, 1.6, 0).floored())?.name ?? "?";
    const e = bot.entity as unknown as { isCollidedHorizontally?: boolean; velocity: Vec3 };
    const now = `${keys}|${feet}|${head}`;
    if (now !== lastKeys || tick % 10 === 0) {
      const next = (bot.pathfinder as unknown as { path?: Array<{ x: number; y: number; z: number }> }).path?.[0];
      lines.push(`${ms()} t${tick} ${at()} v ${e.velocity.x.toFixed(3)},${e.velocity.y.toFixed(3)},${e.velocity.z.toFixed(3)} keys ${keys || "-"} feet ${feet} head ${head} ground ${bot.entity.onGround} wall ${e.isCollidedHorizontally === true}${next ? ` next ${next.x.toFixed(2)},${next.y.toFixed(2)},${next.z.toFixed(2)}` : ""}`);
    }
    lastKeys = now;
  };
  bot.on("blockUpdate" as never, onUpdate as never);
  bot.on("path_reset" as never, onReset as never);
  bot.on("wedged_replan" as never, onWedged as never);
  bot.on("health", onHealth);
  bot.on("physicsTick", onTick);
  client.on("position", onPosition);
  if (TRACE) bot.on("path_update" as never, onPlan as never);
  let status = "";
  try {
    const target = `{ x: ${goal.x}${goal.y !== undefined ? `, y: ${goal.y}` : ""}, z: ${goal.z} }`;
    const r = await arena.body.runProgram(`const r = await mc.goTo(${target}, { range: ${range}, timeoutMs: ${timeoutMs} });\nreturn { position: r.position, distance: r.distance };`, {
      timeoutMs: timeoutMs + 15000,
      standstill: true
    });
    status = r.status === "ok" ? "ok" : `${r.status}: ${(r.error?.message ?? "").slice(0, 200)}`;
  } catch (error) {
    status = `threw ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    stopNavigation(bot);
    bot.clearControlStates();
  }
  const seconds = (Date.now() - t0) / 1000;
  // What comes after the walk's end (a slide, a fall) counted too.
  await sleep(settleMs);
  bot.removeListener("blockUpdate" as never, onUpdate as never);
  bot.removeListener("path_reset" as never, onReset as never);
  bot.removeListener("wedged_replan" as never, onWedged as never);
  bot.removeListener("health", onHealth);
  bot.removeListener("physicsTick", onTick);
  client.removeListener("position", onPosition);
  bot.removeListener("path_update" as never, onPlan as never);
  const p = bot.entity.position;
  const reached = Math.hypot(p.x - (goal.x + 0.5), p.z - (goal.z + 0.5)) <= range + 1 && (goal.y === undefined || Math.abs(p.y - goal.y) <= range + 0.5);
  return { status, reached, seconds: Math.round(seconds * 10) / 10, top: r2(top), climbTicks, slid: r2(slid), fall: r2(fall), lowest, hurts, placed, dug, corrections, resets, wedged, end: { x: r2(p.x), y: r2(p.y), z: r2(p.z) }, lines };
}

before(async () => {
  arena = await openArena("VinesBot19f3");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  if (laid) await unloadSite((c) => arena.cmd(c), PLACE).catch(() => undefined);
  if (warpedLaid) {
    await nether(`kill @e[type=!minecraft:player,x=${WARPED.kept.x0 - 16},y=${WARPED.kept.y0 - 8},z=${WARPED.kept.z0 - 16},dx=${WARPED.kept.x1 - WARPED.kept.x0 + 32},dy=${WARPED.kept.y1 - WARPED.kept.y0 + 16},dz=${WARPED.kept.z1 - WARPED.kept.z0 + 32}]`).catch(() => undefined);
    await unloadSite(nether, WARPED).catch(() => undefined);
  }
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  setReacting(arena.bot, null);
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  await arena.reset();
  applyArm();
});

let laid = false;
const PLACE_CELLS = siteCells(PLACE);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const BlockOf = require("prismarine-block")("1.21.11") as { fromString(s: string, biome: number): { stateId: number } };
const stateIds = new Map<string, number>();
const stateIdOf = (state: string): number => {
  let id = stateIds.get(state);
  if (id === undefined) {
    id = BlockOf.fromString(state, 0).stateId;
    stateIds.set(state, id);
  }
  return id;
};
const PARK = { x: -6040.5, y: 92, z: 10185.5 };

/** 19f2's place as the run had it (vines19f2.itest.ts layPlace): laid whole once a process, the cells the walks changed put back, the vines set again top down by their state, mobs killed. */
async function layPlace(check: Vec3Like): Promise<void> {
  const bot = arena.bot;
  const K = PLACE.kept;
  if (!laid) {
    const n = await laySite((c) => arena.cmd(c), PLACE);
    console.log(`${TAG}: ${PLACE.name} laid with ${n} commands`);
    laid = true;
  }
  await arena.cmd(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await arena.cmd(`setblock ${Math.floor(PARK.x)} ${PARK.y - 1} ${Math.floor(PARK.z)} minecraft:barrier`);
  await arena.cmd(`tp {bot} ${PARK.x} ${PARK.y} ${PARK.z}`);
  await eventually(() => Math.abs(bot.entity.position.x - PARK.x) < 0.2 && Math.abs(bot.entity.position.z - PARK.z) < 0.2, "at the park", 30000);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await sleep(1000);
  const set = await patchSite((c) => arena.cmd(c), PLACE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: ${PLACE.name} patched ${set.join("+")} cells`);
  const vines = PLACE_CELLS.filter((c) => c.state.startsWith("minecraft:vine")).sort((a, b) => b.p.y - a.p.y);
  for (let round = 0; round < 3; round++) {
    let n = 0;
    for (const { p, state } of vines) {
      if (bot.blockAt(p)?.stateId === stateIdOf(state)) continue;
      await arena.cmd(`setblock ${p.x} ${p.y} ${p.z} ${state}`);
      n++;
    }
    if (n === 0) break;
    console.log(`${TAG}: vines set again ${n}`);
    await sleep(1500);
  }
  const off = PLACE_CELLS.filter(({ p, state }) => {
    const b = bot.blockAt(p);
    return !b || (state.startsWith("minecraft:vine") ? b.stateId !== stateIdOf(state) : b.name !== state.replace(/^minecraft:/, "").replace(/\[.*$/, ""));
  });
  if (off.length > 0) console.log(`${TAG}: ${off.length} cells unlike the place: ${off.slice(0, 12).map(({ p, state }) => `${p} ${bot.blockAt(p)?.name}~${state.replace("minecraft:", "")}`).join("; ")}`);
  await arena.cmd(`kill @e[type=!minecraft:player,x=${K.x0 - 8},y=${K.y0 - 8},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 16}]`);
  await eventually(() => bot.blockAt(new Vec3(check.x, check.y, check.z)) !== null, "the place laid", 8000);
}

const SITES = {
  bushtop: { start: { x: -6041.5, y: 73, z: 10173.5 }, goal: { x: -6040, y: 78, z: 10173 }, range: 1, yaw: 90 },
  trunk: { start: { x: -6053.5, y: 68, z: 10209.5 }, goal: { x: -6055, y: 85, z: 10208 }, range: 1, yaw: 0 },
  trunkstop: { start: { x: -6053.5, y: 68, z: 10209.5 }, goal: { x: -6055, y: 85, z: 10208 }, range: 1, yaw: 0, stopMs: 4000 }
} as const;

for (const name of Object.keys(SITES) as Array<keyof typeof SITES>) {
  test(`${name}: z19d-s5's jungle, a walk up a vine column`, { timeout: 3_600_000 }, async (t) => {
    if (!ONLY.includes(name)) return t.skip(`VINES19F3 does not name ${name}`);
    const bot = arena.bot;
    const s = SITES[name];
    for (let rep = 1; rep <= REPS; rep++) {
      await arena.reset();
      await kit();
      await layPlace(s.start);
      await arena.cmd(`tp {bot} ${s.start.x.toFixed(3)} ${s.start.y.toFixed(3)} ${s.start.z.toFixed(3)} ${s.yaw} 0`);
      await eventually(() => Math.abs(bot.entity.position.x - s.start.x) < 0.1 && Math.abs(bot.entity.position.z - s.start.z) < 0.1, "at the start", 10000);
      await sleep(1500);
      const stopMs = "stopMs" in s ? s.stopMs : undefined;
      const w = await walk(s.goal, s.range, stopMs ?? 90000, PLACE.kept, stopMs !== undefined ? 5000 : 1500);
      const { lines, ...data } = w;
      result(name, rep, data);
      if (TRACE) console.log(lines.join("\n"));
      await arena.cmd(`tp {bot} ${PARK.x} ${PARK.y} ${PARK.z}`);
      await sleep(500);
    }
  });
}

// ---- z13c-s3's warped forest in the Nether ------------------------------------------------------------------------------------

const WARPED: SiteFixture = readSite("19f3-z13c-s3-warped");
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
let warpedLaid = false;

/** A worn item as the run's lines give it (the share of its durability left). */
function worn(item: string, left?: number): string {
  if (left === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** z13c-s3's kit at 5300 s in the warped forest (leftGroup13t.itest.ts runKit): a stone sword in the hand, the shield in the off hand. */
async function netherKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item, left] of [["head", "golden_helmet", 0.66], ["chest", "iron_chestplate", 0.85], ["legs", "iron_leggings", 0.84], ["feet", "iron_boots", 0.81]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.38)}`);
  const hotbar: Array<[string, number, number | undefined]> = [["stone_pickaxe", 1, 0.08], ["crafting_table", 1, undefined], ["ender_pearl", 5, undefined], ["oak_boat", 1, undefined], ["melon_slice", 43, undefined], ["stone_sword", 1, 0.94], ["cooked_mutton", 11, undefined], ["stone_sword", 1, 0.14], ["stone_pickaxe", 1, 0.37]];
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, left] = hotbar[i];
    await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(item, left)} ${n}`);
  }
  for (const [item, n] of [["shield", 3], ["stone_pickaxe", 1], ["netherrack", 64], ["netherrack", 18], ["cobblestone", 38], ["oak_boat", 1], ["oak_planks", 12], ["jungle_door", 3], ["gravel", 16], ["cooked_beef", 7], ["cooked_porkchop", 2], ["coal", 14], ["water_bucket", 1], ["flint_and_steel", 1], ["iron_helmet", 1], ["furnace", 1], ["gold_ingot", 2], ["gold_nugget", 4], ["brown_bed", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "brown_bed"), "the run's kit", 10000);
  bot.setQuickBarSlot(5);
  await readyShield(bot).catch(() => false);
}

/** The forest laid once a process (the bot meanwhile on the Nether's roof over it), the cells the walks changed put back, mobs killed. */
async function layWarped(): Promise<void> {
  const bot = arena.bot;
  const K = WARPED.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 60 4 true");
  if (!warpedLaid) {
    const n = await laySite(nether, WARPED);
    console.log(`${TAG}: ${WARPED.name} laid with ${n} commands`);
    warpedLaid = true;
  }
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127 && Math.abs(bot.entity.position.x - (cx + 0.5)) < 1, "the bot on the Nether's roof", 30000);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the forest's chunks at the client", 30000);
  await sleep(1000);
  const set = await patchSite(nether, WARPED, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: ${WARPED.name} patched ${set.join("+")} cells`);
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 32}]`);
  await arena.cmd("effect clear {bot}");
}

const WARPED_WALKS = {
  warpclimb: { start: { x: 1397.5, y: 61, z: 65.5 }, goal: { x: 1413, y: 65, z: 67 }, range: 1, yaw: -90 },
  warpstep: { start: { x: 1399.5, y: 62, z: 69.5 }, goal: { x: 1411, y: 65, z: 71 }, range: 1, yaw: -90 },
  warpup: { start: { x: 1403.5, y: 63, z: 74.5 }, goal: { x: 1405, y: 68, z: 59 }, range: 1, yaw: 180 },
  warpacross: { start: { x: 1409.5, y: 57, z: 71.5 }, goal: { x: 1394, y: 61, z: 63 }, range: 1, yaw: 90 }
} as const;

for (const name of Object.keys(WARPED_WALKS) as Array<keyof typeof WARPED_WALKS>) {
  test(`${name}: z13c-s3's warped forest, a walk past its twisting vines`, { timeout: 3_600_000 }, async (t) => {
    if (!ONLY.includes(name)) return t.skip(`VINES19F3 does not name ${name}`);
    const bot = arena.bot;
    const s = WARPED_WALKS[name];
    for (let rep = 1; rep <= REPS; rep++) {
      await layWarped();
      await netherKit();
      await nether(`tp {bot} ${s.start.x.toFixed(3)} ${s.start.y.toFixed(3)} ${s.start.z.toFixed(3)} ${s.yaw} 0`);
      await eventually(() => Math.abs(bot.entity.position.x - s.start.x) < 0.1 && Math.abs(bot.entity.position.z - s.start.z) < 0.1, "at the start", 10000);
      await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
      await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
      await eventually(() => bot.health >= 20, "full health", 8000);
      await sleep(1500);
      const w = await walk(s.goal, s.range, 90000, WARPED.kept);
      const { lines, ...data } = w;
      result(name, rep, data);
      if (TRACE) console.log(lines.join("\n"));
    }
  });
}

// ---- generic places in the sky arena -----------------------------------------------------------------------------------------

type BoxCells = readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, state: string];
const vineFacing = (face: "north" | "south" | "east" | "west"): string => `minecraft:vine[east=${face === "east"},north=${face === "north"},south=${face === "south"},up=false,west=${face === "west"}]`;

/** The generic places (relative to the arena's centre, its floor y -1): their boxes in order, the walk's start, goal and range. */
const GENERIC_19F3 = {
  cliff: {
    boxes: [
      [2, 0, -12, 12, 5, 12, "minecraft:stone"],
      [1, 0, 0, 1, 5, 0, vineFacing("east")]
    ] as BoxCells[],
    start: [-8, 0, 0] as const,
    goal: [6, 6, 0] as const,
    range: 1
  }
};

async function layGeneric(name: keyof typeof GENERIC_19F3): Promise<void> {
  const o = arena.origin;
  for (const [x0, y0, z0, x1, y1, z1, state] of GENERIC_19F3[name].boxes) {
    const reply = await arena.cmd(`fill ${o.x + x0} ${o.y + y0} ${o.z + z0} ${o.x + x1} ${o.y + y1} ${o.z + z1} ${state}`);
    if (!/^Successfully filled|^No blocks were filled/.test(reply)) throw new Error(`the ${name}: fill answered "${reply}"`);
  }
}

for (const name of Object.keys(GENERIC_19F3) as Array<keyof typeof GENERIC_19F3>) {
  test(`${name}: generic, in the sky arena, the walk up`, { timeout: 3_600_000 }, async (t) => {
    if (!ONLY.includes(name)) return t.skip(`VINES19F3 does not name ${name}`);
    const bot = arena.bot;
    const g = GENERIC_19F3[name];
    const o = arena.origin;
    const box = { x0: o.x - 12, x1: o.x + 12, y0: o.y - 1, y1: o.y + 8, z0: o.z - 12, z1: o.z + 12 };
    for (let rep = 1; rep <= REPS; rep++) {
      await arena.reset();
      await layGeneric(name);
      await kit();
      const [sx, sy, sz] = g.start;
      await arena.cmd(`tp {bot} ${o.x + sx + 0.5} ${o.y + sy} ${o.z + sz + 0.5} -90 0`);
      await eventually(() => Math.abs(bot.entity.position.x - (o.x + sx + 0.5)) < 0.1 && Math.abs(bot.entity.position.z - (o.z + sz + 0.5)) < 0.1 && bot.entity.onGround, "at the start", 8000);
      const [lx, ly, lz, , , , lastState] = g.boxes[g.boxes.length - 1];
      const lastName = lastState.replace("minecraft:", "").replace(/\[.*$/, "");
      await eventually(() => bot.blockAt(new Vec3(o.x + lx, o.y + ly, o.z + lz))?.name === lastName, "the place at the client", 8000);
      await sleep(500);
      const w = await walk({ x: o.x + g.goal[0], y: o.y + g.goal[1], z: o.z + g.goal[2] }, g.range, 90000, box);
      const { lines, ...data } = w;
      result(name, rep, data);
      if (TRACE) console.log(lines.join("\n"));
    }
  });
}
