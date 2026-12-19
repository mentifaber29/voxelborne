// Round 21b (healFirst.ts, docs/phases/21b.md): the owner's word of 2026-12-06: low health is healed before walking on when no
// mob is near; no melee at low health where a pillar or the roofed walls can be had; no shield against Nether mobs lowers the
// group's bar and prefers the pillar. The pure decisions.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  HEAL_BELOW,
  HEAL_BREAK,
  HEAL_CLEAR,
  HEAL_HOLD_MS,
  HEAL_STALL_MS,
  HEAL_UP_TO,
  healFirstKnobs,
  healHoldStep,
  healHurtMs,
  healStart,
  lowNoMeleeWay,
  noShieldNeed,
  noShieldNether,
  noShieldPillarWanted,
  pillarBegins,
  restingOnly,
  type HealStartState
} from "./healFirst";
import type { EntityInfo } from "./observe";
import { readDanger } from "./reflexes";
import { shieldKind } from "./shield";

const knobsWere = { ...healFirstKnobs };
afterEach(() => {
  Object.assign(healFirstKnobs, knobsWere);
});

const calm: HealStartState = {
  health: 12,
  food: 20,
  canEat: true,
  nearest: null,
  shooterSees: false,
  hitLately: false,
  burning: false,
  steady: true,
  elsewhere: null,
  calls: ["goTo"],
  wallsClose: true,
  now: 1000,
  quietUntil: 0
};

test("21b K1: the marks (the hint's 14, near full, the clear and the break radius between the branch's 8 and the flight's 16)", () => {
  assert.equal(HEAL_BELOW, 14);
  assert.equal(HEAL_UP_TO, 18);
  assert.equal(HEAL_CLEAR, 12);
  assert.equal(HEAL_BREAK, 8);
  assert.equal(healFirstKnobs.below, HEAL_BELOW);
  assert.equal(healFirstKnobs.upTo, HEAL_UP_TO);
});

test("21b K1: z21c's walk at 12 with no mob near is held to heal; in a shooter's sight the roofed walls", () => {
  assert.equal(healStart(calm)?.how, "open");
  assert.match(healStart(calm)?.why ?? "", /health 12\/20, no mob within 12: held to heal up to 18/);
  assert.equal(healStart({ ...calm, shooterSees: true })?.how, "walls");
  assert.equal(healStart({ ...calm, shooterSees: true, wallsClose: false }), null, "no walls: the program goes on");
  healFirstKnobs.walls = false;
  assert.equal(healStart({ ...calm, shooterSees: true }), null, "the walls' knob off");
  healFirstKnobs.hold = false;
  assert.equal(healStart(calm), null, "the line");
});

test("21b K1: not at 14 or more, not with a mob near, not right after a hit, not burning, not unsteady, not in the cage or the End's fight", () => {
  assert.equal(healStart({ ...calm, health: 14 }), null);
  assert.equal(healStart({ ...calm, health: 13.9 })?.how, "open");
  assert.equal(healStart({ ...calm, nearest: 12 }), null, "a known hostile within 12");
  assert.equal(healStart({ ...calm, nearest: 12.5 })?.how, "open");
  assert.equal(healStart({ ...calm, hitLately: true }), null, "no meal right after a hit (MEAL_AFTER_HIT_MS)");
  assert.equal(healStart({ ...calm, burning: true }), null);
  assert.equal(healStart({ ...calm, steady: false }), null);
  assert.equal(healStart({ ...calm, elsewhere: "the blaze cage" }), null);
  assert.equal(healStart({ ...calm, now: 1000, quietUntil: 2000 }), null, "the quiet after a hold in vain");
});

test("21b K1: with nothing to heal on no hold; a program that stands where it is already is not cut", () => {
  assert.equal(healStart({ ...calm, food: 17, canEat: false }), null, "the bar under 18 and no food: no healing");
  assert.equal(healStart({ ...calm, food: 18, canEat: false })?.how, "open", "the bar heals at 18");
  assert.equal(healStart({ ...calm, calls: ["wait"] }), null);
  assert.equal(healStart({ ...calm, calls: ["eat", "wait"] }), null);
  assert.equal(healStart({ ...calm, calls: [] })?.how, "open", "between programs");
  assert.equal(restingOnly(["wait", "goTo"]), false);
  assert.equal(healStart({ ...calm, calls: ["craft"] }), null, "a craft stands where it is");
  assert.equal(healStart({ ...calm, calls: ["smelt"] }), null);
  assert.equal(healStart({ ...calm, calls: ["findSpawner"] })?.how, "open", "z21c's walk at 12");
});

