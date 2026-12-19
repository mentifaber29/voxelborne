// Round 11g (loneStriker.ts): beside one wither skeleton alone, a shield carried, the blazes in sight beyond 10 weigh nothing in
// the group read (z10v-s8: one wither skeleton with blazes 13 and 15 off, alight, was run from down an open bridge in their fire).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { LONE_BLAZE_NEAR, farFromLone, loneStriker, loneStrikerKnobs } from "./loneStriker";
import type { EntityInfo } from "./observe";
import { readDanger } from "./reflexes";
import { BURST_RANGE, shieldKind } from "./shield";

let nextId = 1;
const info = (name: string, distance: number): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance });
const kindOf = (e: EntityInfo) => shieldKind({ name: e.name });
const all = (): boolean => true;
const knobsWere = { ...loneStrikerKnobs };

afterEach(() => {
  Object.assign(loneStrikerKnobs, knobsWere);
});

const lone = { lone: 1, strikeWeight: 1, plain: 0, walkers: 0, crowded: false, shield: true };

test("the lone rule: one wither skeleton, nothing else that strikes, no plain mob, no crowd, a shield carried (11g)", () => {
  assert.equal(LONE_BLAZE_NEAR, BURST_RANGE, "a blaze within the burst's guard range weighs as before");
  assert.equal(loneStriker(lone), true);
  assert.equal(loneStriker({ ...lone, shield: false }), false, "no shield: the line's read");
  assert.equal(loneStriker({ ...lone, lone: 2, strikeWeight: 2 }), false, "two wither skeletons");
  assert.equal(loneStriker({ ...lone, lone: 0 }), false, "another kind that strikes (a hoglin, a piglin)");
  assert.equal(loneStriker({ ...lone, strikeWeight: 2.5 }), false, "a piglin brute with it");
  assert.equal(loneStriker({ ...lone, plain: 1 }), false, "a plain mob with it");
  assert.equal(loneStriker({ ...lone, walkers: 1 }), false, "bare, a walking shooter leads");
  assert.equal(loneStriker({ ...lone, crowded: true }), false, "a crowd");
  loneStrikerKnobs.on = false;
  assert.equal(loneStriker(lone), false, "the knob off: the line's read");
});

test("a far blaze: beyond 10, of the hovering kind only (11g)", () => {
  assert.equal(farFromLone({ name: "blaze", distance: 13.2 }), true);
  assert.equal(farFromLone({ name: "blaze", distance: 10 }), false, "10 is near");
  assert.equal(farFromLone({ name: "blaze", distance: 9 }), false);
  assert.equal(farFromLone({ name: "skeleton", distance: 13 }), false, "a walking shooter a flight gets away from");
  assert.equal(farFromLone({ name: "ghast", distance: 30 }), false, "a ghast: its own rules");
});

test("the group read: z10v-s8's cut is no flight with a shield, a flight without one (11g, 5r unchanged)", () => {
  // -12.24 s: health 16.7, alight; one wither skeleton 2.9 off, two blazes in sight 13.2 and 15.1 off. The line: weight 2 of 2.
  const run = (): EntityInfo[] => [info("wither_skeleton", 2.9), info("blaze", 13.2), info("blaze", 15.1)];
  const alight = { health: 16.7, burning: true, withering: false };
  const line = readDanger(run(), kindOf, all, all, alight);
  assert.equal(line.score, 2);
  assert.equal(line.need, 2);
  assert.equal(line.flee, true, "no shield: run from, as on the line");
  const fix = readDanger(run(), kindOf, all, all, { ...alight, shield: true });
  assert.equal(fix.flee, false, "a shield: the skeleton fought");
  assert.equal(fix.score, 1);
  assert.deepEqual(fix.members.map((e) => e.name), ["wither_skeleton"]);
  // -10.15 s: health 11.3, alight, the skeleton 0.8 off, the blazes 15 off ("weight 2 of 1.5"): no group either (the low-health
  // flight, fleeAt, is the tick's own and not this read's).
  assert.equal(readDanger([info("wither_skeleton", 0.8), info("blaze", 15), info("blaze", 16)], kindOf, all, all, { health: 11.3, burning: true, withering: false, shield: true }).flee, false);
  // The drill's cut (blazeFlee11g five, met): withering after the first blow, health 17.1.
  assert.equal(readDanger([info("wither_skeleton", 2.9), info("blaze", 13.1), info("blaze", 14.5), info("blaze", 25.3)], kindOf, all, all, { health: 17.1, burning: false, withering: true, shield: true }).flee, false);
  // A blaze within 10 still weighs: one near is enough below 8, two near from 8 (5x's flight, the blazes 8 to 9 off).
  assert.equal(readDanger([info("wither_skeleton", 2), info("blaze", 8), info("blaze", 9)], kindOf, all, all, { health: 12, burning: false, withering: false, shield: true }).flee, true);
  assert.equal(readDanger([info("wither_skeleton", 2), info("blaze", 6), info("blaze", 13)], kindOf, all, all, { health: 7, burning: false, withering: false, shield: true }).flee, true, "the near one with it at 7");
  assert.equal(readDanger([info("wither_skeleton", 2), info("blaze", 6), info("blaze", 13)], kindOf, all, all, { health: 12, burning: false, withering: false, shield: true }).flee, false, "1.5 of 2: the far one weighs nothing");
  // Two wither skeletons with the far blazes: the line's read (a group without the full kit).
  assert.equal(readDanger([info("wither_skeleton", 2), info("wither_skeleton", 5), info("blaze", 13)], kindOf, all, all, { ...alight, shield: true }).flee, true);
  // Another that strikes beside it: the line's read (a piglin brute: 1.5 with the skeleton's 1).
  assert.equal(readDanger([info("wither_skeleton", 2), info("piglin_brute", 4), info("blaze", 13)], kindOf, all, all, { ...alight, shield: true }).flee, true);
  // A hoglin alone with far blazes: not the rule's kind, the line's read.
  assert.equal(readDanger([info("hoglin", 2), info("blaze", 13), info("blaze", 14)], kindOf, all, all, { ...alight, shield: true }).flee, true);
  // A skeleton far: still weighs (a flight gets away from what walks).
  assert.equal(readDanger([info("wither_skeleton", 2), info("skeleton", 13), info("skeleton", 14)], kindOf, all, all, { ...alight, shield: true }).flee, true);
  // The knob off: the line's read.
  loneStrikerKnobs.on = false;
  assert.equal(readDanger(run(), kindOf, all, all, { ...alight, shield: true }).flee, true);
});
