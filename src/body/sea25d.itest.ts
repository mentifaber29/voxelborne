// Round 25d on the server (docs/phases/25d.md): z25f's stall (snap-dfcd9f95, cut at the 8 h stage with 4 blaze rods), its walk
// back to the known fortress at 423.6 min, on its place: the fixture 25d-z25f-sea (regionSite.ts, read offline from a copy of the
// run's run-01.world DIM-1 regions: the netherrack cliff at (-244, 65, -1426) and the lava sea north of it, x -332 to -226, y 25
// to 85, z -1500 to -1415) at the moment of testing/sea25d.ts, laid where it lies in the test server's own Nether (20b's
// layDiff; the gravel floating on the lava under the cliff as netherrack, sea25dLaying), the bot on the Nether's roof over it
// meanwhile. The arms (SEA25D_ARMS, default "line,fix", alternating a rep each): "line" walkLegs.ts crossingKnobs.deadly off
// (main 987d385e: a dry drop of any depth ends a crossing), "fix" on. Vanilla perception, no mobs (spawn_mobs off, the box's
// killed: the run's ghast is not laid), the reflexes off (the walk is called directly, below; the lava guard under every
// movement holds as ever).
// The case: on the cliff's edge (-243.5, 66, -1425.5) with the run's kit (83 netherrack, 91 cobblestone, its gear and food), the
// walk of the model's goTo({x:-400,y:65,z:-1800}) in legs, as the run's walk was there ("leg 2: a lava bridge of 32 north"):
// walkLegs.ts walkInLegs with goTo's own plan for the goal out of time (the run's own plan from (-237, 74, -1253), 547 off, had
// run out: its legs began there) and every leg's walk the body's own (nav.ts runGoal), 180 s. Called directly: a program's goTo
// from the cliff plans its own way through the test server's world round the place (the first drill: 176 s on a way out of the
// box to the north, no leg, no bridge), which is not the run's world. A rep ends when the bot leaves the place (the world past
// its sides is not the run's). Measured: the outcome and its words, the seconds, the end, how far out over the sea the bot stood
// (on a floor with lava or a drop of 20 or more under it: the farthest from the shore, and the seconds), the blocks placed, the
// legs, the lava bridge's lines, left the place, died, the lowest health.
// One MEASURE line a rep, a SUMMARY line an arm at the end. Not asserted (a measurement). SEA25D_REPS the reps of each arm (4).
// Run: npm run test:file -- --keep src/body/sea25d.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { forgetLavaBridgePause } from "./lavaBridge";
import { goals } from "mineflayer-pathfinder";
import { ActionError } from "./errors";
import { deadlyColumn, runGoal, stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { AIM25D, SHORE25D, sea25dLaying } from "./testing/sea25d";
import { unloadSite } from "./testing/siteFixture";
import { crossingKnobs, walkInLegs } from "./walkLegs";
import type { RunGoal } from "./lavaBridge";

const ARMS = (process.env.SEA25D_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.SEA25D_REPS ?? 4);
const TAG = "sea25d";

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

function setArm(arm: string): void {
  crossingKnobs.deadly = arm !== "line";
}

before(async () => {
  arena = await openArena("Sea25d");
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
  if (arena) setPerception(arena.bot, OPEN);
  setArm("fix");
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await unloadSite((c) => nether(c), sea25dLaying()).catch(() => undefined);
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

/** Air or a liquid: a cell of these that turns into another of them is a flow (the sea's top), not the place's shape. */
const FLUID = /^minecraft:(air|cave_air|lava|water)\b/;

/** The fixture's cells the client sees otherwise, set (solids first, liquids last); fire is set to the fixture's (air) too (20b's). */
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
/** The place laid in place (the bot on the Nether's roof over it meanwhile), the mobs and items round it killed. */
async function lay(): Promise<void> {
  const bot = arena.bot;
  const site = sea25dLaying();
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await sleep(laidOnce ? 300 : 1500);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the site at the client", 60000);
  // Settled when no solid cell differs: lava that flows on the sea's top (sources the world generated with no tick due, set
  // with their neighbours by command, at y 32 and 33 in the west of the sea, x -321 to -313: the second drill) is no shape.
  const passes: string[] = [];
  let samples: string[] = [];
  let solid = { n: 0 };
  for (let pass = 0; pass < 8; pass++) {
    samples = [];
    solid = { n: 0 };
    const n = await layDiff(site, samples, solid);
    passes.push(`${n}/${solid.n}`);
    if (solid.n === 0) break;
    await sleep(1500);
  }
  console.log(`${TAG}: laid ${site.name} (passes, cells/solid cells: ${passes.join(", ")})${solid.n > 0 ? `; the last pass's solid cells: ${samples.join("; ")}` : ""}`);
  laidOnce = true;
  if (solid.n > 20) throw new Error(`the place did not settle: ${passes.join(", ")}`);
  await clearMobs(site);
}

const worn = (item: string, dur: number): string => {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - dur)))}]`;
};

/** z25f's kit at 423.6 min (its state, hotbar and equipment records). */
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

interface Watch {
  lines: string[];
  legs: number;
  bridges: string[];
  lavaTicks: number;
  lowest: number;
  placed: number;
  /** Ticks on a floor with lava or a deadly drop under it (out over the sea), and the farthest from the shore so. */
  overSea: number;
  farthest: number;
  stop: () => void;
}

/** The floor under the feet has lava under it (down to the sea) or a drop a fall does not outlive: out over the sea. */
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

function watch(t0: number): Watch {
  const bot = arena.bot;
  const ms = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const w: Watch = { lines: [], legs: 0, bridges: [], lavaTicks: 0, lowest: bot.health, placed: 0, overSea: 0, farthest: 0, stop: () => undefined };
  const said = (event: string) => (...a: unknown[]): void => {
    const text = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x)?.slice(0, 220) ?? "")).join(" ").slice(0, 420);
    const p = bot.entity?.position;
    w.lines.push(`${ms()} ${p ? `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}` : "?"} [${event}] ${text}`);
    if (event === "walk_leg") w.legs += 1;
    if (event === "lava_bridge") w.bridges.push(text.slice(0, 170));
  };
  const events = ["walk_leg", "lava_bridge", "reaction_start", "reaction_end", "fall", "lava_escape", "boat_down", "standstill", "lava_guard"].map((e) => [e, said(e)] as const);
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
    if (++tick % 4 !== 0) return;
    if (overTheSea()) {
      w.overSea += 4;
      w.farthest = Math.max(w.farthest, Math.hypot(e.position.x - SHORE25D.x, e.position.z - SHORE25D.z));
    }
  };
  bot.on("physicsTick", onTick);
  w.stop = (): void => {
    bot.removeListener("physicsTick", onTick);
    for (const [e, f] of events) bot.removeListener(e as never, f as never);
  };
  return w;
}

type Row = Record<string, unknown> & { died: boolean };
const rows = new Map<string, Row[]>();

async function repWalk(arm: string, n: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  setArm(arm);
  await lay();
  await kit();
  await toPlace(SHORE25D, 180);
  forgetLavaBridgePause(bot);
  await sleep(1000);
  const t0 = Date.now();
  const deathsBefore = deaths;
  const w = watch(t0);
  const controller = new AbortController();
  const ctx = arena.body.context(controller.signal);
  const goal = new goals.GoalNear(AIM25D.x, AIM25D.y, AIM25D.z, 2);
  const what = `goTo (${AIM25D.x}, ${AIM25D.y}, ${AIM25D.z})`;
  // goTo's own plan for the goal out of time, as the run's was; every leg's walk the body's own.
  const run: RunGoal = async (c, g, ms, said) => {
    if (g === goal) throw new ActionError("unreachable", `${what}: no path (the plan out of time)`, { plan: "timeout" });
    await runGoal(c, g, ms, said);
    return 0;
  };
  const K = sea25dLaying().kept;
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
  const timer = setTimeout(() => controller.abort(), 200000);
  let status = "";
  try {
    await walkInLegs(ctx, goal, AIM25D, 180000, what, run, { bridges: true });
    status = "ok";
  } catch (error) {
    status = error instanceof ActionError ? `${error.code}: ${error.message}`.slice(0, 900) : `threw ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    clearTimeout(timer);
    bot.removeListener("physicsTick", onTick);
    w.stop();
  }
  const seconds = (Date.now() - t0) / 1000;
  await sleep(500);
  const endOverSea = overTheSea();
  await quiet();
  const p = bot.entity.position;
  const died = deaths !== deathsBefore;
  const data: Row = {
    status,
    seconds: r1(seconds),
    at: [r1(p.x), r1(p.y), r1(p.z)],
    endOverSea,
    overSeaS: r1(w.overSea / 20),
    farthestOverSea: r1(w.farthest),
    placed: w.placed,
    legs: w.legs,
    bridges: w.bridges.filter((b) => /^(bridging|across|bridge given up|a lava gap|no way|the way goes)/.test(b)).slice(0, 12),
    left,
    lavaTicks: w.lavaTicks,
    lowest: r1(w.lowest),
    died,
    lines: w.lines.filter((l) => /walk_leg|lava_bridge|fall|lava_guard/.test(l)).slice(0, 16)
  };
  console.log(`MEASURE ${TAG} walk ${arm} ${n} ${JSON.stringify(data)}`);
  rows.set(arm, [...(rows.get(arm) ?? []), data]);
  if (died || bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

function summary(): void {
  for (const arm of ARMS) {
    const list = rows.get(arm) ?? [];
    if (!list.length) continue;
    const died = list.filter((r) => r.died).length;
    const ended = list.filter((r) => r.endOverSea).length;
    console.log(`SUMMARY ${TAG} walk ${arm}: ${list.length} reps; left the place ${list.filter((r) => r.left).length}; farthest out over the sea ${list.map((r) => r.farthestOverSea).join(", ")}; seconds over it ${list.map((r) => r.overSeaS).join(", ")}; ended out over it ${ended}; placed ${list.map((r) => r.placed).join(", ")}; seconds ${list.map((r) => r.seconds).join(", ")}; died ${died}`);
  }
}

test(`25d walk from the cliff (arms ${ARMS.join(", ")})`, { timeout: REPS * ARMS.length * 420000 + 120000 }, async () => {
  for (let n = 1; n <= REPS; n++) for (const arm of ARMS) await repWalk(arm, n);
  summary();
});
