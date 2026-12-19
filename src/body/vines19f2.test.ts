// Round 19f2 (docs/phases/19f2.md): vines in a walk, without a server. The two pure rules (a jump flying through a vine, a diagonal
// past a corner that a vine climbs out of the way), the plugin's own moves at z19d-s5's two stands on its place in memory
// (testing/vinePlace19f2), and whole walks: the plugin's plan (its A* over its Movements) walked with its own key decision
// (monitorMovement: canStraightLine, canSprintJump, canWalkJump) over prismarine's physics a tick at a time, line against fix, on
// the real place and on the server test's generic places (GENERIC_PLACES).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Movements, goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { plannerBot, walkPlan } from "./testing/planWalk";
import { siteCells } from "./testing/siteFixture";
import { GENERIC_PLACES, vinePlace, type GenericName } from "./testing/vinePlace19f2";
import { diagonalCornerInVine, jumpThroughVine, noClimbTraps, vineKnobs } from "./vines";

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

test("19f2: a parkour jump flies through a vine: one in a column between the take-off's and the landing's, at the feet's height or one over", () => {
  const node = { x: 0, y: 64, z: 0 };
  const east = { x: 4, y: 64, z: 0 };
  // z19d-s5's bush: the jump west over 4, vines in the columns it flies over.
  assert.deepEqual(jumpThroughVine(cells([[1, 64, 0]]), node, east), new Vec3(1, 64, 0), "at the feet's height in the first column over the gap");
  assert.deepEqual(jumpThroughVine(cells([[3, 65, 0]]), node, east), new Vec3(3, 65, 0), "one over in the last: the feet rise 1.25");
  assert.equal(jumpThroughVine(cells([[0, 64, 0], [0, 65, 0]]), node, east), null, "the take-off's own vines: a jump from a vine goes");
  assert.equal(jumpThroughVine(cells([[4, 64, 0], [4, 65, 0]]), node, east), null, "the landing's: a jump into one goes");
  assert.equal(jumpThroughVine(cells([[2, 66, 0], [2, 63, 0], [2, 64, 1], [5, 64, 0]]), node, east), null, "two over, under the floor, beside the line, past the landing: none");
  assert.deepEqual(jumpThroughVine(cells([[0, 63, -1]]), node, { x: 0, y: 63, z: -3 }), new Vec3(0, 63, -1), "a jump down north: from the landing's height up");
  assert.equal(jumpThroughVine(cells([]), node, east), null);
});

test("19f2: a diagonal past a corner that a vine climbs out of the way: the corner, the vine column on the other side, a block over the target's head", () => {
  const node = { x: 0, y: 64, z: 0 };
  const nw = { x: -1, z: -1 };
  // z19d-s5's first stand: north of the bot a leaf block at the head's height, west of it a vine column, a leaf block over the target's head.
  const vines = cells([[-1, 64, 0], [-1, 65, 0], [-1, 66, 0]]);
  const leaves = cells([[0, 65, -1], [-1, 66, -1]]);
  assert.deepEqual(diagonalCornerInVine(vines, leaves, node, nw, 64), new Vec3(-1, 64, 0), "the run's step");
  assert.equal(diagonalCornerInVine(vines, cells([[0, 65, -1]]), node, nw, 64), null, "no block over the target's head: the climb goes under nothing");
  assert.equal(diagonalCornerInVine(vines, cells([[-1, 66, -1]]), node, nw, 64), null, "no corner: the box meets nothing, the vine only slows it");
  assert.equal(diagonalCornerInVine(cells([[-1, 64, 0]]), leaves, node, nw, 64), null, "one vine, none over it");
  assert.equal(diagonalCornerInVine(cells([[0, 64, 0], [0, 65, 0]]), leaves, node, nw, 64), null, "the feet's own vines: a diagonal out of one goes");
  assert.equal(diagonalCornerInVine(vines, leaves, node, nw, 64, [{ x: 0, y: 65, z: -1 }]), null, "the corner dug by the step");
  assert.equal(diagonalCornerInVine(vines, leaves, node, nw, 64, [{ x: -1, y: 66, z: -1 }]), null, "the ceiling dug by the step");
  assert.deepEqual(
    diagonalCornerInVine(cells([[0, 64, -1], [0, 65, -1]]), cells([[-1, 64, 0], [-1, 66, -1]]), node, nw, 64),
    new Vec3(0, 64, -1),
    "the corner west, the vines north"
  );
  assert.equal(diagonalCornerInVine(cells([]), leaves, node, nw, 64), null);
});

