// Round husk1, the owner's word (2026-12-04, translated): "yes, take husks into the fight in the full kit". A husk counts
// as a zombie for the full kit's fight (plainCrowd.ts kitKind, kitKindKnobs.husk): in the crowd at hand and among the up
// to five near (reflexes.ts readDanger). 8p's rule otherwise as it was. docs/phases/husk1.md.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { EntityInfo } from "./observe";
import { kitFights, kitKind, kitKindKnobs } from "./plainCrowd";
import { readDanger } from "./reflexes";
import { shieldKind } from "./shield";

let nextId = 1;
const info = (name: string, distance: number): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance, height: 1.95 } as EntityInfo);
const kindOf = (e: EntityInfo) => shieldKind(e as never);
const all = (): boolean => true;
const mobs = (names: string[], from = 0.8): EntityInfo[] => names.map((n, i) => info(n, Math.min(3, from + i * 0.4)));
const state = (health: number, kit: boolean) => ({ health, burning: false, withering: false, armoured: true, fullKit: kit });

afterEach(() => {
  kitKindKnobs.husk = true;
});

test("husk1: a husk is of the full kit's kinds by the knob; the line's zombies only", () => {
  assert.equal(kitKindKnobs.husk, true, "the knob on by default");
  assert.equal(kitKind("zombie"), true);
  assert.equal(kitKind("husk"), true);
  // A zombie villager since 22e (kitKindKnobs.villager, kitVillager22e.test.ts).
  for (const n of ["drowned", "spider", "skeleton", "stray"]) assert.equal(kitKind(n), false, n);
  kitKindKnobs.husk = false;
  assert.equal(kitKind("husk"), false, "the line");
  assert.equal(kitKind("zombie"), true);
});

test("husk1: kitFights: husks alone and husks among zombies fought, up to five near; nothing else changed", () => {
  assert.equal(kitFights(["husk", "husk", "husk", "husk"], 4, 0), true, "four husks at hand");
  assert.equal(kitFights(["zombie", "zombie", "husk", "husk"], 5, 0), true, "two and two, five near");
  assert.equal(kitFights(["husk", "husk", "husk", "husk"], 6, 0), false, "six near");
  assert.equal(kitFights(["husk", "husk", "husk"], 3, 1), false, "a skeleton in sight");
  assert.equal(kitFights(["husk", "husk", "husk", "spider"], 4, 0), false, "a spider among them");
  assert.equal(kitFights(["husk", "husk", "husk", "drowned"], 4, 0), false, "a drowned among them (not measured)");
  kitKindKnobs.husk = false;
  assert.equal(kitFights(["husk", "husk", "husk", "husk"], 4, 0), false, "the line: husks a crowd");
  assert.equal(kitFights(["zombie", "zombie", "zombie", "husk"], 3, 0), false, "the line: one husk among zombies a crowd");
});

test("husk1: the group read in the full kit: four or five husks (or husks and zombies) at hand fought, six run from; the line ran from four", () => {
  for (const names of [["husk", "husk", "husk", "husk"], ["husk", "husk", "husk", "husk", "husk"], ["zombie", "husk", "zombie", "husk"], ["zombie", "zombie", "zombie", "husk", "husk"]]) {
    for (const health of [20, 13, 9]) {
      const kit = readDanger(mobs(names), kindOf, all, all, state(health, true));
      assert.equal(kit.flee, false, `the full kit: ${names.join(",")} at ${health} fought`);
      assert.equal(kit.crowd, undefined);
      kitKindKnobs.husk = false;
      const line = readDanger(mobs(names), kindOf, all, all, state(health, true));
      assert.equal(line.flee, true, `the line: ${names.join(",")} at ${health} a crowd`);
      kitKindKnobs.husk = true;
      const noKit = readDanger(mobs(names), kindOf, all, all, state(health, false));
      assert.equal(noKit.flee, true, `out of the full kit: ${names.join(",")} at ${health} still a crowd (7z)`);
    }
  }
  const six = readDanger(mobs(["husk", "husk", "husk", "zombie", "zombie", "zombie"]), kindOf, all, all, state(20, true));
  assert.equal(six.flee, true, "six at hand: 7z's crowd");
  // Four husks at hand and two more within 16: six near, run from.
  const more = readDanger([...mobs(["husk", "husk", "husk", "husk"]), info("husk", 9), info("zombie", 14)], kindOf, all, all, state(20, true));
  assert.equal(more.flee, true, "four at hand with two more near: six");
  const five = readDanger([...mobs(["husk", "husk", "husk", "husk"]), info("husk", 9)], kindOf, all, all, state(20, true));
  assert.equal(five.flee, false, "four at hand with one more near: five, fought");
  const shooter = readDanger([...mobs(["husk", "husk", "husk"]), info("skeleton", 8)], kindOf, all, all, state(20, true));
  assert.equal(shooter.flee, true, "three husks and a skeleton in sight: 7z's crowd");
});
