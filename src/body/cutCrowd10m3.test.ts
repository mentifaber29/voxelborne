// Round 10m3 (docs/phases/10m3.md), the owner's word on 10m2's question 3 (his 170, 2026-12-05: "yes, small"): the cut's
// group read counts the crowd a little wider, by the knockback's block (hurtStanding.ts cutCrowdKnobs.wide). 10m2's first fix met
// the third zombie at 3.3 and 3.5 off at the cut (cutFlee9u "grouparrow" rep 2, "group" rep 1): no crowd by 7z's 3 in armour with
// the skeleton, so the line's fight where it stands, cut 2 s later by the group's flight.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CUT_CROWD_KNOCK, cutCrowdAt, cutCrowdKnobs } from "./hurtStanding";
import type { EntityInfo } from "./observe";
import { CROWD_AT_HAND, inCrowd } from "./plainCrowd";
import { readDanger } from "./reflexes";
import { shieldKind } from "./shield";

let nextId = 1;
const info = (name: string, distance: number): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance, height: 1.95 } as EntityInfo);
const kindOf = (e: EntityInfo) => shieldKind(e as never);
const all = (): boolean => true;
/** cutFlee9u's kit at the cut: the full kit (full iron, an iron sword, a shield), health 18.9. */
const kit = { health: 18.9, burning: false, withering: false, armoured: true, fullKit: true, shield: true };
const wide = cutCrowdAt(CROWD_AT_HAND, true);

test("10m3: the knob on unless CUT10M3_WIDE=off (the line); the cut's reach the knockback's block wider, the line's 7z's own", () => {
  assert.equal(cutCrowdKnobs.wide, process.env.CUT10M3_WIDE !== "off");
  assert.equal(CUT_CROWD_KNOCK, 1);
  assert.equal(cutCrowdAt(CROWD_AT_HAND, true), 4);
  assert.equal(cutCrowdAt(CROWD_AT_HAND, false), CROWD_AT_HAND, "the knob off: 7z's 3");
  assert.equal(inCrowd(info("zombie", 3.5), "plain"), false, "7z's at hand: 3");
  assert.equal(inCrowd(info("zombie", 3.5), "plain", wide), true);
  assert.equal(inCrowd(info("zombie", 4.1), "plain", wide), false, "a block wider, no more");
  assert.equal(inCrowd(info("skeleton", 2), "projectile", wide), false, "a shooter is no member of the crowd at hand");
});

test("10m3: 10m2's two scenes at the cut: the line's fight where it stands, the wider count the group's flight", () => {
  for (const [label, scene] of [
    ["group rep 1", [info("zombie", 1.3), info("zombie", 2.6), info("zombie", 3.5), info("skeleton", 5.8)]],
    ["grouparrow rep 2", [info("zombie", 0.8), info("zombie", 2.2), info("zombie", 3.3), info("skeleton", 6.5)]]
  ] as Array<[string, EntityInfo[]]>) {
    const line = readDanger(scene, kindOf, all, all, kit);
    assert.equal(line.flee, false, `${label}: the line, two at hand with the shooter, no crowd in armour`);
    const fix = readDanger(scene, kindOf, all, all, { ...kit, crowdAt: wide });
    assert.equal(fix.flee, true, `${label}: three within the knockback's block with the shooter: a crowd`);
    assert.equal(fix.crowd, 3, label);
  }
});

test("10m3: the wider count changes nothing else: no shooter in the full kit stays 8p's fight; a zombie beyond 4 stays out", () => {
  const zombies = [info("zombie", 1.3), info("zombie", 2.6), info("zombie", 3.5)];
  assert.equal(readDanger(zombies, kindOf, all, all, { ...kit, crowdAt: wide }).flee, false, "8p: the full kit fights up to five zombies");
  const far = [info("zombie", 1.3), info("zombie", 2.6), info("zombie", 4.4), info("skeleton", 6)];
  assert.equal(readDanger(far, kindOf, all, all, { ...kit, crowdAt: wide }).flee, false, "the third 4.4 off: beyond the knockback's block");
  const read = readDanger(zombies, kindOf, all, all, kit);
  assert.equal(read.flee, false, "no crowdAt: the line's read");
});
