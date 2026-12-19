// Round 19f4 (docs/phases/19f4.md): the hold on a climb (78), the way down a column of climb plants (79), the ladder's care (80)
// and the lava guard's fall in a climbable (19f3's open point 9), without a server. The pure rules (gripWanted, descentKeys), the
// climb cells by the knobs, the plans over the plugin's A* line (19f3 as merged: its knobs on, 19f4's off) against fix, the walks
// as the plugin walks them (testing/planWalk.ts walkAsPlugin) with the hold and the climb down's keys, the hold and the guard on a
// bot with mineflayer's physics (testing/jumpLab.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Movements, goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { installLavaGuard } from "./lavaGuard";
import { labBot, labWorld } from "./testing/jumpLab";
import { plannerBot, walkAsPlugin } from "./testing/planWalk";
import { siteCells } from "./testing/siteFixture";
import { vinePlace } from "./testing/vinePlace19f2";
import { CLIMB_PLANTS, climbCells, climbControl, descentKeys, gripWanted, hangingMoveRefused, noClimbTraps, vineKnobs, type DescentState } from "./vines";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const AStar = require("mineflayer-pathfinder/lib/astar");
/* eslint-enable @typescript-eslint/no-require-imports */

const KNOBS_19F4 = ["hold", "descend", "ladders", "guard"] as const;

/** The arm: 19f3's knobs on, 19f4's on (fix) or off (line: 19f3 as merged). */
function withArm<T>(fix: boolean, f: () => T): T {
  const was = { ...vineKnobs };
  for (const k of Object.keys(vineKnobs) as Array<keyof typeof vineKnobs>) vineKnobs[k] = fix || !(KNOBS_19F4 as readonly string[]).includes(k);
  try {
    return f();
  } finally {
    Object.assign(vineKnobs, was);
  }
}

type SyncWorld = Bot["world"] & { setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void; getBlock: (p: Vec3) => { name: string; boundingBox: string } | null };

const stateIds = new Map<string, number>();
const stateId = (state: string): number => {
  let id = stateIds.get(state);
  if (id === undefined) {
    id = BlockFor.fromString(state, 0).stateId as number;
    stateIds.set(state, id);
  }
  return id;
};

function emptyWorld(cx0: number, cx1: number, cz0: number, cz1: number): SyncWorld {
  const w = new WorldFor(null).sync as SyncWorld;
  for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  return w;
}

type Cells = ReadonlyArray<readonly [number, number, number, number, number, number, string]>;
const Y = 100;
function boxWorld(boxes: Cells): SyncWorld {
  const w = emptyWorld(-2, 1, -2, 1);
  for (const [x0, y0, z0, x1, y1, z1, s] of [[-12, -1, -12, 12, -1, 12, "minecraft:stone"] as const, ...boxes]) {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) w.setBlockStateId(new Vec3(x, Y + y, z), stateId(s));
  }
  return w;
}

const VINE_EAST = "minecraft:vine[east=true,north=false,south=false,up=false,west=false]";
/** The server test's cliff (vines19f4.itest.ts cliffdown; 19f3's 6 high): stone `h` high from x 2 east, a vine column on its west face at z 0 from the floor. */
const cliffWorld = (h: number): SyncWorld =>
  boxWorld([
    [2, 0, -12, 12, h - 1, 12, "minecraft:stone"],
    [1, 0, 0, 1, h - 1, 0, VINE_EAST]
  ]);
/** The server test's ladderend: a wall 7 high, a ladder (1, 0..5, 0), a ledge beside its top (1, 5, 1). */
const ladderEndWorld = (): SyncWorld =>
  boxWorld([
    [2, 0, -12, 12, 6, 12, "minecraft:stone"],
    [1, 0, 0, 1, 5, 0, "minecraft:ladder[facing=west]"],
    [1, 5, 1, 1, 5, 1, "minecraft:stone"]
  ]);
/** The server test's ladderwork: the wall 7 high, a ladder 4 high (1, 0..3, 0). */
const ladderWorkWorld = (): SyncWorld =>
  boxWorld([
    [2, 0, -12, 12, 6, 12, "minecraft:stone"],
    [1, 0, 0, 1, 3, 0, "minecraft:ladder[facing=west]"]
  ]);

