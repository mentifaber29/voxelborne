// Round 20a3 (docs/phases/20a3.md): the pure decisions of the owner's word on 20a's open point 4 (caveFlight.ts): in a cave out of
// full gear the group's flight goes upward only away from the shooters, never past them (awayFromShooters, groupShootersOf); and
// the flight from shooters digs in when hit on the way (caveFlightKnobs.shooterDig, 20a's hitsOnTheWay). On z19c-s3's place
// (the fixture 19c-z19c-s3-cave, read offline from the death world): 19c2's upward pick from where a flight began on the server
// went west to the ledge past the three skeletons; away from them it goes east, where the run's flight went. The review: the flight
// on after the dig-in's no is watched (flightOnGotNowhere, caveFlightKnobs.shooterDigMoves).
import assert from "node:assert/strict";
import { test } from "node:test";
import { SHOOTER_ON_GAIN, SHOOTER_ON_MS, awayFromShooters, caveFlightKnobs, flightOnGotNowhere, groupShootersOf } from "./caveFlight";
import { pickRefuge, reachableCells } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";
import { pastWitch } from "./witchWays";
import type { CellLookup } from "./walls";

function withKnobs<T>(set: Partial<typeof caveFlightKnobs>, f: () => T): T {
  const was = { ...caveFlightKnobs };
  Object.assign(caveFlightKnobs, set);
  try {
    return f();
  } finally {
    Object.assign(caveFlightKnobs, was);
  }
}

test("20a3 the knobs: all on by default", () => {
  assert.equal(caveFlightKnobs.groupAway, true);
  assert.equal(caveFlightKnobs.shooterDig, true);
  assert.equal(caveFlightKnobs.shooterDigSight, true);
  assert.equal(caveFlightKnobs.shooterDigMoves, true);
});

test("20a3 flightOnGotNowhere: read at SHOOTER_ON_MS; got nowhere across with a striker at hand, a bob in water no way, away no", () => {
  const from = { x: -8590.8, z: -19198.8, t: 1000 };
  // Before the read: nothing yet.
  assert.equal(flightOnGotNowhere(from, { x: -8590.8, z: -19198.8 }, 1000 + SHOOTER_ON_MS - 1, true), null);
  // The review's group rep 4: in the water's hole 0.5 across from where it said no, a zombie at hand: nowhere.
  assert.equal(flightOnGotNowhere(from, { x: -8590.3, z: -19199.1 }, 1000 + SHOOTER_ON_MS, true), true);
  // The measure's group rep 4 (moves1): bobbed and knocked 1.5 across in the water's hole by the read: nowhere.
  assert.equal(flightOnGotNowhere({ x: -8590.3, z: -19200.2, t: 0 }, { x: -8589.7, z: -19198.8 }, SHOOTER_ON_MS, true), true);
  // The same, not struck at hand (no mob that strikes at hand, no blow in the window: arrows alone): no cut, the flight on.
  assert.equal(flightOnGotNowhere(from, { x: -8590.3, z: -19199.1 }, 1000 + SHOOTER_ON_MS, false), false);
  // Off by SHOOTER_ON_GAIN or more across: on its way.
  assert.equal(flightOnGotNowhere(from, { x: from.x - SHOOTER_ON_GAIN, z: from.z }, 1000 + SHOOTER_ON_MS + 200, true), false);
  assert.equal(flightOnGotNowhere(from, { x: from.x - 2, z: from.z - 1.6 }, 1000 + SHOOTER_ON_MS, true), false);
});

test("20a3 awayFromShooters: past a shooter or nearer to one than the bot is not away; behind the bot and to the side, away", () => {
  const here = { x: 0.5, z: 0.5 };
  const west = [{ x: -6.5, z: 0.5 }];
  // Past it: beyond the shooter along the line from the bot (the ledge west of z19c-s3's skeletons).
  assert.equal(awayFromShooters(here, { x: -20, z: 1 }, west), false);
  // Toward it, short of it: nearer than the bot is.
  assert.equal(awayFromShooters(here, { x: -3, z: 0 }, west), false);
  // Behind the bot, east: away.
  assert.equal(awayFromShooters(here, { x: 9, z: 0 }, west), true);
  // To the side, farther from it than the bot: away.
  assert.equal(awayFromShooters(here, { x: 0, z: 9 }, west), true);
  // Two shooters, one each side: a cell away from one and toward the other is not away.
  assert.equal(awayFromShooters(here, { x: 9, z: 0 }, [...west, { x: 12.5, z: 0.5 }]), false);
  // No shooter: any cell.
  assert.equal(awayFromShooters(here, { x: -20, z: 0 }, []), true);
});

test("20a3 groupShootersOf: the group's walking shooters with the knob on; none with it off", () => {
  const group = [
    { name: "zombie", position: { x: 1, y: 31, z: 0 } },
    { name: "skeleton", position: { x: -7, y: 31, z: 0 } },
    { name: "stray", position: { x: -9, y: 31, z: 2 } },
    { name: "witch", position: { x: 3, y: 31, z: 3 } }
  ];
  assert.deepEqual(groupShootersOf(group), [{ x: -7, z: 0 }, { x: -9, z: 2 }]);
  withKnobs({ groupAway: false }, () => assert.deepEqual(groupShootersOf(group), []));
});

test("20a3 on z19c-s3's place: from where the line's flight began on the server, 19c2's upward pick goes past the skeletons, away from them it does not", () => {
  const site = readSite("19c-z19c-s3-cave");
  const look = siteLookup(site);
  const lookup: CellLookup = (x, y, z) => {
    const b = look({ x, y, z } as never);
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
  // caveShooters20a3.itest.ts, the probe's line rep (12.57 s): the flight from shooters began at (-8588, 32, -19196.6), the zombies
  // killed, the three skeletons 1.7 to 2 off north and north-west; its upward pick was the ledge west past them.
  const here = { x: -8588, y: 32, z: -19196.6 };
  const skeletons = [
    { x: -8586.7, y: 31, z: -19198.3 },
    { x: -8588.7, y: 32, z: -19198.4 },
    { x: -8589.6, y: 31.5, z: -19197.3 }
  ];
  const group = skeletons.map((p) => ({ name: "skeleton", position: p }));
  // The flight's own search (reflexes.ts fleeGroup: no `dry`).
  const cells = reachableCells(lookup, { x: -8588, y: 32, z: -19197 }, 2500, 48, {});
  const line = pickRefuge(cells, here, group, new Set(), undefined, undefined, undefined, 32);
  assert.ok(line && line.x < -8600 && pastWitch(here, line, skeletons), `the line past them: ${JSON.stringify(line)}`);
  const shooters = groupShootersOf(group);
  assert.equal(shooters.length, 3);
  const away = cells.filter((c) => awayFromShooters(here, c, shooters));
  const fix = pickRefuge(away, here, group, new Set(), undefined, undefined, undefined, 32);
  assert.ok(fix && fix.y >= 32 && !pastWitch(here, fix, skeletons), `the fix upward and away: ${JSON.stringify(fix)}`);
  for (const s of skeletons) assert.ok(Math.hypot(fix.x + 0.5 - s.x, fix.z + 0.5 - s.z) >= Math.hypot(here.x - s.x, here.z - s.z));
});
