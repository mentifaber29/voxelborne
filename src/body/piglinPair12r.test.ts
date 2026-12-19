// Round 12r (docs/phases/12r.md): z11l-s5's death ("slain by Piglin", the Nether, 90.9 min): the defend at a piglin cut at
// once for "a dangerous group near: 2 piglin (nearest 1.9); weight 2 of 2" at health 10 in full iron with an iron sword and a
// shield, the group's flight hit twice with the shield down. The group read with the full kit's piglin rule (piglinPair.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { EntityInfo } from "./observe";
import { FLIGHT_STRIKES_MET, flightStrikerKnobs, strikerToMeet } from "./flightStriker";
import { PIGLINS_MOST, piglinGroupFights, piglinKnobs } from "./piglinPair";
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
const at = (health: number, fullKit: boolean) => ({ health, burning: false, withering: false, fullKit, armoured: true, shield: true });

test("12r: z11l-s5's moment (health 10, two piglins with swords 1.9 and 3 off): the line's read runs from them; in the full kit they are fought (no group)", () => {
  const two = [mob("piglin", 1.9, 1, "golden_sword"), mob("piglin", 3, 2, "golden_sword")];
  const was = piglinKnobs.fight;
  piglinKnobs.fight = false;
  try {
    const line = readDanger(two, kindOf, yes, yes, at(10, true));
    assert.equal(line.flee, true, "the line: weight 2 of 2");
    assert.equal(line.score, 2);
  } finally {
    piglinKnobs.fight = was;
  }
  assert.equal(readDanger(two, kindOf, yes, yes, at(10, true)).flee, false, "the full kit: fought one at a time");
  assert.equal(readDanger(two, kindOf, yes, yes, at(6, true)).flee, false, "at 6 too (the low-health fight at hand is the reflexes' own)");
  assert.equal(readDanger(two, kindOf, yes, yes, at(10, false)).flee, true, "less gear: the flight as before");
});

test("12r: the piglins' rule is for the full kit and up to two piglins with swords only: three, a crossbow, a hoglin, a brute or a skeleton with them keep the flight", () => {
  const sword = (d: number, id: number) => mob("piglin", d, id, "golden_sword");
  const four = [sword(2, 1), sword(3, 2), sword(4, 3), sword(5, 4)];
  assert.equal(readDanger(four, kindOf, yes, yes, at(10, true)).flee, true, `${PIGLINS_MOST + 1} piglins`);
  assert.equal(readDanger(four.slice(0, 3), kindOf, yes, yes, at(10, true)).flee, false, "three: fought (the measure)");
  // pig1 (pig1.test.ts): a crossbow piglin is fought with them since; the line before it with its knob off.
  piglinKnobs.crossbows = false;
  try {
    assert.equal(readDanger([sword(2, 1), mob("piglin", 6, 2, "crossbow")], kindOf, yes, yes, at(7, true)).flee, true, "a crossbow piglin is a shooter (at 7: the need 1.5, as the line)");
  } finally {
    piglinKnobs.crossbows = true;
  }
  assert.equal(readDanger([sword(2, 1), mob("hoglin", 4, 2)], kindOf, yes, yes, at(10, true)).flee, true, "a hoglin with it");
  assert.equal(readDanger([sword(2, 1), mob("piglin_brute", 4, 2)], kindOf, yes, yes, at(10, true)).flee, true, "a brute with it");
  assert.equal(readDanger([sword(2, 1), sword(3, 2), mob("skeleton", 9, 3)], kindOf, yes, yes, at(10, true)).flee, true, "a skeleton in sight");
  // A third piglin beyond the group's 10 but within the read's 16 counts too.
  assert.equal(readDanger([sword(2, 1), sword(3, 2), sword(4, 3), sword(14, 4)], kindOf, yes, yes, at(10, true)).flee, true, "a fourth within 16");
});

test("12r piglinGroupFights (pure): the members all piglins, at most two near, no shooter, the full kit; the switch", () => {
  assert.ok(piglinGroupFights(["piglin", "piglin"], 2, 0, true));
  assert.ok(piglinGroupFights(["piglin"], 1, 0, true));
  assert.ok(piglinGroupFights(["piglin", "piglin", "piglin"], 3, 0, true));
  assert.ok(!piglinGroupFights(["piglin", "piglin"], 4, 0, true));
  assert.ok(!piglinGroupFights(["piglin", "hoglin"], 1, 0, true));
  piglinKnobs.crossbows = false;
  try {
    assert.ok(!piglinGroupFights(["piglin", "piglin"], 2, 1, true), "a shooter (pig1's knob off)");
  } finally {
    piglinKnobs.crossbows = true;
  }
  assert.ok(!piglinGroupFights(["piglin", "piglin"], 2, 0, false));
  assert.ok(!piglinGroupFights([], 0, 0, true));
  piglinKnobs.fight = false;
  try {
    assert.ok(!piglinGroupFights(["piglin", "piglin"], 2, 0, true));
  } finally {
    piglinKnobs.fight = true;
  }
});

test("12r strikerToMeet (flightStriker.ts, z11n-s5; off by default on the measure, switched on here): in the group's flight a wither skeleton (a piglin, a hoglin) whose blow landed and that is at hand is met by the shield rule; not a zombie, an enderman, a brute's axe, a skeleton, without a shield in the off hand, past six meetings, the switch off", () => {
  const s = (name: string, kind: string) => ({ id: 1, name, kind });
  assert.equal(flightStrikerKnobs.meet, false, "off by default (the measure)");
  assert.equal(strikerToMeet(s("wither_skeleton", "melee"), true, 0), null, "off: none met");
  flightStrikerKnobs.meet = true;
  try {
    assert.equal(strikerToMeet(s("wither_skeleton", "melee"), true, 0)?.name, "wither_skeleton");
    assert.equal(strikerToMeet(s("piglin", "melee"), true, 3)?.name, "piglin");
    assert.equal(strikerToMeet(s("hoglin", "melee"), true, 0)?.name, "hoglin");
    assert.equal(strikerToMeet(s("zombie", "plain"), true, 0), null, "the kin's are kinStand.ts's");
    assert.equal(strikerToMeet(s("enderman", "melee"), true, 0), null, "10l's own fight");
    assert.equal(strikerToMeet(s("piglin_brute", "axe"), true, 0), null, "its axe disables the shield");
    assert.equal(strikerToMeet(s("skeleton", "projectile"), true, 0), null);
    assert.equal(strikerToMeet(s("wither_skeleton", "melee"), false, 0), null, "no shield in the off hand");
    assert.equal(strikerToMeet(s("wither_skeleton", "melee"), true, FLIGHT_STRIKES_MET), null, "six met already");
    assert.equal(strikerToMeet(null, true, 0), null);
  } finally {
    flightStrikerKnobs.meet = false;
  }
});