type SyncWorld = Bot["world"] & { setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void; getBlock: (p: Vec3) => { name: string } };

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

/** The sky arena (testing/arena.ts: a barrier shell round 25 by 25, a stone floor) with its centre at (0, 100, 0) and a generic place laid in it. */
const ARENA_Y = 100;
function genericWorld(name: GenericName): SyncWorld {
  const w = emptyWorld(-2, 1, -2, 1);
  const at = (x: number, y: number, z: number, state: string): void => w.setBlockStateId(new Vec3(x, ARENA_Y + y, z), stateId(state));
  for (let x = -13; x <= 13; x++) {
    for (let z = -13; z <= 13; z++) {
      for (let y = -2; y <= 9; y++) {
        if (Math.abs(x) === 13 || Math.abs(z) === 13 || y === -2 || y === 9) at(x, y, z, "minecraft:barrier");
        else if (y === -1) at(x, y, z, "minecraft:stone");
      }
    }
  }
  for (const [x0, y0, z0, x1, y1, z1, state] of GENERIC_PLACES[name].boxes) {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) at(x, y, z, state);
  }
  return w;
}

/** The plugin's Movements over the world, as the walk has them for this (parkour, sprinting, no 1 by 1 towers), with the knobs' wrapper. */
function plannerMovements(w: SyncWorld, canDig: boolean): Movements {
  const bot = plannerBot(w);
  const m = new Movements(bot);
  m.canDig = canDig;
  m.allowParkour = true;
  m.allowSprinting = true;
  m.allow1by1towers = false;
  noClimbTraps(bot, m);
  return m;
}

type Moved = { x: number; y: number; z: number; parkour?: boolean; toBreak: Vec3[]; toPlace: Vec3[] };

function withKnobs<T>(on: boolean, f: () => T): T {
  const was = { ...vineKnobs };
  vineKnobs.jumps = on;
  vineKnobs.corners = on;
  try {
    return f();
  } finally {
    Object.assign(vineKnobs, was);
  }
}

const key = (n: Moved): string => `${n.x},${n.y},${n.z}${n.parkour ? " parkour" : ""}`;

test("19f2: z19d-s5's two stands in memory: the line plans the jump through the vines and the diagonal under the leaf, the fix not, and nothing else", () => {
  const w = placeWorld();
  const m = plannerMovements(w, true);
  const moves = (x: number, y: number, z: number): Moved[] =>
    (m as unknown as { getNeighbors(n: unknown): Moved[] }).getNeighbors({ x, y, z, remainingBlocks: 0, cost: 0, toBreak: [], toPlace: [] });
  // The bush (366.69 min): the feet's and the head's cells vines.
  assert.equal(w.getBlock(new Vec3(-6042, 73, 10173)).name, "vine");
  assert.equal(w.getBlock(new Vec3(-6042, 74, 10173)).name, "vine");
  const bushLine = withKnobs(false, () => moves(-6042, 73, 10173)).map(key);
  const bushFix = withKnobs(true, () => moves(-6042, 73, 10173)).map(key);
  assert.deepEqual(bushLine.filter((k) => !bushFix.includes(k)), ["-6046,73,10173 parkour"], "the run's jump west over 4 alone");
  assert.ok(bushFix.includes("-6042,73,10176 parkour"), "the jump south from the same vines, no vine over its gap, kept");
  assert.ok(bushFix.every((k) => bushLine.includes(k)), "no move added");
  // The first stand (366.06 min): air at the feet, a vine column west, leaves at the head's height north.
  const edgeLine = withKnobs(false, () => moves(-6030, 73, 10192)).map(key);
  const edgeFix = withKnobs(true, () => moves(-6030, 73, 10192)).map(key);
  // The run's step north-west and its twin north-east past the same leaf, the vine column (-6029, 73, 10192) on its other side.
  assert.deepEqual(edgeLine.filter((k) => !edgeFix.includes(k)).sort(), ["-6029,73,10191", "-6031,73,10191"]);
  assert.ok(edgeFix.includes("-6031,73,10192"), "the step west into the vine column kept");
});

