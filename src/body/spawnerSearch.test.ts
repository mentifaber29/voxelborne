// 6b, item 2: the ground the pie chart's readings leave for a spawner, and the floor walked to next.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { compassDirection } from "./hearing";
import { bestGround, bricksAway, floorRoundLead, fortressLevelNear, keepLead, nextFloor, PIE_RANGE, spawnerGround, unwalkedFortressFloor, type PieReading } from "./spawnerSearch";

/** The pie chart as the game would draw it at `at` for these block entities (within 64, in 3-D). */
function pieAt(at: Vec3Like, entities: readonly Vec3Like[]): PieReading {
  const sectors: Record<string, number> = { north: 0, "north-east": 0, east: 0, "south-east": 0, south: 0, "south-west": 0, west: 0, "north-west": 0 };
  for (const e of entities) {
    const c = { x: e.x + 0.5, y: e.y + 0.5, z: e.z + 0.5 };
    if (Math.hypot(c.x - at.x, c.y - at.y, c.z - at.z) > PIE_RANGE) continue;
    const d = compassDirection(at, c);
    if (d !== "here") sectors[d] += 1;
  }
  return { at, sectors };
}

const none = { seen: [], heard: [], walked: [] };

test("spawnerGround (6b): no reading, no ground; one reading leaves only its drawn sectors within 64", () => {
  assert.deepEqual(spawnerGround([], none), []);
  const spawner = { x: 40, y: 64, z: 0 };
  const g = spawnerGround([pieAt({ x: 0, y: 64, z: 0 }, [spawner])], none);
  assert.ok(g.length > 0);
  // Everything left lies east of the reading (the sector the spawner is drawn in; a bin across the
  // sector's border by part of its square stays).
  for (const b of g) {
    const off = (Math.abs(Math.atan2(b.z, b.x)) * 180) / Math.PI;
    assert.ok(off <= 22.5 + (Math.atan2(2.9, Math.hypot(b.x, b.z)) * 180) / Math.PI, `${b.x},${b.z}: ${off.toFixed(1)} degrees off east`);
  }
});

test("spawnerGround (6b): readings from three places narrow it to the spawner's ground, a chest elsewhere aside", () => {
  const spawner = { x: 30, y: 60, z: 25 };
  const chest = { x: -20, y: 58, z: 30 };
  const readings = [{ x: 0, y: 64, z: 0 }, { x: 15, y: 64, z: 0 }, { x: 25, y: 62, z: 10 }].map((at) => pieAt(at, [spawner, chest]));
  const g = spawnerGround(readings, none);
  const near = (p: { x: number; z: number }, q: Vec3Like, r: number): boolean => Math.hypot(p.x - (q.x + 0.5), p.z - (q.z + 0.5)) <= r;
  assert.ok(g.some((b) => near(b, spawner, 4)), "the spawner's bin stays");
  // The best ground nearest the last reading: by the spawner, not by the chest.
  const best = bestGround(g, { x: 25, y: 62, z: 10 });
  assert.ok(best && near(best, spawner, 12), JSON.stringify(best));
  // A sector with nothing drawn rules its ground out: nothing left north of the readings.
  assert.ok(!g.some((b) => b.z < -12), "north is empty in every reading");
});

test("spawnerGround (6b): blazes seen weigh the ground by them; ground walked weighs a little less", () => {
  const readings = [pieAt({ x: 0, y: 64, z: 0 }, [{ x: 30, y: 64, z: 0 }, { x: 0, y: 64, z: 30 }])];
  const withBlazes = spawnerGround(readings, { seen: [{ x: 1, y: 66, z: 29 }, { x: -2, y: 65, z: 31 }], heard: [], walked: [] });
  const best = bestGround(withBlazes, { x: 0, y: 64, z: 0 });
  assert.ok(best && Math.hypot(best.x - 0, best.z - 30) <= 10, `by the blazes: ${JSON.stringify(best)}`);
  const walked = spawnerGround(readings, { seen: [], heard: [], walked: [{ x: 30, y: 64, z: 0 }] });
  const by = walked.find((b) => Math.hypot(b.x - 30.5, b.z - 0.5) <= 3);
  const other = walked.find((b) => Math.hypot(b.x - 0.5, b.z - 30.5) <= 3);
  assert.ok(by && other && by.score < other.score, "the ground walked over weighs less");
});

test("bestGround (6b): the nearest cluster of the best bins", () => {
  const g = [
    { x: 50, z: 50, score: 3 },
    { x: 54, z: 50, score: 3 },
    { x: -40, z: 0, score: 3 },
    { x: 0, z: 0, score: 1 }
  ];
  const best = bestGround(g, { x: 40, y: 64, z: 40 });
  assert.deepEqual(best && { x: best.x, z: best.z, bins: best.bins }, { x: 52, z: 50, bins: 3 });
  assert.equal(bestGround([], { x: 0, y: 0, z: 0 }), null);
});

test("nextFloor (6b): toward the target, the fortress's floors first, never one walked to or failed, never further off it", () => {
  const here = { x: 0, y: 64, z: 0 };
  const target = { x: 40, z: 0 };
  const floors = [
    { x: 18, y: 64, z: 4, fortress: false },
    { x: 16, y: 64, z: 0, fortress: true },
    { x: -10, y: 64, z: 0, fortress: true },
    { x: 20, y: 80, z: 0, fortress: true },
    { x: 40, y: 64, z: 30, fortress: true }
  ];
  assert.deepEqual(nextFloor(floors, here, target, { walked: [], failed: [] }), { x: 16, y: 64, z: 0, fortress: true });
  assert.deepEqual(nextFloor(floors, here, target, { walked: [], failed: [{ x: 16, y: 64, z: 0 }] }), { x: 18, y: 64, z: 4, fortress: false });
  assert.equal(nextFloor([{ x: -10, y: 64, z: 0, fortress: true }], here, target, { walked: [], failed: [] }), null, "away from the target");
});

