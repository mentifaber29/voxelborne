// Round 16t (loneStriker.ts farFromKitLone, docs/phases/16t.md): z16d-s5 (the line ad423e5a, server 5, 139.9 min). In the full
// kit, health 20, one wither skeleton came within 3.2 with two blazes in sight 7.4 and 7.5 off; its first blow (20 to 17.5, the
// wither on) brought the need to 2, the skeleton and the two blazes weighed 2 (11g's read: a blaze within 10 weighs), and the
// defend was cut for the group's flight, which the skeleton followed and struck to death. Now in the full kit above the defend's
// low-health cut (the caller's reading, `kitLone`) a blaze in sight beyond the defend's reach weighs nothing beside the lone
// skeleton: the defend fights it.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { KIT_BLAZE_AT_HAND, LONE_BLAZE_NEAR, farFromKitLone, loneKitKnobs, loneStrikerKnobs } from "./loneStriker";
import type { EntityInfo } from "./observe";
import { readDanger } from "./reflexes";
import { shieldKind } from "./shield";
import { pairReadOf } from "./witherPair";

let nextId = 1;
const info = (name: string, distance: number): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance });
const kindOf = (e: EntityInfo) => shieldKind({ name: e.name });
const all = (): boolean => true;
const knobsWere = { ...loneKitKnobs };
const loneWere = { ...loneStrikerKnobs };

afterEach(() => {
  Object.assign(loneKitKnobs, knobsWere);
  Object.assign(loneStrikerKnobs, loneWere);
});

test("16t: a blaze beyond the defend's reach weighs nothing beside the lone skeleton in the full kit above the cut, only then", () => {
  assert.ok(KIT_BLAZE_AT_HAND < LONE_BLAZE_NEAR);
  assert.equal(farFromKitLone({ name: "blaze", distance: 7.4 }, true), true, "z16d-s5's blazes");
  assert.equal(farFromKitLone({ name: "blaze", distance: 3.6 }, true), true);
  assert.equal(farFromKitLone({ name: "blaze", distance: KIT_BLAZE_AT_HAND }, true), false, "at the defend's reach: at hand");
  assert.equal(farFromKitLone({ name: "blaze", distance: 2 }, true), false, "a blaze at hand weighs");
  assert.equal(farFromKitLone({ name: "blaze", distance: 7.4 }, false), false, "no full kit, or at the low-health cut: 11g's read");
  assert.equal(farFromKitLone({ name: "skeleton", distance: 7.4 }, true), false, "a walking shooter a flight gets away from");
  assert.equal(farFromKitLone({ name: "ghast", distance: 20 }, true), false, "a ghast: its own rules");
  loneKitKnobs.on = false;
  assert.equal(farFromKitLone({ name: "blaze", distance: 7.4 }, true), false, "the knob off: the line");
});

test("16t: z16d-s5's cuts are no flight in the full kit above the cut, the flight as before at it and without the kit", () => {
  const withering = { health: 17.5, burning: false, withering: true, shield: true };
  // -19.96 s: health 17.5, withering; the skeleton 1 off, the blazes 7.4 and 7.5: "weight 2 of 2" on the line.
  const cut = (): EntityInfo[] => [info("wither_skeleton", 1), info("blaze", 7.4), info("blaze", 7.5)];
  const line = readDanger(cut(), kindOf, all, all, withering);
  assert.equal(line.score, 2);
  assert.equal(line.need, 2);
  assert.equal(line.flee, true, "the line (no kit read): the group's flight, as in the run");
  const fix = readDanger(cut(), kindOf, all, all, { ...withering, kitLone: true });
  assert.equal(fix.flee, false, "the full kit above the cut: the skeleton fought");
  assert.equal(fix.score, 1);
  assert.deepEqual(fix.members.map((e) => e.name), ["wither_skeleton"]);
  assert.equal(pairReadOf(fix), true, "the read is the wither skeleton's alone (15f2's focus applies as to a lone one)");
  // -18.95 s and the flight's start (-18.20 s): the skeleton 1.9 and 1.5 off, health 17 and 18, withering.
  assert.equal(readDanger([info("wither_skeleton", 1.9), info("blaze", 7.5), info("blaze", 7.6)], kindOf, all, all, { ...withering, health: 17, kitLone: true }).flee, false);
  assert.equal(readDanger([info("wither_skeleton", 1.5), info("blaze", 7.4), info("blaze", 7.9)], kindOf, all, all, { ...withering, health: 18, kitLone: true }).flee, false);
  // Alight as well (a fireball between the blows): still the skeleton's fight above the cut.
  assert.equal(readDanger(cut(), kindOf, all, all, { ...withering, health: 15, burning: true, kitLone: true }).flee, false);
  // At or under the cut the caller gives no kit read: 11g's read, the flight (-16.41 s: 11.3, "weight 2 of 1.5").
  assert.equal(readDanger([info("wither_skeleton", 1.5), info("blaze", 7.4), info("blaze", 7.5)], kindOf, all, all, { ...withering, health: 11.3 }).flee, true);
  // No shield: not 11g's lone rule, the line's read.
  assert.equal(readDanger(cut(), kindOf, all, all, { ...withering, shield: false, kitLone: true }).flee, true);
});

test("16t: what stays a group in the full kit above the cut: a blaze at hand, two that strike, another kind; the knobs off", () => {
  const withering = { health: 17.5, burning: false, withering: true, shield: true, kitLone: true };
  // One blaze at hand with it: 1.5 of 2, fought; two at hand: 2 of 2, the flight.
  const oneAtHand = readDanger([info("wither_skeleton", 1), info("blaze", 3), info("blaze", 7.4)], kindOf, all, all, withering);
  assert.equal(oneAtHand.score, 1.5);
  assert.equal(oneAtHand.flee, false);
  assert.equal(readDanger([info("wither_skeleton", 1), info("blaze", 2), info("blaze", 3.2)], kindOf, all, all, withering).flee, true, "two blazes at hand");
  // Two wither skeletons with blazes in sight: no lone rule, the pair's fight wants no shooter: the flight (10p, 15f2 unchanged).
  assert.equal(readDanger([info("wither_skeleton", 1), info("wither_skeleton", 4), info("blaze", 7.4)], kindOf, all, all, withering).flee, true);
  // Another kind that strikes with it (a piglin brute: 1.5 more): the line's read.
  assert.equal(readDanger([info("wither_skeleton", 1), info("piglin_brute", 4), info("blaze", 7.4)], kindOf, all, all, withering).flee, true);
  // A skeleton in sight with it: a walking shooter, weighs as ever.
  assert.equal(readDanger([info("wither_skeleton", 1), info("skeleton", 7.4), info("skeleton", 8)], kindOf, all, all, withering).flee, true);
  // The round's knob off, or 11g's: the line's read.
  loneKitKnobs.on = false;
  assert.equal(readDanger([info("wither_skeleton", 1), info("blaze", 7.4), info("blaze", 7.5)], kindOf, all, all, withering).flee, true);
  loneKitKnobs.on = true;
  loneStrikerKnobs.on = false;
  assert.equal(readDanger([info("wither_skeleton", 1), info("blaze", 7.4), info("blaze", 7.5)], kindOf, all, all, withering).flee, true);
});
