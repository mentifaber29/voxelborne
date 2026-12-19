// Round 25e on the server (docs/phases/25e.md): the way back along the known way, on z25f's own Nether (snap-dfcd9f95): the
// fixture 25e-z25f-shore (testing/shore25e.ts: the netherrack cliff at (-244, 66, -1426) that z25f's straight line to its
// fortress ran onto, the lava sea north and west of it, the land round it), laid where it lies in the test server's own Nether
// (25d's layDiff: the bot on the Nether's roof over it meanwhile; the gravel over the sea as netherrack), as it was before the
// run's crossings. Vanilla perception, no mobs (spawn_mobs off, the box's killed), the reflexes off (the walk is nav.ts goTo,
// called directly; the lava guard under every movement holds as ever).
// First the known way: the bot walks from the cliff's edge round the sea along the run's own way (WAY25E: its states every 5 s
// from 462.97 to 465.06 min, after its fall; each a goTo of the body, the trail's follow off), recording, to the goal
// (-425, 57, -1485), about 190 off across the sea and some 330 round it. Its pieces are the known way of every rep.
// Then each rep, from the cliff's edge with z25f's kit at 423.6 min (25d's: 83 netherrack, 91 cobblestone): nav.goTo(goal),
// 240 s; the arms (TRAIL25E_ARMS, default "line,fix", alternating a rep each): "line" trailKnobs.follow off (main e9005a4e: the
// walk as before), "fix" on. The goals' variants (TRAIL25E_GOALS, default "far"): "near" the plugin's plan as it is (10 s: it
// may see the way round, 190 off); "far" the plan given TRAIL25E_FAR_PLAN_MS (1500) for both arms: a plan that does not see
// the way round, as z25f's to a fortress 1330 off did not (its walk went on in straight legs, walkLegs.ts, onto the cliff and
// over the sea), the legs of the fix's follow (16 blocks at most) planned in that time as well.
// Measured: reached the goal, the seconds, the end, how far out over the open sea north of the cliff the bot stood (on a floor
// with lava or a deadly drop under it, x -345 to -228 and z -1428 or north: the farthest from the cliff, and the seconds; the
// way round never comes there, but has ledges over lava of its own: "overSea" counts those too), the blocks placed, the walk's legs and lava bridges, the follow's
// lines and the result's words, left the place (a rep ends there: the world past its sides is not the run's), died, the lowest
// health. One MEASURE line a rep, a SUMMARY line an arm at the end. Not asserted (a measurement). TRAIL25E_REPS reps an arm (3).
// Run: TRAIL25E_REPS=3 TRAIL25E_GOALS=far,near npm run test:file -- --keep src/body/trail25e.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { ActionError } from "./errors";
import { forgetLavaBridgePause } from "./lavaBridge";
import { deadlyColumn, goTo, stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { CLIFF25E, GOAL25E, WAY25E, shore25eLaying } from "./testing/shore25e";
import { unloadSite } from "./testing/siteFixture";
import { trailKnobs, trailLength, type TrailPiece } from "./trail";
import { endTrailPiece, forgetTrails, setTrailPieces, trailPieces } from "./trailWalk";

const ARMS = (process.env.TRAIL25E_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const GOALS = (process.env.TRAIL25E_GOALS ?? "far").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.TRAIL25E_REPS ?? 3);
const FAR_PLAN_MS = Number(process.env.TRAIL25E_FAR_PLAN_MS ?? 1500);
const WALK_MS = 240_000;
const TAG = "trail25e";

let arena: Arena;
let deaths = 0;
let known: TrailPiece[] = [];
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

before(async () => {
  arena = await openArena("Trail25e");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) {
    setPerception(arena.bot, OPEN);
    arena.bot.pathfinder.thinkTimeout = 10000;
    forgetTrails(arena.bot);
  }
  trailKnobs.follow = true;
  trailKnobs.record = true;
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await unloadSite((c) => nether(c), shore25eLaying()).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

async function clearMobs(site: SiteFixture): Promise<void> {
  const K = site.kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 64},y=${K.y0 - 16},z=${K.z0 - 64},dx=${K.x1 - K.x0 + 128},dy=${K.y1 - K.y0 + 64},dz=${K.z1 - K.z0 + 128}]`).catch(() => undefined);
}

function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);
const FLUID = /^minecraft:(air|cave_air|lava|water)\b/;

/** The fixture's cells the client sees otherwise, set (solids first, liquids last) (25d's layDiff). */
async function layDiff(site: SiteFixture, samples: string[] = [], solid: { n: number } = { n: 0 }): Promise<number> {
  const bot = arena.bot;
  const K = site.kept;
  const solids: string[] = [];
  const liquids: string[] = [];
  let cells = 0;
  for (const [y, z, runs] of site.rows) {
    let run: { x0: number; x1: number; state: string } | null = null;
    const flush = (): void => {
      if (!run) return;
      const cmd = run.x0 === run.x1 ? `setblock ${run.x0} ${y} ${z} ${run.state}` : `fill ${run.x0} ${y} ${z} ${run.x1} ${y} ${z} ${run.state}`;
      (liquidOf(run.state) ? liquids : solids).push(cmd);
      run = null;
    };
    for (const [dx, length, i] of runs) {
      for (let k = 0; k < length; k++) {
        const x = K.x0 + dx + k;
        const want = site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air");
        if (same) {
          flush();
          continue;
        }
        cells++;
        if (!(FLUID.test(want) && FLUID.test(have))) {
          solid.n++;
          if (samples.length < 24) samples.push(`${x},${y},${z} ${want} <- ${have}`);
        }
        if (run && run.state === want && run.x1 === x - 1) run.x1 = x;
        else {
          flush();
          run = { x0: x, x1: x, state: want };
        }
      }
    }
    flush();
  }
  let n = 0;
  for (const cmd of [...solids, ...liquids]) {
    await nether(cmd);
    if (++n % 400 === 0) await new Promise((r) => setImmediate(r));
  }
  return cells;
}

let laidOnce = false;
/** The place laid in place (the bot on the Nether's roof over it meanwhile), the mobs and items round it killed (25d's lay). */
async function lay(): Promise<void> {
  const bot = arena.bot;
  const site = shore25eLaying();
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 900 4 true");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 900 0 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await sleep(laidOnce ? 300 : 1500);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the site at the client", 90000);
  const passes: string[] = [];
  let samples: string[] = [];
  let solid = { n: 0 };
  const t0 = Date.now();
  for (let pass = 0; pass < 8; pass++) {
    samples = [];
    solid = { n: 0 };
    const n = await layDiff(site, samples, solid);
    passes.push(`${n}/${solid.n}`);
    if (solid.n === 0) break;
    await sleep(1500);
  }
  console.log(`${TAG}: laid ${site.name} in ${r1((Date.now() - t0) / 1000)} s (passes, cells/solid cells: ${passes.join(", ")})${solid.n > 0 ? `; the last pass's solid cells: ${samples.join("; ")}` : ""}`);
  laidOnce = true;
  if (solid.n > 20) throw new Error(`the place did not settle: ${passes.join(", ")}`);
  await clearMobs(site);
}

const worn = (item: string, dur: number): string => {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - dur)))}]`;
};

