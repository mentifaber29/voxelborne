// Round 19f3 (docs/phases/19f3.md): a column of climb plants as a way up for the walk, without a server. The two pure rules (a
// node the body only hangs at, the moves it cannot make from one), the plugin's climbables by the knobs, no plan ending at a hold
// (endsOffHolds), and whole walks: the plugin's plan (its A* over its Movements) walked as the plugin walks it (its postProcessPath,
// its monitorMovement's key decision over prismarine's physics with the body's climbing world, blockSpeed.ts), line against fix,
// on z19d-s5's place (testing/vinePlace19f2) and on the server test's cliff (vines19f3.itest.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Movements, goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { plannerBot, walkAsPlugin } from "./testing/planWalk";
import { siteCells } from "./testing/siteFixture";
import { vinePlace } from "./testing/vinePlace19f2";
import { CLIMB_PLANTS, climbPlants, hangingMoveRefused, hangingNode, noClimbTraps, vineKnobs } from "./vines";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const AStar = require("mineflayer-pathfinder/lib/astar");
/* eslint-enable @typescript-eslint/no-require-imports */

const cells = (list: Array<[number, number, number]>): ((p: Vec3) => boolean) => {
  const set = new Set(list.map(([x, y, z]) => `${x},${y},${z}`));
  return (p) => set.has(`${p.x},${p.y},${p.z}`);
};

test("19f3: a node the body only hangs at: a climb plant at the feet or under them, nothing solid under the feet, no liquid at them", () => {
  const node = { x: 0, y: 64, z: 0 };
  const none = cells([]);
  assert.equal(hangingNode(cells([[0, 64, 0]]), none, none, node), true, "in a plant over air: mid-column");
  assert.equal(hangingNode(cells([[0, 64, 0], [0, 63, 0]]), none, none, node), true, "in a plant over a plant");
  assert.equal(hangingNode(cells([[0, 63, 0]]), none, none, node), true, "over the column's top plant, the feet in the air: the climb's last node");
  assert.equal(hangingNode(cells([[0, 64, 0]]), cells([[0, 63, 0]]), none, node), false, "in a plant on a block: a stand (the column's foot, a vine on a floor)");
  assert.equal(hangingNode(cells([[0, 64, 0]]), none, cells([[0, 64, 0]]), node), false, "a liquid at the feet: a swim, not a hold");
  assert.equal(hangingNode(cells([[1, 64, 0], [0, 65, 0]]), none, none, node), false, "plants beside and over the head only");
});

test("19f3: the moves the body cannot make from a hold: a dig or a placing, a parkour jump, a diagonal level or up; a climb, a step out, a drop stay", () => {
  const node = { x: 0, y: 64, z: 0 };
  assert.equal(hangingMoveRefused(node, { x: 1, y: 64, z: 0, toBreak: [{}] }), "work", "a dig: the plugin digs only on the ground");
  assert.equal(hangingMoveRefused(node, { x: 0, y: 65, z: 0, toPlace: [{}] }), "work", "a placing: a tower from a hold");
  assert.equal(hangingMoveRefused(node, { x: 3, y: 64, z: 0, parkour: true }), "jump", "a parkour jump: no take-off from a hold");
  assert.equal(hangingMoveRefused(node, { x: 1, y: 64, z: 1 }), "diagonal", "a diagonal level");
  assert.equal(hangingMoveRefused(node, { x: -1, y: 65, z: 1 }), "diagonal", "a diagonal up");
  assert.equal(hangingMoveRefused(node, { x: 1, y: 63, z: -1 }), null, "a diagonal down: a drop off the column");
  assert.equal(hangingMoveRefused(node, { x: 0, y: 65, z: 0 }), null, "the climb up");
  assert.equal(hangingMoveRefused(node, { x: 1, y: 64, z: 0 }), null, "a step out level");
  assert.equal(hangingMoveRefused(node, { x: 1, y: 65, z: 0, toBreak: [], toPlace: [] }), null, "a step out up, nothing to do");
  assert.equal(hangingMoveRefused(node, { x: 0, y: 63, z: 0 }), null, "down the column");
});

type SyncWorld = Bot["world"] & { setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void; getBlock: (p: Vec3) => { name: string } | null };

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

/** z19d-s5's place as the run had it (vinePlace) in a world in memory. */
function placeWorld(): SyncWorld {
  const place = vinePlace();
  const K = place.kept;
  const w = emptyWorld(Math.floor(K.x0 / 16) - 1, Math.floor(K.x1 / 16) + 1, Math.floor(K.z0 / 16) - 1, Math.floor(K.z1 / 16) + 1);
  for (const { p, state } of siteCells(place)) w.setBlockStateId(p, stateId(state));
  return w;
}

