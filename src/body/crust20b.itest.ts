// Round 20b on the server (docs/phases/20b.md): z20b-s2's death (main 58b554ce, server 2, 108.2 min, "tried to swim in lava" with
// 8 blaze rods), on its place: the fixture 20b-z20b-s2-sea (regionSite.ts, read offline from a copy of server-data-2/
// world.z20b-s2-death's DIM-1 regions: the Nether's lava sea south of a gravel spit, x 740 to 764, y 16 to 42, z 712 to 900) at
// the two moments of testing/sea20b.ts, laid where it lies in the test server's own Nether (14l's and 20c's layDiff, fire cleared
// too), the bot on the Nether's roof over it meanwhile. The arms (CRUST20B_ARMS, default "line,fix", alternating a rep each):
// "line" the round's knobs off (flammableFloor.ts flammableFloorKnobs.refuse, walkLegs.ts crossingKnobs.whole, landScan.ts
// landScanKnobs.lava: the tree 58b554ce), "fix" on. Vanilla perception, the reflexes on, no mobs (spawn_mobs off, the box's
// killed: the run's ghast is not laid).
// Cases (CRUST20B, a comma list, default "place,walk"; CRUST20B_REPS the reps of each arm, default 4):
//   place  107.6 min: on the bridge's end (752.4, 33, 856.6), one layer of netherrack over the lava, the run's kit (48 spruce
//          planks, 14 netherrack); the model's two programs verbatim, 2 s apart:
//            const p=await mc.place('spruce_planks',{x:751,y:32,z:856}); log(p); ... return mc.observe();
//            await mc.place('spruce_planks',{x:750,y:32,z:856}); ... mc.goTo({x:751,y:33,z:855},{range:1,timeoutMs:90000}) ...
//          then CRUST20B_WATCH_S (default 75) s with no program, as the run's bot stood. Measured: each program's outcome, the
//          planks set, the bot on a plank, fire seen round them, a plank burned away, the ticks in lava, the lowest health, died.
//   walk   104.3 min: on the spit's end (752.5, 33, 732.5) with 138 netherrack and the run's kit; the pearl hunt's walk back to
//          its portal as a program: mc.goTo({x:751,y:35,z:1118},{range:3,timeoutMs:240000}), 300 s. Measured: the outcome and
//          its words, the seconds, the end (how far out over the sea, on a crust over the lava or on firm ground), the blocks
//          placed, the legs said, the lava bridge's lines, died, the lowest health.
// One MEASURE line a rep, a SUMMARY line an arm and case at the end. Not asserted (a measurement).
// Run (server 2): CRUST20B=place npx tsx tools/coordinator/lockrun.ts 2 "20b place" --limit 60 --
//   npx tsx --test --test-concurrency=1 --test-force-exit src/body/crust20b.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { flammableFloorKnobs } from "./flammableFloor";
import { landScanKnobs } from "./landScan";
import { forgetLavaBridgePause } from "./lavaBridge";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { CRUST_AT, PLANK_1, PLANK_2, PORTAL, SHORE, seaSite, type Moment } from "./testing/sea20b";
import { unloadSite } from "./testing/siteFixture";
import { crossingKnobs } from "./walkLegs";

const ONLY = (process.env.CRUST20B ?? "place,walk").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.CRUST20B_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.CRUST20B_REPS ?? 4);
const WATCH_MS = Number(process.env.CRUST20B_WATCH_S ?? 75) * 1000;
const TAG = "crust20b";

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

function setArm(arm: string): void {
  const on = arm !== "line";
  flammableFloorKnobs.refuse = on;
  crossingKnobs.whole = on;
  landScanKnobs.lava = on;
}