/** z25f's kit at 423.6 min (25d's: its state, hotbar and equipment records). */
async function kit(): Promise<void> {
  const bot = arena.bot;
  bot.closeWindow(bot.currentWindow ?? bot.inventory);
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000).catch(() => undefined);
  for (const [slot, item, dur] of [["head", "golden_helmet", 0.88], ["chest", "iron_chestplate", 0.53], ["legs", "iron_leggings", 0.5], ["feet", "iron_boots", 0.43]] as Array<[string, string, number]>) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, dur)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with minecraft:shield`);
  const hotbar: Array<[string, number, number?]> = [["iron_sword", 1, 0.57], ["bow", 1, 0.69], ["cooked_chicken", 15], ["netherrack", 64], ["cobblestone", 64], ["cooked_mutton", 4], ["crimson_roots", 1], ["crafting_table", 2], ["iron_pickaxe", 1, 0.69]];
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, dur] = hotbar[i];
    await arena.cmd(`item replace entity {bot} hotbar.${i} with ${dur === undefined ? `minecraft:${item}` : worn(item, dur)} ${n}`);
  }
  const rest: Array<[string, number]> = [["netherrack", 19], ["cobblestone", 27], ["blackstone", 1], ["spruce_log", 24], ["cooked_beef", 20], ["cherry_door", 3], ["blaze_rod", 4], ["coal", 10], ["gold_nugget", 3], ["raw_iron", 2], ["shield", 1], ["furnace", 1], ["raw_gold", 9], ["iron_ingot", 4], ["iron_helmet", 1], ["white_wool", 2], ["arrow", 18], ["ender_pearl", 1], ["water_bucket", 1], ["cooked_porkchop", 20], ["feather", 38], ["flint", 1], ["spruce_boat", 2]];
  for (const [item, n] of rest) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "spruce_boat"), "the run's kit", 10000);
  await readyShield(bot).catch(() => false);
  bot.setQuickBarSlot(4);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
}

async function toPlace(p: Vec3Like, yaw: number): Promise<void> {
  const bot = arena.bot;
  await nether(`tp {bot} ${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
  await eventually(() => bot.entity.onGround, "on its floor", 10000);
}

