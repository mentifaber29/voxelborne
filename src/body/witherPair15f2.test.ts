// Round 15f2 (witherPair.ts pairFocusKnobs): the owner's focus tactic against the pair of wither skeletons, its pure choices: the
// one to fight first, the sprint at it and its way (no drop that hurts, no lava, no edge a push reaches within 2), the pair's read.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Vec3 } from "vec3";
import { pushEdgeNear, sprintWayClear } from "./edge";
import type { EntityInfo } from "./observe";
import { readDanger } from "./reflexes";
import { shieldKind } from "./shield";
import { FOCUS_EDGE_KEEP, FOCUS_SPRINT_MOST, FOCUS_STOP_SHORT, focusApplies, focusSprints, focusTargetOf, pairFocusKnobs, pairReadOf, sprintPoints } from "./witherPair";

const knobsWere = { ...pairFocusKnobs };
afterEach(() => {
  Object.assign(pairFocusKnobs, knobsWere);
});

let nextId = 1;
const info = (name: string, distance: number): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 67, z: 0 }, distance });
const kindOf = (e: EntityInfo) => shieldKind({ name: e.name });
const all = (): boolean => true;

const mob = (id: number, x: number, z: number, inReach = false) => ({ id, x, z, distance: Math.hypot(x, z), inReach });

test("15f2: the one to fight first: in reach, else the nearer the other does not stand between", () => {
  const feet = { x: 0, z: 0 };
  // z15e-s5 at the defend's start: #35275 3.5 south, #35276 9.8 south-east beyond it: the nearer.
  const a = mob(35275, -0.2, 3.6);
  const b = mob(35276, 2.8, 9.3);
  assert.equal(focusTargetOf(feet, [b, a])?.id, 35275);
  // One in the sword's reach comes first, the nearer or not.
  assert.equal(focusTargetOf(feet, [mob(1, 0, 2.5), mob(2, 0, -2.8, true)])?.id, 2);
  // The far one with the near one on the way to it: the near one (it is between, and nearer anyway).
  assert.equal(focusTargetOf(feet, [mob(3, 0, 5), mob(4, 0.3, 2)])?.id, 4);
  // A pincer: the nearer of the two sides.
  assert.equal(focusTargetOf(feet, [mob(5, 0, 3.5), mob(6, 0, -5)])?.id, 5);
  assert.equal(focusTargetOf(feet, []), null);
});

test("15f2: the focus for the pair in the pair's kit only (z15g-s9's golden sword: the line)", () => {
  assert.equal(focusApplies("wither_skeleton", true, true), true);
  assert.equal(focusApplies("wither_skeleton", false, true), false, "no pair kit (a golden sword): the line");
  assert.equal(focusApplies("wither_skeleton", true, false), false, "no pair's read (a third, a shooter in sight): the line");
  assert.equal(focusApplies("blaze", true, true), false, "not a wither skeleton");
  pairFocusKnobs.focus = false;
  assert.equal(focusApplies("wither_skeleton", true, true), false, "the knob off: the line");
});

test("15f2: the sprint's way and when it sprints", () => {
  assert.equal(FOCUS_SPRINT_MOST, 6);
  assert.equal(FOCUS_STOP_SHORT, 1.5);
  const pts = sprintPoints({ x: 0.5, z: 0.5 }, { x: 0.5, z: 4.5 });
  assert.deepEqual(pts.map((p) => p.z), [1, 1.5, 2, 2.5, 3], "every half block, 1.5 short of it");
  assert.deepEqual(sprintPoints({ x: 0, z: 0 }, { x: 0, z: 1.2 }), [], "nearer than the stop: none");
  assert.equal(focusSprints(4, false, true), true);
  assert.equal(focusSprints(4, true, true), false, "in reach: the shield fight at once");
  assert.equal(focusSprints(7, false, true), false, "beyond a few blocks: it comes");
  assert.equal(focusSprints(4, false, false), false, "no clear way: none");
  pairFocusKnobs.focus = false;
  assert.equal(focusSprints(4, false, true), false, "the knob off: the line");
});

