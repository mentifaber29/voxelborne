// Round 12x (docs/phases/12x.md), the two knobs of the measure on z11t-s4's fortress bridge, without a server: the pair's
// fight with a stone sword (witherPair.ts witherPairKit, `stoneSword`) and a lone wither skeleton stood against at low
// health in the full kit (loneWitherStands, `loneStand`). Both on: the owner's word (2026-11-28: the stand "Leave
// it on", the stone sword's pair fight "Yes, with stone too"); beside them the iron sword of the iron carried (ironBudget.ts,
// ironSword12x.test.ts).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { EntityInfo } from "./observe";
import { loneFastStriker } from "./loneFast";
import { readDanger } from "./reflexes";
import { shieldKind } from "./shield";
import { loneWitherStands, witherPairKit, witherPairKnobs } from "./witherPair";
import { witherThreeKnobs } from "./witherThree";
import { fullKit } from "./plainCrowd";

let nextId = 1;
const info = (name: string, distance: number): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 68, z: 0 }, distance });
const kindOf = (e: EntityInfo) => shieldKind({ name: e.name });
const all = (): boolean => true;
const knobsWere = { ...witherPairKnobs };
afterEach(() => {
  Object.assign(witherPairKnobs, knobsWere);
});

/** z11t-s4's kit: 15 points worn, a shield; its stone sword or an iron one. */
const STONE = { weapon: "stone_sword", armour: 15, shield: true };
const IRON = { weapon: "iron_sword", armour: 15, shield: true };

test("12x: both knobs on by default (the owner's word): the pair's kit takes a stone sword, the lone stand on", () => {
  assert.equal(witherPairKnobs.stoneSword, true);
  assert.equal(witherPairKnobs.loneStand, true);
  assert.equal(witherPairKit(STONE), true);
  assert.equal(witherPairKit(IRON), true);
  // The knob off: the full kit's iron sword alone, as 10p.
  witherPairKnobs.stoneSword = false;
  assert.equal(witherPairKit(STONE), false);
  assert.equal(witherPairKit(IRON), true);
});

test("12x: the pair's kit: a stone sword or better, the full kit's armour and shield", () => {
  assert.equal(witherPairKit(STONE), true);
  assert.equal(witherPairKit({ ...STONE, weapon: "wooden_sword" }), false);
  assert.equal(witherPairKit({ ...STONE, armour: 14 }), false);
  assert.equal(witherPairKit({ ...STONE, shield: false }), false);
  assert.equal(witherPairKit({ ...STONE, weapon: null }), false);
});

test("12x: z11t-s4's group read at the cut (17.5 withering, two wither skeletons 1.9 and 9 off): the flight with the stone sword, the fight in the pair's kit", () => {
  const run = (): EntityInfo[] => [info("wither_skeleton", 1.9), info("wither_skeleton", 9)];
  const withering = { health: 17.5, burning: false, withering: true };
  assert.equal(readDanger(run(), kindOf, all, all, { ...withering, fullKit: false }).flee, true, "the run: no full kit, run from");
  assert.equal(readDanger(run(), kindOf, all, all, { ...withering, fullKit: true }).flee, false, "an iron sword: fought (10p)");
  // pairKit given (the reflexes give it: witherPairKit) decides the pair; fullKit alone as before when it is not.
  assert.equal(readDanger(run(), kindOf, all, all, { ...withering, fullKit: false, pairKit: true }).flee, false, "the stone knob's kit: fought");
  assert.equal(readDanger(run(), kindOf, all, all, { ...withering, fullKit: true, pairKit: false }).flee, true);
  // The run's third 17.8 off is outside the read's list; within 16 it makes three: the flight (14u's stand off), fought with it
  // in the full kit (witherThree.ts), not in the pair's stone-sword kit.
  const standWas = witherThreeKnobs.stand;
  witherThreeKnobs.stand = false;
  assert.equal(readDanger([...run(), info("wither_skeleton", 15)], kindOf, all, all, { ...withering, fullKit: true, pairKit: true }).flee, true);
  witherThreeKnobs.stand = true;
  assert.equal(readDanger([...run(), info("wither_skeleton", 15)], kindOf, all, all, { ...withering, fullKit: true, pairKit: true }).flee, false, "14u: three fought in the full kit");
  assert.equal(readDanger([...run(), info("wither_skeleton", 15)], kindOf, all, all, { ...withering, fullKit: false, pairKit: true }).flee, true, "14u: not with the stone sword");
  witherThreeKnobs.stand = standWas;
  // The run's own kit as the reflexes read it now (the owner's word): its stone sword's pair kit, so the pair is fought.
  assert.equal(readDanger(run(), kindOf, all, all, { ...withering, fullKit: fullKit(STONE), pairKit: witherPairKit(STONE) }).flee, false, "the run's kit: fought");
  witherPairKnobs.stoneSword = false;
  assert.equal(readDanger(run(), kindOf, all, all, { ...withering, fullKit: fullKit(STONE), pairKit: witherPairKit(STONE) }).flee, true, "the knob off: the run's flight");
});

test("12x: the lone wither skeleton's stand: the knob, the kind, alone, the full kit, no climb", () => {
  const c = info("wither_skeleton", 3.2);
  assert.equal(loneWitherStands(c, true, true, false), true);
  witherPairKnobs.loneStand = false;
  assert.equal(loneWitherStands(c, true, true, false), false, "the knob off: the line's flight");
  witherPairKnobs.loneStand = true;
  assert.equal(loneWitherStands(c, true, true, true), false, "a climb out of its reach comes first");
  assert.equal(loneWitherStands(c, false, true, false), false, "not alone");
  assert.equal(loneWitherStands(c, true, false, false), false, "less than the full kit");
  // The stand stays the full kit's (an iron sword: the owner's "Leave it on", as built); the stone sword's pair kit is not it.
  assert.equal(loneWitherStands(c, true, fullKit(STONE), false), false, "a stone sword: no stand");
  assert.equal(loneWitherStands(c, true, fullKit(IRON), false), true);
  assert.equal(loneWitherStands(info("zombie", 3), true, true, false), false, "another kind");
  assert.equal(loneWitherStands(undefined, true, true, false), false);
  // "Alone" is loneFast.ts's rule: the nearest that can hurt within 8, nothing else that can hurt within 10, no shooter
  // in sight within 16, an iron sword or better.
  const isIt = (e: EntityInfo): boolean => e.id === c.id;
  assert.ok(loneFastStriker([c], "iron_sword", isIt, all, () => false));
  assert.equal(loneFastStriker([c], "stone_sword", isIt, all, () => false), null);
  assert.equal(loneFastStriker([c, info("wither_skeleton", 9)], "iron_sword", isIt, all, () => false), null);
  const blaze = info("blaze", 14);
  assert.equal(loneFastStriker([c, blaze], "iron_sword", isIt, (e) => e !== blaze, (e) => e === blaze), null, "a blaze in sight");
});