const BUILD = new Set(["cobblestone", "netherrack", "cobbled_deepslate", "blackstone", "stone", "dirt", "spruce_planks", "basalt"]);
const built = (): number => arena.bot.inventory.items().filter((i) => BUILD.has(i.name)).reduce((n, i) => n + i.count, 0);

/** The floor under the feet has lava under it (down to the sea) or a drop a fall does not outlive: out over the sea (25d's). */
function overTheSea(): boolean {
  const bot = arena.bot;
  const e = bot.entity;
  if (!e?.onGround) return false;
  const floor = e.position.offset(0, -0.2, 0).floored();
  const lookup = (p: Vec3) => bot.blockAt(p);
  if (deadlyColumn(lookup as never, floor.x, floor.y - 1, floor.z)) return true;
  for (let y = floor.y - 1; y >= floor.y - 40; y--) {
    const b = bot.blockAt(new Vec3(floor.x, y, floor.z));
    if (!b) return false;
    if (b.name === "lava") return true;
    if (b.boundingBox === "block") return false;
  }
  return false;
}

/** The open sea north of the cliff (the map of the walking band, docs/phases/25e.md): the straight line's, not the way round's. */
const inOpenSea = (p: Vec3Like): boolean => p.x >= -345 && p.x <= -228 && p.z <= -1428;

interface Watch {
  lines: string[];
  legs: number;
  bridges: string[];
  trail: string[];
  lavaTicks: number;
  lowest: number;
  placed: number;
  overSea: number;
  farthest: number;
  openSea: number;
  openFarthest: number;
  way: string[];
  stop: () => void;
}

function watch(t0: number): Watch {
  const bot = arena.bot;
  const ms = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const w: Watch = { lines: [], legs: 0, bridges: [], trail: [], lavaTicks: 0, lowest: bot.health, placed: 0, overSea: 0, farthest: 0, openSea: 0, openFarthest: 0, way: [], stop: () => undefined };
  const said = (event: string) => (...a: unknown[]): void => {
    const text = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x)?.slice(0, 220) ?? "")).join(" ").slice(0, 420);
    const p = bot.entity?.position;
    w.lines.push(`${ms()} ${p ? `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}` : "?"} [${event}] ${text}`);
    if (event === "walk_leg") w.legs += 1;
    if (event === "lava_bridge") w.bridges.push(text.slice(0, 170));
    if (event === "trail_walk") w.trail.push(`${ms()} ${text.slice(0, 300)}`);
  };
  const events = ["walk_leg", "lava_bridge", "trail_walk", "trail_piece", "reaction_start", "reaction_end", "fall", "lava_escape", "boat_down", "standstill", "lava_guard"].map((e) => [e, said(e)] as const);
  for (const [e, f] of events) bot.on(e as never, f as never);
  let last = built();
  let tick = 0;
  const onTick = (): void => {
    const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
    if (!e?.position) return;
    if (e.isInLava) w.lavaTicks++;
    w.lowest = Math.min(w.lowest, bot.health);
    const b = built();
    if (b < last) w.placed += last - b;
    last = b;
    ++tick;
    if (tick % 200 === 0) w.way.push(`${Math.round(e.position.x)},${Math.round(e.position.y)},${Math.round(e.position.z)}`);
    if (tick % 4 !== 0) return;
    if (overTheSea()) {
      const from = Math.hypot(e.position.x - CLIFF25E.x, e.position.z - CLIFF25E.z);
      w.overSea += 4;
      w.farthest = Math.max(w.farthest, from);
      if (inOpenSea(e.position)) {
        w.openSea += 4;
        w.openFarthest = Math.max(w.openFarthest, from);
      }
    }
  };
  bot.on("physicsTick", onTick);
  w.stop = (): void => {
    bot.removeListener("physicsTick", onTick);
    for (const [e, f] of events) bot.removeListener(e as never, f as never);
  };
  return w;
}