/** A walkway: floor at y 66 for x 0 to `rimX` (stood on at 67), a drop of `depth` beyond; rails (blocks at 67) at the x of `rails`; lava at the feet in `lava`. */
function walkway(rimX: number, depth: number, rails: number[] = [], lava: Array<[number, number]> = []): (p: Vec3) => { name: string; boundingBox: string } | null {
  return (p) => {
    const solid = { name: "nether_bricks", boundingBox: "block" };
    const air = { name: "air", boundingBox: "empty" };
    if (p.y === 67 && lava.some(([x, z]) => x === p.x && z === p.z)) return { name: "lava", boundingBox: "empty" };
    if (p.y === 67 && rails.includes(p.x)) return solid;
    if (p.x >= 0 && p.x <= rimX) return p.y <= 66 ? solid : air;
    return p.y <= 66 - depth ? solid : air;
  };
}

test("15f2: the sprint's way is clear of drops that hurt, lava and every edge a push reaches within 2 (8m's reading)", () => {
  assert.equal(FOCUS_EDGE_KEEP, 2);
  // Down the middle of a walkway 9 wide (x 0..8), the drop beyond x 8: the way along z at x 4 is clear; at x 7 a push east (away
  // from one at x 5) reaches the edge.
  const wide = walkway(8, 20);
  const along = (x: number) => sprintPoints({ x, z: 0.5 }, { x, z: 5.5 });
  assert.equal(sprintWayClear(wide, 67, along(4.5), [{ x: 4.5, z: 6 }], FOCUS_EDGE_KEEP), true);
  assert.equal(sprintWayClear(wide, 67, along(7.5), [{ x: 5.5, z: 3 }], FOCUS_EDGE_KEEP), false, "a push over the rim");
  // The same with rails at the feet's level (z15e-s5's walkway): the push stops at the rail.
  assert.equal(sprintWayClear(walkway(8, 20, [9]), 67, along(7.5), [{ x: 5.5, z: 3 }], FOCUS_EDGE_KEEP), true);
  // Lava on the way: no.
  assert.equal(sprintWayClear(walkway(8, 20, [], [[4, 3]]), 67, along(4.5), [], FOCUS_EDGE_KEEP), false);
  // Over the drop itself: no floor, no.
  assert.equal(sprintWayClear(wide, 67, sprintPoints({ x: 6.5, z: 0.5 }, { x: 12.5, z: 0.5 }), [], FOCUS_EDGE_KEEP), false);
  // A drop of 3 does not hurt; 4 does (pushEdgeNear).
  assert.equal(pushEdgeNear(walkway(8, 3), { x: 8.5, y: 67, z: 0.5 }, [{ x: 6.5, z: 0.5 }], FOCUS_EDGE_KEEP), false);
  assert.equal(pushEdgeNear(walkway(8, 4), { x: 8.5, y: 67, z: 0.5 }, [{ x: 6.5, z: 0.5 }], FOCUS_EDGE_KEEP), true);
});

test("15f2: the pair's read is readDanger's: no flight, every member a wither skeleton", () => {
  // z15e-s5 at the cut: health 11.5, the wither on, the full kit.
  const atTheCut = { health: 11.5, burning: false, withering: true, fullKit: true, pairKit: true, shield: true };
  const pair = (): EntityInfo[] => [info("wither_skeleton", 0.9), info("wither_skeleton", 1.3)];
  assert.equal(pairReadOf(readDanger(pair(), kindOf, all, all, atTheCut)), true);
  assert.equal(pairReadOf(readDanger(pair(), kindOf, all, all, { ...atTheCut, fullKit: false, pairKit: false })), false, "no pair kit: the flight");
  assert.equal(pairReadOf(readDanger([...pair(), info("blaze", 12)], kindOf, all, all, atTheCut)), false, "a blaze in sight within 16");
  assert.equal(pairReadOf(readDanger([...pair(), info("wither_skeleton", 9)], kindOf, all, all, atTheCut)), false, "a third");
  assert.equal(pairReadOf({ flee: false, members: [] }), false);
});
