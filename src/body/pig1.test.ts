// Round pig1 (docs/phases/pig1.md): tobycm1 run 42's death ("slain by Piglin", 79.3 min): two piglins with golden swords and one
// with a crossbow against full iron with an iron helmet, an iron sword and a shield. Under health 14 the three weighed 2.5 against
// the need of 2 (the crossbow piglin a shooter, 12r's rule for swords only) and the group's flight from piglins as fast as the bot
// took five blows. The owner's word: up to three piglins are fought in the full kit, the crossbow ones too (piglinPair.ts
// piglinKnobs.crossbows). The group read with and without it.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { EntityInfo } from "./observe";
import { PIG_STAND_FROM, guardGivesWayTo, piglinGroupFights, piglinKnobs, piglinToStand } from "./piglinPair";
import { readDanger } from "./reflexes";
import type { ShieldKind } from "./shield";

const mob = (name: string, distance: number, id: number, held = ""): EntityInfo & { held: string } => ({ id, name, kind: "hostile", distance, position: { x: distance, y: 0, z: 0 }, held }) as unknown as EntityInfo & { held: string };
const kindOf = (e: EntityInfo): ShieldKind => {
  const held = (e as EntityInfo & { held?: string }).held ?? "";
  if (e.name === "piglin" && held === "crossbow") return "projectile";
  if (["piglin", "hoglin", "wither_skeleton"].includes(e.name)) return "melee";
  if (e.name === "piglin_brute") return "axe";
  if (["skeleton", "blaze"].includes(e.name)) return "projectile";
  return "plain";
};
const yes = (): boolean => true;
const at = (health: number, fullKit: boolean) => ({ health, burning: false, withering: false, fullKit, armoured: true, shield: true, nether: true });
const sword = (d: number, id: number) => mob("piglin", d, id, "golden_sword");
const xbow = (d: number, id: number) => mob("piglin", d, id, "crossbow");

function withCrossbows<T>(on: boolean, f: () => T): T {
  const was = piglinKnobs.crossbows;
  piglinKnobs.crossbows = on;
  try {
    return f();
  } finally {
    piglinKnobs.crossbows = was;
  }
}

test("pig1: tobycm1 run 42's group (two golden swords at hand, a crossbow 5.3 off) at the defend's end (13.8) and the flight's start (8.9): the line ran, the full kit fights", () => {
  const run42 = [sword(0.7, 1), sword(1.4, 2), xbow(5.3, 3)];
  for (const health of [13.8, 8.9]) {
    const line = withCrossbows(false, () => readDanger(run42, kindOf, yes, yes, at(health, true)));
    assert.equal(line.flee, true, `the line at ${health}: weight ${line.score} of ${line.need}`);
    assert.equal(line.score, 2.5);
    assert.equal(withCrossbows(true, () => readDanger(run42, kindOf, yes, yes, at(health, true))).flee, false, `fought at ${health}`);
  }
  assert.equal(withCrossbows(true, () => readDanger(run42, kindOf, yes, yes, at(20, true))).flee, false, "at 20 as before (2.5 under 3)");
});

test("pig1: one sword and two crossbows (2 under 14) fought; three crossbows are no group in either line (no striker: bows3's cycle)", () => {
  const two = [sword(2, 1), xbow(6, 2), xbow(7, 3)];
  assert.equal(withCrossbows(false, () => readDanger(two, kindOf, yes, yes, at(12, true))).flee, true, "the line");
  assert.equal(withCrossbows(true, () => readDanger(two, kindOf, yes, yes, at(12, true))).flee, false);
  const three = [xbow(6, 1), xbow(7, 2), xbow(7, 3)];
  for (const on of [false, true]) assert.equal(withCrossbows(on, () => readDanger(three, kindOf, yes, yes, at(12, true))).flee, false, `crossbows ${on}`);
});

test("pig1: the rule stays narrow: another kind with them, a fourth piglin within 16, a brute, less gear keep the flight", () => {
  withCrossbows(true, () => {
    assert.equal(readDanger([sword(2, 1), xbow(6, 2), mob("skeleton", 8, 3)], kindOf, yes, yes, at(12, true)).flee, true, "a skeleton in sight");
    assert.equal(readDanger([sword(2, 1), xbow(6, 2), mob("hoglin", 4, 3)], kindOf, yes, yes, at(12, true)).flee, true, "a hoglin");
    assert.equal(readDanger([sword(2, 1), xbow(6, 2), mob("piglin_brute", 4, 3)], kindOf, yes, yes, at(12, true)).flee, true, "a brute");
    assert.equal(readDanger([sword(2, 1), sword(3, 2), xbow(6, 3), xbow(14, 4)], kindOf, yes, yes, at(12, true)).flee, true, "a fourth within 16");
    assert.equal(readDanger([sword(2, 1), sword(3, 2), xbow(6, 3)], kindOf, yes, yes, at(12, false)).flee, true, "less than the full kit");
  });
});

