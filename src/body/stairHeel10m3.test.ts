// Round 10m3 (docs/phases/10m3.md), the owner's word on 10m2's question 1 (his 168): the zombie at the heels on the one-wide stair
// (stairHeel.ts). The pure halves on z10b-s2's stairs as zombieWave10m.itest.ts lays them: the first stair at x -563 (feet y at
// z -12779 - y, three cells each, two more at z -12800), the second stair under its lowest step (feet 21 at z -12802 down to 18
// at z -12805), the cut at (-563, 22, -12802) and 10m2's fix rep 6's plan up it (its tower of 3 at (-563, 21..23, -12802)).
import assert from "node:assert/strict";
import { test } from "node:test";
import { HEEL_AT, HEEL_GAP_MS, HEEL_SEAL_BLOWS, HEEL_TOWER_GAP_MS, heelMoment, narrowAt, stairHeelKnobs, towerApproach, type HeelScene, type PlanNode } from "./stairHeel";

const X = -563;
const air = new Set<string>();
const dig = (x: number, y: number, z: number): void => void air.add(`${x},${y},${z}`);
for (let y = 22; y <= 40; y++) for (let dy = 0; dy <= 2; dy++) dig(X, y + dy, -12779 - y);
dig(X, 22, -12800);
dig(X, 23, -12800);
for (const [y, z] of [[21, -12802], [20, -12803], [19, -12804], [18, -12805]]) for (let dy = 0; dy <= 2; dy++) dig(X, y + dy, z);
// An open room beside it (the cave): x -580..-570, y 16..19, z -12810..-12800, its floor at y 15.
for (let x = -580; x <= -570; x++) for (let y = 16; y <= 19; y++) for (let z = -12810; z <= -12800; z++) dig(x, y, z);
const lookup = (x: number, y: number, z: number) => ({ boundingBox: air.has(`${x},${y},${z}`) ? "empty" : "block" });

/** 10m2's fix rep 6 at 3.8 s (its PATH line): from the cave up the second stair, the tower of 3 at the cut, on up the first stair. */
const node = (x: number, y: number, z: number, place?: [number, number, number]): PlanNode => ({ x, y, z, ...(place ? { toPlace: [{ x: place[0], y: place[1] - 1, z: place[2], dx: 0, dy: 1, dz: 0, jump: true }] } : {}) });
const REP6: PlanNode[] = [
  node(-562.5, 16, -12806.5), node(-562.5, 17, -12805.5), node(-562.5, 18, -12804.5), node(-562.5, 19, -12803.5), node(-562.5, 20, -12802.5), node(-562.5, 21, -12801.5),
  node(-563, 22, -12802, [-563, 21, -12802]), node(-563, 23, -12802, [-563, 22, -12802]), node(-563, 24, -12802, [-563, 23, -12802]),
  node(-563, 24, -12803), node(-563, 25, -12804), node(-563, 26, -12805)
];

const scene = (over: Partial<HeelScene> = {}): HeelScene => ({ heel: { name: "zombie", distance: 1.4 }, narrow: true, towerAhead: false, sealOpen: false, sealBlows: 0, since: Infinity, ...over });

test("10m3: the knob: the blow on unless STAIR10M3=off (the line)", () => {
  assert.equal(stairHeelKnobs.blow, process.env.STAIR10M3 !== "off");
});

test("10m3: narrowAt: the second stair's steps and the cut's foot are one wide; the cave and the open room are not", () => {
  assert.equal(narrowAt(lookup, { x: -562.5, y: 21, z: -12801.5 }), true, "the tower's foot: on (the step up into the pocket) and back (down the second stair)");
  assert.equal(narrowAt(lookup, { x: -562.5, y: 19, z: -12803.5 }), true, "a step of the second stair");
  assert.equal(narrowAt(lookup, { x: -562.5, y: 30, z: -12808.5 }), true, "a step of the first stair");
  assert.equal(narrowAt(lookup, { x: -575.5, y: 16, z: -12805.5 }), false, "the open room");
});

test("10m3: towerApproach: rep 6's plan, its tower's foot (-563, 21, -12802) and the step before it; a plan without one, none", () => {
  const t = towerApproach(REP6);
  assert.ok(t);
  assert.equal(t.foot, "-563,21,-12802");
  assert.deepEqual([...t.cells].sort(), ["-563,20,-12803", "-563,21,-12802"]);
  assert.equal(towerApproach(REP6.slice(0, 6)), null, "no tower in it");
  const ahead: PlanNode[] = [node(-562.5, 21, -12801.5), { x: -563, y: 22, z: -12803, toPlace: [{ x: -563, y: 20, z: -12803, dx: 0, dy: 1, dz: 0 }] }];
  assert.equal(towerApproach(ahead), null, "a step up onto a block placed ahead is no tower");
});

test("10m3: heelMoment: before the tower, before a seal block (twice at most), one a gap; nothing without a zombie at the heels in a narrow place", () => {
  assert.deepEqual(heelMoment(scene({ towerAhead: true }), true), { moment: "tower" });
  assert.deepEqual(heelMoment(scene({ sealOpen: true }), true), { moment: "seal" });
  assert.equal(heelMoment(scene({ sealOpen: true, sealBlows: HEEL_SEAL_BLOWS }), true), null, "the seal's blows spent");
  assert.equal(heelMoment(scene(), true), null, "no tower, no seal to make room for");
  assert.equal(heelMoment(scene({ sealOpen: true, since: HEEL_GAP_MS - 1 }), true), null, "a seal's blow one a gap");
  assert.deepEqual(heelMoment(scene({ towerAhead: true, sealOpen: true, since: HEEL_TOWER_GAP_MS }), true), { moment: "tower" }, "the tower's past the half second after a seal's");
  assert.equal(heelMoment(scene({ towerAhead: true, since: HEEL_TOWER_GAP_MS - 1 }), true), null, "not within a hit's half second");
  assert.equal(heelMoment(scene({ towerAhead: true, narrow: false }), true), null, "the open cave");
  assert.equal(heelMoment(scene({ towerAhead: true, heel: { name: "zombie", distance: HEEL_AT + 0.1 } }), true), null, "not at its heels");
  assert.equal(heelMoment(scene({ towerAhead: true, heel: { name: "skeleton", distance: 1 } }), true), null, "a skeleton: not the wave's kind");
  assert.equal(heelMoment(scene({ towerAhead: true, heel: null }), true), null);
  assert.equal(heelMoment(scene({ towerAhead: true }), false), null, "the knob off: the line");
});