test("unwalkedFortressFloor (6b): with no lead, the fortress floor in sight furthest from the ground walked", () => {
  const here = { x: 0, y: 64, z: 0 };
  const floors = [
    { x: 10, y: 64, z: 0, fortress: true },
    { x: -20, y: 64, z: 0, fortress: true },
    { x: 0, y: 64, z: 20, fortress: false }
  ];
  assert.deepEqual(unwalkedFortressFloor(floors, here, { walked: [{ x: 12, y: 64, z: 0 }], failed: [] }), { x: -20, y: 64, z: 0, fortress: true });
  assert.equal(unwalkedFortressFloor([{ x: 0, y: 64, z: 20, fortress: false }], here, { walked: [], failed: [] }), null, "not the fortress's");
});

test("spawnerGround (6b): a lead given up (looked at round it and from other levels) leaves the ground for the next", () => {
  const spawner = { x: 30, y: 60, z: 0 };
  const other = { x: -30, y: 60, z: 0 };
  const readings = [{ x: 0, y: 64, z: 0 }, { x: 0, y: 64, z: 12 }].map((at) => pieAt(at, [spawner, other]));
  const before = bestGround(spawnerGround(readings, none), { x: 20, y: 64, z: 0 });
  assert.ok(before && before.x > 0, `the east one first: ${JSON.stringify(before)}`);
  const left = spawnerGround(readings, { ...none, givenUp: [{ x: before.x, y: 64, z: before.z }] });
  assert.ok(!left.some((b) => Math.hypot(b.x - before.x, b.z - before.z) <= 8), "nothing left within 8 of the lead given up");
  assert.ok(left.some((b) => b.x < 0), "the west one's ground still there");
});

test("floorRoundLead (6b): at a lead, a floor round it on another side and lower first; not one walked to", () => {
  const lead = { x: 0.5, z: 0.5 };
  const here = { x: 6.5, y: 71, z: 0.5 };
  const floors = [
    { x: 7, y: 71, z: 1, fortress: true },
    { x: -8, y: 64, z: 0, fortress: true },
    { x: 0, y: 72, z: 9, fortress: false },
    { x: 30, y: 64, z: 0, fortress: true }
  ];
  const walked = [{ x: 6.5, y: 71, z: 0.5 }];
  assert.deepEqual(floorRoundLead(floors, here, lead, { walked, failed: [] }), { x: -8, y: 64, z: 0, fortress: true }, "the far side, lower");
  assert.deepEqual(floorRoundLead(floors, here, lead, { walked: [...walked, { x: -8, y: 64, z: 0 }], failed: [] }), { x: 0, y: 72, z: 9, fortress: false });
});

test("fortressLevelNear (6b): the feet's height on the bricks seen by the lead; none seen there, none", () => {
  const bricks = [
    { x: 10, y: 62, z: 0 },
    { x: 12, y: 62, z: 2 },
    { x: 8, y: 61, z: -3 },
    { x: 11, y: 70, z: 1 },
    { x: 60, y: 40, z: 0 }
  ];
  assert.equal(fortressLevelNear(bricks, { x: 10, z: 0 }), 63);
  assert.equal(fortressLevelNear(bricks, { x: 60, z: 0 }), null, "one brick is no level");
});

test("nextFloor (6b): from above the fortress, a floor down at its level by the lead before one as near at the feet's height", () => {
  const here = { x: 0, y: 75, z: 0 };
  const target = { x: 10, z: 0 };
  const floors = [
    { x: 6, y: 75, z: 0, fortress: false },
    { x: 7, y: 61, z: 1, fortress: true }
  ];
  assert.deepEqual(nextFloor(floors, here, target, { walked: [], failed: [] }, 61), { x: 7, y: 61, z: 1, fortress: true });
});

test("keepLead (6b): the lead followed stays while its ground is still good, though another as good lies nearer; given up, the nearest best", () => {
  const ground = [
    { x: 0, z: 40, score: 10 },
    { x: 0, z: -10, score: 9.8 }
  ];
  const here = { x: 0, y: 64, z: 0 };
  assert.deepEqual(keepLead(ground, here, null) && { x: keepLead(ground, here, null)!.x, z: keepLead(ground, here, null)!.z }, { x: 0, z: -10 }, "the nearest best");
  const kept = keepLead(ground, here, { x: 1, z: 39 });
  assert.deepEqual(kept && { x: kept.x, z: kept.z }, { x: 0, z: 40 }, "the one followed");
  // (spawnerGround's order: the best first)
  const weak = keepLead([{ x: 0, z: -10, score: 10 }, { x: 0, z: 40, score: 3 }], here, { x: 0, z: 40 });
  assert.deepEqual(weak && { x: weak.x, z: weak.z }, { x: 0, z: -10 }, "fallen under half the best: the best");
});

test("bricksAway (6b): with nothing drawn within 64, the fortress's bricks seen furthest from the ground walked", () => {
  const bricks = [
    { x: 10, y: 60, z: 0 },
    { x: 40, y: 62, z: 10 },
    { x: 200, y: 62, z: 0 }
  ];
  assert.deepEqual(bricksAway(bricks, { x: 0, y: 50, z: 0 }, { walked: [{ x: 0, y: 50, z: 0 }], failed: [] }), { x: 40, y: 62, z: 10 });
  assert.equal(bricksAway(bricks, { x: 0, y: 50, z: 0 }, { walked: [{ x: 0, y: 50, z: 0 }], failed: [{ x: 40, y: 63, z: 10 }, { x: 10, y: 61, z: 0 }] }), null);
});
