// Round ladder1 (docs/phases/ladder1.md): a walk at a ladder's foot, without a server. The stronghold's room at (-12945, 30, -6488)
// as a small world: a ladder on a wall, a doorway in that wall beside it, a loft two over the floor with a hole for the ladder. The
// bot stood in the ladder's lowest cell with no key held. ladderCorner: no diagonal out of the ladder's cell round the wall's
// corner there; ladderFoot: the ladder's foot aimed at its floor. The pure rules, the plans, the walks as the plugin walks them
// (testing/planWalk.ts). vines.ts's header has the two causes, ladder1.itest.ts the server's walks.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Movements, goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { labWorld, type LabWorld } from "./testing/jumpLab";
import { plannerBot, pluginTargets, walkAsPlugin, type MemoryWorld, type PlannedMove } from "./testing/planWalk";
import { cornerOffClimb, ladderFootNodes, noClimbTraps, vineKnobs } from "./vines";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const AStar = require("mineflayer-pathfinder/lib/astar");

/** The fix (both knobs), one of the two, or the line (neither). */
function withArm<T>(corner: boolean, foot: boolean, f: () => T): T {
  const was = { ...vineKnobs };
  vineKnobs.ladderCorner = corner;
  vineKnobs.ladderFoot = foot;
  try {
    return f();
  } finally {
    Object.assign(vineKnobs, was);
  }
}

const Y = 60;
const LADDER = "minecraft:ladder[facing=north,waterlogged=false]";
/**
 * The room: the floor's top at Y, a wall over z 1 and 2 with a doorway at x -2 and -1, behind it open again; the ladder at (0, 0) on
 * the wall, 4 high; over the room (z 0 and less) a lid two over the floor (the loft's floor) with the ladder's hole in it.
 */
function room(lid = 2): LabWorld {
  const lab = labWorld();
  const at = (x: number, y: number, z: number): Vec3 => new Vec3(x, Y + y, z);
  lab.fill(at(-8, -1, -8), at(8, -1, 8), "stone");
  lab.fill(at(-8, 0, 1), at(8, 6, 1), "stone_bricks");
  lab.fill(at(-2, 0, 1), at(-1, 2, 1), "air");
  lab.fill(at(-8, lid, -8), at(8, lid, 0), "cobblestone");
  lab.fill(at(0, 0, 0), at(0, 3, 0), LADDER);
  return lab.world;
}

const memory = (w: LabWorld): MemoryWorld => w as unknown as MemoryWorld;
const move = (x: number, y: number, z: number): PlannedMove => ({ x, y: Y + y, z, toBreak: [], toPlace: [] });

function planned(w: LabWorld, from: [number, number], to: [number, number]): PlannedMove[] {
  const bot = plannerBot(memory(w));
  const m = new Movements(bot);
  m.canDig = false;
  m.allowParkour = false;
  noClimbTraps(bot, m);
  const r = new AStar(new Vec3(from[0], Y, from[1]), m, new goals.GoalBlock(to[0], Y, to[1]), 3000, 5000).compute() as { status: string; path: PlannedMove[] };
  assert.equal(r.status, "success");
  return r.path;
}

const cells = (path: readonly PlannedMove[]): string => path.map((n) => `${n.x},${n.z}`).join(" ");

