// Round 17c (docs/phases/17c.md, parched.ts): the parched in the shooter lists of the skeleton's kind behind parchedKnobs.shooter
// (on: the fix; off: the line's lists, as z17d-s5 had them). The pure readers of those lists, line against fix.
import assert from "node:assert/strict";
import { test } from "node:test";
import { dangerToLeave } from "./caves";
import { WALKING_SHOOTERS } from "./caution";
import { backDanger } from "./cook";
import { gatherDanger } from "./gearDanger";
import type { EntityInfo } from "./observe";
import { PARCHED, WEAK_HIT_MAX, asSkeleton, hitUnderWeakness, parchedKnobs, weakAtHand, weakHit, weakWallsAt, weaknessOf, withParched } from "./parched";
import { readDanger, walkingCrowd } from "./reflexes";
import { shieldKind } from "./shield";
import { DANGEROUS, unsafeReason } from "./tidy";

function arm<T>(on: boolean, f: () => T): T {
  const was = { ...parchedKnobs };
  parchedKnobs.shooter = on;
  parchedKnobs.weakCover = on;
  parchedKnobs.weakWalls = on;
  try {
    return f();
  } finally {
    Object.assign(parchedKnobs, was);
  }
}

const mob = (name: string, distance: number, id = Math.floor(Math.random() * 1e6)): EntityInfo => ({ id, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance });

test("17c: withParched answers the parched while the knob is on, the names given always; its iteration the names given", () => {
  const list = withParched(["skeleton", "stray"]);
  assert.equal(parchedKnobs.shooter, true, "on by default");
  assert.ok(list.has("skeleton") && list.has("stray"));
  assert.ok(list.has(PARCHED));
  assert.ok(!list.has("zombie"));
  assert.equal(arm(false, () => list.has(PARCHED)), false, "the line: no parched");
  assert.equal(arm(false, () => list.has("skeleton")), true);
  assert.deepEqual([...list], ["skeleton", "stray"]);
});

test("17c: asSkeleton reads a parched's reach as a skeleton's (the knob on), every other name as it is", () => {
  assert.equal(asSkeleton("parched"), "skeleton");
  assert.equal(asSkeleton("stray"), "stray");
  assert.equal(arm(false, () => asSkeleton("parched")), "parched");
});

test("17c: the shield's kind of a parched is a shooter's (its shots met with the shield), a plain mob's on the line", () => {
  assert.equal(shieldKind({ name: "parched" }), "projectile");
  assert.equal(shieldKind({ name: "skeleton" }), "projectile");
  assert.equal(arm(false, () => shieldKind({ name: "parched" })), "plain");
});

test("17c: a parched is a walking shooter: two in sight are a walking crowd (6x: the flight before the walls)", () => {
  assert.ok(WALKING_SHOOTERS.has("parched"));
  assert.ok(walkingCrowd([{ name: "parched" }, { name: "skeleton" }]));
  assert.ok(walkingCrowd([{ name: "parched" }, { name: "parched" }]));
  assert.equal(arm(false, () => walkingCrowd([{ name: "parched" }, { name: "skeleton" }])), false);
});

test("17c: bare (6x), two parched in sight 12 off lead a group at health 12 (the flight), as two skeletons do; on the line nothing", () => {
  const two = [mob("parched", 12, 1), mob("parched", 13, 2)];
  const read = (): ReturnType<typeof readDanger> => readDanger(two, (e) => shieldKind(e), () => true, () => true, { health: 12, burning: false, withering: false, bare: true });
  const fix = read();
  assert.equal(fix.flee, true, JSON.stringify(fix));
  assert.equal(fix.bareLead, 2);
  const skeletons = readDanger([mob("skeleton", 12, 3), mob("skeleton", 13, 4)], (e) => shieldKind(e), () => true, () => true, { health: 12, burning: false, withering: false, bare: true });
  assert.equal(skeletons.flee, fix.flee, "the same as two skeletons");
  assert.equal(arm(false, read).flee, false, "the line: a plain mob 12 off weighs nothing");
});

test("17c: a cave call is left from two parched in sight within 24, as from two skeletons", () => {
  const two = [{ name: "parched", distance: 18, at: { x: 0, y: 0, z: 0 } }, { name: "parched", distance: 20, at: { x: 0, y: 0, z: 0 } }];
  assert.match(dangerToLeave(two) ?? "", /2 parcheds in sight within 24/);
  assert.equal(arm(false, () => dangerToLeave(two)), null);
});