before(async () => {
  arena = await openArena("Crust20b");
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
  await unloadSite((c) => nether(c), seaSite("walk")).catch(() => undefined);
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

/** The fixture's cells the client sees otherwise, set (solids first, liquids last); fire is set to the fixture's (air) too. */
async function layDiff(site: SiteFixture): Promise<number> {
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
/** The place at `moment` laid in place (the bot on the Nether's roof over it meanwhile), the mobs and items round it killed. */
async function lay(moment: Moment): Promise<void> {
  const bot = arena.bot;
  const site = seaSite(moment);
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
  const passes: number[] = [];
  for (let pass = 0; pass < 8; pass++) {
    const n = await layDiff(site);
    passes.push(n);
    if (n === 0) break;
    await sleep(1500);
  }
  console.log(`${TAG}: laid ${site.name} (passes ${passes.join(", ")})`);
  laidOnce = true;
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")}`);
  await clearMobs(site);
}

const worn = (item: string, dur: number): string => {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - dur)))}]`;
};

/** z20b-s2's kit at the moment (its state records; worn as its equipment record at 101.8 min). */
async function kit(moment: Moment): Promise<void> {
  const bot = arena.bot;
  bot.closeWindow(bot.currentWindow ?? bot.inventory);
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000).catch(() => undefined);
  for (const [slot, item, dur] of [["head", "golden_helmet", 0.39], ["chest", "iron_chestplate", 0.8], ["legs", "iron_leggings", 0.79], ["feet", "iron_boots", 0.75]] as Array<[string, string, number]>) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, dur)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.77)}`);
  const hotbar: Array<[string, number, number?]> =
    moment === "walk"
      ? [["iron_pickaxe", 1, 0.33], ["iron_sword", 1, 0.49], ["netherrack", 64], ["crafting_table", 1], ["netherrack", 64], ["stone_pickaxe", 1, 0.56], ["bowl", 1], ["cooked_mutton", 2], ["spruce_boat", 1]]
      : [["iron_pickaxe", 1, 0.33], ["iron_sword", 1, 0.49], ["spruce_planks", 48], ["crafting_table", 1], ["netherrack", 14], ["stone_pickaxe", 1, 0.56], ["bowl", 1], ["cooked_mutton", 2], ["spruce_boat", 1]];
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, dur] = hotbar[i];
    await arena.cmd(`item replace entity {bot} hotbar.${i} with ${dur === undefined ? `minecraft:${item}` : worn(item, dur)} ${n}`);
  }
  const rest: Array<[string, number]> = [["netherrack", moment === "walk" ? 10 : 0], ["spruce_log", moment === "walk" ? 12 : 0], ["birch_log", 3], ["flint", 5], ["coal", 8], ["white_wool", 6], ["oak_door", 3], ["birch_planks", 3], ["bowl", 3], ["blaze_rod", 8], ["gold_nugget", 2], ["stick", 2], ["water_bucket", 1], ["birch_boat", 1], ["cooked_porkchop", 12], ["iron_helmet", 1], ["iron_ingot", 11], ["feather", 6], ["flint_and_steel", 1], ["iron_pickaxe", 1], ["shield", 2], ["arrow", 3], ["crimson_roots", 1], ["furnace", 1]];
  for (const [item, n] of rest) if (n > 0) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "furnace"), "the run's kit", 10000);
  await readyShield(bot).catch(() => false);
  bot.setQuickBarSlot(moment === "walk" ? 2 : 4);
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

const BUILD = new Set(["cobblestone", "netherrack", "cobbled_deepslate", "blackstone", "stone", "dirt", "spruce_planks"]);
const built = (): number => arena.bot.inventory.items().filter((i) => BUILD.has(i.name)).reduce((n, i) => n + i.count, 0);

interface Watch {
  lines: string[];
  legs: number;
  bridges: string[];
  lavaTicks: number;
  lowest: number;
  onPlank: number;
  fireSeen: number | null;
  plankBurned: number | null;
  placed: number;
  stop: () => void;
}

