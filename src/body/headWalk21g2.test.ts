// Round 21g2 (docs/phases/21g2.md), the review of 21g's two observations on z21a's flat island: the walk in under the sitting
// dragon's head takes no cell in its reach (portalFightKnobs.shutWhole: a cell any part of which is within its 12.5, a jump's
// landing by its head cell), and the fight walks no way in to its waiting spot while the dragon takes off (takeoffHold).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Movements } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { underHeadMovements } from "./combat";
import { TAKEOFF_HOLD_MS, holdStops, portalFightKnobs, takeoffHold } from "./dragonFight";
import { sprintStalled } from "./fireball";
import { headStandFeet, sittingReachKnobs } from "./dragon";

type Node = { x: number; y: number; z: number };
type Step = (block: { position?: Vec3 }) => number;

/** The usual movements as the fight gets them: own step rules, and a jump whose landings are `landings`. */
function usualWith(landings: Node[]): Movements {
  return {
    exclusionAreasStep: [] as Step[],
    getMoveParkourForward(_node: Node, _dir: Node, neighbors: Node[]) {
      neighbors.push(...landings.map((l) => ({ ...l })));
    }
  } as unknown as Movements;
}

function shutOf(m: Movements): Step {
  const steps = (m as unknown as { exclusionAreasStep: Step[] }).exclusionAreasStep;
  return steps[steps.length - 1];
}

function jumpsOf(m: Movements): Node[] {
  const neighbors: Node[] = [];
  (m as unknown as { getMoveParkourForward(node: Node, dir: Node, neighbors: Node[]): void }).getMoveParkourForward({ x: 14, y: 64, z: 0 }, { x: -1, y: 0, z: 0 }, neighbors);
  return neighbors;
}

/** 22d: shutWhole measured where 21g2 measured it, on the line's 12.5 across (dragon.ts sittingReachKnobs off; 22d's own in sittingReach22d.test.ts). */
function withKnob<T>(on: boolean, f: () => T): T {
  const was = portalFightKnobs.shutWhole;
  const reach = { ...sittingReachKnobs };
  portalFightKnobs.shutWhole = on;
  sittingReachKnobs.radius = false;
  sittingReachKnobs.headTip = false;
  try {
    return f();
  } finally {
    portalFightKnobs.shutWhole = was;
    Object.assign(sittingReachKnobs, reach);
  }
}

test("21g2 shutWhole: a cell whose middle is just beyond the 12.5 but the bot in it within (z21a's drill: 12.4 out, the middle 12.55)", () => {
  // The dragon at (0, 66, 1.3): feet 62 at most (headStandFeet 62.2). The cell (-10, 63, 9): its head cell (-10, 64, 9).
  const dragon = { position: new Vec3(0, 66, 1.3) } as unknown as Entity;
  assert.ok(Math.floor(headStandFeet(66)) === 62);
  const head = new Vec3(-10, 64, 9);
  assert.ok(Math.hypot(head.x + 0.5, head.z + 0.5 - 1.3) > 12.5, "its middle beyond the 12.5");
  assert.ok(Math.hypot(-9.5, 9.3 - 1.3) <= 12.5, "where the bot stood in it, within");
  assert.equal(withKnob(false, () => shutOf(underHeadMovements(usualWith([]), dragon))({ position: head })), 0, "the line: open");
  assert.equal(withKnob(true, () => shutOf(underHeadMovements(usualWith([]), dragon))({ position: head })), 1000, "the fix: shut");
  // A cell a block lower (feet 62, head cell 63) stays open, however near; one wholly beyond stays open.
  assert.equal(withKnob(true, () => shutOf(underHeadMovements(usualWith([]), dragon))({ position: new Vec3(-10, 63, 9) })), 0);
  assert.equal(withKnob(true, () => shutOf(underHeadMovements(usualWith([]), dragon))({ position: new Vec3(-11, 64, 9) })), 0, "middle 13.3 out");
});

