// Round 20a (docs/phases/20a.md): the pure decisions of z20e-s6's fix (flightWay.ts) and of 19c2's (caveFlight.ts groupUpFrom).
// A retreat along the trail that got nowhere is not the flight's end (onwardAfterBack); in a cave a flight that got nowhere or
// was hit on the way digs into the wall (flightDigWanted); 13u's dead end is read for the plain strikers of a cave too
// (deadEndKind), on the real place: the side passage and its crawl south of the zombies (the fixture 20a-z20e-s6-cave, read
// offline from the death world); and the group's flight in a cave out of full gear keeps its refuges at or over the feet
// (groupUpFrom).
import assert from "node:assert/strict";
import { test } from "node:test";
import { REPLACEABLE } from "./blocks";
import { caveFlightKnobs, groupUpFrom } from "./caveFlight";
import { deadEndBehind } from "./deadEnd";
import { BACK_NO_GAIN, FLIGHT_NO_GAIN, deadEndKind, flightDigWanted, flightWayKnobs, onwardAfterBack } from "./flightWay";
import { pickRefuge, reachableCells } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";
import { WALL_PLANTS, planWalls, type CellLookup } from "./walls";

function withKnobs<T>(set: Partial<typeof flightWayKnobs>, f: () => T): T {
  const was = { ...flightWayKnobs };
  Object.assign(flightWayKnobs, set);
  try {
    return f();
  } finally {
    Object.assign(flightWayKnobs, was);
  }
}

test("20a onwardAfterBack: a retreat that got nowhere and no stall goes on to the open flight; with the knob off, the line", () => {
  assert.equal(onwardAfterBack(0, 0), true);
  assert.equal(onwardAfterBack(BACK_NO_GAIN - 0.1, 0), true);
  // It got somewhere: the retreat's end as before.
  assert.equal(onwardAfterBack(BACK_NO_GAIN, 0), false);
  // A stall: the open flight comes anyway (fleeWith's own rule), not twice.
  assert.equal(onwardAfterBack(0, 1), false);
  withKnobs({ onward: false }, () => assert.equal(onwardAfterBack(0, 0), false));
});

test("20a flightDigWanted: in a cave, a striker near, got nowhere or hit twice: into the wall; never on open ground, in the Nether, or with the knob off", () => {
  const z20e = { overworld: true, below: true, strikerNear: true, moved: 0, hits: 0, least: 2 };
  assert.equal(flightDigWanted(z20e), true);
  assert.equal(flightDigWanted({ ...z20e, moved: 17, hits: 2 }), true);
  // It ran and was hit once: the flight on.
  assert.equal(flightDigWanted({ ...z20e, moved: 17, hits: 1 }), false);
  assert.equal(flightDigWanted({ ...z20e, moved: FLIGHT_NO_GAIN, hits: 0 }), false);
  assert.equal(flightDigWanted({ ...z20e, strikerNear: false }), false);
  assert.equal(flightDigWanted({ ...z20e, below: false }), false);
  assert.equal(flightDigWanted({ ...z20e, overworld: false }), false);
  withKnobs({ dig: false }, () => assert.equal(flightDigWanted(z20e), false));
});

test("20a deadEndKind: wither skeletons as ever; a cave's plain strikers with the knob on, not on open ground, not in the Nether, not a shooter", () => {
  const cave = { overworld: true, below: true, plain: true };
  assert.equal(deadEndKind("wither_skeleton", { overworld: false, below: false, plain: true }), true);
  assert.equal(deadEndKind("zombie", cave), true);
  assert.equal(deadEndKind("zombie", { ...cave, below: false }), false);
  assert.equal(deadEndKind("zombie", { ...cave, overworld: false }), false);
  assert.equal(deadEndKind("skeleton", { ...cave, plain: false }), false);
  withKnobs({ deadEnd: false }, () => {
    assert.equal(deadEndKind("zombie", cave), false);
    assert.equal(deadEndKind("wither_skeleton", cave), true);
  });
});

test("20a the place: the passage south of the zombies is a dead end, its far end where the walls close; north of them it is not", () => {
  const site = readSite("20a-z20e-s6-cave");
  const look = siteLookup(site);
  const lookup: CellLookup = (x, y, z) => {
    const b = look({ x, y, z } as never);
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
  const wallsClose = (c: { x: number; y: number; z: number }): boolean => planWalls(lookup, c, [], (n) => REPLACEABLE.has(n), (n) => WALL_PLANTS.has(n)).canClose;
  // The run's spot at the first low-health flight, the zombies north of it in the passage (the server test's `stand`).
  const zombies = [
    { x: -13906.4, y: -38, z: 9967.9 },
    { x: -13906.3, y: -38, z: 9967 },
    { x: -13905.3, y: -39, z: 9965.7 }
  ];
  const here = { x: -13907.2, y: -38, z: 9969.9 };
  const end = deadEndBehind(lookup, here, { x: -13908, y: -38, z: 9969 }, zombies, reachableCells, wallsClose);
  assert.ok(end, "a dead end behind the bot");
  assert.ok(end.cells < 300, `${end.cells} cells`);
  // Its far end is up the crawl, south-east, farther from them than the bot.
  assert.ok(end.end.z > 9975 && end.end.clear > 8, JSON.stringify(end.end));
  // In the big cave north of them, the cave is no dead end (the way on round them is open).
  const inCave = deadEndBehind(lookup, { x: -13897.5, y: -39, z: 9960.5 }, { x: -13898, y: -39, z: 9960 }, [{ x: -13906.4, y: -38, z: 9967.9 }], reachableCells, wallsClose);
  assert.equal(inCave, null);
});

test("19c2 groupUpFrom: the group's flight in a cave out of full gear keeps to the feet's y and over; in full gear, on open ground, in the Nether or the knob off: as before", () => {
  const z19c = { fit: false, overworld: true, below: true, feetY: 31 };
  assert.equal(groupUpFrom(z19c), 31);
  assert.equal(groupUpFrom({ ...z19c, fit: true }), undefined);
  assert.equal(groupUpFrom({ ...z19c, below: false }), undefined);
  assert.equal(groupUpFrom({ ...z19c, overworld: false }), undefined);
  const was = caveFlightKnobs.groupUp;
  caveFlightKnobs.groupUp = false;
  try {
    assert.equal(groupUpFrom(z19c), undefined);
  } finally {
    caveFlightKnobs.groupUp = was;
  }
});

test("19c2 on z19c-s3's place: the group's pick from the cave's water, the line one down into the side passage, upward one at y 31", () => {
  const site = readSite("19c-z19c-s3-cave");
  const look = siteLookup(site);
  const lookup: CellLookup = (x, y, z) => {
    const b = look({ x, y, z } as never);
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
  // Where the group's flight began at 38.683 (the feet at y 31), the two zombies and three skeletons of the observation then.
  const cells = reachableCells(lookup, { x: -8591, y: 31, z: -19200 }, 2500, 48, { dry: true });
  const group = [[-8589.2, 32, -19199.3], [-8589.9, 31, -19197.4], [-8597.2, 31, -19199.9], [-8599.8, 31, -19200], [-8602, 31, -19199.6]].map(([x, y, z]) => ({ position: { x, y, z } }));
  const line = pickRefuge(cells, { x: -8590.3, z: -19199.3 }, group);
  const up = pickRefuge(cells, { x: -8590.3, z: -19199.3 }, group, new Set(), undefined, undefined, undefined, 31);
  assert.ok(line && line.y === 30, JSON.stringify(line));
  assert.ok(up && up.y >= 31, JSON.stringify(up));
});
