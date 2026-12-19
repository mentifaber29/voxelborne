// Round 8p, the owner's word (2026-11-23, translated): "Yes, a group of zombies can be fought when fully equipped; up to
// 5 should be doable." The full kit (plainCrowd.ts fullKit) and the crowd it fights instead of running (kitFights), and
// the group read with it (reflexes.ts readDanger `fullKit`); 7z's crowd unchanged for everything else.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { EntityInfo } from "./observe";
import { KIT_ARMOUR, KIT_FIGHTS_UP_TO, fullKit, kitFights, kitKindKnobs } from "./plainCrowd";
import { readDanger } from "./reflexes";
import { shieldKind } from "./shield";

let nextId = 1;
const info = (name: string, distance: number, held?: string): EntityInfo & { heldItem?: { name: string } } => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance, ...(held ? { heldItem: { name: held } } : {}) });
const kindOf = (e: EntityInfo) => shieldKind(e as never);
const all = (): boolean => true;
const zombies = (n: number, from = 0.8): EntityInfo[] => Array.from({ length: n }, (_, i) => info("zombie", Math.min(3, from + i * 0.4)));
const state = (health: number, kit: boolean) => ({ health, burning: false, withering: false, armoured: true, fullKit: kit });

test("8p: the full kit: full iron (15 points) or better, an iron sword or better, a shield", () => {
  assert.equal(KIT_ARMOUR, 15);
  assert.equal(fullKit({ weapon: "iron_sword", armour: 15, shield: true }), true, "z4c-s3's kit");
  assert.equal(fullKit({ weapon: "diamond_sword", armour: 20, shield: true }), true, "diamond");
  assert.equal(fullKit({ weapon: "netherite_sword", armour: 15, shield: true }), true);
  assert.equal(fullKit({ weapon: "stone_sword", armour: 15, shield: true }), false, "a stone sword");
  assert.equal(fullKit({ weapon: "iron_axe", armour: 15, shield: true }), false, "an axe");
  assert.equal(fullKit({ weapon: null, armour: 20, shield: true }), false, "no weapon");
  assert.equal(fullKit({ weapon: "iron_sword", armour: 13, shield: true }), false, "three iron pieces and a golden boot: not full iron");
  assert.equal(fullKit({ weapon: "iron_sword", armour: 10, shield: true }), false, "z1y-s4's 10 points");
  assert.equal(fullKit({ weapon: "iron_sword", armour: 15, shield: false }), false, "no shield");
});

test("8p: the crowd the full kit fights: zombies only, no shooter, up to 5 near", () => {
  assert.equal(KIT_FIGHTS_UP_TO, 5);
  assert.equal(kitFights(["zombie", "zombie", "zombie", "zombie"], 5, 0), true, "four at hand, five near");
  assert.equal(kitFights(["zombie", "zombie", "zombie", "zombie"], 6, 0), false, "six near");
  assert.equal(kitFights(["zombie", "zombie", "zombie", "spider"], 4, 0), false, "a spider among them");
  // husk1 (kitHusk1.test.ts): a husk is of the kit's kinds now; the line's (knob off) as 8p left it.
  kitKindKnobs.husk = false;
  try {
    assert.equal(kitFights(["zombie", "zombie", "zombie", "husk"], 3, 0), false, "a husk (not measured in 8p)");
  } finally {
    kitKindKnobs.husk = true;
  }
  assert.equal(kitFights(["zombie", "zombie", "zombie", "drowned"], 3, 0), false, "a drowned (not measured)");
  assert.equal(kitFights(["zombie", "zombie", "zombie"], 3, 1), false, "a skeleton in sight");
  assert.equal(kitFights([], 0, 0), false);
});

