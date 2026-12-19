// 14x: the column over the start scanned both ways, the owner's ring and the eye lock (strongholdPlan.ts's pure parts), on
// z14d-s4 (line d64ef2a1, server 4): its throws at (-12850, -4624) and (-12753, -4739), the stronghold's point (-12880,
// -6528), its start's box in the world's own structure data x -12878..-12874, y 37..47, z -6526..-6522, the walk in at y 25.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  PROBE_DEPTH,
  START_FLOOR_TOP,
  STRONGHOLD_TOP,
  UP_FEET,
  columnStand,
  eyeLockRefusal,
  firstPhase,
  fitLines,
  pointConfirmed,
  probeRow,
  probeRowsBelow,
  snapCorner,
  startColumn,
  type EyeLine,
  type XZ
} from "./strongholdPlan";

const CORNER = { x: -12880, z: -6528 };
/** The start piece's box (minecraft:shstart in the start chunk's structure data). */
const START_BOX = { x0: -12878, y0: 37, z0: -6526, x1: -12874, y1: 47, z1: -6522 };

function lineAt(from: XZ, to: XZ = CORNER): EyeLine {
  const a = Math.atan2(to.z - from.z, to.x - from.x);
  return { from, dir: { x: Math.cos(a), z: Math.sin(a) } };
}

test("z14d-s4's two throws, 1,800 off and 150 apart: the fit is on the corner, its 2.5 sd 5.9 along the lines and 0.16 across, and it snaps", () => {
  const fit = fitLines([lineAt({ x: -12850, z: -4624 }), lineAt({ x: -12753, z: -4739 })])!;
  assert.ok(Math.hypot(fit.x - CORNER.x, fit.z - CORNER.z) < 0.01);
  assert.equal(Math.round(2.5 * fit.sdMajor * 10) / 10, 5.9);
  assert.ok(2.5 * fit.sdMinor < 0.2, String(fit.sdMinor));
  assert.deepEqual(snapCorner(fit), CORNER);
});

test("the column at the corner's 4, 4 is the start's middle: inside its 5 by 5 (the start piece stands at the chunk's block 2, 2)", () => {
  const c = startColumn(CORNER);
  assert.deepEqual(c, { x: -12876, z: -6524 });
  assert.ok(c.x >= START_BOX.x0 && c.x <= START_BOX.x1 && c.z >= START_BOX.z0 && c.z <= START_BOX.z1);
  assert.equal(c.x - START_BOX.x0, 2);
  assert.equal(c.z - START_BOX.z0, 2);
});

test("which way first: up from under the highest start floor (z14d-s4 came in at y 25, its start's floor at 37), else down", () => {
  assert.equal(START_FLOOR_TOP, STRONGHOLD_TOP - 10);
  assert.equal(firstPhase(25), "up");
  assert.equal(firstPhase(-58), "up");
  assert.equal(firstPhase(UP_FEET - 1), "up");
  assert.equal(firstPhase(UP_FEET), "down");
  assert.equal(firstPhase(64), "down");
  // The scan up from y 25 meets the start's floor over the head (feet + 2) before it ends.
  assert.ok(START_BOX.y0 - 2 < UP_FEET);
  // And every start's floor is under the cell over the head at the scan's end.
  assert.ok(UP_FEET + 2 > START_FLOOR_TOP);
});

test("the owner's probes: every 5th head row from the strongholds' highest top (52) to their lowest floor (-62), 4 deep", () => {
  assert.ok(probeRow(52) && probeRow(47) && probeRow(-58));
  assert.ok(!probeRow(53) && !probeRow(51) && !probeRow(-63) && !probeRow(57));
  // From the surface over the column: 23 rows; every 5 consecutive rows (a corridor's height, the least of any piece) hold one.
  assert.equal(probeRowsBelow(70).length, 23);
  for (let y0 = -62; y0 + 4 <= 52; y0++) assert.ok([0, 1, 2, 3, 4].some((k) => probeRow(y0 + k)), String(y0));
  // From where z14d-s4 came in (feet 25, head 26): 17 rows, from 22 down; its stronghold lies over them all (y 23 to 47,
  // nothing of it within 6 of the column under its start's floor at 37), so no probe there meets it.
  const rows = probeRowsBelow(26);
  assert.deepEqual([rows.length, rows[0], rows[rows.length - 1]], [17, 22, -58]);
  // The strip mine's depth from a stand of the stair (within 1 of the middle): 5 or 6 off the column, past the start's box.
  assert.equal(PROBE_DEPTH, 4);
  assert.ok(PROBE_DEPTH + 1 > START_BOX.x1 - startColumn(CORNER).x + 1);
});

test("the eye lock: confirmed by an eye or by snapped lines locks every throw; a guess gets one eye, no more", () => {
  const at = { x: -12877, z: -6523 };
  assert.equal(eyeLockRefusal(undefined, 0, false, at), null);
  const lines = { ...CORNER, how: "the lines" as const };
  const eye = { ...CORNER, how: "the eye went to it" as const };
  const guess = { ...CORNER, how: "a guess, no eye to spare" as const };
  assert.ok(pointConfirmed(lines, 0) && pointConfirmed(eye, 0) && !pointConfirmed(guess, 0) && pointConfirmed(guess, 1));
  const r = eyeLockRefusal(lines, 0, false, at);
  assert.match(r ?? "", /^the eyes are locked: the stronghold's point \(-12880, -6528\) is confirmed \(the lines/);
  assert.match(r ?? "", /column at \(-12876, -6524\) somewhere between y -52 and 52/);
  assert.match(eyeLockRefusal(eye, 0, false, at) ?? "", /an eye went to it itself/);
  // Far off too: once confirmed, locked (the owner: "gesperrt").
  assert.ok(eyeLockRefusal(lines, 0, false, { x: -12850, z: -4624 }));
  // A guess: its one eye open, then shut; one that went to it confirms it.
  assert.equal(eyeLockRefusal(guess, 0, false, at), null);
  assert.match(eyeLockRefusal(guess, 0, true, at) ?? "", /is held \(a guess/);
  assert.match(eyeLockRefusal(guess, 1, true, at) ?? "", /is confirmed \(an eye went to it itself\)/);
});

test("the column's dry stand for a walk come in under the start: z14d-s4's column as generated (its aquifer at y 16 to 25)", () => {
  // Read on server 8 from the seed's stronghold (the drill's look): water 48..50, mossy bricks 47, cave air 38..46, stone
  // bricks 37, stone 35..36, dirt 33..34, stone 32, air 31, stone 26..30, water 16..25, stone 13..15.
  const at = (y: number): { name: string; solid: boolean } => {
    const name = y >= 48 ? "water" : y === 47 ? "mossy_stone_bricks" : y >= 38 ? "cave_air" : y === 37 ? "stone_bricks" : y >= 35 ? "stone" : y >= 33 ? "dirt" : y === 32 ? "stone" : y === 31 ? "air" : y >= 26 ? "stone" : y >= 16 ? "water" : "stone";
    return { name, solid: !/water|air/.test(name) };
  };
  // From the water's top (the run's walk went down into it): over it, on the stone at 26.
  assert.equal(columnStand(at, 24), 27);
  // From the tunnel's height (the walk at y 26 to 29): where it is.
  assert.equal(columnStand(at, 28), 28);
  // At the air cell at 31: its floor (30) is stone, so there.
  assert.equal(columnStand(at, 31), 31);
  // From deep in the water: the first dry stand over it.
  assert.equal(columnStand(at, 17), 27);
  // Nothing loaded: none.
  assert.equal(columnStand(() => null, 20), null);
});