/** The rep's watch: the events said, ticks in lava, the lowest health; for `place`, the planks, fire round them, a burn. */
function watch(t0: number, plank: boolean): Watch {
  const bot = arena.bot;
  const ms = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const w: Watch = { lines: [], legs: 0, bridges: [], lavaTicks: 0, lowest: bot.health, onPlank: 0, fireSeen: null, plankBurned: null, placed: 0, stop: () => undefined };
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
  let wasPlank = false;
  const fireNear = (): boolean => {
    for (const c of [PLANK_1, PLANK_2]) for (let dx = -1; dx <= 1; dx++) for (let dy = 0; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) if (/fire$/.test(bot.blockAt(new Vec3(c.x + dx, c.y + dy, c.z + dz))?.name ?? "")) return true;
    return false;
  };
  const onTick = (): void => {
    const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
    if (!e?.position) return;
    if (e.isInLava) w.lavaTicks++;
    w.lowest = Math.min(w.lowest, bot.health);
    const b = built();
    if (b < last) w.placed += last - b;
    last = b;
    if (!plank) return;
    const here = bot.blockAt(new Vec3(PLANK_1.x, PLANK_1.y, PLANK_1.z))?.name ?? "";
    if (here === "spruce_planks") wasPlank = true;
    const under = bot.blockAt(e.position.offset(0, -0.2, 0).floored())?.name ?? "";
    if (e.onGround && under === "spruce_planks") w.onPlank++;
    if (w.fireSeen === null && fireNear()) {
      w.fireSeen = Date.now() - t0;
      w.lines.push(`${ms()} [test] fire seen by the planks`);
    }
    if (wasPlank && w.plankBurned === null && here !== "spruce_planks") {
      w.plankBurned = Date.now() - t0;
      w.lines.push(`${ms()} [test] the plank at (751, 32, 856) gone: ${here || "?"}`);
    }
  };
  bot.on("physicsTick", onTick);
  w.stop = (): void => {
    bot.removeListener("physicsTick", onTick);
    for (const [e, f] of events) bot.removeListener(e as never, f as never);
  };
  return w;
}

const outcome = (r: { status: string; error?: { code?: string; message?: string } }): string => (r.status === "ok" ? "ok" : `${r.status}: ${r.error?.code ?? ""} ${r.error?.message ?? ""}`.slice(0, 420));

type Row = Record<string, unknown> & { died: boolean };
const rows = new Map<string, Row[]>();