test("8p: the group read with the full kit: four or five zombies at hand fought, at full health and hurt; six run from", () => {
  for (const n of [4, 5]) {
    for (const health of [20, 13, 9]) {
      const line = readDanger(zombies(n), kindOf, all, all, state(health, false));
      assert.equal(line.flee, true, `the line: ${n} at hand at ${health} are a crowd`);
      const kit = readDanger(zombies(n), kindOf, all, all, state(health, true));
      assert.equal(kit.flee, false, `the full kit: ${n} at hand at ${health} fought`);
      assert.equal(kit.crowd, undefined);
    }
  }
  const six = readDanger(zombies(6), kindOf, all, all, state(20, true));
  assert.equal(six.flee, true, "six at hand: 7z's crowd");
  assert.equal(six.crowd, 6);
  // Four at hand and two more within 16: six near.
  const more = readDanger([...zombies(4), info("zombie", 9), info("zombie", 14)], kindOf, all, all, state(20, true));
  assert.equal(more.flee, true, "four at hand with two more near: six, run from");
  const five = readDanger([...zombies(4), info("zombie", 9)], kindOf, all, all, state(20, true));
  assert.equal(five.flee, false, "four at hand with one more near: five, fought");
});

test("8p: the full kit's fight is for zombies alone: a spider, a husk (the line's, husk1's knob off), a skeleton in sight keep 7z's crowd", () => {
  const spider = readDanger([...zombies(3), info("spider", 1.5)], kindOf, all, all, state(20, true));
  assert.equal(spider.flee, true, "three zombies and a spider at hand");
  kitKindKnobs.husk = false;
  try {
    const husk = readDanger([...zombies(3), info("husk", 1.5)], kindOf, all, all, state(20, true));
    assert.equal(husk.flee, true, "three zombies and a husk at hand");
  } finally {
    kitKindKnobs.husk = true;
  }
  const shooter = readDanger([...zombies(3), info("skeleton", 8)], kindOf, all, all, state(20, true));
  assert.equal(shooter.flee, true, "three zombies at hand and a skeleton in sight (7z: three with a shooter)");
  const shooterLine = readDanger([...zombies(3), info("skeleton", 8)], kindOf, all, all, state(20, false));
  assert.equal(shooterLine.flee, true);
});

test("8p: the rest of the read as before: 7z's passage and closed place (crowdOff), and the line without the kit", () => {
  const off = readDanger(zombies(6), kindOf, all, all, { ...state(20, true), crowdOff: true });
  assert.equal(off.flee, false, "crowdOff: no crowd, as 7z");
  const three = readDanger(zombies(3), kindOf, all, all, state(20, false));
  assert.equal(three.flee, false, "three armoured: no crowd, as 7z");
  const bare = readDanger(zombies(3), kindOf, all, all, { health: 20, burning: false, withering: false });
  assert.equal(bare.flee, true, "three bare: a crowd, as 7z");
});

test("8p beside 8o: silverfish keep their own measure in the full kit, and with silverfish at hand the kit's zombie fight steps aside", () => {
  const silverfish = (n: number): EntityInfo[] => Array.from({ length: n }, (_, i) => info("silverfish", Math.min(3, 0.8 + i * 0.15)));
  // 8o's case alone: up to 12 fought, more run from, the kit or not.
  for (const kit of [true, false]) {
    assert.equal(readDanger(silverfish(6), kindOf, all, all, state(20, kit)).flee, false, `six silverfish, kit ${kit}`);
    assert.equal(readDanger(silverfish(13), kindOf, all, all, state(20, kit)).flee, true, `thirteen silverfish, kit ${kit}`);
  }
  // Four zombies at hand and two silverfish: no case of either measure; 7z's crowd as on the line.
  const mixed = readDanger([...zombies(4), ...silverfish(2)], kindOf, all, all, state(20, true));
  assert.equal(mixed.flee, true, "four zombies and silverfish at hand: 7z's crowd");
  assert.equal(readDanger(zombies(4), kindOf, all, all, state(20, true)).flee, false, "four zombies alone: the kit fights");
});