/** A walk of nav.goTo, cut when the bot leaves the place or after `ms` (and 20 s). */
async function walk(target: Vec3Like, range: number, ms: number): Promise<{ status: string; trail: string | null; left: boolean }> {
  const bot = arena.bot;
  const K = shore25eLaying().kept;
  const controller = new AbortController();
  let left = false;
  const onTick = (): void => {
    const q = bot.entity?.position;
    if (!q || left) return;
    if (q.x < K.x0 - 1 || q.x > K.x1 + 2 || q.z < K.z0 - 1 || q.z > K.z1 + 2 || q.y < K.y0) {
      left = true;
      controller.abort();
    }
  };
  bot.on("physicsTick", onTick);
  const timer = setTimeout(() => controller.abort(), ms + 20000);
  try {
    const result = await goTo(arena.body.context(controller.signal), target, { range, timeoutMs: ms });
    return { status: "ok", trail: result.trail ?? null, left };
  } catch (error) {
    return { status: error instanceof ActionError ? `${error.code}: ${error.message}`.slice(0, 900) : `threw ${error instanceof Error ? error.message : String(error)}`, trail: null, left };
  } finally {
    clearTimeout(timer);
    bot.removeListener("physicsTick", onTick);
  }
}

const describe = (pieces: readonly TrailPiece[]): string =>
  pieces.map((p) => `${p.from}->${p.to ?? "on"} ${p.points.length} points ${Math.round(trailLength(p.points))} blocks (${p.points[0].x},${p.points[0].y},${p.points[0].z})..(${p.points[p.points.length - 1].x},${p.points[p.points.length - 1].y},${p.points[p.points.length - 1].z})`).join("; ");

/** The known way: the run's way round the sea walked once from the cliff to the goal, recorded. */
async function recordTheWay(): Promise<void> {
  const bot = arena.bot;
  await quiet();
  await lay();
  await kit();
  await toPlace(CLIFF25E, 180);
  forgetLavaBridgePause(bot);
  bot.pathfinder.thinkTimeout = 10000;
  trailKnobs.record = true;
  trailKnobs.follow = false;
  await sleep(500);
  forgetTrails(bot);
  const t0 = Date.now();
  const w = watch(t0);
  const steps: string[] = [];
  try {
    for (const p of WAY25E) {
      const r = await walk({ x: p.x + 0.5, y: p.y, z: p.z + 0.5 }, 3, 90_000);
      const q = bot.entity.position;
      steps.push(`(${p.x},${p.y},${p.z}) ${r.status === "ok" ? "ok" : r.status.slice(0, 160)} at ${Math.round(q.x)},${Math.round(q.y)},${Math.round(q.z)}`);
      if (r.left) break;
    }
  } finally {
    w.stop();
  }
  await sleep(300);
  endTrailPiece(bot);
  known = trailPieces(bot);
  const q = bot.entity.position;
  const off = Math.hypot(q.x - GOAL25E.x, q.z - GOAL25E.z);
  console.log(`MEASURE ${TAG} record ${JSON.stringify({ seconds: r1((Date.now() - t0) / 1000), at: [r1(q.x), r1(q.y), r1(q.z)], offGoal: r1(off), placed: w.placed, pieces: known.length, points: known.reduce((n, p) => n + p.points.length, 0), blocks: Math.round(known.reduce((n, p) => n + trailLength(p.points), 0)), described: describe(known), steps, lines: w.lines.filter((l) => /fall|lava|walk_leg|trail_piece/.test(l)).slice(0, 20) })}`);
  console.log(`${TAG}: the known way's points: ${known.map((p) => p.points.map((c) => `${c.x},${c.y},${c.z}`).join(" ")).join(" | ")}`);
  if (known.length === 0 || off > 8) throw new Error(`the known way was not walked to the goal: ${off} off`);
}

