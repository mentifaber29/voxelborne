// Round 15c, the owner's enderman rule (2026-12-01, docs/phases/15c.md; the case z15f-s6, "slain by Enderman" at (-2179, 62, 625)
// in a warped forest at 120.8 min): the fight with up to ENDERMAN_FIGHT_MOST angry endermen in the kit less one armour piece
// (endermanKit, ENDERMAN_KIT_ARMOUR 13; KIT_ARMOUR 15 for every other fight), and never the group's flight from endermen
// (endermanGroupKnobs.otherwise). The server test is the 12l drill (endermanCount12l.itest.ts: ENDER12L_KIT, ENDER12L_ELSE,
// ENDER12L_KITMIN, ENDER12L_HEALTH).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ENDERMAN_FIGHT_MOST, ENDERMAN_KIT_ARMOUR, endermanGroupAnswer, endermanGroupFights, endermanGroupKnobs, endermanKit, type EndermanGroupRead, type EndermanOtherwise } from "./endermanGroup";
import type { EntityInfo } from "./observe";
import { KIT_ARMOUR, fullKit } from "./plainCrowd";
import { readDanger } from "./reflexes";

const knobsWere = { ...endermanGroupKnobs };
afterEach(() => {
  Object.assign(endermanGroupKnobs, knobsWere);
});

const gear = (armour: number, weapon: string | null = "iron_sword", shield = true) => ({ weapon, armour, shield });

test("15c: the defaults: the kit one piece less than the full kit's (13), the answer otherwise by the arms; KIT_ARMOUR 15", () => {
  assert.equal(ENDERMAN_KIT_ARMOUR, 13);
  assert.equal(KIT_ARMOUR, 15);
  assert.equal(endermanGroupKnobs.kitArmour, ENDERMAN_KIT_ARMOUR);
  assert.equal(endermanGroupKnobs.otherwise, "byArms");
  assert.equal(endermanGroupKnobs.answer, "auto");
  assert.equal(endermanGroupKnobs.fightMost, ENDERMAN_FIGHT_MOST);
});

test("15c: the enderman kit: full iron without the boots or the helmet (13), an iron sword or better, a shield; nothing less", () => {
  assert.equal(endermanKit(gear(13)), true, "full iron without the boots: 2 + 6 + 5");
  assert.equal(endermanKit(gear(14)), true, "z15f-s6's golden boots: 2 + 6 + 5 + 1");
  assert.equal(endermanKit(gear(15)), true);
  assert.equal(endermanKit(gear(20, "diamond_sword")), true);
  assert.equal(endermanKit(gear(12)), false, "two pieces short");
  assert.equal(endermanKit(gear(11)), false, "the chestplate and the leggings");
  assert.equal(endermanKit(gear(13, "stone_sword")), false);
  assert.equal(endermanKit(gear(13, null)), false);
  assert.equal(endermanKit(gear(13, "iron_sword", false)), false, "no shield");
  // Every other fight keeps the full kit's 15 (plainCrowd.ts fullKit).
  assert.equal(fullKit(gear(13)), false);
  assert.equal(fullKit(gear(14)), false);
  assert.equal(fullKit(gear(15)), true);
  // The line's 15 by the knob.
  assert.equal(endermanKit(gear(13), 15), false);
});

const read = (over: Partial<EndermanGroupRead>): EndermanGroupRead => ({ angry: 2, nearest: 3, fullGear: false, armed: true, nook: null, failed: false, ...over });
const knobsOf = (otherwise: EndermanOtherwise) => ({ answer: "auto", fightMost: ENDERMAN_FIGHT_MOST, otherwise });

test("15c: in the kit up to the count the fight, whatever the answer otherwise", () => {
  for (const otherwise of ["flee", "nook", "fight", "byArms"] as const) {
    assert.equal(endermanGroupAnswer(read({ fullGear: true }), knobsOf(otherwise))?.answer, "fight", otherwise);
    assert.equal(endermanGroupAnswer(read({ fullGear: true, angry: 1 }), knobsOf(otherwise)), null, `${otherwise}: one is no group`);
  }
});

test("15c: never the group's flight from endermen (otherwise other than the line's flee): every read gives the fight or the nook", () => {
  const nooks = [null, { why: "under a roof where it stands", seconds: 0 }, { why: "a cell beside dug into the rock (2 dug)", seconds: 1.6 }, { why: "a shaft 4 down", seconds: 3.8 }];
  for (const otherwise of ["nook", "fight", "byArms"] as const) {
    for (const angry of [2, 3, 4, 6]) for (const nearest of [0.5, 2, 4, 9, 16]) for (const fullGear of [false, true]) for (const armed of [false, true]) for (const nook of nooks) for (const failed of [false, true]) {
      const a = endermanGroupAnswer(read({ angry, nearest, fullGear, armed, nook, failed }), knobsOf(otherwise));
      assert.ok(a && (a.answer === "fight" || a.answer === "nook"), `${otherwise} ${angry} ${nearest} ${fullGear} ${armed} ${nook?.seconds} ${failed}: ${a?.answer}`);
    }
  }
  // The default knobs too (endermanGroupAnswer's own).
  assert.equal(endermanGroupAnswer(read({ nearest: 0.6, armed: false }))?.answer, "fight", "no nook to be had, not armed");
  assert.equal(endermanGroupAnswer(read({ nearest: 1.9, armed: true, nook: { why: "a shaft 4 down", seconds: 3.8 } }))?.answer, "fight", "z15f-s6's moment, armed below the kit");
});

