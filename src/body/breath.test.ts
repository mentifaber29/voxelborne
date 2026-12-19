import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { clearOf, exitDistance, inCloud, radiusIn, type BreathCloud } from "./breath";

const fireball = (radius = 3): BreathCloud => ({ id: 1, position: new Vec3(0.5, 60, 0.5), radius, growth: 4 / 30 });
const portal: BreathCloud = { id: 2, position: new Vec3(0.5, 60, 0.5), radius: 5, growth: 0 };

test("a fireball's cloud grows by 4 in 30 s and no further than 7; the portal's breath keeps its radius", () => {
  assert.equal(radiusIn(fireball(), 0), 3);
  assert.ok(Math.abs(radiusIn(fireball(), 15) - 5) < 1e-9);
  assert.equal(radiusIn(fireball(), 60), 7);
  assert.equal(radiusIn(portal, 15), 5);
});

test("the cloud reaches feet from 1.8 below its y to 0.5 above it, as the game's boxes meet", () => {
  const c = fireball();
  assert.ok(inCloud(c, { x: 0.5, y: 60, z: 0.5 }));
  assert.ok(inCloud(c, { x: 0.5, y: 60.45, z: 0.5 }));
  assert.ok(inCloud(c, { x: 0.5, y: 58.3, z: 0.5 }), "head in the cloud from below");
  // g1 4e round 2 run 4: a cloud 0.58 under the feet, in the block the bot stood on.
  assert.ok(!inCloud(c, { x: 0.5, y: 60.58, z: 0.5 }));
  assert.ok(!inCloud(c, { x: 0.5, y: 58.1, z: 0.5 }), "two below the cloud's y is under its box");
});

test("across, the middle within the radius it has half a second on, and the body's half width", () => {
  const c = fireball();
  assert.ok(inCloud(c, { x: 0.5 + 3.3, y: 60, z: 0.5 }));
  assert.ok(!inCloud(c, { x: 0.5 + 3.45, y: 60, z: 0.5 }));
});

test("a cell to go to is clear of the radius the cloud will have in 15 s, by a block, or out of its box above or below", () => {
  const c = fireball();
  // In 15 s the radius is 5: clear from more than 6 out.
  assert.ok(!clearOf(c, { x: 5, y: 60, z: 0 }));
  assert.ok(clearOf(c, { x: 7, y: 60, z: 0 }));
  assert.ok(clearOf(c, { x: 0, y: 61, z: 0 }), "one block up");
  assert.ok(clearOf(c, { x: 0, y: 58, z: 0 }), "two blocks down");
  assert.ok(!clearOf(c, { x: 0, y: 59, z: 0 }), "one block down: the head is in the cloud");
  assert.equal(exitDistance(c, { x: 7, y: 60, z: 0 }), 0);
  assert.ok(exitDistance(c, { x: 0, y: 60, z: 0 }) <= 1, "up is the short way from the middle");
});