/** The server test's cliff (vines19f3.itest.ts GENERIC_19F3.cliff) on a stone floor at y 99: stone 6 high from x 2 east, one vine column on its west face at z 0. */
const CLIFF_Y = 100;
function cliffWorld(): SyncWorld {
  const w = emptyWorld(-2, 1, -2, 1);
  const boxes: Array<[number, number, number, number, number, number, string]> = [
    [-12, -1, -12, 12, -1, 12, "minecraft:stone"],
    [2, 0, -12, 12, 5, 12, "minecraft:stone"],
    [1, 0, 0, 1, 5, 0, "minecraft:vine[east=true,north=false,south=false,up=false,west=false]"]
  ];
  for (const [x0, y0, z0, x1, y1, z1, s] of boxes) for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) w.setBlockStateId(new Vec3(x, CLIFF_Y + y, z), stateId(s));
  return w;
}

/** The plugin's Movements over the world as the walk has them (parkour, sprinting, no 1 by 1 towers, no digging), with the knobs' wrapper. */
function plannerMovements(w: SyncWorld): Movements {
  const bot = plannerBot(w);
  const m = new Movements(bot);
  m.canDig = false;
  m.allowParkour = true;
  m.allowSprinting = true;
  m.allow1by1towers = false;
  noClimbTraps(bot, m);
  return m;
}

function withKnobs<T>(on: boolean, f: () => T): T {
  const was = { ...vineKnobs };
  for (const k of Object.keys(vineKnobs) as Array<keyof typeof vineKnobs>) vineKnobs[k] = on;
  try {
    return f();
  } finally {
    Object.assign(vineKnobs, was);
  }
}

test("19f3: the climb plants as the plugin's climbables by the knobs: none with climb off (the ladder alone), the vine with plants off, all six and the vine with both on", () => {
  const w = emptyWorld(-1, 0, -1, 0);
  const names = [...CLIMB_PLANTS, "ladder"];
  names.forEach((name, i) => w.setBlockStateId(new Vec3(i, 64, 0), stateId(`minecraft:${name}`)));
  const m = plannerMovements(w) as unknown as { getBlock(p: Vec3, dx: number, dy: number, dz: number): { climbable: boolean } };
  const climbable = (): string[] => names.filter((_, i) => m.getBlock(new Vec3(i, 64, 0), 0, 0, 0).climbable);
  const was = { ...vineKnobs };
  try {
    vineKnobs.climb = false;
    vineKnobs.plants = true;
    assert.deepEqual(climbable(), ["ladder"]);
    vineKnobs.climb = true;
    vineKnobs.plants = false;
    assert.deepEqual(climbable(), ["vine", "ladder"]);
    assert.deepEqual(climbPlants(), ["vine"]);
    vineKnobs.plants = true;
    assert.deepEqual(climbable(), [...CLIMB_PLANTS, "ladder"]);
    assert.equal(CLIMB_PLANTS.length, 7);
  } finally {
    Object.assign(vineKnobs, was);
  }
});

type Moved = { x: number; y: number; z: number; parkour?: boolean; toBreak: Vec3[]; toPlace: Vec3[] };
const key = (n: Moved): string => `${n.x},${n.y},${n.z}${n.parkour ? " parkour" : ""}${n.toBreak.length ? " dig" : ""}${n.toPlace.length ? " place" : ""}`;

function planned(w: SyncWorld, from: [number, number, number], goal: goals.Goal, endRule = true): { status: string; path: Moved[] } {
  const m = plannerMovements(w);
  if (!endRule) (m as unknown as { endRefused?: unknown }).endRefused = undefined;
  return new AStar(new Vec3(...from), m, goal, 20000, 20000).compute() as { status: string; path: Moved[] };
}