test("ladder1: cornerOffClimb: the diagonal out of a climb cell past a solid corner with the cell beside it two high, and no other", () => {
  const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
  const of = (ladder: string[], solid: string[]): [(p: Vec3) => boolean, (p: Vec3) => boolean] => [(p) => ladder.includes(key(p.x, p.y, p.z)), (p) => solid.includes(key(p.x, p.y, p.z))];
  const ladder = [key(0, 0, 0), key(0, 1, 0), key(0, 2, 0)];
  const corner = [key(0, 0, 1), key(0, 1, 1)];
  const lid = key(-1, 2, 0);
  const dir = { x: -1, z: 1 };
  const node = { x: 0, y: 0, z: 0 };
  assert.deepEqual(cornerOffClimb(...of(ladder, [...corner, lid]), node, dir), new Vec3(0, 0, 1), "the stronghold's");
  assert.deepEqual(cornerOffClimb(...of(ladder, [key(0, 1, 1), lid]), node, dir), new Vec3(0, 1, 1), "a corner at the head alone");
  assert.equal(cornerOffClimb(...of(ladder, corner), node, dir), null, "no lid over the cell beside: it climbs a little and passes");
  assert.equal(cornerOffClimb(...of(ladder, [...corner, key(-1, 3, 0)]), node, dir), null, "a lid three over the floor");
  assert.equal(cornerOffClimb(...of(ladder, [lid]), node, dir), null, "no corner");
  assert.equal(cornerOffClimb(...of([], [...corner, lid]), node, dir), null, "no climb cell");
  assert.equal(cornerOffClimb(...of([key(0, 0, 0)], [...corner, lid, key(0, 2, 0)]), node, dir), null, "the own column's lid stops the climb too");
  assert.equal(cornerOffClimb(...of(ladder, [...corner, lid]), node, dir, [{ x: 0, y: 0, z: 1 }, { x: 0, y: 1, z: 1 }]), null, "the corner dug by the step");
  // The corner on the other side: the box passes the cell along z.
  assert.deepEqual(cornerOffClimb(...of(ladder, [key(-1, 0, 0), key(0, 2, 1)]), node, dir), new Vec3(-1, 0, 0));
});

test("ladder1: ladderFootNodes: the foot's node from the ladder's top to its floor beside the slab; the way down's, a hold's, a ladder of one block's and the nodes from the first work on are left", () => {
  const w = memory(room());
  const blockAt = (p: Vec3): { name: string; boundingBox?: string; shapes?: number[][] } | null => w.getBlock(p) as never;
  const line = withArm(false, false, () => pluginTargets(w, [move(-1, 0, 0), move(0, 0, 0), move(1, 0, 0)]));
  assert.deepEqual([line[1].x, line[1].y, line[1].z], [0.5, Y + 1, 0.703125], "the plugin's own aim: a block over the floor, toward the wall");
  assert.equal(ladderFootNodes(line, blockAt), 1);
  assert.deepEqual([line[1].x, line[1].y, line[1].z], [0.5, Y, 0.40625]);
  assert.deepEqual([line[0].x, line[0].y, line[0].z, line[2].x, line[2].y, line[2].z], [-0.5, Y, 0.5, 1.5, Y, 0.5], "its neighbours as they were");
  const down = withArm(false, false, () => pluginTargets(w, [move(0, 2, 0), move(0, 1, 0), move(0, 0, 0)]));
  assert.equal(ladderFootNodes(down, blockAt), 1, "of a way down the foot alone");
  assert.deepEqual(down.map((n) => n.y - Y), [2, 1, 0]);
  const up = withArm(false, false, () => pluginTargets(w, [move(0, 1, 0), move(0, 2, 0)]));
  assert.equal(ladderFootNodes(up, blockAt), 0, "a hold up the ladder");
  const work = [{ x: -1, y: Y, z: 0, toBreak: [1] }, { x: 0.5, y: Y + 1, z: 0.703125 }];
  assert.equal(ladderFootNodes(work, blockAt), 0);
  const lab = labWorld();
  lab.fill(new Vec3(-2, Y - 1, -2), new Vec3(2, Y - 1, 2), "stone");
  lab.set(new Vec3(0, Y, 0), LADDER);
  assert.equal(ladderFootNodes([{ x: 0.5, y: Y + 1, z: 0.703125 }], (p) => lab.world.getBlock(p) as never), 0, "a ladder of one block: its top is that aim too");
  // The other three walls.
  for (const [facing, x, z] of [["south", 0.5, 0.59375], ["west", 0.40625, 0.5], ["east", 0.59375, 0.5]] as const) {
    lab.fill(new Vec3(0, Y, 0), new Vec3(0, Y + 2, 0), `minecraft:ladder[facing=${facing},waterlogged=false]`);
    const t = withArm(false, true, () => pluginTargets(memory(lab.world), [move(0, 0, 0)]));
    assert.deepEqual([t[0].x, t[0].y, t[0].z], [x, Y, z], facing);
  }
});

