// Round 22e6 (healFirst.ts, docs/phases/22e6.md; 22e4's open questions 1 and 2, taken on the owner's standing word): no heal_up
// hold while a witch's poison is on (8i's and 9e's meal of the most saturation heals there), and none where the health itself is
// at `upTo` already (the start read the health less the poison to come, the step the health itself). The pure decisions.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { healFirstKnobs, healHoldStep, healStart, type HealStartState } from "./healFirst";

const knobsWere = { ...healFirstKnobs };
afterEach(() => {
  Object.assign(healFirstKnobs, knobsWere);
});

test("22e6: both knobs on by default", () => {
  assert.equal(knobsWere.poison, process.env.HOLDPOISON22E6?.trim().toLowerCase() !== "off");
  assert.equal(knobsWere.full, process.env.HOLDFULL22E6?.trim().toLowerCase() !== "off");
});

/** 8i's shaft (witch8i.itest.ts poisoned): a block over the head, the witch out of sight, the bar at 20, the poison's net to come. */
const shaft: HealStartState = {
  health: 3,
  food: 20,
  canEat: true,
  nearest: null,
  shooterSees: false,
  hitLately: false,
  burning: false,
  steady: true,
  elsewhere: null,
  calls: [],
  wallsClose: false,
  now: 1000,
  quietUntil: 0,
  witch: null,
  plain: 16.8
};

test("22e6 poison: in 8i's shaft under a witch's poison, out of its sight: no hold; the poison not a witch's: the hold as before", () => {
  healFirstKnobs.poison = true;
  healFirstKnobs.full = true;
  assert.equal(healStart({ ...shaft, witchPoison: true }), null);
  assert.equal(healStart({ ...shaft, witchPoison: false })?.how, "open", "a cave spider's or a bogged's poison: 21b's hold");
  assert.equal(healStart(shaft)?.how, "open", "absent: as before");
  healFirstKnobs.poison = false;
  assert.equal(healStart({ ...shaft, witchPoison: true })?.how, "open", "the knob off: the line");
});

test("22e6 poison: only the hold in the open; K1's walls in a shooter's sight as before (not this case)", () => {
  healFirstKnobs.poison = true;
  const seen = { ...shaft, shooterSees: true, wallsClose: true };
  assert.equal(healStart({ ...seen, witchPoison: true })?.how, "walls");
  assert.equal(healStart({ ...seen, witchPoison: false })?.how, "walls");
  assert.equal(healStart({ ...seen, wallsClose: false, witchPoison: true }), null, "no walls to close: none, as before");
});

test("22e6 full: poisoned at 19 or 20 (the health less the poison 1): no hold that would end at once, healed; under upTo the hold", () => {
  healFirstKnobs.full = true;
  healFirstKnobs.poison = false;
  const poisoned = { ...shaft, health: 1, witchPoison: false };
  assert.equal(healStart({ ...poisoned, plain: 20 }), null);
  assert.equal(healStart({ ...poisoned, plain: 19 }), null);
  assert.equal(healStart({ ...poisoned, plain: healFirstKnobs.upTo }), null, "at upTo: the step's own 'healed'");
  assert.equal(healStart({ ...poisoned, plain: 17.9 })?.how, "open", "under upTo: 21b's hold");
  const { plain: _plain, ...unread } = poisoned;
  assert.equal(healStart(unread)?.how, "open", "absent: as before");
  // The line's loop: the start on the health less the poison, the step on the health itself, ended at once.
  healFirstKnobs.full = false;
  assert.equal(healStart({ ...poisoned, plain: 20 })?.how, "open", "the knob off: the line");
  const step = healHoldStep({ health: 20, upTo: healFirstKnobs.upTo, nearest: null, shooterSees: false, hit: null, burning: false, stalledMs: 0, elapsedMs: 0 });
  assert.deepEqual(step, { do: "end", again: true, why: "healed to 20" }, "the line's hold ends at once, again at once");
});

test("22e6 poison: a witch's poison on ends the hold under way, again at once; healed and a witch in sight come first", () => {
  const s = { health: 11, upTo: 18, nearest: null, shooterSees: false, hit: null, burning: false, stalledMs: 0, elapsedMs: 0 };
  assert.deepEqual(healHoldStep({ ...s, witchPoison: false }, true, true), { do: "hold" });
  assert.deepEqual(healHoldStep(s, true, true), { do: "hold" }, "absent: as before");
  const end = healHoldStep({ ...s, witchPoison: true }, true, true);
  assert.equal(end.do, "end");
  assert.equal((end as { again: boolean }).again, true);
  assert.match((end as { why: string }).why, /a witch's poison on/);
  assert.equal((healHoldStep({ ...s, health: 18, witchPoison: true }, true, true) as { why: string }).why, "healed to 18", "healed first");
  assert.match((healHoldStep({ ...s, witch: 9.7, witchPoison: true }, true, true) as { why: string }).why, /a witch in sight 9\.7/, "22e4's witch in sight first");
  assert.deepEqual(healHoldStep({ ...s, witchPoison: true }, true, false), { do: "hold" }, "the knob off: the line");
});
