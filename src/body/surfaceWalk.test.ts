// 8k: the pathfinder's walk in water as the body can follow it (surfaceWalk.ts), offline: mineflayer-pathfinder's own
// A* over the river z3a-s1 could not get across (the fixture 8k-z3a-river, read from server 1's region file during
// the run) and over rivers built in memory; the float cell; the plugin's post-processed nodes set back up; and the
// stuck watch against the run's back and forth (nav.ts ProgressWatch).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { holdsWater } from "./breathing";
import { jumpThroughFalls, keepOffLavaAndFire, ProgressWatch, STUCK_RECENT_MS, treadWhilePlanning } from "./nav";
import { floatCell, floatTheNodes, keepWalksAtTheSurface, outOntoTheBank, runningWater, surfaceRule, WATER_PLANTS } from "./surfaceWalk";
import { readSite } from "./testing/siteFixture";
import { siteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("prismarine-registry")("1.21.11");
const BlockFor = require("prismarine-block")(registry) as { fromString(s: string, biome: number): Block };
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): { status: string; path: Array<Vec3 & { toBreak: unknown[]; toPlace: unknown[]; parkour?: boolean }> } };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
/* eslint-enable @typescript-eslint/no-require-imports */

type BlockAt = (p: Vec3) => Block | null;
const blocks = new Map<string, Block>();
function block(state: string, p: Vec3): Block {
  let b = blocks.get(state);
  if (!b) {
    b = BlockFor.fromString(state.includes(":") ? state : `minecraft:${state}`, 0);
    blocks.set(state, b);
  }
  const copy = Object.create(b) as Block;
  copy.position = new Vec3(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
  return copy;
}

/** A bot over `blockAt` with what mineflayer-pathfinder's Movements and A* read. */
function plannerBot(blockAt: BlockAt): Bot {
  return {
    registry,
    version: "1.21.11",
    entity: { id: 1, position: new Vec3(0, 0, 0), effects: {}, onGround: true },
    entities: {},
    game: { minY: -64, height: 384, dimension: "minecraft:overworld" },
    inventory: { items: () => [], slots: [] },
    blockAt,
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

/** The movements as setupNavigation sets the parts that matter in water; with `fixed`, nav.ts's parkour rule (8a's, narrowed in 8k) and 8k's rules on them, in setupNavigation's order. */
function walkMovements(bot: Bot, fixed: boolean): Movements {
  const m = new Movements(bot);
  m.canDig = true;
  m.allowSprinting = true;
  m.allowParkour = true;
  m.allow1by1towers = true;
  m.maxDropDown = 4;
  m.infiniteLiquidDropdownDistance = false;
  m.dontCreateFlow = true;
  (m as unknown as { liquidCost: number }).liquidCost = 4;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  if (fixed) {
    keepOffLavaAndFire(bot, m);
    keepWalksAtTheSurface(bot, m);
  }
  return m;
}

type Planned = { status: string; path: Array<Vec3 & { toBreak: unknown[]; toPlace: unknown[]; parkour?: boolean }> };
function plan(bot: Bot, fixed: boolean, from: Vec3Like, goal: goals.Goal): Planned {
  const m = walkMovements(bot, fixed);
  return new AStar(new Move(from.x, from.y, from.z, 0, 0), m, goal, 8000, 8000).compute();
}
type Vec3Like = { x: number; y: number; z: number };

/** The nodes in water the body floats over: in water with water over the head and room over that. */
const sunk = (blockAt: BlockAt, path: Vec3Like[]): Vec3Like[] => path.filter((n) => floatCell(blockAt, n) > n.y);
const fmt = (path: Vec3Like[]): string => path.map((n) => `${n.x},${n.y},${n.z}`).join(" ");

// ---- the float cell

test("floatCell: dry land stays; in open water up to the top water cell; water under a roof or a flooded tunnel as it is (the line's)", () => {
  // A column at x 0, z 0: rock to y 59, water 60 to 62, air over it; a second at x 1 with a roof at 63; a third a
  // flooded tunnel two high under rock (water 60 and 61, rock 62).
  const blockAt: BlockAt = (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    if (y <= 59) return block("stone", p);
    if (x === 2) return block(y <= 61 ? "water[level=0]" : "stone", p);
    if (y <= 62) return block("water[level=0]", p);
    if (x === 1 && y === 63) return block("stone", p);
    return block("air", p);
  };
  assert.equal(floatCell(blockAt, { x: 0, y: 64, z: 0 }), 64, "in the air: as it is");
  assert.equal(floatCell(blockAt, { x: 0, y: 59, z: 0 }), 59, "in rock: as it is");
  assert.equal(floatCell(blockAt, { x: 0, y: 60, z: 0 }), 62, "on the bed in open water: the surface's cell");
  assert.equal(floatCell(blockAt, { x: 0, y: 62, z: 0 }), 62, "at the surface: as it is");
  assert.equal(floatCell(blockAt, { x: 1, y: 60, z: 0 }), 60, "under a roof right over the water: as it is");
  assert.equal(floatCell(blockAt, { x: 1, y: 61, z: 0 }), 61, "under a roof right over the water: as it is");
  assert.equal(floatCell(blockAt, { x: 2, y: 60, z: 0 }), 60, "a flooded tunnel two high: as it is");
});

test("floatCell: running water as it is: a waterfall's falling column, a stream's flowing water, a source under a flowing top", () => {
  // x 0: falling water (level 8) from 60 up to 70 over stone, air over it; x 1: flowing water (level 3) at 60 and 61;
  // x 2: sources at 60 and 61, flowing water (level 1) at 62.
  const blockAt: BlockAt = (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    if (y <= 59) return block("stone", p);
    if (x === 0) return block(y <= 70 ? "water[level=8]" : "air", p);
    if (x === 1) return block(y <= 61 ? "water[level=3]" : "air", p);
    return block(y <= 61 ? "water[level=0]" : y === 62 ? "water[level=1]" : "air", p);
  };
  assert.equal(floatCell(blockAt, { x: 0, y: 60, z: 0 }), 60, "at a waterfall's foot: not up the falls");
  assert.equal(floatCell(blockAt, { x: 1, y: 60, z: 0 }), 60, "in a stream");
  assert.equal(floatCell(blockAt, { x: 2, y: 60, z: 0 }), 60, "a source under flowing water");
});

test("floatCell: the water plants are water (seagrass on the bed, tall seagrass, kelp up to the surface)", () => {
  const column: Record<number, string> = { 59: "sand", 60: "tall_seagrass[half=lower]", 61: "tall_seagrass[half=upper]", 62: "water[level=0]" };
  const kelp: Record<number, string> = { 59: "sand", 60: "kelp_plant", 61: "kelp_plant", 62: "kelp[age=3]" };
  const blockAt: BlockAt = (p) => block((Math.floor(p.x) === 0 ? column : kelp)[Math.floor(p.y)] ?? (Math.floor(p.y) < 59 ? "stone" : "air"), p);
  assert.equal(floatCell(blockAt, { x: 0, y: 60, z: 0 }), 62);
  assert.equal(floatCell(blockAt, { x: 1, y: 60, z: 0 }), 62, "kelp to the top: its top cell");
  for (const name of WATER_PLANTS) assert.ok(registry.blocksByName[name], name);
});

test("floatTheNodes: a node of the plugin's post-processing one under the surface (in a plant: no shape to stand on) set back up; dry nodes and ones that dig left", () => {
  const blockAt: BlockAt = (p) => block(Math.floor(p.y) <= 59 ? "stone" : Math.floor(p.y) === 61 ? "tall_seagrass[half=lower]" : Math.floor(p.y) === 62 ? "tall_seagrass[half=upper]" : Math.floor(p.y) === 60 ? "water[level=0]" : "air", p);
  const nodes = [
    { x: 0.5, y: 61, z: 0.5, toBreak: [], toPlace: [] },
    { x: 1.5, y: 62, z: 0.5, toBreak: [], toPlace: [] },
    { x: 2.5, y: 60, z: 0.5, toBreak: [{ x: 2, y: 61, z: 0 }], toPlace: [] },
    { x: 3.5, y: 63, z: 0.5, toBreak: [], toPlace: [] }
  ];
  assert.equal(floatTheNodes(blockAt, nodes), 1);
  assert.deepEqual(nodes.map((n) => n.y), [62, 62, 60, 63]);
  const planned = [{ x: 0, y: 60, z: 0, hash: "0,60,0" }];
  floatTheNodes(blockAt, planned);
  assert.deepEqual(planned[0], { x: 0, y: 62, z: 0, hash: "0,62,0" }, "a planned node's hash with it");
});

// ---- the captured river

const RIVER = readSite("8k-z3a-river");
const riverWorld = siteWorld(RIVER, (_x, y) => (y < 50 ? "minecraft:stone" : "minecraft:air"), 1);
const riverAt: BlockAt = (p) => riverWorld.getBlock(p) as Block | null;
/** The far bank south of the island (the run's way went on south from there). */
const SOUTH = new goals.GoalNear(-3274, 64, 16246, 1);

test("z3a-s1's river as the plugin plans it: along the bed through the seagrass, under the surface the body floats at (the line's fault)", () => {
  const bot = plannerBot(riverAt);
  for (const from of [{ x: -3274, y: 68, z: 16222 }, { x: -3277, y: 61, z: 16229 }, { x: -3277, y: 60, z: 16229 }]) {
    const r = plan(bot, false, from, SOUTH);
    assert.equal(r.status, "success");
    const under = sunk(riverAt, r.path);
    assert.ok(under.length >= 2, `from ${fmt([from])}: nodes under the surface ${fmt(under)} in ${fmt(r.path)}`);
  }
});

test("z3a-s1's river with 8k's rules: across at the surface from the bank, the run's spot and the bed; no node the body floats over", () => {
  const bot = plannerBot(riverAt);
  for (const from of [{ x: -3274, y: 68, z: 16222 }, { x: -3283, y: 67, z: 16222 }, { x: -3277, y: 62, z: 16229 }, { x: -3277, y: 61, z: 16229 }, { x: -3277, y: 60, z: 16229 }]) {
    const r = plan(bot, true, from, SOUTH);
    assert.equal(r.status, "success", `from ${fmt([from])}`);
    assert.deepEqual(sunk(riverAt, r.path), [], `from ${fmt([from])}: ${fmt(r.path)}`);
    const wet = r.path.filter((n) => holdsWater(riverAt(new Vec3(n.x, n.y, n.z))));
    assert.ok(wet.length > 0 && wet.every((n) => n.y === 62), `in the water at its top cell (62): ${fmt(wet)}`);
    // No jump out of water (a parkour move's start in water, a plant in it as well).
    for (let i = 0; i < r.path.length; i++) {
      const prev = i === 0 ? from : r.path[i - 1];
      if (r.path[i].parkour) assert.ok(!holdsWater(riverAt(new Vec3(prev.x, prev.y, prev.z))), `a jump out of water at ${fmt([prev])}`);
    }
  }
});

// ---- rivers built in memory

interface River {
  width: number;
  depth: number;
  bank: 0 | 1 | 2;
  plants?: boolean;
}

/**
 * A river along x at z 10 to 10 + width - 1 across a platform (x -10 to 20, z -5 to the far bank's 10 on, rock y 58
 * up, air round it: the search has an end), its top water cell at 62, the banks' top at 62 (level) or 63.
 */
function builtRiver(r: River): BlockAt {
  const bed = 62 - r.depth;
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (x < -10 || x > 20 || z < -5 || z > 20 + r.width || y < 58) return block("air", p);
    const inRiver = z >= 10 && z < 10 + r.width;
    if (inRiver) {
      if (y <= bed) return block("stone", p);
      if (y <= 62) {
        if (r.plants && y === bed + 1) return block(r.depth >= 2 && x % 3 === 0 ? "tall_seagrass[half=lower]" : "seagrass", p);
        if (r.plants && r.depth >= 2 && y === bed + 2 && x % 3 === 0) return block("tall_seagrass[half=upper]", p);
        return block("water[level=0]", p);
      }
      return block("air", p);
    }
    if (y <= 61) return block("stone", p);
    if (y <= 62 + r.bank) return block("grass_block[snowy=false]", p);
    return block("air", p);
  };
}

for (const width of [3, 8]) {
  for (const depth of [1, 2, 4]) {
    for (const bank of [0, 1] as const) {
      for (const plants of [false, true]) {
        const name = `w${width} d${depth} ${bank ? "high" : "level"}${plants ? " plants" : ""}`;
        // A bank one high over deep water has no move out in the plugin (outOntoTheBank's note): the swim's outOfWater
        // sets or digs the step, after the walk's "no path". Out of deep water onto a level bank outOntoTheBank; out of
        // water one deep the plugin's own jump up; across 3 the sprint jump over the water from bank to bank.
        const out = !(bank === 1 && depth >= 2 && width > 3);
        test(`a built river ${name}: ${out ? "across with 8k's rules, every node in water at the surface's cell" : "no way out of the deep water in the plugin's moves (outOfWater's)"}`, () => {
          const blockAt = builtRiver({ width, depth, bank, plants });
          const bot = plannerBot(blockAt);
          const stand = 63 + bank;
          const goal = new goals.GoalNear(5, stand, 10 + width + 4, 1);
          const r = plan(bot, true, { x: 5, y: stand, z: 5 }, goal);
          if (!out) {
            assert.notEqual(r.status, "success", `${name}: ${fmt(r.path)}`);
            return;
          }
          assert.equal(r.status, "success", name);
          assert.deepEqual(sunk(blockAt, r.path), [], `${name}: ${fmt(r.path)}`);
          assert.ok(r.path.every((n) => n.toPlace.length === 0), `no block placed (none carried): ${fmt(r.path)}`);
        });
      }
    }
  }
}

test("a built river 4 deep with plants as the line's movements plan it: nodes under the surface the body floats at (z3a-s1's fault, no way round)", () => {
  const blockAt = builtRiver({ width: 8, depth: 4, bank: 0, plants: true });
  const r = plan(plannerBot(blockAt), false, { x: 5, y: 63, z: 5 }, new goals.GoalNear(5, 63, 22, 1));
  assert.equal(r.status, "success");
  assert.ok(sunk(blockAt, r.path).length >= 2, `nodes under the surface: ${fmt(sunk(blockAt, r.path))} in ${fmt(r.path)}`);
});

test("outOntoTheBank: from the surface over deep water onto a level bank, not onto one a block or two higher, not from water one deep (the plugin's own jump up)", () => {
  const bot = plannerBot(builtRiver({ width: 8, depth: 2, bank: 0 }));
  const m = walkMovements(bot, false);
  const neighbors: Array<{ x: number; y: number; z: number }> = [];
  assert.equal(outOntoTheBank(m as never, bot.blockAt as BlockAt, new Move(5, 62, 17, 0, 0) as never, neighbors as never), 1);
  assert.deepEqual(neighbors.map((n) => [n.x, n.y, n.z]), [[5, 63, 18]]);
  const high = plannerBot(builtRiver({ width: 8, depth: 2, bank: 1 }));
  assert.equal(outOntoTheBank(walkMovements(high, false) as never, high.blockAt as BlockAt, new Move(5, 62, 17, 0, 0) as never, [] as never), 0, "a bank one high");
  const higher = plannerBot(builtRiver({ width: 8, depth: 2, bank: 2 }));
  assert.equal(outOntoTheBank(walkMovements(higher, false) as never, higher.blockAt as BlockAt, new Move(5, 62, 17, 0, 0) as never, [] as never), 0, "a bank two high");
  const shallow = plannerBot(builtRiver({ width: 8, depth: 1, bank: 0 }));
  assert.equal(outOntoTheBank(walkMovements(shallow, false) as never, shallow.blockAt as BlockAt, new Move(5, 62, 17, 0, 0) as never, [] as never), 0, "one deep: the plugin's");
  assert.equal(outOntoTheBank(m as never, bot.blockAt as BlockAt, new Move(5, 62, 14, 0, 0) as never, [] as never), 0, "in the middle: no bank beside");
});

test("keepWalksAtTheSurface wraps the getNeighbors it finds (nav.ts's climb rule wraps it first): both apply", () => {
  const bot = plannerBot(builtRiver({ width: 8, depth: 2, bank: 0 }));
  const m = walkMovements(bot, false);
  type Self = { getNeighbors(node: unknown): Array<{ x: number; y: number; z: number }> };
  const proto = Object.getPrototypeOf(m) as Self;
  let called = 0;
  (m as unknown as Self).getNeighbors = function (this: Self, node: unknown) {
    called++;
    return proto.getNeighbors.call(this, node).filter((n) => n.x !== 6);
  };
  keepWalksAtTheSurface(bot, m);
  // In the middle of the river, the feet a cell under its top (61 of 62): every move at the top cell, none east.
  const out = (m as unknown as Self).getNeighbors(new Move(5, 61, 14, 0, 0));
  assert.equal(called, 1, "the wrapper it found called");
  assert.ok(out.length > 0 && out.every((n) => n.x !== 6), `the earlier rule kept: ${fmt(out)}`);
  assert.ok(out.every((n) => n.y === 62), `at the surface: ${fmt(out)}`);
});

test("the surface rule's switch: off, the line's moves (the plants still liquid); on, the nodes lifted and counted", () => {
  const blockAt = builtRiver({ width: 8, depth: 2, bank: 0, plants: true });
  const bot = plannerBot(blockAt);
  type Self = { getNeighbors(node: unknown): Array<{ x: number; y: number; z: number }> };
  const line = walkMovements(bot, false) as unknown as Self & { liquids: Set<number> };
  const fixed = walkMovements(bot, true) as unknown as Self & { liquids: Set<number> };
  const rule = surfaceRule(bot);
  assert.ok(rule && rule.on, "on by default");
  const key = (ns: Array<{ x: number; y: number; z: number }>): string[] => ns.map((n) => `${n.x},${n.y},${n.z}`).sort();
  // From the north bank's edge (level, the feet at 63) into the river: the drop lands two under the edge, at 61.
  rule.floated = 0;
  const on = key(fixed.getNeighbors(new Move(5, 63, 9, 0, 0)));
  assert.ok(rule.floated > 0 && on.includes("5,62,10") && !on.includes("5,61,10"), `on: ${on.join(" ")}`);
  rule.on = false;
  rule.floated = 0;
  const off = key(fixed.getNeighbors(new Move(5, 63, 9, 0, 0)));
  rule.on = true;
  assert.equal(rule.floated, 0);
  // The line's movements with nav.ts's parkour rule and the plants liquid, no surface rule.
  keepOffLavaAndFire(bot, line as unknown as Movements);
  for (const n of WATER_PLANTS) line.liquids.add(registry.blocksByName[n].id);
  for (const [x, y, z] of [[5, 63, 9], [5, 61, 10], [5, 62, 13], [5, 60, 14]]) {
    rule.on = false;
    const offAt = key(fixed.getNeighbors(new Move(x, y, z, 0, 0)));
    rule.on = true;
    assert.deepEqual(offAt, key(line.getNeighbors(new Move(x, y, z, 0, 0))), `off: the line's from ${x},${y},${z}`);
  }
  assert.ok(off.includes("5,61,10"), `off: the drop two under the edge: ${off.join(" ")}`);
  assert.ok(WATER_PLANTS.every((n) => fixed.liquids.has(registry.blocksByName[n].id)), "the plants liquid either way");
});

test("under a ceiling the walk is the line's: in a flooded tunnel 3 high and under a roof over a pool, the same moves with and without 8k's rules", () => {
  // A tunnel along x (z 0, 1 wide) in rock: water at y 60 to 62, rock over it at 63; at x 6 to 9 a pool under a roof:
  // water 58 to 62 over 3 across (z -1 to 1), the roof at 63.
  const blockAt: BlockAt = (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    const pool = x >= 6 && x <= 9 && z >= -1 && z <= 1 && y >= 58 && y <= 62;
    const tunnel = x >= -6 && x <= 12 && z === 0 && y >= 60 && y <= 62;
    if (Math.abs(z) > 4 || Math.abs(x) > 20 || y < 50 || y > 70) return block("air", p);
    return block(pool || tunnel ? "water[level=0]" : "stone", p);
  };
  const bot = plannerBot(blockAt);
  type Self = { getNeighbors(node: unknown): Array<{ x: number; y: number; z: number }> };
  const line = walkMovements(bot, false) as unknown as Self;
  const fixed = walkMovements(bot, true) as unknown as Self;
  for (const [x, y, z] of [[0, 60, 0], [0, 61, 0], [3, 60, 0], [7, 58, 0], [7, 60, 0], [8, 61, 1], [5, 60, 0]]) {
    const key = (ns: Array<{ x: number; y: number; z: number }>): string[] => ns.map((n) => `${n.x},${n.y},${n.z}`).sort();
    assert.deepEqual(key(fixed.getNeighbors(new Move(x, y, z, 0, 0))), key(line.getNeighbors(new Move(x, y, z, 0, 0))), `from ${x},${y},${z}`);
  }
});

// ---- 8a's jump rule, narrowed (the owner's word)

test("jumpThroughFalls: through a falling sheet onto stone refused; into a pool, over still water onto stone, out of a seagrass or water cell onto the bank allowed", () => {
  // The feet at y 64: stone under x 0 and x 4 on, a gap x 1 to 3; what is in the gap (and at the landing) by case.
  const world = (gap: (x: number, y: number) => string, landing = "air"): BlockAt => (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    if (x >= 1 && x <= 3) return block(gap(x, y), p);
    if (x === 4 && y === 64) return block(landing, p);
    return block(y <= 63 ? "stone" : "air", p);
  };
  const node = { x: 0, y: 64, z: 0 };
  const dir = { x: 1, z: 0 };
  const onto = { x: 4, y: 64, z: 0 };
  // z2b-s3: the line through falling water (level 8) at the feet's and the head's height, the landing on stone.
  assert.equal(jumpThroughFalls(world((x, y) => (x === 2 && y >= 50 ? "water[level=8]" : "air")), node, dir, onto), true, "through a waterfall onto stone");
  assert.equal(jumpThroughFalls(world((x, y) => (x === 3 && y === 65 ? "water[level=3]" : "air")), node, dir, onto), true, "flowing water at the head's height");
  // Into a pool: the landing's cell water (a source), even with the falls on the line.
  assert.equal(jumpThroughFalls(world((x, y) => (x === 2 && y >= 50 ? "water[level=8]" : "air"), "water[level=0]"), node, dir, onto), false, "into water");
  // Over still water (sources in the gap up to the feet's height, seagrass at its top) onto stone.
  assert.equal(jumpThroughFalls(world((_x, y) => (y <= 64 ? "water[level=0]" : "air")), node, dir, onto), false, "over still water");
  assert.equal(jumpThroughFalls(world((_x, y) => (y <= 63 ? "water[level=0]" : y === 64 ? "seagrass" : "air")), node, dir, onto), false, "over seagrass");
  // Out of a seagrass or a water cell onto the bank (the start's own cell is not on the line).
  const fromWater = (start: string): BlockAt => (p) => (Math.floor(p.x) === 0 && Math.floor(p.y) === 64 ? block(start, p) : world((_x, y) => (y <= 64 ? "water[level=0]" : "air"))(p));
  assert.equal(jumpThroughFalls(fromWater("seagrass"), node, dir, onto), false, "from a seagrass cell");
  assert.equal(jumpThroughFalls(fromWater("water[level=0]"), node, dir, onto), false, "from a water cell");
  const at = new Vec3(0, 0, 0);
  assert.equal(runningWater(block("water[level=0]", at)), false);
  assert.equal(runningWater(block("water[level=7]", at)), true);
  assert.equal(runningWater(block("water[level=15]", at)), true);
  assert.equal(runningWater(block("seagrass", at)), false);
});

/**
 * The parkour moves from the feet cell (0, 64, 0) east over a gap (x 1 to 3, open down to y 50) onto stone at x 4 on
 * (its top at 63), through nav.ts's parkour wrapper (keepOffLavaAndFire) and 8k's rules, as setupNavigation sets them:
 * the landings' cells.
 */
function parkourLandings(gap: (x: number, y: number) => string, cells: Record<string, string> = {}): string[] {
  const blockAt: BlockAt = (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    const own = cells[`${x},${y},${z}`];
    if (own) return block(own, p);
    if (z < -3 || z > 3 || x < -4 || x > 9 || y < 50) return block("air", p);
    if (x >= 1 && x <= 3) return block(gap(x, y), p);
    return block(y <= 63 ? "stone" : "air", p);
  };
  const m = walkMovements(plannerBot(blockAt), true) as unknown as { getMoveParkourForward(node: unknown, dir: { x: number; z: number }, out: Array<{ x: number; y: number; z: number }>): void };
  const out: Array<{ x: number; y: number; z: number }> = [];
  m.getMoveParkourForward(new Move(0, 64, 0, 0, 0), { x: 1, z: 0 }, out);
  return out.map((n) => `${n.x},${n.y},${n.z}`);
}

test("the parkour rule as nav.ts sets it (8a's, narrowed in 8k, the owner's word): a jump through running water onto solid ground refused; into water, over still water, over a stream under the line allowed; out of still water or a plant the plugin's own no", () => {
  const air = (): string => "air";
  assert.deepEqual(parkourLandings(air), ["4,64,0"], "a plain gap of 3: the jump");
  // z2b-s3 (16.78 min): falling water (level 8) across the jump's line at the feet's and the head's height, stone beyond.
  const falls = (x: number): string => (x === 2 ? "water[level=8]" : "air");
  assert.deepEqual(parkourLandings(falls), [], "through a waterfall onto stone: refused");
  assert.deepEqual(parkourLandings((x, y) => (x === 3 && y === 65 ? "water[level=3]" : "air")), [], "flowing water at the head's height on the line: refused");
  assert.deepEqual(parkourLandings(air, { "4,65,0": "water[level=2]" }), [], "running water at the landing's head, its feet dry on stone: refused");
  // Into water: the landing's feet cell a source over the stone, the falls on the line or not.
  assert.deepEqual(parkourLandings(falls, { "4,64,0": "water[level=0]" }), ["4,64,0"], "through the falls into water: a jump");
  assert.deepEqual(parkourLandings(air, { "4,64,0": "water[level=0]" }), ["4,64,0"], "into water: a jump");
  // Over still water up to the feet's height (8a's rule as the line has it refused it: water at the feet on the line), a plant in it.
  assert.deepEqual(parkourLandings((_x, y) => (y <= 64 ? "water[level=0]" : "air")), ["4,64,0"], "over still water onto stone: a jump");
  assert.deepEqual(parkourLandings((x, y) => (y <= 63 ? "water[level=0]" : y === 64 ? (x === 2 ? "seagrass" : "water[level=0]") : "air")), ["4,64,0"], "over still water with a plant at its top: a jump");
  // A stream under the line (running water below the feet's height): not in the jump's way.
  assert.deepEqual(parkourLandings((_x, y) => (y <= 62 ? "water[level=1]" : "air")), ["4,64,0"], "over running water below the line: a jump");
  // Out of still water or a plant in it (the start's own cell): the plugin's "cant jump from water", the plants liquid to it now.
  for (const start of ["water[level=0]", "seagrass", "tall_seagrass[half=lower]", "kelp_plant"]) {
    assert.deepEqual(parkourLandings((_x, y) => (y <= 64 ? "water[level=0]" : "air"), { "0,64,0": start, "0,63,0": "water[level=0]" }), [], `from a ${start} cell: no jump`);
  }
});

// ---- the stuck watch

test("8k: back and forth between a spot in the water and the bank every 3.5 s (z3a-s1's: two places on the bank in turn) is stuck after 12 s", () => {
  const start = { x: -3273.5, y: 69, z: 16222.5 };
  const spot = { x: -3276.5, y: 62.3, z: 16229.5 };
  const edge = { x: -3278.6, y: 62, z: 16227.3 };
  const banks = [{ x: -3277.2, y: 63, z: 16227.5 }, { x: -3275.6, y: 63, z: 16227.1 }];
  assert.ok(Math.hypot(banks[0].x - banks[1].x, banks[0].z - banks[1].z) >= 1.5, "the two bank places 1.5 apart or more: each new to the line's watch");
  const watch = new ProgressWatch(start, 0);
  let stuckAt = -1;
  for (let t = 500; t <= 90000 && stuckAt < 0; t += 500) {
    // A cycle of 7 s: the spot (bobbing, y 61.8 to 62.9), the bank's edge in the water, a place on the bank, the edge.
    const k = Math.floor(t / 1750) % 4;
    const cycle = Math.floor(t / 7000);
    const p = k === 0 ? { ...spot, y: 61.8 + ((t / 500) % 3) * 0.5 } : k === 2 ? banks[cycle % 2] : edge;
    // Afloat at the spot and at the edge, on the ground on the bank.
    if (watch.update(p, false, t, k !== 2)) stuckAt = t;
  }
  assert.ok(stuckAt > 0 && stuckAt <= 7000 + 12000 + 3500, `stuck within 12 s of the second bank place's first visit: ${stuckAt}`);
});

test("8k: the memory is the afloat bot's: on land a back and forth as before; armed, a place more than STUCK_RECENT_MS ago is somewhere else again; a long swim is never stuck", () => {
  // On land (the owner's rule: the hardening only where it is for): two places 2.4 apart in turn are progress, as on the line.
  const dry = new ProgressWatch({ x: 0, y: 64, z: 0 }, 0);
  for (let t = 500; t <= 60000; t += 500) assert.equal(dry.update({ x: Math.floor(t / 3500) % 2 === 0 ? 0 : 2.4, y: 64, z: 0 }, false, t, false), false);
  // Armed (afloat): back at a place within the time is no progress; after it, it is.
  const wet = new ProgressWatch({ x: 0, y: 64, z: 0 }, 0);
  assert.equal(wet.update({ x: 3, y: 62, z: 0 }, false, 500, true), false);
  assert.equal(wet.update({ x: 6, y: 63, z: 0 }, false, 1000, false), false, "out on the bank: new");
  assert.equal(wet.update({ x: 3, y: 62, z: 0 }, false, 1500, true), false, "back in the water: the clock not reset");
  assert.equal(wet.update({ x: 6, y: 63, z: 0 }, false, 2000, false), false);
  assert.equal(wet.update({ x: 6, y: 63, z: 0 }, false, 13000, false), true, "12 s after the last new place");
  const later = new ProgressWatch({ x: 0, y: 64, z: 0 }, 0, 12000, 1.5, 5000);
  assert.equal(later.update({ x: 3, y: 62, z: 0 }, false, 500, true), false);
  assert.equal(later.update({ x: 6, y: 62, z: 0 }, false, 1000, true), false);
  assert.equal(later.update({ x: 3, y: 62, z: 0 }, false, 7000, true), false);
  assert.equal(later.update({ x: 3, y: 62, z: 0 }, false, 18500, true), false, "the place 6.5 s ago was somewhere else again at 7 s: the clock from there");
  // Not afloat for longer than STUCK_RECENT_MS: as on land again.
  const out = new ProgressWatch({ x: 0, y: 64, z: 0 }, 0, 12000, 1.5, 5000);
  assert.equal(out.update({ x: 3, y: 62, z: 0 }, false, 500, true), false);
  for (let t = 6000; t <= 60000; t += 500) assert.equal(out.update({ x: Math.floor(t / 3500) % 2 === 0 ? 10 : 12.4, y: 64, z: 0 }, false, t, false), false);
  const swim = new ProgressWatch({ x: 0, y: 62, z: 0 }, 0);
  for (let t = 500; t <= 120000; t += 500) assert.equal(swim.update({ x: t / 250, y: 62 + Math.sin(t / 700) * 0.5, z: Math.sin(t / 3000) * 4 }, false, t, true), false);
  assert.ok(STUCK_RECENT_MS >= 12000, "longer than the stuck time: a back and forth inside it is seen");
});

/** The line's watch (71028ef): progress is 1.5 from the last place progress was made at; digging counts. */
function lineWatch(start: Vec3Like): (p: Vec3Like, digging: boolean, now: number) => boolean {
  let anchor = start;
  let at = 0;
  return (p, digging, now) => {
    const moved = Math.hypot(p.x - anchor.x, p.y - anchor.y, p.z - anchor.z) >= 1.5;
    if (moved || digging) {
      if (moved) anchor = p;
      at = now;
      return false;
    }
    return now - at >= 12000;
  };
}

/** A walk's positions every 500 ms along the corners given (`speed` blocks a second), `pause` ms held at each corner. */
function walkTrace(corners: Vec3Like[], speed: number, pause = 0): Array<{ p: Vec3Like; t: number }> {
  const out: Array<{ p: Vec3Like; t: number }> = [];
  let t = 0;
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1];
    const b = corners[i];
    const steps = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / speed / 0.5));
    for (let k = 1; k <= steps; k++) {
      t += 500;
      out.push({ p: { x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps, z: a.z + ((b.z - a.z) * k) / steps }, t });
    }
    for (let w = 500; w <= pause; w += 500) {
      t += 500;
      out.push({ p: b, t });
    }
  }
  return out;
}

