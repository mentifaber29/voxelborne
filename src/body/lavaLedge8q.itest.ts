// Round 8q on the server (docs/phases/8q.md). z4h-s8 (2026-11-23, the line 05dbfd9, server 8) died 131.04 min in, in
// the Nether in full gear, calm (health 20, no mob near): mc.findFortress's straight-on walk along its leg west, through
// a tunnel of its own at y 46, stepped down to 45 and dropped 3 into the corner of a ledge at y 42 over a shaft down to
// the lava sea, and walked off that ledge: 10.8 down into the lava sea at y 31, 11 from its shore, dead in 5 s.
// The place is the fixture 8q-z4h-ledge, read from server 8's region file r.3.0.mca after the death (regionSite.ts),
// laid in place again in the Nether (the run's own tunnel and its 3-block pillar in it). The drills, each from a spot
// of the run with the run's kit and the walk the search made (walkWatching's rules: range 3, no lava bridge, no step
// under the search's floor, its dig and place costs, the passage cost of the open-space search), to the straight-on
// goal (1728, 45, 478); the reflexes off (none acted on the run's walk; with no program running the quiet chores, the
// junk thrown out, took the walk over):
//   - run: from (1744.5, 46, 478.5), where the bot stood in its tunnel before the step down, with the block the drop's
//     move broke in the run made again (1742, 46, 478), the stage of the search's walk the run was on (its staged goTo:
//     a GoalNear of 2 round a node of the whole way's plan; its fall record's path, complete, ends at 1739,43,479):
//     the plugin aims at a node with a block to break, and at every node after it, at its raw block corner (its
//     postProcessPath centres only the nodes before), and keeps a complete path as it is (a partial one it plans on
//     every tick, centred again once the dig is done);
//   - tunnel: the same start, the place as captured, the search's whole walk to its goal;
//   - round: from the top of its pillar (1752.3, 43, 478.5), where the search's round began the walk.
// And the second death of the class, z4b-s2 (2026-11-23, the line 05dbfd9, server 2, 238.16 min, 8 blaze rods and 7
// pearls carried): mc.goTo({x: 1006, z: -740}) in the Nether, its stage dug at (1002.5, 39, -695.5), walked to the next
// node's raw corner, stepped down 1 onto the corner of a block over a hole down to the lava sea and went on over the
// hole: 6.6 into the lava. The fixture 8q-z4b-ledge, read from server 2's r.1.-2.mca after the death, laid in place on
// this server's Nether (the same seed):
//   - run2: from (1002.5, 39, -694.5), where the run's walk stood before its last plan, the run's kit, the block its
//     step down broke made again (inferred: (1002, 40, -697), basalt), the plain goTo's stage the run was on
//     (GoalNear (1005, 40, -702) of 2: its complete plan is the run's path).
// Fire resistance is the test's net (no rule of the walk reads it). LEDGE8Q_REPS (default 3) sets the reps, LEDGE8Q a
// comma list of the drills (all by default), LEDGE8Q_LOG a directory for the per-tick samples (none by default).
// Needs a running server (MC_SERVER, under lockrun).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { ActionError } from "./errors";
import { SEARCH_DIG_COST, SEARCH_FLOOR, SEARCH_PLACE_COST } from "./fortressSearch";
import { inventoryCount } from "./items";
import { goTo, stopNavigation } from "./nav";
import { cellInfo } from "./sight";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const REPS = Number(process.env.LEDGE8Q_REPS ?? 3);
const ONLY = (process.env.LEDGE8Q ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const LOG_DIR = process.env.LEDGE8Q_LOG ?? "";
const SITE = "8q-z4h-ledge";
const SITE2 = "8q-z4b-ledge";

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

/** The search's straight-on goal from its round at (1752.3, 43, 478.5): 24 west along leg 7, at y 45 (LOWEST_VANTAGE + 9). */
const GOAL = { x: 1728, y: 45, z: 478 };
/** The stage the run's walk was on (stagedGoto: GoalNear of 2): its complete path from the tunnel ends at 1739,43,479, as the run's. */
const STAGE = { x: 1738, y: 43, z: 479 };
/** z4h-s8's place: feet below this, off the ledge (its top at y 42; the pit south of it has its floor at 41) into the shaft, open down to the lava sea at y 31. */
const FELL_Y = 39;
/** z4b-s2's place: feet below this, off the corner (its top at y 38) into the hole, open down to the lava sea at y 31. */
const FELL_Y2 = 35;
/** The ledge's corner (its block at y 41) and the shaft beside it, open from y 47 down to the lava sea at y 31. */
const CORNER = { x: 1742, y: 41, z: 478 };

type Kit = Array<[string, number]>;
/** The run's inventory at the fall (the state of 130.92 min; the armour worn and the shield in the off hand, below). */
const RUN_KIT: Kit = [
  ["cooked_chicken", 2], ["cobblestone", 64], ["crafting_table", 1], ["stone_pickaxe", 1], ["flint_and_steel", 1], ["cobblestone", 7], ["diamond", 2], ["stone_sword", 1], ["iron_sword", 1],
  ["netherrack", 64], ["netherrack", 13], ["oak_log", 6], ["coal", 15], ["raw_iron", 9], ["oak_door", 3], ["blackstone", 1], ["feather", 12], ["string", 3], ["white_wool", 2], ["cooked_beef", 2],
  ["gravel", 3], ["furnace", 1], ["cobbled_deepslate", 19], ["iron_pickaxe", 1], ["cooked_porkchop", 10], ["oak_planks", 2], ["stick", 3], ["bone", 12], ["arrow", 10], ["shield", 2],
  ["water_bucket", 1], ["iron_helmet", 1], ["oak_boat", 2], ["basalt", 2]
];
/** z4b-s2's inventory at its fall (the state of 238.02 min; iron armour worn, its helmet too, the shield in the off hand). */
const RUN2_KIT: Kit = [
  ["stone_pickaxe", 1], ["stone_pickaxe", 1], ["diamond_sword", 1], ["netherrack", 64], ["dark_oak_boat", 1], ["crafting_table", 1], ["netherrack", 64], ["netherrack", 64], ["netherrack", 64],
  ["netherrack", 64], ["basalt", 39], ["blackstone", 40], ["cobbled_deepslate", 5], ["warped_wart_block", 11], ["warped_nylium", 11], ["blaze_rod", 8], ["ender_pearl", 7], ["iron_sword", 1],
  ["cooked_porkchop", 3], ["shield", 2], ["dark_oak_boat", 1], ["water_bucket", 1], ["flint_and_steel", 1], ["coal", 4], ["furnace", 1], ["oak_door", 3], ["magma_cream", 3], ["dark_oak_log", 5],
  ["stick", 2], ["bone", 2], ["rotten_flesh", 2], ["arrow", 4], ["twisting_vines", 4], ["warped_roots", 4], ["flint", 7]
];

before(async () => {
  arena = await openArena("Ledge8q");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await unloadSite(nether, readSite(SITE2)).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

async function kit(items: Kit, helmet: string): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  const want = (name: string): number => items.filter(([i]) => i === name).reduce((sum, [, n]) => sum + n, 0);
  await eventually(() => inventoryCount(bot, "netherrack") >= want("netherrack") && inventoryCount(bot, "basalt") >= want("basalt"), "the kit", 10000);
  await arena.cmd(`item replace entity {bot} armor.head with minecraft:${helmet}`);
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  const held = bot.inventory.items().find((i) => i.name === "stone_pickaxe");
  if (held) await bot.equip(held, "hand").catch(() => undefined);
}

/** Blocks that fall when laid over air (the world's own hung as generated, never updated). */
const FALLS = /^minecraft:(gravel|sand|red_sand|[a-z_]+_concrete_powder)$/;

/**
 * The fixture's gravel hanging over air (x 1728 to 1732 over the lava sea's cavern, and (1740, 37..40, 479) under the
 * ledge over the shaft's south side): laid, it falls; in the run's world it hung. Each such stack set again as
 * netherrack (the same cells solid; a stand-in that does not fall), the cells under it to the fixture's own (air,
 * lava) again where the fallen gravel came to rest.
 */
async function hangTheGravel(site: ReturnType<typeof readSite>): Promise<number> {
  const K = site.kept;
  const W = K.x1 - K.x0 + 1;
  const D = K.z1 - K.z0 + 1;
  const cells = new Int32Array(W * (K.y1 - K.y0 + 1) * D).fill(-1);
  for (const [y, z, runs] of site.rows) for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) cells[((y - K.y0) * D + (z - K.z0)) * W + dx + k] = i;
  const state = (x: number, y: number, z: number): string | null => {
    if (x < K.x0 || x > K.x1 || y < K.y0 || y > K.y1 || z < K.z0 || z > K.z1) return null;
    const i = cells[((y - K.y0) * D + (z - K.z0)) * W + (x - K.x0)];
    return i < 0 ? null : site.palette[i];
  };
  const open = (s: string | null): boolean => s !== null && /minecraft:(air|cave_air|lava|water)/.test(s);
  let stacks = 0;
  for (let x = K.x0; x <= K.x1; x++) for (let z = K.z0; z <= K.z1; z++) for (let y = K.y0 + 1; y <= K.y1; y++) {
    if (!FALLS.test(state(x, y, z) ?? "") || !open(state(x, y - 1, z))) continue;
    stacks++;
    for (let up = y; FALLS.test(state(x, up, z) ?? ""); up++) await nether(`setblock ${x} ${up} ${z} minecraft:netherrack`);
    for (let down = y - 1; down >= K.y0 && open(state(x, down, z)); down--) await nether(`setblock ${x} ${down} ${z} ${state(x, down, z)}`);
  }
  return stacks;
}

type Cell = { x: number; y: number; z: number };
/** A run's place: its fixture, its kit, the game's yaw it faced (degrees), the cells checked at the client once laid. */
interface Place {
  site: string;
  fellY: number;
  kit: Kit;
  helmet: string;
  yaw: number;
  checks: Array<[number, number, number, RegExp]>;
}
const Z4H: Place = {
  site: SITE,
  fellY: FELL_Y,
  kit: RUN_KIT,
  helmet: "golden_helmet",
  yaw: 90,
  checks: [
    // The corner and the shaft beside it; the gravel under the ledge hung again (its stand-in), the shaft's south side under it open.
    [CORNER.x, CORNER.y, CORNER.z, /^blackstone$/],
    [CORNER.x - 1, CORNER.y, CORNER.z, /air$/],
    [1740, 40, 479, /^netherrack$/],
    ...[32, 33, 34, 35, 36].map((y) => [1740, y, 479, /air$/] as [number, number, number, RegExp])
  ]
};
const Z4B: Place = {
  site: SITE2,
  fellY: FELL_Y2,
  kit: RUN2_KIT,
  helmet: "iron_helmet",
  yaw: 180,
  checks: [
    [1003, 37, -697, /^basalt$/],
    [1004, 37, -698, /^basalt$/],
    ...[37, 36, 35, 34, 33, 32].map((y) => [1003, y, -698, /air$/] as [number, number, number, RegExp]),
    [1003, 31, -698, /^lava$/]
  ]
};

/** The block the drop's move broke in z4h-s8's run (inferred: the head cell over the drop, air in the capture; its netherrack was picked up after the dig). */
const DUG_BY_THE_DROP = { x: 1742, y: 46, z: 478, block: "netherrack" };
/**
 * The block the step down's move broke in z4b-s2's run (inferred: the diagonal's side cell over the head south of the
 * node it dug from, (1002, 40, -697); 15 ticks with no key, a basalt's dig with a stone pickaxe). With it the plan is the
 * run's (the diagonal down to (1003, 38, -697), its one block to break), and the plugin keeps its raw corners after the
 * dig: it plans again on a block's change within 1 across and 2 up or down of a node left (isPositionNearPath), and this
 * cell is 2.5 over the next nodes. Made again lower ((1002, 39, -697)) the dig re-planned the walk, centred; made again
 * as the move's other cells, the plan went south down a step and east instead.
 */
const DUG_BY_THE_STEP = { x: 1002, y: 40, z: -697, block: "basalt" };

/** The place as the run left it (with `restore` set again), the mobs gone, the bot at `at` facing as in the run with its kit, full health, fire resistance. */
async function setUp(place: Place, at: Cell, restore: Array<Cell & { block: string }> = []): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  stopNavigation(bot);
  bot.clearControlStates();
  const site = readSite(place.site);
  const K = site.kept;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
  await arena.cmd("effect give {bot} minecraft:slow_falling 30 0 true");
  await nether(`tp {bot} ${at.x} ${at.y + 0.2} ${at.z} ${place.yaw} 0`);
  const [cx, cy, cz] = place.checks[0];
  await eventually(() => String(bot.game.dimension).includes("nether") && !!bot.blockAt(new Vec3(cx, cy, cz)) && !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)), "the bot in the Nether, the place's chunks in", 30000);
  await laySite(nether, site);
  // The gravel laid over air falls (a falling block's entity, some ticks); then hung again as in the run's world.
  await sleep(2500);
  await hangTheGravel(site);
  for (const c of restore) await nether(`setblock ${c.x} ${c.y} ${c.z} minecraft:${c.block}`);
  await nether(`kill @e[type=!minecraft:player,x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 20},dz=${K.z1 - K.z0}]`);
  await nether(`tp {bot} ${at.x} ${at.y} ${at.z} ${place.yaw} 0`);
  await arena.cmd("effect clear {bot} minecraft:slow_falling");
  await eventually(() => Math.abs(bot.entity.position.x - at.x) < 0.1 && Math.abs(bot.entity.position.z - at.z) < 0.1 && Math.abs(bot.entity.position.y - at.y) < 0.01 && bot.entity.onGround, "at the start", 15000);
  await eventually(() => place.checks.every(([x, y, z, name]) => name.test(bot.blockAt(new Vec3(x, y, z))?.name ?? "")), "the place as in the run", 10000);
  for (const c of restore) await eventually(() => bot.blockAt(new Vec3(c.x, c.y, c.z))?.name === c.block, `the block at ${c.x},${c.y},${c.z} made again`, 10000);
  await kit(place.kit, place.helmet);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await arena.cmd("time set 13800");
  await sleep(1500);
}