test("ladder1 (ladderCorner): the plan from the ladder's foot to the doorway: the line's first step is the diagonal, the fix's go round the corner; with a lid three over the floor the diagonal stays", () => {
  const w = room();
  assert.equal(cells(withArm(false, false, () => planned(w, [0, 0], [-1, 2]))), "-1,1 -1,2");
  assert.equal(cells(withArm(true, false, () => planned(w, [0, 0], [-1, 2]))), "-1,0 -1,1 -1,2");
  assert.equal(cells(withArm(true, false, () => planned(room(3), [0, 0], [-1, 2]))), "-1,1 -1,2");
});

test("ladder1 (ladderCorner): the walk from the ladder's foot as the plugin walks it, from where the bot stood (0.1 off the cell's middle) and round it: the line finds no key; the fix goes", () => {
  const w = room();
  const walk = (fix: boolean, dx: number, dz: number): string => withArm(fix, fix, () => walkAsPlugin(memory(w), new Vec3(0.5 + dx, Y, 0.5 + dz), planned(w, [0, 0], [-1, 2]), { descend: true, restTicks: 0 }).end);
  for (const [dx, dz] of [[0.1, 0], [0.2, 0], [0.2, -0.1]] as const) assert.match(walk(false, dx, dz), /^stuck before \(-1, 60, 1\) at \(0, 60, 0\)/, `the line ${dx},${dz}`);
  for (const dx of [-0.2, -0.1, 0, 0.1, 0.2]) for (const dz of [-0.2, -0.1, 0]) assert.equal(walk(true, dx, dz), "reached", `the fix ${dx},${dz}`);
});

test("ladder1 (ladderFoot): a walk along the wall past the ladder's foot and into it: the line climbs the ladder on its way or stands at the slab's edge, the fix stays on the floor", () => {
  const w = memory(room(5));
  const run = (foot: boolean, plan: PlannedMove[], dx: number, dz: number): { end: string; top: number } =>
    withArm(true, foot, () => {
      let top = 0;
      const { end } = walkAsPlugin(w, new Vec3(1.5 + dx, Y, 0.5 + dz), plan, { descend: true, restTicks: 0, trace: (_t, p) => (top = Math.max(top, p.y - Y)) });
      return { end, top };
    });
  const past = [move(0, 0, 0), move(-1, 0, 0), move(-2, 0, 0)];
  const into = [move(0, 0, 0)];
  let climbed = 0;
  let stood = 0;
  for (const dx of [-0.2, 0.2]) {
    for (const dz of [-0.2, 0, 0.2]) {
      for (const plan of [past, into]) {
        const line = run(false, plan, dx, dz);
        if (line.end !== "reached") stood++;
        else if (line.top > 0.01) climbed++;
        const fix = run(true, plan, dx, dz);
        assert.deepEqual(fix, { end: "reached", top: 0 }, `the fix from ${dx},${dz} ${cells(plan)}`);
      }
    }
  }
  assert.ok(stood >= 2 && climbed >= 4, `the line stood ${stood} times and climbed ${climbed} times of 12`);
});

test("ladder1 (ladderFoot): up the ladder from beside its foot: the fix goes up from every start", () => {
  const w = memory(room());
  const up = [move(0, 0, 0), move(0, 1, 0), move(0, 2, 0)];
  for (const dx of [-0.2, 0, 0.2]) for (const dz of [-0.2, 0, 0.2]) assert.equal(withArm(true, true, () => walkAsPlugin(w, new Vec3(1.5 + dx, Y, 0.5 + dz), up, { descend: true, restTicks: 0 }).end), "reached", `${dx},${dz}`);
});
