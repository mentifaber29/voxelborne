// Round 20b2 on the server (docs/phases/20b2.md), the owner's answers of 2026-12-04 to 20b's questions. The arms
// (RACK20B2_ARMS, default "line,fix", alternating a rep each): "line" the round's knobs off (netherrackGather.ts netherrackKnobs
// gather and wayRound, flammableFloor.ts flammableFloorKnobs nearby and walls: the tree df99d259), "fix" on. Cases (RACK20B2, a
// comma list; RACK20B2_REPS the reps of each arm, default 4):
//   rack     z19b-s2 (main of the 19 series, server 2) at 165.3 min in the Nether: its walk back to its portal,
//            mc.goTo({x:-999,y:63,z:-2133},{range:5,timeoutMs:180000}), ended at (-974.9, 49, -2193.9) after 155 s: "no
//            straight leg: south: a lava bridge of 25 south from (-976, 49, -2195) (its far shore beyond 25) wanted, and the
//            blocks to bridge with are out (7 carried, 8 kept in reserve): mine more ...; west: ... of 6 ...", the plan with
//            bridges refused "7 blocks to bridge with, 16 wanted" for a bridge of 2. The model then mined netherrack twice
//            (mc.collect 24 within 32, 24 within 24: 39 carried after 46 s of programs) and its next goTo took the bridge of 2.
//            The place: the fixture 20b2-z19b-s2-rack (dumpSite.ts on server 2's own Nether, never visited there: the place as
//            the world generates it, the seed is the pool's; against the offline copy of world.z19b-s2-death's r.-2.-5 it
//            differs in 385 of 323k cells, all the run's own: its portal at the goal, a stair it dug, lava that ran after it),
//            the run's portal frame laid (obsidian; its portal blocks left air, no walk ends in the overworld), laid in place
//            in the test server's Nether (crust20b's layDiff) before every rep. The bot at (-974.5, 49, -2193.5) with the run's
//            kit of 165.31 min (7 cobblestone, 4 blackstone, 1 netherrack, an iron and two stone pickaxes; 2 slots free),
//            vanilla perception, the reflexes on, no mobs; the run's program, 240 s, once more after a reflex cut it (the
//            model's same call again), not after its own end. The planner's think time RACK20B2_THINK_MS (default 2000): the
//            run's plans ran out of time there (every error of its walk "plan: timeout", its event loop at p99 96 ms), the
//            test's own in 10 s found a way dug through the netherrack (the try with 10 s: no leg, no blocks out, either arm),
//            so the test plans as short as the run did. The place does not settle in 21 of its cells after the first walk
//            over it: gravel the world generated floating falls when set again, and lava it generated held runs once a
//            block beside it is touched (layDiff's passes say so); those cells stay as the first walk left them.
//            Measured: the outcomes and their words, the seconds, the goal's distance at the end, a lava bridge crossed,
//            reached, the netherrack gathered and carried, the blocks placed, the legs said, the lowest health, died.
//   walls-*  the walls (reflexes.ts bunker, the break-off's: wallsFirst) in the sky arena with lava beside: a pool of 10
//            at the floor's level 2 east of the bot ((2..3, -1, -2..2), stone under it), the bot in the middle, bare, health
//            full; then RACK20B2_WATCH_S (default 60) s with the reflexes off, the walls standing as they would round a bot
//            waiting out a mob (RACK20B2_REFLEXES=on: the reflexes on in the watch, as in a run, their reactions recorded),
//            the random tick speed RACK20B2_TICKS (default 3, the game's; the try with 30 lit the planks in 1.3 s and burned
//            6 to 7 of 9 cells in either arm; restored after). Kits: walls-mixed 32 oak planks
//            and 32 cobblestone (the line takes the cobblestone everywhere: line and fix alike), walls-few 32 oak planks and 3
//            cobblestone, walls-planks 32 oak planks only (a wall of planks before none: both arms wall), walls-crimson 16
//            spruce and 16 crimson planks. Measured: each wall cell's block, which of them lava sets alight (flammableFloor.ts
//            lavaThatIgnites before the walls), fire seen beside the walls, wall cells burned away, the bot on fire, the
//            lowest health, the walls' text.
//   nearby   mc.placeNearby('oak_planks') with 16 oak planks only, the pool on three sides (east as the walls', and north and
//            south 2 off: (-1..1, -1, +-2..3)), then the watch: where the plank went, whether lava sets it alight there (every
//            cell beside the bot is lit then; the try with the east pool only: both arms set the plank west, unlit), fire
//            beside it, burned away.
// One MEASURE line a rep, a SUMMARY line an arm and case at the end. Not asserted (a measurement).
// Run (server 2): RACK20B2=rack MC_SERVER=2 npx tsx tools/coordinator/lockrun.ts 2 "20b2 rack" --limit 60 --
//   npx tsx --test --test-concurrency=1 --test-force-exit src/body/netherrack20b2.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { flammableFloorKnobs, lavaThatIgnites } from "./flammableFloor";
import { forgetLavaBridgePause } from "./lavaBridge";
import { stopNavigation } from "./nav";
import { netherrackKnobs } from "./netherrackGather";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { bunker } from "./reflexes";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { mapSite } from "./testing/fall12s";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { readSite, unloadSite } from "./testing/siteFixture";
import { onFire } from "./threats";
import { walledCells } from "./breakOff";

