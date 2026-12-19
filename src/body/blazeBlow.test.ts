// Round chk3b (docs/phases/chk3b.md): a blaze's own blow makes it the defend's, its fireball does not; the knob off is the line.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { blowOf } from "./chaseStriker";
import { BLOW_FOUGHT_WITHIN, BLOW_REMEMBERED_MS, blazeBlowFrom, blazeBlowKnobs, hitWasBlow } from "./blazeBlow";

// chk3b (section 8): on before each, whatever BLAZE_BLOW says; the test of the knob off sets it itself.
beforeEach(() => {
  blazeBlowKnobs.blow = true;
});

const BOT = 100;
const blaze = { id: 7, name: "blaze", distance: 4 };

test("chk3b: a blaze's blow pushes the bot 4 off: the blaze is the defend's, the hit no shot", () => {
  // The server names the blaze as both cause and direct source of its blow (ids one up in the packet).
  const id = blowOf({ entityId: BOT, sourceCauseId: 8, sourceDirectId: 8 }, BOT);
  assert.equal(id, 7);
  assert.deepEqual(blazeBlowFrom([{ id: 7, t: 1000 }], [blaze], 1500), blaze);
});

test("chk3b: its fireball is no blow: read as a shot as before", () => {
  // A fireball's hit: the blaze the cause, the fireball (id 51, 52 in the packet) the direct source.
  assert.equal(blowOf({ entityId: BOT, sourceCauseId: 8, sourceDirectId: 52 }, BOT), null);
  assert.equal(blazeBlowFrom([], [blaze], 1500), null);
});

test("chk3b: only lately, only within the defend's reach for a mob that struck, only a blaze", () => {
  assert.deepEqual(blazeBlowFrom([{ id: 7, t: 1000 }], [blaze], 1000 + 6000), blaze, "struck while a reaction before ran: still the defend's");
  assert.equal(blazeBlowFrom([{ id: 7, t: 1000 }], [blaze], 1000 + BLOW_REMEMBERED_MS + 1), null, "older than BLOW_REMEMBERED_MS");
  assert.equal(blazeBlowFrom([{ id: 7, t: 1000 }], [{ ...blaze, distance: BLOW_FOUGHT_WITHIN + 0.1 }], 1500), null, "flown off");
  assert.equal(blazeBlowFrom([{ id: 7, t: 1000 }], [{ ...blaze, name: "zombie" }], 1500), null, "another kind is the attacker's reading");
  assert.equal(blazeBlowFrom([{ id: 7, t: 1000 }], [], 1500), null, "not known about the bot (dead, gone)");
  const other = { id: 9, name: "blaze", distance: 2 };
  assert.deepEqual(blazeBlowFrom([{ id: 7, t: 1000 }, { id: 9, t: 1200 }], [blaze, other], 1500), other, "the one that struck last");
});

test("chk3b: the last hit a blow or a shot: its blow noted with it, or not", () => {
  assert.equal(hitWasBlow([{ id: 7, t: 1000 }], { id: 7, t: 1001 }), true, "the blow's own hit");
  assert.equal(hitWasBlow([{ id: 7, t: 1000 }], { id: 7, t: 4000 }), false, "its fireball 3 s after its blow: a shot");
  assert.equal(hitWasBlow([{ id: 7, t: 1000 }], { id: 9, t: 1000 }), false, "another's hit");
  assert.equal(hitWasBlow([], null), false);
});

test("chk3b: the knob off is the line: no blaze's blow read", () => {
  blazeBlowKnobs.blow = false;
  assert.equal(blazeBlowFrom([{ id: 7, t: 1000 }], [blaze], 1500), null);
});
