// The pathfinder and the dragon's clouds (4p): a step into a cloud the bot is not in is never made,
// as into fire; in the one it stands in each step costs more, so it walks out the shortest way. The
// way is planned with mineflayer-pathfinder's own A* over a flat floor, offline.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { BREATH_FORBIDDEN, BREATH_STEP_COST, avoidBreathInPaths, breathClouds, breathKnobs, cloudStepCost, flightThroughCloud } from "./breath";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("prismarine-registry")("1.21.11");
const BlockClass = require("prismarine-block")(registry) as { fromStateId(id: number, biome: number): Block };
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): { status: string; path: Vec3[] } };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
/* eslint-enable @typescript-eslint/no-require-imports */

const stone = registry.blocksByName.end_stone.defaultState as number;
const air = registry.blocksByName.air.defaultState as number;

/**
 * End stone at y 63 from x -6 to `maxX`, z -`halfZ` to `halfZ` (the feet at 64); the void beyond.
 * With `ledge`, the floor west of x `ledge` is that many blocks higher.
 */
function floorBot(feet: Vec3, clouds: Array<{ at: Vec3; radius: number }>, maxX = 26, halfZ = 12, ledge?: { x: number; up: number }): Bot {
  const blockAt = (p: Vec3): Block => {
    const inFloor = p.x >= -6 && p.x <= maxX && Math.abs(p.z) <= halfZ;
    const top = ledge && p.x < ledge.x ? 63 + ledge.up : 63;
    const b = BlockClass.fromStateId(inFloor && p.y <= top && p.y >= 63 ? stone : air, 0);
    b.position = new Vec3(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
    return b;
  };
  const entities: Record<number, Entity> = {};
  clouds.forEach((c, i) => {
    entities[50 + i] = { id: 50 + i, name: "area_effect_cloud", position: c.at, metadata: Object.assign([], { 8: c.radius }) } as unknown as Entity;
  });
  return {
    registry,
    version: "1.21.11",
    entity: { id: 1, position: feet, effects: {}, onGround: true },
    entities,
    game: { minY: -64, height: 384, dimension: "the_end" },
    inventory: { items: () => [] },
    blockAt,
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

/** The path from the bot's feet to (x, y, z), with the clouds weighed as body.ts has them weighed (avoidBreathInPaths). */
function plan(bot: Bot, x: number, z: number, y = 64): { status: string; path: Vec3[] } {
  const movements = new Movements(bot);
  movements.canDig = false;
  movements.allow1by1towers = false;
  (movements as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  (bot.pathfinder as unknown as { movements: Movements }).movements = movements;
  avoidBreathInPaths(bot);
  const p = bot.entity.position;
  // One compute to the end: its per-tick slice (40 ms by default) ran out under the machine's load.
  const astar = new AStar(new Move(p.x, p.y, p.z, 0, 0), movements, new goals.GoalBlock(x, y, z), 20000, 20000);
  return astar.compute();
}

const across = (n: Vec3, c: Vec3): number => Math.hypot(n.x + 0.5 - c.x, n.z + 0.5 - c.z);

test("a cloud on the straight way: the path goes round it, out of its radius and the body's half width", () => {
  const at = new Vec3(10.5, 64, 0.5);
  const bot = floorBot(new Vec3(0.5, 64, 0.5), [{ at, radius: 3 }]);
  // Without the cloud the way is straight along z 0.
  const straight = plan(floorBot(new Vec3(0.5, 64, 0.5), []), 20, 0);
  assert.equal(straight.status, "success");
  assert.ok(straight.path.every((n) => n.z === 0), JSON.stringify(straight.path.map((n) => [n.x, n.z])));
  const round = plan(bot, 20, 0);
  assert.equal(round.status, "success");
  // The cloud a fresh one (radius 3, growing): reach 3 + a second's growth + 0.3.
  assert.ok(round.path.every((n) => across(n, at) > 3.3), JSON.stringify(round.path.map((n) => [n.x, n.z, Math.round(across(n, at) * 10) / 10])));
  assert.ok(round.path.some((n) => n.z !== 0), "off the straight way");
});

test("no way round (the cloud over the whole floor's width): no path through it; standing in a cloud, the shortest way out", () => {
  // A floor 13 wide (z -6 to 6) and a cloud of radius 7 (a fireball's, grown) over its whole width
  // at x 15, the bot 15 from its middle, the goal 14.5 beyond it.
  const wide = floorBot(new Vec3(0.5, 64, 0.5), [{ at: new Vec3(15.5, 64, 0.5), radius: 7 }], 40, 6);
  assert.equal(plan(floorBot(new Vec3(0.5, 64, 0.5), [], 40, 6), 30, 0).status, "success", "the way there without the cloud");
  const blocked = plan(wide, 30, 0);
  assert.notEqual(blocked.status, "success", "no step into a cloud the bot is not in");
  // In a cloud: out of it, each step in it a cost and not a wall.
  const inside = floorBot(new Vec3(10.5, 64, 0.5), [{ at: new Vec3(10.5, 64, 0.5), radius: 3 }]);
  const out = plan(inside, 20, 0);
  assert.equal(out.status, "success");
  // The costs as the pathfinder sees them.
  const clouds = breathClouds(inside);
  assert.equal(cloudStepCost(clouds, new Vec3(12, 64, 0), new Vec3(10.5, 64, 0.5)), BREATH_STEP_COST);
  assert.equal(cloudStepCost(clouds, new Vec3(12, 64, 0), new Vec3(0.5, 64, 0.5)), BREATH_FORBIDDEN);
  assert.equal(cloudStepCost(clouds, new Vec3(12, 64, 6), new Vec3(0.5, 64, 0.5)), 0, "out of its reach");
  // Above its flat box (a block placed to stand on over the arrival platform's cloud): not in it.
  assert.equal(cloudStepCost(clouds, new Vec3(12, 65, 0), new Vec3(0.5, 65, 0.5)), 0);
});

test("a jump or a drop through a cloud is no way: off a ledge 2 high over a cloud at its foot", () => {
  // The floor 2 higher west of x 4 (the feet at 66 there, 64 east of it); a cloud of radius 7 at the
  // ledge's foot over the floor's whole width, the bot on the ledge above its box (not in it).
  const ledge = { x: 4, up: 2 };
  const free = floorBot(new Vec3(0.5, 66, 0.5), [], 40, 6, ledge);
  assert.equal(plan(free, 30, 0).status, "success", "down off the ledge and on, with no cloud");
  const under = floorBot(new Vec3(0.5, 66, 0.5), [{ at: new Vec3(8.5, 64, 0.5), radius: 7 }], 40, 6, ledge);
  assert.notEqual(plan(under, 30, 0).status, "success", "no jump or drop down into the cloud");
  // The flight's cells: over the cloud at the start's height and a block under, then down to the landing.
  const clouds = breathClouds(under);
  assert.equal(flightThroughCloud(clouds, { x: 3, y: 66, z: 0 }, { x: 7, y: 64, z: 0 }, { x: 0.5, y: 66, z: 0.5 }), true);
  assert.equal(flightThroughCloud(clouds, { x: 3, y: 66, z: 0 }, { x: 7, y: 64, z: 0 }, { x: 8.5, y: 64, z: 0.5 }), false, "in it already: its way out");
});

/** Runs `f` with the breathKnobs' `key` set to `on`, and puts it back (22d2). */
function knob<T>(key: "noDeeper" | "stepDown", on: boolean, f: () => T): T {
  const was = breathKnobs[key];
  breathKnobs[key] = on;
  try {
    return f();
  } finally {
    breathKnobs[key] = was;
  }
}

test("22d2 noDeeper: a bot in a cloud's room, out of it, plans no way through it (eval line run 4, z22d line run 4)", () => {
  // A floor 7 wide (z -3 to 3), a fresh cloud of radius 3 over its whole width at x 12.5; the bot 3.9 from its middle: within
  // its room (its reach 2 s on and the margin), out of the cloud. The goal beyond it.
  const at = new Vec3(12.5, 64, 0.5);
  const make = (): Bot => floorBot(new Vec3(8.6, 64, 0.5), [{ at, radius: 3 }], 26, 3);
  assert.equal(plan(floorBot(new Vec3(8.6, 64, 0.5), [], 26, 3), 20, 0).status, "success", "the way there without the cloud");
  const line = knob("noDeeper", false, () => plan(make(), 20, 0));
  assert.equal(line.status, "success", "the line: through the cloud at 20 a step");
  assert.ok(line.path.some((n) => across(n, at) < 3.3), "the line's way in the cloud's reach");
  const fix = knob("noDeeper", true, () => plan(make(), 20, 0));
  assert.notEqual(fix.status, "success", "no step deeper into the cloud from its room");
  // Standing in the cloud: its way out as before.
  const inside = floorBot(new Vec3(11.5, 64, 0.5), [{ at, radius: 3 }], 26, 3);
  assert.equal(knob("noDeeper", true, () => plan(inside, 2, 0)).status, "success", "out of it, back the way it came");
});

/** The neighbours one of the pathfinder's moves gives from `node`, with the clouds weighed as body.ts has them (22d2). */
function movesFrom(bot: Bot, move: "getMoveDiagonal" | "getMoveDown", node: Vec3, dir: { x: number; z: number } | null): Vec3[] {
  const movements = new Movements(bot);
  movements.canDig = true;
  (bot.pathfinder as unknown as { movements: Movements }).movements = movements;
  avoidBreathInPaths(bot);
  const neighbors: Vec3[] = [];
  const m = movements as unknown as Record<string, (...args: unknown[]) => void>;
  const from = new Move(node.x, node.y, node.z, 0, 0);
  if (dir) m[move](from, dir, neighbors);
  else m[move](from, neighbors);
  return neighbors.map((n) => new Vec3(n.x, n.y, n.z));
}

test("22d2 stepDown: a diagonal step down off a ledge into a cloud at its foot is not made (eval F run 4 at 414 s, z21a's gathering)", () => {
  // The floor a block higher west of x 4 (the feet at 65 there); a cloud of radius 2 at its foot, (4.5, 64, 3.5); the bot on the
  // ledge at (3, 65, 0), over its flat box. The diagonal step to (4, 64, 1) lands 2 from its middle, in it.
  const make = (): Bot => floorBot(new Vec3(3.5, 65, 0.5), [{ at: new Vec3(4.5, 64, 3.5), radius: 2 }], 26, 12, { x: 4, up: 1 });
  const line = knob("stepDown", false, () => movesFrom(make(), "getMoveDiagonal", new Vec3(3, 65, 0), { x: 1, z: 1 }));
  assert.deepEqual(line.map((n) => [n.x, n.y, n.z]), [[4, 64, 1]], "the line: the step down into the cloud");
  assert.deepEqual(knob("stepDown", true, () => movesFrom(make(), "getMoveDiagonal", new Vec3(3, 65, 0), { x: 1, z: 1 })), []);
  // The other way, to (4, 64, -1) 4 from its middle: made.
  assert.deepEqual(knob("stepDown", true, () => movesFrom(make(), "getMoveDiagonal", new Vec3(3, 65, 0), { x: 1, z: -1 })).map((n) => [n.x, n.y, n.z]), [[4, 64, -1]]);
});

test("22d2 stepDown: a dig down off a block over a cloud lands out of it or is not made", () => {
  // A block at (0, 65, 0) over the floor (63), the bot on it at feet 66; a cloud of radius 2 at (0.5, 64, 0.5) under it. The dig
  // of the block falls to feet 64, into the cloud (the dug block itself, a block over its box, is the pathfinder's own cell).
  const make = (): Bot => {
    const bot = floorBot(new Vec3(0.5, 66, 0.5), [{ at: new Vec3(0.5, 64, 0.5), radius: 2 }]);
    const floor = bot.blockAt.bind(bot);
    const stoneAt = floorBot(new Vec3(0.5, 64, 0.5), []).blockAt(new Vec3(0, 63, 0));
    (bot as unknown as { blockAt: (p: Vec3) => Block | null }).blockAt = (p: Vec3) => {
      if (Math.floor(p.x) === 0 && Math.floor(p.y) === 65 && Math.floor(p.z) === 0) return Object.assign(Object.create(Object.getPrototypeOf(stoneAt)), stoneAt, { position: new Vec3(0, 65, 0) }) as Block;
      return floor(p);
    };
    return bot;
  };
  const line = knob("stepDown", false, () => movesFrom(make(), "getMoveDown", new Vec3(0, 66, 0), null));
  assert.deepEqual(line.map((n) => [n.x, n.y, n.z]), [[0, 64, 0]], "the line: the dig down into the cloud");
  assert.deepEqual(knob("stepDown", true, () => movesFrom(make(), "getMoveDown", new Vec3(0, 66, 0), null)), []);
});
