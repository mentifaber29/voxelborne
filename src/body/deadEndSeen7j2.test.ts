// Round 7j2 (docs/phases/7j2.md): the pure decision of the held dead end with a walking shooter in sight (flightWay.ts
// deadEndHeld, deadEndHeldSeenKnobs). zombieCrowd7z.itest.ts `room` failed on main since 20a2 (the skeleton in sight no longer a
// bar): at the first pick the group's split read the mouth of the tunnel the bot came by as "a dead end of 6 cells behind the
// bot, the 4 between it and the way on, a skeleton in sight, at its far end (7645, 150, 7919), 3.3 from them", three sides to
// fill there, and the walls went up among them. On the drill's room (its fills as a lookup, the crowd where it is summoned) the
// read is the run's; with a shooter in sight a far end within DEAD_END_HELD_SEEN_CLEAR is held, 20a2's own read on z20e-s6's
// place (the far end up the crawl) is kept, and a read with no shooter in sight keeps 10m4's reach.
import assert from "node:assert/strict";
import { test } from "node:test";
import { REPLACEABLE } from "./blocks";
import { deadEndBehind } from "./deadEnd";
import { DEAD_END_HELD_CLEAR, DEAD_END_HELD_SEEN_CLEAR, deadEndHeld, deadEndHeldKnobs, deadEndHeldSeenKnobs } from "./flightWay";
import { reachableCells } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";
import { WALL_PLANTS, planWalls, type CellLookup } from "./walls";

function withKnobs<T>(held: boolean, seen: boolean, f: () => T): T {
  const was = { held: deadEndHeldKnobs.held, seen: deadEndHeldSeenKnobs.seen };
  deadEndHeldKnobs.held = held;
  deadEndHeldSeenKnobs.seen = seen;
  try {
    return f();
  } finally {
    deadEndHeldKnobs.held = was.held;
    deadEndHeldSeenKnobs.seen = was.seen;
  }
}

/** deadEndOfFlight's read (reflexes.ts): the far end where the terrain's walls close, then the sides to fill there. */
function read(lookup: CellLookup, here: { x: number; y: number; z: number }, group: Array<{ x: number; y: number; z: number }>) {
  const replaceable = (n: string): boolean => REPLACEABLE.has(n);
  const plants = (n: string): boolean => WALL_PLANTS.has(n);
  const wallsClose = (c: { x: number; y: number; z: number }): boolean => planWalls(lookup, c, [], replaceable, plants).canClose;
  const end = deadEndBehind(lookup, here, { x: Math.floor(here.x), y: Math.floor(here.y), z: Math.floor(here.z) }, group, reachableCells, wallsClose);
  const open = end ? planWalls(lookup, end.end, [], replaceable, plants).sides.filter((s) => s.state === "fill").length : 0;
  return { end, open };
}

/**
 * 7z's site (zombieCrowd7z.itest.ts site(), its origin at 0, the floor's top at -1): stone in a barrier box, the room
 * (x -6..4, z -4..4, 4 high), the tunnel east (x 5..10, z -1..0), its stair up north (x 9..10), the hall (x 0..22, z -22..-7,
 * feet 5) and the passage west (x -14..-7, z 0..1).
 */
function room7z(): CellLookup {
  const air = new Set<string>();
  const fill = (a: [number, number, number], b: [number, number, number]): void => {
    for (let x = a[0]; x <= b[0]; x++) for (let y = a[1]; y <= b[1]; y++) for (let z = a[2]; z <= b[2]; z++) air.add(`${x},${y},${z}`);
  };
  fill([-6, 0, -4], [4, 3, 4]);
  fill([5, 0, -1], [10, 2, 0]);
  for (let k = 1; k <= 5; k++) fill([9, k, -1 - k], [10, k + 2, -1 - k]);
  fill([0, 5, -22], [22, 8, -7]);
  fill([-14, 0, 0], [-7, 2, 1]);
  return (x, y, z) => {
    if (x <= -24 || x >= 24 || y <= -2 || y >= 14 || z <= -24 || z >= 14) return { name: "barrier", boundingBox: "block" };
    return air.has(`${x},${y},${z}`) ? { name: "air", boundingBox: "empty" } : { name: "stone", boundingBox: "block" };
  };
}

