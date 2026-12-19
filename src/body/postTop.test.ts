// A fence post's top as a player clicks it (5w, vanilla.ts postTopSight): the outline 1 high, not the 1.5
// high collision the client's ray here meets. Seen from eyes above it with nothing else in the way; not
// from eyes below it; not with a block between; the other faces of a full block as before.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { faceSight, postHalfWidth } from "./vanilla";

type Box = [number, number, number, number, number, number];

/** A world of boxes by cell: a fence at (0, 0, 0) (its post and an east arm, 1.5 high), stone where asked. */
function world(stone: Array<[number, number, number]> = []) {
  const shapes = new Map<string, { name: string; boxes: Box[] }>();
  shapes.set("0,0,0", { name: "nether_brick_fence", boxes: [[0.375, 0, 0.375, 1, 1.5, 0.625]] });
  for (const [x, y, z] of stone) shapes.set(`${x},${y},${z}`, { name: "stone", boxes: [[0, 0, 0, 1, 1, 1]] });
  const getBlock = (p: Vec3) => {
    const s = shapes.get(`${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`);
    return s ? { name: s.name, position: p.floored(), shapes: s.boxes, boundingBox: "block" } : { name: "air", position: p.floored(), shapes: [], boundingBox: "empty" };
  };
  const raycast = (from: Vec3, dir: Vec3, range: number) => {
    let best: { t: number; hit: unknown } | null = null;
    for (const [k, s] of shapes) {
      const [cx, cy, cz] = k.split(",").map(Number);
      for (const b of s.boxes) {
        const lo = [cx + b[0], cy + b[1], cz + b[2]];
        const hi = [cx + b[3], cy + b[4], cz + b[5]];
        let t0 = 0;
        let t1 = range;
        let face = -1;
        const o = [from.x, from.y, from.z];
        const d = [dir.x, dir.y, dir.z];
        let ok = true;
        for (let i = 0; i < 3 && ok; i++) {
          if (Math.abs(d[i]) < 1e-12) {
            if (o[i] < lo[i] || o[i] > hi[i]) ok = false;
            continue;
          }
          let a = (lo[i] - o[i]) / d[i];
          let c = (hi[i] - o[i]) / d[i];
          let enter = d[i] > 0 ? [4, 0, 2][i] : [5, 1, 3][i];
          if (a > c) [a, c] = [c, a];
          if (a > t0) {
            t0 = a;
            face = enter;
          }
          if (c < t1) t1 = c;
          if (t0 > t1) ok = false;
        }
        if (ok && (!best || t0 < best.t)) best = { t: t0, hit: { name: s.name, position: new Vec3(cx, cy, cz), face, intersect: from.plus(dir.scaled(t0)) } };
      }
    }
    return best?.hit ?? null;
  };
  return { getBlock, raycast } as never;
}

test("a fence post's top is seen from eyes above it (2 off, the eyes 1.2 over the floor it stands on), not from eyes below its top, not past a block between", () => {
  assert.equal(postHalfWidth("nether_brick_fence"), 2 / 16);
  assert.equal(postHalfWidth("cobblestone_wall"), 4 / 16);
  assert.equal(postHalfWidth("oak_fence_gate"), null);
  assert.equal(postHalfWidth("stone"), null);
  const pos = new Vec3(0, 0, 0);
  const up = new Vec3(0, 1, 0);
  const above = faceSight(world(), new Vec3(-1.5, 1.2, 0.5), pos, up);
  assert.ok("sight" in above, JSON.stringify(above));
  if ("sight" in above) assert.equal(above.sight.point.y, 1, "the click on the outline's top");
  const below = faceSight(world(), new Vec3(-1.5, 0.9, 0.5), pos, up);
  assert.ok("why" in below && /above the eyes/.test(below.why), JSON.stringify(below));
  const blocked = faceSight(world([[-1, 1, 0]]), new Vec3(-1.5, 1.6, 0.5), pos, up);
  assert.ok("why" in blocked && /stone/.test(blocked.why), JSON.stringify(blocked));
  const far = faceSight(world(), new Vec3(-5.5, 1.5, 0.5), pos, up);
  assert.ok("why" in far && /beyond/.test(far.why), JSON.stringify(far));
});