const ONLY = (process.env.RACK20B2 ?? "rack").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.RACK20B2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.RACK20B2_REPS ?? 4);
const WATCH_MS = Number(process.env.RACK20B2_WATCH_S ?? 60) * 1000;
const TICKS = Number(process.env.RACK20B2_TICKS ?? 3);
const THINK_MS = Number(process.env.RACK20B2_THINK_MS ?? 2000);
/** RACK20B2_REFLEXES=on: the reflexes on in the walls' watch (out of the fire as a run's bot would be). */
const WATCH_REFLEXES = process.env.RACK20B2_REFLEXES === "on";
const TAG = "rack20b2";

let arena: Arena;
let deaths = 0;
const h = arenaHelpers(() => arena);
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

function setArm(arm: string): void {
  const on = arm !== "line";
  netherrackKnobs.gather = on;
  netherrackKnobs.wayRound = on;
  flammableFloorKnobs.nearby = on;
  flammableFloorKnobs.walls = on;
}

/** z19b-s2's portal at its goal (the offline copy of its death world): the frame, its inside left air. */
const PORTAL_FRAME: Array<[number, number, number]> = [
  [-1001, 62, -2133], [-1000, 62, -2133], [-999, 62, -2133], [-998, 62, -2133],
  [-1001, 63, -2133], [-998, 63, -2133], [-1001, 64, -2133], [-998, 64, -2133], [-1001, 65, -2133], [-998, 65, -2133],
  [-1001, 66, -2133], [-1000, 66, -2133], [-999, 66, -2133], [-998, 66, -2133]
];
const FRAME = new Set(PORTAL_FRAME.map(([x, y, z]) => `${x},${y},${z}`));
let rackSite: SiteFixture | null = null;
const rackSiteOf = (): SiteFixture => (rackSite ??= mapSite(readSite("20b2-z19b-s2-rack"), "20b2-z19b-s2-rack-portal", (p, s) => (FRAME.has(`${p.x},${p.y},${p.z}`) ? "minecraft:obsidian" : s)));
/** Where z19b-s2's walk ended (165.31 min, (-974.9, 49, -2193.9)), the middle of its cell. */
const START = { x: -974.5, y: 49, z: -2193.5 };
const GOAL = { x: -999, y: 63, z: -2133 };

let ticksWas: string | null = null;

before(async () => {
  arena = await openArena("Rack20b2");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  if (ONLY.some((c) => c.startsWith("walls") || c === "nearby")) {
    ticksWas = (await arena.cmd("gamerule random_tick_speed")).match(/(\d+)\s*$/)?.[1] ?? null;
    console.log(`${TAG}: random_tick_speed was ${ticksWas}, set to ${TICKS}`);
  }
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  setArm("fix");
  if (ticksWas !== null) await arena?.cmd(`gamerule random_tick_speed ${ticksWas}`).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  if (rackSite) await unloadSite((c) => nether(c), rackSite).catch(() => undefined);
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

function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);

let lastDiff: string[] = [];
/** The fixture's cells the client sees otherwise, set (solids first, liquids last); fire is set to the fixture's too (crust20b's). */
async function layDiff(site: SiteFixture): Promise<number> {
  lastDiff = [];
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
        if (lastDiff.length < 12) lastDiff.push(`${x},${y},${z} ${have} -> ${want}`);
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
/** The place laid as the fixture has it (the bot on the Nether's roof over it meanwhile), the mobs and items round it killed. */
async function lay(site: SiteFixture): Promise<void> {
  const bot = arena.bot;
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
  console.log(`${TAG}: laid ${site.name} (passes ${passes.join(", ")})${passes[passes.length - 1] > 0 ? `; left: ${lastDiff.join("; ")}` : ""}`);
  laidOnce = true;
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")}`);
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 64},y=${K.y0 - 16},z=${K.z0 - 64},dx=${K.x1 - K.x0 + 128},dy=${K.y1 - K.y0 + 64},dz=${K.z1 - K.z0 + 128}]`).catch(() => undefined);
}

const worn = (item: string, dur: number): string => {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - dur)))}]`;
};