async function repPlace(arm: string, n: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  setArm(arm);
  await lay("crust");
  await kit("crust");
  await toPlace(CRUST_AT, -90);
  await sleep(1000);
  const t0 = Date.now();
  const deathsBefore = deaths;
  const w = watch(t0, true);
  arena.body.reflexes.start();
  const programs: string[] = [];
  try {
    const one = await arena.body.runProgram("const p=await mc.place('spruce_planks',{x:751,y:32,z:856}); log(p); const b=mc.blockAt({x:750,y:32,z:856}); log('next block',b); return mc.observe();", { timeoutMs: 120000, standstill: true });
    programs.push(outcome(one));
    await sleep(2000);
    const two = await arena.body.runProgram("await mc.place('spruce_planks',{x:750,y:32,z:856}); log('placed second bridge block'); const r=await mc.goTo({x:751,y:33,z:855},{range:1,timeoutMs:90000}); log(r); return mc.observe();", { timeoutMs: 120000, standstill: true });
    programs.push(outcome(two));
    const watchEnd = Date.now() + WATCH_MS;
    while (Date.now() < watchEnd && deaths === deathsBefore) await sleep(250);
  } catch (error) {
    programs.push(`threw ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    w.stop();
  }
  const seconds = (Date.now() - t0) / 1000;
  await quiet();
  const p = bot.entity.position;
  const died = deaths !== deathsBefore;
  const planks = [PLANK_1, PLANK_2].map((c) => bot.blockAt(new Vec3(c.x, c.y, c.z))?.name ?? "?");
  const data: Row = {
    programs,
    seconds: r1(seconds),
    at: [r1(p.x), r1(p.y), r1(p.z)],
    planksNow: planks,
    onPlankTicks: w.onPlank,
    fireSeenS: w.fireSeen === null ? null : r1(w.fireSeen / 1000),
    plankBurnedS: w.plankBurned === null ? null : r1(w.plankBurned / 1000),
    lavaTicks: w.lavaTicks,
    lowest: r1(w.lowest),
    died,
    lines: w.lines.slice(0, 14)
  };
  console.log(`MEASURE ${TAG} place ${arm} ${n} ${JSON.stringify(data)}`);
  rows.set(`place ${arm}`, [...(rows.get(`place ${arm}`) ?? []), data]);
  if (died || bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

async function repWalk(arm: string, n: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  setArm(arm);
  await lay("walk");
  await kit("walk");
  await toPlace(SHORE, 0);
  forgetLavaBridgePause(bot);
  await sleep(1000);
  const t0 = Date.now();
  const deathsBefore = deaths;
  const w = watch(t0, false);
  arena.body.reflexes.start();
  let status = "";
  try {
    const r = await arena.body.runProgram(`const r = await mc.goTo({ x: ${PORTAL.x}, y: ${PORTAL.y}, z: ${PORTAL.z} }, { range: 3, timeoutMs: 240000 });\nreturn { position: r.position, distance: r.distance };`, { timeoutMs: 300000, standstill: true });
    status = outcome(r);
  } catch (error) {
    status = `threw ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    w.stop();
  }
  const seconds = (Date.now() - t0) / 1000;
  await sleep(500);
  await quiet();
  const p = bot.entity.position;
  const feet = p.floored();
  const floor = bot.blockAt(feet.offset(0, -1, 0));
  const under = bot.blockAt(feet.offset(0, -2, 0));
  const onCrust = !!floor && floor.boundingBox === "block" && under?.name === "lava";
  const died = deaths !== deathsBefore;
  const data: Row = {
    status,
    seconds: r1(seconds),
    at: [r1(p.x), r1(p.y), r1(p.z)],
    outOverSea: r1(p.z - SHORE.z),
    onCrust,
    floor: floor?.name ?? "?",
    netherrack: bot.inventory.items().filter((i) => i.name === "netherrack").reduce((s, i) => s + i.count, 0),
    placed: w.placed,
    legs: w.legs,
    bridges: w.bridges.filter((b) => /^(bridging|across|bridge given up|a lava gap|no way)/.test(b)).slice(0, 12),
    lavaTicks: w.lavaTicks,
    lowest: r1(w.lowest),
    died,
    lines: w.lines.filter((l) => /walk_leg|reaction_start|lava_escape|fall|standstill/.test(l)).slice(0, 12)
  };
  console.log(`MEASURE ${TAG} walk ${arm} ${n} ${JSON.stringify(data)}`);
  rows.set(`walk ${arm}`, [...(rows.get(`walk ${arm}`) ?? []), data]);
  if (died || bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

function summary(name: string): void {
  for (const arm of ARMS) {
    const list = rows.get(`${name} ${arm}`) ?? [];
    if (!list.length) continue;
    const died = list.filter((r) => r.died).length;
    if (name === "place") {
      const placed = list.filter((r) => /^ok/.test(String((r.programs as string[])[0] ?? ""))).length;
      const burned = list.filter((r) => r.plankBurnedS !== null).length;
      const lava = list.filter((r) => Number(r.lavaTicks) > 0).length;
      console.log(`SUMMARY ${TAG} place ${arm}: ${list.length} reps; the first plank placed ${placed}, a plank burned away ${burned}, in the lava ${lava}, died ${died}; lowest health ${list.map((r) => r.lowest).join(", ")}`);
    } else {
      const crust = list.filter((r) => r.onCrust).length;
      console.log(`SUMMARY ${TAG} walk ${arm}: ${list.length} reps; out over the sea ${list.map((r) => r.outOverSea).join(", ")}; ended on a crust over the lava ${crust}; netherrack left ${list.map((r) => r.netherrack).join(", ")}; died ${died}`);
    }
  }
}

for (const name of ["place", "walk"]) {
  if (!ONLY.includes(name)) continue;
  test(`20b ${name} (arms ${ARMS.join(", ")})`, { timeout: REPS * ARMS.length * 420000 + 120000 }, async () => {
    for (let n = 1; n <= REPS; n++) for (const arm of ARMS) await (name === "place" ? repPlace(arm, n) : repWalk(arm, n));
    summary(name);
  });
}
