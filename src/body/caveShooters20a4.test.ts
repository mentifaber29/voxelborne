// Round 20a4 (docs/phases/20a4.md): the pure decision of the owner's word on 20a3's question 1 (caveFlight.ts shootersBarTheWayOut,
// caveFlightKnobs.shooterEnd): at a dead end with the shooters between the bot and the way out, the flight from shooters does not go
// back past them; it digs in at the far end. On z19c-s3's place (the fixture 19c-z19c-s3-cave, read offline from the death world):
// from the side passage's far end, where 20a3's fix measures turned back west past the skeletons (moves3.log `heels` rep 2 at
// 3.94 s, `group` rep 3 at 8.84 s), no cell away from them lies 8 or more off, the pick as before is past them, and the rock there
// has 19c's nook; from the passage's mouth, where the flight began, the away pick finds one (no dead end).
import assert from "node:assert/strict";
import { test } from "node:test";
import { NOOK_MIDDLE_FROM, awayFromShooters, caveFlightKnobs, caveNookPlan, groupShootersOf, offCellMiddle, offNookMiddle, shootersBarTheWayOut } from "./caveFlight";
import { pickRefuge, reachableCells } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";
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

test("20a4 the knobs: on by default", () => {
  assert.equal(caveFlightKnobs.shooterEnd, true);
  assert.equal(caveFlightKnobs.nookMiddle, true);
});

test("20a4 offNookMiddle: against the nook's back (0.2 off its middle by a hair: bunker's own walk) and at x .3 toward the mouth, the step; near the middle, far off or the knob off: none", () => {
  // The far end's nook (-8587, 30, -19184), dug west from its mouth (-8586, 30, -19184): its middle x -8586.5.
  const stand = { x: -8587, z: -19184 };
  // Against its back after the step in: the rock at x -8587 holds the body's side, its middle at -8587 + 0.3. As the floats fall
  // that is more than 0.2 off the cell's middle, so bunker (off > 0.2) would take its own walk to the middle from there.
  const back = { x: -8587 + 0.3, z: -19183.5 };
  assert.ok(offCellMiddle(back, stand) > 0.2);
  assert.equal(offNookMiddle(back, stand), true);
  // The probe's x .3 (the body at the mouth's face): the step too.
  assert.equal(offNookMiddle({ x: -8586.3, z: -19183.5 }, stand), true);
  // Near the middle: none (bunker has no walk to take either).
  assert.equal(offNookMiddle({ x: -8586.5, z: -19183.5 }, stand), false);
  assert.equal(offNookMiddle({ x: -8586.5 - NOOK_MIDDLE_FROM + 0.01, z: -19183.55 }, stand), false);
  // Gone from it (more than 1.5 across): none.
  assert.equal(offNookMiddle({ x: -8584.5, z: -19183.5 }, stand), false);
  withKnobs({ nookMiddle: false }, () => assert.equal(offNookMiddle(back, stand), false));
});

test("20a4 shootersBarTheWayOut: no away pick and the way out past a shooter or nearer to one; an away pick, a way out away, no shooter or no refuge: no", () => {
  const here = { x: 0.5, z: 0.5 };
  const west = [{ x: -6.5, z: 0.5 }];
  // The way out past the shooter (west beyond it), no away pick: barred.
  assert.equal(shootersBarTheWayOut(here, { x: -20, z: 1 }, west, null), true);
  // The way out toward it, short of it (nearer than the bot is): barred.
  assert.equal(shootersBarTheWayOut(here, { x: -3, z: 5 }, west, null), true);
  // The way out away from it (east, behind the bot): not barred (the pick as before is away anyway).
  assert.equal(shootersBarTheWayOut(here, { x: 12, z: 0 }, west, null), false);
  // 20a3's away pick found one: not barred.
  assert.equal(shootersBarTheWayOut(here, { x: -20, z: 1 }, west, { x: 9, z: 0 }), false);
  // No shooter read (19c2's pick, or none about): not barred.
  assert.equal(shootersBarTheWayOut(here, { x: -20, z: 1 }, [], null), false);
  // No refuge at all: 5r's "no way out" (its walls), not this.
  assert.equal(shootersBarTheWayOut(here, null, west, null), false);
  // The knob off: the line.
  withKnobs({ shooterEnd: false }, () => assert.equal(shootersBarTheWayOut(here, { x: -20, z: 1 }, west, null), false));
});

