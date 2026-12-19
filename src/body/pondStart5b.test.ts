// old5b (pondStart.ts): the way down for a start's column under a pond, from the dry ground nearest it and under the water.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { POND_UNDER_BED, pondBed, pondWay } from "./pondStart";

type Cell = { name: string; boundingBox: string };
const STONE: Cell = { name: "stone", boundingBox: "block" };
const WATER: Cell = { name: "water", boundingBox: "empty" };
const AIR: Cell = { name: "air", boundingBox: "empty" };

/** Ground's top at y 61 (feet at 62); a pond round (0, 0) of `radius` with its water from y 58 to 61 (the bed at 57). */
function world(radius: number, deep: Array<{ x: number; z: number; bed: number }> = []): (p: Vec3) => Cell | null {
  return (p) => {
    const hole = deep.find((d) => d.x === p.x && d.z === p.z);
    const wet = Math.hypot(p.x, p.z) <= radius || hole !== undefined;
    const bed = hole?.bed ?? 57;
    if (p.y > 61) return AIR;
    if (wet && p.y > bed) return WATER;
    return STONE;
  };
}

test("old5b: a column under a pond: the dry ground nearest it, the shaft dry, the tunnel 4 under the bed", () => {
  const blockAt = world(6);
  assert.equal(pondBed(blockAt, { x: 0, z: 0 }, 64), 57);
  const way = pondWay(blockAt, { x: 0, z: 0 }, { x: -40, y: 62, z: 0.5 });
  assert.ok(way, "a way");
  assert.equal(way.bed, 57);
  assert.equal(way.y, 57 - POND_UNDER_BED);
  assert.equal(way.stand.y, 62);
  const d = Math.hypot(way.stand.x, way.stand.z);
  // The shaft keeps one cell off the water (its 3 by 3 dry): 7 to 8 out, on the side the bot comes from.
  assert.ok(d >= 7 && d <= 8.5, `the stand ${way.stand} at ${d}`);
  assert.ok(way.stand.x < 0, `on the bot's side: ${way.stand}`);
});

test("old5b: no water over the column, or the bot below the bed already: no pond way (the walk and the stair as ever)", () => {
  assert.equal(pondWay(world(-1), { x: 0, z: 0 }, { x: -40, y: 62, z: 0 }), null);
  assert.equal(pondWay(world(6), { x: 20, z: 0 }, { x: -40, y: 62, z: 0 }), null, "the column on dry ground");
  assert.equal(pondWay(world(6), { x: 0, z: 0 }, { x: -2, y: 50, z: 0 }), null, "the bot under the bed");
});

test("old5b: a lake wider than the stand's reach: no pond way (the stair at the column as before)", () => {
  assert.equal(pondWay(world(20), { x: 0, z: 0 }, { x: -40, y: 62, z: 0 }), null);
});

test("old5b: the bed deeper on the way to the column: the tunnel 4 under that", () => {
  const blockAt = world(6, [{ x: -4, z: 0, bed: 50 }]);
  const way = pondWay(blockAt, { x: 0, z: 0 }, { x: -40, y: 62, z: 0.5 });
  assert.ok(way);
  assert.ok(way.stand.x < 0);
  assert.equal(way.y, 50 - POND_UNDER_BED);
});
