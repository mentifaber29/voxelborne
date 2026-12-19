// Round 15i (docs/phases/15i.md), the pure decisions. Part 1, the owner's word (2026-12-01): in the full kit a creeper is
// no mob to flee from, its blast met with the shield up (creeper.ts kitMeetsCreepers, answerFuse `stand`; reflexes.ts
// readDanger `creeperStand`). Part 2 (z15i-s11, slain by a warden): a warden is never fought, only run from
// (threats.ts neverFought).
import assert from "node:assert/strict";
import { test } from "node:test";
import { SHIELD_LEAD_MS, answerFuse, creeperKitKnobs, kitMeetsCreepers, runMs, type Run } from "./creeper";
import type { EntityInfo } from "./observe";
import { fullKit } from "./plainCrowd";
import { readDanger } from "./reflexes";
import { shieldKind, type ShieldKind } from "./shield";
import { NEVER_FOUGHT, neverFought, wardenKnobs } from "./threats";

const run = (blocks: number, out = true): Run => ({ yaw: 0, blocks, room: blocks + 1, jumps: 0, out, end: out ? 7.5 : 4 });

test("15i answerFuse `stand`: the full kit meets a fusing creeper with the shield even where a run gets out in time; else the line's answer", () => {
  const short = run(4.5);
  // A run of 4.5 blocks sprinting is ~0.95 s: in time with the lead to spare out of a fuse of 1.4 s.
  assert.ok(runMs(short, true) <= 1400 - SHIELD_LEAD_MS);
  assert.deepEqual(answerFuse(1400, short, true, true, true), { what: "shield" }, "the full kit: the shield, no run");
  assert.equal(answerFuse(1400, short, true, true, false).what, "run", "the line (no stand): the run out");
  assert.equal(answerFuse(1400, short, true, true).what, "run", "the default is the line's");
  // No shield carried: `stand` never comes without one (fullKit asks for it), and the answer is the line's.
  assert.equal(answerFuse(1400, short, true, false, true).what, "run");
  assert.equal(answerFuse(200, run(4, false), true, false, true).what, "run_anyway");
  // Too short a fuse for the run: the shield either way.
  assert.equal(answerFuse(500, short, true, true, false).what, "shield");
  assert.equal(answerFuse(500, short, true, true, true).what, "shield");
});

test("15i kitMeetsCreepers: the knob and the full kit (plainCrowd.ts fullKit: 15 armour points, an iron sword or better, a shield)", () => {
  const kit = fullKit({ weapon: "iron_sword", armour: 15, shield: true });
  assert.equal(kitMeetsCreepers(kit), true);
  assert.equal(kitMeetsCreepers(fullKit({ weapon: "iron_sword", armour: 15, shield: false })), false, "no shield: the line's");
  assert.equal(kitMeetsCreepers(fullKit({ weapon: "stone_sword", armour: 15, shield: true })), false, "a stone sword: the line's");
  assert.equal(kitMeetsCreepers(fullKit({ weapon: "diamond_sword", armour: 13, shield: true })), false, "armour 13 (a worn-out piece out): the line's");
  const was = creeperKitKnobs.stand;
  creeperKitKnobs.stand = false;
  try {
    assert.equal(kitMeetsCreepers(kit), false, "the knob off: the line's");
  } finally {
    creeperKitKnobs.stand = was;
  }
  assert.equal(creeperKitKnobs.strike, "none", "the measure's hit at the fuse is off");
});

const mob = (name: string, distance: number, id: number): EntityInfo => ({ id, name, kind: "hostile", distance, position: { x: distance, y: 0, z: 0 } }) as unknown as EntityInfo;
const kindOf = (e: EntityInfo): ShieldKind => shieldKind({ name: e.name });
const yes = (): boolean => true;
const at = (health: number, creeperStand: boolean) => ({ health, burning: false, withering: false, fullKit: true, armoured: true, shield: true, creeperStand });

test("15i readDanger `creeperStand`: in the full kit a creeper is no member and no weight of a group to run from", () => {
  // A wither skeleton and a creeper at health 7 (the need 1.5): the line runs (1 and 0.5); the full kit does not.
  const two = [mob("wither_skeleton", 3, 1), mob("creeper", 4, 2)];
  const line = readDanger(two, kindOf, yes, yes, at(7, false));
  assert.equal(line.flee, true, "the line: weight 1.5 of 1.5");
  assert.equal(line.score, 1.5);
  const fix = readDanger(two, kindOf, yes, yes, at(7, true));
  assert.equal(fix.flee, false, "the full kit: the wither skeleton alone");
  assert.deepEqual(fix.members.map((e) => e.name), ["wither_skeleton"]);
  // A brute (its axe: 1.5) with two creepers: the creepers' halves in the line's weight, none in the full kit's.
  const brute = [mob("piglin_brute", 3, 1), mob("creeper", 3, 2), mob("creeper", 5, 3)];
  assert.equal(readDanger(brute, kindOf, yes, yes, at(20, false)).score, 2.5, "the line: 1.5 and two halves");
  assert.equal(readDanger(brute, kindOf, yes, yes, at(20, true)).score, 1.5, "the full kit: the brute's alone");
  // Creepers alone are never a group (no mob that strikes), in either.
  assert.equal(readDanger([mob("creeper", 2, 1), mob("creeper", 3, 2)], kindOf, yes, yes, at(7, false)).flee, false);
});

test("15i neverFought: a warden, behind wardenKnobs.flee; nothing else", () => {
  assert.equal(neverFought("warden"), true);
  assert.deepEqual([...NEVER_FOUGHT], ["warden"]);
  for (const name of ["zombie", "creeper", "piglin_brute", "wither_skeleton", "iron_golem", undefined]) assert.equal(neverFought(name), false, String(name));
  const was = wardenKnobs.flee;
  wardenKnobs.flee = false;
  try {
    assert.equal(neverFought("warden"), false, "the knob off: the line's (a mob like any other)");
  } finally {
    wardenKnobs.flee = was;
  }
});