test("7j2 deadEndHeld: with a walking shooter in sight a plain far end within DEAD_END_HELD_SEEN_CLEAR, more than one side to fill, is held; unseen 10m4's reach; one side, 13u's reads and the knob off as before", () => {
  withKnobs(true, true, () => {
    assert.equal(deadEndHeld({ plain: true, clear: 3.3, open: 3, seen: true }), true);
    assert.equal(deadEndHeld({ plain: true, clear: 6.1, open: 3, seen: true }), true);
    assert.equal(deadEndHeld({ plain: true, clear: DEAD_END_HELD_SEEN_CLEAR, open: 3, seen: true }), false);
    assert.equal(deadEndHeld({ plain: true, clear: 12.6, open: 3, seen: true }), false);
    assert.equal(deadEndHeld({ plain: true, clear: 3.3, open: 1, seen: true }), false);
    assert.equal(deadEndHeld({ plain: false, clear: 3.3, open: 3, seen: true }), false);
    // No shooter in sight: 10m4's reach as it was.
    assert.equal(deadEndHeld({ plain: true, clear: 3.3, open: 3, seen: false }), false);
    assert.equal(deadEndHeld({ plain: true, clear: 3.3, open: 3 }), false);
    assert.equal(deadEndHeld({ plain: true, clear: 2, open: 2 }), true);
  });
  // The line: 10m4's reach for every read.
  withKnobs(true, false, () => {
    assert.equal(deadEndHeld({ plain: true, clear: 3.3, open: 3, seen: true }), false);
    assert.equal(deadEndHeld({ plain: true, clear: 2, open: 2, seen: true }), true);
  });
  // Each knob on its own.
  withKnobs(false, true, () => {
    assert.equal(deadEndHeld({ plain: true, clear: 3.3, open: 3, seen: true }), true);
    assert.equal(deadEndHeld({ plain: true, clear: 2, open: 2 }), false);
  });
  assert.ok(DEAD_END_HELD_SEEN_CLEAR > DEAD_END_HELD_CLEAR);
});

test("7j2 7z's room: the crowd where it is summoned, the skeleton out of the split: the tunnel's mouth read as a dead end of 6 cells 3.3 from them, three sides to fill: held with a shooter in sight, not on the line", () => {
  const lookup = room7z();
  // zombieCrowd7z.itest.ts crowd(): four zombies at hand west, south-west, north-west and south-east of the bot (SPOT).
  const { end, open } = read(lookup, { x: 2.5, y: 0, z: 0.5 }, [
    { x: 1.3, y: 0, z: 0.5 },
    { x: 1.6, y: 0, z: 1.7 },
    { x: 1.6, y: 0, z: -0.7 },
    { x: 3.2, y: 0, z: 1.8 }
  ]);
  assert.ok(end, "the line's read: a dead end");
  assert.equal(end.cells, 6);
  // The run's far end (7645, 150, 7919): the tunnel's mouth, four steps east.
  assert.deepEqual({ x: end.end.x, y: end.end.y, z: end.end.z, steps: end.end.steps, clear: end.end.clear }, { x: 5, y: 0, z: -1, steps: 4, clear: 3.3 });
  assert.match(end.why, /a dead end of 6 cells behind the bot, the 4 between it and the way on/);
  assert.equal(open, 3);
  withKnobs(true, true, () => assert.equal(deadEndHeld({ plain: true, clear: end.end.clear, open, seen: true }), true));
  withKnobs(true, false, () => assert.equal(deadEndHeld({ plain: true, clear: end.end.clear, open, seen: true }), false));
  // The hall beyond the stair (the run's good reps: "a dead end of 195 cells ..., 21.2 from them"): the terrain's way on.
  const tunnel = lookup(7, 0, -1);
  const hall = lookup(20, 5, -20);
  assert.equal(tunnel?.boundingBox, "empty");
  assert.equal(hall?.boundingBox, "empty");
});

test("7j2 20a2's read on z20e-s6's place (the zombies alone, the skeleton in sight out of the split): its far end up the crawl kept", () => {
  const site = readSite("20a-z20e-s6-cave");
  const look = siteLookup(site);
  const lookup: CellLookup = (x, y, z) => {
    const b = look({ x, y, z } as never);
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
  // flightWay20a2.test.ts's place: 20a's crowd at its second pick.
  const { end, open } = read(lookup, { x: -13899.5, y: -34, z: 9981.5 }, [
    { x: -13905.6, y: -36, z: 9974.6 },
    { x: -13903.6, y: -35.2, z: 9976.7 },
    { x: -13904.9, y: -36, z: 9974.9 },
    { x: -13904.5, y: -37, z: 9973.4 },
    { x: -13905.9, y: -38, z: 9972.1 }
  ]);
  assert.ok(end, "20a's read");
  withKnobs(true, true, () => assert.equal(deadEndHeld({ plain: true, clear: end.end.clear, open, seen: true }), false, JSON.stringify({ end: end.end, open })));
});

test("7j2 the knob: on by default (FLIGHT7J2_SEEN=off: the line)", () => {
  if (process.env.FLIGHT7J2_SEEN === undefined) assert.equal(deadEndHeldSeenKnobs.seen, true);
});