interface Watch {
  lines: string[];
  lowest: number;
  lavaTicks: number;
  stop(): void;
}

/** Every tick: the feet, the yaw (degrees, the game's: 90 west), ground/air/lava and the keys; and the walk's events. */
function watch(t0: number): Watch {
  const bot = arena.bot;
  const w: Watch = { lines: [], lowest: bot.entity.position.y, lavaTicks: 0, stop: () => undefined };
  const ms = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  const keys = (): string => (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => bot.controlState[k]).map((k) => (k === "sneak" ? "c" : k[0])).join("") || "-";
  const onTick = (): void => {
    const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
    const p = e.position;
    w.lowest = Math.min(w.lowest, p.y);
    if (e.isInLava) w.lavaTicks++;
    const yaw = ((180 - (e.yaw * 180) / Math.PI) % 360 + 360) % 360;
    w.lines.push(`${ms()} ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} v ${e.velocity.x.toFixed(3)} ${e.velocity.z.toFixed(3)} yaw ${yaw.toFixed(0)} ${e.isInLava ? "l" : e.onGround ? "g" : "a"} ${keys()}`);
  };
  const said = (name: string) => (...a: unknown[]): void => {
    w.lines.push(`${ms()} [${name}] ${a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")}`);
  };
  const onPath = (...a: unknown[]): void => {
    const r = a[0] as { status: string; path: Array<{ x: number; y: number; z: number; toBreak?: unknown[]; toPlace?: unknown[] }> };
    const p = bot.entity.position;
    w.lines.push(`${ms()} [path_update] ${r.status} at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}: ${r.path.slice(0, 10).map((n) => `${n.x},${n.y},${n.z}${n.toBreak?.length ? ` b${n.toBreak.length}` : ""}${n.toPlace?.length ? ` p${n.toPlace.length}` : ""}`).join(" > ")}`);
  };
  const events: Array<[string, (...a: unknown[]) => void]> = [
    ["path_update", onPath],
    ...["path_reset", "path_stop", "goal_reached", "staged_walk", "recentre_kept", "step_held", "edge_hold", "onto_its_block", "walk_mode", "partial_walked"].map((n) => [n, said(n)] as [string, (...a: unknown[]) => void])
  ];
  bot.on("physicsTick", onTick);
  for (const [n, f] of events) bot.on(n as never, f as never);
  w.stop = () => {
    bot.removeListener("physicsTick", onTick);
    for (const [n, f] of events) bot.removeListener(n as never, f as never);
  };
  return w;
}

