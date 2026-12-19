// Round 22e (z22b, docs/phases/22e.md): a zombie villager counts as a zombie for the full kit's fight (plainCrowd.ts kitKind,
// kitKindKnobs.villager, KITVILLAGER22E=off for the line), as husk1 counted the husk: in the crowd at hand and among the up to
// five near (reflexes.ts readDanger). z22b's group read: "4 zombie (nearest 1.1), 1 zombie_villager (nearest 1.7); weight 0 of
// 2; a crowd: 4 plain mobs at hand", run from at 12.9 in full iron.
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
  kitKindKnobs.villager = true;
  kitKindKnobs.husk = true;
});

test("22e: a zombie villager is of the full kit's kinds by the knob; the line's zombies and husks only", () => {
  assert.equal(kitKindKnobs.villager, true, "the knob on by default");
  assert.equal(kitKind("zombie_villager"), true);
  assert.equal(kitKind("zombie"), true);
  assert.equal(kitKind("husk"), true);
  for (const n of ["drowned", "villager", "zombified_piglin", "spider", "skeleton"]) assert.equal(kitKind(n), false, n);
  kitKindKnobs.villager = false;
  assert.equal(kitKind("zombie_villager"), false, "the line");
  assert.equal(kitKind("husk"), true, "husk1's knob untouched");
});

test("22e: kitFights: z22b's four zombies and a zombie villager fought; six near, a shooter, another kind as before", () => {
  assert.equal(kitFights(["zombie", "zombie", "zombie", "zombie", "zombie_villager"], 5, 0), true, "z22b's five");
  assert.equal(kitFights(["zombie_villager", "zombie_villager", "zombie_villager"], 3, 0), true, "zombie villagers alone");
  assert.equal(kitFights(["zombie", "zombie", "zombie", "zombie", "zombie_villager"], 6, 0), false, "six near");
  assert.equal(kitFights(["zombie", "zombie", "zombie_villager"], 3, 1), false, "a skeleton in sight");
  assert.equal(kitFights(["zombie", "zombie_villager", "spider"], 3, 0), false, "a spider among them");
  kitKindKnobs.villager = false;
  assert.equal(kitFights(["zombie", "zombie", "zombie", "zombie", "zombie_villager"], 5, 0), false, "the line: a crowd");
});

test("22e: the group read in the full kit: z22b's crowd at hand fought above the low mark; the line ran; out of the kit a crowd", () => {
  const z22b = ["zombie_villager", "zombie", "zombie", "zombie", "zombie"];
  for (const health of [20, 15, 12.9]) {
    const kit = readDanger(mobs(z22b, 0.6), kindOf, all, all, state(health, true));
    assert.equal(kit.flee, false, `the full kit at ${health}: fought`);
    kitKindKnobs.villager = false;
    const line = readDanger(mobs(z22b, 0.6), kindOf, all, all, state(health, true));
    assert.equal(line.flee, true, `the line at ${health}: a crowd`);
    kitKindKnobs.villager = true;
    const noKit = readDanger(mobs(z22b, 0.6), kindOf, all, all, state(health, false));
    assert.equal(noKit.flee, true, `out of the full kit at ${health}: still a crowd (7z)`);
  }
  const more = readDanger([...mobs(z22b, 0.6), info("zombie", 12)], kindOf, all, all, state(20, true));
  assert.equal(more.flee, true, "six near: run from");
});
