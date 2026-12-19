// Round 10m2 (docs/phases/10m2.md), the owner's word on bows1's question 5 (2026-12-05): 9u's group flight holds at the cut,
// a fight where it stands is not wanted. At the cut a shooter the reflexes know by sight or by its arrow (mobKnown.ts "seen",
// "hit") counts in the group read (hurtStanding.ts cutShooterKnobs.known), not only one whose line from its feet + 1 to the
// bot's eyes is clear: three zombies at hand in the full kit and a skeleton 7 off are a crowd to run from, not 8p's fight.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CUT_SHOOTER_KNOWN, cutShooterKnobs, shooterCountsAtCut } from "./hurtStanding";
import type { EntityInfo } from "./observe";
import { readDanger } from "./reflexes";
import { shieldKind } from "./shield";

let nextId = 1;
const info = (name: string, distance: number): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance, height: 1.95 } as EntityInfo);
const kindOf = (e: EntityInfo) => shieldKind(e as never);
const all = (): boolean => true;
/** 10m2's "grouparrow" at the cut on the line (rep 2): zombies 0.6, 1, 1 at hand, the skeleton 7 off, health 18.9, the full kit. */
const scene = (): EntityInfo[] => [info("zombie", 0.6), info("zombie", 1), info("zombie", 1), info("skeleton", 7)];
const kit = { health: 18.9, burning: false, withering: false, armoured: true, fullKit: true, shield: true };

test("10m2: the knob on unless CUT10M2_SHOOTER=off (the line); a shooter known by sight or by its arrow counts, nothing else", () => {
  assert.equal(cutShooterKnobs.known, process.env.CUT10M2_SHOOTER !== "off");
  assert.deepEqual([...CUT_SHOOTER_KNOWN].sort(), ["hit", "seen"]);
  assert.equal(shooterCountsAtCut(true, null, false), true, "in the read's line: as ever");
  assert.equal(shooterCountsAtCut(false, "seen", true), true, "in the bot's view");
  assert.equal(shooterCountsAtCut(false, "hit", true), true, "its arrow just in");
  for (const how of ["kept", "heard", "reach", "fuse", "shot", null]) assert.equal(shooterCountsAtCut(false, how, true), false, String(how));
  assert.equal(shooterCountsAtCut(false, "seen", false), false, "the knob off: the line's read");
});

test("10m2: the cut's group read: the skeleton out of the read's line leaves 8p's fight in the full kit (the line), counted it is the group's flight", () => {
  const line = readDanger(scene(), kindOf, all, () => false, kit);
  assert.equal(line.flee, false, "the line: three zombies in the full kit fought where the bot stands");
  const fix = readDanger(scene(), kindOf, all, (e) => shooterCountsAtCut(false, e.name === "skeleton" ? "seen" : null, true), kit);
  assert.equal(fix.flee, true, "the skeleton counted: a crowd");
  assert.ok(fix.crowd !== undefined, "the crowd's flight (flee_group)");
});

test("10m2: without a shooter near, three zombies in the full kit stay 8p's fight whatever the cut's read", () => {
  const zombies = scene().filter((e) => e.name === "zombie");
  assert.equal(readDanger(zombies, kindOf, all, (e) => shooterCountsAtCut(false, "seen", true), kit).flee, false);
  const far = [...zombies, info("skeleton", 20)];
  assert.equal(readDanger(far, kindOf, all, (e) => shooterCountsAtCut(false, "seen", true), kit).flee, false, "a skeleton beyond the read's 16");
});