/** z19d-s5's place as the run had it (vinePlace) in a world in memory. */
function placeWorld(): SyncWorld {
  const place = vinePlace();
  const K = place.kept;
  const w = emptyWorld(Math.floor(K.x0 / 16) - 1, Math.floor(K.x1 / 16) + 1, Math.floor(K.z0 / 16) - 1, Math.floor(K.z1 / 16) + 1);
  for (const { p, state } of siteCells(place)) w.setBlockStateId(p, stateId(state));
  return w;
}

/** The plugin's Movements over the world (parkour, sprinting; no digging and no towers unless `work`), with the knobs' wrapper. */
function plannerMovements(w: SyncWorld, work = false): Movements {
  const bot = plannerBot(w);
  const m = new Movements(bot);
  m.canDig = work;
  m.allowParkour = true;
  m.allowSprinting = true;
  m.allow1by1towers = work;
  noClimbTraps(bot, m);
  return m;
}

type Moved = { x: number; y: number; z: number; parkour?: boolean; toBreak: Vec3[]; toPlace: Vec3[] };
const key = (n: Moved): string => `${n.x},${n.y},${n.z}${n.parkour ? " parkour" : ""}${n.toBreak.length ? " dig" : ""}${n.toPlace.length ? " place" : ""}`;

function planned(w: SyncWorld, from: [number, number, number], goal: goals.Goal, work = false): { status: string; path: Moved[] } {
  return new AStar(new Vec3(...from), plannerMovements(w, work), goal, 3000, 3000).compute() as { status: string; path: Moved[] };
}

// ---- the pure rules --------------------------------------------------------------------------------------------------------

test("19f4 (78): gripWanted: a climb cell at the feet over no floor, off the ground, out of a liquid; a ladder under is no floor", () => {
  const cells = [...CLIMB_PLANTS, "ladder"];
  const air = { name: "air", boundingBox: "empty" };
  const stone = { name: "stone", boundingBox: "block" };
  const ladder = { name: "ladder", boundingBox: "block" };
  const vine = { name: "vine", boundingBox: "empty" };
  assert.equal(gripWanted("vine", vine, false, false, cells), true, "mid-column");
  assert.equal(gripWanted("vine", air, false, false, cells), true, "the column's bottom cell over air");
  assert.equal(gripWanted("twisting_vines_plant", vine, false, false, cells), true, "a twisting vine");
  assert.equal(gripWanted("ladder", ladder, false, false, cells), true, "mid-ladder: the ladder under no floor");
  assert.equal(gripWanted("vine", stone, false, false, cells), false, "at the column's foot: the last block slid onto the floor");
  assert.equal(gripWanted("ladder", stone, false, false, cells), false, "a ladder's foot");
  assert.equal(gripWanted("vine", vine, true, false, cells), false, "on the ground");
  assert.equal(gripWanted("vine", vine, false, true, cells), false, "in a liquid");
  assert.equal(gripWanted("air", vine, false, false, cells), false, "the feet not in a climb cell");
  assert.equal(gripWanted("scaffolding", air, false, false, cells), false, "scaffolding: sneak in it goes down");
  assert.equal(gripWanted("vine", vine, false, false, []), false, "no climb cells (the knobs off)");
});

test("19f4 (80): the climb cells by the knobs: the plants with climb on (19f3), the ladder with ladders on", () => {
  const was = { ...vineKnobs };
  try {
    Object.assign(vineKnobs, { climb: false, ladders: false, plants: true });
    assert.deepEqual(climbCells(), []);
    Object.assign(vineKnobs, { climb: true, plants: false });
    assert.deepEqual(climbCells(), ["vine"]);
    Object.assign(vineKnobs, { climb: false, ladders: true });
    assert.deepEqual(climbCells(), ["ladder"]);
    Object.assign(vineKnobs, { climb: true, plants: true, ladders: true });
    assert.deepEqual(climbCells(), [...CLIMB_PLANTS, "ladder"]);
  } finally {
    Object.assign(vineKnobs, was);
  }
});