test("pig1 piglinGroupFights (pure): crossbow piglins among the members with the knob on, none with it off", () => {
  withCrossbows(true, () => {
    assert.ok(piglinGroupFights(["piglin", "piglin", "piglin"], 3, 1, true));
    assert.ok(piglinGroupFights(["piglin", "piglin", "piglin"], 3, 2, true));
    assert.ok(!piglinGroupFights(["piglin", "piglin", "piglin"], 4, 1, true), "four near");
    assert.ok(!piglinGroupFights(["piglin", "piglin", "piglin"], 3, 1, false), "not the full kit");
    assert.ok(!piglinGroupFights(["piglin", "skeleton"], 1, 1, true), "another shooter");
  });
  withCrossbows(false, () => assert.ok(!piglinGroupFights(["piglin", "piglin", "piglin"], 3, 1, true)));
  assert.equal(piglinKnobs.crossbows, process.env.PIG1 !== "off", "on unless PIG1=off");
  assert.equal(piglinKnobs.standLow, process.env.PIG1_STAND !== "off", "on unless PIG1_STAND=off");
  assert.equal(piglinKnobs.guardYields, process.env.PIG1_GUARD !== "off", "on unless PIG1_GUARD=off");
});

test("pig1 guardGivesWayTo (pure): a guard under way gives way to a piglin with a sword at hand in sight, with the knob on only", () => {
  const was = piglinKnobs.guardYields;
  const near = (name: string, distance: number, kind: string, seen = true) => ({ name, distance, kind, seen });
  try {
    piglinKnobs.guardYields = true;
    assert.equal(guardGivesWayTo([near("piglin", 6, "projectile"), near("piglin", 1.2, "melee")], 3.5)?.distance, 1.2);
    assert.equal(guardGivesWayTo([near("piglin", 4, "melee")], 3.5), null, "beyond the defend's reach");
    assert.equal(guardGivesWayTo([near("piglin", 2, "melee", false)], 3.5), null, "not in sight");
    assert.equal(guardGivesWayTo([near("piglin", 2, "projectile")], 3.5), null, "a crossbow piglin");
    assert.equal(guardGivesWayTo([near("zombie", 1, "plain"), near("wither_skeleton", 1, "melee")], 3.5), null, "other kinds: as before");
    piglinKnobs.guardYields = false;
    assert.equal(guardGivesWayTo([near("piglin", 1.2, "melee")], 3.5), null, "the knob off");
  } finally {
    piglinKnobs.guardYields = was;
  }
});

test("pig1 piglinToStand (pure): at low health in the piglin group the full kit fights, the nearest piglin with a sword within PIG_STAND_FROM", () => {
  const was = { ...piglinKnobs };
  const e = (name: string, distance: number, kind: string) => ({ name, distance, kind });
  // c1-h14 fix rep 3 at 3.8 s: one sword piglin killed, the other 2.9 off, the crossbow piglin 6 off.
  const rep3 = [e("piglin", 2.9, "melee"), e("piglin", 6, "projectile")];
  try {
    Object.assign(piglinKnobs, { crossbows: true, standLow: true });
    assert.equal(piglinToStand({ kit: true, near: rep3 })?.distance, 2.9);
    assert.equal(piglinToStand({ kit: true, near: [e("piglin", 3.4, "melee"), e("piglin", 5, "melee"), e("piglin", 7, "projectile")] })?.distance, 3.4, "rep 6: the nearest");
    assert.equal(piglinToStand({ kit: true, near: [e("piglin", PIG_STAND_FROM + 0.5, "melee")] }), null, "beyond PIG_STAND_FROM");
    assert.equal(piglinToStand({ kit: true, near: [e("piglin", 6, "projectile")] }), null, "a crossbow piglin alone: the shooters' rules");
    assert.equal(piglinToStand({ kit: false, near: rep3 }), null, "less than the full kit");
    assert.equal(piglinToStand({ kit: true, near: [...rep3, e("piglin_brute", 9, "melee")] }), null, "a brute about");
    assert.equal(piglinToStand({ kit: true, near: [...rep3, e("wither_skeleton", 9, "melee")] }), null, "another kind about");
    assert.equal(piglinToStand({ kit: true, near: [...rep3, e("piglin", 10, "melee"), e("piglin", 12, "melee")] }), null, "more than PIGLINS_MOST");
    piglinKnobs.crossbows = false;
    assert.equal(piglinToStand({ kit: true, near: rep3 }), null, "the crossbows' knob off: no group fought");
    assert.equal(piglinToStand({ kit: true, near: [e("piglin", 2, "melee"), e("piglin", 4, "melee")] })?.distance, 2, "12r's sword pair: the stand too");
    Object.assign(piglinKnobs, { crossbows: true, standLow: false });
    assert.equal(piglinToStand({ kit: true, near: rep3 }), null, "the knob off");
  } finally {
    Object.assign(piglinKnobs, was);
  }
});
