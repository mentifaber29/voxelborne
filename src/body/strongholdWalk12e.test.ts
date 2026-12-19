// 12e: the stronghold's corridors as a walk over what the eyes have seen (strongholdWalk.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { FREE, SOLID, WATER } from "./caves";
import { reachedFrontiers, walkKey, walkReach, wayTo, walkCell } from "./strongholdWalk";

/** A small seen world: cells by "x,y,z" (unseen where not set), low cells (bottom slabs) apart. */
function world(): { set: (x: number, y: number, z: number, s: number) => void; stateAt: (x: number, y: number, z: number) => number; low: Set<string>; lowAt: (x: number, y: number, z: number) => boolean } {
  const cells = new Map<string, number>();
  const low = new Set<string>();
  return {
    set: (x, y, z, s) => void cells.set(`${x},${y},${z}`, s),
    stateAt: (x, y, z) => cells.get(`${x},${y},${z}`) ?? 0,
    low,
    lowAt: (x, y, z) => low.has(`${x},${y},${z}`)
  };
}

/** A corridor along x from x0 to x1 at feet height y (floor under it, air for feet and head, a ceiling over them). */
function corridor(w: ReturnType<typeof world>, x0: number, x1: number, y: number, z = 0): void {
  for (let x = x0; x <= x1; x++) {
    w.set(x, y - 1, z, SOLID);
    w.set(x, y, z, FREE);
    w.set(x, y + 1, z, FREE);
    w.set(x, y + 2, z, SOLID);
  }
}

const O = { x: 0, z: 0 };

test("a corridor walked by its cells, the way's cost the blocks", () => {
  const w = world();
  corridor(w, 0, 10, 5);
  const nodes = walkReach(w.stateAt, { x: 0, y: 5, z: 0 }, O);
  const end = nodes.get(walkKey(10, 5, 0, 0, 0));
  assert.ok(end);
  assert.equal(end.cost, 10);
  assert.equal(wayTo(nodes, walkKey(10, 5, 0, 0, 0)).length, 11);
});

test("a straight stair down (stairs and the blocks under them solid, open over them): the lower corridor reached, a level the old explorer never weighed", () => {
  const w = world();
  corridor(w, 0, 3, 10);
  // Steps down one a block from x 4 to x 10: the feet at 9 over x 4 ... 3 over x 10; tall and open over them.
  for (let i = 0; i <= 6; i++) {
    const x = 4 + i;
    const feet = 9 - i;
    for (let y = feet - 6; y < feet; y++) w.set(x, y, 0, SOLID);
    for (let y = feet; y <= 12; y++) w.set(x, y, 0, FREE);
  }
  for (let x = 3; x <= 3; x++) w.set(x, 12, 0, FREE);
  corridor(w, 11, 20, 3);
  w.set(11, 5, 0, FREE);
  const nodes = walkReach(w.stateAt, { x: 0, y: 10, z: 0 }, O);
  const bottom = nodes.get(walkKey(20, 3, 0, 0, 0));
  assert.ok(bottom, "the corridor 7 under reached");
  assert.ok(bottom.cost < 40, String(bottom.cost));
  // And back up from the bottom: the steps up one at a time.
  const back = walkReach(w.stateAt, { x: 20, y: 3, z: 0 }, O);
  assert.ok(back.get(walkKey(0, 10, 0, 0, 0)), "up the stair to the top corridor");
});