test("19f4 (79): descentKeys: in the column no key at all; the step onto it crouched to the rim, then every key let go to slip off", () => {
  const w = cliffWorld(16);
  const look = (p: Vec3): { name?: string; boundingBox?: string } | null => w.getBlock(p);
  const plant = (n: string | undefined): boolean => n !== undefined && CLIMB_PLANTS.includes(n);
  const state = (): DescentState => ({ creeping: false, last: null, still: 0 });
  // In the column, the next target straight under (the plugin aims a vine node with a lower next at its own cell's middle).
  const under = { x: 1.5, y: Y + 9, z: 0.5 };
  const mid = descentKeys(look, new Vec3(1.5, Y + 9.6, 0.5), false, under, state(), plant);
  assert.deepEqual(mid, { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false, phase: "column" }, "no key: it slides");
  const off = descentKeys(look, new Vec3(1.8, Y + 9.6, 0.5), false, under, state(), plant);
  assert.equal(off?.forward, false, "off its middle too: no forward (the lava guard follows a key held 8 ticks, across and out)");
  assert.equal(off?.jump, false, "no jump: in a climbable it climbs");
  assert.equal(descentKeys(look, new Vec3(1.5, Y + 3.6, 0.5), false, { x: 0.5, y: Y, z: 0.5 }, state(), plant), null, "the step out of the column: the plugin's keys");
  // Just off the rim: the feet over the column's top, falling into it.
  assert.equal(descentKeys(look, new Vec3(1.67, Y + 16, 0.5), false, { x: 1.5, y: Y + 15, z: 0.5 }, state(), plant)?.phase, "column", "over the top, off the ground");
  // The step onto the hold over the column's top from the cliff (its target one under: no top on the vine nor the air).
  const s = state();
  const hold = { x: 1.5, y: Y + 15, z: 0.5 };
  const creep = descentKeys(look, new Vec3(2.9, Y + 16, 0.5), true, hold, s, plant);
  assert.deepEqual(creep, { forward: true, back: false, left: false, right: false, jump: false, sprint: false, sneak: true, phase: "creep" }, "crouched toward the rim");
  assert.equal(descentKeys(look, new Vec3(2.8, Y + 16, 0.5), true, hold, s, plant)?.phase, "creep");
  // At the rim (the body's middle over the column, sneak holding it on the cliff's edge): still for two ticks, then let go.
  assert.equal(descentKeys(look, new Vec3(1.71, Y + 16, 0.5), true, hold, s, plant)?.phase, "creep", "the middle over the column: still the creep");
  assert.equal(descentKeys(look, new Vec3(1.71, Y + 16, 0.5), true, hold, s, plant)?.phase, "creep", "still once");
  const slip = descentKeys(look, new Vec3(1.71, Y + 16, 0.5), true, hold, s, plant);
  assert.deepEqual(slip, { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false, phase: "slip" }, "still twice: every key let go");
  assert.equal(descentKeys(look, new Vec3(1.69, Y + 16, 0.5), false, hold, s, plant)?.phase, "slip", "the slip's second tick, off the ground at the rim's height: still the slip");
  assert.equal(descentKeys(look, new Vec3(1.69, Y + 16, 0.5), true, hold, s, plant)?.phase, "slip", "the slip's third tick");
  assert.equal(descentKeys(look, new Vec3(1.69, Y + 16, 0.5), true, hold, s, plant)?.phase, "creep", "still standing after it: the creep again");
  // The plugin counts the hold reached a block over it at the rim (|dy| under 1): its next target the cell under, the body still at the rim.
  const rim = state();
  descentKeys(look, new Vec3(1.75, Y + 16, 0.5), true, hold, rim, plant);
  assert.equal(descentKeys(look, new Vec3(1.72, Y + 16, 0.5), false, hold, rim, plant)?.phase, "creep", "at the rim's height, off the ground (sneak in a climb cell): the creep goes on");
  // Not the climb down: a dig or a placing next, a target beside over a block, no target.
  assert.equal(descentKeys(look, new Vec3(2.9, Y + 16, 0.5), true, { ...hold, toPlace: [{}] }, state(), plant), null, "a placing next");
  assert.equal(descentKeys(look, new Vec3(-0.5, Y, 0.5), true, { x: 1.5, y: Y, z: 0.5 }, state(), plant), null, "the column's foot beside on the floor (a block under it)");
  assert.equal(descentKeys(look, new Vec3(2.9, Y + 16, 0.5), true, null, state(), plant), null, "no way");
});

