// Round wall1 (wallHold.ts strikerInside, docs/phases/wall1.md): the hold in the flight's walls fights a plain mob that strikes
// at hand in the bot's cell too, on Dieter's walls of 2026-12-10 at (1447, 89, 352) (a zombie came in, struck four times, no
// blow back: 11m's fight inside read only the kinds the walls keep out).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { insideCell, strikerInside, strikesAtWalls, wallHoldKnobs, type Cell, type InsideMob } from "./wallHold";

const knobsWere = { ...wallHoldKnobs };
afterEach(() => {
  Object.assign(wallHoldKnobs, knobsWere);
});

/** The death's cell: the feet at y 89 on the grass at 88, the walls round it at 89 and 90. */
const CELL: Cell = { x: 1447, y: 89, z: 352 };
const mob = (id: number, x: number, y: number, z: number, kind: "plain" | "keptOut" | "shooter", width = 0.6): InsideMob => ({
  id,
  position: { x, y, z },
  width,
  keptOut: kind === "keptOut",
  plain: kind === "plain"
});

test("a zombie in the bot's cell: fought inside the walls, as a wither skeleton is (wall1)", () => {
  // Dieter's zombie, in his cell beside him (he stood at (1447.7, 89, 352.3)).
  const zombie = mob(1, 1447.4, 89, 352.6, "plain");
  assert.equal(insideCell(CELL, zombie.position, zombie.width), true, "its box in the cell");
  assert.equal(strikesAtWalls({ name: "zombie" }), false, "11m's kinds: a zombie is none of them (the line: never fought there)");
  assert.equal(strikerInside(CELL, [zombie])?.id, 1, "wall1: fought");
  assert.equal(strikerInside(CELL, [mob(2, 1447.5, 89, 352.5, "keptOut")])?.id, 2, "11m's wither skeleton as before");
  assert.equal(strikerInside(CELL, [mob(3, 1447.3, 89, 352.4, "plain", 1.4)])?.id, 3, "a spider (1.4 across)");
});

test("the knob off: 11m's kinds only, the zombie in the cell left as the line left it (wall1)", () => {
  wallHoldKnobs.insidePlain = false;
  const zombie = mob(1, 1447.4, 89, 352.6, "plain");
  assert.equal(strikerInside(CELL, [zombie]), undefined);
  assert.equal(strikerInside(CELL, [zombie], true)?.id, 1, "asked with plainToo all the same");
  assert.equal(strikerInside(CELL, [mob(2, 1447.5, 89, 352.5, "keptOut")])?.id, 2, "a wither skeleton: as ever");
});

test("not inside: beyond a wall, over the walls' top, a shooter in the cell; the nearest of two first (wall1)", () => {
  assert.equal(strikerInside(CELL, [mob(1, 1445.5, 90, 352.5, "plain")]), undefined, "on the higher ground beyond the west wall");
  assert.equal(strikerInside(CELL, [mob(1, 1447.5, 91.5, 352.5, "plain")]), undefined, "up over the walls' top");
  assert.equal(strikerInside(CELL, [mob(1, 1447.5, 89, 350.4, "plain")]), undefined, "beyond the north wall");
  assert.equal(strikerInside(CELL, [mob(1, 1447.5, 89, 352.5, "shooter")]), undefined, "a skeleton in the cell: no striker at hand (the shield's rule for it is the guard's)");
  const two = [mob(1, 1447.6, 89, 352.4, "plain"), mob(2, 1447.4, 89, 352.6, "keptOut")];
  assert.equal(strikerInside(CELL, two)?.id, 1, "the list's order (nearest first), whatever the kind");
  assert.equal(strikerInside(CELL, []), undefined);
});
