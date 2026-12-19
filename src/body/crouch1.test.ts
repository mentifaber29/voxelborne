// Round crouch1 (crouch.ts, docs/phases/crouch1.md): Toby's hole in the marketplace of 2026-12-15 as a world in memory, and
// two gaps of the same kind. The plugin's own A* with its movements as setupNavigation sets them (no dig, as in a building's
// box: keepClear.ts), with and without the crouching moves; and the plan walked a tick at a time in prismarine's physics with
// the crouch's box and keys.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { CROUCH_HEIGHT, crouchKeys, crouchKnobs, crouchStep, crouchTick, feetAt, installCrouch, planCrouchMoves, poseAt, STAND_HEIGHT, type CrouchCells, type CrouchMove } from "./crouch";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { siteRegistry, siteWorld, type SiteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): { status: string; path: CrouchMove[] } };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => CrouchMove;
const { Physics, PlayerState } = require("prismarine-physics");
/* eslint-enable @typescript-eslint/no-require-imports */

afterEach(() => {
  crouchKnobs.on = true;
});

type Cells = Record<string, string>;
const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/** A world of stone in the box given, the cells named in `open` as named; air outside the box over y 64, stone under it. */
function scene(box: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }, open: Cells): SiteWorld {
  const palette = ["minecraft:stone"];
  const index = (s: string): number => {
    const i = palette.indexOf(s);
    if (i >= 0) return i;
    palette.push(s);
    return palette.length - 1;
  };
  const rows: SiteFixture["rows"] = [];
  for (let y = box.y0; y <= box.y1; y++) {
    for (let z = box.z0; z <= box.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      for (let x = box.x0; x <= box.x1; x++) runs.push([x - box.x0, 1, index(open[key(x, y, z)] ?? "minecraft:stone")]);
      rows.push([y, z, runs]);
    }
  }
  const fixture: SiteFixture = { name: "crouch1", dim: "overworld", kept: box, from: "crouch1.test.ts", palette, rows };
  return siteWorld(fixture, (_x, y) => (y < 64 ? "minecraft:stone" : "minecraft:air"));
}

/**
 * Toby's hole (the trace of 2026-12-15, turns 46 to 63): the bottom slab he stood on at (271, 67, -34) over planks, the
 * floor's one open cell over him at (271, 69, -34), the marketplace's planks at y 69 west of it over a room on the stone at 65,
 * and a way out west at the stone's level to (266, 66, -34). Everything else is stone.
 */
function tobyHole(): SiteWorld {
  const o: Cells = {};
  o[key(271, 66, -34)] = "minecraft:oak_planks";
  o[key(271, 67, -34)] = "minecraft:oak_slab[type=bottom,waterlogged=false]";
  for (const y of [68, 69, 70]) o[key(271, y, -34)] = "minecraft:air";
  for (const x of [269, 270]) {
    for (const y of [66, 67, 68]) o[key(x, y, -34)] = "minecraft:air";
    o[key(x, 69, -34)] = "minecraft:oak_planks";
  }
  for (const x of [266, 267, 268]) for (const y of [66, 67]) o[key(x, y, -34)] = "minecraft:air";
  return scene({ x0: 264, x1: 274, y0: 64, y1: 71, z0: -36, z1: -32 }, o);
}

/** A corridor of top slabs over a floor of stone at y 64 (room 1.5 from 65), x 102 to 106, with two-high cells at its ends. */
function slabTunnel(ceiling = "minecraft:oak_slab[type=top,waterlogged=false]", floor: string | null = null): SiteWorld {
  const o: Cells = {};
  for (let x = 100; x <= 108; x++) {
    o[key(x, 65, 0)] = floor && x >= 102 && x <= 106 ? floor : "minecraft:air";
    o[key(x, 66, 0)] = x >= 102 && x <= 106 ? ceiling : "minecraft:air";
  }
  return scene({ x0: 98, x1: 110, y0: 64, y1: 68, z0: -2, z1: 2 }, o);
}

/** A bot over the world with what the plugin's Movements, A*, the physics and the crouch's tick read. */
function plannerBot(world: SiteWorld): Bot & { controlState: Record<string, boolean>; physics: { simulatePlayer(s: unknown, w: unknown): unknown } } {
  const controlState: Record<string, boolean> = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
  return {
    world,
    registry: siteRegistry,
    version: "1.21.11",
    entity: { id: 1, position: new Vec3(0, 0, 0), velocity: new Vec3(0, 0, 0), effects: {}, attributes: {}, onGround: true, yaw: 0, pitch: 0, height: 1.8, eyeHeight: 1.62 },
    entities: {},
    game: { minY: -64, height: 384, dimension: "minecraft:overworld" },
    inventory: { items: () => [], slots: [] },
    controlState,
    setControlState: (k: string, v: boolean) => void (controlState[k] = v),
    jumpTicks: 0,
    jumpQueued: false,
    physics: Physics(siteRegistry, world),
    blockAt: (p: Vec3) => world.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => true }
  } as never;
}

