// Round 22e4 (healFirst.ts, docs/phases/22e4.md; 22e2's open questions 8 and 11, taken on the owner's standing word): from
// spiders, 20a's dead end away from them before 21b's walls where the bot stands; no heal_up hold in a witch's throw. The pure
// decisions.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { healFirstKnobs, healHoldStep, healStart, lowNoMeleeWay, spiderEndFirst, type HealStartState } from "./healFirst";

const knobsWere = { ...healFirstKnobs };
afterEach(() => {
  Object.assign(healFirstKnobs, knobsWere);
});

test("22e4: both knobs on by default", () => {
  assert.equal(knobsWere.spiderEnd, process.env.LOWSPIDER22E4?.trim().toLowerCase() !== "off");
  assert.equal(knobsWere.witch, process.env.HEALWITCH22E4?.trim().toLowerCase() !== "off");
});

test("22e4 spiderEnd: 7r's cavepair (two cave spiders at 3.3, walls where it stands): the dead end 14.1 from them first", () => {
  const base = { way: "walls" as const, foe: "cave_spider", foeAt: 3.3, clear: 14.1 };
  assert.equal(spiderEndFirst(base, true), true);
  assert.equal(spiderEndFirst({ ...base, foe: "spider" }, true), true, "7r's pair, 7l's lone spider");
  assert.equal(spiderEndFirst({ ...base, clear: null }, true), false, "no dead end read: the walls where it stands");
  assert.equal(spiderEndFirst({ ...base, clear: 3.3 }, true), false, "its far end no farther from them than the foe stands");
  assert.equal(spiderEndFirst({ ...base, clear: 3.4 }, true), true);
  assert.equal(spiderEndFirst({ ...base, foe: "zombie" }, true), false, "not a spider: 21b's walls as before");
  assert.equal(spiderEndFirst({ ...base, foe: "wither_skeleton" }, true), false);
  assert.equal(spiderEndFirst({ ...base, way: "pillar" }, true), false, "a pillar is K2's own");
  assert.equal(spiderEndFirst({ ...base, way: null }, true), false, "no walls to be had: the fight as before");
  assert.equal(spiderEndFirst(base, false), false, "the knob off: the line");
});

test("22e4 spiderEnd: K2's way for the cave pair at 3.3 is the walls (the read it replaces)", () => {
  const k2 = { low: true, sealed: false, foeAt: 3.3, pillarOk: false, blocks: 64, need: 6, wallsClose: true, held: 0, foe: "cave_spider" };
  assert.equal(lowNoMeleeWay(k2, true), "walls");
  assert.equal(spiderEndFirst({ way: lowNoMeleeWay(k2, true), foe: k2.foe, foeAt: k2.foeAt, clear: 14.1 }, true), true);
  assert.equal(lowNoMeleeWay({ ...k2, foeAt: 2.4 }, true), null, "at hand (WALLS_BEYOND): the line's fight, no flight either");
});

const calm: HealStartState = {
  health: 10,
  food: 20,
  canEat: true,
  nearest: null,
  shooterSees: false,
  hitLately: false,
  burning: false,
  steady: true,
  elsewhere: null,
  calls: [],
  wallsClose: true,
  now: 1000,
  quietUntil: 0
};

test("22e4 witch: 8i's hurt (health 10, a known witch 12 off in sight): no hold; none, the hold as before", () => {
  healFirstKnobs.witch = true;
  assert.equal(healStart({ ...calm, witch: 12 }), null);
  assert.equal(healStart({ ...calm, witch: 15.9 }), null);
  assert.equal(healStart({ ...calm, witch: null })?.how, "open");
  assert.equal(healStart(calm)?.how, "open", "absent: as before");
  healFirstKnobs.witch = false;
  assert.equal(healStart({ ...calm, witch: 12 })?.how, "open", "the knob off: the line");
});

test("22e4 witch: a known witch in sight ends the hold under way, again at once (8i's answer next)", () => {
  const s = { health: 11, upTo: 18, nearest: null, shooterSees: false, hit: null, burning: false, stalledMs: 0, elapsedMs: 0 };
  assert.deepEqual(healHoldStep({ ...s, witch: null }, true), { do: "hold" });
  assert.deepEqual(healHoldStep(s, true), { do: "hold" }, "absent: as before");
  const end = healHoldStep({ ...s, witch: 9.7 }, true);
  assert.equal(end.do, "end");
  assert.equal((end as { again: boolean }).again, true);
  assert.match((end as { why: string }).why, /a witch in sight 9\.7 blocks away/);
  assert.equal((healHoldStep({ ...s, health: 18, witch: 9.7 }, true) as { why: string }).why, "healed to 18", "healed first");
  assert.deepEqual(healHoldStep({ ...s, witch: 9.7 }, false), { do: "hold" }, "the knob off: the line");
});