test("a spiral's half steps (bottom slabs): the feet in the slab's own cell, the two over it its room", () => {
  const w = world();
  // Floor at y 4 under x 0 and 1 (feet 5); a slab at (2, 5) (feet 5.5), a full block at (3, 5) (feet 6), a slab at (4, 6).
  for (const x of [0, 1]) {
    w.set(x, 4, 0, SOLID);
    w.set(x, 5, 0, FREE);
    w.set(x, 6, 0, FREE);
    w.set(x, 7, 0, FREE);
    w.set(x, 8, 0, SOLID);
  }
  w.set(2, 4, 0, SOLID);
  w.set(2, 5, 0, SOLID);
  w.low.add("2,5,0");
  w.set(2, 6, 0, FREE);
  w.set(2, 7, 0, FREE);
  w.set(2, 8, 0, SOLID);
  w.set(3, 5, 0, SOLID);
  w.set(3, 6, 0, FREE);
  w.set(3, 7, 0, FREE);
  w.set(3, 8, 0, FREE);
  w.set(4, 6, 0, SOLID);
  w.low.add("4,6,0");
  w.set(4, 7, 0, FREE);
  w.set(4, 8, 0, FREE);
  w.set(4, 9, 0, SOLID);
  assert.equal(walkCell(w.stateAt, 2, 5, 0, w.lowAt), "dry", "on the slab");
  assert.equal(walkCell(w.stateAt, 2, 6, 0, w.lowAt), null, "not the cell over the slab: the feet are in the slab's");
  assert.equal(walkCell(w.stateAt, 2, 5, 0), null, "without the low rule the slab is a wall");
  const nodes = walkReach(w.stateAt, { x: 0, y: 5, z: 0 }, O, {}, w.lowAt);
  assert.ok(nodes.get(walkKey(4, 6, 0, 0, 0)), "up the half steps to the second slab");
  const none = walkReach(w.stateAt, { x: 0, y: 5, z: 0 }, O);
  assert.equal(none.get(walkKey(4, 6, 0, 0, 0)), undefined, "the old rule: the slabs no floor, the way stops");
});

test("a wall between two corridors: the far one is not reached, and its frontier is not gone to across the wall", () => {
  const w = world();
  corridor(w, 0, 10, 5, 0);
  corridor(w, 0, 10, 5, 2);
  for (let x = 0; x <= 10; x++) for (let y = 4; y <= 7; y++) w.set(x, y, 1, SOLID);
  const nodes = walkReach(w.stateAt, { x: 0, y: 5, z: 0 }, O);
  assert.equal(nodes.get(walkKey(5, 5, 2, 0, 0)), undefined);
  // A frontier beside the far corridor's end and one at the near corridor's end.
  const far = { keys: [walkKey(11, 5, 2, 0, 0)], size: 40 };
  const near = { keys: [walkKey(11, 5, 0, 0, 0)], size: 3 };
  const got = reachedFrontiers(nodes, [far, near], O);
  assert.equal(got.length, 1);
  assert.equal(got[0].group, near);
  assert.equal(got[0].node.x, 10);
});

test("a flooded stretch: swum through when it is short, not when it is longer than the air", () => {
  const flooded = (length: number): ReturnType<typeof world> => {
    const w = world();
    corridor(w, 0, 3, 5);
    for (let x = 4; x < 4 + length; x++) {
      w.set(x, 4, 0, SOLID);
      w.set(x, 5, 0, WATER);
      w.set(x, 6, 0, WATER);
      w.set(x, 7, 0, SOLID);
    }
    corridor(w, 4 + length, 8 + length, 5);
    return w;
  };
  const short = flooded(8);
  const a = walkReach(short.stateAt, { x: 0, y: 5, z: 0 }, O);
  const endA = a.get(walkKey(14, 5, 0, 0, 0));
  assert.ok(endA, "8 under water: through");
  assert.equal(endA.wetCells, 8);
  const way = wayTo(a, walkKey(14, 5, 0, 0, 0));
  assert.equal(way.findIndex((n) => n.under > 0), 4, "the swim starts at the water's first cell");
  const long = flooded(20);
  const b = walkReach(long.stateAt, { x: 0, y: 5, z: 0 }, O);
  assert.equal(b.get(walkKey(26, 5, 0, 0, 0)), undefined, "20 under water: not without breaths");
  const withDoors = walkReach(long.stateAt, { x: 0, y: 5, z: 0 }, O, { maxUnder: 24 });
  assert.ok(withDoors.get(walkKey(26, 5, 0, 0, 0)), "with doors for breaths (24): through");
});