test("8k: a walk never afloat (on land, wading) gets the line's verdict at every step: switchbacks up a hill, round an obstacle, back to a stage, standing, a back and forth", () => {
  const traces: Record<string, Array<{ p: Vec3Like; t: number }>> = {
    // Up a hill in switchbacks: legs of 6 east and west, 1 up and 1 north each, slow (1 a second).
    switchbacks: walkTrace(Array.from({ length: 12 }, (_, i) => ({ x: i % 2 === 0 ? 0 : 6, y: 64 + i, z: i })), 1),
    // Round an obstacle: east 5, north 4, west 5 (back to the start's x), north 3, a 3 s look at each corner.
    obstacle: walkTrace([{ x: 0, y: 64, z: 0 }, { x: 5, y: 64, z: 0 }, { x: 5, y: 64, z: 4 }, { x: 0, y: 64, z: 4 }, { x: 0, y: 64, z: 7 }], 2, 3000),
    // The staged walk going back to a stage: 15 on, 8 back the same way, on again.
    stage: walkTrace([{ x: 0, y: 64, z: 0 }, { x: 15, y: 64, z: 0 }, { x: 7, y: 64, z: 0 }, { x: 30, y: 64, z: 0 }], 2),
    // Standing (the plugin thinking, a stall): 20 s on the spot.
    standing: walkTrace([{ x: 0, y: 64, z: 0 }, { x: 0.2, y: 64, z: 0 }], 1, 20000),
    // Two places 2.4 apart in turn for a minute (the run's legs, on land): progress to the line, and so here.
    backAndForth: walkTrace(Array.from({ length: 18 }, (_, i) => ({ x: i % 2 === 0 ? 0 : 2.4, y: 64, z: 0 })), 0.7)
  };
  for (const [name, trace] of Object.entries(traces)) {
    const fix = new ProgressWatch(trace[0].p, 0);
    const line = lineWatch(trace[0].p);
    for (const { p, t } of trace) assert.equal(fix.update(p, false, t, false), line(p, false, t), `${name} at ${t} ms`);
  }
});

