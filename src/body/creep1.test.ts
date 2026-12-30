// Round creep1 (docs/phases/creep1.md): a step near a creeper is dear to a walk in the stronghold, never forbidden (strongholdSearch.ts
// creeperStep, creeperWayKnobs): the pathfinder's own A* over rooms of stone, the rule among its step costs as insideWalk sets it.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { creeperStep, creeperWayKnobs } from "./strongholdSearch";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { siteRegistry, siteWorld, type SiteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): { status: string; path: Vec3[] } };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
const BlockFor = require("prismarine-block")(siteRegistry) as { fromString(s: string, biome: number): { stateId: number } };
/* eslint-enable @typescript-eslint/no-require-imports */

/** Stone, with the boxes of `open` (both corners in) air; x 0..47, y 0..15, z 0..47. */
function rooms(open: Array<[number, number, number, number, number, number]>, other: Record<string, string> = {}): SiteWorld {
  const K = { x0: 0, x1: 47, y0: 0, y1: 15, z0: 0, z1: 47 };
  const world = siteWorld({ kept: K, palette: ["minecraft:stone"], rows: [] } as unknown as SiteFixture, () => "minecraft:stone");
  const set = (p: Vec3, state: string): void => world.setBlockStateId(p, BlockFor.fromString(state, 0).stateId);
  for (const [x0, y0, z0, x1, y1, z1] of open) for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) set(new Vec3(x, y, z), "minecraft:air");
  for (const [k, state] of Object.entries(other)) set(new Vec3(...(k.split(",").map(Number) as [number, number, number])), state);
  return world;
}

/** `sword`: the walk digs as insideWalk lets it (a dig at INSIDE_DIG_COST), with an iron sword carried. */
function movementsOver(world: SiteWorld, creepers: Vec3[], sword = false): Movements {
  const bot = {
    world,
    registry: siteRegistry,
    version: "1.21.11",
    entity: { id: 1, position: new Vec3(0, 0, 0), effects: {}, onGround: true },
    entities: {},
    game: { minY: -64, height: 384, dimension: "minecraft:overworld" },
    inventory: { items: () => [], slots: [] },
    blockAt: (p: Vec3) => world.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => (sword ? { type: siteRegistry.itemsByName.iron_sword.id } : null), isMoving: () => false }
  } as unknown as Bot;
  const m = new Movements(bot);
  m.canDig = sword;
  if (sword) m.digCost = 20;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  (m as unknown as { exclusionAreasStep: unknown[] }).exclusionAreasStep.push(creeperStep(creepers));
  return m;
}

function plan(world: SiteWorld, creepers: Vec3[], from: Vec3, to: Vec3): { status: string; path: Vec3[] } {
  return new AStar(new Move(from.x, from.y, from.z, 0, 0), movementsOver(world, creepers), new goals.GoalBlock(to.x, to.y, to.z), 8000, 8000).compute();
}

function withCost<T>(cost: number, run: () => T): T {
  const was = creeperWayKnobs.stepCost;
  creeperWayKnobs.stepCost = cost;
  try {
    return run();
  } finally {
    creeperWayKnobs.stepCost = was;
  }
}

/** A corridor along x at z 20, 2 high; a creeper behind its wall. */
const CORRIDOR: [number, number, number, number, number, number] = [4, 4, 20, 40, 5, 20];
const FROM = new Vec3(5, 4, 20);
const TO = new Vec3(38, 4, 20);
const BEHIND = new Vec3(20.5, 4, 23.5);

test("creep1: the one way past a creeper behind the wall is taken; with 12e's 40 there is none", () => {
  const world = rooms([CORRIDOR]);
  const r = plan(world, [BEHIND], FROM, TO);
  assert.equal(r.status, "success");
  assert.equal(r.path.length, 33);
  assert.notEqual(withCost(40, () => plan(world, [BEHIND], FROM, TO)).status, "success", "the line");
});

test("creep1: a bot that stands near a creeper has a step to each side; with 12e's 40 none", () => {
  const m = movementsOver(rooms([CORRIDOR]), [BEHIND]);
  const at = new Move(20, 4, 20, 0, 0);
  const steps = (): number => (m as unknown as { getNeighbors(n: unknown): unknown[] }).getNeighbors(at).length;
  assert.equal(steps(), 2);
  assert.equal(withCost(40, steps), 0, "the line");
});

test("creep1: a way round the creeper is still taken where there is one", () => {
  // From the corridor's ends a second one 18 off: some 36 steps more.
  const world = rooms([CORRIDOR, [4, 4, 2, 4, 5, 20], [40, 4, 2, 40, 5, 20], [4, 4, 2, 40, 5, 2]]);
  const r = plan(world, [BEHIND], FROM, TO);
  assert.equal(r.status, "success");
  assert.ok(r.path.some((p) => p.z === 2), `round it: ${r.path.length} steps`);
  assert.ok(r.path.every((p) => BEHIND.distanceTo(p) > 7), "no step within 7 of it");
});

test("creep1: no move near a creeper costs more than the pathfinder's 100, stairs and diagonals up among them", () => {
  // An open room with a step up of one through its middle, the creeper in it.
  const m = movementsOver(rooms([[10, 4, 10, 30, 8, 30]], Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`20,4,${10 + i}`, "minecraft:stone"]))), [new Vec3(20.5, 5, 20.5)]);
  const moves = (m as unknown as { getNeighbors(n: unknown): Array<{ x: number; y: number; z: number; cost: number }> }).getNeighbors(new Move(19, 4, 20, 0, 0));
  const up = moves.filter((s) => s.y === 5);
  assert.equal(up.length, 3, "the step up and both diagonals up");
  const dearest = Math.max(...moves.map((s) => s.cost));
  assert.ok(dearest > 50 && dearest < 64, `the dearest ${dearest}`);
  const at20 = withCost(20, () => (m as unknown as { getNeighbors(n: unknown): Array<{ y: number }> }).getNeighbors(new Move(19, 4, 20, 0, 0)).filter((s) => s.y === 5).length);
  assert.equal(at20, 1, "at 20 the diagonals up are lost");
});

test("creep1: a web in the one way past a creeper is still cut", () => {
  const m = movementsOver(rooms([CORRIDOR], { "21,4,20": "minecraft:cobweb" }), [BEHIND], true);
  const moves = (m as unknown as { getNeighbors(n: unknown): Array<{ x: number; y: number; z: number; cost: number; toBreak: Vec3[] }> }).getNeighbors(new Move(20, 4, 20, 0, 0));
  const through = moves.find((s) => s.x === 21 && s.y === 4 && s.z === 20);
  assert.ok(through, "the step through the web");
  assert.equal(through.toBreak.length, 1);
  assert.ok(through.cost < 80, `its cost ${through.cost}`);
});
