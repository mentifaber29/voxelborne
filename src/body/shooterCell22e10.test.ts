// Round 22e10 (docs/phases/22e10.md; heldCell.ts shooterCellKnobs): a skeleton in a cell of the walls at critical health. Its cell
// struck with the sword at its turn (the block's hits left it there for seconds), the shield up while its bow is drawn; the
// flight's no-way-end walls not cut by 8v's "critical health: the walls first".
import assert from "node:assert/strict";
import { test } from "node:test";
import { SHOT_HOLD_MS, noWayWallsKept, shooterCellKnobs, shooterOutWith, strikeWaits } from "./heldCell";

test("22e10 shooterOutWith: a walking shooter in a wall cell struck with the sword from the first round; else 8n's block", () => {
  assert.equal(shooterOutWith({ round: 1, shooter: true, weapon: true }, true), true);
  assert.equal(shooterOutWith({ round: 3, shooter: true, weapon: true }, true), true);
  assert.equal(shooterOutWith({ round: 1, shooter: false, weapon: true }, true), false);
  // No sword carried: 8n's two hits with the block (the fist's knock-back).
  assert.equal(shooterOutWith({ round: 1, shooter: true, weapon: false }, true), false);
  assert.equal(shooterOutWith({ round: 0, shooter: true, weapon: true }, true), false);
  // The line.
  assert.equal(shooterOutWith({ round: 1, shooter: true, weapon: true }, false), false);
});

test("22e10 strikeWaits: the charge as before; at a shooter its drawn bow waited out with the shield up, SHOT_HOLD_MS past the charge at most", () => {
  const due = 10_000;
  // The charge not full: waits, any mob, the knob on or off (the line's own wait).
  assert.equal(strikeWaits({ now: due - 1, due, shooter: false, drawn: false }, true), true);
  assert.equal(strikeWaits({ now: due - 1, due, shooter: true, drawn: true }, false), true);
  // Full: a striker is struck; a shooter whose bow is not drawn too.
  assert.equal(strikeWaits({ now: due, due, shooter: false, drawn: true }, true), false);
  assert.equal(strikeWaits({ now: due, due, shooter: true, drawn: false }, true), false);
  // A shooter drawing: its arrow on the shield first, up to SHOT_HOLD_MS past the charge.
  assert.equal(strikeWaits({ now: due + 400, due, shooter: true, drawn: true }, true), true);
  assert.equal(strikeWaits({ now: due + SHOT_HOLD_MS - 1, due, shooter: true, drawn: true }, true), true);
  assert.equal(strikeWaits({ now: due + SHOT_HOLD_MS, due, shooter: true, drawn: true }, true), false);
  // The line: struck at the charge.
  assert.equal(strikeWaits({ now: due + 400, due, shooter: true, drawn: true }, false), false);
});

test("22e10 noWayWallsKept: 8v's walls cut held back only while the no-way end's walls are going up or held", () => {
  // The review's rep 3: cut 2.6 s into noWayEnd's walls ("critical health: the walls first"), the walls begun anew.
  assert.equal(noWayWallsKept(true, true), true);
  assert.equal(noWayWallsKept(false, true), false);
  assert.equal(noWayWallsKept(true, false), false);
});

test("22e10 shooterCellKnobs: on by default (SHOOTERCELL22E10=off: the line)", () => {
  if (process.env.SHOOTERCELL22E10 === undefined) {
    assert.equal(shooterCellKnobs.sword, true);
    assert.equal(shooterCellKnobs.keepWalls, true);
  }
  assert.ok(SHOT_HOLD_MS >= 1000 && SHOT_HOLD_MS <= 2000);
});