/** The walk's movements as setupNavigation sets them, no dig (a building's box), no block carried; the crouch's moves with `crouch`. */
function movementsOf(bot: Bot, crouch: boolean): Movements {
  const m = new Movements(bot);
  m.canDig = false;
  m.allowSprinting = true;
  m.allowParkour = true;
  m.allow1by1towers = true;
  m.maxDropDown = 4;
  m.dontCreateFlow = true;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  if (crouch) planCrouchMoves(m);
  return m;
}

function plan(world: SiteWorld, from: Vec3, goal: goals.Goal, crouch: boolean): { status: string; path: CrouchMove[] } {
  const bot = plannerBot(world);
  return new AStar(new Move(from.x, from.y, from.z, 0, 0), movementsOf(bot, crouch), goal, 8000, 8000).compute();
}

/** The world's cells as the crouch reads them. */
function cellsOf(world: SiteWorld): CrouchCells {
  return (x, y, z) => {
    const b = world.getBlock(new Vec3(x, y, z)) as unknown as { shapes?: number[][]; name: string } | null;
    if (!b?.shapes) return null;
    return { shapes: b.shapes, liquid: /water|lava/.test(b.name), avoid: false };
  };
}

/**
 * The plan walked from `start` at rest, a tick at a time: each tick the next node reached (the plugin's 0.35 across, under 1 up
 * or down) or walked to (the plugin's plain walk: forward, faced), then crouchTick's keys over it, then one tick of prismarine's
 * physics with the crouch's box (installCrouch). The highest top of the body under the planks (x < 271), the deepest fall, and
 * whether every node was reached.
 */
function walk(world: SiteWorld, start: Vec3, path: CrouchMove[], maxTicks = 600): { reached: boolean; at: Vec3; topUnder: number; crouchedTicks: number; ticks: number } {
  const bot = plannerBot(world);
  installCrouch(bot);
  bot.entity.position = start.clone();
  const cells = cellsOf(world);
  const targets = path.map((n) => Object.assign(n, { tx: n.x + 0.5, ty: n.crouch?.feet ?? feetAt(cells, n.x, n.y, n.z) ?? n.y, tz: n.z + 0.5 }));
  let topUnder = -Infinity;
  let crouchedTicks = 0;
  let t = 0;
  for (; t < maxTicks && targets.length > 0; t++) {
    const p = bot.entity.position;
    const next = targets[0];
    if (Math.abs(next.tx - p.x) <= 0.35 && Math.abs(next.tz - p.z) <= 0.35 && Math.abs(next.ty - p.y) < 1) {
      targets.shift();
      continue;
    }
    bot.entity.yaw = Math.atan2(-(next.tx - p.x), -(next.tz - p.z));
    Object.assign(bot.controlState, { forward: true, sprint: false, jump: false });
    // The node as the plugin's path holds it after postProcessPath: its target on top of its block.
    crouchTick(bot, { ...next, x: next.tx, y: next.ty, z: next.tz });
    const state = new PlayerState(bot, { ...bot.controlState });
    bot.physics.simulatePlayer(state, { getBlock: (q: Vec3) => world.getBlock(q) });
    state.apply(bot);
    if (bot.entity.height === CROUCH_HEIGHT) crouchedTicks++;
    if (bot.entity.position.x < 271) topUnder = Math.max(topUnder, bot.entity.position.y + (bot.entity.height ?? STAND_HEIGHT));
  }
  return { reached: targets.length === 0, at: bot.entity.position.clone(), topUnder, crouchedTicks, ticks: t };
}

test("the game's sizes: standing 1.8, crouching 1.5 (1.21.11's player dimensions)", () => {
  assert.equal(STAND_HEIGHT, 1.8);
  assert.equal(CROUCH_HEIGHT, 1.5);
});

test("Toby's hole: the feet on the slab's top, the one move out a crouch's drop west onto the stone, 1.5 of room over the slab", () => {
  const cells = cellsOf(tobyHole());
  const node = { x: 271, y: 68, z: -34 };
  assert.equal(feetAt(cells, node.x, node.y, node.z), 67.5);
  const west = crouchStep(cells, node, { x: -1, z: 0 }, 4);
  assert.deepEqual(west, { y: 66, feet: 66, from: 67.5 });
  for (const dir of [{ x: 1, z: 0 }, { x: 0, z: 1 }, { x: 0, z: -1 }]) assert.equal(crouchStep(cells, node, dir, 4), null, `no move ${JSON.stringify(dir)}`);
  // From the room's floor no crouch is wanted: three blocks of room.
  assert.equal(crouchStep(cells, { x: 270, y: 66, z: -34 }, { x: -1, z: 0 }, 4), null);
});

test("Toby's hole: with no dig (a building's box) the plugin alone has no path out (the run's 'no move from here'), the crouch has one", () => {
  const world = tobyHole();
  const from = new Vec3(271, 68, -34);
  const goal = new goals.GoalBlock(266, 66, -34);
  const line = plan(world, from, goal, false);
  assert.notEqual(line.status, "success", "the line: no path");
  const now = plan(world, from, goal, true);
  assert.equal(now.status, "success", `a path (${now.status})`);
  assert.deepEqual(now.path.map((n) => `${n.x},${n.y},${n.z}${n.crouch ? " crouch" : ""}`), ["270,66,-34 crouch", "269,66,-34", "268,66,-34", "267,66,-34", "266,66,-34"]);
});

