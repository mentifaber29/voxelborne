// Round 25d2 on the server (docs/phases/25d2.md; 25d's open points 1 and 2): z25f (snap-dfcd9f95) at 424.3 to 428.4 min, on its
// place: the fixture 25d-z25f-sea (25d's: the netherrack cliff at (-244, 65, -1426) and the lava sea north of it, its top at y 31,
// x -332 to -226, y 25 to 85, z -1500 to -1415, testing/sea25d.ts), laid where it lies in the test server's own Nether (25d's
// sea25d.itest way: layDiff, the gravel floating on the lava under the cliff as netherrack), the bot on the Nether's roof over it
// meanwhile. Vanilla perception, no mobs (spawn_mobs off, the box's killed), the reflexes off (the walk and the bridge are called
// directly; the lava guard under every movement holds as ever). Cases (SEAEND25D2_CASES, default "end,kind"), arms alternating a
// rep each (SEAEND25D2_ARMS, default "line,fix"), SEAEND25D2_REPS reps an arm (3):
//   end   From the bridge's end, where 25d's cliff check no longer acts: the straight leg's bridge of 32 north laid again (netherrack
//         at y 65, x -244, z -1427 to -1458, the run's own), the bot on its end (-243.5, 66, -1457.5) with the run's kit after it
//         (51 netherrack, 91 cobblestone), the walk of the model's goTo({x:-400,y:65,z:-1800}) in legs as 25d's drill has it
//         (walkLegs.ts walkInLegs, goTo's own plan for the goal out of time, every leg's walk the body's own, 180 s; a rep ends
//         when the bot leaves the place). In the run the leg's plan with bridges, out of its time, built its last run 21 north
//         from here toward the pillar's top 34 down. "line": lavaBridge.ts partialRunKnobs.farSide off; "fix" on (crossingKnobs
//         and deepBridgeKnobs as on main in both).
//   kind  The bridge's blocks and a burst at its floor: on the cliff's edge (-243.5, 66, -1425.5) with the run's kit at 423.6 min
//         (83 netherrack, 91 cobblestone), the straight leg's bridge of 32 north (walkLegs.ts straightWay's gap, as the run's leg
//         made it: "bridging 32 over lava from (-244, 66, -1426) along (0, -1)") built by the body's own routine (bridgeAcross);
//         then the bot back on the cliff's edge and a ghast's fireball (power 1) summoned a block over the bridge's 16th block, falling
//         onto it: its burst at the floor. "line": deepBridgeKnobs.blastProof off; "fix" on.
// Measured: the outcome and its words, the seconds, the bridges begun and blocks placed, how far out over the sea the bot stood,
// the bridge's blocks by kind, the cells the burst broke, a fall, a death, the lowest health. One MEASURE line a rep, a SUMMARY
// line an arm and case at the end. Not asserted (a measurement).
// Run: npm run test:file -- --keep src/body/seaEnd25d2.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { bridgeAcross, deepBridgeKnobs, forgetLavaBridgePause, partialRunKnobs, type RunGoal } from "./lavaBridge";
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
import { LEG_BRIDGE_MAX, straightWay, walkInLegs } from "./walkLegs";

const ARMS = (process.env.SEAEND25D2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const CASES = (process.env.SEAEND25D2_CASES ?? "end,kind").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.SEAEND25D2_REPS ?? 3);
const TAG = "seaEnd25d2";

/** The straight leg's bridge of 32 north from the cliff (the run's: netherrack at y 65, z -1427 to -1458), and its end. */
const BRIDGE = { x: -244, y: 65, z0: -1458, z1: -1427 };
const END = { x: -243.5, y: 66, z: -1457.5 };
/** The burst: a block over the bridge's 16th block. */
const BURST_AT = { x: -244, z: -1442 };

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