test("down a hole of three, not of four (the walk's drop)", () => {
  const w = world();
  corridor(w, 0, 2, 10);
  for (const depth of [3]) {
    for (let y = 10 - depth; y <= 11; y++) w.set(3, y, 0, FREE);
    w.set(3, 10 - depth - 1, 0, SOLID);
  }
  const nodes = walkReach(w.stateAt, { x: 0, y: 10, z: 0 }, O);
  assert.ok(nodes.get(walkKey(3, 7, 0, 0, 0)));
  const v = world();
  corridor(v, 0, 2, 10);
  for (let y = 6; y <= 11; y++) v.set(3, y, 0, FREE);
  v.set(3, 5, 0, SOLID);
  const deep = walkReach(v.stateAt, { x: 0, y: 10, z: 0 }, O);
  assert.equal(deep.get(walkKey(3, 6, 0, 0, 0)), undefined);
});

test("a ladder climbed to the floor over it (a library's two floors), not without the climb rule", () => {
  const w = world();
  corridor(w, 0, 3, 5);
  // A ladder at x 4 from y 5 to 9 against a wall at x 5; the upper floor at y 10 from x 3 to 0 (feet 10).
  for (let y = 5; y <= 9; y++) {
    w.set(4, y, 0, SOLID);
    w.set(5, y, 0, SOLID);
  }
  w.set(4, 4, 0, SOLID);
  w.set(4, 10, 0, FREE);
  w.set(4, 11, 0, FREE);
  for (let x = 0; x <= 3; x++) {
    for (let y = 7; y <= 9; y++) if (w.stateAt(x, y, 0) === 0) w.set(x, y, 0, FREE);
  }
  for (let x = 0; x <= 3; x++) {
    w.set(x, 9, 0, SOLID);
    w.set(x, 10, 0, FREE);
    w.set(x, 11, 0, FREE);
    w.set(x, 12, 0, SOLID);
  }
  const ladder = new Set(["4,5,0", "4,6,0", "4,7,0", "4,8,0", "4,9,0"]);
  const climbAt = (x: number, y: number, z: number): boolean => ladder.has(`${x},${y},${z}`);
  const nodes = walkReach(w.stateAt, { x: 0, y: 5, z: 0 }, O, { climbAt });
  assert.ok(nodes.get(walkKey(0, 10, 0, 0, 0)), "up the ladder and onto the upper floor");
  const none = walkReach(w.stateAt, { x: 0, y: 5, z: 0 }, O);
  assert.equal(none.get(walkKey(0, 10, 0, 0, 0)), undefined);
});

test("a frontier under an open edge three down, or over an open shaft three up, is reached from the cell beside it; not through a floor", () => {
  const w = world();
  corridor(w, 0, 3, 10);
  // Over x 4: open from y 7 to 11 (an edge down), the floor at 6 unseen; and a shaft over x 0 from 12 up.
  for (let y = 7; y <= 11; y++) w.set(4, y, 0, FREE);
  w.set(0, 12, 0, FREE);
  const nodes = walkReach(w.stateAt, { x: 0, y: 10, z: 0 }, O);
  const below = { keys: [walkKey(4, 7, 0, 0, 0)], size: 4 };
  const above = { keys: [walkKey(0, 13, 0, 0, 0)], size: 4 };
  const underFloor = { keys: [walkKey(2, 7, 0, 0, 0)], size: 4 };
  const got = reachedFrontiers(nodes, [below, above, underFloor], O, w.stateAt);
  assert.ok(got.some((r) => r.group === below), "down the open edge");
  assert.ok(got.some((r) => r.group === above), "up the open shaft");
  assert.ok(!got.some((r) => r.group === underFloor), "not under the corridor's own floor");
  assert.equal(reachedFrontiers(nodes, [below, above], O).length, 0, "the old window: neither");
});

test("the top of a stair down seen from afar (the drill's second site): its unseen steps are a frontier of the cell at its top", () => {
  const w = world();
  corridor(w, 0, 3, 10);
  // Beside x 3 at x 4: open at the feet and head (10, 11), the cell under it (9) unseen, the steps further down unseen.
  w.set(4, 10, 0, FREE);
  w.set(4, 11, 0, FREE);
  const nodes = walkReach(w.stateAt, { x: 0, y: 10, z: 0 }, O);
  const steps = { keys: [walkKey(4, 8, 0, 0, 0), walkKey(5, 7, 0, 0, 0)], size: 2 };
  const got = reachedFrontiers(nodes, [steps], O, w.stateAt);
  assert.equal(got.length, 1);
  assert.equal(got[0].node.x, 3);
});