test("21b K1: the hold's steps", () => {
  const s = { health: 12, upTo: 18, nearest: null, shooterSees: false, hit: null, burning: false, stalledMs: 0, elapsedMs: 0 };
  assert.deepEqual(healHoldStep(s), { do: "hold" });
  assert.equal((healHoldStep({ ...s, health: 18 }) as { again: boolean }).again, true);
  assert.equal((healHoldStep({ ...s, nearest: 8 }) as { again: boolean }).again, true, "the reflexes have it");
  assert.deepEqual(healHoldStep({ ...s, nearest: 9 }), { do: "hold" });
  assert.equal((healHoldStep({ ...s, hit: "skeleton" }) as { again: boolean }).again, false);
  assert.equal((healHoldStep({ ...s, shooterSees: true }) as { again: boolean }).again, false);
  assert.equal((healHoldStep({ ...s, burning: true }) as { again: boolean }).again, false);
  assert.equal((healHoldStep({ ...s, stalledMs: HEAL_STALL_MS }) as { again: boolean }).again, false);
  assert.equal((healHoldStep({ ...s, elapsedMs: HEAL_HOLD_MS }) as { again: boolean }).again, false);
});

test("21b K2: at low health the pillar from one not on the bot yet, else the walls with no cell held, else the fight", () => {
  const base = { low: true, sealed: false, foeAt: 2.6, pillarOk: true, blocks: 64, need: 6, wallsClose: true, held: 0, foe: "wither_skeleton" };
  assert.equal(lowNoMeleeWay(base), "walls", "z21c's 2.6: on the bot, no climb; the walls");
  assert.equal(lowNoMeleeWay({ ...base, foeAt: 4.5 }), "pillar");
  assert.equal(lowNoMeleeWay({ ...base, foeAt: 4.5, pillarOk: false }), "walls");
  assert.equal(lowNoMeleeWay({ ...base, held: 1 }), null, "a cell held: the fight");
  assert.equal(lowNoMeleeWay({ ...base, blocks: 5 }), null, "no blocks: the fight");
  assert.equal(lowNoMeleeWay({ ...base, wallsClose: false }), null, "no room: the fight");
  assert.equal(lowNoMeleeWay({ ...base, low: false }), null, "not low: the rules for the mob");
  assert.equal(lowNoMeleeWay({ ...base, sealed: true }), null, "walled in already");
  assert.equal(lowNoMeleeWay(base, false), null, "the knob off: the line");
  assert.equal(lowNoMeleeWay({ ...base, foe: "enderman", foeAt: 2.9 }), null, "21b's ender drill: an enderman at hand, the line's shielded fight");
  assert.equal(lowNoMeleeWay({ ...base, foe: "enderman", foeAt: 6, pillarOk: false }), null, "an enderman is at the bot before the walls close (12l)");
  assert.equal(lowNoMeleeWay({ ...base, foeAt: 1.5 }), null, "12r's pig2low: a piglin 1.5 off is at hand, the line's shielded fight");
  assert.equal(lowNoMeleeWay({ ...base, foeAt: 2.4 }), null, "12r's pig2low at 2.4 and 15f2's struck at 2.1: at hand");
  assert.equal(lowNoMeleeWay({ ...base, foeAt: 2.6 }), "walls", "z21c's 2.6: walled 4 of 4");
});

