// Round 24a2 (docs/phases/24a2.md; fightOn.ts nightBareRead): at night at the surface with no shield and no armour but a helmet, no
// defend against a zombie whose cost (fightCost with no shield) leaves less than fleeAt; the group's flight instead. z24f at 896.5 s:
// a leather helmet (1 point), a stone sword, hard, 20/20, a second zombie 5 off (fleeAt 14).
import assert from "node:assert/strict";
import { test } from "node:test";
import { FIGHT_ON_STRIKE_S, NIGHT_BARE_KINDS, fightCost, fightOnKnobs, nightBareRead, type NightBareState } from "./fightOn";

const z24f = (over: Partial<NightBareState> = {}): NightBareState => ({
  night: true,
  shield: false,
  body: 0,
  armour: 1,
  foe: "zombie",
  weapon: "stone_sword",
  difficulty: "hard",
  health: 20,
  fleeAt: 14,
  ...over
});

test("24a2 fightCost with no shield: every blow lands (three times the shield rule's third), the line's cost unchanged", () => {
  assert.equal(FIGHT_ON_STRIKE_S, 1);
  // z24f: a stone sword's 5 on a zombie's 2 armour is 4.92, 5 strikes; the blow 3 on hard 4.5, through the leather helmet 4.464.
  assert.equal(fightCost(["zombie"], "stone_sword", 1, "hard", 0, false), 22.32);
  // The same with the shield (the line's default and every caller of before): a third.
  assert.equal(fightCost(["zombie"], "stone_sword", 1, "hard"), 7.44);
  assert.equal(fightCost(["zombie"], "stone_sword", 1, "hard", 0, true), 7.44);
  // 22e's figures stay (full iron, an iron sword, normal).
  assert.equal(fightCost(["zombie"], "iron_sword", 15, "normal"), 1.84);
  // Easy and normal with no shield: 12.4 and 14.88 (a stone sword), an iron sword's 4 strikes on easy 9.92, a diamond's 3 7.44.
  assert.equal(fightCost(["zombie"], "stone_sword", 1, "easy", 0, false), 12.4);
  assert.equal(fightCost(["zombie"], "stone_sword", 1, "normal", 0, false), 14.88);
  assert.equal(fightCost(["zombie"], "iron_sword", 1, "easy", 0, false), 9.92);
  assert.equal(fightCost(["zombie"], "diamond_sword", 1, "easy", 0, false), 7.44);
});

test("24a2 nightBareRead: z24f's defend at 896.5 s gives way to the flight", () => {
  const r = nightBareRead(z24f(), true);
  assert.equal(r.flee, true);
  if (r.flee) {
    assert.equal(r.cost, 22.32);
    assert.equal(r.left, -2.3);
    assert.match(r.why, /no shield and no armour but a helmet at night at the surface/);
    assert.match(r.why, /5 strikes of the stone_sword, its blows of 4\.5 on hard/);
    assert.match(r.why, /leaving nothing, under the 14 the flight is at/);
  }
  // One zombie only (fleeAt 12): the same.
  assert.equal(nightBareRead(z24f({ fleeAt: 12 }), true).flee, true);
  // No armour at all: the same.
  assert.equal(nightBareRead(z24f({ armour: 0 }), true).flee, true);
  // An iron helmet (2 points): still nothing left.
  assert.equal(nightBareRead(z24f({ armour: 2 }), true).flee, true);
  // The husk and the zombie villager are zombies by vanilla's numbers (husk1, 22e).
  for (const foe of ["husk", "zombie_villager"]) assert.equal(nightBareRead(z24f({ foe }), true).flee, true, foe);
});

test("24a2 nightBareRead: the line where the rule does not hold (by day, a shield, body armour, another kind, no sword, the knob)", () => {
  const not = (over: Partial<NightBareState>, why: RegExp, knob = true): void => {
    const r = nightBareRead(z24f(over), knob);
    assert.equal(r.flee, false, JSON.stringify(over));
    if (!r.flee) assert.match(r.why, why);
  };
  not({ night: false }, /not night at the surface/);
  not({ shield: true }, /a shield carried/);
  not({ body: 1, armour: 4 }, /1 armour piece worn but the helmet/);
  not({ body: 3, armour: 14 }, /3 armour pieces worn but the helmet/);
  not({ foe: "spider" }, /a spider/);
  not({ foe: "drowned" }, /a drowned/);
  not({ foe: "skeleton" }, /a skeleton/);
  not({ weapon: "iron_axe" }, /no sword/);
  not({ weapon: null }, /no sword/);
  not({}, /the knob is off/, false);
  assert.ok(!NIGHT_BARE_KINDS.has("spider"));
  assert.equal(typeof fightOnKnobs.nightBare, "boolean");
});

test("24a2 nightBareRead: easy with a diamond sword and one zombie near at full health fights (12.6 left, at or over 12)", () => {
  const easy = { difficulty: "easy", fleeAt: 12 };
  // A stone sword: 12.4, 7.6 left: the flight.
  assert.equal(nightBareRead(z24f({ ...easy }), true).flee, true);
  // An iron sword: 9.92, 10.1 left: the flight.
  assert.equal(nightBareRead(z24f({ ...easy, weapon: "iron_sword" }), true).flee, true);
  // A diamond sword: 7.44, 12.6 left: the defend.
  const d = nightBareRead(z24f({ ...easy, weapon: "diamond_sword" }), true);
  assert.equal(d.flee, false);
  if (!d.flee) assert.match(d.why, /the fight leaves 12\.6, at or over the 12 the flight is at/);
  // With a second zombie near (fleeAt 14): the flight again; and at 15 health with one near.
  assert.equal(nightBareRead(z24f({ ...easy, weapon: "diamond_sword", fleeAt: 14 }), true).flee, true);
  assert.equal(nightBareRead(z24f({ ...easy, weapon: "diamond_sword", health: 15 }), true).flee, true);
  // On hard no sword does: a diamond's 3 strikes cost 13.4, 6.6 left.
  assert.equal(nightBareRead(z24f({ weapon: "diamond_sword", fleeAt: 12 }), true).flee, true);
});
