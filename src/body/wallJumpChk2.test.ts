// chk2 (wallJump.ts): the look turned before 13q's jump meets the wall's top face from the eyes of the jump's ticks, where a
// look taken in the air and clicked from the floor meets the wall's side (lookAudit8b's walls, OFF target).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { LOOK_FROM_RISE, cursorOnTop, wallTopLook } from "./wallJump";

/** A vanilla jump's feet over the floor after each tick (0.42 up, gravity 0.08, drag 0.98), until the landing. */
function jumpRises(): number[] {
  const out: number[] = [];
  let y = 0;
  let vy = 0.42;
  for (let i = 0; i < 20; i++) {
    y += vy;
    vy = (vy - 0.08) * 0.98;
    if (y <= 0) break;
    out.push(y);
  }
  return out;
}

/** The first face of the cells hit on the ray (slab test): "x-", "x+", "y-", "y+", "z-", "z+" with its cell, or null. */
function firstHit(eyes: Vec3, dir: Vec3, cells: Vec3[]): { cell: string; face: string } | null {
  let best: { t: number; cell: string; face: string } | null = null;
  for (const c of cells) {
    let tIn = -Infinity;
    let tOut = Infinity;
    let face = "";
    for (const axis of ["x", "y", "z"] as const) {
      const o = eyes[axis];
      const d = dir[axis];
      const lo = c[axis];
      const hi = c[axis] + 1;
      if (Math.abs(d) < 1e-12) {
        if (o < lo || o > hi) tIn = Infinity;
        continue;
      }
      const t1 = (lo - o) / d;
      const t2 = (hi - o) / d;
      const near = Math.min(t1, t2);
      if (near > tIn) {
        tIn = near;
        face = `${axis}${t1 < t2 ? "-" : "+"}`;
      }
      tOut = Math.min(tOut, Math.max(t1, t2));
    }
    if (tIn <= tOut && tIn > 0 && tIn < 4.5 && (!best || tIn < best.t)) best = { t: tIn, cell: c.toString(), face };
  }
  return best ? { cell: best.cell, face: best.face } : null;
}

// The bunker's east wall two high beside the feet's cell (0, 0, 0); the jump's block goes on its top (1, 2, 0).
const support = new Vec3(1, 1, 0);
const wall = [new Vec3(1, 0, 0), support];

for (const [dx, dz] of [[0, 0], [-0.1, 0], [0.1, 0], [0, 0.15], [0, -0.15]] as const) {
  test(`chk2: the look before the jump meets the wall's top from the jump's 2nd to 7th tick (stand ${0.5 + dx}, ${0.5 + dz})`, () => {
    const stand = new Vec3(0.5 + dx, 0, 0.5 + dz);
    const { point, eyes } = wallTopLook(stand, support);
    assert.equal(eyes.y, LOOK_FROM_RISE + 1.62);
    const dir = point.minus(eyes);
    const rises = jumpRises();
    // Ticks 2 to 7 (index 1 to 6): the feet 0.75 up rising to 1.18 falling; the click comes in the tick after 0.45 (the 2nd's).
    for (const rise of rises.slice(1, 7)) {
      const from = new Vec3(stand.x, rise + 1.62, stand.z);
      assert.deepEqual(firstHit(from, dir, wall), { cell: support.toString(), face: "y+" }, `feet ${rise.toFixed(2)} up`);
    }
  });
}

test("chk2: the same look from the eyes on the floor meets the wall's side (the line's OFF target)", () => {
  const stand = new Vec3(0.5, 0, 0.5);
  const { point, eyes } = wallTopLook(stand, support);
  const hit = firstHit(new Vec3(0.5, 1.62, 0.5), point.minus(eyes), wall);
  assert.equal(hit?.face, "x-");
});

test("chk2: a vanilla jump's rises (the model the test reads the ticks from)", () => {
  const rises = jumpRises();
  assert.ok(Math.abs(rises[0] - 0.42) < 1e-9);
  assert.ok(Math.max(...rises) > 1.24 && Math.max(...rises) < 1.26);
  assert.ok(rises.length >= 10 && rises.length <= 12);
});

test("chk2: the click's cursor is where the look meets the top face from the server's eyes", () => {
  const stand = new Vec3(0.5, 0, 0.5);
  const look = wallTopLook(stand, support);
  // From the eyes it was aimed from: the face's middle.
  const mid = cursorOnTop(look, look.eyes, support);
  assert.ok(mid && Math.abs(mid.x - 0.5) < 1e-9 && mid.y === 1 && Math.abs(mid.z - 0.5) < 1e-9);
  // From the jump's 2nd tick (feet 0.75 up): nearer the wall's edge, on the face, on the same line the raycast finds.
  const eyes = new Vec3(0.5, 0.7532 + 1.62, 0.5);
  const near = cursorOnTop(look, eyes, support);
  assert.ok(near && near.x > 0 && near.x < 0.3, `x ${near?.x}`);
  const hit = firstHit(eyes, look.point.minus(look.eyes), wall);
  assert.deepEqual(hit, { cell: support.toString(), face: "y+" });
  // From the floor's eyes the look does not meet the top: none.
  assert.equal(cursorOnTop(look, new Vec3(0.5, 1.62, 0.5), support), null);
});