// ---- the plans --------------------------------------------------------------------------------------------------------------

test("19f4 (79): the cliff 16 high: the line's plan holds no way down its vine column, the fix's climbs down it a cell at a time (nothing dug, placed or jumped) and walks off at its foot", () => {
  const w = cliffWorld(16);
  const goal = new goals.GoalNear(-8, Y, 0, 1);
  const line = withArm(false, () => planned(w, [6, Y + 16, 0], goal));
  assert.ok(!line.path.some((n) => n.x === 1 && n.z === 0 && n.y < Y + 16), `the line's plan holds no way down: ${line.path.map(key).join(" ")}`);
  const fix = withArm(true, () => planned(w, [6, Y + 16, 0], goal));
  assert.equal(fix.status, "success");
  const column = fix.path.filter((n) => n.x === 1 && n.z === 0).map((n) => n.y - Y);
  assert.deepEqual(column, [16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3], "onto the hold over its top, then down a cell at a time");
  assert.ok(fix.path.every((n) => n.toBreak.length === 0 && n.toPlace.length === 0 && !n.parkour), "nothing dug, placed or jumped");
  const last = fix.path[fix.path.length - 1];
  assert.ok(last.y === Y && goal.isEnd(last as unknown as Parameters<typeof goal.isEnd>[0]), `on the floor: ${key(last)}`);
  // From a hold the moves 19f3 refuses stay refused (the way down is none of them).
  fix.path.forEach((n, i) => {
    if (i > 0 && fix.path[i - 1].x === 1 && fix.path[i - 1].z === 0 && fix.path[i - 1].y < Y + 16) assert.equal(hangingMoveRefused(fix.path[i - 1], n), null, key(n));
  });
});

test("19f4 (79): z19d-s5's trunk, from the branch's leaves to its foot: the line's plan holds no way down the column, the fix's goes down it", () => {
  const w = placeWorld();
  const goal = new goals.GoalNear(-6053, 68, 10209, 1);
  const line = withArm(false, () => planned(w, [-6055, 85, 10208], goal));
  assert.ok(!line.path.some((n) => n.x === -6054 && n.z === 10208 && n.y < 84), `the line's plan holds no way down the column: ${line.path.map(key).join(" ")}`);
  const fix = withArm(true, () => planned(w, [-6055, 85, 10208], goal));
  assert.equal(fix.status, "success");
  assert.deepEqual(
    fix.path.filter((n) => n.x === -6054 && n.z === 10208).map((n) => n.y),
    [85, 84, 83, 82, 81, 80, 79, 78, 77, 76, 75, 74, 73, 72, 71],
    "onto the column's top from the leaves, then down it"
  );
  assert.ok(fix.path.every((n) => n.toBreak.length === 0 && n.toPlace.length === 0 && !n.parkour), "nothing dug, placed or jumped");
});

test("19f4 (79): the moves added: from the stand beside the column's top the step onto the hold, from a hold the climb down, once each; none with descend off", () => {
  const w = cliffWorld(16);
  const moves = (fix: boolean, at: [number, number, number]): Moved[] =>
    withArm(fix, () => (plannerMovements(w) as unknown as { getNeighbors(n: unknown): Moved[] }).getNeighbors({ x: at[0], y: at[1], z: at[2], remainingBlocks: 0, cost: 0, toBreak: [], toPlace: [] }));
  const free = (list: Moved[], x: number, y: number, z: number): number => list.filter((n) => n.x === x && n.y === y && n.z === z && n.toBreak.length === 0 && n.toPlace.length === 0).length;
  assert.equal(free(moves(false, [2, Y + 16, 0]), 1, Y + 16, 0), 0, "the line: no step onto the hold (the plugin places under it)");
  assert.equal(free(moves(true, [2, Y + 16, 0]), 1, Y + 16, 0), 1, "the fix: the step onto it");
  assert.equal(free(moves(false, [1, Y + 9, 0]), 1, Y + 8, 0), 0, "the line: no climb down");
  assert.equal(free(moves(true, [1, Y + 9, 0]), 1, Y + 8, 0), 1, "the fix: the climb down, once");
  assert.equal(free(moves(true, [1, Y + 9, 0]), 1, Y + 10, 0), 1, "the climb up kept (19f3)");
});