const site = readSite("19c-z19c-s3-cave");
const look = siteLookup(site);
const lookup: CellLookup = (x, y, z) => {
  const b = look({ x, y, z } as never);
  return b ? { name: b.name, boundingBox: b.boundingBox } : null;
};

/** reflexes.ts fleeGroup's picks with 20a3's away rule, from `here` (feet `feet`), the flight begun at `start` (null at the first leg). */
function picks(here: { x: number; y: number; z: number }, skeletons: Array<{ x: number; y: number; z: number }>, start: { x: number; z: number } | null) {
  const feet = { x: Math.floor(here.x), y: Math.floor(here.y), z: Math.floor(here.z) };
  const cells = reachableCells(lookup, feet, undefined, undefined, {});
  const group = skeletons.map((p) => ({ name: "skeleton", position: p }));
  const shooters = groupShootersOf(group);
  const away = cells.filter((c) => awayFromShooters(here, c, shooters));
  const onFrom = start ?? undefined;
  const upOnly = pickRefuge(away, here, group, new Set(), onFrom, undefined, undefined, feet.y);
  const upPick = upOnly ?? pickRefuge(away, here, group, new Set(), onFrom);
  const refuge = upPick ?? pickRefuge(cells, here, group, new Set(), onFrom);
  return { cells, shooters, away, upPick, refuge, barred: shootersBarTheWayOut(here, refuge, shooters, upPick) };
}

test("20a4 on z19c-s3's place: at the side passage's far end the away pick finds none, the way out is past the skeletons: barred; the nook is there", () => {
  // 20a3's moves3.log `heels` rep 2 (fix) at 3.94 s: the bot at the far end (-8585.5, 30, -19184.5) after two legs from the mouth
  // (-8585.5, 31, -19198.5), the three skeletons in the open cave north-west; its pick went back west past them to (-8611, 32, -19197).
  const end = { x: -8585.5, y: 30, z: -19184.5 };
  const skeletons = [
    { x: -8595.7, y: 31, z: -19194.2 },
    { x: -8594.8, y: 31, z: -19193.3 },
    { x: -8601.5, y: 31, z: -19199.6 }
  ];
  const r = picks(end, skeletons, { x: -8585.5, z: -19198.5 });
  assert.ok(r.away.length > 0, "the far end's pocket is away from them");
  assert.equal(r.upPick, null, `no away cell 8 or more off: ${JSON.stringify(r.upPick)}`);
  assert.ok(r.refuge && r.refuge.x < -8600, `the way out west past them: ${JSON.stringify(r.refuge)}`);
  assert.equal(r.barred, true);
  // 19c's nook from there (the rock of the passage's south part): within CAVE_NOOK_WALK, dug with an iron pickaxe.
  const nookLookup = (x: number, y: number, z: number) => lookup(x, y, z);
  const nook = caveNookPlan(nookLookup, { x: -8586, y: 30, z: -19185 }, skeletons, () => 600);
  assert.ok(nook, "a nook at the far end");
  assert.ok(nook.steps <= 3 && nook.plan.stand.z >= -19190, `the nook in the passage's south part: ${JSON.stringify(nook)}`);
});

test("20a4 on z19c-s3's place: 20a3's `group` rep 3 at the passage's east arm, the way out west past them: barred", () => {
  // moves3.log `group` rep 3 (fix) at 8.84 s: the bot at (-8582.5, 31, -19181.5), the flight begun in the water at (-8589.3, 31,
  // -19198.5), the skeletons come to the passage's mouth; its pick (-8613, 34, -19197) west past them ("away 5 PAST").
  const r = picks({ x: -8582.5, y: 31, z: -19181.5 }, [
    { x: -8591.3, y: 32.1, z: -19196.3 },
    { x: -8589.1, y: 32, z: -19189.2 },
    { x: -8589.3, y: 31, z: -19194.6 }
  ], { x: -8589.3, z: -19198.5 });
  assert.equal(r.upPick, null);
  assert.ok(r.refuge && r.refuge.x < -8600, `the way out west past them: ${JSON.stringify(r.refuge)}`);
  assert.equal(r.barred, true);
});

test("20a4 on z19c-s3's place: at the passage's mouth, where the flight from shooters began in `heels`, the away pick finds one: not barred", () => {
  const r = picks({ x: -8585.5, y: 31, z: -19198.5 }, [
    { x: -8597.3, y: 31, z: -19199.8 },
    { x: -8599.8, y: 31, z: -19199.5 },
    { x: -8601.5, y: 31, z: -19199.6 }
  ], null);
  assert.ok(r.upPick, "an away pick");
  assert.equal(r.barred, false);
});