before(async () => {
  arena = await openArena("SeaEnd25d2");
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
  partialRunKnobs.farSide = true;
  deepBridgeKnobs.blastProof = true;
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
const FLUID = /^minecraft:(air|cave_air|lava|water)\b/;

/** The fixture's cells the client sees otherwise, set (solids first, liquids last): 25d's sea25d.itest layDiff. */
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
/** The place laid in place (the bot on the Nether's roof over it meanwhile), the mobs and items round it killed (25d's). */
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

/** z25f's kit at 423.6 min (25d's), with `netherrack` of it (83; 51 after the first bridge of 32). */
async function kit(netherrack: number): Promise<void> {
  const bot = arena.bot;
  bot.closeWindow(bot.currentWindow ?? bot.inventory);
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000).catch(() => undefined);
  for (const [slot, item, dur] of [["head", "golden_helmet", 0.88], ["chest", "iron_chestplate", 0.53], ["legs", "iron_leggings", 0.5], ["feet", "iron_boots", 0.43]] as Array<[string, string, number]>) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, dur)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with minecraft:shield`);
  const hotbar: Array<[string, number, number?]> = [["iron_sword", 1, 0.57], ["bow", 1, 0.69], ["cooked_chicken", 15], ["netherrack", Math.min(64, netherrack)], ["cobblestone", 64], ["cooked_mutton", 4], ["crimson_roots", 1], ["crafting_table", 2], ["iron_pickaxe", 1, 0.69]];
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, dur] = hotbar[i];
    await arena.cmd(`item replace entity {bot} hotbar.${i} with ${dur === undefined ? `minecraft:${item}` : worn(item, dur)} ${n}`);
  }
  const rest: Array<[string, number]> = [["netherrack", Math.max(0, netherrack - 64)], ["cobblestone", 27], ["blackstone", 1], ["spruce_log", 24], ["cooked_beef", 20], ["cherry_door", 3], ["blaze_rod", 4], ["coal", 10], ["gold_nugget", 3], ["raw_iron", 2], ["shield", 1], ["furnace", 1], ["raw_gold", 9], ["iron_ingot", 4], ["iron_helmet", 1], ["white_wool", 2], ["arrow", 18], ["ender_pearl", 1], ["water_bucket", 1], ["cooked_porkchop", 20], ["feather", 38], ["flint", 1], ["spruce_boat", 2]];
  for (const [item, n] of rest) if (n > 0) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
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
const carried = (names: Set<string> | string): number => arena.bot.inventory.items().filter((i) => (typeof names === "string" ? i.name === names : names.has(i.name))).reduce((n, i) => n + i.count, 0);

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

interface Watch {
  lines: string[];
  legs: number;
  bridges: string[];
  lavaTicks: number;
  lowest: number;
  placed: number;
  falls: string[];
  /** The northmost the feet came (z, least). */
  north: number;
  stop: () => void;
}

function watch(t0: number): Watch {
  const bot = arena.bot;
  const ms = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const w: Watch = { lines: [], legs: 0, bridges: [], lavaTicks: 0, lowest: bot.health, placed: 0, falls: [], north: bot.entity.position.z, stop: () => undefined };
  const said = (event: string) => (...a: unknown[]): void => {
    const text = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x)?.slice(0, 220) ?? "")).join(" ").slice(0, 460);
    const p = bot.entity?.position;
    w.lines.push(`${ms()} ${p ? `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}` : "?"} [${event}] ${text}`);
    if (event === "walk_leg") w.legs += 1;
    if (event === "lava_bridge") w.bridges.push(text.slice(0, 240));
    if (event === "fall") w.falls.push(text.slice(0, 160));
  };
  const events = ["walk_leg", "lava_bridge", "reaction_start", "reaction_end", "fall", "lava_escape", "standstill", "lava_guard"].map((e) => [e, said(e)] as const);
  for (const [e, f] of events) bot.on(e as never, f as never);
  let last = carried(BUILD);
  const onTick = (): void => {
    const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
    if (!e?.position) return;
    if (e.isInLava) w.lavaTicks++;
    w.lowest = Math.min(w.lowest, bot.health);
    const b = carried(BUILD);
    if (b < last) w.placed += last - b;
    last = b;
    w.north = Math.min(w.north, e.position.z);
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
const record = (key: string, data: Row): void => {
  rows.set(key, [...(rows.get(key) ?? []), data]);
};

/** The bridge's cells at y 65 along x -244 from z -1427 to `z0` by kind (air: none there). */
function bridgeKinds(z0 = BRIDGE.z0): Record<string, number> {
  const out: Record<string, number> = {};
  for (let z = BRIDGE.z1; z >= z0; z--) {
    const name = arena.bot.blockAt(new Vec3(BRIDGE.x, BRIDGE.y, z))?.name ?? "?";
    out[name] = (out[name] ?? 0) + 1;
  }
  return out;
}

// ---- end: the walk from the bridge's end ------------------------------------------------------------------------------

async function repEnd(arm: string, n: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  partialRunKnobs.farSide = arm !== "line";
  deepBridgeKnobs.blastProof = true;
  await lay();
  await nether(`fill ${BRIDGE.x} ${BRIDGE.y} ${BRIDGE.z0} ${BRIDGE.x} ${BRIDGE.y} ${BRIDGE.z1} minecraft:netherrack`);
  await eventually(() => bot.blockAt(new Vec3(BRIDGE.x, BRIDGE.y, BRIDGE.z0))?.name === "netherrack", "the bridge of 32 at the client", 10000);
  await kit(51);
  await toPlace(END, 180);
  forgetLavaBridgePause(bot);
  await sleep(1000);
  const t0 = Date.now();
  const deathsBefore = deaths;
  const w = watch(t0);
  const controller = new AbortController();
  const ctx = arena.body.context(controller.signal);
  const goal = new goals.GoalNear(AIM25D.x, AIM25D.y, AIM25D.z, 2);
  const what = `goTo (${AIM25D.x}, ${AIM25D.y}, ${AIM25D.z})`;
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
    status = error instanceof ActionError ? `${error.code}: ${error.message}`.slice(0, 1400) : `threw ${error instanceof Error ? error.message : String(error)}`;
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
  const partial = w.bridges.filter((b) => /^no way on land: the way with a lava bridge of \d+ .*\(timeout/.test(b));
  const data: Row = {
    status,
    seconds: r1(seconds),
    at: [r1(p.x), r1(p.y), r1(p.z)],
    endOverSea,
    beyondEnd: r1(Math.max(0, END.z - w.north)),
    partialRuns: partial.length,
    begun: w.bridges.filter((b) => /^bridging \d+ over lava/.test(b)).length,
    placed: w.placed,
    legs: w.legs,
    bridges: w.bridges.filter((b) => /^(bridging|across|bridge given up|a lava gap|no way|the way goes|a bridge of)/.test(b)).slice(0, 12),
    left,
    lavaTicks: w.lavaTicks,
    lowest: r1(w.lowest),
    died,
    lines: w.lines.filter((l) => /walk_leg|lava_bridge|fall|lava_guard/.test(l)).slice(0, 16)
  };
  console.log(`MEASURE ${TAG} end ${arm} ${n} ${JSON.stringify(data)}`);
  record(`end ${arm}`, data);
  if (died || bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

// ---- kind: the bridge's blocks over the deep sea and a burst at its floor ----------------------------------------------

/** A ghast's fireball (power 1, no acceleration) a block over the cell's top, falling onto it: its burst at the floor. */
async function burstOn(x: number, y: number, z: number): Promise<void> {
  await nether(`summon minecraft:fireball ${x + 0.5} ${y + 2.2} ${z + 0.5} {Motion:[0.0d,-0.3d,0.0d],acceleration_power:0.0d,ExplosionPower:1b}`);
}

async function repKind(arm: string, n: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  partialRunKnobs.farSide = true;
  deepBridgeKnobs.blastProof = arm !== "line";
  await lay();
  await kit(83);
  await toPlace(SHORE25D, 180);
  forgetLavaBridgePause(bot);
  await sleep(1000);
  const t0 = Date.now();
  const deathsBefore = deaths;
  const before = { netherrack: carried("netherrack"), cobblestone: carried("cobblestone") };
  const w = watch(t0);
  const controller = new AbortController();
  const ctx = arena.body.context(controller.signal);
  const timer = setTimeout(() => controller.abort(), 120000);
  const lookup = (p: Vec3) => bot.blockAt(p);
  const feet = bot.entity.position.floored();
  const way = straightWay(lookup, feet, new Vec3(0, 0, -1), Math.round(Math.abs(AIM25D.z - SHORE25D.z)), LEG_BRIDGE_MAX);
  let status = "";
  try {
    if (way.kind !== "bridge") throw new Error(`no bridge on the straight way: ${JSON.stringify(way).slice(0, 300)}`);
    const placed = await bridgeAcross(ctx, way.gap);
    status = `across, ${placed} placed`;
  } catch (error) {
    status = error instanceof ActionError ? `${error.code}: ${error.message}`.slice(0, 600) : `threw ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    clearTimeout(timer);
  }
  const seconds = (Date.now() - t0) / 1000;
  w.stop();
  const used = { netherrack: before.netherrack - carried("netherrack"), cobblestone: before.cobblestone - carried("cobblestone") };
  const kinds = bridgeKinds();
  await quiet();
  // The burst: the bot back on the cliff's edge (the shore's ledge, 16 from the burst; a wall behind it), a fireball onto the
  // bridge's 16th block.
  await toPlace(SHORE25D, 180);
  await sleep(500);
  const top = bot.blockAt(new Vec3(BURST_AT.x, BRIDGE.y, BURST_AT.z))?.name ?? "?";
  await burstOn(BURST_AT.x, BRIDGE.y, BURST_AT.z);
  let burst = false;
  await eventually(() => !Object.values(bot.entities).some((e) => e.name === "fireball"), "the fireball gone", 8000).then(() => (burst = true)).catch(() => undefined);
  await sleep(1500);
  const after = bridgeKinds();
  const broken = (after.air ?? 0) - (kinds.air ?? 0);
  const died = deaths !== deathsBefore;
  const data: Row = {
    status,
    seconds: r1(seconds),
    used,
    kinds,
    burstOn: top,
    burst,
    brokenByBurst: broken,
    afterBurst: after,
    bridges: w.bridges.filter((b) => /^(bridging|across|bridge given up|a bridge of)/.test(b)).slice(0, 6),
    falls: w.falls,
    lavaTicks: w.lavaTicks,
    lowest: r1(w.lowest),
    died
  };
  console.log(`MEASURE ${TAG} kind ${arm} ${n} ${JSON.stringify(data)}`);
  record(`kind ${arm}`, data);
  if (died || bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

function summary(): void {
  for (const arm of ARMS) {
    const end = rows.get(`end ${arm}`) ?? [];
    if (end.length) console.log(`SUMMARY ${TAG} end ${arm}: ${end.length} reps; partial runs begun ${end.map((r) => r.partialRuns).join(", ")}; bridges begun ${end.map((r) => r.begun).join(", ")}; placed ${end.map((r) => r.placed).join(", ")}; beyond the bridge's end ${end.map((r) => r.beyondEnd).join(", ")}; left the place ${end.filter((r) => r.left).length}; ended out over the sea ${end.filter((r) => r.endOverSea).length}; seconds ${end.map((r) => r.seconds).join(", ")}; died ${end.filter((r) => r.died).length}`);
    const kind = rows.get(`kind ${arm}`) ?? [];
    if (kind.length) console.log(`SUMMARY ${TAG} kind ${arm}: ${kind.length} reps; the bridge ${kind.map((r) => JSON.stringify(r.kinds)).join(", ")}; broken by the burst ${kind.map((r) => r.brokenByBurst).join(", ")}; burst ${kind.filter((r) => r.burst).length}; seconds ${kind.map((r) => r.seconds).join(", ")}; died ${kind.filter((r) => r.died).length}`);
  }
}

test(`25d2 on z25f's sea (cases ${CASES.join(", ")}; arms ${ARMS.join(", ")})`, { timeout: REPS * ARMS.length * CASES.length * 420000 + 120000 }, async () => {
  for (const c of CASES) {
    for (let n = 1; n <= REPS; n++) {
      for (const arm of ARMS) {
        if (c === "end") await repEnd(arm, n);
        else if (c === "kind") await repKind(arm, n);
        else throw new Error(`no case ${c}`);
      }
    }
  }
  summary();
});