test("21g2 shutWhole: a jump down from the ridge lands in the reach by its head cell (z21a's drill: 64 at 14.5 out onto 63 at 10.8)", () => {
  const dragon = { position: new Vec3(0, 66.1, 1.2) } as unknown as Entity;
  const onto63 = { x: 10, y: 63, z: 0 };
  const onto62 = { x: 10, y: 62, z: 0 };
  const beyond = { x: 13, y: 63, z: 0 };
  const line = withKnob(false, () => jumpsOf(underHeadMovements(usualWith([onto63, onto62, beyond]), dragon)));
  assert.deepEqual(line.map((n) => n.y), [63, 62, 63], "the line: every landing (the plugin weighs a jump down by its feet cell)");
  // Its feet cell alone is open to the shut (63 is not above the head cells' 63.3): the hole the jump went through.
  assert.equal(withKnob(false, () => shutOf(underHeadMovements(usualWith([]), dragon))({ position: new Vec3(10, 63, 0) })), 0);
  const fix = withKnob(true, () => jumpsOf(underHeadMovements(usualWith([onto63, onto62, beyond]), dragon)));
  assert.deepEqual(fix, [onto62, beyond], "the fix: the landing at 63 in the reach left out, 62 and the one 13.5 out kept");
});

test("21g2 shutWhole: the usual movements are not changed (a copy), and no jump of theirs wrapped", () => {
  const dragon = { position: new Vec3(0, 66.1, 1.2) } as unknown as Entity;
  const usual = usualWith([{ x: 10, y: 63, z: 0 }]);
  withKnob(true, () => underHeadMovements(usual, dragon));
  assert.equal((usual as unknown as { exclusionAreasStep: Step[] }).exclusionAreasStep.length, 0);
  assert.equal(jumpsOf(usual).length, 1);
});

test("21g2 takeoffHold: no walk in from out of the landing reach for TAKEOFF_HOLD_MS from the take-off's start", () => {
  const perch = 65.9; // z21a's: the landing reach's feet 61 at most within 12.5 of the middle
  const out = { x: 17.5, y: 62, z: 1.5 }; // the drill's run 4 at 477.5 s
  assert.equal(takeoffHold(out, perch, 1000, 1000, true), true);
  assert.equal(takeoffHold(out, perch, 1000, 1000 + TAKEOFF_HOLD_MS - 1, true), true);
  assert.equal(takeoffHold(out, perch, 1000, 1000 + TAKEOFF_HOLD_MS, true), false, "after it");
  assert.equal(takeoffHold(out, perch, null, 1000, true), false, "no take-off seen");
  assert.equal(takeoffHold(out, perch, 1000, 1500, false), false, "the knob off");
  // In the reach (feet 62 within 12.5): the walk is the way out, not held.
  assert.equal(takeoffHold({ x: 8, y: 62, z: 0 }, perch, 1000, 1500, true), false);
  // Low ground within 12.5 (61): out of the reach, held.
  assert.equal(takeoffHold({ x: 8, y: 61, z: 0 }, perch, 1000, 1500, true), true);
  assert.equal(portalFightKnobs.takeoffHold, (process.env.PORTAL_TAKEOFF_HOLD ?? "on").trim().toLowerCase() !== "off", "on by default");
  assert.equal(portalFightKnobs.shutWhole, (process.env.PORTAL_SHUT_WHOLE ?? "on").trim().toLowerCase() !== "off", "on by default");
});

test("21g2 holdStops: the hold at the take-off stops the walk to the waiting spot and one in under the head, not a way out of a cloud", () => {
  assert.equal(holdStops("wait"), true);
  assert.equal(holdStops("head"), true);
  assert.equal(holdStops("head, out of the breath"), true, "the walk in under the head round the clouds");
  assert.equal(holdStops("breath"), false, "the way out of a cloud goes on");
  assert.equal(holdStops("hold for the scan"), false);
  assert.equal(holdStops(""), false);
});

test("21g2 sprintStalled: a sprint standing on the ground for the time given has stalled; moving, or in the air, it has not", () => {
  const still = { at: 0, x: 3.7, z: 13.7 };
  assert.equal(sprintStalled(still, 3.72, 13.71, true, 200, 300), false, "not yet");
  assert.equal(sprintStalled(still, 3.73, 13.72, true, 300, 300), true, "0.04 in 300 ms on the ground: stalled at a corner");
  assert.equal(sprintStalled(still, 3.73, 13.72, false, 400, 300), false, "in the air it is under way");
  assert.equal(sprintStalled(still, 4.0, 14.0, true, 450, 300), false, "moved 0.1 or more: under way");
  assert.deepEqual(still, { at: 450, x: 4.0, z: 14.0 }, "the still place moved on");
  assert.equal(sprintStalled(still, 4.02, 14.0, true, 700, 300), false, "250 ms since it last moved");
  assert.equal(sprintStalled(still, 4.02, 14.0, true, 750, 300), true);
});
