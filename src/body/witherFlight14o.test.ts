// Round 14o (docs/phases/14o.md), z14e-s5's flight from three wither skeletons at the north end of a fortress corridor, without a
// server: the group the wither skeletons' reads are made on (deadEnd.ts deadEndGroup: the flight's group less a walking shooter
// out of the bot's sight), and on the run's world copy (the fixture 14o-z14e-s5-corridor, server 5's world at the death, read
// offline) 13u's dead end behind the bot and the line's first pick through the three (with the fortress zone and without).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { FORTRESS_CELL, cellsOutside, fortressZonesOf, zoneAt, type FortressCell } from "./bastion";
import { WALKING_SHOOTERS } from "./caution";
import { DEAD_END_KINDS, deadEndBehind, deadEndGroup, unseenShooterKnobs } from "./deadEnd";
import { pickRefuge, reachableCells } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";
import { Z14E_SEEN_CELLS } from "./testing/z14eSeen";
import type { CellLookup } from "./walls";

const walking = (name: string): boolean => WALKING_SHOOTERS.has(name);

test("14o: the switch on by default", () => {
  assert.equal(unseenShooterKnobs.out, true);
});

test("14o deadEndGroup: a walking shooter out of the bot's sight is none of the wither skeletons' group; one in sight and a blaze are", () => {
  const w = (id: number) => ({ id, name: "wither_skeleton" });
  const group = [w(1), w(2), w(3), { id: 4, name: "skeleton" }];
  const unseen = (e: { id: number }): boolean => e.id !== 4;
  assert.deepEqual(deadEndGroup(group, walking, unseen).map((e) => e.id), [1, 2, 3], "z14e-s5: the skeleton below, out of sight");
  assert.ok(deadEndGroup(group, walking, unseen).every((e) => DEAD_END_KINDS.has(e.name)), "the three alone: the reads are made");
  assert.deepEqual(deadEndGroup(group, walking, () => true).map((e) => e.id), [1, 2, 3, 4], "a skeleton that sees the bot stays (13u: no walls with a shooter seeing)");
  for (const name of ["stray", "bogged", "pillager"]) assert.equal(deadEndGroup([w(1), { id: 9, name }], walking, (e) => e.id !== 9).length, 1, `${name} out of sight: out`);
  assert.equal(deadEndGroup([w(1), { id: 9, name: "blaze" }], walking, (e) => e.id !== 9).length, 2, "a blaze is no walking shooter: as before");
  assert.equal(deadEndGroup([w(1), { id: 9, name: "ghast" }], walking, (e) => e.id !== 9).length, 2, "nor a ghast");
  assert.equal(deadEndGroup([w(1), { id: 9, name: "zombified_piglin" }], walking, () => false).length, 2, "a mob that strikes stays, seen or not");
  assert.deepEqual(deadEndGroup([], walking, () => false), []);
  unseenShooterKnobs.out = false;
  try {
    assert.deepEqual(deadEndGroup(group, walking, unseen).map((e) => e.id), [1, 2, 3, 4], "off: the whole group (the line)");
  } finally {
    unseenShooterKnobs.out = true;
  }
});

function lookupOf(name: string): CellLookup {
  const site = siteLookup(readSite(name));
  return (x, y, z) => {
    const b = site(new Vec3(x, y, z));
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
}

test("z14e-s5's corridor (the run's world copy): the three alone read as 13u's dead end behind the bot; the line's pick with the skeleton ran through them", () => {
  const lookup = lookupOf("14o-z14e-s5-corridor");
  // The flight's start (-10.3 s): the bot at (1332.7, 66, 495.5) over its own stair at the corridor's north end; two of the
  // three where their first blows came from, the third south of them in the crossing; the skeleton heard below at -18.6 s.
  const here = { x: 1332.7, y: 66, z: 495.5 };
  const feet = { x: 1332, y: 66, z: 495 };
  const three = [
    { x: 1333.4, y: 66, z: 498.4 },
    { x: 1333.5, y: 66, z: 498.7 },
    { x: 1333.5, y: 66, z: 502 }
  ];
  const dead = deadEndBehind(lookup, here, feet, three, reachableCells, () => true);
  assert.ok(dead, "13u's read on the three alone: a dead end");
  assert.equal(dead.cells, 73, "the bot's stair and the pocket north-east of it");
  assert.deepEqual({ x: dead.end.x, y: dead.end.y, z: dead.end.z, clear: dead.end.clear }, { x: 1344, y: 66, z: 481, clear: 20.2 }, "its farthest cell from them (any cell taking the walls)");
  // The line: the skeleton in the flight's group, so no wither skeletons' read; the fortress zone of what the run's eyes had
  // seen keeps the refuges to those 4 further from its blocks (14l, from inside): the best of them in the corridor west of the
  // crossing, the way there past the three.
  const cells = reachableCells(lookup, feet);
  const group = [...three, { x: 1336.5, y: 60, z: 488.5 }].map((p) => ({ position: { x: p.x, z: p.z } }));
  const bricks: FortressCell[] = Z14E_SEEN_CELLS.map((c) => ({ ...c, at: 0 }));
  const zones = fortressZonesOf(bricks, 0);
  assert.ok(zoneAt(zones, here), "the bot inside the fortress's zone");
  assert.equal(FORTRESS_CELL, 4);
  const line = pickRefuge(cellsOutside(zones, cells, here), here, group)!;
  assert.deepEqual({ x: line.x, y: line.y, z: line.z }, { x: 1321, y: 66, z: 516 }, "the line's pick: the corridor west of the crossing, south of the three");
  // Without the zone the pick is south through them too (the main corridor): the zone is not what sent the flight into them.
  const noZone = pickRefuge(cells, here, group)!;
  assert.deepEqual({ x: noZone.x, y: noZone.y, z: noZone.z }, { x: 1332, y: 66, z: 518 });
});
