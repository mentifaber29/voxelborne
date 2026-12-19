import assert from "node:assert/strict";
import { test } from "node:test";
import { MotionTracker, aimAt, arrowHeightAt, solvePitch } from "./archery";

const degrees = (radians: number): number => (radians * 180) / Math.PI;

test("a level shot drops with distance, as arrows do", () => {
  const near = arrowHeightAt(0, 10);
  const far = arrowHeightAt(0, 30);
  assert.ok(near && far);
  assert.ok(near.dy < 0 && near.dy > -1, `10 blocks: ${near.dy}`);
  assert.ok(far.dy < near.dy - 1, `30 blocks: ${far.dy}`);
  assert.ok(Math.abs(near.ticks - 10 / 3) < 0.2, `about 3.4 ticks to 10 blocks: ${near.ticks}`);
});

test("the solved pitch puts the arrow through the point, on the flat arc", () => {
  for (const [distance, height] of [[8, 0], [20, 0], [25, 6], [15, -5], [35, 3]]) {
    const solution = solvePitch(distance, height);
    assert.ok(solution, `no solution for ${distance}, ${height}`);
    const at = arrowHeightAt(solution.pitch, distance);
    assert.ok(at && Math.abs(at.dy - height) < 0.05, `${distance}/${height}: off by ${at ? at.dy - height : "null"}`);
    assert.ok(degrees(solution.pitch) < 40, "the flat arc");
  }
  // Level at 20 blocks: aim a little above the target.
  const level = solvePitch(20, 0);
  assert.ok(level && degrees(level.pitch) > 0.5 && degrees(level.pitch) < 6, `pitch ${level && degrees(level.pitch)}`);
  assert.equal(solvePitch(400, 0), null, "out of range");
});

test("steep shots up at an end crystal on its pillar are solved, on the low arc", () => {
  // 30 up at 10 blocks, 45 up at 12, 20 up at 25: the pitch the arrow needs is well above 40 degrees.
  for (const [distance, height] of [[10, 30], [12, 45], [25, 20], [4, 30]]) {
    const solution = solvePitch(distance, height);
    assert.ok(solution, `no solution for ${distance}, ${height}`);
    const at = arrowHeightAt(solution.pitch, distance);
    assert.ok(at && Math.abs(at.dy - height) < 0.05, `${distance}/${height}: off by ${at ? at.dy - height : "null"}`);
    // The low arc: rising all the way, not coming down onto it.
    assert.ok(degrees(solution.pitch) > degrees(Math.atan2(height, distance)) - 0.01, "at least the straight line");
    assert.ok(solution.ticks < 25, `rising, not coming down: ${solution.ticks} ticks`);
  }
});

test("the high arc comes down onto the point from above, steeper than the low one", () => {
  // As from the ground beside a pillar up to its crystal.
  for (const [distance, height] of [[25, 18], [35, 30], [20, 25], [45, 40]]) {
    const low = solvePitch(distance, height);
    const high = solvePitch(distance, height, undefined, "high");
    assert.ok(low && high, `no solution for ${distance}, ${height}`);
    const at = arrowHeightAt(high.pitch, distance);
    assert.ok(at && Math.abs(at.dy - height) < 0.05, `${distance}/${height}: off by ${at ? at.dy - height : "null"}`);
    assert.ok(high.pitch > low.pitch + 0.2 && high.ticks > low.ticks, `${distance}/${height}: high ${degrees(high.pitch)} vs low ${degrees(low.pitch)}`);
  }
  assert.equal(solvePitch(400, 0, undefined, "high"), null, "out of range");
  // Close and low the lob would stay up for more than 5 s: none.
  assert.equal(solvePitch(10, 5, undefined, "high"), null, "longer than the flight limit");
});

test("a moving target is led by its flight time, and the aim faces it", () => {
  const from = { x: 0, y: 65, z: 0 };
  // North of the bot (-z) and walking east at 0.2 blocks per tick.
  const still = aimAt(from, { x: 0, y: 65, z: -20 });
  const moving = aimAt(from, { x: 0, y: 65, z: -20 }, { x: 0.2, y: 0, z: 0 });
  assert.ok(still && moving);
  assert.ok(Math.abs(still.yaw) < 1e-9, "north is yaw 0");
  assert.ok(moving.point.x > 1 && moving.point.x < 2, `led by about 7 ticks of walking: ${moving.point.x}`);
  assert.ok(moving.yaw < 0, "east of north is a negative yaw in mineflayer");
});

test("motion is told from recent positions, and a teleport is not motion", () => {
  const motion = new MotionTracker();
  motion.note({ x: 0, y: 64, z: 0 }, 1000);
  motion.note({ x: 1, y: 64, z: 0 }, 1500);
  const v = motion.velocity();
  assert.ok(Math.abs(v.x - 0.1) < 1e-9 && v.z === 0, JSON.stringify(v));
  motion.note({ x: 40, y: 64, z: 0 }, 1550);
  assert.deepEqual(motion.velocity(), { x: 0, y: 0, z: 0 });
});
