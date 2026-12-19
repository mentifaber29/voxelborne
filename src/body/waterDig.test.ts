// Round wdig1 (docs/phases/wdig1.md): a dig from the water (waterDig.ts): where the block to stand on goes, and the keel's jump.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { REACH_KEEP, RISE_TO, SINK_BAND, keelStep, nearestOfCell, standCell } from "./waterDig";

type Cell = { name: string; boundingBox: string };
const water: Cell = { name: "water", boundingBox: "empty" };
const air: Cell = { name: "air", boundingBox: "empty" };
const stone: Cell = { name: "stone", boundingBox: "block" };

/** A pool: water from y `bottom` to `top` in x, z -2..2, stone round it and under it, air over it; `extra` cells over that. */
function pool(bottom: number, top: number, extra: Record<string, Cell> = {}): (p: Vec3) => Cell | null {
  return (p) => {
    const own = extra[`${p.x},${p.y},${p.z}`];
    if (own) return own;
    const inside = Math.abs(p.x) <= 2 && Math.abs(p.z) <= 2;
    if (p.y > top) return air;
    if (p.y < bottom) return stone;
    return inside ? water : stone;
  };
}

test("wdig1: in water two deep, the stand goes on the floor, its top one under the water's top", () => {
  // Water y -2..-1 on a floor at -3; the bot afloat with its feet at -1.4 (cell -2).
  const plan = standCell(pool(-2, -1), new Vec3(0.5, -1.4, 0.5), new Vec3(3, -2, 0), false);
  assert.ok(plan);
  assert.deepEqual(plan.cell, new Vec3(0, -2, 0));
  assert.equal(plan.top, -1);
  assert.deepEqual(plan.against, new Vec3(0, -3, 0), "the floor under it");
  // Standing on the floor with the eyes in the water (-2 + 1.62 = -0.38, in the top cell): a stand too.
  assert.ok(standCell(pool(-2, -1), new Vec3(0.5, -2, 0.5), new Vec3(3, -2, 0), true));
  // Standing in water one deep with the eyes out: none needed.
  assert.equal(standCell(pool(-1, -1), new Vec3(0.5, -1, 0.5), new Vec3(3, -1, 0), true), null);
});

test("wdig1: no stand in deep water with nothing beside the cell, nor beside a wall too far from the block", () => {
  // Eight deep, the bot in the middle: the cell under the top has water round it and under it.
  assert.equal(standCell(pool(-8, -1), new Vec3(0.5, -1.4, 0.5), new Vec3(3, -2, 0), false), null);
  // Beside the wall (x 2), the wall's block at the water's top: the wall's face beside the cell.
  const wall = standCell(pool(-8, -1), new Vec3(2.5, -1.4, 0.5), new Vec3(3, -1, 0), false);
  assert.ok(wall);
  assert.deepEqual(wall.against, new Vec3(3, -2, 0));
  // The wall's block under the stand's top beside it: the stand would hide it (its faces open to the water are behind the stand).
  assert.equal(standCell(pool(-8, -1), new Vec3(2.5, -1.4, 0.5), new Vec3(3, -3, 0), false), null);
  assert.equal(standCell(pool(-8, -1), new Vec3(2.5, -1.4, 0.5), new Vec3(3, -2, 0), false), null, "the wall's block at the stand's own level: hidden by it");
  // The block deep under the stand: out of reach from the eyes on it.
  assert.equal(standCell(pool(-8, -1), new Vec3(2.5, -1.4, 0.5), new Vec3(3, -7, 0), false), null);
});

test("wdig1: no stand far under the surface, under a ceiling, in the block's own cell, or out of the water", () => {
  // Feet four cells under the top: the swim up is the air reflex's, not a stand's.
  assert.equal(standCell(pool(-2, 4), new Vec3(0.5, -1.4, 0.5), new Vec3(3, 2, 0), false), null);
  // A block over the water's top in the column.
  assert.equal(standCell(pool(-2, -1, { "0,0,0": stone }), new Vec3(0.5, -1.4, 0.5), new Vec3(3, -2, 0), false), null);
  // The block to dig is the stand's cell (an ore under the water's top in the column).
  assert.equal(standCell(pool(-2, -1, { "0,-2,0": { name: "water", boundingBox: "empty" } }), new Vec3(0.5, -1.4, 0.5), new Vec3(0, -2, 0), false), null);
  assert.equal(standCell(pool(-2, -1), new Vec3(0.5, 0.2, 0.5), new Vec3(3, -2, 0), false), null, "feet in the air");
  // A chest beside and under the cell is no face to click (it opens).
  const chest: Cell = { name: "chest", boundingBox: "block" };
  assert.equal(standCell(pool(-8, -1, { "0,-3,0": chest }), new Vec3(0.5, -1.4, 0.5), new Vec3(3, -2, 0), false), null);
});

test("wdig1: the keel lets the bot sink, swims it up past the band, and never jumps standing or dry", () => {
  const at = (eyesY: number, reachNow = 3, onGround = false, inWater = true) => ({ inWater, onGround, eyesY, startEyesY: 10, reachNow });
  let s = { rising: false };
  let r = keelStep(s, at(9.5));
  assert.deepEqual(r, { rising: false, jump: false }, "within the band: let it sink");
  r = keelStep(s, at(10 - SINK_BAND - 0.01));
  assert.equal(r.jump, true, "under the band: up");
  s = { rising: r.rising };
  r = keelStep(s, at(9.6));
  assert.equal(r.jump, true, "still under the start's level: up");
  s = { rising: r.rising };
  r = keelStep(s, at(10 - RISE_TO + 0.01));
  assert.equal(r.jump, false, "back up: let go");
  assert.equal(keelStep({ rising: false }, at(9.9, REACH_KEEP + 0.1)).jump, true, "the block near the reach's end: up");
  assert.equal(keelStep({ rising: true }, at(5, 3, true)).jump, false, "standing: no jump");
  assert.equal(keelStep({ rising: true }, at(5, 3, false, false)).jump, false, "out of the water: none");
});

test("wdig1: the nearest point of a cell", () => {
  assert.equal(nearestOfCell(new Vec3(0.5, 0.5, 0.5), new Vec3(0, 0, 0)), 0);
  assert.ok(Math.abs(nearestOfCell(new Vec3(0.5, 2.62, 0.5), new Vec3(3, 0, 0)) - Math.hypot(2.5, 1.62)) < 1e-9);
});
