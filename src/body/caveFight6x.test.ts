// Round 6x, the death of z1m-s6 (a cave at y 22, no armour, a stone sword, two skeletons and a zombie): the group
// read with the bare gear (caution.ts bareShooters), and which break-offs from shooters are flights (walkingCrowd).
import assert from "node:assert/strict";
import { test } from "node:test";
import { BARE_SHOOTERS, BARE_WEIGHT, cautionFor, type Gear } from "./caution";
import type { EntityInfo } from "./observe";
import { readDanger, walkingCrowd } from "./reflexes";
import { shieldKind } from "./shield";

let nextId = 1;
const info = (name: string, distance: number): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance });
const kindOf = (e: EntityInfo) => shieldKind({ name: e.name });
const all = (): boolean => true;
const full = { health: 20, burning: false, withering: false };

const stoneSword: Gear = { weapon: "stone_sword", armour: 0, shield: false };
const ironPart: Gear = { weapon: "stone_sword", armour: 11, shield: false };
const ironAndShield: Gear = { weapon: "iron_sword", armour: 15, shield: true };

test("6x: the bare care is the gear's, at any hour and below ground: no armour to speak of", () => {
  assert.equal(cautionFor({ night: false, gear: stoneSword }).bareShooters, true, "by day (or below ground), a stone sword and nothing worn");
  assert.equal(cautionFor({ night: true, gear: stoneSword }).bareShooters, true, "at night at the surface too");
  assert.equal(cautionFor({ night: false, gear: ironPart }).bareShooters, false, "an iron chestplate and leggings (11): part armour");
  assert.equal(cautionFor({ night: false, gear: ironAndShield }).bareShooters, false);
  // Unarmed: its own rules (the flight from any hostile near, arm_up, the night respawn's hole: 6p, 6t).
  assert.equal(cautionFor({ night: true, gear: { weapon: null, armour: 0, shield: false } }).bareShooters, false);
  // The day's other thresholds stay the day's (6p).
  const day = cautionFor({ night: false, gear: stoneSword });
  assert.deepEqual([day.fleeAtBonus, day.fleeAtCap, day.unarmedFleeRange, day.plainStrikes], [0, 12, 6, false]);
});

test("6x: bare, two skeletons and a zombie in sight are a group run from at full health (z1m-s6); with armour they are not", () => {
  assert.equal(BARE_WEIGHT, 1);
  const cave = (): EntityInfo[] => [info("zombie", 3.5), info("skeleton", 6.3), info("skeleton", 13.7)];
  const bare = readDanger(cave(), kindOf, all, all, { ...full, bare: true });
  assert.equal(bare.score, 3);
  assert.equal(bare.need, 3);
  assert.equal(bare.flee, true);
  assert.equal(bare.bareLead, 2);
  // The line before 6x (and any armour now): a group needs a mob that strikes; skeletons and zombies never made one.
  assert.equal(readDanger(cave(), kindOf, all, all, full).flee, false);
  assert.equal(readDanger(cave(), kindOf, all, all, { ...full, health: 4 }).flee, false, "not even at health 4");
});

test("6x: bare, a skeleton and a zombie, or two skeletons, once hurt below 14; one alone never; zombies alone as by day", () => {
  const one = (): EntityInfo[] => [info("skeleton", 8), info("zombie", 4)];
  assert.equal(readDanger(one(), kindOf, all, all, { ...full, bare: true }).flee, false, "2 of 3 at full health");
  assert.equal(readDanger(one(), kindOf, all, all, { ...full, health: 13, bare: true }).flee, true, "2 of 2 at 13");
  assert.equal(readDanger([info("skeleton", 7), info("skeleton", 11)], kindOf, all, all, { ...full, health: 13, bare: true }).flee, true);
  assert.equal(readDanger([info("skeleton", 7)], kindOf, all, all, { ...full, health: 3, bare: true }).flee, false, "one alone is the shooter rules'");
  // Three zombies below ground by day: fought one by one, bare or not (the night's care is unchanged).
  assert.equal(readDanger([info("zombie", 2), info("zombie", 3), info("zombie", 4)], kindOf, all, all, { ...full, bare: true }).flee, false);
  // A shooter out of sight leads nothing; one beyond 16 neither.
  assert.equal(readDanger(one(), kindOf, all, () => false, { ...full, health: 13, bare: true }).flee, false, "the skeleton does not see the bot");
  assert.equal(readDanger([info("skeleton", 17), info("zombie", 4)], kindOf, all, all, { ...full, health: 13, bare: true }).flee, false);
  // At most BARE_SHOOTERS of them count.
  assert.equal(readDanger([4, 6, 8, 10, 12].map((d) => info("skeleton", d)), kindOf, all, all, { ...full, bare: true }).score, BARE_SHOOTERS * BARE_WEIGHT);
});

test("6x: bare, blazes and ghasts are no walking shooters: they lead nothing, as before (the blazes' own rules)", () => {
  const blazes = [info("blaze", 4), info("blaze", 6), info("blaze", 8)];
  assert.equal(readDanger(blazes, kindOf, all, all, { ...full, health: 5, bare: true }).flee, false);
  assert.equal(readDanger([info("zombie", 3), info("ghast", 12)], kindOf, all, all, { ...full, health: 5, bare: true }).flee, false);
  // A wither skeleton with blazes reads as before, bare or not.
  const mixed = (): EntityInfo[] => [info("wither_skeleton", 2), info("blaze", 6), info("blaze", 9)];
  assert.equal(readDanger(mixed(), kindOf, all, all, { ...full, bare: true }).score, readDanger(mixed(), kindOf, all, all, full).score);
});

test("6x: the break-off from shooters is the flight when they all walk; among hovering ones the walls, as since 5l", () => {
  assert.equal(walkingCrowd([{ name: "skeleton" }, { name: "skeleton" }]), true);
  assert.equal(walkingCrowd([{ name: "skeleton" }, { name: "stray" }, { name: "pillager" }]), true);
  assert.equal(walkingCrowd([{ name: "skeleton" }]), false, "one alone is the shooter rules'");
  assert.equal(walkingCrowd([{ name: "skeleton" }, { name: "blaze" }]), false, "a blaze among them");
  assert.equal(walkingCrowd([{ name: "blaze" }, { name: "blaze" }, { name: "blaze" }]), false);
  assert.equal(walkingCrowd([{ name: "ghast" }, { name: "skeleton" }]), false);
});
