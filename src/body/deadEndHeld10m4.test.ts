// Round 10m4 (docs/phases/10m4.md; the owner's answers 161, 169 and 190 of 2026-12-05): the pure decisions of the group flight at a
// dead end. A plain dead end (20a's read on a zombie's kind below ground) whose far end is at hand of the group, its walls with more
// than one side to fill, is none (flightWay.ts deadEndHeld): on the real places, 9u's start (the fixture 9m-z9g-flight: the bot's own
// cell read as "a dead end of 1 cells behind the bot, the 3 between it and the way on", 10m2's 4.2) and z19c-s3's side passage (the
// fixture 19c-z19c-s3-cave, three zombies at hand: "a dead end of 3 cells", its far end 2 from them). 20a's crawl on z20e-s6's place
// keeps its read. The group read's flight gets 20a4's far-end dig-in (caveFlight.ts caveFlightKnobs.groupEnd).
import assert from "node:assert/strict";
import { test } from "node:test";
import { REPLACEABLE } from "./blocks";
import { caveFlightKnobs, shootersBarTheWayOut } from "./caveFlight";
import { deadEndBehind } from "./deadEnd";
import { DEAD_END_HELD_CLEAR, deadEndHeld, deadEndHeldKnobs } from "./flightWay";
import { reachableCells } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";
import { WALL_PLANTS, planWalls, type CellLookup } from "./walls";

function withHeld<T>(on: boolean, f: () => T): T {
  const was = deadEndHeldKnobs.held;
  deadEndHeldKnobs.held = on;
  try {
    return f();
  } finally {
    deadEndHeldKnobs.held = was;
  }
}

function lookupOf(name: string): CellLookup {
  const look = siteLookup(readSite(name));
  return (x, y, z) => {
    const b = look({ x, y, z } as never);
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
}

/** deadEndOfFlight's read (reflexes.ts): the far end where the terrain's walls close, then 10m4's sides to fill there. */
function read(lookup: CellLookup, here: { x: number; y: number; z: number }, group: Array<{ x: number; y: number; z: number }>) {
  const replaceable = (n: string): boolean => REPLACEABLE.has(n);
  const plants = (n: string): boolean => WALL_PLANTS.has(n);
  const wallsClose = (c: { x: number; y: number; z: number }): boolean => planWalls(lookup, c, [], replaceable, plants).canClose;
  const end = deadEndBehind(lookup, here, { x: Math.floor(here.x), y: Math.floor(here.y), z: Math.floor(here.z) }, group, reachableCells, wallsClose);
  const open = end ? planWalls(lookup, end.end, [], replaceable, plants).sides.filter((s) => s.state === "fill").length : 0;
  return { end, open };
}

test("10m4 deadEndHeld: a plain far end at hand of them with more than one side to fill is none; one side (a crawl, a stair), one farther off, 13u's wither reads and the knob off as before", () => {
  withHeld(true, () => {
    assert.equal(deadEndHeld({ plain: true, clear: 0.4, open: 4 }), true);
    assert.equal(deadEndHeld({ plain: true, clear: 2, open: 2 }), true);
    assert.equal(deadEndHeld({ plain: true, clear: DEAD_END_HELD_CLEAR, open: 4 }), false);
    assert.equal(deadEndHeld({ plain: true, clear: 0.4, open: 1 }), false);
    assert.equal(deadEndHeld({ plain: false, clear: 0.4, open: 4 }), false);
  });
  withHeld(false, () => assert.equal(deadEndHeld({ plain: true, clear: 0.4, open: 4 }), false));
});

test("10m4 9u's start: the bot's own cell a dead end of 1 cell with three zombies round it, 4 sides to fill: held", () => {
  // 10m2's rep 5 at the read: the bot a step east of the start after the cut's knock-back, the zombies west, north (in the cast
  // pit's dip) and south-east of it.
  const { end, open } = read(lookupOf("9m-z9g-flight"), { x: 10241.4, y: 64, z: 6120.4 }, [
    { x: 10240.6, y: 64, z: 6120.5 },
    { x: 10241.5, y: 63, z: 6119.6 },
    { x: 10241.9, y: 64, z: 6121.1 }
  ]);
  assert.ok(end, "the line's read: a dead end");
  assert.equal(end.cells, 1);
  assert.deepEqual({ x: end.end.x, y: end.end.y, z: end.end.z, steps: end.end.steps }, { x: 10241, y: 64, z: 6120, steps: 0 });
  assert.match(end.why, /the 3 between it and the way on/);
  assert.equal(open, 4);
  withHeld(true, () => assert.equal(deadEndHeld({ plain: true, clear: end.end.clear, open }), true));
  withHeld(false, () => assert.equal(deadEndHeld({ plain: true, clear: end.end.clear, open }), false));
});

test("10m4 z19c-s3's side passage: three zombies at hand, a dead end of 3 cells, its far end 2 from them with 4 sides to fill: held", () => {
  // caveShooters20a3.itest.ts `crowd`: the heels spot, the zombies west, south-west and north of the bot.
  const { end, open } = read(lookupOf("19c-z19c-s3-cave"), { x: -8585.5, y: 31, z: -19198.5 }, [
    { x: -8586.5, y: 31, z: -19198.5 },
    { x: -8586.5, y: 31, z: -19197.5 },
    { x: -8585.5, y: 31, z: -19199.6 }
  ]);
  assert.ok(end, "the line's read: a dead end");
  assert.equal(end.cells, 3);
  assert.ok(end.end.clear < DEAD_END_HELD_CLEAR, JSON.stringify(end.end));
  assert.equal(open, 4);
  withHeld(true, () => assert.equal(deadEndHeld({ plain: true, clear: end.end.clear, open }), true));
});

test("10m4 z20e-s6's crawl (20a's place): its dead end kept, the far end up the crawl far from them", () => {
  const { end, open } = read(lookupOf("20a-z20e-s6-cave"), { x: -13907.2, y: -38, z: 9969.9 }, [
    { x: -13906.4, y: -38, z: 9967.9 },
    { x: -13906.3, y: -38, z: 9967 },
    { x: -13905.3, y: -39, z: 9965.7 }
  ]);
  assert.ok(end, "20a's read");
  withHeld(true, () => assert.equal(deadEndHeld({ plain: true, clear: end.end.clear, open }), false, JSON.stringify({ end: end.end, open })));
});

test("10m4 z19c-s3's side passage's far end (the drill's crowdend): the skeletons down the passage bar the way out, the pick back past them: 20a4's far-end read", () => {
  const was = caveFlightKnobs.shooterEnd;
  caveFlightKnobs.shooterEnd = true;
  try {
    const here = { x: -8581.5, z: -19180.5 };
    const shooters = [{ x: -8584.5, z: -19184.5 }, { x: -8585.5, z: -19186.5 }];
    // The line's pick in the probe (the held-only arm): back up the passage to the cave's floor west of the water.
    assert.equal(shootersBarTheWayOut(here, { x: -8588, z: -19203 }, shooters, null), true);
    // An away pick found: not this read.
    assert.equal(shootersBarTheWayOut(here, { x: -8588, z: -19203 }, shooters, { x: -8580, z: -19179 }), false);
  } finally {
    caveFlightKnobs.shooterEnd = was;
  }
});

test("10m4 the knobs: on by default (FLIGHT10M4_HELD=off, CAVE10M4_GROUPEND=off: the line)", () => {
  if (process.env.FLIGHT10M4_HELD === undefined) assert.equal(deadEndHeldKnobs.held, true);
  if (process.env.CAVE10M4_GROUPEND === undefined) assert.equal(caveFlightKnobs.groupEnd, true);
});
