// Round 8y, the owner's word on cobwebs: the pathfinder's own A* over z6c-s3's mineshaft (the fixture 8y-z6c-web, read
// from server 3's region file after the death), offline: with nav.ts's rules no step of a plan is a diagonal past a
// cobweb's corner (cobweb.ts diagonalPastWeb); the plugin alone plans the walks of the server test's "nook" and "cell"
// cases with one (the box in the web on the line, stuckWeb8y.itest.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { diagonalPastWeb } from "./cobweb";
import { keepOffLavaAndFire } from "./nav";
import { readSite } from "./testing/siteFixture";
import { siteRegistry, siteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): { status: string; path: Array<Vec3 & { toBreak: Vec3[] }> } };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
/* eslint-enable @typescript-eslint/no-require-imports */

const world = siteWorld(readSite("8y-z6c-web"), (_x, y) => (y < 0 ? "minecraft:deepslate" : "minecraft:air"));

/** A bot over the fixture's world with what the plugin's Movements and A* read (its world too: the web rule's state ids). */
function plannerBot(): Bot {
  return {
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
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

/** The walk's movements as setupNavigation sets them; with `rules`, nav.ts's step rules (keepOffLavaAndFire, 8y's among them). */
function plan(from: Vec3, goal: goals.Goal, rules: boolean): Array<Vec3 & { toBreak: Vec3[] }> {
  const bot = plannerBot();
  const m = new Movements(bot);
  m.canDig = true;
  m.allowSprinting = true;
  m.allowParkour = true;
  m.allow1by1towers = true;
  m.maxDropDown = 4;
  m.dontCreateFlow = true;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  if (rules) keepOffLavaAndFire(bot, m);
  const r = new AStar(new Move(from.x, from.y, from.z, 0, 0), m, goal, 8000, 8000).compute();
  assert.equal(r.status, "success", `a plan to the goal (${r.status})`);
  return [Object.assign(from.clone(), { toBreak: [] as Vec3[] }), ...r.path];
}

/** The plan's diagonal steps past a web's corner it does not dig: "from -> to past (web)". */
function pastWebs(path: Array<Vec3 & { toBreak: Vec3[] }>): string[] {
  const isWeb = (p: Vec3): boolean => world.getBlock(p)?.name === "cobweb";
  const out: string[] = [];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    if (Math.abs(dx) !== 1 || Math.abs(dz) !== 1) continue;
    const web = diagonalPastWeb(isWeb, a, { x: dx, z: dz }, b.y, b.toBreak ?? []);
    if (web) out.push(`${a} -> ${b} past ${web}`);
  }
  return out;
}

const NOOK_FROM = new Vec3(6285, -10, -13870);
const NOOK = new goals.GoalBlock(6284, -10, -13872);
const CELL_FROM = new Vec3(6279, -10, -13867);
const CELL = new goals.GoalBlock(6283, -10, -13872);

test("the fixture: the webs of the nook's and the ledge's corners where the server test's walks crossed them", () => {
  for (const p of [new Vec3(6284, -10, -13871), new Vec3(6282, -9, -13871), new Vec3(6283, -9, -13872)]) assert.equal(world.getBlock(p)?.name, "cobweb", `${p}`);
  assert.equal(world.getBlock(new Vec3(6283, -10, -13872))?.name, "air", "the broken spawner's cell");
});

test("8y: with nav.ts's rules no plan into the nook or the spawner's cell steps diagonally past a web's corner; the plugin alone does", () => {
  for (const [name, from, goal] of [["nook", NOOK_FROM, NOOK], ["cell", CELL_FROM, CELL]] as Array<[string, Vec3, goals.Goal]>) {
    const ruled = plan(from, goal, true);
    assert.deepEqual(pastWebs(ruled), [], `${name}: ${ruled.map((n) => n.toString()).join(" ")}`);
    const plain = plan(from, goal, false);
    assert.ok(pastWebs(plain).length > 0, `${name}, the plugin alone (the line's step): ${plain.map((n) => n.toString()).join(" ")}`);
  }
});