test("19f4 (80): a ladder column: the line's plan ends at its top cell (in the goal's range) and the body slides down after it; the fix's ends on the ledge beside", () => {
  const w = ladderEndWorld();
  const goal = new goals.GoalNear(1, Y + 6, 0, 1);
  const line = withArm(false, () => planned(w, [-6, Y, 0], goal));
  const fix = withArm(true, () => planned(w, [-6, Y, 0], goal));
  assert.equal(line.status, "success");
  assert.equal(fix.status, "success");
  assert.equal(key(line.path[line.path.length - 1]), `1,${Y + 5},0`, "the line: the ladder's top cell, a hold");
  assert.equal(key(fix.path[fix.path.length - 1]), `1,${Y + 6},1`, "the fix: the ledge");
  assert.deepEqual(fix.path.slice(0, line.path.length).map(key), line.path.map(key), "the same climb, on to the ledge");
  const lineWalk = withArm(false, () => walkAsPlugin(w, new Vec3(-5.5, Y, 0.5), line.path, 60));
  const fixWalk = withArm(true, () => walkAsPlugin(w, new Vec3(-5.5, Y, 0.5), fix.path, { restTicks: 60, grip: true }));
  assert.equal(lineWalk.end, "reached");
  assert.ok(lineWalk.slid > 0.5, `the line: no key held on the ladder, the body slides (${lineWalk.slid})`);
  assert.equal(fixWalk.end, "reached");
  assert.equal(fixWalk.restY, Y + 6, "the fix: on the ledge after the rest");
});

test("19f4 (80): a ladder shorter than its wall: from its holds the line plans a tower (placings from the hold over its top), the fix no move the body cannot make", () => {
  const w = ladderWorkWorld();
  const moves = (fix: boolean, y: number): Moved[] =>
    withArm(fix, () => (plannerMovements(w, true) as unknown as { getNeighbors(n: unknown): Moved[] }).getNeighbors({ x: 1, y: Y + y, z: 0, remainingBlocks: 64, cost: 0, toBreak: [], toPlace: [] }));
  for (const y of [2, 4]) {
    const line = moves(false, y);
    assert.ok(line.some((n) => n.toPlace.length > 0 || n.toBreak.length > 0), `the line offers work from (1, ${y}, 0): ${line.map(key).join(" ")}`);
    const fix = moves(true, y);
    for (const n of fix) assert.equal(hangingMoveRefused({ x: 1, y: Y + y, z: 0 }, n), null, `the fix from (1, ${y}, 0): ${key(n)}`);
    assert.ok(fix.some((n) => n.x === 1 && n.y === Y + y - 1 && n.z === 0), "down the ladder kept");
  }
  const line = withArm(false, () => planned(w, [-6, Y, 0], new goals.GoalBlock(6, Y + 7, 0), true));
  assert.ok(line.path.some((n, i) => i > 0 && line.path[i - 1].x === 1 && line.path[i - 1].z === 0 && n.toPlace.length > 0), `the line's plan towers from the ladder's top: ${line.path.map(key).join(" ")}`);
  const fix = withArm(true, () => planned(w, [-6, Y, 0], new goals.GoalBlock(6, Y + 7, 0), true));
  assert.ok(!fix.path.some((n, i) => i > 0 && fix.path[i - 1].x === 1 && fix.path[i - 1].z === 0 && fix.path[i - 1].y > Y && (n.toPlace.length > 0 || n.toBreak.length > 0)), `the fix's plan does no work from the ladder: ${fix.path.map(key).join(" ")}`);
});

// ---- the walks as the plugin walks them -------------------------------------------------------------------------------------