test("21b K3: no shield in the Nether with a Nether striker lowers the bar one blow; endermen and the overworld as before", () => {
  assert.equal(noShieldNether(["wither_skeleton", "wither_skeleton"], false, "the_nether"), true);
  assert.equal(noShieldNether(["wither_skeleton"], true, "the_nether"), false, "a shield carried");
  assert.equal(noShieldNether(["enderman", "enderman"], false, "the_nether"), false);
  assert.equal(noShieldNether(["magma_cube"], false, "the_nether"), false);
  assert.equal(noShieldNether(["zombie", "zombie"], false, "overworld"), false);
  assert.equal(noShieldNether(["wither_skeleton"], false, "the_nether", false), false, "the knob off");
  assert.equal(noShieldNeed(3, true), 2);
  assert.equal(noShieldNeed(2, true), 1.5);
  assert.equal(noShieldNeed(1.5, true), 1.5);
  assert.equal(noShieldNeed(3, false), 3);
});

let nextId = 1;
const info = (name: string, distance: number): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance });
const kindOf = (e: EntityInfo) => shieldKind({ name: e.name });
const all = (): boolean => true;

test("21b K3: z21g's pair at 19.5 with no shield is a flight in the Nether (the line: weight 2 of 3, the defend)", () => {
  const pair = (): EntityInfo[] => [info("wither_skeleton", 1.2), info("wither_skeleton", 3.5)];
  const z21g = { health: 19.5, burning: false, withering: false, shield: false, pairKit: false, fullKit: false };
  assert.equal(readDanger(pair(), kindOf, all, all, z21g).flee, false, "no Nether flag: the line's read");
  assert.equal(readDanger(pair(), kindOf, all, all, { ...z21g, nether: true }).flee, true);
  assert.equal(readDanger(pair(), kindOf, all, all, { ...z21g, nether: true }).need, 2);
  assert.equal(readDanger(pair(), kindOf, all, all, { ...z21g, nether: true, shield: true }).flee, false, "a shield carried: as before");
  healFirstKnobs.noShieldBar = false;
  assert.equal(readDanger(pair(), kindOf, all, all, { ...z21g, nether: true }).flee, false, "the knob off: the line");
  assert.equal(readDanger([info("wither_skeleton", 1.2)], kindOf, all, all, { ...z21g, nether: true }).flee, false, "one alone is never a group");
});

test("21b K3: the pillar rather than the melee only for pillar-proof Nether strikers, no shield, the plan holding", () => {
  assert.equal(noShieldPillarWanted(["wither_skeleton", "wither_skeleton"], false, "the_nether", true), true);
  assert.equal(noShieldPillarWanted(["piglin_brute"], false, "the_nether", true), true);
  assert.equal(noShieldPillarWanted(["wither_skeleton", "blaze"], false, "the_nether", true), false, "a blaze: no pillar in its sight");
  assert.equal(noShieldPillarWanted(["wither_skeleton"], true, "the_nether", true), false, "a shield");
  assert.equal(noShieldPillarWanted(["wither_skeleton"], false, "the_nether", false), false, "no room or blocks");
  assert.equal(noShieldPillarWanted(["zombie"], false, "overworld", true), false);
  assert.equal(noShieldPillarWanted([], false, "the_nether", true), false);
  assert.equal(noShieldPillarWanted(["wither_skeleton"], false, "the_nether", true, false), false, "the knob off");
});

test("21b K2, K3: a pillar only from one not on the bot yet and with no ceiling to dig (z21g's first fix arm: 1 of 4 climbed under 6 blows)", () => {
  const plan = { ok: true, dig: [] as unknown[] };
  assert.equal(pillarBegins(4.5, plan), true);
  assert.equal(pillarBegins(4, plan), false, "on the bot (CLIMB_ONLY_BEYOND)");
  assert.equal(pillarBegins(2.2, plan), false, "z21g's 2.2");
  assert.equal(pillarBegins(6, { ok: true, dig: [{ x: 0, y: 70, z: 0 }] }), false, "a ceiling to dig first");
  assert.equal(pillarBegins(6, { ok: false, dig: [] }), false);
  assert.equal(pillarBegins(6, null), false);
});

test("21b K1: the hold gives way to a mob's hit, not to the Wither's or the poison's ticks alone (z21c16's fix arm: cut 12 times in 7 s)", () => {
  assert.equal(healHurtMs(400, true), 400, "a mob's hit: the chore cut's hurt");
  assert.equal(healHurtMs(400, false), Number.POSITIVE_INFINITY, "the Wither's tick: no hurt for the cut");
});