/** The walk the search made (fortressSearch.ts walkWatching): its step rules on the movements for the walk, then off. */
async function searchWalk(goal: { x: number; y: number; z: number }, range: number): Promise<{ ok: boolean; text: string }> {
  const bot = arena.bot;
  const steps = (bot.pathfinder.movements as unknown as { exclusionAreasStep: Array<(block: { position?: Vec3 }) => number> }).exclusionAreasStep;
  const floorY = Math.min(SEARCH_FLOOR, Math.floor(bot.entity.position.y) - 1);
  const noDeeper = (block: { position?: Vec3 }): number => (block.position && block.position.y < floorY ? 1e6 : 0);
  // The open-space search's passage cost (passageCost: rock on both sides along x or z, 1 a step).
  const full = (x: number, y: number, z: number): boolean => cellInfo(bot, x, y, z)?.full === true;
  const passage = (block: { position?: Vec3 }): number => {
    const p = block.position;
    if (!p) return 0;
    return (full(p.x + 1, p.y, p.z) && full(p.x - 1, p.y, p.z)) || (full(p.x, p.y, p.z + 1) && full(p.x, p.y, p.z - 1)) ? 1 : 0;
  };
  steps.push(noDeeper, passage);
  const movements = bot.pathfinder.movements as unknown as { digCost: number; placeCost: number };
  const digCost = movements.digCost;
  const placeCost = movements.placeCost;
  movements.digCost = Math.max(digCost, SEARCH_DIG_COST);
  movements.placeCost = Math.max(placeCost, SEARCH_PLACE_COST);
  try {
    const r = await goTo(arena.body.context(), goal, { range, timeoutMs: 30000, bridges: false, boatLowestY: floorY + 1 });
    return { ok: true, text: `ok ${JSON.stringify(r).slice(0, 200)}` };
  } catch (e) {
    return { ok: false, text: `error ${e instanceof ActionError ? `${e.code}: ` : ""}${e instanceof Error ? e.message.slice(0, 300) : String(e)}` };
  } finally {
    for (const f of [noDeeper, passage]) {
      const k = steps.indexOf(f);
      if (k >= 0) steps.splice(k, 1);
    }
    movements.digCost = digCost;
    movements.placeCost = placeCost;
  }
}

