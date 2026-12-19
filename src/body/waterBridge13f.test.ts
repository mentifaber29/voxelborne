// 13f: open water swum, never bridged (waterBridge.ts), offline: mineflayer-pathfinder's own A* over rivers built in memory
// and over z12c-s7's river (the fixture 13f-z12c-s7-river, read on server 1 from the same seed), the line's movements in
// water (nav.ts's parkour rule, 8k's surface rule, 10j's blocks to build with) with blocks carried, with and without 13f's
// rule; the pure parts (waterUnder, bridgeOverWater, drownedSwimCostAt); the rule's reach (the overworld, the exemption).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { holdsWater } from "./breathing";
import { bridgeOverDropCost, keepOffLavaAndFire } from "./nav";
import { keepWalksAtTheSurface } from "./surfaceWalk";
import { readSite } from "./testing/siteFixture";
import { siteWorld } from "./testing/siteWorld";
import { stepToPlace, TALL_STEP_PENALTY } from "./swim";
import { plainScaffolding, replaceLikeAPlayer } from "./walkOn";
import { bridgeOverWater, DROWNED_KEEP, DROWNED_SWIM_COST, drownedSwimCostAt, OPEN_WATER_DEPTH, OPEN_WATER_NEAR, swimOverBridges, waterBridgeRule, waterUnder } from "./waterBridge";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("prismarine-registry")("1.21.11");
const BlockFor = require("prismarine-block")(registry) as { fromString(s: string, biome: number): Block };
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): Planned };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
/* eslint-enable @typescript-eslint/no-require-imports */

type BlockAt = (p: Vec3) => Block | null;
type Node = Vec3 & { toBreak: unknown[]; toPlace: unknown[]; parkour?: boolean };
type Planned = { status: string; cost: number; path: Node[] };
type Vec3Like = { x: number; y: number; z: number };