test("17c: a parched is dangerous to the chores (the cleanup, the gathering, the fetch back of a load)", () => {
  assert.ok(DANGEROUS.has("parched"));
  const safety = { health: 20, burning: false, msSinceHurt: 60_000, hostiles: [{ name: "parched", distance: 20, seesBot: true }], projectile: null };
  assert.match(unsafeReason(safety) ?? "", /^parched 20 blocks away/);
  assert.equal(arm(false, () => unsafeReason(safety)), null);
  // The gathering in poor gear: within its reach (a skeleton's 16) and the margin.
  const seen = { ...safety, hostiles: [{ name: "parched", distance: 22, seesBot: true }] };
  assert.match(gatherDanger(seen, false) ?? "", /parched 22 blocks away/);
  assert.equal(arm(false, () => gatherDanger(seen, false)), null);
  const back = { cookUnsafe: null, health: 20, food: 20, nightPoorGear: false, hostiles: [{ name: "parched", fromBot: 10, fromStation: 30 }] };
  assert.equal(backDanger(back), "parched 10 blocks away");
  assert.equal(arm(false, () => backDanger(back)), null);
});

test("17c: a hit under the Weakness of a parched's arrows (4 off a level): the stone sword's 5 is 1, an iron sword's 2, a diamond's 3", () => {
  assert.equal(hitUnderWeakness("stone_sword", 0), 5);
  assert.equal(hitUnderWeakness("stone_sword", 1), 1);
  assert.equal(hitUnderWeakness("wooden_sword", 1), 0);
  assert.equal(hitUnderWeakness("iron_sword", 1), 2);
  assert.equal(hitUnderWeakness("diamond_sword", 1), 3);
  assert.equal(hitUnderWeakness("stone_axe", 1), 5);
  assert.equal(hitUnderWeakness(null, 1), 0);
  assert.equal(WEAK_HIT_MAX, 2);
});

test("17c: weakened with a stone or iron sword, no fight at hand with a walking shooter (cover); a diamond sword, an axe or no Weakness: the fight as before", () => {
  assert.equal(weakAtHand("stone_sword", 1), true, "z17d-s5's: 1 a hit, the parched's 16 in 16");
  assert.equal(weakAtHand("iron_sword", 1), false, "18e (weakIron, the owner's word): the iron sword's 2 fights on");
  const was = parchedKnobs.weakIron;
  parchedKnobs.weakIron = false;
  try {
    assert.equal(weakAtHand("iron_sword", 1), true, "17c's 'or less' (18e's weakIron off)");
  } finally {
    parchedKnobs.weakIron = was;
  }
  assert.equal(weakAtHand("diamond_sword", 1), false);
  assert.equal(weakAtHand("stone_axe", 1), false);
  assert.equal(weakAtHand("stone_sword", 0), false, "not weakened");
  assert.equal(arm(false, () => weakAtHand("stone_sword", 1)), false, "the line");
});

test("17c: the bot's Weakness read from its effects by the registry's id (its level the amplifier and 1)", () => {
  const bot = (effects: Record<number, { amplifier: number }>) => ({ registry: { effectsByName: { Weakness: { id: 17 } } }, entity: { effects } });
  assert.equal(weaknessOf(bot({})), 0);
  assert.equal(weaknessOf(bot({ 17: { amplifier: 0 } })), 1);
  assert.equal(weaknessOf(bot({ 17: { amplifier: 1 } })), 2);
  assert.equal(weaknessOf(bot({ 18: { amplifier: 0 } })), 0, "poison is no Weakness");
  assert.equal(weaknessOf({ registry: {}, entity: { effects: { 17: { amplifier: 0 } } } }), 0, "no registry entry: none");
});

test("17c: weakened so at night at the surface, 8v's walls from the flight's health (12 bare at night) on, not first at 6; by day or not weakened so, 8v's own", () => {
  const night = { night: true, weapon: "stone_sword", level: 1, wallsAt: 6, fleeAt: 12 };
  assert.equal(weakWallsAt(night), 12, "z17d-s5's: the stone sword's hit 1, the night's flight from 12");
  assert.equal(weakWallsAt({ ...night, night: false }), null, "by day: 8v's own");
  assert.equal(weakWallsAt({ ...night, level: 0 }), null, "not weakened");
  assert.equal(weakWallsAt({ ...night, weapon: "diamond_sword" }), null, "a diamond sword's hit 3 under it");
  assert.equal(weakWallsAt({ ...night, fleeAt: 6 }), null, "no higher than 8v's own");
  assert.equal(arm(false, () => weakWallsAt(night)), null, "the line");
  assert.equal(weakHit("stone_sword", 1), true);
  assert.equal(weakHit("stone_sword", 0), false);
});