/** z19b-s2's kit at 165.31 min (its state record; worn as its equipment record at 161.6 min; the pickaxes' wear not traced: half). */
async function rackKit(): Promise<void> {
  const bot = arena.bot;
  bot.closeWindow(bot.currentWindow ?? bot.inventory);
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000).catch(() => undefined);
  for (const [slot, item, dur] of [["head", "golden_helmet", 1], ["chest", "iron_chestplate", 0.53], ["legs", "iron_leggings", 0.5], ["feet", "iron_boots", 0.43]] as Array<[string, string, number]>) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, dur)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.61)}`);
  const hotbar: Array<[string, number, number?]> = [["iron_sword", 1, 0.5], ["iron_pickaxe", 1, 0.5], ["cobblestone", 7], ["stone_pickaxe", 1, 0.5], ["stone_pickaxe", 1, 0.5], ["cooked_beef", 5], ["cooked_porkchop", 7], ["water_bucket", 1], ["blackstone", 4]];
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, dur] = hotbar[i];
    await arena.cmd(`item replace entity {bot} hotbar.${i} with ${dur === undefined ? `minecraft:${item}` : worn(item, dur)} ${n}`);
  }
  const rest: Array<[string, number]> = [["iron_chestplate", 1], ["iron_helmet", 1], ["feather", 15], ["acacia_door", 3], ["acacia_log", 4], ["coal", 8], ["oak_log", 3], ["crafting_table", 1], ["blaze_rod", 4], ["iron_ingot", 10], ["shield", 2], ["bone", 11], ["raw_iron", 6], ["gravel", 15], ["bow", 1], ["arrow", 25], ["raw_gold", 1], ["ender_pearl", 2], ["magma_cream", 1], ["acacia_boat", 2], ["stick", 2], ["furnace", 1], ["netherrack", 1]];
  for (const [item, n] of rest) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "netherrack"), "the run's kit", 10000);
  await readyShield(bot).catch(() => false);
  bot.setQuickBarSlot(0);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 3 true");
  await eventually(() => bot.health >= 20, "health full", 8000);
}

async function toPlace(p: Vec3Like, yaw: number): Promise<void> {
  const bot = arena.bot;
  await nether(`tp {bot} ${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
  await eventually(() => bot.entity.onGround, "on its floor", 10000);
}

const BUILD = new Set(["cobblestone", "netherrack", "cobbled_deepslate", "blackstone", "stone", "dirt"]);
const built = (): number => arena.bot.inventory.items().filter((i) => BUILD.has(i.name)).reduce((n, i) => n + i.count, 0);
const count = (name: string): number => arena.bot.inventory.items().filter((i) => i.name === name).reduce((n, i) => n + i.count, 0);
const outcome = (r: { status: string; error?: { code?: string; message?: string } }): string => (r.status === "ok" ? "ok" : `${r.status}: ${r.error?.code ?? ""} ${r.error?.message ?? ""}`.slice(0, 900));

type Row = Record<string, unknown> & { died: boolean };
const rows = new Map<string, Row[]>();
const keep = (key: string, data: Row): void => {
  rows.set(key, [...(rows.get(key) ?? []), data]);
};