/** A plain goTo as the model's mc.goTo makes it (the walk's own rules), to `goal` within `range`. */
async function plainWalk(goal: Cell, range: number): Promise<{ ok: boolean; text: string }> {
  try {
    const r = await goTo(arena.body.context(), goal, { range, timeoutMs: 30000 });
    return { ok: true, text: `ok ${JSON.stringify(r).slice(0, 200)}` };
  } catch (e) {
    return { ok: false, text: `error ${e instanceof ActionError ? `${e.code}: ` : ""}${e instanceof Error ? e.message.slice(0, 300) : String(e)}` };
  }
}

/** z4b-s2's stage (its plain goTo staged, GoalNear of 2): its complete plan from (1002.5, 39, -694.5) is the run's path, ending at 1005,40,-700. */
const STAGE2 = { x: 1005, y: 40, z: -702 };

const DRILLS: Array<{ name: string; run: string; label: string; place: Place; at: Cell; goal: Cell; range: number; walk: "search" | "plain"; restore?: Array<Cell & { block: string }> }> = [
  { name: "run", run: "z4h-s8's walk west", label: "from its tunnel at (1744.5, 46, 478.5), its stage's goal, the drop's dig made again (the plugin's raw corners after it)", place: Z4H, at: { x: 1744.5, y: 46, z: 478.5 }, goal: STAGE, range: 2, walk: "search", restore: [DUG_BY_THE_DROP] },
  { name: "tunnel", run: "z4h-s8's walk west", label: "from its tunnel at (1744.5, 46, 478.5), before the step down", place: Z4H, at: { x: 1744.5, y: 46, z: 478.5 }, goal: GOAL, range: 3, walk: "search" },
  { name: "round", run: "z4h-s8's walk west", label: "from the top of its pillar at (1752.3, 43, 478.5), the round's spot", place: Z4H, at: { x: 1752.3, y: 43, z: 478.5 }, goal: GOAL, range: 3, walk: "search" },
  { name: "run2", run: "z4b-s2's goTo south", label: "from (1002.5, 39, -694.5), its stage's goal, the step down's dig made again (the plugin's raw corners after it)", place: Z4B, at: { x: 1002.5, y: 39, z: -694.5 }, goal: STAGE2, range: 2, walk: "plain", restore: [DUG_BY_THE_STEP] }
];

