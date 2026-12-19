import assert from "node:assert/strict";
import { test } from "node:test";
import { armourOf, cautionFor, DAY_CAUTION, nightHour, protectionOf, type Gear } from "./caution";
import { readDanger } from "./reflexes";
import type { EntityInfo } from "./observe";
import type { ShieldKind } from "./shield";

const bare: Gear = { weapon: null, armour: 0, shield: false };
const sword: Gear = { weapon: "stone_sword", armour: 0, shield: false };
const leather: Gear = { weapon: "stone_sword", armour: 7, shield: false };
const chain: Gear = { weapon: "iron_sword", armour: 12, shield: false };
const ironNoShield: Gear = { weapon: "iron_sword", armour: 15, shield: false };
const ironAndShield: Gear = { weapon: "iron_sword", armour: 15, shield: true };
const diamond: Gear = { weapon: "diamond_sword", armour: 20, shield: false };

test("6p: the protection a gear gives, and how much armour that is to the night's care", () => {
  assert.equal(protectionOf(ironAndShield), 20, "iron all over (15) and a shield (5)");
  assert.equal(armourOf(bare), "none");
  assert.equal(armourOf(leather), "none", "leather all over (7) is no armour to speak of");
  assert.equal(armourOf({ ...leather, shield: true }), "part", "leather and a shield: 12");
  assert.equal(armourOf(chain), "part");
  assert.equal(armourOf(ironNoShield), "part", "iron without a shield: 15");
  assert.equal(armourOf(ironAndShield), "full");
  assert.equal(armourOf(diamond), "full");
  assert.equal(armourOf({ weapon: null, armour: 15, shield: true }), "full", "the armour counts without a weapon too");
});

test("6p: by day (or below ground) the care is the day's whatever is worn", () => {
  for (const gear of [bare, sword, chain, ironAndShield]) {
    const c = cautionFor({ night: false, gear });
    assert.equal(c.night, false);
    assert.equal(c.fleeAtBonus, DAY_CAUTION.fleeAtBonus);
    assert.equal(c.fleeAtCap, 12);
    assert.equal(c.unarmedFleeRange, 6);
    assert.equal(c.plainStrikes, false);
  }
});

test("6p: at night at the surface, the less armour the more care; full gear as by day", () => {
  const none = cautionFor({ night: true, gear: sword });
  const part = cautionFor({ night: true, gear: chain });
  const full = cautionFor({ night: true, gear: ironAndShield });
  const bareNight = cautionFor({ night: true, gear: bare });
  assert.deepEqual([none.fleeAtBonus, none.fleeAtCap, none.unarmedFleeRange, none.plainStrikes, none.plainWeight], [4, 14, 10, true, 1]);
  assert.deepEqual([part.fleeAtBonus, part.fleeAtCap, part.unarmedFleeRange, part.plainStrikes, part.plainWeight], [2, 12, 8, true, 0.75]);
  assert.deepEqual([full.fleeAtBonus, full.fleeAtCap, full.unarmedFleeRange, full.plainStrikes, full.plainWeight], [0, 12, 6, false, 0.5]);
  assert.equal(bareNight.unarmedFleeRange, 10, "unarmed and unarmoured: runs from 10");
  assert.equal(cautionFor({ night: true, gear: { weapon: null, armour: 15, shield: true } }).unarmedFleeRange, 6, "unarmed but in full armour: from 6, as by day");
  assert.match(none.words, /night at the surface, no armour/);
  assert.match(full.words, /as by day/);
});

test("6p: the night for the monsters in the open: from dusk to a while after sunrise, or a thunderstorm", () => {
  assert.equal(nightHour(6000), false);
  assert.equal(nightHour(12499), false);
  assert.equal(nightHour(12500), true);
  assert.equal(nightHour(23999), true);
  assert.equal(nightHour(400), true, "the burning ones are still about");
  assert.equal(nightHour(500), false);
  assert.equal(nightHour(6000, true), true, "a thunderstorm darkens the day");
  assert.equal(nightHour(24000 * 5 + 13000), true);
});

// The group read with the night's care (readDanger's plain mobs).
const zombie = (id: number, distance: number): EntityInfo => ({ id, name: "zombie", kind: "hostile", distance, position: { x: distance, y: 64, z: 0 } }) as unknown as EntityInfo;
const kind = (e: EntityInfo): ShieldKind => (e.name === "zombie" ? "plain" : e.name === "wither_skeleton" ? "melee" : "projectile");
const yes = (): boolean => true;
const healthy = { health: 20, burning: false, withering: false };

test("6p: by day and in full gear a crowd of zombies is no group to run from: fought one by one, as before", () => {
  const five = [1, 2, 3, 4, 5].map((i) => zombie(i, 2 + i));
  assert.equal(readDanger(five, kind, yes, yes, healthy).flee, false, "by day");
  const full = cautionFor({ night: true, gear: ironAndShield });
  assert.equal(readDanger(five, kind, yes, yes, { ...healthy, plain: full.plainStrikes ? { strikes: true, weight: full.plainWeight } : undefined }).flee, false, "full gear at night");
});

test("6p: at night with no armour three zombies at full health are a group run from, two when hurt; part armour four, three when hurt", () => {
  const none = { strikes: true, weight: 1 };
  const part = { strikes: true, weight: 0.75 };
  const z = (n: number): EntityInfo[] => Array.from({ length: n }, (_, i) => zombie(i + 1, 3 + i));
  assert.equal(readDanger(z(2), kind, yes, yes, { ...healthy, plain: none }).flee, false);
  const three = readDanger(z(3), kind, yes, yes, { ...healthy, plain: none });
  assert.equal(three.flee, true);
  assert.equal(three.plainStrike, 1);
  assert.equal(readDanger(z(2), kind, yes, yes, { ...healthy, health: 12, plain: none }).flee, true, "two, hurt");
  assert.equal(readDanger(z(3), kind, yes, yes, { ...healthy, plain: part }).flee, false, "part armour: 2.25 of 3");
  assert.equal(readDanger(z(4), kind, yes, yes, { ...healthy, plain: part }).flee, true, "part armour: 3 of 3");
  assert.equal(readDanger(z(3), kind, yes, yes, { ...healthy, health: 12, plain: part }).flee, true, "part armour, hurt: 2.25 of 2");
  assert.equal(readDanger([zombie(1, 3)], kind, yes, yes, { ...healthy, health: 4, plain: none }).flee, false, "one alone is never a group");
  // Ones that cannot get at the bot (out of sight, behind a wall) count as before: not at all.
  assert.equal(readDanger(z(4), kind, () => false, yes, { ...healthy, plain: none }).flee, false);
});
