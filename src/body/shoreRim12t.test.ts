// Round 12t (docs/phases/12t.md): z11o-s7's death (the line 5899f30, 174.5 min, "tried to swim in lava"). On the shore of the
// Nether's lava sea, the rim's own column one wide at (-1673, 33, 1092), a hoglin 7.5 off to the east coming: off_the_rim found
// no stand within 3 (every one clear of its push is toward it), took the way back along the trail, and the reaction's plan
// towered twice in place (a cell with no floor of its own is not priced as an edge: nav.ts cliffEdgeStepCost), the shield down;
// the hoglin's open blow met the bot mid-jump and threw it into the lava. Offline on the place (the fixture 12t-z11o-s7-rim,
// read from server 7's region files at the death): the answer's choices, and its walk planned with the line's movements and
// with the rim walk's (edge.ts walkOffTheRim: a usual plan that places or digs, planBuildsOrDigs, is walked with
// rimWalkMovements instead: no block placed, no tower, nothing dug).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { PlanNode } from "./clutchDrop";
import { ON_FOOT_PLAN_MS, planBuildsOrDigs, planOnFoot, rimWalkMovements } from "./edge";
import { pushClearPointBack, pushClearStand } from "./fightEdge";
import { bridgeOverDropCost, cliffEdgeStepCost, DANGER_EDGE_FACTOR, keepOffLavaAndFire, lavaBeside, lavaBesideCost, NETHER_PLACE_COST } from "./nav";
import { rimChargeOf } from "./rimCharge";
import { readSite } from "./testing/siteFixture";
import { siteWorld, type SiteWorld } from "./testing/siteWorld";
import { plainScaffolding } from "./walkOn";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): Planned };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => PlanNode;
/* eslint-enable @typescript-eslint/no-require-imports */
type Planned = { status: string; path: PlanNode[]; visitedNodes: number };

const SHORE = readSite("12t-z11o-s7-rim");
const world: SiteWorld = siteWorld(SHORE, (_x, y) => (y < 31 ? "minecraft:lava" : "minecraft:air"));
const look = (p: Vec3) => world.getBlock(p) as unknown as { name: string; boundingBox: string } | null;

/** Where off_the_rim began (the bot back on the ground after the model's tower jump), the run's hoglin then (7.5 off). */
const FEET = { x: -1672.5, y: 33, z: 1092.5 };
const HOGLIN = { x: -1665.1, y: 34, z: 1094, name: "hoglin" };
/** The run's way to the spot along the shore (its states at -24.5 and -19.5 s: (-1671, 34, 1119), (-1669, 34, 1102)). */
const TRAIL = [
  { x: -1669.5, y: 34, z: 1102.5 },
  { x: -1670, y: 34, z: 1101.5 },
  { x: -1670.5, y: 34, z: 1100.5 },
  { x: -1671, y: 34, z: 1099.5 },
  { x: -1671.2, y: 34, z: 1098.5 },
  { x: -1671.5, y: 34, z: 1097.5 },
  { x: -1671.6, y: 34, z: 1096.5 },
  { x: -1672, y: 34, z: 1095.5 },
  { x: -1672.4, y: 33, z: 1094.5 },
  { x: -1672.5, y: 33, z: 1093.5 }
];

// eslint-disable-next-line @typescript-eslint/no-require-imports
const Block = require("prismarine-block")(mcData);
const RACK = Block.fromString("minecraft:netherrack", 0);
/**
 * The place with netherrack in `closed` (cells "x,y,z"): two of the run's five beside the rim's cell, north (-1673, 33, 1091:
 * the model's tower's block, set a cell off, the body landing back at 33) and south (-1673, 33, 1093), as the plan from the rim's
 * cell met them (the drill on the line: the same five cells, those two first).
 */
function closedAt(closed: readonly string[]): (p: Vec3) => unknown {
  const set = new Set(closed);
  return (p) => {
    if (!set.has(`${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`)) return world.getBlock(p);
    const b = Object.create(RACK);
    b.position = p.floored();
    return b;
  };
}

