import assert from "node:assert/strict";
import { test } from "node:test";
import { cellRisk, chooseCubeStep, cubeSize, keysFor, reachRadius, touchRadius, type CubeLookup, type CubeSeen } from "./cubeFight";

test("a cube's touch and the sword's reach by its size: a band to strike from without being touched (5x)", () => {
  // Big (4): hurts within about 2.2 of its centre, the sword reaches it from about 4.
  assert.ok(Math.abs(touchRadius(4) - 2.17) < 0.02, String(touchRadius(4)));
  assert.ok(Math.abs(reachRadius(4) - 4.04) < 0.02, String(reachRadius(4)));
  // Medium (2): 1.65 and 3.46; small (1): 1.39 and 3.05.
  assert.ok(Math.abs(touchRadius(2) - 1.65) < 0.02);
  assert.ok(Math.abs(reachRadius(2) - 3.46) < 0.03, String(reachRadius(2)));
  assert.ok(Math.abs(touchRadius(1) - 1.39) < 0.02);
  assert.ok(Math.abs(reachRadius(1) - 3.05) < 0.03, String(reachRadius(1)));
  for (const size of [1, 2, 4]) assert.ok(reachRadius(size) - touchRadius(size) > 1.4, `a band for size ${size}`);
  // The size from the metadata.
  assert.equal(cubeSize({ name: "magma_cube", metadata: Object.assign([], { 16: 2 }) }), 2);
  // None sent: the default, 1 (the server leaves out an entity's default data).
  assert.equal(cubeSize({ name: "magma_cube" }), 1);
  assert.equal(cubeSize({ name: "zombie" }), 0);
});

/** A floor of netherrack at y 63 (the feet at 64), with `lava` cells (x, z) of lava in the floor and `holes` with nothing below. */
function ground(lava: Array<[number, number]> = [], holes: Array<[number, number]> = []): CubeLookup {
  const isLava = new Set(lava.map(([x, z]) => `${x},${z}`));
  const isHole = new Set(holes.map(([x, z]) => `${x},${z}`));
  return (x, y, z) => {
    const k = `${x},${z}`;
    if (y >= 64) return { name: "air", boundingBox: "empty" };
    if (isLava.has(k)) return y >= 62 ? { name: "lava", boundingBox: "empty" } : { name: "netherrack", boundingBox: "block" };
    if (isHole.has(k)) return y > 40 ? { name: "air", boundingBox: "empty" } : { name: "netherrack", boundingBox: "block" };
    return { name: "netherrack", boundingBox: "block" };
  };
}

test("a cell beside lava or a drop is a risk, lava or a drop under it no place at all (5x)", () => {
  const lava = ground([[1, 0]]);
  assert.equal(cellRisk(lava, 1, 64, 0).ok, false, "lava under");
  const beside = cellRisk(lava, 0, 64, 0);
  assert.ok(beside.ok && beside.risk >= 3 && beside.why === "lava beside", JSON.stringify(beside));
  const two = cellRisk(lava, -1, 64, 0);
  assert.ok(two.ok && two.risk > 0 && two.risk < 3, JSON.stringify(two));
  assert.equal(cellRisk(lava, -3, 64, 0).risk, 0);
  const hole = ground([], [[1, 0]]);
  assert.equal(cellRisk(hole, 1, 64, 0).ok, false, "a deep drop");
  assert.ok(cellRisk(hole, 0, 64, 0).risk >= 1.5, "beside a deep drop");
});

test("the step: away from a cube about to touch, towards one out of reach, standing in the band; never towards the lava (5x)", () => {
  const flat = ground();
  const me = { x: 0.5, y: 64, z: 0.5 };
  const big = (x: number, z: number, airborne = false): CubeSeen => ({ id: 1, x, y: 64, z, size: 4, airborne });
  // A big one 1.5 east: on the bot, step west.
  const away = chooseCubeStep(flat, me, [big(2, 0.5)], big(2, 0.5));
  assert.ok(away && away.dx < 0, JSON.stringify(away));
  // A big one 3.2 east: in the band, stand.
  assert.equal(chooseCubeStep(flat, me, [big(3.7, 0.5)], big(3.7, 0.5)), null);
  // A big one 6 east: out of reach, towards it.
  const toward = chooseCubeStep(flat, me, [big(6.5, 0.5)], big(6.5, 0.5));
  assert.ok(toward && toward.dx > 0, JSON.stringify(toward));
  // A big one leaping in from 2.9: a step back from its landing.
  const leap = chooseCubeStep(flat, me, [big(3.4, 0.5, true)], big(3.4, 0.5, true));
  assert.ok(leap && leap.dx < 0, JSON.stringify(leap));
  // On a shelf with the lava west: the cube 1.5 east is not stepped back from into the lava; the
  // step goes aside (north or south), off the lava.
  const shelf = ground([[-1, -2], [-1, -1], [-1, 0], [-1, 1], [-1, 2], [-1, 3], [-2, -2], [-2, -1], [-2, 0], [-2, 1], [-2, 2], [-2, 3]]);
  const off = chooseCubeStep(shelf, me, [big(2, 0.5)], big(2, 0.5));
  assert.ok(off && off.dx >= 0 && off.dz !== 0, JSON.stringify(off));
  // Two smalls round it, one each side: the step that keeps out of both.
  const small = (id: number, x: number, z: number): CubeSeen => ({ id, x, y: 64, z, size: 1 });
  const between = chooseCubeStep(flat, me, [small(2, 1.5, 0.5), small(3, -0.5, 0.5)], small(2, 1.5, 0.5));
  assert.ok(between && between.dz !== 0, JSON.stringify(between));
});

test("the keys for a step with the bot facing a way (5x)", () => {
  // Facing north (yaw 0): a step south is "back", east "right", west "left".
  assert.deepEqual(keysFor(0, 0, 1), { forward: false, back: true, left: false, right: false });
  assert.deepEqual(keysFor(0, 1, 0), { forward: false, back: false, left: false, right: true });
  assert.deepEqual(keysFor(0, -1, 0), { forward: false, back: false, left: true, right: false });
  // Facing west (yaw pi/2): a step west is "forward", a step north "right".
  assert.deepEqual(keysFor(Math.PI / 2, -1, 0), { forward: true, back: false, left: false, right: false });
  assert.deepEqual(keysFor(Math.PI / 2, 0, -1), { forward: false, back: false, left: false, right: true });
  // A diagonal: two keys.
  const diag = keysFor(0, 0.7071, 0.7071);
  assert.ok(diag.back && diag.right, JSON.stringify(diag));
});
