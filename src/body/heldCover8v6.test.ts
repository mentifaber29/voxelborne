// Round 8v6 (docs/phases/8v6.md), the owner's word (2026-12-05, on 8v4's questions 3 and 4: "follow the recommendation"):
// while the defend at a skeleton out of the sword's reach is held for a blaze (8v4's defendHeldByBlaze), its arrow on the bot with
// the bot in its sight is answered by take_cover from it (`cover`), and answer_hit's chase of it is held the same way (`answerHit`).
// The decision is pure (shooterFight.ts coverWhileHeld, behind heldCoverKnobs); the cover itself is take_cover's (reflexes.ts). No
// server.
import assert from "node:assert/strict";
import { test } from "node:test";
import { coverWhileHeld, defendHeldByBlaze, heldCoverKnobs, type BlazeBeside } from "./shooterFight";

const on = { cover: true, answerHit: true };
const off = { cover: false, answerHit: false };
const hold = { cycle: true, defend: true, defendKnown: true, seenMs: 10_000 };
const blaze = (distance: number, inSight: boolean, known = true): BlazeBeside => ({ name: "blaze", distance, inSight, known });
const HELD = "no defend walk at the skeleton out of the sword's reach: a blaze 6.2 off in sight within 10; the program on, the shield beside it";

test("8v6: `cover` off by default (BESIDEBLAZE8V6_COVER=on), `answerHit` on (BESIDEBLAZE8V6_ANSWER_HIT=off: 8v4's hold alone)", () => {
  assert.equal(heldCoverKnobs.cover, (process.env.BESIDEBLAZE8V6_COVER ?? "off").trim().toLowerCase() === "on");
  assert.equal(heldCoverKnobs.answerHit, (process.env.BESIDEBLAZE8V6_ANSWER_HIT ?? "on").trim().toLowerCase() !== "off");
});

test("8v6 (cover): the held skeleton's arrow on the bot, the bot in its sight and standing: take_cover from it", () => {
  assert.equal(coverWhileHeld({ held: HELD, via: "defend", shotBy: true, inItsSight: true, standing: true }, on), true);
});

test("8v6 (cover): not without the hold, without its arrow, out of its sight already, walking, or with the knob off", () => {
  assert.equal(coverWhileHeld({ held: null, via: "defend", shotBy: true, inItsSight: true, standing: true }, on), false, "not held: the defend as before");
  assert.equal(coverWhileHeld({ held: HELD, via: "defend", shotBy: false, inItsSight: true, standing: true }, on), false, "no arrow of it on the bot");
  assert.equal(coverWhileHeld({ held: HELD, via: "defend", shotBy: true, inItsSight: false, standing: true }, on), false, "out of its sight already");
  assert.equal(coverWhileHeld({ held: HELD, via: "defend", shotBy: true, inItsSight: true, standing: false }, on), false, "a walk under way (or not still for COVER_STOOD_MS): walks on past them");
  assert.equal(coverWhileHeld({ held: HELD, via: "defend", shotBy: true, inItsSight: true, standing: true }, off), false, "knob off: 8v4's hold alone");
  assert.equal(coverWhileHeld({ held: HELD, via: "defend", shotBy: true, inItsSight: true, standing: true }, { cover: false, answerHit: true }), false, "answerHit alone");
});

test("8v6 (answerHit): answer_hit's chase of a held skeleton: out of its sight instead; not without the hold, nor with the knob off", () => {
  assert.equal(coverWhileHeld({ held: HELD, via: "answer_hit" }, on), true);
  assert.equal(coverWhileHeld({ held: HELD, via: "answer_hit" }, { cover: true, answerHit: false }), false, "answerHit off: the chase");
  assert.equal(coverWhileHeld({ held: null, via: "answer_hit" }, on), false, "not held: the chase as before");
  assert.equal(coverWhileHeld({ held: HELD, via: "answer_hit" }, off), false, "knobs off");
});

test("8v6: the condition is 8v4's hold: a skeleton out of the sword's reach, a shield, a blaze known within 10; not in reach, nor with no shield", () => {
  const base = { target: "skeleton", inReach: false, shield: true, blazes: [blaze(6.2, true)] };
  const cover = (s: typeof base): boolean => coverWhileHeld({ held: defendHeldByBlaze(s, hold), via: "defend", shotBy: true, inItsSight: true, standing: true }, on);
  const chase = (s: typeof base): boolean => coverWhileHeld({ held: defendHeldByBlaze(s, hold), via: "answer_hit" }, on);
  assert.equal(cover(base), true, "in sight");
  assert.equal(cover({ ...base, blazes: [blaze(6.2, false)] }), true, "known out of sight (defendKnown)");
  assert.equal(chase(base), true, "answer_hit's");
  assert.equal(cover({ ...base, inReach: true }), false, "in the sword's reach: fought as before");
  assert.equal(chase({ ...base, inReach: true }), false, "in reach: answer_hit's fight as before");
  assert.equal(cover({ ...base, shield: false }), false, "no shield: the line's");
  assert.equal(cover({ ...base, target: "zombie" }), false, "not of the skeleton kind");
  assert.equal(cover({ ...base, blazes: [blaze(6.2, true, false)] }), false, "the blaze unknown");
  assert.equal(cover({ ...base, blazes: [] }), false, "no blaze");
  for (const kind of ["stray", "bogged", "parched"]) assert.equal(cover({ ...base, target: kind }), true, kind);
});