test("19f3: the cliff (the server test's generic place): the line's plan holds no climb up its vine column, the fix's climbs it (nothing dug, placed or jumped) and walks onto the top, no fall", () => {
  const w = cliffWorld();
  const from: [number, number, number] = [-6, CLIFF_Y, 0];
  const goal = new goals.GoalBlock(6, CLIFF_Y + 6, 0);
  const line = withKnobs(false, () => planned(w, from, goal));
  assert.ok(!line.path.some((n) => n.x === 1 && n.z === 0 && n.y > CLIFF_Y), `the line's plan holds no climb: ${line.path.map(key).join(" ")}`);
  const fix = withKnobs(true, () => planned(w, from, goal));
  assert.equal(fix.status, "success");
  assert.deepEqual(
    fix.path.filter((n) => n.x === 1 && n.z === 0).map((n) => n.y - CLIFF_Y),
    [0, 1, 2, 3, 4, 5, 6],
    "up the column a cell at a time"
  );
  assert.ok(fix.path.every((n) => n.toBreak.length === 0 && n.toPlace.length === 0 && !n.parkour), "nothing dug, placed or jumped");
  const walked = withKnobs(true, () => walkAsPlugin(w, new Vec3(-5.5, CLIFF_Y, 0.5), fix.path));
  assert.equal(walked.end, "reached");
  assert.ok(walked.fall < 0.5, `no fall: ${walked.fall}`);
  assert.equal(walked.restY, CLIFF_Y + 6, "on the top after the rest");
});

test("19f3: z19d-s5's bush (the server test's bushtop): the fix's plan climbs the vine column from the bush onto the small tree's canopy and walks it", () => {
  const w = placeWorld();
  const fix = withKnobs(true, () => planned(w, [-6042, 73, 10173], new goals.GoalNear(-6040, 78, 10173, 1)));
  assert.equal(fix.status, "success");
  assert.deepEqual(fix.path.map(key), ["-6042,74,10173", "-6042,75,10173", "-6042,76,10173", "-6042,77,10173", "-6042,78,10173", "-6041,78,10173"]);
  const walked = withKnobs(true, () => walkAsPlugin(w, new Vec3(-6041.5, 73, 10173.5), fix.path));
  assert.equal(walked.end, "reached");
  assert.equal(walked.restY, 78, "on the canopy after the rest");
});

test("19f3: z19d-s5's trunk (the server test's trunk): no plan ends at a hold; without the rule the plan ends hanging in the column and the body slides down after it, with it the plan ends on the branch's leaves", () => {
  const w = placeWorld();
  const goal = new goals.GoalNear(-6055, 85, 10208, 1);
  const from: [number, number, number] = [-6054, 68, 10209];
  const held = withKnobs(true, () => planned(w, from, goal, false));
  const ruled = withKnobs(true, () => planned(w, from, goal));
  assert.equal(held.status, "success");
  assert.equal(ruled.status, "success");
  assert.equal(key(held.path[held.path.length - 1]), "-6054,85,10208", "the run's server failure: the plan's end in the column, within the goal's range 1");
  assert.equal(key(ruled.path[ruled.path.length - 1]), "-6055,85,10208", "the branch's leaves");
  assert.deepEqual(ruled.path.slice(0, -1).map(key), held.path.map(key), "the same climb, one step on");
  const heldWalk = withKnobs(true, () => walkAsPlugin(w, new Vec3(-6053.5, 68, 10209.5), held.path));
  const ruledWalk = withKnobs(true, () => walkAsPlugin(w, new Vec3(-6053.5, 68, 10209.5), ruled.path));
  assert.equal(heldWalk.end, "reached");
  assert.ok(heldWalk.restY < 84, `hanging with no key: the body slides down (${heldWalk.restY})`);
  assert.equal(ruledWalk.end, "reached");
  assert.equal(ruledWalk.restY, 85, "on the leaves after the rest");
});

test("19f3: no move from a hold the body cannot make: mid-column on the trunk the fix's moves hold no dig, no placing, no parkour, no diagonal level or up; with climb off the plugin offers work or jumps from the same cell", () => {
  const w = placeWorld();
  const moves = (on: boolean): Moved[] =>
    withKnobs(on, () => (plannerMovements(w) as unknown as { getNeighbors(n: unknown): Moved[] }).getNeighbors({ x: -6054, y: 76, z: 10208, remainingBlocks: 64, cost: 0, toBreak: [], toPlace: [] }));
  assert.equal(w.getBlock(new Vec3(-6054, 76, 10208))?.name, "vine");
  assert.equal(w.getBlock(new Vec3(-6054, 75, 10208))?.name, "vine");
  const fix = moves(true);
  assert.ok(fix.some((n) => n.x === -6054 && n.y === 77 && n.z === 10208 && n.toPlace.length === 0), "the climb up kept");
  for (const n of fix) assert.equal(hangingMoveRefused({ x: -6054, y: 76, z: 10208 }, n), null, `a move the body cannot make from a hold: ${key(n)}`);
  const line = moves(false);
  assert.ok(line.some((n) => n.toPlace.length > 0 || n.toBreak.length > 0 || n.parkour), "the line offers work or jumps from the same cell");
});