async function repRack(arm: string, n: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  setPerception(bot, VANILLA);
  setArm(arm);
  await lay(rackSiteOf());
  await rackKit();
  await toPlace(START, 180);
  forgetLavaBridgePause(bot);
  await sleep(1000);
  const t0 = Date.now();
  const deathsBefore = deaths;
  const lines: string[] = [];
  const legs: string[] = [];
  const gathers: string[] = [];
  let lowest = bot.health;
  let lavaTicks = 0;
  let placed = 0;
  let last = built();
  const ms = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const said = (event: string) => (...a: unknown[]): void => {
    const text = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x)?.slice(0, 220) ?? "")).join(" ").slice(0, 500);
    const p = bot.entity?.position;
    lines.push(`${ms()} ${p ? `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}` : "?"} [${event}] ${text}`);
    if (event === "walk_leg") legs.push(`${ms()} ${text.slice(0, 300)}`);
    if (event === "netherrack_gather") gathers.push(`${ms()} ${text}`);
  };
  const events = ["walk_leg", "lava_bridge", "netherrack_gather", "reaction_start", "reaction_end", "fall", "lava_escape", "standstill", "lava_guard"].map((e) => [e, said(e)] as const);
  for (const [e, f] of events) bot.on(e as never, f as never);
  const onTick = (): void => {
    const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
    if (!e?.position) return;
    if (e.isInLava) lavaTicks++;
    lowest = Math.min(lowest, bot.health);
    const b = built();
    if (b < last) placed += last - b;
    last = b;
  };
  bot.on("physicsTick", onTick);
  arena.body.reflexes.start();
  const statuses: string[] = [];
  bot.pathfinder.thinkTimeout = THINK_MS;
  try {
    // The run's program; once more after a reflex cut it (the model's "the same call again": z19b-s2's goTo after its
    // gather was cut by off_magma at 167.2 min), not after its own end (the line's blocks out: the model mined then).
    for (let k = 0; k < 2; k++) {
      const r = await arena.body.runProgram(`const r=await mc.goTo({x:${GOAL.x},y:${GOAL.y},z:${GOAL.z}},{range:5,timeoutMs:180000}); log(r); return mc.observe().position;`, { timeoutMs: 240000, standstill: true });
      statuses.push(outcome(r));
      if (r.status !== "interrupted" || deaths !== deathsBefore) break;
      await sleep(1500);
    }
  } catch (error) {
    statuses.push(`threw ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    bot.pathfinder.thinkTimeout = 10000;
    bot.removeListener("physicsTick", onTick);
    for (const [e, f] of events) bot.removeListener(e as never, f as never);
  }
  const seconds = (Date.now() - t0) / 1000;
  await sleep(500);
  await quiet();
  const p = bot.entity.position;
  const died = deaths !== deathsBefore;
  const toGoal = p.distanceTo(new Vec3(GOAL.x + 0.5, GOAL.y, GOAL.z + 0.5));
  const data: Row = {
    statuses,
    seconds: r1(seconds),
    at: [r1(p.x), r1(p.y), r1(p.z)],
    toGoal: r1(toGoal),
    reached: toGoal <= 6.5,
    crossed: lines.some((l) => /\[lava_bridge\] across:/.test(l)),
    gathers,
    netherrack: count("netherrack"),
    cobblestone: count("cobblestone"),
    placed,
    legs,
    lavaTicks,
    lowest: r1(lowest),
    died,
    lines: lines.filter((l) => /lava_bridge|reaction_start|lava_escape|fall|standstill/.test(l)).slice(0, 18)
  };
  console.log(`MEASURE ${TAG} rack ${arm} ${n} ${JSON.stringify(data)}`);
  keep(`rack ${arm}`, data);
  if (died || bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The pool beside the bot in the arena: lava at the floor's level 2 and 3 east, 2 either side, stone under it. */
const POOL: Box = [[2, -1, -2], [3, -1, 2]];
/** For placeNearby: the pool on three sides (east, and north and south 2 off). */
const POOL_U: Box[] = [POOL, [[-1, -1, 2], [1, -1, 3]], [[-1, -1, -3], [1, -1, -2]]];
type Box = [[number, number, number], [number, number, number]];
/** The walls' cells round the bot at (0, 0, 0): its four sides at the feet and the head, and the roof. */
const WALL_CELLS: Array<[number, number, number]> = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [1, 1, 0], [-1, 1, 0], [0, 1, 1], [0, 1, -1], [0, 2, 0]];
const KITS: Record<string, Array<[string, number]>> = {
  "walls-mixed": [["oak_planks", 32], ["cobblestone", 32]],
  "walls-few": [["oak_planks", 32], ["cobblestone", 3]],
  "walls-planks": [["oak_planks", 32]],
  "walls-crimson": [["spruce_planks", 16], ["crimson_planks", 16]],
  nearby: [["oak_planks", 16]]
};

async function arenaPool(kit: Array<[string, number]>, pools: Box[] = [POOL]): Promise<void> {
  const bot = arena.bot;
  await quiet();
  setPerception(bot, OPEN);
  if (!String(bot.game.dimension).includes("overworld")) {
    await arena.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5");
    await eventually(() => String(bot.game.dimension).includes("overworld"), "back in the overworld", 30000);
  }
  await arena.reset();
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  for (const [lo, hi] of pools) {
    await h.fill(arena.at(lo[0], lo[1] - 1, lo[2]), arena.at(hi[0], hi[1] - 1, hi[2]), "stone");
    await h.fill(arena.at(...lo), arena.at(...hi), "lava");
  }
  await eventually(() => bot.blockAt(new Vec3(arena.at(2, -1, 0).x, arena.at(2, -1, 0).y, arena.at(2, -1, 0).z))?.name === "lava", "the pool", 8000);
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000).catch(() => undefined);
  for (const [item, n] of kit) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => kit.every(([item, n]) => count(item) === n), "the kit", 8000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "health full", 8000);
  await sleep(500);
}

const cellAt = (c: [number, number, number]): Vec3 => {
  const p = arena.at(...c);
  return new Vec3(p.x, p.y, p.z);
};
const nameAt = (c: [number, number, number]): string => arena.bot.blockAt(cellAt(c))?.name ?? "?";
const BURNING = /(oak|spruce|birch)_planks$/;

/** The watch after the walls or the plank: fire beside `cells`, cells whose block burned away, the bot on fire, its lowest health. */
async function watchFire(cells: Array<[number, number, number]>): Promise<{ fireSeenS: number | null; burned: string[]; onFireTicks: number; lowest: number }> {
  const bot = arena.bot;
  const t0 = Date.now();
  const had = new Map(cells.map((c) => [c.join(","), nameAt(c)]));
  let fireSeen: number | null = null;
  let onFireTicks = 0;
  let lowest = bot.health;
  const burned = new Set<string>();
  const deathsBefore = deaths;
  while (Date.now() - t0 < WATCH_MS && deaths === deathsBefore) {
    for (const c of cells) {
      const now = nameAt(c);
      if (BURNING.test(had.get(c.join(",")) ?? "") && !BURNING.test(now)) burned.add(`${c.join(",")} ${had.get(c.join(","))} -> ${now}`);
      if (fireSeen === null) {
        for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
          if (/fire$/.test(nameAt([c[0] + dx, c[1] + dy, c[2] + dz]))) fireSeen = Date.now() - t0;
        }
      }
    }
    if (bot.entity && onFire(bot.entity)) onFireTicks++;
    lowest = Math.min(lowest, bot.health);
    await sleep(250);
  }
  return { fireSeenS: fireSeen === null ? null : r1(fireSeen / 1000), burned: [...burned], onFireTicks, lowest: r1(lowest) };
}

async function repWalls(name: string, arm: string, n: number): Promise<void> {
  const bot = arena.bot;
  setArm(arm);
  await arenaPool(KITS[name]);
  await arena.cmd(`gamerule random_tick_speed ${TICKS}`);
  const lit = WALL_CELLS.filter((c) => lavaThatIgnites((p) => bot.blockAt(p), cellAt(c)) !== null).map((c) => c.join(","));
  const deathsBefore = deaths;
  const text = await bunker(arena.body.context(AbortSignal.timeout(40000)), { wallsFirst: true }).catch((error: unknown) => `ended: ${error instanceof Error ? error.message : String(error)}`);
  const walls = Object.fromEntries(WALL_CELLS.map((c) => [c.join(","), nameAt(c)]));
  const litBurning = WALL_CELLS.filter((c) => lit.includes(c.join(",")) && BURNING.test(nameAt(c))).length;
  const cursor = arena.body.events.cursor();
  if (WATCH_REFLEXES) arena.body.reflexes.start();
  const watched = await watchFire(WALL_CELLS);
  const reactions = WATCH_REFLEXES ? arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${String(e.detail).slice(0, 160)}`] : [])) : [];
  await quiet();
  await arena.cmd("gamerule random_tick_speed 3");
  const data: Row = {
    text: String(text).slice(0, 300),
    lit,
    walls,
    litBurning,
    open: WALL_CELLS.filter((c) => !/planks|cobblestone/.test(walls[c.join(",")] ?? "")).length,
    ...watched,
    ...(WATCH_REFLEXES ? { reactions: reactions.slice(0, 6) } : {}),
    died: deaths !== deathsBefore
  };
  console.log(`MEASURE ${TAG} ${name} ${arm} ${n} ${JSON.stringify(data)}`);
  keep(`${name} ${arm}`, data);
  if (data.died || bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

async function repNearby(arm: string, n: number): Promise<void> {
  const bot = arena.bot;
  setArm(arm);
  await arenaPool(KITS.nearby, POOL_U);
  await arena.cmd(`gamerule random_tick_speed ${TICKS}`);
  const before = new Map<string, string>();
  const around: Array<[number, number, number]> = [];
  for (let dx = -3; dx <= 3; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -3; dz <= 3; dz++) {
    around.push([dx, dy, dz]);
    before.set(`${dx},${dy},${dz}`, nameAt([dx, dy, dz]));
  }
  const deathsBefore = deaths;
  const r = await arena.body.runProgram("return await mc.placeNearby('oak_planks');", { timeoutMs: 30000 });
  const at = around.find((c) => nameAt(c) === "oak_planks" && before.get(c.join(",")) !== "oak_planks") ?? null;
  const lit = at ? lavaThatIgnites((p) => bot.blockAt(p), cellAt(at)) !== null : null;
  const watched = await watchFire(at ? [at] : []);
  await arena.cmd("gamerule random_tick_speed 3");
  const data: Row = { status: outcome(r), at, lit, ...watched, died: deaths !== deathsBefore };
  console.log(`MEASURE ${TAG} nearby ${arm} ${n} ${JSON.stringify(data)}`);
  keep(`nearby ${arm}`, data);
}

function summary(name: string): void {
  for (const arm of ARMS) {
    const list = rows.get(`${name} ${arm}`) ?? [];
    if (!list.length) continue;
    const died = list.filter((r) => r.died).length;
    if (name === "rack") {
      console.log(`SUMMARY ${TAG} rack ${arm}: ${list.length} reps; a lava bridge crossed ${list.filter((r) => r.crossed).length}; reached ${list.filter((r) => r.reached).length}; to the goal ${list.map((r) => r.toGoal).join(", ")}; gathered ${list.map((r) => (r.gathers as string[]).length).join(", ")}; netherrack after ${list.map((r) => r.netherrack).join(", ")}; placed ${list.map((r) => r.placed).join(", ")}; seconds ${list.map((r) => r.seconds).join(", ")}; died ${died}`);
    } else if (name === "nearby") {
      console.log(`SUMMARY ${TAG} nearby ${arm}: ${list.length} reps; placed at a lit spot ${list.filter((r) => r.lit === true).length}, elsewhere ${list.filter((r) => r.lit === false).length}, none ${list.filter((r) => r.at === null).length}; fire seen ${list.filter((r) => r.fireSeenS !== null).length}; burned ${list.filter((r) => (r.burned as string[]).length > 0).length}; died ${died}`);
    } else {
      console.log(`SUMMARY ${TAG} ${name} ${arm}: ${list.length} reps; lit wall cells of planks ${list.map((r) => r.litBurning).join(", ")}; open after ${list.map((r) => r.open).join(", ")}; fire seen ${list.filter((r) => r.fireSeenS !== null).length}; cells burned ${list.map((r) => (r.burned as string[]).length).join(", ")}; on fire ${list.filter((r) => Number(r.onFireTicks) > 0).length}; lowest ${list.map((r) => r.lowest).join(", ")}; died ${died}`);
    }
  }
}

for (const name of ["rack", "walls-mixed", "walls-few", "walls-planks", "walls-crimson", "nearby"]) {
  if (!ONLY.includes(name)) continue;
  test(`20b2 ${name} (arms ${ARMS.join(", ")})`, { timeout: REPS * ARMS.length * 420000 + 120000 }, async () => {
    for (let n = 1; n <= REPS; n++) for (const arm of ARMS) await (name === "rack" ? repRack(arm, n) : name === "nearby" ? repNearby(arm, n) : repWalls(name, arm, n));
    summary(name);
  });
}
