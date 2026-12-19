// The spawn point kept (6e, item 2): no block (nor fluid) into its feet and head cells, no dig of the
// block under it, for every caller, the pathfinder's plan too (offline, mineflayer-pathfinder's A*).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { keptCells, noteSpawnPointSet, setSpawnPoint, spawnBreakCost, spawnDigRefusal, spawnPlaceCost, spawnPlaceRefusal, spawnPointOf } from "./spawnCell";

/** A move of the plan: the blocks it places (against a reference, through a face) and digs. */
type PlannedMove = Vec3 & { toPlace?: Array<{ x: number; y: number; z: number; dx: number; dy: number; dz: number }>; toBreak?: Vec3[] };

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("prismarine-registry")("1.21.11");
const BlockClass = require("prismarine-block")(registry) as { fromStateId(id: number, biome: number): Block };
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): { status: string; path: PlannedMove[] } };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
/* eslint-enable @typescript-eslint/no-require-imports */

const REPLY = "Set spawn point to -5999, 68, -3206 [0.0, 0.0] in minecraft:overworld for EvalBot";

test("the game's answer to /spawnpoint notes the spawn point; its feet and head cells take no block, the block under it is not dug; any other cell and another dimension are free", () => {
  const bot = { game: { dimension: "minecraft:overworld" } };
  assert.equal(spawnPlaceRefusal(bot, { x: -5999, y: 68, z: -3206 }), null, "none known yet");
  assert.equal(noteSpawnPointSet(bot, "Unknown command", "the start"), null);
  const spawn = noteSpawnPointSet(bot, REPLY, "the start");
  assert.deepEqual(spawn, { cell: { x: -5999, y: 68, z: -3206 }, dimension: "overworld", kind: "point", from: "the start" });
  assert.deepEqual(keptCells(spawn!), { free: [{ x: -5999, y: 68, z: -3206 }, { x: -5999, y: 69, z: -3206 }], whole: [{ x: -5999, y: 67, z: -3206 }] });
  // Server 5's r1: the cobblestone in the feet cell (a tower's block from the start), the respawn at the world spawn.
  assert.match(spawnPlaceRefusal(bot, { x: -5998.5, y: 68, z: -3205.5 }) ?? "", /^\(-5999, 68, -3206\) is your spawn point's room \(the start, at \(-5999, 68, -3206\)\): a block or a fluid there and the next respawn is at the world spawn/);
  assert.ok(spawnPlaceRefusal(bot, { x: -5999, y: 69, z: -3206 }), "the head cell");
  assert.equal(spawnPlaceRefusal(bot, { x: -6001, y: 68, z: -3208 }), null, "the run's crafting table, 2 off");
  assert.equal(spawnPlaceRefusal(bot, { x: -5999, y: 70, z: -3206 }), null, "over the head");
  assert.equal(spawnPlaceRefusal(bot, { x: -5999, y: 67, z: -3206 }), null, "the floor itself is no room");
  assert.match(spawnDigRefusal(bot, { x: -5999, y: 67, z: -3206 }) ?? "", /^\(-5999, 67, -3206\) is the block under your spawn point \(the start\): dug, the next respawn falls into the hole or is lost/);
  assert.equal(spawnDigRefusal(bot, { x: -5998, y: 67, z: -3206 }), null, "the block beside it");
  assert.equal(spawnDigRefusal(bot, { x: -5999, y: 66, z: -3206 }), null, "under the floor (no hole at the spawn while the floor stands)");
  // The pathfinder's rules: above its cut-off there, nothing elsewhere.
  assert.equal(spawnPlaceCost(bot)({ position: { x: -5999, y: 68, z: -3206 } }), 1000);
  assert.equal(spawnPlaceCost(bot)({ position: { x: -5999, y: 68, z: -3207 } }), 0);
  assert.equal(spawnBreakCost(bot)({ position: { x: -5999, y: 67, z: -3206 } }), 1000);
  assert.equal(spawnBreakCost(bot)({}), 0);
  // In the Nether the overworld's spawn cell is none of these.
  const inNether = { game: { dimension: "the_nether" } };
  setSpawnPoint(inNether, spawn);
  assert.equal(spawnPlaceRefusal(inNether, { x: -5999, y: 68, z: -3206 }), null);
  assert.equal(spawnDigRefusal(inNether, { x: -5999, y: 67, z: -3206 }), null);
  setSpawnPoint(bot, null);
  assert.equal(spawnPointOf(bot), null);
  assert.equal(spawnPlaceRefusal(bot, { x: -5999, y: 68, z: -3206 }), null);
});

test("a respawn anchor is not dug and the two cells over it stay free; a bed keeps nothing (the game stands the player up beside it)", () => {
  const bot = { game: { dimension: "the_nether" } };
  noteSpawnPointSet(bot, "Set spawn point to 100, 40, -20 [0.0, 0.0] in minecraft:the_nether for EvalBot", "the start's respawn anchor", "anchor");
  assert.match(spawnDigRefusal(bot, { x: 100, y: 40, z: -20 }) ?? "", /is the respawn anchor that holds your spawn point/);
  assert.ok(spawnPlaceRefusal(bot, { x: 100, y: 41, z: -20 }));
  assert.ok(spawnPlaceRefusal(bot, { x: 100, y: 42, z: -20 }));
  assert.equal(spawnPlaceRefusal(bot, { x: 101, y: 40, z: -20 }), null, "beside it");
  setSpawnPoint(bot, { cell: { x: 5, y: 64, z: 5 }, dimension: "overworld", kind: "bed", from: "the bed slept in" });
  const ow = { game: { dimension: "overworld" } };
  setSpawnPoint(ow, spawnPointOf(bot));
  assert.deepEqual(keptCells(spawnPointOf(ow)!), { free: [], whole: [] });
  assert.equal(spawnDigRefusal(ow, { x: 5, y: 63, z: 5 }), null);
});

/**
 * Stone at y 63 and below; the bot at (0, 64, 0) at the bottom of a 1-by-1 shaft two deep (stone at
 * y 64 and 65 round it), open above, carrying cobblestone: the way up is a tower (two blocks under
 * the feet) or a stair dug into the shaft's wall.
 */
function shaftBot(): Bot {
  const stone = registry.blocksByName.stone.defaultState as number;
  const air = registry.blocksByName.air.defaultState as number;
  const blockAt = (p: Vec3): Block => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    const shaft = x === 0 && z === 0;
    const solid = y <= 63 || (!shaft && y <= 65 && Math.abs(x) <= 6 && Math.abs(z) <= 6);
    const b = BlockClass.fromStateId(solid ? stone : air, 0);
    b.position = new Vec3(x, y, z);
    return b;
  };
  return {
    registry,
    version: "1.21.11",
    entity: { id: 1, position: new Vec3(0.5, 64, 0.5), effects: {}, onGround: true },
    entities: {},
    game: { minY: -64, height: 384, dimension: "overworld" },
    inventory: { items: () => [] },
    blockAt,
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

function planUp(bot: Bot, withRules: boolean): { status: string; placed: string[]; broken: string[] } {
  const movements = new Movements(bot);
  movements.canDig = true;
  movements.allow1by1towers = true;
  movements.allowParkour = false;
  if (withRules) {
    movements.exclusionAreasPlace.push(spawnPlaceCost(bot) as never);
    movements.exclusionAreasBreak.push(spawnBreakCost(bot) as never);
  }
  const astar = new AStar(new Move(0, 64, 0, 64, 0), movements, new goals.GoalBlock(3, 66, 0), 20000, 20000);
  const result = astar.compute();
  const key = (v: { x: number; y: number; z: number }): string => `${v.x},${v.y},${v.z}`;
  return {
    status: result.status,
    placed: result.path.flatMap((m) => (m.toPlace ?? []).map((p) => key({ x: p.x + p.dx, y: p.y + p.dy, z: p.z + p.dz }))),
    broken: result.path.flatMap((m) => (m.toBreak ?? []).map(key))
  };
}

test("the pathfinder's tower from the spawn cell (server 5's r1) is planned no more: out of a shaft at the start it digs a stair instead, and never the floor", () => {
  const bot = shaftBot();
  const before = planUp(bot, false);
  assert.equal(before.status, "success");
  assert.ok(before.placed.includes("0,64,0"), `without the rule the tower's first block goes into the start cell: ${JSON.stringify(before)}`);
  noteSpawnPointSet(bot, "Set spawn point to 0, 64, 0 [0.0, 0.0] in minecraft:overworld for EvalBot", "the start");
  const after = planUp(bot, true);
  assert.equal(after.status, "success", JSON.stringify(after));
  assert.ok(!after.placed.includes("0,64,0") && !after.placed.includes("0,65,0"), `no block into the spawn cell or over it: ${JSON.stringify(after)}`);
  assert.ok(!after.broken.includes("0,63,0"), "the floor whole");
  assert.ok(after.broken.length > 0, "a stair dug into the wall instead");
  setSpawnPoint(bot, null);
});