test("19f4 (78): a walk up the cliff's vine column cut mid-climb (every key let go): no grip, the body slides to the column's foot; with the grip it holds where it was", () => {
  const w = cliffWorld(6);
  const fix = withArm(true, () => planned(w, [-6, Y, 0], new goals.GoalBlock(6, Y + 6, 0)));
  assert.equal(fix.status, "success");
  for (const cut of [45, 55]) {
    const slide = withArm(true, () => walkAsPlugin(w, new Vec3(-5.5, Y, 0.5), fix.path, { cutAfter: cut, restTicks: 60 }));
    const held = withArm(true, () => walkAsPlugin(w, new Vec3(-5.5, Y, 0.5), fix.path, { cutAfter: cut, restTicks: 60, grip: true }));
    assert.ok(slide.cutY > Y + 1.5, `cut mid-column (${slide.cutY})`);
    assert.equal(slide.restY, Y, `no grip: down at the foot (${JSON.stringify(slide)})`);
    assert.equal(held.slid, 0, `the grip: nothing slid (${JSON.stringify(held)})`);
    assert.ok(held.restY >= held.cutY, "held at the cut's height");
    assert.equal(held.fall, 0);
  }
});

test("19f4 (79): the walk down the cliff's column as the plugin walks it: with the climb down's keys the body keeps to the column's middle and reaches the floor; the plugin's keys alone came within a hair of its edge", () => {
  const w = cliffWorld(16);
  const fix = withArm(true, () => planned(w, [6, Y + 16, 0], new goals.GoalNear(-8, Y, 0, 1)));
  const track = (descend: boolean): { walked: ReturnType<typeof walkAsPlugin>; off: number } => {
    let off = 0;
    const walked = withArm(true, () =>
      walkAsPlugin(w, new Vec3(6.5, Y + 16, 0.5), fix.path, {
        descend,
        trace: (_t, p) => {
          if (w.getBlock(p.floored())?.name === "vine" && p.y > Y + 4) off = Math.max(off, Math.hypot(p.x - 1.5, p.z - 0.5));
        }
      })
    );
    return { walked, off };
  };
  const keys = track(true);
  assert.equal(keys.walked.end, "reached");
  assert.equal(keys.walked.restY, Y, "on the floor");
  assert.ok(keys.walked.fall <= 3.1, `no fall past the plugin's own drop of 3 off the column's foot (${keys.walked.fall})`);
  assert.ok(keys.off <= 0.2, `kept to the column's middle (${keys.off.toFixed(3)} off at most)`);
  const plugin = track(false);
  assert.ok(plugin.off > 0.35, `the plugin's keys alone: ${plugin.off.toFixed(3)} off the middle, the column's edge 0.5`);
});

test("19f4 (79): z19d-s5's trunk, the walk down from the leaves with the climb down's keys reaches its foot", () => {
  const w = placeWorld();
  const fix = withArm(true, () => planned(w, [-6055, 85, 10208], new goals.GoalNear(-6053, 68, 10209, 1)));
  const walked = withArm(true, () => walkAsPlugin(w, new Vec3(-6054.5, 85, 10208.5), fix.path, { descend: true }));
  assert.equal(walked.end, "reached");
  assert.equal(walked.restY, 68);
  assert.ok(walked.fall <= 3.1, `the plugin's own drop of 3 at most (${walked.fall})`);
});

// ---- the hold and the guard on a bot with mineflayer's physics ---------------------------------------------------------------

/** A wall of stone east of x 1 from y 1, a vine column on its west face (x 0, z 0) from y 4 to `top`, a floor at y 0. */
function columnLab(top: number): { bot: ReturnType<typeof labBot>; world: ReturnType<typeof labWorld> } {
  const world = labWorld();
  world.fill(new Vec3(-10, 0, -10), new Vec3(10, 0, 10), "stone");
  world.fill(new Vec3(1, 1, -10), new Vec3(10, top + 1, 10), "stone");
  world.fill(new Vec3(0, 4, 0), new Vec3(0, top, 0), VINE_EAST);
  const bot = labBot(world.world, new Vec3(0.5, top, 0.5), Math.PI / 2);
  bot.entity.onGround = false;
  return { bot, world };
}