test("15c: the answers otherwise, each knob (pure)", () => {
  const nookFar = { why: "a shaft 4 down", seconds: 3.8 };
  const nookHere = { why: "under a roof where it stands", seconds: 0 };
  // The line: the nook with time, else the group's flight (12l).
  assert.equal(endermanGroupAnswer(read({ nearest: 2, nook: nookFar }), knobsOf("flee"))?.answer, "flee");
  assert.equal(endermanGroupAnswer(read({ nearest: 16, nook: nookHere }), knobsOf("flee"))?.answer, "nook");
  // "fight": the nook with time, else the fight where it stands.
  assert.equal(endermanGroupAnswer(read({ nearest: 2, nook: nookFar }), knobsOf("fight"))?.answer, "fight");
  assert.equal(endermanGroupAnswer(read({ nearest: 16, nook: nookHere }), knobsOf("fight"))?.answer, "nook");
  assert.equal(endermanGroupAnswer(read({ nearest: 16, nook: nookHere, failed: true }), knobsOf("fight"))?.answer, "fight");
  // "nook": the nook whatever the time, else (none, or one failed) the fight.
  assert.equal(endermanGroupAnswer(read({ nearest: 2, nook: nookFar }), knobsOf("nook"))?.answer, "nook");
  assert.equal(endermanGroupAnswer(read({ nearest: 2, nook: null }), knobsOf("nook"))?.answer, "fight");
  assert.equal(endermanGroupAnswer(read({ nearest: 2, nook: nookFar, failed: true }), knobsOf("nook"))?.answer, "fight");
  // "byArms" (the default): armed and up to the count as "fight"; not armed, or more than the count, as "nook".
  assert.equal(endermanGroupAnswer(read({ nearest: 2, nook: nookFar, armed: true }), knobsOf("byArms"))?.answer, "fight");
  assert.equal(endermanGroupAnswer(read({ angry: 3, nearest: 2, nook: nookFar, armed: true }), knobsOf("byArms"))?.answer, "nook", "three: 10u's nook");
  assert.equal(endermanGroupAnswer(read({ angry: 3, fullGear: true, nearest: 2, nook: nookFar, armed: true }), knobsOf("byArms"))?.answer, "nook", "three in the kit");
  assert.equal(endermanGroupAnswer(read({ angry: 3, fullGear: true, nearest: 2, nook: null, armed: true }), knobsOf("byArms"))?.answer, "fight", "three, no nook to be had");
  assert.equal(endermanGroupAnswer(read({ nearest: 16, nook: nookHere, armed: true }), knobsOf("byArms"))?.answer, "nook");
  assert.equal(endermanGroupAnswer(read({ nearest: 2, nook: nookFar, armed: false }), knobsOf("byArms"))?.answer, "nook");
  assert.match(endermanGroupAnswer(read({ nearest: 2, nook: nookFar, armed: false }), knobsOf("byArms"))?.why ?? "", /not armed/);
  assert.equal(endermanGroupAnswer(read({ nearest: 2, nook: nookFar, armed: false, failed: true }), knobsOf("byArms"))?.answer, "fight");
  assert.equal(endermanGroupAnswer(read({ nearest: 2, nook: null, armed: false }), knobsOf("byArms"))?.answer, "fight");
  // Above the count in the kit: the same as without it.
  assert.equal(endermanGroupAnswer(read({ angry: 3, fullGear: true, nearest: 2 }), knobsOf("fight"))?.answer, "fight");
  assert.match(endermanGroupAnswer(read({ angry: 3, fullGear: true, nearest: 2 }), knobsOf("fight"))?.why ?? "", /more than 2 in full gear/);
});

let nextId = 1;
const info = (name: string, distance: number): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance });
const angryKind = (e: EntityInfo): "melee" | "projectile" => (e.name === "blaze" ? "projectile" : "melee");
const all = (): boolean => true;

test("15c: the group read: no flight from endermen alone at any health; a group with another kind keeps the old rules", () => {
  for (const health of [20, 13, 10.5, 6]) {
    const pair = [info("enderman", 0.6), info("enderman", 1.9)];
    const fight = readDanger(pair, angryKind, all, all, { health, burning: false, withering: false, endermanFight: endermanGroupFights(pair.map((e) => e.name), 0, true) });
    assert.equal(fight.flee, false, `health ${health}`);
  }
  // z15f-s6's moment on the line: health 10.5, two at the bot, not the fight's answer: the flight (weight 2 of 2).
  const line = readDanger([info("enderman", 0.6), info("enderman", 1.9)], angryKind, all, all, { health: 10.5, burning: false, withering: false, endermanFight: false });
  assert.equal(line.flee, true);
  // An enderman with a blaze in sight: not a group of endermen alone (endermanGroupFights), the old rules.
  const mixed = [info("enderman", 1), info("enderman", 2), info("blaze", 9)];
  assert.equal(endermanGroupFights(mixed.map((e) => e.name), 1, true), false);
  assert.equal(readDanger(mixed, angryKind, all, all, { health: 13, burning: false, withering: false, endermanFight: true }).flee, true);
});
