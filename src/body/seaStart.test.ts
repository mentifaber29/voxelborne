// sea1 (seaStart.ts): the way down at a start's column under open water, its pure plan: the door on the bed beside the column,
// the hole in the column, the roof and what it is set against; the door's panel along the way to the hole (underwater.ts panelAlong).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { SEA_UNDER_BED, seaBedTop, seaHolePlan } from "./seaStart";
import { doorFacings, panelAlong } from "./underwater";

type Cell = { name: string; boundingBox: string; hardness?: number | null };
const STONE: Cell = { name: "stone", boundingBox: "block", hardness: 1.5 };
const GRAVEL: Cell = { name: "gravel", boundingBox: "block", hardness: 0.6 };
const WATER: Cell = { name: "water", boundingBox: "empty", hardness: 100 };
const AIR: Cell = { name: "air", boundingBox: "empty", hardness: 0 };
const KELP: Cell = { name: "kelp_plant", boundingBox: "empty", hardness: 0 };
const BEDROCK: Cell = { name: "bedrock", boundingBox: "block", hardness: null };

/** tobycm12's run 92: water from y 48 to 62, gravel at 47, stone under it; `at` puts other cells in. */
function ocean(at: Array<[number, number, number, Cell]> = [], bed = 47): (p: Vec3) => Cell | null {
  return (p) => {
    const own = at.find(([x, y, z]) => x === p.x && y === p.y && z === p.z);
    if (own) return own[3];
    if (p.y > 62) return AIR;
    if (p.y > bed) return WATER;
    if (p.y === bed) return GRAVEL;
    return STONE;
  };
}

const COLUMN = { x: -1596, z: -156 };

test("sea1: the bed under open water at the column", () => {
  assert.equal(seaBedTop(ocean(), -1596, -156, 64), 47);
  assert.equal(seaBedTop((p) => (p.y > 62 ? AIR : STONE), 0, 0, 64), null, "dry ground: no bed");
});

test("sea1: the owner's hole: a door beside the column on the bed, the hole 2 deep in the column, the roof over it against a helper", () => {
  const plan = seaHolePlan(ocean(), COLUMN, { x: -1593.5, y: 62, z: -155.5 }, 2);
  assert.ok(plan, "a plan");
  assert.equal(plan.bed, 47);
  // The door on the side the bot comes from (east), on the bed.
  assert.deepEqual(plan.door, new Vec3(-1595, 48, -156));
  assert.deepEqual(plan.side, [1, 0]);
  assert.deepEqual(plan.hole, [new Vec3(-1596, 47, -156), new Vec3(-1596, 46, -156)]);
  assert.deepEqual(plan.bottom, new Vec3(-1596, 46, -156));
  assert.deepEqual(plan.roof, new Vec3(-1596, 48, -156));
  // The helper on the bed across from the door, the roof set against it.
  assert.deepEqual(plan.helper, new Vec3(-1597, 48, -156));
  assert.deepEqual(plan.against, plan.helper);
  assert.deepEqual(plan.face, new Vec3(1, 0, 0));
  assert.equal(plan.y, 47 - SEA_UNDER_BED);
});

test("sea1: the bed higher beside the roof's cell: the roof set against it, no helper", () => {
  const plan = seaHolePlan(ocean([[-1596, 48, -157, STONE]]), COLUMN, { x: -1593.5, y: 62, z: -155.5 }, 2);
  assert.ok(plan);
  assert.equal(plan.helper, null);
  assert.deepEqual(plan.against, new Vec3(-1596, 48, -157));
  assert.deepEqual(plan.face, new Vec3(0, 0, 1));
});

test("sea1: depth 3: the roof in the bed's own top, set against the hole's wall across from the door", () => {
  const plan = seaHolePlan(ocean(), COLUMN, { x: -1593.5, y: 62, z: -155.5 }, 3);
  assert.ok(plan);
  assert.equal(plan.hole.length, 3);
  assert.deepEqual(plan.bottom, new Vec3(-1596, 45, -156));
  assert.deepEqual(plan.roof, new Vec3(-1596, 47, -156));
  assert.equal(plan.helper, null);
  assert.deepEqual(plan.against, new Vec3(-1597, 47, -156));
});

