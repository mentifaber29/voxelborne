// A chase stops at a rim (5k): a step ahead with no floor over a deadly drop, or lava, stops the keys.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { deadlyAhead } from "./rimGuard";

/** A ledge: floor at y 100 for x <= 0 (feet 101), open air east of it down to `bottom` (lava or stone). */
function ledge(bottom: "lava" | "stone" | "none", depth = 70, extra: Record<string, string> = {}) {
  return (p: Vec3) => {
    const key = `${p.x},${p.y},${p.z}`;
    if (extra[key]) return { name: extra[key], boundingBox: extra[key] === "lava" || extra[key] === "air" ? "empty" : "block" };
    if (p.x <= 0 && p.y <= 100) return { name: "netherrack", boundingBox: "block" };
    if (p.x > 0 && p.y === 100 - depth) return bottom === "none" ? { name: "air", boundingBox: "empty" } : { name: bottom, boundingBox: bottom === "lava" ? "empty" : "block" };
    if (p.x > 0 && p.y < 100 - depth) return { name: "stone", boundingBox: "block" };
    return { name: "air", boundingBox: "empty" };
  };
}

test("moving toward a rim over a deadly drop or lava: stop; along it, away from it, or toward a short drop: go on", () => {
  const atRim = new Vec3(0.5, 101, 0.5);
  assert.equal(deadlyAhead(ledge("lava"), atRim, { x: 1, z: 0 }), true, "east, over 70 to lava");
  assert.equal(deadlyAhead(ledge("stone"), atRim, { x: 1, z: 0 }), true, "east, over 70 to stone: deadly too");
  assert.equal(deadlyAhead(ledge("lava"), atRim, { x: -1, z: 0 }), false, "west, away from it");
  assert.equal(deadlyAhead(ledge("lava"), atRim, { x: 0, z: 1 }), false, "along the rim");
  assert.equal(deadlyAhead(ledge("stone", 2), atRim, { x: 1, z: 0 }), false, "a step of 2 down: no rim");
  // 1.5 back from the rim, sprinting at it: the look ahead reaches it.
  assert.equal(deadlyAhead(ledge("lava"), new Vec3(-0.5, 101, 0.5), { x: 1, z: 0 }), true);
  assert.equal(deadlyAhead(ledge("lava"), new Vec3(-3.5, 101, 0.5), { x: 1, z: 0 }), false, "3.5 back: not yet");
  // A wall at the rim: no fall over it.
  assert.equal(deadlyAhead(ledge("lava", 70, { "1,101,0": "netherrack" }), atRim, { x: 1, z: 0 }), false, "a wall ahead");
  // Lava at the feet ahead (a pool on the ledge): stop.
  assert.equal(deadlyAhead(ledge("stone", 70, { "-2,101,0": "lava" }), new Vec3(-0.5, 101, 0.5), { x: -1, z: 0 }), true, "lava ahead on the ledge");
  // Standing still: no direction, nothing to stop.
  assert.equal(deadlyAhead(ledge("lava"), atRim, { x: 0, z: 0 }), false);
});