test("Toby's hole walked: shift held to the slab's edge, let go there, the drop to the stone; never higher than 69 under the planks", () => {
  const world = tobyHole();
  const now = plan(world, new Vec3(271, 68, -34), new goals.GoalBlock(266, 66, -34), true);
  const r = walk(world, new Vec3(271.6, 67.5, -33.5), now.path);
  assert.ok(r.reached, `every node reached: at ${r.at} after ${r.ticks} ticks`);
  assert.ok(Math.abs(r.at.y - 66) < 0.01, `on the stone: ${r.at.y}`);
  assert.ok(r.topUnder <= 69 + 1e-6, `the body's top under the planks: ${r.topUnder}`);
  assert.ok(r.crouchedTicks > 0, "crouched on the way");
  // Off: the physics' standing box stops at the planks: no node reached in the time.
  crouchKnobs.on = false;
  const off = walk(world, new Vec3(271.6, 67.5, -33.5), now.path, 200);
  assert.ok(!off.reached && off.at.x > 270.9, `the line stands at the slab: ${off.at}`);
});

test("a corridor of top slabs (room 1.5): crossed crouching, level; with the knob off no path without a dig", () => {
  const world = slabTunnel();
  const goal = new goals.GoalBlock(108, 65, 0);
  assert.notEqual(plan(world, new Vec3(100, 65, 0), goal, false).status, "success");
  const now = plan(world, new Vec3(100, 65, 0), goal, true);
  assert.equal(now.status, "success");
  const crouched = now.path.filter((n) => n.crouch).map((n) => n.x);
  assert.deepEqual(crouched, [102, 103, 104, 105, 106], "the moves under the slabs crouch");
  const r = walk(world, new Vec3(100.5, 65, 0.5), now.path);
  assert.ok(r.reached, `walked through: at ${r.at}`);
  crouchKnobs.on = false;
  assert.notEqual(plan(world, new Vec3(100, 65, 0), goal, true).status, "success", "the knob off: no crouching move");
});

test("bottom slabs under the feet, stone two over the stone (room 1.5): crossed crouching, up the slab's half and down again", () => {
  const world = slabTunnel("minecraft:air", "minecraft:oak_slab[type=bottom,waterlogged=false]");
  const goal = new goals.GoalBlock(108, 65, 0);
  const now = plan(world, new Vec3(100, 65, 0), goal, true);
  assert.equal(now.status, "success");
  // The step down off the last slab begins crouched too (the plugin has no move from under the stone there).
  assert.deepEqual(now.path.filter((n) => n.crouch).map((n) => `${n.x},${n.y}`), ["102,66", "103,66", "104,66", "105,66", "106,66", "107,65"]);
  assert.ok(walk(world, new Vec3(100.5, 65, 0.5), now.path).reached);
});

test("no crouch where a crouching body does not fit (a carpet under, a top slab over: 1.44) nor where a standing one does", () => {
  const low = cellsOf(slabTunnel("minecraft:oak_slab[type=top,waterlogged=false]", "minecraft:white_carpet"));
  assert.equal(crouchStep(low, { x: 101, y: 65, z: 0 }, { x: 1, z: 0 }, 4), null);
  const open = cellsOf(slabTunnel("minecraft:air"));
  for (let x = 100; x < 108; x++) assert.equal(crouchStep(open, { x, y: 65, z: 0 }, { x: 1, z: 0 }, 4), null);
});

test("the pose: standing where it fits; forced crouching where only the crouch fits; crouching with shift held long enough", () => {
  const world = tobyHole();
  const get = (p: Vec3): { shapes?: number[][] } | null => world.getBlock(p) as never;
  assert.equal(poseAt(get, { x: 271.6, y: 67.5, z: -33.5 }, false), "stand", "under the open cell");
  assert.equal(poseAt(get, { x: 270.9, y: 67.5, z: -33.5 }, false), "crouch", "half under the planks: forced");
  assert.equal(poseAt(get, { x: 271.6, y: 67.5, z: -33.5 }, true), "crouch", "shift held");
  assert.equal(poseAt(get, { x: 269.5, y: 66, z: -33.5 }, false), "stand", "in the room");
});

test("the keys: shift held on a crouching move; off a ledge let go where the standing box does not fit or over the landing", () => {
  assert.deepEqual(crouchKeys({ drop: false, standingFits: false, overTarget: false }), { sneak: true });
  assert.deepEqual(crouchKeys({ drop: true, standingFits: true, overTarget: false }), { sneak: true });
  assert.deepEqual(crouchKeys({ drop: true, standingFits: false, overTarget: false }), { sneak: false });
  assert.deepEqual(crouchKeys({ drop: true, standingFits: true, overTarget: true }), { sneak: false });
});
