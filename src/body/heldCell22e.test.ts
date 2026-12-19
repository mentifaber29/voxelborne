// Round 22e, part one (docs/phases/22e.md; heldCell.ts): no slow nook under blows, no walls with a mob in a cell (the flight on in a
// flight, the shielded fight at hand elsewhere), a held cell struck out first with the sword.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NOOK_BLOWS_MS, heldCellKnobs, nookUnderBlows, strikeOutWith, wallsHereWay } from "./heldCell";

test("22e nookUnderBlows: with a striker at hand only a nook dug within NOOK_BLOWS_MS (z22e's two deepslate cells with a stone pickaxe not)", () => {
  // z22e: deepslate with a stone pickaxe, 1150 ms a cell on the ground.
  assert.equal(nookUnderBlows([1150, 1150], true, true), false);
  // z19c-s3: two stone cells with the iron pickaxe (0.4 s each).
  assert.equal(nookUnderBlows([400, 400], true, true), true);
  assert.equal(nookUnderBlows([NOOK_BLOWS_MS], true, true), true);
  // No striker at hand, or the knob off: as before.
  assert.equal(nookUnderBlows([1150, 1150], false, true), true);
  assert.equal(nookUnderBlows([1150, 1150], true, false), true);
});

test("22e wallsHereWay: no walls with a cell held or a striker within reach; the flight on in a flight, else the shielded fight", () => {
  assert.equal(wallsHereWay({ held: 0, strikerAt: null, inFlight: true, beyond: 2.5 }, true), "walls");
  assert.equal(wallsHereWay({ held: 0, strikerAt: 3, inFlight: true, beyond: 2.5 }, true), "walls");
  // z22e: "3 to place, 1 held ... south a zombie in it".
  assert.equal(wallsHereWay({ held: 1, strikerAt: 0.6, inFlight: true, beyond: 2.5 }, true), "flight");
  assert.equal(wallsHereWay({ held: 0, strikerAt: 1.2, inFlight: true, beyond: 2.5 }, true), "flight");
  assert.equal(wallsHereWay({ held: 1, strikerAt: null, inFlight: false, beyond: 2.5 }, true), "fight");
  assert.equal(wallsHereWay({ held: 0, strikerAt: 2, inFlight: false, beyond: 2.5 }, true), "fight");
  // The knob off: the line's walls.
  assert.equal(wallsHereWay({ held: 1, strikerAt: 0.6, inFlight: true, beyond: 2.5 }, false), "walls");
});

test("22e strikeOutWith: a striker in a wall cell struck with the sword from the first round; else 8n's block", () => {
  assert.equal(strikeOutWith({ round: 1, striker: true, weapon: true }, true), true);
  assert.equal(strikeOutWith({ round: 1, striker: false, weapon: true }, true), false);
  assert.equal(strikeOutWith({ round: 1, striker: true, weapon: false }, true), false);
  assert.equal(strikeOutWith({ round: 1, striker: true, weapon: true }, false), false);
});

test("22e heldCellKnobs: on by default (HELDCELL22E=off: the line)", () => {
  if (process.env.HELDCELL22E === undefined) {
    assert.equal(heldCellKnobs.nookBlows, true);
    assert.equal(heldCellKnobs.noWallsHeld, true);
    assert.equal(heldCellKnobs.heldFirst, true);
  }
});