test("8k: armed by the water, a walk out onto the land and on, with a way back over its own track of under 12 s, is not stuck", () => {
  // Afloat in a river for 6 s, out onto the bank, 10 on, 9 back the same way (4.5 s at 2 a second), on 29.
  const swim = walkTrace([{ x: 0, y: 62.3, z: 0 }, { x: 0, y: 62.3, z: 6 }], 1);
  const land = walkTrace([{ x: 0, y: 63, z: 6 }, { x: 0, y: 63, z: 16 }, { x: 0, y: 63, z: 7 }, { x: 0, y: 63, z: 36 }], 2).map(({ p, t }) => ({ p, t: t + 6000 }));
  const watch = new ProgressWatch(swim[0].p, 0);
  for (const { p, t } of swim) assert.equal(watch.update(p, false, t, true), false, `afloat at ${t}`);
  for (const { p, t } of land) assert.equal(watch.update(p, false, t, false), false, `on land at ${t}`);
});

// ---- treading water while the way is planned

test("8k: treadWhilePlanning holds jump afloat in open water or on its bed with the eyes under; not on land, in the shallows, under a ceiling or in falling water; lets go when stopped", () => {
  const emitter = new EventEmitter();
  const keys: Record<string, boolean> = {};
  // x 0: open water 60 to 62 on stone; x 2: water 60 and 61 under a stone roof at 62; x 4: a source at 60 on stone
  // (the shallows); x 6: falling water 60 to 66 with air over it.
  const world = (p: Vec3): Block => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    if (y <= 59) return block("stone", p);
    if (x === 2) return block(y <= 61 ? "water[level=0]" : "stone", p);
    if (x === 4) return block(y === 60 ? "water[level=0]" : "air", p);
    if (x === 6) return block(y <= 66 ? "water[level=8]" : "air", p);
    return block(y <= 62 ? "water[level=0]" : "air", p);
  };
  const entity = { position: new Vec3(0.5, 61.4, 0.5), onGround: false, isInWater: true, height: 1.8 };
  const bot = Object.assign(emitter, { entity, health: 20, blockAt: world, setControlState: (k: string, v: boolean) => (keys[k] = v) }) as unknown as Bot;
  const stop = treadWhilePlanning(bot);
  assert.equal(keys.jump, true, "afloat in open water: jump held");
  const set = (x: number, y: number, onGround: boolean, inWater: boolean): void => {
    entity.position = new Vec3(x + 0.5, y, 0.5);
    entity.onGround = onGround;
    entity.isInWater = inWater;
    emitter.emit("physicsTick");
  };
  set(0, 63, true, false);
  assert.equal(keys.jump, false, "out on the ground: let go");
  set(0, 60, true, true);
  assert.equal(keys.jump, true, "on the bed with the eyes under: held");
  set(4, 60, true, true);
  assert.equal(keys.jump, false, "standing in the shallows, the eyes out: let go");
  set(2, 60, true, true);
  assert.equal(keys.jump, false, "under a ceiling: nothing");
  set(6, 60, true, true);
  assert.equal(keys.jump, false, "in falling water: nothing");
  set(0, 61.4, false, true);
  assert.equal(keys.jump, true);
  stop();
  assert.equal(keys.jump, false, "stopped: let go");
  assert.equal(emitter.listenerCount("physicsTick"), 0);
});
