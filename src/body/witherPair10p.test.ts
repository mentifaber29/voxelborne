// Round 10p (witherPair.ts): the full kit fights up to two wither skeletons (for the owner to confirm), and a flight's leg
// that stands still with a wither skeleton at hand meets it by the shield rule before the next leg.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { EntityInfo } from "./observe";
import { readDanger } from "./reflexes";
import { shieldKind } from "./shield";
import { WITHER_PAIR_MOST, WITHER_STALL_SHIELD_MS, stallShieldAt, witherPairFights, witherPairKnobs } from "./witherPair";
import { witherThreeKnobs } from "./witherThree";

let nextId = 1;
const info = (name: string, distance: number): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance });
const kindOf = (e: EntityInfo) => shieldKind({ name: e.name });
const all = (): boolean => true;
const knobsWere = { ...witherPairKnobs };

afterEach(() => {
  Object.assign(witherPairKnobs, knobsWere);
});

test("the pair's fight: up to two wither skeletons, nothing else, no shooter, the full kit (10p)", () => {
  assert.equal(WITHER_PAIR_MOST, 2);
  assert.equal(witherPairFights(["wither_skeleton", "wither_skeleton"], 2, 0, true), true);
  assert.equal(witherPairFights(["wither_skeleton"], 1, 0, true), true, "one (5r fights it anyway)");
  assert.equal(witherPairFights(["wither_skeleton", "wither_skeleton"], 3, 0, true), false, "a third within 16");
  assert.equal(witherPairFights(["wither_skeleton", "wither_skeleton"], 2, 1, true), false, "a shooter in sight");
  assert.equal(witherPairFights(["wither_skeleton", "blaze"], 1, 1, true), false, "a blaze in the group");
  assert.equal(witherPairFights(["wither_skeleton", "zombified_piglin"], 1, 0, true), false, "another that strikes");
  assert.equal(witherPairFights(["wither_skeleton", "wither_skeleton"], 2, 0, false), false, "less than the full kit");
  assert.equal(witherPairFights([], 0, 0, true), false, "no group");
  witherPairKnobs.fight = false;
  assert.equal(witherPairFights(["wither_skeleton", "wither_skeleton"], 2, 0, true), false, "the knob off: the line's flight");
});

test("the group read: z10j-s1's pair withering is no flight in the full kit, a flight without it (10p, 5r unchanged)", () => {
  // z10j-s1 at 63.684: health 17.5 after the first blow, the wither on, two wither skeletons 1.7 and 6.7 off.
  const run = (): EntityInfo[] => [info("wither_skeleton", 1.7), info("wither_skeleton", 6.7)];
  const withering = { health: 17.5, burning: false, withering: true };
  assert.equal(readDanger(run(), kindOf, all, all, withering).flee, true, "5r: no full kit, run from");
  assert.equal(readDanger(run(), kindOf, all, all, { ...withering, fullKit: false }).flee, true);
  assert.equal(readDanger(run(), kindOf, all, all, { ...withering, fullKit: true }).flee, false, "the full kit fights them");
  // Hurt, alight, both: still fought (the low-health flight, fleeAt, is the tick's own and not this read's).
  assert.equal(readDanger(run(), kindOf, all, all, { health: 9, burning: true, withering: true, fullKit: true }).flee, false);
  // Three: the flight, near or not (a third within the read's 16 counts), with 14u's stand off; with it on (witherThree.ts) fought.
  const standWas = witherThreeKnobs.stand;
  witherThreeKnobs.stand = false;
  assert.equal(readDanger([...run(), info("wither_skeleton", 4)], kindOf, all, all, { ...withering, fullKit: true }).flee, true);
  assert.equal(readDanger([...run(), info("wither_skeleton", 14)], kindOf, all, all, { ...withering, fullKit: true }).flee, true, "a third 14 off");
  witherThreeKnobs.stand = true;
  assert.equal(readDanger([...run(), info("wither_skeleton", 4)], kindOf, all, all, { ...withering, fullKit: true }).flee, false, "14u: three fought");
  assert.equal(readDanger([...run(), info("wither_skeleton", 4), info("wither_skeleton", 9)], kindOf, all, all, { ...withering, fullKit: true }).flee, true, "14u: four run from");
  witherThreeKnobs.stand = standWas;
  // A blaze in sight within 16: the flight as before.
  assert.equal(readDanger([...run(), info("blaze", 9)], kindOf, all, all, { ...withering, fullKit: true }).flee, true);
  // Out of sight it is no member: the pair alone.
  assert.equal(readDanger([...run(), info("blaze", 9)], kindOf, all, (e) => e.name !== "blaze", { ...withering, fullKit: true }).flee, false);
  // Another that strikes with them: the flight.
  assert.equal(readDanger([...run(), info("zombified_piglin", 3)], kindOf, all, all, { ...withering, fullKit: true }).flee, true);
  // The knob off: the line's read.
  witherPairKnobs.fight = false;
  assert.equal(readDanger(run(), kindOf, all, all, { ...withering, fullKit: true }).flee, true);
});

test("the stalled leg's shield: the nearest wither skeleton at hand, with a shield in the off hand (10p)", () => {
  assert.ok(WITHER_STALL_SHIELD_MS >= 1000 && WITHER_STALL_SHIELD_MS <= 2000, "a block and a strike: its swing comes each second");
  const a = info("wither_skeleton", 2.9);
  const b = info("wither_skeleton", 1.4);
  assert.equal(stallShieldAt([a, b], true)?.id, b.id);
  assert.equal(stallShieldAt([a, b], false), null, "no shield in the off hand");
  assert.equal(stallShieldAt([info("zombie", 1), info("hoglin", 1.2)], true), null, "only the wither skeleton (z10j-s1's)");
  assert.equal(stallShieldAt([info("zombie", 1), a], true)?.id, a.id);
  assert.equal(stallShieldAt([], true), null);
  witherPairKnobs.stallShield = false;
  assert.equal(stallShieldAt([a, b], true), null, "the knob off: the line's next leg at once");
});