const states = new Map<string, Block>();
function block(state: string, p: Vec3Like): Block {
  let b = states.get(state);
  if (!b) {
    b = BlockFor.fromString(state.includes(":") ? state : `minecraft:${state}`, 0);
    states.set(state, b);
  }
  const copy = Object.create(b) as Block;
  copy.position = new Vec3(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
  return copy;
}

/** A bot over `blockAt` with what the plugin's Movements and A* and 13f's rule read; `entities` the mobs about. */
function plannerBot(blockAt: BlockAt, options: { dimension?: string; entities?: Array<{ name: string; at: Vec3Like }>; at?: Vec3Like } = {}): Bot {
  const entities: Record<number, unknown> = {};
  (options.entities ?? []).forEach((e, i) => {
    entities[100 + i] = { id: 100 + i, name: e.name, position: new Vec3(e.at.x, e.at.y, e.at.z) };
  });
  const at = options.at ?? { x: 0, y: 64, z: 0 };
  return {
    registry,
    version: "1.21.11",
    entity: { id: 1, position: new Vec3(at.x, at.y, at.z), effects: {}, onGround: true },
    entities,
    game: { minY: -64, height: 384, dimension: options.dimension ?? "minecraft:overworld" },
    inventory: { items: () => [], slots: [] },
    blockAt,
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

/** The movements as setupNavigation sets the parts that matter here, in its order; with `fixed`, 13f's rule over them. */
function walkMovements(bot: Bot, fixed: boolean, exempt: () => string | null = () => null): Movements {
  const m = new Movements(bot);
  m.canDig = true;
  m.allowSprinting = true;
  m.allowParkour = true;
  m.allow1by1towers = true;
  m.maxDropDown = 4;
  m.infiniteLiquidDropdownDistance = false;
  m.dontCreateFlow = true;
  (m as unknown as { liquidCost: number }).liquidCost = 4;
  keepOffLavaAndFire(bot, m);
  // No bridge over a deadly drop (setupNavigation's place rule): the built places' void round them is none to bridge.
  m.exclusionAreasPlace.push((b: { position?: Vec3 }) => (b.position ? bridgeOverDropCost(bot.blockAt as never, b.position) : 0));
  keepWalksAtTheSurface(bot, m);
  if (fixed) swimOverBridges(bot, m, exempt);
  plainScaffolding(bot, m);
  replaceLikeAPlayer(bot, m);
  return m;
}

/** The run's kit at 69 min: 125 cobblestone (the plan counts the blocks it may place). */
const BLOCKS = 125;
function plan(bot: Bot, fixed: boolean, from: Vec3Like, goal: goals.Goal, exempt?: () => string | null): Planned {
  return new AStar(new Move(from.x, from.y, from.z, BLOCKS, 0), walkMovements(bot, fixed, exempt), goal, 10000, 10000).compute();
}
const placed = (r: Planned): number => r.path.reduce((s, n) => s + n.toPlace.length, 0);
/** The path's moves with a block over open water near under it (waterUnder "near"). */
const overWater = (blockAt: BlockAt, r: Planned): number => r.path.filter((n) => bridgeOverWater((x: number, y: number, z: number) => waterUnder(blockAt, x, y, z), n as never).near).length;
const wet = (blockAt: BlockAt, r: Planned): Node[] => r.path.filter((n) => holdsWater(blockAt(new Vec3(n.x, n.y, n.z))));
const fmt = (path: Vec3Like[]): string => path.map((n) => `${n.x},${n.y},${n.z}${(n as Node).toPlace?.length ? "+" : ""}`).join(" ");

// ---- the pure parts

test("waterUnder: in the water or with its top OPEN_WATER_NEAR or fewer under the cell near; deeper deep; a floor, lava, a waterfall's sheet or nothing first none", () => {
  // Column x 0: water 60 to 62; x 1: water at 40 only, open over it; x 2: a stone floor at 61 over water; x 3: lava at 61;
  // x 4: open down to y -10 (below the reach); x 5: flowing water at 62 (a current); x 6: seagrass at 60, water over it;
  // x 7: falling water (a waterfall's sheet) from 70 down to a pool at 40.
  const blockAt: BlockAt = (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    if (x === 0) return block(y >= 60 && y <= 62 ? "water[level=0]" : y < 60 ? "stone" : "air", p);
    if (x === 1) return block(y === 40 ? "water[level=0]" : y < 40 ? "stone" : "air", p);
    if (x === 2) return block(y === 61 ? "stone" : y <= 60 ? "water[level=0]" : "air", p);
    if (x === 3) return block(y === 61 ? "lava[level=0]" : y < 61 ? "stone" : "air", p);
    if (x === 4) return block(y < -10 ? "water[level=0]" : "air", p);
    if (x === 5) return block(y === 62 ? "water[level=3]" : y < 62 ? "stone" : "air", p);
    if (x === 7) return block(y === 40 ? "water[level=0]" : y > 40 && y <= 70 ? "water[level=8]" : y < 40 ? "stone" : "air", p);
    return block(y === 60 ? "seagrass" : y <= 62 && y > 60 ? "water[level=0]" : y < 60 ? "stone" : "air", p);
  };
  assert.equal(waterUnder(blockAt, 0, 62, 0), "near", "into the water's top cell");
  assert.equal(waterUnder(blockAt, 0, 63, 0), "near", "over it at the bank's height");
  assert.equal(waterUnder(blockAt, 0, 65, 0), "near", "3 over it (z12c-s7's east bank)");
  assert.equal(waterUnder(blockAt, 0, 66, 0), "near", "4 over it (the dearer bridge's tower and bridge)");
  assert.equal(waterUnder(blockAt, 0, 62 + OPEN_WATER_NEAR, 0), "near", "at the near reach's end");
  assert.equal(waterUnder(blockAt, 0, 63 + OPEN_WATER_NEAR, 0), "deep", "beyond it");
  assert.equal(waterUnder(blockAt, 1, 40 + OPEN_WATER_DEPTH, 0), "deep", "at the reach's end");
  assert.equal(waterUnder(blockAt, 1, 41 + OPEN_WATER_DEPTH, 0), "none", "beyond it");
  assert.equal(waterUnder(blockAt, 2, 63, 0), "none", "a floor over the water");
  assert.equal(waterUnder(blockAt, 3, 63, 0), "none", "lava first (the lava rules')");
  assert.equal(waterUnder(blockAt, 4, 63, 0), "none", "no water within reach");
  assert.equal(waterUnder(blockAt, 5, 63, 0), "near", "a current: no exception (the owner)");
  assert.equal(waterUnder(blockAt, 6, 61, 0), "near");
  assert.equal(waterUnder(blockAt, 7, 60, 0), "none", "a waterfall's sheet (8a's gap)");
  assert.equal(waterUnder(blockAt, 7, 75, 0), "none", "over the sheet's top: its falling water first");
});

test("bridgeOverWater: a placed block's cell is its reference plus its face; near takes the move out, deep columns counted once; a gate only opened is none", () => {
  const under = (x: number, y: number, z: number): "none" | "deep" | "near" => (x === 1 && y === 62 && z === 0 ? "near" : x === 2 && z === 0 ? "deep" : "none");
  assert.deepEqual(bridgeOverWater(under, { x: 1, y: 63, z: 0, cost: 2, toPlace: [{ x: 0, y: 62, z: 0, dx: 1, dy: 0, dz: 0 }] }), { near: true, deep: 0 }, "the plugin's bridge step");
  assert.deepEqual(bridgeOverWater(under, { x: 2, y: 64, z: 0, cost: 2, toPlace: [{ x: 1, y: 62, z: 0, dx: 1, dy: 0, dz: 0 }, { x: 2, y: 62, z: 0, dx: 0, dy: 1, dz: 0 }] }), { near: false, deep: 1 }, "a step up over deep water: one column");
  assert.deepEqual(bridgeOverWater(under, { x: 0, y: 64, z: 0, cost: 2, toPlace: [{ x: 0, y: 62, z: 0, dx: 0, dy: 1, dz: 0 }] }), { near: false, deep: 0 }, "a tower's block on its floor");
  assert.deepEqual(bridgeOverWater(under, { x: 1, y: 63, z: 0, cost: 1, toPlace: [{ x: 1, y: 62, z: 0, dx: 0, dy: 0, dz: 0, useOne: true }] }), { near: false, deep: 0 }, "a gate opened");
  assert.deepEqual(bridgeOverWater(under, { x: 1, y: 63, z: 0, cost: 1 }), { near: false, deep: 0 });
});

test("drownedSwimCostAt: within DROWNED_KEEP of a drowned, none beyond", () => {
  const drowned = [{ x: 0.5, y: 62, z: 0.5 }];
  assert.equal(drownedSwimCostAt(drowned, { x: 0, y: 62, z: 0 }), DROWNED_SWIM_COST);
  assert.equal(drownedSwimCostAt(drowned, { x: DROWNED_KEEP, y: 62, z: 0 }), DROWNED_SWIM_COST);
  assert.equal(drownedSwimCostAt(drowned, { x: DROWNED_KEEP + 1, y: 62, z: 0 }), 0);
  assert.equal(drownedSwimCostAt([], { x: 0, y: 62, z: 0 }), 0);
});

// ---- rivers built in memory

interface River {
  width: number;
  depth: number;
  /** The near bank's top over the water's top cell (62): 0 level, 3 the bank 3 high. */
  near: number;
  /** The far bank's. */
  far: number;
  /** No water: a dry trench with a floor at the bed (the gap the bridge stays over). */
  dry?: boolean;
  /** Running water: every cell of the river's top flowing (level 1), a current. */
  flowing?: boolean;
  /** The river's length along x (a lake when long); the platform's half-width round it. */
  long?: number;
}

/**
 * A river along x at z 10 to 10 + width - 1 across a platform (x -L to L, z -5 to the far bank's 12 on, rock to 61,
 * air round it: the search has an end), its top water cell at 62, the near bank's top at 62 + near, the far's at 62 + far.
 */
function builtRiver(r: River): BlockAt {
  const bed = 62 - r.depth;
  const L = r.long ?? 12;
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (x < -L || x > L || z < -5 || z > 22 + r.width || y < 50) return block("air", p);
    if (z >= 10 && z < 10 + r.width) {
      if (y <= bed) return block("stone", p);
      if (y <= 62) return block(r.dry ? "air" : r.flowing && y === 62 ? "water[level=1]" : "water[level=0]", p);
      return block("air", p);
    }
    const top = 62 + (z < 10 ? r.near : r.far);
    if (y <= 61) return block("stone", p);
    if (y <= top) return block("grass_block[snowy=false]", p);
    return block("air", p);
  };
}
/** The bot's start on the near bank 4 before the water, and a goal on the far bank 5 past it. */
const startOn = (r: River): Vec3Like => ({ x: 0, y: 63 + r.near, z: 6 });
const farGoal = (r: River): goals.Goal => new goals.GoalNear(0, 63 + r.far, 10 + r.width + 5, 1);

for (const [near, far] of [
  [0, 0],
  [3, 0]
] as const) {
  const r: River = { width: 8, depth: 3, near, far };
  const name = `8 wide, 3 deep, still, the near bank ${near ? "3 high" : "level"}, the far bank level`;
  test(`13f: a built river ${name}: the line bridges it with blocks carried, the fix swims it (no block placed, the way through the water)`, () => {
    const blockAt = builtRiver(r);
    const line = plan(plannerBot(blockAt), false, startOn(r), farGoal(r));
    assert.equal(line.status, "success");
    assert.ok(placed(line) >= 4, `the line's bridge: ${placed(line)} placed: ${fmt(line.path)}`);
    const fix = plan(plannerBot(blockAt), true, startOn(r), farGoal(r));
    assert.equal(fix.status, "success", fmt(fix.path));
    assert.equal(placed(fix), 0, `no block placed: ${fmt(fix.path)}`);
    assert.ok(wet(blockAt, fix).length >= 6, `swum: ${fmt(wet(blockAt, fix))} in ${fmt(fix.path)}`);
  });
}

test("13f: the same river by goTo({x, z}) (any height): no bridge high over the water either (the tower and bridge 4 over it the dearer bridge left)", () => {
  const r: River = { width: 8, depth: 3, near: 0, far: 0 };
  const blockAt = builtRiver(r);
  const goal = new goals.GoalNearXZ(0, 10 + r.width + 5, 1);
  const fix = plan(plannerBot(blockAt), true, startOn(r), goal);
  assert.equal(fix.status, "success");
  assert.equal(placed(fix), 0, fmt(fix.path));
});

test("13f: a current (the river's top flowing): no block over it either (the owner: no exception for a current)", () => {
  const r: River = { width: 8, depth: 3, near: 0, far: 0, flowing: true };
  const blockAt = builtRiver(r);
  const line = plan(plannerBot(blockAt), false, startOn(r), farGoal(r));
  assert.ok(placed(line) >= 4, `the line bridges: ${fmt(line.path)}`);
  const fix = plan(plannerBot(blockAt), true, startOn(r), farGoal(r));
  assert.equal(fix.status, "success", fmt(fix.path));
  // Through the water or under it (the float leaves running water as the line has it: its plan may dig under the river and
  // tower up its own shaft on the far bank), never a block over the water.
  assert.equal(overWater(blockAt, fix), 0, fmt(fix.path));
});

test("13f: where the bridge stays: a dry trench 8 wide (no water under it) bridged on the line and with the fix alike", () => {
  const r: River = { width: 8, depth: 3, near: 0, far: 0, dry: true };
  const blockAt = builtRiver(r);
  for (const fixed of [false, true]) {
    const p = plan(plannerBot(blockAt), fixed, startOn(r), farGoal(r));
    assert.equal(p.status, "success");
    assert.ok(placed(p) >= 4, `${fixed ? "fix" : "line"}: ${fmt(p.path)}`);
  }
});

test("13f: where the bridge stays: 8a's gap (3 wide, 17 deep, a pool at its foot, a waterfall's sheet across it): bridged on the line and with the fix (the pool deep under it priced, the sheet no open water)", () => {
  // Platforms at z -2 to 2 with their top at 62 (the feet at 63), x 0 to 4 and x 8 to 12; the gap x 5 to 7 down to a pool at
  // 46 and 47; falling water in x 6 and 7 from 70 down to the pool (8a's floodedCave "fall", in short).
  const blockAt: BlockAt = (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (x < 0 || x > 12 || z < -2 || z > 2 || y < 40) return block("air", p);
    if (x >= 5 && x <= 7) {
      if (y < 46) return block("stone", p);
      if (y <= 47) return block("water[level=0]", p);
      if (x >= 6 && y <= 70) return block("water[level=8]", p);
      return block("air", p);
    }
    return block(y <= 62 ? "stone" : "air", p);
  };
  const goal = new goals.GoalNear(10, 63, 0, 0);
  for (const fixed of [false, true]) {
    const p = plan(plannerBot(blockAt), fixed, { x: 2, y: 63, z: 0 }, goal);
    assert.equal(p.status, "success", `${fixed ? "fix" : "line"}: ${fmt(p.path)}`);
    assert.ok(placed(p) >= 1 && p.path.every((n) => n.y >= 63), `${fixed ? "fix" : "line"}: across on a bridge: ${fmt(p.path)}`);
  }
});

test("13f: the far bank 3 high (no move out of deep water onto it in the plugin): no block over the river, the plan's way under it", () => {
  const r: River = { width: 8, depth: 3, near: 0, far: 3 };
  const blockAt = builtRiver(r);
  const line = plan(plannerBot(blockAt), false, startOn(r), farGoal(r));
  assert.ok(overWater(blockAt, line) >= 4, `the line bridges: ${fmt(line.path)}`);
  const fix = plan(plannerBot(blockAt), true, startOn(r), farGoal(r));
  assert.equal(fix.status, "success", fmt(fix.path));
  assert.equal(overWater(blockAt, fix), 0, fmt(fix.path));
  assert.ok(fix.path.every((n) => n.y <= 63 || n.z >= 10 + r.width), `no tower and bridge over the river from above the near reach: ${fmt(fix.path)}`);
});

test("13f: a tower on land stays: up onto a ledge 4 high with no way round, the same plan on the line and with the fix", () => {
  // Flat ground at 62 (the feet at 63) to z 9, a wall of stone 4 high from z 10 on (its top at 66) with no way round.
  const blockAt: BlockAt = (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (x < -6 || x > 6 || z < -3 || z > 16 || y < 50) return block("air", p);
    return block(y <= (z >= 10 ? 66 : 62) ? "stone" : "air", p);
  };
  const goal = new goals.GoalNear(0, 67, 13, 1);
  const line = plan(plannerBot(blockAt), false, { x: 0, y: 63, z: 5 }, goal);
  const fix = plan(plannerBot(blockAt), true, { x: 0, y: 63, z: 5 }, goal);
  assert.equal(fix.status, "success");
  assert.equal(fmt(fix.path), fmt(line.path));
  assert.ok(placed(fix) > 0, fmt(fix.path));
});

test("13f: a drowned in the water on the way: no bridge (no exception), the swim round it out of DROWNED_KEEP where the lake leaves room", () => {
  // A lake 30 across (z 10 to 39) and 61 long, the drowned in it on the straight way, 15 from the near bank.
  const r: River = { width: 30, depth: 4, near: 0, far: 0, long: 30 };
  const blockAt = builtRiver(r);
  const drowned = { x: 0.5, y: 60, z: 25.5 };
  const bot = (): Bot => plannerBot(blockAt, { entities: [{ name: "drowned", at: drowned }], at: { x: 0.5, y: 63, z: 6.5 } });
  const goal = farGoal(r);
  const line = plan(bot(), false, startOn(r), goal);
  assert.ok(placed(line) >= 20, `the line bridges past it: ${fmt(line.path)}`);
  const fix = plan(bot(), true, startOn(r), goal);
  assert.equal(fix.status, "success");
  assert.equal(placed(fix), 0, fmt(fix.path));
  const swum = wet(blockAt, fix);
  assert.ok(swum.length >= 20, fmt(fix.path));
  const nearest = Math.min(...swum.map((n) => Math.hypot(n.x + 0.5 - drowned.x, n.z + 0.5 - drowned.z)));
  assert.ok(nearest > DROWNED_KEEP - 1, `the swim keeps off the drowned (nearest ${nearest.toFixed(1)}): ${fmt(swum)}`);
  // Without the drowned the swim goes straight across.
  const straight = plan(plannerBot(blockAt), true, startOn(r), goal);
  const near = Math.min(...wet(blockAt, straight).map((n) => Math.hypot(n.x + 0.5 - drowned.x, n.z + 0.5 - drowned.z)));
  assert.ok(near < 3, `straight across with none there (nearest ${near.toFixed(1)})`);
});

test("13f: the rule's reach: not in the Nether, not while exempt (the flight from drowned), off by its switch", () => {
  const r: River = { width: 8, depth: 3, near: 0, far: 0 };
  const blockAt = builtRiver(r);
  const nether = plan(plannerBot(blockAt, { dimension: "minecraft:the_nether" }), true, startOn(r), farGoal(r));
  assert.ok(placed(nether) >= 4, `the Nether: as the line (${fmt(nether.path)})`);
  const exempt = plan(plannerBot(blockAt), true, startOn(r), farGoal(r), () => "the flight from drowned");
  assert.ok(placed(exempt) >= 4, `exempt: as the line (${fmt(exempt.path)})`);
  const bot = plannerBot(blockAt);
  const m = walkMovements(bot, true);
  const rule = waterBridgeRule(bot);
  assert.ok(rule && rule.on);
  rule.on = false;
  const off = new AStar(new Move(0, 63, 6, BLOCKS, 0), m, farGoal(r), 10000, 10000).compute();
  assert.ok(placed(off) >= 4, `off: as the line (${fmt(off.path)})`);
});

test("13f: out of the water at a bank three or more over it (outOfWater's step, swim.ts stepToPlace): one block in the water's top cell against it, its own top the stand (the walk towers up from there); a lower bank in reach first", () => {
  // Water to y 62 everywhere; a bank of stone from x 3 east, its top at 65 (3 over the water's top cell).
  const world = (bank: (x: number, z: number) => number): BlockAt => (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (y <= 50) return block("stone", p);
    if (x >= 3 && y <= bank(x, z)) return block("stone", p);
    return block(y <= 62 ? "water[level=0]" : "air", p);
  };
  const from = { x: 0.5, y: 62.3, z: 0.5 };
  const tall = stepToPlace(world(() => 65), from, { x: 6.5, y: 66, z: 0.5 }, 62, () => true, 4, true);
  assert.ok(tall && tall.tall, JSON.stringify(tall));
  assert.equal(tall!.cells.length, 1);
  assert.deepEqual([tall!.cells[0].x, tall!.cells[0].y, tall!.stand.x, tall!.stand.y], [2, 62, 2, 63], "the step beside the bank, its top the stand");
  // Not out of sight; and a bank one over the water within reach (z 3 on: its top 63) before the tall one.
  assert.equal(stepToPlace(world(() => 65), from, { x: 6.5, y: 66, z: 0.5 }, 62, () => false, 4, true), null);
  assert.equal(stepToPlace(world(() => 65), from, { x: 6.5, y: 66, z: 0.5 }, 62, () => true), null, "not unless asked (the walk's way out only; the flight from drowned's as it was)");
  const lower = stepToPlace(world((_x, z) => (z >= 3 ? 63 : 65)), from, { x: 6.5, y: 66, z: 0.5 }, 62, () => true, 4, true);
  assert.ok(lower && !lower.tall && lower.stand.y === 64, `the bank one over first (TALL_STEP_PENALTY ${TALL_STEP_PENALTY}): ${JSON.stringify(lower)}`);
});

// ---- z12c-s7's river (server 1, the same seed, before any bridge of the run)

const SITE = readSite("13f-z12c-s7-river");
const siteAt = (extra: Array<[Vec3Like, string]> = []): BlockAt => {
  const world = siteWorld(SITE, (_x, y) => (y < 50 ? "minecraft:stone" : "minecraft:air"));
  for (const [p, s] of extra) world.setBlockStateId(new Vec3(p.x, p.y, p.z), (BlockFor.fromString(s, 0) as unknown as { stateId: number }).stateId);
  return (p) => world.getBlock(p) as Block | null;
};

test("13f: z12c-s7's two bridges (69 min), the run's goTos with its 125 cobblestone: the line bridges, the fix swims", () => {
  const cases: Array<{ what: string; from: Vec3Like; goal: goals.Goal; extra: Array<[Vec3Like, string]> }> = [
    // 68.98 min: from the east bank 4 over the river, the goal in the river: 12 blocks at the bank's height on the run.
    { what: "goTo({x: -4755, z: 13970}, {range: 3})", from: { x: -4729, y: 67, z: 13971 }, goal: new goals.GoalNearXZ(-4755, 13970, 3), extra: [] },
    // 69.60 min: from the block stripMine left under the feet in the river, to the south bank: 13 blocks at the water's height.
    { what: "goTo({x: -4754, y: 62, z: 13987}, {range: 2})", from: { x: -4755, y: 63, z: 13970 }, goal: new goals.GoalNear(-4754, 62, 13987, 2), extra: [[{ x: -4755, y: 62, z: 13970 }, "minecraft:cobblestone"]] }
  ];
  for (const c of cases) {
    const blockAt = siteAt(c.extra);
    const line = plan(plannerBot(blockAt), false, c.from, c.goal);
    assert.equal(line.status, "success", c.what);
    assert.ok(placed(line) >= 10, `${c.what}: the run's bridge on the line (${placed(line)}): ${fmt(line.path)}`);
    const fix = plan(plannerBot(blockAt), true, c.from, c.goal);
    assert.equal(fix.status, "success", c.what);
    assert.equal(placed(fix), 0, `${c.what}: ${fmt(fix.path)}`);
    assert.ok(wet(blockAt, fix).length >= 5, `${c.what}: swum: ${fmt(fix.path)}`);
  }
});