function planAndWalk(w: SyncWorld, on: boolean, from: [number, number, number], to: [number, number, number], range: number): { plan: Moved[]; walked: string } {
  return withKnobs(on, () => {
    const start = new Vec3(...from);
    const result = new AStar(start, plannerMovements(w, false), new goals.GoalNear(to[0], to[1], to[2], range), 20000, 20000).compute() as { status: string; path: Moved[] };
    assert.equal(result.status, "success");
    return { plan: result.path, walked: walkPlan(w, start.offset(0.5, 0, 0.5), result.path) };
  });
}

test("19f2: the walks on the real place: the line's plan stands still at both stands with no key, the fix's walks on", () => {
  const w = placeWorld();
  const bush = { line: planAndWalk(w, false, [-6042, 73, 10173], [-6050, 73, 10170], 3), fix: planAndWalk(w, true, [-6042, 73, 10173], [-6050, 73, 10170], 3) };
  assert.equal(key(bush.line.plan[0]), "-6046,73,10173 parkour");
  assert.equal(bush.line.walked, "stuck before (-6046, 73, 10173) at (-6042, 73, 10173)");
  assert.equal(bush.fix.walked, "reached");
  const edge = { line: planAndWalk(w, false, [-6030, 73, 10192], [-6032, 73, 10186], 1), fix: planAndWalk(w, true, [-6030, 73, 10192], [-6032, 73, 10186], 1) };
  assert.equal(key(edge.line.plan[0]), "-6031,73,10191");
  assert.equal(edge.line.walked, "stuck before (-6031, 73, 10191) at (-6030, 73, 10192)");
  assert.equal(edge.fix.walked, "reached");
});

// The overhang's line stands still in memory only: on the server the bot comes to the corner with the walk's speed and goes past
// (4 of 4); from rest on the step's first cell (the corner) it stands still on the server too, as at the edge (docs/phases/19f2.md).
for (const name of ["grove", "passage", "canopy", "overhang", "corner"] as const) {
  const wedges = name === "canopy" || name === "overhang" || name === "corner";
  test(`19f2: the walk across the ${name} (the server test's generic place): ${wedges ? "the line's plan stands still in memory, the fix's walks" : "both walk, the fix's plan the line's"}`, () => {
    const w = genericWorld(name);
    const g = GENERIC_PLACES[name];
    const from: [number, number, number] = [g.start[0], ARENA_Y + g.start[1], g.start[2]];
    const to: [number, number, number] = [g.goal[0], ARENA_Y + g.goal[1], g.goal[2]];
    const line = planAndWalk(w, false, from, to, g.range);
    const fix = planAndWalk(w, true, from, to, g.range);
    assert.equal(fix.walked, "reached", `the fix's plan: ${fix.plan.map(key).join(" ")}`);
    if (wedges) {
      assert.match(line.walked, /^stuck before/, `the line's plan: ${line.plan.map(key).join(" ")}`);
    } else {
      assert.equal(line.walked, "reached");
      assert.deepEqual(fix.plan.map(key), line.plan.map(key), "no move of the line's plan taken out");
    }
  });
}