test("sea1: kelp where the door would go: a side with no plant first; seagrass on every side: dug out first", () => {
  const plan = seaHolePlan(ocean([[-1595, 48, -156, KELP]]), COLUMN, { x: -1593.5, y: 62, z: -155.5 }, 2);
  assert.ok(plan);
  assert.notDeepEqual(plan.door, new Vec3(-1595, 48, -156));
  assert.equal(plan.door.y, 48);
  assert.deepEqual(plan.plants, []);
  const SEAGRASS: Cell = { name: "seagrass", boundingBox: "empty", hardness: 0 };
  const weedy = ocean([[-1595, 48, -156, SEAGRASS], [-1597, 48, -156, SEAGRASS], [-1596, 48, -155, SEAGRASS], [-1596, 48, -157, SEAGRASS]]);
  const dug = seaHolePlan(weedy, COLUMN, { x: -1593.5, y: 62, z: -155.5 }, 2);
  assert.ok(dug);
  assert.deepEqual(dug.door, new Vec3(-1595, 48, -156), "the nearest side");
  assert.ok(dug.plants.some((c) => c.equals(dug.door)), "its seagrass dug out first");
  assert.ok(dug.helper && dug.plants.some((c) => c.equals(dug.helper!)), "the helper's too");
  // The cell over the hole: the door's table goes there when none is carried (the series' sixth trial without a door).
  const over = seaHolePlan(ocean([[-1596, 48, -156, SEAGRASS]]), COLUMN, { x: -1593.5, y: 62, z: -155.5 }, 2);
  assert.ok(over && over.plants.some((c) => c.equals(new Vec3(-1596, 48, -156))), "the plant over the hole dug out first");
});

test("sea1: no plan: dry ground, the bot under the bed, bedrock in the hole, water beside the hole", () => {
  const from = { x: -1593.5, y: 62, z: -155.5 };
  assert.equal(seaHolePlan((p) => (p.y > 62 ? AIR : STONE), COLUMN, from, 2), null, "no water over the column");
  assert.equal(seaHolePlan(ocean(), COLUMN, { x: -1596.5, y: 45, z: -155.5 }, 2), null, "the bot below the bed already");
  assert.equal(seaHolePlan(ocean([[-1596, 46, -156, BEDROCK]]), COLUMN, from, 2), null, "an unbreakable block in the hole");
  assert.equal(seaHolePlan(ocean([[-1596, 46, -157, WATER]]), COLUMN, from, 2), null, "water beside the hole's lower cell");
});

test("sea1: the tunnel's depth stops over the world's floor", () => {
  const plan = seaHolePlan(ocean([], -50), COLUMN, { x: -1593.5, y: 62, z: -155.5 }, 2, -52);
  assert.ok(plan);
  assert.equal(plan.y, -52);
});

test("sea1: the door's panel along the way to the hole, wherever in its cell the bot stands", () => {
  // The hole west of the door (along x): only the facings whose panel is on the north or south edge.
  for (const [rx, rz] of [[0.2, 0.5], [0.5, 0.5], [0.8, 0.35]]) {
    const yaws = doorFacings(rx, rz).filter((f) => panelAlong(f.yaw, [-1, 0])).map((f) => f.yaw);
    assert.deepEqual([...yaws].sort(), [0, Math.PI].sort(), `at ${rx}, ${rz}`);
  }
  // Along z: east or west.
  assert.deepEqual(doorFacings(0.5, 0.5).filter((f) => panelAlong(f.yaw, [0, 1])).map((f) => Math.abs(f.yaw)), [Math.PI / 2, Math.PI / 2]);
});

test("sea1: a door or a slab beside the roof's cell is nothing to set it against (a click on a door opens it)", () => {
  const DOOR = { name: "oak_door", boundingBox: "block", hardness: 3, shapes: [[0, 0, 0, 0.1875, 1, 1]] } as unknown as Cell;
  const plan = seaHolePlan(ocean([[-1597, 48, -156, DOOR]]), COLUMN, { x: -1593.5, y: 62, z: -155.5 }, 2);
  assert.ok(plan);
  assert.notDeepEqual(plan.against, new Vec3(-1597, 48, -156));
  assert.ok(plan.helper, "a helper of its own");
});