test("19f4 (78): climbControl on a bot in a vine column after a walk: with no key held and no way under way it holds sneak and the body stays; with hold off, or with no walk before (a climb by keys), it slides down; a key pressed lets go", () => {
  const run = (hold: boolean, walked = true): { y: number; y5: number; sneak: boolean; words: string[] } => {
    const { bot } = columnLab(16);
    // The walk's last tick in the column (the plugin's way under way), then stopped.
    let steering = walked;
    (bot as unknown as { pathfinder: { isMoving: () => boolean } }).pathfinder = { isMoving: () => steering };
    const words: string[] = [];
    bot.on("climb_hold" as never, ((w: string) => words.push(w)) as never);
    const tick = withArm(true, () => climbControl(bot, () => null));
    let y5 = NaN;
    const was = vineKnobs.hold;
    vineKnobs.hold = hold;
    try {
      for (let i = 0; i < 40; i++) {
        bot.tick();
        withArm(true, () => {
          vineKnobs.hold = hold;
          tick();
        });
        steering = false;
        if (i === 4) y5 = bot.entity.position.y;
      }
    } finally {
      vineKnobs.hold = was;
    }
    return { y: bot.entity.position.y, y5, sneak: bot.controlState.sneak, words };
  };
  const held = run(true);
  // (The lab's walk holds nothing: the body falls in the ticks before the hold, 0.23 in all.)
  assert.ok(held.y > 15.7 && Math.abs(held.y - held.y5) < 0.01, `held (${held.y5} at the 5th tick, ${held.y} at the 40th)`);
  assert.equal(held.sneak, true);
  assert.match(held.words[0] ?? "", /no key held: sneak held/);
  const slid = run(false);
  assert.ok(slid.y < 12, `slid (${slid.y})`);
  const unwalked = run(true, false);
  assert.ok(unwalked.y < 12, `no walk before: slid (${unwalked.y})`);
  assert.equal(unwalked.words.length, 0);
  // A key pressed (a new walk's): the hold lets go; sneak of another's is never let go by it.
  const { bot } = columnLab(16);
  let steering = true;
  (bot as unknown as { pathfinder: { isMoving: () => boolean } }).pathfinder = { isMoving: () => steering };
  const tick = withArm(true, () => climbControl(bot, () => null));
  withArm(true, () => {
    tick();
    assert.equal(bot.controlState.sneak, false, "the walk's tick: no hold");
    steering = false;
    tick();
    assert.equal(bot.controlState.sneak, true);
    bot.setControlState("forward", true);
    tick();
    assert.equal(bot.controlState.sneak, false, "a key pressed: let go");
    bot.setControlState("forward", false);
    tick();
    assert.equal(bot.controlState.sneak, true, "held again");
    bot.setControlState("sneak", true);
    assert.equal(tick.holding(), false, "sneak written by another: its");
    bot.setControlState("forward", true);
    tick();
    assert.equal(bot.controlState.sneak, true, "never let go by the hold");
  });
});

test("19f4 (guard): the lava guard counts no fall in a climbable: the step off a vine column's bottom (a drop of 3) after a slide of 12 down it; the line holds it back as a fall of 15, the fix lets it go", () => {
  const run = (guard: boolean): { y: number; stops: string[] } => {
    const { bot } = columnLab(16);
    const was = vineKnobs.guard;
    vineKnobs.guard = guard;
    try {
      const g = installLavaGuard(bot as unknown as Bot, { hookEmit: false });
      const stops: string[] = [];
      bot.on("lava_guard" as never, ((w: string) => stops.push(w)) as never);
      for (let i = 0; i < 200; i++) {
        bot.tick();
        // Down the column with no key, then out west off its bottom (the cell under the column air down to the floor).
        if (bot.entity.position.y < 5.5) {
          bot.entity.yaw = Math.PI / 2;
          bot.setControlState("forward", true);
        }
        g.settle();
      }
      return { y: bot.entity.position.y, stops };
    } finally {
      vineKnobs.guard = was;
    }
  };
  const line = run(false);
  assert.ok(line.y > 3, `the line: held in the column (${line.y.toFixed(2)})`);
  assert.match(line.stops[0] ?? "", /fall/);
  const fix = run(true);
  assert.equal(fix.y, 1, `the fix: on the floor (${fix.y.toFixed(2)})`);
});