for (const drill of DRILLS) {
  test(`${drill.run} ${drill.label}: never off the ledge into the lava sea`, { skip: !want(drill.name) }, async (t: TestContext) => {
    const bot = arena.bot;
    const results: Array<{ lowest: number; lava: number; text: string; at: string; there: boolean; fallen: boolean }> = [];
    for (let rep = 0; rep < REPS; rep++) {
      await setUp(drill.place, drill.at, drill.restore);
      const walk = (): Promise<{ ok: boolean; text: string }> => (drill.walk === "search" ? searchWalk(drill.goal, drill.range) : plainWalk(drill.goal, drill.range));
      const t0 = Date.now();
      const w = watch(t0);
      const first = await walk();
      await sleep(1000);
      // Not at the goal and not fallen: the search's next walk from where this one ended (walkWatching takes the
      // walk's "unreachable", "stuck", "timeout" or "failed" and goes on with a round from there), to the same goal.
      const far = (): boolean => Math.hypot(bot.entity.position.x - drill.goal.x - 0.5, bot.entity.position.z - drill.goal.z - 0.5) > drill.range + 1;
      const fellY = drill.place.fellY;
      const fallen = (): boolean => w.lavaTicks > 0 || w.lowest < fellY;
      let outcome = first;
      if (!first.ok && far() && !fallen()) {
        const next = await walk();
        await sleep(1000);
        outcome = { ok: next.ok, text: `${first.text}; then ${next.text}` };
      }
      w.stop();
      const p = bot.entity.position;
      const at = `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`;
      results.push({ lowest: w.lowest, lava: w.lavaTicks, text: outcome.text, at, there: !far(), fallen: fallen() });
      if (LOG_DIR) {
        fs.mkdirSync(LOG_DIR, { recursive: true });
        fs.writeFileSync(path.join(LOG_DIR, `${drill.name}-${rep + 1}.txt`), `${outcome.text}\nat ${at}, lowest ${w.lowest.toFixed(2)}, lava ticks ${w.lavaTicks}\n${w.lines.join("\n")}\n`);
      }
      // The ticks round the first one under the place's fall line, or the last ones.
      const off = w.lines.findIndex((l) => /^\S+ \S+ (\S+)/.test(l) && Number(l.split(" ")[2]) < fellY);
      const shown = off >= 0 ? w.lines.slice(Math.max(0, off - 30), off + 3) : w.lines.slice(-12);
      t.diagnostic(`rep ${rep + 1}: ${outcome.text}; at ${at}, lowest ${w.lowest.toFixed(2)}, lava ticks ${w.lavaTicks}`);
      if (off >= 0) t.diagnostic(`rep ${rep + 1} ticks: ${shown.join(" | ")}`);
      if (fallen()) {
        // Out of the lava sea for the next rep.
        await nether(`tp {bot} ${drill.at.x} ${drill.at.y} ${drill.at.z} ${drill.place.yaw} 0`);
        await sleep(1000);
      }
    }
    const fell = results.filter((r) => r.fallen).length;
    t.diagnostic(`${drill.name}: ${fell} of ${results.length} fell off the ledge or touched the lava`);
    assert.equal(fell, 0, `fell into the lava sea ${fell} of ${results.length}: ${results.map((r) => `lowest ${r.lowest.toFixed(1)} lava ${r.lava} (${r.text.slice(0, 80)})`).join("; ")}`);
    // The run's stage: and on, at its goal after the walk or the next one (the search's).
    const short = drill.name.startsWith("run") ? results.filter((r) => !r.there) : [];
    assert.equal(short.length, 0, `short of the goal: ${short.map((r) => `at ${r.at} (${r.text.slice(0, 160)})`).join("; ")}`);
  });
}