/** A bot over the place (`blockAt`) with what mineflayer-pathfinder's Movements and A* read, carrying the run's 63 netherrack. */
function plannerBot(blockAt: (p: Vec3) => unknown = (p) => world.getBlock(p)): Bot {
  const carried = [{ name: "netherrack", type: mcData.itemsByName.netherrack.id, count: 63 }];
  return {
    registry: mcData,
    version: "1.21.11",
    health: 20,
    entity: { id: 1, position: new Vec3(0, 0, 0), effects: {}, onGround: true },
    entities: {},
    game: { minY: 0, height: 256, dimension: "minecraft:the_nether" },
    inventory: { items: () => carried, slots: [] },
    blockAt,
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

/**
 * A reaction's walk as the line plans it (nav.ts setupNavigation's in the danger mode, narrowed to what matters here): towers
 * and the walk's plain blocks, the Nether's place cost, the lava rules, lava beside a cell priced, the edge of a deadly drop
 * priced DANGER_EDGE_FACTOR over (cliffEdgeStepCost), a block over a deadly drop priced (bridgeOverDropCost).
 */
function reactionMovements(bot: Bot): Movements {
  const look = (p: Vec3) => bot.blockAt(p) as unknown as { name: string; boundingBox: string } | null;
  const m = new Movements(bot);
  m.canDig = true;
  m.allowSprinting = true;
  m.allowParkour = false;
  m.allow1by1towers = true;
  m.maxDropDown = 4;
  m.infiniteLiquidDropdownDistance = false;
  m.placeCost = NETHER_PLACE_COST;
  plainScaffolding(bot, m);
  keepOffLavaAndFire(bot, m);
  m.exclusionAreasStep.push((block: { position?: Vec3 }) => (block.position ? lavaBesideCost(look as never, block.position) : 0));
  m.exclusionAreasStep.push((block: { position?: Vec3 }) => (block.position ? cliffEdgeStepCost("the_nether", look as never, block.position) * DANGER_EDGE_FACTOR : 0));
  m.exclusionAreasPlace.push((block: { position?: Vec3 }) => (block.position ? bridgeOverDropCost(look as never, block.position) : 0));
  return m;
}

const nodes = (r: Planned): string => r.path.map((n) => `${n.x},${n.y},${n.z}${n.toPlace.length ? `+${n.toPlace.length}` : ""}${n.toBreak.length ? `-${n.toBreak.length}` : ""}`).join(" ");

test("12t: rimWalkMovements is a copy that places no block, builds no tower and digs nothing; the usual is as it was", () => {
  const bot = plannerBot();
  const usual = reactionMovements(bot);
  const scaffold = [...(usual as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks];
  const rim = rimWalkMovements(usual);
  assert.notEqual(rim, usual);
  assert.ok(rim instanceof Movements, "the plugin's own kind (its moves)");
  assert.deepEqual((rim as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks, []);
  assert.equal(rim.allow1by1towers, false);
  assert.equal(rim.canDig, false);
  assert.equal(rim.placeCost, NETHER_PLACE_COST, "the rest as the usual's");
  assert.equal(rim.exclusionAreasStep.length, usual.exclusionAreasStep.length, "its step rules too");
  assert.deepEqual((usual as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks, scaffold);
  assert.equal(usual.allow1by1towers, true);
  assert.equal(usual.canDig, true);
});

test("12t z11o-s7: the place as the run left the rim (the fixture with its last 5 netherrack back to air): the rim's column one wide over the lava sea, a bump one high east", () => {
  const name = (x: number, y: number, z: number): string => look(new Vec3(x, y, z))?.name ?? "?";
  for (const z of [1092, 1093]) {
    assert.equal(name(-1673, 32, z), "crimson_nylium", "the rim's floor");
    assert.match(name(-1673, 33, z), /^(cave_)?air$/, "the rim's feet (the run's tower: air before it)");
    assert.match(name(-1673, 34, z), /^(cave_)?air$/);
    assert.match(name(-1674, 32, z), /^(cave_)?air$/, "west: no floor");
    assert.equal(name(-1674, 31, z), "lava", "the lava sea under it");
    assert.equal(name(-1672, 33, z), "crimson_nylium", "the bump east");
  }
  assert.match(name(-1673, 32, 1090), /^(cave_)?air$/, "north: open");
  assert.equal(name(-1673, 31, 1090), "lava");
});

test("12t z11o-s7: off_the_rim's choices there: the hoglin 7.5 off coming carries the bot over; no stand within 3 not toward it; the way back along the run's way a point on the nylium south", () => {
  const charge = rimChargeOf(look as never, FEET, [{ id: 7, name: "hoglin", position: HOGLIN, distance: 7.5 }], 20);
  assert.ok(charge, "its blow's push over a deadly edge");
  assert.match(charge.why, /hoglin 7\.5 blocks away coming/);
  assert.equal(pushClearStand(look as never, FEET, [HOGLIN], 20, 3, true), null, "none by its blocked push (the shield carried)");
  assert.equal(pushClearStand(look as never, FEET, [HOGLIN], 20, 3, false), null, "none by its open push");
  const deadly = (p: { x: number; y: number; z: number }): boolean => lavaBeside(look as never, new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z)));
  const back = pushClearPointBack(look as never, TRAIL, FEET, HOGLIN, 20, deadly, { kind: "hoglin", notToward: HOGLIN, blocked: true });
  assert.ok(back, "a point back");
  assert.ok(back.z >= 1097 && back.y === 34, `on the nylium south: ${JSON.stringify(back)}`);
});

test("12t: planBuildsOrDigs: a plan with a move that places or digs a block; plain moves and an empty plan not", () => {
  const move = (toPlace: number, toBreak: number): { x: number; y: number; z: number; toPlace: unknown[]; toBreak: unknown[] } => ({ x: 0, y: 64, z: 0, toPlace: new Array(toPlace).fill({}), toBreak: new Array(toBreak).fill({}) });
  assert.equal(planBuildsOrDigs([]), false);
  assert.equal(planBuildsOrDigs([move(0, 0), move(0, 0)]), false);
  assert.equal(planBuildsOrDigs([move(0, 0), move(1, 0)]), true, "a tower's step or a bridge's block");
  assert.equal(planBuildsOrDigs([move(0, 1)]), true, "a dig");
  assert.equal(planBuildsOrDigs([{ x: 0, y: 64, z: 0 }]), false, "cells without the plugin's fields");
});

test("12t z11o-s7: the way back planned from the rim's cell, its cells north and south closed as the run's plan met them: the line's reaction walk towers twice in place (a cell with no floor of its own is no edge) and goes on as the run's path did; the rim walk's steps up onto the bump, no block placed or dug", () => {
  const from = new Vec3(-1673, 33, 1092);
  const goal = new goals.GoalNear(-1671, 34, 1099.5, 0.5);
  const plan = (rim: boolean, closed: readonly string[]): Planned => {
    const bot = plannerBot(closedAt(closed));
    const usual = reactionMovements(bot);
    const m = rim ? rimWalkMovements(usual) : usual;
    return new AStar(new Move(from.x, from.y, from.z, m.countScaffoldingItems(), 0), m, goal, 4000, 4000).compute();
  };
  const closed = ["-1673,33,1091", "-1673,33,1093"];
  const line = plan(false, closed);
  assert.equal(line.status, "success", nodes(line));
  assert.deepEqual(line.path.slice(0, 3).map((n) => `${n.x},${n.y},${n.z}${n.toPlace.length ? "+" : ""}`), ["-1673,34,1092+", "-1673,35,1092+", "-1672,34,1093"], `towered in the rim's column, then down onto the bump (the run's fall record: "-1672 34 1093", "-1672 34 1094", ...): ${nodes(line)}`);
  assert.equal(planBuildsOrDigs(line.path), true, "walkOffTheRim refuses it");
  // The cells beside open (the drill's "run"): the usual plan is on foot already, walked as it is.
  const open = plan(false, []);
  assert.equal(open.status, "success", nodes(open));
  assert.equal(planBuildsOrDigs(open.path), false, nodes(open));
  for (const closedNow of [closed, []]) {
    const fix = plan(true, closedNow);
    assert.equal(fix.status, "success", nodes(fix));
    assert.equal(planBuildsOrDigs(fix.path), false, nodes(fix));
    const end = fix.path[fix.path.length - 1];
    assert.ok(Math.hypot(end.x + 0.5 - -1671, end.z + 0.5 - 1099.5) <= 1.5, `it ends at the point back: ${nodes(fix)}`);
  }
});

test("12t: planOnFoot: the plugin's search run in its slices with ON_FOOT_PLAN_MS; true only for a way found", async () => {
  const fake = (statuses: string[], seen: { timeout?: number; movements?: unknown } = {}): Bot =>
    ({
      entity: { position: new Vec3(0, 64, 0) },
      pathfinder: {
        getPathFromTo: function* (movements: unknown, _start: Vec3, _goal: unknown, options: { timeout: number }) {
          seen.timeout = options.timeout;
          seen.movements = movements;
          for (const status of statuses) yield { result: { status } };
        }
      }
    }) as unknown as Bot;
  const goal = new goals.GoalBlock(3, 64, 0);
  const seen: { timeout?: number; movements?: unknown } = {};
  const m = { canDig: false };
  assert.equal(await planOnFoot(fake(["partial", "partial", "success"], seen), m, goal), true);
  assert.equal(seen.timeout, ON_FOOT_PLAN_MS);
  assert.equal(seen.movements, m, "with the movements given");
  assert.equal(await planOnFoot(fake(["partial", "noPath"]), m, goal), false, "no way");
  assert.equal(await planOnFoot(fake(["partial", "timeout"]), m, goal), false, "none within the time");
  assert.equal(await planOnFoot({ entity: { position: new Vec3(0, 64, 0) }, pathfinder: {} } as unknown as Bot, m, goal), false, "no planner");
});