type Row = Record<string, unknown> & { died: boolean; reached: boolean };
const rows = new Map<string, Row[]>();

async function rep(goal: string, arm: string, n: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  await lay();
  await kit();
  await toPlace(CLIFF25E, 180);
  forgetLavaBridgePause(bot);
  trailKnobs.record = true;
  trailKnobs.follow = arm !== "line";
  bot.pathfinder.thinkTimeout = goal === "far" ? FAR_PLAN_MS : 10000;
  await sleep(1000);
  setTrailPieces(bot, known);
  const t0 = Date.now();
  const deathsBefore = deaths;
  const w = watch(t0);
  let r: Awaited<ReturnType<typeof walk>>;
  try {
    r = await walk(GOAL25E, 2, WALK_MS);
  } finally {
    w.stop();
    bot.pathfinder.thinkTimeout = 10000;
  }
  const seconds = (Date.now() - t0) / 1000;
  await sleep(500);
  const endOverSea = overTheSea();
  await quiet();
  const p = bot.entity.position;
  const died = deaths !== deathsBefore;
  const off = Math.hypot(p.x - GOAL25E.x, p.y - GOAL25E.y, p.z - GOAL25E.z);
  const data: Row = {
    status: r.status,
    trail: r.trail,
    reached: !died && off <= 4,
    seconds: r1(seconds),
    at: [r1(p.x), r1(p.y), r1(p.z)],
    offGoal: r1(off),
    endOverSea,
    openSeaS: r1(w.openSea / 20),
    farthestOpenSea: r1(w.openFarthest),
    overSeaS: r1(w.overSea / 20),
    farthestOverSea: r1(w.farthest),
    placed: w.placed,
    legs: w.legs,
    bridges: w.bridges.filter((b) => /^(bridging|across|bridge given up|a lava gap|no way|the way goes)/.test(b)).slice(0, 12),
    follow: w.trail.slice(0, 12),
    left: r.left,
    lavaTicks: w.lavaTicks,
    lowest: r1(w.lowest),
    died,
    way: w.way,
    lines: w.lines.filter((l) => /walk_leg|lava_bridge|fall|lava_guard/.test(l)).slice(0, 16)
  };
  console.log(`MEASURE ${TAG} ${goal} ${arm} ${n} ${JSON.stringify(data)}`);
  rows.set(`${goal} ${arm}`, [...(rows.get(`${goal} ${arm}`) ?? []), data]);
  if (died || bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

function summary(): void {
  for (const goal of GOALS) {
    for (const arm of ARMS) {
      const list = rows.get(`${goal} ${arm}`) ?? [];
      if (!list.length) continue;
      console.log(`SUMMARY ${TAG} ${goal} ${arm}: ${list.length} reps; reached ${list.filter((r) => r.reached).length}; seconds ${list.map((r) => r.seconds).join(", ")}; farthest out over the open sea ${list.map((r) => r.farthestOpenSea).join(", ")}; seconds over it ${list.map((r) => r.openSeaS).join(", ")}; over any lava ${list.map((r) => r.overSeaS).join(", ")} s; placed ${list.map((r) => r.placed).join(", ")}; left the place ${list.filter((r) => r.left).length}; died ${list.filter((r) => r.died).length}`);
    }
  }
}

test(`25e: the known way round z25f's lava sea (goals ${GOALS.join(", ")}; arms ${ARMS.join(", ")}; ${REPS} reps)`, { timeout: 1_800_000 + REPS * ARMS.length * GOALS.length * 480_000 }, async () => {
  await recordTheWay();
  for (let n = 1; n <= REPS; n++) for (const goal of GOALS) for (const arm of ARMS) await rep(goal, arm, n);
  summary();
});
