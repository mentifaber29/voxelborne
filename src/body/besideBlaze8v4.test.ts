// Round 8v4 (docs/phases/8v4.md), the owner's word (2026-12-05, on 8v3's questions 2 and 3; the coordinator's 186 and
// 187): 8v's cycle at a skeleton is held back too while a blaze within OTHERS_NEAR is known to the reflexes though out of sight now
// (seen a moment ago, its fireball came: cycleHeldByBlaze), and a skeleton of the kind out of the sword's reach is not the defend's
// while a blaze within OTHERS_NEAR the reflexes know of is in sight, a shield carried (defendHeldByBlaze; `defendKnown`: or known out
// of sight). All pure, behind shooterFight.ts besideBlazeKnobs. No server.
import assert from "node:assert/strict";
import { test } from "node:test";
import { OTHERS_NEAR, besideBlazeKnobs, blazeCountedLately, cycleHeldByBlaze, defendHeldByBlaze, type BlazeBeside } from "./shooterFight";

const on = { cycle: true, defend: true, defendKnown: false, seenMs: 10_000 };
const known = { cycle: true, defend: true, defendKnown: true, seenMs: 10_000 };
const off = { cycle: false, defend: false, defendKnown: false, seenMs: 0 };
const blaze = (distance: number, inSight: boolean, known = true): BlazeBeside => ({ name: "blaze", distance, inSight, known });

test("8v4: the knobs on by default (BESIDEBLAZE8V4_CYCLE=off, BESIDEBLAZE8V4_DEFEND=off give 8v3's line)", () => {
  assert.equal(besideBlazeKnobs.cycle, (process.env.BESIDEBLAZE8V4_CYCLE ?? "on").trim().toLowerCase() !== "off");
  assert.equal(besideBlazeKnobs.defend, (process.env.BESIDEBLAZE8V4_DEFEND ?? "on").trim().toLowerCase() !== "off");
  assert.equal(besideBlazeKnobs.defendKnown, (process.env.BESIDEBLAZE8V4_DEFEND_KNOWN ?? "on").trim().toLowerCase() !== "off");
  if (process.env.BESIDEBLAZE8V4_SEEN_MS === undefined) assert.equal(besideBlazeKnobs.seenMs, 10_000, "seenMs: the blaze's salvo period");
});

test("8v4 (seenMs): a blaze the cycle's reading counted is known to the hold within seenMs, not after, never with 0", () => {
  assert.equal(blazeCountedLately(1_000, 1_000, { seenMs: 10_000 }), true, "now");
  assert.equal(blazeCountedLately(1_000, 11_000, { seenMs: 10_000 }), true, "at the edge");
  assert.equal(blazeCountedLately(1_000, 11_001, { seenMs: 10_000 }), false, "after");
  assert.equal(blazeCountedLately(undefined, 1_000, { seenMs: 10_000 }), false, "never counted");
  assert.equal(blazeCountedLately(1_000, 1_000, { seenMs: 0 }), false, "0: mobKnown alone");
});

test("8v4 (Q186): a blaze known out of sight within 10 holds the cycle back; the words name it", () => {
  const words = cycleHeldByBlaze([blaze(6.24, false)], "skeleton", on);
  assert.ok(words, "held");
  assert.match(words ?? "", /^8v's cycle not started at the skeleton: a blaze 6\.2 off known out of sight .*within 10/);
});

test("8v4 (Q186): not held by a blaze in sight (8v3's reading counts that one), unknown, beyond 10, or with the knob off", () => {
  assert.equal(cycleHeldByBlaze([blaze(5, true)], "skeleton", on), null, "in sight: 8v3's");
  assert.equal(cycleHeldByBlaze([blaze(5, false, false)], "skeleton", on), null, "unknown");
  assert.equal(cycleHeldByBlaze([blaze(OTHERS_NEAR + 0.1, false)], "skeleton", on), null, "beyond OTHERS_NEAR");
  assert.equal(cycleHeldByBlaze([blaze(5, false)], "skeleton", off), null, "knob off");
  assert.equal(cycleHeldByBlaze([{ name: "magma_cube", distance: 3, inSight: false, known: true }], "skeleton", on), null, "not a blaze");
  assert.equal(cycleHeldByBlaze([], "skeleton", on), null, "none");
});

test("8v4 (Q186): of several, the nearest known out of sight named", () => {
  const words = cycleHeldByBlaze([blaze(9, false), blaze(3.1, true), blaze(4.4, false), blaze(2, false, false)], "stray", on) ?? "";
  assert.match(words, /at the stray: a blaze 4\.4 off/);
});

test("8v4 (Q187): a skeleton out of the sword's reach, a shield, a blaze known in sight within 10: no defend walk", () => {
  const words = defendHeldByBlaze({ target: "skeleton", inReach: false, shield: true, blazes: [blaze(8.04, true)] }, on);
  assert.ok(words, "held");
  assert.match(words ?? "", /^no defend walk at the skeleton out of the sword's reach: a blaze 8 off in sight within 10/);
});

test("8v4 (Q187): the defend as before in the sword's reach, with no shield, not a skeleton, the blaze out of sight, unknown or beyond 10, the knob off", () => {
  const base = { target: "skeleton", inReach: false, shield: true, blazes: [blaze(6, true)] };
  assert.equal(defendHeldByBlaze({ ...base, inReach: true }, on), null, "in reach");
  assert.equal(defendHeldByBlaze({ ...base, shield: false }, on), null, "no shield: the line's");
  assert.equal(defendHeldByBlaze({ ...base, target: "zombie" }, on), null, "not of the skeleton kind");
  assert.equal(defendHeldByBlaze({ ...base, target: "pillager" }, on), null, "a pillager: not the owner's skeleton");
  assert.equal(defendHeldByBlaze({ ...base, blazes: [blaze(6, false)] }, on), null, "out of sight");
  assert.equal(defendHeldByBlaze({ ...base, blazes: [blaze(6, true, false)] }, on), null, "unknown");
  assert.equal(defendHeldByBlaze({ ...base, blazes: [blaze(OTHERS_NEAR + 0.5, true)] }, on), null, "beyond 10");
  assert.equal(defendHeldByBlaze(base, off), null, "knob off");
  for (const kind of ["stray", "bogged", "parched"]) assert.ok(defendHeldByBlaze({ ...base, target: kind }, on), kind);
});

test("8v4 (defendKnown): the defend held too for a blaze known out of sight within 10, and only with `defend` on", () => {
  const base = { target: "skeleton", inReach: false, shield: true, blazes: [blaze(6.3, false)] };
  assert.match(defendHeldByBlaze(base, known) ?? "", /a blaze 6\.3 off known out of sight within 10/);
  assert.equal(defendHeldByBlaze(base, on), null, "in sight only");
  assert.equal(defendHeldByBlaze(base, { ...known, defend: false }), null, "defend off");
  assert.equal(defendHeldByBlaze({ ...base, blazes: [blaze(6.3, false, false)] }, known), null, "unknown");
  assert.equal(defendHeldByBlaze({ ...base, inReach: true }, known), null, "in reach");
  assert.match(defendHeldByBlaze({ ...base, blazes: [blaze(3, false), blaze(8, true)] }, known) ?? "", /a blaze 8 off in sight/, "one in sight named first");
});
